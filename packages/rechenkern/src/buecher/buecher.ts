import { type Tag, jahrVon, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, leseBetrag, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { type Gmbhabschluss, berechneGmbh, pruefeFirma } from "../gmbh/abschluss.ts";
import { GmbhBuchhalter, STEUERKONTEN } from "../gmbh/buchen.ts";
import { GMBH_AKTIVA, GMBH_GUV, GMBH_KONTEN, GMBH_PASSIVA } from "../gmbh/konten.ts";
import { DEPOT_GUV } from "../holding/depot/konten.ts";
import { type Holdingabschluss, berechneHolding, pruefeKapital } from "../holding/abschluss.ts";
import { NICHT_EINGEFORDERT, einlagenstand } from "../holding/einlagen.ts";
import { Buchhalter } from "../holding/buchen.ts";
import { AKTIVA, type Buchungssatz, GUV, type Konto, PASSIVA, kontenplan } from "../holding/konten.ts";
import { stimmeSteuernAb } from "./abstimmung.ts";
import { type Abschlusszeile, BUECHER_NICHT_UNTERSTUETZT, type Belegzeile, type Buecher, type Jahresdateien, type Journalzeile, type Kontoblatt, type Buchpruefung } from "./format.ts";
import { gleicheUmsatzsteuerAb } from "./umsatzsteuer.ts";

const BILANZGEWINN = "passiva:Bilanzgewinn";

const jahrDer = (d: Jahresdateien): number => (d.art === "gmbh" ? d.angaben.jahr : d.holding.jahr);
const saldenDer = (d: Jahresdateien): ReadonlyMap<string, Cent> => (d.art === "gmbh" ? d.angaben : d.holding).vorjahr.salden;
const firmaDer = (d: Jahresdateien): { name: string; rechtsform: string } => (d.art === "gmbh" ? d.buchhaltung.firma : d.holding.gesellschaft);
const planDer = (d: Jahresdateien): ReadonlyMap<string, Konto> => (d.art === "gmbh" ? GMBH_KONTEN : kontenplan(d.holding));
const schluesselVon = ({ art, posten }: Konto): string => `${art === "aktiv" ? "aktiva" : art === "passiv" ? "passiva" : "guv"}:${posten}`;
/** Auf der üblichen Seite positiv. Im Ergebnis zählen Erträge plus und Aufwand minus. */
const sichtbar = (konto: Konto, sollsaldo: Cent): Cent => (konto.art === "aktiv" ? sollsaldo : 0 - sollsaldo);

interface Lauf {
  saetze: readonly Buchungssatz[];
  /** null im Zwischenstand */
  abschluss: Gmbhabschluss | Holdingabschluss | null;
  falsch: string[];
  hinweise: string[];
}

function bucheJahr(d: Jahresdateien, bis: Tag | null): Lauf {
  if (bis === null) {
    const abschluss = d.art === "gmbh" ? berechneGmbh(d.buchhaltung, d.angaben) : berechneHolding(d.holding);
    return { saetze: abschluss.buchungen, abschluss, falsch: [], hinweise: [] };
  }
  if (d.art === "gmbh") {
    pruefeFirma(d.buchhaltung, d.angaben);
    const b = new GmbhBuchhalter(d.buchhaltung, d.angaben, bis);
    return { falsch: b.ordneZwischenstand(), saetze: b.journal.saetze, abschluss: null, hinweise: b.hinweise };
  }
  const b = new Buchhalter(d.holding, bis);
  return { falsch: b.ordneZwischenstand(), saetze: b.journal.saetze, abschluss: null, hinweise: b.merk.hinweise };
}

/** Zeitliche Reihenfolge, Abschlussbuchungen am Ende. Gleiche Tage bleiben in der Reihenfolge des Buchens. */
function erstelleJournal(saetze: readonly Buchungssatz[]): Journalzeile[] {
  return [...saetze]
    .sort((a, b) => Number(a.abschluss) - Number(b.abschluss) || (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0))
    .map((s, i) => ({ nr: i + 1, ...s }));
}

/** Baut jedes Konto nur aus Anfangssaldo und Journal auf, unabhängig von den Salden des Abschlusses. */
function erstelleKontoblaetter(plan: ReadonlyMap<string, Konto>, anfang: ReadonlyMap<string, Cent>, journal: readonly Journalzeile[]): Kontoblatt[] {
  return [...plan.values()].flatMap((k): Kontoblatt[] => {
    const start = anfang.get(k.nummer) ?? 0;
    const anfangCent = k.art === "aktiv" ? start : 0 - start;
    let saldoCent = anfangCent;
    const zeilen = journal.filter((z) => z.soll === k.nummer || z.haben === k.nummer).map((z) => {
      const imSoll = z.soll === k.nummer;
      saldoCent += imSoll ? z.betragCent : -z.betragCent;
      return { nr: z.nr, datum: z.datum, text: z.text, gegenkonto: imSoll ? z.haben : z.soll, sollCent: imSoll ? z.betragCent : 0, habenCent: imSoll ? 0 : z.betragCent, saldoCent, herkunft: z.herkunft };
    });
    if (anfangCent === 0 && zeilen.length === 0) return [];
    return [{
      konto: k.nummer, name: k.name, art: k.art, zeile: schluesselVon(k), anfangCent, zeilen,
      sollCent: summe(zeilen.map((z) => z.sollCent)), habenCent: summe(zeilen.map((z) => z.habenCent)), endeCent: saldoCent,
    }];
  });
}

interface Vorjahreswerte {
  zeilen: ReadonlyMap<string, { text: string; betragCent: Cent }>;
  guvBekannt: boolean;
}

/** Nur die Anfangssalden sind bekannt, also die Bilanz des Vorjahres, aber nicht die Gewinn- und Verlustrechnung. */
function ausSalden(d: Jahresdateien): Vorjahreswerte {
  const zeilen = new Map<string, { text: string; betragCent: Cent }>();
  const plan = planDer(d);
  const texte = d.art === "gmbh" ? { aktiva: GMBH_AKTIVA, passiva: GMBH_PASSIVA } : { aktiva: AKTIVA, passiva: PASSIVA };
  const salden = saldenDer(d);
  // Bei einer UG mit Rücklage ist 2030 schon um die Einstellung gekürzt. Vortrag und Ergebnis lassen sich dann nicht trennen.
  const zusammen = firmaDer(d).rechtsform === "ug" && (salden.get("2015") ?? 0) > 0;
  for (const [nummer, cent] of salden) {
    const k = plan.get(nummer);
    if (!k) continue;
    const ergebnis = nummer === "2020" || nummer === "2030";
    const schluessel = zusammen && ergebnis ? BILANZGEWINN : schluesselVon(k);
    const text = zusammen && ergebnis ? "Bilanzgewinn" : (texte[k.art === "aktiv" ? "aktiva" : "passiva"] as Readonly<Record<string, string>>)[k.posten] ?? k.name;
    const bisher = zeilen.get(schluessel)?.betragCent ?? 0;
    zeilen.set(schluessel, { text, betragCent: bisher + cent });
  }
  return { zeilen, guvBekannt: false };
}

export const istGruendungsjahr = (d: Jahresdateien): boolean => (d.art === "gmbh" ? d.angaben : d.holding).gruendung !== null;

/** Die Eröffnungswerte müssen die Schlusswerte des Vorjahres sein (§ 252 Abs. 1 Nr. 1 HGB). */
function ausDateien(d: Jahresdateien, vorjahr: Jahresdateien): Vorjahreswerte {
  const jahr = jahrDer(d);
  if (vorjahr.art !== d.art || jahrDer(vorjahr) !== jahr - 1) throw new SteuernFehler(`Die Dateien des Vorjahres müssen für ${jahr - 1} und dieselbe Art von Gesellschaft sein.`);
  if (istGruendungsjahr(vorjahr)) throw new SteuernFehler(`${jahr - 1} ist das Jahr der Gründung. Bücher gibt es dafür noch nicht, auch nicht mit „--vorjahr“. Lass „--vorjahr“ weg: Dann rechnet „buecher“ ${jahr} mit den Anfangswerten aus „vorjahr“. Ob sie zum Abschluss ${jahr - 1} passen, prüft das Programm dann nicht.`);
  const b = berechneBuecher(vorjahr);
  const abschluss = vorjahr.art === "gmbh" ? berechneGmbh(vorjahr.buchhaltung, vorjahr.angaben) : berechneHolding(vorjahr.holding);
  const schluss = new Map(Object.entries(abschluss.folgejahr.vorjahr["salden"] as Record<string, string>).map(([konto, text]) => [konto, leseBetrag(text) ?? 0]));
  const anfang = saldenDer(d);
  const namen = new Map([...planDer(vorjahr), ...planDer(d)]);
  const anders = [...new Set([...schluss.keys(), ...anfang.keys()])].sort().filter((k) => (schluss.get(k) ?? 0) !== (anfang.get(k) ?? 0));
  if (anders.length > 0) {
    throw new SteuernFehler([
      ...anders.map((k) => `Konto ${k} (${namen.get(k)?.name ?? "unbekannt"}): Schluss ${jahr - 1} ${alsText(schluss.get(k) ?? 0)}, Anfang ${jahr} ${alsText(anfang.get(k) ?? 0)}.`),
      `Die Anfangswerte ${jahr} müssen die Schlusswerte ${jahr - 1} sein (§ 252 Abs. 1 Nr. 1 HGB). Entweder hat sich der Abschluss ${jahr - 1} geändert oder „vorjahr“ in der Datei für ${jahr} stimmt nicht.`,
    ]);
  }
  return { zeilen: new Map([...b.aktiva, ...b.passiva, ...b.guv].map((z) => [z.schluessel, { text: z.text, betragCent: z.betragCent }])), guvBekannt: true };
}

/** Jede Zeile ist die Summe ihrer Konten. Nur das Ergebnis kommt zusätzlich aus der Gewinn- und Verlustrechnung. */
function erstelleZeilen(d: Jahresdateien, blaetter: Kontoblatt[], abschluss: Lauf["abschluss"], vorjahr: Vorjahreswerte): Pick<Buecher, "aktiva" | "passiva" | "guv" | "ergebnisCent"> {
  const plan = planDer(d);
  const gliederung: Readonly<Record<string, Readonly<Record<string, string>>>> = d.art === "gmbh" ? { aktiva: GMBH_AKTIVA, passiva: GMBH_PASSIVA, guv: GMBH_GUV } : { aktiva: AKTIVA, passiva: PASSIVA, guv: { ...GUV, ...(d.holding.depot ? DEPOT_GUV : {}) } };
  // Was nicht eingefordert ist, ist im Posten A.I abgezogen. Er heißt dann anders (§ 272 Abs. 1 HGB).
  const offen = [blaetter.find((b) => b.konto === NICHT_EINGEFORDERT)?.endeCent ?? 0, saldenDer(d).get(NICHT_EINGEFORDERT) ?? 0].map((x) => x !== 0);
  const kapital = offen[0] && offen[1] ? "Eingefordertes Kapital" : offen[0] || offen[1] ? "Gezeichnetes oder eingefordertes Kapital" : null;
  const texte: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(gliederung)
    .flatMap(([teil, liste]) => Object.entries(liste).map(([posten, text]) => [`${teil}:${posten}`, text])));
  const ergebnisCent = 0 - summe(blaetter.filter((b) => b.art === "ertrag" || b.art === "aufwand").map((b) => b.endeCent));
  const mitBilanzgewinn = (abschluss?.einstellungRuecklageCent ?? 0) > 0;
  // Eine UG mit Rücklage weist Vortrag und Ergebnis zusammen aus. Wechselt das zum Vorjahr, wäre 0,00 dort falsch.
  const vorjahrMitBilanzgewinn = vorjahr.zeilen.has(BILANZGEWINN);
  const andereZeile = (schluessel: string): string | null => {
    if (vorjahr.zeilen.has(schluessel)) return null;
    if (vorjahrMitBilanzgewinn && (schluessel === "passiva:A.IV" || schluessel === "passiva:A.V")) return "im Bilanzgewinn enthalten";
    return schluessel === BILANZGEWINN && (vorjahr.zeilen.has("passiva:A.IV") || vorjahr.zeilen.has("passiva:A.V")) ? "im Vortrag und im Ergebnis enthalten" : null;
  };
  for (const b of blaetter) {
    if (["2020", "2040"].includes(b.konto) && mitBilanzgewinn) b.zeile = BILANZGEWINN;
    // Solange das Ergebnis des Vorjahres nicht vorgetragen ist, gehört es zum Vortrag, nicht zum Ergebnis dieses Jahres.
    else if (b.konto === "2030") b.zeile = mitBilanzgewinn ? BILANZGEWINN : "passiva:A.IV";
  }
  const zeile = (schluessel: string): Abschlusszeile => {
    const konten = blaetter.filter((b) => b.zeile === schluessel && b.endeCent !== 0).map((b) => ({ konto: b.konto, name: b.name, betragCent: sichtbar(plan.get(b.konto) as Konto, b.endeCent) }));
    const ausGuvCent = schluessel === BILANZGEWINN ? (mitBilanzgewinn ? ergebnisCent : 0) : schluessel === "passiva:A.V" && !mitBilanzgewinn ? ergebnisCent : 0;
    const vorjahrText = andereZeile(schluessel);
    const bekannt = vorjahrText === null && (vorjahr.guvBekannt || !schluessel.startsWith("guv:"));
    return {
      schluessel, posten: schluessel === BILANZGEWINN ? "A.IV" : schluessel.slice(schluessel.indexOf(":") + 1), text: (schluessel === "passiva:A.I" ? kapital : null) ?? texte[schluessel] ?? "Bilanzgewinn",
      betragCent: summe([...konten.map((k) => k.betragCent), ausGuvCent]), vorjahrCent: bekannt ? vorjahr.zeilen.get(schluessel)?.betragCent ?? 0 : null, vorjahrText, konten, ausGuvCent,
    };
  };
  const teil = (name: string): Abschlusszeile[] => {
    const schluessel = Object.keys(texte).filter((s) => s.startsWith(`${name}:`)).sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
    if (name === "passiva") schluessel.splice(schluessel.indexOf("passiva:A.V") + 1, 0, BILANZGEWINN);
    // Ein Posten ohne Betrag entfällt nur, wenn er auch im Vorjahr leer war (§ 265 Abs. 8 HGB).
    return schluessel.map(zeile).filter((z) => z.betragCent !== 0 || (z.vorjahrCent ?? 0) !== 0 || z.konten.length > 0).map((z) => (abschluss === null && z.schluessel === "passiva:A.V" ? { ...z, text: "Vorläufiges Ergebnis" } : benenne(z)));
  };
  return { aktiva: teil("aktiva"), passiva: teil("passiva"), guv: teil("guv"), ergebnisCent };
}

