/** Aus dem Einzelunternehmen wird eine GmbH: §§ 20, 22 UmwStG zum Buchwert und mit vollem Wert, oder nur einzelne Dinge */
import type { Antwort } from "../anteilstausch/format.ts";
import { ansatzMitGegenleistung, hoechsteGegenleistung } from "../anteilstausch/gewinn.ts";
import { type Nachweisfrist, type Sperrfrist, jahrestag, nachweisfristen, sperrfrist } from "../anteilstausch/sperrfrist.ts";
import { geburtstagIm, hoechsterFreibetrag } from "../aufgabe/aufgabe.ts";
import { AUSKUNFT_VORHER } from "../auskunft/format.ts";
import { mitTarifquellen, weitergeltenderTarif } from "../einkommensteuer/tarif.ts";
import { type Tag, jahrVon, plusTage, spaeterer, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { type Betriebseinbringung, type Dingart, EINBRINGUNG_NICHT_UNTERSTUETZT, type Einbringungsdatei, type Einbringungsweg, type Einzeln, type Schuldart, type Steuerangaben, type Uebertragung } from "./format.ts";
import { buchwertDesBetriebs, leseEinbringungsdatei } from "./lesen.ts";
import { type Einbringungsschreiben, WEG, antragsschreiben, nachweisbrief } from "./schreiben.ts";
import { type Wechselschritt, hilfeNoetig, naechsterSchritt, schritteDerEinbringung, schritteEinzeln } from "./schritte.ts";
import { type Mehrsteuer, type Satz, mehrsteuer } from "./steuer.ts";

export interface Betragszeile { text: string; betragCent: Cent }

/** Der Wechsel, wenn die GmbH zum Buchwert oder nur so viel höher wie nötig ansetzt */
export interface Buchwertweg {
  buchwertCent: Cent;
  /** Wert, mit dem die GmbH den Betrieb ansetzt */
  ansatzCent: Cent;
  /** Was über dem Buchwert angesetzt werden muss, sofort zu versteuern */
  aufstockungCent: Cent;
  aufstockungWegen: "gegenleistung" | "schulden" | null;
  erlaubteGegenleistungCent: Cent;
  /** Was im Jahr des Stichtags sofort zählt. null: Ein Wert fehlt */
  sofort: Betragszeile[];
  sofortCent: Cent | null;
  /** Davon der Übergang von der EÜR zur Bilanz: laufender Gewinn, bei einem Gewerbe auch für die Gewerbesteuer */
  laufendCent: Cent;
  anschaffungskostenCent: Cent;
  steuer: Mehrsteuer | null;
}

export interface Vollwertweg {
  wertCent: Cent;
  /** Was bei dir bleibt: gehört hier zum begünstigten Gewinn (Umwandlungssteuererlass Rn. 20.27) */
  bleibt: Betragszeile[];
  /** Wert minus Kosten minus Buchwert, dazu `bleibt`. null: Ein Wert fehlt */
  gewinnCent: Cent | null;
  freibetragCent: Cent;
  freibetragGrund: string;
  nachFreibetragCent: Cent | null;
  /** Übergang zur Bilanz, mit dem normalen Satz */
  laufend: Betragszeile[];
  laufendCent: Cent;
  /** Gewinn nach Freibetrag und Übergang zusammen */
  sofortCent: Cent | null;
  varianten: { satz: Satz; steuer: Mehrsteuer }[];
  gewerbesteuer: string;
}

/** Was droht, wenn du in diesem Jahr alle neuen Anteile verkaufst */
export interface Verkaufsjahr {
  nr: number;
  von: Tag;
  bis: Tag;
  siebtel: number;
  gewinnCent: Cent | null;
  steuer: Mehrsteuer | null;
}

export interface Einbringungsrechnung {
  weg: Einbringungsweg;
  stichtag: Tag;
  vertragAm: Tag;
  uebergangAm: Tag;
  buchwert: Buchwertweg;
  voll: Vollwertweg | null;
  /** Wert minus Kosten minus Ansatz. null: Wert fehlt */
  reservenCent: Cent | null;
  kostenCent: Cent;
  sperrfrist: Sperrfrist;
  /** Nennbetrag alter Anteile an der GmbH, die mitgesperrt sein können (§ 22 Abs. 7 UmwStG) */
  alteAnteileCent: Cent;
  jahre: Verkaufsjahr[];
  nachweise: Nachweisfrist[];
}

export interface Einzelposten {
  name: string;
  weg: Uebertragung["weg"];
  buchwertCent: Cent;
  wertCent: Cent | null;
  preisCent: Cent;
  /** null: lässt sich nicht rechnen, `text` sagt warum */
  gewinnCent: Cent | null;
  verdeckteEinlageCent: Cent | null;
  text: string;
}

export interface Einzelrechnung {
  am: Tag;
  /** Es geht nichts über, der alte Betrieb läuft aus. */
  neuanfang: boolean;
  posten: Einzelposten[];
  gewinnCent: Cent | null;
  /** Mit dem normalen Satz, ohne Gewerbesteuer. null: Angaben fehlen */
  steuer: Mehrsteuer | null;
  warnungen: string[];
}

export interface Holdingkette {
  name: string;
  am: Tag | null;
  /** Steht der Tag fest: zweite Sperrfrist und ihre Nachweise */
  sperrfrist: Sperrfrist | null;
  nachweise: Nachweisfrist[];
  inErsterSperrfrist: boolean | null;
  regeln: string[];
}

export interface Einbringungsergebnis {
  art: "einbringung";
  rechtsstand: number;
  heute: Tag;
  person: string;
  betrieb: string;
  gesellschaft: string;
  einbringung: Einbringungsrechnung | null;
  einzeln: Einzelrechnung | null;
  holding: Holdingkette | null;
  schritte: { weg: string; schritte: Wechselschritt[] }[];
  hilfe: string[];
  /** Folgen aus den Angaben */
  hinweise: string[];
  /** Gilt immer oder erklärt nur die Rechnung. Steht nur in der Ausgabe mit --json. */
  einzelheiten: string[];
  naechsterSchritt: string;
  offeneAngaben: string[];
  offeneRechtsfragen: string[];
  schreiben: Einbringungsschreiben | null;
  quellen: Pick<Quelle, "titel" | "url">[];
  nichtUnterstuetzt: readonly string[];
}

/** Vorzeichen beim Übergang von der EÜR zur Bilanz (Anlage zu R 4.6 EStR). Was fehlt, ändert nichts. */
const ZUSCHLAG: Partial<Record<Dingart, string>> = { ware: "Ware", forderung: "offene Rechnungen an Kunden", erstattung: "Geld, das der Betrieb noch bekommt", vorausbezahlt: "im Voraus bezahlt" };
const ABSCHLAG: Partial<Record<Schuldart, string>> = { rechnung: "offene Rechnungen und Kosten", umsatzsteuer: "Umsatzsteuer, die noch zu zahlen ist", rueckstellung: "Rückstellungen", erhalten: "im Voraus erhalten" };

function uebergangszeilen(d: Einbringungsdatei): Betragszeile[] {
  if (d.gewinnermittlung === "bilanz") return [];
  const zeile = (text: string, betraege: readonly Cent[], vorzeichen: 1 | -1): Betragszeile[] => (betraege.length === 0 ? [] : [{ text: `Übergang von der EÜR: ${text}`, betragCent: vorzeichen * summe(betraege) }]);
  return [
    ...Object.entries(ZUSCHLAG).flatMap(([art, text]) => zeile(text, d.dinge.filter((x) => x.art === art).map((x) => x.buchwert), 1)),
    ...Object.entries(ABSCHLAG).flatMap(([art, text]) => zeile(text, d.schulden.filter((x) => x.art === art).map((x) => x.betrag), -1)),
  ];
}

function entnommen(d: Einbringungsdatei, e: Betriebseinbringung): { zeilen: Betragszeile[]; fehlt: string[] } {
  const dinge = d.dinge.filter((x) => e.bleibt.includes(x.name) && x.art !== "geld");
  return {
    zeilen: dinge.flatMap((x) => (x.wert === null ? [] : [{ text: `Bleibt bei dir: ${x.name}, Wert minus Buchwert`, betragCent: x.wert - x.buchwert }])),
    fehlt: dinge.filter((x) => x.wert === null).map((x) => x.name),
  };
}

function aufstockung(d: Einbringungsdatei, e: Betriebseinbringung, wissen: Wissen): Pick<Buchwertweg, "buchwertCent" | "ansatzCent" | "aufstockungCent" | "aufstockungWegen" | "erlaubteGegenleistungCent"> {
  const buchwertCent = buchwertDesBetriebs(d, e);
  // Entnahmen und Einlagen nach dem Stichtag zählen bei Schulden und Gegenleistung mit (§ 20 Abs. 2 Satz 5 UmwStG).
  const danach = buchwertCent - e.entnahmen + e.einlagen;
  const erlaubteGegenleistungCent = danach <= 0 ? 0 : hoechsteGegenleistung(danach, wissen);
  const gegenleistung = e.sonstigeGegenleistung;
  const fertig = (ansatzCent: Cent, aufstockungWegen: Buchwertweg["aufstockungWegen"]) => ({ buchwertCent, ansatzCent, aufstockungCent: ansatzCent - buchwertCent, aufstockungWegen, erlaubteGegenleistungCent });
  const pruefen = "Dafür kennen wir keine amtliche Rechnung. Lass den Fall von einer Steuerberatung lösen.";
  if (danach < 0 || buchwertCent < 0) {
    if (gegenleistung > 0) throw new SteuernFehler(`Die Schulden sind nach den Entnahmen höher als das Vermögen, und du bekommst noch etwas neben den Anteilen. ${pruefen}`);
    if (buchwertCent < 0 && e.einlagen > 0) throw new SteuernFehler(`Die Schulden sind am Stichtag höher als das Vermögen, und danach hast du Geld eingelegt. ${pruefen}`);
    const ansatz = buchwertCent - danach;
    if (e.wertBetrieb !== null && ansatz > e.wertBetrieb) throw new SteuernFehler(`Die GmbH müsste den Betrieb mit ${alsText(ansatz)} ansetzen, er ist aber nur ${alsText(e.wertBetrieb)} wert. So geht die Einbringung nicht. Entnimm weniger oder zahl Schulden zurück.`);
    return fertig(ansatz, "schulden");
  }
  const zuViel = gegenleistung - erlaubteGegenleistungCent;
  if (zuViel <= 0) return fertig(buchwertCent, null);
  if (e.entnahmen + e.einlagen > 0) throw new SteuernFehler(`Die Gegenleistung ist höher als erlaubt (${alsText(erlaubteGegenleistungCent)}), und nach dem Stichtag gab es Entnahmen oder Einlagen. ${pruefen}`);
  if (e.wertBetrieb === null) throw new SteuernFehler(`Die Gegenleistung ist höher als erlaubt (${alsText(erlaubteGegenleistungCent)}). Ohne „wertBetrieb“ lässt sich nicht rechnen, was du sofort versteuerst.`);
  return fertig(ansatzMitGegenleistung(e.wertBetrieb, buchwertCent, gegenleistung, zuViel).ansatzCent, "gegenleistung");
}

/** Alter oder Berufsunfähigkeit am Stichtag. offen: Der Geburtstag liegt zwischen Stichtag und Übergang. */
function altGenug(s: Steuerangaben, e: Betriebseinbringung, wissen: Wissen): Antwort {
  const ab = geburtstagIm(s.geburtstag, wissen.wert("freibetragAlter"));
  if (s.dauerndBerufsunfaehig || ab <= e.stichtag) return "ja";
  return ab <= plusTage(spaeterer(e.stichtag, e.uebergangAm), 1) ? "unklar" : "nein";
}

function freibetrag(gewinn: Cent | null, s: Steuerangaben | null, alt: Antwort, wissen: Wissen): Pick<Vollwertweg, "freibetragCent" | "freibetragGrund"> {
  const nein = (freibetragGrund: string) => ({ freibetragCent: 0, freibetragGrund });
  if (gewinn === null) return nein("Offen, weil ein Wert fehlt.");
  if (gewinn <= 0) return nein("Es gibt keinen Gewinn.");
  if (s === null) return nein("Nicht geprüft, der Abschnitt „steuer“ fehlt.");
  if (s.freibetragGenutzt) return nein("Du hast ihn schon genutzt. Es gibt ihn nur einmal im Leben.");
  if (alt === "nein") return nein(`Erst ab ${wissen.wert("freibetragAlter")} Jahren oder bei dauernder Berufsunfähigkeit.`);
  if (alt === "unklar") return nein(`Offen: Du wirst erst um den Stichtag oder den Übergang ${wissen.wert("freibetragAlter")}. Hier nicht abgezogen, lass es klären.`);
  const freibetragCent = hoechsterFreibetrag(gewinn, wissen);
  return freibetragCent === 0 ? nein("Der Gewinn ist zu hoch dafür.") : { freibetragCent, freibetragGrund: "Nur auf Antrag und nur einmal im Leben." };
}

function rechneEinbringung(d: Einbringungsdatei, e: Betriebseinbringung, heute: Tag, wissen: Wissen): { rechnung: Einbringungsrechnung; fehlt: string[] } {
  const buchwert = aufstockung(d, e, wissen);
  const { zeilen: bleibt, fehlt } = entnommen(d, e);
  const laufend = uebergangszeilen(d);
  const ohne = (zeilen: readonly Betragszeile[]): Cent | null => (fehlt.length > 0 ? null : summe(zeilen.map((z) => z.betragCent)));
  const sofort: Betragszeile[] = [
    ...laufend, ...bleibt,
    ...(buchwert.aufstockungCent === 0 ? [] : [{ text: buchwert.aufstockungWegen === "schulden" ? "Ansatz über dem Buchwert, weil die Schulden höher sind als das Vermögen" : "Ansatz über dem Buchwert, weil die Gegenleistung zu hoch ist", betragCent: buchwert.aufstockungCent }]),
    ...(e.kosten === 0 ? [] : [{ text: "Kosten der Einbringung, die du trägst", betragCent: -e.kosten }]),
  ];
  const sofortCent = ohne(sofort);
  const laufendCent = summe(laufend.map((z) => z.betragCent));

  const s = d.steuer;
  const jahr = jahrVon(e.stichtag);
  const lage = s && { jahr, splitting: s.zusammen };
  /** null auch, wenn ein Verlust das übrige Einkommen übersteigt: Wie er sich verrechnet, rechnet das Programm nicht. */
  const steuer = (laufendDazu: Cent | null, gewinn: Cent, satz: Satz): Mehrsteuer | null =>
    (!s || !lage || laufendDazu === null || s.einkommen + laufendDazu < 0 || s.einkommen + laufendDazu + gewinn < 0 ? null : mehrsteuer(s.einkommen, s.einkommen + laufendDazu, gewinn, satz, lage, wissen));

  const wert = e.wertBetrieb;
  const alt = s ? altGenug(s, e, wissen) : "nein";
  let voll: Vollwertweg | null = null;
  if (wert !== null) {
    const entnahmegewinn = ohne(bleibt);
    const gewinnCent = entnahmegewinn === null ? null : wert - e.kosten - buchwert.buchwertCent + entnahmegewinn;
    const frei = freibetrag(gewinnCent, s, alt, wissen);
    const nachFreibetragCent = gewinnCent === null ? null : gewinnCent - frei.freibetragCent;
    const saetze: Satz[] = nachFreibetragCent === null ? [] : nachFreibetragCent <= 0 ? ["normal"] : ["fuenftelregelung", ...(s && alt === "ja" && !s.ermaessigterSatzGenutzt && nachFreibetragCent <= wissen.wert("ermaessigtBis") ? ["ermaessigt" as const] : [])];
    voll = {
      wertCent: wert, bleibt, gewinnCent, ...frei, nachFreibetragCent, laufend, laufendCent, sofortCent: nachFreibetragCent === null ? null : nachFreibetragCent + laufendCent, gewerbesteuer: wissen.datei.werte["gewerbesteuer"]?.text ?? "",
      varianten: saetze.flatMap((satz) => { const m = steuer(laufendCent, nachFreibetragCent ?? 0, satz); return m ? [{ satz, steuer: m }] : []; }),
    };
  }

  const reservenCent = wert === null ? null : Math.max(0, wert - e.kosten - buchwert.ansatzCent);
  const dauer = wissen.wert("sperrfrist");
  const frist = sperrfrist(e.stichtag, heute, wissen);
  const vorher = steuer(sofortCent, 0, "normal");
  return {
    fehlt,
    rechnung: {
      weg: e.weg, stichtag: e.stichtag, vertragAm: e.vertragAm, uebergangAm: e.uebergangAm, kostenCent: e.kosten,
      buchwert: { ...buchwert, sofort, sofortCent, laufendCent, anschaffungskostenCent: buchwert.ansatzCent - e.sonstigeGegenleistung - e.entnahmen + e.einlagen + e.bareinlage, steuer: vorher },
      voll, reservenCent, sperrfrist: frist, alteAnteileCent: e.alteAnteile,
      jahre: Array.from({ length: dauer }, (_, i) => {
        const gewinnCent = reservenCent === null ? null : anteil(reservenCent, dauer - i, dauer);
        // Die Kosten zieht jetzt der Einbringungsgewinn ab. Der sofortige Gewinn steigt dafür wieder um sie (Umwandlungssteuererlass Rn. 22.09).
        const nachher = gewinnCent === null || sofortCent === null ? null : steuer(sofortCent + (reservenCent === 0 ? 0 : e.kosten), gewinnCent, "normal");
        return {
          nr: i + 1, von: plusTage(jahrestag(e.stichtag, i), 1), bis: jahrestag(e.stichtag, i + 1), siebtel: dauer - i, gewinnCent,
          steuer: nachher && vorher ? { einkommensteuerCent: nachher.einkommensteuerCent - vorher.einkommensteuerCent, soliCent: nachher.soliCent - vorher.soliCent, gesamtCent: nachher.gesamtCent - vorher.gesamtCent } : null,
        };
      }),
      nachweise: nachweisfristen(e.stichtag, e.nachweise, heute, wissen),
    },
  };
}

function rechneEinzeln(d: Einbringungsdatei, e: Einzeln, wissen: Wissen): Einzelrechnung {
  const posten = e.uebertragungen.flatMap((u): Einzelposten[] => {
    const x = d.dinge.find((y) => y.name === u.ding);
    if (!x) return [];
    const basis = { name: x.name, weg: u.weg, buchwertCent: x.buchwert, wertCent: x.wert, preisCent: u.preis };
    if (u.weg === "ueberlassen") return [{ ...basis, gewinnCent: 0, verdeckteEinlageCent: null, text: "Es bleibt deins. Beim Überlassen selbst entsteht kein Gewinn, die Miete ist laufende Einnahme." }];
    if (x.wert === null) return [{ ...basis, gewinnCent: null, verdeckteEinlageCent: null, text: "Der Wert fehlt. Ohne ihn lässt sich weder der Gewinn noch ein fairer Preis prüfen." }];
    const fehlbetrag = x.wert - u.preis;
    if (fehlbetrag > 0 && u.inDreiJahren !== "nein") return [{ ...basis, gewinnCent: null, verdeckteEinlageCent: fehlbetrag, text: "Unter Wert abgegeben und vielleicht erst in den letzten drei Jahren gekauft oder gebaut. Dafür gilt eine Sonderregel (§ 6 Abs. 6 Satz 3 EStG), die das Programm nicht rechnet." }];
    return [{
      ...basis, gewinnCent: x.wert - x.buchwert, verdeckteEinlageCent: fehlbetrag > 0 ? fehlbetrag : null,
      text: fehlbetrag > 0 ? `UNTER WERT: ${alsText(fehlbetrag)} gibst du der GmbH ohne Gegenwert (verdeckte Einlage). Versteuert wird trotzdem der volle Wert, und deine Anteile werden um diesen Betrag teurer.` : "Zum vollen Wert verkauft. Der Gewinn zählt sofort.",
    }];
  });
  const geht = (name: string) => e.uebertragungen.some((u) => u.ding === name && u.weg !== "ueberlassen");
  const wesentliche = d.dinge.filter((x) => x.wesentlich !== "nein" && !["geld", "forderung", "erstattung", "vorausbezahlt"].includes(x.art));
  const ueberlassen = posten.filter((p) => p.weg === "ueberlassen" && d.dinge.find((x) => x.name === p.name)?.wesentlich !== "nein").map((p) => p.name);
  const kundenGehen = d.dinge.some((x) => x.art === "kunden" && geht(x.name));
  const gewinnCent = posten.some((p) => p.gewinnCent === null) ? null : summe(posten.map((p) => p.gewinnCent ?? 0));
  const rechenbar = d.steuer && e.einkommen !== null && gewinnCent !== null && posten.length > 0 && e.einkommen + gewinnCent >= 0;
  return {
    am: e.am, neuanfang: e.uebertragungen.length === 0, posten, gewinnCent,
    steuer: rechenbar && d.steuer && e.einkommen !== null ? mehrsteuer(e.einkommen, e.einkommen + gewinnCent, 0, "normal", { jahr: jahrVon(e.am), splitting: d.steuer.zusammen }, wissen) : null,
    warnungen: [
      ...(e.uebertragungen.length > 0 ? ["Den Buchwert gibt es auf diesem Weg nicht. Der Gewinn zählt zum laufenden Gewinn deines alten Betriebs, bei einem Gewerbe auch für die Gewerbesteuer."] : []),
      ...(!kundenGehen && e.gleicheKunden !== "nein" ? [`Die GmbH ${e.gleicheKunden === "ja" ? "arbeitet" : "arbeitet vielleicht"} mit deinen bisherigen Kunden weiter, aber für Kunden und Ruf ist kein Übergang eingetragen. Das Finanzamt kann darin einen Firmenwert sehen, der ohne Geld auf die GmbH übergeht. Auch der ist sofort zu versteuern. Trag die Kunden mit ihrem Wert ein und lass das vorher prüfen.`] : []),
      ...(wesentliche.length > 0 && wesentliche.every((x) => geht(x.name)) ? ["Hier geht alles über, was wesentlich ist. Das sind keine einzelnen Dinge mehr, sondern der ganze Betrieb. Dann zählt der Wert des ganzen Betriebs mit Firmenwert, nicht nur die Summe hier, und für Umsatzsteuer und Steuersatz gelten andere Regeln. Der Buchwert ist trotzdem weg, weil es keine neuen Anteile dafür gibt. Lass das vorher prüfen."] : []),
      ...(ueberlassen.length > 0 ? [`Wesentliches überlässt du der GmbH zur Nutzung: ${ueberlassen.join(", ")}. Beherrschst du die GmbH, kann eine Betriebsaufspaltung entstehen: Dein Betrieb läuft als Vermieter weiter, und die GmbH-Anteile gehören dazu. Endet das später, wird alles auf einmal versteuert. Lass das vorher prüfen.`] : []),
    ],
  };
}

const KETTE: readonly string[] = [
  "Die neuen Anteile dürfen in der Sperrfrist in deine Holding, wenn sie gegen neue Anteile an der Holding und zum Buchwert übergehen und die Grenzen für andere Gegenleistungen eingehalten sind. Du musst das nachweisen können (§ 22 Abs. 1 Satz 6 Nr. 2 UmwStG). Sonst zählt der Schritt als Verkauf.",
  "Die erste Sperrfrist läuft danach weiter und beginnt nicht neu. Dazu kommt eine zweite von sieben Jahren ab dem Tausch. Für beide ist jedes Jahr ein Nachweis nötig.",
  "Verkauft die Holding in der ersten Frist die GmbH oder verkaufst du dann Anteile an der Holding, versteuerst du den Gewinn von damals nachträglich, mit den Beträgen der ersten Sperrfrist (§ 22 Abs. 1 Satz 6 UmwStG). Verkauft die Holding, kommt der Gewinn aus dem Tausch dazu (§ 22 Abs. 2 UmwStG). Ihn rechnet das Programm hier nicht.",
  "Den Tausch selbst erklärt der Befehl „anteilstausch“. Er rechnet nur Anteile ohne laufende Sperrfrist und bricht hier ab.",
  "Den Betrieb zuerst in die Holding und von dort in eine Tochter zu geben, ist ein anderer Weg. Ob er die Sperrfrist verletzt, ist für diesen Fall nicht sicher belegt. Nicht ohne Steuerberatung und verbindliche Auskunft.",
];

export function berechneEinbringung(inhalt: string, heute: Tag): Einbringungsergebnis {
  const jahre = unterstuetzteJahre("einbringung");
  const rechtsstand = Math.min(Math.max(jahrVon(heute), Math.min(...jahre)), Math.max(...jahre));
  const wissen = ladeWissen("einbringung", rechtsstand);
  const d = leseEinbringungsdatei(inhalt, heute, wissen);
  const e = d.einbringung;
  const tarifjahre = [...unterstuetzteJahre("einkommensteuer"), ...unterstuetzteJahre("steuertarif")];
  // Jahre, für die hier Steuer gerechnet wird
  const steuerjahre = d.steuer ? [...new Set([...(e ? [jahrVon(e.stichtag)] : []), ...(d.einzeln && d.einzeln.einkommen !== null ? [jahrVon(d.einzeln.am)] : [])])] : [];
  for (const jahr of steuerjahre) if (!tarifjahre.includes(jahr)) throw new SteuernFehler(`Für ${jahr} kennt das Programm keinen Steuertarif. Setz „steuer“ auf null, dann kommt die Rechnung ohne Steuer.`);

  const gerechnet = e ? rechneEinbringung(d, e, heute, wissen) : null;
  const r = gerechnet?.rechnung ?? null;
  const einzeln = d.einzeln ? rechneEinzeln(d, d.einzeln, wissen) : null;
  const hinweise: string[] = [];
  const einzelheiten: string[] = [];
  const offeneAngaben: string[] = d.dinge.filter((x) => x.wesentlich === "unklar").map((x) => `Ob „${x.name}“ wesentlich ist, ist noch offen.`);
  for (const [art, was] of [["kunden", "fehlen Kunden und Ruf"], ["selbst-geschaffen", "fehlt selbst Geschaffenes wie Software, Domain oder Marke"]] as const) {
    if (!d.dinge.some((x) => x.art === art)) offeneAngaben.push(`Unter „dinge“ ${was}. Gibt es das wirklich nicht? Es steht in keiner Bilanz, kann aber viel wert sein.`);
  }
  // Nach Kunden fragt schon „gleicheKunden“.
  const nichtGenannt = d.einzeln ? d.dinge.filter((x) => (x.art === "selbst-geschaffen" || (x.wesentlich !== "nein" && (x.art === "anlage" || x.art === "ware"))) && !d.einzeln?.uebertragungen.some((u) => u.ding === x.name)).map((x) => x.name) : [];
  if (nichtGenannt.length > 0) offeneAngaben.push(`Nutzt die GmbH es trotzdem: ${nichtGenannt.join(", ")}? Dann trag es unter „uebertragungen“ ein, auch ohne Geld oder nur überlassen. Sonst fehlen hier Gewinn und Warnungen.`);

  if (e && r && gerechnet) {
    const zumBuchwert = r.buchwert.aufstockungCent === 0;
    if (e.wertBetrieb === null) offeneAngaben.push("„wertBetrieb“ fehlt. Ohne ihn gibt es keinen Vergleich mit dem vollen Wert und keine Beträge für einen späteren Verkauf.");
    if (gerechnet.fehlt.length > 0) offeneAngaben.push(`Für ${gerechnet.fehlt.join(", ")} fehlt der Wert. Deshalb fehlt auch, was du sofort versteuerst.`);
    for (const [name, t] of [["antragGestellt", e.antragGestellt], ["schlussbilanzAbgegeben", e.schlussbilanzAbgegeben]] as const) if (t === "unklar") offeneAngaben.push(`„${name}“ ist unklar. Davon hängt ab, ob der Buchwert überhaupt gilt.`);
    if (d.gewinnermittlung === "euer" && d.dinge.some((x) => x.art === "forderung") && !d.schulden.some((x) => x.art === "umsatzsteuer")) offeneAngaben.push("In offenen Rechnungen an Kunden steckt oft Umsatzsteuer. Sie gehört als Schuld „umsatzsteuer“ dazu, auch wenn du sie erst nach der Zahlung abführst. Sonst ist der Gewinn aus dem Übergang zu hoch.");
    if (e.vertragAm > heute) einzelheiten.push(`Der Vertrag ist noch geplant. ${AUSKUNFT_VORHER}`);
    if (e.weg === "sachgruendung" || e.weg === "sachkapitalerhoehung" || e.weg === "ausgliederung") {
      if (r.buchwert.ansatzCent < e.neueAnteile) hinweise.push(`Der Ansatz (${alsText(r.buchwert.ansatzCent)}) ist kleiner als der Nennbetrag der Anteile (${alsText(e.neueAnteile)}). In der Handelsbilanz muss trotzdem das ganze Stammkapital stehen. Steuerlich gleicht das ein Ausgleichsposten aus, es entsteht kein Gewinn (Umwandlungssteuererlass Rn. 20.20).`);
    }
    if (e.stichtag < e.uebergangAm) hinweise.push(`Mit dem Rückbezug gehört der Gewinn ab dem ${tagAlsText(plusTage(e.stichtag, 1))} schon der GmbH. Gehalt, Miete und Zinsen zwischen dir und der GmbH zählen aber erst ab dem Vertrag darüber, nicht rückwirkend (Umwandlungssteuererlass Rn. 20.16).`);
    if (!zumBuchwert && e.wertBetrieb === null) hinweise.push("Ohne „wertBetrieb“ ist auch nicht geprüft, ob der höhere Ansatz überhaupt möglich ist.");
    if (r.buchwert.sofort.some((z) => z.text.startsWith("Übergang"))) hinweise.push("Der Gewinn aus dem Übergang von der EÜR fällt auf beiden Wegen an, obwohl kein Geld fließt. Bei einem Gewerbe zählt er auch für die Gewerbesteuer.");
    if (d.steuer) {
      if (r.buchwert.steuer === null && gerechnet.fehlt.length === 0) hinweise.push("Hier entsteht ein Verlust, der höher ist als dein übriges Einkommen. Wie er sich verrechnet, rechnet das Programm nicht.");
      if (r.voll && altGenug(d.steuer, e, wissen) === "unklar") hinweise.push("Ob dein Alter am Stichtag oder am Übergang zählt, ist hier offen. Freibetrag und ermäßigter Satz sind deshalb nicht gerechnet.");
      if (r.voll && (r.voll.nachFreibetragCent ?? 0) > wissen.wert("ermaessigtBis")) hinweise.push(`Über ${alsText(wissen.wert("ermaessigtBis"))} Gewinn gilt der ermäßigte Satz nur für einen Teil. Das rechnet das Programm nicht.`);
    }
    if (r.sperrfrist.stand !== "vorbei") hinweise.push("In der Sperrfrist zählen auch andere Schritte wie ein Verkauf: Anteile ohne Geld in eine Firma geben, die GmbH auflösen oder umwandeln, Einlagen zurückzahlen, ins Ausland ziehen (§ 22 Abs. 1 Satz 6 UmwStG).");
    if (r.reservenCent !== null) {
      einzelheiten.push("Verkaufst du nur einen Teil der Anteile, gelten die Beträge je Jahr für diesen Teil.");
      einzelheiten.push("Der Gewinn aus dem Verkauf der Anteile selbst kommt dazu. Der Einbringungsgewinn I erhöht dafür deine Anschaffungskosten (§ 22 Abs. 1 Satz 4 UmwStG).");
      if (r.kostenCent > 0 && r.reservenCent > 0) einzelheiten.push(`Bei einem Verkauf in der Sperrfrist zieht der Einbringungsgewinn I die Kosten ab. Der Gewinn im Jahr ${jahrVon(e.stichtag)} steigt dafür nachträglich um ${alsText(r.kostenCent)} (Umwandlungssteuererlass Rn. 22.09). In der Steuer je Jahr ist das enthalten.`);
    }
    hinweise.push("Ein Gewerbeverlust deines Betriebs geht nicht auf die GmbH über (§ 23 Abs. 5 UmwStG). Ein Verlustvortrag bei der Einkommensteuer bleibt bei dir.");
    for (const n of r.nachweise) {
      if (n.landesfeiertag && (n.stand === "kuenftig" || n.stand === "faellig")) einzelheiten.push(`Der ${tagAlsText(n.frist)} ist in manchen Bundesländern ein Feiertag (${n.landesfeiertag}). Halt trotzdem diesen Tag ein.`);
    }
    const fehlt = r.nachweise.filter((n) => !["erbracht", "anerkannt", "kuenftig", "faellig"].includes(n.stand) && n.frist < heute);
    const [erster] = fehlt;
    if (erster) {
      const betrag = r.jahre[erster.nr - 1]?.gewinnCent ?? null;
      hinweise.unshift(`ACHTUNG: Der Nachweis zum ${tagAlsText(erster.stichtag)} fehlt oder zählt vielleicht nicht, Frist war der ${tagAlsText(erster.frist)}. Zählt er nicht, gelten die Anteile am ${tagAlsText(erster.sonstVeraeussertAm)} als verkauft${betrag === null ? "" : `, und der Einbringungsgewinn I ist ${alsText(betrag)}`}. Schick ihn sofort nach und hol dir Hilfe. Das Finanzamt kann ihn noch berücksichtigen, solange sich die Bescheide ändern lassen (Umwandlungssteuererlass Rn. 22.33).`);
    }
  }

  if (d.steuer === null) hinweise.push("Ohne den Abschnitt „steuer“ stehen hier nur Gewinne, keine Steuer.");
  if (steuerjahre.length > 0) hinweise.push(...new Set(steuerjahre.flatMap((jahr) => weitergeltenderTarif(jahr).hinweise)));
  if (steuerjahre.length > 0) einzelheiten.push("Die Steuer ist der Unterschied zum Jahr ohne Wechsel, ohne Kirchensteuer, Gewerbesteuer und Zinsen. Elterngeld und andere Einkünfte, die nur den Steuersatz ändern, sind nicht berücksichtigt.");
  if (d.steuer && d.einzeln && d.einzeln.uebertragungen.length > 0 && d.einzeln.einkommen === null) offeneAngaben.push(`Für die Steuer auf einzelne Dinge fehlt dein Einkommen ${jahrVon(d.einzeln.am)} ohne den Wechsel („einkommen“ unter „einzeln“).`);

  const holding = d.holding && e && r ? ((h): Holdingkette => ({
    name: h.name, am: h.am, sperrfrist: h.am ? sperrfrist(h.am, heute, wissen) : null, nachweise: h.am ? nachweisfristen(h.am, [], heute, wissen) : [],
    inErsterSperrfrist: h.am === null ? null : h.am <= r.sperrfrist.ende,
    regeln: h.am !== null && h.am > r.sperrfrist.ende ? ["Die erste Sperrfrist ist dann vorbei. Es gilt nur die neue ab dem Tausch. Den Tausch prüft der Befehl „anteilstausch“."] : [...KETTE],
  }))(d.holding) : null;
  const naechster = r?.nachweise.find((n) => ["fehlt", "zu-frueh", "faellig", "kuenftig"].includes(n.stand));
  const schonInHolding = holding?.am !== null && holding?.am !== undefined && holding.am <= heute;
  if (schonInHolding) hinweise.push("Die Anteile sind schon in der Holding. Für den Nachweis reicht die Vorlage dann nicht, es geht jetzt um zwei Arten von Anteilen. Lass ihn von einer Steuerberatung vorbereiten.");
  const antrag = e && r && e.antragGestellt === null && r.buchwert.aufstockungCent === 0 ? antragsschreiben(d, e, r.buchwert.buchwertCent) : null;
  if (e && r && e.antragGestellt === null && r.buchwert.aufstockungCent > 0) hinweise.push("Für den Antrag gibt es hier keine Vorlage, weil die GmbH mehr als den Buchwert ansetzen muss. Lass ihn von einer Steuerberatung schreiben.");
  const nachweis = e && naechster && e.uebergangAm <= heute && !schonInHolding ? nachweisbrief(d, e, naechster) : null;

  const schritte = [
    ...(e && r ? [{ weg: "Ganzen Betrieb einbringen", schritte: schritteDerEinbringung(d, e, { buchwert: r.buchwert.buchwertCent, zumBuchwert: r.buchwert.aufstockungCent === 0 }, r.nachweise, wissen) }] : []),
    ...(d.einzeln && einzeln ? [{ weg: einzeln.neuanfang ? "Neu anfangen, alten Betrieb auslaufen lassen" : "Einzelne Dinge übertragen", schritte: schritteEinzeln(d, d.einzeln, wissen) }] : []),
  ];
  const ausSchritten = new Set(schritte.flatMap((w) => w.schritte.flatMap((s) => s.quellen.map((q) => q.url))));
  const ausRechnung = new Set([
    "ao108", ...(r ? ["umwstg20", "umwstg22", "umwstg23", "erlass", "bewg11"] : []), ...(r?.voll ? ["gewstr71"] : []), ...(r?.voll && d.steuer ? ["estg16", "estg34", "bmf2005"] : []),
    ...(r && d.gewinnermittlung === "euer" ? ["r45", "r46", "h46"] : []), ...(d.dinge.some((x) => x.art === "selbst-geschaffen") ? ["estg5"] : []),
    ...(einzeln ? ["estg6", "ksth8", "h43"] : []), ...(einzeln?.posten.some((p) => p.weg === "ueberlassen") ? ["h157"] : []),
  ]);

  return {
    art: "einbringung", rechtsstand, heute, person: d.person, betrieb: d.betrieb, gesellschaft: d.gesellschaft,
    einbringung: r, einzeln, holding, schritte,
    hilfe: hilfeNoetig(d, holding !== null && holding.inErsterSperrfrist !== false), hinweise, einzelheiten, offeneAngaben,
    naechsterSchritt: naechsterSchritt(d, schritte[0]?.schritte ?? [], r?.nachweise ?? [], heute),
    offeneRechtsfragen: [
      ...(r?.buchwert.sofort.some((z) => z.text.startsWith("Übergang")) ? ["uebergangVerteilen"] : []),
      ...(r ? ["fristwochenende"] : []), ...(r?.nachweise.some((n) => n.nichtEindeutig) ? ["letzterNachweis"] : []),
      ...(einzeln?.posten.some((p) => p.verdeckteEinlageCent !== null) ? ["teilwert"] : []),
    ].map((id) => wissen.datei.werte[id]?.text ?? id).map((t) => `${t}.`),
    schreiben: antrag || nachweis ? { antrag, nachweis, weg: [...WEG] } : null,
    quellen: mitTarifquellen(Object.entries(wissen.datei.quellen).filter(([id, q]) => ausRechnung.has(id) || ausSchritten.has(q.url)).map(([, q]) => q), Math.max(0, ...steuerjahre)),
    nichtUnterstuetzt: EINBRINGUNG_NICHT_UNTERSTUETZT,
  };
}
