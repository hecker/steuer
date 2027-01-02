import { HOECHSTE_ANLAGE, HOECHSTE_RENDITE, entwicklung } from "../aktienvergleich/lesen.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { jahrVon, tag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsText } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT, type Prozent } from "../holding/format.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  IMMOBILIENVERGLEICH_FORMAT, HOLDING_AM_ENDE, IMMOBILIEN_AUSSCHLUESSE, type Immobilienausschluss, type Immobilienvergleichsdatei, KUERZUNG_FRAGEN, type Kuerzungsfrage, type Firmenkosten, type Vermieterfirma,
} from "./format.ts";

/** Höchstens zwei Nachkommastellen, wie bei allen Steuersätzen im Gesetz */
export function steuersatz(l: HoldingLeser, feld: string, hoechstens: number): Prozent {
  const satz = l.prozent(feld, hoechstens);
  if (satz % (EIN_PROZENT / 100) !== 0) l.melde(`„${feld}“ darf höchstens zwei Nachkommastellen haben.`);
  return satz;
}

const firmenkosten = (l: HoldingLeser): Firmenkosten => ({ laufendeKosten: l.positiv("laufendeKosten"), gruendungskosten: l.positiv("gruendungskosten") });

function vermieterfirma(l: HoldingLeser, mindesthebesatz: number): Vermieterfirma {
  const hebesatz = l.ganzeZahl("hebesatz", mindesthebesatz, 1000);
  const k = l.abschnitt("kuerzung");
  const kuerzung = Object.fromEntries((Object.keys(KUERZUNG_FRAGEN) as Kuerzungsfrage[]).map((frage) => [frage, k.antwort(frage)])) as Record<Kuerzungsfrage, boolean>;
  k.unbekannteFelder();
  return { hebesatz, ...firmenkosten(l), kuerzung };
}

