/** Beiträge für ein festes Monatsgehalt über dem Übergangsbereich, gesetzlich krankenversichert. Keine Lohnabrechnung. */
import { type Cent, anteil, summe } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT } from "../holding/format.ts";
import { hundertstel } from "../holding/steuern.ts";
import type { Versicherungsangaben } from "./format.ts";

interface Teile { person: Cent; firma: Cent }
export interface Monatsbeitraege {
  kranken: Teile;
  pflege: Teile;
  rente: Teile;
  arbeitslos: Teile;
  personCent: Cent;
  firmaCent: Cent;
}

/** Jeder Anteil wird für sich gerundet (§ 2 Abs. 1 BVV). */
export function monatsbeitraege(gehalt: Cent, v: Versicherungsangaben, w: Wissen): Monatsbeitraege {
  const bisKranken = Math.min(gehalt, w.wert("grenzeKrankenversicherung"));
  const bisRente = Math.min(gehalt, w.wert("grenzeRentenversicherung"));
  const halb = (cent: Cent, satz: number): Cent => anteil(cent, hundertstel(satz), 20_000);
  const gleich = (cent: Cent): Teile => ({ person: cent, firma: cent });

  const allein = v.sachsen ? w.wert("pflegeSachsenAllein") : 0;
  const pflegeHalb = halb(bisKranken, w.wert("pflegeversicherung") - allein);
  const abschlaege = Math.min(Math.max(v.kinderUnter25 - 1, 0), w.wert("pflegeAbschlagKinder"));
  // Zuschlag und Abschlag treffen nur die Person. Ohne Sachsen kann dieser Teil unter null liegen.
  const pflegeAllein = anteil(bisKranken, hundertstel(allein) + (v.kinderlosZuschlag ? hundertstel(w.wert("pflegeKinderlos")) : 0) - abschlaege * hundertstel(w.wert("pflegeAbschlag")), 10_000);
  const b = {
    kranken: gleich(halb(bisKranken, w.wert("krankenversicherung")) + anteil(bisKranken, v.zusatzbeitrag, 200 * EIN_PROZENT)),
    pflege: { person: pflegeHalb + pflegeAllein, firma: pflegeHalb },
    rente: gleich(halb(bisRente, w.wert("rentenversicherung"))),
    arbeitslos: gleich(halb(bisRente, w.wert("arbeitslosenversicherung"))),
  };
  const teile = Object.values(b);
  return { ...b, personCent: summe(teile.map((t) => t.person)), firmaCent: summe(teile.map((t) => t.firma)) };
}
