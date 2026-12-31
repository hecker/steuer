/** Buchungen suchen und filtern. Alles steht in der Adresse, deshalb geht es ohne Skript und mit der Zurück-Taste. */
import { type Buchung, type Cent, alsEingabe, tagAlsText } from "@steuern/rechenkern";
import type { Betrieb } from "./daten.ts";
import { ART } from "./worte.ts";

export const NUR = {
  offen: "Noch nicht bezahlt",
  "ohne-beleg": "Ohne Beleg",
  "beleg-weg": "Beleg nicht im Ordner",
} as const;

export interface Filter {
  suche: string;
  /** "2026-03", "2026-Q1" oder "" */
  zeitraum: string;
  art: string;
  nur: string;
}

/** Unbekannte Werte fallen weg, statt still nichts zu finden. */
export function leseFilter(suche: URLSearchParams): Filter {
  const erlaubt = (name: string, passt: (wert: string) => boolean): string => {
    const wert = suche.get(name) ?? "";
    return passt(wert) ? wert : "";
  };
  return {
    suche: (suche.get("suche") ?? "").trim().slice(0, 200),
    zeitraum: erlaubt("zeitraum", (w) => /^\d{4}-(Q[1-4]|0[1-9]|1[0-2])$/.test(w)),
    art: erlaubt("art", (w) => Object.hasOwn(ART, w)),
    nur: erlaubt("nur", (w) => Object.hasOwn(NUR, w)),
  };
}

export const istGefiltert = (f: Filter): boolean => Object.values(f).some((w) => w !== "");

const TAGE = ["rechnungsdatum", "leistungsdatum", "zahlungsdatum"];
/** Alle Tage der Buchung, so wie sie auf der Seite stehen */
export const tageVon = (b: Buchung): string[] => TAGE.map((feld) => (b as unknown as Record<string, unknown>)[feld]).filter((t) => typeof t === "string").map(tagAlsText);

/** „Café“ findet auch „Cafe“. */
const glatt = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export const betragVon = (b: Buchung): Cent | null => ("netto" in b ? b.netto : "betrag" in b ? b.betrag : null);

function imZeitraum(b: Buchung, zeitraum: string): boolean {
  const quartal = /^(\d{4})-Q(\d)$/.exec(zeitraum);
  return ["rechnungsdatum", "zahlungsdatum"].some((feld) => {
    const t = (b as unknown as Record<string, unknown>)[feld];
    if (typeof t !== "string") return false;
    return quartal ? t.startsWith(`${quartal[1]}-`) && Math.ceil(Number(t.slice(5, 7)) / 3) === Number(quartal[2]) : t.startsWith(`${zeitraum}-`);
  });
}

const verkaufOffen = (b: Buchung): boolean => b.art === "anlage" && b.abgang?.art === "verkauf" && b.abgang.zahlungsdatum === null;

export function filtere(d: Betrieb, f: Filter): Buchung[] {
  // „1.234,50 €“ und „1234,50“ meinen dasselbe. „€“ allein sucht nichts.
  const worte = glatt(f.suche).split(/\s+/).filter((w) => w !== "" && w !== "€").map((w) => (/^-?[\d.]+(,\d*)?€?$/.test(w) && !/^\d+\.\d+\.\d*$/.test(w) ? w.replace(/\.(?=\d{3}(\D|$))/g, "").replace("€", "") : w));
  return d.buchhaltung.buchungen.filter((b) => {
    if (f.art !== "" && b.art !== f.art) return false;
    if (f.zeitraum !== "" && !imZeitraum(b, f.zeitraum)) return false;
    const stand = d.belege.get(b.id)?.stand;
    if (f.nur === "offen" && !("zahlungsdatum" in b && b.zahlungsdatum === null) && !verkaufOffen(b)) return false;
    if (f.nur === "ohne-beleg" && stand !== "fehlt") return false;
    if (f.nur === "beleg-weg" && stand !== "nicht-gefunden" && stand !== "unbekannt") return false;
    if (worte.length === 0) return true;
    const betraege = [betragVon(b), "netto" in b ? b.netto + b.steuer : null, "zahlbetrag" in b ? b.zahlbetrag : null].map((c) => (c === null ? "" : alsEingabe(c)));
    const text = glatt([b.text, b.beleg, b.notiz, b.id, ...tageVon(b), ...betraege].join(" "));
    return worte.every((w) => text.includes(w));
  });
}
