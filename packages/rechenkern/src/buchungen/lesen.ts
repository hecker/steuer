import { type Tag, istTag, jahrVon, tag } from "../gemeinsam/datum.ts";
import { zerlegeUebernachtung } from "./uebernachtung.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, leseBetrag, prozent } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import {
  ABGANG_ARTEN, ABSCHREIBUNGEN, type Abgang, ANLAGE_GRUPPEN, AUSGABE_FAELLE, type AusgabeFall, type Buchhaltung, type Buchung, EINNAHME_FAELLE,
  type EinnahmeFall, FORMAT, type Firma, GEMISCHT_GEGENSTAENDE, type GemeldeteVoranmeldung, type GemischteKosten, type GemischtesGeraet, JAHR_AUSSCHLUESSE, type Jahresausschluss, KATEGORIEN, KEINE_VORSTEUER_WEIL, NICHT_TEILBAR, RECHTSFORMEN, RHYTHMEN, SONDERFAELLE, UMSATZSTEUER_ARTEN, type Umsatzsteuerangaben, type Umsatzsteuerjahrangaben, VORSCHRIFTEN, type Wiederkehrend, type Zeitspanne, type ZmAngaben,
} from "./format.ts";
import { TEILBARE_KATEGORIEN } from "./gemischt.ts";
import { ergaenzeStand } from "./kaufstatus.ts";
import { leseJson } from "./json.ts";
import { ergaenzeRaumanteil } from "../arbeitszimmer/anteil.ts";
import type { Arbeitszimmer } from "../arbeitszimmer/format.ts";
import { leseArbeitszimmer, leseRaumkosten, leseZeitspanne as leseTagesspanne } from "../arbeitszimmer/lesen.ts";
import { type Fahrzeug, PRIVATKOSTEN } from "../fahrzeug/format.ts";
import { leseFahrzeug } from "../fahrzeug/lesen.ts";
import { ergaenzeVorsteuerAnteil } from "../fahrzeug/privatauto.ts";
import { leseZeitraum, monateIm } from "../umsatzsteuer/zeitraum.ts";
import { MIT_BEREICH, leseBereich } from "./bereich.ts";
import { pruefeZusammenhang } from "./zusammenhang.ts";

/** Abweichung zwischen Rechnungssteuer und nachgerechneter Steuer, die als Rundung durchgeht. */
const RUNDUNG_CENT = 2;

/** Länderkürzel der USt-IdNr. im übrigen Gemeinschaftsgebiet. Griechenland ist EL. */
export const EU_LAENDER = "AT|BE|BG|CY|CZ|DK|EE|EL|ES|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK";
/** XI (Nordirland) gilt nur beim Handel mit Waren als EU. */
const UST_ID = { "eu-leistung": new RegExp(`^(${EU_LAENDER})[A-Z0-9+*]{2,12}$`), "eu-lieferung": new RegExp(`^(${EU_LAENDER}|XI)[A-Z0-9+*]{2,12}$`) };

const ARTEN = ["einnahme", "ausgabe", "anlage", "umsatzsteuer", "privatentnahme", "privateinlage", "homeoffice", "kilometer"] as const;

/** Bundeseinheitliches Format aus „Mein ELSTER“. Die fünfte Stelle ist immer 0. */
export const STEUERNUMMER = /^\d{4}0\d{8}$/;
export const STEUERNUMMER_FALSCH = "„steuernummer“ muss die 13-stellige Nummer aus „Mein ELSTER“ sein, nur Ziffern, die fünfte ist 0.";

/** Liest einzelne Felder und sammelt Fehler, damit alle auf einmal gemeldet werden. */
export class Leser {
  readonly fehler: string[];
  private readonly ort: string;
  private readonly daten: Record<string, unknown>;
  private readonly benutzt = new Set<string>();

  constructor(daten: Record<string, unknown>, ort: string, fehler: string[]) {
    this.daten = daten;
    this.ort = ort;
    this.fehler = fehler;
  }

  melde(text: string): void {
    this.fehler.push(`${this.ort}: ${text}`);
  }

  hat(feld: string): boolean {
    this.benutzt.add(feld);
    return this.daten[feld] !== undefined;
  }

  roh(feld: string): unknown {
    this.benutzt.add(feld);
    return this.daten[feld];
  }

  text(feld: string): string {
    const wert = this.roh(feld);
    if (typeof wert === "string" && wert.trim() !== "") return wert.trim();
    this.melde(`Das Feld „${feld}“ fehlt oder ist leer.`);
    return "";
  }

  /** Freiwilliges Feld. null heißt dasselbe wie weglassen. */
  textOderNull(feld: string): string | null {
    return this.hat(feld) && this.roh(feld) !== null ? this.text(feld) : null;
  }

  auswahl<T extends string>(feld: string, erlaubt: readonly T[]): T {
    const wert = this.roh(feld);
    if (typeof wert === "string" && (erlaubt as readonly string[]).includes(wert)) return wert as T;
    this.melde(`„${feld}“ ist ${wert === undefined ? "nicht angegeben" : `„${String(wert)}“ und wird nicht unterstützt`}. Erlaubt: ${erlaubt.join(", ")}.`);
    return erlaubt[0] as T;
  }

  jaNein(feld: string, sonst: boolean): boolean {
    if (!this.hat(feld)) return sonst;
    const wert = this.roh(feld);
    if (typeof wert !== "boolean") this.melde(`„${feld}“ muss true oder false sein.`);
    return wert === true;
  }

  betrag(feld: string): Cent {
    const wert = this.roh(feld);
    const cent = typeof wert === "string" ? leseBetrag(wert) : null;
    if (cent === null) this.melde(`„${feld}“ muss ein Betrag in Anführungszeichen mit genau zwei Nachkommastellen und ohne Tausenderpunkt sein, z. B. "1234,56".`);
    return cent ?? 0;
  }

  positiv(feld: string): Cent {
    const cent = this.betrag(feld);
    if (cent < 0) this.melde(`„${feld}“ darf nicht negativ sein.`);
    return cent;
  }

  betragOderNull(feld: string): Cent | null {
    return this.hat(feld) ? this.positiv(feld) : null;
  }

  ganzeZahl(feld: string, von: number, bis: number): number {
    const wert = this.roh(feld);
    if (typeof wert === "number" && Number.isInteger(wert) && wert >= von && wert <= bis) return wert;
    this.melde(`„${feld}“ muss eine ganze Zahl von ${von} bis ${bis} sein (ohne Anführungszeichen).`);
    return von;
  }

