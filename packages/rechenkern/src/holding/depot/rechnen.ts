import { type Tag, monatVon, naechsterWerktag, tag, tagAlsText } from "../../gemeinsam/datum.ts";
import { SteuernFehler } from "../../gemeinsam/fehler.ts";
import { type Cent, alsEingabe, alsText, anteil, summe } from "../../gemeinsam/geld.ts";
import { ladeWissen } from "../../gemeinsam/wissen.ts";
import { centAnteil, mengeAlsText } from "../../krypto/menge.ts";
import type { Menge } from "../../krypto/format.ts";
import { type Journal, PROGRAMM } from "../konten.ts";
import { abgerundet, vomHundert } from "../steuern.ts";
import type { Depot, Depotbewegung, Depotschluss, Wertpapier } from "./format.ts";
import { depotkonten } from "./konten.ts";
import { abzugspflichtig } from "./lesen.ts";
import { type Depotrechnung, type Depotschritt, type Depotschrittart, type Depotwerte, type Depotwirkung, type Depotzeile, wirkungAus, zusammen } from "./schritte.ts";
import { vorabpauschale } from "./vorabpauschale.ts";

export interface Depotposition {
  name: string;
  art: Wertpapier["art"];
  zuordnung: Wertpapier["zuordnung"];
  menge: string;
  anschaffungskostenCent: Cent;
  kurswertCent: Cent;
  handelsbilanzCent: Cent;
  steuerbilanzCent: Cent;
  /** Ausgleichsposten für versteuerte Vorabpauschalen, nur in der Steuerbilanz */
  vorabpauschalenCent: Cent;
}

/** Änderungen vom Ergebnis der Handelsbilanz zum Einkommen */
export interface Depotkorrekturen {
  /** Anderes Ergebnis, weil Wertpapiere in der Steuerbilanz anders bewertet sind */
  andereBewertung: Cent;
  vorabpauschalen: Cent;
  /** Bei Verkauf abgezogen, damit nichts doppelt versteuert wird */
  verrechneteVorabpauschalen: Cent;
  steuerfreierAktiengewinn: Cent;
  nichtAbziehbarAktiengewinn: Cent;
  nichtAbziehbarerAktienverlust: Cent;
  /** Negativ: steuerfreier Teil der Fondserträge. Positiv: nicht abziehbarer Teil der Fondsverluste. */
  teilfreistellung: Cent;
}

export interface Auslandseinkuenfte {
  land: string;
  einkuenfteCent: Cent;
  einbehaltenCent: Cent;
  anrechenbarCent: Cent;
}

/** Was in der Steuerbilanz anders ist als in der Handelsbilanz, je Konto. Plus heißt: Der Betrag ist in der Steuerbilanz höher. */
export interface Depotueberleitung {
  bestand: { konto: string; vorjahreCent: Cent; jahrCent: Cent }[];
  erfolg: { konto: string; jahrCent: Cent }[];
  /** Aktiver Ausgleichsposten für Vorabpauschalen (BMF-Schreiben zum InvStG, Rn. 18.5 und 19.10) */
  ausgleichsposten: { vorjahreCent: Cent; zugangCent: Cent; aufloesungCent: Cent };
}

/** Entwicklung der Wertpapiere und Kryptowerte im Anlagevermögen, mit den Werten der Steuerbilanz */
export interface Depotanlagen {
  kostenAnfangCent: Cent;
  abschreibungenAnfangCent: Cent;
  zugangCent: Cent;
  abgangCent: Cent;
  /** Frühere Abschreibungen auf das, was verkauft wurde */
  abgangAbschreibungenCent: Cent;
  abschreibungCent: Cent;
  zuschreibungCent: Cent;
}

export interface Depotergebnis {
  positionen: Depotposition[];
  /** Jedes Wertpapier mit allen Schritten des Jahres, auch ganz verkaufte */
  wertpapiere: Depotrechnung[];
  /** Summe aller Schritte aller Wertpapiere */
  summe: Depotwirkung;
  /** Alle Wertpapiere zusammen am 31.12. */
  endbestand: Depotwerte;
  korrekturen: Depotkorrekturen;
  ueberleitung: Depotueberleitung;
  anlagen: Depotanlagen;
  /** Die Hälfte der Teilfreistellung zählt bei der Gewerbesteuer nicht (§ 20 Abs. 5 InvStG). */
  teilfreistellungGewerbesteuerCent: Cent;
  vorabpauschalen: { fonds: string; fuerJahr: number; zufluss: Tag; betragCent: Cent; kapitalertragsteuerCent: Cent }[];
  ausland: Auslandseinkuenfte[];
  /** Steht erst fest, wenn die Körperschaftsteuer berechnet ist */
  angerechnet: (Auslandseinkuenfte & { angerechnetCent: Cent })[];
  auslaendischeSteuerCent: Cent;
  kapitalertragsteuerCent: Cent;
  solidaritaetszuschlagCent: Cent;
  /** Für die Datei des nächsten Jahres. null ist noch einzutragen. */
  folgejahr: Record<string, unknown>;
  hinweise: string[];
}

const TEILFREISTELLUNG = { aktienfonds: "teilfreistellungAktienfonds", mischfonds: "teilfreistellungMischfonds", immobilienfonds: "teilfreistellungImmobilienfonds", "auslands-immobilienfonds": "teilfreistellungAuslandsImmobilienfonds", "sonstiger-fonds": null } as const;

type Schrittrechnung = { rechenweg?: Depotzeile[]; ergebnis: Depotzeile };

