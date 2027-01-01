import { tagAlsText } from "../gemeinsam/datum.ts";
import type { Aufgabeergebnis } from "./aufgabe.ts";

/** Mitteilung an das Finanzamt (§ 138 Abs. 1 Satz 4 AO). Ohne Zahlen, die stehen in der Steuererklärung. */
export function schreibeAufgabe(e: Pick<Aufgabeergebnis, "freiberuflich" | "firma" | "aufgabe" | "ende">): string {
  const was = e.freiberuflich ? "freiberufliche Tätigkeit" : "gewerbliche Tätigkeit";
  return [
    "[Dein Name]",
    "[Deine Adresse]",
    "",
    "An das Finanzamt [Ort]",
    "[Adresse des Finanzamts]",
    "",
    "[Ort, Datum]",
    "",
    "Steuernummer: [Steuernummer]",
    `Ende der Tätigkeit: ${e.firma}`,
    "",
    "Guten Tag,",
    "",
    `meine ${was} „${e.firma}“ endet am ${tagAlsText(e.aufgabe)}. Ich gebe sie ganz auf. Niemand führt sie weiter.`,
    "",
    e.ende === null
      ? "Es sind noch nicht alle Vorgänge abgewickelt. Ich melde mich, sobald die Tätigkeit auch in der Umsatzsteuer beendet ist."
      : `Alle Vorgänge sind bis zum ${tagAlsText(e.ende)} abgewickelt. Damit endet die Tätigkeit auch in der Umsatzsteuer.`,
    "",
    `Bitte prüfen Sie meine Vorauszahlungen zur Einkommensteuer${e.freiberuflich ? "" : " und den Messbetrag für die Vorauszahlungen zur Gewerbesteuer"}.`,
    "",
    "Mit freundlichen Grüßen",
    "",
    "[Unterschrift]",
    "[Dein Name]",
    "",
  ].join("\n");
}
