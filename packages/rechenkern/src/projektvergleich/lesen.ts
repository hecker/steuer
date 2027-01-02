import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, leseBetrag } from "../gemeinsam/geld.ts";
import { teileinkuenfteMoeglich } from "../ausschuettung/privat.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT, HOLDING_RECHTSFORMEN } from "../holding/format.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  type Holdingannahmen, type Krankenkasse, type Projektfirmenangaben, GMBH_INHABER, type NeueFirma, PROJEKTARTEN, PROJEKTVERGLEICH_FORMAT, PROJEKT_AUSSCHLUESSE, type Projektvergleichsdatei, VERSICHERUNGEN, VORHANDENE_AUSSCHLUESSE, type VorhandeneGmbh,
} from "./format.ts";

export const HOECHSTENS = 1_000_000_000;
const HOECHSTENS_JAHRE = 10;

/** Je Jahr ein Betrag, der erste für das Startjahr */
export function jahresbetraege(l: HoldingLeser, feld: string, jahre: number | null, negativErlaubt: boolean): Cent[] {
  const roh = l.roh(feld);
  if (!Array.isArray(roh) || roh.length === 0) {
    l.melde(`Die Liste „${feld}“ fehlt. Sie braucht je Jahr einen Betrag, z. B. ["0,00", "20000,00"].`);
    return [];
  }
  if (jahre === null && roh.length > HOECHSTENS_JAHRE) l.melde(`„${feld}“: Höchstens ${HOECHSTENS_JAHRE} Jahre.`);
  if (jahre !== null && roh.length !== jahre) l.melde(`„${feld}“ hat ${roh.length} Beträge, „gewinne“ beim Projekt hat ${jahre}. Beide brauchen gleich viele Jahre.`);
  return roh.map((wert: unknown, i) => {
    const cent = typeof wert === "string" ? leseBetrag(wert) : null;
    if (cent === null || Math.abs(cent) > HOECHSTENS || (cent < 0 && !negativErlaubt)) {
      l.melde(`„${feld}“, Jahr ${i + 1}: Nötig ist ein Betrag in Anführungszeichen ${negativErlaubt ? "" : "ab 0,00 und "}bis ${alsText(HOECHSTENS)}, z. B. "20000,00"${negativErlaubt ? ` oder "-5000,00"` : ""}.`);
      return 0;
    }
    return cent;
  });
}

function leseFirma(l: HoldingLeser, jahr: number): Projektfirmenangaben {
  const f = { rechtsform: l.auswahl("rechtsform", HOLDING_RECHTSFORMEN), stammkapital: l.groesserNull("stammkapital"), hebesatz: l.ganzeZahl("hebesatz", ladeWissen("gewerbesteuer", jahr).wert("mindesthebesatz"), 1000) };
  const mindestens = ladeWissen("jahresabschluss", jahr).wert("mindeststammkapital");
  if (f.rechtsform === "gmbh" && f.stammkapital > 0 && f.stammkapital < mindestens) l.melde(`Eine GmbH hat mindestens ${alsText(mindestens)} Stammkapital (§ 5 Abs. 1 GmbHG). Mit weniger ist es eine UG.`);
  return f;
}

/** null muss ausdrücklich dastehen. Ein vergessener Weg fiele sonst nicht auf. */
export function oderNull<T>(l: HoldingLeser, feld: string, lies: (a: HoldingLeser) => T, sonst = "Soll dieser Weg nicht gerechnet werden, null eintragen."): T | null {
  if (!l.hat(feld)) l.melde(`„${feld}“ fehlt. ${sonst}`);
  if ((l.roh(feld) ?? null) === null) return null;
  const a = l.abschnitt(feld);
  const wert = lies(a);
  a.unbekannteFelder();
  return wert;
}

export const neueFirma = (jahr: number) => (a: HoldingLeser): NeueFirma => ({ ...leseFirma(a, jahr), gruendungskosten: a.positiv("gruendungskosten"), laufendeKosten: a.positiv("laufendeKosten") });

