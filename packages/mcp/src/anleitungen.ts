/** Skills und Dateiformate, gelesen aus denselben Dateien wie im Repo. */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const WURZEL = resolve(import.meta.dirname, "../../..");
const FORMATE = ["abgabe", "buchungsdatei", "holdingdatei", "abschlussdatei", "buecher", "anteilstauschdatei", "verkaufsdatei", "beteiligungsdatei", "vermietungsdatei", "auslandsdatei", "kryptodatei", "aktienvergleichsdatei", "finanzierungsvergleichsdatei", "auszahlungsvergleichsdatei", "immobilienvergleichsdatei", "altersvorsorgedatei", "bescheiddatei", "einkommensteuerdatei", "anlage-n-datei", "anlage-r-datei", "anlage-av-datei", "anlage-kap-datei", "depotimport", "schenkungsdatei", "erbfalldatei", "gewerbesteuerdatei", "vorauszahlungsdatei", "lohndatei", "lohnsteuerdatei", "feststellungsdatei", "auskunftsdatei", "vorjahrdatei", "anmeldungsdatei", "aufgabedatei", "liquidationsdatei", "pruefungsdatei", "steuerordner", "immobilienverkaufsdatei", "zugewinndatei", "wegzugsdatei", "immobilienkaufdatei", "offenlegungsdatei", "ausschuettungsdatei", "darlehensdatei", "verspaetungsdatei", "eignungsdatei", "aktendatei", "kontoabgleich", "auszugsdatei", "abruf", "belegablage", "e-rechnung", "steuerwissen/steuern-senken-regeln-grenzen-2027"];

export interface Skill { name: string; titel: string; beschreibung: string }

const lies = (datei: string): string => readFileSync(resolve(WURZEL, datei), "utf8").replaceAll("\r\n", "\n");
const skilldatei = (name: string): string => `.agents/skills/${name}/SKILL.md`;

export const SKILLS: readonly Skill[] = readdirSync(resolve(WURZEL, ".agents/skills")).sort().map((name) => {
  const text = lies(skilldatei(name));
  return { name, titel: /^# (.+)$/m.exec(text)?.[1] ?? name, beschreibung: /^description: (.+)$/m.exec(text)?.[1] ?? name };
});

/** Ein Skill „e-rechnung“ und eine Seite „docs/e-rechnung.md“ tragen denselben Namen. Deshalb heißen die Seiten wie ihre Datei. */
export const ANLEITUNGEN: readonly string[] = [...SKILLS.map((s) => s.name), ...FORMATE.map((name) => `docs/${name}.md`)];

const VORWORT = `Du arbeitest über den MCP-Server „steuern“ und hast vielleicht kein Terminal. Dann gilt für die Anleitung unten:

- Statt „pnpm steuern <befehl> <datei>“ im Terminal rufst du das Werkzeug mit dem Namen des Befehls auf. Es gibt die Zahlen als JSON zurück, ohne „--json“.
- Pfade gelten ab dem freigegebenen Ordner. Welche Dateien es gibt, zeigt „dateien“.
- „docs/….md“ und andere Skills liest du mit „anleitung“. Installieren musst du nichts.
- Der Server liest nur. Kannst du selbst keine Dateien schreiben, zeig dem Menschen den vollständigen Inhalt der Buchungsdatei und bitte ihn, sie im freigegebenen Ordner zu speichern.
- Dateien für „Mein ELSTER“, E-Bilanz und Unternehmensregister (--xml, --csv, --ebilanz, --saldenliste, --rtf) und die Kalenderdatei (--ics) gibt es hier nicht. Die erzeugt der Mensch mit dem Programm im Terminal.
- Den Brief von „schenkung … --schreiben“, den Antrag von „auskunft … --schreiben“, das Schreiben von „anmeldung … --schreiben“ und die Mitteilung von „aufgabe … --schreiben“ findest du im Feld „brief“ desselben Ergebnisses. Sag dazu: nur verwenden, wenn jeder Satz stimmt, und die eckigen Klammern füllt der Mensch aus. Steht bei „auskunft“ oder „anmeldung“ etwas im Feld „warnung“, sag das zuerst.
- „ausschuettung“: Die Vorlage für den Beschluss steht im Feld „protokoll“, die Steuerbescheinigungen stehen in „bescheinigungen“.
- Steht in einem Ergebnis „vorlaeufig“: true, ist etwas geschätzt. Sag das zuerst, mit den Angaben aus „schaetzungen“. Vor jeder Abgabe rufst du „abgabe“ auf.
- „festhalten“ und „export“ gibt es hier nicht, sie schreiben Dateien. Den Befehl führt der Mensch im Terminal aus.
- Das Protokoll von „offenlegung … --protokoll“ steht im Feld „protokoll“, der Inhalt der Datei für das Unternehmensregister im Feld „dokument“.
- „ablage“ gibt es hier nicht, der Befehl schreibt Dateien. Den führt der Mensch im Terminal aus. Was fehlt, zeigt „belege“ auch hier.
- Die Briefe und Vorlagen von „verspaetet … --vorlage“ und „pruefung … --vorlage“ stehen im Feld „vorlagen“ desselben Ergebnisses. Auch hier: nur verwenden, wenn jeder Satz stimmt. Ist „text“ leer, steht unter „grund“, warum der Brief nicht passt.
- „pnpm abruf“ gibt es hier nicht, der Server geht nie ins Netz. Umsätze aus Qonto oder Stripe holt der Mensch selbst im Terminal. Die Dateien liest du danach mit „konto“.
- Das Dokument von „eignung … --paket“ steht im Feld „paket“.
- Der Server öffnet keine Belege als Bild oder PDF-Text. Was du nicht sehen kannst, erfragst du. Nie raten.

---

`;

/** null, wenn es die Anleitung nicht gibt */
export function anleitung(name: string): string | null {
  if (!ANLEITUNGEN.includes(name)) return null;
  return name.startsWith("docs/") ? lies(name) : VORWORT + lies(skilldatei(name)).replace(/^---\n[^]*?\n---\n+/, "");
}
