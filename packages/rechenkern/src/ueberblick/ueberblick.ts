import { verkaufspreis } from "../buchungen/abgang.ts";
import type { Buchhaltung, Firma } from "../buchungen/format.ts";
import { type Tag, monatsende, naechsterWerktag, tag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { type Voranmeldung, berechneVoranmeldung } from "../umsatzsteuer/voranmeldung.ts";
import { type Zeitraum, zeitraeumeImJahr } from "../umsatzsteuer/zeitraum.ts";

/**
 * Wo ein Voranmeldungszeitraum steht, soweit die Buchungsdatei es zeigt.
 * Ob eine Meldung abgeschickt ist, steht dort nicht. Sichtbar ist nur eine gebuchte Zahlung.
 */
export type Stand =
  | "kommt"
  | "laeuft"
  /** vorbei, Frist noch offen, keine Zahlung gebucht */
  | "zu-tun"
  /** Frist vorbei, keine Zahlung gebucht */
  | "frist-vorbei"
  /** Frist vorbei, aber es war nichts zu zahlen: Eine Zahlung kann es nicht geben. */
  | "ohne-zahlung"
  | "gebucht"
  /** gebuchte Zahlung und Berechnung sind verschieden */
  | "weicht-ab"
  | "nicht-noetig"
  | "fehler";

export interface Zeitraumstand {
  zeitraum: Zeitraum;
  stand: Stand;
  /** null nur bei „fehler“ */
  voranmeldung: Voranmeldung | null;
  fehler: readonly string[];
  /** Gezahlt minus erstattet laut Buchungen, null ohne Buchung */
  gebuchtCent: Cent | null;
}

export interface OffeneZahlung {
  id: string;
  richtung: "eingang" | "ausgang";
  betragCent: Cent;
  rechnungsdatum: Tag;
}

/** Voranmeldungszeiträume des Jahres. Zeiträume vor der Gründung und nach dem Ende fallen weg. */
export function voranmeldungszeitraeume(firma: Firma, jahr: number): Zeitraum[] {
  if (firma.voranmeldung === "befreit") return [];
  return zeitraeumeImJahr(jahr, firma.voranmeldung).filter((z) => (firma.gruendung === null || z.bis >= firma.gruendung) && (!firma.ende || z.von <= firma.ende));
}

export function voranmeldungsstaende(buchhaltung: Buchhaltung, heute: Tag): Zeitraumstand[] {
  return voranmeldungszeitraeume(buchhaltung.firma, buchhaltung.jahr).map((zeitraum) => {
    const zahlungen = buchhaltung.buchungen.flatMap((b) =>
      b.art === "umsatzsteuer" && b.fuer === zeitraum.schluessel ? [b.richtung === "gezahlt" ? b.betrag : -b.betrag] : []);
    const gebuchtCent = zahlungen.length > 0 ? summe(zahlungen) : null;
    try {
      const voranmeldung = berechneVoranmeldung(buchhaltung, zeitraum.schluessel);
      return { zeitraum, stand: stand(voranmeldung, gebuchtCent, heute), voranmeldung, fehler: [], gebuchtCent };
    } catch (fehler) {
      if (!(fehler instanceof SteuernFehler)) throw fehler;
      return { zeitraum, stand: "fehler", voranmeldung: null, fehler: fehler.meldungen, gebuchtCent };
    }
  });
}

function stand(v: Voranmeldung, gebuchtCent: Cent | null, heute: Tag): Stand {
  if (heute < v.zeitraum.von) return "kommt";
  if (heute <= v.zeitraum.bis) return "laeuft";
  if (gebuchtCent !== null) return gebuchtCent === v.vorauszahlungCent ? "gebucht" : "weicht-ab";
  if (!v.abgabe.noetig || v.frist === null) return "nicht-noetig";
  if (heute <= v.frist.faellig) return "zu-tun";
  return v.vorauszahlungCent === 0 ? "ohne-zahlung" : "frist-vorbei";
}

/** Frist für Steuererklärungen zum Kalenderjahr ohne Steuerberatung (§ 149 Abs. 2 AO, § 108 Abs. 3 AO). */
export function fristSteuererklaerungen(jahr: number): Tag {
  return naechsterWerktag(monatsende(tag(jahr, 12, 31), ladeWissen("fristen", jahr).wert("steuererklaerung")));
}

/** Rechnungen ohne Zahlungsdatum, mit dem Betrag, der noch fließt. Bei Gutschriften fließt das Geld andersherum. */
export function offeneZahlungen({ buchungen }: Buchhaltung): OffeneZahlung[] {
  return buchungen.flatMap((b): OffeneZahlung[] => {
    if (b.art !== "einnahme" && b.art !== "ausgabe" && b.art !== "anlage") return [];
    const v = b.art === "anlage" && b.abgang?.art === "verkauf" && b.abgang.zahlungsdatum === null ? b.abgang : null;
    const verkauf: OffeneZahlung[] = v ? [{ id: b.id, richtung: "eingang", betragCent: verkaufspreis(v), rechnungsdatum: v.rechnungsdatum ?? v.datum }] : [];
    if (b.zahlungsdatum !== null) return verkauf;
    const zahlbetrag = b.art === "einnahme" ? null : b.zahlbetrag;
    const betrag = zahlbetrag ?? b.netto + b.steuer;
    return [{ id: b.id, richtung: (b.art === "einnahme") === (betrag >= 0) ? "eingang" : "ausgang", betragCent: Math.abs(betrag), rechnungsdatum: b.rechnungsdatum }, ...verkauf];
  });
}
