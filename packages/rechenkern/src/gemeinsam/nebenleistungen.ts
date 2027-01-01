/*
 * Zinsen, Zuschläge und andere Nebenleistungen zu Steuern (§ 3 Abs. 4 AO). Ob sie den Gewinn mindern, hängt von der Steuer ab, zu der sie gehören:
 * Körperschaftsteuer und Soli nein (§ 10 Nr. 2 KStG, R 10.1 Abs. 2 KStR), Gewerbesteuer nein (§ 4 Abs. 5b EStG), Umsatzsteuer und Lohnsteuer ja.
 * Nie abziehbar: Hinterziehungszinsen und Zuschläge nach § 162 Abs. 4 AO (§ 4 Abs. 5 Satz 1 Nr. 8a und 12 EStG).
 */
export const NEBENLEISTUNG_STEUERN = ["koerperschaftsteuer", "solidaritaetszuschlag", "gewerbesteuer", "umsatzsteuer", "lohnsteuer", "keine"] as const;
export const NEBENLEISTUNG_ARTEN = ["nachzahlungszinsen", "andere-zinsen", "hinterziehungszinsen", "zuschlag", "schaetzungszuschlag"] as const;

export interface Nebenleistung {
  /** keine: Die Buchung sieht nur so aus, es gilt ihre Kategorie. */
  steuer: (typeof NEBENLEISTUNG_STEUERN)[number];
  /** null nur bei „keine“ */
  art: (typeof NEBENLEISTUNG_ARTEN)[number] | null;
}

/** Gruppen der Taxonomie: § 233a AO, §§ 234 bis 237 AO, alles andere */
export type Nebenleistungskonto = `${"233a" | "234bis237" | "andere"} ${"abziehbar" | "nicht abziehbar"}`;

export function nebenleistungskonto({ steuer, art }: Nebenleistung): Nebenleistungskonto | null {
  if (steuer === "keine" || art === null) return null;
  const gruppe = art === "nachzahlungszinsen" ? "233a" : art === "andere-zinsen" || art === "hinterziehungszinsen" ? "234bis237" : "andere";
  const abziehbar = (steuer === "umsatzsteuer" || steuer === "lohnsteuer") && art !== "hinterziehungszinsen" && art !== "schaetzungszuschlag";
  return `${gruppe} ${abziehbar ? "abziehbar" : "nicht abziehbar"}`;
}

// Fugen-s („Körperschaftssteuer“), Umschrift und Kürzel, auch mit Anhang: „Gewerbesteuervorauszahlung“, „GewSt-VZ“, „KSt2023“
const NAME_ERTRAG = String.raw`(?:(?:körperschaft|koerperschaft|gewerbe|(?<!\p{L})ertrag)s?[\s-]?steuer(?!frei|pflicht)|(?<!\p{L})(?:k\.?st|gew\.?\s?st)(?:vz|nz)?(?!\p{L}))`;
const NAME_SOLI = String.raw`(?:solidarit|(?<!\p{L})sol(?:i|z|iz|ivz|zvz)(?!\p{L}))`;
const NAME_LOHN = String.raw`(?:lohn-|(?:lohn|kirchen)steuer(?!frei|pflicht)|(?<!\p{L})(?:lst|kist)(?!\p{L}))`;
const NAME_UMSATZ = String.raw`(?:umsatzsteuer(?!frei|pflicht)|(?<!\p{L})ust(?!\p{L}|-?id))`;
const suche = (...teile: string[]): RegExp => new RegExp(teile.join("|"), "iu");

