/** Gebühr für die verbindliche Auskunft (§ 89 Abs. 4 bis 6 AO, § 34 GKG). */
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";

const STUFEN = [1, 2, 3, 4, 5, 6] as const;
const HALBE_STUNDE = 30;

export interface Gebuehrenschritt { text: string; betragCent: Cent }

/** Gebühr aus dem Gegenstandswert. Ohne Schritte: Der Wert liegt unter der Grenze, es gibt keine Gebühr. */
export function wertgebuehr(gegenstandswert: Cent, wissen: Wissen): { gebuehrCent: Cent; schritte: Gebuehrenschritt[] } {
  if (gegenstandswert < wissen.wert("gebuehrAbWert")) return { gebuehrCent: 0, schritte: [] };
  const wert = Math.min(gegenstandswert, wissen.wert("hoechstwert"));
  let von = wissen.wert("sockelBis");
  const schritte: Gebuehrenschritt[] = [{ text: `Bis ${alsText(von)}`, betragCent: wissen.wert("sockelGebuehr") }];
  const stufe = (bis: Cent, schritt: Cent, je: Cent): void => {
    if (wert <= von) return;
    const ende = Math.min(wert, bis);
    const anzahl = Math.ceil((ende - von) / schritt);
    schritte.push({ text: `${alsText(von)} bis ${alsText(ende)}: ${anzahl} × ${alsText(je)}, je angefangene ${alsText(schritt)}`, betragCent: anzahl * je });
    von = bis;
  };
  for (const i of STUFEN) stufe(wissen.wert(`stufe${i}Bis`), wissen.wert(`stufe${i}Schritt`), wissen.wert(`stufe${i}Gebuehr`));
  stufe(Number.MAX_SAFE_INTEGER, wissen.wert("darueberSchritt"), wissen.wert("darueberGebuehr"));
  return { gebuehrCent: schritte.reduce((s, x) => s + x.betragCent, 0), schritte };
}

/** Gebühr nach Bearbeitungszeit, nur wenn sich kein Gegenstandswert bestimmen oder schätzen lässt. */
export function zeitgebuehr(minuten: number, wissen: Wissen): Cent {
  return minuten < wissen.wert("zeitgebuehrAbMinuten") ? 0 : Math.ceil(minuten / HALBE_STUNDE) * wissen.wert("zeitgebuehrJeHalbeStunde");
}