function leseVorhandene(a: HoldingLeser, jahr: number, jahre: number): VorhandeneGmbh {
  const g = {
    ...leseFirma(a, jahr), anteil: a.prozent("anteil", 100), inhaber: a.auswahl("inhaber", GMBH_INHABER), gewinneOhneProjekt: jahresbetraege(a, "gewinneOhneProjekt", jahre, true),
    verlustvortragKoerperschaftsteuer: a.positiv("verlustvortragKoerperschaftsteuer"), verlustvortragGewerbesteuer: a.positiv("verlustvortragGewerbesteuer"), verlustInBilanz: a.positiv("verlustInBilanz"), mehrkosten: a.positiv("mehrkosten"),
    eigenesDarlehen: oderNull(a, "eigenesDarlehen", (e) => ({ betrag: e.groesserNull("betrag"), rangruecktritt: e.antwort("rangruecktritt") }), "Hast du der GmbH kein Geld geliehen, null eintragen."),
  };
  // Ein Darlehen mit Rangrücktritt zählt bei der Überschuldung nicht mit (§ 19 Abs. 2 Satz 2 InsO).
  const ungedeckt = g.verlustInBilanz - g.stammkapital - (g.eigenesDarlehen?.rangruecktritt ? g.eigenesDarlehen.betrag : 0);
  if (ungedeckt > 0) a.nur("fortfuehrungGeprueft", true, `Nicht unterstützt: In der Bilanz fehlen der GmbH ${alsText(ungedeckt)}, um ihre Schulden zu decken. Dann ist sie überschuldet, außer es ist überwiegend wahrscheinlich, dass sie die nächsten zwölf Monate weitermacht (§ 19 Abs. 2 InsO). Lass das zuerst prüfen, es gelten kurze Fristen.`);
  else a.roh("fortfuehrungGeprueft");
  if (g.anteil < EIN_PROZENT) a.melde("„anteil“ muss mindestens 1 % sein. Darunter gelten für dich andere Regeln, das wird nicht unterstützt.");
  const x = a.abschnitt("ausschluss", "vorhandeneGmbh, ausschluss");
  for (const [frage, text] of Object.entries(VORHANDENE_AUSSCHLUESSE)) {
    if (!x.antwort(frage)) continue;
    x.melde(`Nicht unterstützt: ${text}${frage === "gesellschafterwechsel" ? " Ob der Verlust bleibt, prüft der Befehl „beteiligungswechsel“. Ist er sicher weg, trag 0,00 als Verlustvortrag ein und antworte hier mit false." : ""}`);
  }
  x.unbekannteFelder();
  return g;
}

/** Nur ein Gewerbe hat einen Hebesatz. */
export function leseHebesatz(l: HoldingLeser, jahr: number): number | null {
  const frei = l.roh("art") === "freier-beruf";
  if (!l.hat("hebesatz")) l.melde("„hebesatz“ fehlt. Bei einem freien Beruf null eintragen.");
  if ((l.roh("hebesatz") ?? null) === null) {
    if (!frei) l.melde("Ein Gewerbe braucht den „hebesatz“ der Gemeinde.");
    return null;
  }
  if (frei) l.melde("Ein freier Beruf zahlt keine Gewerbesteuer. Dann gehört unter „hebesatz“ null.");
  return l.ganzeZahl("hebesatz", ladeWissen("gewerbesteuer", jahr).wert("mindesthebesatz"), 1000);
}

/** `einkuenfte`: So heißt in der Datei das Einkommen ohne Projekt oder Betrieb */
export function lesePerson(l: HoldingLeser, startjahr: number, einkuenfte: string): Projektvergleichsdatei["person"] {
  const m = l.abschnitt("person");
  const person = {
    zusammenveranlagung: m.antwort("zusammenveranlagung"), einkuenfte: m.positiv(einkuenfte), abzuege: m.positiv("abzuege"), eigenerLohn: m.antwort("eigenerLohn"),
    kinder: m.liste("kinder", (k) => ({ freibetraege: k.auswahl("freibetraege", ["voll", "halb"] as const) })), freierPauschbetrag: m.positiv("freierPauschbetrag"), teileinkuenfte: m.antwort("teileinkuenfte"),
    krankenversicherung: m.auswahl("krankenversicherung", VERSICHERUNGEN),
  };
  m.unbekannteFelder();
  const pauschbetrag = ladeWissen("ausschuettung", startjahr).wert(person.zusammenveranlagung ? "pauschbetragZusammen" : "pauschbetrag");
  if (person.freierPauschbetrag > pauschbetrag) m.melde(`„freierPauschbetrag“ darf höchstens ${alsText(pauschbetrag)} sein.`);
  if (person.einkuenfte > HOECHSTENS) m.melde(`„${einkuenfte}“ darf höchstens ${alsText(HOECHSTENS)} sein.`);
  return person;
}

