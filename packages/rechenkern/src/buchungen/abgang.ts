import { type Tag, jahrVon, monatsende, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, prozent } from "../gemeinsam/geld.ts";
import { ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { AUSGABE_FAELLE, type Anlage, EINNAHME_FAELLE, type Entnahme, type Firma, type Verkauf } from "./format.ts";
import { berichtigung, kleinBeimKauf, vielleichtSpaeterGenutzt, vorsteuerAusWechsel, zeitraumende } from "./kaufstatus.ts";

/** Hat das Gut beim Kauf zum Vorsteuerabzug berechtigt? Gefragt ist nach dem Recht, deshalb zählt auch § 13b-Steuer. */
export function mitVorsteuer(firma: Firma, b: Anlage): boolean {
  return !kleinBeimKauf(firma, b) && b.vorsteuerabzug && AUSGABE_FAELLE[b.steuerfall] > 0 && b.gemischteNutzung?.umsatzsteuer !== "keine";
}

/** Gehört das Gut in der Einkommensteuer zum Betrieb? */
export const imBetrieb = (b: Anlage): boolean => b.gemischteNutzung?.einkommensteuer !== "privat";

export interface Entnahmesteuer {
  satz: number;
  /** heutiger Einkaufspreis, bei anteiliger Zuordnung nur der zugeordnete Teil (§ 10 Abs. 4 Satz 1 Nr. 1 UStG) */
  grundlage: Cent;
  steuer: Cent;
}

/** Umsatzsteuer auf die Entnahme (§ 3 Abs. 1b Satz 1 Nr. 1 und Satz 2 UStG), nur bei Recht auf Vorsteuer. Kleinunternehmer sind befreit. */
export function entnahmesteuer(firma: Firma, b: Anlage): Entnahmesteuer | null {
  if (b.abgang?.art !== "entnahme" || firma.umsatzsteuer === "kleinunternehmer" || !mitVorsteuer(firma, b)) return null;
  const satz = AUSGABE_FAELLE[b.steuerfall];
  const grundlage = prozent(b.abgang.einkaufspreis ?? 0, b.gemischteNutzung?.umsatzsteuerProzent ?? 100);
  return { satz, grundlage, steuer: prozent(grundlage, satz) };
}

/** Der Verkauf in der Form einer Einnahme. So gelten dieselben Regeln für Kennzahl, Zeitraum und Zusammenfassende Meldung. */
export const alsEinnahme = (b: Anlage, v: Verkauf) => ({
  id: b.id, netto: v.netto, steuerfall: v.steuerfall, ustIdKunde: v.ustIdKunde, leistungsdatum: v.datum, rechnungsdatum: v.rechnungsdatum ?? v.datum, zahlungsdatum: v.zahlungsdatum, korrektur: false, rechnungBezahlt: null,
});

export const verkaufspreis = (v: Verkauf): Cent => v.netto + v.steuer + v.nichtSteuerbar;

/** Letzter Tag, für den private Nutzung noch versteuert wird: Der Monat des Abgangs zählt erst ab dem 16. (§ 45 UStDV entsprechend). */
export function letzteNutzung(b: Anlage): Tag | null {
  if (!b.abgang) return null;
  return monatsende(b.abgang.datum, Number(b.abgang.datum.slice(8)) >= 16 ? 0 : -1);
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
  if (abgangsjahr < jahr && !(a.art === "verkauf" && (a.zahlungsdatum === null || jahrVon(a.zahlungsdatum) >= jahr || (a.rechnungsdatum !== null && jahrVon(a.rechnungsdatum) >= jahr))) && !(b.zahlungsdatum === null || jahrVon(b.zahlungsdatum) >= jahr)) {
    hinweis(`Schon ${abgangsjahr} abgegangen, ${jahr} zählt nichts mehr. Das Gut kann aus dieser Datei.`);
  }

  if ((firma.rechtsform === "ug" || firma.rechtsform === "gmbh") && (a.art === "entnahme" || (a.art === "verlust" && a.beiPrivaterNutzung))) {
    melde("Eine private Entnahme oder Nutzung gibt es bei UG und GmbH nicht. Dort gelten andere Regeln (Lohn oder verdeckte Gewinnausschüttung). Nicht unterstützt.");
    return;
  }

  if ((a.art === "verkauf" || a.art === "entnahme") && a.keineVorsteuerWeil !== null && !ohneAbzug(b)) {
    melde("„keineVorsteuerWeil“ passt nur, wenn auf der Kaufrechnung Umsatzsteuer steht und du sie nicht abziehen durftest („vorsteuerabzug“: false), und nicht zusammen mit „kaufAlsKleinunternehmer“: true.");
  }

  if (a.art === "entnahme") {
    if (!imBetrieb(b) && g?.umsatzsteuer === "keine") {
      melde("Das Gerät gehört dir in Einkommensteuer und Umsatzsteuer schon privat. Es kann nicht entnommen werden.");
      return;
    }
    if (imBetrieb(b) && a.teilwert === null && unterstuetzteJahre("euer").includes(jahr)) melde("„teilwert“ fehlt: Was ist das Gut am Tag der Entnahme für den Betrieb wert?");
    if (!imBetrieb(b) && a.teilwert !== null) hinweis("„teilwert“ wird nicht gebraucht, weil das Gerät in der Einkommensteuer dir privat gehört.");
    // Umsatzsteuer und Berichtigung entstehen nur im Jahr der Entnahme. Dann gilt auch der Stand der Firma aus dieser Datei.
    if (abgangsjahr === jahr) pruefeEntnahmesteuer(firma, b, a, jahr, melde, hinweis);
  }

  if (a.art === "verkauf") pruefeVerkauf(firma, b, a, jahr, melde, hinweis);

  if (g?.umsatzsteuer === "ganz" && g.verteilungJahre !== null && abgangsjahr === jahr && a.datum <= zeitraumende(b, g.verteilungJahre)) {
    hinweis(`Die private Nutzung wird ${letzteNutzung(b) === monatsende(a.datum) ? "einschließlich" : "ohne"} ${a.datum.slice(5, 7)}/${abgangsjahr} versteuert. Das Programm zählt den Monat des Abgangs ab dem 16. mit, wie § 45 UStDV es für ähnliche Fälle vorsieht. Ausdrücklich geregelt ist es nicht.`);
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

const EINKAUFSPREIS = "Was würde ein gleiches, gleich altes Gut am Tag der Entnahme im Einkauf kosten, mit Nebenkosten wie Versand und ohne Umsatzsteuer?";
const GRUND_FEHLT = "Warum? „rechnung“, wenn nur die Rechnung nicht reichte. „andere-gruende“, z. B. wegen steuerfreier Umsätze. Warst du beim Kauf Kleinunternehmer, trag stattdessen „kaufAlsKleinunternehmer“: true ein.";

/** Kaufrechnung mit Umsatzsteuer, die aus einem anderen Grund als der Kleinunternehmerregelung nicht abziehbar war */
const ohneAbzug = (b: Anlage): boolean => b.kaufAlsKleinunternehmer !== true && b.steuer > 0 && !b.vorsteuerabzug;

function pruefeEntnahmesteuer(firma: Firma, b: Anlage, a: Entnahme, jahr: number, melde: (text: string) => void, hinweis: (text: string) => void): void {
  const klein = firma.umsatzsteuer === "kleinunternehmer";
  const g = b.gemischteNutzung;
  // Nur wer Vorsteuer abgezogen hat, zahlt bei einer Entnahme zurück. Ohne Abzug beim Kauf ist sie kein Umsatz und holt nichts nach.
  if (klein) {
    if (a.einkaufspreis !== null) hinweis("„einkaufspreis“ wird nicht gebraucht. Kleinunternehmer zahlen auf die Entnahme keine Umsatzsteuer.");
    pruefeWechsel(firma, b, a.datum, jahr, melde, hinweis);
  } else if (mitVorsteuer(firma, b)) {
    if (b.gruppe === "immateriell") {
      melde("Die Entnahme von Software mit Vorsteuerabzug wird nicht unterstützt. Ob und wie dafür Umsatzsteuer anfällt, ist hier nicht belegt (§ 3 Abs. 1b und 9a, § 15a Abs. 4 UStG).");
    } else if (a.einkaufspreis === null) {
      melde(`„einkaufspreis“ fehlt: ${EINKAUFSPREIS} Darauf fällt Umsatzsteuer an, weil du beim Kauf Vorsteuer abziehen durftest.`);
    } else if (g?.umsatzsteuer === "anteilig") {
      hinweis(`Umsatzsteuer fällt nur auf ${g.umsatzsteuerProzent} % des Einkaufspreises an: auf den Teil, den du beim Kauf dem Unternehmen zugeordnet hast. Der Umsatzsteuer-Anwendungserlass (Abschnitt 15.2c) sagt das ausdrücklich nur für Grundstücke.`);
    }
  } else if (ohneAbzug(b) && a.keineVorsteuerWeil === null) {
    melde(`„keineVorsteuerWeil“ fehlt: Beim Kauf wurden ${alsText(b.steuer)} Vorsteuer nicht abgezogen. ${GRUND_FEHLT}`);
  } else if (ohneAbzug(b) && a.keineVorsteuerWeil === "rechnung") {
    const satz = AUSGABE_FAELLE[b.steuerfall];
    hinweis(`Offen ist, ob die Entnahme Umsatzsteuer kostet. Das Gesetz fragt, ob der Kauf zum Abzug der Vorsteuer berechtigt hat (§ 3 Abs. 1b Satz 2 UStG). Zu einem Kauf, bei dem nur die Rechnung nicht reichte, wurde keine amtliche Aussage gefunden. Gerechnet ist ohne Umsatzsteuer. ${a.einkaufspreis === null ? `Es könnten ${satz} % vom heutigen Einkaufspreis sein.` : `Es könnten ${alsText(prozent(a.einkaufspreis, satz))} sein, ${satz} % vom Einkaufspreis.`} Frag das Finanzamt.`);
  } else {
    if (a.einkaufspreis !== null) hinweis("„einkaufspreis“ wird nicht gebraucht. Er zählt nur, wenn aus dem Kauf Vorsteuer abziehbar war.");
    hinweis("Die Entnahme kostet keine Umsatzsteuer, weil aus dem Kauf keine Vorsteuer abziehbar war (§ 3 Abs. 1b Satz 2 UStG).");
  }
}

function pruefeVerkauf(firma: Firma, b: Anlage, v: Verkauf, jahr: number, melde: (text: string) => void, hinweis: (text: string) => void): void {
  const g = b.gemischteNutzung;
  const vorsteuer = mitVorsteuer(firma, b);
  const vorsteuerMoeglich = !kleinBeimKauf(firma, b) && b.vorsteuerabzug && AUSGABE_FAELLE[b.steuerfall] > 0;
  const klein = kleinBeimVerkauf(firma, v, jahr);
  const verkaufsjahr = jahrVon(v.datum);

  if (klein !== (firma.umsatzsteuer === "kleinunternehmer")) {
    if (verkaufsjahr > jahr && v.zahlungsdatum !== null && jahrVon(v.zahlungsdatum) <= jahr) {
      melde(`Bezahlt ${jahrVon(v.zahlungsdatum)}, verkauft erst ${verkaufsjahr} und dazwischen ein Wechsel der Besteuerung. Das wird nicht unterstützt.`);
    } else hinweis(`Gerechnet ist so, als warst du beim Verkauf ${verkaufsjahr} ${klein ? "" : "nicht "}Kleinunternehmer, weil das zum Steuerfall „${v.steuerfall}“ passt. Für die Umsatzsteuer zählt der Tag des Verkaufs, nicht der Tag der Zahlung (UStAE Abschnitt 19.7).`);
  }

  if (klein) {
    if (v.steuerfall !== "kleinunternehmer" && !(v.steuerfall === "kein-umsatz" && g?.umsatzsteuer === "keine")) melde(`Der Steuerfall „${v.steuerfall}“ passt nicht zu Kleinunternehmern. Bitte „kleinunternehmer“ eintragen.`);
  } else if (v.steuerfall === "kleinunternehmer") {
    melde("Der Steuerfall „kleinunternehmer“ passt nicht zur Firma.");
  } else if (v.steuerfall === "kein-umsatz" && g?.umsatzsteuer !== "keine") {
    melde("„kein-umsatz“ passt nur zu Geräten, die in der Umsatzsteuer privat geblieben sind („gemischteNutzung“ mit „umsatzsteuer“: „keine“). Der Verkauf aus dem Unternehmen ist ein Umsatz, meist „regel-19“.");
  } else if (v.steuerfall !== "kein-umsatz" && g?.umsatzsteuer === "keine" && vorsteuerMoeglich) {
    melde("Das Gerät ist in der Umsatzsteuer privat geblieben („umsatzsteuer“: „keine“, obwohl Vorsteuer möglich war). Der Verkauf ist dann kein Umsatz: bitte „kein-umsatz“ und den vollen Preis eintragen. Warst du beim Kauf Kleinunternehmer, trag stattdessen „kaufAlsKleinunternehmer“: true ein. Steht Umsatzsteuer auf deiner Rechnung, schuldest du sie trotzdem (§ 14c UStG). Das wird nicht unterstützt.");
  } else if (v.steuerfall === "steuerfrei-ohne-vorsteuer" && !vorsteuer) {
    hinweis("Steuerfrei ist der Verkauf nur, wenn du das Gut ausschließlich für steuerfreie Umsätze genutzt hast (§ 4 Nr. 28 UStG). Dass du es ohne Umsatzsteuer gekauft hast, reicht nicht.");
  } else if (v.steuerfall === "steuerfrei-ohne-vorsteuer") {
    melde("Steuerfrei ist der Verkauf nur, wenn aus dem Kauf keine Vorsteuer abziehbar war (§ 4 Nr. 28 UStG). Hier war sie abziehbar. Hat sich die Nutzung seitdem geändert, geht es um eine Berichtigung nach § 15a UStG. Sie wird nicht unterstützt.");
  }
  if (v.steuerfall === "eu-lieferung" && b.gruppe === "immateriell") melde("Software ist umsatzsteuerlich meist eine Dienstleistung. Bitte „eu-leistung“ eintragen.");
  if (v.steuerfall === "eu-leistung" && b.gruppe !== "immateriell") melde("Ein Gegenstand ist eine Lieferung. Bitte „eu-lieferung“ eintragen.");
  if (!klein && g?.umsatzsteuer === "keine" && !vorsteuerMoeglich) {
    hinweis(v.steuerfall === "kein-umsatz"
      ? "Gerechnet ohne Umsatzsteuer, weil das Gerät laut Datei nicht zum Unternehmen gehört. Hast du es dem Unternehmen zugeordnet, ist der Verkauf ein Umsatz."
      : "Gerechnet als Umsatz, das Gerät gehört also in der Umsatzsteuer zum Unternehmen. Ist es dort privat geblieben, passt „kein-umsatz“.");
  }
  const satz = EINNAHME_FAELLE[v.steuerfall];
  if (satz > 0 && AUSGABE_FAELLE[b.steuerfall] > 0 && satz !== AUSGABE_FAELLE[b.steuerfall]) hinweis(`Gekauft mit ${AUSGABE_FAELLE[b.steuerfall]} %, verkauft mit ${satz} % Umsatzsteuer. Bitte den Satz prüfen.`);

  pruefeVorauszahlung(firma, v, jahr, melde);

  // Eine Berichtigung gehört in das Jahr des Verkaufs.
  if (verkaufsjahr === jahr) pruefeBerichtigung(firma, b, v, jahr, melde, hinweis);

  if (g?.umsatzsteuer === "anteilig") {
    hinweis(`Nur ${g.umsatzsteuerProzent} % des Preises sind ein Umsatz: der Teil, den du beim Kauf dem Unternehmen zugeordnet hast. Weise auch nur dafür Umsatzsteuer aus, sonst schuldest du mehr (§ 14c UStG). Der Umsatzsteuer-Anwendungserlass (Abschnitt 15.2c) sagt das ausdrücklich nur für Grundstücke.`);
  }
  if (v.zahlungsdatum === null) hinweis(`Der Verkaufspreis von ${alsText(verkaufspreis(v))} ist noch nicht bezahlt. Als Einnahme zählt er erst bei Zahlung.`);
  else if (jahrVon(v.zahlungsdatum) !== jahrVon(v.datum)) {
    hinweis(`Der Verkaufspreis zählt ${jahrVon(v.zahlungsdatum)}, im Jahr der Zahlung, der Restbuchwert ${jahrVon(v.datum)}, im Jahr des Verkaufs (H 4.5 (2) und (3) EStH). Lass das Gut in den Dateien beider Jahre.`);
  }
}

/**
 * Geld vor dem Verkauf: Die Umsatzsteuer richtet sich nach dem Tag des Verkaufs, entsteht aber schon mit der Zahlung (UStAE 19.7).
 * Lag dazwischen ein Wechsel, fehlt sie oder ist zurückzuholen. In welchem Zeitraum, ist nicht ausdrücklich geregelt.
 */
function pruefeVorauszahlung(firma: Firma, v: Verkauf, jahr: number, melde: (text: string) => void): void {
  const klein = firma.umsatzsteuer === "kleinunternehmer";
  const damals = v.zahlungAlsKleinunternehmer;
  if (damals !== null && (v.zahlungsdatum === null || (jahrVon(v.zahlungsdatum) === jahr && damals !== klein))) {
    melde(v.zahlungsdatum === null ? "„zahlungAlsKleinunternehmer“ passt nur zu einem „zahlungsdatum“." : `„zahlungAlsKleinunternehmer“ passt nicht zur Firma. Bei einer Zahlung in ${jahr} gilt „umsatzsteuer“ der Firma.`);
    return;
  }
  // Ohne deutsche Steuer zählt nur der Tag der Leistung.
  if (EINNAHME_FAELLE[v.steuerfall] === 0 && v.steuerfall !== "kleinunternehmer") return;
  if (v.zahlungsdatum === null || jahrVon(v.datum) !== jahr || jahrVon(v.zahlungsdatum) >= jahr) return;
  const zahlung = tagAlsText(v.zahlungsdatum);
  if (damals === null) {
    melde(`„zahlungAlsKleinunternehmer“ fehlt: Das Geld kam schon am ${zahlung}. Warst du an dem Tag Kleinunternehmer? true oder false. Davon hängt ab, ob die Umsatzsteuer stimmt.`);
  } else if (damals && !klein) {
    melde(`Das Geld kam am ${zahlung}, als du Kleinunternehmer warst. Verkauft hast du erst nach dem Wechsel, deshalb ist der Verkauf voll steuerpflichtig: ${alsText(v.steuer)} Umsatzsteuer (UStAE Abschnitt 19.7 Abs. 1). In welche Voranmeldung sie gehört, steht dort nicht. Das wird nicht unterstützt. Frag das Finanzamt.`);
  } else if (!damals && klein) {
    melde(`Das Geld kam am ${zahlung}, als du noch kein Kleinunternehmer warst. Verkauft hast du erst nach dem Wechsel. Hast du die Zahlung damals versteuert, bekommst du die Umsatzsteuer zurück (UStAE Abschnitt 19.7 Abs. 6). Stand sie auf einer Rechnung, schuldest du sie, bis die Rechnung berichtigt ist (§ 14c Abs. 1 UStG). Das wird nicht unterstützt.`);
  }
}

/** Stand am Tag des Verkaufs. In einem anderen Jahr als dem der Datei verrät ihn nur der Steuerfall. */
function kleinBeimVerkauf(firma: Firma, v: Verkauf, jahr: number): boolean {
  const klein = firma.umsatzsteuer === "kleinunternehmer";
  return jahrVon(v.datum) === jahr || v.steuerfall === "kein-umsatz" ? klein : v.steuerfall === "kleinunternehmer";
}

/** Berichtigung der Vorsteuer beim Verkauf (§ 15a Abs. 8 UStG): nach einem Wechsel oder wenn der Kauf nicht zum Abzug berechtigt hat. */
function pruefeBerichtigung(firma: Firma, b: Anlage, v: Verkauf, jahr: number, melde: (text: string) => void, hinweis: (text: string) => void): void {
  if (v.steuerfall === "steuerfrei-ohne-vorsteuer" || v.steuerfall === "kein-umsatz") return;
  if (vorsteuerAusWechsel(firma, b) !== 0) {
    pruefeWechsel(firma, b, v.datum, jahr, melde, hinweis);
    return;
  }
  if (!ohneAbzug(b) || firma.umsatzsteuer === "kleinunternehmer") return;
  const noetig = berichtigung(b, b.steuer, v.datum, jahr, false);
  // Ohne Angabe zum Kauf kann auch ein Wechsel der Besteuerung der Grund sein. Dann ist mehr zu berichtigen.
  const mitWechsel = b.kaufAlsKleinunternehmer === null ? berichtigung(b, b.steuer, v.datum, jahr, true) : noetig;
  if (v.keineVorsteuerWeil === null && (mitWechsel === "ja" || mitWechsel !== noetig)) {
    melde(`„keineVorsteuerWeil“ fehlt: Beim Kauf wurden ${alsText(b.steuer)} Vorsteuer nicht abgezogen. ${GRUND_FEHLT}`);
  } else if (v.keineVorsteuerWeil !== "rechnung") meldeBerichtigung(b, b.steuer, v.datum, jahr, noetig, `Durch den Verkauf kann ein Teil der Vorsteuer von ${alsText(b.steuer)} nachträglich abziehbar sein`, melde, hinweis);
}

function pruefeWechsel(firma: Firma, b: Anlage, datum: Tag, jahr: number, melde: (text: string) => void, hinweis: (text: string) => void): void {
  const steuer = vorsteuerAusWechsel(firma, b);
  if (steuer === 0) return;
  meldeBerichtigung(b, steuer, datum, jahr, berichtigung(b, steuer, datum, jahr, true), firma.umsatzsteuer === "kleinunternehmer"
    ? `Beim Kauf konntest du ${alsText(steuer)} Vorsteuer abziehen, jetzt bist du Kleinunternehmer. Dann geht ein Teil an das Finanzamt zurück`
    : `Beim Kauf warst du Kleinunternehmer, jetzt nicht mehr. Durch den Verkauf kann ein Teil der ${alsText(steuer)} Umsatzsteuer vom Kauf nachträglich abziehbar sein`, melde, hinweis);
}

function meldeBerichtigung(b: Anlage, steuer: Cent, datum: Tag, jahr: number, noetig: ReturnType<typeof berichtigung>, folge: string, melde: (text: string) => void, hinweis: (text: string) => void): void {
  const grenze = alsText(ladeWissen("umsatzsteuer", jahr).wert("berichtigungAb"));
  if (noetig === "ja") melde(`${folge} (§ 15a Abs. 8 und 9 UStG, mehr als ${grenze} Vorsteuer). Diese Berichtigung wird nicht unterstützt.`);
  else if (noetig === "unklar") {
    hinweis(`Offen: ${folge} (§ 15a UStG). Das gilt nur, wenn der Zeitraum dafür fünf Jahre lang ist. Bei einem Jahr Nutzungsdauer ist er vermutlich nach einem Jahr vorbei (UStAE Abschnitt 15a.3 Abs. 1), ausdrücklich steht das für Computer und Software nirgends. Gerechnet ist ohne Berichtigung. Frag das Finanzamt.`);
  } else if (vielleichtSpaeterGenutzt(b, steuer, datum, jahr)) {
    hinweis(`${folge}, falls du das Gut erst deutlich nach dem Kauf genutzt hast. Der Zeitraum für die Berichtigung beginnt mit der ersten Nutzung (§ 15a Abs. 1 UStG). Gerechnet ist ab dem Kauf, danach ist er vorbei.`);
  }
}