  tag(feld: string): Tag {
    const wert = this.roh(feld);
    if (typeof wert === "string" && istTag(wert)) return wert;
    this.melde(`„${feld}“ muss ein gültiges Datum der Form JJJJ-MM-TT sein.`);
    return "1900-01-01";
  }

  /** Das Feld muss dastehen. null heißt bewusst: noch nicht bezahlt. */
  tagOderNull(feld: string): Tag | null {
    if (!this.hat(feld)) {
      this.melde(`Das Feld „${feld}“ fehlt. Für offene Rechnungen null eintragen.`);
      return null;
    }
    return this.roh(feld) === null ? null : this.tag(feld);
  }

  /** Leser für ein Unterobjekt. Meldungen nennen beide Orte. */
  unter(feld: string, daten: Record<string, unknown>): Leser {
    return new Leser(daten, `${this.ort}, „${feld}“`, this.fehler);
  }

  unbekannteFelder(): void {
    for (const feld of Object.keys(this.daten)) {
      if (!this.benutzt.has(feld)) this.melde(`Das Feld „${feld}“ gibt es hier nicht.`);
    }
  }
}

export function istObjekt(wert: unknown): wert is Record<string, unknown> {
  return typeof wert === "object" && wert !== null && !Array.isArray(wert);
}

/** Seit wann gilt die heutige Besteuerung? Seit dem Beginn der Tätigkeit ist dasselbe wie immer. */
function leseUmsatzsteuerSeit(l: Leser, jahr: number, gruendung: Tag | null): Firma["umsatzsteuerSeit"] {
  if (!l.hat("umsatzsteuerSeit")) return null;
  const wert = l.roh("umsatzsteuerSeit");
  if (wert === "immer") return wert;
  if (typeof wert !== "string" || !istTag(wert)) {
    l.melde("„umsatzsteuerSeit“ ist „immer“ oder der erste Tag der heutigen Besteuerung, z. B. „2026-01-01“.");
    return null;
  }
  if (gruendung !== null && wert <= gruendung) return "immer";
  if (wert > tag(jahr, 1, 1)) l.melde(`„umsatzsteuerSeit“ liegt nach dem 01.01.${jahr}. „umsatzsteuer“ muss für das ganze Jahr gelten. Ein Wechsel zwischen Kleinunternehmer und normaler Besteuerung während des Jahres wird nicht unterstützt.`);
  return wert;
}

function leseFirma(l: Leser, jahr: number): Firma {
  const ohneRhythmus = !l.hat("voranmeldung");
  if (ohneRhythmus) l.melde("„voranmeldung“ fehlt. Weißt du nicht, ob je Monat oder je Quartal? Trag vorläufig „quartal“ ein und ruf „pnpm steuern fristen“ auf.");
  const gruendung = l.hat("gruendung") ? l.tag("gruendung") : null;
  const firma: Firma = {
    name: l.text("name"),
    steuernummer: l.hat("steuernummer") ? l.text("steuernummer") : null,
    rechtsform: l.auswahl("rechtsform", RECHTSFORMEN),
    umsatzsteuer: l.auswahl("umsatzsteuer", UMSATZSTEUER_ARTEN),
    voranmeldung: ohneRhythmus ? "quartal" : l.auswahl("voranmeldung", RHYTHMEN),
    dauerfristverlaengerung: l.jaNein("dauerfristverlaengerung", false),
    dauerfristverlaengerungBis: l.hat("dauerfristverlaengerungBis") ? l.text("dauerfristverlaengerungBis") : null,
    sondervorauszahlung: l.betragOderNull("sondervorauszahlung"),
    gruendung,
    gesamtumsatzVorjahr: l.betragOderNull("gesamtumsatzVorjahr"),
    umsatzsteuerSeit: leseUmsatzsteuerSeit(l, jahr, gruendung),
    ende: l.hat("ende") ? l.tag("ende") : null,
  };
  if (firma.steuernummer && !STEUERNUMMER.test(firma.steuernummer)) l.melde(STEUERNUMMER_FALSCH);
  if (firma.ende && firma.gruendung && firma.ende < firma.gruendung) l.melde("„ende“ liegt vor „gruendung“.");
  else if (firma.ende && jahrVon(firma.ende) < jahr) l.melde(`„ende“ liegt vor ${jahr}. Kommen noch Zahlungen oder Verkäufe, ist die Tätigkeit noch nicht zu Ende. Sonst gibt es für ${jahr} nichts zu melden.`);
  if (firma.sondervorauszahlung !== null && !(firma.dauerfristverlaengerung && firma.voranmeldung === "monat")) {
    l.melde("Eine Sondervorauszahlung gibt es nur bei monatlicher Voranmeldung mit Dauerfristverlängerung. Endete die Verlängerung während des Jahres, trag trotzdem „dauerfristverlaengerung“: true ein und dazu „dauerfristverlaengerungBis“ mit dem letzten Monat, für den sie galt.");
  }
  pruefeVerlaengerungBis(l, firma, jahr);
  l.unbekannteFelder();
  return firma;
}

function pruefeVerlaengerungBis(l: Leser, firma: Firma, jahr: number): void {
  const bis = firma.dauerfristverlaengerungBis;
  if (!bis) return;
  if (!new RegExp(`^${jahr}-(0[1-9]|1[0-2])$`).test(bis)) l.melde(`„dauerfristverlaengerungBis“ ist der letzte Monat aus ${jahr}, für den die Verlängerung galt, z. B. "${jahr}-06". Endete sie schon vor ${jahr}, lass beide Angaben weg.`);
  else if (!firma.dauerfristverlaengerung) l.melde("Zu „dauerfristverlaengerungBis“ gehört „dauerfristverlaengerung“: true, auch wenn die Verlängerung inzwischen beendet ist.");
  else if (firma.voranmeldung === "quartal" && Number(bis.slice(5)) % 3 !== 0) l.melde("Bei Meldung je Quartal ist „dauerfristverlaengerungBis“ der letzte Monat eines Quartals: 03, 06, 09 oder 12.");
  else if (firma.gruendung && bis < firma.gruendung.slice(0, 7)) l.melde("„dauerfristverlaengerungBis“ liegt vor „gruendung“.");
}

