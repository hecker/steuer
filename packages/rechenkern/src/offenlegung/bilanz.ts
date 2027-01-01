/** Verkürzte Bilanz mit Vorjahr: Kleinstgesellschaften zeigen die Buchstaben, kleine auch die römischen Zahlen (§ 266 Abs. 1 Satz 3 und 4 HGB). */
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, summe } from "../gemeinsam/geld.ts";
import type { Posten } from "../holding/abschluss.ts";
import type { Konto } from "../holding/konten.ts";
import type { Zweijahresbetrag } from "./format.ts";

export type Gliederungstiefe = "buchstaben" | "roemisch";
export interface Bilanzzeile extends Zweijahresbetrag { posten: string; text: string; ebene: 1 | 2 | "davon" | "vorspalte" }
export interface Registerbilanz { aktiva: Bilanzzeile[]; passiva: Bilanzzeile[]; summe: Zweijahresbetrag; forderungen: Zweijahresbetrag }

const AKTIVA: Readonly<Record<string, string>> = {
  A: "Anlagevermögen", "A.I": "Immaterielle Vermögensgegenstände", "A.II": "Sachanlagen", "A.III": "Finanzanlagen",
  B: "Umlaufvermögen", "B.I": "Vorräte", "B.II": "Forderungen und sonstige Vermögensgegenstände", "B.III": "Wertpapiere", "B.IV": "Kassenbestand, Guthaben bei Kreditinstituten und Schecks",
  C: "Rechnungsabgrenzungsposten",
};
const PASSIVA: Readonly<Record<string, string>> = {
  A: "Eigenkapital", "A.I": "Gezeichnetes Kapital", "A.II": "Kapitalrücklage", "A.III": "Gewinnrücklagen", "A.IV": "Gewinnvortrag", "A.V": "Jahresüberschuss",
  B: "Rückstellungen", C: "Verbindlichkeiten", D: "Rechnungsabgrenzungsposten",
};

/** „B.II.4“ wird „B.II“, „C.8“ wird „C“ */
const roemisch = (posten: string): string => /^[A-D](\.[IVX]+)?/.exec(posten)?.[0] ?? posten;

const mitVorzeichen = (w: Zweijahresbetrag, plus: string, minus: string): string => {
  const [gewinn, verlust] = [Math.max(w.jahr, w.vorjahr) > 0, Math.min(w.jahr, w.vorjahr) < 0];
  return gewinn && verlust ? `${plus}/${minus}` : verlust ? minus : plus;
};

function zeilen(namen: Readonly<Record<string, string>>, jahr: readonly Posten[], vorjahr: readonly Posten[], tiefe: Gliederungstiefe, bilanzgewinn: boolean): Bilanzzeile[] {
  const von = (liste: readonly Posten[], passt: (posten: string) => boolean): Cent => summe(liste.filter((p) => passt(roemisch(p.posten))).map((p) => p.betragCent));
  const unbekannt = [...jahr, ...vorjahr].find((p) => namen[roemisch(p.posten)] === undefined);
  if (unbekannt) throw new SteuernFehler(`Interner Fehler: Der Posten ${unbekannt.posten} fehlt in der verkürzten Bilanz.`);
  return Object.entries(namen).flatMap(([posten, name]): Bilanzzeile[] => {
    const ebene = posten.includes(".") ? 2 : 1;
    if (ebene === 2 && tiefe === "buchstaben") return [];
    const wert = { jahr: von(jahr, (p) => p === posten || (ebene === 1 && p.startsWith(`${posten}.`))), vorjahr: von(vorjahr, (p) => p === posten || (ebene === 1 && p.startsWith(`${posten}.`))) };
    // Leere Posten dürfen fehlen, wenn es auch im Vorjahr keinen Betrag gab (§ 265 Abs. 8 HGB).
    if (wert.jahr === 0 && wert.vorjahr === 0) return [];
    const ergebnis = namen === PASSIVA && (posten === "A.IV" || posten === "A.V");
    if (!ergebnis && (wert.jahr < 0 || wert.vorjahr < 0)) {
      throw new SteuernFehler(posten === "A" && namen === PASSIVA
        ? "Das Eigenkapital ist in einem der beiden Jahre negativ. Dann gehört ein eigener Posten auf die andere Seite der Bilanz (§ 268 Abs. 3 HGB). Das wird nicht unterstützt."
        : `Der Posten „${name}“ ist negativ. Das wird nicht unterstützt. Ein überzogenes Konto gehört zu den Verbindlichkeiten.`);
    }
    const text = !ergebnis ? name
      : posten === "A.V" ? mitVorzeichen(wert, "Jahresüberschuss", "Jahresfehlbetrag")
        : bilanzgewinn ? mitVorzeichen(wert, "Bilanzgewinn", "Bilanzverlust") : mitVorzeichen(wert, "Gewinnvortrag", "Verlustvortrag");
    return [{ posten, text, ebene, ...wert }];
  });
}

