import type { Anlage, Buchhaltung } from "../buchungen/format.ts";
import { type Tag, frueherer, jahrVon, monatVon, monatsende, spaeterer, tag, tageZwischen } from "../gemeinsam/datum.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import type { Betriebsfahrzeug, Firmenwagen } from "./format.ts";

/** Alles, was sich gekauft oder geleast im Betrieb befindet */
type Auto = Betriebsfahrzeug | Firmenwagen;

export const anlageVon = (b: Pick<Buchhaltung, "buchungen">, f: Pick<Auto, "id">): Anlage | null =>
  b.buchungen.find((x): x is Anlage => x.art === "anlage" && x.fahrzeug === f.id) ?? null;

export const betriebsfahrzeuge = (b: Pick<Buchhaltung, "fahrzeuge">): Betriebsfahrzeug[] =>
  (b.fahrzeuge ?? []).filter((f) => f.zuordnung === "betrieb");

export interface Einsatz {
  von: Tag;
  /** null: noch im Betrieb */
  bis: Tag | null;
}

/** Zeit, in der das Auto zum Betrieb gehört */
export function einsatz(b: Pick<Buchhaltung, "buchungen">, f: Pick<Auto, "id" | "leasing">): Einsatz | null {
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

export const stichtag = (w: Wissen, name: string): Tag => String(w.wert(name)).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
export const BATTERIE = "Dafür gilt ein Abzug für die Batterie vom Listenpreis (§ 6 Abs. 1 Nr. 4 Satz 2 EStG). Er wird nicht unterstützt.";

/** Auf wie viel des Listenpreises wird gerechnet? 1: ganz, 2: Hälfte, 4: Viertel. Ein Text ist der Grund für einen Abbruch. */
export function teiler(f: Pick<Auto, "antrieb" | "hybrid" | "listenpreis">, kauf: Tag, w: Wissen): number | string {
  if (f.antrieb === "verbrenner") return 1;
  const tagWert = (name: string): Tag => stichtag(w, name);
  if (kauf < tagWert("elektroAb")) return `Das Auto ist vor ${tagWert("elektroAb").slice(0, 4)} gekauft oder geleast. ${BATTERIE}`;
  if (kauf > tagWert("elektroBis")) return "Für diesen Kauftag ist keine Kürzung für Elektroautos belegt.";
  if (f.antrieb === "elektro") {
    const grenze = w.wert(kauf >= tagWert("grenze2025Ab") ? "grenzeAbJuli2025" : kauf >= tagWert("grenze2024Ab") ? "grenzeAb2024" : "grenzeBis2023");
    return w.wert(f.listenpreis <= grenze ? "viertelTeiler" : "halbTeiler");
  }
  const reichweite = w.wert(kauf >= tagWert("hybrid2025Ab") ? "hybridReichweite2025" : kauf >= tagWert("hybrid2022Ab") ? "hybridReichweite2022" : "hybridReichweite2019");
  if (f.hybrid && (f.hybrid.co2 <= w.wert("hybridCo2") || f.hybrid.reichweite >= reichweite)) return w.wert("halbTeiler");
  return kauf <= tagWert("batterieabzugBis") ? `Der Hybrid erreicht weder den CO2-Wert noch die Reichweite von ${reichweite} km. ${BATTERIE}` : 1;
}

/** Listenpreis nach der Kürzung, auf volle 100 € abgerundet */
export function grundwert(listenpreis: Cent, nenner: number, w: Wissen): Cent {
  const stufe = w.wert("listenpreisRundung");
  return Math.floor(listenpreis / (nenner * stufe)) * stufe;
}

const schluessel = (t: Tag): string => t.slice(0, 7);

/** Ein Auto, das nacheinander mit anderen zählt, mit seiner ganzen Zeit und nicht nur den Tagen in diesem Jahr. `bis` null: läuft weiter */
export interface Wagenzeit { id: string; von: Tag; bis: Tag | null }
export interface Autowechsel { monat: number; alt: Wagenzeit; neu: Wagenzeit; tageAlt: number; tageNeu: number }

/** Monate des Jahres, in denen ein Auto das andere ablöst. Ein Text ist der Grund für einen Abbruch. */
export function autowechsel(wagen: readonly Wagenzeit[], jahr: number): (Autowechsel | string)[] {
  return wagen.flatMap((alt): (Autowechsel | string)[] => {
    const ende = alt.bis;
    if (ende === null || jahrVon(ende) !== jahr) return [];
    const neue = wagen.filter((n) => n !== alt && n.von >= ende && schluessel(n.von) === schluessel(ende));
    const [neu] = neue;
    if (!neu) return [];
    const monat = monatVon(ende);
    if (neue.length > 1 || wagen.some((x) => x !== alt && x !== neu && x.bis !== null && x.bis <= neu.von && schluessel(x.bis) === schluessel(neu.von))) {
      return [`fahrzeuge: Im Monat ${monat} wechseln mehr als zwei Autos. Das wird nicht unterstützt.`];
    }
    return [{
      monat, alt, neu,
      tageAlt: tageZwischen(spaeterer(alt.von, `${schluessel(ende)}-01`), ende) + 1,
      tageNeu: tageZwischen(neu.von, frueherer(neu.bis ?? monatsende(neu.von), monatsende(neu.von))) + 1,
    }];
  });
}

/** Alle angefangenen Monate (1 bis 12) */
export const angefangeneMonate = (e: { von: Tag; bis: Tag } | null): number[] =>
  e ? Array.from({ length: monatVon(e.bis) - monatVon(e.von) + 1 }, (_, i) => monatVon(e.von) + i) : [];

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
  const pauschal: (Wagenzeit & { f: Betriebsfahrzeug })[] = [];
  for (const f of betriebsfahrzeuge(b)) {
    const e = einsatz(b, f);
    monate.set(f.id, angefangeneMonate(einsatzIm(e, b.jahr)));
    if (e && f.privatnutzung === "pauschal") pauschal.push({ id: f.id, f, ...e });
  }
  const auto = (id: string): Betriebsfahrzeug => pauschal.find((p) => p.id === id)?.f as Betriebsfahrzeug;
  for (const x of autowechsel(pauschal, b.jahr)) {
    if (typeof x === "string") {
      fehler.push(x);
      continue;
    }
    const { monat, tageAlt } = x;
    const [alt, neu] = [{ f: auto(x.alt.id) }, { f: auto(x.neu.id) }];
    const gleich = tageAlt === x.tageNeu;
    const altZaehlt = gleich ? grund(alt.f) >= grund(neu.f) : tageAlt > x.tageNeu;
    const ohne = altZaehlt ? neu.f.id : alt.f.id;
    monate.set(ohne, (monate.get(ohne) ?? []).filter((m) => m !== monat));
    hinweise.push(`Autowechsel im Monat ${monat}: Der Monat zählt nur für „${(altZaehlt ? alt : neu).f.id}“. ${gleich ? `Beide Autos waren ${tageAlt} Tage da. Welches dann zählt, ist amtlich nicht geregelt. Gerechnet ist mit dem höheren Listenpreis, nach einer Kürzung ${alsText(Math.max(grund(alt.f), grund(neu.f)))}.` : "Es war an mehr Tagen da."}`);
  }
  return { monate, fehler, hinweise };
}