function leseUmsatzsteuerangaben(l: Leser, jahr: number): Umsatzsteuerangaben {
  const betrag = (feld: string): Cent | null => (l.hat(feld) ? l.betrag(feld) : null);
  let voranmeldungenVorjahr: { zeitraum: string; betrag: Cent }[] | null = null;
  if (l.hat("voranmeldungenVorjahr")) {
    const roh = l.roh("voranmeldungenVorjahr");
    if (!istObjekt(roh)) l.melde(`„voranmeldungenVorjahr“ nennt je Voranmeldung die Kennzahl 83, z. B. {"${jahr - 1}-01": "120,00"}.`);
    else {
      const v = l.unter("voranmeldungenVorjahr", roh);
      voranmeldungenVorjahr = Object.keys(roh).map((zeitraum) => {
        if (!new RegExp(`^${jahr - 1}-(0[1-9]|1[0-2]|Q[1-4])$`).test(zeitraum)) v.melde(`„${zeitraum}“ ist kein Zeitraum aus ${jahr - 1}. Beispiele: ${jahr - 1}-03, ${jahr - 1}-Q1.`);
        return { zeitraum, betrag: v.betrag(zeitraum) };
      });
      // Jeder Monat darf nur einmal vorkommen, sonst zählt eine Vorauszahlung doppelt.
      const monate = l.fehler.length > 0 ? [] : voranmeldungenVorjahr.flatMap(({ zeitraum }) => monateIm(leseZeitraum(zeitraum)));
      if (new Set(monate).size < monate.length) v.melde("Monate und Quartale überschneiden sich.");
    }
  }
  const angaben: Umsatzsteuerangaben = {
    steuerVorjahr: betrag("steuerVorjahr"),
    erwarteteSteuer: betrag("erwarteteSteuer"),
    nurSteuerfreieUmsaetze: l.hat("nurSteuerfreieUmsaetze") ? l.jaNein("nurSteuerfreieUmsaetze", false) : null,
    sonderfall: l.hat("sonderfall") ? l.auswahl("sonderfall", SONDERFAELLE) : null,
    voranmeldungenVorjahr,
    sondervorauszahlungVorjahr: l.betragOderNull("sondervorauszahlungVorjahr"),
  };
  l.unbekannteFelder();
  return angaben;
}

function leseZeitspanne(l: Leser, feld: string): Zeitspanne | null {
  if (!l.hat(feld)) return null;
  const roh = l.roh(feld);
  if (!istObjekt(roh)) {
    l.melde(`„${feld}“ braucht den ersten Monat, z. B. {"seit": "2026-01"}.`);
    return null;
  }
  const s = l.unter(feld, roh);
  const monat = (name: string): string => {
    const wert = s.text(name);
    if (wert !== "" && !/^20\d{2}-(0[1-9]|1[0-2])$/.test(wert)) s.melde(`„${name}“ muss ein Monat der Form JJJJ-MM sein.`);
    return wert;
  };
  const spanne = { seit: monat("seit"), bis: s.hat("bis") ? monat("bis") : null };
  if (spanne.bis !== null && spanne.bis < spanne.seit) s.melde("„bis“ liegt vor „seit“.");
  s.unbekannteFelder();
  return spanne;
}

function leseZmAngaben(l: Leser, jahr: number, gruendung: Tag | null): ZmAngaben {
  let warenVorjahr: { zeitraum: string; betrag: Cent }[] | null = null;
  if (l.hat("warenVorjahr")) {
    const roh = l.roh("warenVorjahr");
    if (!istObjekt(roh)) l.melde(`„warenVorjahr“ nennt je Quartal die Summe, z. B. {"${jahr - 1}-Q1": "0,00"}.`);
    else {
      const v = l.unter("warenVorjahr", roh);
      warenVorjahr = Object.keys(roh).map((zeitraum) => {
        const betrag = v.betrag(zeitraum);
        if (!new RegExp(`^${jahr - 1}-Q[1-4]$`).test(zeitraum)) v.melde(`„${zeitraum}“ ist kein Quartal aus ${jahr - 1}. Beispiel: ${jahr - 1}-Q1.`);
        else if (betrag !== 0 && gruendung !== null && leseZeitraum(zeitraum).bis < gruendung) v.melde(`${zeitraum} liegt vor „gruendung“. Umsätze kann es da nicht geben.`);
        return { zeitraum, betrag };
      });
    }
  }
  const angaben = { warenVorjahr, warenMonatlich: leseZeitspanne(l, "warenMonatlich"), leistungenMonatlich: leseZeitspanne(l, "leistungenMonatlich") };
  l.unbekannteFelder();
  return angaben;
}

/** Volle Euro dürfen ohne Nachkommastellen stehen, wie in der Voranmeldung. */
function leseKennzahlen(l: Leser): Record<string, Cent> | null {
  if (!l.hat("kennzahlen")) return null;
  const roh = l.roh("kennzahlen");
  if (!istObjekt(roh)) {
    l.melde('„kennzahlen“ nennt alle ausgefüllten Kennzahlen der Voranmeldung, z. B. {"81": "1000", "66": "95,00"}.');
    return null;
  }
  const k = l.unter("kennzahlen", Object.fromEntries(Object.entries(roh).map(([kz, wert]) => [kz, typeof wert === "string" && /^-?\d+$/.test(wert) ? `${wert},00` : wert])));
  return Object.fromEntries(Object.keys(roh).map((kz) => {
    if (kz === "83") k.melde("Kennzahl 83 gehört in „betrag“.");
    else if (!/^\d{2}$/.test(kz)) k.melde(`„${kz}“ ist keine Kennzahl der Voranmeldung. Beispiele: 81, 66.`);
    return [kz, k.betrag(kz)];
  }));
}

