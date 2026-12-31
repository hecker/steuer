import { type Tag, jahrVon, monatsende, monatVon, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, prozent } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { AUSGABE_FAELLE, type Anlage, EINNAHME_FAELLE, type Firma, type Verkauf } from "./format.ts";

/** Hat das Gut beim Kauf zum Vorsteuerabzug berechtigt? Gefragt ist nach dem Recht, deshalb zählt auch § 13b-Steuer. */
export function mitVorsteuer(firma: Firma, b: Anlage): boolean {
  return firma.umsatzsteuer !== "kleinunternehmer" && b.vorsteuerabzug && AUSGABE_FAELLE[b.steuerfall] > 0 && b.gemischteNutzung?.umsatzsteuer !== "keine";
}

/** Gehört das Gut in der Einkommensteuer zum Betrieb? */
export const imBetrieb = (b: Anlage): boolean => b.gemischteNutzung?.einkommensteuer !== "privat";

export interface Entnahmesteuer {
  satz: number;
  /** heutiger Einkaufspreis, bei anteiliger Zuordnung nur der zugeordnete Teil (§ 10 Abs. 4 Satz 1 Nr. 1 UStG) */
  grundlage: Cent;
  steuer: Cent;
}

/** Umsatzsteuer auf die Entnahme (§ 3 Abs. 1b Satz 1 Nr. 1 und Satz 2 UStG), nur bei Recht auf Vorsteuer. */
export function entnahmesteuer(firma: Firma, b: Anlage): Entnahmesteuer | null {
  if (b.abgang?.art !== "entnahme" || !mitVorsteuer(firma, b)) return null;
  const satz = AUSGABE_FAELLE[b.steuerfall];
  const grundlage = prozent(b.abgang.einkaufspreis ?? 0, b.gemischteNutzung?.umsatzsteuerProzent ?? 100);
  return { satz, grundlage, steuer: prozent(grundlage, satz) };
}

/** Der Verkauf in der Form einer Einnahme. So gelten dieselben Regeln für Kennzahl und Zeitraum. */
export const alsEinnahme = (b: Anlage, v: Verkauf) => ({
  id: b.id, netto: v.netto, steuerfall: v.steuerfall, leistungsdatum: v.datum, rechnungsdatum: v.rechnungsdatum ?? v.datum, zahlungsdatum: v.zahlungsdatum, korrektur: false, rechnungBezahlt: null,
});

export const verkaufspreis = (v: Verkauf): Cent => v.netto + v.steuer + v.nichtSteuerbar;

/** Letzter Tag, für den private Nutzung noch versteuert wird: Der Monat des Abgangs zählt erst ab dem 16. (§ 45 UStDV entsprechend). */
export function letzteNutzung(b: Anlage): Tag | null {
  if (!b.abgang) return null;
  return monatsende(b.abgang.datum, Number(b.abgang.datum.slice(8)) >= 16 ? 0 : -1);
}

/** Zeitraum, in dem ein Verkauf den Vorsteuerabzug aus dem Kauf noch ändern kann (§ 15a Abs. 1 und 5 UStG, § 45 UStDV). */
function imBerichtigungszeitraum(b: Anlage, datum: Tag, hoechstens: number): boolean {
  const jahre = b.abschreibung === "linear" ? Math.min(b.nutzungsdauerJahre ?? hoechstens, hoechstens) : hoechstens;
  return datum <= zeitraumende(b, jahre);
}

/** Letzter Tag eines Zeitraums ab dem Kauf. Ab dem 17. beginnt er erst im Folgemonat (§ 45 UStDV). */
function zeitraumende(b: Anlage, jahre: number): Tag {
  const start = Number(b.leistungsdatum.slice(8)) <= 16 ? 0 : 1;
  return monatsende(tag(jahrVon(b.leistungsdatum), monatVon(b.leistungsdatum), 1), start + jahre * 12 - 1);
}

