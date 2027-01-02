import { AUSLAND_NICHT_UNTERSTUETZT } from "../ausland/umfang.ts";

export const EST_NICHT_UNTERSTUETZT: readonly string[] = [
  "Renten aus privaten Versicherungen, Riester, Pensionskasse, Pensionsfonds und Direktversicherung (Anlage R-AV/bAV), Renten aus dem Ausland und Nachzahlungen für mehrere Jahre",
  "Beiträge zur gesetzlichen Krankenversicherung aus einem Job vor der vollen Rente oder Pension und aus einem Job daneben im selben Jahr: Nur die aus der Zeit davor werden um 4 % für das Krankengeld gekürzt, die Datei kann sie nicht trennen",
  "Steuerfreier Lohn nach der Regelaltersgrenze ab 2026 (§ 3 Nr. 21 EStG)",
  "Verluste aus anderen Jahren und ein Jahr, das insgesamt mit Verlust endet (§ 10d EStG)",
  "Abfindungen und andere außerordentliche Einkünfte (§ 34 EStG), nicht entnommene Gewinne (§ 34a EStG), Verkauf oder Aufgabe eines Betriebs",
  ...AUSLAND_NICHT_UNTERSTUETZT,
  "Private Verkäufe außer Krypto und Immobilien, Land- und Forstwirtschaft, Anteile an KG, OHG, Fonds und anderen Gesellschaften ohne Feststellungsdatei",
  "Aktive Beamte und andere ohne Rentenversicherung (gekürzte Vorsorge), Künstlersozialkasse, Riester",
  "Ob sich für Paare zwei einzelne Erklärungen lohnen (§ 26a EStG)",
  "Kinder: übertragene oder anders als je zur Hälfte aufgeteilte Freibeträge, Kinder im Ausland, Pflege- und Enkelkinder mit Sonderregeln",
  "Unterhalt an Angehörige oder geschiedene Partner, Kosten der eigenen ersten Ausbildung, energetische Sanierung (§ 35c EStG)",
  "Höhe der Kirchensteuer. Gezahlte Kirchensteuer wird abgezogen, die neue setzt das Finanzamt nach Landesrecht fest",
  "Beiträge zu Kapitallebens- und Rentenversicherungen aus der Zeit vor 2005",
  "Beiträge an Versicherer im Ausland",
  "Gewerbesteuer bei mehreren Gemeinden und in den anderen Fällen, in denen der Befehl „gewerbesteuer“ abbricht, außer mit Werten aus den Bescheiden",
  "Mobilitätsprämie für Menschen mit wenig Einkommen und einem Arbeitsweg über 20 km (§§ 101 bis 109 EStG)",
  "Zinsen, Verspätungszuschlag und Säumniszuschlag",
  "Neue Vorauszahlungen für das laufende Jahr. Sie stehen im Bescheid",
];