/** Gewinn und Verlust heißen verschieden. Wechselt das Vorzeichen zum Vorjahr, stehen beide Namen da. */
function benenne(z: Abschlusszeile): Abschlusszeile {
  const namen = ({ "passiva:A.IV": ["Gewinnvortrag", "Verlustvortrag"], "passiva:A.V": ["Jahresüberschuss", "Jahresfehlbetrag"], [BILANZGEWINN]: ["Bilanzgewinn", "Bilanzverlust"] } as Record<string, [string, string]>)[z.schluessel];
  if (!namen) return z;
  const werte = [z.betragCent, z.vorjahrCent ?? 0].filter((w) => w !== 0);
  const [gewinn, verlust] = [werte.some((w) => w > 0), werte.some((w) => w < 0)];
  return { ...z, text: gewinn && verlust ? namen.join(" oder ") : verlust ? namen[1] : namen[0] };
}

function sammleBelege(journal: readonly Journalzeile[]): Belegzeile[] {
  const zeilen = new Map<string, Belegzeile>();
  for (const z of journal) {
    const berechnet = z.herkunft.art === "programm";
    // Berechnete Sätze haben keine gemeinsame Quelle, jeder steht für sich.
    const schluessel = berechnet ? `programm ${z.nr}` : `${z.herkunft.art} ${z.herkunft.id}`;
    const zeile = zeilen.get(schluessel) ?? { herkunft: berechnet ? { ...z.herkunft, text: z.text } : z.herkunft, datum: z.datum, stand: berechnet ? "berechnet" : z.herkunft.beleg === null ? "fehlt" : "genannt", nummern: [], konten: [] };
    zeile.nummern.push(z.nr);
    zeile.konten = [...new Set([...zeile.konten, z.soll, z.haben])];
    if (z.datum < zeile.datum) zeile.datum = z.datum;
    zeilen.set(schluessel, zeile);
  }
  return [...zeilen.values()];
}

