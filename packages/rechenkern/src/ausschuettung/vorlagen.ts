/** Beschluss (§§ 29, 46, 47, 48 GmbHG) und Steuerbescheinigung nach dem amtlichen Muster II */
import { tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import { ABSTIMMUNG, person, stimmen } from "../offenlegung/protokoll.ts";
import type { Gesellschaftersteuer } from "./ausschuettung.ts";
import type { Ausschuettungsdatei } from "./format.ts";

const betrag = (text: string, cent: Cent): string => `- ${text}: ${alsText(cent)}`;

export function beschlussText(d: Ausschuettungsdatei, neuerVortragCent: Cent, verteilung: readonly { name: string; bruttoCent: Cent }[]): string {
  const allein = d.gesellschafter.length === 1;
  const [einziger] = d.gesellschafter;
  const am = tagAlsText(d.beschlossenAm);
  const a = d.abschluss;
  const schon = a.spaeterAusgeschuettet + d.fruehereAusschuettungen;
  return [
    allein ? "Niederschrift über einen Gesellschafterbeschluss" : "Niederschrift über die Gesellschafterversammlung",
    "",
    `Gesellschaft: ${d.firma}, Sitz ${d.sitz}`,
    `Handelsregister: ${d.registergericht}, ${d.registernummer}`,
    `Ort und Tag: ${d.ort}, ${am}`,
    ...(allein && einziger
      ? [`Alleiniger Gesellschafter: ${person(einziger)}`, "", "Der alleinige Gesellschafter hält alle Geschäftsanteile. Er hält eine Gesellschafterversammlung ab, verzichtet auf Form und Frist der Einberufung und beschließt:"]
      : [
        "Leitung der Versammlung: [Name]", "", "Anwesend oder vertreten:",
        ...d.gesellschafter.map((g) => `- ${person(g)}: Anteil ${alsText(g.anteil)}, ${stimmen(g.anteil)} Stimmen`),
        "", `Alle Gesellschafter sind anwesend oder vertreten und verzichten auf Form und Frist der Einberufung.${d.gesellschafter.some((g) => g.vertretenDurch !== null) ? " Nötige Vollmachten liegen in Textform vor." : ""}`,
      ]),
    "", "Gewinnverwendung",
    `Der Jahresabschluss zum 31.12.${a.jahr} wurde am ${tagAlsText(a.festgestelltAm)} festgestellt. Das Ergebnis wird so verwendet:`,
    betrag(a.jahresergebnis < 0 ? "Jahresfehlbetrag" : "Jahresüberschuss", a.jahresergebnis),
    ...(a.vortrag === 0 ? [] : [betrag(a.vortrag < 0 ? "Verlustvortrag" : "Gewinnvortrag", a.vortrag)]),
    ...(a.gesetzlicheRuecklage === 0 ? [] : [betrag("Gesetzliche Rücklage nach § 5a Abs. 3 GmbHG", -a.gesetzlicheRuecklage)]),
    ...(schon === 0 ? [] : [betrag(`Seit dem 31.12.${a.jahr} schon ausgeschüttet`, -schon)]),
    betrag("Ausschüttung", -d.betrag),
    betrag("Vortrag auf neue Rechnung", neuerVortragCent),
    `Die Ausschüttung wird am ${tagAlsText(d.auszahlungAm)} ausgezahlt, vermindert um einzubehaltende Steuern${allein ? "." : ". Auf die Gesellschafter entfallen vor Steuern:"}`,
    ...(allein ? [] : verteilung.map((v) => betrag(v.name, v.bruttoCent))),
    ...(allein ? [] : ["", ABSTIMMUNG]),
    "", "",
    "______________________________",
    `${d.ort}, ${am}, ${allein ? "Unterschrift des Gesellschafters" : "Unterschrift der Versammlungsleitung"}`,
    "",
  ].join("\n");
}

/** Inhalt und Reihenfolge des Musters sind verbindlich (Rn. 1), Zeilen ohne Betrag dürfen fehlen (Rn. 3). */
export function bescheinigungText(d: Ausschuettungsdatei, g: Gesellschaftersteuer): string {
  const ausGewinn = g.bruttoCent - g.ausEinlagekontoCent;
  const zeile = (text: string, cent: Cent): string => `${text}: ${alsText(cent)}`;
  return [
    d.firma, d.anschrift, "",
    g.name, g.anschrift, "",
    "Steuerbescheinigung",
    "einer leistenden Körperschaft", "",
    "Einzelsteuerbescheinigung", "",
    `An ${g.name}, ${g.anschrift}`,
    `wurden lt. Beschluss vom ${tagAlsText(d.beschlossenAm)} am ${tagAlsText(d.auszahlungAm)} (Zahlungstag) für ${d.abschluss.jahr} (Zeitraum) folgende Kapitalerträge gezahlt:`, "",
    zeile("Kapitalerträge im Sinne des § 43 Abs. 1 Satz 1 Nr. 1 EStG", ausGewinn),
    zeile("Summe Kapitalertragsteuer in Höhe von 25 % oder wegen einbehaltener Kirchensteuer entsprechend geminderter Kapitalertragsteuerbetrag", g.kapitalertragsteuerCent),
    zeile("Summe Solidaritätszuschlag", g.solidaritaetszuschlagCent),
    ...(g.religionsgemeinschaft === null ? [] : [zeile("Summe Kirchensteuer zur Kapitalertragsteuer", g.kirchensteuerCent), `kirchensteuererhebende Religionsgemeinschaft: ${g.religionsgemeinschaft}`]),
    ...(g.ausEinlagekontoCent === 0 ? [] : [zeile("Leistungen aus dem steuerlichen Einlagekonto (§ 27 Abs. 1 – 7 KStG)", g.ausEinlagekontoCent)]),
    "", "",
    "______________________________",
    "[Ort, Datum, Unterschrift der Geschäftsführung]",
    "",
  ].join("\n");
}
