/**
 * Sucht im Text der Rechnung nach Anzahlungen, die schon gebucht sein können (§ 14 Abs. 5 UStG).
 * Gesperrt wird nur, was über diese Rechnung spricht. Allgemeine Sätze aus AGB führen höchstens zu einer Frage.
 */
const wort = (muster: string): RegExp => new RegExp(`(?<!\\p{L})(?:${muster})(?!\\p{L})`, "iu");

const RECHNUNG = String.raw`(?:bau-?)?(?:schlu(?:ss|ß)|end|rest|anzahlungs?|abschlags?|teil(?:zahlungs)?|voraus(?:zahlungs)?|vorab|akonto|a[- ]conto|vorschuss)[- ]?(?:ab)?rechnung`;
const GELD = String.raw`(?:anzahlung|vorauszahlung|abschlag)s?betr(?:ag|äge)|abschl(?:ag)?|vorschusszahlung(?:en)?|(?:kosten|honorar|gebühren)vorschu(?:ss|ß)|vorabzahlung(?:en)?|anzahlung(?:en)?|angezahlt\p{L}{0,2}|akonto(?:zahlung(?:en)?)?|a[- ]conto(?:-?zahlung(?:en)?)?|vorschu(?:ss|ß)|vorschüsse|vorauszahlung(?:en)?|abschlagszahlung(?:en)?|teilzahlung(?:en)?|abschläge`;
/** Abzug ohne das Wort Anzahlung: „abzüglich bereits gezahlter 500 EUR“ */
const GEZAHLT = String.raw`(?:abzügl(?:ich)?|abzgl|minus) (?:\S{1,30} ){0,2}(?:gezahlt|geleistet|bezahlt|erhalten|überwiesen|eingegangen)\p{L}{0,2}`;
const EINES = wort(`${RECHNUNG}(?:en)?|${GELD}|${GEZAHLT}`);
/** „5 % Abschlag“ ist ein Rabatt. */
const RABATT = /(?<![\p{L}\d])(?:\d{1,3}(?:,\d{1,2})? ?%(?:ige[rnms]?)? abschlag|abschlag (?:von |in höhe von )?\d{1,3}(?:,\d{1,2})? ?%)/giu;
const BELEG = wort(`${RECHNUNG}(?:en)?`);
const EIN_BELEG = wort(RECHNUNG);
/** „keine Schlussrechnung“, aber nicht „kein Abzug der Anzahlung“ */
const VERNEINT = new RegExp(String.raw`(?<!\p{L})(?:kein\p{L}{0,2}(?: (?!abz|anrechn|verrechn)\S{1,30}){0,2}|ohne|nicht (?:um )?(?:eine?|die)) (?:${RECHNUNG}(?:en)?|${GELD})(?!\p{L})`, "giu");

