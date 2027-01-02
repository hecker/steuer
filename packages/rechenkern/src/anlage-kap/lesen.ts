import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsEingabe, anteil } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { BUNDESLAENDER, type Bundesland } from "../immobilienkauf/format.ts";
import {
  ANLAGE_KAP_AUSSCHLUESSE, ANLAGE_KAP_FORMAT, type AnlageKapAngaben, type Auslandsertrag, ERTRAGSARTEN, type Handel, type KapKirchensteuerangaben, MILLIONSTEL, type Steuerbescheinigung, type Wertpapier,
} from "./format.ts";

/** Für vorher gekaufte Aktien gilt altes Recht (§ 52 Abs. 28 EStG). */
const ERSTES_KAUFJAHR = 2009;

function millionstel(l: HoldingLeser, feld: string, beispiel: string): number {
  const wert = l.roh(feld);
  const m = typeof wert === "string" ? /^(\d{1,9})(?:[.,](\d{1,6}))?$/.exec(wert) : null;
  const zahl = m ? Number(m[1]) * MILLIONSTEL + Number((m[2] ?? "").padEnd(6, "0")) : 0;
  if (zahl > 0) return zahl;
  l.melde(`„${feld}“ muss eine Zahl größer als 0 in Anführungszeichen sein, höchstens sechs Nachkommastellen, ohne Tausenderpunkt, z. B. "${beispiel}".`);
  return MILLIONSTEL;
}

interface Umrechner { inEuro: (betrag: Cent) => Cent; anzeige: (betrag: Cent) => string | null }

/** `kurs` sagt, wie viel fremdes Geld ein Euro kostet. So veröffentlichen ihn auch Zentralbanken. */
function leseWaehrung(l: HoldingLeser): Umrechner {
  const waehrung = l.text("waehrung");
  if (waehrung !== "" && !/^[A-Z]{3}$/.test(waehrung)) l.melde("„waehrung“ muss das Kürzel aus drei Buchstaben sein, z. B. EUR oder USD.");
  if (waehrung === "EUR") {
    if (l.hat("kurs")) l.melde("„kurs“ gibt es nur bei fremder Währung.");
    return { inEuro: (b) => b, anzeige: () => null };
  }
  const kurs = millionstel(l, "kurs", "1,0812");
  const text = String(l.roh("kurs")).replace(".", ",");
  return { inEuro: (b) => anteil(b, MILLIONSTEL, kurs), anzeige: (b) => `${alsEingabe(b)} ${waehrung} / ${text}` };
}

function handel(l: HoldingLeser, jahr: number): Handel {
  const datum = l.tag("datum");
  const stueck = millionstel(l, "stueck", "10");
  const betrag = l.groesserNull("betrag");
  const gebuehren = l.positiv("gebuehren");
  const inEuroGezahlt = l.betragOderNull("gebuehrenEuro") ?? 0;
  const w = leseWaehrung(l);
  if (jahrVon(datum) > jahr) l.melde(`Der Tag liegt nach ${jahr}. Spätere Käufe und Verkäufe gehören nicht in diese Datei.`);
  return { datum, stueck, betrag: w.inEuro(betrag), gebuehren: w.inEuro(gebuehren) + inEuroGezahlt, umrechnung: w.anzeige(betrag) };
}

function leseWertpapier(l: HoldingLeser, jahr: number): Wertpapier {
  const name = l.text("name");
  const sitz = l.auswahl("sitz", ["inland", "ausland"]);
  const kaeufe = l.liste("kaeufe", (k) => {
    const h = handel(k, jahr);
    if (jahrVon(h.datum) < ERSTES_KAUFJAHR) k.melde("Gekauft vor 2009: Für diese Aktien gilt altes Recht. Das wird nicht unterstützt.");
    return h;
  });
  return { name, sitz, kaeufe, verkaeufe: l.liste("verkaeufe", (v) => handel(v, jahr)) };
}

function leseErtrag(l: HoldingLeser, jahr: number): Auslandsertrag {
  const datum: Tag = l.tag("datum");
  const art = l.auswahl("art", ERTRAGSARTEN);
  const name = l.text("name");
  const [betrag, quellensteuer, erstattung] = [l.groesserNull("betrag"), l.positiv("quellensteuer"), l.positiv("erstattungsanspruch")];
  const w = leseWaehrung(l);
  if (jahrVon(datum) !== jahr) l.melde(`Der Tag liegt nicht in ${jahr}. Es zählt der Tag der Gutschrift.`);
  if (quellensteuer > betrag) l.melde("„quellensteuer“ ist höher als „betrag“. Der Betrag gehört vor Abzug der Steuer hierher.");
  if (erstattung > quellensteuer) l.melde("„erstattungsanspruch“ ist höher als „quellensteuer“.");
  return { datum, art, name, betrag: w.inEuro(betrag), quellensteuer: w.inEuro(quellensteuer), erstattungsanspruch: w.inEuro(erstattung), umrechnung: w.anzeige(betrag) };
}