/** Bank laut Auszug gegen Konto 1500, an jedem Tag, für den die Datei einen Stand nennt. */
function pruefeGeld(d: Jahresdateien, bank: Kontoblatt | undefined, stand: Tag): Buchpruefung[] {
  const offen = (was: string, text: string): Buchpruefung => ({ thema: "geld", was, stand: "offen", text, unterschiedCent: null, konten: ["1500"] });
  const quellen = d.art === "gmbh" ? d.angaben.geldkonten : [{ name: "Bank", staende: d.holding.kontostaende }];
  const tage = [...new Set(quellen.flatMap((k) => k.staende.map((s) => s.datum)))].filter((t) => t <= stand).sort();
  // Die Änderung steht ersatzweise am 31.12. Davor wäre jeder Vergleich falsch.
  const ohneTag = d.art === "gmbh" ? d.angaben.darlehen.filter((x) => x.bewegungen === null && x.jahresende !== x.vorjahr).map((x) => x.name) : [];
  const ergebnis = tage.map((t): Buchpruefung => {
    const was = `Geld am ${tagAlsText(t)}`;
    const fehlt = quellen.filter((k) => !k.staende.some((s) => s.datum === t)).map((k) => k.name);
    if (fehlt.length > 0) return offen(was, `Nicht geprüft: Für ${fehlt.join(", ")} fehlt der Stand an diesem Tag.`);
    if (ohneTag.length > 0 && t < tag(jahrDer(d), 12, 31)) return offen(was, `Nicht geprüft: Bei „${ohneTag.join("“, „")}“ fehlen die Tage der Zahlungen („bewegungen“).`);
    const laut = summe(quellen.flatMap((k) => k.staende.filter((s) => s.datum === t).map((s) => s.betrag)));
    const belege = quellen.flatMap((k) => k.staende.filter((s) => s.datum === t).flatMap((s) => s.beleg ?? []));
    const gebucht = bank?.zeilen.filter((z) => z.datum <= t).at(-1)?.saldoCent ?? bank?.anfangCent ?? 0;
    return laut === gebucht
      ? { thema: "geld", was, stand: "passt", text: `${alsText(laut)}, laut Datei und laut Konto 1500.`, unterschiedCent: null, konten: ["1500"], belege }
      : { thema: "geld", was, stand: "passt-nicht", text: `Laut Datei ${alsText(laut)}, laut Konto 1500 ${alsText(gebucht)}. Es fehlt eine Zahlung, eine ist doppelt oder ein Datum ist falsch.`, unterschiedCent: laut - gebucht, konten: ["1500"], belege };
  });
  if (!tage.includes(stand)) ergebnis.push(offen(`Geld am ${tagAlsText(stand)}`, `Nicht geprüft: Die Datei nennt keinen Stand für diesen Tag (${d.art === "gmbh" ? "„staende“ unter „geldkonten“" : "„kontostaende“"}).`));
  return ergebnis;
}

