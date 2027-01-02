/** Prüft Auszüge gegen sich selbst und gegeneinander, bevor irgendetwas zugeordnet wird. */
import { type Tag, frueherer, spaeterer, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsEingabe, alsText, summe } from "../gemeinsam/geld.ts";
import { HOECHSTENS_UMSAETZE, type Kontoauszug, type Umsatz } from "./format.ts";

export interface Kontostand {
  konto: string;
  von: Tag;
  bis: Tag;
  /** Ab hier deckt der Auszug das Konto ab. `von` kann wegen einer Nachbuchung früher liegen. */
  auszugVon: Tag;
  zeitraumBekannt: boolean;
  anzahl: number;
  eingangCent: Cent;
  ausgangCent: Cent;
  anfangCent: Cent | null;
  endeCent: Cent | null;
  /** true: Anfangsstand plus Umsätze ergibt den Endstand, und alle Auszüge schließen aneinander an */
  vollstaendig: boolean;
}

export interface GeprueftesKonto {
  konten: Kontostand[];
  umsaetze: Umsatz[];
  hinweise: string[];
  /** Zeitraum je Konto, mit der vollen Nummer */
  zeitraeume: Map<string, { von: Tag; bis: Tag }>;
}

const zeitraum = (a: Kontoauszug): string => `${tagAlsText(a.von)} bis ${tagAlsText(a.bis)}`;
const betraege = (a: Kontoauszug): Cent => summe(a.umsaetze.map((u) => u.betragCent));

/** FNV-1a mit 32 Bit. Nur zum Wiedererkennen, nicht zum Schutz. */
function kurzwert(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36).padStart(7, "0");
}

/** Mehrere Auszüge vom selben Zeitraum in die Reihenfolge bringen, in der die Stände aneinander anschließen. */
function verkette(gleiche: Kontoauszug[], vorher: Cent | null): Kontoauszug[] {
  const rest = [...gleiche];
  const kette: Kontoauszug[] = [];
  let stand = vorher ?? rest.find((a) => !rest.some((b) => b !== a && b.endeCent === a.anfangCent))?.anfangCent ?? null;
  while (rest.length > 0) {
    const i = Math.max(0, rest.findIndex((a) => a.anfangCent === stand));
    const [naechster] = rest.splice(i, 1);
    if (!naechster) break;
    kette.push(naechster);
    stand = naechster.endeCent;
  }
  return kette;
}

function ordne(auszuege: readonly Kontoauszug[]): Kontoauszug[] {
  const sortiert = [...auszuege].sort((a, b) => a.von.localeCompare(b.von) || a.bis.localeCompare(b.bis) || (a.nummer ?? 0) - (b.nummer ?? 0));
  const kette: Kontoauszug[] = [];
  for (let i = 0; i < sortiert.length;) {
    const erster = sortiert[i] as Kontoauszug;
    let j = i;
    while (sortiert[j]?.von === erster.von && sortiert[j]?.bis === erster.bis) j++;
    kette.push(...verkette(sortiert.slice(i, j), kette.at(-1)?.endeCent ?? null));
    i = j;
  }
  return kette;
}

/** Derselbe Auszug, zweimal eingelesen. Verschiedene Nummern sind verschiedene Auszüge, auch bei gleichem Inhalt. */
function ohneWiederholung(auszuege: readonly Kontoauszug[], hinweise: string[]): Kontoauszug[] {
  const gesehen = new Map<string, Kontoauszug>();
  return auszuege.filter((a) => {
    const schluessel = JSON.stringify([a.konto, a.nummer, a.von, a.bis, a.anfangCent, a.endeCent, a.umsaetze]);
    const vorher = gesehen.get(schluessel);
    gesehen.set(schluessel, vorher ?? a);
    if (vorher) hinweise.push(`${a.quelle}: Der Auszug vom ${zeitraum(a)} ist schon in ${vorher.quelle} enthalten und zählt nur einmal.`);
    return !vorher;
  });
}