/** `einnahmen`: So heißt in der Datei, was ohne Projekt oder Betrieb für den Beitrag zählt */
export function leseKrankenkasse(l: HoldingLeser, person: Projektvergleichsdatei["person"], startjahr: number, einnahmen: string): Krankenkasse | null {
  const krankenkasse = oderNull(l, "krankenkasse", (k) => {
    if (person.zusammenveranlagung) k.nur("ehepartnerPrivatVersichert", false, "Nicht unterstützt: Dein Ehepartner ist nicht gesetzlich versichert. Dann kann auch sein Einkommen für deinen Beitrag zählen (§ 240 Abs. 5 SGB V). Trag bei „krankenkasse“ null ein, dann steht nur beim Ergebnis, dass die Beiträge fehlen.");
    return {
      beitragssatzKranken: k.prozent("beitragssatzKranken", 30), mitKrankengeld: k.antwort("mitKrankengeld"), beitragssatzPflege: k.prozent("beitragssatzPflege", 10), grenze: k.groesserNull("grenzeImJahr"),
      ausschuettungenZaehlen: k.antwort("ausschuettungenZaehlen"), einnahmenOhneProjekt: k.positiv(einnahmen),
    };
  }, "Ohne Schätzung der Beiträge null eintragen.");
  if (krankenkasse && person.krankenversicherung !== "freiwillig") l.melde("„krankenkasse“ gilt nur für freiwillig gesetzlich Versicherte. Sonst null eintragen.");
  if (krankenkasse && krankenkasse.grenze < ladeWissen("projektvergleich", startjahr).wert("beitragMindestens")) l.melde("„krankenkasse“: „grenzeImJahr“ ist niedriger als das Einkommen, das die Kasse mindestens ansetzt. Nötig ist der Betrag für ein ganzes Jahr.");
  return krankenkasse;
}

export const leseHolding = (jahr: number) => (h: HoldingLeser): Holdingannahmen => {
  const holding = { ...leseFirma(h, jahr), gibtEsSchon: h.antwort("gibtEsSchon"), gruendungskosten: h.positiv("gruendungskosten"), mehrkosten: h.positiv("mehrkosten") };
  if (holding.gibtEsSchon && holding.gruendungskosten > 0) h.melde("Die Holding gibt es schon. Dann ist „gruendungskosten“ dort 0,00.");
  return holding;
};

