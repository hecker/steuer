import { abgeltungsteuer, koerperschaftsteuersatz } from "../aktienvergleich/aktienvergleich.ts";
import { spaetestesEnde } from "../beteiligungswechsel/beteiligungswechsel.ts";
import { type Tag, plusMonate, plusTage, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT, type Prozent } from "../holding/format.ts";
import { abgerundet, dividendensteuer, gewerbesteuer, hinzurechnungFinanzierung, verlustabzug } from "../holding/steuern.ts";
import { linearerSatz } from "../vermietung/anlagev.ts";
import { IMMOBILIEN_NICHT_UNTERSTUETZT, type Immobilienvergleichsdatei, KUERZUNG_FRAGEN, type Kuerzungsfrage, type Vermieterfirma } from "./format.ts";
import { leseImmobilienvergleich } from "./lesen.ts";

/** Das neueste Jahr im Wissen zur Anlage V. Die Sätze in § 7 Abs. 4 EStG hängen am Jahr der Fertigstellung, nicht am Steuerjahr. */
const AFA_STAND = 2026;

/** Ob Mieten und Verkauf frei von Gewerbesteuer bleiben: immer, nur vor dem Jahr des Verkaufs, oder nie */
export type Kuerzung = "immer" | "ohne-verkaufsjahr" | "keine";
export const KUERZUNGEN: readonly Kuerzung[] = ["immer", "ohne-verkaufsjahr", "keine"];

/** Was die Immobilie in einem Jahr bringt, unabhängig vom Weg */
interface Objektjahr { jahr: number; mieteCent: Cent; kostenCent: Cent; grundsteuerCent: Cent; abschreibungCent: Cent; wertEndeCent: Cent }
interface Kreditjahr { zinsenCent: Cent; tilgungCent: Cent; restschuldCent: Cent }

export interface Privatjahr { zinsenCent: Cent; tilgungCent: Cent; ueberschussCent: Cent; /** Minus: Die Steuer auf andere Einkünfte sinkt */ steuerCent: Cent; nachgelegtCent: Cent; guthabenCent: Cent }
export interface Firmenjahr {
  zinsenCent: Cent; tilgungCent: Cent; firmenkostenCent: Cent;
  /** Gewinn für die Körperschaftsteuer vor Abzug alter Verluste, im letzten Jahr mit Verkauf */
  einkommenCent: Cent;
  koerperschaftsteuerCent: Cent; solidaritaetszuschlagCent: Cent; gewerbesteuerCent: Cent; nachgelegtCent: Cent; guthabenCent: Cent;
}
export interface Vergleichsjahr extends Objektjahr { koerperschaftsteuersatz: number; privat: Privatjahr; holding: Firmenjahr; eigeneGmbh: Firmenjahr }

export interface Immobilienprivatweg {
  eingezahltCent: Cent; steuernLaufendCent: Cent; verkaufsgewinnCent: Cent; verkaufSteuerpflichtig: boolean;
  /** Erster Tag, an dem ein Verkaufsvertrag sicher außerhalb der zehn Jahre liegt */
  steuerfreiAb: Tag;
  steuerVerkaufCent: Cent; amEndePrivatCent: Cent; plusCent: Cent;
}
export interface Immobilienfirmenweg {
  eingezahltCent: Cent; kuerzung: Kuerzung; kuerzungGruende: string[];
  /** Kosten aller Firmen auf diesem Weg */
  firmenkostenCent: Cent; verkaufsgewinnCent: Cent;
  /** Steuern der Firma, der die Immobilie gehört, ohne das Jahr des Verkaufs */
  steuernLaufendCent: Cent; steuernVerkaufsjahrCent: Cent;
  /** Nur bei der eigenen GmbH: Steuer der Holding auf die Ausschüttung der GmbH */
  steuerHoldingCent: Cent;
  bleibtInFirmaCent: Cent; ausschuettungCent: Cent; steuerAusschuettungCent: Cent; amEndePrivatCent: Cent; plusCent: Cent;
  /** Dasselbe Ergebnis je Fall bei der Gewerbesteuer */
  jeKuerzung: Record<Kuerzung, { gewerbesteuerCent: Cent; bleibtInFirmaCent: Cent; amEndePrivatCent: Cent }>;
}
export interface Uebertragung { fall: string; grunderwerbsteuerCent: Cent | null; grundlage: string }
export interface Eigennutzung {
  angemesseneMieteCent: Cent; gezahlteMieteCent: Cent; verdeckteAusschuettungCent: Cent; koerperschaftsteuerCent: Cent; solidaritaetszuschlagCent: Cent;
  /** null: offen, weil die erweiterte Kürzung im Spiel ist */
  gewerbesteuerCent: Cent | null;
  steuerPrivatCent: Cent;
}
export interface Immobilienvergleich {
  art: "immobilienvergleich"; name: string; von: number; bis: number;
  kauf: { kaufpreisCent: Cent; nebenkostenCent: Cent; grunderwerbsteuerCent: Cent; anschaffungskostenCent: Cent; gebaeudeCent: Cent; abschreibungssatz: number; kreditCent: Cent; eigenesGeldCent: Cent };
  verkauf: { preisCent: Cent; kostenCent: Cent; buchwertCent: Cent };
  privat: Immobilienprivatweg; holding: Immobilienfirmenweg; eigeneGmbh: Immobilienfirmenweg;
  verlauf: Vergleichsjahr[]; uebertragungen: Uebertragung[]; eigennutzung: Eigennutzung | null;
  kuerzungBedingungen: string[]; annahmen: string[]; hinweise: string[]; geplant: string[]; offen: string[]; nichtUnterstuetzt: readonly string[]; quellen: Quelle[];
}

