import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { type Quelle, ladeWissen } from "../gemeinsam/wissen.ts";
import type { HoldingLeser } from "../holding/lesen.ts";
import type { Schenkungsdatei, Verhaeltnis } from "./format.ts";
import { versorgungsfreibetrag } from "./tarif.ts";

const THEMA = "schenkung-adoption";

/** Eine Adoption auf dem Weg zwischen Schenker oder Verstorbenem und Empfänger */
export interface Adoption {
  /** Wer adoptiert wurde. `dazwischen`: jemand, über den beide verwandt sind */
  wer: "empfaenger" | "geber" | "dazwischen";
  /** `erwachsen-stark`: Das Gericht hat die Wirkungen wie bei einem Kind bestimmt (§ 1772 BGB) */
  wirkung: "kind" | "erwachsen" | "erwachsen-stark";
  /** Die Familie, über die Geber und Empfänger verwandt sind: die, in die adoptiert wurde, oder die bisherige */
  familie: "neue" | "bisherige";
}

/** Steuerklassen I und II Nr. 1 bis 3. Sie gelten weiter, auch wenn die Verwandtschaft durch die Adoption erloschen ist (§ 15 Abs. 1a ErbStG). */
const BLEIBT: readonly Verhaeltnis[] = ["kind", "enkel", "enkel-elternteil-verstorben", "urenkel", "eltern-grosseltern", "geschwister", "nichte-neffe"];
/** Darunter fallen auch Stiefkinder. Sie sind nur verschwägert, § 15 Abs. 1a ErbStG spricht aber von Verwandtschaft. */
const AUCH_STIEFKIND: readonly Verhaeltnis[] = ["kind", "enkel", "enkel-elternteil-verstorben", "urenkel", "nichte-neffe"];
/** Was nach der Adoption eines Erwachsenen zum Adoptierenden selbst besteht (§ 1770 Abs. 1 BGB, BT-Drs. 7/3061 S. 54) */
const ZUM_ADOPTIERENDEN: Readonly<Record<Adoption["wer"], readonly Verhaeltnis[]>> = {
  empfaenger: ["kind"],
  geber: ["eltern-grosseltern"],
  dazwischen: ["enkel", "enkel-elternteil-verstorben", "urenkel", "eltern-grosseltern"],
};

/** Fragt, wo es darauf ankommt, und bricht ab, wenn das Verhältnis nur über ein Stiefkind besteht. */
function pruefeStiefkind(l: HoldingLeser, v: Verhaeltnis, grund: string): void {
  if ((AUCH_STIEFKIND.includes(v) || l.hat("nurStiefkind")) && l.antwort("nurStiefkind")) l.melde(`${grund} Ob das Verhältnis für die Steuer trotzdem zählt, ist für uns nicht amtlich belegt. Mit „sonstige“ rechnet das Programm eine Obergrenze.`);
}

