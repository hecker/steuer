/**
 * Alle Steuern eines Jahres in einer Liste, jede aus ihrem eigenen Befehl. Hier wird nichts neu gerechnet, nur zusammengezählt.
 * Es zählt die Steuer, die für das Jahr entsteht, nicht was gezahlt wurde. Lohnsteuer, Vorauszahlungen und die Kapitalertragsteuer
 * einer Holding sind darauf nur angerechnet (§ 36 Abs. 2 EStG, § 31 Abs. 1 KStG) und stehen deshalb nirgends extra.
 * Fehlt ein Ergebnis, steht es unter „offen“, und es gibt keine Summe.
 */
import { type Ausschuettungsergebnis, berechneAusschuettung } from "../ausschuettung/ausschuettung.ts";
import { AUSSCHUETTUNG_FORMAT } from "../ausschuettung/format.ts";
import { ANLAGE_AV_FORMAT } from "../anlage-av/format.ts";
import { ANLAGE_KAP_FORMAT } from "../anlage-kap/format.ts";
import { ANLAGE_N_FORMAT } from "../anlage-n/format.ts";
import { ANLAGE_R_FORMAT } from "../anlage-r/format.ts";
import { AUSLAND_FORMAT } from "../ausland/format.ts";
import { FORMAT as BUCHUNGEN_FORMAT } from "../buchungen/format.ts";
import { leseBuchhaltung } from "../buchungen/lesen.ts";
import { type Einkommensteuer, berechneEinkommensteuer } from "../einkommensteuer/einkommensteuer.ts";
import { EST_FORMAT } from "../einkommensteuer/format.ts";
import { leseEinkommensteuer } from "../einkommensteuer/lesen.ts";
import { FESTSTELLUNG_FORMAT } from "../feststellung/format.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { GEWST_FORMAT } from "../gewerbesteuer/format.ts";
import { berechneGewerbesteuererklaerung } from "../gewerbesteuer/gewerbesteuer.ts";
import { leseGewerbesteuerangaben } from "../gewerbesteuer/lesen.ts";
import { berechneGmbh } from "../gmbh/abschluss.ts";
import { GMBH_FORMAT } from "../gmbh/format.ts";
import { leseAbschlussangaben } from "../gmbh/lesen.ts";
import { berechneHolding } from "../holding/abschluss.ts";
import { EIN_PROZENT, HOLDING_FORMAT } from "../holding/format.ts";
import { leseHolding } from "../holding/lesen.ts";
import { IMMOBILIENVERKAUF_FORMAT } from "../immobilienverkauf/format.ts";
import { KRYPTO_FORMAT } from "../krypto/format.ts";
import { VERMIETUNG_FORMAT } from "../vermietung/format.ts";
import { VERMIETUNGEN_FORMAT } from "../vermietung/objekte-format.ts";
import { type Dateischaetzung, ohneSchaetzungen } from "./beilagen.ts";
import type { Akte, Einkunftsart, Firmenart } from "./format.ts";
import { abschlussVon, holdingVon, pruefeGegenseiten } from "./gegenseite.ts";
import { einmalig, gleich } from "./geldfluss.ts";
import { type Lageplan, abschlussGehtNicht } from "./pflichten.ts";

type Gruppe = "person" | "firmen";

export interface Steuerzeile {
  /** Name der Akte. Betriebe gehören zur Person. */
  akte: string;
  gruppe: Gruppe;
  steuer: string;
  betragCent: Cent;
  /** Der Befehl, aus dem der Betrag kommt, und seine Dateien */
  befehl: string;
  dateien: string[];
}

export interface OffeneSteuer {
  akte: string;
  gruppe: Gruppe;
  steuer: string;
  grund: string;
}

export interface Teilsumme {
  /** null, solange etwas offen ist */
  summeCent: Cent | null;
  /** Nur die Zeilen, die es schon gibt */
  bisherCent: Cent;
}

export interface Steuersumme {
  zeilen: Steuerzeile[];
  offen: OffeneSteuer[];
  person: Teilsumme;
  firmen: Teilsumme;
  gesamt: Teilsumme;
  /** Die Beträge können sich noch ändern, weil etwas geschätzt, geplant oder ungeklärt ist. */
  vorlaeufig: string[];
  hinweise: string[];
  /** Unterschiede, die der Mensch im Gesamtbild erklärt hat. Das Programm prüft den Grund nicht. */
  erklaert: string[];
  nichtEnthalten: readonly string[];
  /** Was die Summe nicht merken kann. Gehört direkt unter die Summe. null: Es gibt keine eigenen Firmen. */
  grenze: string | null;
}