export function leseProjektvergleich(inhalt: string): Projektvergleichsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== PROJEKTVERGLEICH_FORMAT) throw new SteuernFehler(`„format“ muss "${PROJEKTVERGLEICH_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const a = l.abschnitt("ausschluss");
  const gruende = Object.entries(PROJEKT_AUSSCHLUESSE).filter(([frage]) => a.antwort(frage)).map(([, text]) => `Nicht unterstützt: ${text}`);
  a.unbekannteFelder();
  const name = l.text("name");
  const startjahr = l.ganzeZahl("startjahr", 2000, 2100);
  if (fehler.length + gruende.length > 0) throw new SteuernFehler([...fehler, ...gruende]);
  ladeWissen("projektvergleich", startjahr); // Ein Jahr ohne Regeln bricht hier ab.

  const p = l.abschnitt("projekt");
  const art = p.auswahl("art", PROJEKTARTEN);
  const hebesatz = leseHebesatz(p, startjahr);
  const gewinne = jahresbetraege(p, "gewinne", null, true);
  if (!p.hat("verkauf")) p.melde("„verkauf“ fehlt. Ist keiner geplant, null eintragen.");
  let verkaufspreis: Cent | null = null;
  if ((p.roh("verkauf") ?? null) !== null) {
    const v = p.abschnitt("verkauf");
    verkaufspreis = v.groesserNull("preis");
    if (verkaufspreis > HOECHSTENS) v.melde(`„preis“ darf höchstens ${alsText(HOECHSTENS)} sein.`);
    v.nur("ab55OderBerufsunfaehig", false, "Nicht unterstützt: Verkauf ab 55 Jahren oder bei dauernder Berufsunfähigkeit. Selbstständige können dann weniger Steuer zahlen (§ 16 Abs. 4 und § 34 Abs. 3 EStG). Das Ergebnis wäre zu schlecht für diesen Weg.");
    v.unbekannteFelder();
  }
  p.unbekannteFelder();

  const person = lesePerson(l, startjahr, "einkuenfte");
  if (person.abzuege > person.einkuenfte) l.melde("person: „abzuege“ ist höher als „einkuenfte“. Trag höchstens so viel ein, wie heute wirklich abgezogen wird.");
  const krankenkasse = leseKrankenkasse(l, person, startjahr, "einnahmenOhneProjekt");

  const vorhandenerBetrieb = oderNull(l, "vorhandenerBetrieb", (b) => {
    const x = { art: b.auswahl("art", PROJEKTARTEN), hebesatz: leseHebesatz(b, startjahr), gewinn: b.positiv("gewinn"), mitProjektEinBetrieb: b.antwort("mitProjektEinBetrieb") };
    if (x.gewinn > person.einkuenfte) b.melde("„gewinn“ ist höher als „einkuenfte“ bei der Person. Der Gewinn muss dort enthalten sein.");
    if (!x.mitProjektEinBetrieb) return x;
    if (x.art !== "gewerbe" || art !== "gewerbe") b.melde("Nicht unterstützt: freier Beruf und Gewerbe als ein einziger Betrieb. Dann kann alles Gewerbe sein (§ 15 Abs. 3 EStG). Das klärt das Finanzamt.");
    else if (x.hebesatz !== hebesatz) b.melde("Nicht unterstützt: ein einziger Betrieb in Gemeinden mit verschiedenem Hebesatz. Die Gewerbesteuer wird dann aufgeteilt (§ 28 GewStG).");
    if (verkaufspreis !== null) b.melde("Nicht unterstützt: Verkauf des Projekts, wenn es mit deinem anderen Gewerbe ein einziger Betrieb ist. Ob es dafür die günstigere Steuer gibt, hängt davon ab, ob das Projekt ein Teilbetrieb ist (§ 16 Abs. 1 Nr. 1 EStG).");
    return x;
  }, "Hast du neben dem Projekt keinen eigenen Betrieb, null eintragen.");
  if (krankenkasse && vorhandenerBetrieb && krankenkasse.einnahmenOhneProjekt < vorhandenerBetrieb.gewinn) l.melde("„krankenkasse“: In „einnahmenOhneProjekt“ gehört auch der Gewinn aus „vorhandenerBetrieb“.");

  const e = l.abschnitt("einzelunternehmen");
  const einzelunternehmen = { laufendeKosten: e.positiv("laufendeKosten") };
  e.unbekannteFelder();
  const privatAnteil = l.prozent("privatAnteil", 100);
  const g = l.abschnitt("gehalt");
  const gehaelter = jahresbetraege(g, "jeJahr", gewinne.length, false);
  const frei = g.antwort("ohneSozialversicherung");
  if (gehaelter.some((x) => x > 0) && !frei) g.melde("Nicht unterstützt: Gehalt, auf das Sozialversicherung anfällt oder bei dem es nicht feststeht. Trag 0,00 ein, oder klär es vorher mit der Deutschen Rentenversicherung Bund. Gehalt mit Sozialversicherung rechnet „auszahlungsvergleich“ für eine Firma, die es schon gibt.");
  g.unbekannteFelder();

  const eigeneFirma = oderNull(l, "eigeneFirma", neueFirma(startjahr));
  const tochter = oderNull(l, "tochter", neueFirma(startjahr));
  const holding = oderNull(l, "holding", leseHolding(startjahr));
  const vorhandeneGmbh = oderNull(l, "vorhandeneGmbh", (v) => leseVorhandene(v, startjahr, gewinne.length));
  if (!eigeneFirma && !tochter && !vorhandeneGmbh) l.melde("Zum Vergleichen fehlt ein Weg mit Firma: „eigeneFirma“, „tochter“ oder „vorhandeneGmbh“.");
  if (person.teileinkuenfte && vorhandeneGmbh?.inhaber === "ich" && !teileinkuenfteMoeglich(vorhandeneGmbh.anteil, 100 * EIN_PROZENT, false, startjahr)) l.melde("Nicht unterstützt: Teileinkünfteverfahren bei unter 25 % Anteil an der vorhandenen GmbH. Das geht nur, wenn du dort beruflich tätig bist und maßgeblichen Einfluss hast. Setz „teileinkuenfte“ auf false oder lass die vorhandene GmbH weg.");
  if (vorhandeneGmbh && vorhandeneGmbh.anteil < 50 * EIN_PROZENT && gehaelter.some((x) => x > 0)) l.melde("Nicht unterstützt: Gehalt aus der vorhandenen GmbH bei unter 50 % Anteil. Darauf fällt meist Sozialversicherung an. Trag beim Gehalt 0,00 ein oder lass die vorhandene GmbH weg.");
  if (tochter && !holding) l.melde("Für „tochter“ braucht es den Abschnitt „holding“.");
  if (vorhandeneGmbh?.inhaber === "meine-holding" && !holding?.gibtEsSchon) l.melde("Die vorhandene GmbH gehört deiner Holding. Dann braucht es den Abschnitt „holding“ mit „gibtEsSchon“ true.");
  if (holding && !tochter && vorhandeneGmbh?.inhaber !== "meine-holding") l.melde("„holding“ wird für keinen Weg gebraucht. Trag dort null ein, oder füll „tochter“ aus.");
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return { name, startjahr, projekt: { art, hebesatz, gewinne, verkaufspreis }, person, krankenkasse, vorhandenerBetrieb, einzelunternehmen, privatAnteil, gehaelter, eigeneFirma, tochter, holding, vorhandeneGmbh };
}
