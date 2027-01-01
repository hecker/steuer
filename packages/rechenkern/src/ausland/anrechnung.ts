import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, summe, volleEuro } from "../gemeinsam/geld.ts";
import type { EstEintragung } from "../einkommensteuer/eintragungen.ts";
import { auf, einkunft } from "../einkommensteuer/runden.ts";
import { type Formularzeile, type Staatenregel, ladeWissen } from "../gemeinsam/wissen.ts";
import type { Auslandseinkunft } from "./format.ts";
import { regelFuer, steuerfolge, type Steuerfolge } from "./staaten.ts";

/** Ein Eintrag der Auslandsdatei mit dem Ergebnis aus der Vermietungsdatei oder dem Teil des Gewinns */
export interface Auslandsposten extends Auslandseinkunft {
  folge: Steuerfolge;
  /** Nach deutschem Recht, eine abgezogene ausländische Steuer ist schon weg */
  einkuenfteCent: Cent;
}

/** Alles einer Person aus einem Staat */
export interface Auslandsstaat {
  staat: string;
  folge: Exclude<Steuerfolge, "ohneWirkung">;
  quellen: string[];
  arten: Auslandseinkunft["art"][];
  /** In vollen Euro */
  einkuenfteCent: Cent;
  /** Anzurechnen, in vollen Euro */
  anrechenbarCent: Cent;
  /** Schon bei den Einkünften abgezogen, in vollen Euro */
  abgezogenCent: Cent;
  grundlage: string;
}

/** Höchstbetrag und Anrechnung je Staat, bei Paaren für beide zusammen */
export interface Anrechnung {
  staat: string;
  einkuenfteCent: Cent;
  steuerCent: Cent;
  hoechstensCent: Cent;
  angerechnetCent: Cent;
}

export function posten(e: Auslandseinkunft, ueberschussCent: Cent | null, jahr: number): Auslandsposten {
  const regel = regelFuer(e.staat, jahr);
  if (regel === null) throw new SteuernFehler("Interner Fehler: Der Staat steht nicht im Wissen.");
  const einkuenfte = ueberschussCent ?? e.gewinnCent;
  return { ...e, folge: steuerfolge(regel), einkuenfteCent: einkuenfte - (e.behandlung === "abzug" ? e.steuerCent : 0) };
}

