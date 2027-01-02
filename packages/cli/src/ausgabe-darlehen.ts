import { type Darlehensergebnis, type Darlehensjahr, type Pruefstand, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const STAND: Record<Pruefstand, string> = { "liegt-vor": "liegt vor", fehlt: "fehlt", klaeren: "klären", entfaellt: "nicht nötig" };
/** Ein Plan mit mehr Zeilen zeigt nur Anfang und Ende. Alles steht in --json. */
const HOECHSTENS = 36;

function plan(e: Darlehensergebnis): string[] {
  const { zeilen, betragCent, berechnet, zinsenCent } = e.plan;
  const zeige = (ab: number, bis?: number) => zeilen.slice(ab, bis).map((z, i) => [String((ab < 0 ? zeilen.length + ab : ab) + i + 1), tagAlsText(z.faellig), tagAlsText(z.zahlbarBis), alsText(z.zinsenCent), alsText(z.tilgungCent), alsText(z.zahlungCent), alsText(z.restCent)]);
  const lang = zeilen.length > HOECHSTENS;
  return [
    "", "Tilgungsplan",
    ...(betragCent === null ? [] : [`${berechnet ? "Aus der Laufzeit gerechnet" : "Vereinbart"}: ${alsText(betragCent)} je Zahlung`]),
    ...(zeilen.length === 0 ? ["Bis Jahresende ist nichts fällig."] : tabelle(["Nr.", "Fällig", "Zahlbar bis", "Zinsen", "Tilgung", "Zahlung", "Noch offen"], lang ? [...zeige(0, 12), ["…"], ...zeige(-12)] : zeige(0), [0, 3, 4, 5, 6])),
    ...(lang ? [`${zeilen.length} Zahlungen. Alle stehen in der Ausgabe mit --json.`] : []),
    ...(zeilen.length === 0 ? [] : [`Zinsen in diesem Plan zusammen: ${alsText(zinsenCent)}`]),
    ...(zeilen.some((z) => z.faellig !== z.zahlbarBis) ? ["Fällt ein Zahlungstag auf Samstag, Sonntag oder einen Feiertag, reicht der nächste Werktag (§ 193 BGB)."] : []),
  ];
}

const jahre = (zeilen: readonly Darlehensjahr[]): string[] => tabelle(["Jahr", "Zinsen", "Offen am 31.12."], zeilen.map((j) => [String(j.jahr), alsText(j.zinsenEntstandenCent), alsText(j.kapitalEndeCent)]), [1, 2]);

export function darlehenText(e: Darlehensergebnis): string {
  const j = e.jahreswerte;
  const s = e.steuer;
  return [
    `${e.fallText} ${e.jahr}: ${e.name}`,
    `${e.geber} leiht ${e.nehmer} ${alsText(e.auszahlungenCent)} zu ${e.zinssatz} im Jahr`,
    "", ...tabelle([`Jahr ${e.jahr}${e.nurPlan ? ", nach Plan" : ""}`, ""], [
      ["Offenes Darlehen am Jahresanfang", alsText(j.kapitalAnfangCent)], ["Offenes Darlehen am Jahresende", alsText(j.kapitalEndeCent)],
      ["Zinsen für dieses Jahr", alsText(j.zinsenEntstandenCent)], [e.nurPlan ? "In diesem Jahr fällige Zinsen" : "In diesem Jahr gezahlte Zinsen", alsText(j.zinsenGezahltCent)],
      ...(j.zinsenErlassenCent === 0 ? [] : [["In diesem Jahr erlassene Zinsen", alsText(j.zinsenErlassenCent)] as [string, string]]),
      ["Offene Zinsen am Jahresende", alsText(j.zinsenOffenEndeCent)],
    ], [1]),
    "", "Wer versteuert die Zinsen?", s.text,
    ...(s.weg === "keine-zinsen" ? [] : [`Zinsen, die ${e.jahr} zählen: ${s.zinsenCent === null ? "offen" : alsText(s.zinsenCent)}`]),
    ...(s.steuerCent === null || s.solidaritaetszuschlagCent === null ? [] : [`Darauf höchstens ${alsText(s.steuerCent)} Steuer und ${alsText(s.solidaritaetszuschlagCent)} Soli, ohne Sparer-Pauschbetrag und ohne Kirchensteuer`]),
    `Geldnehmer: ${s.nehmer}`,
    ...(e.ausfall ? [
      "", "Das Geld ist endgültig verloren", e.ausfall.text, "",
      ...tabelle(["Verlust des Geldgebers", "Euro"], ([["Verlust bei den Kapitalerträgen", e.ausfall.paragraf20], ["Höhere Anschaffungskosten der Anteile", e.ausfall.paragraf17], ["Zählt nicht", e.ausfall.zaehltNicht]] as const).filter(([, cent]) => cent !== 0).map(([text, cent]) => [text, alsText(cent)]), [1]),
    ] : []),
    ...liste("Warnungen:", e.warnungen),
    "", "Hält das Darlehen dem Vergleich mit Fremden stand?",
    ...e.fremdvergleich.map((p) => `- ${p.punkt}: ${STAND[p.stand]}. ${p.text}`),
    ...liste("Nicht pünktlich oder nicht vollständig gezahlt:", e.rueckstaende.map((r) => `fällig ${tagAlsText(r.faellig)}, zahlbar bis ${tagAlsText(r.zahlbarBis)}: ${r.erfuelltAm ? `erst am ${tagAlsText(r.erfuelltAm)} vollständig` : "bis heute nicht vollständig"}`)),
    ...(e.zinsvorteil ? [
      "", "Niedrige oder keine Zinsen: möglicher Wert einer Schenkung", e.zinsvorteil.text,
      ...(e.zinsvorteil.varianten.length === 0 ? [] : tabelle(["Vergleich mit", "Vorteil im Jahr", e.zinsvorteil.genau ? "Wert" : "Wert höchstens", ""], e.zinsvorteil.varianten.map((v) => [v.vergleich, alsText(v.jahresvorteilCent), alsText(v.wertCent), v.grund]), [1, 2])),
      ...(e.zinsvorteil.varianten.length === 0 ? [] : [`Steuer und Frist für die Anzeige rechnet „pnpm steuern schenkung“: den Wert unter „positionen“ eintragen, als Tag „am“ den ${tagAlsText(e.zinsvorteil.am)}. Die Frist läuft ab der Auszahlung.`]),
    ] : []),
    ...plan(e),
    ...(e.planjahre.length > 1 ? ["", "Je Jahr nach dem Plan", ...jahre(e.planjahre)] : []),
    ...(e.holdingdatei ? ["", "Für die Holdingdatei (Befehl „holding“):", `„darlehen“: ${JSON.stringify(e.holdingdatei.darlehen)}`, ...e.holdingdatei.vorgaenge.map((v) => `„vorgaenge“: ${JSON.stringify(v)}`)] : []),
    ...(e.abschlussdatei ? [
      "", "Für die Abschlussdatei (Befehl „gmbh“):", `„darlehen“: ${JSON.stringify(e.abschlussdatei.darlehen)}`,
      ...(e.abschlussdatei.zinsaufwandCent === 0 ? [] : [`In die Buchungsdatei gehören ${alsText(e.abschlussdatei.zinsaufwandCent)} Zinsen als Ausgabe, Kategorie „schuldzinsenUebrige“. Davon sind am Jahresende ${alsText(e.abschlussdatei.davonOffenCent)} noch nicht gezahlt${e.jahreswerte.zinsenErlassenCent > 0 ? " oder wurden erlassen" : ""} („zahlungsdatum“: null).`]),
    ] : []),
    ...liste("Hinweise:", e.hinweise),
    ...liste("Quellen:", e.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(e.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
