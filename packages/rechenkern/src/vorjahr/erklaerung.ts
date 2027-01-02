import { leseAnlageKap } from "../anlage-kap/lesen.ts";
import { berechneAnlageKap } from "../anlage-kap/anlage-kap.ts";
import { leseAnlageN } from "../anlage-n/lesen.ts";
import { berechneAnlageN } from "../anlage-n/anlage-n.ts";
import { leseBuchhaltung } from "../buchungen/lesen.ts";
import { EUER_EINNAHMEN, EUER_NACHRICHTLICH, berechneEuer } from "../euer/euer.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { type Quelle, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { berechneAnlageV } from "../vermietung/anlagev.ts";
import { leseVermietung } from "../vermietung/lesen.ts";
import { ANLAGEN, ANZAHLFELD, AUFFAELLIG, type Vorjahresanlage, type Erklaerungszeile, type Fundstelle, RUNDUNG_REPARATUR_CENT, VORJAHR_ERKLAERUNG_NICHT_UNTERSTUETZT, type Vorjahreserklaerung } from "./format.ts";
import type { Pruefung } from "./abschluss.ts";

export interface Vergleichszeile {
  schluessel: string;
  formular: string;
  text: string;
  einheit: "Cent" | "Anzahl";
  /** null: Die Zeile war im Vorjahr leer */
  alt: { zeile: number; kennzahl: string; wert: number; quelle: Fundstelle } | null;
  /** zeile null: im neuen Jahr nicht am Vordruck geprüft */
  neu: { zeile: number | null; wert: number } | null;
  unterschied: number;
  /** null: unauffällig */
  auffaellig: string | null;
}

