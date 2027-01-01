/**
 * Baut aus dem Repo ein npm-Paket zum Installieren. Veröffentlicht nichts, siehe docs/freigabe.md.
 *
 * node scripts/npm-paket.ts <Ziel>    Ordner <Ziel>/paket und daneben die Datei .tgz
 *
 * Der Aufbau der Ordner bleibt wie im Repo, damit Programm, Beispiele und Skills ihre Dateien ohne Umbau finden.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ermittleStand, standText } from "@steuern/umgebung";
import { ADRESSE } from "../web/src/adresse.ts";

const INHALT = [
  /^packages\/[^/]+\/src\//,
  /^packages\/rechenkern\/wissen\/(?!seiten\/)/, // „seiten“ sind Vorlagen, fertig stehen sie in docs/steuerwissen
  /^packages\/cli\/beispiel\//,
  /^beispiel\//,
  /^\.agents\/skills\//,
  /^(docs|holding)\/.*\.(md|json)$/,
  /^(LICENSE|LICENSE-VORLAGEN|CHANGELOG)\.md$/,
  /^fehlerhafte-versionen\.json$/,
];

const LIESMICH = `# steuern

Deutsche Steuermeldungen selbst vorbereiten: Umsatzsteuer, EÜR, Einkommensteuer mit Lohn, Vermietung und Kapitalerträgen, Jahresabschluss kleiner GmbHs und UGs, Schenkung- und Erbschaftsteuer, Steuerbescheid und E-Rechnungen prüfen. Rechnet nur auf deinem Rechner und sendet nichts an das Finanzamt. Keine Steuerberatung.

\`\`\`sh
steuern --hilfe             # alle Befehle
steuern umfang              # was geht und was nicht
steuern app --beispiel      # erfundene Firma im Browser
\`\`\`

**Nicht jeder Fall geht.** Trifft ein nicht unterstützter Fall auf dich zu, stimmt das Ergebnis nicht, und das Programm erkennt ihn nicht immer selbst. Lies vorher [docs/was-geht-nicht.md](docs/was-geht-nicht.md). Dieselbe Liste zeigt \`steuern umfang\`.

- Das Format der Buchungsdatei steht in \`docs/buchungsdatei.md\`, erfundene Beispiele liegen in \`beispiel/\`.
- Anleitungen für KI-Agenten liegen in \`.agents/skills/\`.
- Unter jeder Ausgabe stehen Version und Commit. Ins Netz geht nur \`steuern abruf qonto\` und \`steuern abruf stripe\`, siehe [docs/abruf.md](docs/abruf.md). Nach neuen Versionen sucht das Programm nicht. Ob deine Version fehlerhaft ist, zeigen das [Änderungsprotokoll](https://github.com/hecker/steuern/blob/main/CHANGELOG.md) und eine Warnung von npm beim Installieren.
- Nutzung nach [LICENSE.md](LICENSE.md).
`;

/** Im Paket heißt der Befehl „steuern“. */
export const ohnePnpm = (text: string): string =>
  text.replace(/pnpm (?:-s )?steuern\b/g, "steuern").replace(/pnpm (abruf|app|mcp)\b/g, "steuern $1");

/** Typen entfernen und Verweise auf die fertigen Dateien richten. Zeilen und Spalten bleiben gleich. */
export function alsJavaScript(text: string, datei: string): string {
  return stripTypeScriptTypes(text).replace(/(\bfrom\s+|\bimport\s*\(?\s*)"([^"]+)"/g, (ganz, davor: string, ziel: string) => {
    const paket = /^@steuern\/([a-z]+)$/.exec(ziel)?.[1];
    if (paket) return `${davor}"${relative(dirname(datei), `packages/${paket}/src/index.js`).replaceAll("\\", "/").replace(/^(?!\.)/, "./")}"`;
    return ziel.startsWith(".") && ziel.endsWith(".ts") ? `${davor}"${ziel.slice(0, -3)}.js"` : ganz;
  });
}

/** Verweise auf Dateien, die nicht im Paket sind, führen zu GitHub. Aus „.ts“ wird „.js“. */
export const mitVerweisen = (text: string, datei: string, imPaket: readonly string[]): string =>
  text.replace(/\]\((?![a-z]+:|#|\/)([^)\s#]+)(#[^)\s]*)?\)/g, (ganz, ziel: string, anker = "") => {
    const voll = posix.join(posix.dirname(datei), ziel);
    // README.md schreibt das Skript neu, ihre Abschnitte gibt es nur auf GitHub.
    const da = voll !== "README.md" && imPaket.some((d) => d === voll || d.startsWith(`${voll.replace(/\/$/, "")}/`));
    if (!da) return `](https://github.com/hecker/steuern/blob/main/${voll}${anker})`;
    return ziel.endsWith(".ts") ? `](${ziel.slice(0, -3)}.js${anker})` : ganz;
  });

