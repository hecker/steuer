/** Hinweise, wo sich zwei Dinge berühren. Jeder folgt aus einer Angabe in den Akten, es gibt keine Liste auf Vorrat. */
import { berechneAnteilstausch } from "../anteilstausch/anteilstausch.ts";
import { jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsText } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT } from "../holding/format.ts";
import { berechneSchenkung } from "../schenkung/schenkung.ts";
import { ohneSchaetzungen } from "./beilagen.ts";
import { type Akte, type Gesamtbildangaben, ZAHLUNGSARTEN, type Zahlungsart } from "./format.ts";
import { type Lageplan, betriebMitVermietung, mitUmsatzsteuer, zahlungenIn } from "./pflichten.ts";
import type { Sammlung } from "./uebersicht.ts";

export interface Beruehrung {
  thema: "gewinn-neben-lohn" | "eine-umsatzsteuer" | "geschaefte-mit-eigener-firma" | "darlehen" | "organschaft" | "sperrfrist" | "schenkungen";
  text: string;
  /** Namen der Akten, um die es geht */
  betrifft: string[];
  grundlage: string;
  skill: string | null;
}

/** Ergebnisse einer Dateiart. Was sich nicht auswerten lässt, steht schon unter „klären“. */
function ergebnisse<T>({ dateien, uebersicht }: Sammlung, art: string, rechne: (text: string, heute: string) => T): { akte: Akte | null; e: T }[] {
  return dateien.filter((d) => d.format.startsWith(`steuern-${art}/`)).flatMap((d) => {
    try {
      return [{ akte: d.akte, e: rechne(ohneSchaetzungen(d, []).text, uebersicht.heute) }];
    } catch (fehler) {
      if (fehler instanceof SteuernFehler) return [];
      throw fehler;
    }
  });
}
export const anteilstausche = (s: Sammlung) => ergebnisse(s, "anteilstausch", (text, heute) => berechneAnteilstausch(text, heute));

/** Wer diese Firmen mit mehr als der Hälfte der Anteile bestimmt, direkt oder über andere Firmen, die er selbst bestimmt */
export function bestimmt(wer: string, { beteiligungen }: Gesamtbildangaben, w: Wissen): Set<string> {
  const firmen = new Set<string>();
  const halter = new Set([wer]);
  for (let vorher = -1; vorher !== firmen.size;) {
    vorher = firmen.size;
    for (const { an } of beteiligungen) {
      const anteil = beteiligungen.filter((b) => b.an === an && halter.has(b.von)).reduce((s, b) => s + b.anteil, 0);
      if (anteil > w.wert("mehrheitUeber") * EIN_PROZENT) for (const menge of [firmen, halter]) menge.add(an);
    }
  }
  return firmen;
}

/** Alle Firmen, an denen jemand direkt oder über andere beteiligt ist, egal wie viel */
export function beteiligtAn(wer: string, { beteiligungen }: Gesamtbildangaben): Set<string> {
  const firmen = new Set<string>();
  const offen = [wer];
  for (let von = offen.pop(); von !== undefined; von = offen.pop()) {
    for (const b of beteiligungen) if (b.von === von && !firmen.has(b.an)) { firmen.add(b.an); offen.push(b.an); }
  }
  return firmen;
}

const und = (namen: readonly string[]): string => (namen.length < 2 ? namen.join("") : `${namen.slice(0, -1).join(", ")} und ${namen.at(-1)}`);
const KSTH = "Körperschaftsteuer-Handbuch 2026";

