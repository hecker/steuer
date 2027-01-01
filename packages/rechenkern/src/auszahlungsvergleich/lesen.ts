import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsText } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT, HOLDING_RECHTSFORMEN } from "../holding/format.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { SPERRMINORITAETEN } from "../lohn/format.ts";
import { sozialversicherungNachAnteil } from "../lohn/vorbereitung.ts";
import { ANDERER_LOHN, ANTEILSINHABER, AUSZAHLUNGSVERGLEICH_FORMAT, AUSZAHLUNG_AUSSCHLUESSE, type AuszahlungAusschluss, type Auszahlungsvergleichsdatei, VERSICHERUNGSSTATUS, type Versicherungsangaben } from "./format.ts";

const HOECHSTENS = 1_000_000_000;

/** Ist das Gehalt versicherungspflichtig? null: Ohne Bescheid lässt es sich nicht sagen. */
export function versicherungspflichtig(d: Pick<Auszahlungsvergleichsdatei, "jahr" | "firma" | "gehalt">): boolean | null {
  if (d.gehalt.status !== "nach-anteil") return d.gehalt.status === "festgestellt-pflichtig";
  if (d.firma.inhaber !== "ich") return null;
  return sozialversicherungNachAnteil({ anteil: d.firma.anteil, sperrminoritaet: d.gehalt.sperrminoritaet }, ladeWissen("lohn", d.jahr)) === "in-der-regel-ja";
}

function leseVersicherung(l: HoldingLeser): Versicherungsangaben | null {
  if (!l.hat("versicherung")) l.melde("„versicherung“ fehlt. Besteht keine Versicherungspflicht, null eintragen.");
  if ((l.roh("versicherung") ?? null) === null) return null;
  const v = l.abschnitt("versicherung");
  const angaben = { zusatzbeitrag: v.prozent("zusatzbeitrag", 10), kinderlosZuschlag: v.antwort("kinderlosZuschlag"), sachsen: v.antwort("sachsen"), kinderUnter25: v.ganzeZahl("kinderUnter25", 0, 20) };
  if (angaben.kinderlosZuschlag && angaben.kinderUnter25 > 0) v.melde("„kinderlosZuschlag“ und „kinderUnter25“ passen nicht zusammen. Den Zuschlag zahlen nur Kinderlose.");
  v.nur("gesetzlichKrankenversichert", true, "Nicht unterstützt: Gehalt mit Versicherungspflicht und privater Krankenversicherung. Bitte an ein Lohnbüro wenden.");
  v.nur("weitereAnstellung", false, "Nicht unterstützt: eine zweite Anstellung neben einem versicherungspflichtigen Gehalt. Beide zählen für die Beiträge zusammen. Bitte an ein Lohnbüro wenden.");
  v.unbekannteFelder();
  return angaben;
}

function leseGesellschaft(l: HoldingLeser, jahr: number) {
  const g = { rechtsform: l.auswahl("rechtsform", HOLDING_RECHTSFORMEN), stammkapital: l.groesserNull("stammkapital"), hebesatz: l.ganzeZahl("hebesatz", ladeWissen("gewerbesteuer", jahr).wert("mindesthebesatz"), 1000) };
  const mindestens = ladeWissen("jahresabschluss", jahr).wert("mindeststammkapital");
  if (g.rechtsform === "gmbh" && g.stammkapital > 0 && g.stammkapital < mindestens) l.melde(`Eine GmbH hat mindestens ${alsText(mindestens)} Stammkapital (§ 5 Abs. 1 GmbHG). Mit weniger ist es eine UG.`);
  return g;
}

function leseAnderenLohn(p: HoldingLeser, zusammen: boolean) {
  const wert = p.roh("andererLohn");
  if (typeof wert === "boolean" || wert === undefined) {
    p.melde(`„andererLohn“: Wer bekommt schon anderen Lohn? "nein" oder "ich"${zusammen ? `, "ehepartner" oder "beide"` : ""} eintragen. Der Arbeitnehmer-Pauschbetrag gilt je Person.`);
    return "nein";
  }
  const lohn = p.auswahl("andererLohn", ANDERER_LOHN);
  if (!zusammen && (lohn === "ehepartner" || lohn === "beide")) p.melde("„andererLohn“: Lohn des Ehepartners zählt nur bei „zusammenveranlagung“ true.");
  return lohn;
}

