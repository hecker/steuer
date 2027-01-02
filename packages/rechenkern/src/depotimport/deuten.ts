/** Deutet die Zeilen einer CSV-Datei. Was nicht genau passt, wird gemeldet, nichts wird geraten. */
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import {
  type Depotangaben, type Handzeile, type Rohzeile, STEUERSPALTEN, type Spalte, type Spaltenangaben, type Steuern, type Tabelle, type Zeilenart,
} from "./format.ts";
import type { Zeilenmeldungen } from "./meldungen.ts";
import { type Zahl, betragVon, leseZahl, leseZeitpunkt } from "./zahl.ts";

export interface Gedeutet {
  zeilen: Rohzeile[];
  hand: { zeile: number; grund: string }[];
  hinweise: string[];
}

const KEINE_STEUERN: Steuern = { quellensteuer: 0n, kapitalertragsteuer: 0n, solidaritaetszuschlag: 0n, kirchensteuer: 0n, steuern: 0n };
const zeige = (text: string): string => `„${text.slice(0, 40)}“`;

/** Zugriff nach Spaltenname. Jede Zeile muss so viele Felder haben wie die Kopfzeile. */
function zugriff(t: Tabelle, m: Zeilenmeldungen): (z: Tabelle["zeilen"][number], name: string) => string {
  const stellen = new Map(t.spalten.map((n, i) => [n, i]));
  for (const z of t.zeilen) if (z.felder.length !== t.spalten.length) m.melde(t.datei, z.nummer, `${z.felder.length} statt ${t.spalten.length} Spalten.`);
  m.wirf();
  return (z, name) => z.felder[stellen.get(name) ?? -1] ?? "";
}

/** Die Zeile trägt der Mensch selbst ein. Der Tag muss passen, sonst ist vielleicht eine neue Datei mit anderen Zeilen da. */
function vonHand(selbst: readonly Handzeile[], t: Tabelle, nummer: number, tag: string, m: Zeilenmeldungen): Handzeile | null {
  const h = selbst.find((x) => x.datei === t.datei && x.zeile === nummer);
  if (h && h.datum !== tag) m.melde(t.datei, nummer, `Unter „selbst“ steht für diese Zeile der ${h.datum}, in der Datei ${tag}. Ist es noch dieselbe Datei?`);
  return h ?? null;
}

const PP_DE = ["Datum", "Typ", "Wert", "Buchungswährung", "Bruttobetrag", "Währung Bruttobetrag", "Wechselkurs", "Gebühren", "Steuern", "Stück", "ISIN", "WKN", "Ticker-Symbol", "Wertpapiername", "Notiz"];
const PP_EN = ["Date", "Type", "Value", "Transaction Currency", "Gross Amount", "Currency Gross Amount", "Exchange Rate", "Fees", "Taxes", "Shares", "ISIN", "WKN", "Ticker Symbol", "Security Name", "Note"];
type PpArt = Zeilenart | "umbuchung" | "lieferung" | "gebuehrenerstattung" | "zinsbelastung";
const PP_TYPEN: Readonly<Record<string, PpArt>> = {
  "Kauf": "kauf", "Buy": "kauf", "Verkauf": "verkauf", "Sell": "verkauf", "Einlage": "geld", "Deposit": "geld", "Entnahme": "geld", "Withdrawal": "geld",
  "Dividende": "dividende", "Dividend": "dividende", "Zinsen": "zinsen", "Interest": "zinsen", "Zinsbelastung": "zinsbelastung", "Interest Charge": "zinsbelastung",
  "Gebühren": "gebuehr", "Fees": "gebuehr", "Gebührenerstattung": "gebuehrenerstattung", "Fees Refund": "gebuehrenerstattung",
  "Steuern": "steuer", "Taxes": "steuer", "Steuerrückerstattung": "steuererstattung", "Tax Refund": "steuererstattung",
  "Umbuchung (Eingang)": "umbuchung", "Umbuchung (Ausgang)": "umbuchung", "Transfer (Inbound)": "umbuchung", "Transfer (Outbound)": "umbuchung",
  "Einlieferung": "lieferung", "Delivery (Inbound)": "lieferung", "Auslieferung": "lieferung", "Delivery (Outbound)": "lieferung",
};
const PP_GRUND: Partial<Record<PpArt, string>> = {
  lieferung: "Einlieferung oder Auslieferung. Die Datei sagt nicht, woher die Stücke kommen und was sie gekostet haben.",
  umbuchung: "Umbuchung von Wertpapieren in ein anderes Depot.",
  gebuehrenerstattung: "Erstattung einer Gebühr. Zu welchem Geschäft sie gehört, steht nicht in der Datei.",
  zinsbelastung: "Gezahlte Zinsen.",
};