/** Steht nur am Jahresende fest, solange nichts darauf gezahlt ist. */
const fehltEinlage = (d: Jahresdateien): string[] => ((d.art === "gmbh" ? d.angaben : d.holding).einlagen?.eingefordert ? ["Neu eingefordertes Stammkapital: Es zählt hier erst ab der ersten Zahlung, ohne Zahlung erst am 31.12."] : []);

const FEHLT_GMBH = [
  "Abschreibungen, außer bei Anlagen, die schon weg sind",
  "Inventur: Gekaufte Ware zählt ganz als Kosten, der Bestand ist noch der vom Jahresanfang",
  "Abgrenzungen: Rechnungen für längere Zeiträume zählen ganz an einem Tag, Teile aus dem Vorjahr noch gar nicht",
  "Rückstellungen: Sie stehen wie am Jahresanfang. Kosten, für die es schon eine gibt, mindern das Ergebnis vorerst noch einmal",
  "Steuern des Jahres: Im Ergebnis stehen nur die Vorauszahlungen",
];
const FEHLT_HOLDING = [
  "Abschreibungen auf Beteiligungen und neu eingeforderte Einlagen",
  "Abgrenzungen und die Rückstellung für den Jahresabschluss",
  "Rechnungen, die vor dem Rechnungstag bezahlt sind: Sie zählen schon am Tag der Zahlung als Kosten",
  "Steuern des Jahres: Einbehaltene Steuer und Vorauszahlungen stehen als Forderung, nicht im Ergebnis",
];

