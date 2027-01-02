/** Dasselbe Projekt auf vier Wegen, Jahr für Jahr. Alles ist der Unterschied zu einem Leben ohne das Projekt. */
import { type Cent, anteil, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT, type Prozent } from "../holding/format.ts";
import { dividendeSteuerfrei, dividendensteuer, vomHundert } from "../holding/steuern.ts";
import { type Firmenstand, NEU, firmenjahr, schuetteAus } from "./firma.ts";
import type { NeueFirma, Projektvergleichsdatei, VorhandeneGmbh } from "./format.ts";
import { NICHTS, Person, gewerbesteuerPerson } from "./person.ts";

export const PROJEKTWEGE = {
  einzelunternehmen: "Selbstständig",
  "eigene-firma": "Eigene Firma",
  tochter: "Firma unter der Holding",
  "vorhandene-gmbh": "Vorhandene GmbH",
} as const;
export type Projektwegname = keyof typeof PROJEKTWEGE;

/** Projekt und Verkauf = Kosten + alle Steuern + Teil der anderen + privat + was in Firma und Holding dazukommt */
export interface Projektzahlen {
  /** Ergebnis des Projekts und Verkaufspreis */
  projektCent: Cent;
  kostenCent: Cent;
  /** Gewerbesteuer, Körperschaftsteuer und Soli von Betrieb, Firma und Holding */
  betriebssteuernCent: Cent;
  /** Einkommensteuer und Soli, die dazukommen. Negativ: gespart */
  privateSteuerCent: Cent;
  andereCent: Cent;
  privatCent: Cent;
  inFirmaCent: Cent;
  inHoldingCent: Cent;
}
export type Projektjahr = Projektzahlen & { jahr: number };

export interface Projektlauf {
  jahre: Projektjahr[];
  summe: Projektzahlen;
  /** Verluste, die am Ende noch für spätere Gewinne da sind */
  verlustEinkommenCent: Cent;
  verlustGewerbesteuerCent: Cent;
  /** Verlust einer neuen Firma über das Stammkapital hinaus. Dafür braucht sie eigenes Geld. */
  zuschussCent: Cent;
  /** Nur vorhandene GmbH: Verlustvorträge am Ende, wenn sie das Projekt nicht macht */
  ohneProjekt: { verlustEinkommenCent: Cent; verlustGewerbesteuerCent: Cent } | null;
}

/** `allesPrivat`: Am Ende des letzten Jahres kommt alles, was noch in Firma und Holding liegt, bei der Person an. */
export interface Laufart { allesPrivat: boolean }

const GANZ = 100 * EIN_PROZENT;
const LEER: Projektzahlen = { projektCent: 0, kostenCent: 0, betriebssteuernCent: 0, privateSteuerCent: 0, andereCent: 0, privatCent: 0, inFirmaCent: 0, inHoldingCent: 0 };
const FELDER = Object.keys(LEER) as (keyof Projektzahlen)[];
/** Jahre tragen Veränderungen, auch bei dem, was in Firma und Holding liegt. */
const addiere = (jahre: readonly Projektjahr[]): Projektzahlen => Object.fromEntries(FELDER.map((f) => [f, summe(jahre.map((j) => j[f]))])) as unknown as Projektzahlen;

function alsEinzelunternehmen(d: Projektvergleichsdatei, person: Person): Projektlauf {
  let verlustvortrag = 0;
  let gewerbeverlust = 0;
  const { hebesatz, gewinne } = d.projekt;
  const jahre = gewinne.map((g, i): Projektjahr => {
    const jahr = d.startjahr + i;
    const verkauf = i === gewinne.length - 1 ? d.projekt.verkaufspreis ?? 0 : 0;
    const betrieb = g - d.einzelunternehmen.laufendeKosten;
    // Der Verkauf des ganzen Betriebs gehört bei einer Person nicht zum Gewerbeertrag (R 7.1 Abs. 3 GewStR).
    const gewerbe = hebesatz === null ? { messbetrag: 0, gewerbesteuer: 0, vortrag: 0 } : gewerbesteuerPerson(betrieb, gewerbeverlust, hebesatz, d.startjahr);
    const s = person.mehrsteuer({ ...NICHTS, betrieb, betriebsverkauf: verkauf, verlustvortrag, gewerbe }, jahr);
    gewerbeverlust = gewerbe.vortrag;
    verlustvortrag = s.verlustvortrag;
    return {
      ...LEER, jahr, projektCent: g + verkauf, kostenCent: d.einzelunternehmen.laufendeKosten, betriebssteuernCent: gewerbe.gewerbesteuer, privateSteuerCent: s.steuerCent,
      privatCent: betrieb + verkauf - gewerbe.gewerbesteuer - s.steuerCent,
    };
  });
  return { jahre, summe: addiere(jahre), verlustEinkommenCent: verlustvortrag, verlustGewerbesteuerCent: gewerbeverlust, zuschussCent: 0, ohneProjekt: null };
}

