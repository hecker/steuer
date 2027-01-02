/** Ab wann lässt ein anderer Weg mehr übrig? Gesucht wird mit derselben Rechnung wie im Vergleich, nur mit anderen Einnahmen oder Jahren. */
import { type Tag, jahrVon, plusMonate } from "../gemeinsam/datum.ts";
import { type Cent, anteil } from "../gemeinsam/geld.ts";
import type { Ferienwohnungsvergleichsdatei } from "./format.ts";
import { HOECHSTE_JAHRE } from "./lesen.ts";

type Datei = Ferienwohnungsvergleichsdatei;
const EURO = 100;
/** So viel Mal die angegebenen Einnahmen werden durchsucht, und in so vielen Schritten. */
export const EINNAHMEN_FAKTOR = 4;
export const EINNAHMEN_SCHRITTE = 160;

/** Mehr (1), weniger (-1) oder gleich viel (0) als privat */
export type Vorsprung = 1 | 0 | -1;
/** Abschnitt, in dem derselbe Weg vorn liegt, beide Enden eingeschlossen */
export interface Abschnitt { von: number; bis: number; mehrAls: Vorsprung }
/** Wie viel der Weg mehr übrig lässt als privat. null: Einer von beiden geht so nicht */
export type Abstand = (d: Datei) => Cent | null;

/** Dieselbe Datei mit anderen Einnahmen. Was für Gäste anfällt, wächst im selben Verhältnis mit, alles andere bleibt. */
export function mitEinnahmen(d: Datei, gaeste: Cent): Datei {
  const mal = (c: Cent): Cent => anteil(c, gaeste, d.einnahmen.gaeste);
  return {
    ...d, einnahmen: { ...d.einnahmen, gaeste, davon19: mal(d.einnahmen.davon19) },
    kosten: { ...d.kosten, gaeste: { netto: mal(d.kosten.gaeste.netto), umsatzsteuer: mal(d.kosten.gaeste.umsatzsteuer) } },
  };
}

/** Dieselbe Datei mit anderer Dauer. Der Tag des Verkaufsvertrags bleibt, nur das Jahr ändert sich. */
export function mitJahren(d: Datei, jahre: number): Datei {
  const vertrag: Tag = plusMonate(d.verkauf.vertrag, 12 * (d.startjahr + jahre - 1 - jahrVon(d.verkauf.vertrag)));
  return { ...d, jahre, verkauf: { ...d.verkauf, vertrag } };
}

const zeichen = (x: number): Vorsprung => (x > 0 ? 1 : x < 0 ? -1 : 0);

/** Letzte Stelle zwischen `gut` und `schlecht`, an der `passt` noch stimmt, auf einen Euro genau */
function halbiere(gut: number, schlecht: number, passt: (euro: number) => boolean): number {
  let [a, b] = [gut, schlecht];
  while (Math.abs(b - a) > 1) {
    const mitte = Math.trunc((a + b) / 2);
    if (passt(mitte)) a = mitte;
    else b = mitte;
  }
  return a;
}

/** So weit sucht das Programm, auf volle Euro abgerundet */
export const sucheBis = (d: Datei, hoechstens: Cent): Cent => Math.trunc(Math.min(d.einnahmen.gaeste * EINNAHMEN_FAKTOR, hoechstens) / EURO) * EURO;

/** Abschnitte nach Einnahmen von Gästen im ersten Jahr, in Cent. Lücken, in denen sich nichts vergleichen lässt, fehlen. */
export function sucheNachEinnahmen(d: Datei, abstand: Abstand, hoechstens: Cent): Abschnitt[] {
  const merke = new Map<number, Vorsprung | null>();
  const bei = (euro: number): Vorsprung | null => {
    if (!merke.has(euro)) {
      const x = abstand(mitEinnahmen(d, euro * EURO));
      merke.set(euro, x === null ? null : zeichen(x));
    }
    return merke.get(euro)!;
  };
  const ende = sucheBis(d, hoechstens) / EURO;
  const punkte = [...new Set([...Array.from({ length: EINNAHMEN_SCHRITTE + 1 }, (_, i) => Math.round((ende * i) / EINNAHMEN_SCHRITTE)), Math.trunc(d.einnahmen.gaeste / EURO)])].sort((a, b) => a - b);
  const abschnitte: Abschnitt[] = [];
  let offen: { von: number; stand: Vorsprung } | null = null;
  const schliesse = (bis: number): void => {
    if (offen) abschnitte.push({ von: offen.von * EURO, bis: bis * EURO, mehrAls: offen.stand });
    offen = null;
  };
  punkte.forEach((p, i) => {
    const jetzt = bei(p);
    const vorher = punkte[i - 1];
    if (vorher === undefined) {
      if (jetzt !== null) offen = { von: p, stand: jetzt };
      return;
    }
    const davor = bei(vorher);
    if (davor === jetzt) return;
    if (davor === null) {
      const rand = halbiere(p, vorher, (e) => bei(e) !== null);
      offen = { von: rand, stand: bei(rand)! };
      if (bei(rand) !== jetzt) {
        const wechsel = halbiere(rand, p, (e) => bei(e) !== jetzt);
        schliesse(wechsel);
        offen = { von: wechsel + 1, stand: jetzt! };
      }
    }
    else if (jetzt === null) {
      const rand = halbiere(vorher, p, (e) => bei(e) !== null);
      if (bei(rand) !== davor) {
        const wechsel = halbiere(vorher, rand, (e) => bei(e) === davor);
        schliesse(wechsel);
        offen = { von: wechsel + 1, stand: bei(rand)! };
      }
      schliesse(rand);
    } else {
      const wechsel = halbiere(vorher, p, (e) => bei(e) === davor);
      schliesse(wechsel);
      offen = { von: wechsel + 1, stand: jetzt };
    }
  });
  schliesse(punkte.at(-1)!);
  return abschnitte;
}

/** Jede Dauer einzeln gerechnet, es kann also kein Wechsel fehlen. `ohne`: Jahre, in denen sich nichts vergleichen lässt */
export function sucheNachJahren(d: Datei, abstand: Abstand): { abschnitte: Abschnitt[]; ohne: number[] } {
  const abschnitte: Abschnitt[] = [];
  const ohne: number[] = [];
  for (let jahre = 1; jahre <= HOECHSTE_JAHRE; jahre++) {
    const x = abstand(mitJahren(d, jahre));
    if (x === null) {
      ohne.push(jahre);
      continue;
    }
    const letzter = abschnitte.at(-1);
    if (letzter && letzter.mehrAls === zeichen(x) && letzter.bis === jahre - 1) letzter.bis = jahre;
    else abschnitte.push({ von: jahre, bis: jahre, mehrAls: zeichen(x) });
  }
  return { abschnitte, ohne };
}