const FEHLT_DEPOT = "Depot: Kurse vom Jahresende, also Abschreibungen und Zuschreibungen, und Zinsen aus Anleihen, die noch nicht gezahlt sind";

/** Ein überzogenes Konto ist im Jahr normal. Ob der Betrag stimmt, zeigt der Kontostand, nicht das Vorzeichen. */
const ueberzogen = (bank: Kontoblatt | undefined, stand: Tag): string[] => (bank && bank.endeCent < 0
  ? [`Das Geld auf Konto 1500 ist am ${tagAlsText(stand)} im Minus: ${alsText(bank.endeCent)}. Es steht hier mit Minus beim Vermögen. Ist das Konto laut Auszug nicht überzogen, fehlt eine Buchung oder ein Datum ist falsch.`]
  : []);

const STEUERN_VORJAHRE = new Set(Object.values(STEUERKONTEN).flatMap((k) => [k.forderung, k.rueckstellung]));

/** Konten, deren Saldo auf der falschen Seite steht */
function falscheKonten(d: Jahresdateien, falsch: readonly string[]): Buchpruefung[] {
  return falsch.map((k): Buchpruefung => {
    const kopf = { thema: "buchfuehrung", was: `Konto ${k} (${planDer(d).get(k)?.name})`, unterschiedCent: null, konten: [k] } as const;
    // Ein Bescheid über der Rückstellung ist richtig gebucht. Der Unterschied wird erst mit „steuernErledigt“ zu Aufwand oder Ertrag.
    if (d.art === "gmbh" && STEUERN_VORJAHRE.has(k)) {
      return { ...kopf, konten: [k], stand: "offen", text: "Für frühere Jahre ist mehr geflossen, als am Jahresanfang in der Bilanz stand. Sind alle Bescheide für frühere Jahre da und bezahlt oder erstattet, trag „steuernErledigt“: true ein. Dann steht der Unterschied im Ergebnis. Kommt noch ein Bescheid, vergleiche die Zahlungen mit denen, die du schon hast." };
    }
    return { ...kopf, konten: [k], stand: "passt-nicht", text: "Der Saldo steht auf der falschen Seite. Bitte die Buchungen auf dem Kontoblatt prüfen." };
  });
}