/** Was je Zeitraum gemeldet ist. null: nicht angegeben */
export function leseVoranmeldungen(l: Leser, jahr: number): GemeldeteVoranmeldung[] | null {
  let voranmeldungen: GemeldeteVoranmeldung[] | null = null;
  if (l.hat("voranmeldungen")) {
    const roh = l.roh("voranmeldungen");
    if (!istObjekt(roh)) l.melde(`„voranmeldungen“ nennt je Voranmeldung die Kennzahl 83, z. B. {"${jahr}-Q1": "120,00"}.`);
    else {
      const v = l.unter("voranmeldungen", roh);
      const vorher = l.fehler.length;
      voranmeldungen = Object.entries(roh).map(([zeitraum, wert]) => {
        if (!new RegExp(`^${jahr}-(0[1-9]|1[0-2]|Q[1-4])$`).test(zeitraum)) v.melde(`„${zeitraum}“ ist kein Zeitraum aus ${jahr}. Beispiele: ${jahr}-03, ${jahr}-Q1.`);
        if (wert === null) return { zeitraum, betrag: null, abgegeben: null, kennzahlen: null };
        if (!istObjekt(wert)) return { zeitraum, betrag: v.betrag(zeitraum), abgegeben: null, kennzahlen: null };
        const e = v.unter(zeitraum, wert);
        const eintrag = { zeitraum, betrag: e.betrag("betrag"), abgegeben: e.hat("abgegeben") ? e.tag("abgegeben") : null, kennzahlen: leseKennzahlen(e) };
        e.unbekannteFelder();
        return eintrag;
      });
      // Jeder Monat darf nur einmal vorkommen, sonst zählt eine Vorauszahlung doppelt.
      const monate = l.fehler.length > vorher ? [] : voranmeldungen.flatMap(({ zeitraum }) => monateIm(leseZeitraum(zeitraum)));
      if (new Set(monate).size < monate.length) v.melde("Monate und Quartale überschneiden sich.");
    }
  }
  return voranmeldungen;
}

function leseUmsatzsteuerjahr(l: Leser, jahr: number): Umsatzsteuerjahrangaben {
  const voranmeldungen = leseVoranmeldungen(l, jahr);
  const trifftZu: Partial<Record<Jahresausschluss, boolean>> = {};
  if (l.hat("trifftZu")) {
    const roh = l.roh("trifftZu");
    if (!istObjekt(roh)) l.melde('„trifftZu“ beantwortet Fragen mit true oder false, z. B. {"einfuhr": false}.');
    else {
      const t = l.unter("trifftZu", roh);
      for (const frage of Object.keys(JAHR_AUSSCHLUESSE) as Jahresausschluss[]) if (t.hat(frage)) trifftZu[frage] = t.jaNein(frage, false);
      t.unbekannteFelder();
    }
  }
  const angaben: Umsatzsteuerjahrangaben = {
    voranmeldungen,
    festgesetzt: l.hat("festgesetzt") ? l.betrag("festgesetzt") : null,
    eingang: l.hat("eingang") ? l.tag("eingang") : null,
    befreiungBestaetigt: l.jaNein("befreiungBestaetigt", false),
    keineSondervorauszahlung: l.jaNein("keineSondervorauszahlung", false),
    abgeben: l.jaNein("abgeben", false),
    trifftZu,
  };
  l.unbekannteFelder();
  return angaben;
}

/** Welche Befreiung gilt. Fehlt sie, rechnet die Voranmeldung trotzdem, nur die Jahreserklärung fragt danach. */
function leseVorschrift(l: Leser, steuerfall: EinnahmeFall): { vorschrift: string | null; hilfsumsatz: boolean | null } {
  const vorschrift = l.textOderNull("vorschrift");
  const hilfsumsatz = l.hat("hilfsumsatz") ? l.jaNein("hilfsumsatz", false) : null;
  if (steuerfall !== "steuerfrei-mit-vorsteuer" && steuerfall !== "steuerfrei-ohne-vorsteuer") {
    if (vorschrift !== null || hilfsumsatz !== null) l.melde("„vorschrift“ und „hilfsumsatz“ gibt es nur bei steuerfreien Umsätzen („steuerfrei-mit-vorsteuer“, „steuerfrei-ohne-vorsteuer“).");
    return { vorschrift, hilfsumsatz };
  }
  const erlaubt = VORSCHRIFTEN[steuerfall];
  if (vorschrift !== null && !Object.hasOwn(erlaubt, vorschrift)) l.melde(`„vorschrift“ ist „${vorschrift}“ und passt nicht zu „${steuerfall}“. Erlaubt: ${Object.keys(erlaubt).join(", ")}.`);
  if (hilfsumsatz !== null && erlaubt[vorschrift ?? ""] !== "hilfsumsatz") l.melde("„hilfsumsatz“ gibt es nur bei „steuerfrei-ohne-vorsteuer“ mit § 4 Nr. 8 a bis h, 9 a oder 10.");
  return { vorschrift, hilfsumsatz };
}

/** Liest netto/steuer/brutto. Steht nur der Bruttobetrag auf dem Beleg, wird die Steuer herausgerechnet. */
function leseBetraege(l: Leser, satz: number, korrektur: boolean, negativerTeil = false): { netto: Cent; steuer: Cent } {
  const vorher = l.fehler.length;
  let netto: Cent;
  let steuer: Cent;
  if (l.hat("netto")) {
    netto = l.betrag("netto");
    if (satz === 0) steuer = l.hat("steuer") ? l.betrag("steuer") : 0;
    else steuer = l.betrag("steuer");
    if (l.hat("brutto") && l.betrag("brutto") !== netto + steuer && l.fehler.length === vorher) {
      l.melde(`Netto ${alsText(netto)} und Steuer ${alsText(steuer)} ergeben nicht den Bruttobetrag.`);
    }
  } else if (l.hat("brutto")) {
    const brutto = l.betrag("brutto");
    if (l.hat("steuer")) l.melde("„steuer“ nur zusammen mit „netto“ angeben.");
    steuer = anteil(brutto, satz, 100 + satz);
    netto = brutto - steuer;
  } else {
    l.melde("Der Betrag fehlt: „netto“ und „steuer“ oder nur „brutto“ angeben.");
    return { netto: 0, steuer: 0 };
  }
  if (l.fehler.length > vorher) return { netto, steuer };

  if (satz === 0 && steuer !== 0) l.melde("Dieser Steuerfall hat keine Umsatzsteuer auf der Rechnung. „steuer“ muss 0,00 sein oder fehlen.");
  const soll = prozent(netto, satz);
  if (satz > 0 && Math.abs(steuer - soll) > RUNDUNG_CENT) {
    l.melde(`Die Steuer ${alsText(steuer)} passt nicht zu ${satz} % von ${alsText(netto)} (${alsText(soll)}). Bei mehreren Steuersätzen je Satz eine Buchung anlegen.`);
  }
  if (netto === 0) l.melde("Der Betrag darf nicht 0,00 sein.");
  if (netto < 0 && !korrektur && !negativerTeil) l.melde('Negative Beträge nur für Gutschriften und Rückzahlungen, dann mit "korrektur": true. Pfand oder Rabatt in derselben Rechnung wie eine Ausgabe: mit "negativerTeil": true.');
  if (netto > 0 && korrektur) l.melde('Bei "korrektur": true muss der Betrag negativ sein.');
  if (netto > 0 && negativerTeil) l.melde('Bei "negativerTeil": true muss der Betrag negativ sein.');
  return { netto, steuer };
}