function gewinnNebenLohn({ bild, person, jahr }: Lageplan, w: Wissen): Beruehrung[] {
  if (!bild.einkuenfte.includes("lohn") || bild.betriebe.length === 0) return [];
  const festgesetzt = person.jahre.some((j) => j.jahr === jahr && j.vorauszahlungen.some((v) => v.quartale.length > 0));
  const basis: Pick<Beruehrung, "thema" | "betrifft"> = { thema: "gewinn-neben-lohn", betrifft: [person.name, ...bild.betriebe.map((b) => b.akte)] };
  return [
    { ...basis, skill: null, grundlage: "§ 2 Abs. 3, § 32a Abs. 1 EStG", text: "Gewinn und Lohn zählen in der Einkommensteuer zusammen. Je mehr zusammenkommt, desto höher der Steuersatz. Vom Gewinn behält niemand Steuer ein, leg dafür Geld zurück." },
    {
      ...basis, skill: "vorauszahlungen", grundlage: "§ 37 Abs. 3 und 5 EStG",
      text: festgesetzt ? "Vorauszahlungen richten sich nach dem letzten Bescheid. Hat sich dein Gewinn geändert, kann das Finanzamt sie anpassen."
        : `Vorauszahlungen stehen für ${jahr} nicht in der Akte. Nach einem Bescheid kann das Finanzamt sie verlangen, ab ${alsText(w.wert("vorauszahlungMindestJahr"))} im Jahr und ${alsText(w.wert("vorauszahlungMindestTermin"))} je Termin.`,
    },
    { ...basis, skill: null, grundlage: "§ 5 Abs. 5 SGB V", text: "Krankenkasse: Ist die Selbständigkeit dein Hauptberuf, bist du nicht mehr über den Job pflichtversichert. Das entscheidet die Kasse, frag sie." },
  ];
}


function eineUmsatzsteuer(plan: Lageplan): Beruehrung[] {
  const namen = plan.bild.betriebe.map((b) => b.akte);
  const mitVermietung = betriebMitVermietung(plan);
  if (mitVermietung !== null) return [{
    thema: "eine-umsatzsteuer", betrifft: [mitVermietung], skill: "umsatzsteuer-voranmeldung", grundlage: "§ 2 Abs. 1 Satz 2, § 4 Nr. 12, § 9, § 19 Abs. 1 UStG",
    text: `${mitVermietung} und das, was du allein vermietest, sind für die Umsatzsteuer ein Unternehmen. Alle Mieten gehören in dieselbe Meldung, auch steuerfreie von festen Mietern. Ihre Buchungen stehen mit „bereich“: "vermietung" in der Buchungsdatei von ${mitVermietung}. Bei Gewerberäumen: Prüf, ob du auf die Steuerbefreiung verzichtet hast. Bei Gästen hilft der Skill „ferienwohnung“. In der EÜR zählt nur der Betrieb, die Vermietung hat ihre eigene Datei.`,
  }];
  if (namen.length < 2) return [];
  const klein = !namen.some((n) => mitUmsatzsteuer(plan, n));
  return [{
    thema: "eine-umsatzsteuer", betrifft: namen, skill: klein ? null : "umsatzsteuer-voranmeldung", grundlage: "§ 2 Abs. 1 Satz 2, § 19 Abs. 1 UStG, § 2 Abs. 1 GewStG",
    text: `${und(namen)} sind für die Umsatzsteuer ein Unternehmen${klein ? "" : " mit einer Umsatzsteuer für alles"}. Auch die Grenzen für Kleinunternehmer gelten für alle Umsätze zusammen. Die EÜR und bei einem Gewerbe die Gewerbesteuer macht jeder Betrieb für sich.`,
  }];
}

const VERGLEICH: readonly Zahlungsart[] = ["rechnung", "gehalt", "miete"];

function geschaefte({ bild, person, jahr, sammlung }: Lageplan, w: Wissen): Beruehrung[] {
  const ich = new Set([person.name, ...bild.betriebe.map((b) => b.akte)]);
  const firmen = beteiligtAn(person.name, bild);
  return [...firmen].flatMap((firma): Beruehrung[] => {
    // Beide Seiten tragen jede Zahlung ein. Fehlt eine Seite, reicht die andere.
    const arten = new Map<Zahlungsart, Set<string>>();
    for (const a of sammlung.akten) for (const z of a.zahlungen) {
      const du = a.name === firma ? z.partner : a.name;
      if (jahrVon(z.am) === jahr && VERGLEICH.includes(z.art) && ich.has(du) && (a.name === firma || z.partner === firma)) arten.set(z.art, (arten.get(z.art) ?? new Set()).add(du));
    }
    if (arten.size === 0) return [];
    return [{
      thema: "geschaefte-mit-eigener-firma", betrifft: [...new Set([...arten.values()].flatMap((x) => [...x])), firma], skill: arten.has("gehalt") ? "lohn" : null, grundlage: `§ 8 Abs. 3 Satz 2 KStG, R 8.5 KStR und H 8.5 KStH (${KSTH})`,
      text: `${und([...arten.keys()].map((a) => ZAHLUNGSARTEN[a]))} zwischen dir und ${firma}: Der Betrag muss so sein, wie ihn auch Fremde vereinbart hätten. ${bestimmt(person.name, bild, w).has(firma) ? "Du bestimmst in der Firma. Deshalb muss klar und im Voraus vereinbart sein, wofür wie viel gezahlt wird. " : ""}Zahlt die Firma zu viel, bekommt sie zu wenig oder fehlt die Vereinbarung, kann das eine verdeckte Gewinnausschüttung sein: Sie mindert den Gewinn der Firma nicht.`,
    }];
  });
}

