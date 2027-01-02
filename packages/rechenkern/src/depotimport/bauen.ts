/** Macht aus gedeuteten Zeilen den Abschnitt für Anlage KAP, Krypto oder Holding. Jede Zeile wird übernommen oder mit Grund genannt. */
import { jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsEingabe, anteil, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT } from "../holding/format.ts";
import { hundertstel } from "../holding/steuern.ts";
import { mengeAlsText } from "../krypto/menge.ts";
import { andererTag, deuteKraken, deutePortfolioPerformance, deuteSpalten } from "./deuten.ts";
import {
  AUFBAU_QUELLEN, DEPOTIMPORT_NICHT_UNTERSTUETZT, type Depotangaben, type Depotimport, HOECHSTENS_ZEILEN, type Importwertpapier, type Rohzeile, type Depotsteuervergleich, type Tabelle, type Vorschauzeile, type Zeilenergebnis,
} from "./format.ts";
import { Zeilenmeldungen, zeilenText } from "./meldungen.ts";
import { ordneSteuernZu, pruefeDoppelte, pruefeVorzeichen, verdachtAlsText } from "./pruefen.ts";
import { EINS, alsCent, betragVon, teile } from "./zahl.ts";

const MILLIONSTEL = 10n ** 12n;
const ISIN = /^[A-Z]{2}[A-Z0-9]{9}\d$/;

interface Betraege { brutto: Cent; gebuehren: Cent; gebuehrenEuro: Cent; quellensteuer: Cent; kapitalertragsteuer: Cent; solidaritaetszuschlag: Cent; kirchensteuer: Cent; steuern: Cent; steuer: Cent }
/** Was aus einer Zeile wird. Mehr gibt es nicht, damit keine Zeile still verschwindet. */
type Ausgang = { neu: Record<string, unknown>; gruppe?: string; name: string } | { unnoetig: string } | { fehler: string };
type Regel = (z: Rohzeile, b: Betraege) => Ausgang;

function betraege(z: Rohzeile): Betraege {
  const s = z.steuern;
  const steuern = s.quellensteuer + s.kapitalertragsteuer + s.solidaritaetszuschlag + s.kirchensteuer + s.steuern;
  const netto = betragVon(z.betrag);
  const abzug = z.gebuehrenInEuro ? steuern : z.gebuehren + steuern;
  const brutto = z.betragIst === "vor-abzug" ? netto : z.art === "kauf" ? netto - abzug : netto + abzug;
  const teil = { quellensteuer: alsCent(s.quellensteuer), kapitalertragsteuer: alsCent(s.kapitalertragsteuer), solidaritaetszuschlag: alsCent(s.solidaritaetszuschlag), kirchensteuer: alsCent(s.kirchensteuer), steuern: alsCent(s.steuern) };
  return {
    brutto: alsCent(brutto), gebuehren: z.gebuehrenInEuro ? 0 : alsCent(z.gebuehren), gebuehrenEuro: z.gebuehrenInEuro ? alsCent(z.gebuehren) : 0, ...teil,
    steuer: teil.quellensteuer + teil.kapitalertragsteuer + teil.solidaritaetszuschlag + teil.kirchensteuer + teil.steuern,
  };
}

/** Größter Fehler, der allein durch gerundete Anzeige von a und b entsteht, plus ein Cent für das Ergebnis. null: genau */
function spielraum(a: bigint, stellenA: number | null, b: bigint, stellenB: number): bigint {
  const halb = (stellen: number): bigint => 10n ** BigInt(18 - stellen) / 2n;
  return teile(a * halb(stellenB) + (stellenA === null ? 0n : b * halb(stellenA)), EINS) + EINS / 100n;
}

/** Stück mal Kurs muss den Betrag ergeben. So fällt eine falsch zugeordnete Spalte auf. false: Ein falsches „betragIst“ bliebe unbemerkt. */
function pruefeRechnung(z: Rohzeile, b: Betraege, m: Zeilenmeldungen): boolean {
  let sicher = !handel(z);
  const brutto = BigInt(b.brutto) * (EINS / 100n);
  if (z.preis && z.stueck !== null && (z.art === "kauf" || z.art === "verkauf")) {
    const stueck = betragVon(z.stueck);
    const soll = teile(stueck * z.preis.wert, EINS);
    const erlaubt = spielraum(stueck, z.stueckStellen < 3 ? null : z.stueckStellen, z.preis.wert, Math.max(2, z.preis.stellen));
    sicher = b.gebuehren === 0 || BigInt(b.gebuehren) * (EINS / 100n) > erlaubt;
    if (betragVon(soll - brutto) > erlaubt) {
      m.melde(z.datei, z.zeile, "Stück mal Preis ergibt nicht den Betrag vor Gebühren und Steuern. Stimmen die Spalten, das Dezimalzeichen, „betragIst“ und die Währung des Preises?", true);
    }
  }
  if (z.fremd) {
    const fremd = betragVon(z.fremd.betrag);
    // Portfolio Performance zeigt den Wechselkurs mit vier Nachkommastellen.
    if (betragVon(teile(fremd * z.fremd.kurs, EINS) - brutto) > spielraum(fremd, 2, z.fremd.kurs, 4)) {
      m.melde(z.datei, z.zeile, "Bruttobetrag mal Wechselkurs ergibt nicht den Betrag vor Gebühren und Steuern.", true);
    }
  }
  return sicher;
}