function pruefeKonto(konto: string, auszuege: readonly Kontoauszug[], hinweise: string[]): Kontostand {
  const fehler: string[] = [];
  for (const a of auszuege) {
    if (a.anfangCent === null || a.endeCent === null) continue;
    const soll = a.anfangCent + betraege(a);
    if (soll !== a.endeCent) {
      fehler.push(`${a.quelle}, ${zeitraum(a)}: Anfangsstand ${alsText(a.anfangCent)} plus Umsätze ${alsText(betraege(a))} ergibt ${alsText(soll)}, der Endstand ist aber ${alsText(a.endeCent)}. Unterschied ${alsText(a.endeCent - soll)}. Der Auszug ist unvollständig oder beschädigt.`);
    }
  }
  const kette = ordne(auszuege);
  let lueckenlos = true;
  kette.forEach((b, i) => {
    const a = kette[i - 1];
    if (!a) return;
    const mitStaenden = a.endeCent !== null && b.anfangCent !== null;
    // Hebt sich der Inhalt eines fehlenden Auszugs auf, schließen die Stände trotzdem an.
    if (a.auszugsnummer && b.auszugsnummer && b.auszugsnummer > a.auszugsnummer + 1) hinweise.push(`Auf Auszug ${a.auszugsnummer} (${a.quelle}) folgt Auszug ${b.auszugsnummer} (${b.quelle}). Prüf bei der Bank, ob dazwischen ein Auszug fehlt. An den Kontoständen sieht man das nicht immer.`);
    // Teile desselben Auszugs haben denselben Zeitraum. Dort zählt nur, ob die Stände anschließen.
    const ueberschneidung = b.von < a.bis ? !a.zwischenstand : b.von === a.bis && !mitStaenden;
    if (ueberschneidung) {
      fehler.push(`${a.quelle} (${zeitraum(a)}) und ${b.quelle} (${zeitraum(b)}) überschneiden sich. Welche Umsätze doppelt sind, lässt sich nicht sicher sagen. Bitte Auszüge ohne Überschneidung herunterladen.`);
    } else if (mitStaenden && a.endeCent !== b.anfangCent) {
      const unterschied = (b.anfangCent as Cent) - (a.endeCent as Cent);
      fehler.push(`Zwischen ${a.quelle} (bis ${tagAlsText(a.bis)}, Endstand ${alsText(a.endeCent as Cent)}) und ${b.quelle} (ab ${tagAlsText(b.von)}, Anfangsstand ${alsText(b.anfangCent as Cent)}) fehlt etwas. Unterschied ${alsText(unterschied)}. Wahrscheinlich fehlt ein Auszug.`);
    } else if (!mitStaenden) {
      lueckenlos = false;
      if (tageZwischen(a.bis, b.von) > 1) hinweise.push(`Zwischen ${tagAlsText(a.bis)} und ${tagAlsText(b.von)} gibt es keinen Auszug. Ohne Kontostände lässt sich nicht prüfen, ob dort Umsätze fehlen.`);
    }
  });
  if (fehler.length > 0) throw new SteuernFehler(fehler);

  const alle = auszuege.flatMap((a) => a.umsaetze.map((u) => u.betragCent));
  const erster = kette[0] as Kontoauszug;
  const tage = auszuege.flatMap((a) => a.umsaetze.map((u) => u.buchungstag));
  const letzter = kette.at(-1) as Kontoauszug;
  const vollstaendig = lueckenlos && auszuege.every((a) => a.anfangCent !== null && a.endeCent !== null) && !letzter.zwischenstand;
  if (letzter.zwischenstand) hinweise.push(`${letzter.quelle} endet mit einem Zwischenstand. Der letzte Teil des Auszugs fehlt.`);
  else if (!vollstaendig) hinweise.push(`Konto ${kontoKurz(konto)}: Ohne Anfangs- und Endstand ist nicht geprüft, ob alle Umsätze da sind.`);
  return {
    konto: kontoKurz(konto),
    // Nachbuchungen tragen einen älteren Tag als der Auszug.
    von: tage.reduce(frueherer, erster.von),
    bis: kette.reduce((t, a) => spaeterer(t, a.bis), letzter.bis),
    auszugVon: erster.von,
    zeitraumBekannt: auszuege.every((a) => a.zeitraumBekannt),
    anzahl: alle.length,
    eingangCent: summe(alle.filter((c) => c > 0)),
    ausgangCent: summe(alle.filter((c) => c < 0)),
    anfangCent: erster.anfangCent,
    endeCent: letzter.endeCent,
    vollstaendig,
  };
}

/** Kontonummern stehen in der Ausgabe nur gekürzt. */
export const kontoKurz = (konto: string): string => (/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(konto) ? `${konto.slice(0, 4)}…${konto.slice(-4)}` : konto);

export function pruefeAuszuege(eingabe: readonly Kontoauszug[]): GeprueftesKonto {
  if (eingabe.length === 0) throw new SteuernFehler("Es ist kein Kontoauszug angegeben.");
  const hinweise = [...new Set(eingabe.flatMap((a) => a.hinweise))];
  const auszuege = ohneWiederholung(eingabe, hinweise);
  if (auszuege.reduce((n, a) => n + a.umsaetze.length, 0) > HOECHSTENS_UMSAETZE) {
    throw new SteuernFehler(`Das sind mehr als ${HOECHSTENS_UMSAETZE} Umsätze. Bitte in kleineren Zeiträumen abgleichen.`);
  }
  const jeKonto = new Map<string, Kontoauszug[]>();
  for (const a of auszuege) jeKonto.set(a.konto, [...(jeKonto.get(a.konto) ?? []), a]);
  const konten = [...jeKonto].map(([konto, liste]) => pruefeKonto(konto, liste, hinweise));
  const zeitraeume = new Map([...jeKonto.keys()].map((konto, i) => [konto, konten[i] as Kontostand]));

  const anzahl = new Map<string, number>();
  const umsaetze = [...jeKonto.values()].flatMap((liste) => ordne(liste)).flatMap((a) => a.umsaetze.map((u): Umsatz => {
    const kennung = `${u.buchungstag}_${alsEingabe(u.betragCent)}_${kurzwert(JSON.stringify([a.konto, u.name, u.zweck, u.gegenkonto]))}`;
    const n = (anzahl.get(kennung) ?? 0) + 1;
    anzahl.set(kennung, n);
    return { ...u, id: n === 1 ? kennung : `${kennung}_${n}`, konto: a.konto };
  }));
  umsaetze.sort((a, b) => a.buchungstag.localeCompare(b.buchungstag));
  return { konten, umsaetze, hinweise, zeitraeume };
}
