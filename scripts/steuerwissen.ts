/**
 * Erzeugt aus den Vorlagen in packages/rechenkern/wissen/seiten je Steuerjahr eine lesbare Seite in docs/steuerwissen,
 * dazu die Übersicht und llms.txt. Zahlen, Zeilen, Quellen und Prüfdaten kommen aus dem Steuerwissen des Rechenkerns.
 *
 * node scripts/steuerwissen.ts            schreiben
 * node scripts/steuerwissen.ts --pruefen  nur vergleichen
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { alsText, tagAlsText } from "@steuern/rechenkern";
import { type Quelle, type Wissen, ladeWissen, unterstuetzteJahre } from "../packages/rechenkern/src/gemeinsam/wissen.ts";
import { abgabefrist, leseZeitraum } from "../packages/rechenkern/src/umsatzsteuer/zeitraum.ts";

const VORLAGEN = "packages/rechenkern/wissen/seiten";
const ZIEL = "docs/steuerwissen";
const REPO = "https://github.com/hecker/steuern/blob/main";
const THEMEN: Readonly<Record<string, string>> = { umsatzsteuer: "Umsatzsteuer", euer: "Einnahmenüberschussrechnung (EÜR)" };
const KURZ = "Werkzeug, mit dem Selbstständige und kleine Firmen in Deutschland ihre Umsatzsteuer-Voranmeldung, EÜR und den Jahresabschluss einer kleinen Holding mit einem KI-Agenten selbst vorbereiten. Gerechnet wird in getestetem Code, abgegeben wird vom Menschen in „Mein ELSTER“.";

interface Seite { datei: string; thema: string; jahr: number; titel: string; beschreibung: string; inhalt: string }

function wertAlsText(wissen: Wissen, name: string): string {
  const cent = wissen.wert(name);
  const einheit = wissen.datei.werte[name]?.einheit;
  if (einheit === "Cent") return alsText(cent).replace(/,00 €$/, " €");
  return einheit === "Prozent" ? `${cent} %` : String(cent);
}

function tabelle(kopf: readonly string[], zeilen: readonly (readonly string[])[]): string {
  return [kopf, kopf.map(() => "---"), ...zeilen].map((z) => `| ${z.join(" | ")} |`).join("\n");
}

function fristen(wissen: Wissen): string {
  const { jahr } = wissen.datei;
  const monate = Array.from({ length: 12 }, (_, i) => `${jahr}-${String(i + 1).padStart(2, "0")}`);
  return tabelle(["Zeitraum", "Frist", "mit Dauerfristverlängerung"], [...monate, ...[1, 2, 3, 4].map((q) => `${jahr}-Q${q}`)].map((s) => {
    const z = leseZeitraum(s);
    return [z.bezeichnung, ...[false, true].map((dauer) => tagAlsText(abgabefrist(z.bis, dauer, wissen).faellig))];
  }));
}

function zeilentabelle(wissen: Wissen): string {
  const alle = Object.values(wissen.datei.zeilen);
  const formulare = [...new Set(alle.map((z) => z.formular ?? ""))];
  return formulare.map((f) => {
    const zeilen = alle.filter((z) => (z.formular ?? "") === f).sort((a, b) => a.zeile - b.zeile || Number(a.kennzahl) - Number(b.kennzahl));
    const t = tabelle(["Zeile", "Kennzahl", "Inhalt"], zeilen.map((z) => [String(z.zeile), z.kennzahl, z.text]));
    return formulare.length > 1 ? `### ${f}\n\n${t}` : t;
  }).join("\n\n");
}

function baueSeite(name: string, vorlage: string, jahr: number, thema: string, kopf: Record<string, string>): Seite {
  const wissen = ladeWissen(thema, jahr);
  const { quellen, werte } = wissen.datei;
  const stellen = new Map<string, Set<string>>();
  const belege = (id: string, stelle: string, wo: string): void => {
    if (!quellen[id]) throw new Error(`${name}: Quelle „${id}“ fehlt in ${jahr}/${thema}.json (${wo}).`);
    const menge = stellen.get(id) ?? new Set<string>();
    if (stelle) menge.add(stelle);
    stellen.set(id, menge);
  };
  const daten: string[] = [];
  const wert = (n: string): string => {
    const text = wertAlsText(wissen, n);
    const w = werte[n];
    if (w) {
      belege(w.quelle, w.stelle, n);
      daten.push(w.geprueft);
    }
    return text;
  };
  const fuelle = (text: string): string => text.replace(/\{\{([^}]+)\}\}/g, (_, platz: string) => {
    if (platz === "jahr") return String(jahr);
    if (platz === "vorjahr") return String(jahr - 1);
    if (platz === "folgejahr") return String(jahr + 1);
    if (platz === "tabelle:fristen") return fristen(wissen);
    if (platz === "tabelle:zeilen") return zeilentabelle(wissen);
    if (platz.startsWith("zeile:")) {
      const z = wissen.zeile(platz.slice(6));
      belege(z.quelle, "", platz);
      daten.push(z.geprueft);
      return `Zeile ${z.zeile} (Kennzahl ${z.kennzahl})`;
    }
    return wert(platz);
  });

  const titel = fuelle(kopf["titel"] ?? "");
  const beschreibung = fuelle(kopf["beschreibung"] ?? "");
  const text = fuelle(vorlage).trim();
  for (const n of (kopf["werte"] ?? "").split(",").map((s) => s.trim()).filter(Boolean)) wert(n);
  for (const m of (kopf["quellen"] ?? "").matchAll(/([A-Za-z0-9]+)(?: \(([^)]*)\))?(?:, |$)/g)) belege(m[1] ?? "", m[2] ?? "", "Kopf");

  const eintraege = [...stellen].map(([id, s]): [Quelle, string[]] => [quellen[id] as Quelle, [...s]]);
  const geprueft = [...daten, ...eintraege.map(([q]) => q.geprueft)].sort()[0] ?? "";
  const quellenliste = eintraege.map(([q, s]) => `- [${q.titel}](${q.url})${s.length > 0 ? `: ${s.join("; ")}` : ""}. Geprüft am ${tagAlsText(q.geprueft)}.${q.hinweis ? ` ${q.hinweis}` : ""}`);
  const inhalt = `---
titel: ${JSON.stringify(titel)}
beschreibung: ${JSON.stringify(beschreibung)}
thema: ${thema}
steuerjahr: ${jahr}
geprueft: ${geprueft}
---

<!-- Erzeugt mit "npm run wissen" aus ${VORLAGEN}/${name}.md. Nicht von Hand ändern. -->

# ${titel}

${text}

## Quellen

Steuerjahr ${jahr}, geprüft am ${tagAlsText(geprueft)}.

${quellenliste.join("\n")}

Diese Seite ist eine allgemeine Information, keine Steuerberatung. [Alle Themen](README.md) · [Mit KI-Agent selbst vorbereiten](../../README.md)
`;
  return { datei: `${name}-${jahr}.md`, thema, jahr, titel, beschreibung, inhalt };
}

/** Alle erzeugten Dateien: Pfad und Inhalt. */
export function erzeuge(wurzel: string): Map<string, string> {
  const seiten: Seite[] = [];
  for (const datei of readdirSync(join(wurzel, VORLAGEN)).sort()) {
    const name = datei.replace(/\.md$/, "");
    const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(readFileSync(join(wurzel, VORLAGEN, datei), "utf8").replaceAll("\r\n", "\n"));
    if (!m) throw new Error(`${datei}: Kopfbereich fehlt.`);
    const kopf = Object.fromEntries((m[1] ?? "").split("\n").map((z) => [z.slice(0, z.indexOf(":")), z.slice(z.indexOf(":") + 1).trim()]));
    const thema = kopf["thema"] ?? "";
    if (!THEMEN[thema] || !kopf["titel"] || !kopf["beschreibung"]) throw new Error(`${datei}: titel, beschreibung und bekanntes thema sind Pflicht.`);
    for (const jahr of unterstuetzteJahre(thema)) seiten.push(baueSeite(name, m[2] ?? "", jahr, thema, kopf));
  }
  const jahre = [...new Set(seiten.map((s) => s.jahr))].sort((a, b) => b - a);
  const liste = (jahr: number, thema: string, pfad: string): string =>
    seiten.filter((s) => s.jahr === jahr && s.thema === thema).map((s) => `- [${s.titel}](${pfad}${s.datei}): ${s.beschreibung}`).join("\n");
  const abschnitte = (pfad: string, tiefe: string): string => jahre.flatMap((j) =>
    Object.entries(THEMEN).map(([id, titel]) => `${tiefe} ${titel} ${j}\n\n${liste(j, id, pfad)}`)).join("\n\n");

  const uebersicht = `<!-- Erzeugt mit "npm run wissen". Nicht von Hand ändern. -->

# Steuerwissen für Selbstständige und kleine Firmen

Kurze Antworten zur Umsatzsteuer-Voranmeldung und zur EÜR, je Steuerjahr, mit amtlicher Quelle und Prüfdatum. Dieselben Werte nutzt der Rechenkern dieses Projekts.

${abschnitte("", "##")}

Stimmt etwas nicht mehr? Bitte [melden oder selbst verbessern](../../CONTRIBUTING.md). Allgemeine Information, keine Steuerberatung.
`;
  const llms = `# steuern

> ${KURZ}

Kein Ersatz für Steuerberatung. Das Werkzeug sendet nichts an das Finanzamt. Website: https://steuern.dev

## Anleitungen

- [README](${REPO}/README.md): Was geht, Installation, Schnellstart, Grenzen, häufige Fragen
- [AGENTS.md](${REPO}/AGENTS.md): Regeln und Befehle für KI-Agenten
- [Buchungsdatei](${REPO}/docs/buchungsdatei.md): Format der Eingabedatei für Voranmeldung und EÜR
- [Holdingdatei](${REPO}/docs/holdingdatei.md): Format der Eingabedatei für den Jahresabschluss einer kleinen Holding

${abschnitte(`${REPO}/${ZIEL}/`, "##")}
`;
  return new Map([...seiten.map((s): [string, string] => [`${ZIEL}/${s.datei}`, s.inhalt]), [`${ZIEL}/README.md`, uebersicht], ["llms.txt", llms]]);
}