export function deutePortfolioPerformance(t: Tabelle, a: Depotangaben, m: Zeilenmeldungen): Gedeutet {
  const gleich = (namen: readonly string[]): boolean => namen.length === t.spalten.length && namen.every((n, i) => n === t.spalten[i]);
  if (!gleich(PP_DE) && !gleich(PP_EN)) {
    throw new SteuernFehler(`${t.datei}: Die Spalten sind nicht die des Exports „Buchungen“ aus Portfolio Performance. Erwartet: ${PP_DE.join(", ")}. Anderer Export oder andere Version? Dann nimm "quelle": "spalten" und ordne die Spalten zu.`);
  }
  const feld = zugriff(t, m);
  const [datum, typ, wert, waehrung, brutto, bruttoWaehrung, kurs, gebuehren, steuern, stueck, isin, wkn, ticker, name] = t.spalten as [string, string, string, string, string, string, string, string, string, string, string, string, string, string];
  // „Wert“ hat immer zwei Nachkommastellen. Daran ist das Dezimalzeichen sicher zu erkennen.
  const zeichen = new Set(t.zeilen.map((z) => /([.,])\d{2}$/.exec(feld(z, wert))?.[1]));
  const [dezimal] = zeichen;
  if (t.zeilen.length > 0 && (zeichen.size !== 1 || dezimal === undefined)) {
    throw new SteuernFehler(`${t.datei}: In der Spalte „${wert}“ steht nicht überall ein Betrag mit zwei Nachkommastellen und demselben Dezimalzeichen. War beim Export der Diskret-Modus an? Dann ausschalten und neu exportieren.`);
  }
  const ergebnis: Gedeutet = { zeilen: [], hand: [], hinweise: [] };
  for (const z of t.zeilen) {
    const melde = (text: string): void => m.melde(t.datei, z.nummer, text);
    const zeit = leseZeitpunkt(feld(z, datum), "JJJJ-MM-TT");
    if (!zeit) { melde(`Das Datum ${zeige(feld(z, datum))} ist nicht lesbar.`); continue; }
    const hand = vonHand(a.selbst, t, z.nummer, zeit.tag, m);
    if (hand) { ergebnis.hand.push({ zeile: z.nummer, grund: hand.grund }); continue; }
    const ppArt = Object.hasOwn(PP_TYPEN, feld(z, typ)) ? PP_TYPEN[feld(z, typ)] : undefined;
    if (ppArt === undefined) { melde(`Den Typ ${zeige(feld(z, typ))} kennt das Programm nicht.`); continue; }
    const zahl = (spalte: string): bigint => {
      const text = feld(z, spalte);
      if (text === "") return 0n;
      const gelesen = leseZahl(text, dezimal as "," | ".");
      if (!gelesen) melde(`„${spalte}“ ${zeige(text)} ist keine lesbare Zahl.`);
      return gelesen?.wert ?? 0n;
    };
    const mitStueck = feld(z, stueck) !== "";
    const grund = ppArt === "umbuchung" && !mitStueck ? undefined : PP_GRUND[ppArt];
    const fremdBetrag = feld(z, brutto) === "" ? null : { betrag: zahl(brutto), kurs: zahl(kurs), waehrung: feld(z, bruttoWaehrung) };
    if (fremdBetrag && (!/^[A-Z]{3}$/.test(fremdBetrag.waehrung) || fremdBetrag.kurs <= 0n)) melde("Zum Bruttobetrag in fremder Währung fehlt die Währung oder der Wechselkurs.");
    if (!/^[A-Z]{3}$/.test(feld(z, waehrung))) melde(`Die Währung ${zeige(feld(z, waehrung))} ist kein Kürzel aus drei Buchstaben.`);
    const abzug = { gebuehren: zahl(gebuehren), steuern: zahl(steuern) };
    if (abzug.gebuehren < 0n || abzug.steuern < 0n) melde("Gebühren oder Steuern sind negativ.");
    ergebnis.zeilen.push({
      datei: t.datei, zeile: z.nummer, tag: zeit.tag, zeit: zeit.zeit === "00:00:00" ? "" : zeit.zeit, utc: false,
      art: grund !== undefined ? "hand" : ppArt === "umbuchung" ? "geld" : (ppArt as Zeilenart), grund: grund ?? "",
      kennungen: [isin, wkn, ticker, name].map((s) => feld(z, s)).filter((s) => s !== ""), bezeichnung: feld(z, name),
      stueck: mitStueck ? zahl(stueck) : null, stueckStellen: 0, preis: null, betrag: zahl(wert), betragIst: "nach-abzug",
      gebuehren: abzug.gebuehren, gebuehrenInEuro: false, steuern: { ...KEINE_STEUERN, steuern: abzug.steuern },
      waehrung: feld(z, waehrung), kurs: null, fremd: fremdBetrag, nummer: null,
    });
  }
  return ergebnis;
}