/** Fasst je Staat zusammen und bricht bei Verlusten aus Vermietung außerhalb der EU ab (§ 2a Abs. 1 Satz 1 Nr. 6 Buchst. a EStG). */
export function jeStaat(name: string, alle: readonly Auslandsposten[], jahr: number, fehler: string[]): Auslandsstaat[] {
  const ergebnis: Auslandsstaat[] = [];
  for (const staat of new Set(alle.map((p) => p.staat))) {
    const regel = regelFuer(staat, jahr) as Staatenregel;
    const hier = alle.filter((p) => p.staat === staat);
    const miete = summe(hier.filter((p) => p.art === "vermietung").map((p) => p.einkuenfteCent));
    if (!regel.eu && miete < 0) {
      fehler.push(`${name}: Die Vermietung in „${staat}“ ergibt einen Verlust. Verluste aus Staaten außerhalb der EU zählen nur gegen Mieten aus demselben Staat (§ 2a EStG). Das Finanzamt stellt sie für spätere Jahre fest. Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);
    }
    // Was der andere Staat nicht besteuert, zählt nicht für den Höchstbetrag (§ 34c Abs. 1 Satz 3 EStG) und steht nicht in der Anlage AUS.
    const zaehlt = hier.filter((p) => p.besteuert && p.folge !== "ohneWirkung");
    const [erster] = zaehlt;
    if (!erster || erster.folge === "ohneWirkung") continue;
    const steuer = (b: string): Cent => auf(summe(zaehlt.filter((p) => p.behandlung === b).map((p) => p.steuerCent)));
    ergebnis.push({
      staat, folge: erster.folge, quellen: zaehlt.map((p) => p.text), arten: [...new Set(zaehlt.map((p) => p.art))],
      einkuenfteCent: einkunft(summe(zaehlt.map((p) => p.einkuenfteCent))), anrechenbarCent: steuer("anrechnung"), abgezogenCent: steuer("abzug"), grundlage: regel.stelle,
    });
  }
  return ergebnis;
}

/**
 * § 34c Abs. 1 EStG: Je Staat höchstens der durchschnittliche Steuersatz auf diese Einkünfte.
 * Auf volle Euro aufgerundet wie im Beispiel in H 34c Abs. 3 des amtlichen Handbuchs. Bei Paaren zählen Einkünfte und Steuern aus einem Staat zusammen (R 34c Abs. 3 EStR).
 */
export function rechneAn(staaten: readonly Auslandsstaat[], tariflich: Cent, zuVersteuern: Cent): Anrechnung[] {
  let rest = tariflich;
  const mitAnrechnung = staaten.filter((s) => s.anrechenbarCent > 0);
  return [...new Set(mitAnrechnung.map((s) => s.staat))].map((staat) => {
    const steuerCent = summe(mitAnrechnung.filter((s) => s.staat === staat).map((s) => s.anrechenbarCent));
    const einkuenfteCent = summe(staaten.filter((s) => s.staat === staat && s.folge === "steuerpflichtig").map((s) => s.einkuenfteCent));
    const nenner = BigInt(zuVersteuern) * 100n;
    const hoechstensCent = zuVersteuern <= 0 || einkuenfteCent <= 0 ? 0 : Math.min(tariflich, Number((BigInt(tariflich) * BigInt(einkuenfteCent) + nenner - 1n) / nenner) * 100);
    const angerechnetCent = Math.min(steuerCent, hoechstensCent, rest);
    rest -= angerechnetCent;
    return { staat, einkuenfteCent, steuerCent, hoechstensCent, angerechnetCent };
  });
}

const HERKUNFT: Record<Auslandseinkunft["art"], string> = { vermietung: "Anlage V", freiberuflich: "Anlage S" };

/** Zeilen der Anlage AUS. Jede Person hat ihre eigene, mehr Staaten brauchen eine weitere. */
export function auslandEintragungen(personen: readonly { name: string; ausland: readonly Auslandsstaat[] }[], jahr: number): EstEintragung[] {
  const { datei } = ladeWissen("ausland", jahr);
  const ergebnis: EstEintragung[] = [];
  const grenze = (name: string): number | null => (datei.werte[name]?.status === "belegt" ? datei.werte[name].wert : null);
  for (const p of personen) {
    const gruppe = (folge: Auslandsstaat["folge"], name: string, fuelle: (s: Auslandsstaat, platz: number, trage: (schluessel: string, text: string, eingabe: string) => void) => void): void => {
      const je = grenze(name);
      p.ausland.filter((s) => s.folge === folge).forEach((s, i) => {
        const anlage = je === null ? 1 : Math.trunc(i / je) + 1;
        const formular = `Anlage AUS${personen.length > 1 ? `: ${p.name}` : ""}${anlage > 1 ? ` (${anlage}. Anlage)` : ""}`;
        fuelle(s, je === null ? i + 1 : (i % je) + 1, (schluessel, text, eingabe) => {
          const z: Formularzeile | undefined = datei.zeilen[schluessel];
          const belegt = z?.status === "belegt" ? z : null;
          ergebnis.push({ formular, text, eingabe, zeile: belegt?.zeile ?? null, kennzahl: belegt?.kennzahl ?? null });
        });
      });
    };
    const euro = (cent: Cent): string => String(volleEuro(cent) / 100);
    gruppe("steuerpflichtig", "staatenJeAnlage", (s, platz, trage) => {
      const spalte = `${s.staat}, Spalte ${platz}: `;
      trage("staat", `${spalte}Staat`, s.staat);
      trage("quelle", `${spalte}Einkunftsquellen`, s.quellen.join(", "));
      trage("enthalten", `${spalte}Enthalten in Anlage und Zeile`, s.arten.map((a) => HERKUNFT[a]).join(", "));
      trage(`einkuenfte${platz}`, `${spalte}Einkünfte`, euro(s.einkuenfteCent));
      if (s.abgezogenCent > 0) trage(`abgezogen${platz}`, `${spalte}Abgezogene ausländische Steuer`, euro(s.abgezogenCent));
      if (s.anrechenbarCent > 0) trage(`angerechnet${platz}`, `${spalte}Anzurechnende ausländische Steuer`, euro(s.anrechenbarCent));
    });
    gruppe("progression", "freigestelltJeAnlage", (s, platz, trage) => trage(`frei${platz}`, `${s.staat}, ${s.quellen.join(", ")}, Vermietung: steuerfreie Einkünfte`, euro(s.einkuenfteCent)));
  }
  return ergebnis;
}