export const NICHT_IN_DER_SUMME: readonly string[] = [
  "Umsatzsteuer: Deine Kunden zahlen sie mit, du gibst sie weiter. Sie ist keine Steuer auf deinen Gewinn",
  "Vorauszahlungen, Lohnsteuer und Steuer, die eine Bank einbehalten hat: Sie sind nur schon gezahlt, die Steuer dazu steht in der Summe",
  "Lohnsteuer für Angestellte, auch pauschale",
  "Grunderwerbsteuer, Grundsteuer, Erbschaft- und Schenkungsteuer, Kraftfahrzeugsteuer und Steuern im Ausland",
  "Zinsen und Zuschläge des Finanzamts, Beiträge zur Sozialversicherung",
];

/** Kurzfassung des Eintrags „Zahlungen zwischen dir und deinen Firmen“ aus `GESAMTBILD_NICHT_UNTERSTUETZT` */
const GRENZE = "Fehlt eine Zahlung zwischen dir und deinen Firmen in den Akten und nennt sie in den Büchern niemand mit Namen, merkt das Programm es nicht. Dann stimmt der Betrag nicht.";

interface Datei { pfad: string; text: string; roh: Record<string, unknown> }

/** Alles, was „est“ als Anlage kennt. Die Gewerbesteuerdatei geht nur mit „ausDatei“. */
const ANLAGEN: readonly string[] = [
  BUCHUNGEN_FORMAT, ANLAGE_N_FORMAT, ANLAGE_R_FORMAT, ANLAGE_KAP_FORMAT, ANLAGE_AV_FORMAT, AUSLAND_FORMAT, FESTSTELLUNG_FORMAT, KRYPTO_FORMAT, IMMOBILIENVERKAUF_FORMAT, VERMIETUNG_FORMAT, VERMIETUNGEN_FORMAT,
];
/** Ohne eine dieser Dateien fehlen Einkünfte in der Einkommensteuer. Kapitalerträge hat meist die Bank versteuert, sie stehen unten extra. */
const NOETIG: Readonly<Record<Exclude<Einkunftsart, "kapital">, { formate: readonly string[]; name: string }>> = {
  lohn: { formate: [ANLAGE_N_FORMAT], name: "die Datei für die Anlage N" },
  rente: { formate: [ANLAGE_R_FORMAT], name: "die Datei für die Anlage R" },
  vermietung: { formate: [VERMIETUNG_FORMAT, VERMIETUNGEN_FORMAT], name: "die Vermietungsdatei" },
  krypto: { formate: [KRYPTO_FORMAT], name: "die Kryptodatei" },
  gbr: { formate: [FESTSTELLUNG_FORMAT], name: "die Feststellungsdatei der GbR" },
};

const grundVon = (befehl: string, f: SteuernFehler): string => `„${befehl}“ bricht ab: ${f.meldungen[0]}${f.meldungen.length > 1 ? ` Dazu ${f.meldungen.length - 1} weitere.` : ""}`;

export class Sammler {
  readonly zeilen: Steuerzeile[] = [];
  readonly offen: OffeneSteuer[] = [];
  readonly vorlaeufig = new Set<string>();
  readonly hinweise = new Set<string>();
  readonly erklaert: string[] = [];
  readonly plan: Lageplan;

  constructor(plan: Lageplan) { this.plan = plan; }

  get heute(): string { return this.plan.sammlung.uebersicht.heute; }

  /** Dateien der Akte für dieses Jahr. Manche Formate nennen kein Jahr. */
  dateien(akte: Akte, ...formate: readonly string[]): Datei[] {
    return this.plan.sammlung.dateien.filter((d) => d.akte === akte && formate.includes(d.format)).flatMap((d) => {
      let roh: Record<string, unknown>;
      try {
        roh = JSON.parse(d.text) as Record<string, unknown>;
      } catch {
        throw new SteuernFehler(`„${d.pfad}“ ist kein gültiges JSON.`);
      }
      return roh["jahr"] === undefined || roh["jahr"] === this.plan.jahr ? [{ pfad: d.pfad, text: d.text, roh }] : [];
    });
  }

