/**
 * Verbindet Buchung, Umsatz auf dem Konto und Beleg in beide Richtungen. Speichert nichts:
 * Der Beleg kommt aus dem Feld „beleg“ der Buchung, der Umsatz aus dem Kontoabgleich.
 */
import type { Buchung } from "../buchungen/format.ts";
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Kontoabgleich } from "../konto/abgleich.ts";

export const BELEGE_NICHT_UNTERSTUETZT: readonly string[] = [
  "Ob ein Beleg inhaltlich zur Buchung passt. Verbunden wird, was im Feld „beleg“ steht",
  "Belege lesen, z. B. Betrag und Tag aus PDF oder Foto, und Buchungen daraus vorschlagen",
  "Derselbe Beleg als zwei verschiedene Dateien, z. B. Foto und PDF. Gleich ist nur, was Byte für Byte gleich ist",
  "Tabellen, Kontoauszüge und gepackte Dateien (ZIP) in der Belegablage. Sie werden übergangen und genannt",
  "Ob bei einem verkauften Anlagegut auch der Beleg für den Verkauf da ist. Ein eigenes Feld gibt es dafür nicht. Beide Belege passen mit Komma in das Feld „beleg“",
  "Einen Beleg aus der Ablage entfernen oder ersetzen",
  "Schutz vor Änderungen: Die Prüfsumme zeigt eine Änderung, verhindert sie aber nicht. Eine Sicherung ersetzt sie auch nicht",
];

export interface Belegdatei {
  /** Nummer in der Ablage, z. B. „Beleg0007“, sonst der Pfad */
  kennung: string;
  /** Alle Dateien im Ordner mit genau diesem Inhalt */
  pfade: string[];
  /** Nennt eine andere Datei des Programms diesen Beleg, z. B. die Buchungen des Vorjahres? */
  andereDatei: boolean;
}

/** vorschlag: noch nicht bestätigt. erklaert: privat, Umbuchung und Ähnliches, von dir bestätigt. offen: keine eindeutige Buchung. */
export type Umsatzstand = "bestaetigt" | "vorschlag" | "betrag-weicht-ab" | "erklaert" | "offen" | "anderes-jahr";

export interface Umsatzverknuepfung { id: string; tag: Tag; betragCent: Cent; name: string; zweck: string; stand: Umsatzstand; buchungen: string[]; belege: string[] }
export interface Buchungsverknuepfung {
  id: string;
  art: Buchung["art"];
  text: string;
  /** Wie in der Buchungsdatei */
  beleg: string | null;
  belege: string[];
  umsaetze: string[];
  /** false: Umsatzsteuer, Entnahmen, Homeoffice und Fahrten haben meist keinen Beleg in diesem Ordner. */
  brauchtBeleg: boolean;
}
export interface Belegverknuepfung extends Belegdatei { buchungen: string[]; umsaetze: string[] }

export interface Verknuepfung {
  buchungen: Buchungsverknuepfung[];
  belege: Belegverknuepfung[];
  /** null: ohne Kontoauszug */
  umsaetze: Umsatzverknuepfung[] | null;
  /** Kein „beleg“ eingetragen oder keine Datei dazu gefunden */
  buchungenOhneBeleg: string[];
  belegeOhneBuchung: string[];
  /** Weder Buchung noch Beleg und auch keine bestätigte Erklärung */
  umsaetzeOhneBeides: string[];
}

const einmal = (liste: readonly string[]): string[] => [...new Set(liste)];

export function verknuepfe(buchungen: readonly Buchung[], belege: readonly Belegdatei[], belegeJeBuchung: ReadonlyMap<string, readonly string[]>, konto: Kontoabgleich | null): Verknuepfung {
  const zu = new Map<string, { stand: Umsatzstand; buchungen: string[] }>();
  if (konto) {
    const setze = (umsaetze: readonly string[], stand: Umsatzstand, gebucht: readonly string[] = []): void => {
      for (const u of umsaetze) zu.set(u, { stand, buchungen: [...gebucht] });
    };
    for (const z of konto.zuordnungen) setze(z.umsaetze, z.bestaetigt ? "bestaetigt" : "vorschlag", z.buchungen);
    for (const g of konto.betragWeichtAb) setze(g.umsaetze, "betrag-weicht-ab", g.buchungen);
    // Mehrere Möglichkeiten sind keine Verknüpfung.
    for (const g of konto.unklar) setze(g.umsaetze, "offen");
    for (const o of konto.ohneBuchung) setze(o.umsaetze, o.bestaetigt ? "erklaert" : "offen");
    for (const p of konto.fehltInBuchungen) setze([p.id], "offen");
    setze(konto.anderesJahr, "anderes-jahr");
  }
  const belegeVon = (ids: readonly string[]): string[] => einmal(ids.flatMap((id) => belegeJeBuchung.get(id) ?? []));
  const umsaetze = konto && konto.umsaetze.map((u): Umsatzverknuepfung => {
    const { stand, buchungen: gebucht } = zu.get(u.id) ?? { stand: "offen" as const, buchungen: [] };
    return { id: u.id, tag: u.buchungstag, betragCent: u.betragCent, name: u.name, zweck: u.zweck, stand, buchungen: gebucht, belege: belegeVon(gebucht) };
  });
  const umsaetzeVon = (ids: readonly string[]): string[] => (umsaetze ?? []).filter((u) => u.buchungen.some((b) => ids.includes(b))).map((u) => u.id);

  const jeBuchung = buchungen.map((b): Buchungsverknuepfung => ({
    id: b.id, art: b.art, text: b.text, beleg: b.beleg, belege: belegeVon([b.id]), umsaetze: umsaetzeVon([b.id]), brauchtBeleg: b.art === "einnahme" || b.art === "ausgabe" || b.art === "anlage",
  }));
  const jeBeleg = belege.map((d): Belegverknuepfung => {
    const gebucht = jeBuchung.filter((b) => b.belege.includes(d.kennung)).map((b) => b.id);
    return { ...d, buchungen: gebucht, umsaetze: umsaetzeVon(gebucht) };
  });
  return {
    buchungen: jeBuchung, belege: jeBeleg, umsaetze,
    buchungenOhneBeleg: jeBuchung.filter((b) => b.belege.length === 0 && (b.brauchtBeleg || b.beleg !== null)).map((b) => b.id),
    belegeOhneBuchung: jeBeleg.filter((d) => d.buchungen.length === 0 && !d.andereDatei).map((d) => d.kennung),
    umsaetzeOhneBeides: (umsaetze ?? []).filter((u) => u.stand === "offen").map((u) => u.id),
  };
}
