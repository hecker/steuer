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

const SICHER = /(?:nachzahlungs|nachforderungs|stundungs|aussetzungs|hinterziehungs|steuer)-?zins|(?:säumnis|saeumnis|verspätungs|verspaetungs)-?(?:zuschl|geld)|(?:zwangs|verzögerungs|verzoegerungs)-?geld|233\s?a\b/iu;
const AMT = /finanzamt|finanzkasse|steuerkasse|steueramt|stadtkasse|gemeindekasse/iu;
const STEUERNAME = /(?:körperschaft|koerperschaft|gewerbe|umsatz|lohn)steuer(?!frei|pflicht)|solidarit|(?<!\p{L})(?:kst|gewst|ust|lst|soli)(?!\p{L})/iu;
const FORDERUNG = /zins|zuschlag|zuschläg|zuschlaeg|mahn|gebühr|gebuehr|vollstreck|pfänd|säumnis|auskunft/iu;
/** Säumniszuschläge auf Sozialabgaben sind keine Nebenleistung zu einer Steuer. */
const SOZIALABGABEN = /krankenkasse|sozialversicherung|sozialabgabe|berufsgenossenschaft|knappschaft|minijob/iu;
const BUSSGELD = /bu(?:ß|ss)geld|geldbu(?:ß|ss)e|geldstrafe|ordnungsgeld|verwarnungsgeld|verwarngeld|strafzettel|knöllchen/iu;
const ERTRAGSTEUER = /(?:körperschaft|koerperschaft|gewerbe)steuer(?![\p{L}-])|solidaritätszuschlag(?![\p{L}-])/iu;
const NUR_ABZIEHBAR = /umsatzsteuer|lohnsteuer|(?<!\p{L})(?:ust|lst)(?!\p{L})/iu;
const NIE_ABZIEHBAR = /(?:körperschaft|koerperschaft|gewerbe)steuer|solidarit|hinterzieh|schätz|162|(?<!\p{L})(?:kst|gewst|soli)(?!\p{L})/iu;

/** Wonach ein Text aussieht. Er ist frei geschrieben, deshalb löst das nur Fragen aus und ordnet nie selbst zu. */
export function steuerverdacht(text: string): "nebenleistung" | "bussgeld" | "steuer" | null {
  if (BUSSGELD.test(text)) return "bussgeld";
  // „Solidaritätszuschlag“ enthält selbst „zuschlag“.
  const rest = text.replace(/solidaritätszuschl[aä]g\p{L}*/giu, "soli");
  if (!SOZIALABGABEN.test(text) && (SICHER.test(rest) || (FORDERUNG.test(rest) && (AMT.test(rest) || STEUERNAME.test(rest))))) return "nebenleistung";
  return ERTRAGSTEUER.test(text) ? "steuer" : null;
}

/** Nennt der Text nur Steuern, deren Nebenleistungen abziehbar sind? */
export const nurAbziehbareSteuer = (text: string): boolean => NUR_ABZIEHBAR.test(text) && !NIE_ABZIEHBAR.test(text);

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
  const angabe = `Trag ${wo.angabe} mit „steuer“ und „art“ ein. Betrifft der Betrag mehrere Steuern, teil ihn vorher auf.`;
  if (b.nichtAbziehbar || nurAbziehbareSteuer(b.text)) return { hinweis: `${b.name}: „${b.text}“ sieht nach Zinsen oder Zuschlägen zu einer Steuer aus. ${REGEL} In der E-Bilanz haben sie eigene Felder. ${angabe} ${sonst}` };
  return { abbruch: `${b.name}: Zu welcher Steuer gehört „${b.text}“? ${REGEL} ${angabe} ${sonst}` };
}