function leseWiederkehrend(l: Leser): Wiederkehrend | null {
  if (!l.hat("wiederkehrend")) return null;
  const roh = l.roh("wiederkehrend");
  if (!istObjekt(roh)) {
    l.melde("„wiederkehrend“ braucht „gehoertZuJahr“ und „faelligkeit“.");
    return null;
  }
  const w = new Leser(roh, "wiederkehrend", l.fehler);
  const ergebnis = { gehoertZuJahr: w.ganzeZahl("gehoertZuJahr", 2000, 2100), faelligkeit: w.tag("faelligkeit") };
  w.unbekannteFelder();
  return ergebnis;
}

function leseBeleg(l: Leser, satz: number, negativerTeil = false) {
  const korrektur = l.jaNein("korrektur", false);
  if (korrektur && negativerTeil) l.melde("„korrektur“ und „negativerTeil“ schließen sich aus. „korrektur“ ändert eine frühere Rechnung, „negativerTeil“ gehört zu derselben Rechnung.");
  const rechnungBezahlt = l.hat("rechnungBezahlt") ? l.jaNein("rechnungBezahlt", false) : null;
  if (rechnungBezahlt !== null && !korrektur) l.melde('„rechnungBezahlt“ gibt es nur bei Gutschriften und Rückzahlungen mit "korrektur": true.');
  return {
    ...leseBetraege(l, satz, korrektur, negativerTeil),
    korrektur,
    rechnungBezahlt,
    rechnungsdatum: l.tag("rechnungsdatum"),
    leistungsdatum: l.tag("leistungsdatum"),
    zahlungsdatum: l.tagOderNull("zahlungsdatum"),
    wiederkehrend: leseWiederkehrend(l),
  };
}

/** Der Zahlbetrag ersetzt in der EÜR das Netto und braucht deshalb dasselbe Vorzeichen. */
function leseZahlbetrag(l: Leser, negativ: boolean): Cent | null {
  if (!l.hat("zahlbetrag")) return null;
  const vorher = l.fehler.length;
  const cent = l.betrag("zahlbetrag");
  if (l.fehler.length === vorher && (negativ ? cent >= 0 : cent <= 0)) {
    l.melde(negativ ? 'Bei "korrektur": true und "negativerTeil": true muss auch „zahlbetrag“ negativ sein.' : "„zahlbetrag“ muss größer als 0,00 sein.");
  }
  return cent;
}

function leseEingang(l: Leser, negativerTeil = false) {
  const steuerfall = l.auswahl("steuerfall", Object.keys(AUSGABE_FAELLE) as AusgabeFall[]);
  const inland = steuerfall.startsWith("inland");
  const ohne = steuerfall === "ohne-umsatzsteuer";
  // Bei § 13b und EU-Erwerb steht keine deutsche Steuer auf der Rechnung, deshalb Satz 0 für die Belegprüfung.
  const beleg = leseBeleg(l, inland ? AUSGABE_FAELLE[steuerfall] : 0, negativerTeil);
  if (ohne && l.hat("vorsteuerabzug")) l.melde("„vorsteuerabzug“ passt nicht zu „ohne-umsatzsteuer“.");
  if ((inland || ohne) && l.hat("zahlbetrag")) l.melde("„zahlbetrag“ gibt es nur bei § 13b und EU-Erwerb (Fremdwährung).");
  return {
    steuerfall,
    ...beleg,
    vorsteuerabzug: !ohne && l.jaNein("vorsteuerabzug", true),
    zahlbetrag: leseZahlbetrag(l, beleg.korrektur || negativerTeil),
    kaufAlsKleinunternehmer: l.hat("kaufAlsKleinunternehmer") ? l.jaNein("kaufAlsKleinunternehmer", false) : null,
  };
}

function oeffneGemischt(l: Leser): Leser | null {
  if (!l.hat("gemischteNutzung")) return null;
  const roh = l.roh("gemischteNutzung");
  if (!istObjekt(roh)) {
    l.melde("„gemischteNutzung“ braucht mindestens „gegenstand“ und „betrieblichProzent“.");
    return null;
  }
  const grund = Object.hasOwn(NICHT_TEILBAR, String(roh["gegenstand"])) ? NICHT_TEILBAR[roh["gegenstand"] as keyof typeof NICHT_TEILBAR] : null;
  if (grund) {
    l.melde(grund);
    return null;
  }
  return l.unter("gemischteNutzung", roh);
}

function leseGemischteKosten(l: Leser, kategorie: string): GemischteKosten | null {
  const g = oeffneGemischt(l);
  if (!g) return null;
  if (!TEILBARE_KATEGORIEN.has(kategorie)) l.melde(`„gemischteNutzung“ wird bei der Kategorie „${kategorie}“ nicht unterstützt. Möglich bei: ${[...TEILBARE_KATEGORIEN].join(", ")}.`);
  const ergebnis = { gegenstand: g.auswahl("gegenstand", GEMISCHT_GEGENSTAENDE), betrieblichProzent: g.ganzeZahl("betrieblichProzent", 1, 99) };
  g.unbekannteFelder();
  return ergebnis;
}

function leseGemischtesGeraet(l: Leser, imKaufjahr: boolean): GemischtesGeraet | null {
  const g = oeffneGemischt(l);
  if (!g) return null;
  const gegenstand = g.auswahl("gegenstand", ["geraet"]);
  const betrieblichProzent = g.ganzeZahl("betrieblichProzent", 1, 99);
  const einkommensteuer = g.auswahl("einkommensteuer", ["betrieb", "privat"]);
  const umsatzsteuer = g.auswahl("umsatzsteuer", ["ganz", "anteilig", "keine"]);
  let umsatzsteuerProzent: number | null = null;
  if (umsatzsteuer === "anteilig") {
    if (!imKaufjahr) umsatzsteuerProzent = g.ganzeZahl("umsatzsteuerProzent", 1, 99);
    else {
      if (g.hat("umsatzsteuerProzent")) g.melde("„umsatzsteuerProzent“ erst in den Jahren nach dem Kauf angeben. Im Kaufjahr gilt „betrieblichProzent“.");
      umsatzsteuerProzent = betrieblichProzent;
    }
  }
  const verteilungJahre = umsatzsteuer === "ganz" && g.hat("verteilungJahre") ? g.ganzeZahl("verteilungJahre", 1, 5) : null;
  g.unbekannteFelder();
  return { gegenstand, betrieblichProzent, einkommensteuer, umsatzsteuer, umsatzsteuerProzent, verteilungJahre };
}