const vomSatz = (betrag: Cent, satz: number): Cent => anteil(betrag, satz, 100 * EIN_PROZENT);
const wachse = (betrag: Cent, satz: number): Cent => vomSatz(betrag, 100 * EIN_PROZENT + satz);
const satzText = (satz: Prozent): string => `${String(satz / EIN_PROZENT).replace(".", ",")} %`;

function kreditplan(betrag: Cent, zins: Prozent, tilgung: Prozent, jahre: number): Kreditjahr[] {
  const rate = vomSatz(betrag, zins + tilgung);
  let rest = betrag;
  return Array.from({ length: jahre }, () => {
    const zinsen = vomSatz(rest, zins);
    const getilgt = Math.min(Math.max(rate - zinsen, 0), rest);
    rest -= getilgt;
    return { zinsenCent: zinsen, tilgungCent: getilgt, restschuldCent: rest };
  });
}

/** Geld auf dem Konto eines Weges. Fehlt etwas, legt der Mensch es aus eigenem Geld nach. */
class Konto {
  stand = 0;
  eingezahlt: Cent;
  constructor(anfangs: Cent) { this.eingezahlt = anfangs; }
  buche(zufluss: Cent): Cent {
    const neu = this.stand + zufluss;
    const nachgelegt = Math.max(-neu, 0);
    this.stand = neu + nachgelegt;
    this.eingezahlt += nachgelegt;
    return nachgelegt;
  }
}

interface Grundlage { d: Immobilienvergleichsdatei; w: Wissen; saetze: Wissen; objekt: Objektjahr[]; eigenesGeld: Cent; buchwert: Cent; preis: Cent; verkaufskosten: Cent; firmenkosten: (ersteJahreskosten: Cent) => Cent[] }

/** Einkommensteuer mit dem eigenen Satz und Solidaritätszuschlag. Ein Minus ist eine Ersparnis bei anderen Einkünften. */
function persoenlicheSteuer(betrag: Cent, satz: Prozent, g: Grundlage): Cent {
  const steuer = vomSatz(Math.abs(betrag), satz);
  const gesamt = steuer + (g.d.privat.solidaritaetszuschlag ? abgerundet(steuer, g.saetze.wert("soli"), 1) : 0);
  return betrag < 0 && gesamt > 0 ? -gesamt : gesamt;
}