function darlehen({ bild, person, sammlung }: Lageplan, w: Wissen): Beruehrung[] {
  const gesellschaft = (name: string): boolean => sammlung.akten.some((a) => a.name === name && a.art === "gesellschaft");
  const inhaber = (name: string): string => (bild.betriebe.some((b) => b.akte === name) ? person.name : name);
  return bild.darlehen.flatMap((d): Beruehrung[] => {
    const [geber, nehmer] = [inhaber(d.von), inhaber(d.an)];
    const zwischenFirmen = gesellschaft(d.von) && gesellschaft(d.an);
    // „darlehenskrise“ rechnet nur Geldgeber, die an der Firma beteiligt sind.
    const krise = zwischenFirmen && beteiligtAn(d.von, bild).has(d.an);
    const neu = (text: string, grundlage: string): Beruehrung[] => [{
      thema: "darlehen", betrifft: [d.von, d.an], grundlage, skill: krise ? "darlehenskrise" : zwischenFirmen ? null : "darlehen",
      text: `Darlehen von ${d.von} an ${d.an}${d.zinsen ? "" : " ohne Zinsen"}: ${text}${zwischenFirmen ? " Ein Darlehen zwischen zwei Firmen prüft der Befehl „darlehen“ nicht." : ""}${krise ? ` Was gilt, wenn ${d.von} verzichtet, im Rang zurücktritt oder das Geld nicht zurückkommt, rechnet der Befehl „darlehenskrise“.` : ""}`,
    }];
    if (!d.zinsen && gesellschaft(d.an) && beteiligtAn(geber, bild).has(d.an)) return neu("Die gesparten Zinsen zählen bei der Firma nicht als Geld, das ihr Gesellschafter einzahlt. Halte schriftlich fest, wann das Geld zurückkommt.", `H 8.9 KStH (${KSTH})`);
    if (!d.zinsen && gesellschaft(d.von) && beteiligtAn(nehmer, bild).has(d.von)) return neu("Leiht eine Firma ihrem Gesellschafter Geld ohne oder fast ohne Zinsen, ist der Vorteil eine verdeckte Gewinnausschüttung.", `§ 8 Abs. 3 Satz 2 KStG, H 8.5 KStH (${KSTH})`);
    if (!d.zinsen && gesellschaft(d.von)) return neu("Steht hinter beiden derselbe Gesellschafter, kann der Vorteil ohne Zinsen eine verdeckte Gewinnausschüttung an ihn sein. Lass das prüfen.", `§ 8 Abs. 3 Satz 2 KStG, R 8.5 KStR, H 8.5 KStH (${KSTH})`);
    const direkt = bild.beteiligungen.filter((b) => b.von === geber && b.an === d.an).reduce((s, b) => s + b.anteil, 0);
    if (d.zinsen && geber === person.name && direkt >= w.wert("zinsenAbAnteil") * EIN_PROZENT) return neu(`Dir gehören mindestens ${w.wert("zinsenAbAnteil")} % der Firma. Die Zinsen zählen dann in der Regel mit deinem persönlichen Steuersatz und nicht mit dem festen Satz für Kapitalerträge.`, "§ 32d Abs. 2 Nr. 1 Buchst. b EStG");
    // Der Anteil gehört einer Firma, in der die Person bestimmt. Ohne diese Mehrheit bleibt es beim festen Satz.
    const ueber = bild.beteiligungen.find((b) => b.an === d.an && b.anteil >= w.wert("zinsenAbAnteil") * EIN_PROZENT && bestimmt(person.name, bild, w).has(b.von));
    if (d.zinsen && geber === person.name && ueber) return neu(`Du bestimmst in ${ueber.von}, und ihr gehören mindestens ${w.wert("zinsenAbAnteil")} % von ${d.an}. Die Zinsen zählen dann in der Regel mit deinem persönlichen Steuersatz und nicht mit dem festen Satz für Kapitalerträge.`, "§ 32d Abs. 2 Nr. 1 Buchst. b Satz 2 EStG, BFH vom 20.10.2016, VIII R 27/15");
    return [];
  });
}