export function leseAuszahlungsvergleich(inhalt: string): Auszahlungsvergleichsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== AUSZAHLUNGSVERGLEICH_FORMAT) throw new SteuernFehler(`„format“ muss "${AUSZAHLUNGSVERGLEICH_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const a = l.abschnitt("ausschluss");
  const gruende = (Object.keys(AUSZAHLUNG_AUSSCHLUESSE) as AuszahlungAusschluss[]).filter((frage) => a.antwort(frage)).map((frage) => `Nicht unterstützt: ${AUSZAHLUNG_AUSSCHLUESSE[frage]}`);
  a.unbekannteFelder();
  const name = l.text("name");
  const jahr = l.ganzeZahl("jahr", 2000, 2100);
  if (fehler.length + gruende.length > 0) throw new SteuernFehler([...fehler, ...gruende]);
  ladeWissen("auszahlungsvergleich", jahr); // Ein Jahr ohne Regeln bricht hier ab.

  const betrag = l.groesserNull("betrag");
  const f = l.abschnitt("firma");
  const firma = {
    ...leseGesellschaft(f, jahr), gewinn: f.groesserNull("gewinn"), anteil: f.prozent("anteil", 100), inhaber: f.auswahl("inhaber", ANTEILSINHABER),
    kapitalruecklage: f.positiv("kapitalruecklage"), einlagekonto: f.positiv("einlagekonto"), ausschuettbarerGewinn: f.positiv("ausschuettbarerGewinn"),
  };
  f.unbekannteFelder();
  if (firma.anteil < EIN_PROZENT) l.melde("„anteil“ muss mindestens 1 % sein. Darunter gelten für dich andere Regeln, das wird nicht unterstützt.");
  if (firma.gewinn > HOECHSTENS) l.melde(`„gewinn“ darf höchstens ${alsText(HOECHSTENS)} sein.`);
  if (betrag > firma.gewinn) l.melde(`„betrag“ (${alsText(betrag)}) ist höher als der Gewinn der Firma (${alsText(firma.gewinn)}). Verglichen wird nur Geld aus dem Gewinn dieses Jahres.`);

  const p = l.abschnitt("person");
  const zusammenveranlagung = p.antwort("zusammenveranlagung");
  const person = {
    zusammenveranlagung, kinder: p.liste("kinder", (k) => ({ freibetraege: k.auswahl("freibetraege", ["voll", "halb"] as const) })), zuVersteuerndesEinkommen: p.positiv("zuVersteuerndesEinkommen"), freierPauschbetrag: p.positiv("freierPauschbetrag"), andererLohn: leseAnderenLohn(p, zusammenveranlagung),
    taetigMitEinfluss: p.antwort("taetigMitEinfluss"), anschaffungskosten: p.positiv("anschaffungskosten"), darlehenAnFirma: p.positiv("darlehenAnFirma"),
  };
  p.unbekannteFelder();
  const pauschbetrag = ladeWissen("ausschuettung", jahr).wert(person.zusammenveranlagung ? "pauschbetragZusammen" : "pauschbetrag");
  if (person.freierPauschbetrag > pauschbetrag) l.melde(`„freierPauschbetrag“ darf höchstens ${alsText(pauschbetrag)} sein.`);
  if (person.zuVersteuerndesEinkommen > HOECHSTENS) l.melde(`„zuVersteuerndesEinkommen“ darf höchstens ${alsText(HOECHSTENS)} sein.`);

  const g = l.abschnitt("gehalt");
  const allein = firma.inhaber === "ich" && firma.anteil === 100 * EIN_PROZENT;
  if (!allein && g.hat("befreiung181")) l.melde("„befreiung181“ gibt es nur, wenn dir alle Anteile selbst gehören.");
  const gehalt = {
    weitereGehaelter: g.positiv("weitereGehaelter"), sperrminoritaet: g.auswahl("sperrminoritaet", SPERRMINORITAETEN), status: g.auswahl("status", VERSICHERUNGSSTATUS),
    befreiung181: allein ? g.antwort("befreiung181") : null, versicherung: leseVersicherung(g),
  };
  g.unbekannteFelder();

  if (gehalt.versicherung?.kinderlosZuschlag && !person.zusammenveranlagung && person.kinder.length > 0) l.melde("„kinderlosZuschlag“ passt nicht zu „kinder“. Mit Kindergeld für ein eigenes Kind fällt der Zuschlag weg.");

  const zinssatz = l.prozent("zinssatz", 20);
  if (!l.hat("holding")) l.melde("„holding“ fehlt. Gibt es keine und ist keine geplant, null eintragen.");
  let holding: Auszahlungsvergleichsdatei["holding"] = null;
  if ((l.roh("holding") ?? null) !== null) {
    const h = l.abschnitt("holding");
    holding = { ...leseGesellschaft(h, jahr), laufendeKosten: h.positiv("laufendeKosten"), gibtEsSchon: h.antwort("gibtEsSchon") };
    if (firma.inhaber === "meine-holding" && !holding.gibtEsSchon) h.melde("Deine Holding hält die Anteile schon. Dann ist „gibtEsSchon“ true.");
    h.unbekannteFelder();
  } else if (firma.inhaber === "meine-holding") l.melde("Die Anteile gehören deiner Holding. Dann braucht es den Abschnitt „holding“.");
  const mischungen = l.liste("mischungen", (m) => m.groesserNull("monatsgehalt"));
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);

  const d: Auszahlungsvergleichsdatei = { name, jahr, betrag, firma, person, gehalt, zinssatz, holding, mischungen };
  const pflicht = versicherungspflichtig(d);
  if (pflicht === true && gehalt.versicherung === null) throw new SteuernFehler("Für das Gehalt besteht in der Regel Versicherungspflicht. Dann braucht es den Abschnitt „versicherung“ unter „gehalt“.");
  if (pflicht !== true && gehalt.versicherung !== null) throw new SteuernFehler("Nach deinen Angaben besteht keine Versicherungspflicht, oder sie ist ungeklärt. Dann gehört unter „versicherung“ null.");
  return d;
}