/** Prüft die Angaben zu Verkauf, Entnahme, Verschrottung oder Verlust. */
export function pruefeAbgang(firma: Firma, b: Anlage, jahr: number, fehler: string[], hinweise: string[]): void {
  const a = b.abgang;
  if (!a) return;
  const melde = (text: string): void => { fehler.push(`Buchung „${b.id}“, „abgang“: ${text}`); };
  const hinweis = (text: string): void => { hinweise.push(`„${b.id}“: ${text}`); };
  const g = b.gemischteNutzung;
  const abgangsjahr = jahrVon(a.datum);

  if (a.datum < b.leistungsdatum) melde(`Der Abgang am ${tagAlsText(a.datum)} liegt vor dem Kauf am ${tagAlsText(b.leistungsdatum)}.`);
  if (abgangsjahr < jahr && (b.buchwertVorjahr ?? 0) > 0) melde(`Das Gut ist schon ${abgangsjahr} weg, hat laut „buchwertVorjahr“ aber Ende ${jahr - 1} noch einen Wert. Beides zusammen geht nicht.`);
  if (abgangsjahr > jahr) hinweis(`Der Abgang ist erst ${abgangsjahr}. ${jahr} zählt noch die volle Abschreibung, Restbuchwert und Entnahme zählen ${abgangsjahr}.`);
  if (abgangsjahr < jahr && !(a.art === "verkauf" && (a.zahlungsdatum === null || jahrVon(a.zahlungsdatum) >= jahr)) && !(b.zahlungsdatum === null || jahrVon(b.zahlungsdatum) >= jahr)) {
    hinweis(`Schon ${abgangsjahr} abgegangen, ${jahr} zählt nichts mehr. Das Gut kann aus dieser Datei.`);
  }

  if ((firma.rechtsform === "ug" || firma.rechtsform === "gmbh") && (a.art === "entnahme" || (a.art === "verlust" && a.beiPrivaterNutzung))) {
    melde("Eine private Entnahme oder Nutzung gibt es bei UG und GmbH nicht. Dort gelten andere Regeln (Lohn oder verdeckte Gewinnausschüttung). Nicht unterstützt.");
    return;
  }

  if (a.art === "entnahme") {
    if (!imBetrieb(b) && g?.umsatzsteuer === "keine") {
      melde("Das Gerät gehört dir in Einkommensteuer und Umsatzsteuer schon privat. Es kann nicht entnommen werden.");
      return;
    }
    if (imBetrieb(b) && a.teilwert === null) melde("„teilwert“ fehlt: Was ist das Gut am Tag der Entnahme für den Betrieb wert?");
    if (!imBetrieb(b) && a.teilwert !== null) hinweis("„teilwert“ wird nicht gebraucht, weil das Gerät in der Einkommensteuer dir privat gehört.");
    if (!mitVorsteuer(firma, b)) {
      if (a.einkaufspreis !== null) hinweis("„einkaufspreis“ wird nicht gebraucht. Er zählt nur, wenn aus dem Kauf Vorsteuer abziehbar war.");
      if (firma.umsatzsteuer !== "kleinunternehmer") hinweis("Die Entnahme kostet keine Umsatzsteuer, weil aus dem Kauf keine Vorsteuer abziehbar war (§ 3 Abs. 1b Satz 2 UStG).");
    } else if (b.gruppe === "immateriell") {
      melde("Die Entnahme von Software mit Vorsteuerabzug wird nicht unterstützt. Ob und wie dafür Umsatzsteuer anfällt, ist hier nicht belegt (§ 3 Abs. 1b und 9a, § 15a Abs. 4 UStG).");
    } else if (a.einkaufspreis !== null) {
      if (g?.umsatzsteuer === "anteilig") hinweis(`Umsatzsteuer fällt nur auf ${g.umsatzsteuerProzent} % des Einkaufspreises an: auf den Teil, den du beim Kauf dem Unternehmen zugeordnet hast. Der Umsatzsteuer-Anwendungserlass (Abschnitt 15.2c) sagt das ausdrücklich nur für Grundstücke.`);
    } else {
      melde("„einkaufspreis“ fehlt: Was würde ein gleiches, gleich altes Gut am Tag der Entnahme im Einkauf kosten, ohne Umsatzsteuer? Darauf fällt Umsatzsteuer an, weil du beim Kauf Vorsteuer abziehen durftest.");
    }
  }

  if (a.art === "verkauf") pruefeVerkauf(firma, b, a, jahr, melde, hinweis);

  if (g?.umsatzsteuer === "ganz" && g.verteilungJahre !== null && abgangsjahr === jahr && a.datum <= zeitraumende(b, g.verteilungJahre)) {
    hinweis(`Die private Nutzung wird ${letzteNutzung(b) === monatsende(a.datum) ? "einschließlich" : "ohne"} ${a.datum.slice(5, 7)}/${abgangsjahr} versteuert. Das Programm zählt den Monat des Abgangs ab dem 16. mit, wie § 45 UStDV es für ähnliche Fälle vorsieht. Ausdrücklich geregelt ist es nicht.`);
  }

  if (firma.umsatzsteuer === "kleinunternehmer" && jahrVon(b.leistungsdatum) < jahr && b.steuer !== 0) {
    hinweis("Gerechnet ist so, als warst du schon beim Kauf Kleinunternehmer. Hast du damals Vorsteuer abgezogen, stimmen Restbuchwert und Umsatzsteuer nicht. Dieser Wechsel wird nicht unterstützt (§ 15a UStG).");
  }
  if (g && a.art === "verlust" && !a.beiPrivaterNutzung && !imBetrieb(b)) {
    hinweis("Das Gerät gehört dir privat, deshalb zählt kein Restwert. Ging es bei der Arbeit kaputt, kann ein Teil trotzdem abziehbar sein (H 7.4 EStH, AfaA). Das rechnet das Programm nicht.");
  }
  if (a.art === "verlust") {
    hinweis(a.beiPrivaterNutzung
      ? "Zahlt eine Versicherung, ist nur der Teil über dem Restbuchwert eine Betriebseinnahme (R 4.7 Abs. 1 Satz 5 EStR). Buch ihn als „einnahme“ mit „kein-umsatz“."
      : "Zahlt eine Versicherung oder der Verursacher Schadensersatz, ist das eine eigene „einnahme“ mit „kein-umsatz“.");
  }
}

