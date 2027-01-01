import { type Tag, jahrVon, keinWerktag, monatsende, naechsterWerktag, plusMonate, plusTage, spaeterer, tag, tageZwischen } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import type { Wohnzeit } from "./format.ts";

export interface Wohndauer {
  /** Beginn der zwölf Jahre */
  ab: Tag;
  monate: number;
  /** Reste der einzelnen Zeiten, die keinen vollen Monat ergeben */
  tage: number;
  genug: boolean;
}

/** Überschneidungen zählen nur einmal (§ 6 Abs. 2 Satz 3 AStG). */
function vereint(zeiten: readonly Wohnzeit[]): Wohnzeit[] {
  const ergebnis: Wohnzeit[] = [];
  for (const z of [...zeiten].sort((a, b) => (a.von < b.von ? -1 : 1))) {
    const letzte = ergebnis.at(-1);
    if (letzte && z.von <= plusTage(letzte.bis, 1)) letzte.bis = spaeterer(letzte.bis, z.bis);
    else ergebnis.push({ ...z });
  }
  return ergebnis;
}

/** Zeit in Deutschland in den zwölf Jahren bis zum Umzug (BMF-Schreiben vom 15.12.2026, Tz. 6.2.1) */
export function wohndauer(zeiten: readonly Wohnzeit[], letzterTag: Tag, wissen: Wissen): Wohndauer {
  const ab = plusMonate(plusTage(letzterTag, 1), -12 * wissen.wert("zeitraumJahre"));
  const stuecke = vereint(zeiten).filter((z) => z.bis >= ab).map((z) => {
    const von = spaeterer(z.von, ab);
    const danach = plusTage(z.bis, 1);
    let monate = 0;
    while (plusMonate(von, monate + 1) <= danach) monate += 1;
    return { monate, tage: tageZwischen(plusMonate(von, monate), danach) };
  });
  const monate = stuecke.reduce((s, x) => s + x.monate, 0);
  const tage = stuecke.reduce((s, x) => s + x.tage, 0);
  const noetig = 12 * wissen.wert("mindestJahre");
  // Wie Resttage mehrerer Zeiten zu Monaten werden, ist nicht geregelt: mit 31 Tagen je Monat sicher genug, mit 28 sicher zu wenig.
  const genug = monate + Math.trunc(tage / 31) >= noetig;
  const zuWenig = monate + tage / 28 < noetig || monate + stuecke.filter((x) => x.tage > 0).length <= noetig && monate < noetig;
  if (!genug && !zuWenig) throw new SteuernFehler(`In den zwölf Jahren vor dem Umzug sind es ${monate} volle Monate und ${tage} einzelne Tage in Deutschland. Die Grenze liegt bei ${noetig} Monaten. Wie die einzelnen Tage zu Monaten werden, ist nicht geregelt. Es wird nichts berechnet. Bitte an eine Steuerberatung wenden.`);
  return { ab, monate, tage, genug };
}

export interface Rueckkehrfrist {
  bis: Tag;
  hoechstensBis: Tag;
  geplant: Tag | null;
  /** Liegen die Ausschüttungen seit dem Umzug zusammen über diesem Teil des Werts, bleibt die Steuer insoweit bestehen. */
  ausschuettungProzent: number;
  /** null: keine Rückkehr geplant */
  urteil: "rechtzeitig" | "nur-mit-verlaengerung" | "zu-spaet" | null;
}

export function rueckkehrfrist(letzterTag: Tag, geplant: Tag | null, wissen: Wissen): Rueckkehrfrist {
  const jahre = wissen.wert("rueckkehrJahre");
  const bis = plusMonate(letzterTag, 12 * jahre);
  const hoechstensBis = plusMonate(letzterTag, 12 * (jahre + wissen.wert("verlaengerungJahre")));
  return { bis, hoechstensBis, geplant, ausschuettungProzent: wissen.wert("ausschuettungProzent"), urteil: geplant === null ? null : geplant <= bis ? "rechtzeitig" : geplant <= hoechstensBis ? "nur-mit-verlaengerung" : "zu-spaet" };
}

export interface Rate {
  nummer: number;
  /** Tag aus dem Gesetz, bei der ersten Rate auf einen Werktag verschoben */
  faellig: Tag;
  /** So früh muss das Geld sicher da sein: bei einem festen Termin am Wochenende der letzte Werktag davor */
  sicherBis: Tag;
  /** Warum „faellig“ verschoben ist oder kein Werktag ist */
  keinWerktag: string | null;
  /** null, solange die Steuer nicht gerechnet ist */
  betragCent: Cent | null;
}

function letzterWerktag(t: Tag): Tag {
  let ergebnis = t;
  while (keinWerktag(ergebnis)) ergebnis = plusTage(ergebnis, -1);
  return ergebnis;
}

/** Sieben gleiche Raten: einen Monat nach dem Bescheid, dann jeweils am 31. Juli der Folgejahre (§ 6 Abs. 4 Satz 3 AStG). */
export function ratenplan(bescheid: Tag, steuerCent: Cent | null, wissen: Wissen): Rate[] {
  const anzahl = wissen.wert("raten");
  const ersterTag = plusMonate(bescheid, wissen.wert("ersteRateMonate"));
  const rate = steuerCent === null ? null : Math.trunc(steuerCent / anzahl);
  return Array.from({ length: anzahl }, (_, i) => {
    if (i === 0) {
      const faellig = naechsterWerktag(ersterTag);
      // Ohne mindestens ein Siebtel gibt es keine Raten, deshalb trägt die erste die übrigen Cent.
      return { nummer: 1, faellig, sicherBis: faellig, keinWerktag: keinWerktag(ersterTag), betragCent: rate === null || steuerCent === null ? null : steuerCent - rate * (anzahl - 1) };
    }
    const faellig = monatsende(tag(jahrVon(ersterTag) + i, wissen.wert("jahresterminMonat"), 1));
    return { nummer: i + 1, faellig, sicherBis: letzterWerktag(faellig), keinWerktag: keinWerktag(faellig), betragCent: rate };
  });
}