  /** Genau eine Datei. Bei zwei ist unklar, welche gilt. */
  eine(akte: Akte, format: string, name: string): Datei {
    const alle = this.dateien(akte, format);
    if (alle.length > 1) throw new SteuernFehler(`Im Ordner liegen mehrere Dateien dieser Art für ${this.plan.jahr}: ${alle.map((d) => `„${d.pfad}“`).join(", ")}. Welche gilt?`);
    return alle[0] ?? fehlt(`${name} ${this.plan.jahr} fehlt im Ordner.`);
  }

  text(d: Datei): string {
    const geschaetzt: Dateischaetzung[] = [];
    const { text } = ohneSchaetzungen(d, geschaetzt);
    if (geschaetzt.length > 0) this.vorlaeufig.add(`In „${d.pfad}“ ist etwas geschätzt.`);
    return text;
  }

  zeile(akte: Akte, gruppe: Gruppe, steuer: string, betragCent: Cent, befehl: string, dateien: readonly Datei[]): void {
    this.zeilen.push({ akte: akte.name, gruppe, steuer, betragCent, befehl, dateien: dateien.map((d) => d.pfad) });
  }

  /** Ein Abbruch ist ein Ergebnis: Die Steuer bleibt offen und wird nie zu 0. */
  versuche(akte: Akte, gruppe: Gruppe, steuer: string, befehl: string, rechne: () => void): void {
    try {
      rechne();
    } catch (f) {
      if (!(f instanceof SteuernFehler)) throw f;
      this.offen.push({ akte: akte.name, gruppe, steuer, grund: f instanceof Fehlt ? f.message : grundVon(befehl, f) });
    }
  }

  merke(wer: string, punkte: readonly string[]): void {
    for (const p of punkte) this.vorlaeufig.add(`${wer}: ${p}`);
  }
}

/** Der Grund steht schon fertig da, kein Befehl hat abgebrochen. */
class Fehlt extends SteuernFehler {}
function fehlt(text: string): never { throw new Fehlt(text); }

/** Eine fremde Datei im Ordner ergäbe eine fremde Steuer. */
function gleicherName(firma: string, akte: Akte): void {
  if (!gleich(firma, akte.name)) fehlt(`In den Dateien von ${akte.name} steht die Firma „${firma}“. Liegen sie im richtigen Ordner? Wenn ja, schreib den Namen überall gleich.`);
}

function einkommensteuer(s: Sammler, betriebe: readonly Akte[]): Einkommensteuer | null {
  const { person, bild, jahr } = s.plan;
  let ergebnis: Einkommensteuer | null = null;
  s.versuche(person, "person", "Einkommensteuer und Soli", "est", () => {
    if (betriebe.length > 1) fehlt("Bei mehr als einem Betrieb rechnet das Programm die Einkommensteuer nicht.");
    const datei = s.eine(person, EST_FORMAT, "Die Einkommensteuerdatei");
    const angaben = leseEinkommensteuer(s.text(datei));
    const ausDatei = angaben.personen.some((p) => p.gewerbesteuer?.art === "datei");
    const anlagen = [person, ...betriebe].flatMap((a) => s.dateien(a, ...ANLAGEN, ...(ausDatei ? [GEWST_FORMAT] : [])))
      // Nur für die Umsatzsteuer einer Ferienwohnung
      .filter((d) => (d.roh["firma"] as { rechtsform?: unknown } | undefined)?.rechtsform !== "vermieter");
    const formate = new Set(anlagen.map((d) => d.roh["format"]));
    const noetig = bild.einkuenfte.flatMap((e) => (e === "kapital" || NOETIG[e].formate.some((f) => formate.has(f)) ? [] : [NOETIG[e].name]));
    const ohneBuch = betriebe.filter((b) => s.dateien(b, BUCHUNGEN_FORMAT).length === 0).map((b) => `die Buchungsdatei von ${b.name}`);
    if (noetig.length + ohneBuch.length > 0) fehlt(`Für ${jahr} fehlt im Ordner: ${[...noetig, ...ohneBuch].join(", ")}. Ohne sie wäre die Steuer falsch.`);
    if (!angaben.personen.some((p) => gleich(p.name, person.name))) fehlt(`In der Einkommensteuerdatei steht ${angaben.personen.map((p) => p.name).join(" und ")}, in der Akte ${person.name}. Ist das dieselbe Person? Dann schreib den Namen überall gleich.`);
    const e = berechneEinkommensteuer(angaben, anlagen.map((d) => s.text(d)), s.heute);
    const dateien = [datei, ...anlagen];
    s.zeile(person, "person", "Einkommensteuer", e.einkommensteuerCent, "est", dateien);
    s.zeile(person, "person", "Solidaritätszuschlag", e.solidaritaetszuschlagCent, "est", dateien);
    s.merke("Einkommensteuer", e.offen);
    if (e.warnungen.length > 0) s.vorlaeufig.add(`Einkommensteuer: „est“ zeigt ${e.warnungen.length === 1 ? "eine Warnung" : `${e.warnungen.length} Warnungen`}. Trifft eine zu, ist der Betrag falsch. Lies sie dort.`);
    if (e.veranlagung === "zusammen") s.hinweise.add("Einkommensteuer und Soli gelten für euch beide zusammen, mit den Einkünften der anderen Person. Alles andere gehört nur dir.");
    for (const g of e.gewerbesteuer) if (g.beteiligung !== undefined) s.zeile(person, "person", `Gewerbesteuer von ${g.beteiligung}, Anteil von ${g.name}`, g.zuZahlenCent, "est", dateien);
    if (angaben.personen.some((p) => p.kirchensteuerpflichtig)) {
      const k = e.kapital?.besteuerung === "abgeltung" ? (e.kirchensteuerKapital?.betragCent ?? null) : null;
      if (k !== null) s.zeile(person, "person", "Kirchensteuer auf Kapitalerträge", k, "est", dateien);
      s.offen.push({ akte: person.name, gruppe: "person", steuer: `Kirchensteuer${k === null ? "" : " auf alles andere"}`, grund: "Die rechnet das Programm nicht. Der Betrag steht im Bescheid." });
    }
    ergebnis = e;
  });
  return ergebnis;
}

