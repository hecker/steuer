import assert from "node:assert/strict";
import { test } from "node:test";
import { nurAbziehbareSteuer, steuerverdacht } from "../src/gemeinsam/nebenleistungen.ts";

const TEXTE: Record<string, readonly string[]> = {
  steuer: [
    "Gewerbesteuer", "Gewerbesteuer 2026", "Gewerbesteuervorauszahlung", "Gewerbesteuervorauszahlung Q2", "Gewerbesteuer-Vorauszahlung Q2", "Gewerbesteuernachzahlung 2024", "GEWERBESTEUER II/2026", "Gewerbesteuerbescheid 2023",
    "GewSt 2023", "GewSt-VZ Q3", "GewStVZ", "Gew.St. 2024", "Stadtkasse Gewerbesteuer", "KSt 2023", "KSt2023", "KST-Vorauszahlung", "KStVZ 03/2026", "KSt/SolZ 2024", "Körperschaftsteuervorauszahlung", "Körperschaftssteuer 2024", "Koerperschaftssteuer",
    "Ko\u0308rperschaftsteuer", "Soli 2023", "SolZ 2024", "Solidaritätszuschlag", "Finanzamt Umsatzsteuer und KSt", "Zahlung Gewerbesteuer laut Steuererklärung", "Steuererklärung 2024, Nachzahlung Körperschaftsteuer", "Steuererklärung Gewerbesteuer-Nachzahlung", "Ertragsteuern 2024",
  ],
  finanzamt: [
    "Zahlung Finanzamt", "Finanzamt", "Kapitalertragsteuer", "KapESt 2026", "Überweisung an Finanzamt Musterstadt", "FINANZAMT MUSTERSTADT", "Finanzkasse Musterstadt", "FA Berlin", "FA Musterstadt 2. Quartal", "Steuernachzahlung 2022", "Steuer-Nachzahlung", "Steuervorauszahlung", "Steuerzahlung", "Steuerbescheid 2023", "Steuern 2024", "Lastschrift Steuerkasse", "Zahlung Finanzamt, umsatzsteuerfrei", "Zahlung Finanzamt per Einschreiben",
  ],
  nebenleistung: [
    "FA Berlin Zinsen", "Zinsen FA Musterstadt", "Zinsen auf Steuernachzahlung", "Zinsen nach § 237 AO", "Zinsen § 234 AO", "Zinsen gem. §§ 234, 237 AO", "Zuschlag § 152 Abs. 1 AO", "Zinsen laut Bescheid", "Bundeskasse Zinsen", "Landesoberkasse Mahngebühr", "Zinsen KSt 2024", "Zinsen Körperschaftssteuer",
    "Verspätungszuschlag", "Verspa\u0308tungszuschlag", "Sa\u0308umniszuschlag", "Säumniszuschläge", "Gewerbesteuer-Nachzahlungszinsen", "Zinsen zur Steuererklärung KSt 2023, Finanzamt", "Mahngebühr Finanzamt", "Vollstreckung Finanzamt", "Porto und Säumniszuschlag Finanzamt",
  ],
  bussgeld: ["Bußgeld", "Bussgeld Stadt", "Ordnungsgeld Bundesamt für Justiz", "Geldstrafe"],
  ohne: [
    "Bankzinsen", "Darlehenszinsen", "Zinsen Sparkasse", "Kontokorrentzinsen", "Zinsen KfW", "Überziehungszinsen", "Verzugszinsen Lieferant", "Zinsen Gesellschafterdarlehen", "Zinsen Finanzierung Maschine", "Zinsen Fa. Meier",
    "Umsatzsteuer", "Umsatzsteuer Q2", "USt 03/2026", "Umsatzsteuervorauszahlung", "Finanzamt Umsatzsteuer Q2", "FA Musterstadt USt März", "Umsatzsteuernachzahlung", "Lohnsteuer", "Lohnsteuer März Finanzamt", "LSt, Soli, KiSt 03/2026", "Lohnsteuer, Solidaritätszuschlag und Kirchensteuer", "Lohn- und Kirchensteuer Finanzamt",
    "Fahrt zum Finanzamt", "Fahrtkosten Finanzamt", "Taxi Finanzamt", "Parkgebühr Finanzamt", "Porto Finanzamt", "Einschreiben an Finanzamt",
    "Steuererklärungen 2025", "Steuererklärung KSt, GewSt und USt 2025", "Gewerbesteuererklärung", "Körperschaftsteuer- und Gewerbesteuererklärung 2025", "Körperschaft- und Gewerbesteuererklärung", "KSt-Erklärung", "Jahresabschluss und Steuererklärungen", "Steuererklärung zur Körperschaftsteuer", "Steuerberatung", "Steuerberater Muster", "Steuersoftware", "Steuern und Recht, Zeitschrift",
    "Fa. Müller", "Firma Finanzplan", "Sofa Büro", "Kunststoff", "Kostenstelle 100", "Grundsteuer Finanzamt", "Kfz-Steuer", "Säumniszuschlag Krankenkasse", "Zuschlag Nachtarbeit", "Stadtkasse Parkhaus", "Konsolidierung", "Solidus GmbH", "Büromaterial", "",
    // Grenze der Erkennung, steht im Hinweis und in der Doku
    "Überweisung Mai",
  ],
};

test("Steuern, Zinsen und Zuschläge am Text erkennen: übliche Schreibweisen ja, Alltägliches nein", () => {
  for (const [soll, texte] of Object.entries(TEXTE)) for (const text of texte) assert.equal(steuerverdacht(text) ?? "ohne", soll, `„${text}“`);
});

test("Nur Umsatzsteuer oder Lohnsteuer genannt: Zinsen dazu sind abziehbar", () => {
  for (const text of ["Säumniszuschlag Umsatzsteuer", "Verspätungszuschlag USt 2025", "Zinsen Lohnsteuer"]) assert.ok(nurAbziehbareSteuer(text), text);
  for (const text of ["Säumniszuschlag", "Zinsen USt und KSt", "Zinsen Umsatzsteuer, GewStVZ", "Hinterziehungszinsen Umsatzsteuer", "Zinsen Finanzamt, umsatzsteuerfrei", "Zinsen USt und Körperschaftssteuer"]) assert.ok(!nurAbziehbareSteuer(text), text);
});