const SICHER = /(?:nachzahlungs|nachforderungs|stundungs|aussetzungs|hinterziehungs|steuer|vollverzinsungs)-?zins|(?:säumnis|saeumnis|verspätungs|verspaetungs)-?(?:zuschl|geld)|(?:zwangs|verzögerungs|verzoegerungs)-?geld|233\s?a\b|(?<!\d)(?:152|162|23[4-7]|240)(?!\d).{0,20}(?<!\p{L})AO(?!\p{L})|§\s?23[4-7](?!\d)/iu;
/** „FA“ nur groß: „Fa.“ heißt Firma. */
const FA = /(?<!\p{L})FA(?![\p{L}.])/u;
const AMT = /finanzamt|finanzämter|finanzkasse|steuerkasse|steueramt/iu;
/** Diese Kassen ziehen auch anderes ein. Erst zusammen mit Zinsen, Zuschlägen oder Gebühren wird gefragt. */
const KASSE = /stadtkasse|gemeindekasse|bundeskasse|landeskasse|landesoberkasse|(?<!\p{L})bescheid|steuerbescheid/iu;
const STEUERNAME = suche(NAME_ERTRAG, NAME_SOLI, NAME_LOHN, NAME_UMSATZ);
/** „Steuernachzahlung“ ohne Namen der Steuer, nicht „Umsatzsteuernachzahlung“ oder „Kfz-Steuer“. Auch Kapitalertragsteuer, sie gehört je nach Fall woanders hin. */
const STEUER_OHNE_NAME = /(?<![\p{L}-])steuer(?:n(?!\s+(?:und|&))|[\s-]?(?:nach|voraus|rest|abschluss)?zahlung\p{L}*|[\s-]?nachforderung\p{L}*|bescheid\p{L}*)(?!\p{L})|kapitalertrags?steuer|(?<!\p{L})(?:kapest|kest)(?!\p{L})/iu;
const FORDERUNG = /zins|zuschlag|zuschläg|zuschlaeg|mahn|gebühr|gebuehr|vollstreck|pfänd|säumnis|auskunft/iu;
/** Säumniszuschläge auf Sozialabgaben sind keine Nebenleistung zu einer Steuer. */
const SOZIALABGABEN = /krankenkasse|sozialversicherung|sozialabgabe|berufsgenossenschaft|knappschaft|minijob/iu;
const BUSSGELD = /bu(?:ß|ss)geld|geldbu(?:ß|ss)e|geldstrafe|ordnungsgeld|verwarnungsgeld|verwarngeld|strafzettel|knöllchen/iu;
const ERTRAG = suche(NAME_ERTRAG);
const SOLI = suche(NAME_SOLI);
const LOHN = suche(NAME_LOHN);
const NUR_ABZIEHBAR = suche(NAME_LOHN, NAME_UMSATZ);
const NIE_ABZIEHBAR = suche(NAME_ERTRAG, NAME_SOLI, "hinterzieh|schätz|162");
const ANDERE_STEUER = /grundsteuer|kfz-?steuer|kraftfahrzeugsteuer/iu;

/** Die Arbeit an der Erklärung ist keine Zahlung der Steuer: „Körperschaft- und Gewerbesteuererklärung“, „Steuererklärung KSt, GewSt“ */
const STEUERWORT = String.raw`(?<!\p{L})(?:\p{L}{0,30}steuer|kst|gewst|ust|est|lst)`;
const UND = String.raw`(?:-?\s*(?:,|/|\+|&|und|u\.)\s*)`;
const ERKLAERUNG = new RegExp(String.raw`(?:(?:${STEUERWORT}|körperschaft|gewerbe|umsatz)${UND}){0,5}${STEUERWORT}[\s-]?(?:erkl|berat)\p{L}*(?:\s+(?:(?:zur|für|f\.)\s+)?${STEUERWORT}(?!\p{L}|[\s-]*(?:voraus|nach)?zahlung)(?:${UND}${STEUERWORT}(?!\p{L}|[\s-]*(?:voraus|nach)?zahlung)){0,5})?`, "giu");
/** Wege und Porto zum Finanzamt */
const WEG = /(?<!\p{L})(?:fahrt(?:kosten)?|taxi(?:fahrt)?|bahnfahrt|bahnticket|fahrkarten?|parken|park(?:gebühr(?:en)?|schein|ticket)|porto|briefmarken?|einschreiben)(?!\p{L})/giu;

/** macOS schreibt „ä“ in Dateinamen als zwei Zeichen. „Solidaritätszuschlag“ enthält selbst „zuschlag“. */
const vereinheitliche = (text: string): string => text.normalize("NFC").replace(/solidarit(?:ä|ae)tszuschl[aä]g\p{L}*/giu, "soli").replace(ERKLAERUNG, " ");

/**
 * Wonach ein Text aussieht. Er ist frei geschrieben, deshalb löst das nur Fragen aus und ordnet nie selbst zu.
 * steuer: Körperschaftsteuer, Soli oder Gewerbesteuer. finanzamt: Zahlung an das Finanzamt, wofür ist offen.
 */