/**
 * Journal, Kontoblätter, Bilanz und GuV mit Vorjahr und Prüfungen. Mit `stand` ohne Abschlussbuchungen, sonst das ganze Jahr.
 * `nachGruendung`: Das Vorjahr ist das Jahr der Gründung, seine Dateien fehlen also nicht, lassen sich hier aber nicht vergleichen.
 */
export function berechneBuecher(d: Jahresdateien, { stand: gewuenscht = null, vorjahr = null, nachGruendung = false }: { stand?: Tag | null; vorjahr?: Jahresdateien | null; nachGruendung?: boolean } = {}): Buecher {
  const jahr = jahrDer(d);
  ladeWissen("buecher", jahr);
  if (gewuenscht !== null && jahrVon(gewuenscht) !== jahr) throw new SteuernFehler(`Der Zwischenstand muss in ${jahr} liegen, nicht ${jahrVon(gewuenscht)}.`);
  // Im Gründungsjahr gibt es kein Vorjahr und keinen Stand am 01.01. Beides stünde hier falsch da.
  if (istGruendungsjahr(d)) throw new SteuernFehler(`${jahr} ist das Jahr der Gründung. Bücher und Zwischenstand gibt es dafür noch nicht, auch nicht als Vorjahr. Den Abschluss mit allen Konten liefert „pnpm steuern ${d.art} … --saldenliste“.`);
  const stand = gewuenscht ?? tag(jahr, 12, 31);
  const { saetze, abschluss, falsch, hinweise } = bucheJahr(d, gewuenscht);
  const firma = firmaDer(d);
  const journal = erstelleJournal(saetze);
  const konten = erstelleKontoblaetter(planDer(d), saldenDer(d), journal);
  const vergleich = vorjahr ? ausDateien(d, vorjahr) : ausSalden(d);
  const teile = erstelleZeilen(d, konten, abschluss, vergleich);
  const summen = (["aktiva", "passiva"] as const).map((t) => [summe(teile[t].map((z) => z.betragCent)), summe(teile[t].map((z) => z.vorjahrCent ?? 0))] as const);
  const [[summeCent, summeVorjahrCent], [summePassiva, summePassivaVorjahr]] = summen as [readonly [Cent, Cent], readonly [Cent, Cent]];
  if (summeCent !== summePassiva || summeVorjahrCent !== summePassivaVorjahr) throw new SteuernFehler("Interner Fehler: Die Bilanz aus den Kontoblättern geht nicht auf.");
  if (abschluss) gleicheAb(abschluss, konten, teile, summeCent);

  const belege = sammleBelege(journal);
  const ohneBeleg = belege.filter((b) => b.stand === "fehlt").length;
  const mitBeleg = belege.filter((b) => b.stand === "genannt").length;
  const umsatz = [summe(journal.map((z) => z.betragCent)), summe(konten.map((k) => k.sollCent)), summe(konten.map((k) => k.habenCent))];
  if (umsatz[0] !== umsatz[1] || umsatz[0] !== umsatz[2]) throw new SteuernFehler("Interner Fehler: Journal und Kontoblätter sind nicht gleich.");
  const bank = konten.find((k) => k.konto === "1500");
  const umsatzsteuer = gleicheUmsatzsteuerAb(d, journal, konten, stand, gewuenscht !== null);
  const pruefungen: Buchpruefung[] = [
    { thema: "buchfuehrung", was: "Soll gleich Haben", stand: "passt", text: `Im Journal und auf den Konten je ${alsText(umsatz[0] ?? 0)}.`, unterschiedCent: null, konten: [] },
    { thema: "buchfuehrung", was: "Vermögen gleich Kapital und Schulden", stand: "passt", text: `Je ${alsText(summeCent)}.`, unterschiedCent: null, konten: [] },
    ...falscheKonten(d, falsch.filter((k) => k !== "1500")),
    vorjahr
      ? { thema: "vorjahr", was: `Anfang ${jahr} gleich Schluss ${jahr - 1}`, stand: "passt", text: `Alle Konten, gerechnet aus den Dateien für ${jahr - 1}.`, unterschiedCent: null, konten: [] }
      : { thema: "vorjahr", was: `Anfang ${jahr} gleich Schluss ${jahr - 1}`, stand: "offen", text: `Nicht geprüft: ${nachGruendung ? `${jahr - 1} ist das Jahr der Gründung. Bücher gibt es dafür noch nicht, deshalb vergleicht das Programm die Anfangswerte nicht` : `Die Dateien für ${jahr - 1} sind nicht dabei. War ${jahr - 1} das Jahr der Gründung, ist das richtig so, denn dafür gibt es noch keine Bücher`}. Die Bilanz zeigt die Werte aus „vorjahr“, die Gewinn- und Verlustrechnung des Vorjahres ist nicht bekannt.`, unterschiedCent: null, konten: [] },
    ...pruefeGeld(d, bank, stand),
    ...(abschluss ? stimmeSteuernAb(abschluss, konten, journal) : [{ thema: "steuer", was: "Steuererklärung", stand: "offen", text: "Nicht geprüft: Steuern rechnet erst der Abschluss für das ganze Jahr.", unterschiedCent: null, konten: [] } satisfies Buchpruefung]),
    ...umsatzsteuer.pruefungen,
    ohneBeleg === 0
      ? { thema: "belege", was: "Belege", stand: "passt", text: `Alle ${mitBeleg} Einträge nennen einen Beleg. Ob er dazu passt, ist nicht geprüft.`, unterschiedCent: null, konten: [] }
      : { thema: "belege", was: "Belege", stand: "offen", text: `${ohneBeleg} von ${ohneBeleg + mitBeleg} Einträgen nennen keinen Beleg. Zu jeder Buchung gehört einer, zur Not ein selbst geschriebener.`, unterschiedCent: null, konten: [] },
  ];

  return {
    art: "buecher", gesellschaft: d.art, jahr, firma: firma.name, stand, zwischenstand: gewuenscht !== null,
    aktiva: teile.aktiva, passiva: teile.passiva, summeCent, summeVorjahrCent, guv: teile.guv, ergebnisCent: teile.ergebnisCent,
    ergebnisVorjahrCent: vergleich.guvBekannt ? summe(teile.guv.map((z) => z.vorjahrCent ?? 0)) : null,
    vorjahr: vorjahr ? "dateien" : "salden",
    konten, journal, belege, pruefungen, umsatzsteuer: umsatzsteuer.zeilen, umsatzsteuerHinweis: umsatzsteuer.hinweis,
    fehltNoch: gewuenscht === null ? [] : [...(d.art === "gmbh" ? FEHLT_GMBH : [...FEHLT_HOLDING, ...(d.holding.depot ? [FEHLT_DEPOT] : [])]), ...fehltEinlage(d)],
    hinweise: [...d.hinweise, ...(gewuenscht === null ? [] : [...ueberzogen(bank, stand), ...kapitalhinweise(d, teile, konten)]), ...hinweise],
    nichtUnterstuetzt: BUECHER_NICHT_UNTERSTUETZT,
  };
}

