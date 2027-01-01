/** Kurze Schreiben, wenn Steuernummer oder USt-IdNr. nicht kommen. Der Mensch ergänzt, prüft und sendet selbst. */
import { tagAlsText } from "../gemeinsam/datum.ts";
import type { Anmeldungsdatei } from "./format.ts";

const gesellschaft = (d: Anmeldungsdatei): boolean => d.gesellschaft !== null;

function rahmen(d: Anmeldungsdatei, an: string, betreff: string, steuernummer: boolean, absaetze: readonly string[]): string {
  return [
    an, "", "[Ort, Datum]", "", betreff, "",
    ...(gesellschaft(d) ? [`Firma: ${d.name}`] : ["Name: [Vor- und Nachname eintragen]", `Betrieb: ${d.name}`]), "Anschrift: [eintragen]",
    ...(steuernummer ? ["Finanzamt: [eintragen]", "Steuernummer: [eintragen]"] : gesellschaft(d) ? [] : ["Identifikationsnummer: [eintragen]"]), "",
    "Sehr geehrte Damen und Herren,", "", ...absaetze.flatMap((a) => [a, ""]),
    "Mit freundlichen Grüßen", "", "", `[Unterschrift${gesellschaft(d) ? " der Geschäftsführung" : ""}]`,
  ].join("\n");
}

/** null: Es gibt noch nichts nachzufragen oder nichts zu beantragen. */
export function schreiben(d: Anmeldungsdatei): string | null {
  const { brauche, fragebogenAbgeschickt, steuernummerErhalten, antragBzst } = d.ustId;
  const wir = gesellschaft(d);
  if (fragebogenAbgeschickt === null) return null;
  const abgeschickt = `am ${tagAlsText(fragebogenAbgeschickt)} ${wir ? "haben wir" : "habe ich"} den Fragebogen zur steuerlichen Erfassung elektronisch übermittelt.`;
  if (!steuernummerErhalten) {
    return rahmen(d, "An das Finanzamt [eintragen]", `Fragebogen zur steuerlichen Erfassung vom ${tagAlsText(fragebogenAbgeschickt)}: Frage zum Stand`, false, [
      `${abgeschickt} Eine Steuernummer liegt ${wir ? "uns" : "mir"} noch nicht vor.`,
      `Bitte teilen Sie ${wir ? "uns" : "mir"} die Steuernummer mit, oder nennen Sie ${wir ? "uns" : "mir"}, was noch fehlt.`,
      ...(brauche ? [`${wir ? "Wir benötigen" : "Ich benötige"} auch eine Umsatzsteuer-Identifikationsnummer. Bitte übermitteln Sie die dafür nötigen Angaben an das Bundeszentralamt für Steuern (§ 27a Abs. 2 UStG).`] : []),
    ]);
  }
  if (!brauche) return null;
  if (antragBzst === null) {
    return rahmen(d, "An das\nBundeszentralamt für Steuern\nDienstsitz Saarlouis\n66738 Saarlouis", "Antrag auf Erteilung einer Umsatzsteuer-Identifikationsnummer nach § 27a Abs. 1 UStG", true, [
      `${wir ? "wir beantragen" : "ich beantrage"} eine Umsatzsteuer-Identifikationsnummer. ${wir ? "Wir werden" : "Ich werde"} beim oben genannten Finanzamt unter der genannten Steuernummer umsatzsteuerlich geführt.`,
    ]);
  }
  return rahmen(d, "An das Finanzamt [eintragen]", "Umsatzsteuer-Identifikationsnummer: Frage zur Weitergabe der Daten", true, [
    `am ${tagAlsText(antragBzst)} ${wir ? "haben wir" : "habe ich"} beim Bundeszentralamt für Steuern eine Umsatzsteuer-Identifikationsnummer beantragt. Bisher ${wir ? "haben wir" : "habe ich"} keine bekommen.`,
    `Bitte prüfen Sie, ob ${wir ? "wir bei Ihnen umsatzsteuerlich geführt werden" : "ich bei Ihnen umsatzsteuerlich geführt werde"} und ob die Angaben nach § 27a Abs. 2 UStG an das Bundeszentralamt für Steuern übermittelt wurden. Falls nicht, holen Sie das bitte nach.`,
    `Bitte teilen Sie ${wir ? "uns" : "mir"} auch mit, wenn noch Angaben fehlen.`,
  ]);
}
