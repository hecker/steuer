import { type Abgabetag, type Eignung, type Fragebogen, type Themenergebnis, STUFEN, tagAlsText } from "@steuern/rechenkern";
import { liste } from "./ausgabe.ts";

const name = (t: Pick<Themenergebnis, "titel" | "jahr">): string => `${t.titel}, ${t.jahr}`;
const tag = (a: Abgabetag): string => `${tagAlsText(a.bis)}${a.vorbei ? " (schon vorbei)" : ""}`;
const fristText = (t: Themenergebnis): string => (t.frist ? `Abgabe ohne Steuerberatung bis ${tag(t.frist.ohneBeratung)}, mit Auftrag zur Erstellung bis ${tag(t.frist.mitBeratung)}` : t.ohneFristWeil ?? "");

export function fragebogenText(f: Fragebogen): string {
  const buchstabe = (i: number): string => String.fromCharCode(97 + i);
  if (f.schritt === 1) {
    const wahl = (themen: readonly string[]): string => themen.map((t) => `--thema ${t}`).join(" ");
    return [
      "Kann ich das selbst machen? Schritt 1: Was brauchst du?",
      "", "Worum geht es, bei dir und bei einer gemeinsamen Erklärung auch bei deinem Partner? Nenn alles, was passt:", ...f.einstieg.map((e, i) => `   ${buchstabe(i)}. ${e.bereich}`), `   ${buchstabe(f.einstieg.length)}. Etwas anderes`,
      "", "Nur zu dem, was passt, geht es weiter:",
      ...f.einstieg.flatMap((e, i) => ["", `${buchstabe(i)}. ${e.frage}`, ...e.auswahl.map((a) => `   - ${a.text}: ${wahl(a.themen)}`)]),
      "", `${buchstabe(f.einstieg.length)}. Brauchst du etwas davon? Dafür gibt es hier keinen Befehl. Es gehört später unter „anderes“:`, ...f.ohneBefehl.map((x) => `   - ${x}`),
      "", "Oder fragst du „Lohnt sich das?“, „Privat oder Firma?“ oder „Was ist günstiger?“ Dafür gibt es Vergleiche mit deinen Annahmen, ohne Empfehlung:",
      ...f.vergleiche.flatMap((v) => ["", `   ${v.titel}: pnpm steuern ${v.thema}`, `   Fragen wie: ${v.fragen.join(" ")}`, `   Passt, wenn: ${v.passtWenn}`, "   Das ändert das Ergebnis am ehesten:", ...v.zuerstFragen.map((z) => `   - ${z}`)]),
      "", "Keinen Vergleich gibt es für:", ...f.ohneVergleich.map((o) => `   - ${o.frage} Stattdessen: ${o.stattdessen} ${wahl(o.themen)}`),
      "   - jede andere Frage dieser Art, die oben nicht steht",
      "", "Schritt 2: Häng die passenden Themen an, jedes einmal, z. B. „pnpm steuern eignung --thema anlage-n --thema est“.", "",
    ].join("\n");
  }
  const fragen = f.fragen.flatMap((q, i) => ["", `${i + 1}. ${q.titel} [${q.id}]`, ...(q.punkte === null ? ["   Ja, wenn eines davon stimmt:", ...(q.jaWenn ?? []).map((t) => `   - ${t}`)] : q.punkte.map((p) => `   ${p.buchstabe}. ${p.text}`))]);
  if (f.schritt === 3) {
    return [
      "Kann ich das selbst machen? Schritt 3: Was genau trifft zu?", ...fragen,
      "", "Ersetz in deiner Datei hinter der Kennung das \"ja\" durch die Buchstaben, die zutreffen, z. B. [\"a\"], bei Unsicherheit mit Fragezeichen, z. B. [\"a?\"]. Passt nichts, schreib [].", "",
    ].join("\n");
  }
  const fehlt = f.themen.filter((t) => t.brauchtAuch.length > 0).map((t) => `${t.thema} nutzt auch Zahlen aus: ${t.brauchtAuch.join(", ")}. Hast du in Schritt 1 davon etwas genannt, nimm es dazu.`);
  return [
    "Kann ich das selbst machen? Schritt 2: Trifft davon etwas zu?",
    "", ...f.themen.map((t) => `${t.thema}: ${t.titel}, ${t.jahre.join(", ")}${t.jahrGemeint === null ? "" : `. ${t.jahrGemeint}`}`), ...(fehlt.length > 0 ? ["", ...fehlt] : []),
    ...fragen,
    "", "Datei zum Ausfüllen. Auf Fragen mit „Ja, wenn“ antworte \"nein\", \"ja\" oder \"weiß nicht\". Zu jedem Ja zeigt derselbe Aufruf mit „--ja <Kennung>“ die Einzelheiten. Bei Listen mit Buchstaben nenn die, die zutreffen, z. B. [\"a\"], bei Unsicherheit [\"a?\"], sonst []:", "", JSON.stringify(f.vorlage, null, 2), "",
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
      ...(t.rechenweg !== null ? [`Gerechnet mit: ${t.dateien.map((d) => d.split(/[\\/]/).at(-1)).join(", ")}. Bitte mitgeben, sonst lassen sich die einzelnen Angaben nicht nachprüfen.`, "", ...block(t.rechenweg)] : [t.stufe === "pruefen" ? "Kein Ergebnis. Das Programm kann diesen Fall nicht richtig rechnen oder etwas ist noch unklar, siehe „Offene Fragen“." : "Noch nicht gerechnet."])]),
    "", "## 4. Belege",
    ...e.themen.flatMap((t) => ["", `### ${name(t)}`, "", ...(t.belege.length > 0 ? t.belege.map((b) => `- [${b.vorhanden ? "x" : " "}] ${b.was}`) : ["Keine eingetragen."])]),
    "", "## 5. Grenzen", "",
    "- Gerechnet hat das Programm unten in genau dieser Version. Gelesen hat es nur die Dateien mit meinen Angaben, nicht die Belege selbst.",
    ...[...new Set(e.themen.flatMap((t) => (t.stufe === "vorsicht" ? t.gruende : [])))].map((g) => `- ${g}`),
    "- Was das Programm sonst nicht ausrechnet oder liefert, zeigt „pnpm steuern umfang“.",
    "", "---", "",
  ].join("\n");
}
