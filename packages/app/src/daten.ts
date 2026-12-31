/** Macht aus den Dateien im Ordner das, was die Seiten zeigen. Alle Zahlen kommen aus dem Rechenkern. */
import {
  type Buchhaltung, type Euer, type Holdingabschluss, type OffeneZahlung, SteuernFehler, type Tag, type Zeitraumstand,
  berechneEuer, berechneHolding, fristSteuererklaerungen, leseBuchhaltung, leseHolding, offeneZahlungen, unterstuetzteJahre, voranmeldungsstaende,
} from "@steuern/rechenkern";
import { type Inhalt, Lesefehler, durchsuche, liesText } from "./ordner.ts";

export interface Frage {
  text: string;
  /** Datei, in der sie steht */
  quelle: string;
}

export type Belegstand = "gefunden" | "nicht-gefunden" | "nur-text" | "fehlt" | "unbekannt";

interface Basis {
  pfad: string;
  geaendert: Date | null;
}

export interface Betrieb extends Basis {
  art: "betrieb";
  jahr: number;
  firma: string;
  buchhaltung: Buchhaltung;
  hinweise: string[];
  voranmeldungen: Zeitraumstand[];
  /** Zeitraum ohne gebuchte Zahlung, für den sie in einer anderen Datei derselben Firma steht */
  zahlungAnderswo: Map<string, string>;
  euer: Euer | null;
  euerFehler: readonly string[];
  fristErklaerungen: Tag;
  offeneZahlungen: OffeneZahlung[];
  belege: ReadonlyMap<string, Belegstand>;
  fragen: Frage[];
}

export interface Holding extends Basis {
  art: "holding";
  jahr: number;
  firma: string;
  abschluss: Holdingabschluss;
  fragen: Frage[];
}

export interface Kaputt extends Basis {
  art: "kaputt";
  /** Die Datei ist vielleicht in Ordnung, aber für dieses Jahr gibt es noch keine Regeln */
  jahrFehlt: number | null;
  fehler: readonly string[];
}

export type Datei = Betrieb | Holding | Kaputt;

export interface Bestand {
  heute: Tag;
  dateien: Datei[];
  /** JSON-Dateien, die weder Buchungs- noch Holdingdatei sind */
  andere: string[];
  /** Offene Fragen, die zu keiner lesbaren Datei gehören */
  fragenOhneDatei: Frage[];
  inhalt: Inhalt;
}

const FRAGENDATEI = /^offene-punkte(?:-(\d{4}))?\.md$/;
const UNSER_NAME = /^(buchungen|holding)/i;
const ordnerVon = (pfad: string): string => pfad.slice(0, pfad.lastIndexOf("/") + 1);
const nameVon = (pfad: string): string => pfad.slice(pfad.lastIndexOf("/") + 1);

/** Jeder Listenpunkt ist eine Frage, `[x]` heißt erledigt. Anderer Text geht nicht verloren, nur Überschriften fallen weg. */
export function leseFragen(text: string): string[] {
  const fragen: { text: string; erledigt: boolean }[] = [];
  let anschluss = false;
  for (const zeile of text.split(/\r?\n/)) {
    const inhalt = zeile.trim();
    if (inhalt === "" || /^#{1,6}\s/.test(inhalt)) {
      anschluss = false;
      continue;
    }
    const punkt = /^(?:[-*+]|\d+[.)])\s+(?:\[([ xX])\]\s*)?(.*)$/.exec(inhalt);
    const letzte = fragen.at(-1);
    if (punkt) fragen.push({ text: punkt[2] ?? "", erledigt: (punkt[1] ?? " ") !== " " });
    else if (anschluss && letzte) letzte.text += ` ${inhalt}`;
    else fragen.push({ text: inhalt, erledigt: false });
    anschluss = true;
  }
  return fragen.filter((f) => !f.erledigt && f.text !== "").map((f) => f.text);
}

function lade(wurzel: string, pfad: string, heute: Tag, belegstand: (beleg: string | null) => Belegstand): Datei | null {
  let geaendert: Date | null = null;
  try {
    const gelesen = liesText(wurzel, pfad);
    geaendert = gelesen.geaendert;
    const { format, jahr } = kopfVon(gelesen.text);
    if (format === null && !UNSER_NAME.test(nameVon(pfad))) return null;
    if (jahr !== null && !unterstuetzteJahre("umsatzsteuer").includes(jahr)) {
      return { art: "kaputt", pfad, geaendert, jahrFehlt: jahr, fehler: [`Für ${jahr} gibt es hier noch keine Steuerregeln. Vorhanden: ${unterstuetzteJahre("umsatzsteuer").join(", ")}.`] };
    }
    if (format?.startsWith("steuern-holding/")) {
      const abschluss = berechneHolding(leseHolding(gelesen.text));
      return { art: "holding", pfad, geaendert, jahr: abschluss.jahr, firma: abschluss.firma, abschluss, fragen: [] };
    }
    const { buchhaltung, hinweise } = leseBuchhaltung(gelesen.text);
    const euer = versuche(() => berechneEuer(buchhaltung));
    return {
      art: "betrieb", pfad, geaendert, jahr: buchhaltung.jahr, firma: buchhaltung.firma.name, buchhaltung, hinweise,
      voranmeldungen: voranmeldungsstaende(buchhaltung, heute),
      zahlungAnderswo: new Map(),
      euer: euer.wert, euerFehler: euer.fehler,
      fristErklaerungen: fristSteuererklaerungen(buchhaltung.jahr),
      offeneZahlungen: offeneZahlungen(buchhaltung),
      belege: new Map(buchhaltung.buchungen.flatMap((b) => (b.beleg !== null || b.art === "einnahme" || b.art === "ausgabe" || b.art === "anlage" ? [[b.id, belegstand(b.beleg)]] : []))),
      fragen: [],
    };
  } catch (fehler) {
    if (fehler instanceof SteuernFehler) return { art: "kaputt", pfad, geaendert, jahrFehlt: null, fehler: fehler.meldungen };
    if (fehler instanceof Lesefehler) return UNSER_NAME.test(nameVon(pfad)) ? { art: "kaputt", pfad, geaendert, jahrFehlt: null, fehler: [fehler.message] } : null;
    return { art: "kaputt", pfad, geaendert, jahrFehlt: null, fehler: ["Beim Rechnen ist ein unerwarteter Fehler aufgetreten. Es gibt kein Ergebnis."] };
  }
}

