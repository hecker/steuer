import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { type Quelle, ladeWissen } from "../gemeinsam/wissen.ts";
import { regionaleFeiertage } from "../bescheid/bescheid.ts";
import { PRUEFUNG_NICHT_UNTERSTUETZT, VERFAHREN_FRAGEN, type Verfahrensfrage } from "./format.ts";
import { type Anfragefrist, type Aufbewahrung, type Berichtigungsergebnis, type Pruefungsfristen, pruefeAnfrage, pruefeAufbewahrung, pruefeAussenpruefung, pruefeBerichtigung } from "./fristen.ts";
import { lesePruefung } from "./lesen.ts";
import { type Vorlagentext, type Pruefungsvorlage, antwort, anzeige, fristverlaengerung, verfahrensdokumentation, verschiebung } from "./vorlagen.ts";

/** Stand der hinterlegten Regeln. Sie hängen am Tag der Rechnung, nicht an einem Steuerjahr. */
const REGELJAHR = 2027;

export interface Pruefungsergebnis {
  art: "pruefung";
  name: string;
  heute: Tag;
  aufbewahrung: Aufbewahrung[];
  anfrage: Anfragefrist | null;
  aussenpruefung: Pruefungsfristen | null;
  berichtigung: Berichtigungsergebnis | null;
  /** Fragen der Verfahrensdokumentation ohne Antwort. null, wenn der Abschnitt fehlt */
  verfahrenOffen: string[] | null;
  vorlagen: Record<Pruefungsvorlage, Vorlagentext>;
  hinweise: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

const QUELLEN = {
  aufbewahrung: ["ao147", "egao19a", "ustg14b", "estg41", "ao169", "ao170", "ao171", "ao108", "aeao108"],
  anfrage: ["ao93", "ao109", "ao108"],
  aussenpruefung: ["ao196", "ao197", "bpo", "ao200", "ao200a", "egao37", "ao153", "rechte", "ao355", "ao108"],
  berichtigung: ["ao153", "aeao153", "ao371", "ao169", "ao170", "aeao170", "ao171", "ao108", "aeao108"],
  verfahren: ["gobd"],
} as const;

export function bereitePruefungVor(json: string, heute: Tag): Pruefungsergebnis {
  const d = lesePruefung(json, heute);
  const w = ladeWissen("pruefung", REGELJAHR);
  const aufbewahrung = d.aufbewahrung.map((a) => pruefeAufbewahrung(a, heute, w));
  const anfrage = d.anfrage && pruefeAnfrage(d.anfrage, heute);
  const aussenpruefung = d.aussenpruefung && pruefeAussenpruefung(d.aussenpruefung, heute, w);
  const berichtigung = d.berichtigung && pruefeBerichtigung(d.berichtigung, heute, w);
  const offen = d.verfahren && (Object.keys(VERFAHREN_FRAGEN) as Verfahrensfrage[]).filter((f) => d.verfahren?.antworten[f] === null).map((f) => VERFAHREN_FRAGEN[f]);

  const hinweise: string[] = [];
  if (jahrVon(heute) !== REGELJAHR) hinweise.push(`Die Regeln sind vom Stand ${tagAlsText(`${REGELJAHR}-01-01`)}. Prüf vorher, ob sich etwas geändert hat.`);
  if (aufbewahrung.length > 0) hinweise.push("Im Zweifel länger aufheben. Nicht geprüft ist, ob Verträge, Gewährleistung, ein Streit oder die Sozialversicherung eine Unterlage noch brauchen. Was für die Abschreibung oder einen späteren Verkauf wichtig ist, braucht das letzte Jahr, in dem es zählt, als „steuerjahr“.");
  if (d.verfahren) hinweise.push("Die Vorlage beschreibt nur, was du einträgst. Sie muss zu dem passen, was wirklich passiert. Eine fehlende oder lückenhafte Verfahrensdokumentation ist nur dann ein schwerer Mangel, wenn man deine Zahlen deshalb nicht nachvollziehen kann (GoBD Rz. 155).");
  const tage = [anfrage?.bekanntgabe, anfrage?.frist?.ende, aussenpruefung?.bekanntgabe, aussenpruefung?.einspruch.ende, aussenpruefung?.mitwirkung?.bekanntgabe, aussenpruefung?.mitwirkung?.ende, berichtigung?.festsetzungBis];
  hinweise.push(...regionaleFeiertage(tage.filter((t): t is Tag => t !== undefined)));

  const abschnitte: (keyof typeof QUELLEN)[] = [...(aufbewahrung.length > 0 ? ["aufbewahrung" as const] : []), ...(["anfrage", "aussenpruefung", "berichtigung", "verfahren"] as const).filter((a) => d[a] !== null)];
  return {
    art: "pruefung", name: d.name, heute, aufbewahrung, anfrage, aussenpruefung, berichtigung, verfahrenOffen: offen,
    vorlagen: {
      antwort: antwort(d.name, d.anfrage, anfrage),
      fristverlaengerung: fristverlaengerung(d.name, d.anfrage, anfrage, heute),
      verschiebung: verschiebung(d.name, d.aussenpruefung, heute),
      anzeige: anzeige(d.name, d.berichtigung, berichtigung),
      verfahrensdokumentation: verfahrensdokumentation(d.name, d.verfahren),
    },
    hinweise,
    quellen: [...new Set(abschnitte.flatMap((a) => QUELLEN[a]))].flatMap((q) => w.datei.quellen[q] ?? []),
    nichtUnterstuetzt: PRUEFUNG_NICHT_UNTERSTUETZT,
  };
}