const ABZUG = wort(String.raw`abzügl(?:ich)?|abzgl|abzug|abgezogen\p{L}{0,2}|abziehen|abzuziehen|abgesetzt|angerechnet\p{L}{0,2}|anrechnung|verrechnet\p{L}{0,2}|verrechnung|berücksichtigt\p{L}{0,2}|berücksichtigung|minus|gutgeschrieben`);
const STRICHE = /(?:^|\s)(?:\.\/\.|-\s?\/-|–|-)\s/;
const ERHALTEN = wort(String.raw`erhalten\p{L}{0,2}(?! sie)|geleistet\p{L}{0,2}|eingegangen\p{L}{0,2}|gezahlt\p{L}{0,2}|bezahlt\p{L}{0,2}|beglichen\p{L}{0,2}|vereinnahmt\p{L}{0,2}|rest(?:betrag|zahlung|summe)`);
/** Betrag, Tag oder Belegnummer: Der Satz meint einen bestimmten Vorgang. */
const BETRAG = /\d\s?(?:€|eur(?![a-z]))|(?:€|(?<![a-z])eur)\s?\d|\d,\d\d(?!\d)/i;
const BESTIMMT = new RegExp(String.raw`${BETRAG.source}|\d{1,2}\.\s?\d{1,2}\.\s?\d{2,4}|\d{4}-\d\d-\d\d|(?<!\p{L})[a-z]{1,4}[-/]?\d|(?<!\p{L})nr\.? ?\S{0,10}\d|(?<!\p{L})(?:ihre|deine|eure)[rnms]? (?:\S{1,30} ){0,2}(?:${GELD}|${RECHNUNG})`, "iu");
const MIT_NUMMER = new RegExp(String.raw`(?<!\p{L})${RECHNUNG} (?:nr\.? ?|nummer )?(?:[a-z]{1,4}[- /]?)?\d(?!\d{0,3} ?(?:%|tage))`, "iu");
/** Regeln für alle Aufträge statt einer Aussage zu dieser Rechnung */
const ALLGEMEIN = wort(String.raw`ab eine[rm]|ab \d[\d.,]{0,12} ?(?:eur|euro)|falls|wenn|sofern|sobald|kann|können|darf|dürfen|muss|müssen|behalten|vorbehalten|berechtigt|zulässig|möglich|erlaubt|gestattet|folgt|erfolgt|erfolgen|gilt|gelten|gestellt|verlangt|verlangen|erheben|bitten|bitte|erforderlich|nötig|notwendig|fällig|grundsätzlich|jeweils|jede[rnms]?|wird|werden|raten|erstattet|erstattung|erstattbar|stornierung|storno|rücktritt|zu leisten|zu zahlen|(?:bei|nach|vor|bis|mit|in|per|pro)(?: (?!abz|anrechn|verrechn|dies)\S{1,30}){0,2} (?:${RECHNUNG}(?:en)?|${GELD})`);
/** Klarer Abzug, auch wenn im selben Satz eine Zahlungsfrist steht */
const KLAR = wort(String.raw`abzügl(?:ich)?|abzgl|nach abzug (?:der|ihrer|deiner|einer|von)|rest(?:betrag|zahlung|summe) nach`);
const VERGANGEN = wort("wurden?|bereits|haben wir");
const NUR_REGEL = wort("falls|wenn|sofern|sobald|kann|können|darf|dürfen|storno|stornierung|rücktritt|kündigung");
const ANFANG = new RegExp(String.raw`^(?:#\w{1,10}#)?\W{0,5}(?:(?:ihre|unsere|die|das ist|dies ist|hiermit) )?(?:(?:die|eine|unsere) )?(?:\d{1,3}\. )?${RECHNUNG}(?!\p{L}|-\p{L}| (?:wird|ist|kann|erfolgt|folgt|gilt|stellen|erhalten|muss|darf))`, "iu");
const DIESE = new RegExp(String.raw`(?<!\p{L})dies(?:e[rnms]?)? (?:(?:rechnung )?ist (?:die|eine|unsere) )?${RECHNUNG}(?!\p{L})`, "iu");

/** „2. Abschlag“, „Abschlag Nr. 2“, „Ihr Abschlag vom 1.2.“ */
const ABSCHLAG_NUMMER = new RegExp(String.raw`(?<!\p{L})(?:\d{1,2}\. abschl(?:ag)?|abschl(?:ag)? (?:nr\.? ?)?\d{1,2}|(?:abschl(?:ag)?) vom \d)(?![\p{L}\d,]| ?%)`, "iu");
/** Eine Zeile, die nur „30 % Anzahlung“ sagt */
const NUR_ANTEIL = new RegExp(String.raw`^\W{0,3}\d{1,3} ?% (?:${GELD})\W{0,3}$`, "iu");
/** Position, die selbst eine Anzahlung ist */
const POSITION = new RegExp(String.raw`^(?:\d{1,2}\. )?(?:anzahlung(?:sbetrag)?|akonto(?:zahlung)?|vorschuss(?:zahlung)?|kostenvorschuss|vorauszahlung(?:sbetrag)?|vorabzahlung|teilzahlung|abschlagszahlung)(?!\p{L}|-\p{L})|^\d{1,2}\. abschlag(?!\p{L}|-\p{L})|^abschlag (?:nr\.? ?)?\d{1,2}(?![\d.,]| ?%)`, "iu");
/** Papierformat und Jahr sind keine Belegnummer. */
const KEINE_NUMMER = /(?<![\p{L}\d])(?:a[3-6]|20\d\d)(?![\d/-])/giu;