/** format null: nicht unsere Datei. Ist das JSON ungültig, entscheidet, ob unser Format darin steht. Den Fehler meldet dann der Rechenkern. */
function kopfVon(text: string): { format: string | null; jahr: number | null } {
  try {
    const daten: unknown = JSON.parse(text);
    if (typeof daten !== "object" || daten === null) return { format: null, jahr: null };
    const { format, jahr } = daten as Record<string, unknown>;
    if (typeof format !== "string" || !format.startsWith("steuern-")) return { format: null, jahr: null };
    return { format, jahr: Number.isInteger(jahr) ? (jahr as number) : null };
  } catch {
    return { format: /"steuern-(buchungen|holding)\//.test(text) ? "steuern-?" : null, jahr: null };
  }
}

function versuche<T>(rechne: () => T): { wert: T | null; fehler: readonly string[] } {
  try {
    return { wert: rechne(), fehler: [] };
  } catch (fehler) {
    if (fehler instanceof SteuernFehler) return { wert: null, fehler: fehler.meldungen };
    throw fehler;
  }
}

/** Vergleicht nur Namen. Der Beleg selbst wird nicht geöffnet. */
function belegpruefer(wurzel: string, inhalt: Inhalt): (beleg: string | null) => Belegstand {
  // macOS speichert Umlaute anders als andere Systeme, und oft zählt Groß und Klein nicht. Deshalb eine gemeinsame Schreibweise.
  const einheitlich = (name: string): string => name.normalize("NFC").replaceAll("\\", "/").toLowerCase();
  const stamm = `${einheitlich(wurzel)}/`;
  const pfade = inhalt.dateien.map(einheitlich);
  const bekannt = new Set([...pfade, ...pfade.map(nameVon)]);
  const da = (name: string): boolean => {
    const voll = einheitlich(name.trim());
    const gesucht = voll.startsWith(stamm) ? voll.slice(stamm.length) : voll.replace(/^\.\//, "");
    return bekannt.has(gesucht) || pfade.some((p) => p.endsWith(`/${gesucht}`));
  };
  // Eine Endung enthält einen Buchstaben, „24.08.2026“ ist keine.
  const dateiname = (name: string): boolean => /\.(?=\d*[a-z])[a-z0-9]{2,5}$/i.test(name.trim());
  return (beleg) => {
    if (beleg === null) return "fehlt";
    const mehrere = beleg.split(/[,;]/);
    if (da(beleg) || (mehrere.length > 1 && mehrere.every(da))) return "gefunden";
    if (!dateiname(beleg)) return "nur-text";
    return inhalt.vollstaendig && inhalt.gesperrt.length === 0 ? "nicht-gefunden" : "unbekannt";
  };
}

export function ladeBestand(wurzel: string, heute: Tag): Bestand {
  const inhalt = durchsuche(wurzel);
  const belegstand = belegpruefer(wurzel, inhalt);
  const dateien: Datei[] = [];
  const andere: string[] = [];
  for (const pfad of inhalt.dateien.filter((d) => d.toLowerCase().endsWith(".json"))) {
    const datei = lade(wurzel, pfad, heute, belegstand);
    if (datei) dateien.push(datei);
    else andere.push(pfad);
  }
  const jahr = (d: Datei): number => (d.art === "kaputt" ? 9999 : d.jahr);
  dateien.sort((a, b) => jahr(b) - jahr(a) || (a.pfad < b.pfad ? -1 : 1));

  // Rund um den Jahreswechsel steht die Zahlung leicht nur in der Datei des neuen Jahres.
  const betriebe = dateien.filter((d) => d.art === "betrieb");
  for (const d of betriebe) {
    for (const { gebuchtCent, zeitraum } of d.voranmeldungen) {
      const andere = gebuchtCent !== null ? undefined : betriebe.find((x) => x !== d && x.firma === d.firma && x.jahr !== d.jahr
        && x.buchhaltung.buchungen.some((b) => b.art === "umsatzsteuer" && b.fuer === zeitraum.schluessel));
      if (andere) d.zahlungAnderswo.set(zeitraum.schluessel, andere.pfad);
    }
  }

  const fragenOhneDatei: Frage[] = [];
  for (const pfad of inhalt.dateien) {
    const name = FRAGENDATEI.exec(nameVon(pfad));
    if (!name) continue;
    let fragen: Frage[];
    try {
      fragen = leseFragen(liesText(wurzel, pfad).text).map((text) => ({ text, quelle: pfad }));
    } catch (fehler) {
      fragen = [{ text: fehler instanceof Lesefehler ? fehler.message : "Die Datei lässt sich nicht lesen.", quelle: pfad }];
    }
    const passend = dateien.filter((d) => d.art !== "kaputt" && ordnerVon(d.pfad) === ordnerVon(pfad) && (!name[1] || Number(name[1]) === d.jahr));
    for (const d of passend) if (d.art !== "kaputt") d.fragen.push(...fragen);
    if (passend.length === 0) fragenOhneDatei.push(...fragen);
  }
  return { heute, dateien, andere, fragenOhneDatei, inhalt };
}
