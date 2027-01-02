import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import type { Journal } from "../holding/konten.ts";

/** Entwicklung aller Anlagen im Jahr, mit Anzahlungen und geringwertigen Wirtschaftsgütern */
export interface Anlagenspiegel {
  anschaffungskostenAnfangCent: Cent;
  zugangCent: Cent;
  abgangCent: Cent;
  abschreibungAnfangCent: Cent;
  abschreibungJahrCent: Cent;
  /** Abschreibung, die mit den Abgängen wegfällt */
  abschreibungAbgangCent: Cent;
  buchwertEndeCent: Cent;
}

const ANZAHLUNGEN = ["1015", "1030"];
const ANLAGEN = ["1010", "1020", "1025", ...ANZAHLUNGEN];
const ABSCHREIBUNG = ["6100", "6105"];
const GWG = "6110";
/** Verlust und Forderung aus dem Verkauf: die Gegenkonten eines Abgangs */
const ABGANG = ["6420", "1330"];

/** Geringwertige Wirtschaftsgüter kommen dazu, werden voll abgeschrieben und gehen im selben Jahr wieder ab. */
export function anlagenspiegel(j: Journal, vorjahr: ReadonlyMap<string, Cent>, kosten: { anfangCent: Cent; abgangCent: Cent }): Anlagenspiegel {
  const istAnlage = (konto: string): boolean => ANLAGEN.includes(konto);
  let [zugang, abschreibung, restbuchwert, gwg] = [0, 0, 0, 0];
  for (const s of j.saetze) {
    // Zwischen zwei Anlagekonten, z. B. eine Anzahlung auf das gelieferte Gerät, ändert sich die Summe nicht.
    if (s.soll === GWG || s.haben === GWG) {
      const betrag = s.soll === GWG ? s.betragCent : -s.betragCent;
      gwg += betrag;
      if (!istAnlage(s.soll) && !istAnlage(s.haben)) zugang += betrag;
    } else if (istAnlage(s.soll) && !istAnlage(s.haben)) zugang += s.betragCent;
    else if (istAnlage(s.haben) && !istAnlage(s.soll)) {
      if (ABSCHREIBUNG.includes(s.soll)) abschreibung += s.betragCent;
      else if (ABGANG.includes(s.soll)) restbuchwert += s.betragCent;
      else zugang -= s.betragCent;
    }
  }
  const anfang = kosten.anfangCent + summe(ANZAHLUNGEN.map((konto) => vorjahr.get(konto) ?? 0));
  const spiegel = {
    anschaffungskostenAnfangCent: anfang,
    zugangCent: zugang,
    abgangCent: kosten.abgangCent + gwg,
    abschreibungAnfangCent: anfang - summe(ANLAGEN.map((konto) => vorjahr.get(konto) ?? 0)),
    abschreibungJahrCent: abschreibung + gwg,
    abschreibungAbgangCent: kosten.abgangCent - restbuchwert + gwg,
  };
  const ende = spiegel.anschaffungskostenAnfangCent + spiegel.zugangCent - spiegel.abgangCent - spiegel.abschreibungAnfangCent - spiegel.abschreibungJahrCent + spiegel.abschreibungAbgangCent;
  const bilanz = summe(ANLAGEN.map((konto) => j.saldo(konto)));
  if (ende !== bilanz) throw new SteuernFehler(`Interner Fehler: Anlagenspiegel ${alsText(ende)} statt ${alsText(bilanz)}.`);
  return { ...spiegel, buchwertEndeCent: ende };
}
