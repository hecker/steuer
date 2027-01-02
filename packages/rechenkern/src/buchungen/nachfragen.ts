import { jahrVon, tageZwischen } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import { verkaufspreis } from "./abgang.ts";
import type { Anlage } from "./format.ts";

/*
 * Fahrzeuge, Gebäude und Raten haben eigene Regeln, die das Programm nicht rechnet. Die Datei sagt nicht, was ein Gut ist.
 * Deshalb wird bei Anzeichen dafür gefragt, nicht abgebrochen. Die Schwellen hier sind keine Steuergrenzen, sie lösen nur eine Frage aus.
 */
const FAHRZEUG_NETTO: Cent = 10_000_00;
const FAHRZEUG_JAHRE = 6;
const GEBAEUDE_NETTO: Cent = 50_000_00;
const GEBAEUDE_JAHRE = 20;
const RATEN_PREIS: Cent = 10_000_00;
const RATEN_TAGE = 60;

/**
 * `mehrdeutig` gilt nicht, wenn nach einem Bindestrich etwas anderes folgt: „Kombi-Drucker“ ist ein Drucker, „Auto-Kauf“ aber ein Auto.
 */
const wort = (muster: string, mehrdeutig = "(?!)"): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:(?:${muster})(?![\\p{L}\\p{N}])|(?:${mehrdeutig})(?![\\p{L}\\p{N}]|-(?!kauf|anschaffung)[\\p{L}\\p{N}]))`, "iu");
/** Kein Fahrzeug, obwohl das Wort so aussieht */
const KEIN_FAHRZEUG = wort("\\p{L}*(?:einkaufs|servier|werkzeug|werkstatt|roll|hand|boller|sack|hub|geräte|material|montage|transport|kamera|küchen|tee|büro|akten|regal|platten|leiter|pflege|bücher|kinder|puppen|präzisions|labor)wagen|autoradio|autotelefon|autoladegerät|autohalterung|autokran\\p{L}*");
const FAHRZEUG = wort("pkw|lkw|kfz|suv|autos|cabrio|kleinbus|\\p{L}*(?:fahrzeuge?|kraftwagen|lastwagen|lieferwagen|firmenwagen|dienstwagen|gebrauchtwagen|neuwagen|sportwagen|geländewagen|wohnwagen|kastenwagen|kleinwagen|mietwagen|elektroauto|\\p{L}+auto|transporter|motorrad|motorräder|motorroller|e-?roller|elektroroller|fahrrad|fahrräder|lastenrad|lastenräder|rennrad|dienstrad|wohnmobil|reisemobil|anhänger|traktor|stapler)|roller|(?:e-?|elektro-?)?scooter|vespa|moped|mofa|e-?bikes?|pedelecs?|s-pedelec|camper|vw|volkswagen|bmw|audi|mercedes|opel|porsche|tesla|toyota|renault|peugeot|citro[eë]n|skoda|škoda|cupra|fiat|hyundai|kia|volvo|mazda|dacia|passat|tiguan|touran|corsa|octavia|caddy|sprinter|vito|ducato", "auto|kombi|van|bus|seat|golf");
const GEBAEUDE = wort("\\p{L}*(?:grundstücke?|immobilien?|gebäude|halle|hallen|garagen?|carport|wohnungen?|scheune|stellplatz|stellplätze|anbau|gartenhaus|häuser|ladenlokal|gewerbeeinheit)", "\\p{L}*haus");
const KEIN_GEBAEUDE = wort("puppenhaus|modellhaus");
const RATEN = wort("raten?|\\p{L}*ratenzahlung(?:en)?|ratenkauf|ratenverkauf|teilzahlung(?:en)?|anzahlung(?:en)?|mietkauf|\\d+\\.\\s?rate");

/** Fragen zu Fällen mit eigenen Regeln, direkt bei der Buchung. Eine wahre Angabe bricht dadurch nie ab. */
export function frageNachSonderfaellen(b: Anlage): string[] {
  const fragen: string[] = [];
  const jahre = b.nutzungsdauerJahre ?? 0;
  const v = b.abgang?.art === "verkauf" ? b.abgang : null;
  if (b.gruppe !== "immateriell" && b.gruppe !== "kfz") {
    const gebaeude = GEBAEUDE.test(b.text) && !KEIN_GEBAEUDE.test(b.text);
    const fahrzeug = FAHRZEUG.test(b.text) && !KEIN_FAHRZEUG.test(b.text);
    const teuer = b.gruppe === "andere" && !gebaeude && !fahrzeug;
    if (gebaeude || (teuer && (jahre >= GEBAEUDE_JAHRE || b.netto >= GEBAEUDE_NETTO))) {
      fragen.push(`„${b.id}“: Ist „${b.text}“ ein Gebäude, ein Teil davon oder ein Grundstück? Dann stimmt das Ergebnis nicht. Dafür gelten andere Abschreibungen, andere Zeilen und bei der Umsatzsteuer zehn statt fünf Jahre (§ 15a Abs. 1 UStG). Das wird nicht unterstützt. Bei Maschinen und Geräten ist nichts zu tun.`);
    }
    if (fahrzeug || (teuer && jahre === FAHRZEUG_JAHRE && b.netto >= FAHRZEUG_NETTO)) {
      fragen.push(`„${b.id}“: Ist „${b.text}“ ein Fahrzeug, auch Fahrrad oder Anhänger? Dann stimmt das Ergebnis nicht. Fahrzeuge haben eigene Zeilen, und die private Nutzung fehlt hier. Ein Auto gehört mit „gruppe“: „kfz“ in die Datei, dazu der Abschnitt „fahrzeuge“. Fahrräder, Anhänger und andere Fahrzeuge werden nicht unterstützt. Bei anderen Gütern ist nichts zu tun.`);
    }
  }
  if (RATEN.test(b.text) || (v && (verkaufspreis(v) >= RATEN_PREIS || (v.zahlungsdatum !== null && (tageZwischen(v.datum, v.zahlungsdatum) > RATEN_TAGE || jahrVon(v.zahlungsdatum) !== jahrVon(v.datum)))))) {
    fragen.push(v
      ? `„${b.id}“: Kommt der Verkaufspreis in mehreren Teilen oder Raten? Dann stimmt das Ergebnis nicht. Jeder Teil zählt, wenn er bezahlt wird, und für den Restbuchwert gibt es ein Wahlrecht (R 4.5 Abs. 5 EStR). Das wird nicht unterstützt. Bei einer einzigen Zahlung ist nichts zu tun.`
      : `„${b.id}“: Hast du in mehreren Teilen oder Raten bezahlt? Dann kann die Vorsteuer in anderen Zeiträumen zählen. Das wird nicht unterstützt. Bei einer einzigen Zahlung ist nichts zu tun.`);
  }
  return fragen;
}
