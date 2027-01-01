import { AUSZUG_FORMAT, type Cent, type Tag, alsEingabe } from "@steuern/rechenkern";
import type { Monat } from "./zeit.ts";

/** Ein Umsatz, wie er in die Auszugsdatei kommt */
export interface Zeile {
  tag: Tag;
  betragCent: Cent;
  name: string;
  zweck: string;
  gegenkonto: string | null;
  /** Kennungen der Belege beim Anbieter */
  belege: readonly string[];
}

export interface Monatsauszug {
  herkunft: "qonto" | "stripe";
  konto: string;
  monat: Monat;
  anfangCent: Cent;
  endeCent: Cent;
  zeilen: readonly Zeile[];
}

/** Inhalt der Auszugsdatei, siehe docs/auszugsdatei.md. `pfadZu` nennt die Datei zu einem geladenen Beleg. */
export function alsAuszugsdatei(a: Monatsauszug, pfadZu: (beleg: string) => string | undefined): string {
  return `${JSON.stringify({
    format: AUSZUG_FORMAT,
    herkunft: a.herkunft,
    konto: a.konto,
    waehrung: "EUR",
    von: a.monat.von,
    bis: a.monat.bis,
    anfang: alsEingabe(a.anfangCent),
    ende: alsEingabe(a.endeCent),
    umsaetze: a.zeilen.map((z) => {
      const belege = z.belege.map(pfadZu).filter((p) => p !== undefined);
      return {
        tag: z.tag, betrag: alsEingabe(z.betragCent),
        ...(z.name ? { name: z.name } : {}), ...(z.zweck ? { zweck: z.zweck } : {}), ...(z.gegenkonto ? { gegenkonto: z.gegenkonto } : {}),
        ...(belege.length > 0 ? { belege } : {}),
      };
    }),
  }, null, 2)}\n`;
}