/** Posten des Vorjahres aus den Schlusssalden. Mit `bilanzgewinn` stehen Vortrag und Ergebnis wie im laufenden Jahr zusammen. */
function vorjahresposten(konten: Iterable<Konto>, salden: ReadonlyMap<string, Cent>, art: "aktiv" | "passiv", bilanzgewinn: boolean): Posten[] {
  return [...konten].filter((k) => k.art === art).map((k) => ({
    posten: bilanzgewinn && art === "passiv" && k.posten === "A.V" ? "A.IV" : k.posten, text: k.name, betragCent: salden.get(k.nummer) ?? 0,
  }));
}

export function registerbilanz(e: {
  aktiva: readonly Posten[]; passiva: readonly Posten[]; summeCent: Cent; konten: readonly Konto[]; vorjahr: ReadonlyMap<string, Cent>; tiefe: Gliederungstiefe; mitRuecklage: boolean;
}): Registerbilanz {
  const vorher = (konto: string): Cent => e.vorjahr.get(konto) ?? 0;
  if (e.tiefe === "roemisch" && !e.mitRuecklage && vorher("2015") > 0 && vorher("2030") > 0) {
    throw new SteuernFehler("Im Vorjahr kann ein Teil des Gewinns in die gesetzliche Rücklage gegangen sein, in diesem Jahr nicht. Dann zeigen die beiden Bilanzen Gewinn und Vortrag verschieden. Diese Gegenüberstellung wird nicht unterstützt.");
  }
  const [aktivVor, passivVor] = [vorjahresposten(e.konten, e.vorjahr, "aktiv", false), vorjahresposten(e.konten, e.vorjahr, "passiv", e.mitRuecklage)];
  const gesamt = { jahr: e.summeCent, vorjahr: summe(aktivVor.map((p) => p.betragCent)) };
  if (gesamt.vorjahr !== summe(passivVor.map((p) => p.betragCent))) throw new SteuernFehler("Die Bilanz des Vorjahres geht nicht auf. Bitte „vorjahr“ in der Datei zum Abschluss prüfen.");
  const forderungen = (liste: readonly Posten[]): Cent => summe(liste.filter((p) => roemisch(p.posten) === "B.II").map((p) => p.betragCent));
  return {
    forderungen: { jahr: forderungen(e.aktiva), vorjahr: forderungen(aktivVor) },
    aktiva: zeilen(AKTIVA, e.aktiva, aktivVor, e.tiefe, e.mitRuecklage),
    passiva: zeilen(PASSIVA, e.passiva, passivVor, e.tiefe, e.mitRuecklage),
    summe: gesamt,
  };
}

/** Setzt „davon“-Zeilen direkt unter einen Posten. Ein Teil darf nie größer sein als das Ganze. `hoechstens` ist das Ganze, wenn die verkürzte Bilanz es nicht einzeln zeigt. */
export function mitDavon(liste: Bilanzzeile[], posten: string, davon: readonly (Zweijahresbetrag & { text: string })[], hoechstens?: Zweijahresbetrag & { text: string }): Bilanzzeile[] {
  const da = davon.filter((d) => d.jahr !== 0 || d.vorjahr !== 0);
  const ganz = liste.find((z) => z.posten === posten && typeof z.ebene === "number");
  const grenze = hoechstens ?? ganz;
  const zuGross = da.find((d) => d.jahr > (grenze?.jahr ?? 0) || d.vorjahr > (grenze?.vorjahr ?? 0));
  if (zuGross) throw new SteuernFehler(`„${zuGross.text}“ ist höher als der Posten „${grenze?.text ?? posten}“ in der Bilanz. Bitte prüfen.`);
  return liste.flatMap((z) => (z === ganz ? [z, ...da.map((d): Bilanzzeile => ({ posten: "", ebene: "davon", ...d }))] : [z]));
}

/** Nicht eingeforderte Einlagen stehen offen neben dem eingeforderten Kapital (§ 272 Abs. 1 Satz 2 HGB). Ohne solche Einlagen bleibt die Liste gleich. */
export function mitNichtEingefordert(liste: Bilanzzeile[], gezeichnet: Zweijahresbetrag, offen: Zweijahresbetrag): Bilanzzeile[] {
  if (offen.jahr === 0 && offen.vorjahr === 0) return liste;
  const wohin = liste.some((z) => z.posten === "A.I") ? "A.I" : "A";
  return liste.flatMap((z): Bilanzzeile[] => (z.posten !== wohin ? [z] : [
    wohin === "A.I" ? { ...z, text: "Eingefordertes Kapital" } : z,
    { posten: "", ebene: "vorspalte", text: "Zur Berechnung: gezeichnetes Kapital", ...gezeichnet },
    { posten: "", ebene: "vorspalte", text: "Zur Berechnung: davon abgesetzt, nicht eingeforderte ausstehende Einlagen", ...offen },
  ]));
}