/** Vom Ertrag vor Steuern zum Geld auf dem Konto */
const aufsKonto = (b: { betrag: Cent; kapitalertragsteuer: Cent; solidaritaetszuschlag: Cent }, quellensteuer: Cent = 0): Schrittrechnung => ({
  rechenweg: [
    { text: "Betrag vor Steuern", betragCent: b.betrag },
    ...[["Kapitalertragsteuer", b.kapitalertragsteuer] as const, ["Soli", b.solidaritaetszuschlag] as const, ["Ausländische Quellensteuer", quellensteuer] as const].filter(([, cent]) => cent !== 0).map(([text, cent]) => ({ text, betragCent: 0 - cent })),
  ],
  ergebnis: { text: "Auf dem Konto", betragCent: b.betrag - b.kapitalertragsteuer - b.solidaritaetszuschlag - quellensteuer },
});

/** Bestand und steuerliche Summen eines Wertpapiers */
class Position {
  readonly w: Wertpapier;
  menge: Menge = 0n;
  kosten: Cent = 0;
  nebenkosten: Cent = 0;
  handelswert: Cent = 0;
  steuerwert: Cent = 0;
  ausgleich: Cent = 0;
  /** Kurswert beim Kauf, nach einer steuerlichen Abschreibung der letzte Bilanzansatz (BMF-Schreiben zur Teilwertabschreibung, Rn. 17) */
  bezug: Cent = 0;
  kaeufe: { monat: number; menge: Menge }[] = [];
  verkauft = false;
  andereBewertung: Cent = 0;
  verrechnet: Cent = 0;
  aktiengewinn: Cent = 0;
  aktienverlust: Cent = 0;
  /** Alles, worauf bei einem Fonds die Teilfreistellung wirkt */
  fondsertrag: Cent = 0;
  gebuehren: Cent = 0;
  readonly schritte: Depotschritt[] = [];

  constructor(w: Wertpapier) {
    this.w = w;
    const a = w.anfang;
    if (!a) return;
    Object.assign(this, { menge: a.menge, kosten: a.anschaffungskosten, nebenkosten: a.nebenkosten, handelswert: a.handelswert, steuerwert: a.steuerwert, ausgleich: a.vorabpauschalen });
    this.bezug = a.steuerwert < a.anschaffungskosten ? a.steuerwert : a.anschaffungskosten - a.nebenkosten;
  }

  /** Steuerliches Ergebnis einer Aktie oder eines Fonds einordnen. Anleihen und Kryptowerte sind voll steuerpflichtig. */
  ordneEin(ergebnis: Cent): void {
    if (this.w.art === "fonds") this.fondsertrag += ergebnis;
    else if (this.w.art === "aktie" && ergebnis > 0) this.aktiengewinn += ergebnis;
    else if (this.w.art === "aktie") this.aktienverlust -= ergebnis;
  }
}

