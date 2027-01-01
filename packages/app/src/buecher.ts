/** Bücher einer GmbH, UG oder Holding: sucht die passenden Dateien im Ordner und merkt sich, was der Rechenkern daraus macht. */
import { type Buecher, SteuernFehler, type Tag, berechneBuecher, leseJahresdateien, monatsstand } from "@steuern/rechenkern";
import { Lesefehler, dateistand, liesText } from "@steuern/umgebung";
import { type Abschlussdatei, type Bestand, type Betrieb, type Datei, type Holding, type Kaputt, ordnerVon } from "./daten.ts";

/** Dateien mit Büchern. Eine Holdingdatei zählt auch, wenn nur die Werte zum 31.12. noch fehlen. */
export type Buchfuehrend = Betrieb | Holding | (Kaputt & { laufend: NonNullable<Kaputt["laufend"]> });

export const fuehrtBuecher = (d: Datei): d is Buchfuehrend =>
  d.art === "holding" || (d.art === "betrieb" && ["gmbh", "ug"].includes(d.buchhaltung.firma.rechtsform)) || (d.art === "kaputt" && d.laufend !== null);
const kopf = (d: Buchfuehrend): { jahr: number; firma: string } => (d.art === "kaputt" ? d.laufend : d);

/** Die Dateien eines Jahres oder der Grund, warum es sie nicht gibt */
export type Quelle = { pfade: string[]; fehlt: null } | { pfade: null; fehlt: string };

/**
 * Die Abschlussdatei nennt keine Firma. Sie gehört nur dann sicher zu einer Buchungsdatei, wenn es für das Jahr
 * von beiden genau eine gibt: im selben Ordner oder, wenn dort keine liegt, im ganzen Ordner.
 */
export function quelleVon({ dateien, abschlussdateien }: Bestand, d: Buchfuehrend): Quelle {
  if (d.art !== "betrieb") return { pfade: [d.pfad], fehlt: null };
  const hier = (x: Datei | Abschlussdatei): boolean => ordnerVon(x.pfad) === ordnerVon(d.pfad);
  const desJahres = abschlussdateien.filter((a) => a.jahr === d.jahr);
  const bereich = desJahres.some(hier) ? hier : () => true;
  const passend = desJahres.filter(bereich);
  const firmen = dateien.filter((x) => x.art === "betrieb" && fuehrtBuecher(x) && x.jahr === d.jahr && bereich(x));
  const [eine] = passend;
  if (!eine) return { pfade: null, fehlt: `Es fehlt die Abschlussdatei für ${d.jahr}. Sie nennt unter anderem die Anfangswerte der Konten. Das Format steht in docs/abschlussdatei.md.` };
  if (passend.length > 1) return { pfade: null, fehlt: `Für ${d.jahr} gibt es mehrere Abschlussdateien: ${passend.map((a) => a.pfad).join(", ")}. Die App rät nicht, welche gilt. Leg jede Firma in einen eigenen Ordner.` };
  if (firmen.length > 1) return { pfade: null, fehlt: `Die Abschlussdatei ${eine.pfad} könnte zu mehreren Buchungsdateien gehören: ${firmen.map((x) => x.pfad).join(", ")}. Leg jede Firma in einen eigenen Ordner.` };
  return { pfade: [d.pfad, eine.pfad], fehlt: null };
}

/** Dieselbe Firma ein Jahr früher. null: gibt es nicht oder nicht eindeutig */
function vorjahrVon(bestand: Bestand, d: Buchfuehrend): string[] | null {
  const { jahr, firma } = kopf(d);
  const frueher = bestand.dateien.filter((x): x is Betrieb | Holding => fuehrtBuecher(x) && x.art !== "kaputt" && x.jahr === jahr - 1 && x.firma === firma && (x.art === "holding") === (d.art !== "betrieb"));
  return frueher.length === 1 && frueher[0] ? quelleVon(bestand, frueher[0]).pfade : null;
}

