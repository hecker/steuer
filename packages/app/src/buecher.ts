/** Bücher einer GmbH, UG oder Holding: sucht die passenden Dateien im Ordner und merkt sich, was der Rechenkern daraus macht. */
import { type Buecher, type Schaetzung, SteuernFehler, type Tag, berechneBuecher, istGruendungsjahr, leseJahresdateien, monatsstand, trenneSchaetzungen } from "@steuern/rechenkern";
import { Lesefehler, dateistand, liesText } from "@steuern/umgebung";
import { type Bestand, type Betrieb, type Datei, type Holding, type Kaputt, ordnerVon } from "./daten.ts";

/** Dateien mit Büchern. Eine Holdingdatei zählt auch, wenn nur die Werte zum 31.12. noch fehlen. */
export type Buchfuehrend = Betrieb | Holding | (Kaputt & { laufend: NonNullable<Kaputt["laufend"]> });

const istGesellschaft = (d: Datei): d is Betrieb => d.art === "betrieb" && ["gmbh", "ug"].includes(d.buchhaltung.firma.rechtsform);
/** Im Jahr der Gründung gibt es noch keine Bücher, siehe BUECHER_NICHT_UNTERSTUETZT. */
export const fuehrtBuecher = (d: Datei): d is Buchfuehrend =>
  (d.art === "holding" && d.abschluss.gruendung === null) || (istGesellschaft(d) && d.buchhaltung.firma.gruendung?.slice(0, 4) !== String(d.jahr)) || (d.art === "kaputt" && d.laufend !== null);
const kopf = (d: Buchfuehrend): { jahr: number; firma: string } => (d.art === "kaputt" ? d.laufend : d);

/** Die Dateien eines Jahres oder der Grund, warum es sie nicht gibt. Die Abschlussdatei steht an zweiter Stelle. */
export type Quelle = { pfade: string[]; fehlt: null } | { pfade: null; fehlt: string };

/**
 * Die Abschlussdatei nennt keine Firma. Deshalb nimmt die App sie nur, wenn im Ordner der Buchungsdatei für das Jahr
 * von beiden genau eine liegt. Auch fehlerhafte und unlesbare Dateien und solche ohne Format zählen, wenn ihr Inhalt dazu passt: Sie können zu einer zweiten Firma gehören.
 */
export function quelleVon({ dateien, abschlussdateien, unlesbar, ohneFormat }: Bestand, d: Buchfuehrend): Quelle {
  if (d.art !== "betrieb") return { pfade: [d.pfad], fehlt: null };
  const hier = (pfad: string): boolean => ordnerVon(pfad) === ordnerVon(d.pfad);
  const vielleicht = (jahr: number | null): boolean => jahr === null || jahr === d.jahr;
  const alle = abschlussdateien.filter((a) => vielleicht(a.jahr)).map((a) => a.pfad);
  const passend = alle.filter(hier);
  const [eine] = passend;
  const namenlos = ohneFormat.filter(hier);
  const ohne = `Ohne erkennbares Format: ${namenlos.join(", ")}. Gehört so eine Datei zu deinen Büchern, prüf die Zeile „format“. Gehört sie nicht dazu, leg sie in einen anderen Ordner.`;
  const rat = "Leg jede Firma in einen eigenen Ordner.";
  if (!eine) {
    return { pfade: null, fehlt: alle.length === 0
      ? `Es fehlt die Abschlussdatei für ${d.jahr}. Sie nennt unter anderem die Anfangswerte der Konten. Das Format steht in docs/abschlussdatei.md.${namenlos.length > 0 ? ` ${ohne}` : ""}`
      : `Im Ordner der Buchungsdatei fehlt die Abschlussdatei für ${d.jahr}. In einem anderen Ordner liegt: ${alle.join(", ")}. Die App nimmt sie nicht, denn sie kann zu einer anderen Firma gehören. Gehört sie zu dieser, leg sie neben ${d.pfad}.${namenlos.length > 0 ? ` ${ohne}` : ""}` };
  }
  if (passend.length > 1) return { pfade: null, fehlt: `Für ${d.jahr} gibt es mehrere Abschlussdateien: ${passend.join(", ")}. Die App rät nicht, welche gilt. ${rat}` };
  const firmen = dateien.filter((x) => hier(x.pfad) && (x.art === "kaputt" ? x.vielleichtBuchungen !== null && vielleicht(x.vielleichtBuchungen.jahr) : istGesellschaft(x) && x.jahr === d.jahr));
  if (firmen.length > 1) {
    const kaputt = firmen.filter((x) => x.art === "kaputt").map((x) => x.pfad);
    return { pfade: null, fehlt: `Die Abschlussdatei ${eine} könnte zu mehreren Buchungsdateien gehören: ${firmen.map((x) => x.pfad).join(", ")}.${kaputt.length > 0 ? ` Nicht auswerten lässt sich: ${kaputt.join(", ")}.` : ""} ${rat}` };
  }
  const fraglich = unlesbar.filter(hier);
  if (fraglich.length > 0) return { pfade: null, fehlt: `Neben der Abschlussdatei ${eine} liegen Dateien, die sich nicht lesen lassen: ${fraglich.join(", ")}. Gehören sie zu einer zweiten Firma, wäre die Zuordnung falsch. ${rat}` };
  if (namenlos.length > 0) return { pfade: null, fehlt: `Ob die Abschlussdatei ${eine} zu ${d.pfad} gehört, ist nicht sicher. ${ohne}` };
  return { pfade: [d.pfad, eine], fehlt: null };
}