function pruefeVerkauf(firma: Firma, b: Anlage, v: Verkauf, jahr: number, melde: (text: string) => void, hinweis: (text: string) => void): void {
  const g = b.gemischteNutzung;
  const vorsteuer = mitVorsteuer(firma, b);
  const vorsteuerMoeglich = b.vorsteuerabzug && AUSGABE_FAELLE[b.steuerfall] > 0;

  if (firma.umsatzsteuer === "kleinunternehmer") {
    if (v.steuerfall !== "kleinunternehmer" && !(v.steuerfall === "kein-umsatz" && g)) melde(`Der Steuerfall „${v.steuerfall}“ passt nicht zu Kleinunternehmern. Bitte „kleinunternehmer“ eintragen.`);
  } else if (v.steuerfall === "kleinunternehmer") {
    melde("Der Steuerfall „kleinunternehmer“ passt nicht zur Firma.");
  } else if (v.steuerfall === "kein-umsatz" && g?.umsatzsteuer !== "keine") {
    melde("„kein-umsatz“ passt nur zu Geräten, die in der Umsatzsteuer privat geblieben sind („gemischteNutzung“ mit „umsatzsteuer“: „keine“). Der Verkauf aus dem Unternehmen ist ein Umsatz, meist „regel-19“.");
  } else if (v.steuerfall !== "kein-umsatz" && g?.umsatzsteuer === "keine" && vorsteuerMoeglich) {
    melde("Das Gerät ist in der Umsatzsteuer privat geblieben („umsatzsteuer“: „keine“, obwohl Vorsteuer möglich war). Der Verkauf ist dann kein Umsatz: bitte „kein-umsatz“ und den vollen Preis eintragen. Steht Umsatzsteuer auf deiner Rechnung, schuldest du sie trotzdem (§ 14c UStG). Das wird nicht unterstützt.");
  } else if (v.steuerfall === "steuerfrei-ohne-vorsteuer" && !vorsteuer) {
    hinweis("Steuerfrei ist der Verkauf nur, wenn du das Gut ausschließlich für steuerfreie Umsätze genutzt hast (§ 4 Nr. 28 UStG). Dass du es ohne Umsatzsteuer gekauft hast, reicht nicht.");
  } else if (v.steuerfall === "steuerfrei-ohne-vorsteuer") {
    melde("Steuerfrei ist der Verkauf nur, wenn aus dem Kauf keine Vorsteuer abziehbar war (§ 4 Nr. 28 UStG). Hier war sie abziehbar. Hat sich die Nutzung seitdem geändert, geht es um eine Berichtigung nach § 15a UStG. Sie wird nicht unterstützt.");
  }
  if (v.steuerfall === "eu-lieferung" && b.gruppe === "immateriell") melde("Software ist umsatzsteuerlich meist eine Dienstleistung. Bitte „eu-leistung“ eintragen.");
  if (v.steuerfall === "eu-leistung" && b.gruppe !== "immateriell") melde("Ein Gegenstand ist eine Lieferung. Bitte „eu-lieferung“ eintragen.");
  if (firma.umsatzsteuer !== "kleinunternehmer" && g?.umsatzsteuer === "keine" && !vorsteuerMoeglich) {
    hinweis(v.steuerfall === "kein-umsatz"
      ? "Gerechnet ohne Umsatzsteuer, weil das Gerät laut Datei nicht zum Unternehmen gehört. Hast du es dem Unternehmen zugeordnet, ist der Verkauf ein Umsatz."
      : "Gerechnet als Umsatz, das Gerät gehört also in der Umsatzsteuer zum Unternehmen. Ist es dort privat geblieben, passt „kein-umsatz“.");
  }
  const satz = EINNAHME_FAELLE[v.steuerfall];
  if (satz > 0 && AUSGABE_FAELLE[b.steuerfall] > 0 && satz !== AUSGABE_FAELLE[b.steuerfall]) hinweis(`Gekauft mit ${AUSGABE_FAELLE[b.steuerfall]} %, verkauft mit ${satz} % Umsatzsteuer. Bitte den Satz prüfen.`);

  pruefeBerichtigung(firma, b, v, jahr, melde);

  if (g?.umsatzsteuer === "anteilig") {
    hinweis(`Nur ${g.umsatzsteuerProzent} % des Preises sind ein Umsatz: der Teil, den du beim Kauf dem Unternehmen zugeordnet hast. Weise auch nur dafür Umsatzsteuer aus, sonst schuldest du mehr (§ 14c UStG). Der Umsatzsteuer-Anwendungserlass (Abschnitt 15.2c) sagt das ausdrücklich nur für Grundstücke.`);
  }
  if (v.zahlungsdatum === null) hinweis(`Der Verkaufspreis von ${alsText(verkaufspreis(v))} ist noch nicht bezahlt. Als Einnahme zählt er erst bei Zahlung.`);
  else if (jahrVon(v.zahlungsdatum) !== jahrVon(v.datum)) {
    hinweis(`Der Verkaufspreis zählt ${jahrVon(v.zahlungsdatum)}, im Jahr der Zahlung, der Restbuchwert ${jahrVon(v.datum)}, im Jahr des Verkaufs (H 4.5 (2) und (3) EStH). Lass das Gut in den Dateien beider Jahre.`);
  }
}

