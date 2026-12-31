/** Was laut Buchungen auf dem Konto stehen müsste, und welche Rechnungsnummern dazu gehören. */
import type { Buchhaltung, Buchung } from "../buchungen/format.ts";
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
    case "anlage": return 0 - (b.zahlbetrag ?? b.netto + b.steuer);
    case "umsatzsteuer": return b.richtung === "gezahlt" ? 0 - b.betrag : b.betrag;
    case "privatentnahme": return 0 - b.betrag;
    case "privateinlage": return b.betrag;
    case "homeoffice":
    case "kilometer": return null;
  }
}

/**
 * Sucht in Text, Beleg und Notiz nach Rechnungsnummern wie „RE-2026-014“ oder „2026/117“, klein und ohne Trennzeichen.
 * Jahre und Tage sind keine Nummern. Im Zweifel lieber keine: Die Nummer entscheidet nur zusammen mit dem Betrag.
 */
export function rechnungsnummern(texte: readonly (string | null)[]): string[] {
  const funde = texte.flatMap((t) => [...(t ?? "").matchAll(/(?<![A-Za-z0-9])(?:[A-Za-z]{1,4}[-_ ]?)?\d+(?:[-_/]\d+)*(?![A-Za-z0-9])/g)].map((m) => m[0]));
  return [...new Set(funde.flatMap((f) => {
    const nummer = f.toLowerCase().replace(/[^a-z0-9]/g, "");
    const ziffern = nummer.replace(/\D/g, "");
    const nurZiffern = nummer === ziffern;
    if (ziffern.length < (nurZiffern ? 4 : 3) || /^(19|20)\d\d$/.test(ziffern)) return [];
    if (nurZiffern && /^20\d\d(0[1-9]|1[0-2])$/.test(ziffern)) return [];
    if (istTag(ziffern.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3")) || istTag(ziffern.replace(/^(\d{2})(\d{2})(\d{4})$/, "$3-$2-$1"))) return [];
    return [nummer];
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

/** Welche Zahlungen nennt ein Text über ihre Rechnungsnummer? */
export function nummernsuche(alle: readonly Zahlung[]): (text: string) => Zahlung[] {
  const nummern = new Map<string, { muster: RegExp; zahlungen: Zahlung[] }>();
  for (const z of alle) {
    for (const n of z.rechnungsnummern) {
      const eintrag = nummern.get(n) ?? { muster: suchmuster(n), zahlungen: [] };
      eintrag.zahlungen.push(z);
      nummern.set(n, eintrag);
    }
  }
  return (text) => {
    const klein = text.toLowerCase();
    const dicht = klein.replace(/[^a-z0-9]/g, "");
    const treffer = new Set<Zahlung>();
    for (const [n, { muster, zahlungen: liste }] of nummern) {
      if (dicht.includes(n) && muster.test(klein)) for (const z of liste) treffer.add(z);
    }
    return [...treffer];
  };
}

const vorsatz = (nummer: string): string => /^[a-z]*/.exec(nummer)?.[0] ?? "";
const jahrDavor = (nummer: string): string | null => /^20\d\d/.exec(nummer.slice(vorsatz(nummer).length))?.[0] ?? null;

/**
 * Sehen beide wie Rechnungsnummern aus derselben Reihe aus? Dann sind verschiedene Nummern verschiedene Rechnungen.
 * „RE-2026-014“ und „RE-2026-099“ ja, „RE-2026-014“ und die Kundennummer „Kd 4711“ nein.
 */
export function gleicheReihe(a: string, b: string): boolean {
  const [va, vb] = [vorsatz(a), vorsatz(b)];
  if (va !== "" && va === vb) return true;
  if (jahrDavor(a) !== null && jahrDavor(a) === jahrDavor(b)) return true;
  return va === "" && vb === "" && a.length === b.length;
}