/** Gehört dem Unternehmer die Mehrheit einer Firma, kann die Umsatzsteuer beider eine sein. Dann stimmt die Liste der Meldungen nicht. Auch ein Kleinunternehmer ist Unternehmer. */
function organschaft(plan: Lageplan, w: Wissen): Beruehrung[] {
  const { bild, person } = plan;
  const mitUmsatz = bild.firmen.filter((f) => f.art === "laufend" || mitUmsatzsteuer(plan, f.akte)).map((f) => f.akte);
  // Auch wer nur an die eigene Firma vermietet, hat eigene Umsätze.
  const vermietet = zahlungenIn(plan.sammlung, plan.jahr).some((z) => z.art === "miete" && z.an === person.name && bild.firmen.some((f) => f.akte === z.von));
  const unternehmer = [...(bild.betriebe.length > 0 || vermietet ? [person.name] : []), ...mitUmsatz];
  const paare = unternehmer.map((wer) => ({ wer, firmen: [...bestimmt(wer, bild, w)].filter((f) => mitUmsatz.includes(f)) })).filter((x) => x.firmen.length > 0);
  // Steckt eine Gruppe schon in einer größeren, reicht ein Hinweis.
  return paare.filter((p) => !paare.some((q) => q.firmen.includes(p.wer))).map(({ wer, firmen }) => ({
    thema: "organschaft", betrifft: [wer, ...firmen], skill: null, grundlage: "§ 2 Abs. 2 Nr. 2 UStG",
    text: `${wer} hat eigene Umsätze und hält direkt oder über andere Firmen die Mehrheit an ${und(firmen)}. Arbeiten beide auch wirtschaftlich eng zusammen und führt dieselbe Person die Geschäfte, kann das für die Umsatzsteuer ein einziges Unternehmen sein (Organschaft). Dann gilt die Liste der Umsatzsteuer oben so nicht. Das Programm prüft das nicht, kläre es mit dem Finanzamt oder einer Steuerberatung.`,
  }));
}

const sperrfristen = ({ sammlung }: Lageplan): Beruehrung[] => anteilstausche(sammlung).flatMap(({ e }) => e.sperrfrist === null || e.sperrfrist.stand === "vorbei" ? [] : [{
  thema: "sperrfrist", betrifft: [e.gruender, e.holding, e.gesellschaft], skill: "anteilstausch", grundlage: "§ 22 Abs. 2 und 3 UmwStG",
  text: `Anteilstausch ${e.gesellschaft} in ${e.holding}: Die Sperrfrist endet am ${tagAlsText(e.sperrfrist.ende)}. Verkauft die Holding vorher oder wird eine der Firmen umgewandelt, kann rückwirkend Steuer anfallen. Jedes Jahr ist ein Nachweis nötig. Fehlt er, gelten die Anteile als verkauft.`,
}]);

const schenkungen = ({ sammlung }: Lageplan): Beruehrung[] => ergebnisse(sammlung, "schenkung", (text, heute) => berechneSchenkung(text, heute)).flatMap(({ e }) => {
  const { heute } = sammlung.uebersicht;
  const zaehlen = e.art === "schenkung" ? e.zaehltNichtMehr.filter((z) => z.am <= heute && z.ab > heute) : [];
  return zaehlen.length === 0 ? [] : [{
    thema: "schenkungen", betrifft: [e.von, e.an], skill: "schenkung-erbschaft", grundlage: "§ 14 Abs. 1 ErbStG",
    text: `Schenkungen von ${e.von} an ${e.an}: Was in zehn Jahren zusammenkommt, teilt sich einen Freibetrag. D${zaehlen.map((z) => `ie vom ${tagAlsText(z.am)} zählt ab dem ${tagAlsText(z.ab)} nicht mehr mit`).join(", d")}.`,
  }];
});

export const beruehrungen = (plan: Lageplan, w: Wissen): Beruehrung[] =>
  [...gewinnNebenLohn(plan, w), ...eineUmsatzsteuer(plan), ...geschaefte(plan, w), ...darlehen(plan, w), ...organschaft(plan, w), ...sperrfristen(plan), ...schenkungen(plan)];