/** Dieselbe Firma ein Jahr früher, auch das Jahr der Gründung. null: gibt es nicht oder nicht eindeutig */
function vorjahrVon(bestand: Bestand, d: Buchfuehrend): string[] | null {
  const { jahr, firma } = kopf(d);
  const frueher = bestand.dateien.filter((x): x is Betrieb | Holding => (x.art === "holding" || istGesellschaft(x)) && x.jahr === jahr - 1 && x.firma === firma && (x.art === "holding") === (d.art !== "betrieb"));
  return frueher.length === 1 && frueher[0] ? quelleVon(bestand, frueher[0]).pfade : null;
}

export interface Ergebnis {
  buecher: Buecher | null;
  fehler: readonly string[];
  /** Warum die Dateien des Vorjahres nicht zum Anfang dieses Jahres passen */
  vorjahrFalsch: readonly string[];
  /** Geschätzte Angaben aus allen Dateien, die in diese Zahlen eingehen */
  schaetzungen: readonly (Schaetzung & { pfad: string })[];
}

/** Gilt, solange sich keine der Dateien ändert. */
const speicher = new Map<string, Ergebnis>();
const HOECHSTENS = 200;

export function ladeBuecher(bestand: Bestand, d: Buchfuehrend, stand: Tag | null): Ergebnis {
  const quelle = quelleVon(bestand, d);
  if (quelle.pfade === null) return { buecher: null, fehler: [quelle.fehlt], vorjahrFalsch: [], schaetzungen: [] };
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
  const schaetzungen: (Schaetzung & { pfad: string })[] = [];
  const lies = (liste: readonly string[]): string[] => liste.map((pfad) => {
    const getrennt = trenneSchaetzungen(liesText(wurzel, pfad).text);
    schaetzungen.push(...getrennt.schaetzungen.map((s) => ({ ...s, pfad })));
    return getrennt.text;
  });
  const fehlertext = (fehler: unknown): readonly string[] => {
    if (fehler instanceof SteuernFehler) return fehler.meldungen;
    if (fehler instanceof Lesefehler) return [fehler.message];
    throw fehler;
  };
  try {
    const jahr = leseJahresdateien(lies(pfade), { laufend: stand !== null });
    let vorjahrFalsch: readonly string[] = [];
    if (davor) {
      const eigene = [...schaetzungen];
      try {
        const vorjahr = leseJahresdateien(lies(davor));
        // Aus dem Jahr der Gründung geht nichts in diese Zahlen ein, auch keine Schätzung.
        if (istGruendungsjahr(vorjahr)) return { buecher: berechneBuecher(jahr, { stand, nachGruendung: true }), fehler: [], vorjahrFalsch, schaetzungen: eigene };
        return { buecher: berechneBuecher(jahr, { stand, vorjahr }), fehler: [], vorjahrFalsch, schaetzungen };
      } catch (fehler) {
        // Liegt es an diesem Jahr, bricht auch die Rechnung ohne Vorjahr ab und nennt den Grund.
        vorjahrFalsch = fehlertext(fehler);
      }
    }
    return { buecher: berechneBuecher(jahr, { stand }), fehler: [], vorjahrFalsch, schaetzungen };
  } catch (fehler) {
    return { buecher: null, fehler: fehlertext(fehler), vorjahrFalsch: [], schaetzungen };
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