/** Dateien, die fehlen, veraltet sind oder keine Vorlage mehr haben. */
export function abweichungen(wurzel: string, soll = erzeuge(wurzel)): string[] {
  const lies = (p: string): string | null => (existsSync(join(wurzel, p)) ? readFileSync(join(wurzel, p), "utf8").replaceAll("\r\n", "\n") : null);
  const vorhanden = existsSync(join(wurzel, ZIEL)) ? readdirSync(join(wurzel, ZIEL)).map((d) => `${ZIEL}/${d}`) : [];
  return [...[...soll].filter(([p, inhalt]) => lies(p) !== inhalt).map(([p]) => p), ...vorhanden.filter((p) => !soll.has(p))];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const wurzel = resolve(import.meta.dirname, "..");
  const soll = erzeuge(wurzel);
  if (!process.argv.includes("--pruefen")) {
    for (const [pfad, inhalt] of soll) {
      mkdirSync(dirname(join(wurzel, pfad)), { recursive: true });
      writeFileSync(join(wurzel, pfad), inhalt);
    }
  }
  const rest = abweichungen(wurzel, soll);
  for (const p of rest) console.error(`${p}: ${soll.has(p) ? "veraltet, bitte „npm run wissen“ ausführen" : "hat keine Vorlage, bitte löschen"}`);
  if (rest.length > 0) process.exitCode = 1;
}
