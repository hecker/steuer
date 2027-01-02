import { DENKMAL_NICHT_UNTERSTUETZT } from "../denkmal/rechnen.ts";
import { AUSLAND_NICHT_UNTERSTUETZT } from "../ausland/umfang.ts";

export const EST_NICHT_UNTERSTUETZT: readonly string[] = [
  "Renten aus privaten Versicherungen, Riester, Pensionskasse, Pensionsfonds und Direktversicherung (Anlage R-AV/bAV), Renten aus dem Ausland und Nachzahlungen für mehrere Jahre",
  "Beiträge zur gesetzlichen Krankenversicherung aus einem Job vor der vollen Rente oder Pension und aus einem Job daneben im selben Jahr: Nur die aus der Zeit davor werden um 4 % für das Krankengeld gekürzt, die Datei kann sie nicht trennen",
  "Steuerfreier Lohn nach der Regelaltersgrenze ab 2026 (§ 3 Nr. 21 EStG)",
  "Verluste aus anderen Jahren und ein Jahr, das insgesamt mit Verlust endet (§ 10d EStG)",
  "Abfindungen und andere außerordentliche Einkünfte (§ 34 EStG), nicht entnommene Gewinne (§ 34a EStG), Verkauf oder Aufgabe eines Betriebs",
  ...AUSLAND_NICHT_UNTERSTUETZT,
  "Private Verkäufe außer Krypto und Immobilien, Land- und Forstwirtschaft, Anteile an KG, OHG, Fonds und anderen Gesellschaften ohne Feststellungsdatei",
  "Aktive Beamte und andere ohne Rentenversicherung (gekürzte Vorsorge), Künstlersozialkasse",
  "Ob sich für Paare zwei einzelne Erklärungen lohnen (§ 26a EStG)",
  "Kinder: übertragene oder anders als je zur Hälfte aufgeteilte Freibeträge, Kinder im Ausland, Pflege- und Enkelkinder mit Sonderregeln",
  "Unterhalt an Angehörige oder geschiedene Partner, Kosten der eigenen ersten Ausbildung, energetische Sanierung (§ 35c EStG)",
  DENKMAL_NICHT_UNTERSTUETZT.eigenheim,
  "Höhe der Kirchensteuer auf dein übriges Einkommen, auch Kappung, Mindestbetrag und besonderes Kirchgeld. Gezahlte Kirchensteuer wird abgezogen, die neue wird nach Landesrecht festgesetzt. Gerechnet wird nur die Kirchensteuer auf Kapitalerträge",
  "Günstigerprüfung bei Paaren mit nur einem Kirchenmitglied, wenn das Ergebnis vom Kirchgeld abhängt (ab 50.000 € gemeinsamem Einkommen) oder davon, wie das Land die Kirchensteuer aufteilt. Die Aufteilung ist für Bayern, Hessen, Nordrhein-Westfalen und Sachsen bekannt, und nur wenn die Kapitalerträge der Person in der Kirche gehören",
  "Seltene Fälle mit Anlage AV: Durch den Abzug wechseln die Kapitalerträge zwischen festem Satz und normalem Tarif oder ein Kind zwischen Freibetrag und Kindergeld, und davon hängt ab, ob Zulage oder Abzug besser ist. Das merkt erst die Rechnung, dann bricht sie ab",
  "Beiträge zu Kapitallebens- und Rentenversicherungen aus der Zeit vor 2005",
  "Beiträge an Versicherer im Ausland",
  "Gewerbesteuer bei mehreren Gemeinden und in den anderen Fällen, in denen der Befehl „gewerbesteuer“ abbricht, außer mit Werten aus den Bescheiden",
  "Mobilitätsprämie für Menschen mit wenig Einkommen und einem Arbeitsweg über 20 km (§§ 101 bis 109 EStG)",
  "Zinsen, Verspätungszuschlag und Säumniszuschlag",
  "Neue Vorauszahlungen für das laufende Jahr. Sie stehen im Bescheid",
];
