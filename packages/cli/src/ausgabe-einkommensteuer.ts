import { type Einkommensteuer, alsText, tagAlsText } from "@steuern/rechenkern";
import { rechnung } from "./ausgabe-holding.ts";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

export const abschlusszeile = (cent: number): readonly [string, number] => (cent >= 0 ? ["Nachzahlung", cent] : ["Erstattung", -cent]);

type Zeile = readonly [string, number];

export function einkommensteuerText(e: Einkommensteuer): string {
  const [was, betrag] = abschlusszeile(e.abschluss.summeCent);
  const offen = e.eintragungen.some((x) => x.zeile === null);
  const zusammen = e.veranlagung === "zusammen";
  const tarif = e.kapital?.besteuerung === "tarif";
  const einkuenfte = e.personen.flatMap((p): Zeile[] => {
    const wer = zusammen ? `${p.name}: ` : "";
    const allein = p.beteiligungen.filter((b) => b.einkunftsart === "vermietung").reduce((s, b) => s - b.einkuenfteCent, p.vermietungCent ?? 0);
    return [[`${wer}Gewinn`, p.betrieb?.einkuenfteCent ?? 0], ...p.beteiligungen.map((b): Zeile => [`${wer}Anteil an ${b.name}`, b.einkuenfteCent]), [`${wer}${p.versorgungCent !== null ? "Lohn und Pension" : "Lohn"}`, p.lohnCent ?? 0], [`${wer}Rente`, p.renteCent ?? 0], [`${wer}Vermietung`, allein], [`${wer}Private Verkäufe`, p.privateVerkaeufeCent ?? 0], [`${wer}Krypto`, p.kryptoCent ?? 0]];
  });
  const kapitalCent = e.summeEinkuenfteCent - einkuenfte.reduce((s, [, c]) => s + c, 0);
  const r = e.angerechnet;
  const k = e.kirchensteuerKapital;
  return [
    `Einkommensteuer ${e.jahr}: ${e.name}`,
    "",
    `${was}: ${alsText(betrag)}`,
    ...(e.verluste && e.verluste.neuerVerlustCent > 0 ? [`Neuer Verlust ${e.jahr}: ${alsText(e.verluste.neuerVerlustCent)}. Was er zurückbringt, rechnet der Befehl „verluste“.`] : []),
    ...(k && k.restCent !== null ? ["Darin steckt die Kirchensteuer auf Kapitalerträge. Die übrige Kirchensteuer fehlt."] : []),
    `Abgabe bis ${tagAlsText(e.abgabefrist)}, ohne Steuerberatung. Was zu zahlen ist und bis wann, steht im Bescheid.`,
    ...(e.freiwilligBis ? [`Ist die Erklärung freiwillig, hast du bis ${tagAlsText(e.freiwilligBis)} Zeit.`] : []),
    ...e.warnungen.flatMap((w) => ["", `ACHTUNG: ${w}`]),
    ...rechnung("So entsteht das zu versteuernde Einkommen", [
      ...einkuenfte,
      ["Kapitalerträge im normalen Tarif", kapitalCent],
      ["Altersentlastungsbetrag", -e.altersentlastungCent],
      ["Entlastungsbetrag für Alleinerziehende", -e.alleinerziehendCent],
      [`Verlust aus ${e.verluste?.ruecktragAusJahr ?? ""}, zurückgetragen`, -(e.verluste?.ruecktragAbzugCent ?? 0)],
      ["Verlust aus früheren Jahren", -(e.verluste?.vortragAbzugCent ?? 0)],
      ["Altersvorsorge", -e.altersvorsorge.abziehbarCent],
      ["Kranken- und Pflegeversicherung und andere Versicherungen", -e.sonstigeVorsorge.abziehbarCent],
      ["Riester und Altersvorsorgedepot", -(e.anlageAv?.abzugCent ?? 0)],
      [e.uebrigeSonderausgaben.pauschbetrag ? "Pauschbetrag für Sonderausgaben" : "Weitere Sonderausgaben", -e.uebrigeSonderausgaben.abziehbarCent],
      ["Eigenes Denkmal oder Haus im Sanierungsgebiet", -e.denkmal.reduce((s, d) => s + d.abzugCent, 0)],
      ["Außergewöhnliche Belastungen", -e.belastungen.abziehbarCent],
      ["Pauschbeträge für Behinderung, Pflege und Ausbildung", -e.belastungen.pauschbetraegeCent],
      ["Kleine Nebeneinkünfte", -e.haerteausgleichCent],
      ["Freibeträge für Kinder", -e.kinder.reduce((s, k) => s + (k.freibetragBesser ? k.freibetragCent : 0), 0)],
    ], [["Zu versteuern, in vollen Euro", e.zuVersteuernCent]]),
    ...rechnung("Einkommensteuer", [
      [`Nach dem ${zusammen ? "Splittingtarif" : "Grundtarif"}`, e.tariflicheSteuerCent],
      ["Ausländische Steuer", -e.auslaendischeSteuerCent],
      ["Angerechnete Gewerbesteuer (§ 35 EStG)", -e.ermaessigungGewerbesteuerCent],
      ["Parteispenden und Wählervereinigungen (§ 34g EStG)", -e.ermaessigungParteispendenCent],
      ["Hilfe im Haushalt und Handwerker (§ 35a EStG)", -e.ermaessigungHaushaltCent],
      ["Kindergeld, weil der Freibetrag zählt", e.kindergeldCent],
      ["Zulage für die Altersvorsorge, weil der Abzug zählt", e.anlageAv?.zulageCent ?? 0],
      ["Kapitalerträge mit festem Satz", tarif ? 0 : e.kapital?.steuerCent ?? 0],
    ], [
      ["Festzusetzen", e.einkommensteuerCent],
      ...([["Lohnsteuer", 0 - r.lohnsteuerCent], ["Kapitalertragsteuer", 0 - r.kapitalertragsteuerCent]] as const).filter(([, c]) => c !== 0),
      ["Vorauszahlungen", 0 - r.vorauszahlungenCent],
      abschlusszeile(e.abschluss.einkommensteuerCent),
    ]),
    ...rechnung("Soli", [], [
      ["Festzusetzen", e.solidaritaetszuschlagCent],
      ...([["Vom Lohn einbehalten", 0 - r.soliLohnCent], ["Von Kapitalerträgen einbehalten", 0 - r.soliKapitalCent]] as const).filter(([, c]) => c !== 0),
      ["Vorauszahlungen", 0 - r.soliVorauszahlungenCent],
      abschlusszeile(e.abschluss.solidaritaetszuschlagCent),
    ]),
    ...(k && k.betragCent !== null && k.restCent !== null ? rechnung("Kirchensteuer auf Kapitalerträge", [], [
      [tarif ? `Kommt durch die Kapitalerträge dazu, ${k.satz} %` : `Festzusetzen, ${k.satz} % der festen Steuer`, k.betragCent],
      ["Von der Bank einbehalten", 0 - k.einbehaltenCent],
      abschlusszeile(k.restCent),
    ]) : []),
    "", "Was in „Mein ELSTER“ einzutragen ist, in vollen Euro. Dazu kommen die Anlagen mit eigenem Befehl, z. B. EÜR, N, V und KAP",
    ...tabelle(["Formular", "Zeile", "Kz", "Bezeichnung", "Eintrag"], e.eintragungen.map((x) => [x.formular, x.zeile === null ? "offen" : String(x.zeile), x.kennzahl ?? "offen", x.text, x.eingabe]), [1, 2, 4]),
    ...(offen ? ["„offen“ heißt: Die Zeile ist nicht am amtlichen Vordruck geprüft. Such das Feld nach der Bezeichnung."] : []),
    ...liste("Rechenweg:", e.rechenweg),
    ...liste("Nicht amtlich geklärt:", e.denkmal.flatMap((d) => d.offeneRechtsfragen.map((t) => `„${d.objekt}“: ${t}`))),
    ...liste("Hinweise:", e.hinweise),
    ...nichtUnterstuetzt(e.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