/** Bucht das Depot und sammelt, was für die Steuern zählt. Im Zwischenstand fehlen spätere Bewegungen und die Bewertung am 31.12. */
export function rechneDepot(depot: Depot, jahr: number, j: Journal): Depotergebnis {
  const wissen = ladeWissen("wertpapiere", jahr);
  const [anfang, ende] = [tag(jahr, 1, 1), tag(jahr, 12, 31)];
  const positionen = new Map(depot.wertpapiere.map((w) => [w.name, new Position(w)]));
  const hinweise: string[] = [];
  const vorabpauschalen: Depotergebnis["vorabpauschalen"] = [];
  const ausland = new Map<string, Auslandseinkuenfte & { aktien: Set<string> }>();
  const erfolg = new Map<string, Cent>();
  const anlagen: Depotanlagen = { kostenAnfangCent: 0, abschreibungenAnfangCent: 0, zugangCent: 0, abgangCent: 0, abgangAbschreibungenCent: 0, abschreibungCent: 0, zuschreibungCent: 0 };
  const entwickle = (w: Wertpapier, feld: keyof Depotanlagen, betrag: Cent): void => {
    if (w.zuordnung === "anlage") anlagen[feld] += betrag;
  };
  let kapitalertragsteuer = 0;
  let soli = 0;

  /** Ein Ergebnis steht je nach Vorzeichen auf einem von zwei Konten. Mit anderem Steuerwert kann aus einem Gewinn ein Verlust werden. */
  const weicheAb = (plus: string, minus: string, handel: Cent, steuer: Cent): void => {
    erfolg.set(plus, (erfolg.get(plus) ?? 0) + Math.max(steuer, 0) - Math.max(handel, 0));
    erfolg.set(minus, (erfolg.get(minus) ?? 0) + Math.max(0 - steuer, 0) - Math.max(0 - handel, 0));
  };

  /** Führt einen Schritt aus und hält fest, was er an Bestand, Konten und steuerlichen Summen ändert. */
  const schritt = (p: Position, art: Depotschrittart, datum: Tag, rechne: () => Schrittrechnung): void => {
    const auslandsteuer = (): Pick<Depotwirkung, "auslandEinbehalten" | "auslandAnrechenbar"> => ({
      auslandEinbehalten: summe([...ausland.values()].map((a) => a.einbehaltenCent)), auslandAnrechenbar: summe([...ausland.values()].map((a) => a.anrechenbarCent)),
    });
    const stand = () => ({
      anschaffungskosten: p.kosten, handelsbilanz: p.handelswert, steuerbilanz: p.steuerwert, ausgleichsposten: p.ausgleich,
      andereBewertung: p.andereBewertung, vorabpauschalen: summe(vorabpauschalen.map((v) => v.betragCent)), verrechneteVorabpauschalen: 0 - p.verrechnet,
      steuerfreierAktiengewinn: 0 - p.aktiengewinn, nichtAbziehbarerAktienverlust: p.aktienverlust, fondsertrag: p.fondsertrag, ...auslandsteuer(),
    });
    const [vorher, menge, ab] = [stand(), p.menge, j.saetze.length];
    const { rechenweg = [], ergebnis } = rechne();
    const buchungen = j.saetze.slice(ab);
    p.schritte.push({
      art, datum, menge: p.menge === menge ? null : p.menge > menge ? mengeAlsText(p.menge - menge) : `-${mengeAlsText(menge - p.menge)}`,
      herkunft: j.herkunft, rechenweg, ergebnis, wirkung: wirkungAus(p.w, vorher, stand(), buchungen), buchungen,
    });
  };

  const behalteEin = (datum: Tag, gegenkonto: string, s: { kapitalertragsteuer: Cent; solidaritaetszuschlag: Cent }, text: string): void => {
    j.buche(datum, "1400", gegenkonto, s.kapitalertragsteuer, `${text}, Kapitalertragsteuer`);
    j.buche(datum, "1410", gegenkonto, s.solidaritaetszuschlag, `${text}, Soli`);
    kapitalertragsteuer += s.kapitalertragsteuer;
    soli += s.solidaritaetszuschlag;
  };

  const vorab = (p: Position, v: NonNullable<Wertpapier["vorjahr"]>): Cent => {
    const { w } = p;
    if (v.zukaeufe.reduce((a, z) => a + z.menge, 0n) > p.menge) throw new SteuernFehler(`${w.name}, „vorjahr“: Unter „zukaeufe“ stehen mehr Anteile, als am 1. Januar da waren. Nur Anteile eintragen, die am 31.12. noch im Depot waren.`);
    const betrag = vorabpauschale(p.menge, v, jahr);
    const zufluss = naechsterWerktag(anfang);
    const erwartet = vomHundert(abzugspflichtig(betrag, w.fondsart, jahr), ladeWissen("ausschuettung", jahr).wert("kapitalertragsteuer"));
    const spielraum = Math.max(10, Math.ceil(erwartet / 100));
    if (v.kapitalertragsteuer !== 0 && Math.abs(v.kapitalertragsteuer - erwartet) > spielraum) {
      throw new SteuernFehler(`${w.name}: Auf die Vorabpauschale von ${alsText(betrag)} wären ${alsText(erwartet)} Kapitalertragsteuer fällig, in der Datei stehen ${alsText(v.kapitalertragsteuer)}. Bitte Preise, Käufe und Fondsart unter „vorjahr“ mit der Abrechnung der Bank vergleichen.`);
    }
    if (Math.abs(abgerundet(v.kapitalertragsteuer, ladeWissen("ausschuettung", jahr).wert("soliSatz"), 1) - v.solidaritaetszuschlag) > 2) throw new SteuernFehler(`${w.name}, „vorjahr“: Der Soli passt nicht zur Kapitalertragsteuer.`);
    if (betrag > 0 && v.kapitalertragsteuer === 0 && erwartet > 0) hinweise.push(`${w.name}: Auf die Vorabpauschale ${jahr - 1} wurde laut Datei keine Kapitalertragsteuer einbehalten. Bei einer deutschen Bank ist das ungewöhnlich. Bitte die Abrechnung vom Jahresanfang prüfen.`);
    behalteEin(zufluss, "1500", v, `${w.name}, Vorabpauschale ${jahr - 1}`);
    p.ausgleich += betrag;
    p.ordneEin(betrag);
    const { ertrag } = depotkonten(w);
    erfolg.set(ertrag, (erfolg.get(ertrag) ?? 0) + betrag);
    vorabpauschalen.push({ fonds: w.name, fuerJahr: jahr - 1, zufluss, betragCent: betrag, kapitalertragsteuerCent: v.kapitalertragsteuer });
    return betrag;
  };

  const verkaufe = (p: Position, b: Extract<Depotbewegung, { art: "kauf" | "verkauf" }>, wo: string): Schrittrechnung => {
    const { w } = p;
    if (b.menge > p.menge) throw new SteuernFehler(`${wo}: Verkauft werden ${mengeAlsText(b.menge)} Stück, im Bestand sind nur ${p.menge === 0n ? "0" : mengeAlsText(p.menge)}. Es fehlt ein Kauf oder eine Menge ist falsch.`);
    if (w.kaeufeZuordenbar && p.kaeufe.length + (w.anfang ? 1 : 0) > 1) {
      throw new SteuernFehler(`${wo}: Die Käufe lassen sich einzeln zuordnen. Dann zählen die Kosten genau der verkauften Kryptowerte, nicht der Durchschnitt (BMF-Schreiben vom 06.03.2025, Rn. 51). Bitte jeden Kauf als eigenes Wertpapier eintragen.`);
    }
    const alles = p.menge;
    const nimm = (feld: "kosten" | "nebenkosten" | "handelswert" | "steuerwert" | "ausgleich" | "bezug"): Cent => {
      const teil = centAnteil(p[feld], b.menge, alles);
      p[feld] -= teil;
      return teil;
    };
    const kosten = nimm("kosten");
    nimm("nebenkosten");
    nimm("bezug");
    const [handelswert, steuerwert, ausgleich] = [nimm("handelswert"), nimm("steuerwert"), nimm("ausgleich")];
    p.menge -= b.menge;
    p.verkauft = true;
    const erloes = b.kurswert - b.gebuehren;
    const ergebnis = erloes - handelswert;
    const k = depotkonten(w);
    j.buche(b.datum, "1500", k.bestand, Math.min(erloes, handelswert), `${wo}, Buchwert`);
    if (ergebnis >= 0) j.buche(b.datum, "1500", k.gewinn, ergebnis, `${wo}, Gewinn`);
    else j.buche(b.datum, k.verlust, k.bestand, -ergebnis, `${wo}, Verlust`);
    weicheAb(k.gewinn, k.verlust, ergebnis, erloes - steuerwert);
    entwickle(w, "abgangCent", kosten);
    entwickle(w, "abgangAbschreibungenCent", kosten - steuerwert);
    p.andereBewertung += handelswert - steuerwert;
    p.verrechnet += ausgleich;
    p.ordneEin(erloes - steuerwert - ausgleich);
    return {
      rechenweg: [{ text: "Kurswert", betragCent: b.kurswert }, { text: "Gebühren", betragCent: 0 - b.gebuehren }, { text: "Buchwert des verkauften Teils", betragCent: 0 - handelswert }],
      ergebnis: { text: ergebnis >= 0 ? "Gewinn" : "Verlust", betragCent: ergebnis },
    };
  };

  const dividende = (p: Position, b: Extract<Depotbewegung, { art: "dividende" }>, wo: string): Schrittrechnung => {
    const { ertrag } = depotkonten(p.w);
    j.buche(b.datum, "1500", ertrag, b.betrag - b.kapitalertragsteuer - b.solidaritaetszuschlag - b.quellensteuer, wo);
    behalteEin(b.datum, ertrag, b, wo);
    j.buche(b.datum, "1440", ertrag, b.erstattungsanspruch, `${wo}, Erstattung im Ausland zu beantragen`);
    j.buche(b.datum, "4440", ertrag, b.anrechenbar, `${wo}, anrechenbare ausländische Quellensteuer`);
    j.buche(b.datum, "4445", ertrag, b.quellensteuer - b.erstattungsanspruch - b.anrechenbar, `${wo}, nicht anrechenbare ausländische Quellensteuer`);
    const land = p.w.land ?? "";
    const gerechnet = aufsKonto(b, b.quellensteuer);
    if (b.quellensteuer === 0) return gerechnet;
    const bisher = ausland.get(land) ?? { land, einkuenfteCent: 0, einbehaltenCent: 0, anrechenbarCent: 0, aktien: new Set<string>() };
    bisher.einbehaltenCent += b.quellensteuer;
    bisher.anrechenbarCent += b.anrechenbar;
    if (b.anrechenbar > 0) {
      bisher.einkuenfteCent += b.betrag;
      bisher.aktien.add(p.w.name);
    }
    ausland.set(land, bisher);
    return gerechnet;
  };

  const bewege = (p: Position, b: Depotbewegung): Schrittrechnung => {
    const k = depotkonten(p.w);
    const wo = `${b.wertpapier}, ${b.art} am ${tagAlsText(b.datum)}`;
    if (b.art !== "kauf" && b.art !== "quellensteuer-erstattung" && p.menge === 0n && !p.verkauft) throw new SteuernFehler(`${wo}: An diesem Tag war laut Datei nichts davon im Depot.`);
    switch (b.art) {
      case "kauf":
        j.buche(b.datum, k.bestand, "1500", b.kurswert + b.gebuehren, wo);
        j.buche(b.datum, k.ertrag, "1500", b.stueckzinsen, `${wo}, gezahlte Stückzinsen`);
        entwickle(p.w, "zugangCent", b.kurswert + b.gebuehren);
        p.menge += b.menge;
        p.kosten += b.kurswert + b.gebuehren;
        p.nebenkosten += b.gebuehren;
        p.handelswert += b.kurswert + b.gebuehren;
        p.steuerwert += b.kurswert + b.gebuehren;
        p.bezug += b.kurswert;
        p.kaeufe.push({ monat: monatVon(b.datum), menge: b.menge });
        return { rechenweg: [{ text: "Kurswert", betragCent: b.kurswert }, { text: "Gebühren", betragCent: b.gebuehren }], ergebnis: { text: "Anschaffungskosten", betragCent: b.kurswert + b.gebuehren } };
      case "verkauf":
        j.buche(b.datum, "1500", k.ertrag, b.stueckzinsen, `${wo}, erhaltene Stückzinsen`);
        return verkaufe(p, b, wo);
      case "dividende":
        return dividende(p, b, wo);
      case "ausschuettung":
      case "zinsen":
        j.buche(b.datum, "1500", k.ertrag, b.betrag - b.kapitalertragsteuer - b.solidaritaetszuschlag, wo);
        behalteEin(b.datum, k.ertrag, b, wo);
        if (p.w.art === "fonds") p.ordneEin(b.betrag);
        return aufsKonto(b);
      case "gebuehr":
        j.buche(b.datum, "4250", "1500", b.betrag, wo);
        p.gebuehren += b.betrag;
        if (p.w.art === "fonds") p.ordneEin(-b.betrag);
        return { ergebnis: { text: "Gebühr", betragCent: 0 - b.betrag } };
      case "quellensteuer-erstattung":
        if (b.betrag > j.saldo("1440")) throw new SteuernFehler(`${wo}: Auf dem Konto 1440 stehen nur ${alsText(j.saldo("1440"))} Erstattungsanspruch. Eine höhere Erstattung kann die Anrechnung früherer Jahre ändern. Das wird nicht unterstützt.`);
        j.buche(b.datum, "1500", "1440", b.betrag, wo);
        return { ergebnis: { text: "Auf dem Konto", betragCent: b.betrag } };
    }
  };

  /** Darf und soll steuerlich abgeschrieben werden? Der niedrigere Teilwert ist ein Wahlrecht (§ 6 Abs. 1 Nr. 2 Satz 2 EStG). */
  const steuerlichAbschreiben = (p: Position, e: Depotschluss): boolean => {
    const { w } = p;
    const stoerung = (text: string): never => {
      throw new SteuernFehler(`${w.name}, „ende“: ${text}`);
    };
    const grenze = 100 - wissen.wert("bagatellgrenze");
    const unter = (wert: Cent, bezug: Cent): boolean => BigInt(wert) * 100n < BigInt(bezug) * BigInt(grenze);
    const moeglich = w.art === "aktie" || (w.art === "fonds" && w.zuordnung === "anlage");
    const gross = moeglich && unter(e.kurswert, w.art === "fonds" ? p.kosten : p.bezug);
    if (gross && e.steuerlicheAbschreibung === null) {
      stoerung("Der Kurs liegt mehr als 5 % unter dem Wert beim Kauf. In der Steuerbilanz darfst du abschreiben, musst es aber nicht. Bitte bewusst wählen: \"steuerlicheAbschreibung\": true oder false. Bei Aktien mindert die Abschreibung die Steuer nicht (§ 8b Abs. 3 KStG), eine spätere Werterholung wird zu 5 % versteuert.");
    }
    if (e.steuerlicheAbschreibung !== true) {
      if (!moeglich && e.kurswert < p.steuerwert) hinweise.push(`${w.name}: Der Kurs liegt unter dem Wert in der Steuerbilanz. Steuerlich ist nichts abgeschrieben. Das ist erlaubt, weil die Abschreibung ein Wahlrecht ist. Für diese Art rechnet das Programm sie nicht.`);
      return false;
    }
    if (!moeglich) return stoerung("Eine steuerliche Abschreibung gibt es hier nur für Aktien und für Aktienfonds im Anlagevermögen. Bei Anleihen, Kryptowerten und anderen Fonds wird sie nicht unterstützt. Ohne sie geht es mit \"steuerlicheAbschreibung\": false.");
    if (e.nebenkosten === null) return stoerung("Für die steuerliche Abschreibung fehlt „nebenkosten“: Was würde ein Kauf des Bestands am 31.12. an Gebühren kosten? Sie gehören zum steuerlichen Wert (BMF-Schreiben vom 02.09.2016, Rn. 18).");
    if (w.art === "fonds" && e.mehrAlsHaelfteAktien !== true) return stoerung("Bei einem Fonds ist die steuerliche Abschreibung nur unterstützt, wenn am 31.12. mehr als die Hälfte seines Werts in börsennotierten Aktien steckt: \"mehrAlsHaelfteAktien\": true, mit Nachweis der Fondsgesellschaft (Rn. 24).");
    if (!(w.art === "fonds" ? unter(e.kurswert + e.nebenkosten, p.kosten) : gross)) return stoerung("Der Wert liegt nicht mehr als 5 % unter dem Wert beim Kauf. Dann gilt die Wertminderung steuerlich nicht als dauernd (Rn. 17 und 25). Bitte \"steuerlicheAbschreibung\": false eintragen.");
    return true;
  };

  const bewerte = (p: Position, e: Depotschluss): Schrittrechnung => {
    const { w } = p;
    const k = depotkonten(w);
    j.schliesse(ende, "1740", k.ertrag, e.stueckzinsen, `${w.name}, Zinsen bis 31.12., noch nicht gezahlt`);

    let handelswert = Math.min(p.kosten, e.kurswert);
    // Steht der Kurs nicht unter dem Kaufkurs, liegt er nur wegen der Kaufgebühren unter dem Buchwert. Das ist keine Wertminderung.
    const nurGebuehren = e.kurswert >= p.kosten - p.nebenkosten;
    if (w.zuordnung === "anlage" && e.kurswert < p.handelswert && nurGebuehren && e.dauerhaft !== true) handelswert = p.handelswert;
    else if (w.zuordnung === "anlage" && e.kurswert < p.handelswert && !nurGebuehren) {
      if (e.dauerhaft === null) throw new SteuernFehler(`${w.name}, „ende“: Der Kurswert ${alsText(e.kurswert)} liegt unter dem Buchwert ${alsText(p.handelswert)}. Bleibt das voraussichtlich so? Bitte "dauerhaft": true oder false ergänzen. Bei true muss abgeschrieben werden (§ 253 Abs. 3 Satz 5 HGB).`);
      if (!e.dauerhaft) {
        handelswert = p.handelswert;
        hinweise.push(`${w.name}: Der Kurswert liegt ${alsText(p.handelswert - e.kurswert)} unter dem Buchwert. Laut Datei ist das nur vorübergehend. Schreib den Grund auf. Im Anlagevermögen wäre eine Abschreibung trotzdem erlaubt (§ 253 Abs. 3 Satz 6 HGB), das rechnet dieses Programm nicht.`);
      }
    } else if (e.dauerhaft === true) throw new SteuernFehler(`${w.name}, „ende“: „dauerhaft“ ist true, es ist aber nichts abzuschreiben. Die Frage gilt nur für Anlagevermögen mit einem Kurswert unter dem Buchwert. Kaufgebühren allein zählen nicht.`);

    let steuerwert = p.steuerwert;
    if (steuerlichAbschreiben(p, e)) {
      steuerwert = Math.min(p.steuerwert, e.kurswert + (e.nebenkosten ?? 0));
      if (handelswert > steuerwert) throw new SteuernFehler(`${w.name}, „ende“: Steuerlich ist die Wertminderung dauernd, in der Handelsbilanz laut „dauerhaft“ nicht. Das passt nicht zusammen und wird nicht unterstützt.`);
    } else if (p.steuerwert < p.kosten) {
      if (e.nebenkosten === null) throw new SteuernFehler(`${w.name}, „ende“: Der Bestand ist steuerlich abgeschrieben. Um eine Zuschreibung zu prüfen, fehlt „nebenkosten“: Was würde ein Kauf des Bestands am 31.12. an Gebühren kosten?`);
      // Gestiegene Kurse zählen ohne Bagatellgrenze, höchstens bis zu den Anschaffungskosten (BMF-Schreiben zur Teilwertabschreibung, Rn. 17 und 27).
      steuerwert = Math.max(p.steuerwert, Math.min(p.kosten, e.kurswert + e.nebenkosten));
    }

    const handelsergebnis = handelswert - p.handelswert;
    const steuerergebnis = steuerwert - p.steuerwert;
    if (handelsergebnis < 0) j.schliesse(ende, k.abschreibung, k.bestand, -handelsergebnis, `${w.name}, Abschreibung auf den Kurs am 31.12.`);
    else j.schliesse(ende, k.bestand, k.zuschreibung, handelsergebnis, `${w.name}, Zuschreibung`);
    weicheAb(k.zuschreibung, k.abschreibung, handelsergebnis, steuerergebnis);
    entwickle(w, steuerergebnis < 0 ? "abschreibungCent" : "zuschreibungCent", Math.abs(steuerergebnis));
    p.andereBewertung += steuerergebnis - handelsergebnis;
    if (steuerergebnis !== 0) p.ordneEin(steuerergebnis);
    const vorher = p.handelswert;
    p.handelswert = handelswert;
    p.steuerwert = steuerwert;
    return {
      rechenweg: [{ text: "Buchwert davor", betragCent: vorher }, ...(handelsergebnis === 0 ? [] : [{ text: handelsergebnis < 0 ? "Abschreibung auf den Kurs am 31.12." : "Zuschreibung", betragCent: handelsergebnis }])],
      ergebnis: { text: "Buchwert am 31.12.", betragCent: handelswert },
    };
  };

  const schliesse = (p: Position): Depotposition[] => {
    const { w } = p;
    const e = w.ende;
    if (p.menge !== (e?.menge ?? 0n)) {
      throw new SteuernFehler(`${w.name}: Nach den Bewegungen sind am 31.12. ${p.menge === 0n ? "0" : mengeAlsText(p.menge)} Stück da, „ende“ nennt ${e ? mengeAlsText(e.menge) : "keinen Bestand"}. Es fehlt eine Bewegung oder eine Menge ist falsch.`);
    }
    if (!e) return [];
    schritt(p, "jahresende", ende, () => bewerte(p, e));
    return [{
      name: w.name, art: w.art, zuordnung: w.zuordnung, menge: mengeAlsText(p.menge), anschaffungskostenCent: p.kosten, kurswertCent: e.kurswert,
      handelsbilanzCent: p.handelswert, steuerbilanzCent: p.steuerwert, vorabpauschalenCent: p.ausgleich,
    }];
  };

  const alle = [...positionen.values()];
  for (const [i, p] of alle.entries()) {
    j.herkunft = PROGRAMM;
    const a = p.w.anfang;
    entwickle(p.w, "kostenAnfangCent", a?.anschaffungskosten ?? 0);
    entwickle(p.w, "abschreibungenAnfangCent", (a?.anschaffungskosten ?? 0) - (a?.steuerwert ?? 0));
    const zinsen = p.w.anfang?.stueckzinsen ?? 0;
    if (zinsen !== 0) schritt(p, "jahresanfang", anfang, () => {
      j.buche(anfang, depotkonten(p.w).ertrag, "1740", zinsen, `${p.w.name}, Zinsen ${jahr - 1}, schon im Vorjahr erfasst`);
      return { ergebnis: { text: `Zinsen für ${jahr - 1}, schon im Vorjahr erfasst`, betragCent: 0 - zinsen } };
    });
    const { vorjahr } = p.w;
    if (!vorjahr) continue;
    j.herkunft = { art: "angabe", id: `depot.wertpapiere Nr. ${i + 1}`, text: `${p.w.name}, Vorabpauschale ${jahr - 1}`, beleg: vorjahr.beleg };
    schritt(p, "vorabpauschale", naechsterWerktag(anfang), () => ({ ergebnis: { text: `Vorabpauschale für ${jahr - 1}`, betragCent: vorab(p, vorjahr) } }));
  }
  const { bis } = j;
  const bewegungen = depot.bewegungen.filter((b) => bis === null || b.datum <= bis).sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
  if (bis === null) pruefeHaltedauer(bewegungen, wissen.wert("haltedauerFreibetrag"));
  for (const b of bewegungen) {
    j.herkunft = { art: "angabe", id: `depot.bewegungen Nr. ${depot.bewegungen.indexOf(b) + 1}`, text: `${b.wertpapier}, ${b.art}`, beleg: b.beleg };
    const p = positionen.get(b.wertpapier);
    if (!p) throw new SteuernFehler(`Das Wertpapier „${b.wertpapier}“ fehlt.`);
    schritt(p, b.art, b.datum, () => bewege(p, b));
  }
  j.herkunft = PROGRAMM;
  const bestand = bis === null ? alle.flatMap(schliesse) : [];

  const januar = bewegungen.filter((b) => (b.art === "dividende" || b.art === "ausschuettung") && monatVon(b.datum) === 1);
  if (januar.length > 0) hinweise.push(`${[...new Set(januar.map((b) => b.wertpapier))].join(", ")}: Im Januar kam eine Dividende oder Ausschüttung. Entstand der Anspruch schon im Dezember, gehört sie in das alte Jahr (§ 252 Abs. 1 Nr. 5 HGB). Das rechnet dieses Programm nicht. Bitte die Abrechnung prüfen.`);
  const ohneAbzug = bewegungen.filter((b) => (b.art === "ausschuettung" || b.art === "zinsen") && b.kapitalertragsteuer === 0);
  if (ohneAbzug.length > 0) hinweise.push(`${[...new Set(ohneAbzug.map((b) => b.wertpapier))].join(", ")}: Laut Datei wurde auf Ausschüttungen oder Zinsen keine Kapitalertragsteuer einbehalten. Bei einer deutschen Bank ist das ungewöhnlich. Bitte prüfen, ob „betrag“ wirklich der Betrag vor Steuern ist.`);

  const teilfreistellungen = alle.map((p) => {
    const satz = TEILFREISTELLUNG[p.w.fondsart ?? "sonstiger-fonds"];
    return satz === null ? 0 : 0 - vomHundert(p.fondsertrag, wissen.wert(satz));
  });
  const wertpapiere = alle.map((p, i): Depotrechnung => {
    const satz = TEILFREISTELLUNG[p.w.fondsart ?? "sonstiger-fonds"];
    const { anfang: a } = p.w;
    return {
      name: p.w.name, art: p.w.art, zuordnung: p.w.zuordnung,
      anfang: a && { menge: mengeAlsText(a.menge), anschaffungskosten: a.anschaffungskosten, handelsbilanz: a.handelswert, steuerbilanz: a.steuerwert, ausgleichsposten: a.vorabpauschalen },
      ende: { menge: p.menge === 0n ? "0" : mengeAlsText(p.menge), anschaffungskosten: p.kosten, handelsbilanz: p.handelswert, steuerbilanz: p.steuerwert, ausgleichsposten: p.ausgleich },
      kurswertCent: bis === null ? p.w.ende?.kurswert ?? null : null,
      teilfreistellung: p.w.art !== "fonds" ? null : { satzProzent: satz === null ? 0 : wissen.wert(satz), betragCent: teilfreistellungen[i] ?? 0 },
      summe: zusammen(p.schritte.map((x) => x.wirkung)), schritte: p.schritte,
    };
  });
  const von = (feld: "andereBewertung" | "verrechnet" | "aktiengewinn" | "aktienverlust" | "ausgleich" | "kosten" | "steuerwert" | "handelswert"): Cent => summe(alle.map((p) => p[feld]));
  const aktiengewinn = von("aktiengewinn");
  const teilfreistellung = summe(teilfreistellungen);
  const korrekturen = {
    andereBewertung: von("andereBewertung"),
    vorabpauschalen: summe(vorabpauschalen.map((v) => v.betragCent)),
    verrechneteVorabpauschalen: 0 - von("verrechnet"),
    steuerfreierAktiengewinn: 0 - aktiengewinn,
    nichtAbziehbarAktiengewinn: vomHundert(aktiengewinn, ladeWissen("koerperschaftsteuer", jahr).wert("nichtAbziehbarVerkauf")),
    nichtAbziehbarerAktienverlust: von("aktienverlust"),
    teilfreistellung,
  };

  const abstand = (konto: string, wert: (p: Position) => Cent): Cent => summe(alle.filter((p) => depotkonten(p.w).bestand === konto).map(wert));
  const ueberleitung: Depotueberleitung = {
    bestand: [...new Set(alle.map((p) => depotkonten(p.w).bestand))].sort().flatMap((konto) => {
      const vorjahreCent = abstand(konto, ({ w }) => (w.anfang?.steuerwert ?? 0) - (w.anfang?.handelswert ?? 0));
      const jahrCent = abstand(konto, (p) => p.steuerwert - p.handelswert) - vorjahreCent;
      return vorjahreCent === 0 && jahrCent === 0 ? [] : [{ konto, vorjahreCent, jahrCent }];
    }),
    erfolg: [...erfolg].filter(([, cent]) => cent !== 0).map(([konto, jahrCent]) => ({ konto, jahrCent })).sort((a, b) => a.konto.localeCompare(b.konto)),
    ausgleichsposten: { vorjahreCent: summe(alle.map(({ w }) => w.anfang?.vorabpauschalen ?? 0)), zugangCent: korrekturen.vorabpauschalen, aufloesungCent: von("verrechnet") },
  };

  if (von("steuerwert") !== von("handelswert") || von("ausgleich") !== 0) hinweise.push("Depot: Handelsbilanz und Steuerbilanz haben verschiedene Werte. Der Unterschied gehört in die Überleitungsrechnung zur E-Bilanz oder in eine eigene Steuerbilanz (§ 60 Abs. 2 EStDV). Die Datei aus --ebilanz enthält die Überleitung. Heb die Werte für das nächste Jahr auf.");
  if (bestand.some((b) => b.zuordnung === "umlauf")) hinweise.push("Depot: Im Umlaufvermögen steht in der Handelsbilanz höchstens der reine Kurs vom 31.12., ohne Kaufgebühren. Ob sie dazugehören, ist nicht ausdrücklich geregelt. Auf die Steuer wirkt das nicht.");
  if (alle.some((p) => p.w.art === "krypto")) hinweise.push("Kryptowerte: Gewinne sind voll steuerpflichtig, auch nach mehr als einem Jahr. Die Haltefrist gilt nur für Privatpersonen. Heb Tageskurse, Wallets und die Abrechnungen der Handelsplätze auf.");
  if (j.saldo("4240") !== 0) hinweise.push("Offen: Für die Abschreibung auf Kryptowerte im Umlaufvermögen (Konto 4240) ist amtlich keine Position der E-Bilanz genannt. Das Programm nimmt „andere sonstige betriebliche Aufwendungen“. Auf die Steuer wirkt das nicht, weil die Steuerbilanz diese Abschreibung nicht übernimmt.");
  if (alle.some((p) => p.aktiengewinn > 0 || p.aktienverlust > 0)) hinweise.push("Aktien: Gewinne sind zu 95 % steuerfrei, Verluste zählen nicht (§ 8b Abs. 2 und 3 KStG). Das setzt voraus, dass die Gesellschaft kein Finanzunternehmen im Besitz von Banken oder Wertpapierinstituten ist (§ 8b Abs. 7 KStG).");
  if (alle.some((p) => p.w.art === "fonds")) hinweise.push("Fonds: Die Teilfreistellung hängt an der Art des Fonds. Heb Anlagebedingungen oder die Angabe der Fondsgesellschaft auf. Nach einem Verlust kann das Finanzamt Nachweise für die ganze Zeit verlangen, wenn die Art von dir nachgewiesen wurde (§ 20 Abs. 4 InvStG).");
  if (ausland.size > 0) hinweise.push("Ausländische Quellensteuer: Für die Anrechnung braucht das Finanzamt einen Nachweis, dass sie festgesetzt und gezahlt ist, z. B. den Beleg der Bank (§ 68b EStDV). Was das Land erstattet, wird nicht angerechnet. Den Antrag dort stellst du selbst.");

  return {
    positionen: bestand, wertpapiere, summe: zusammen(wertpapiere.map((w) => w.summe)),
    endbestand: { anschaffungskosten: von("kosten"), handelsbilanz: von("handelswert"), steuerbilanz: von("steuerwert"), ausgleichsposten: von("ausgleich") }, korrekturen, ueberleitung, anlagen,
    teilfreistellungGewerbesteuerCent: 0 - anteil(teilfreistellung, 100 - wissen.wert("teilfreistellungGewerbesteuer"), 100),
    vorabpauschalen,
    ausland: [...ausland.values()].map(({ aktien, ...a }) => ({ ...a, einkuenfteCent: a.einkuenfteCent - summe([...aktien].map((name) => positionen.get(name)?.gebuehren ?? 0)) })),
    angerechnet: [],
    auslaendischeSteuerCent: j.saldo("4440") + j.saldo("4445"), kapitalertragsteuerCent: kapitalertragsteuer, solidaritaetszuschlagCent: soli,
    folgejahr: { angaben: null, wertpapiere: alle.filter((p) => p.menge > 0n).map(naechstesJahr), bewegungen: [] },
    hinweise,
  };
}

