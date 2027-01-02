/** Was im Jahr zwischen der Person, ihren Betrieben und ihren Firmen floss, je Richtung und Art eine Zeile. */
import { type Tag, jahrVon } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Akteart, Zahlungsart } from "./format.ts";
import type { Lageplan } from "./pflichten.ts";

export interface Geldfluss {
  von: string;
  an: string;
  art: Zahlungsart;
  anzahl: number;
  /** Wie auf dem Kontoauszug: bei Ausschüttung und Gehalt nach Abzug der Steuer, bei Rechnungen mit Umsatzsteuer */
  summeCent: Cent;
  /** Was die Zahlung in der Regel für die Steuer bedeutet */
  folge: string;
  grundlage: string;
}

/** Namen in Akten tragen oft einen Zusatz in Klammern, in den anderen Dateien nicht. */
export const kern = (name: string): string => name.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim().toLowerCase();
export const gleich = (a: string, b: string): boolean => kern(a) === kern(b);

export interface Zahlung { von: string; an: string; art: Zahlungsart; am: Tag; betragCent: Cent }

/** Jede Zahlung des Jahres einmal. Es gilt der Eintrag des Zahlers, der des Empfängers nur, wenn der andere fehlt. */
export function einmalig({ sammlung: { akten, uebersicht }, jahr }: Pick<Lageplan, "sammlung" | "jahr">): Zahlung[] {
  return [
    ...akten.flatMap((a) => a.zahlungen.filter((z) => z.richtung === "an").map((z): Zahlung => ({ von: a.name, an: z.partner, art: z.art, am: z.am, betragCent: z.betrag }))),
    ...uebersicht.zahlungen.abweichungen.flatMap(({ von, an, gezahlt, bekommen }): Zahlung[] => (gezahlt === null && bekommen !== null ? [{ von, an, ...bekommen }] : [])),
  ].filter((z) => jahrVon(z.am) === jahr);
}

const SELBST = { folge: "du selbst, keine Steuer", grundlage: "§ 4 Abs. 1 EStG" };

function folge(art: Zahlungsart, von: Akteart, an: Akteart): Pick<Geldfluss, "folge" | "grundlage"> {
  const firma = an === "gesellschaft";
  // Zwischen Inhaber und Betrieb bewegt sich nur eigenes Geld, wie auch immer es eingetragen ist.
  if (von !== "gesellschaft" && !firma) return SELBST;
  switch (art) {
    case "ausschuettung": return firma
      ? { folge: "kein Aufwand beim Zahler, beim Empfänger Dividende", grundlage: "§ 8 Abs. 3 Satz 1, § 8b KStG" }
      : { folge: "kein Aufwand der Firma, bei dir Kapitalertrag", grundlage: "§ 8 Abs. 3 Satz 1 KStG, § 20 Abs. 1 Nr. 1, § 43 Abs. 5 EStG" };
    case "gehalt": return { folge: firma ? "Gehalt an eine Firma gibt es nicht, bitte prüfen" : "Kosten beim Zahler, bei dir Lohn", grundlage: "§ 4 Abs. 4, § 19 EStG" };
    case "zinsen": return { folge: "Einnahme beim Empfänger, Kosten nur, wenn sie betrieblich sind", grundlage: "§ 4 Abs. 4, § 20 Abs. 1 Nr. 7 EStG" };
    case "miete": case "rechnung": return { folge: "Einnahme beim Empfänger, Kosten nur, wenn sie betrieblich sind", grundlage: "§ 4 Abs. 4 EStG" };
    case "darlehen": case "darlehen-rueckzahlung": return { folge: "weder Kosten noch Einnahme", grundlage: "§ 4 Abs. 1 EStG" };
    case "einlage": return { folge: firma ? "kein Ertrag der Firma" : "in die Firma gibt es eine Einlage, an dich nicht, bitte prüfen", grundlage: "§ 8 Abs. 3 Satz 3 KStG" };
    case "entnahme": return { folge: "aus einer GmbH oder UG gibt es keine Entnahme, bitte prüfen", grundlage: "§ 8 Abs. 3 KStG" };
    case "sonstiges": return { folge: "nicht eingeordnet", grundlage: "" };
  }
}

export function geldfluesse(plan: Lageplan): Geldfluss[] {
  const artVon = (name: string): Akteart => plan.sammlung.akten.find((a) => a.name === name)?.art ?? "gesellschaft";
  const nach = new Map<string, Geldfluss>();
  for (const { von, an, art, betragCent } of einmalig(plan)) {
    const schluessel = JSON.stringify([von, an, art]);
    const f = nach.get(schluessel) ?? { von, an, art, anzahl: 0, summeCent: 0, ...folge(art, artVon(von), artVon(an)) };
    nach.set(schluessel, { ...f, anzahl: f.anzahl + 1, summeCent: f.summeCent + betragCent });
  }
  return [...nach.values()];
}
