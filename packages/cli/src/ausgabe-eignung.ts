import { type Abgabetag, type Eignung, type Fragebogen, type Themenergebnis, STUFEN, tagAlsText } from "@steuern/rechenkern";
import { liste } from "./ausgabe.ts";

const name = (t: Pick<Themenergebnis, "titel" | "jahr">): string => `${t.titel}, ${t.jahr}`;
const tag = (a: Abgabetag): string => `${tagAlsText(a.bis)}${a.vorbei ? " (schon vorbei)" : ""}`;
const fristText = (t: Themenergebnis): string => (t.frist ? `Abgabe ohne Steuerberatung bis ${tag(t.frist.ohneBeratung)}, mit Auftrag zur Erstellung bis ${tag(t.frist.mitBeratung)}` : t.ohneFristWeil ?? "");

export function fragebogenText(f: Fragebogen): string {
  const gruppe = (titel: string, fragen: readonly { nr: number; text: string }[]): string[] => (fragen.length > 0 ? ["", titel, ...fragen.map((x) => `${String(x.nr).padStart(3)}. ${x.text}`)] : []);
  const ohne = gruppe(`Brauchst du etwas davon? Dafür gibt es hier keinen Befehl (Stand ${f.ohneBefehl.stand}):`, f.ohneBefehl.fragen);
  if (f.auswahl) {
    return [
      "Kann ich das selbst machen? Schritt 1: Was brauchst du?",
      ...f.themen.flatMap((t) => ["", `${t.thema}: ${t.titel}, ${t.jahre.join(", ")}`, `  Für: ${t.fuerWen}`]),
      ...ohne,
      "", "Schritt 2: Die Fragen zu deinen Themen zeigt z. B. „pnpm steuern eignung --thema ustva --thema euer“.", "",
    ].join("\n");
  }
  return [
    "Kann ich das selbst machen? Schritt 2: Trifft etwas davon auf dich zu?",
    "", "Nenn die Nummern, die zutreffen oder die du brauchst, und die, bei denen du unsicher bist. Sätze, die nur sagen, was du selbst nachsiehst oder was ein anderer Befehl rechnet, zählen nicht.",
    ...f.themen.flatMap((t) => [
      "", `== ${t.thema}: ${t.titel} (Stand ${t.stand})`,
      ...gruppe("Dann bricht das Programm ab:", t.fragen.filter((x) => x.folge === "abbruch")),
      ...gruppe("Dann stimmt das Ergebnis nicht, und das Programm merkt es nicht immer:", t.fragen.filter((x) => x.folge === "falsch")),
    ]),
    ...ohne,
    "", "Zu den Fristen: Hat das Finanzamt dir einen eigenen Tag genannt? Hast du Land- und Forstwirtschaft? Hast du deine selbständige Tätigkeit in dem Jahr beendet?",
    "", "Datei zum Ausfüllen. Jedes null muss beantwortet sein. Passt nichts, schreib [] oder false:", "", JSON.stringify(f.vorlage, null, 2), "",
  ].join("\n");
}

const punkte = (t: Themenergebnis): string[] => [
  ...t.gruende,
  ...t.unklar.map((x) => `Du bist unsicher, klär das zuerst: ${x}`),
];