/** Dieselben Zahlen wie im Abschluss, auf einem zweiten Weg gerechnet */
function gleicheAb(abschluss: Gmbhabschluss | Holdingabschluss, konten: readonly Kontoblatt[], teile: Pick<Buecher, "aktiva" | "passiva" | "guv" | "ergebnisCent">, summeCent: Cent): void {
  const salden = new Map(abschluss.saldenliste.map((s) => [s.konto, s.saldoCent]));
  const werte = (zeilen: readonly { posten: string; betragCent: Cent }[]): string => zeilen.filter((z) => z.betragCent !== 0).map((z) => `${z.posten}=${z.betragCent}`).sort().join();
  const gleich = konten.every((k) => k.endeCent === (salden.get(k.konto) ?? 0)) && abschluss.saldenliste.every((s) => konten.some((k) => k.konto === s.konto))
    && teile.ergebnisCent === abschluss.jahresergebnisCent && summeCent === abschluss.bilanz.summeCent
    && werte(teile.aktiva) === werte(abschluss.bilanz.aktiva) && werte(teile.passiva) === werte(abschluss.bilanz.passiva) && werte(teile.guv) === werte(abschluss.guv);
  if (!gleich) throw new SteuernFehler("Interner Fehler: Kontoblätter und Abschluss sind nicht gleich.");
}