export function leseImmobilienvergleich(inhalt: string): Immobilienvergleichsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== IMMOBILIENVERGLEICH_FORMAT) throw new SteuernFehler(`„format“ muss "${IMMOBILIENVERGLEICH_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const name = l.text("name");
  const startjahr = l.ganzeZahl("startjahr", 2000, 2100);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  ladeWissen("immobilienvergleich", startjahr);
  const saetze = ladeWissen("aktienvergleich", startjahr);
  const hoechststeuersatz = ladeWissen("firmenverkauf", startjahr).wert("hoechststeuersatz");
  const jahre = l.ganzeZahl("jahre", 1, 40);

  const k = l.abschnitt("kauf");
  const kauf = {
    kaufpreis: k.groesserNull("kaufpreis"), vertrag: k.tag("vertrag"), nebenkosten: k.positiv("nebenkosten"),
    grunderwerbsteuersatz: steuersatz(k, "grunderwerbsteuersatz", 10), gebaeudeanteil: k.prozent("gebaeudeanteil", 100), fertigstellungsjahr: k.ganzeZahl("fertigstellungsjahr", 1500, startjahr),
  };
  if (kauf.kaufpreis > HOECHSTE_ANLAGE) k.melde(`„kaufpreis“ darf höchstens ${alsText(HOECHSTE_ANLAGE)} sein.`);
  if (kauf.grunderwerbsteuersatz === 0) k.melde("„grunderwerbsteuersatz“ muss größer als 0 sein. Den Satz bestimmt das Bundesland.");
  if (kauf.gebaeudeanteil === 100 * EIN_PROZENT || kauf.gebaeudeanteil === 0) k.melde("„gebaeudeanteil“ muss zwischen 0 und 100 liegen. Zu jeder Wohnung gehört auch ein Anteil am Boden, und der ist nicht abschreibbar.");
  // Gerechnet wird ab dem 1. Januar, für die Zehnjahresfrist zählt aber der Vertrag.
  if (kauf.vertrag < tag(startjahr - 1, 1, 1) || kauf.vertrag > tag(startjahr, 1, 1)) k.melde(`„vertrag“ muss zwischen dem 01.01.${startjahr - 1} und dem 01.01.${startjahr} liegen. Die Immobilie geht in der Rechnung am 01.01.${startjahr} über.`);
  k.unbekannteFelder();

  const c = l.abschnitt("kredit");
  const kredit = { betrag: c.positiv("betrag"), tilgung: c.prozent("tilgung", 100), zinssatzPrivat: c.prozent("zinssatzPrivat", HOECHSTE_RENDITE), zinssatzFirma: c.prozent("zinssatzFirma", HOECHSTE_RENDITE) };
  c.unbekannteFelder();

  const m = l.abschnitt("miete");
  const miete = { imErstenJahr: m.groesserNull("imErstenJahr"), entwicklung: entwicklung(m, "entwicklung") };
  if (miete.imErstenJahr > HOECHSTE_ANLAGE) m.melde(`„imErstenJahr“ darf höchstens ${alsText(HOECHSTE_ANLAGE)} sein.`);
  m.unbekannteFelder();

  const o = l.abschnitt("kosten");
  const kosten = { imErstenJahr: o.positiv("imErstenJahr"), davonGrundsteuer: o.positiv("davonGrundsteuer"), entwicklung: entwicklung(o, "entwicklung") };
  if (kosten.imErstenJahr > HOECHSTE_ANLAGE) o.melde(`„imErstenJahr“ darf höchstens ${alsText(HOECHSTE_ANLAGE)} sein.`);
  if (kosten.davonGrundsteuer > kosten.imErstenJahr) o.melde("„davonGrundsteuer“ ist höher als alle Kosten zusammen.");
  o.unbekannteFelder();

  const v = l.abschnitt("verkauf");
  const verkauf = { vertrag: v.tag("vertrag"), wertentwicklung: entwicklung(v, "wertentwicklung"), kosten: v.prozent("kosten", HOECHSTE_RENDITE), uebergangZumJahresende: v.antwort("uebergangZumJahresende") };
  const bis = startjahr + jahre - 1;
  if (jahrVon(verkauf.vertrag) !== bis) v.melde(`„vertrag“ muss im letzten Jahr der Rechnung liegen, also ${bis}.`);
  v.unbekannteFelder();

  const p = l.abschnitt("privat");
  const privat = {
    steuersatz: steuersatz(p, "steuersatz", 100), steuersatzVerkauf: steuersatz(p, "steuersatzVerkauf", 100), steuersatzAusschuettung: steuersatz(p, "steuersatzAusschuettung", 100), solidaritaetszuschlag: p.antwort("solidaritaetszuschlag"),
    verlusteVerrechenbar: p.antwort("verlusteVerrechenbar"), freierPauschbetrag: p.positiv("freierPauschbetrag"),
  };
  for (const feld of ["steuersatz", "steuersatzVerkauf", "steuersatzAusschuettung"] as const) {
    if (privat[feld] > hoechststeuersatz * EIN_PROZENT) p.melde(`„${feld}“ liegt über ${hoechststeuersatz} %, dem höchsten Satz der Einkommensteuer nach geltendem Recht. Den Solidaritätszuschlag nicht einrechnen. Geplante Gesetze rechnet das Programm nicht.`);
  }
  if (privat.freierPauschbetrag > saetze.wert("sparerPauschbetrag")) p.melde(`„freierPauschbetrag“ darf höchstens ${alsText(saetze.wert("sparerPauschbetrag"))} sein.`);
  p.unbekannteFelder();

  const holdingAmEnde = l.hat("holdingAmEnde") ? l.auswahl("holdingAmEnde", HOLDING_AM_ENDE) : null;
  const h = l.abschnitt("holding");
  const holding = vermieterfirma(h, saetze.wert("mindesthebesatz"));
  h.unbekannteFelder();
  const g = l.abschnitt("eigeneGmbh");
  const gmbh = vermieterfirma(g, saetze.wert("mindesthebesatz"));
  const gh = g.abschnitt("holding");
  const eigeneGmbh = { ...gmbh, holding: firmenkosten(gh) };
  gh.unbekannteFelder();
  g.unbekannteFelder();

  if (!l.hat("grundbesitzwert")) l.melde("„grundbesitzwert“ fehlt: amtlicher Wert der Immobilie, oder null, wenn er nicht bekannt ist.");
  const grundbesitzwert = l.roh("grundbesitzwert") === null ? null : l.groesserNull("grundbesitzwert");
  if (!l.hat("eigennutzung")) l.melde("„eigennutzung“ fehlt: Angaben zur Wohnung, die dir die Firma vermietet, oder null.");
  let eigennutzung: Immobilienvergleichsdatei["eigennutzung"] = null;
  if (l.roh("eigennutzung") !== null) {
    const e = l.abschnitt("eigennutzung");
    eigennutzung = { angemesseneMiete: e.groesserNull("angemesseneMiete"), gezahlteMiete: e.positiv("gezahlteMiete") };
    e.unbekannteFelder();
  }

  const a = l.abschnitt("ausschluss");
  const gruende = (Object.keys(IMMOBILIEN_AUSSCHLUESSE) as Immobilienausschluss[]).filter((frage) => a.antwort(frage)).map((frage) => `Nicht unterstützt: ${IMMOBILIEN_AUSSCHLUESSE[frage]}`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length + gruende.length > 0) throw new SteuernFehler([...fehler, ...gruende]);
  return { name, startjahr, jahre, kauf, kredit, miete, kosten, verkauf, privat, holdingAmEnde, holding, eigeneGmbh, grundbesitzwert, eigennutzung };
}
