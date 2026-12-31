/** Sieben Jahre Sperrfrist und der jährliche Nachweis (§ 22 Abs. 2 und 3 UmwStG) */
import { type Tag, jahrVon, keinWerktag, landesfeiertage, monatVon, monatsende, naechsterWerktag, plusTage, spaeterer, tag } from "../gemeinsam/datum.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import type { Nachweis } from "./format.ts";

/** Derselbe Kalendertag `jahre` später. Gibt es ihn nicht (29. Februar), zählt der letzte Tag des Monats (§ 188 Abs. 3 BGB). */
export function jahrestag(t: Tag, jahre: number): Tag {
  const jahr = jahrVon(t) + jahre;
  const ende = monatsende(tag(jahr, monatVon(t), 1));
  const gleich = `${ende.slice(0, 8)}${t.slice(8)}`;
  return gleich < ende ? gleich : ende;
}

export const stichtage = (uebergang: Tag, wissen: Wissen): Tag[] => Array.from({ length: wissen.wert("sperrfrist") }, (_, i) => jahrestag(uebergang, i + 1));

/** Volle Zeitjahre seit der Einbringung. Der Jahrestag selbst gehört noch zum laufenden Jahr. */
export const abgelaufeneJahre = (uebergang: Tag, am: Tag, wissen: Wissen): number => stichtage(uebergang, wissen).filter((s) => s < am).length;

export interface Sperrfrist {
  /** Erster und letzter Tag */
  beginn: Tag;
  ende: Tag;
  /** Ab hier ist ein Schritt nach § 22 UmwStG sicher frei. Später als der Tag nach dem Ende, wenn dieses auf keinen Werktag fällt. */
  sicherFreiAb: Tag;
  stand: "geplant" | "laeuft" | "vorbei";
}

export function sperrfrist(uebergang: Tag, heute: Tag, wissen: Wissen): Sperrfrist {
  const ende = jahrestag(uebergang, wissen.wert("sperrfrist"));
  return {
    beginn: plusTage(uebergang, 1), ende, sicherFreiAb: plusTage(naechsterWerktag(ende), 1),
    stand: uebergang > heute ? "geplant" : ende < heute ? "vorbei" : "laeuft",
  };
}

/**
 * verspaetet: zu spät und offen, ob das Finanzamt ihn berücksichtigt. anerkannt, abgelehnt: zu spät und darüber entschieden.
 * abgegeben: Vor dem Stichtag wurde für alle Anteile die Steuer schon ausgelöst.
 */
export type Nachweisstand = "erbracht" | "verspaetet" | "anerkannt" | "abgelehnt" | "zu-frueh" | "fehlt" | "faellig" | "kuenftig" | "abgegeben";

export interface Nachweisfrist {
  nr: number;
  /** Wem gehörten die Anteile am Ende dieses Tages? */
  stichtag: Tag;
  /** Tage, um die es geht */
  von: Tag;
  /** 31. Mai, vor dem Verschieben */
  gesetzlich: Tag;
  frist: Tag;
  verschobenWegen: string | null;
  /** Feiertag nur in einzelnen Ländern. Er verschiebt hier nichts. */
  landesfeiertag: string | null;
  /** Kommt erst im achten Kalenderjahr. Ob er noch verlangt wird, sagt das Gesetz nicht eindeutig. */
  nichtEindeutig: boolean;
  stand: Nachweisstand;
  eingegangen: Tag | null;
  beleg: string | null;
  /** Fehlt der Nachweis, gelten die Anteile an diesem Tag als veräußert. */
  sonstVeraeussertAm: Tag;
}

function standVon(n: Nachweis | undefined, stichtag: Tag, frist: Tag, heute: Tag): Nachweisstand {
  if (n) return n.eingegangen <= stichtag ? "zu-frueh" : n.eingegangen <= frist ? "erbracht" : ({ ja: "anerkannt", nein: "abgelehnt", unklar: "verspaetet" } as const)[n.vomFinanzamtBeruecksichtigt];
  return heute <= stichtag ? "kuenftig" : heute <= frist ? "faellig" : "fehlt";
}

export function nachweisfristen(uebergang: Tag, nachweise: readonly Nachweis[], heute: Tag, wissen: Wissen): Nachweisfrist[] {
  const folgetag = plusTage(uebergang, 1);
  return stichtage(uebergang, wissen).map((stichtag, i) => {
    const imJahr = (jahr: number): Tag => tag(jahr, wissen.wert("nachweisMonat"), wissen.wert("nachweisTag"));
    // Erst fällig, wenn das Zeitjahr vor dem 31. Mai abgelaufen ist (Umwandlungssteuererlass Rn. 22.31).
    const gesetzlich = stichtag < imJahr(jahrVon(stichtag)) ? imJahr(jahrVon(stichtag)) : imJahr(jahrVon(stichtag) + 1);
    const frist = naechsterWerktag(gesetzlich);
    const vorher = jahrestag(uebergang, i);
    const n = nachweise.find((x) => x.stichtag === stichtag);
    return {
      nr: i + 1, stichtag, von: plusTage(vorher, 1), gesetzlich, frist,
      verschobenWegen: keinWerktag(gesetzlich), landesfeiertag: landesfeiertage(jahrVon(frist)).get(frist) ?? null,
      nichtEindeutig: jahrVon(gesetzlich) > jahrVon(uebergang) + wissen.wert("sperrfrist"),
      stand: standVon(n, stichtag, frist, heute), eingegangen: n?.eingegangen ?? null, beleg: n?.beleg ?? null,
      sonstVeraeussertAm: spaeterer(jahrestag(folgetag, i), plusTage(vorher, 1)),
    };
  });
}