/** Steuerfall eines Umsatzes und die USt-IdNr., die er vielleicht braucht. */
function leseUmsatz(l: Leser): { steuerfall: EinnahmeFall; ustIdKunde: string | null } {
  const steuerfall = l.auswahl("steuerfall", Object.keys(EINNAHME_FAELLE) as EinnahmeFall[]);
  const ustIdKunde = l.textOderNull("ustIdKunde");
  if (steuerfall === "eu-lieferung" || steuerfall === "eu-leistung") {
    if (!ustIdKunde) l.melde("Für diesen Steuerfall ist die USt-IdNr. des Kunden nötig („ustIdKunde“).");
    else if (!UST_ID[steuerfall].test(ustIdKunde)) l.melde(`„${ustIdKunde}“ ist keine USt-IdNr. aus dem EU-Ausland (ohne Leerzeichen schreiben, Griechenland mit EL). Für Kunden außerhalb der EU passt dieser Steuerfall nicht.`);
  }
  return { steuerfall, ustIdKunde };
}

const NUR_ANLAGEN = "§ 4 Nr. 28";

/** Verkauf, Entnahme, Verschrottung oder Verlust eines Anlageguts */
function leseAbgang(l: Leser, g: GemischtesGeraet | null): Abgang | null {
  if (!l.hat("abgang")) return null;
  const roh = l.roh("abgang");
  if (!istObjekt(roh)) {
    l.melde("„abgang“ braucht mindestens „art“ und „datum“.");
    return null;
  }
  const a = l.unter("abgang", roh);
  const art = a.auswahl("art", ABGANG_ARTEN);
  const datum = a.tag("datum");
  const grund = () => (a.hat("keineVorsteuerWeil") ? a.auswahl("keineVorsteuerWeil", KEINE_VORSTEUER_WEIL) : null);
  const lese = (): Abgang => {
    switch (art) {
      case "verkauf": {
        const { steuerfall, ustIdKunde } = leseUmsatz(a);
        // Anlagegüter sind ohne Vorsteuerabzug nur nach § 4 Nr. 28 UStG steuerfrei. Gebäude werden nicht unterstützt.
        const vorschrift = leseVorschrift(a, steuerfall).vorschrift ?? (steuerfall === "steuerfrei-ohne-vorsteuer" ? NUR_ANLAGEN : null);
        if (steuerfall === "steuerfrei-ohne-vorsteuer" && vorschrift !== NUR_ANLAGEN) a.melde(`Beim Verkauf von Anlagegütern passt hier nur „vorschrift“: „${NUR_ANLAGEN}“. Du kannst sie auch weglassen.`);
        const satz = EINNAHME_FAELLE[steuerfall];
        let betraege = { netto: 0, steuer: 0, nichtSteuerbar: 0 };
        if (g?.umsatzsteuer === "anteilig" && (a.hat("netto") || a.hat("steuer"))) {
          a.melde("Das Gerät ist nur anteilig dem Unternehmen zugeordnet. Bitte nur „brutto“ eintragen, den ganzen Preis. Das Programm teilt ihn.");
        } else if (g?.umsatzsteuer === "anteilig") {
          const { netto, steuer } = leseBetraege(a, 0, false);
          const zugeordnet = prozent(netto + steuer, g.umsatzsteuerProzent ?? 0);
          const davonSteuer = anteil(zugeordnet, satz, 100 + satz);
          betraege = { netto: zugeordnet - davonSteuer, steuer: davonSteuer, nichtSteuerbar: netto + steuer - zugeordnet };
        } else betraege = { ...leseBetraege(a, satz, false), nichtSteuerbar: 0 };
        const rechnungsdatum = a.hat("rechnungsdatum") ? a.tag("rechnungsdatum") : null;
        if (steuerfall === "eu-lieferung" && rechnungsdatum === null) a.melde("Bei „eu-lieferung“ ist „rechnungsdatum“ nötig. Danach richtet sich der Zeitraum der Voranmeldung.");
        return { art, datum, steuerfall, ustIdKunde, vorschrift, ...betraege, rechnungsdatum, zahlungsdatum: a.tagOderNull("zahlungsdatum"), zahlungAlsKleinunternehmer: a.hat("zahlungAlsKleinunternehmer") ? a.jaNein("zahlungAlsKleinunternehmer", false) : null, keineVorsteuerWeil: grund() };
      }
      case "entnahme": return { art, datum, teilwert: a.betragOderNull("teilwert"), einkaufspreis: a.betragOderNull("einkaufspreis"), keineVorsteuerWeil: grund() };
      case "verschrottung": return { art, datum };
      case "verlust": {
        if (!a.hat("beiPrivaterNutzung")) a.melde("„beiPrivaterNutzung“ fehlt: true, wenn das Gut während einer privaten Nutzung zerstört, gestohlen oder verloren wurde, sonst false.");
        return { art, datum, beiPrivaterNutzung: a.jaNein("beiPrivaterNutzung", false) };
      }
    }
  };
  const abgang = lese();
  a.unbekannteFelder();
  return abgang;
}

