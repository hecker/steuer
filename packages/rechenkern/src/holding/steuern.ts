import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, anteil } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT, type Prozent } from "./format.ts";

/** Sätze wie 5,5 % als ganze Hundertstel, damit nie mit Kommazahlen gerechnet wird. */
export function hundertstel(satz: number): number {
  const ganz = Math.round(satz * 100);
  if (Math.abs(ganz - satz * 100) > 1e-6) throw new SteuernFehler(`Interner Fehler: Satz ${satz} ist zu genau.`);
  return ganz;
}

/** Prozentsatz aus dem Wissen anwenden, kaufmännisch auf Cent gerundet */
export const vomHundert = (cent: Cent, satz: number): Cent => anteil(cent, hundertstel(satz), 10_000);

/** Prozentsatz anwenden und auf ein Vielfaches von `schritt` Cent abrunden. Nur für Beträge ab 0. */
export function abgerundet(cent: Cent, satz: number, schritt: number): Cent {
  if (!Number.isSafeInteger(cent) || cent < 0) throw new SteuernFehler("Interner Fehler: Abrunden nur bei ganzen Beträgen ab 0.");
  return Number((BigInt(cent) * BigInt(hundertstel(satz))) / (10_000n * BigInt(schritt))) * schritt;
}

export interface Zugang {
  anteil: Prozent;
  /** Durch Wandlung statt durch Kauf */
  wandlung: boolean;
}

/** Ist die Dividende bei der Körperschaftsteuer zu 95 % frei (§ 8b Abs. 1 und 4 KStG)? */
export function dividendeSteuerfrei(anteilJahresbeginn: Prozent, zugaenge: readonly Zugang[], jahr: number): boolean {
  const grenze = ladeWissen("koerperschaftsteuer", jahr).wert("streubesitzGrenze") * EIN_PROZENT;
  if (anteilJahresbeginn >= grenze) return true;
  const grosse = zugaenge.filter((z) => z.anteil >= grenze);
  if (grosse.length === 0) return false;
  // Ein Kauf ab 10 % auf einmal gilt als zu Jahresbeginn erfolgt (§ 8b Abs. 4 Satz 6). Klar ist das nur, wenn es der einzige Zugang ist.
  if (anteilJahresbeginn === 0 && zugaenge.length === 1 && !grosse[0]?.wandlung) return true;
  throw new SteuernFehler("Zu Jahresbeginn waren es unter 10 %, im Jahr kamen mindestens 10 % auf einmal dazu, aber nicht als einziger Kauf. Ob die Dividende dann steuerfrei ist, ist nicht eindeutig (§ 8b Abs. 4 Satz 6 KStG).");
}

export interface Dividendensteuer {
  steuerfrei: Cent;
  nichtAbziehbar: Cent;
  hinzurechnungGewerbesteuer: Cent;
}

/** Was von Dividenden gleicher Einordnung übrig bleibt. Der Jahresbeginn zählt bei der Gewerbesteuer ohne Ausnahme. */
export function dividendensteuer(dividende: Cent, steuerfrei: boolean, anteilJahresbeginn: Prozent, jahr: number): Dividendensteuer {
  if (!steuerfrei) return { steuerfrei: 0, nichtAbziehbar: 0, hinzurechnungGewerbesteuer: 0 };
  const nichtAbziehbar = vomHundert(dividende, ladeWissen("koerperschaftsteuer", jahr).wert("nichtAbziehbarDividende"));
  const schachtel = anteilJahresbeginn >= ladeWissen("gewerbesteuer", jahr).wert("schachtelGrenze") * EIN_PROZENT;
  return { steuerfrei: dividende, nichtAbziehbar, hinzurechnungGewerbesteuer: schachtel ? 0 : dividende - nichtAbziehbar };
}

export interface Verlustverrechnung {
  abzug: Cent;
  /** Vortrag am Jahresende, neue Verluste eingerechnet */
  rest: Cent;
}

/** Verlustvortrag mit Mindestbesteuerung: bis zum Sockel voll, darüber nur zu einem Teil */
export function verrechneVerlust(gewinn: Cent, vortrag: Cent, sockel: Cent, darueber: number): Verlustverrechnung {
  if (gewinn <= 0) return { abzug: 0, rest: vortrag - gewinn };
  const hoechstens = gewinn <= sockel ? gewinn : sockel + abgerundet(gewinn - sockel, darueber, 1);
  const abzug = Math.min(vortrag, hoechstens);
  return { abzug, rest: vortrag - abzug };
}

export function verlustabzug(steuer: "koerperschaftsteuer" | "gewerbesteuer", gewinn: Cent, vortrag: Cent, jahr: number): Verlustverrechnung {
  const w = ladeWissen(steuer, jahr);
  return steuer === "koerperschaftsteuer"
    ? verrechneVerlust(gewinn, vortrag, w.wert("verlustvortragSockel"), w.wert("verlustvortragDarueber"))
    : verrechneVerlust(gewinn, vortrag, w.wert("verlustSockel"), w.wert("verlustDarueber"));
}