/** Anteil nach dem Abkommen. Was darüber liegt, rechnet Deutschland nicht an. */
const anrechenbarNach = (betrag: Cent, satz: number): Cent => anteil(betrag, satz, 100 * EIN_PROZENT);

const handel = (z: Rohzeile): z is Rohzeile & { art: "kauf" | "verkauf" } => z.art === "kauf" || z.art === "verkauf";
const LAUFENDE_KOSTEN = "Laufende Kosten und gezahlte Zinsen zählen privat nicht extra, sie stecken im Sparer-Pauschbetrag (§ 20 Abs. 9 EStG). Gehört die Gebühr zu einem Kauf oder Verkauf, trag sie dort von Hand dazu.";
const GELD = "Ein- oder Auszahlung oder Umbuchung von Geld, für die Steuer ohne Bedeutung.";
/** Steuer wird manchmal erst im Januar gebucht. Zugeordnete Zeilen kommen hier nicht an. */
const ANDERES_JAHR = (jahr: number): string => `Steuer in einer eigenen Zeile, nicht aus ${jahr}. Gehört sie zu einem Ertrag aus ${jahr}, trag sie dort von Hand dazu.`;
const EIGENE_STEUER = "Steuer in einer eigenen Zeile. Zu welchem Ertrag sie gehört, ist nicht eindeutig.";

/** Findet das Wertpapier über ISIN, WKN, Kürzel oder Name. */
function finde(z: Rohzeile, liste: readonly Importwertpapier[]): Importwertpapier | string {
  const treffer = liste.filter((w) => z.kennungen.includes(w.kennung));
  const [w] = treffer;
  const name = z.kennungen.slice(0, 1).concat(z.bezeichnung !== "" && z.bezeichnung !== z.kennungen[0] ? [z.bezeichnung] : []).join(", ");
  if (!w) return z.kennungen.length === 0 ? "In der Zeile steht kein Wertpapier." : `„${name}“ fehlt in „wertpapiere“. Trag Kennung, Name und Art ein.`;
  return treffer.length > 1 ? `„${name}“ passt zu mehreren Einträgen in „wertpapiere“.` : w;
}

/** Stück und Beträge, die jedes Ziel braucht */
function handelsfehler(z: Rohzeile, b: Betraege): string | null {
  if (z.stueck === null || z.stueck === 0n) return "Die Stückzahl fehlt oder ist 0.";
  if (b.brutto <= 0) return "Der Betrag vor Gebühren und Steuern ist 0,00 oder kleiner.";
  if (b.steuer !== 0) return "Auf den Kauf oder Verkauf wurde Steuer einbehalten. Ob es eine ausländische Steuer auf den Gewinn oder eine Börsensteuer ist, steht nicht in der Datei.";
  return null;
}

