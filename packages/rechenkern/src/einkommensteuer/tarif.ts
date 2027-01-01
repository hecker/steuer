import { tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, volleEuro } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { abgerundet, hundertstel } from "../holding/steuern.ts";

/** (a · y + b) · y + c mit y = Teil über `ab` in Zehntausend Euro, auf volle Euro abgerundet. Ganze Zahlen, damit nichts ungenau wird. */
function progression(euro: number, ab: number, a: number, b: number, c: number): number {
  const d = BigInt(euro - ab);
  // y² hat den Nenner 10^8, a ist in Hundertsteln: gemeinsamer Nenner 10^10.
  const zaehler = BigInt(hundertstel(a)) * d * d + BigInt(hundertstel(b)) * d * 10_000n + BigInt(hundertstel(c)) * 100_000_000n;
  return Number(zaehler / 10_000_000_000n);
}

const gerade = (euro: number, satz: number, abzug: number): number => Number((BigInt(euro) * BigInt(hundertstel(satz)) / 100n - BigInt(hundertstel(abzug))) / 100n);

const euroWert = (w: Wissen, name: string): number => w.wert(name) / 100;

/** Jahr, dessen Tarif und Soli-Freigrenze gelten. Für 2027 nennt das Gesetz keinen neuen Tarif, der von 2026 gilt weiter. */
export function tarifjahr(jahr: number): number {
  return unterstuetzteJahre("einkommensteuer").includes(jahr) ? jahr : ladeWissen("steuertarif", jahr).wert("tarifjahr");
}

/** Hinweis und Quellen, wenn der Tarif eines früheren Jahres weiter gilt. Text und Stand eines Gesetzentwurfs stehen im Wissen. */
export function weitergeltenderTarif(jahr: number): { hinweise: string[]; quellen: Quelle[] } {
  if (!unterstuetzteJahre("steuertarif").includes(jahr)) return { hinweise: [], quellen: [] };
  const { werte, quellen } = ladeWissen("steuertarif", jahr).datei;
  const stand = werte["tarifjahr"]?.geprueft;
  const entwurf = werte["entwurf"];
  return {
    hinweise: [`Gerechnet nach geltendem Recht${stand ? `, Stand ${tagAlsText(stand)}` : ""}: Der Steuertarif von ${tarifjahr(jahr)} gilt auch für ${jahr}.${entwurf ? ` ${entwurf.text}` : ""}`],
    quellen: Object.values(quellen),
  };
}

/** Ergänzt die Quellen zum weitergeltenden Tarif, ohne eine doppelt zu nennen */
export function mitTarifquellen<Q extends Pick<Quelle, "titel" | "url">>(quellen: readonly Q[], jahr: number): (Q | Quelle)[] {
  return [...quellen, ...weitergeltenderTarif(jahr).quellen.filter((q) => !quellen.some((x) => x.url === q.url))];
}

/** Grundtarif nach § 32a Abs. 1 EStG, bei Zusammenveranlagung das Splitting nach Abs. 5. Ergebnis in Cent */
export function tariflicheEinkommensteuer(zuVersteuern: Cent, jahr: number, splitting = false): Cent {
  if (!Number.isSafeInteger(zuVersteuern) || zuVersteuern < 0) throw new SteuernFehler("Interner Fehler: Der Tarif gilt nur für ganze Beträge ab 0.");
  if (splitting) return 2 * tariflicheEinkommensteuer(Math.trunc(volleEuro(zuVersteuern) / 2), jahr);
  const w = ladeWissen("einkommensteuer", jahr);
  const x = volleEuro(zuVersteuern) / 100;
  const [grund, zone2, zone3, zone4] = ["grundfreibetrag", "zone2Bis", "zone3Bis", "zone4Bis"].map((n) => euroWert(w, n)) as [number, number, number, number];
  const euro = x <= grund ? 0
    : x <= zone2 ? progression(x, grund, w.wert("zone2Quadrat"), w.wert("zone2Linear"), 0)
    : x <= zone3 ? progression(x, zone2, w.wert("zone3Quadrat"), w.wert("zone3Linear"), w.wert("zone3Sockel"))
    : x <= zone4 ? gerade(x, w.wert("zone4Satz"), w.wert("zone4Abzug"))
    : gerade(x, w.wert("zone5Satz"), w.wert("zone5Abzug"));
  return euro * 100;
}

/**
 * Lohnersatz wie Elterngeld ist steuerfrei, erhöht aber den Steuersatz (§ 32b EStG).
 * Der Satz wird auf vier Nachkommastellen abgeschnitten, wie im Beispiel in H 32b des amtlichen Handbuchs.
 */
export function steuerMitProgression(zuVersteuern: Cent, lohnersatz: Cent, jahr: number, splitting = false): { steuerCent: Cent; satz: string | null } {
  const satzEinkommen = volleEuro(zuVersteuern + lohnersatz);
  if (lohnersatz === 0 || satzEinkommen === 0) return { steuerCent: tariflicheEinkommensteuer(zuVersteuern, jahr, splitting), satz: null };
  const satz = BigInt(tariflicheEinkommensteuer(satzEinkommen, jahr, splitting)) * 1_000_000n / BigInt(satzEinkommen);
  const euro = BigInt(volleEuro(zuVersteuern) / 100) * satz / 1_000_000n;
  return { steuerCent: Number(euro) * 100, satz: `${satz / 10_000n},${String(satz % 10_000n).padStart(4, "0")}` };
}

/** Soli auf die festgesetzte Einkommensteuer (§§ 3 und 4 SolzG 1995). Bruchteile eines Cents fallen weg. */
export function solidaritaetszuschlag(einkommensteuer: Cent, jahr: number, splitting = false): Cent {
  const w = ladeWissen("einkommensteuer", jahr);
  const darueber = einkommensteuer - w.wert(splitting ? "soliFreigrenzeSplitting" : "soliFreigrenze");
  return darueber <= 0 ? 0 : Math.min(abgerundet(einkommensteuer, w.wert("soliSatz"), 1), abgerundet(darueber, w.wert("soliMilderung"), 1));
}
