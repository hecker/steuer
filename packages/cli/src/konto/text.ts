/** Ein Sammler nennt viele Rechnungen. Mehr Text wird abgeschnitten, das meldet der Aufrufer. */
export const HOECHSTENS_ZWECK = 20_000;

/**
 * Text von Fremden: Steuerzeichen und unsichtbare Zeichen raus, damit er die Ausgabe nicht verändern oder verstecken kann.
 * Die Ausgabe setzt ihn in „“. Diese Zeichen darf er selbst nicht enthalten, sonst könnte er sein Zitat beenden.
 */
export function saeubere(text: string, hoechstens = HOECHSTENS_ZWECK): string {
  return text.slice(0, 4 * hoechstens).replace(/[„“”‟«»]/g, '"').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cs}]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, hoechstens);
}

export const zuLang = (quelle: string, anzahl: number): string[] => (anzahl === 0 ? [] : [`${quelle}: Bei ${anzahl} ${anzahl === 1 ? "Umsatz" : "Umsätzen"} ist der Verwendungszweck zu lang und wurde gekürzt. Nummern am Ende fehlen dann beim Abgleich.`]);