interface Holdingjahr { steuerCent: Cent; anPerson: Cent; stand: Firmenstand }

/** Die Holding bekommt eine Ausschüttung und gibt weiter, was nach Kosten und Steuern davon bleibt. */
function holdingjahr(d: Projektvergleichsdatei, vorher: Firmenstand, x: { jahr: number; ausschuettung: Cent; anteil: Prozent; kosten: Cent; verkaufsgewinn: Cent; alles: boolean }): Holdingjahr {
  const h = d.holding!;
  const s = dividendensteuer(x.ausschuettung, dividendeSteuerfrei(x.anteil, [], d.startjahr), x.anteil, d.startjahr);
  const einkommen = x.ausschuettung - s.steuerfrei + s.nichtAbziehbar - x.kosten;
  const ohneVerkauf = firmenjahr(h, vorher, x.ausschuettung - x.kosten, x.jahr, d.startjahr, einkommen, einkommen + s.hinzurechnungGewerbesteuer);
  // Vom Gewinn aus dem Verkauf der Anteile zählen 5 %, ein Verlust zählt nicht (§ 8b Abs. 2 und 3 KStG).
  const davon = vomHundert(Math.max(x.verkaufsgewinn, 0), ladeWissen("koerperschaftsteuer", d.startjahr).wert("nichtAbziehbarVerkauf"));
  const e = x.verkaufsgewinn === 0 ? ohneVerkauf
    : firmenjahr(h, vorher, x.ausschuettung - x.kosten + x.verkaufsgewinn, x.jahr, d.startjahr, einkommen + davon, einkommen + davon + s.hinzurechnungGewerbesteuer);
  const anPerson = x.alles ? Math.max(e.stand.gewinnvortrag, 0) : Math.min(Math.max(ohneVerkauf.jahresueberschussCent, 0), x.ausschuettung, e.ausschuettbarCent);
  return { steuerCent: e.steuerCent, anPerson, stand: schuetteAus(e.stand, anPerson) };
}

const vomUeberschuss = (d: Projektvergleichsdatei, ueberschuss: Cent, hoechstens: Cent): Cent => Math.min(anteil(Math.max(ueberschuss, 0), d.privatAnteil, GANZ), hoechstens);

function alsNeueFirma(d: Projektvergleichsdatei, f: NeueFirma, unterHolding: boolean, person: Person, art: Laufart): Projektlauf {
  let firma = NEU;
  let holding = NEU;
  let tiefster = 0;
  const { gewinne, verkaufspreis } = d.projekt;
  const jahre = gewinne.map((g, i): Projektjahr => {
    const jahr = d.startjahr + i;
    const letztes = i === gewinne.length - 1;
    const gehalt = d.gehaelter[i]!;
    const kosten = f.laufendeKosten + (i === 0 ? f.gruendungskosten : 0);
    const vorher = [firma.gewinnvortrag, holding.gewinnvortrag] as const;
    const e = firmenjahr(f, firma, g - kosten - gehalt, jahr, d.startjahr);
    tiefster = Math.min(tiefster, e.stand.gewinnvortrag);
    const verkauft = letztes && verkaufspreis !== null;
    // Beim Verkauf bezahlt der Käufer das Geld in der Firma mit. Eine Ausschüttung davor ist dann nicht mehr nötig.
    const alles = art.allesPrivat && letztes;
    const ausschuettung = alles && !verkauft ? Math.max(e.stand.gewinnvortrag, 0) : vomUeberschuss(d, e.jahresueberschussCent, e.ausschuettbarCent);
    firma = schuetteAus(e.stand, ausschuettung);
    const verkaufsgewinn = verkauft ? verkaufspreis + firma.gewinnvortrag : 0;
    if (verkauft) firma = NEU;

    let anPerson = ausschuettung;
    let holdingsteuer = 0;
    let holdingkosten = 0;
    if (unterHolding) {
      holdingkosten = d.holding!.mehrkosten + (i === 0 ? d.holding!.gruendungskosten : 0);
      const h = holdingjahr(d, holding, { jahr, ausschuettung, anteil: GANZ, kosten: holdingkosten, verkaufsgewinn, alles });
      [holding, anPerson, holdingsteuer] = [h.stand, h.anPerson, h.steuerCent];
    }
    const direkt = unterHolding ? 0 : verkaufsgewinn;
    const s = person.mehrsteuer({ ...NICHTS, gehalt, ausschuettung: anPerson, anteilsverkauf: direkt }, jahr);
    return {
      ...LEER, jahr, projektCent: g + (verkauft ? verkaufspreis : 0), kostenCent: kosten + holdingkosten, betriebssteuernCent: e.steuerCent + holdingsteuer, privateSteuerCent: s.steuerCent,
      privatCent: gehalt + anPerson + direkt - s.steuerCent, inFirmaCent: firma.gewinnvortrag - vorher[0], inHoldingCent: holding.gewinnvortrag - vorher[1],
    };
  });
  return {
    jahre, summe: addiere(jahre), verlustEinkommenCent: firma.verlustKoerperschaftsteuer, verlustGewerbesteuerCent: firma.verlustGewerbesteuer,
    zuschussCent: Math.max(-tiefster - f.stammkapital, 0), ohneProjekt: null,
  };
}

