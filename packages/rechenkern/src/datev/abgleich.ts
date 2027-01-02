/** Vergleicht die Buchungen der Kanzlei mit den eigenen: Summen je Konto und jede Buchung, die fehlt oder abweicht. */
import { type Tag, tageZwischen } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, summe } from "../gemeinsam/geld.ts";
import { ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { type Bewegung, sammelkonto, seitensaldo } from "./auswertung.ts";
import type { Kanzleistapel } from "./einlesen.ts";
import type { Stapelquelle } from "./format.ts";
import { belegfeld } from "./stapel.ts";
import { type Datevzuordnung, istPersonenkonto } from "./zuordnung.ts";

/** Konten beider Seiten, die zusammen dasselbe meinen */
export interface Kontogruppe { kanzlei: string[]; eigene: string[]; kanzleiCent: Cent; eigeneCent: Cent }

export interface Vergleichsbuchung {
  datum: Tag;
  /** Belegfeld 1 der Kanzlei oder eigene Kennung */
  beleg: string;
  text: string;
  /** Nur Kanzlei: Datei und Zeilen */
  stelle: string;
  /** Je Kontogruppe, Soll ist Plus. Konten der Kanzlei, wo es welche gibt */
  betraege: { konto: string; cent: Cent }[];
}

export interface Buchungspaar { kanzlei: Vergleichsbuchung; eigene: Vergleichsbuchung }

export interface Stapelvergleich {
  gruppen: Kontogruppe[];
  gleich: number;
  andererTag: Buchungspaar[];
  /** Gleicher Beleg, aber andere Konten oder Beträge */
  anders: Buchungspaar[];
  fehltEigene: Vergleichsbuchung[];
  fehltKanzlei: Vergleichsbuchung[];
  hinweise: string[];
}

/** So weit dürfen die Tage auseinanderliegen. Sonst passte eine fehlende Miete zur Miete eines anderen Monats. */
const TAGE = 31;

interface Zeile { datum: Tag; beleg: string; text: string; stelle: string; teile: ReadonlyMap<string, Cent> }
type Bund = Zeile[];

const zusammen = (bund: Bund): Map<string, Cent> => {
  const m = new Map<string, Cent>();
  for (const z of bund) for (const [g, cent] of z.teile) m.set(g, (m.get(g) ?? 0) + cent);
  return new Map([...m].filter(([, cent]) => cent !== 0).sort(([a], [b]) => a.localeCompare(b)));
};
const muster = (bund: Bund): string => [...zusammen(bund)].map(([g, cent]) => `${g}=${cent}`).join("|");

function buendle(zeilen: Iterable<Zeile>, schluessel: (z: Zeile, i: number) => string): Bund[] {
  const m = new Map<string, Bund>();
  let i = 0;
  for (const z of zeilen) {
    const k = schluessel(z, i++);
    const bund = m.get(k);
    if (bund) bund.push(z);
    else m.set(k, [z]);
  }
  return [...m.values()];
}
const einzeln = (_: Zeile, i: number): string => String(i);
const jeBeleg = (z: Zeile, i: number): string => (z.beleg === "" ? `#${i}` : `${z.datum} ${z.beleg}`);

/** Findet zu jedem Bund der Kanzlei einen eigenen mit demselben Schlüssel und nimmt beide aus den offenen Zeilen. */
function paare(kanzlei: Set<Zeile>, eigene: Set<Zeile>, art: readonly [typeof einzeln, typeof einzeln], schluessel: (b: Bund) => string, nah: boolean): [Bund, Bund][] {
  const offen = new Map<string, Bund[]>();
  for (const b of buendle(eigene, art[1])) {
    const k = schluessel(b);
    if (k === "") continue;
    const liste = offen.get(k);
    if (liste) liste.push(b);
    else offen.set(k, [b]);
  }
  return buendle(kanzlei, art[0]).flatMap((b): [Bund, Bund][] => {
    const k = schluessel(b);
    const wahl = k === "" ? [] : offen.get(k) ?? [];
    const abstand = (x: Bund): number => Math.abs(tageZwischen(x[0]?.datum ?? "", b[0]?.datum ?? ""));
    const [beste] = nah ? wahl.filter((x) => abstand(x) <= TAGE).sort((x, y) => abstand(x) - abstand(y)) : wahl;
    if (!beste) return [];
    wahl.splice(wahl.indexOf(beste), 1);
    for (const z of b) kanzlei.delete(z);
    for (const z of beste) eigene.delete(z);
    return [[b, beste]];
  });
}

export function vergleicheStapel(bewegungen: readonly Bewegung[], stapel: readonly Kanzleistapel[], z: Datevzuordnung, q: Stapelquelle): Stapelvergleich {
  if (q.jahr !== z.jahr) throw new SteuernFehler(`Deine Datei ist für ${q.jahr}, der Stapel für ${z.jahr}.`);
  if (z.fuer !== null && z.fuer !== q.art) throw new SteuernFehler(`In der Zuordnung steht "fuer": "${z.fuer}", deine Datei ist „${q.art}“.`);
  const namen = new Map(q.konten.map((k) => [k.konto, k.name]));
  const fehler: string[] = [];
  const unbekannt = new Set<string>();

  // Konten, die über „eigenes“ verbunden sind, bilden eine Gruppe. K: Kanzlei, E: eigenes
  const vater = new Map<string, string>();
  const wurzel = (k: string): string => {
    const v = vater.get(k) ?? k;
    if (v === k) return k;
    const w = wurzel(v);
    vater.set(k, w);
    return w;
  };
  for (const [konto, k] of z.konten) for (const e of k.eigenes ?? []) {
    if (!namen.has(e)) unbekannt.add(e);
    vater.set(wurzel(`K${konto}`), wurzel(`E${e}`));
  }
  const gebraucht = new Set<string>();
  const offen = new Set<string>();
  const gruppeVon = (konto: string): string => {
    const k = istPersonenkonto(konto, z.sachkontenlaenge) ? sammelkonto(konto, z) : konto;
    if (k === null) {
      offen.add(`Sammelkonto für ${konto}`);
      return "";
    }
    if ((z.konten.get(k)?.eigenes ?? null) === null) offen.add(k);
    gebraucht.add(k);
    return wurzel(`K${k}`);
  };
  const kZeilen = bewegungen.filter((b) => !b.vortrag).map((b): Zeile => {
    const teile = new Map<string, Cent>();
    for (const t of b.teile) teile.set(gruppeVon(t.konto), (teile.get(gruppeVon(t.konto)) ?? 0) + seitensaldo(t));
    return { datum: b.datum, beleg: b.beleg, text: b.text, stelle: `${b.datei}, Zeile ${b.zeile}`, teile };
  });
  if (offen.size > 0) fehler.push(`„eigenes“ ist offen bei: ${[...offen].sort().join(", ")}. Welche deiner Konten entsprechen ihnen? Gibt es keines, trag [] ein.`);
  if (fehler.length > 0) throw new SteuernFehler(fehler);

  const mitAbschluss = stapel.some((s) => s.abschluss);
  const imZeitraum = (t: Tag): boolean => stapel.some((s) => s.von <= t && t <= s.bis);
  const laenge = ladeWissen("datev", Math.max(...unterstuetzteJahre("datev"))).wert("belegfeldMax");
  const eigene = q.saetze.filter((s) => imZeitraum(s.datum) && (mitAbschluss || !s.abschluss));
  const ohneAbschluss = q.saetze.filter((s) => s.abschluss && !mitAbschluss).length;
  const eZeilen = eigene.map((s): Zeile => {
    const teile = new Map<string, Cent>();
    for (const [konto, cent] of [[s.soll, s.betragCent], [s.haben, -s.betragCent]] as const) teile.set(wurzel(`E${konto}`), (teile.get(wurzel(`E${konto}`)) ?? 0) + cent);
    return { datum: s.datum, beleg: belegfeld(s.id, laenge), text: s.text, stelle: "", teile };
  });

  const mitglieder = new Map<string, { kanzlei: string[]; eigene: string[] }>();
  const gruppe = (g: string): { kanzlei: string[]; eigene: string[] } => {
    const m = mitglieder.get(g) ?? { kanzlei: [], eigene: [] };
    mitglieder.set(g, m);
    return m;
  };
  for (const k of [...gebraucht].sort()) gruppe(wurzel(`K${k}`)).kanzlei.push(k);
  for (const e of new Set([...eigene.flatMap((s) => [s.soll, s.haben]), ...[...gebraucht].flatMap((k) => z.konten.get(k)?.eigenes ?? [])])) gruppe(wurzel(`E${e}`)).eigene.push(e);
  const je = (zeilen: readonly Zeile[], g: string): Cent => summe(zeilen.map((x) => x.teile.get(g) ?? 0));
  const gruppen = [...mitglieder].map(([g, m]): Kontogruppe => ({ ...m, kanzleiCent: je(kZeilen, g), eigeneCent: je(eZeilen, g) }));

  // Umbuchungen innerhalb einer Gruppe, z. B. von der Bank in die Kasse, lassen sich nicht vergleichen.
  const sichtbar = (zeilen: readonly Zeile[]): Set<Zeile> => new Set(zeilen.filter((x) => zusammen([x]).size > 0));
  const [k, e] = [sichtbar(kZeilen), sichtbar(eZeilen)];
  const intern = kZeilen.length - k.size;
  const arten = [[jeBeleg, jeBeleg], [einzeln, jeBeleg], [jeBeleg, einzeln], [einzeln, einzeln]] as const;
  let gleich = 0;
  for (const art of arten) for (const [b] of paare(k, e, art, (x) => (muster(x) === "" ? "" : `${x[0]?.datum} ${muster(x)}`), false)) gleich += b.length;
  const tag = arten.flatMap((art) => paare(k, e, art, muster, true));
  const nurBeleg = (x: Zeile, i: number): string => x.beleg || `#${i}`;
  const anders = paare(k, e, [nurBeleg, nurBeleg], (x) => x[0]?.beleg ?? "", false);

  const nenne = (g: string): string => {
    const m = gruppe(g);
    return m.kanzlei.length > 0 ? m.kanzlei.join(" + ") : m.eigene.map((x) => namen.get(x) ?? x).join(" + ");
  };
  const zeige = (b: Bund): Vergleichsbuchung => ({
    datum: b[0]?.datum ?? "", beleg: b[0]?.beleg ?? "", text: b[0]?.text ?? "", stelle: b.length > 3 ? `${b[0]?.stelle} und ${b.length - 1} weitere` : b.map((x) => x.stelle).filter(Boolean).join("; "),
    betraege: [...zusammen(b)].map(([g, cent]) => ({ konto: nenne(g), cent })),
  });
  const paar = ([a, b]: [Bund, Bund]): Buchungspaar => ({ kanzlei: zeige(a), eigene: zeige(b) });
  const [aufgehoben, aufgehobenEigene] = [k, e].map((x) => buendle(x, jeBeleg).filter((b) => muster(b) === "").length) as [number, number];
  const rest = (zeilen: Set<Zeile>): Vergleichsbuchung[] => buendle(zeilen, jeBeleg).map(zeige).filter((b) => b.betraege.length > 0).sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
  return {
    gruppen: gruppen.sort((a, b) => (a.kanzlei[0] ?? "~").localeCompare(b.kanzlei[0] ?? "~")), gleich, andererTag: tag.map(paar), anders: anders.map(paar), fehltEigene: rest(k), fehltKanzlei: rest(e),
    hinweise: [
      ...(unbekannt.size > 0 ? [`Diese Konten unter „eigenes“ kommen in deiner Datei nicht vor: ${[...unbekannt].sort().join(", ")}. Entweder ist dort nichts gebucht, oder der Name ist falsch geschrieben.`] : []),
      ...(ohneAbschluss > 0 ? [`${ohneAbschluss} deiner Abschlussbuchungen sind nicht verglichen, weil kein Stapel der Kanzlei als Abschluss gekennzeichnet ist.`] : []),
      ...(intern > 0 ? [`${intern} ${intern === 1 ? "Buchung" : "Buchungen"} der Kanzlei zwischen Konten, die bei dir ein einziges sind, z. B. Bank und Kasse, sind nicht verglichen.`] : []),
      ...(aufgehoben + aufgehobenEigene > 0 ? [`${aufgehoben + aufgehobenEigene} ${aufgehoben + aufgehobenEigene === 1 ? "Beleg ist" : "Belege sind"} am selben Tag gebucht und wieder aufgehoben, bei der Kanzlei ${aufgehoben}, bei dir ${aufgehobenEigene}. Sie ändern keine Summe und sind nicht einzeln genannt.`] : []),
      ...(q.art === "euer" && q.fehlt.length > 0 ? [`In deinen Buchungen fehlt, was keine Zahlung ist: ${q.fehlt.map((f) => f.name).filter((n, i, alle) => alle.indexOf(n) === i).join(", ")}. Bucht die Kanzlei das, steht es unter „fehlt bei dir“.`] : []),
      ...(q.zwischenstand ? ["Deine Seite ist ein Zwischenstand ohne Abschlussbuchungen."] : []),
    ],
  };
}