function regelAnlageKap(a: Depotangaben, jahr: number): Regel {
  const geld = (z: Rohzeile): { felder: Record<string, string>; inWaehrung: (cent: Cent) => Cent } | string => {
    if (z.waehrung === "EUR") return { felder: { waehrung: "EUR" }, inWaehrung: (c) => c };
    if (z.kurs?.richtung === "euro-je-fremd") {
      const { wert } = z.kurs;
      return { felder: { waehrung: "EUR" }, inWaehrung: (c) => alsCent(teile(BigInt(c) * (EINS / 100n) * wert, EINS)) };
    }
    const kurs = z.kurs ? z.kurs.text : a.kurse.find((k) => k.waehrung === z.waehrung && k.datum === z.tag)?.kurs;
    if (kurs === undefined) return `Für ${z.waehrung} am ${tagAlsText(z.tag)} fehlt ein Wechselkurs in „kurse“.`;
    if (!/^\d{1,9}([.,]\d{1,6})?$/.test(kurs)) return "Der Wechselkurs hat mehr als sechs Nachkommastellen.";
    return { felder: { waehrung: z.waehrung, kurs: kurs.replace(".", ",") }, inWaehrung: (c) => c };
  };
  return (z, b) => {
    if (z.art === "geld") return { unnoetig: GELD };
    if (z.art === "gebuehr") return { unnoetig: LAUFENDE_KOSTEN };
    const eigeneSteuer = z.art === "steuer" || z.art === "steuererstattung";
    if (eigeneSteuer) return jahrVon(z.tag) === jahr ? { fehler: EIGENE_STEUER } : { unnoetig: ANDERES_JAHR(jahr) };
    if (jahrVon(z.tag) > jahr) return { unnoetig: `Liegt nach ${jahr} und gehört in die Datei des späteren Jahres.` };
    if (!handel(z) && jahrVon(z.tag) < jahr) return { unnoetig: `Liegt vor ${jahr}. Erträge zählen im Jahr der Gutschrift.` };
    const w = finde(z, a.wertpapiere);
    if (typeof w !== "string" && w.art === "krypto") return { unnoetig: "Kryptowerte gehören nicht in die Anlage KAP. Mach dafür einen Lauf mit \"ziel\": \"krypto\"." };
    if (b.kapitalertragsteuer + b.solidaritaetszuschlag + b.kirchensteuer !== 0) return { fehler: "Hier wurde deutsche Steuer einbehalten. Dann zählt die Jahressteuerbescheinigung, nicht die einzelne Zeile. Nimm \"ziel\": \"bescheinigung\"." };
    const g = geld(z);
    if (typeof g === "string") return { fehler: g };
    const text = (cent: Cent): string => alsEingabe(g.inWaehrung(cent));
    if (z.art === "zinsen" && z.kennungen.length === 0) {
      if (b.steuer !== 0) return { fehler: "Steuer auf Zinsen. Ob sie anrechenbar ist, steht nicht in der Datei." };
      return b.brutto <= 0 ? { fehler: "Der Betrag ist 0,00 oder kleiner." } : { name: "Zinsen", neu: { datum: z.tag, art: "zinsen", name: `Zinsen ${a.depot}`, betrag: text(b.brutto), quellensteuer: "0,00", erstattungsanspruch: "0,00", ...g.felder } };
    }
    if (typeof w === "string") return { fehler: w };
    if (handel(z)) {
      const f = handelsfehler(z, b);
      if (f !== null) return { fehler: f };
      const stueck = betragVon(z.stueck ?? 0n);
      if (stueck % MILLIONSTEL !== 0n) return { fehler: "Die Stückzahl hat mehr als sechs Nachkommastellen. Das wird nicht unterstützt." };
      const gebuehrenEuro = b.gebuehrenEuro === 0 ? {} : { gebuehrenEuro: alsEingabe(b.gebuehrenEuro) };
      if (g.felder["waehrung"] === "EUR" && b.gebuehrenEuro !== 0) return { name: w.name, gruppe: w.name, neu: { datum: z.tag, stueck: mengeAlsText(stueck), betrag: text(b.brutto), gebuehren: alsEingabe(b.gebuehrenEuro), ...g.felder } };
      return { name: w.name, gruppe: w.name, neu: { datum: z.tag, stueck: mengeAlsText(stueck), betrag: text(b.brutto), gebuehren: text(b.gebuehren), ...gebuehrenEuro, ...g.felder } };
    }
    if (z.art !== "dividende") return { fehler: "Zinsen zu einem Wertpapier. Anleihen werden nicht unterstützt." };
    if (w.sitz === "inland") return { fehler: "Dividende einer deutschen Firma im ausländischen Depot. Für die deutsche Steuer darauf gibt es eigene Nachweise, das wird nicht unterstützt." };
    if (b.brutto <= 0 || b.steuer > b.brutto) return { fehler: "Der Betrag ist 0,00 oder kleiner als die Steuer. Ist „betragIst“ richtig?" };
    if (b.gebuehren + b.gebuehrenEuro !== 0) return { fehler: "Gebühr auf eine Dividende oder Ausschüttung. Ob sie zur ausländischen Steuer gehört, steht nicht in der Datei." };
    if (b.steuer !== 0 && w.quellensteuerSatz === null) return { fehler: `„${w.name}“: Es wurde ausländische Steuer einbehalten. „quellensteuerSatz“ fehlt, also wie viel Prozent das Abkommen erlaubt. Der Satz steht in der Übersicht des BZSt.` };
    const erstattung = Math.max(0, b.steuer - anrechenbarNach(b.brutto, w.quellensteuerSatz ?? 0));
    const ertrag = { betrag: text(b.brutto), quellensteuer: text(b.steuer), erstattungsanspruch: text(erstattung), ...g.felder };
    if (w.art === "fonds") return { name: w.name, gruppe: w.name, neu: { datum: z.tag, ...ertrag } };
    return { name: w.name, neu: { datum: z.tag, art: "dividende", name: w.name, ...ertrag } };
  };
}

/** Abschnitt „fonds“ für die Anlage KAP-INV. Was die CSV nicht nennt, fehlt hier, dann bricht `anlage-kap` ab, bis der Mensch es ergänzt. */
function fondsAbschnitt(w: Importwertpapier, von: (art: string) => unknown[]): Record<string, unknown> {
  return { name: w.name, ...(ISIN.test(w.kennung) ? { isin: w.kennung } : {}), kaeufe: von("kauf"), verkaeufe: von("verkauf"), ausschuettungen: von("dividende") };
}

function regelKrypto(a: Depotangaben): Regel {
  return (z, b) => {
    if (z.art === "geld") return { unnoetig: GELD };
    if (!handel(z) && z.kennungen.length === 0) return { unnoetig: "Keine Bewegung mit Krypto." };
    const w = a.quelle === "kraken-trades" ? { name: z.kennungen[0] ?? "", art: "krypto" as const } : finde(z, a.wertpapiere);
    if (typeof w === "string") return { fehler: w };
    if (w.art !== "krypto") return { unnoetig: "Kein Kryptowert." };
    if (!handel(z)) return { fehler: "Kein Kauf und kein Verkauf. Staking, Gebühren und Steuern auf Krypto erkennt das Programm nicht aus der CSV." };
    if (z.waehrung !== "EUR" || b.gebuehrenEuro !== 0) return { fehler: `Der Betrag ist in ${z.waehrung}. Bei Krypto geht nur Euro.` };
    const f = handelsfehler(z, b);
    if (f !== null) return { fehler: f };
    const basis = { art: z.art, am: z.tag, wallet: a.depot, wert: w.name, menge: mengeAlsText(betragVon(z.stueck ?? 0n)) };
    return { name: w.name, neu: { ...basis, [z.art === "kauf" ? "kaufpreis" : "erloes"]: alsEingabe(b.brutto), gebuehr: alsEingabe(b.gebuehren) } };
  };
}

