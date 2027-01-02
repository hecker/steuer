import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { jahrVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { ANLAGE_R_AUSSCHLUESSE, ANLAGE_R_FORMAT, type AnlageRAngaben, RENTENARTEN, type Rente } from "./format.ts";
import { ERSTES_JAHR } from "./rente.ts";

function leseRente(l: HoldingLeser, jahr: number): Rente {
  const r: Rente = {
    name: l.text("name"), art: l.auswahl("art", RENTENARTEN), beginn: l.tag("beginn"),
    rentenbetrag: l.groesserNull("rentenbetrag"), anpassungsbetrag: l.positiv("anpassungsbetrag"), vorhergehende: null,
  };
  if (!l.hat("vorhergehende")) l.melde("„vorhergehende“ fehlt: „beginn“ und „ende“ einer früheren Rente aus derselben Versicherung, oder null.");
  else if (l.roh("vorhergehende") !== null) {
    const v = l.abschnitt("vorhergehende");
    r.vorhergehende = { beginn: v.tag("beginn"), ende: v.tag("ende") };
    v.unbekannteFelder();
    if (r.vorhergehende.ende < r.vorhergehende.beginn) v.melde("„ende“ liegt vor „beginn“.");
    else if (r.vorhergehende.ende >= r.beginn) v.melde("Die frühere Rente muss vor dem Beginn dieser Rente enden.");
  }
  const beginn = jahrVon(r.beginn);
  const erstesJahrMitAnpassung = Math.max(beginn + 1, ERSTES_JAHR) + 1;
  if (beginn > jahr) l.melde(`Die Rente beginnt erst nach ${jahr}.`);
  if (r.anpassungsbetrag > 0 && r.anpassungsbetrag >= r.rentenbetrag) l.melde("„anpassungsbetrag“ muss kleiner sein als „rentenbetrag“. Er ist nur der Teil, um den die Rente seitdem gestiegen ist.");
  if (r.anpassungsbetrag > 0 && jahr < erstesJahrMitAnpassung) l.melde(`„anpassungsbetrag“ gibt es erst ab ${erstesJahrMitAnpassung}. Bis dahin steht der steuerfreie Teil noch nicht fest (§ 22 Nr. 1 Satz 3 Buchst. a Doppelbuchst. aa Satz 4 und 5 EStG). Prüf „beginn“, sonst gehört "0,00" hinein.`);
  // Ohne diesen Betrag wäre ein zu großer Teil steuerfrei.
  if (r.art === "gesetzlich" && r.anpassungsbetrag === 0 && jahr >= erstesJahrMitAnpassung) l.melde("„anpassungsbetrag“ ist 0,00. Die gesetzliche Rente ist seit dem Jahr nach dem Beginn gestiegen, und jede Erhöhung ist voll steuerpflichtig. Der Betrag steht in der „Information über die Meldung an die Finanzverwaltung“ der Deutschen Rentenversicherung. Sie verschickt sie auf Anfrage kostenlos.");
  return r;
}

export function leseAnlageR(json: string): AnlageRAngaben {
  const roh = leseJson(json);
  if (!istObjekt(roh)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt enthalten.");
  if (roh["format"] !== ANLAGE_R_FORMAT) throw new SteuernFehler(`Unbekanntes Format. Erwartet wird "format": "${ANLAGE_R_FORMAT}".`);
  const fehler: string[] = [];
  const kopf = new HoldingLeser(roh, "Anlage R", fehler);
  kopf.roh("format");
  const jahr = roh["jahr"];
  kopf.roh("jahr");
  if (typeof jahr !== "number") throw new SteuernFehler("„jahr“ fehlt oder ist keine Zahl.");
  ladeWissen("rente", jahr); // Ein Jahr ohne Steuerregeln bricht hier ab.

  const ausschluss = kopf.abschnitt("ausschluss");
  for (const [feld, text] of Object.entries(ANLAGE_R_AUSSCHLUESSE)) {
    if (ausschluss.antwort(feld)) ausschluss.melde(`„${feld}“: ${text} Das wird nicht unterstützt. Bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.`);
  }
  ausschluss.unbekannteFelder();

  const v = kopf.abschnitt("vorsorge");
  const vorsorge = { kranken: v.positiv("kranken"), pflege: v.positiv("pflege"), erstattet: v.positiv("erstattet"), zuschuss: v.positiv("zuschuss") };
  v.unbekannteFelder();
  const angaben: AnlageRAngaben = { jahr, name: kopf.text("name"), renten: kopf.liste("renten", (l) => leseRente(l, jahr)), werbungskosten: kopf.positiv("werbungskosten"), gewerkschaft: kopf.hat("gewerkschaft") ? kopf.positiv("gewerkschaft") : 0, vorsorge };
  kopf.unbekannteFelder();
  if (angaben.renten.length === 0) fehler.push("Anlage R: Es fehlt eine Rente.");
  const namen = angaben.renten.map((r) => r.name);
  if (new Set(namen).size !== namen.length) fehler.push("renten: Zwei Renten haben denselben Namen. Steht eine doppelt da?");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return angaben;
}