const anleitung = (text: string): string =>
  ohnePnpm(text.replace(/^Alle Befehle laufen im Ordner dieses Repos\..*$/m, "Die Befehle laufen in jedem Ordner. Das Programm ist schon installiert."));

/** Legt das Paket in einen neuen Ordner. Nur Dateien, die Git kennt: So gerät nichts Privates hinein. */
export function bauePaket(wurzel: string, paket: string): void {
  if (existsSync(paket)) throw new Error(`${paket} gibt es schon.`);
  const stand = ermittleStand(wurzel);
  if (stand.geaendert === null) throw new Error("Ohne Git lässt sich kein Paket bauen.");
  const schreibe = (datei: string, inhalt: string | Buffer): void => {
    mkdirSync(dirname(join(paket, datei)), { recursive: true });
    writeFileSync(join(paket, datei), inhalt);
  };
  const dateien = execFileSync("git", ["ls-files", "-z"], { cwd: wurzel, encoding: "utf8" }).split("\0").filter((d) => INHALT.some((muster) => muster.test(d)));
  for (const datei of dateien) {
    const inhalt = readFileSync(join(wurzel, datei));
    if (datei.endsWith(".ts")) schreibe(datei.replace(/\.ts$/, ".js"), ohnePnpm(alsJavaScript(inhalt.toString("utf8"), datei)));
    else if (datei.endsWith(".md") && datei !== "CHANGELOG.md") schreibe(datei, mitVerweisen(anleitung(inhalt.toString("utf8")), datei, dateien));
    else schreibe(datei, inhalt);
  }
  schreibe("README.md", LIESMICH);
  // Mit Änderungen gehört das Paket zu keinem Commit. Dann bleibt er offen und die Ausgabe sagt „Commit unbekannt“.
  const commit = stand.geaendert ? "unbekannt" : stand.commit;
  schreibe("packages/umgebung/archiv.txt", `commit ${commit}\nnamen ${stand.freigegeben ? `tag: v${stand.version}` : ""}\n`);
  const { engines } = JSON.parse(readFileSync(join(wurzel, "package.json"), "utf8")) as { engines: object };
  schreibe("package.json", `${JSON.stringify({
    name: "steuern",
    version: stand.version,
    description: "Deutsche Steuermeldungen selbst vorbereiten, lokal und ohne Versand",
    // npm veröffentlicht kein Paket mit „private“. So geht nur eine freigegebene Version hinaus.
    ...(stand.freigegeben ? {} : { private: true }),
    type: "module",
    license: "SEE LICENSE IN LICENSE.md",
    homepage: ADRESSE,
    repository: { type: "git", url: "git+https://github.com/hecker/steuern.git" },
    bugs: "https://github.com/hecker/steuern/issues",
    engines,
    bin: { steuern: "packages/cli/src/paket.js" },
  }, null, 2)}\n`);
}

/** npm ist unter Windows ein Skript und braucht dort eine Shell. Deshalb nur feste Wörter und relative Pfade übergeben. */
export function npm(ordner: string, ...args: string[]): void {
  execFileSync("npm", args, { cwd: ordner, shell: process.platform === "win32", stdio: ["ignore", "ignore", "inherit"] });
}

export function packe(ziel: string): string {
  npm(join(ziel, "paket"), "pack", "--ignore-scripts", "--loglevel=error", "--pack-destination", "..");
  const datei = readdirSync(ziel).find((d) => d.endsWith(".tgz"));
  if (!datei) throw new Error("npm hat keine Datei geschrieben.");
  return datei;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [ziel] = process.argv.slice(2);
  if (!ziel) {
    console.error("Aufruf: node scripts/npm-paket.ts <Ziel>");
    process.exitCode = 2;
  } else {
    bauePaket(resolve(import.meta.dirname, ".."), resolve(ziel, "paket"));
    const datei = packe(resolve(ziel));
    const stand = ermittleStand(resolve(ziel, "paket"));
    console.log(`${resolve(ziel, datei)}\n${standText(stand)}`);
    if (!stand.freigegeben) console.log("Nur zum Ausprobieren: Dieser Stand ist nicht freigegeben, npm veröffentlicht ihn nicht.");
  }
}