/** Dateien von früher haben statt „kirchensteuer“ die Antwort false unter „ausschluss“. */
function leseKirchensteuer(kopf: HoldingLeser, ausschluss: HoldingLeser): KapKirchensteuerangaben | null {
  const frueher = ausschluss.hat("kirchensteuer") ? ausschluss.antwort("kirchensteuer") : null;
  const wie = 'Trag oben in der Datei "kirchensteuer": { "land": "NW", "ganzesJahr": true } mit deinem Bundesland ein, oder null, wenn du in keiner Kirche bist, die Kirchensteuer erhebt.';
  if (!kopf.hat("kirchensteuer")) {
    if (frueher !== false) kopf.melde(`„kirchensteuer“ fehlt. ${wie}`);
    return null;
  }
  if (kopf.roh("kirchensteuer") === null) {
    if (frueher) ausschluss.melde(`„kirchensteuer“ ist true, oben in der Datei steht aber null. ${wie}`);
    return null;
  }
  if (frueher === false) ausschluss.melde("„kirchensteuer“ ist false, oben in der Datei steht aber ein Bundesland. Nimm das Feld unter „ausschluss“ heraus, wenn du Kirchensteuer zahlst.");
  const l = kopf.abschnitt("kirchensteuer");
  const land = l.auswahl("land", Object.keys(BUNDESLAENDER) as Bundesland[]);
  l.nur("ganzesJahr", true, "„ganzesJahr“ ist false. Bist du im Jahr ein- oder ausgetreten oder in ein Land mit anderem Kirchensteuersatz gezogen, zählt der Satz nur nach Monaten. Das wird nicht unterstützt. Bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.");
  const badWimpfenKatholisch = l.jaNein("badWimpfenKatholisch", false);
  if (badWimpfenKatholisch && land !== "BW") l.melde("„badWimpfenKatholisch“ gibt es nur mit „land“ BW.");
  l.unbekannteFelder();
  return { land, badWimpfenKatholisch };
}

function leseBescheinigung(l: HoldingLeser, mitglied: boolean): Steuerbescheinigung {
  const b: Steuerbescheinigung = {
    bank: l.text("bank"), kapitalertraege: l.positiv("kapitalertraege"), aktiengewinne: l.positiv("aktiengewinne"), aktiengewinneVorVerrechnung: l.positiv("aktiengewinneVorVerrechnung"),
    verlusteOhneAktien: l.positiv("verlusteOhneAktien"), verlusteAktien: l.positiv("verlusteAktien"), sparerPauschbetrag: l.positiv("sparerPauschbetrag"),
    kapitalertragsteuer: l.positiv("kapitalertragsteuer"), solidaritaetszuschlag: l.positiv("solidaritaetszuschlag"),
    kirchensteuer: mitglied || l.hat("kirchensteuer") ? l.positiv("kirchensteuer") : 0,
    auslaendischeSteuerAngerechnet: l.positiv("auslaendischeSteuerAngerechnet"), auslaendischeSteuerNichtAngerechnet: l.positiv("auslaendischeSteuerNichtAngerechnet"),
  };
  if (b.aktiengewinne > b.kapitalertraege) l.melde("„aktiengewinne“ (Zeile 8) ist höher als „kapitalertraege“ (Zeile 7). Zeile 8 ist ein Teil von Zeile 7.");
  if (b.aktiengewinneVorVerrechnung < b.aktiengewinne) l.melde("„aktiengewinneVorVerrechnung“ ist niedriger als „aktiengewinne“. Nennt die Bescheinigung keinen eigenen Betrag vor Verrechnung, den aus Zeile 8 eintragen.");
  if (b.sparerPauschbetrag > b.kapitalertraege) l.melde("„sparerPauschbetrag“ (Zeile 16) ist höher als „kapitalertraege“ (Zeile 7).");
  if (b.kirchensteuer > 0 && !mitglied) l.melde("Die Bank hat Kirchensteuer einbehalten, oben in der Datei steht aber, dass du keine zahlst. Bist du ausgetreten, kann die Bank noch den alten Stand haben. Wie du das Geld zurückbekommst, rechnet das Programm nicht. Frag das Finanzamt oder das Kirchensteueramt.");
  if (b.kirchensteuer > b.kapitalertragsteuer) l.melde("„kirchensteuer“ (Zeile 39) ist höher als „kapitalertragsteuer“ (Zeile 37). Prüf, ob die Beträge vertauscht sind.");
  return b;
}

