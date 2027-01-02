import { SteuernFehler } from "./fehler.ts";

export interface Kippbereich {
  von: number;
  bis: number;
  /** So genau wird die Grenze gesucht */
  schritt: number;
  /** In diesem Abstand wird zuerst gesucht, ein Vielfaches von `schritt`. Liegt ein Weg nur auf einem kürzeren Stück vorn, zählt das nicht. */
  abstand: number;
}

export interface Kippabschnitt<K extends string> {
  /** Ab hier liegt `vorn` vorn, bis zum nächsten Abschnitt */
  ab: number;
  vorn: K;
}

/**
 * Welcher Weg liegt bei welchem Wert vorn, und wo wechselt es? `vorn` rechnet für einen Wert alles neu.
 * Durch das Abrunden der Steuern springt das Ergebnis nah an der Grenze manchmal hin und her. Gemeldet wird dann der letzte Wechsel, und ein Stück, das kürzer als `abstand` ist und von demselben Weg umgeben, fällt weg.
 */
export function kippabschnitte<K extends string>({ von, bis, schritt, abstand }: Kippbereich, vorn: (wert: number) => K): Kippabschnitt<K>[] {
  if (![von, bis, schritt, abstand].every(Number.isSafeInteger) || schritt <= 0 || abstand <= 0 || abstand % schritt !== 0 || bis <= von || (bis - von) % schritt !== 0) throw new SteuernFehler("Interner Fehler: Der Bereich für die Kippgrenze passt nicht.");
  const abschnitte: Kippabschnitt<K>[] = [{ ab: von, vorn: vorn(von) }];
  for (let links = von; links < bis; links += abstand) {
    const rechts = Math.min(links + abstand, bis);
    const ziel = vorn(rechts);
    const start = abschnitte.at(-1)!.vorn;
    if (ziel === start) continue;
    const werte: Kippabschnitt<K>[] = [];
    for (let x = links + schritt; x < rechts; x += schritt) werte.push({ ab: x, vorn: vorn(x) });
    werte.push({ ab: rechts, vorn: ziel });
    // Von jedem Weg zählt, ab wann er nicht mehr vom vorigen verdrängt wird.
    let bisher = start;
    for (let i = 0; i < werte.length && bisher !== ziel;) {
      const letzter = werte.findLastIndex((w, k) => k >= i && w.vorn === bisher);
      const naechster = werte[Math.max(letzter + 1, i)]!;
      abschnitte.push(naechster);
      bisher = naechster.vorn;
      i = werte.indexOf(naechster) + 1;
    }
  }
  return glaette(abschnitte, abstand);
}

function glaette<K extends string>(abschnitte: readonly Kippabschnitt<K>[], abstand: number): Kippabschnitt<K>[] {
  const ruhig: Kippabschnitt<K>[] = [];
  for (const a of abschnitte) {
    const [vorher, kurz] = ruhig.slice(-2);
    if (vorher && kurz && vorher.vorn === a.vorn && a.ab - kurz.ab < abstand) ruhig.pop();
    else ruhig.push(a);
  }
  return ruhig;
}