/** § 36a EStG: Wer hohe deutsche Dividenden kurz nach dem Kauf bekommt, darf nur einen Teil der Steuer anrechnen. */
function pruefeHaltedauer(bewegungen: readonly Depotbewegung[], freibetrag: Cent): void {
  const deutsche = bewegungen.flatMap((b) => (b.art === "dividende" && b.kapitalertragsteuer > 0 ? [b] : []));
  const gesamt = summe(deutsche.map((b) => b.betrag));
  if (gesamt <= freibetrag) return;
  for (const b of deutsche) {
    const wo = `${b.wertpapier}, Dividende am ${tagAlsText(b.datum)}`;
    if (b.seitEinemJahr === null) throw new SteuernFehler(`${wo}: Die deutschen Dividenden im Depot sind mit ${alsText(gesamt)} höher als ${alsText(freibetrag)}. Dann zählt, wie lange die Aktien da sind (§ 36a EStG). Bitte "seitEinemJahr" mit true oder false ergänzen: Waren alle Aktien an diesem Tag seit mindestens einem Jahr ununterbrochen im Depot?`);
    if (!b.seitEinemJahr) throw new SteuernFehler(`${wo}: Die Aktien waren noch kein Jahr im Depot, und die deutschen Dividenden sind höher als ${alsText(freibetrag)}. Ob die Steuer voll angerechnet wird, hängt an der Haltedauer und am Kursrisiko (§ 36a EStG). Das wird nicht unterstützt.`);
  }
}

