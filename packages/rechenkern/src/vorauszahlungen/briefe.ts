import { tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import type { Vorauszahlungsdatei } from "./format.ts";
import type { Gewinnschaetzung } from "./gewinn.ts";
import type { Steuervergleichszeile } from "./vorauszahlungen.ts";

export interface Brief { an: "finanzamt" | "gemeinde"; empfaenger: string; text: string }

interface Inhalt { a: Vorauszahlungsdatei; steuern: readonly Steuervergleichszeile[]; gewinn: Gewinnschaetzung; messbetragCent: Cent | null }

/** Nur für zu hohe Vorauszahlungen. Eckige Klammern füllt der Mensch. */
export function schreibeBriefe({ a, steuern, gewinn, messbetragCent }: Inhalt): Brief[] {
  const { jahr } = a;
  const zuHoch = steuern.filter((s) => s.passendeRateCent !== null);
  const gewerbe = zuHoch.find((s) => s.steuer === "gewerbesteuer");
  const haupt = zuHoch.find((s) => s.steuer !== "gewerbesteuer");
  const bitte = (s: Steuervergleichszeile): string => `- ${s.name} ${jahr}: bisher ${alsText(s.festgesetztCent)} im Jahr, künftig ${alsText(4 * (s.passendeRateCent ?? 0))} im Jahr, also ${alsText(s.passendeRateCent ?? 0)} je Termin`;
  const begruendung = [
    `Begründung: ${a.grund ?? "[Warum ist der Gewinn niedriger? Ein bis zwei Sätze]"}`,
    "",
    `Meine Schätzung, Stand ${tagAlsText(a.stand)}:`,
    ...(a.gewinn.bis === null ? [] : [`- Gewinn bis ${tagAlsText(a.gewinn.bis)}: ${alsText(gewinn.bisherCent)}`]),
    ...(a.gewinn.bis?.endsWith("-12-31") ? [] : [`- erwarteter Gewinn ${a.gewinn.bis === null ? "im ganzen Jahr" : "bis Jahresende"}: ${alsText(gewinn.restCent)}${gewinn.hochgerechnetAusMonaten === null ? "" : `, hochgerechnet aus dem Durchschnitt von ${gewinn.hochgerechnetAusMonaten} ${gewinn.hochgerechnetAusMonaten === 1 ? "Monat" : "Monaten"}`}`]),
    `- Gewinn ${jahr} zusammen: ${alsText(gewinn.gewinnCent)}`,
  ];
  const kopf = (an: string, betreff: string, nummer: string): string[] => ["[Dein Name und deine Anschrift]", "", an, "[Anschrift]", "", "[Ort, Datum]", "", betreff, `${a.betrieb}, ${nummer}`, "", "Guten Tag,", ""];
  const schluss = ["", "Bitte schicken Sie mir einen neuen Bescheid über die Vorauszahlungen. Zu viel gezahlte Beträge erstatten Sie bitte auf das bekannte Konto.", "", "Anlage: [z. B. Auswertung der Buchhaltung]", "", "Mit freundlichen Grüßen", "[Unterschrift]"];

  const briefe: Brief[] = [];
  if (haupt || gewerbe) {
    const zeilen = [
      ...(haupt ? [`ich bitte darum, die Vorauszahlungen für ${jahr} herabzusetzen:`, "", bitte(haupt), "- Solidaritätszuschlag: bitte entsprechend anpassen", ""] : []),
      ...(gewerbe && messbetragCent !== null ? [`${haupt ? "Bitte setzen Sie auch" : "ich bitte darum,"} den Gewerbesteuer-Messbetrag für Zwecke der Vorauszahlungen ${jahr} ${haupt ? `auf ${alsText(messbetragCent)} fest` : `auf ${alsText(messbetragCent)} festzusetzen`} (§ 19 Abs. 3 Satz 3 GewStG).`, ""] : []),
    ];
    briefe.push({ an: "finanzamt", empfaenger: a.finanzamt, text: [...kopf(a.finanzamt, `Antrag auf Anpassung der Vorauszahlungen ${jahr}`, `Steuernummer ${a.steuernummer ?? "[deine Steuernummer]"}`), ...zeilen, ...begruendung, ...schluss].join("\n") });
  }
  if (gewerbe && a.gewerbesteuer) {
    briefe.push({
      an: "gemeinde", empfaenger: a.gewerbesteuer.gemeinde,
      text: [
        ...kopf(`${a.gewerbesteuer.gemeinde}, Steueramt`, `Antrag auf Anpassung der Gewerbesteuer-Vorauszahlungen ${jahr}`, "Kassenzeichen [steht auf dem Gewerbesteuerbescheid]"),
        `ich bitte darum, die Vorauszahlungen für ${jahr} herabzusetzen (§ 19 Abs. 3 GewStG):`, "", bitte(gewerbe), "",
        `Grundlage ist ein voraussichtlicher Messbetrag von ${alsText(messbetragCent ?? 0)} und der Hebesatz von ${a.gewerbesteuer.hebesatz} %. Ich habe auch das Finanzamt gebeten, den Messbetrag anzupassen.`, "",
        ...begruendung, ...schluss,
      ].join("\n"),
    });
  }
  return briefe;
}
