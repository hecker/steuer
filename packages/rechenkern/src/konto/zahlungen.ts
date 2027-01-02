/** Was laut Buchungen auf dem Konto stehen müsste, und welche Rechnungsnummern dazu gehören. */
import type { Buchhaltung, Buchung, Firma } from "../buchungen/format.ts";
import { abziehbareVorsteuer, abzugProzent } from "../buchungen/gemischt.ts";
import { kosten } from "../buchungen/zusammenhang.ts";
import { type Tag, istTag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export interface Zahlung {
  /** „id“ der Buchung */
  id: string;
  art: Buchung["art"];
  text: string;
  beleg: string | null;
  /** positiv: Eingang, negativ: Ausgang */
  betragCent: Cent;
  /** null: in der Buchung als noch nicht bezahlt eingetragen */
  zahlungsdatum: Tag | null;
  rechnungsnummern: readonly string[];
}

function betrag(b: Buchung): Cent | null {
  switch (b.art) {
    case "einnahme": return b.netto + b.steuer;
    case "ausgabe":
      // Kosten eines privaten Autos sind keine Ausgabe des Betriebs. Vom Geschäftskonto bezahlt, stehen sie als „privatentnahme“ in der Datei.
      if (b.privatauto) return null;
      return 0 - (b.zahlbetrag ?? b.netto + b.steuer);
    case "anlage": return 0 - (b.zahlbetrag ?? b.netto + b.steuer);
    case "umsatzsteuer": return b.richtung === "gezahlt" ? 0 - b.betrag : b.betrag;
    case "privatentnahme": return 0 - b.betrag;
    case "privateinlage": return b.betrag;
    case "homeoffice":
    case "kilometer": return null;
  }
}

/** Kürzel für Rechnungsnummern. „RE-2026-019“, „RG 2026-019“ und „Rechnung 2026-019“ meinen dieselbe Rechnung. */
const RECHNUNGSKUERZEL: ReadonlySet<string> = new Set(["re", "rg", "rn", "rnr", "nr", "no", "inv", "ar"]);
/** Stehen oft vor Datum und Nummer, gehören aber nicht dazu. */
const KEIN_KUERZEL: ReadonlySet<string> = new Set(["zu", "zur", "zum", "vom", "von", "am", "ab", "bis", "per", "für", "fuer", "und", "abo", "ust", "scan", "img", "foto", "dok", "doc", "pdf", "tel"]);

const istJahr = (g: string): boolean => /^(19|20)\d\d$/.test(g);
const istMonat = (g: string): boolean => /^(0?[1-9]|1[0-2])$/.test(g);

/** Datum, Monat oder Zeitraum ohne Kürzel davor, z. B. „2026-03-05“, „04/2026“, „15/04“, „01/2026-03/2026“. „2026-1001“ ist eine Nummer. */
function istZeitangabe(gruppen: readonly string[]): boolean {
  const [a = "", b = "", c = ""] = gruppen;
  const zwei = (g: string): string => g.padStart(2, "0");
  switch (gruppen.length) {
    case 1: return /^20\d\d(0[1-9]|1[0-2])$/.test(a) || istTag(a.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3")) || istTag(a.replace(/^(\d{2})(\d{2})(\d{4})$/, "$3-$2-$1"));
    case 2: return (istJahr(a) && (istMonat(b) || istJahr(b))) || (istMonat(a) && istJahr(b)) || (a.length <= 2 && b.length <= 2);
    case 3: return istTag(`${a}-${zwei(b)}-${zwei(c)}`) || istTag(`${c.length === 2 ? `20${c}` : c}-${zwei(b)}-${zwei(a)}`);
    default: return gruppen.every((g) => g.length <= 2 || istJahr(g));
  }
}

const KURZ_NACH_KUERZEL = new RegExp(`(?<![\\p{L}\\d])((?:${[...RECHNUNGSKUERZEL].join("|")})[-_. ]{0,2}20\\d\\d)(?:\\s?[-_/.]\\s?|\\s)(\\d{1,2})(?!\\d|[.,]\\d)`, "giu");

/** „RE 2026 099“, „2026.099“ und „2026 – 099“ werden zu „2026-099“. Beträge wie „2026 312,00“ bleiben getrennt, volle Tage fallen weg. */
const einheitlich = (text: string): string => text
  .replace(/[\u2010-\u2015\u2212]/g, "-")
  .replace(/(?<!\d)\d{1,2}\.\d{1,2}\.\d{4}(?!\d)/g, " | ")
  .replace(/(?<!\d[/.-]?)(20\d\d)(?:\s?[-_/.]\s?|\s)(\d{3,5})(?!\d|[.,]\d)/g, "$1-$2")
  .replace(KURZ_NACH_KUERZEL, "$1-$2");

/**
 * Sucht Rechnungsnummern wie „RE-2026-014“ oder „2026/117“, klein und ohne Trennzeichen.
 * Jahre, Monate und Tage sind keine Nummern, außer nach einem Kürzel: „04/2026“ nein, „RE-04/2026“ ja.
 * Im Zweifel lieber keine: Die Nummer entscheidet nur zusammen mit dem Betrag.
 */
export function rechnungsnummern(texte: readonly (string | null)[]): string[] {
  const funde = texte.flatMap((t) => [...einheitlich(t ?? "").matchAll(/(?<![\p{L}\d])(?:(\p{L}{1,4})([-_ ]?))?(\d+(?:[-_/]\d+)*)(?![\p{L}\d])/gu)]);
  return [...new Set(funde.flatMap(([, wort = "", trenner = "", zahl = ""]) => {
    const davor = wort.toLowerCase();
    const gruppen = zahl.split(/[-_/]/);
    const ziffern = gruppen.join("");
    if ((davor === "q" || davor === "kw") && gruppen.length > 1) return [];
    const kuerzel = KEIN_KUERZEL.has(davor) || !/^[a-z]*$/.test(davor) ? "" : davor;
    if (ziffern.length < (kuerzel === "" ? 4 : 3) || istJahr(ziffern)) return [];
    const sicher = RECHNUNGSKUERZEL.has(kuerzel) || (kuerzel !== "" && trenner !== " ");
    return !sicher && istZeitangabe(gruppen) ? [] : [kuerzel + ziffern];
  }))];
}

/** Banken brechen den Verwendungszweck mitten im Wort um, deshalb darf zwischen den Zeichen etwas stehen. */
function suchmuster(nummer: string): RegExp {
  return new RegExp(`(?<!${/^\d/.test(nummer) ? "\\d" : "[a-z0-9]"})${[...nummer].join("[-_/. ]{0,2}")}(?!\\d)`);
}

export function zahlungen(b: Buchhaltung): Zahlung[] {
  return b.buchungen.flatMap((buchung) => {
    const betragCent = betrag(buchung);
    if (betragCent === null || betragCent === 0 || !("zahlungsdatum" in buchung)) return [];
    const { id, art, text, beleg, zahlungsdatum } = buchung;
    return [{ id, art, text, beleg, betragCent, zahlungsdatum, rechnungsnummern: rechnungsnummern([text, beleg?.replace(/\.[a-z0-9]{2,5}$/i, "") ?? null, buchung.notiz]) }];
  });
}

/** Privater Teil einer gemischten Zahlung: genau der Betrag, den die EÜR als „privatentnahme“ nennt */
function privaterTeil(firma: Firma, b: Buchung, jahr: number): Cent {
  if ((b.art !== "ausgabe" && b.art !== "anlage") || !b.gemischteNutzung || b.zahlbetrag !== null) return 0;
  if (b.art === "anlage") return b.gemischteNutzung.einkommensteuer === "privat" ? kosten(firma, b, jahr) : 0;
  return abzugProzent(b, jahr) < 100 ? b.netto + b.steuer - kosten(firma, b, jahr) - abziehbareVorsteuer(firma, b) : 0;
}

/**
 * Entnahmen, die nur den privaten Teil eines Kaufs zeigen. Auf dem Konto steht dafür kein eigener Umsatz.
 * Tag und Betrag müssen genau passen. Gab es doch eine eigene Zahlung, bleibt ihr Umsatz offen und fällt auf.
 */
export function enthalteneEntnahmen({ firma, jahr, buchungen }: Buchhaltung): { entnahme: string; kauf: string }[] {
  const frei = buchungen.flatMap((b) => (b.art === "privatentnahme" ? [b] : []));
  return buchungen.flatMap((b) => {
    const teil = privaterTeil(firma, b, jahr);
    if (teil <= 0 || !("zahlungsdatum" in b) || b.zahlungsdatum === null) return [];
    const i = frei.findIndex((e) => e.betrag === teil && e.zahlungsdatum === b.zahlungsdatum);
    return i < 0 ? [] : frei.splice(i, 1).map((e) => ({ entnahme: e.id, kauf: b.id }));
  });
}

const vorsatz = (nummer: string): string => /^[a-z]*/.exec(nummer)?.[0] ?? "";
export const ziffernVon = (nummer: string): string => nummer.slice(vorsatz(nummer).length);
const jahrDavor = (nummer: string): string | null => /^20\d\d/.exec(ziffernVon(nummer))?.[0] ?? null;

/** Dieselbe Nummer, auch wenn ein Rechnungskürzel fehlt oder anders lautet. */
export function gleicheNummer(a: string, b: string): boolean {
  const [va, vb] = [vorsatz(a), vorsatz(b)];
  return ziffernVon(a) === ziffernVon(b) && (va === vb || va === "" || vb === "" || (RECHNUNGSKUERZEL.has(va) && RECHNUNGSKUERZEL.has(vb)));
}

/**
 * Welche Zahlungen nennt ein Umsatz über ihre Rechnungsnummer?
 * Mit anderem oder ohne Kürzel zählt die Nummer nur in derselben Richtung: „RG 2026-019“ eines Lieferanten ist nicht deine „RE-2026-019“.
 */
export function nummernsuche(alle: readonly Zahlung[], nummernVon: (z: Zahlung) => readonly string[]): (text: string, betragCent: Cent) => Zahlung[] {
  const nummern = new Map<string, { muster: RegExp; zahlungen: Zahlung[] }>();
  const nachZiffern = new Map<string, Set<string>>();
  for (const z of alle) {
    for (const n of nummernVon(z)) {
      const eintrag = nummern.get(n) ?? { muster: suchmuster(n), zahlungen: [] };
      eintrag.zahlungen.push(z);
      nummern.set(n, eintrag);
      nachZiffern.set(ziffernVon(n), (nachZiffern.get(ziffernVon(n)) ?? new Set()).add(n));
    }
  }
  return (text, betragCent) => {
    // Ein Datum darf nicht wie die Nummer „2026-1001“ aussehen.
    const klein = text.toLowerCase().replace(/(?<![a-z0-9][-_/]?)(?:\d{4}-\d{2}-\d{2}|\d{1,2}([./])\d{1,2}\1\d{4})(?!\d)/g, " | ");
    const dicht = klein.replace(/[^a-z0-9]/g, "");
    const treffer = new Set<Zahlung>();
    for (const [n, { muster, zahlungen: liste }] of nummern) {
      if (dicht.includes(n) && muster.test(klein)) for (const z of liste) treffer.add(z);
    }
    for (const m of rechnungsnummern([text])) {
      for (const n of nachZiffern.get(ziffernVon(m)) ?? []) {
        if (gleicheNummer(n, m)) for (const z of nummern.get(n)?.zahlungen ?? []) if (z.betragCent > 0 === betragCent > 0) treffer.add(z);
      }
    }
    return [...treffer];
  };
}

/** Nummern, die eine andere Rechnung ausschließen. Bei Ausgaben ist die Nummer im Dateinamen oft deine eigene, nicht die des Lieferanten. */
export const eindeutigeNummern = (z: Zahlung): readonly string[] => (z.art === "einnahme" ? z.rechnungsnummern : rechnungsnummern([z.text]));

/**
 * Sehen beide wie verschiedene Rechnungsnummern aus derselben Reihe aus? Dann sind es verschiedene Rechnungen.
 * „RE-2026-014“ und „RE-2026-099“ ja, „RE-2026-014“ und die Kundennummer „Kd 4711“ nein.
 */
export function gleicheReihe(a: string, b: string): boolean {
  const [va, vb] = [vorsatz(a), vorsatz(b)];
  if (ziffernVon(a) === ziffernVon(b)) return false;
  if (va !== "" && va === vb) return true;
  if (jahrDavor(a) !== null && jahrDavor(a) === jahrDavor(b)) return true;
  return va === "" && vb === "" && a.length === b.length;
}