/** Was das nächste Jahr braucht. null trägt der Mensch ein. */
function naechstesJahr(p: Position): Record<string, unknown> {
  const { w } = p;
  const offen = w.art === "fonds" ? {
    vorjahr: {
      preisAnfang: null, preisEnde: null, ausschuettungJeAnteil: null,
      // Nach einem Verkauf ist nicht sicher, welche Käufe noch da sind.
      zukaeufe: p.verkauft && p.kaeufe.length > 0 ? null : p.kaeufe.map((z) => ({ monat: z.monat, menge: mengeAlsText(z.menge) })),
      kapitalertragsteuer: null, solidaritaetszuschlag: null, steuerbescheinigung: null,
    },
  } : {};
  return {
    name: w.name, art: w.art, zuordnung: w.zuordnung,
    ...(w.art === "aktie" ? { land: w.land } : {}),
    ...(w.art === "fonds" ? { fondsart: w.fondsart, nachweisFondsart: null } : {}),
    ...(w.art === "krypto" ? { kaeufeZuordenbar: w.kaeufeZuordenbar } : {}),
    anfang: {
      menge: mengeAlsText(p.menge), anschaffungskosten: alsEingabe(p.kosten), nebenkosten: alsEingabe(p.nebenkosten), handelswert: alsEingabe(p.handelswert), steuerwert: alsEingabe(p.steuerwert),
      ...(w.art === "fonds" ? { vorabpauschalen: alsEingabe(p.ausgleich) } : {}),
      ...(w.art === "anleihe" ? { stueckzinsen: alsEingabe(w.ende?.stueckzinsen ?? 0) } : {}),
    },
    ...offen,
    ende: null,
  };
}

