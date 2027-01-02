import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import type { Gmbhabschluss } from "../gmbh/abschluss.ts";
import type { Holdingabschluss } from "../holding/abschluss.ts";
import type { Eintragungsschluessel } from "../holding/ausfuellhilfe.ts";
import { NICHT_ABZIEHBARE_ABSCHREIBUNG } from "../holding/konten.ts";
import { vomHundert } from "../holding/steuern.ts";
import type { Journalzeile, Kontoblatt, Buchpruefung } from "./format.ts";

const KONTEN = {
  gmbh: { steuern: { koerperschaftsteuer: "7600", solidaritaetszuschlag: "7610", gewerbesteuer: "7620" }, vorjahre: "7630", nichtAbziehbar: ["6490", "6391", "7115", "7125", "7135"] },
  holding: { steuern: { koerperschaftsteuer: "4400", solidaritaetszuschlag: "4410", gewerbesteuer: "4420" }, vorjahre: "4430", nichtAbziehbar: ["4190", "4315", "4325", "4335"] },
} as const;

const ZUSAMMEN = "Gewinne und Verluste mit Aktien und Fonds stehen auf denselben Konten. Einzeln zeigt sie der Jahresabschluss.";

/** Was die Konten zu einer Zeile sagen. `konten: null`: Die Zahl kommt nicht aus den Konten. */
type Gegenprobe = { konten: string[]; cent: Cent; spielraum?: Cent } | { konten: null; text: string };