function regelHolding(a: Depotangaben, jahr: number): Regel {
  const soliSatz = ladeWissen("ausschuettung", jahr).wert("soliSatz");
  const hoechstens = ladeWissen("wertpapiere", jahr).wert("quellensteuerHoechstens");
  /**
   * Steht nur die Summe da, ist die Kapitalertragsteuer Summe / 1,055, aufgerundet. Der Rest ist der Solidaritätszuschlag.
   * Aufgerundet, weil beim Zuschlag Bruchteile eines Cents wegfallen (§ 4 Satz 3 SolzG): Die Summe ist nie größer als das 1,055-Fache.
   */
  const deutsch = (b: Betraege): { kapitalertragsteuer: string; solidaritaetszuschlag: string } => {
    const nenner = 10_000 + hundertstel(soliSatz);
    const rest = (b.steuern * 10_000) % nenner;
    const kap = b.steuern === 0 ? b.kapitalertragsteuer : (b.steuern * 10_000 - rest) / nenner + (rest === 0 ? 0 : 1);
    return { kapitalertragsteuer: alsEingabe(kap), solidaritaetszuschlag: alsEingabe(b.steuern === 0 ? b.solidaritaetszuschlag : b.steuern - kap) };
  };
  return (z, b) => {
    if (z.art === "geld") return { unnoetig: GELD };
    const eigeneSteuer = z.art === "steuer" || z.art === "steuererstattung";
    if (eigeneSteuer) return jahrVon(z.tag) === jahr ? { fehler: EIGENE_STEUER } : { unnoetig: ANDERES_JAHR(jahr) };
    if (jahrVon(z.tag) !== jahr) return { unnoetig: `Liegt nicht in ${jahr}. In die Holdingdatei gehören nur die Bewegungen des Jahres, der Bestand davor steht unter „anfang“.` };
    if (z.kennungen.length === 0) return { fehler: `${z.art === "zinsen" ? "Zinsen auf dem Konto" : "Eine Gebühr für das ganze Depot"} gehören in der Holdingdatei unter „vorgaenge“, nicht zum Depot.` };
    if (z.waehrung !== "EUR" || b.gebuehrenEuro !== 0) return { fehler: `Der Betrag ist in ${z.waehrung}. Bei der Holding geht nur Euro.` };
    if (b.kirchensteuer !== 0) return { fehler: "Kirchensteuer gibt es bei einer GmbH oder UG nicht." };
    const w = finde(z, a.wertpapiere);
    if (typeof w === "string") return { fehler: w };
    const basis = { art: z.art as string, datum: z.tag, wertpapier: w.name };
    const beleg = { beleg: `${z.datei}, Zeile ${z.zeile}` };
    if (handel(z)) {
      const f = handelsfehler(z, b);
      return f !== null ? { fehler: f } : { name: w.name, neu: { ...basis, menge: mengeAlsText(betragVon(z.stueck ?? 0n)), kurswert: alsEingabe(b.brutto), gebuehren: alsEingabe(b.gebuehren), ...beleg } };
    }
    if (b.brutto <= 0) return { fehler: "Der Betrag vor Gebühren und Steuern ist 0,00 oder kleiner." };
    if (z.art === "gebuehr") return b.steuer !== 0 ? { fehler: "Gebühr mit Steuer. Das lässt sich nicht trennen." } : { name: w.name, neu: { ...basis, betrag: alsEingabe(b.brutto), ...beleg } };
    if (z.art !== "dividende") return { fehler: "Zinsen zu einem Wertpapier. Anleihen übernimmt das Programm nicht aus der CSV." };
    if (w.art === "krypto") return { fehler: "Ertrag zu einem Kryptowert. Das wird nicht unterstützt." };
    if (b.gebuehren !== 0) return { fehler: "Gebühr auf eine Dividende oder Ausschüttung. Das wird nicht unterstützt." };
    if (w.art === "fonds" || w.sitz === "inland") {
      if (b.quellensteuer !== 0) return { fehler: "Ausländische Steuer bei einem Fonds oder einer deutschen Firma. Das wird nicht unterstützt." };
      if (b.steuer === 0 && w.sitz === "inland") return { fehler: "Deutsche Dividende ohne Steuerabzug. Normal behält die Bank 25 % und Soli ein. Bitte mit der Abrechnung vergleichen." };
      if (b.steuer !== 0 && a.steuerbescheinigungVorhanden !== true) return { fehler: "Es wurde deutsche Steuer einbehalten. Sie zählt nur mit Steuerbescheinigung (§ 36 Abs. 2 Nr. 2 EStG). Liegt sie vor, trag \"steuerbescheinigungVorhanden\": true ein." };
      const nachweis = b.steuer === 0 ? {} : { steuerbescheinigung: true };
      return { name: w.name, neu: { ...basis, art: w.art === "fonds" ? "ausschuettung" : "dividende", betrag: alsEingabe(b.brutto), ...deutsch(b), ...nachweis, ...beleg } };
    }
    if (b.kapitalertragsteuer + b.solidaritaetszuschlag !== 0) return { fehler: "Deutsche Steuer auf die Dividende einer ausländischen Firma. Bei einer GmbH oder UG behält die Bank sie nicht ein (§ 43 Abs. 2 Satz 3 EStG)." };
    const steuer = b.quellensteuer + b.steuern;
    if (steuer !== 0 && w.quellensteuerSatz === null) return { fehler: `„${w.name}“: Es wurde ausländische Steuer einbehalten. „quellensteuerSatz“ fehlt, also wie viel Prozent das Abkommen erlaubt. Der Satz steht in der Übersicht des BZSt.` };
    if ((w.quellensteuerSatz ?? 0) > hoechstens * EIN_PROZENT) return { fehler: `„${w.name}“: Mehr als ${hoechstens} % nimmt das Programm bei der Holding nicht als anrechenbar an.` };
    if (steuer > anrechenbarNach(b.brutto, w.quellensteuerSatz ?? 0)) return { fehler: "Es wurde mehr ausländische Steuer einbehalten, als das Abkommen erlaubt. Ob du den Rest zurückbekommst, steht nicht in der Datei." };
    return {
      name: w.name,
      neu: { ...basis, betrag: alsEingabe(b.brutto), quellensteuer: alsEingabe(steuer), anrechenbar: alsEingabe(steuer), erstattungsanspruch: "0,00", kapitalertragsteuer: "0,00", solidaritaetszuschlag: "0,00", ...beleg },
    };
  };
}