function rechnePrivat(g: Grundlage): { weg: Immobilienprivatweg; jahre: Privatjahr[] } {
  const { d, w, objekt } = g;
  const kredit = kreditplan(d.kredit.betrag, d.kredit.zinssatzPrivat, d.kredit.tilgung, d.jahre);
  const konto = new Konto(g.eigenesGeld);
  const fristende = plusMonate(d.kauf.vertrag, 12 * w.wert("haltefristJahre"));
  const sicher = spaetestesEnde(fristende);
  if (d.verkauf.vertrag > fristende && d.verkauf.vertrag <= sicher) {
    throw new SteuernFehler(`Die zehn Jahre seit dem Kaufvertrag enden am ${tagAlsText(fristende)}, an einem Wochenende oder Feiertag, vielleicht nur in manchen Bundesländern. Ob sich das Ende verschiebt (§ 108 Abs. 3 AO), ist hier nicht eindeutig. Sicher ist ein Verkaufsvertrag ab dem ${tagAlsText(plusTage(sicher, 1))}.`);
  }
  const steuerpflichtig = d.verkauf.vertrag <= fristende;
  const gewinn = summe([g.preis, -g.verkaufskosten, -g.buchwert]);
  // Ein Verlust mindert nur andere private Verkäufe (§ 23 Abs. 3 Satz 7 EStG). Die Freigrenze gilt für „weniger als“ 1.000 €.
  const steuerVerkauf = steuerpflichtig && gewinn >= w.wert("freigrenzeVerkauf") ? persoenlicheSteuer(gewinn, d.privat.steuersatzVerkauf, g) : 0;
  const jahre = objekt.map((o, i): Privatjahr => {
    const k = kredit[i]!;
    const ueberschuss = summe([o.mieteCent, -o.kostenCent, -k.zinsenCent, -o.abschreibungCent]);
    if (ueberschuss < 0 && !d.privat.verlusteVerrechenbar) {
      throw new SteuernFehler(`Privat entsteht ${o.jahr} ein Verlust aus der Vermietung von ${alsText(-ueberschuss)}. „verlusteVerrechenbar“ ist false. Wie ein Verlust in andere Jahre wandert, rechnet das Programm hier nicht.`);
    }
    const steuer = persoenlicheSteuer(ueberschuss, d.privat.steuersatz, g);
    const letztes = i === objekt.length - 1;
    const verkauf = letztes ? summe([g.preis, -g.verkaufskosten, -k.restschuldCent, -steuerVerkauf]) : 0;
    const nachgelegt = konto.buche(summe([o.mieteCent, -o.kostenCent, -k.zinsenCent, -k.tilgungCent, -steuer, verkauf]));
    return { zinsenCent: k.zinsenCent, tilgungCent: k.tilgungCent, ueberschussCent: ueberschuss, steuerCent: steuer, nachgelegtCent: nachgelegt, guthabenCent: konto.stand };
  });
  return {
    jahre,
    weg: {
      eingezahltCent: konto.eingezahlt, steuernLaufendCent: summe(jahre.map((j) => j.steuerCent)), verkaufsgewinnCent: gewinn, verkaufSteuerpflichtig: steuerpflichtig, steuerfreiAb: plusTage(sicher, 1),
      steuerVerkaufCent: steuerVerkauf, amEndePrivatCent: konto.stand, plusCent: konto.stand - konto.eingezahlt,
    },
  };
}

function mitVerlusten(steuer: "koerperschaftsteuer" | "gewerbesteuer", gewinn: Cent, vortrag: Cent, jahr: number, g: Grundlage): { rest: Cent; zuVersteuern: Cent } {
  const sockel = g.saetze.wert("verlustSockel");
  if (gewinn > sockel && vortrag > sockel) {
    throw new SteuernFehler(`Firma ${jahr}: Gewinn und alte Verluste liegen beide über 1 Million €. Der begrenzte Verlustabzug wird hier nicht unterstützt.`);
  }
  // Ohne diesen Fall ist der Abzug immer voll, egal welcher Satz über dem Sockel gilt.
  const { abzug, rest } = verlustabzug(steuer, gewinn, vortrag, g.d.startjahr);
  return { rest, zuVersteuern: Math.max(gewinn, 0) - abzug };
}

function firmensteuer(zuVersteuern: Cent, jahr: number, saetze: Wissen): { kst: Cent; soli: Cent } {
  const kst = abgerundet(zuVersteuern, koerperschaftsteuersatz(jahr, saetze), saetze.wert("rundungKoerperschaftsteuer"));
  return { kst, soli: abgerundet(kst, saetze.wert("soli"), 1) };
}