const KRAKEN_NOETIG = ["txid", "pair", "time", "type", "price", "cost", "fee", "vol", "margin", "misc"];
/** In der Anleitung heißt die Spalte „order-type“, in Dateien kommt auch „ordertype“ vor. Gebraucht wird sie nicht. */
const KRAKEN_EGAL = ["ordertxid", "ordertype", "order-type", "ledgers"];

export function deuteKraken(t: Tabelle, a: Depotangaben, m: Zeilenmeldungen): Gedeutet {
  const fehler = KRAKEN_NOETIG.filter((n) => !t.spalten.includes(n)).map((n) => `${t.datei}: Die Spalte „${n}“ fehlt. Gebraucht wird der Export „Trades“ von Kraken, nicht „Ledgers“.`);
  for (const n of t.spalten) {
    if (!KRAKEN_NOETIG.includes(n) && !KRAKEN_EGAL.includes(n) && !a.ignorieren.includes(n)) fehler.push(`${t.datei}: Die Spalte ${zeige(n)} steht nicht in der Anleitung von Kraken. Schau nach, was sie enthält. Brauchst du sie nicht, nimm sie in „ignorieren“ auf.`);
  }
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const feld = zugriff(t, m);
  const ergebnis: Gedeutet = { zeilen: [], hand: [], hinweise: [] };
  for (const z of t.zeilen) {
    const melde = (text: string, selbst = false): void => m.melde(t.datei, z.nummer, text, selbst);
    const zeit = leseZeitpunkt(feld(z, "time"), "JJJJ-MM-TT");
    if (!zeit || zeit.zeit === "") { melde(`Der Zeitpunkt ${zeige(feld(z, "time"))} ist nicht lesbar.`); continue; }
    const hand = vonHand(a.selbst, t, z.nummer, zeit.tag, m);
    if (hand) { ergebnis.hand.push({ zeile: z.nummer, grund: hand.grund }); continue; }
    const art = { buy: "kauf", sell: "verkauf" }[feld(z, "type")] as "kauf" | "verkauf" | undefined;
    if (!art) { melde(`„type“ ist ${zeige(feld(z, "type"))}, erwartet wird buy oder sell.`); continue; }
    const zahl = (spalte: string): Zahl => {
      const gelesen = leseZahl(feld(z, spalte), ".");
      if (!gelesen) melde(`„${spalte}“ ${zeige(feld(z, spalte))} ist keine lesbare Zahl.`);
      return gelesen ?? { wert: 0n, stellen: 0, mehrdeutig: false };
    };
    const paar = a.paare.get(feld(z, "pair"));
    if (!paar) { melde(`Das Handelspaar ${zeige(feld(z, "pair"))} fehlt in „paare“. Trag ein, was gekauft („wert“) und womit bezahlt wird („gegen“).`); continue; }
    if (zahl("margin").wert !== 0n || feld(z, "misc") !== "") melde("Das sieht nach Margin-Handel aus („margin“ oder „misc“ ist gefüllt).", true);
    const tauschgrund = paar.gegen === "EUR" ? "" : `Bezahlt wurde mit ${paar.gegen}, nicht mit Euro. Bei einem Kryptowert ist das ein Tausch.`;
    const preis = zahl("price");
    ergebnis.zeilen.push({
      datei: t.datei, zeile: z.nummer, tag: zeit.tag, zeit: zeit.zeit, utc: true, art: tauschgrund === "" ? art : "hand", grund: tauschgrund,
      kennungen: [paar.wert], bezeichnung: paar.wert, stueck: zahl("vol").wert, stueckStellen: zahl("vol").stellen, preis, betrag: zahl("cost").wert, betragIst: "vor-abzug",
      gebuehren: zahl("fee").wert, gebuehrenInEuro: false, steuern: KEINE_STEUERN, waehrung: paar.gegen, kurs: null, fremd: null, nummer: feld(z, "txid"),
    });
    if (feld(z, "txid") === "") melde("„txid“ ist leer.");
    if (preis.wert < 0n || zahl("fee").wert < 0n) melde("Preis oder Gebühr ist negativ.");
  }
  return ergebnis;
}

