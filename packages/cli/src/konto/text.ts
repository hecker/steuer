/** Text von Fremden: Steuerzeichen und unsichtbare Zeichen raus, damit er die Ausgabe nicht verändern oder verstecken kann. */
export function saeubere(text: string, hoechstens = 2_000): string {
  return text.slice(0, 4 * hoechstens).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cs}]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, hoechstens);
}