/** Die Firma, der die Immobilie gehört, bis nach dem Verkauf */
function rechneVermieter(g: Grundlage, firma: Vermieterfirma, kuerzung: Kuerzung): { jahre: Firmenjahr[]; konto: Konto } {
  const { d, objekt } = g;
  const kredit = kreditplan(d.kredit.betrag, d.kredit.zinssatzFirma, d.kredit.tilgung, d.jahre);
  const firmenkosten = g.firmenkosten(firma.laufendeKosten);
  const konto = new Konto(g.eigenesGeld + firma.gruendungskosten);
  let vortrag = 0;
  let vortragGewerbe = 0;
  const jahre = objekt.map((o, i): Firmenjahr => {
    const k = kredit[i]!;
    const letztes = i === objekt.length - 1;
    const verkaufsgewinn = letztes ? summe([g.preis, -g.verkaufskosten, -g.buchwert]) : 0;
    const einkommen = summe([o.mieteCent, -o.kostenCent, -firmenkosten[i]!, -k.zinsenCent, -o.abschreibungCent, verkaufsgewinn]);
    const verrechnet = mitVerlusten("koerperschaftsteuer", einkommen, vortrag, o.jahr, g);
    vortrag = verrechnet.rest;
    const { kst, soli } = firmensteuer(verrechnet.zuVersteuern, o.jahr, g.saetze);

    // Gewinn, ein Viertel der Zinsen über dem Freibetrag, minus Grundsteuer (§ 9 Nr. 1 Satz 1 GewStG).
    const gewerbeertrag = summe([einkommen, hinzurechnungFinanzierung(k.zinsenCent, d.startjahr), -o.grundsteuerCent]);
    let gewst = 0;
    // Die erweiterte Kürzung gibt es nur auf Antrag. In einem Verlustjahr bringt sie nichts, der Verlust bleibt dann für später.
    if (gewerbeertrag <= 0 || kuerzung === "keine" || (letztes && kuerzung === "ohne-verkaufsjahr")) {
      const gewerbe = mitVerlusten("gewerbesteuer", gewerbeertrag, vortragGewerbe, o.jahr, g);
      vortragGewerbe = gewerbe.rest;
      gewst = gewerbesteuer(gewerbe.zuVersteuern, firma.hebesatz, d.startjahr).gewerbesteuer;
    }
    const verkauf = letztes ? summe([g.preis, -g.verkaufskosten, -k.restschuldCent]) : 0;
    const nachgelegt = konto.buche(summe([o.mieteCent, -o.kostenCent, -firmenkosten[i]!, -k.zinsenCent, -k.tilgungCent, -kst, -soli, -gewst, verkauf]));
    return {
      zinsenCent: k.zinsenCent, tilgungCent: k.tilgungCent, firmenkostenCent: firmenkosten[i]!, einkommenCent: einkommen, koerperschaftsteuerCent: kst, solidaritaetszuschlagCent: soli, gewerbesteuerCent: gewst,
      nachgelegtCent: nachgelegt, guthabenCent: konto.stand,
    };
  });
  return { jahre, konto };
}

interface Lauf { jahre: Firmenjahr[]; weg: Omit<Immobilienfirmenweg, "jeKuerzung" | "kuerzungGruende" | "kuerzung"> }

