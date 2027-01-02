/**
 * Betrieb und private Ferienwohnung einer Person in einer Buchungsdatei. Für die Umsatzsteuer ist beides ein Unternehmen (§ 2 Abs. 1 Satz 2 UStG, UStAE Abschnitt 2.7 Abs. 1).
 * In der Einkommensteuer bleibt es getrennt: EÜR für den Betrieb, Anlage V für die Vermietung.
 */
import { jahrVon } from "../gemeinsam/datum.ts";
import { type Cent, alsEingabe, alsText, summe } from "../gemeinsam/geld.ts";
import type { Buchhaltung, Buchung, Firma, Rechtsform } from "./format.ts";
import type { Leser } from "./lesen.ts";

/** Nur wer allein handelt, ist mit Betrieb und Wohnung derselbe Unternehmer. */
export const MIT_BEREICH: ReadonlySet<Rechtsform> = new Set(["einzelunternehmen", "freiberufler"]);
const ARTEN_DER_VERMIETUNG: ReadonlySet<unknown> = new Set(["einnahme", "uebernachtung", "ausgabe", "anlage"]);
/** Diese Felder teilen Kosten des Betriebs. Für die Wohnung gelten eigene Regeln in der Vermietungsdatei. */
const NUR_BETRIEB = ["gemischteNutzung", "fahrzeug", "privatauto", "arbeitszimmer"] as const;

export const istVermietung = (b: Buchung): boolean => b.bereich === "vermietung";
export const hatVermietung = ({ buchungen }: Pick<Buchhaltung, "buchungen">): boolean => buchungen.some(istVermietung);

