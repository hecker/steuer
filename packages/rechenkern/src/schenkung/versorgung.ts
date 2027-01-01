import { type Tag, jahrVon, monatVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, anteil, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import type { HoldingLeser } from "../holding/lesen.ts";
import type { Erwerbsposten, Schenkungsdatei } from "./format.ts";
import { alter, fruehesEnde, tausendstel, vervielfaeltiger } from "./immobilie.ts";
import type { Rechenschritt } from "./schenkung.ts";
import { versorgungsfreibetrag } from "./tarif.ts";

/** Brutto, wie gleich nach dem Tod oder nach dem Sterbevierteljahr gezahlt (R E 17 Abs. 3 ErbStR) */
export interface Hinterbliebenenrente {
  was: string;
  monatlich: Cent;
  /** Sonderzahlungen im Jahr, z. B. ein 13. Monatsbetrag */
  zusatzImJahr: Cent;
  /** Zahl der Monate, null bei einer Rente auf Lebenszeit */
  monate: number | null;
}

/** Steuerfreie Versorgung wegen des Todes. Ihr Kapitalwert kürzt den Versorgungsfreibetrag (§ 17 ErbStG). */
export interface Versorgung {
  /** null bei einem Kind: Dort läuft jede Rente nur auf Zeit */
  person: { geburtstag: Tag; geschlecht: "mann" | "frau" } | null;
  renten: Hinterbliebenenrente[];
  einmalig: Erwerbsposten[];
}

const THEMA = "schenkung-versorgung";
const MONATE = 12;
const monatszahl = (t: Tag): number => jahrVon(t) * MONATE + monatVon(t);

function leseRente(l: HoldingLeser, am: Tag, kind: boolean): Hinterbliebenenrente {
  const wissen = ladeWissen(THEMA, jahrVon(am));
  const rente = { was: l.text("was"), monatlich: l.groesserNull("monatlich"), zusatzImJahr: l.positiv("zusatzImJahr"), monate: null as number | null };
  if (l.auswahl("dauer", ["lebenslang", "befristet"]) === "lebenslang") {
    if (kind) l.melde("Bei einem Kind muss „dauer“ „befristet“ sein, mit dem voraussichtlich letzten Monat unter „bis“ (§ 17 Abs. 2 Satz 3 ErbStG). Eine Waisenrente auf Lebenszeit wird nicht unterstützt.");
    return rente;
  }
  const von = l.tag("von");
  const bis = l.tag("bis");
  const spaetestens = wissen.wert("beginnMonate");
  const nachTod = monatszahl(von) - monatszahl(am);
  if (nachTod < 0) l.melde("„von“ liegt vor dem Todesmonat.");
  else if (nachTod > spaetestens) l.melde(`Die Rente beginnt mehr als ${spaetestens} Monate nach dem Todesmonat. Das wird nicht unterstützt, weil sie dann abzuzinsen ist.`);
  rente.monate = monatszahl(bis) - monatszahl(von) + 1;
  const reihe = wissen.datei.zeitrente ?? [];
  if (rente.monate < 1) l.melde("„bis“ liegt vor „von“.");
  else if (rente.monate > (reihe.length - 1) * MONATE) l.melde("Die Rente läuft länger als die amtliche Tabelle reicht. Bitte „bis“ prüfen.");
  return rente;
}

export function leseVersorgung(l: HoldingLeser, am: Tag, heute: Tag, kind: boolean): Versorgung {
  const person = kind ? null : { geburtstag: l.tag("geburtstag"), geschlecht: l.auswahl("geschlecht", ["mann", "frau"]) };
  if (person && person.geburtstag > (am < heute ? am : heute)) l.melde("„geburtstag“ liegt nach dem Todestag.");
  const v = {
    person,
    renten: l.liste("renten", (r) => leseRente(r, am, kind)),
    einmalig: l.liste("einmalig", (e) => ({ was: e.text("was"), betrag: e.groesserNull("betrag") })),
  };
  if (v.renten.length + v.einmalig.length === 0) l.melde("„renten“ und „einmalig“ sind beide leer. Gibt es keine Versorgung, setz „versorgungsbezuege“ auf false.");
  l.nur("steuerpflichtig", false, "Ein Teil der Versorgung ist selbst ein steuerpflichtiges Erbe: eine private Renten- oder Lebensversicherung, eine Zusage an einen beherrschenden Geschäftsführer oder Gesellschafter, oder mehr als 45 % des letzten Bruttolohns aus einem einzelnen Vertrag (R E 3.5 ErbStR). Renten dieser Art werden nicht unterstützt.");
  l.nur("aenderungSicher", false, "Schon beim Tod stand fest, dass sich die Höhe einer Rente später ändert (R E 17 Abs. 3 Satz 7 ErbStR). Das wird nicht unterstützt.");
  l.unbekannteFelder();
  return v;
}

/** Tausendstel nach Anlage 9a. Zwischen vollen Jahren wird geradlinig gerechnet und auf drei Stellen gerundet (Erlass vom 10.10.2010, III. 2.1 Beispiel 2). */
function zeitfaktor(monate: number, wissen: Wissen): number {
  const reihe = wissen.datei.zeitrente ?? [];
  const jahre = Math.floor(monate / MONATE);
  const unten = reihe[jahre];
  const oben = monate % MONATE === 0 ? unten : reihe[jahre + 1];
  if (unten === undefined || oben === undefined) throw new SteuernFehler("Interner Fehler: Laufzeit nicht in der Tabelle.");
  return unten + anteil(oben - unten, monate % MONATE, MONATE);
}

const dauer = (monate: number): string => {
  const [j, m] = [Math.floor(monate / MONATE), monate % MONATE];
  return [...(j > 0 ? [`${j} ${j === 1 ? "Jahr" : "Jahre"}`] : []), ...(m > 0 ? [`${m} ${m === 1 ? "Monat" : "Monate"}`] : [])].join(" und ");
};

/** Was vom Versorgungsfreibetrag übrig bleibt (§ 17 Abs. 1 und 2 ErbStG). `schritte` ist leer, wenn nichts zu kürzen ist. */
export function gekuerzterVersorgungsfreibetrag(d: Schenkungsdatei, schenkungswissen: Wissen): { freiCent: Cent; schritte: Rechenschritt[]; hinweise: string[] } {
  const voll = versorgungsfreibetrag(d, schenkungswissen);
  const v = d.versorgung;
  if (!v || voll === 0) return { freiCent: voll, schritte: [], hinweise: [] };
  const wissen = ladeWissen(THEMA, jahrVon(d.am));
  const schritte: Rechenschritt[] = [];
  const werte: Cent[] = [];
  for (const r of v.renten) {
    const imJahr = r.monatlich * MONATE + r.zusatzImJahr;
    const leben = v.person ? vervielfaeltiger(v.person, d.am) : null;
    const zeit = r.monate === null ? null : zeitfaktor(r.monate, wissen);
    const faktor = Math.min(leben ?? Number.POSITIVE_INFINITY, zeit ?? Number.POSITIVE_INFINITY);
    if (!Number.isFinite(faktor)) throw new SteuernFehler("Interner Fehler: Dauer der Rente fehlt.");
    const wert = anteil(imJahr, faktor, 1000);
    const grund = r.monate !== null && faktor === zeit ? dauer(r.monate) : `${v.person?.geschlecht === "mann" ? "Mann" : "Frau"}, ${alter(v.person?.geburtstag ?? d.am, d.am)} Jahre`;
    schritte.push({ text: `${r.was}: im Jahr`, betragCent: imJahr }, { text: `${r.was}: Wert, mal ${tausendstel(faktor)} (${grund})`, betragCent: wert });
    werte.push(wert);
  }
  for (const e of v.einmalig) {
    schritte.push({ text: `${e.was}: einmalig`, betragCent: e.betrag });
    werte.push(e.betrag);
  }
  // Zugunsten des Steuerpflichtigen auf volle Euro (H E 10.1)
  const kuerzung = Math.min(voll, Math.floor(summe(werte) / 100) * 100);
  const freiCent = voll - kuerzung;
  schritte.push({ text: "Versorgungsfreibetrag ohne Kürzung", betragCent: voll }, { text: "Kürzung um den Wert der Versorgung, höchstens bis null", betragCent: -kuerzung }, { text: "Bleibt vom Versorgungsfreibetrag", betragCent: freiCent });
  const hinweise = ["Die Versorgung selbst kostet keine Erbschaftsteuer, sie kürzt nur einen Freibetrag. Es zählt das Brutto. Bei der gesetzlichen Rente ist es der Betrag nach dem Sterbevierteljahr, nach Anrechnung deines eigenen Einkommens. Heb die Bescheide über die Renten auf."];
  if (v.person && kuerzung > 0 && v.renten.some((r) => r.monate === null)) hinweise.push(`Der Wert einer Rente auf Lebenszeit geht von der üblichen Lebenserwartung aus. Stirbt die Person schon bis ${tagAlsText(fruehesEnde(v.person, d.am, ladeWissen("schenkung-immobilie", jahrVon(d.am))))}, können ihre Erben beantragen, die Steuer neu und niedriger zu rechnen (§ 14 Abs. 2 BewG).`);
  return { freiCent, schritte, hinweise };
}

export const versorgungsquellen = (d: Schenkungsdatei): Quelle[] => (d.versorgung ? Object.values(ladeWissen(THEMA, jahrVon(d.am)).datei.quellen) : []);