/**
 * Anrechnung je Land: höchstens die deutsche Steuer auf diese Einkünfte (§ 26 Abs. 2 KStG, § 34c Abs. 1 EStG). Abgerundet, damit nie zu viel angerechnet wird.
 * Allgemeine Kosten mindern nur die Summe der Einkünfte. Deshalb können die Länder zusammen über der Körperschaftsteuer liegen. Mehr als sie wird nie angerechnet.
 */
export function auslandsanrechnung(ausland: readonly Auslandseinkuenfte[], koerperschaftsteuer: Cent, summeDerEinkuenfte: Cent): (Auslandseinkuenfte & { angerechnetCent: Cent })[] {
  let rest = koerperschaftsteuer;
  return ausland.map((a) => {
    const einkuenfte = Math.min(Math.max(a.einkuenfteCent, 0), Math.max(summeDerEinkuenfte, 0));
    const hoechstens = einkuenfte === 0 ? 0 : Number((BigInt(koerperschaftsteuer) * BigInt(einkuenfte)) / BigInt(summeDerEinkuenfte));
    const angerechnetCent = Math.min(a.anrechenbarCent, hoechstens, rest);
    rest -= angerechnetCent;
    return { ...a, angerechnetCent };
  });
}

/** Die Eröffnungswerte je Konto müssen zum Abschluss des Vorjahres passen. */
export function pruefeDepotanfang(depot: Depot, salden: ReadonlyMap<string, Cent>): string[] {
  const soll = new Map<string, Cent>();
  const dazu = (konto: string, betrag: Cent): void => void soll.set(konto, (soll.get(konto) ?? 0) + betrag);
  for (const konto of ["1700", "1710", "1720", "1730", "1740"]) dazu(konto, 0);
  for (const w of depot.wertpapiere) {
    dazu(depotkonten(w).bestand, w.anfang?.handelswert ?? 0);
    dazu("1740", w.anfang?.stueckzinsen ?? 0);
  }
  return [...soll].filter(([konto, betrag]) => betrag !== (salden.get(konto) ?? 0)).map(([konto, betrag]) => `vorjahr: Konto ${konto} hat ${alsText(salden.get(konto) ?? 0)}, die Wertpapiere im Depot nennen aber zusammen ${alsText(betrag)} („anfang“).`);
}

