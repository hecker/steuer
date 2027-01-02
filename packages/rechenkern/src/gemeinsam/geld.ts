import { SteuernFehler } from "./fehler.ts";

/** Geldbetrag in ganzen Cent. */
export type Cent = number;

const MUSTER = /^-?\d{1,10}[.,]\d{2}$/;

/** Liest "1234,56" oder "1234.56". Alles andere ist mehrdeutig und wird mit null abgelehnt. */
export function leseBetrag(text: string): Cent | null {
  if (!MUSTER.test(text)) return null;
  const cent = Number(text.replace(/[.,]/, ""));
  return cent === 0 ? 0 : cent;
}

/** Zahl * zaehler / nenner, kaufmännisch gerundet (ab 0,5 vom Nullpunkt weg). */
export function anteil(cent: Cent, zaehler: number | bigint, nenner: number | bigint): Cent {
  if (![cent, zaehler, nenner].every((n) => typeof n === "bigint" || Number.isSafeInteger(n)) || nenner <= 0) {
    throw new SteuernFehler("Interner Fehler: Rechnung nur mit ganzen Zahlen möglich.");
  }
  const produkt = BigInt(cent) * BigInt(zaehler);
  const n = BigInt(nenner);
  const betrag = produkt < 0n ? -produkt : produkt;
  const gerundet = Number((betrag * 2n + n) / (n * 2n));
  return produkt < 0n && gerundet !== 0 ? -gerundet : gerundet;
}

export function prozent(cent: Cent, satz: number): Cent {
  return anteil(cent, satz, 100);
}

/** Bemessungsgrundlage in vollen Euro: Centbeträge fallen weg. Ergebnis weiter in Cent. */
export function volleEuro(cent: Cent): Cent {
  const euro = Math.trunc(cent / 100) * 100;
  return euro === 0 ? 0 : euro;
}

export function summe(werte: readonly Cent[]): Cent {
  const s = werte.reduce((a, b) => a + b, 0);
  if (!Number.isSafeInteger(s)) throw new SteuernFehler("Interner Fehler: Summe ist keine ganze Centzahl.");
  return s;
}

/** "1234,56", so wie „Mein ELSTER“ den Betrag erwartet. */
export function alsEingabe(cent: Cent): string {
  const abs = Math.abs(cent);
  return `${cent < 0 ? "-" : ""}${Math.trunc(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}

/** "1.234,56 €" zum Lesen. */
export function alsText(cent: Cent): string {
  const [euro = "0", rest = "00"] = alsEingabe(cent).split(",");
  return `${euro.replace(/\B(?=(\d{3})+$)/g, ".")},${rest} €`;
}
