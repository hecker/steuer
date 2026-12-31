import type { Buchhaltung, Buchung } from "../buchungen/format.ts";
import { type Tag, jahrVon, monatVon } from "../gemeinsam/datum.ts";
import { type Cent, summe } from "../gemeinsam/geld.ts";
import type { Euer, EuerPosition } from "../euer/euer.ts";

export interface EinnahmenAusgaben {
  einnahmenCent: Cent;
  ausgabenCent: Cent;
}

export interface Verlauf {
  /** Januar bis Dezember */
  monate: EinnahmenAusgaben[];
  /** Was in der EÜR zählt, aber zu keinem Monat gehört: Abschreibung, Pauschalen, Zahlungen aus dem Nachbarjahr */
  ohneMonat: EinnahmenAusgaben;
}

/** Tag, an dem der Beitrag einer Buchung zur EÜR-Zeile zählt. null: gilt für das ganze Jahr. */
function zaehltAm(b: Buchung | undefined, schluessel: string): Tag | null {
  if (!b || !("zahlungsdatum" in b)) return null;
  if (b.art !== "anlage" || schluessel === "vorsteuer") return b.zahlungsdatum;
  if (b.abgang) {
    const { abgang } = b;
    if (schluessel === "restbuchwerte") return abgang.datum;
    // Bei gemischter Nutzung steckt in diesen Beträgen auch die private Nutzung des ganzen Jahres.
    if (schluessel === "anlagenabgang" || (!b.gemischteNutzung && (schluessel === "vereinnahmteUmsatzsteuer" || schluessel === "nutzungsentnahme"))) {
      return abgang.art === "verkauf" ? abgang.zahlungsdatum : abgang.datum;
    }
  }
  return schluessel === "gwg" ? b.leistungsdatum : null;
}

/** Verteilt die Beiträge der EÜR auf Monate. Rechnet nichts neu: Alle Monate und der Rest ergeben genau die Summen der EÜR. */
export function monatsverlauf({ jahr, buchungen }: Buchhaltung, euer: Euer): Verlauf {
  const nachId = new Map(buchungen.map((b) => [b.id, b]));
  const verteile = (positionen: readonly EuerPosition[], gesamt: Cent): { monate: Cent[]; rest: Cent } => {
    const monate = Array.from({ length: 12 }, () => 0);
    for (const p of positionen) {
      for (const a of p.anteile) {
        const t = zaehltAm(nachId.get(a.id), p.schluessel);
        if (t !== null && jahrVon(t) === jahr) monate[monatVon(t) - 1] = (monate[monatVon(t) - 1] ?? 0) + a.betragCent;
      }
    }
    return { monate, rest: gesamt - summe(monate) };
  };
  const e = verteile(euer.einnahmen, euer.summeEinnahmen.betragCent);
  const a = verteile(euer.ausgaben, euer.summeAusgaben.betragCent);
  return {
    monate: e.monate.map((einnahmenCent, i) => ({ einnahmenCent, ausgabenCent: a.monate[i] ?? 0 })),
    ohneMonat: { einnahmenCent: e.rest, ausgabenCent: a.rest },
  };
}

/** Januar bis einschließlich `monat` (1 bis 12), ohne das, was zu keinem Monat gehört */
export function bisMonat({ monate }: Verlauf, monat: number): EinnahmenAusgaben {
  const teil = monate.slice(0, monat);
  return { einnahmenCent: summe(teil.map((m) => m.einnahmenCent)), ausgabenCent: summe(teil.map((m) => m.ausgabenCent)) };
}