export function eignungText(e: Eignung): string {
  return [
    "Kann ich das selbst machen?",
    ...e.themen.flatMap((t) => [
      "", `${STUFEN[t.stufe]}: ${name(t)}`,
      ...punkte(t).map((p) => `- ${p}`),
      ...(t.stufe !== "pruefen" && t.auchKlaeren.length > 0 ? [`- Brauchst du davon etwas, prüf es auch: ${t.auchKlaeren.join("; ")}`] : []),
      ...(t.frist ? [`- ${fristText(t)}`] : [`- Frist: ${t.ohneFristWeil}`]),
    ]),
    ...(e.nichtHier.length > 0 ? ["", `${STUFEN.pruefen}, dafür gibt es hier keinen Befehl:`, ...e.nichtHier.map((x) => `- ${x}`)] : []),
    ...liste("Was die Stufen heißen:", [
      `${STUFEN.geht}: Nach deinen Antworten spricht nichts dagegen. Es kommt kein Steuerbetrag und keine Erklärung heraus.`,
      `${STUFEN.vorsicht}: Nach deinen Antworten spricht nichts dagegen. Prüf das Ergebnis selbst oder lass es einmal prüfen.`,
      `${STUFEN.pruefen}: Das Programm kann deinen Fall nicht richtig rechnen, oder etwas ist unklar. Frag eine Steuerberatung.`,
    ]),
    ...liste("Hinweise:", e.hinweise),
    ...liste("Quellen:", e.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...liste("Was dieser Fragebogen nicht kann:", e.nichtUnterstuetzt),
    "", "Unterlagen für eine einmalige Prüfung schreibt derselbe Befehl mit --paket.",
    "", "Einschätzung nach deinen Antworten, keine Steuerberatung. Dieses Programm sendet nichts.", "",
  ].join("\n");
}

export const PAKET_HINWEIS = [
  "Das Dokument enthält deine Daten. Speichere es außerhalb dieses Repos, z. B. in deinem Steuerordner.",
  "Lies alles, fülle die eckigen Klammern aus und gib es selbst weiter. Das Programm verschickt nichts.",
];

/** Der Zaun ist länger als jede Folge von Backticks im Text. Sonst könnte ein Name aus einer Datei ihn beenden. */
function block(text: string): string[] {
  const laengste = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const zaun = "`".repeat(laengste + 1);
  return [`${zaun}text`, text, zaun];
}

export function paketText(e: Eignung): string {
  const offen = e.themen.flatMap((t) => [
    ...(t.stufe === "pruefen" ? punkte(t) : []), ...t.fragen, ...t.belege.filter((b) => !b.vorhanden).map((b) => `Beleg fehlt: ${b.was}`),
  ].map((text) => `- [ ] ${name(t)}: ${text}`));
  return [
    "# Unterlagen für eine einmalige Prüfung",
    "", `Stand: ${tagAlsText(e.heute)}`,
    "", "Name und Kontakt: [bitte ausfüllen]",
    "", "Ich habe die Punkte unten selbst mit dem Programm „steuern“ vorbereitet. Bitte sagen Sie mir vor Beginn, ob Sie eine einmalige Prüfung übernehmen, was sie kostet und bis wann sie fertig ist.",
    "", "Das soll geprüft werden: [bitte ausfüllen]",
    "", "## 1. Zusammenfassung", "",
    ...e.themen.flatMap((t) => [`- **${name(t)}:** ${STUFEN[t.stufe]}${t.frist ? `. ${fristText(t)}` : ""}`]),
    ...e.nichtHier.map((x) => `- **${x}:** ${STUFEN.pruefen}, vom Programm nicht gerechnet`),
    "", "Die Stufen folgen aus meinen Antworten im Fragebogen des Programms. Sie sind keine fachliche Prüfung.",
    "", "## 2. Offene Fragen", "",
    ...(offen.length > 0 ? offen : ["Keine eingetragen."]),
    "", "## 3. Rechenweg",
    ...e.themen.flatMap((t) => ["", `### ${name(t)}`, "",
      ...(t.rechenweg !== null ? block(t.rechenweg) : [t.stufe === "pruefen" ? "Kein Ergebnis. Das Programm kann diesen Fall nicht richtig rechnen oder etwas ist noch unklar, siehe „Offene Fragen“." : "Noch nicht gerechnet."])]),
    "", "## 4. Belege",
    ...e.themen.flatMap((t) => ["", `### ${name(t)}`, "", ...(t.belege.length > 0 ? t.belege.map((b) => `- [${b.vorhanden ? "x" : " "}] ${b.was}`) : ["Keine eingetragen."])]),
    "", "## 5. Grenzen", "",
    "- Gerechnet hat das Programm unten in genau dieser Version. Gelesen hat es nur die Dateien mit meinen Angaben, nicht die Belege selbst.",
    ...[...new Set(e.themen.flatMap((t) => (t.stufe === "vorsicht" ? t.gruende : [])))].map((g) => `- ${g}`),
    "", "---", "",
  ].join("\n");
}