/** `abzug`: etwas ist oder gehört abgezogen. `titel`: die Rechnung heißt so oder nennt eine Zahlung. `regel`: nur allgemein erwähnt. */
export type Anzahlungshinweis = "abzug" | "titel" | "regel";

const saetze = (text: string): string[] => text
  // Trennung am Zeilenende, aber nicht „Anzahlungs- und“
  .replace(/(\p{L})-[ \n](?!(?:und|oder|bzw|sowie|als|noch)(?!\p{L}))(?=\p{Ll})/gu, "$1")
  // Punkte in Abkürzungen beenden keinen Satz.
  .replace(/(?<!\p{L})(abzgl|abzügl|abschl|zzgl|inkl|nr|ca|bzw|vgl|ggf|lt|evtl|gem|z\. ?b|d\. ?h)\./giu, "$1")
  .split(/\n|(?<=\p{L}{3}[.!?;]|\d{4}[.!?;]) (?=\S)/u).map((s) => s.trim()).filter((s) => s !== "");

function imSatz(roh: string): Anzahlungshinweis | null {
  if (!EINES.test(roh)) return null;
  const satz = roh.replace(VERNEINT, " ").replace(RABATT, " ").trim();
  if (!EINES.test(satz)) return null;
  const bestimmt = BESTIMMT.test(satz);
  const allgemein = ALLGEMEIN.test(satz);
  if (ABZUG.test(satz) || KLAR.test(satz) || STRICHE.test(satz) && BETRAG.test(satz)) {
    if (bestimmt || !allgemein) return "abzug";
    return !NUR_REGEL.test(satz) && KLAR.test(satz) ? "abzug" : "regel";
  }
  if (ABSCHLAG_NUMMER.test(satz) && !allgemein || NUR_ANTEIL.test(satz) || ANFANG.test(satz) || DIESE.test(satz) || MIT_NUMMER.test(satz)) return "titel";
  if (EIN_BELEG.test(satz) && !allgemein) return "titel";
  if (ERHALTEN.test(satz) && (bestimmt || !allgemein)) return "titel";
  if (BELEG.test(satz)) return bestimmt && (!allgemein || VERGANGEN.test(satz)) ? "titel" : "regel";
  return !allgemein && BETRAG.test(satz) ? "titel" : null;
}

/** Bei Positionen zählt nur ein klarer Abzug oder eine Position, die selbst Schluss- oder Teilrechnung heißt. Ein Artikel darf so heißen. */
function inPosition(name: string): Anzahlungshinweis | null {
  if (!EINES.test(name)) return null;
  if ((ABZUG.test(name) || STRICHE.test(name)) && (BESTIMMT.test(name) || /^\W{0,3}(?:abz|minus|\.\/\.|anrechnung|verrechnung)/i.test(name))) return "abzug";
  if (/^(?:geleistet|erhalten|bereits|gezahlt|bezahlt)/i.test(name)) return "abzug";
  return POSITION.test(name) || MIT_NUMMER.test(name.replace(KEINE_NUMMER, " ")) || /^(?:schlu(?:ss|ß)|end|rest)[- ]?rechnung(?!\p{L}|-\p{L})/iu.test(name) ? "titel" : null;
}

export function sucheAnzahlung(freitext: string, bezeichnungen: string): Anzahlungshinweis | null {
  const funde = new Set([...saetze(freitext).map(imSatz), ...bezeichnungen.split("\n").map((b) => inPosition(b.trim()))]);
  return (["abzug", "titel", "regel"] as const).find((h) => funde.has(h)) ?? null;
}
