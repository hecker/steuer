/**
 * Umbuchungen zwischen eigenen Konten stehen auf beiden Konten. Liegt der zweite Auszug vor, muss der Gegenumsatz darin stehen.
 * Sonst bleibt die Umbuchung offen. Fehlt der zweite Auszug, kann nur der Mensch sagen, ob sie stimmt.
 */
import { type Tag, plusTage, tageZwischen } from "../gemeinsam/datum.ts";
import type { Umsatz } from "./format.ts";

export const ibanForm = (konto: string): string => konto.replaceAll(" ", "").toUpperCase();

export type Gegenprobe =
  | { stand: "gefunden"; gegen: Umsatz }
  /** Der andere Auszug deckt die Tage ab, der Umsatz fehlt dort. Ist kein Konto genannt: alle anderen Auszüge */
  | { stand: "fehlt" }
  | { stand: "mehrdeutig" }
  /** Der andere Auszug fehlt oder endet zu früh, oder ein eigenes Konto ohne Auszug kommt infrage */
  | { stand: "nicht-pruefbar" };

export interface Umbuchungslage {
  /** Alle eigenen Konten, auch solche ohne Umsatz und ohne Auszug */
  eigene: ReadonlySet<string>;
  zeitraeume: ReadonlyMap<string, { von: Tag; bis: Tag }>;
  /** Entscheidungen des Menschen mit „umbuchung“, je Eintrag */
  bestaetigt: readonly (readonly Umsatz[])[];
  frei: readonly Umsatz[];
  /** Gibt es zu Betrag und Tag auch eine Buchung? */
  buchungMoeglich: (u: Umsatz) => boolean;
  tage: number;
}

/** Das genannte eigene Gegenkonto, sonst null. */
export function zielkonto(u: Umsatz, eigene: ReadonlySet<string>): string | null {
  const ziel = u.gegenkonto === null ? null : ibanForm(u.gegenkonto);
  return ziel !== null && ziel !== ibanForm(u.konto) && eigene.has(ziel) ? ziel : null;
}

/** Prüft jede bestätigte und jede vermutete Umbuchung. Ein Gegenumsatz zählt nur für eine Umbuchung. */
export function pruefeUmbuchungen(l: Umbuchungslage): Map<Umsatz, Gegenprobe> {
  const ergebnis = new Map<Umsatz, Gegenprobe>();
  const verbinde = (u: Umsatz, v: Umsatz): void => {
    ergebnis.set(u, { stand: "gefunden", gegen: v });
    ergebnis.set(v, { stand: "gefunden", gegen: u });
  };
  const gegenseitig = (u: Umsatz, v: Umsatz): boolean => ibanForm(u.konto) !== ibanForm(v.konto) && u.betragCent === 0 - v.betragCent;

  // Was der Mensch zusammen in einen Eintrag geschrieben hat, gehört zusammen.
  for (const us of l.bestaetigt) {
    const offen = new Map<string, Umsatz[]>();
    for (const u of us) {
      const partner = (offen.get(String(0 - u.betragCent)) ?? []);
      const i = partner.findIndex((v) => gegenseitig(u, v));
      if (i >= 0) verbinde(u, partner.splice(i, 1)[0] as Umsatz);
      else offen.set(String(u.betragCent), [...(offen.get(String(u.betragCent)) ?? []), u]);
    }
  }

  const bestaetigt = new Set(l.bestaetigt.flat());
  const pruefen = [...bestaetigt, ...l.frei.filter((u) => zielkonto(u, l.eigene) !== null)];
  const lager = new Map<string, Umsatz[]>();
  for (const v of [...bestaetigt, ...l.frei]) {
    const k = `${v.betragCent}|${v.buchungstag}`;
    const da = lager.get(k);
    if (da) da.push(v);
    else lager.set(k, [v]);
  }
  const moegliche = (u: Umsatz, abstand: number): Umsatz[] => (abstand === 0 ? [0] : [abstand, -abstand])
    .flatMap((d) => lager.get(`${0 - u.betragCent}|${plusTage(u.buchungstag, d)}`) ?? [])
    .filter((v) => {
      if (ergebnis.has(v) || !gegenseitig(u, v)) return false;
      const [zu, zv] = [zielkonto(u, l.eigene), zielkonto(v, l.eigene)];
      if ((zu !== null && zu !== ibanForm(v.konto)) || (zv !== null && zv !== ibanForm(u.konto))) return false;
      // Nennt eine Seite ein fremdes Konto, ist es keine Umbuchung.
      return !(zu === null && u.gegenkonto !== null) && !(zv === null && v.gegenkonto !== null);
    });
  const nenntSich = (u: Umsatz, v: Umsatz): boolean => zielkonto(u, l.eigene) === ibanForm(v.konto) && zielkonto(v, l.eigene) === ibanForm(u.konto);

  // Erst nennen sich beide Seiten gegenseitig, dann nennt nur eine die andere, zuletzt hat der Mensch beide bestätigt.
  for (const stufe of [1, 2, 3]) {
    for (let abstand = 0; abstand <= l.tage; abstand++) {
      for (const u of pruefen) {
        if (ergebnis.has(u)) continue;
        const v = moegliche(u, abstand).find((x) => {
          if (stufe === 1) return nenntSich(u, x);
          if (stufe === 3) return bestaetigt.has(u) && bestaetigt.has(x);
          return bestaetigt.has(x) || zielkonto(x, l.eigene) !== null;
        });
        if (v) verbinde(u, v);
        else if (stufe === 2) {
          // Die andere Seite nennt kein Gegenkonto: Nur eindeutig, wenn nichts anderes infrage kommt.
          const namenlos = Array.from({ length: l.tage + 1 }, (_, d) => moegliche(u, d)).flat();
          const [erster] = namenlos;
          if (!erster || zielkonto(u, l.eigene) === null || namenlos.some((x) => bestaetigt.has(x))) continue;
          if (namenlos.length === 1 && !l.buchungMoeglich(erster)) verbinde(u, erster);
          else ergebnis.set(u, { stand: "mehrdeutig" });
        }
      }
    }
  }

  for (const u of pruefen) {
    if (ergebnis.has(u)) continue;
    const ziel = zielkonto(u, l.eigene);
    // Ohne genanntes Konto kommt jedes andere eigene infrage. Erst wenn alle Auszüge die Tage abdecken, fehlt der Gegenumsatz sicher.
    const infrage = ziel === null ? [...l.eigene].filter((k) => k !== ibanForm(u.konto)) : [ziel];
    // Geld kommt am selben Tag oder später an, als es abgeht.
    const [von, bis] = u.betragCent < 0 ? [u.buchungstag, plusTage(u.buchungstag, l.tage)] : [plusTage(u.buchungstag, -l.tage), u.buchungstag];
    const abgedeckt = infrage.length > 0 && infrage.every((k) => {
      const zeit = l.zeitraeume.get(k);
      return zeit !== undefined && zeit.von <= von && bis <= zeit.bis;
    });
    const andere = abgedeckt && Array.from({ length: l.tage + 1 }, (_, d) => moegliche(u, d)).some((vs) => vs.length > 0);
    ergebnis.set(u, { stand: !abgedeckt ? "nicht-pruefbar" : andere ? "mehrdeutig" : "fehlt" });
  }
  return ergebnis;
}

export const nahe = (a: Tag, b: Tag, tage: number): boolean => Math.abs(tageZwischen(a, b)) <= tage;