function leseBuchung(l: Leser, id: string, jahr: number, firma: Firma, roh: Record<string, unknown>): Buchung {
  const art = l.auswahl("art", ARTEN);
  const basis = { id, text: l.text("text"), beleg: l.textOderNull("beleg"), notiz: l.textOderNull("notiz"), bereich: leseBereich(l, roh, firma) };

  switch (art) {
    case "einnahme": {
      const umsatz = leseUmsatz(l);
      return { ...basis, art, rechnungsnummer: l.textOderNull("rechnungsnummer"), ...umsatz, ...leseVorschrift(l, umsatz.steuerfall), zahlungAlsKleinunternehmer: l.hat("zahlungAlsKleinunternehmer") ? l.jaNein("zahlungAlsKleinunternehmer", false) : null, ...leseBeleg(l, EINNAHME_FAELLE[umsatz.steuerfall]) };
    }
    case "ausgabe": {
      const kategorie = l.auswahl("kategorie", KATEGORIEN);
      const empfaenger = l.textOderNull("empfaenger");
      if (kategorie === "geschenke" && !empfaenger) l.melde("Bei Geschenken muss „empfaenger“ angegeben sein.");
      const negativerTeil = l.jaNein("negativerTeil", false);
      return { ...basis, art, kategorie, empfaenger, negativerTeil, gemischteNutzung: leseGemischteKosten(l, kategorie), fahrzeug: l.textOderNull("fahrzeug"), privatauto: l.hat("privatauto") ? l.auswahl("privatauto", PRIVATKOSTEN) : null, arbeitszimmer: leseRaumkosten(l, kategorie), ...leseEingang(l, negativerTeil) };
    }
    case "anlage": {
      const gruppe = l.auswahl("gruppe", ANLAGE_GRUPPEN);
      const abschreibung = l.auswahl("abschreibung", ABSCHREIBUNGEN);
      const eingang = leseEingang(l);
      const nutzungsdauerJahre = abschreibung === "linear" || (abschreibung === "gwg" && l.hat("gemischteNutzung") && l.hat("nutzungsdauerJahre")) ? l.ganzeZahl("nutzungsdauerJahre", 1, 50) : null;
      if (eingang.wiederkehrend) l.melde("„wiederkehrend“ gibt es nicht bei Anlagegütern.");
      if (eingang.korrektur) l.melde("Korrekturen an Anlagegütern werden nicht unterstützt.");
      if (!eingang.vorsteuerabzug && /^(13b|eu-erwerb)/.test(eingang.steuerfall)) {
        l.melde("Anlagegüter mit § 13b-Steuer oder aus dem EU-Ausland ohne Vorsteuerabzug werden nicht unterstützt. Die selbst berechnete Steuer würde in den Anschaffungskosten fehlen.");
      }
      if (abschreibung === "gwg" && gruppe === "immateriell") l.melde("Ein GWG muss beweglich sein. Für Software „digital-1-jahr“ oder „linear“ verwenden.");
      if (abschreibung === "digital-1-jahr" && gruppe === "andere") l.melde("„digital-1-jahr“ gilt nur für Computer (Gruppe buero) und Software (Gruppe immateriell).");
      const buchwertVorjahr = l.betragOderNull("buchwertVorjahr");
      if (buchwertVorjahr !== null && (abschreibung === "gwg" || jahrVon(eingang.leistungsdatum) >= jahr)) {
        l.melde("„buchwertVorjahr“ gibt es nur bei Gütern aus früheren Jahren und nicht bei „gwg“.");
      }
      const gemischteNutzung = leseGemischtesGeraet(l, jahrVon(eingang.leistungsdatum) >= jahr);
      return { ...basis, art, gruppe, abschreibung, nutzungsdauerJahre, buchwertVorjahr, gemischteNutzung, fahrzeug: l.textOderNull("fahrzeug"), abgang: leseAbgang(l, gemischteNutzung), ...eingang };
    }
    case "umsatzsteuer": {
      const fuer = l.text("fuer");
      if (!/^\d{4}-((0[1-9]|1[0-2])|Q[1-4]|jahr|sondervorauszahlung)$/.test(fuer)) {
        l.melde("„fuer“ nennt den Zeitraum: z. B. 2026-03, 2026-Q1, 2026-jahr oder 2026-sondervorauszahlung.");
      }
      const richtung = l.auswahl("richtung", ["gezahlt", "erstattet"]);
      const davonVermietung = l.hat("davonVermietung") ? l.betrag("davonVermietung") : null;
      if (davonVermietung !== null && !MIT_BEREICH.has(firma.rechtsform)) l.melde("„davonVermietung“ gibt es nur bei „einzelunternehmen“ und „freiberufler“, wenn Betrieb und private Vermietung in einer Datei stehen.");
      return { ...basis, art, richtung, betrag: l.positiv("betrag"), davonVermietung, zahlungsdatum: l.tag("zahlungsdatum"), fuer, lastschrift: l.jaNein("lastschrift", false) };
    }
    case "privatentnahme":
    case "privateinlage":
      return { ...basis, art, betrag: l.positiv("betrag"), zahlungsdatum: l.tag("zahlungsdatum") };
    case "homeoffice":
      return { ...basis, art, tage: l.ganzeZahl("tage", 1, 366), zeitraum: leseTagesspanne(l, "zeitraum") };
    case "kilometer":
      return { ...basis, art, kilometer: l.ganzeZahl("kilometer", 1, 200_000) };
  }
}

export interface Gelesen {
  buchhaltung: Buchhaltung;
  hinweise: string[];
  /** Teil der Hinweise: Zeitraum oder Frist der Voranmeldung kann falsch sein, bis das geklärt ist. */
  klaeren: string[];
}