/** Die Einkommensteuer ist schon um die Anrechnung nach § 35 EStG kleiner. Deshalb zählt die Gewerbesteuer hier voll. */
function gewerbesteuer(s: Sammler, betriebe: readonly Akte[], est: Einkommensteuer | null): void {
  const gewerbe = betriebe.filter((b) => s.plan.bild.betriebe.some((x) => x.akte === b.name && x.taetigkeit === "gewerbe"));
  const ausEst = est?.gewerbesteuer.find((g) => g.beteiligung === undefined && gleich(g.name, s.plan.person.name)) ?? null;
  for (const b of gewerbe) {
    s.versuche(b, "person", "Gewerbesteuer", "gewerbesteuer", () => {
      if (betriebe.length > 1) fehlt("Bei mehr als einem Betrieb rechnet das Programm die Gewerbesteuer nicht.");
      if (s.dateien(b, GEWST_FORMAT).length === 0) {
        if (ausEst === null) fehlt(`Die Gewerbesteuerdatei ${s.plan.jahr} fehlt im Ordner.`);
        s.zeile(b, "person", "Gewerbesteuer", ausEst.zuZahlenCent, "est", s.dateien(s.plan.person, EST_FORMAT));
        return;
      }
      const dateien = [s.eine(b, BUCHUNGEN_FORMAT, "Die Buchungsdatei"), s.eine(b, GEWST_FORMAT, "Die Gewerbesteuerdatei")] as const;
      const { buchhaltung } = leseBuchhaltung(s.text(dateien[0]));
      gleicherName(buchhaltung.firma.name, b);
      const e = berechneGewerbesteuererklaerung(buchhaltung, leseGewerbesteuerangaben(s.text(dateien[1])));
      if (ausEst !== null && ausEst.zuZahlenCent !== e.gewerbesteuerCent) {
        s.vorlaeufig.add(`Die Einkommensteuer rechnet mit ${alsText(ausEst.zuZahlenCent)} Gewerbesteuer von ${b.name}, die Gewerbesteuerdatei ergibt ${alsText(e.gewerbesteuerCent)}.`);
        fehlt(`Zwei Werte: ${alsText(ausEst.zuZahlenCent)} in der Einkommensteuer, ${alsText(e.gewerbesteuerCent)} laut „gewerbesteuer“. Gibt es noch keinen Bescheid, trag in der Einkommensteuerdatei "ausDatei": true ein.`);
      }
      s.zeile(b, "person", "Gewerbesteuer", e.gewerbesteuerCent, "gewerbesteuer", dateien);
      s.merke(`Gewerbesteuer von ${b.name}`, e.offen);
    });
  }
  if (gewerbe.length === 0 && ausEst !== null && ausEst.zuZahlenCent !== 0) s.offen.push({ akte: s.plan.person.name, gruppe: "person", steuer: "Gewerbesteuer", grund: `„est“ rechnet mit ${alsText(ausEst.zuZahlenCent)} Gewerbesteuer, im Gesamtbild steht aber kein Gewerbe. Eines davon ist falsch.` });
}

