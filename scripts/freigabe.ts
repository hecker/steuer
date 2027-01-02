/**
 * Baut die Dateien einer Freigabe. Veröffentlicht nichts, das macht nur .github/workflows/freigabe.yml.
 *
 * node scripts/freigabe.ts pruefen [--freigabe]                     was vor einer Freigabe fehlt, mit --freigabe als Fehler
 * node scripts/freigabe.ts bauen <Ordner mit Protokollen> <Ziel>    Archive, Protokolle, Umfang, Prüfsummen, Text
 * node scripts/freigabe.ts text <version>                           Text der Freigabe, auch nach einer Kennzeichnung als fehlerhaft
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ARCHIVDATEI, type Fehlerhaft, archivtext, ermittleStand } from "@steuern/umgebung";
import { umfangMarkdown } from "./steuerwissen.ts";
import { BESTANDEN } from "./testprotokoll.ts";

export const warnung = (f: Fehlerhaft): string => `> **Fehlerhaft, bitte nicht verwenden:** ${f.fehler} ${f.wasTun}`;

/** Abschnitt einer Version im Änderungsprotokoll: `## 1.2.3 (31.12.2026)` */
export function abschnitt(changelog: string, version: string): { datum: string; text: string } | null {
  for (const teil of changelog.replaceAll("\r\n", "\n").split(/^## /m).slice(1)) {
    const [kopf = "", ...rest] = teil.split("\n");
    const m = /^(\d+\.\d+\.\d+) \((\d{2}\.\d{2}\.\d{4})\)$/.exec(kopf);
    if (m && m[1] === version) return { datum: m[2] ?? "", text: rest.join("\n").trim() };
  }
  return null;
}

export interface Lage {
  version: string;
  changelog: string;
  fehlerhafte: readonly Fehlerhaft[];
  markeVergeben: boolean;
  geaendert: boolean | null;
}

/** Was einer Freigabe im Weg steht. Leer heißt: kann losgehen. */
export function hindernisse({ version, changelog, fehlerhafte, markeVergeben, geaendert }: Lage): string[] {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) return ["package.json: „version“ muss die Form 1.2.3 haben."];
  return [
    ...(abschnitt(changelog, version)?.text ? [] : [`CHANGELOG.md: Es fehlt ein Abschnitt „## ${version} (TT.MM.JJJJ)“ mit Inhalt.`]),
    ...(/^## Noch nicht freigegeben/m.test(changelog) ? ["CHANGELOG.md: „Noch nicht freigegeben“ steht noch da. Der Inhalt gehört in den Abschnitt der neuen Version."] : []),
    ...(fehlerhafte.some((f) => f.version === version) ? [`Version ${version} ist als fehlerhaft gekennzeichnet. Bitte „version“ in package.json erhöhen.`] : []),
    ...(markeVergeben ? [`Die Version ${version} gibt es schon. Bitte „version“ in package.json erhöhen.`] : []),
    ...(geaendert === false ? [] : ["Es gibt Änderungen, die nicht im Commit stehen."]),
  ];
}

/** Gibt Fehler zurück, wenn ein Protokoll nicht zu diesem Commit gehört oder nicht bestanden ist. */
export function pruefeProtokoll(text: string, commit: string): string[] {
  return [
    ...(text.includes(`\n${BESTANDEN}\n`) ? [] : ["nicht bestanden"]),
    ...(text.includes(`\n| Commit | ${commit} |\n`) ? [] : ["gehört zu einem anderen Commit"]),
  ];
}

export function freigabetext(version: string, changelog: string, fehlerhaft: Fehlerhaft | null): string {
  const text = abschnitt(changelog, version)?.text ?? "Probelauf, keine Freigabe.";
  const warnzeile = fehlerhaft ? warnung(fehlerhaft) : "";
  return `${warnzeile && !text.includes(warnzeile) ? `${warnzeile}\n\n` : ""}${text}

## Vor der Nutzung lesen

- **Nicht jeder Fall ist unterstützt.** \`umfang.md\` nennt, was geht und was nicht. Trifft ein nicht unterstützter Fall zu, stimmt das Ergebnis nicht.
- Eigene Berechnung, keine Steuerberatung. Bitte jedes Ergebnis vor der Abgabe prüfen.
- Wird diese Version später als fehlerhaft erkannt, steht die Warnung hier oben und im [Änderungsprotokoll](https://github.com/hecker/steuer/blob/main/CHANGELOG.md). Das Programm selbst sucht nicht danach.

## Dateien

- \`steuern-${version}.zip\` und \`.tar.gz\`: der vollständige Quellstand
- \`testprotokoll-….md\`: jeder Testfall mit Ergebnis, Datum, Commit, Node-Version und Betriebssystem
- \`umfang.md\`: unterstützte und nicht unterstützte Fälle
- \`SHA256SUMS\`: Prüfsummen, prüfen mit \`sha256sum --check SHA256SUMS\`
`;
}

function lage(wurzel: string): Lage {
  const { version, geaendert } = ermittleStand(wurzel);
  // Fragt GitHub, weil ein frischer Checkout keine Marken kennt.
  const marken = execFileSync("git", ["ls-remote", "--tags", "origin", `refs/tags/v${version}`], { cwd: wurzel, encoding: "utf8" });
  return { version, geaendert, changelog: lies(wurzel, "CHANGELOG.md"), fehlerhafte: JSON.parse(lies(wurzel, "fehlerhafte-versionen.json")), markeVergeben: marken.trim() !== "" };
}

const lies = (wurzel: string, datei: string): string => readFileSync(join(wurzel, datei), "utf8");

export function baue(wurzel: string, protokolle: string, ziel: string): void {
  const stand = ermittleStand(wurzel);
  const { version, commit, fehlerhaft } = stand;
  if (commit === null) throw new Error("Ohne Git lässt sich keine Freigabe bauen.");
  const dateien = join(ziel, "dateien");
  if (existsSync(ziel)) throw new Error(`${ziel} gibt es schon.`);
  mkdirSync(dateien, { recursive: true });

  // actions/download-artifact legt je Artefakt einen Ordner an. Sein Name nennt System und Node-Version.
  const ordner = readdirSync(protokolle).sort();
  if (ordner.length === 0) throw new Error("Es gibt kein Testprotokoll.");
  for (const name of ordner) {
    const text = lies(protokolle, `${name}/testprotokoll.md`);
    const fehler = pruefeProtokoll(text, commit);
    if (fehler.length > 0) throw new Error(`${name}: ${fehler.join(", ")}`);
    writeFileSync(join(dateien, `${name}.md`), text);
  }
  const name = `steuern-${version}`;
  // Ohne Git kennt das Programm seinen Stand nur aus archiv.txt. Im Archiv steht deshalb der Commit von HEAD.
  const herkunft = `${name}/${ARCHIVDATEI}:${archivtext({ ...stand, geaendert: false })}`;
  for (const endung of ["zip", "tar.gz"]) execFileSync("git", ["archive", `--add-virtual-file=${herkunft}`, `--prefix=${name}/`, "-o", resolve(dateien, `${name}.${endung}`), "HEAD", "--", ".", `:(exclude)${ARCHIVDATEI}`], { cwd: wurzel });
  writeFileSync(join(dateien, "umfang.md"), `# steuern ${version}: Was geht und was nicht\n\n${umfangMarkdown("##")}\n`);
  const summen = readdirSync(dateien).sort().map((d) => `${createHash("sha256").update(readFileSync(join(dateien, d))).digest("hex")}  ${d}\n`);
  writeFileSync(join(dateien, "SHA256SUMS"), summen.join(""));
  writeFileSync(join(ziel, "text.md"), freigabetext(version, lies(wurzel, "CHANGELOG.md"), fehlerhaft));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const wurzel = resolve(import.meta.dirname, "..");
  const [befehl, a, b] = process.argv.slice(2);
  if (befehl === "pruefen") {
    const liste = hindernisse(lage(wurzel));
    for (const h of liste) console.log(`- ${h}`);
    console.log(liste.length === 0 ? "Bereit für eine Freigabe." : "Für eine Freigabe fehlt noch etwas, siehe docs/freigabe.md.");
    if (liste.length > 0 && a === "--freigabe") process.exitCode = 1;
  } else if (befehl === "bauen" && a && b) {
    baue(wurzel, resolve(a), resolve(b));
  } else if (befehl === "text" && a) {
    const changelog = lies(wurzel, "CHANGELOG.md");
    if (!abschnitt(changelog, a)) throw new Error(`CHANGELOG.md hat keinen Abschnitt für ${a}.`);
    const fehlerhafte = JSON.parse(lies(wurzel, "fehlerhafte-versionen.json")) as Fehlerhaft[];
    process.stdout.write(freigabetext(a, changelog, fehlerhafte.find((f) => f.version === a) ?? null));
  } else {
    console.error("Aufruf: pruefen [--freigabe] | bauen <Protokolle> <Ziel> | text <version>");
    process.exitCode = 2;
  }
}