export function leseAdoption(l: HoldingLeser, d: Pick<Schenkungsdatei, "am" | "verhaeltnis">): Adoption {
  const erstesJahr = ladeWissen(THEMA, jahrVon(d.am)).wert("erstesJahr");
  const a: Adoption = {
    wer: l.auswahl("wer", ["empfaenger", "geber", "dazwischen"]),
    wirkung: l.auswahl("wirkung", ["kind", "erwachsen", "erwachsen-stark"]),
    familie: l.auswahl("familie", ["neue", "bisherige"]),
  };
  const am: Tag = l.tag("am");
  if (jahrVon(am) < erstesJahr) l.melde(`Die Adoption ist von vor ${erstesJahr}. Dafür gelten Übergangsregeln (Art. 12 Adoptionsgesetz). Das wird nicht unterstützt.`);
  if (am > d.am) l.melde(`Die Adoption wirkt erst ab dem ${tagAlsText(am)}, dem Tag der Zustellung (§ 197 Abs. 2 FamFG). Am ${tagAlsText(d.am)} galt sie noch nicht. Lass den Abschnitt weg und trag das Verhältnis ohne Adoption ein.`);
  l.nur("deutschesGericht", true, "Bei einer Adoption durch ein Gericht oder eine Behörde im Ausland oder in der DDR ist erst zu klären, wie sie hier wirkt. Das wird nicht unterstützt.");
  l.nur("aufgehoben", false, "Die Adoption wurde aufgehoben. Dann zählt sie für die Steuerklasse nicht mehr (BFH, II R 46/08). Was mit der bisherigen Familie gilt, entscheidet das Programm nicht.");
  l.nur("weitereAdoption", false, "Mehrere Adoptionen auf dem Weg zwischen beiden werden nicht unterstützt.");

  const v = d.verhaeltnis;
  if (v === "ehepartner" || v === "frueherer-ehepartner") l.melde("Unter Ehepartnern und geschiedenen Ehepartnern ändert eine Adoption nichts. Lass den Abschnitt weg.");
  else if (a.familie === "bisherige") {
    if (a.wirkung !== "erwachsen" && v !== "sonstige" && !BLEIBT.includes(v)) l.melde("Die Verwandtschaft mit der bisherigen Familie erlischt meist (§ 1755 BGB). Für Stief- und Schwiegereltern und Schwiegerkinder hilft § 15 Abs. 1a ErbStG nicht, dann gilt „sonstige“. Bei einer Adoption durch Verwandte oder den Ehepartner eines Elternteils kann die Verwandtschaft fortbestehen (§§ 1755 Abs. 2, 1756 BGB). Das entscheidet das Programm nicht.");
    else if (a.wirkung !== "erwachsen" && v !== "sonstige") pruefeStiefkind(l, v, "Ein Stiefkind ist nur verschwägert, nicht verwandt. § 15 Abs. 1a ErbStG nennt aber nur erloschene Verwandtschaft.");
  } else if (a.wirkung === "erwachsen" && v !== "sonstige") {
    const direkt = l.antwort("mitAdoptierendem");
    if (!direkt && (v === "kind" || v === "stiefelternteil")) l.melde("Der Ehepartner des Adoptierenden wird mit einem adoptierten Erwachsenen nicht verschwägert (§ 1770 Abs. 1 BGB). Ob der Erwachsene für die Steuer trotzdem Stiefkind ist, ist für uns nicht amtlich belegt. Mit „sonstige“ rechnet das Programm eine Obergrenze.");
    else if (!direkt || !ZUM_ADOPTIERENDEN[a.wer].includes(v)) l.melde("Die Adoption eines Erwachsenen wirkt nur zwischen dem Adoptierenden, dem Adoptierten und dessen Kindern und Enkeln, nicht für andere Verwandte und Ehepartner (§ 1770 Abs. 1 BGB). Über die neue Familie gilt hier „sonstige“. Seid ihr auch über die bisherige Familie verwandt, trag „familie“ „bisherige“ und dieses Verhältnis ein.");
    else if (a.wer !== "dazwischen") {
      if (l.hat("nurStiefkind") && l.antwort("nurStiefkind")) l.melde("„nurStiefkind“ passt nicht: Zwischen dem Adoptierenden und dem Adoptierten besteht das Verhältnis durch die Adoption selbst. Trag false ein oder lass das Feld weg.");
    } else pruefeStiefkind(l, v, "Ein Stiefkind des adoptierten Erwachsenen wird mit dem Adoptierenden nicht verschwägert (§ 1770 Abs. 1 BGB).");
  }
  for (const feld of ["mitAdoptierendem", "nurStiefkind"]) if (l.hat(feld)) l.roh(feld);
  l.unbekannteFelder();
  return a;
}

/** Ein Satz, warum das eingetragene Verhältnis gilt */
export function adoptionshinweise(d: Schenkungsdatei): string[] {
  const a = d.adoption;
  if (!a) return [];
  const grund = a.familie === "neue"
    ? a.wirkung !== "erwachsen" ? "Der Adoptierte gehört mit allen Folgen zur neuen Familie, wie ein leibliches Kind (§ 1754 BGB)."
      : d.verhaeltnis === "sonstige" ? "Die Adoption eines Erwachsenen verbindet ihn nicht mit den Verwandten des Adoptierenden (§ 1770 Abs. 1 BGB)."
      : "Die Adoption eines Erwachsenen wirkt zwischen dem Adoptierenden, dem Adoptierten und dessen Nachkommen (§§ 1754, 1770 BGB, BT-Drs. 7/3061 S. 54)."
    : a.wirkung === "erwachsen" ? "Die Adoption eines Erwachsenen ändert an der bisherigen Verwandtschaft nichts (§ 1770 Abs. 2 BGB)."
      : d.verhaeltnis === "sonstige" ? "Mit „sonstige“ gilt die ungünstigste Steuerklasse. Besteht die Verwandtschaft trotz Adoption fort (§§ 1755 Abs. 2, 1756 BGB), kann die Steuer niedriger sein."
      : "Die Verwandtschaft kann durch die Adoption erloschen sein. Steuerklasse und Freibetrag bleiben trotzdem (§ 15 Abs. 1a ErbStG).";
  return [
    `Adoption: ${grund} Leg den Beschluss des Gerichts bei.`,
    ...(d.art === "erbfall" && d.verhaeltnis === "kind" && a.familie === "bisherige" && a.wirkung !== "erwachsen" && (d.immobilien.some((i) => i.familienheim) || versorgungsfreibetrag(d, ladeWissen("schenkung", jahrVon(d.am))) > 0) ? ["Gerechnet ist, dass auch der Versorgungsfreibetrag und das steuerfreie Familienheim für Kinder gelten, obwohl die Verwandtschaft erloschen ist. Beide knüpfen an die Steuerklasse an (§ 13 Abs. 1 Nr. 4c, § 17 Abs. 2 ErbStG). Ausdrücklich bestätigt ist das für uns nicht. Frag vorher das Finanzamt."] : []),
    ...(d.immobilien.length > 0 && a.familie === "bisherige" && a.wirkung !== "erwachsen" ? ["Ob erloschene Verwandtschaft auch bei der Grunderwerbsteuer noch zählt, ist hier nicht geprüft."] : []),
  ];
}

export const adoptionsquellen = (d: Schenkungsdatei): Quelle[] => (d.adoption ? Object.values(ladeWissen(THEMA, jahrVon(d.am)).datei.quellen) : []);