/** Einkünfte, die nach den Akten da sind, aber in keiner Rechnung stehen können */
function ohneRechnung(s: Sammler): void {
  const { person, bild, jahr, sammlung } = s.plan;
  const offen = (steuer: string, grund: string): void => { s.offen.push({ akte: person.name, gruppe: "person", steuer, grund }); };
  const firma = (name: string): boolean => sammlung.akten.some((a) => a.name === name && a.art === "gesellschaft");
  const anPerson = (art: string): string[] => [...new Set(einmalig(s.plan).filter((z) => z.art === art && z.an === person.name && firma(z.von)).map((z) => z.von))];
  for (const [art, einkunft] of [["gehalt", "lohn"], ["miete", "vermietung"]] as const) {
    // Ist das Gehalt erklärt, z. B. als Lohn des Vorjahres, prüft „pruefeGegenseiten“ es auf den Cent.
    const erklaert = (von: string): boolean => art === "gehalt" && bild.erklaerungen.some((e) => e.jahr === jahr && e.art === art && e.von === von && e.an === person.name);
    if (!bild.einkuenfte.includes(einkunft)) for (const von of anPerson(art)) if (!erklaert(von)) offen(`Einkommensteuer auf ${art === "gehalt" ? "das Gehalt" : "die Miete"} von ${von}`, `Unter „einkuenfte“ fehlt „${einkunft}“.`);
  }
  const zinsen = new Set([...anPerson("zinsen"), ...bild.darlehen.filter((d) => d.von === person.name && d.zinsen && firma(d.an)).map((d) => d.an)]);
  for (const von of zinsen) offen(`Einkommensteuer auf die Zinsen von ${von}`, "Zinsen von der eigenen Firma rechnet das Programm nicht (§ 32d Abs. 2 Nr. 1 EStG).");
  if (bild.einkuenfte.includes("kapital")) {
    s.versuche(person, "person", "Steuer auf Kapitalerträge", "anlage-kap", () => {
      if (s.dateien(person, ANLAGE_KAP_FORMAT).length === 0) fehlt(`Ohne die Datei für die Anlage KAP ${jahr} ist nicht bekannt, was die Bank einbehalten hat.`);
    });
  }
  for (const was of bild.anderes) offen(`Steuer auf: ${was}`, "Selbst beschrieben. Ob darauf Steuer anfällt, weiß das Programm nicht.");
}

const SPIELRAUM = "Auf die Ausschüttung an dich ist die Steuer gerechnet, die die Firma einbehält. Über die Steuererklärung kann es weniger werden (§ 32d Abs. 2 Nr. 3, Abs. 4 und 6 EStG).";

interface Ausschuettungsbuch { betragCent: Cent; /** null: Die Holdingdatei nennt sie nicht */ steuerCent: Cent | null }

/** Was die Firma selbst als Ausschüttung bucht. null: Es gibt keine lesbare Datei, das steht schon bei ihrer Steuer. */
function gebuchteAusschuettungen(s: Sammler, firma: Akte): Ausschuettungsbuch | null {
  const [holding, abschluss] = [holdingVon(s, firma), abschlussVon(s, firma)];
  const alle = holding ? holding.vorgaenge.flatMap((v) => (v.art === "ausschuettung" ? [{ betrag: v.betrag, steuer: v.steuer }] : [])) : abschluss?.ausschuettungen.map((a) => ({ betrag: a.betrag, steuer: a }));
  if (!alle) return null;
  const steuern = alle.flatMap(({ steuer }) => (steuer === null ? [] : [steuer.kapitalertragsteuer + steuer.solidaritaetszuschlag + steuer.kirchensteuer]));
  return { betragCent: summe(alle.map((a) => a.betrag)), steuerCent: steuern.length === alle.length ? summe(steuern) : null };
}