/** Liest und prüft den Inhalt einer Buchungsdatei. Bei jedem Fehler wird abgebrochen. */
export function leseBuchhaltung(json: string): Gelesen {
  const daten = leseJson(json);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt enthalten.");
  if (daten["format"] !== FORMAT) {
    throw new SteuernFehler(`Unbekanntes Format „${String(daten["format"])}“. Erwartet wird "format": "${FORMAT}".`);
  }
  const fehler: string[] = [];
  const kopf = new Leser(daten, "Datei", fehler);
  kopf.roh("format");
  const jahr = kopf.ganzeZahl("jahr", 2000, 2100);
  if (fehler.length === 0) ladeWissen("umsatzsteuer", jahr);

  const firmaRoh = kopf.roh("firma");
  const listeRoh = kopf.roh("buchungen");
  const angabenRoh = kopf.roh("umsatzsteuerangaben");
  const zmRoh = kopf.roh("zusammenfassendeMeldung");
  const jahrRoh = kopf.roh("umsatzsteuerjahr");
  const fahrzeugeRoh = kopf.roh("fahrzeuge");
  const zimmerRoh = kopf.roh("arbeitszimmer");
  kopf.unbekannteFelder();
  if (!istObjekt(firmaRoh)) fehler.push("Datei: Der Abschnitt „firma“ fehlt.");
  if (!Array.isArray(listeRoh)) fehler.push("Datei: Die Liste „buchungen“ fehlt.");
  if (!istObjekt(firmaRoh) || !Array.isArray(listeRoh)) throw new SteuernFehler(fehler);

  const { weitereTaetigkeit, ...firmaOhne } = firmaRoh;
  const firma = leseFirma(new Leser(firmaRoh["rechtsform"] === "vermieter" ? firmaOhne : firmaRoh, "firma", fehler), jahr);
  if (firma.rechtsform === "vermieter" && typeof weitereTaetigkeit !== "boolean") {
    fehler.push("firma: „weitereTaetigkeit“ fehlt: Bist du noch in anderer Weise selbständig oder vermietest du noch etwas, das nicht in dieser Datei steht? true oder false. Bei gemeinsamem Eigentum zählt nur, was ihr zusammen macht. Bei normaler Umsatzsteuer kann die Miete einer fest vermieteten Wohnung als Einnahme mit „steuerfall“: \"steuerfrei-ohne-vorsteuer\" in diese Datei.");
  } else if (weitereTaetigkeit === true && firma.rechtsform === "vermieter") {
    fehler.push("firma: „weitereTaetigkeit“: Für die Umsatzsteuer zählt alles zusammen, was du selbständig machst (§ 2 Abs. 1 UStG). Es gibt nur eine Voranmeldung und eine Grenze für Kleinunternehmer. Hast du allein einen Betrieb, nimm dessen Buchungsdatei, also „einzelunternehmen“ oder „freiberufler“, und trag die Buchungen der Wohnung dort mit „bereich“: \"vermietung\" ein. Vermietest du noch etwas, gehört es mit in diese Datei, danach gilt false. Alles andere wird nicht unterstützt.");
  }
  if (firma.rechtsform === "vermieter" && (fahrzeugeRoh !== undefined || listeRoh.some((b) => istObjekt(b) && (b["art"] === "homeoffice" || b["art"] === "kilometer")))) {
    fehler.push("Datei: „fahrzeuge“, „homeoffice“ und „kilometer“ gibt es bei „vermieter“ nicht. Die Buchungsdatei ist hier nur für die Umsatzsteuer. Fahrten zur Wohnung gehören in die Vermietungsdatei.");
  }
  let umsatzsteuerangaben: Umsatzsteuerangaben | null = null;
  if (istObjekt(angabenRoh)) umsatzsteuerangaben = leseUmsatzsteuerangaben(new Leser(angabenRoh, "umsatzsteuerangaben", fehler), jahr);
  else if (angabenRoh !== undefined) fehler.push("Datei: Der Abschnitt „umsatzsteuerangaben“ muss ein Objekt sein.");
  let zusammenfassendeMeldung: ZmAngaben | null = null;
  if (istObjekt(zmRoh)) zusammenfassendeMeldung = leseZmAngaben(new Leser(zmRoh, "zusammenfassendeMeldung", fehler), jahr, firma.gruendung);
  else if (zmRoh !== undefined) fehler.push("Datei: Der Abschnitt „zusammenfassendeMeldung“ muss ein Objekt sein.");
  let umsatzsteuerjahr: Umsatzsteuerjahrangaben | null = null;
  if (istObjekt(jahrRoh)) umsatzsteuerjahr = leseUmsatzsteuerjahr(new Leser(jahrRoh, "umsatzsteuerjahr", fehler), jahr);
  else if (jahrRoh !== undefined) fehler.push("Datei: Der Abschnitt „umsatzsteuerjahr“ muss ein Objekt sein.");
  const ids = new Set<string>();
  const buchungen: Buchung[] = [];
  const zerlegt: string[] = [];
  listeRoh.forEach((roh: unknown, i) => {
    if (!istObjekt(roh)) {
      fehler.push(`Buchung Nr. ${i + 1}: Eintrag ist kein Objekt.`);
      return;
    }
    const id = typeof roh["id"] === "string" ? roh["id"].trim() : "";
    const l = new Leser(roh, id ? `Buchung „${id}“` : `Buchung Nr. ${i + 1}`, fehler);
    l.text("id");
    const teile = roh["art"] === "uebernachtung" ? zerlegeUebernachtung(l, roh, id, firma, zerlegt) : [{ id, roh }];
    for (const teil of teile) {
      if (teil.id && ids.has(teil.id)) l.melde("Diese „id“ gibt es mehrfach.");
      ids.add(teil.id);
      // Von einer zerlegten Übernachtung meldet nur der erste Teil gemeinsame Fehler.
      const t = teil.roh === roh ? l : new Leser(teil.roh, `Buchung „${teil.id}“`, fehler);
      t.text("id");
      buchungen.push(leseBuchung(t, teil.id, jahr, firma, teil.roh));
      t.unbekannteFelder();
    }
  });
  const fahrzeuge: Fahrzeug[] = [];
  if (fahrzeugeRoh !== undefined && !Array.isArray(fahrzeugeRoh)) fehler.push("Datei: Der Abschnitt „fahrzeuge“ muss eine Liste sein.");
  (Array.isArray(fahrzeugeRoh) ? fahrzeugeRoh : []).forEach((roh: unknown, i) => {
    if (!istObjekt(roh)) {
      fehler.push(`Fahrzeug Nr. ${i + 1}: Eintrag ist kein Objekt.`);
      return;
    }
    const id = typeof roh["id"] === "string" ? roh["id"].trim() : "";
    const l = new Leser(roh, id ? `Fahrzeug „${id}“` : `Fahrzeug Nr. ${i + 1}`, fehler);
    l.text("id");
    if (id && ids.has(id)) l.melde("Diese „id“ gibt es mehrfach. Fahrzeuge und Buchungen brauchen verschiedene.");
    ids.add(id);
    fahrzeuge.push(leseFahrzeug(l, id));
    l.unbekannteFelder();
  });
  let arbeitszimmer: Arbeitszimmer | null = null;
  if (istObjekt(zimmerRoh)) arbeitszimmer = leseArbeitszimmer(new Leser(zimmerRoh, "arbeitszimmer", fehler), ids);
  else if (zimmerRoh !== undefined) fehler.push("Datei: Der Abschnitt „arbeitszimmer“ muss ein Objekt sein.");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const mitStand = ergaenzeStand(firma, buchungen, jahr, fehler);
  if (fehler.length > 0) throw new SteuernFehler(fehler);

  const buchhaltung: Buchhaltung = { jahr, firma, buchungen: ergaenzeRaumanteil(ergaenzeVorsteuerAnteil(mitStand, fahrzeuge, jahr), arbeitszimmer), umsatzsteuerangaben, zusammenfassendeMeldung, umsatzsteuerjahr, fahrzeuge, arbeitszimmer };
  const geprueft = pruefeZusammenhang(buchhaltung);
  return { buchhaltung, ...geprueft, hinweise: [...zerlegt, ...geprueft.hinweise] };
}