function rechneFirma(g: Grundlage, firma: Vermieterfirma, kuerzung: Kuerzung, darueber: Immobilienvergleichsdatei["eigeneGmbh"]["holding"] | null): Lauf {
  const { d, saetze } = g;
  const { jahre, konto } = rechneVermieter(g, firma, kuerzung);
  let eingezahlt = konto.eingezahlt;
  let bleibt = konto.stand;
  let steuerHolding = 0;
  let firmenkosten = firma.gruendungskosten + summe(jahre.map((j) => j.firmenkostenCent));
  if (darueber) {
    const kosten = g.firmenkosten(darueber.laufendeKosten);
    const jahr = d.startjahr + d.jahre;
    // Nur der Gewinn der GmbH ist eine Dividende. Eingezahltes Geld kommt ohne Steuer zurück (§ 27 KStG).
    const dividende = Math.max(konto.stand - konto.eingezahlt, 0);
    const pflichtig = dividendensteuer(dividende, true, 100 * EIN_PROZENT, d.startjahr).nichtAbziehbar;
    const alteKosten = summe(kosten);
    const { kst, soli } = firmensteuer(mitVerlusten("koerperschaftsteuer", pflichtig, alteKosten, jahr, g).zuVersteuern, jahr, saetze);
    const gewst = gewerbesteuer(mitVerlusten("gewerbesteuer", pflichtig, alteKosten, jahr, g).zuVersteuern, d.holding.hebesatz, d.startjahr).gewerbesteuer;
    steuerHolding = kst + soli + gewst;
    bleibt -= steuerHolding;
    eingezahlt += darueber.gruendungskosten + alteKosten;
    firmenkosten += darueber.gruendungskosten + alteKosten;
  }
  // Erst der Gewinn, dann die Einlagen (§ 27 Abs. 1 Satz 3 KStG).
  const ausschuettung = Math.max(bleibt - eingezahlt, 0);
  const steuerAusschuettung = abgeltungsteuer(ausschuettung, d.privat.freierPauschbetrag, saetze);
  const steuern = jahre.map((j) => j.koerperschaftsteuerCent + j.solidaritaetszuschlagCent + j.gewerbesteuerCent);
  return {
    jahre,
    weg: {
      eingezahltCent: eingezahlt, firmenkostenCent: firmenkosten, verkaufsgewinnCent: summe([g.preis, -g.verkaufskosten, -g.buchwert]),
      steuernLaufendCent: summe(steuern.slice(0, -1)), steuernVerkaufsjahrCent: steuern.at(-1)!, steuerHoldingCent: steuerHolding, bleibtInFirmaCent: bleibt,
      ausschuettungCent: ausschuettung, steuerAusschuettungCent: steuerAusschuettung, amEndePrivatCent: bleibt - steuerAusschuettung, plusCent: bleibt - steuerAusschuettung - eingezahlt,
    },
  };
}

function firmenweg(g: Grundlage, firma: Vermieterfirma, darueber: Immobilienvergleichsdatei["eigeneGmbh"]["holding"] | null): { weg: Immobilienfirmenweg; jahre: Firmenjahr[] } {
  const gruende = (Object.keys(KUERZUNG_FRAGEN) as Kuerzungsfrage[]).filter((f) => firma.kuerzung[f]).map((f) => KUERZUNG_FRAGEN[f]);
  const kuerzung: Kuerzung = gruende.length > 0 ? "keine" : g.d.verkauf.uebergangZumJahresende ? "immer" : "ohne-verkaufsjahr";
  const laeufe = Object.fromEntries(KUERZUNGEN.map((k) => [k, rechneFirma(g, firma, k, darueber)])) as Record<Kuerzung, Lauf>;
  const jeKuerzung = Object.fromEntries(KUERZUNGEN.map((k) => {
    const { jahre, weg } = laeufe[k];
    return [k, { gewerbesteuerCent: summe(jahre.map((j) => j.gewerbesteuerCent)), bleibtInFirmaCent: weg.bleibtInFirmaCent, amEndePrivatCent: weg.amEndePrivatCent }];
  })) as Immobilienfirmenweg["jeKuerzung"];
  return { jahre: laeufe[kuerzung].jahre, weg: { ...laeufe[kuerzung].weg, kuerzung, kuerzungGruende: gruende, jeKuerzung } };
}

function rechneEigennutzung(e: NonNullable<Immobilienvergleichsdatei["eigennutzung"]>, weg: Immobilienfirmenweg, g: Grundlage): Eigennutzung {
  const verdeckt = Math.max(e.angemesseneMiete - e.gezahlteMiete, 0);
  const { kst, soli } = firmensteuer(verdeckt, g.d.startjahr, g.saetze);
  return {
    angemesseneMieteCent: e.angemesseneMiete, gezahlteMieteCent: e.gezahlteMiete, verdeckteAusschuettungCent: verdeckt, koerperschaftsteuerCent: kst, solidaritaetszuschlagCent: soli,
    gewerbesteuerCent: weg.kuerzung === "keine" ? gewerbesteuer(verdeckt, g.d.holding.hebesatz, g.d.startjahr).gewerbesteuer : null,
    steuerPrivatCent: abgeltungsteuer(verdeckt, 0, g.saetze),
  };
}