export function steuerverdacht(text: string): "nebenleistung" | "bussgeld" | "steuer" | "finanzamt" | null {
  const ganz = vereinheitliche(text);
  if (BUSSGELD.test(ganz)) return "bussgeld";
  const rest = ganz.replace(WEG, " ");
  const amt = AMT.test(rest) || FA.test(rest);
  const ohneName = STEUER_OHNE_NAME.test(rest);
  if (!SOZIALABGABEN.test(rest) && (SICHER.test(rest) || (FORDERUNG.test(rest) && (amt || ohneName || KASSE.test(rest) || STEUERNAME.test(rest))))) return "nebenleistung";
  // Soli neben der Lohnsteuer gehört zum Lohn.
  if (ERTRAG.test(rest) || (SOLI.test(rest) && !LOHN.test(rest))) return "steuer";
  const unterwegs = rest !== ganz && !/zahlung/iu.test(rest);
  return (amt || ohneName) && !unterwegs && !NUR_ABZIEHBAR.test(rest) && !ANDERE_STEUER.test(rest) ? "finanzamt" : null;
}

/** Nennt der Text nur Steuern, deren Nebenleistungen abziehbar sind? */
export function nurAbziehbareSteuer(text: string): boolean {
  const ganz = vereinheitliche(text);
  return NUR_ABZIEHBAR.test(ganz) && !NIE_ABZIEHBAR.test(ganz);
}

/** Steht bei jedem Abschluss, weil die Erkennung am Text nie vollständig ist. */
export const textpruefungHinweis = (angabe: string, steuern: string, nichtAbziehbar: string): string =>
  `Geh alle Ausgaben an Finanzamt, Gemeinde und Behörden selbst durch: Das Programm erkennt Steuern, Zinsen, Zuschläge und Bußgelder nur am Text und findet nicht alle. Was es übersieht, senkt die Steuer zu Unrecht. Körperschaftsteuer, Soli und Gewerbesteuer gehören ${steuern}, Zinsen und Zuschläge dazu ${angabe}, Bußgelder in die Kategorie „${nichtAbziehbar}“.`;

const REGEL = "Zinsen und Zuschläge zu Körperschaftsteuer, Soli und Gewerbesteuer mindern die Steuer nicht, die zu Umsatzsteuer und Lohnsteuer schon (§ 10 Nr. 2 KStG, § 4 Abs. 5b EStG).";

/**
 * Prüft eine Ausgabe ohne Angabe zur Nebenleistung. `abbruch`: Die Steuer kann falsch sein. `hinweis`: Nur das Feld der E-Bilanz ist ungenau oder die Steuer zu hoch.
 * `wo` sagt, wo die Angabe hingehört.
 */
export function frageNachNebenleistung(b: { name: string; text: string; nichtAbziehbar: boolean; beratung: boolean }, wo: { angabe: string; nichtAbziehbar: string; steuern: string }): { abbruch?: string; hinweis?: string } {
  const verdacht = steuerverdacht(b.text);
  const sonst = `Ist es etwas anderes, trag ${wo.angabe} mit "steuer": "keine" ein.`;
  if (verdacht === "bussgeld") {
    if (b.nichtAbziehbar) return {};
    return { abbruch: `${b.name}: Ist „${b.text}“ ein Bußgeld, Ordnungsgeld, Verwarnungsgeld oder eine Geldstrafe, auch Kosten dafür? Das mindert die Steuer nicht (§ 4 Abs. 5 Satz 1 Nr. 8 EStG, § 10 Nr. 3 KStG). Nimm dann die Kategorie „${wo.nichtAbziehbar}“. ${sonst}` };
  }
  if (b.beratung || verdacht === null) return {};
  if (verdacht === "steuer") {
    return { abbruch: `${b.name}: Ist „${b.text}“ eine Zahlung von Körperschaftsteuer, Soli oder Gewerbesteuer? Dann gehört sie ${wo.steuern}, sonst zählt sie doppelt. ${sonst}` };
  }
  if (verdacht === "finanzamt") {
    return { abbruch: `${b.name}: Wofür ging „${b.text}“ an das Finanzamt? Körperschaftsteuer, Soli und Gewerbesteuer gehören ${wo.steuern}. Auch Kapitalertragsteuer mindert die Steuer nicht (§ 10 Nr. 2 KStG). Bei Zinsen oder Zuschlägen trag ${wo.angabe} mit „steuer“ und „art“ ein. ${sonst}` };
  }
  const angabe = `Trag ${wo.angabe} mit „steuer“ und „art“ ein. Betrifft der Betrag mehrere Steuern, teil ihn vorher auf.`;
  if (b.nichtAbziehbar || nurAbziehbareSteuer(b.text)) return { hinweis: `${b.name}: „${b.text}“ sieht nach Zinsen oder Zuschlägen zu einer Steuer aus. ${REGEL} In der E-Bilanz haben sie eigene Felder. ${angabe} ${sonst}` };
  return { abbruch: `${b.name}: Zu welcher Steuer gehört „${b.text}“? ${REGEL} ${angabe} ${sonst}` };
}