/** Rechnet jede Zeile der Steuererklärung noch einmal nur aus den Kontoblättern und vergleicht. */
export function stimmeSteuernAb(abschluss: Gmbhabschluss | Holdingabschluss, blaetter: readonly Kontoblatt[], journal: readonly Journalzeile[]): Buchpruefung[] {
  const k = KONTEN[abschluss.art];
  const { jahr } = abschluss;
  const blatt = new Map(blaetter.map((b) => [b.konto, b]));
  /** Aufwand und Vermögen im Soll positiv, Erträge im Haben positiv */
  const saldo = (konto: string): Cent => {
    const b = blatt.get(konto);
    if (!b || b.endeCent === 0) return 0;
    return b.art === "aktiv" || b.art === "aufwand" ? b.endeCent : -b.endeCent;
  };
  const erfolg = blaetter.filter((b) => b.art === "ertrag" || b.art === "aufwand");
  const ertragskonten = new Set(erfolg.filter((b) => b.art === "ertrag").map((b) => b.konto));
  const ergebnis = 0 - summe(erfolg.map((b) => b.endeCent));
  const steuern = Object.values(k.steuern);
  const mit = (konten: readonly string[], cent: Cent, spielraum = 0): Gegenprobe => ({ konten: konten.filter((x) => blatt.has(x)), cent, spielraum });
  const ohne = (text: string): Gegenprobe => ({ konten: null, text });
  const pauschal = (cent: Cent, wert: string): Cent => vomHundert(cent, ladeWissen("koerperschaftsteuer", jahr).wert(wert));
  /** Einbehalten heißt: Forderung an das Finanzamt gegen einen Ertrag. Vorauszahlungen gehen gegen die Bank, die Steuer auf eine Vorabpauschale auch. */
  const einbehalten = (konto: string): Gegenprobe => mit([konto], summe(journal.filter((z) => z.soll === konto && (ertragskonten.has(z.haben) || z.herkunft.id.startsWith("depot."))).map((z) => z.betragCent)));
  // Nur die Holding hat Dividenden, Anteilsverkäufe und Abschreibungen auf Beteiligungen. Bei der GmbH bedeuten dieselben Nummern etwas anderes.
  const holding = abschluss.art === "holding";
  const nurHolding = (konten: readonly string[]): readonly string[] => (holding ? konten : []);
  const [verkauf, dividenden] = [nurHolding(["3100", "4010", "4000"]), nurHolding(["3010"])];
  const steuerfrei = summe(dividenden.map(saldo));
  const verkaufGesamt = holding ? saldo("3100") - saldo("4010") - saldo("4000") : 0;
  const zeile = (s: Eintragungsschluessel): Cent => abschluss.ausfuellhilfe.find((e) => e.schluessel === s)?.betragCent ?? 0;
  // Steuerfreies steht dort ohne Minus, mindert aber das Einkommen.
  const mindert = (s: Eintragungsschluessel): boolean => s === "dividenden" || s === "verkaufsgewinn" || s === "depotAktiengewinn";
  const ausFonds: readonly Eintragungsschluessel[] = ["fondsVorabpauschalen", "fondsVerrechnet", "fondsTeilfreistellung"];
  const ausGk = summe(abschluss.ausfuellhilfe.filter((e) => (e.vordruck === "Anlage GK" && e.schluessel !== "ergebnis") || ausFonds.includes(e.schluessel)).map((e) => (mindert(e.schluessel) ? -e.betragCent : e.betragCent)));
  // Je Beteiligung wird einzeln gerundet, höchstens ein Cent je Dividende.
  const jeDividende = journal.filter((z) => z.haben === "3010").length;

  const proben: Readonly<Record<Eintragungsschluessel, () => Gegenprobe>> = {
    ergebnis: () => mit(erfolg.map((b) => b.konto), ergebnis),
    dividenden: () => mit(dividenden, steuerfrei),
    dividendenPauschal: () => mit(dividenden, pauschal(steuerfrei, "nichtAbziehbarDividende"), jeDividende),
    // Gewinn und Verlust stehen je in einer Zeile, auf den Konten ist nur beides zusammen zu sehen.
    verkaufsgewinn: () => mit(verkauf, verkaufGesamt + zeile("verkaufsverlust")),
    verkaufsverlust: () => mit(verkauf, zeile("verkaufsgewinn") - verkaufGesamt),
    verkaufsgewinnPauschal: () => mit(verkauf, pauschal(verkaufGesamt + zeile("verkaufsverlust"), "nichtAbziehbarVerkauf")),
    abschreibung: () => mit(nurHolding(NICHT_ABZIEHBARE_ABSCHREIBUNG), summe(nurHolding(NICHT_ABZIEHBARE_ABSCHREIBUNG).map(saldo))),
    steuernJahr: () => mit(steuern, summe(steuern.map(saldo))),
    steuernVorjahre: () => mit([k.vorjahre], saldo(k.vorjahre)),
    nichtAbziehbar: () => mit(k.nichtAbziehbar, summe(k.nichtAbziehbar.map(saldo))),
    abgrenzung: () => ohne("Unterschied zwischen Handelsbilanz und Steuer. Er steht nur in der Steuererklärung, nicht auf einem Konto."),
    verlustvortrag: () => ohne("Vortrag laut Bescheid, fortgeschrieben mit dem Einkommen dieses Jahres. Vergleiche ihn mit dem Bescheid."),
    kapitalertragsteuer: () => einbehalten("1400"),
    solidaritaetszuschlag: () => einbehalten("1410"),
    einlagekonto: () => ohne("Stand laut Bescheid, fortgeschrieben mit Einlagen und Ausschüttungen. Das steuerliche Einlagekonto ist kein Konto der Buchführung."),
    gewerbegewinn: () => mit(erfolg.map((b) => b.konto), ergebnis + ausGk),
    gewerbeVorBeginn: () => ohne("Berechnet aus den Kosten vor dem Beginn der Gewerbesteuer. Ein eigenes Konto dafür gibt es nicht."),
    gewerbeDividenden: () => ohne("Berechnet aus den steuerfreien Dividenden, je Beteiligung."),
    gewerbeZinsen: () => ohne("Berechnet aus den Zinsen, nach Abzug des Freibetrags."),
    gewerbeverlust: () => ohne("Vortrag laut Bescheid, höchstens bis zur gesetzlichen Grenze abgezogen."),
    depotBewertung: () => ohne("Unterschied zwischen Handelsbilanz und Steuerbilanz im Depot. Er steht auf keinem Konto."),
    depotAktiengewinn: () => ohne(ZUSAMMEN),
    depotAktiengewinnPauschal: () => ohne(ZUSAMMEN),
    depotAktienverlust: () => ohne(ZUSAMMEN),
    fondsVorabpauschalen: () => ohne("Berechnet aus den Preisen des Fonds im Vorjahr. Es fließt kein Geld, deshalb gibt es kein Konto."),
    fondsVerrechnet: () => ohne("Berechnet aus schon versteuerten Vorabpauschalen. Sie stehen nur in der Steuerbilanz."),
    fondsTeilfreistellung: () => ohne("Berechnet aus den Erträgen je Fonds und seiner Art."),
    steuernAusland: () => mit(nurHolding(["4440", "4445"]), summe(nurHolding(["4440", "4445"]).map(saldo))),
    auslandEinkuenfte: () => ohne("Berechnet aus den Dividenden je Land, nach Kosten."),
    auslandSteuer: () => ohne("Laut Abrechnung der Bank und Steuerabkommen."),
    gewerbeTeilfreistellung: () => ohne("Die Hälfte der Teilfreistellung der Fonds."),
  };

  const vergleiche = (was: string, erklaert: Cent, probe: Gegenprobe): Buchpruefung => {
    if (probe.konten === null) return { thema: "steuer", was, stand: "ohne-konto", text: probe.text, unterschiedCent: null, konten: [] };
    const unterschied = erklaert - probe.cent;
    return Math.abs(unterschied) <= (probe.spielraum ?? 0)
      ? { thema: "steuer", was, stand: "passt", text: `${alsText(erklaert)}, auch laut Konten.`, unterschiedCent: null, konten: probe.konten }
      : { thema: "steuer", was, stand: "passt-nicht", text: `In der Steuererklärung ${alsText(erklaert)}, laut Konten ${alsText(probe.cent)}.`, unterschiedCent: unterschied, konten: probe.konten };
  };
  const festgesetzt = { koerperschaftsteuer: abschluss.koerperschaftsteuer.koerperschaftsteuer, solidaritaetszuschlag: abschluss.koerperschaftsteuer.solidaritaetszuschlag, gewerbesteuer: abschluss.gewerbesteuer.gewerbesteuer };
  const namen = { koerperschaftsteuer: "Körperschaftsteuer", solidaritaetszuschlag: "Solidaritätszuschlag", gewerbesteuer: "Gewerbesteuer" };
  // Zeilen mit 0 stehen nicht in der Ausfüllhilfe. Ein Saldo auf den Konten dazu wäre ein Fehler.
  const vorhanden = new Set(abschluss.ausfuellhilfe.map((e) => e.schluessel));
  const vergessen = (Object.keys(proben) as Eintragungsschluessel[]).filter((s) => !vorhanden.has(s))
    .map((s) => vergleiche(`Zeile „${s}“ fehlt in der Steuererklärung`, 0, proben[s]())).filter((p) => p.stand === "passt-nicht");
  return [
    ...vergessen,
    ...abschluss.ausfuellhilfe.map((e) => vergleiche(`${e.vordruck}: ${e.was}`, e.betragCent, proben[e.schluessel]())),
    ...(["koerperschaftsteuer", "solidaritaetszuschlag", "gewerbesteuer"] as const).map((s) => vergleiche(`${namen[s]} ${jahr}, berechnet`, festgesetzt[s], mit([k.steuern[s]], saldo(k.steuern[s])))),
  ];
}