interface Dateiergebnis { datei: Datei; e: Ausschuettungsergebnis }
function ausschuettungsdateien(s: Sammler, firma: Akte): Dateiergebnis[] {
  return s.dateien(firma, AUSSCHUETTUNG_FORMAT).map((datei) => ({ datei, e: berechneAusschuettung(s.text(datei), s.heute) })).filter(({ e }) => e.jahr === s.plan.jahr);
}

const dividendenVon = (vorgaenge: ReturnType<typeof leseHolding>["vorgaenge"], firma: Akte) => vorgaenge.flatMap((v) => (v.art === "dividende" && gleich(v.beteiligung, firma.name) ? [v] : []));

/** Steuer auf private Ausschüttungen schuldet die Person, auch wenn die Firma sie überweist (§ 44 Abs. 1 Satz 1 EStG). „est“ kennt sie nicht, deshalb zählt hier nichts doppelt. */
function ausschuettungen(s: Sammler): void {
  const { person, jahr, bild, sammlung } = s.plan;
  for (const firma of sammlung.akten.filter((a) => a.art === "gesellschaft")) {
    const gezahlt = summe(einmalig(s.plan).filter((z) => z.art === "ausschuettung" && z.von === firma.name && z.an === person.name).map((z) => z.betragCent));
    s.versuche(person, "person", `Kapitalertragsteuer auf die Ausschüttung von ${firma.name}`, "ausschuettung", () => {
      const ergebnisse = ausschuettungsdateien(s, firma);
      const buch = gebuchteAusschuettungen(s, firma);
      if (ergebnisse.length === 0) {
        if (gezahlt > 0) fehlt(`Du hast ${alsText(gezahlt)} bekommen, die Ausschüttungsdatei von ${firma.name} fehlt im Ordner.`);
        // Was bei einer eigenen Holding als Dividende ankam, ist geklärt.
        const beiHoldings = summe(sammlung.akten.flatMap((a) => (a === firma ? [] : dividendenVon(holdingVon(s, a)?.vorgaenge ?? [], firma))).map((v) => v.betrag));
        if (buch !== null && buch.betragCent > beiHoldings) fehlt(`${firma.name} bucht ${jahr} ${alsText(buch.betragCent)} Ausschüttung${beiHoldings > 0 ? `, bei deinen anderen Firmen kommen davon ${alsText(beiHoldings)} an` : ""}. Die Ausschüttungsdatei fehlt im Ordner. Wer hat das Geld bekommen?`);
        return;
      }
      for (const { e } of ergebnisse) gleicherName(e.firma, firma);
      const fremd = ergebnisse.flatMap(({ e }) => e.gesellschafter).find((g) => g.art === "gmbh" && sammlung.akten.some((a) => gleich(a.name, g.name) && !bild.beteiligungen.some((b) => b.von === a.name && b.an === firma.name)));
      if (fremd) fehlt(`Laut Ausschüttungsdatei ist ${fremd.name} beteiligt, im Gesamtbild fehlt das unter „beteiligungen“.`);
      const meine = ergebnisse.flatMap(({ datei, e }) => e.gesellschafter.filter((g) => g.art === "privat" && gleich(g.name, person.name)).map((g) => ({ datei, e, g })));
      if (meine.length === 0 && (gezahlt > 0 || bild.beteiligungen.some((b) => b.von === person.name && b.an === firma.name))) fehlt(`In der Ausschüttungsdatei steht kein Gesellschafter mit dem Namen ${person.name}.`);
      const laut = summe(meine.map(({ g }) => g.auszahlungCent));
      if (laut !== gezahlt) fehlt(`Laut Ausschüttungsdatei bekommst du ${jahr} ${alsText(laut)}, in den Akten stehen ${alsText(gezahlt)}. Was stimmt?`);
      const beschlossen = summe(ergebnisse.map(({ e }) => e.betragCent));
      if (buch !== null && buch.betragCent !== beschlossen) fehlt(`Laut Ausschüttungsdatei schüttet ${firma.name} ${jahr} ${alsText(beschlossen)} aus, ihre Bücher nennen ${alsText(buch.betragCent)}. Was stimmt?`);
      const einbehalten = summe(ergebnisse.map(({ e }) => e.anmeldung.kapitalertragsteuerCent + e.anmeldung.solidaritaetszuschlagCent + e.anmeldung.kirchensteuerCent));
      if (buch !== null && buch.steuerCent !== null && buch.steuerCent !== einbehalten) fehlt(`Laut Ausschüttungsdatei behält ${firma.name} ${alsText(einbehalten)} Steuer ein, ihre Bücher nennen ${alsText(buch.steuerCent)}. Was stimmt?`);
      if (meine.length === 0) return;
      const teile = (feld: "kapitalertragsteuerCent" | "solidaritaetszuschlagCent" | "kirchensteuerCent"): Cent => summe(meine.map(({ g }) => g[feld]));
      const kirche = teile("kirchensteuerCent");
      s.zeile(person, "person", `Kapitalertragsteuer und Soli${kirche > 0 ? " und Kirchensteuer" : ""} auf die Ausschüttung von ${firma.name}`, teile("kapitalertragsteuerCent") + teile("solidaritaetszuschlagCent") + kirche, "ausschuettung", meine.map((m) => m.datei));
      s.hinweise.add(SPIELRAUM);
      // Unter „offen“ stehen dort nur Fragen zum Formular. Was den Betrag ändert, beginnt mit „Vorläufig“.
      for (const { e } of meine) s.merke(`Ausschüttung von ${firma.name}`, e.hinweise.filter((h) => h.startsWith("Vorläufig")));
    });
  }
}