/** `auslandsanrechnung` nennt zur tariflichen Steuer, was von ausländischer Steuer angerechnet wird (§ 26 KStG). Festgesetzt wird der Rest. */
export function koerperschaftsteuer(zuVersteuern: Cent, jahr: number, auslandsanrechnung: (tariflich: Cent) => Cent = () => 0): { koerperschaftsteuer: Cent; solidaritaetszuschlag: Cent } {
  const w = ladeWissen("koerperschaftsteuer", jahr);
  const tariflich = abgerundet(Math.max(zuVersteuern, 0), w.wert("satz"), w.wert("rundung"));
  const kst = abgerundet(tariflich - auslandsanrechnung(tariflich), 100, w.wert("rundung"));
  return { koerperschaftsteuer: kst, solidaritaetszuschlag: abgerundet(kst, w.wert("soliSatz"), 1) };
}

/** § 8 Nr. 1 GewStG. Mieten und Lizenzen kommen schon mit ihrem Anteil herein. */
export function hinzurechnungFinanzierung(finanzierungskosten: Cent, jahr: number): Cent {
  const w = ladeWissen("gewerbesteuer", jahr);
  return vomHundert(Math.max(finanzierungskosten - w.wert("finanzierungFreibetrag"), 0), w.wert("finanzierungAnteil"));
}

export function gewerbesteuer(ertragNachVerlust: Cent, hebesatz: number, jahr: number): { gewerbeertragAbgerundet: Cent; messbetrag: Cent; gewerbesteuer: Cent } {
  const w = ladeWissen("gewerbesteuer", jahr);
  const ertrag = abgerundet(Math.max(ertragNachVerlust, 0), 100, w.wert("ertragAbrundung"));
  const messbetrag = abgerundet(ertrag, w.wert("messzahl"), w.wert("messbetragAbrundung"));
  return { gewerbeertragAbgerundet: ertrag, messbetrag, gewerbesteuer: abgerundet(messbetrag, hebesatz, 1) };
}

export interface Ausschuettung {
  ausEinlagekonto: Cent;
  kapitalertragsteuer: Cent;
  solidaritaetszuschlag: Cent;
  auszahlung: Cent;
}

/** Erst der Gewinn, dann das Einlagekonto (§ 27 Abs. 1 KStG). Ohne Kirchensteuer. */
export function ausschuettung(betrag: Cent, ausschuettbarerGewinn: Cent, jahr: number): Ausschuettung {
  const w = ladeWissen("ausschuettung", jahr);
  const ausGewinn = Math.min(betrag, Math.max(ausschuettbarerGewinn, 0));
  const kest = vomHundert(ausGewinn, w.wert("kapitalertragsteuer"));
  const soli = abgerundet(kest, w.wert("soliSatz"), 1);
  return { ausEinlagekonto: betrag - ausGewinn, kapitalertragsteuer: kest, solidaritaetszuschlag: soli, auszahlung: betrag - kest - soli };
}

/**
 * Passt die einbehaltene Steuer zum Kapitalertrag? Ohne Kirchensteuer sind es 25 %, mit ihr gilt je Gesellschafter: 4 × Steuer + Kirchensteuer = Ertrag.
 * Beides ist dieselbe Gleichung (§ 32d Abs. 1 Satz 4 und 5 EStG). Je Gesellschafter weicht sie durch Runden um höchstens drei Cent ab, deshalb ist ein kleiner Unterschied erlaubt.
 */
export function kapitalertragsteuerPasst(kapitalertrag: Cent, s: { kapitalertragsteuer: Cent; solidaritaetszuschlag: Cent; kirchensteuer: Cent }, jahr: number): boolean {
  const w = ladeWissen("ausschuettung", jahr);
  const hoechste = vomHundert(s.kapitalertragsteuer, w.wert("kirchensteuerHoch"));
  return Math.abs(s.kapitalertragsteuer * w.wert("kirchensteuerTeiler") + s.kirchensteuer - kapitalertrag) <= 50
    && Math.abs(abgerundet(s.kapitalertragsteuer, w.wert("soliSatz"), 1) - s.solidaritaetszuschlag) <= 20
    && s.kirchensteuer <= hoechste + 20;
}

/** Nur unter 25.000 € Stammkapital gelten für die UG eigene Regeln: Rücklage und Versammlung (§ 5a Abs. 3 bis 5 GmbHG). */
export function ugRegelnGelten(rechtsform: string, stammkapital: Cent, jahr: number): boolean {
  return rechtsform === "ug" && stammkapital < ladeWissen("jahresabschluss", jahr).wert("mindeststammkapital");
}

/** UG: ein Viertel des Jahresüberschusses nach Abzug des Verlustvortrags (§ 5a Abs. 3 GmbHG), auf ganze Cent aufgerundet. */
export function ugRuecklage(jahresueberschuss: Cent, verlustvortrag: Cent, jahr: number): Cent {
  const satz = BigInt(hundertstel(ladeWissen("jahresabschluss", jahr).wert("ugRuecklage")));
  const basis = BigInt(Math.max(jahresueberschuss - verlustvortrag, 0));
  return Number((basis * satz + 9_999n) / 10_000n);
}
