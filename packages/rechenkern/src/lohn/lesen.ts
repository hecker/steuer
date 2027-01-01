import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT } from "../holding/format.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { type Beschaeftigung, GEHALT_AUSSCHLUESSE, KEIN_MINIJOB_AUSSCHLUESSE, LOHN_ARTEN, LOHN_AUSSCHLUESSE, LOHN_FORMAT, LOHN_RECHTSFORMEN, type Lohndatei, SPERRMINORITAETEN } from "./format.ts";

const WOCHE_HOECHSTENS = 6000;
const WOHIN = "Bitte an ein Lohnbüro oder eine Steuerberatung wenden.";

function leseAusschluesse(l: HoldingLeser, texte: Readonly<Record<string, string>>): void {
  for (const [frage, text] of Object.entries(texte)) if (l.antwort(frage)) l.melde(`„${frage}“: ${text} Das wird nicht unterstützt. ${WOHIN}`);
}

function tagOderNull(l: HoldingLeser, feld: string): Tag | null {
  if (!l.hat(feld)) l.melde(`„${feld}“ fehlt. Gibt es noch keinen Tag, null eintragen.`);
  return (l.roh(feld) ?? null) === null ? null : l.tag(feld);
}

function leseArbeit(l: HoldingLeser) {
  const arbeit = { monatslohn: l.groesserNull("monatslohn"), wochenstunden: l.groesserNull("wochenstunden") };
  if (arbeit.wochenstunden > WOCHE_HOECHSTENS) l.melde("„wochenstunden“ liegt über 60 Stunden. So lange darf niemand arbeiten (§ 3 ArbZG).");
  return arbeit;
}

function leseBeschaeftigung(l: HoldingLeser): Beschaeftigung {
  const art = l.auswahl("art", LOHN_ARTEN);
  if (art === "minijob") return { art, ...leseArbeit(l), gesetzlichKrankenversichert: l.antwort("gesetzlichKrankenversichert") };
  if (art === "angestellt") return { art, ...leseArbeit(l) };
  const anteil = l.prozent("anteil", 100);
  if (anteil === 0) l.melde("„anteil“ muss größer als 0 sein. Ohne eigene Anteile gelten andere Regeln, das wird nicht unterstützt.");
  const allein = anteil === 100 * EIN_PROZENT;
  if (!allein && l.hat("befreiung181")) l.melde("„befreiung181“ gibt es nur bei einem Anteil von 100 %.");
  if (!l.hat("gewinnVorGehalt")) l.melde("„gewinnVorGehalt“ fehlt. Ist der Gewinn noch nicht abzusehen, null eintragen.");
  return {
    art, anteil,
    monatsgehalt: l.groesserNull("monatsgehalt"), weitereGehaelter: l.positiv("weitereGehaelter"),
    vertragAm: tagOderNull(l, "vertragAm"), beschlussAm: tagOderNull(l, "beschlussAm"),
    sperrminoritaet: l.auswahl("sperrminoritaet", SPERRMINORITAETEN),
    befreiung181: allein ? l.antwort("befreiung181") : null,
    gewinnVorGehalt: (l.roh("gewinnVorGehalt") ?? null) === null ? null : l.betrag("gewinnVorGehalt"),
  };
}

export function leseLohn(inhalt: string): Lohndatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Lohndatei muss ein JSON-Objekt enthalten.");
  if (daten["format"] !== LOHN_FORMAT) throw new SteuernFehler(`Lohndatei: „format“ muss "${LOHN_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Lohndatei", fehler);
  l.roh("format");

  const b = l.abschnitt("beschaeftigung");
  const art = b.roh("art");
  const a = l.abschnitt("ausschluss");
  leseAusschluesse(a, {
    ...LOHN_AUSSCHLUESSE, ...(art === "minijob" ? {} : KEIN_MINIJOB_AUSSCHLUESSE), ...(art === "geschaeftsfuehrung" ? GEHALT_AUSSCHLUESSE : {}),
  });
  a.unbekannteFelder();
  const beginn = l.tag("beginn");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  ladeWissen("lohn", jahrVon(beginn)); // Ein Jahr ohne Regeln bricht hier ab.

  const datei: Lohndatei = {
    arbeitgeber: l.text("arbeitgeber"), rechtsform: l.auswahl("rechtsform", LOHN_RECHTSFORMEN), beginn,
    bereitsArbeitgeber: l.antwort("bereitsArbeitgeber"), sofortmeldung: l.antwort("sofortmeldung"), beschaeftigung: leseBeschaeftigung(b),
  };
  b.unbekannteFelder();
  l.unbekannteFelder();
  const g = datei.beschaeftigung;
  if (g.art === "geschaeftsfuehrung") {
    if (datei.rechtsform !== "gmbh" && datei.rechtsform !== "ug") fehler.push("Ein Geschäftsführergehalt gibt es nur bei GmbH und UG. Als Einzelunternehmer oder Freiberufler zahlst du dir keinen Lohn: Was du entnimmst, ist keine Ausgabe (§ 12 EStG).");
    // Was vor der Vereinbarung liegt, erkennt das Finanzamt bei beherrschenden Gesellschaftern nicht an (R 8.5 Abs. 2 KStR).
    for (const [name, t] of [["vertragAm", g.vertragAm], ["beschlussAm", g.beschlussAm]] as const) {
      if (t !== null && t >= beginn) fehler.push(`„${name}“ (${tagAlsText(t)}) liegt nicht vor „beginn“ (${tagAlsText(beginn)}). Das Gehalt muss vorher vereinbart sein, sonst droht eine verdeckte Gewinnausschüttung (R 8.5 Abs. 2 KStR).${g.anteil > 50 * EIN_PROZENT ? "" : " Das gilt für beherrschende Gesellschafter. Mit kleinerem Anteil kannst du dazugehören, wenn ihr gemeinsam handelt (H 8.5 KStH)."} Nimm einen späteren Beginn.`);
    }
  }
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return datei;
}
