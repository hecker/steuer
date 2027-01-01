/** Zahlungen zwischen den eigenen Akten: Was auf einer Seite abgeht, muss auf der anderen ankommen, mit demselben Betrag und demselben Grund. */
import { type Tag, jahrVon, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import { type Akte, type Aktenzahlung, ZAHLUNGSARTEN, type Zahlungsart } from "./format.ts";

/** So viele Tage dürfen zwischen den beiden Kontoauszügen liegen. Das ist eine Festlegung des Programms, keine Steuerregel. */
export const ZAHLUNG_TAGE = 7;
/** Bis zu diesem Abstand nennt das Programm zwei gleiche Zahlungen gemeinsam, aber als Abweichung. */
const WEITER_TAGE = 31;

export interface Zahlungsseite {
  am: Tag;
  art: Zahlungsart;
  betragCent: Cent;
}

export interface Zahlungsabweichung {
  /** Wer gezahlt hat und wer das Geld bekommen hat */
  von: string;
  an: string;
  was: "fehlt" | "art" | "betrag" | "tag";
  /** Laut Akte des Zahlers. null: Dort steht nichts. */
  gezahlt: Zahlungsseite | null;
  /** Laut Akte des Empfängers. null: Dort steht nichts. */
  bekommen: Zahlungsseite | null;
}

export interface Zahlungsabgleich {
  /** So viele Zahlungen stehen auf beiden Seiten gleich */
  passend: number;
  abweichungen: Zahlungsabweichung[];
  /** Gezahlt in einem Jahr, angekommen im nächsten */
  ueberJahreswechsel: { von: string; an: string; gezahlt: Zahlungsseite; bekommen: Zahlungsseite }[];
}

const seite = (z: Aktenzahlung): Zahlungsseite => ({ am: z.am, art: z.art, betragCent: z.betrag });
const nachTag = (a: Aktenzahlung, b: Aktenzahlung): number => (a.am < b.am ? -1 : a.am > b.am ? 1 : 0);

/**
 * Bildet so viele Paare wie möglich und nimmt sie aus den Listen. Gleiche Zahlungen gehen der Reihe nach zusammen:
 * Bei einem festen Höchstabstand ergibt das die größte Zahl an Paaren.
 */
function paare(abgang: Aktenzahlung[], eingang: Aktenzahlung[], schluessel: (z: Aktenzahlung) => string, tage: number): [Aktenzahlung, Aktenzahlung][] {
  const ergebnis: [Aktenzahlung, Aktenzahlung][] = [];
  for (const k of new Set(abgang.map(schluessel))) {
    const [a, e] = [abgang, eingang].map((l) => l.filter((z) => schluessel(z) === k).sort(nachTag)) as [Aktenzahlung[], Aktenzahlung[]];
    for (let i = 0, j = 0; ;) {
      const [x, y] = [a[i], e[j]];
      if (!x || !y) break;
      const abstand = tageZwischen(x.am, y.am);
      if (Math.abs(abstand) <= tage) {
        ergebnis.push([x, y]);
        i++;
        j++;
      } else if (abstand > 0) i++;
      else j++;
    }
  }
  for (const [x, y] of ergebnis) {
    abgang.splice(abgang.indexOf(x), 1);
    eingang.splice(eingang.indexOf(y), 1);
  }
  return ergebnis;
}

export function gleicheZahlungenAb(akten: readonly Akte[]): Zahlungsabgleich {
  const abgleich: Zahlungsabgleich = { passend: 0, abweichungen: [], ueberJahreswechsel: [] };
  for (const zahler of akten) {
    for (const empfaenger of akten) {
      if (zahler === empfaenger) continue;
      const [von, an] = [zahler.name, empfaenger.name];
      const abgang = zahler.zahlungen.filter((z) => z.richtung === "an" && z.partner === an);
      const eingang = empfaenger.zahlungen.filter((z) => z.richtung === "von" && z.partner === von);
      for (const [x, y] of paare(abgang, eingang, (z) => `${z.art} ${z.betrag}`, ZAHLUNG_TAGE)) {
        abgleich.passend++;
        if (jahrVon(x.am) !== jahrVon(y.am)) abgleich.ueberJahreswechsel.push({ von, an, gezahlt: seite(x), bekommen: seite(y) });
      }
      // Erst was am besten passt: gleicher Betrag mit anderem Grund, dann gleicher Grund mit anderem Betrag, dann größerer Abstand.
      const stufen = [["art", (z: Aktenzahlung) => String(z.betrag), ZAHLUNG_TAGE], ["betrag", (z: Aktenzahlung) => z.art, ZAHLUNG_TAGE], ["tag", (z: Aktenzahlung) => `${z.art} ${z.betrag}`, WEITER_TAGE]] as const;
      for (const [was, schluessel, tage] of stufen) for (const [x, y] of paare(abgang, eingang, schluessel, tage)) abgleich.abweichungen.push({ von, an, was, gezahlt: seite(x), bekommen: seite(y) });
      for (const x of abgang) abgleich.abweichungen.push({ von, an, was: "fehlt", gezahlt: seite(x), bekommen: null });
      for (const y of eingang) abgleich.abweichungen.push({ von, an, was: "fehlt", gezahlt: null, bekommen: seite(y) });
    }
  }
  const tag = (a: Zahlungsabweichung): Tag => a.gezahlt?.am ?? a.bekommen?.am ?? "";
  abgleich.abweichungen.sort((a, b) => (tag(a) < tag(b) ? -1 : tag(a) > tag(b) ? 1 : 0));
  return abgleich;
}

const seitentext = (s: Zahlungsseite): string => `${alsText(s.betragCent)}, ${ZAHLUNGSARTEN[s.art]}, am ${tagAlsText(s.am)}`;
const GRUND = { fehlt: "Eine Seite fehlt", art: "Der Grund ist verschieden", betrag: "Der Betrag ist verschieden", tag: "Die Tage liegen weit auseinander" } as const;

export function abweichungText(a: Zahlungsabweichung): string {
  const wer = `Von ${a.von} an ${a.an}: `;
  if (a.gezahlt && a.bekommen) return `${wer}${GRUND[a.was]}. Gezahlt: ${seitentext(a.gezahlt)}. Bekommen: ${seitentext(a.bekommen)}.`;
  return a.gezahlt ? `${wer}${seitentext(a.gezahlt)}. In der Akte von ${a.an} fehlt der Eingang.` : `${wer}${a.bekommen ? seitentext(a.bekommen) : ""}. In der Akte von ${a.von} fehlt die Zahlung.`;
}

export const jahreswechselText = (z: Zahlungsabgleich["ueberJahreswechsel"][number]): string =>
  `Von ${z.von} an ${z.an}: ${seitentext(z.gezahlt)} gezahlt, am ${tagAlsText(z.bekommen.am)} angekommen.`;