export interface Ergebnis {
  buecher: Buecher | null;
  fehler: readonly string[];
  /** Warum die Dateien des Vorjahres nicht zum Anfang dieses Jahres passen */
  vorjahrFalsch: readonly string[];
}

/** Gilt, solange sich keine der Dateien ändert. */
const speicher = new Map<string, Ergebnis>();
const HOECHSTENS = 200;

export function ladeBuecher(bestand: Bestand, d: Buchfuehrend, stand: Tag | null): Ergebnis {
  const quelle = quelleVon(bestand, d);
  if (quelle.pfade === null) return { buecher: null, fehler: [quelle.fehlt], vorjahrFalsch: [] };
  const davor = vorjahrVon(bestand, d);
  const zeichen = (pfade: readonly string[]): string[][] => pfade.map((p) => [p, String(dateistand(bestand.wurzel, p))]);
  const schluessel = JSON.stringify([bestand.wurzel, stand, zeichen(quelle.pfade), zeichen(davor ?? [])]);
  const bekannt = speicher.get(schluessel);
  if (bekannt) return bekannt;
  const ergebnis = rechne(bestand.wurzel, quelle.pfade, davor, stand);
  if (speicher.size >= HOECHSTENS) speicher.clear();
  speicher.set(schluessel, ergebnis);
  return ergebnis;
}

function rechne(wurzel: string, pfade: readonly string[], davor: readonly string[] | null, stand: Tag | null): Ergebnis {
  const lies = (liste: readonly string[]): string[] => liste.map((p) => liesText(wurzel, p).text);
  const fehlertext = (fehler: unknown): readonly string[] => {
    if (fehler instanceof SteuernFehler) return fehler.meldungen;
    if (fehler instanceof Lesefehler) return [fehler.message];
    throw fehler;
  };
  try {
    const jahr = leseJahresdateien(lies(pfade), { laufend: stand !== null });
    let vorjahrFalsch: readonly string[] = [];
    if (davor) {
      try {
        return { buecher: berechneBuecher(jahr, { stand, vorjahr: leseJahresdateien(lies(davor)) }), fehler: [], vorjahrFalsch };
      } catch (fehler) {
        // Liegt es an diesem Jahr, bricht auch die Rechnung ohne Vorjahr ab und nennt den Grund.
        vorjahrFalsch = fehlertext(fehler);
      }
    }
    return { buecher: berechneBuecher(jahr, { stand }), fehler: [], vorjahrFalsch };
  } catch (fehler) {
    return { buecher: null, fehler: fehlertext(fehler), vorjahrFalsch: [] };
  }
}

/** „2026“ ist das ganze Jahr, „2026-09“ der Stand am Monatsende. undefined: gibt es nicht */
export function standAus(d: Buchfuehrend, heute: Tag, wunsch: string | null): string | undefined {
  const jahr = String(kopf(d).jahr);
  if (wunsch !== null) return wunsch === jahr || (new RegExp(`^${jahr}-(0[1-9]|1[0-2])$`).test(wunsch)) ? wunsch : undefined;
  if (heute > `${jahr}-12-31`) return jahr;
  // Im laufenden Jahr der letzte volle Monat, im Januar der Januar selbst
  const monat = heute < `${jahr}-02-01` ? 1 : Number(heute.slice(5, 7)) - 1;
  return `${jahr}-${String(monat).padStart(2, "0")}`;
}

/** Monate, die schon begonnen haben */
export const monateBis = (d: Buchfuehrend, heute: Tag): string[] => Array.from({ length: 12 }, (_, i) => `${kopf(d).jahr}-${String(i + 1).padStart(2, "0")}`).filter((m, i) => i === 0 || `${m}-01` <= heute);

export const tagVon = (stand: string): Tag | null => (stand.length === 4 ? null : monatsstand(stand));
export const jahrVonDatei = (d: Buchfuehrend): number => kopf(d).jahr;
