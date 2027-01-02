import type { Anlage, Buchhaltung } from "../buchungen/format.ts";
import { type Tag, frueherer, monatVon, monatsende, spaeterer, tag, tageZwischen } from "../gemeinsam/datum.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import type { Betriebsfahrzeug } from "./format.ts";

export const anlageVon = (b: Pick<Buchhaltung, "buchungen">, f: Betriebsfahrzeug): Anlage | null =>
  b.buchungen.find((x): x is Anlage => x.art === "anlage" && x.fahrzeug === f.id) ?? null;

export const betriebsfahrzeuge = (b: Pick<Buchhaltung, "fahrzeuge">): Betriebsfahrzeug[] =>
  (b.fahrzeuge ?? []).filter((f) => f.zuordnung === "betrieb");

export interface Einsatz {
  von: Tag;
  /** null: noch im Betrieb */
  bis: Tag | null;
}

/** Zeit, in der das Auto zum Betrieb gehört */
export function einsatz(b: Pick<Buchhaltung, "buchungen">, f: Betriebsfahrzeug): Einsatz | null {
  if (f.leasing) return { von: f.leasing.beginn, bis: f.leasing.ende };
  const a = anlageVon(b, f);
  return a && { von: a.leistungsdatum, bis: a.abgang?.datum ?? null };
}

/** Der Teil der Zeit, der in das Jahr fällt */
export function einsatzIm(e: Einsatz | null, jahr: number): { von: Tag; bis: Tag } | null {
  if (!e) return null;
  const von = spaeterer(e.von, tag(jahr, 1, 1));
  const bis = frueherer(e.bis ?? tag(jahr, 12, 31), tag(jahr, 12, 31));
  return von <= bis ? { von, bis } : null;
}

/** Auf wie viel des Listenpreises wird gerechnet? 1: ganz, 2: Hälfte, 4: Viertel. Ein Text ist der Grund für einen Abbruch. */
export function teiler(f: Betriebsfahrzeug, kauf: Tag, w: Wissen): number | string {
  if (f.antrieb === "verbrenner") return 1;
  const tagWert = (name: string): Tag => String(w.wert(name)).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
  const batterie = "Dafür gilt ein Abzug für die Batterie vom Listenpreis (§ 6 Abs. 1 Nr. 4 Satz 2 EStG). Er wird nicht unterstützt.";
  if (kauf < tagWert("elektroAb")) return `Das Auto ist vor ${tagWert("elektroAb").slice(0, 4)} gekauft oder geleast. ${batterie}`;
  if (kauf > tagWert("elektroBis")) return "Für diesen Kauftag ist keine Kürzung für Elektroautos belegt.";
  if (f.antrieb === "elektro") {
    const grenze = w.wert(kauf >= tagWert("grenze2025Ab") ? "grenzeAbJuli2025" : kauf >= tagWert("grenze2024Ab") ? "grenzeAb2024" : "grenzeBis2023");
    return w.wert(f.listenpreis <= grenze ? "viertelTeiler" : "halbTeiler");
  }
  const reichweite = w.wert(kauf >= tagWert("hybrid2025Ab") ? "hybridReichweite2025" : kauf >= tagWert("hybrid2022Ab") ? "hybridReichweite2022" : "hybridReichweite2019");
  if (f.hybrid && (f.hybrid.co2 <= w.wert("hybridCo2") || f.hybrid.reichweite >= reichweite)) return w.wert("halbTeiler");
  return kauf <= tagWert("batterieabzugBis") ? `Der Hybrid erreicht weder den CO2-Wert noch die Reichweite von ${reichweite} km. ${batterie}` : 1;
}

/** Listenpreis nach der Kürzung, auf volle 100 € abgerundet */
export function grundwert(listenpreis: Cent, nenner: number, w: Wissen): Cent {
  const stufe = w.wert("listenpreisRundung");
  return Math.floor(listenpreis / (nenner * stufe)) * stufe;
}

const schluessel = (t: Tag): string => t.slice(0, 7);

export interface Monatswahl {
  /** Monate (1 bis 12), die für das Auto zählen */
  monate: ReadonlyMap<string, number[]>;
  fehler: string[];
  hinweise: string[];
}

/**
 * Jeder angefangene Monat zählt. Beim Wechsel des Autos zählt der Monat nur für das Auto, das an mehr Tagen da war
 * (BMF-Schreiben vom 18.11.2009, Rn. 9). Zwei Autos zur selben Zeit zählen beide (Rn. 12).
 */
export function zaehleMonate(b: Pick<Buchhaltung, "buchungen" | "fahrzeuge" | "jahr">): Monatswahl {
  const w = ladeWissen("fahrzeug", b.jahr);
  const grund = (f: Betriebsfahrzeug): Cent => {
    const t = teiler(f, einsatz(b, f)?.von ?? "", w);
    return grundwert(f.listenpreis, typeof t === "number" ? t : 1, w);
  };
  const [fehler, hinweise]: [string[], string[]] = [[], []];
  const monate = new Map<string, number[]>();
  const pauschal: { f: Betriebsfahrzeug; von: Tag; bis: Tag }[] = [];
  for (const f of betriebsfahrzeuge(b)) {
    const e = einsatzIm(einsatz(b, f), b.jahr);
    monate.set(f.id, e ? Array.from({ length: monatVon(e.bis) - monatVon(e.von) + 1 }, (_, i) => monatVon(e.von) + i) : []);
    if (e && f.privatnutzung === "pauschal") pauschal.push({ f, ...e });
  }
  const streiche = (f: Betriebsfahrzeug, monat: number): void => void monate.set(f.id, (monate.get(f.id) ?? []).filter((m) => m !== monat));
  for (const alt of pauschal) {
    const neue = pauschal.filter((n) => n !== alt && n.von >= alt.bis && schluessel(n.von) === schluessel(alt.bis));
    const [neu] = neue;
    if (!neu) continue;
    const monat = monatVon(alt.bis);
    if (neue.length > 1 || schluessel(neu.bis) === schluessel(neu.von) || pauschal.some((x) => x !== alt && x !== neu && x.bis <= neu.von && schluessel(x.bis) === schluessel(neu.von))) {
      fehler.push(`fahrzeuge: Im Monat ${monat} wechseln mehr als zwei Autos. Das wird nicht unterstützt.`);
      continue;
    }
    const tageAlt = tageZwischen(spaeterer(alt.von, `${schluessel(alt.bis)}-01`), alt.bis) + 1;
    const tageNeu = tageZwischen(neu.von, frueherer(neu.bis, monatsende(neu.von))) + 1;
    const gleich = tageAlt === tageNeu;
    const altZaehlt = gleich ? grund(alt.f) >= grund(neu.f) : tageAlt > tageNeu;
    streiche(altZaehlt ? neu.f : alt.f, monat);
    hinweise.push(`Autowechsel im Monat ${monat}: Der Monat zählt nur für „${(altZaehlt ? alt : neu).f.id}“. ${gleich ? `Beide Autos waren ${tageAlt} Tage da. Welches dann zählt, ist amtlich nicht geregelt. Gerechnet ist mit dem höheren Listenpreis, nach einer Kürzung ${alsText(Math.max(grund(alt.f), grund(neu.f)))}.` : "Es war an mehr Tagen da."}`);
  }
  return { monate, fehler, hinweise };
}
