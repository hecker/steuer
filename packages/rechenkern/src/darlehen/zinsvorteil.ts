import { type Tag, jahrVon, plusMonate, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, anteil } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import { prozentText } from "../holding/abschluss.ts";
import { EIN_PROZENT, type Prozent } from "../holding/format.ts";
import type { Darlehensdatei } from "./format.ts";
import type { Tilgungsplan } from "./plan.ts";

/** Längste Laufzeit mit einem Faktor im Wissen */
const MAX_JAHRE = 30;

export interface Zinsvorteilsvariante {
  /** Zins, mit dem verglichen wird */
  vergleich: string;
  grund: string;
  jahresvorteilCent: Cent;
  wertCent: Cent;
}

/** Was der Geldnehmer durch fehlende oder niedrige Zinsen spart. Das kann eine Schenkung sein. */
export interface Zinsvorteil {
  /** Die Schenkung gilt mit der Auszahlung als ausgeführt */
  am: Tag;
  text: string;
  faktor: number | null;
  /** false: Der Wert ist eine Obergrenze */
  genau: boolean;
  varianten: Zinsvorteilsvariante[];
}

/** Volle Jahre von `von` bis `bis`, angefangene aufgerundet */
function jahre(von: Tag, bis: Tag): { jahre: number; voll: boolean } {
  let n = jahrVon(bis) - jahrVon(von);
  if (plusMonate(von, 12 * n) < bis) n++;
  return { jahre: n, voll: plusMonate(von, 12 * n) === bis };
}

type Vorteilsangaben = Pick<Darlehensdatei, "zinssatz" | "vergleichszins" | "auszahlungen" | "rueckzahlung">;

export function berechneZinsvorteil(d: Vorteilsangaben, plan: Tilgungsplan, wissen: Wissen): Zinsvorteil | null {
  const gesetz = wissen.wert("zinsGeldsumme") * EIN_PROZENT;
  const v = d.vergleichszins;
  const saetze: { satz: Prozent; grund: string }[] = [];
  if (d.zinssatz < gesetz) saetze.push({ satz: gesetz, grund: "gesetzlicher Wert, wenn kein niedrigerer üblicher Zins feststeht (§ 15 Abs. 1 BewG)" });
  if (v && d.zinssatz < v.satz && v.satz !== gesetz) saetze.push({ satz: v.satz, grund: v.satz < gesetz ? "dein Vergleichszins, wenn das Finanzamt ihn anerkennt" : "dein Vergleichszins. Offen, ob das Finanzamt über den gesetzlichen Wert hinausgeht" });
  if (saetze.length === 0) return null;

  const [erste, weitere] = d.auszahlungen;
  const { art, ende } = d.rueckzahlung;
  const am = erste!.datum;
  const allgemein = `Zahlt jemand keine oder zu niedrige Zinsen, kann der Vorteil eine Schenkung sein (BFH, Urteil vom 31.07.2024, II R 20/22). Ob es so ist, entscheidet das Finanzamt.${v && v.satz <= d.zinssatz ? " Dein Vergleichszins ist nicht höher als der vereinbarte. Erkennt das Finanzamt ihn an, gibt es keinen Vorteil." : ""}`;
  const offen = (grund: string): Zinsvorteil => ({ am, text: `${allgemein} Die Höhe ist offen: ${grund}`, faktor: null, genau: false, varianten: [] });
  if (weitere) return offen("Es gibt mehrere Auszahlungen. Ob dann jede eine eigene Schenkung ist, haben wir amtlich nicht gefunden. Bitte beraten lassen.");

  let faktor: number;
  let genau = true;
  let dauer: string;
  if (ende === null && art === "endfaellig") {
    faktor = wissen.wert("vielfachesUnbestimmt");
    dauer = "Die Laufzeit ist unbestimmt (§ 13 Abs. 2 BewG).";
  } else {
    const schluss = plan.zeilen.at(-1)!.faellig;
    const zeit = jahre(am, schluss);
    if (zeit.jahre > MAX_JAHRE) return offen(`Das Darlehen läuft länger als ${MAX_JAHRE} Jahre.`);
    faktor = wissen.wert(`vielfaches${zeit.jahre}`);
    genau = zeit.voll && art === "endfaellig";
    dauer = `Gerechnet ist bis zum ${tagAlsText(schluss)}, das sind ${zeit.voll ? "" : "aufgerundet "}${zeit.jahre} ${zeit.jahre === 1 ? "Jahr" : "Jahre"} (§ 13 Abs. 1 BewG).${genau ? "" : " Der Wert ist eine Obergrenze: Laufende Tilgung und angefangene Jahre mindern ihn. Wie genau, ist uns nicht amtlich belegt."}`;
  }
  return {
    am, faktor, genau, text: `${allgemein} ${dauer}`,
    varianten: saetze.map(({ satz, grund }) => {
      const jahresvorteilCent = anteil(erste!.betrag, satz - d.zinssatz, 100 * EIN_PROZENT);
      return { vergleich: prozentText(satz), grund, jahresvorteilCent, wertCent: anteil(jahresvorteilCent, Math.round(faktor * 1000), 1000) };
    }),
  };
}