/** Zu keinem Zeitpunkt darf mehr verkauft sein, als gekauft wurde. */
function pruefeBestand(w: Wertpapier, ort: string, fehler: string[]): void {
  for (const v of w.verkaeufe) {
    const bis = (liste: readonly Handel[]): number => liste.filter((h) => h.datum <= v.datum).reduce((s, h) => s + h.stueck, 0);
    if (bis(w.verkaeufe) > bis(w.kaeufe)) {
      fehler.push(`${ort}, ${w.name}: Am ${v.datum} sind mehr Stück verkauft als gekauft. Es müssen alle Käufe und Verkäufe seit dem ersten Kauf in der Datei stehen, auch aus früheren Jahren.`);
      return;
    }
  }
}

export function leseAnlageKap(json: string): AnlageKapAngaben {
  const roh = leseJson(json);
  if (!istObjekt(roh)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt enthalten.");
  if (roh["format"] !== ANLAGE_KAP_FORMAT) throw new SteuernFehler(`Unbekanntes Format. Erwartet wird "format": "${ANLAGE_KAP_FORMAT}".`);
  const fehler: string[] = [];
  const kopf = new HoldingLeser(roh, "Anlage KAP", fehler);
  kopf.roh("format");
  const jahr = kopf.roh("jahr");
  if (typeof jahr !== "number") throw new SteuernFehler("„jahr“ fehlt oder ist keine Zahl.");
  ladeWissen("anlage-kap", jahr);

  const ausschluss = kopf.abschnitt("ausschluss");
  for (const [feld, text] of Object.entries(ANLAGE_KAP_AUSSCHLUESSE)) {
    if (ausschluss.antwort(feld)) ausschluss.melde(`„${feld}“: ${text} Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);
  }
  const kirchensteuer = leseKirchensteuer(kopf, ausschluss);
  ausschluss.unbekannteFelder();
  const vortrag = kopf.abschnitt("verlustvortrag");
  const verlustvortrag = { aktien: vortrag.positiv("aktien"), sonstige: vortrag.positiv("sonstige") };
  vortrag.unbekannteFelder();

  const a: AnlageKapAngaben = {
    jahr, name: kopf.text("name"), veranlagung: kopf.auswahl("veranlagung", ["einzeln", "zusammen"]), kirchensteuer, sparerPauschbetragAnderswo: kopf.positiv("sparerPauschbetragAnderswo"), verlustvortrag,
    kursquelle: kopf.textOderNull("kursquelle"),
    steuerbescheinigungen: kopf.liste("steuerbescheinigungen", (l) => leseBescheinigung(l, kirchensteuer !== null)),
    auslandsdepots: kopf.liste("auslandsdepots", (l) => ({ name: l.text("name"), wertpapiere: l.liste("wertpapiere", (w) => leseWertpapier(w, jahr)), ertraege: l.liste("ertraege", (e) => leseErtrag(e, jahr)) })),
  };
  kopf.unbekannteFelder();

  if (a.steuerbescheinigungen.length + a.auslandsdepots.length === 0) fehler.push("Anlage KAP: Es fehlt eine Steuerbescheinigung oder ein Auslandsdepot.");
  const depotnamen = a.auslandsdepots.map((d) => d.name);
  if (new Set(depotnamen).size !== depotnamen.length) fehler.push("auslandsdepots: Zwei Depots haben denselben Namen. Die Reihenfolge der Käufe gilt je Depot, gib jedem einen eigenen Namen.");
  for (const d of a.auslandsdepots) {
    const namen = d.wertpapiere.map((w) => w.name);
    if (new Set(namen).size !== namen.length) fehler.push(`${d.name}: Eine Aktie steht mehrfach in der Liste. Alle Käufe und Verkäufe einer Aktie gehören in einen Eintrag.`);
    for (const w of d.wertpapiere) pruefeBestand(w, d.name, fehler);
  }
  const fremd = a.auslandsdepots.some((d) => d.ertraege.some((e) => e.umrechnung !== null) || d.wertpapiere.some((w) => [...w.kaeufe, ...w.verkaeufe].some((h) => h.umrechnung !== null)));
  if (fremd && a.kursquelle === null) fehler.push("Anlage KAP: „kursquelle“ fehlt. Nenn, woher die Wechselkurse stammen, z. B. aus der Abrechnung der Bank.");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return a;
}