/** Zählt nur die einbehaltene Steuer. Den Gewinn rechnet die Bank, mit Verlusttöpfen und Teilfreistellung. */
function regelBescheinigung(jahr: number): Regel {
  return (z, b) => {
    if (jahrVon(z.tag) !== jahr) return { unnoetig: `Liegt nicht in ${jahr}.` };
    const eigene = z.art === "steuer" || z.art === "steuererstattung";
    if (!eigene && b.steuer === 0 && Object.values(z.steuern).every((x) => x === 0n)) return { unnoetig: "Keine Steuer einbehalten." };
    if (eigene && b.steuer !== 0) return { fehler: "Steuer in einer eigenen Zeile und zugleich in einer Steuerspalte. Was gilt, ist nicht eindeutig." };
    if (z.waehrung !== "EUR") return { fehler: `Die Steuer ist in ${z.waehrung}. Verglichen wird nur in Euro.` };
    return { name: z.bezeichnung || (z.kennungen[0] ?? ""), neu: {} };
  };
}

/** Was eine Zeile zum Vergleich mit der Bescheinigung beiträgt. Eine eigene Steuerzeile nennt nur eine Summe. */
function steuerteile(z: Rohzeile, b: Betraege): Betraege {
  if (z.art !== "steuer" && z.art !== "steuererstattung") return b;
  return { ...b, steuern: z.art === "steuer" ? b.brutto : -b.brutto };
}

function vergleiche(a: Depotangaben, teile: readonly Betraege[]): Depotimport["abgleich"] {
  const b = a.steuerbescheinigung;
  if (b === null) return null;
  const zeile = (was: string, dateiCent: Cent, bescheinigungCent: Cent): Depotsteuervergleich => ({ was, dateiCent, bescheinigungCent, unterschiedCent: dateiCent - bescheinigungCent });
  const von = (feld: keyof Betraege): Cent => summe(teile.map((t) => t[feld]));
  const nurSumme = teile.some((t) => t.steuern !== 0);
  const zeilen = nurSumme
    ? [zeile("Alle Steuern zusammen", von("steuern") + von("quellensteuer") + von("kapitalertragsteuer") + von("solidaritaetszuschlag") + von("kirchensteuer"), b.kapitalertragsteuer + b.solidaritaetszuschlag + b.kirchensteuer + b.auslaendischeSteuer)]
    : [
      zeile("Kapitalertragsteuer", von("kapitalertragsteuer"), b.kapitalertragsteuer), zeile("Solidaritätszuschlag", von("solidaritaetszuschlag"), b.solidaritaetszuschlag),
      ...(a.ziel === "holding" ? [] : [zeile("Kirchensteuer", von("kirchensteuer"), b.kirchensteuer), zeile("Ausländische Steuer", von("quellensteuer"), b.auslaendischeSteuer)]),
    ];
  return { zeilen, passt: zeilen.every((z) => z.unterschiedCent === 0) };
}

const EINFUEGEN = {
  "anlage-kap": "Füg den Eintrag in der Anlage-KAP-Datei unter „auslandsdepots“ ein. Steht das Depot dort schon, ersetz es, sonst zählt alles doppelt.",
  krypto: "Füg die Einträge in der Kryptodatei unter „bewegungen“ ein, nach Zeit geordnet mit den Bewegungen anderer Wallets.",
  holding: "Füg die Einträge in der Holdingdatei unter „depot“, „bewegungen“ ein. Das Wertpapier muss dort unter demselben Namen stehen.",
  bescheinigung: "Nichts einzufügen. In die Anlage-KAP-Datei gehören die Beträge der Jahressteuerbescheinigung.",
} as const;

const zeitlich = (x: Rohzeile, y: Rohzeile): number => (x.folge < y.folge ? -1 : x.folge > y.folge ? 1 : 0);

/** Steht das Neueste oben, wird die Datei umgedreht. So bleibt die Reihenfolge innerhalb eines Tages richtig. */
function geordnet(dateien: readonly Rohzeile[][]): Rohzeile[] {
  return dateien.flatMap((zeilen) => {
    const [erste, letzte] = [zeilen[0], zeilen.at(-1)];
    return erste && letzte && erste.folge > letzte.folge ? [...zeilen].reverse() : zeilen;
  }).sort(zeitlich);
}

