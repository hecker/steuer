import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { ANMELDUNG_ARTEN, ANMELDUNG_AUSSCHLUESSE, ANMELDUNG_FORMAT, type AnmeldungAusschluss, type Anmeldungsdatei } from "./format.ts";

/** Muss dastehen, darf aber null sein. */
function tagOderNull(l: HoldingLeser, feld: string, sonst: string): string | null {
  if (!l.hat(feld)) l.melde(`„${feld}“ fehlt. ${sonst}`);
  return !l.hat(feld) || l.roh(feld) === null ? null : l.tag(feld);
}

function leseBeschaeftigte(l: HoldingLeser, beginn: string): Anmeldungsdatei["beschaeftigte"] {
  if (!l.hat("beschaeftigte")) l.melde("„beschaeftigte“ fehlt. Hast du keine, schreib null.");
  if (!l.hat("beschaeftigte") || l.roh("beschaeftigte") === null) return null;
  const b = l.abschnitt("beschaeftigte");
  const anzahl = b.ganzeZahl("anzahl", 1, 100_000);
  const e = {
    anzahl, davonMinijobs: b.ganzeZahl("davonMinijobs", 0, anzahl), davonFamilie: b.ganzeZahl("davonFamilie", 0, anzahl),
    beginn: b.tag("beginn"), lohnsteuerErsterMonat: b.positiv("lohnsteuerErsterMonat"),
  };
  if (e.beginn < beginn) b.melde("„beginn“ liegt vor dem Beginn der Tätigkeit. Wer schon Personal hat, hat schon angefangen.");
  b.unbekannteFelder();
  return e;
}

export function leseAnmeldung(inhalt: string): Anmeldungsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Anmeldungsdatei muss ein JSON-Objekt enthalten.");
  if (daten["format"] !== ANMELDUNG_FORMAT) throw new SteuernFehler(`Anmeldungsdatei: „format“ muss "${ANMELDUNG_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Anmeldungsdatei", fehler);
  l.roh("format");

  const a = l.abschnitt("ausschluss");
  const gruende = (Object.entries(ANMELDUNG_AUSSCHLUESSE) as [AnmeldungAusschluss, readonly [string, string]][]).flatMap(([frage, [text, grund]]) => (a.antwort(frage) ? [`${text} ${grund}`] : []));
  a.unbekannteFelder();
  if (gruende.length > 0) throw new SteuernFehler([...gruende, ...fehler]);

  const art = l.auswahl("art", ANMELDUNG_ARTEN);
  const beginn = l.tag("beginn");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  ladeWissen("anmeldung", jahrVon(beginn)); // Ein Jahr ohne Regeln bricht hier ab.

  const kapital = art === "gmbh" || art === "ug";
  let gesellschaft: Anmeldungsdatei["gesellschaft"] = null;
  if (kapital) {
    const g = l.abschnitt("gesellschaft");
    gesellschaft = { notartermin: g.tag("notartermin"), eintragung: tagOderNull(g, "eintragung", "Tag der Eintragung in das Handelsregister, oder null.") };
    g.unbekannteFelder();
    if (fehler.length === 0 && beginn < gesellschaft.notartermin) g.melde(`„beginn“ liegt vor dem Notartermin am ${tagAlsText(gesellschaft.notartermin)}. Vor dem Notartermin gibt es die Gesellschaft noch nicht. Wer dann schon tätig ist, handelt selbst oder zusammen mit anderen als GbR und meldet das getrennt an. Das wird nicht unterstützt.`);
    if (fehler.length === 0 && gesellschaft.eintragung !== null && gesellschaft.eintragung < gesellschaft.notartermin) g.melde("„eintragung“ liegt vor „notartermin“.");
  } else if (l.hat("gesellschaft")) l.melde("„gesellschaft“ gibt es nur bei GmbH und UG.");

  const umsatz = l.abschnitt("umsatz");
  const gewinn = l.abschnitt("gewinn");
  const ust = l.abschnitt("umsatzsteuer");
  const ustArt = ust.auswahl("art", ["kleinunternehmer", "normal"] as const);
  const umsatzsteuer: Anmeldungsdatei["umsatzsteuer"] = {
    art: ustArt, nurSteuerfreieUmsaetze: ust.antwort("nurSteuerfreieUmsaetze"), erwarteteSteuer: ust.betrag("erwarteteSteuer"),
    versteuerung: ustArt === "normal" ? ust.auswahl("versteuerung", ["ist", "soll"] as const) : null,
  };
  if (ustArt === "kleinunternehmer" && ust.hat("versteuerung")) ust.melde("„versteuerung“ gibt es bei Kleinunternehmern nicht. Bitte weglassen.");
  if (ustArt === "kleinunternehmer" && umsatzsteuer.erwarteteSteuer < 0) ust.melde("Kleinunternehmer bekommen keine Vorsteuer zurück. „erwarteteSteuer“ ist dann 0,00 oder die Steuer, die du für Rechnungen aus dem Ausland selbst schuldest.");

  const id = l.abschnitt("ustId");
  const ustId = {
    brauche: id.antwort("brauche"), fragebogenAbgeschickt: tagOderNull(id, "fragebogenAbgeschickt", "Tag, an dem du den Fragebogen abgeschickt hast, oder null."),
    steuernummerErhalten: id.antwort("steuernummerErhalten"), antragBzst: tagOderNull(id, "antragBzst", "Tag deines eigenen Antrags beim Bundeszentralamt für Steuern, oder null."),
  };
  if (ustId.fragebogenAbgeschickt === null && (ustId.steuernummerErhalten || ustId.antragBzst !== null)) id.melde("Ohne abgeschickten Fragebogen gibt es keine Steuernummer für den Betrieb und keinen Antrag beim Bundeszentralamt. Bitte „fragebogenAbgeschickt“ prüfen. Die Steuernummer deiner privaten Einkommensteuer ist nicht gemeint.");
  if (ustId.antragBzst !== null && !ustId.brauche) id.melde("„antragBzst“ passt nicht zu „brauche“: false.");

  const gewinnermittlung = kapital ? null : l.auswahl("gewinnermittlung", ["euer", "bilanz"]);
  if (kapital && l.hat("gewinnermittlung")) l.melde("„gewinnermittlung“ gibt es bei GmbH und UG nicht. Sie machen immer eine Bilanz.");

  const datei: Anmeldungsdatei = {
    name: l.text("name"), art, taetigkeit: l.text("taetigkeit"), beginn, gesellschaft,
    umsatz: { jahr: umsatz.positiv("jahr"), folgejahr: umsatz.positiv("folgejahr") },
    gewinn: { jahr: gewinn.betrag("jahr"), folgejahr: gewinn.betrag("folgejahr") },
    umsatzsteuer, ustId, gewinnermittlung, beschaeftigte: leseBeschaeftigte(l, beginn),
  };
  for (const teil of [umsatz, gewinn, ust, id, l]) teil.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return datei;
}