function inVorhandenerGmbh(d: Projektvergleichsdatei, v: VorhandeneGmbh, person: Person, art: Laufart): Projektlauf {
  const start: Firmenstand = { verlustKoerperschaftsteuer: v.verlustvortragKoerperschaftsteuer, verlustGewerbesteuer: v.verlustvortragGewerbesteuer, gewinnvortrag: 0 - v.verlustInBilanz, ruecklage: 0 };
  let mit = start;
  let ohne = start;
  let holding = NEU;
  let dazu = 0;
  let meins = 0;
  const { gewinne, verkaufspreis } = d.projekt;
  const jahre = gewinne.map((g, i): Projektjahr => {
    const jahr = d.startjahr + i;
    const letztes = i === gewinne.length - 1;
    const gehalt = d.gehaelter[i]!;
    const verkauf = letztes ? verkaufspreis ?? 0 : 0;
    const basis = v.gewinneOhneProjekt[i]!;
    const laufend = basis + g - v.mehrkosten - gehalt;
    const o = firmenjahr(v, ohne, basis, jahr, d.startjahr);
    const m = firmenjahr(v, mit, laufend, jahr, d.startjahr);
    // Der Verkauf des Projekts ist bei der GmbH ganz normaler Gewinn, auch bei der Gewerbesteuer.
    const e = verkauf > 0 ? firmenjahr(v, mit, laufend + verkauf, jahr, d.startjahr) : m;
    const mehr = e.jahresueberschussCent - o.jahresueberschussCent;
    const vorDemJahr = mit.gewinnvortrag - ohne.gewinnvortrag;
    const gesamt = art.allesPrivat && letztes ? Math.max(vorDemJahr + mehr, 0) : vomUeberschuss(d, m.jahresueberschussCent - o.jahresueberschussCent, e.ausschuettbarCent);
    mit = schuetteAus(e.stand, gesamt);
    ohne = o.stand;

    // Gewinn und Ausschüttung gehören allen nach Anteilen.
    dazu += mehr;
    const meinsVorher = meins;
    meins = anteil(dazu, v.anteil, GANZ);
    const ausschuettung = anteil(gesamt, v.anteil, GANZ);
    let anPerson = ausschuettung;
    let holdingsteuer = 0;
    const holdingVorher = holding.gewinnvortrag;
    if (v.inhaber === "meine-holding") {
      const h = holdingjahr(d, holding, { jahr, ausschuettung, anteil: v.anteil, kosten: 0, verkaufsgewinn: 0, alles: art.allesPrivat && letztes });
      [holding, anPerson, holdingsteuer] = [h.stand, h.anPerson, h.steuerCent];
    }
    const s = person.mehrsteuer({ ...NICHTS, gehalt, ausschuettung: anPerson }, jahr);
    const mein = meins - meinsVorher;
    return {
      jahr, projektCent: g + verkauf, kostenCent: v.mehrkosten, betriebssteuernCent: e.steuerCent - o.steuerCent + holdingsteuer, privateSteuerCent: s.steuerCent,
      andereCent: mehr - mein, privatCent: gehalt + anPerson - s.steuerCent, inFirmaCent: mein - ausschuettung, inHoldingCent: holding.gewinnvortrag - holdingVorher,
    };
  });
  return {
    jahre, summe: addiere(jahre), verlustEinkommenCent: mit.verlustKoerperschaftsteuer, verlustGewerbesteuerCent: mit.verlustGewerbesteuer, zuschussCent: 0,
    ohneProjekt: { verlustEinkommenCent: ohne.verlustKoerperschaftsteuer, verlustGewerbesteuerCent: ohne.verlustGewerbesteuer },
  };
}

/** null: Dieser Weg steht nicht in der Datei. */
export function laufe(d: Projektvergleichsdatei, weg: Projektwegname, person: Person, art: Laufart): Projektlauf | null {
  if (weg === "einzelunternehmen") return alsEinzelunternehmen(d, person);
  if (weg === "eigene-firma") return d.eigeneFirma && alsNeueFirma(d, d.eigeneFirma, false, person, art);
  if (weg === "tochter") return d.tochter && alsNeueFirma(d, d.tochter, true, person, art);
  return d.vorhandeneGmbh && inVorhandenerGmbh(d, d.vorhandeneGmbh, person, art);
}

/** Was am Ende da ist: privat und in den Firmen, soweit es der Person gehört */
export const bleibt = (z: Projektzahlen): Cent => z.privatCent + z.inFirmaCent + z.inHoldingCent;