/** Was die eigenen Firmen an die Holding ausgeschüttet haben, muss auch in der Holdingdatei stehen, und umgekehrt. Sonst ist ihre Steuer falsch. */
function pruefeDividenden(s: Sammler, holding: Akte, vorgaenge: ReturnType<typeof leseHolding>["vorgaenge"]): void {
  for (const firma of s.plan.sammlung.akten.filter((a) => a.art === "gesellschaft" && a !== holding)) {
    const dividenden = dividendenVon(vorgaenge, firma);
    const brutto = summe(dividenden.map((v) => v.betrag));
    const gebucht = summe(dividenden.map((v) => v.betrag - v.kapitalertragsteuer - v.solidaritaetszuschlag));
    const gezahlt = summe(einmalig(s.plan).filter((z) => z.art === "ausschuettung" && z.von === firma.name && z.an === holding.name).map((z) => z.betragCent));
    if (gezahlt !== gebucht) fehlt(`Ausschüttung von ${firma.name}: In den Akten stehen ${alsText(gezahlt)}, in der Holdingdatei kommen ${alsText(gebucht)} an. Was stimmt?`);
    let dateien: Dateiergebnis[] = [];
    try {
      dateien = ausschuettungsdateien(s, firma);
    } catch (f) {
      // Steht schon bei der Kapitalertragsteuer als offen da.
      if (!(f instanceof SteuernFehler)) throw f;
    }
    const anteil = s.plan.bild.beteiligungen.find((b) => b.von === holding.name && b.an === firma.name)?.anteil ?? 0;
    const laut = summe(dateien.flatMap(({ e }) => e.gesellschafter.filter((g) => gleich(g.name, holding.name)).map((g) => g.bruttoCent)));
    if (dateien.length > 0 && laut !== brutto) fehlt(`Laut Ausschüttungsdatei bekommt ${holding.name} von ${firma.name} ${alsText(laut)} vor Steuern, in der Holdingdatei stehen ${alsText(brutto)}. Was stimmt?`);
    const buch = gebuchteAusschuettungen(s, firma)?.betragCent ?? null;
    if (buch !== null && (buch < brutto || (anteil === 100 * EIN_PROZENT && buch !== brutto))) fehlt(`${firma.name} bucht ${alsText(buch)} Ausschüttung, in der Holdingdatei stehen ${alsText(brutto)}. Was stimmt?`);
    if (dateien.length > 0 && anteil > 0 && !dateien.some(({ e }) => e.gesellschafter.some((g) => gleich(g.name, holding.name)))) fehlt(`In der Ausschüttungsdatei von ${firma.name} steht kein Gesellschafter mit dem Namen ${holding.name}.`);
  }
}

const ALLE_FIRMENSTEUERN = "Körperschaftsteuer, Soli und Gewerbesteuer";