export function baueDepotimport(a: Depotangaben, tabellen: readonly Tabelle[]): Depotimport {
  const namen = tabellen.map((t) => t.datei);
  const doppelt = namen.find((n, i) => namen.indexOf(n) !== i);
  if (doppelt !== undefined) throw new SteuernFehler(`Zwei CSV-Dateien heißen „${doppelt}“. Gib ihnen verschiedene Namen, oder ist es dieselbe?`);
  if (tabellen.length === 0) throw new SteuernFehler("Es fehlt die CSV-Datei. Nenn sie hinter --auszug.");
  if (summe(tabellen.map((t) => t.zeilen.length)) > HOECHSTENS_ZEILEN) throw new SteuernFehler(`Mehr als ${HOECHSTENS_ZEILEN} Zeilen in einem Lauf gehen nicht. Bitte nach Jahren oder Depots aufteilen.`);
  const leer = tabellen.find((t) => t.zeilen.length === 0);
  if (leer) throw new SteuernFehler(`${leer.datei}: Unter den Spaltennamen steht keine Zeile. Ist es die richtige Datei?`);
  const fremd = [...a.selbst, ...a.csv].map((x) => x.datei).find((d) => d !== null && !namen.includes(d));
  if (fremd) throw new SteuernFehler(`In den Depotangaben steht die Datei „${fremd}“, sie ist hier nicht dabei. Nenn sie mit --auszug oder nimm den Eintrag heraus.`);

  const m = new Zeilenmeldungen();
  const gedeutet = tabellen.map((t) => {
    if (a.quelle === "portfolio-performance") return deutePortfolioPerformance(t, a, m);
    if (a.quelle === "kraken-trades") return deuteKraken(t, a, m);
    const csv = a.csv.find((c) => c.datei === t.datei || c.datei === null);
    if (!csv) throw new SteuernFehler(`Für „${t.datei}“ fehlt ein Eintrag in „csv“.`);
    return deuteSpalten(t, a, csv, m);
  });
  for (const s of a.selbst) {
    const i = namen.indexOf(s.datei);
    if (!tabellen[i]?.zeilen.some((z) => z.nummer === s.zeile)) m.melde(s.datei, s.zeile, "Unter „selbst“ genannt, aber dort stehen keine Daten.");
  }
  for (const g of gedeutet) pruefeVorzeichen(g.zeilen, m);
  const doppelte = pruefeDoppelte(gedeutet.flatMap((g) => g.zeilen), (z) => a.wertpapiere.find((w) => z.kennungen.includes(w.kennung))?.name ?? z.kennungen[0] ?? "", m);
  const hinweise = [...gedeutet.flatMap((g) => g.hinweise), ...doppelte.hinweise];
  m.wirf();

  const alle = geordnet(gedeutet.map((g) => g.zeilen));
  const { zeilen, zugeordnet } = a.ziel === "bescheinigung" ? { zeilen: alle, zugeordnet: new Map<Rohzeile, Rohzeile>() } : ordneSteuernZu(alle);
  const regel = a.ziel === "krypto" ? regelKrypto(a) : a.ziel === "anlage-kap" ? regelAnlageKap(a, a.jahr ?? 0) : a.ziel === "holding" ? regelHolding(a, a.jahr ?? 0) : regelBescheinigung(a.jahr ?? 0);

  const ergebnisse: Zeilenergebnis[] = [
    ...gedeutet.flatMap((g, i) => g.hand.map((h) => ({ datei: namen[i] ?? "", zeile: h.zeile, stand: "von-hand" as const, text: h.grund }))),
    ...gedeutet.flatMap((g, i) => g.nichtAusgefuehrt.map((n) => ({ datei: namen[i] ?? "", zeile: n.zeile, stand: "nicht-noetig" as const, text: n.grund }))),
    ...tabellen.flatMap((t) => t.ausgelassen.map((z) => ({ datei: t.datei, zeile: z.nummer, stand: "nicht-noetig" as const, text: "Laut „schlusszeilen“ kein Geschäft." }))),
  ];
  const neu: { z: Rohzeile; b: Betraege; eintrag: Record<string, unknown>; gruppe: string | null }[] = [];
  const vorschau: Vorschauzeile[] = [];
  const merke = (z: Rohzeile, stand: Zeilenergebnis["stand"], text: string): void => { ergebnisse.push({ datei: z.datei, zeile: z.zeile, stand, text: stand === "nicht-noetig" && z.tag !== z.tagInDatei ? `${text} ${andererTag(z)}` : text }); };
  const ungeprueft: Rohzeile[] = [];
  for (const z of zeilen) {
    const ziel = zugeordnet.get(z);
    const b = betraege(z);
    if (ziel) {
      const ohne = a.jahr !== null && jahrVon(z.tag) !== a.jahr;
      merke(z, ohne ? "nicht-noetig" : "uebernommen", ohne ? `Liegt nicht in ${a.jahr}.` : `Steuer zur Dividende in ${ziel.datei}, Zeile ${ziel.zeile}.`);
      continue;
    }
    if (z.art === "hand" && a.ziel !== "bescheinigung" && !(a.ziel === "holding" && jahrVon(z.tag) !== a.jahr)) { m.melde(z.datei, z.zeile, z.grund, true); continue; }
    const geprueft = a.ziel === "bescheinigung" || pruefeRechnung(z, b, m);
    const aus = regel(z, b);
    if ("fehler" in aus) { m.melde(z.datei, z.zeile, aus.fehler, true); continue; }
    if ("unnoetig" in aus) { merke(z, "nicht-noetig", aus.unnoetig); continue; }
    merke(z, "uebernommen", "");
    if (!geprueft && a.quelle === "spalten") ungeprueft.push(z);
    const t = steuerteile(z, b);
    neu.push({ z, b: a.ziel === "bescheinigung" ? t : b, eintrag: aus.neu, gruppe: aus.gruppe ?? null });
    vorschau.push({
      datei: z.datei, zeile: z.zeile, datum: z.tag, datumInDatei: z.tag === z.tagInDatei ? null : z.tagInDatei, art: z.art, wertpapier: aus.name, menge: z.stueck === null ? "" : mengeAlsText(betragVon(z.stueck)), waehrung: z.waehrung,
      betragCent: b.brutto, gebuehrenCent: b.gebuehren + b.gebuehrenEuro, steuerCent: a.ziel === "bescheinigung" && b.steuer === 0 ? t.steuern : b.steuer,
    });
  }
  m.wirf();

  const anzahl = (stand: Zeilenergebnis["stand"]): number => ergebnisse.filter((e) => e.stand === stand).length;
  const zaehlung = { zeilen: summe(tabellen.map((t) => t.zeilen.length + t.ausgelassen.length)), uebernommen: anzahl("uebernommen"), nichtNoetig: anzahl("nicht-noetig"), vonHand: anzahl("von-hand") };
  if (new Set(ergebnisse.map((e) => `${e.datei}\n${e.zeile}`)).size !== zaehlung.zeilen || ergebnisse.length !== zaehlung.zeilen) throw new SteuernFehler("Interner Fehler: Nicht jede Zeile der CSV ist genau einmal gezählt.");
  ergebnisse.sort((x, y) => namen.indexOf(x.datei) - namen.indexOf(y.datei) || x.zeile - y.zeile);

  const fremdeWaehrung = a.ziel === "anlage-kap" && neu.some(({ z }) => z.waehrung !== "EUR");
  if (fremdeWaehrung && a.kursquelle === null) throw new SteuernFehler("„kursquelle“ fehlt. Nenn, woher die Wechselkurse stammen, z. B. aus der Abrechnung der Bank. Die Anlage-KAP-Datei braucht das auch.");
  const jeWertpapier = a.wertpapiere.flatMap((w) => {
    const eigene = neu.filter((n) => n.gruppe === w.name);
    return eigene.length === 0 ? [] : [{ w, von: (art: string): unknown[] => eigene.filter((n) => n.z.art === art).map((n) => n.eintrag) }];
  });
  const fonds = jeWertpapier.filter(({ w }) => w.art === "fonds");
  const abschnitt = a.ziel === "bescheinigung" ? null : a.ziel !== "anlage-kap" ? { bewegungen: neu.map((n) => n.eintrag) } : {
    name: a.depot,
    wertpapiere: jeWertpapier.filter(({ w }) => w.art !== "fonds").map(({ w, von }) => ({ name: w.name, sitz: w.sitz, kaeufe: von("kauf"), verkaeufe: von("verkauf") })),
    ertraege: neu.filter((n) => n.gruppe === null).map((n) => n.eintrag),
    ...(fonds.length === 0 ? {} : { fonds: fonds.map(({ w, von }) => fondsAbschnitt(w, von)) }),
  };

  const abgleich = vergleiche(a, a.ziel !== "holding" ? neu.map((n) => n.b) : neu.filter(({ z }) => z.art === "dividende").map(({ b, eintrag }) => {
    const cent = (feld: string): Cent => Number(String(eintrag[feld] ?? "0,00").replace(",", ""));
    return { ...b, steuern: 0, quellensteuer: 0, kapitalertragsteuer: cent("kapitalertragsteuer"), solidaritaetszuschlag: cent("solidaritaetszuschlag") };
  }));
  const offen: string[] = [];
  if (zaehlung.vonHand > 0) offen.push(zaehlung.vonHand === 1 ? "Eine Zeile trägst du selbst ein. Sie steht unten mit Grund und fehlt im Abschnitt." : `${zaehlung.vonHand} Zeilen trägst du selbst ein. Sie stehen unten mit Grund und fehlen im Abschnitt.`);
  if (a.ziel === "anlage-kap" && fonds.length > 0) {
    offen.push(`Fonds und ETFs stehen im Abschnitt unter „fonds“, für die Anlage KAP-INV. Trag dort noch ein, was die CSV nicht nennt: „fondsart“, „nachweisFondsart“, „vorjahr“, „fruehereVorabpauschalen“ und die „isin“, wenn sie fehlt. Setz „fondsImAuslandsdepot“ auf true und beantworte „fondsAusschluss“. Vorher rechnet „anlage-kap“ nicht. Was hineingehört, steht in docs/anlage-kap-datei.md. Es geht um: ${fonds.map(({ w }) => w.name).join(", ")}.`);
  }
  // Zählt von zwei Zeilen keine, etwa wegen des Jahres, ist nichts zu prüfen. Zählt eine, kann ihr Jahr falsch sein.
  const stelle = (z: { datei: string; zeile: number }): string => `${z.datei}\n${z.zeile}`;
  const gezaehlt = new Set(ergebnisse.filter((e) => e.stand === "uebernommen").map(stelle));
  offen.push(...verdachtAlsText(doppelte.verdacht.filter((v) => gezaehlt.has(stelle(v.z)) || gezaehlt.has(stelle(v.vorher)))));
  if (abgleich && !abgleich.passt) {
    offen.push("Die Steuer in der CSV passt nicht zur Bescheinigung. In die Steuererklärung gehören die Beträge der Bescheinigung. Mögliche Gründe: fehlende Zeilen, eine zweite CSV, Steuer auf die Vorabpauschale, Erstattung nach Verlusten oder ausländische Steuer, die nicht angerechnet wird. Frag sonst die Bank.");
  }
  for (const datei of namen) {
    const nummern = ungeprueft.filter((z) => z.datei === datei).map((z) => z.zeile);
    if (nummern.length > 0) hinweise.push(`${datei}, ${zeilenText(nummern)}: Betrag nicht nachgerechnet. Es fehlt der Preis, oder die Gebühr ist kleiner als der Spielraum für gerundete Preise. Vergleich mit einer Abrechnung, ob „betragIst“ stimmt.`);
  }
  hinweise.push(...zeithinweise(zeilen), ...zielhinweise(a, neu.map((n) => n.z)));
  return {
    ziel: a.ziel, quelle: a.quelle, jahr: a.jahr, depot: a.depot, zaehlung, vorschau, zeilen: ergebnisse, abschnitt, einfuegen: EINFUEGEN[a.ziel], abgleich, offen, hinweise,
    nichtUnterstuetzt: DEPOTIMPORT_NICHT_UNTERSTUETZT, quellen: AUFBAU_QUELLEN[a.quelle],
  };
}