export interface Vorjahresvergleich {
  art: "vorjahr-vergleich";
  vonJahr: number;
  nachJahr: number;
  anlage: Vorjahresanlage;
  name: string;
  zeilen: Vergleichszeile[];
  pruefungen: Pruefung[];
  /** Zeilen, deren Abweichung du erklären können solltest */
  auffaellig: string[];
  /** Fragen an den Menschen */
  klaeren: string[];
  grenze: string;
  hinweise: string[];
  offeneRechtsfragen: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

interface Neu { name: string; jahr: number; werte: Map<string, { text: string; wert: number; zeile: number | null }>; hinweise: string[] }

/** Jahre, in denen die alten Zeilen geprüft sind und das neue Jahr schon gerechnet werden kann. Genannt wird das neue Jahr. */
export function vergleichbareJahre(): number[] {
  const jahre = Object.values(ANLAGEN).flatMap(({ thema }) => unterstuetzteJahre(thema).filter((j) => unterstuetzteJahre(thema).includes(j + 1) && Object.values(ladeWissen(thema, j).datei.zeilen).some((z) => z.status === "belegt")).map((j) => j + 1));
  return [...new Set(jahre)].sort();
}

function rechneNeu(anlage: Vorjahresanlage, inhalt: string): Neu {
  const karte = (liste: readonly { schluessel: string; text: string; wert: number; zeile: number | null }[]): Neu["werte"] => new Map(liste.map(({ schluessel, ...rest }) => [schluessel, rest]));
  switch (anlage) {
    case "euer": {
      const { buchhaltung, klaeren } = leseBuchhaltung(inhalt);
      const e = berechneEuer(buchhaltung);
      const alle = [...e.einnahmen, ...e.ausgaben, ...e.nachrichtlich, e.summeEinnahmen, e.summeAusgaben, ...e.ergebnis, ...e.aveuer];
      // Die Wege zum Betrieb stehen im Formular ohne Minus, obwohl sie abgezogen werden.
      return { name: e.firma, jahr: e.jahr, werte: karte(alle.map((p) => ({ ...p, wert: p.schluessel === "kfzWege" ? -p.betragCent : p.betragCent }))), hinweise: klaeren.length > 0 ? ["In der Buchungsdatei ist noch etwas zu klären, siehe „pruefen“. Der Vergleich ist vorläufig."] : [] };
    }
    case "anlage-v": {
      const v = berechneAnlageV(leseVermietung(inhalt));
      if (v.ausland && v.ausland.folge !== "steuerpflichtig") throw new SteuernFehler(`„${v.objekt}“ liegt in „${v.ausland.staat}“. Die Miete ist in Deutschland steuerfrei und steht nicht in der Anlage V, ein Vergleich damit geht deshalb nicht.`);
      if (v.kuerzungCent !== 0) throw new SteuernFehler(`Anlage V ${v.jahr}: Ein Vergleich mit Kürzung wegen verbilligter Vermietung wird nicht unterstützt.`);
      return { name: v.objekt, jahr: v.jahr, werte: karte(v.positionen.map((p) => ({ ...p, wert: p.betragCent }))), hinweise: [] };
    }
    case "anlage-n": {
      const n = berechneAnlageN(leseAnlageN(inhalt));
      return { name: n.name, jahr: n.jahr, werte: karte(n.ausfuellhilfe.map((p) => ({ ...p, text: p.was }))), hinweise: [] };
    }
    case "anlage-kap": {
      const k = berechneAnlageKap(leseAnlageKap(inhalt));
      return { name: k.name, jahr: k.jahr, werte: karte(k.ausfuellhilfe.map((p) => ({ ...p, text: p.was, wert: p.wertCent }))), hinweise: k.fonds ? ["Die Datei enthält Fonds aus einem ausländischen Depot. Die Zeilen der Anlage KAP-INV vergleicht das Programm noch nicht."] : [] };
    }
  }
}

/** Warum eine Abweichung auffällt, sonst null. Die Grenzen sind eine eigene Wahl, siehe `AUFFAELLIG`. */
export function auffaelligWeil(alt: number, neu: number, einheit: "Cent" | "Anzahl"): string | null {
  const abstand = Math.abs(neu - alt);
  if (alt !== 0 && neu !== 0 && alt < 0 !== neu < 0) return alt < 0 ? "vorher negativ, jetzt positiv" : "vorher positiv, jetzt negativ";
  if (abstand < (einheit === "Cent" ? AUFFAELLIG.mindestensCent : AUFFAELLIG.mindestensAnzahl)) return null;
  if (alt === 0) return "neu, im Vorjahr leer";
  if (neu === 0) return "im Vorjahr ausgefüllt, jetzt leer";
  if (abstand * 100 <= Math.abs(alt) * AUFFAELLIG.mehrAlsProzent) return null;
  // Bei einem Verlust heißt „mehr“: näher an null oder darüber. „höher“ wäre missverständlich.
  return `${anteil(abstand * 100, 1, Math.abs(alt))} % ${alt < 0 ? (neu > alt ? "weniger Verlust" : "mehr Verlust") : neu > alt ? "mehr" : "weniger"}`;
}

const AV_GRUPPEN = { immateriell: "Immaterielle Wirtschaftsgüter", kfz: "Kraftfahrzeuge", buero: "Büroausstattung", andere: "Andere bewegliche Wirtschaftsgüter" } as const;
const V_EINNAHMEN = /^(miete|mieteAngehoerige|nebenkosten|abrechnung|nebenkostenAngehoerige|abrechnungAngehoerige|nachzahlung|garage|umsatzsteuer|umsatzsteuerErstattet)$/;
const SUMMEN = /^summe|^ueberschuss$|ewinn/;

/** Prüft die übertragenen Zeilen mit den Summen im Formular selbst. */
function pruefeSummen(v: Vorjahreserklaerung, alt: ReadonlyMap<string, Erklaerungszeile>, fehler: string[]): Pruefung[] {
  const pruefungen: Pruefung[] = [];
  const wert = (s: string): Cent => alt.get(s)?.wert ?? 0;
  const pruefe = (was: string, linksCent: Cent, rechtsCent: Cent, sonst = "Es fehlt eine Zeile, oder ein Betrag ist falsch übertragen."): void => {
    pruefungen.push({ was, linksCent, rechtsCent });
    if (linksCent !== rechtsCent) fehler.push(`${was}: ${alsText(linksCent)} gegen ${alsText(rechtsCent)}. ${sonst}`);
  };
  const pflicht = (...namen: string[]): boolean => {
    const fehlt = namen.filter((n) => !alt.has(n));
    const zeilen = ladeWissen(ANLAGEN[v.anlage].thema, v.jahr);
    for (const n of fehlt) fehler.push(`Zeile ${zeilen.zeile(n).zeile} „${zeilen.zeile(n).text}“ fehlt. Ohne sie lassen sich die anderen Zeilen nicht prüfen.`);
    return fehlt.length === 0;
  };
  const von = (filter: (s: string) => boolean): Cent => summe([...alt.values()].filter((z) => !SUMMEN.test(z.schluessel) && filter(z.schluessel)).map((z) => z.wert));

  if (v.anlage === "euer") {
    const inEuer = (s: string): boolean => alt.get(s)?.formular === ANLAGEN.euer.name;
    if (pflicht("summeEinnahmen", "summeAusgaben", "gewinn")) {
      pruefe("Einzelne Einnahmen und Summe der Betriebseinnahmen", von((s) => EUER_EINNAHMEN.has(s)), wert("summeEinnahmen"));
      pruefe("Einzelne Ausgaben und Summe der Betriebsausgaben", von((s) => inEuer(s) && !EUER_EINNAHMEN.has(s) && !EUER_NACHRICHTLICH.has(s)) - 2 * wert("kfzWege"), wert("summeAusgaben"));
      for (const s of ["korrigierterGewinn", "gewinnVorZinsen", "gewinn"]) {
        const z = alt.get(s);
        if (z) pruefe(`Einnahmen minus Ausgaben und „${z.text}“`, wert("summeEinnahmen") - wert("summeAusgaben"), z.wert, "Gibt es dazwischen Hinzurechnungen oder Abzüge, z. B. einen Investitionsabzugsbetrag, wird der Fall nicht unterstützt.");
      }
    }
    for (const [g, name] of Object.entries(AV_GRUPPEN)) {
      if (!["BuchwertAnfang", "Zugaenge", "Afa", "Abgaenge", "BuchwertEnde"].some((f) => alt.has(g + f))) continue;
      pruefe(`AVEÜR, ${name}: Anfang plus Zugänge minus AfA und Abgänge, und Ende`, wert(`${g}BuchwertAnfang`) + wert(`${g}Zugaenge`) - wert(`${g}Afa`) - wert(`${g}Abgaenge`), wert(`${g}BuchwertEnde`));
    }
    if (alt.has("summeAfaBeweglich")) pruefe("AVEÜR: AfA der beweglichen Güter und ihre Summe", wert("kfzAfa") + wert("bueroAfa") + wert("andereAfa"), wert("summeAfaBeweglich"));
  }
  if (v.anlage === "anlage-v") {
    if (alt.has("kuerzung")) fehler.push("Anlage V: Die Kürzung wegen verbilligter Vermietung wird beim Vergleich nicht unterstützt.");
    if (pflicht("summeEinnahmen", "summeWerbungskosten", "ueberschuss")) {
      pruefe("Einzelne Einnahmen und Summe der Einnahmen", von((s) => V_EINNAHMEN.test(s)), wert("summeEinnahmen"));
      // „erhaltungGesamt“ nennt nur den ganzen Betrag, abgezogen wird der Teil dieses Jahres.
      pruefe("Einzelne Kosten und Summe der Werbungskosten", von((s) => !V_EINNAHMEN.test(s) && s !== "erhaltungGesamt" && s !== "enthalteneVorsteuer" && s !== "kuerzung"), wert("summeWerbungskosten"));
      pruefe("Einnahmen minus Werbungskosten und Überschuss", wert("summeEinnahmen") - wert("summeWerbungskosten"), wert("ueberschuss"));
    }
  }
  return pruefungen;
}

/** Was am 31.12. da war, muss am 1.1. noch da sein. */
function pruefeAnschluss(v: Vorjahreserklaerung, alt: ReadonlyMap<string, Erklaerungszeile>, neu: Neu, pruefungen: Pruefung[], klaeren: string[], fehler: string[]): void {
  const altWert = (s: string): Cent => alt.get(s)?.wert ?? 0;
  const neuWert = (s: string): Cent => neu.werte.get(s)?.wert ?? 0;
  if (v.anlage === "euer") {
    const mitVerzeichnis = [...alt.values()].some((z) => z.formular !== ANLAGEN.euer.name);
    if (!mitVerzeichnis) {
      const noetig = ["afaBeweglich", "afaImmateriell", "restbuchwerte"].some((s) => altWert(s) !== 0) || Object.keys(AV_GRUPPEN).some((g) => neuWert(`${g}BuchwertAnfang`) !== 0);
      if (noetig) klaeren.push(`Die Anlage AVEÜR ${v.jahr} fehlt in der Datei. Ob die Restwerte deiner Geräte zum neuen Jahr passen, ist nicht geprüft.`);
      return;
    }
    for (const [g, name] of Object.entries(AV_GRUPPEN)) {
      const [ende, anfang] = [altWert(`${g}BuchwertEnde`), neuWert(`${g}BuchwertAnfang`)];
      if (ende === 0 && anfang === 0) continue;
      const was = `AVEÜR, ${name}: Ende ${v.jahr} und Anfang ${neu.jahr}`;
      pruefungen.push({ was, linksCent: ende, rechtsCent: anfang });
      if (ende !== anfang) fehler.push(`${was}: ${alsText(ende)} gegen ${alsText(anfang)}. In der Buchungsdatei ${neu.jahr} fehlt ein Gerät aus früheren Jahren, oder ein „buchwertVorjahr“ oder eine Gruppe ist falsch.`);
    }
  }
  if (v.anlage === "anlage-v") {
    for (const [von, nach] of [["erhaltungVerteilt", "erhaltungVor1"], ["erhaltungVor1", "erhaltungVor2"], ["erhaltungVor2", "erhaltungVor3"], ["erhaltungVor3", "erhaltungVor4"]] as const) {
      const [a, n] = [altWert(von), neuWert(nach)];
      if (Math.abs(a - n) <= RUNDUNG_REPARATUR_CENT) continue;
      klaeren.push(`${alt.get(von)?.text ?? neu.werte.get(nach)?.text ?? von}: ${v.jahr} waren es ${alsText(a)}, ${neu.jahr} sind es ${alsText(n)}. Verteilt wird gleichmäßig auf zwei bis fünf Jahre (§ 82b EStDV). Ist die Verteilung zu Ende, oder fehlt etwas unter „erhaltungFrueher“?`);
    }
  }
}

/** Vergleicht eine Steuererklärung des Vorjahres Zeile für Zeile mit dem neuen Jahr. */
export function vergleicheVorjahr(v: Vorjahreserklaerung, neuerInhalt: string): Vorjahresvergleich {
  const { name: titel, thema } = ANLAGEN[v.anlage];
  const nachJahr = v.jahr + 1;
  const wissen = ladeWissen("vorjahr", nachJahr);
  const alt = new Map(v.zeilen.map((z) => [z.schluessel, z]));
  const fehler: string[] = [];
  if (alt.size === 0) fehler.push("„zeilen“ ist leer. Trag jede ausgefüllte Zeile des alten Formulars ein.");
  const pruefungen = alt.size === 0 ? [] : pruefeSummen(v, alt, fehler);
  if (fehler.length > 0) throw new SteuernFehler(fehler);

  const neu = rechneNeu(v.anlage, neuerInhalt);
  if (neu.jahr !== nachJahr) throw new SteuernFehler(`Die Vorjahrdatei gilt für ${v.jahr}, die Datei aus „--anlage“ für ${neu.jahr}. Erwartet wird ${nachJahr}.`);
  if (neu.name !== v.name) throw new SteuernFehler(`Die Namen sind verschieden: „${v.name}“ in der Vorjahrdatei, „${neu.name}“ in der Datei für ${nachJahr}. Gehören beide zusammen, schreib „name“ gleich.`);
  const klaeren: string[] = [];
  pruefeAnschluss(v, alt, neu, pruefungen, klaeren, fehler);
  if (fehler.length > 0) throw new SteuernFehler(fehler);

  // Der Gewinn steht in der EÜR dreimal, und diese Zeile nennt das Programm im neuen Jahr nur als Hinweis.
  const ausgelassen = new Set(["korrigierterGewinn", "gewinnVorZinsen", "erhaltungGesamt", "enthalteneVorsteuer"]);
  const altesFormular = ladeWissen(thema, v.jahr).datei.zeilen;
  const reihenfolge = Object.keys(altesFormular);
  const platz = (s: string): number => (reihenfolge.includes(s) ? reihenfolge.indexOf(s) : reihenfolge.length);
  const zeilen = [...new Set([...alt.keys(), ...neu.werte.keys()])].filter((s) => !ausgelassen.has(s)).sort((a, b) => platz(a) - platz(b)).map((schluessel): Vergleichszeile => {
    const a = alt.get(schluessel);
    const n = neu.werte.get(schluessel);
    const einheit = v.anlage === "anlage-n" && ANZAHLFELD.test(schluessel) ? "Anzahl" : "Cent";
    const [aw, nw] = [a?.wert ?? 0, n?.wert ?? 0];
    const formular = altesFormular[schluessel]?.formular ?? titel;
    const klasse = schluessel === "steuerklasse" && aw !== 0 && nw !== 0;
    return {
      schluessel, formular, text: a?.text ?? n?.text ?? schluessel, einheit,
      alt: a ? { zeile: a.zeile, kennzahl: a.kennzahl, wert: a.wert, quelle: a.quelle } : null,
      neu: n ? { zeile: n.zeile, wert: n.wert } : null,
      unterschied: nw - aw, auffaellig: formular !== titel ? null : klasse ? (aw === nw ? null : "andere Steuerklasse") : auffaelligWeil(aw, nw, einheit),
    };
  });
  const zeigen = (wert: number, einheit: Vergleichszeile["einheit"]): string => (einheit === "Cent" ? alsText(wert) : String(wert));

  return {
    art: "vorjahr-vergleich", vonJahr: v.jahr, nachJahr, anlage: v.anlage, name: v.name, zeilen, pruefungen,
    auffaellig: zeilen.filter((z) => z.auffaellig !== null).map((z) => `${z.text}: ${zeigen(z.alt?.wert ?? 0, z.einheit)} → ${zeigen(z.neu?.wert ?? 0, z.einheit)}, ${z.auffaellig}`),
    klaeren,
    grenze: `Genannt wird, was um mindestens ${alsText(AUFFAELLIG.mindestensCent)} und mehr als ${AUFFAELLIG.mehrAlsProzent} % abweicht, bei Tagen und Kilometern um mindestens ${AUFFAELLIG.mindestensAnzahl} und mehr als ${AUFFAELLIG.mehrAlsProzent} %, und jeder Wechsel zwischen Plus und Minus. Das ist eine eigene Wahl des Programms, keine Grenze des Finanzamts.`,
    hinweise: [
      ...neu.hinweise,
      "Eine Abweichung ist kein Fehler. Prüf, ob du sie erklären kannst, und ob etwas fehlt oder in der falschen Zeile steht.",
      ...(pruefungen.length === 0 ? [`Die ${titel} hat keine Summe über alle Zeilen. Das Programm kann deshalb nicht prüfen, ob die alten Werte richtig übertragen sind. Vergleiche sie selbst mit dem Formular.`] : []),
      ...(v.anlage === "euer" ? ["Die Anlage AVEÜR ändert sich jedes Jahr. Ihre Zeilen stehen in der Tabelle, werden aber nicht als auffällig genannt. Geprüft ist, ob die Restwerte anschließen."] : []),
      ...(alt.has("erhaltungGesamt") ? ["Der ganze Betrag verteilter Reparaturen wird nicht verglichen, nur der Teil je Jahr."] : []),
      "Hinweise zum neuen Jahr zeigt der Befehl für dieses Formular selbst.",
      `Hat das Finanzamt ${v.jahr} etwas geändert, zeigt das der Befehl „bescheid“. Hier zählt, was du erklärt hast.`,
    ],
    offeneRechtsfragen: [`Ab welcher Abweichung das Finanzamt nachfragt, ist nicht veröffentlicht (§ 88 Abs. 5 Satz 4 AO).`],
    quellen: Object.entries(wissen.datei.quellen).filter(([id]) => id === "ao88" || (id === "estdv82b" && v.anlage === "anlage-v")).map(([, q]) => q),
    nichtUnterstuetzt: VORJAHR_ERKLAERUNG_NICHT_UNTERSTUETZT,
  };
}