/** Dieselben Warnungen wie im Abschluss. Vorläufige Zahlen brechen aber nicht ab, sonst ließe sich die Ursache nicht suchen. */
function kapitalhinweise(d: Jahresdateien, { passiva }: Pick<Buecher, "passiva">, konten: readonly Kontoblatt[]): string[] {
  const posten = (...namen: string[]): Cent => summe(passiva.filter((z) => namen.includes(z.posten)).map((z) => z.betragCent));
  // Im Posten A.I ist abgezogen, was nicht eingefordert ist.
  const { stammkapital, nichtEingefordert } = einlagenstand((k) => 0 - (konten.find((x) => x.konto === k)?.endeCent ?? 0));
  const angaben = { jahr: jahrDer(d), rechtsform: firmaDer(d).rechtsform, stammkapital, nichtEingefordert, ruecklage: posten("A.III") };
  // Ein zu kleines Stammkapital ist ein Fehler in der Datei und bricht ab.
  pruefeKapital({ ...angaben, eigenkapital: stammkapital - nichtEingefordert });
  try {
    return pruefeKapital({ ...angaben, eigenkapital: posten("A.I", "A.II", "A.III", "A.IV", "A.V") });
  } catch (fehler) {
    if (fehler instanceof SteuernFehler) return [`Nach den vorläufigen Zahlen: ${fehler.message}`];
    throw fehler;
  }
}