function zeithinweise(zeilen: readonly Rohzeile[]): string[] {
  const anders = zeilen.filter((z) => z.tag !== z.tagInDatei);
  const [erste] = anders;
  if (!erste) return [];
  const wo = [...new Set(anders.map((z) => z.datei))].map((datei) => `${datei}, ${zeilenText(anders.filter((z) => z.datei === datei).map((z) => z.zeile).sort((x, y) => x - y))}`);
  return [`Die CSV nennt Weltzeit oder eine andere Zeitzone. In deutscher Zeit ist es ein anderer Tag: ${wo.join("; ")}. Es zählt der deutsche Tag, auch für Jahr und Haltefrist. Das folgern wir aus § 1 Abs. 2 und § 4 EinhZeitG. Ausdrücklich für die Steuer steht es dort nicht.`];
}

function zielhinweise(a: Depotangaben, zeilen: readonly Rohzeile[]): string[] {
  const h: string[] = [];
  const handelszeilen = zeilen.filter(handel);
  if (a.ziel === "anlage-kap" || a.ziel === "krypto") h.push("Der Gewinn stimmt nur, wenn alle Käufe und Verkäufe seit dem ersten Kauf dabei sind, auch aus früheren Jahren.");
  if (a.ziel === "anlage-kap" && zeilen.some((z) => z.kurs?.richtung === "euro-je-fremd")) h.push("Die CSV nennt den Wechselkurs in Euro je fremder Währung. Diese Beträge sind im Abschnitt schon in Euro umgerechnet.");
  if (zeilen.some((z) => z.fremd)) h.push("Beträge in fremder Währung sind schon in Euro umgerechnet, mit dem Wechselkurs aus Portfolio Performance. Vergleich ihn mit der Abrechnung der Bank.");
  if (a.ziel === "holding") h.push("Als Beleg steht die Zeile der CSV da. Für die Bücher brauchst du die Abrechnung der Bank. Trag ihren Dateinamen ein und prüf, ob als Datum der Handelstag dasteht.");
  if (a.ziel === "holding" && a.steuerbescheinigung) h.push("Verglichen ist nur die Steuer der übernommenen Zeilen.");
  if (a.ziel === "bescheinigung") h.push("Verglichen ist nur die einbehaltene Steuer. Ob Kapitalerträge und Gewinne der Bescheinigung stimmen (Zeile 7 und 8), lässt sich aus der CSV nicht sicher nachrechnen.");
  if (a.quelle === "portfolio-performance") h.push("Portfolio Performance zeigt, was du dort eingetragen hast. Maßgeblich sind die Abrechnungen der Bank. Einlieferungen stehen nur im Export des Depots, Dividenden nur im Export des Kontos.");
  if (a.quelle === "kraken-trades") h.push("Im Handelsverlauf von Kraken fehlen Staking, Ein- und Auszahlungen und Käufe außerhalb des Handels. Schau im Export „Ledgers“ nach und trag sie selbst ein.");
  const ohneZeit = new Set(handelszeilen.filter((z) => z.zeit === "" && handelszeilen.some((x) => x.tag === z.tag && x.art !== z.art && x.kennungen[0] === z.kennungen[0])).map((z) => tagAlsText(z.tag)));
  if (ohneZeit.size > 0) h.push(`Kauf und Verkauf desselben Werts am selben Tag ohne Uhrzeit: ${[...ohneZeit].slice(0, 5).join(", ")}. Übernommen ist die Reihenfolge der Datei. Bitte prüfen.`);
  return h;
}