export function berechneImmobilienvergleich(inhalt: string): Immobilienvergleich {
  const d = leseImmobilienvergleich(inhalt);
  const w = ladeWissen("immobilienvergleich", d.startjahr);
  const saetze = ladeWissen("aktienvergleich", d.startjahr);
  const { kauf } = d;
  const bis = d.startjahr + d.jahre - 1;
  const grunderwerbsteuer = (betrag: Cent): Cent => abgerundet(betrag, kauf.grunderwerbsteuersatz / EIN_PROZENT, w.wert("rundungGrunderwerbsteuer"));

  const steuerKauf = grunderwerbsteuer(kauf.kaufpreis);
  const anschaffungskosten = summe([kauf.kaufpreis, kauf.nebenkosten, steuerKauf]);
  const gebaeude = vomSatz(anschaffungskosten, kauf.gebaeudeanteil);
  const afaSatz = linearerSatz(ladeWissen("vermietung", AFA_STAND), kauf.fertigstellungsjahr);
  const eigenesGeld = anschaffungskosten - d.kredit.betrag;
  if (eigenesGeld < 0) throw new SteuernFehler(`Der Kredit ist um ${alsText(-eigenesGeld)} höher als Kaufpreis und Nebenkosten zusammen. Zinsen für mehr Geld als den Kauf sind nicht voll abziehbar, das rechnet das Programm nicht.`);

  const objekt: Objektjahr[] = [];
  let rest = gebaeude;
  let [miete, kosten, grundsteuer, wert] = [d.miete.imErstenJahr, d.kosten.imErstenJahr, d.kosten.davonGrundsteuer, kauf.kaufpreis];
  for (let i = 0; i < d.jahre; i++) {
    if (i > 0) [miete, kosten, grundsteuer] = [wachse(miete, d.miete.entwicklung), wachse(kosten, d.kosten.entwicklung), wachse(grundsteuer, d.kosten.entwicklung)];
    const afa = Math.min(anteil(gebaeude, Math.round(afaSatz * 10), 1000), rest);
    rest -= afa;
    wert = wachse(wert, d.verkauf.wertentwicklung);
    objekt.push({ jahr: d.startjahr + i, mieteCent: miete, kostenCent: kosten, grundsteuerCent: grundsteuer, abschreibungCent: afa, wertEndeCent: wert });
  }
  const g: Grundlage = {
    d, w, saetze, objekt, eigenesGeld, buchwert: anschaffungskosten - gebaeude + rest, preis: wert, verkaufskosten: vomSatz(wert, d.verkauf.kosten),
    firmenkosten: (erste) => {
      let k = erste;
      return objekt.map((_, i) => (i === 0 ? k : (k = wachse(k, d.kosten.entwicklung))));
    },
  };

  const privat = rechnePrivat(g);
  const holding = firmenweg(g, d.holding, null);
  const gmbh = firmenweg(g, d.eigeneGmbh, d.eigeneGmbh.holding);
  const grenze = w.wert("anteilsgrenze");
  const wertText = d.grundbesitzwert === null ? "amtlicher Wert der Immobilie (Grundbesitzwert), nicht angegeben" : `amtlicher Wert der Immobilie von ${alsText(d.grundbesitzwert)}`;
  const aufWert = d.grundbesitzwert === null ? null : grunderwerbsteuer(d.grundbesitzwert);
  const auszuschuetten = [["Holding", holding.weg], ["eigene GmbH", gmbh.weg]] as const;

  return {
    art: "immobilienvergleich", name: d.name, von: d.startjahr, bis,
    kauf: { kaufpreisCent: kauf.kaufpreis, nebenkostenCent: kauf.nebenkosten, grunderwerbsteuerCent: steuerKauf, anschaffungskostenCent: anschaffungskosten, gebaeudeCent: gebaeude, abschreibungssatz: afaSatz, kreditCent: d.kredit.betrag, eigenesGeldCent: eigenesGeld },
    verkauf: { preisCent: wert, kostenCent: g.verkaufskosten, buchwertCent: g.buchwert },
    privat: privat.weg, holding: holding.weg, eigeneGmbh: gmbh.weg,
    verlauf: objekt.map((o, i) => ({ ...o, koerperschaftsteuersatz: koerperschaftsteuersatz(o.jahr, saetze), privat: privat.jahre[i]!, holding: holding.jahre[i]!, eigeneGmbh: gmbh.jahre[i]! })),
    uebertragungen: [
      { fall: `Verkauf zwischen dir und deiner Firma, in beide Richtungen, Ende ${bis}`, grunderwerbsteuerCent: grunderwerbsteuer(wert), grundlage: `Kaufpreis wie der angenommene Wert von ${alsText(wert)}` },
      { fall: "Einbringung in die Firma gegen Anteile", grunderwerbsteuerCent: aufWert, grundlage: wertText },
      { fall: `Mindestens ${grenze} % der GmbH-Anteile gehen auf andere über, auf einmal an einen oder zusammen innerhalb von ${w.wert("anteilsjahre")} Jahren`, grunderwerbsteuerCent: aufWert, grundlage: wertText },
      { fall: "Immobilie privat verschenken oder vererben, ohne Gegenleistung, oder an Ehepartner, Kinder, Enkel oder Eltern verkaufen", grunderwerbsteuerCent: 0, grundlage: "frei nach § 3 Nr. 2, 4 und 6 GrEStG" },
    ],
    eigennutzung: d.eigennutzung ? rechneEigennutzung(d.eigennutzung, holding.weg, g) : null,
    kuerzungBedingungen: [
      "Die Firma verwaltet das ganze Jahr nur eigene Immobilien und eigenes Kapital. Schon wenig andere Arbeit schadet für das ganze Jahr, z. B. bezahlte Leistungen für Tochterfirmen.",
      "Kein Teil der Immobilie dient dem Betrieb eines Gesellschafters.",
      `Einnahmen von Mietern für andere Leistungen liegen höchstens bei ${w.wert("kuerzungMieterleistungen")} % der Miete, Einnahmen aus Solarstrom und Ladestationen höchstens bei ${w.wert("kuerzungStrom")} %.`,
      "Die Firma kauft und verkauft nicht so viele Immobilien, dass es ein gewerblicher Handel wird.",
      "Die letzte Immobilie bleibt das ganze Jahr in der Firma. Geht sie vor dem Ende des 31. Dezember über, ist die Kürzung für das Verkaufsjahr weg, auch für den Verkaufsgewinn.",
      "Die Firma stellt jedes Jahr den Antrag in der Gewerbesteuererklärung.",
    ],
    annahmen: [
      `Die Immobilie geht am 01.01.${d.startjahr} über und wird Ende ${bis} verkauft und bezahlt. Sie ist die ganze Zeit vermietet und die einzige Immobilie der Firma.`,
      "Miete, Kosten und Wert ändern sich jedes Jahr gleich, wie in der Datei angegeben. Auch die Kosten der Firmen steigen so wie die Kosten der Immobilie.",
      "Die Rate des Kredits bleibt gleich, Zinsen und Tilgung zählen einmal am Jahresende. Nach dem Verkauf wird der Rest zurückgezahlt.",
      "Reicht das Geld nicht, legst du es nach. Was übrig bleibt, liegt ohne Zinsen auf dem Konto. Eingezahltes Geld ist deshalb auf den Wegen verschieden hoch, „Plus“ zieht es ab.",
      "Privat wirkt jeder Euro mit deinem angegebenen Steuersatz. Ein Verlust aus der Vermietung spart sofort Steuern auf andere Einkünfte.",
      "Jede Firma ist für sich gerechnet. Andere Gewinne oder Verluste der Holding fehlen.",
      "Gründungskosten mindern das Geld, aber keine Steuer. Laufende Kosten der Firmen sind voll abziehbar.",
      `„Am Ende privat“ heißt: Im Jahr nach dem Verkauf wird alles ausgezahlt, zuerst der Gewinn, dann die Einlagen. Einlagen sind nur steuerfrei, wenn das Finanzamt sie im Einlagekonto festgestellt hat. Für Stammkapital ist eine Herabsetzung oder Auflösung nötig, ihre Kosten fehlen hier.`,
      ...(privat.weg.verkaufSteuerpflichtig ? ["Im Jahr des privaten Verkaufs gibt es keine anderen privaten Verkäufe mit Gewinn oder Verlust."] : []),
    ],
    hinweise: [
      "Das ist eine Rechnung mit deinen Annahmen, keine Empfehlung und keine Prognose. Andere Annahmen können die Reihenfolge umdrehen.",
      `Alle Sätze sind geltendes Recht mit Stand 01.01.2027, auch für spätere Jahre. Die Körperschaftsteuer sinkt danach von 15 % (2027) in Schritten auf 10 % (ab 2032).`,
      privat.weg.verkaufSteuerpflichtig
        ? `Privat ist der Verkauf steuerpflichtig, weil zwischen Kaufvertrag und Verkaufsvertrag nicht mehr als zehn Jahre liegen. Sicher frei ist ein Verkaufsvertrag ab dem ${tagAlsText(privat.weg.steuerfreiAb)}. Zum Gewinn zählt auch die Abschreibung, die du vorher abgezogen hast.`
        : "Privat ist der Verkauf nach geltendem Recht steuerfrei, weil zwischen Kaufvertrag und Verkaufsvertrag mehr als zehn Jahre liegen. Ein Vertrag mit Bedingung oder fehlender Genehmigung zählt meist trotzdem ab der Unterschrift beim Notar.",
      "In der Firma gibt es keine zehn Jahre. Der Gewinn aus dem Verkauf ist immer zu versteuern.",
      ...(privat.weg.verkaufSteuerpflichtig && privat.weg.verkaufsgewinnCent < 0 ? ["Privat bleibt ein Verlust aus dem Verkauf. Er mindert nur Gewinne aus anderen privaten Verkäufen und ist hier nicht bewertet."] : []),
      ...auszuschuetten.flatMap(([name, weg]) => [
        ...(weg.kuerzungGruende.length > 0 ? [`${name}: Keine erweiterte Kürzung, die Firma zahlt auf Miete und Verkauf Gewerbesteuer. Grund: ${weg.kuerzungGruende.join("; ")}.`] : []),
        ...(weg.kuerzung === "ohne-verkaufsjahr" ? [`${name}: Im Jahr des Verkaufs fällt Gewerbesteuer an, weil die letzte Immobilie nicht erst mit dem Ende des 31. Dezember übergeht.`] : []),
      ]),
      "Kauft eine Firma, die es schon gibt, ihre erste Immobilie mitten im Jahr, kann die erweiterte Kürzung im ersten Jahr fehlen. Die Bedingungen müssen das ganze Jahr erfüllt sein.",
      ...(d.privat.solidaritaetszuschlag ? ["Den Solidaritätszuschlag rechnet das Programm privat mit vollen 5,5 %. Knapp über der Freigrenze kann jeder weitere Euro stärker belastet sein."] : ["Privat ist kein Solidaritätszuschlag auf Miete und Verkauf gerechnet, wie angegeben. Ein hoher Gewinn aus einem Verkauf innerhalb von zehn Jahren kann ihn auslösen."]),
      `Die Grunderwerbsteuer beim Kauf ist auf allen Wegen gleich: ${satzText(kauf.grunderwerbsteuersatz)}. Den Satz bestimmt das Bundesland. Im Bundesgesetz stehen ${String(w.wert("grunderwerbsteuerBund")).replace(".", ",")} %, sie gelten nur ohne eigenen Satz des Landes.`,
      "Wechselt die Immobilie später zwischen dir und deiner Firma, fällt meist noch einmal Grunderwerbsteuer an. Von privat in die Firma kann innerhalb von zehn Jahren auch der Wertzuwachs steuerpflichtig werden.",
      "Nutzt du eine Wohnung deiner Firma selbst, muss die Miete ihre Kosten, eine Verzinsung und einen Gewinn decken, auch wenn das mehr ist als die ortsübliche Miete. Was fehlt, gilt als verdeckte Gewinnausschüttung. Privat gekauft und selbst bewohnt gibt es keine Mieteinnahmen und keinen Abzug der Kosten, und ein Verkauf ist oft schon vor zehn Jahren frei.",
    ],
    geplant: [
      "Einkommensteuerreformgesetz 2027: Der Entwurf der Bundesregierung sieht 45 % ab 250.000 € und 47 % ab 280.000 € Einkommen vor, schon ab 2027. Am 01.01.2027 war er nicht beschlossen. Nicht eingerechnet.",
      "Gesetz zur Weiterentwicklung der Grunderwerbsteuer: Ein Entwurf des Bundesfinanzministeriums vom 23.11.2026 will ab 01.07.2027 mehr Fälle mit Anteilen besteuern und Umbauten in Konzernen breiter befreien. Nicht beschlossen, nicht eingerechnet.",
    ],
    offen: Object.values(w.datei.werte).filter((x) => x.status === "offen").map((x) => x.text),
    nichtUnterstuetzt: IMMOBILIEN_NICHT_UNTERSTUETZT,
    quellen: [...new Map([w, saetze].flatMap((x) => Object.values(x.datei.quellen)).map((q) => [q.url, q])).values()],
  };
}
