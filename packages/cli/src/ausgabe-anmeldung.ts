import { type Anmeldungsergebnis, SteuernFehler, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt } from "./ausgabe.ts";

const RHYTHMUS = { monat: "jeden Monat", quartal: "je Quartal", keine: "keine, solange du Kleinunternehmer bist und keine Steuer für Einkäufe im Ausland schuldest" } as const;
const LOHN = { Monat: "jeden Monat", Quartal: "je Quartal", Jahr: "einmal im Jahr", keine: "" } as const;

function felder(a: Anmeldungsergebnis): string[] {
  let abschnitt = "";
  return a.felder.flatMap((f) => {
    const kopf = f.abschnitt === abschnitt ? [] : ["", f.abschnitt];
    abschnitt = f.abschnitt;
    return [...kopf, `- ${f.feld}: ${f.eintrag ?? "[selbst eintragen]"}`, ...(f.erklaerung ? [`  ${f.erklaerung}`] : [])];
  });
}

export function anmeldungText(a: Anmeldungsergebnis): string {
  const v = a.voranmeldung;
  return [
    `Anmeldung beim Finanzamt: ${a.name}`, "",
    ...(a.warnung ? [a.warnung, ""] : []),
    `Fragebogen abschicken bis ${tagAlsText(a.frist.bis)}. ${a.frist.grund}`,
    `Umsatzsteuer-Voranmeldung: ${RHYTHMUS[v.rhythmus]}${v.ersteFrist ? `, zuerst für ${v.ersteFrist.zeitraum} bis ${tagAlsText(v.ersteFrist.bis)}` : ""}`,
    `  ${v.grund}`,
    ...(a.lohnsteuer?.rhythmus === "keine" ? ["Lohnsteuer-Anmeldung: keine, solange du nur Minijobs mit 2 % Pauschsteuer hast. Sag das dem Finanzamt."]
      : a.lohnsteuer ? [`Lohnsteuer-Anmeldung: ${LOHN[a.lohnsteuer.rhythmus]}, bei ${alsText(a.lohnsteuer.jahresbetragCent)} Lohnsteuer im Jahr`] : []),
    ...(a.ustId.length > 0 ? liste("Umsatzsteuer-Identifikationsnummer:", a.ustId) : []),
    ...(a.brief ? ["", "Vorlage für das Schreiben: derselbe Befehl mit --schreiben"] : []),
    "", "Der Fragebogen Feld für Feld. Prüf jeden Eintrag, bevor du ihn übernimmst.",
    ...felder(a),
    ...liste("Hinweise:", a.hinweise),
    ...liste("Offen, nicht amtlich geklärt:", a.offeneRechtsfragen),
    ...liste("Quellen:", a.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(a.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}

export function anmeldungBriefText(a: Anmeldungsergebnis): string {
  if (!a.brief) throw new SteuernFehler("Nach deinen Angaben ist kein Schreiben nötig. Ohne --schreiben steht, was jetzt zu tun ist.");
  const strich = "-".repeat(60);
  return ["Vorlage, nur verwenden, wenn jeder Satz stimmt. Die eckigen Klammern füllst du selbst aus und schickst das Schreiben selbst ab.", "", strich, a.brief, strich, ...SCHLUSS, ""].join("\n");
}