/** Liest „bereich“ einer Buchung. Fehler sammelt `l`. */
export function leseBereich(l: Leser, roh: Record<string, unknown>, firma: Pick<Firma, "rechtsform">): "vermietung" | null {
  if (!l.hat("bereich")) return null;
  const vorher = l.fehler.length;
  const bereich = l.auswahl("bereich", ["vermietung"]);
  if (l.fehler.length > vorher) return null;
  if (firma.rechtsform === "vermieter") l.melde("„bereich“ gibt es nur in der Datei eines Betriebs. Bei „vermieter“ gehört schon alles zur Vermietung. Bitte weglassen.");
  else if (!MIT_BEREICH.has(firma.rechtsform)) l.melde("„bereich“ gibt es nur bei „einzelunternehmen“ und „freiberufler“. Eine GbR, UG oder GmbH ist ein anderer Unternehmer als du. Deine private Wohnung gehört nicht in ihre Datei.");
  if (!ARTEN_DER_VERMIETUNG.has(roh["art"])) l.melde(roh["art"] === "umsatzsteuer"
    ? "Eine Zahlung der Umsatzsteuer gilt für alles zusammen. Trag statt „bereich“ den Teil der Vermietung unter „davonVermietung“ ein."
    : "„bereich“ gibt es nur bei „einnahme“, „uebernachtung“, „ausgabe“ und „anlage“. Alles andere zur Wohnung gehört in die Vermietungsdatei.");
  for (const feld of NUR_BETRIEB) if (l.hat(feld)) l.melde(`„${feld}“ gibt es nicht zusammen mit „bereich“: "vermietung". Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);
  if (roh["kategorie"] === "arbeitszimmer") l.melde("Ein Arbeitszimmer für die Vermietung wird nicht unterstützt. Bitte an eine Steuerberatung wenden.");
  return bereich;
}

/** Zahlungen der Umsatzsteuer brauchen den Teil der Vermietung, sonst stünde alles in der EÜR. */
export function pruefeBereich(buchhaltung: Buchhaltung, fehler: string[], hinweise: string[]): void {
  const { firma, buchungen, jahr } = buchhaltung;
  if (!hatVermietung(buchhaltung)) return;
  for (const b of buchungen) {
    if (b.art !== "umsatzsteuer" || b.davonVermietung != null) continue;
    fehler.push(`Buchung „${b.id}“: „davonVermietung“ fehlt. In der Datei stehen Betrieb und Vermietung, die Zahlung gilt für beides. Welcher Teil gehört zur Vermietung? „ustva“ und „ust-jahr“ nennen ihn. Betrifft sie nur den Betrieb, trag "0,00" ein, auch bei „sondervorauszahlung“.`);
  }
  hinweise.push("Betrieb und Vermietung sind für die Umsatzsteuer ein Unternehmen (§ 2 Abs. 1 UStG). In der EÜR zählt nur der Betrieb, den Überschuss der Wohnung rechnet „anlage-v“.");
  if (firma.umsatzsteuer === "kleinunternehmer") hinweise.push(`Die Grenzen für Kleinunternehmer gelten für Betrieb und Vermietung zusammen (§ 19 Abs. 1 und 2 UStG). ${firma.gesamtumsatzVorjahr === null ? "" : `Enthält „gesamtumsatzVorjahr“ auch die kurzen Vermietungen aus ${jahr - 1}? Bitte prüfen.`}`.trim());
  if (firma.umsatzsteuer === "ist" && firma.rechtsform === "freiberufler") hinweise.push("Gerechnet ist mit Ist-Versteuerung für Betrieb und Vermietung. Hat das Finanzamt sie nur für einen freien Beruf erlaubt, gilt sie für die Vermietung nicht (§ 20 Satz 1 Nr. 3 UStG). Das wird nicht unterstützt. Bitte die Genehmigung prüfen.");
}

/** Mehr Kennungen liest niemand. Dann hilft der Vergleich der Summen. */
const HOECHSTENS = 12;

/** Ohne „bereich“ zählt eine Buchung still zum Betrieb. Liste und Summen zeigen, ob eine fehlt. */
export function vermietungshinweis({ jahr, buchungen }: Pick<Buchhaltung, "jahr" | "buchungen">): string[] {
  const eigene = buchungen.filter(istVermietung);
  if (eigene.length === 0) return [];
  const bezahlt = (art: "einnahme" | "ausgabe" | "anlage"): Cent => summe(eigene.map((b) =>
    b.art === art && b.zahlungsdatum !== null && jahrVon(b.zahlungsdatum) === jahr ? (b.art === "einnahme" ? null : b.zahlbetrag) ?? b.netto + b.steuer : 0));
  const moebel = bezahlt("anlage");
  const ids = eigene.slice(0, HOECHSTENS).map((b) => b.id).join(", ") + (eigene.length > HOECHSTENS ? ` und ${eigene.length - HOECHSTENS} weitere` : "");
  return [`Zur Vermietung ${eigene.length === 1 ? "zählt 1 Buchung" : `zählen ${eigene.length} Buchungen`}: ${ids}. Fehlt eine, trag dort „bereich“: "vermietung" ein, sonst zählt sie zum Betrieb. ${jahr} bezahlt, mit Umsatzsteuer: Einnahmen ${alsText(bezahlt("einnahme"))}, Ausgaben ${alsText(bezahlt("ausgabe"))}${moebel === 0 ? "" : `, Möbel und andere Anschaffungen ${alsText(moebel)}`}. Vergleich das mit der Vermietungsdatei.`];
}

/** Die Buchhaltung ohne die Vermietung, für alles in der Einkommensteuer des Betriebs. Ein negativer Betrag heißt: Für den Betrieb allein fließt die Umsatzsteuer andersherum. */
export function nurBetrieb(buchhaltung: Buchhaltung): Buchhaltung {
  if (!buchhaltung.buchungen.some((b) => istVermietung(b) || (b.art === "umsatzsteuer" && b.davonVermietung))) return buchhaltung;
  const buchungen = buchhaltung.buchungen.filter((b) => !istVermietung(b)).flatMap((b): Buchung[] => {
    if (b.art !== "umsatzsteuer" || !b.davonVermietung) return [b];
    const betrag = b.betrag - b.davonVermietung;
    return betrag === 0 ? [] : [{ ...b, betrag, davonVermietung: null }];
  });
  return { ...buchhaltung, buchungen };
}

/** Umsatzsteuer eines Zeitraums, rechnerisch geteilt. Plus: zahlen, Minus: Erstattung. Der Betrieb trägt das Runden und die Sondervorauszahlung. */
export interface Bereichsteilung {
  vermietungCent: Cent;
  betriebCent: Cent;
  /** So als „davonVermietung“ eintragen. null: Es fließt kein Geld. */
  eintrag: string | null;
}

export const teile = (gesamt: Cent, vermietungCent: Cent): Bereichsteilung =>
  ({ vermietungCent, betriebCent: gesamt - vermietungCent, eintrag: gesamt === 0 ? null : alsEingabe(gesamt < 0 ? -vermietungCent : vermietungCent) });

export function teilungshinweis(t: Bereichsteilung, was: string): string {
  if (t.vermietungCent === 0 && t.betriebCent === 0) return `${was}: Es ist nichts zu teilen, weder für die Vermietung noch für den Betrieb.`;
  const wirkung = (c: Cent): string => (c < 0 ? `${alsText(-c)} Erstattung` : `${alsText(c)}`);
  return `${was}: Auf die Vermietung entfallen ${wirkung(t.vermietungCent)}, auf den Betrieb ${wirkung(t.betriebCent)}. ${t.eintrag === null
    ? "Es fließt kein Geld. Wie die Teile dann in EÜR und Anlage V zählen, ist nicht geklärt. Bitte beim Finanzamt nachfragen."
    : `Buchst du die Zahlung, trag dort „davonVermietung“: "${t.eintrag}" ein. Dieser Teil gehört in die Vermietungsdatei, nicht in die EÜR.`} Geteilt ist nach den Buchungen. Eine amtliche Regel dafür haben wir nicht gefunden.`;
}
