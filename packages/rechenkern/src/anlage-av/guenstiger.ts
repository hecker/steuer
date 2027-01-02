import { auf, ab } from "../einkommensteuer/runden.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { type AnlageAv, teileVorteilAuf } from "./anlage-av.ts";

/** Was die Günstigerprüfung aus einer Rechnung der Einkommensteuer braucht. Die Zulage ist noch nicht dabei. */
export interface Steuerstand {
  tariflicheSteuerCent: Cent;
  /** Festzusetzen, mit Kindergeld und fester Steuer auf Kapitalerträge */
  festzusetzenCent: Cent;
  kinder: readonly { name: string; ersparnisCent: Cent; kindergeldCent: Cent; freibetragBesser: boolean }[];
  kapitalImTarif: boolean;
}

/** Ergebnis der Günstigerprüfung in der Einkommensteuer */
export interface AvEntscheidung {
  guenstiger: "abzug" | "zulage";
  /** In vollen Euro, so wie gerechnet. Ohne Abzug 0 */
  abzugCent: Cent;
  /** Kommt beim Abzug zur Steuer. Ohne Abzug 0 */
  zulageCent: Cent;
  ersparnisCent: Cent;
  zusaetzlichCent: Cent;
  aufteilung: { name: string; betragCent: Cent }[] | null;
}

/** Abzug und Zulage, wie sie in die Rechnung der Einkommensteuer gehen: volle Euro, zu Gunsten des Menschen */
export const avWerte = (av: AnlageAv): { abzugCent: Cent; zulageCent: Cent } => ({ abzugCent: auf(av.abzugCent), zulageCent: ab(av.zulageCent) });

/**
 * Abzug oder Zulage (§ 10a Abs. 2 EStG), bei Paaren gemeinsam (BMF-Schreiben vom 05.10.2023, Rn. 108 bis 110).
 * Ob dabei die tarifliche oder die festzusetzende Steuer zählt und in welcher Reihenfolge die Kinderfreibeträge geprüft werden, ist nicht geregelt. Kommt es darauf an, bricht die Rechnung ab.
 */
export function pruefeGuenstiger(av: AnlageAv, ohne: Steuerstand, mit: Steuerstand): AvEntscheidung {
  const ersparnisCent = ohne.festzusetzenCent - mit.festzusetzenCent;
  const besser = (ersparnis: Cent): boolean => ersparnis > av.zulageCent;
  const unklar = (grund: string): SteuernFehler => new SteuernFehler(`Zulage und Steuerabzug für die Altersvorsorge liegen zu nah beieinander oder hängen von einer Regel ab, die nicht amtlich geklärt ist: ${grund} Der Abzug spart ${alsText(ersparnisCent)}, die Zulage beträgt ${alsText(av.zulageCent)}. Das wird nicht unterstützt. Bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.`);
  if (ohne.kapitalImTarif !== mit.kapitalImTarif) throw unklar("Mit dem Abzug wäre für die Kapitalerträge der normale Tarif besser, ohne ihn der feste Satz, oder umgekehrt.");
  const tarif = (s: Steuerstand): Cent => s.tariflicheSteuerCent + summe(s.kinder.map((k) => (k.freibetragBesser ? k.kindergeldCent : 0)));
  // Wechselt ein Kind zwischen Freibetrag und Kindergeld, begrenzen diese Beträge, was eine andere Reihenfolge ändern könnte.
  const gewechselt = mit.kinder.filter((k) => k.freibetragBesser !== ohne.kinder.find((x) => x.name === k.name)?.freibetragBesser);
  const abstand = (s: Steuerstand): Cent => summe(s.kinder.filter((k) => gewechselt.some((x) => x.name === k.name)).map((k) => Math.abs(k.ersparnisCent - k.kindergeldCent)));
  if (besser(ersparnisCent - abstand(mit)) !== besser(ersparnisCent + abstand(ohne))) throw unklar("Es kommt darauf an, ob zuerst die Kinderfreibeträge oder zuerst die Altersvorsorge verglichen werden.");
  if (besser(tarif(ohne) - tarif(mit)) !== besser(ersparnisCent)) throw unklar("Es kommt darauf an, ob die Steuer vor oder nach den Ermäßigungen zählt, z. B. für Handwerker oder Gewerbesteuer.");
  const abzug = besser(ersparnisCent);
  const zusaetzlichCent = abzug ? ersparnisCent - ab(av.zulageCent) : 0;
  const eindeutig = av.personen.every((p) => p.recht === null || p.berechtigung === "mittelbar" || p.beitragCent === 0 || p.gefoerdertCent > 0);
  return { guenstiger: abzug ? "abzug" : "zulage", ...(abzug ? avWerte(av) : { abzugCent: 0, zulageCent: 0 }), ersparnisCent, zusaetzlichCent, aufteilung: eindeutig ? teileVorteilAuf(zusaetzlichCent, av.personen) : null };
}