/** War die Vorsteuer beim Kauf ausgeschlossen und ist der Verkauf steuerpflichtig, kann ein Teil nachträglich abziehbar sein (§ 15a Abs. 8 UStG). */
function pruefeBerichtigung(firma: Firma, b: Anlage, v: Verkauf, jahr: number, melde: (text: string) => void): void {
  const wissen = ladeWissen("umsatzsteuer", jahr);
  const ohneAbzug = firma.umsatzsteuer !== "kleinunternehmer" && b.steuer > 0 && !b.vorsteuerabzug;
  if (!ohneAbzug) {
    if (v.keineVorsteuerWeil !== null) melde("„keineVorsteuerWeil“ passt nur, wenn auf der Kaufrechnung Umsatzsteuer steht und du sie nicht abziehen durftest („vorsteuerabzug“: false).");
    return;
  }
  const grenze = wissen.wert("berichtigungAb");
  if (b.steuer <= grenze || v.steuerfall === "steuerfrei-ohne-vorsteuer" || v.steuerfall === "kein-umsatz" || !imBerichtigungszeitraum(b, v.datum, wissen.wert("wertabgabeJahre"))) return;
  if (v.keineVorsteuerWeil === null) {
    melde(`„keineVorsteuerWeil“ fehlt: Beim Kauf wurden ${alsText(b.steuer)} Vorsteuer nicht abgezogen. Warum? „rechnung“, wenn nur die Rechnung nicht reichte. „andere-gruende“, z. B. wegen steuerfreier Umsätze oder als Kleinunternehmer.`);
  } else if (v.keineVorsteuerWeil === "andere-gruende") {
    melde(`Durch den Verkauf kann ein Teil der Vorsteuer von ${alsText(b.steuer)} nachträglich abziehbar sein (§ 15a Abs. 8 UStG, mehr als ${alsText(grenze)} Vorsteuer). Diese Berichtigung wird nicht unterstützt.`);
  }
}