export function deuteSpalten(t: Tabelle, a: Depotangaben, c: Spaltenangaben, m: Zeilenmeldungen): Gedeutet {
  const s = c.spalten;
  const genannt = Object.values(s);
  const fehler: string[] = [];
  const gefunden = `Zeile ${c.kopfzeile} hat die Spalten: ${t.spalten.slice(0, 40).map(zeige).join(", ")}.`;
  for (const n of [...genannt, ...c.ignorieren]) {
    const wieOft = t.spalten.filter((x) => x === n).length;
    if (wieOft === 0) fehler.push(`${t.datei}: Die Spalte ${zeige(n)} gibt es nicht. ${gefunden}`);
    if (wieOft > 1 && genannt.includes(n)) fehler.push(`${t.datei}: Die Spalte ${zeige(n)} gibt es mehrfach.`);
  }
  t.spalten.forEach((n, i) => {
    if (genannt.includes(n) || c.ignorieren.includes(n) || (n === "" && t.zeilen.every((z) => (z.felder[i] ?? "") === ""))) return;
    fehler.push(`${t.datei}: Die Spalte ${zeige(n)} ist nicht beschrieben. Ordne sie zu oder nimm sie in „ignorieren“ auf.`);
  });
  if (fehler.length > 0) throw new SteuernFehler(fehler);

  const feld = zugriff(t, m);
  const wert = (z: Tabelle["zeilen"][number], n: Spalte): string => (s[n] === undefined ? "" : feld(z, s[n]));
  const ergebnis: Gedeutet = { zeilen: [], hand: [], hinweise: [] };
  const unklar: number[] = [];
  let belegt = false;
  for (const z of t.zeilen) {
    const melde = (text: string, selbst = false): void => m.melde(t.datei, z.nummer, text, selbst);
    const zeit = leseZeitpunkt(wert(z, "datum"), c.datum);
    if (!zeit) { melde(`Das Datum ${zeige(wert(z, "datum"))} passt nicht zum Format ${c.datum}.`); continue; }
    const uhrzeit = wert(z, "uhrzeit");
    if (uhrzeit !== "" && !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(uhrzeit)) melde(`Die Uhrzeit ${zeige(uhrzeit)} ist nicht lesbar.`);
    const hand = vonHand(a.selbst, t, z.nummer, zeit.tag, m);
    if (hand) { ergebnis.hand.push({ zeile: z.nummer, grund: hand.grund }); continue; }
    const art = c.arten.get(wert(z, "art"));
    if (art === undefined) { melde(`Die Buchungsart ${zeige(wert(z, "art"))} fehlt in „arten“.`, true); continue; }
    const zahl = (n: Spalte): Zahl => {
      const text = wert(z, n);
      if (text === "") return { wert: 0n, stellen: 0, mehrdeutig: false };
      const gelesen = leseZahl(text, c.dezimalzeichen);
      if (!gelesen) melde(`„${s[n]}“ ${zeige(text)} ist mit dem Dezimalzeichen „${c.dezimalzeichen}“ nicht lesbar.`);
      // „1.234“ kann 1234 oder 1,234 heißen. Erst eine Zahl wie „12,50“ in derselben Datei macht das Dezimalzeichen sicher.
      if (gelesen && (gelesen.mehrdeutig || (gelesen.stellen === 3 && betragVon(gelesen.wert) < 1000n * 10n ** 18n))) unklar.push(z.nummer);
      else if (gelesen && gelesen.stellen > 0) belegt = true;
      return gelesen ?? { wert: 0n, stellen: 0, mehrdeutig: false };
    };
    const abzug = (n: Spalte): bigint => (c.abzuegeMit === "minus" ? -zahl(n).wert : zahl(n).wert);
    const steuern = { ...KEINE_STEUERN };
    for (const n of STEUERSPALTEN) steuern[n] = abzug(n);
    const gebuehren = abzug("gebuehren");
    if (a.ziel !== "bescheinigung") {
      if (gebuehren < 0n) melde(`Die Gebühr hat ein anderes Vorzeichen, als „abzuegeMit“ sagt. Ist es eine Erstattung?`, true);
      if (Object.values(steuern).some((x) => x < 0n)) melde(`Eine Steuer hat ein anderes Vorzeichen, als „abzuegeMit“ sagt. Ist es eine Erstattung?`, true);
    }
    const waehrung = c.waehrung ?? wert(z, "waehrung");
    if (!/^[A-Z]{3}$/.test(waehrung) && !(art === "geld" && waehrung === "")) melde(`Die Währung ${zeige(waehrung)} ist kein Kürzel aus drei Buchstaben.`);
    const gebuehrenWaehrung = s.gebuehrenWaehrung === undefined || gebuehren === 0n ? waehrung : wert(z, "gebuehrenWaehrung");
    if (gebuehrenWaehrung !== waehrung && gebuehrenWaehrung !== "EUR") melde(`Die Gebühr ist in ${zeige(gebuehrenWaehrung)}, der Betrag in ${zeige(waehrung)}. Das wird nicht unterstützt.`, true);
    if (gebuehrenWaehrung !== waehrung && c.betragIst === "nach-abzug") melde("Die Gebühr hat eine andere Währung als der Betrag und ist darin schon abgezogen. Das lässt sich nicht trennen.", true);
    if (wert(z, "betrag") === "" && art !== "geld") melde(`„${s.betrag}“ ist leer.`, true);
    const kurswert = zahl("wechselkurs");
    const preis = wert(z, "preis") === "" ? null : zahl("preis");
    if (preis && preis.wert < 0n) melde("Der Preis je Stück ist negativ.", true);
    ergebnis.zeilen.push({
      datei: t.datei, zeile: z.nummer, tag: zeit.tag, zeit: uhrzeit === "" ? zeit.zeit : uhrzeit.padEnd(8, ":00"), utc: zeit.utc, art, grund: "",
      kennungen: wert(z, "kennung") === "" ? [] : [wert(z, "kennung")], bezeichnung: "",
      stueck: wert(z, "stueck") === "" ? null : zahl("stueck").wert, stueckStellen: zahl("stueck").stellen, preis, betrag: zahl("betrag").wert, betragIst: c.betragIst,
      gebuehren, gebuehrenInEuro: gebuehrenWaehrung !== waehrung, steuern, waehrung,
      kurs: waehrung === "EUR" || kurswert.wert === 0n || c.kursrichtung === null ? null : { text: wert(z, "wechselkurs"), wert: kurswert.wert, richtung: c.kursrichtung },
      fremd: null, nummer: null,
    });
    if (kurswert.wert < 0n) melde("Der Wechselkurs ist negativ.");
  }
  for (const z of t.ausgelassen) {
    if (leseZeitpunkt(wert(z, "datum"), c.datum)) m.melde(t.datei, z.nummer, "Laut „schlusszeilen“ ist das kein Geschäft, die Zeile beginnt aber wie eines. Bitte die Zahl prüfen.");
  }
  if (c.kopfzeile > 1) ergebnis.hinweise.push(`${t.datei}: Die Zeilen vor Zeile ${c.kopfzeile} zählen laut „kopfzeile“ nicht.`);
  if (unklar.length > 0 && !belegt) for (const n of new Set(unklar)) m.melde(t.datei, n, "Eine Zahl wie „1.234“ kann 1234 oder 1,234 heißen. Keine andere Zahl der Datei zeigt, welches Dezimalzeichen gilt.", true);
  if (s.gebuehren === undefined) ergebnis.hinweise.push(`${t.datei}: Es ist keine Spalte für Gebühren zugeordnet. Die Gebühren stehen deshalb auf 0,00. Stimmt das?`);
  if (!STEUERSPALTEN.some((n) => s[n] !== undefined)) ergebnis.hinweise.push(`${t.datei}: Es ist keine Spalte für Steuern zugeordnet. Einbehaltene Steuer kann das Programm dann nur in eigenen Zeilen erkennen.`);
  return ergebnis;
}
