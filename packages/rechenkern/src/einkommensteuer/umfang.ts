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
  "Spenden über 20 % der Einkünfte. Der Rest geht in spätere Jahre über (§ 10b Abs. 1 EStG)",
  "Parteispenden, wenn die Steuer zu niedrig für die ganze Ermäßigung ist und das Ergebnis davon abhängt, ob der Rest als Sonderausgabe zählt (§ 10b Abs. 2 Satz 2 EStG). Das merkt erst die Rechnung, dann bricht sie ab",
  "Mehr Kirchensteuer, Beiträge zur Kranken- oder zur Pflegeversicherung erstattet oder bezuschusst als gezahlt (§ 10 Abs. 4b EStG)",
  DENKMAL_NICHT_UNTERSTUETZT.eigenheim,
  "Höhe der Kirchensteuer auf dein übriges Einkommen, auch Kappung, Mindestbetrag und besonderes Kirchgeld. Gezahlte Kirchensteuer wird abgezogen, die neue wird nach Landesrecht festgesetzt. Gerechnet wird nur die Kirchensteuer auf Kapitalerträge",
  "Günstigerprüfung bei Paaren mit nur einem Kirchenmitglied oder mit verschiedenen Kirchensteuersätzen, wenn das Ergebnis an einer Angabe oder Regel hängt, die nicht sicher ist: Ehe oder Kirche nicht das ganze Jahr, Beiträge an eine Religionsgemeinschaft ohne Kirchensteuer, Kirchgeld katholisch in Hessen, evangelisch in Sachsen-Anhalt und in anderen Kirchen, Kinderfreibeträge bei der Aufteilung, in Bremen und anderen Kirchen auch der Altersentlastungsbetrag dabei, in einigen Ländern auch die Anrechnung auf das Kirchgeld",
  "Seltene Fälle mit Anlage AV: Durch den Abzug wechseln die Kapitalerträge zwischen festem Satz und normalem Tarif oder ein Kind zwischen Freibetrag und Kindergeld, und davon hängt ab, ob Zulage oder Abzug besser ist. Das merkt erst die Rechnung, dann bricht sie ab",
  "Beiträge zu Kapitallebens- und Rentenversicherungen aus der Zeit vor 2005",
  "Beiträge an Versicherer im Ausland",
  "Gewerbesteuer bei mehreren Gemeinden und in den anderen Fällen, in denen der Befehl „gewerbesteuer“ abbricht, außer mit Werten aus den Bescheiden",
  "Mobilitätsprämie für Menschen mit wenig Einkommen und einem Arbeitsweg über 20 km (§§ 101 bis 109 EStG)",
  "Zinsen, Verspätungszuschlag und Säumniszuschlag",
  "Neue Vorauszahlungen für das laufende Jahr. Sie stehen im Bescheid",
];