function firmensteuern(s: Sammler, akte: Akte, art: Firmenart): void {
  const befehl = art === "holding" ? "holding" : "gmbh";
  s.versuche(akte, "firmen", ALLE_FIRMENSTEUERN, befehl, () => {
    const nein = abschlussGehtNicht(s.plan, akte, art);
    if (nein !== null) fehlt(nein);
    let dateien: Datei[];
    let e: Pick<ReturnType<typeof berechneHolding>, "firma" | "koerperschaftsteuer" | "gewerbesteuer"> & { offen?: string[] };
    if (art === "holding") {
      const datei = s.eine(akte, HOLDING_FORMAT, "Die Holdingdatei");
      const angaben = leseHolding(s.text(datei));
      pruefeDividenden(s, akte, angaben.vorgaenge);
      dateien = [datei];
      e = berechneHolding(angaben);
    } else {
      const [buchungen, abschluss] = [s.eine(akte, BUCHUNGEN_FORMAT, "Die Buchungsdatei"), s.eine(akte, GMBH_FORMAT, "Die Abschlussdatei")];
      dateien = [buchungen, abschluss];
      e = berechneGmbh(leseBuchhaltung(s.text(buchungen)).buchhaltung, leseAbschlussangaben(s.text(abschluss)));
    }
    gleicherName(e.firma, akte);
    s.zeile(akte, "firmen", "Körperschaftsteuer", e.koerperschaftsteuer.koerperschaftsteuer, befehl, dateien);
    s.zeile(akte, "firmen", "Solidaritätszuschlag", e.koerperschaftsteuer.solidaritaetszuschlag, befehl, dateien);
    s.zeile(akte, "firmen", "Gewerbesteuer", e.gewerbesteuer.gewerbesteuer, befehl, dateien);
    s.merke(akte.name, e.offen ?? []);
  });
}

export function berechneSteuersumme(plan: Lageplan): Steuersumme {
  const s = new Sammler(plan);
  const { jahr, bild, person, sammlung: { akten, uebersicht } } = plan;
  const akteVon = (name: string): Akte[] => akten.filter((a) => a.name === name);
  const betriebe = bild.betriebe.flatMap((b) => akteVon(b.akte));
  if (uebersicht.heute <= `${jahr}-12-31`) s.vorlaeufig.add(`${jahr} ist noch nicht vorbei.`);

  gewerbesteuer(s, betriebe, einkommensteuer(s, betriebe));
  ohneRechnung(s);
  ausschuettungen(s);
  for (const f of bild.firmen) for (const akte of akteVon(f.akte)) firmensteuern(s, akte, f.art);
  pruefeGegenseiten(s);
  // Gegen die Angaben im Gesamtbild, auch für Betriebe und Firmen, die erst später begannen
  const eingeordnet = new Set([person.name, ...(person.gesamtbild?.betriebe ?? []).map((b) => b.akte), ...(person.gesamtbild?.firmen ?? []).map((f) => f.akte)]);
  for (const a of akten) if (!eingeordnet.has(a.name)) s.offen.push({ akte: a.name, gruppe: a.art === "gesellschaft" ? "firmen" : "person", steuer: "Alle Steuern", grund: "Diese Akte steht nicht im Gesamtbild." });
  const mitAnderen = bild.firmen.filter((f) => !gehoertAllein(plan, f.akte)).map((f) => f.akte);
  if (mitAnderen.length > 0) s.hinweise.add(`${mitAnderen.join(" und ")}: Die Steuer der Firma steht ganz da, auch wenn dir nach den Angaben nur ein Teil gehört.`);

  const teil = (gruppe?: Gruppe): Teilsumme => {
    const bisherCent = summe(s.zeilen.filter((z) => gruppe === undefined || z.gruppe === gruppe).map((z) => z.betragCent));
    return { bisherCent, summeCent: s.offen.some((o) => gruppe === undefined || o.gruppe === gruppe) ? null : bisherCent };
  };
  return { zeilen: s.zeilen, offen: s.offen, person: teil("person"), firmen: teil("firmen"), gesamt: teil(), vorlaeufig: [...s.vorlaeufig], hinweise: [...s.hinweise], erklaert: s.erklaert, nichtEnthalten: NICHT_IN_DER_SUMME, grenze: bild.firmen.length > 0 ? GRENZE : null };
}

/** Gehört die Firma der Person ganz, direkt oder über andere Firmen, die ihr ganz gehören? */
function gehoertAllein(plan: Lageplan, firma: string): boolean {
  const { person, bild: { beteiligungen } } = plan;
  const eigene = beteiligungen.filter((b) => b.an === firma && (b.von === person.name || gehoertAllein(plan, b.von)));
  return summe(eigene.map((b) => b.anteil)) === 100 * EIN_PROZENT;
}
