/** Liest CSV-Dateien von Bank, Broker oder Börse und reicht ihre Zeilen an den Rechenkern weiter. Verändert keine Datei. */
import { basename } from "node:path";
import { type Depotangaben, type Depotimport, type Spaltenangaben, SteuernFehler, type Tabelle, baueDepotimport, leseDepotangaben } from "@steuern/rechenkern";
import { type Zeile, dekodiere, zerlege } from "./konto/csv.ts";
import { bytes } from "./konto/dateien.ts";
import { saeubere } from "./konto/text.ts";

const BESCHREIBUNG = { zeichensatz: "utf-8", kopfzeile: 1, schlusszeilen: 0 } as const;

function beschreibung(a: Depotangaben, datei: string, text: () => string): Pick<Spaltenangaben, "zeichensatz" | "trennzeichen" | "kopfzeile" | "schlusszeilen" | "datum"> {
  if (a.quelle === "spalten") {
    const csv = a.csv.find((c) => c.datei === datei || c.datei === null);
    if (!csv) throw new SteuernFehler(`Für „${datei}“ fehlt ein Eintrag in „csv“.`);
    return csv;
  }
  if (a.quelle === "kraken-trades") return { ...BESCHREIBUNG, trennzeichen: ",", datum: "JJJJ-MM-TT" };
  // Portfolio Performance trennt mit Semikolon, wenn das Dezimalzeichen ein Komma ist, sonst mit Komma.
  return { ...BESCHREIBUNG, trennzeichen: (text().split("\n", 1)[0] ?? "").includes(";") ? ";" : ",", datum: "JJJJ-MM-TT" };
}

function tabelle(pfad: string, a: Depotangaben): Tabelle {
  const datei = saeubere(basename(pfad), 80);
  const inhalt = bytes(pfad);
  const anfang = new TextDecoder("latin1").decode(inhalt.subarray(0, 8)).replace(/^ï»¿/, "");
  if (anfang.startsWith("PK\u0003\u0004")) throw new SteuernFehler(`${datei}: Das ist eine ZIP- oder Excel-Datei. Gebraucht wird eine CSV-Datei. Aus Excel: „Speichern unter“, CSV.`);
  if (anfang.startsWith("%PDF")) throw new SteuernFehler(`${datei}: PDF wird nicht gelesen. Gebraucht wird eine CSV-Datei.`);
  const text = (zeichensatz: "utf-8" | "windows-1252"): string => dekodiere(inhalt, zeichensatz, datei).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const b = beschreibung(a, datei, () => text("utf-8"));
  const zeilenweise = text(b.zeichensatz).split("\n");
  if (zeilenweise.length < b.kopfzeile) throw new SteuernFehler(`${datei}: Die Datei hat keine Zeile ${b.kopfzeile} mit Spaltennamen.`);
  const melde = (zeile: number, was: string): SteuernFehler => new SteuernFehler(`${datei}, Zeile ${zeile}: ${was}`);
  const [kopf, ...rest] = zerlege(zeilenweise.slice(b.kopfzeile - 1).join("\n"), b.trennzeichen, b.kopfzeile, melde);
  const gefuellt = rest.filter((z) => z.felder.some((f) => f !== ""));
  const daten = gefuellt.slice(0, Math.max(0, gefuellt.length - b.schlusszeilen));
  const sauber = (z: Zeile): string[] => z.felder.map((f) => saeubere(f, 300));
  return { datei, spalten: kopf ? sauber(kopf) : [], zeilen: daten.map((z) => ({ nummer: z.nummer, felder: sauber(z) })), ausgelassen: gefuellt.slice(daten.length).map((z) => ({ nummer: z.nummer, felder: sauber(z) })) };
}

export function importiereDepot(angaben: string, dateien: readonly string[]): Depotimport {
  const a = leseDepotangaben(angaben);
  return baueDepotimport(a, dateien.map((d) => tabelle(d, a)));
}
