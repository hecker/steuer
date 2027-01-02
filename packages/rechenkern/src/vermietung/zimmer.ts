import { plusMonate, spaeterer, tag, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import type { Vermietung, Zuordnung } from "./format.ts";
import type { Zimmer } from "./zimmer-format.ts";

export const ZIMMER_NICHT_UNTERSTUETZT: readonly string[] = [
  "Einzelne Zimmer: gemeinsam mit anderen als dem Ehepartner vermieten, Zimmer im Ausland, degressive Abschreibung, Denkmal, und eine gemietete Wohnung, die du ganz untervermietest",
];

export interface Bruch {
  zaehler: bigint;
  nenner: bigint;
}
/** Teil der Kosten, der zur Vermietung gehört, je Zuordnung */
export type Anteile = Record<Zuordnung, Bruch>;

const GANZ: Bruch = { zaehler: 1n, nenner: 1n };
const plus = (a: Bruch, b: Bruch): Bruch => ({ zaehler: a.zaehler * b.nenner + b.zaehler * a.nenner, nenner: a.nenner * b.nenner });

const dauer = (z: Zimmer): number => tageZwischen(z.von, z.bis) + 1;
const ohneMieter = (z: Zimmer): number => dauer(z) - summe(z.belegung.map((b) => b.tage));

/** Kosten wie Miete und Zinsen entstehen jeden Tag gleich. Deshalb wird jeder Tag für sich nach Personen geteilt. Ohne Mieter gehören die Räume ganz zum Wohnen. */
function gemeinsameRaeume(z: Zimmer): Bruch {
  const tage = z.belegung.map((b) => ({ zaehler: BigInt(b.tage * b.mieter), nenner: BigInt(b.mieter + b.bewohner) })).reduce(plus, { zaehler: 0n, nenner: 1n });
  return { zaehler: tage.zaehler, nenner: tage.nenner * BigInt(dauer(z)) };
}

/**
 * Beim Zimmer zählt die Fläche des Zimmers ganz oder nach Zeit, gemeinsame Räume nach Personen (BFH vom 22.01.2013, IX R 19/11).
 * Der Teil für die ganze Wohnung ist beides zusammen, geteilt durch ihre Fläche.
 */
export function kostenAnteile({ flaeche, zimmer }: Pick<Vermietung, "flaeche" | "zimmer">, zeitanteil: { zaehler: number; nenner: number }): Anteile {
  const zeit = { zaehler: BigInt(zeitanteil.zaehler), nenner: BigInt(zeitanteil.nenner) };
  const nachFlaeche = (f: number, b: Bruch): Bruch => ({ zaehler: BigInt(f) * b.zaehler, nenner: BigInt(flaeche.gesamt) * b.nenner });
  const raum = nachFlaeche(flaeche.vermietet, zeit);
  if (!zimmer) return { vermietet: GANZ, wohnung: zeit, gemeinschaft: GANZ, gemeinsam: raum };
  const gemeinschaft = gemeinsameRaeume(zimmer);
  return { vermietet: GANZ, wohnung: zeit, gemeinschaft, gemeinsam: plus(raum, nachFlaeche(zimmer.gemeinsam, gemeinschaft)) };
}

/** Deine Miete für volle Monate. Beginnt oder endet die Vermietung mitten im Monat, zählen dort nur ihre Tage. */
export function mieteImZeitraum(z: Zimmer, jahr: number, jeMonat: Cent, vonMonat: number, bisMonat: number): Cent {
  let cent = 0;
  for (let m = vonMonat; m <= bisMonat; m++) {
    const erster = tag(jahr, m, 1);
    const imMonat = tageZwischen(erster, plusMonate(erster, 1));
    const letzter = tag(jahr, m, imMonat);
    cent += anteil(jeMonat, tageZwischen(spaeterer(erster, z.von), z.bis < letzter ? z.bis : letzter) + 1, imMonat);
  }
  return cent;
}

const prozent = ({ zaehler, nenner }: Bruch): string => {
  const hundertstel = Number((zaehler * 20_000n + nenner) / (2n * nenner));
  return `${Math.trunc(hundertstel / 100)},${String(hundertstel % 100).padStart(2, "0")}`;
};
const qm = (f: number): string => `${Math.trunc(f / 100)},${String(f % 100).padStart(2, "0")} m²`;

export interface ZimmerErgebnis {
  wohnung: Zimmer["wohnung"];
  von: string;
  bis: string;
  /** Teil der Kosten für das Zimmer, für gemeinsame Räume und für die ganze Wohnung, in Prozent */
  prozent: { zimmer: string; gemeinschaft: string; wohnung: string };
  /** Bis zu dieser Grenze kann das Finanzamt auf die Steuer verzichten (R 21.2 Abs. 1 EStR). */
  kleineEinnahmen: { grenzeCent: Cent; moeglich: boolean };
  /** nur bei einer gemieteten Wohnung: eine Zahl statt der Zeilen der Anlage V */
  untervermietung: { formular: "Anlage V-Sonstige"; zeile: number | null; kennzahlA: string | null; kennzahlB: string | null; eintragenEuro: number | null } | null;
}

export function zimmerErgebnis(z: Zimmer, anteile: Anteile, einnahmen: Cent, ueberschuss: Cent, wissen: Wissen): ZimmerErgebnis {
  const grenzeCent = wissen.wert("zimmerKleineEinnahmen");
  const [a, b] = (["untervermietungA", "untervermietungB"] as const).map((s) => wissen.datei.zeilen[s]);
  const belegt = a?.status === "belegt" && b?.status === "belegt";
  return {
    wohnung: z.wohnung, von: z.von, bis: z.bis,
    prozent: { zimmer: prozent(anteile.wohnung), gemeinschaft: prozent(anteile.gemeinschaft), wohnung: prozent(anteile.gemeinsam) },
    kleineEinnahmen: { grenzeCent, moeglich: z.voruebergehend && einnahmen > 0 && einnahmen <= grenzeCent },
    untervermietung: z.wohnung === "gemietet" ? {
      formular: "Anlage V-Sonstige", zeile: belegt ? a.zeile : null, kennzahlA: (belegt && a.kennzahl) || null, kennzahlB: (belegt && b.kennzahl) || null,
      eintragenEuro: belegt ? Math.floor(ueberschuss / 100) || 0 : null,
    } : null,
  };
}

const tageText = (n: number): string => (n === 1 ? "1 Tag" : `${n} Tage`);

export const zimmerText = (v: Pick<Vermietung, "flaeche">, z: Zimmer, anteile: Anteile): string[] => [
  `Gemeinsame Räume zählen Tag für Tag nach Personen: ${[...z.belegung.map((b) => `${tageText(b.tage)} mit ${b.mieter} von ${b.mieter + b.bewohner} Personen als Mieter oder Gast`), ...(ohneMieter(z) > 0 ? [`${tageText(ohneMieter(z))} ohne`] : [])].join(", ")}. Zusammen sind das ${prozent(anteile.gemeinschaft)} % (Teilung nach Personen: BFH vom 22.01.2013, IX R 19/11).`,
  `Kosten der ganzen Wohnung: Zimmer ${qm(v.flaeche.vermietet)} zu ${prozent(anteile.wohnung)} %, gemeinsame Räume ${qm(z.gemeinsam)} zu ${prozent(anteile.gemeinschaft)} %, geteilt durch ${qm(v.flaeche.gesamt)}. Zur Vermietung gehören ${prozent(anteile.gemeinsam)} %.`,
];

/** Wer nur vorübergehend vermietet, muss bei einem Verlust zeigen, dass insgesamt ein Überschuss bleibt. */
export function pruefeZimmerverlust(z: Zimmer, e: ZimmerErgebnis, einnahmen: Cent, ueberschuss: Cent, prognosePositiv: boolean): void {
  if (!z.voruebergehend || ueberschuss >= 0 || prognosePositiv) return;
  const verlust = `zimmer: Die Rechnung ergibt einen Verlust von ${alsText(-ueberschuss)}, und du vermietest nur vorübergehend. Ein solcher Verlust zählt nur, wenn die Vermietung insgesamt mehr einbringt als sie kostet (BMF-Schreiben vom 08.10.2004, Rn. 5). Das prüft das Programm nicht.`;
  throw new SteuernFehler(e.kleineEinnahmen.moeglich
    ? `${verlust} Für dich gibt es aber eine Vereinfachung: Deine Einnahmen von ${alsText(einnahmen)} liegen nicht über ${alsText(e.kleineEinnahmen.grenzeCent)} im Jahr. Bist du einverstanden, kann das Finanzamt auf die Steuer dafür verzichten (R 21.2 Abs. 1 EStR). Dann zählen weder Einnahmen noch Kosten, auch der Verlust nicht, und diese Datei gehört nicht zur Einkommensteuer. Einen Anspruch darauf gibt es nicht. Frag das Finanzamt. Willst du den Verlust abziehen, wende dich an eine Steuerberatung.`
    : `${verlust} Bitte an eine Steuerberatung wenden.`);
}

/** In der Datei für mehrere Objekte trägt jede Person nur ihren Anteil ein. Ohne `anteile` gehört alles einer Person. */
export function eintragshinweis(u: NonNullable<ZimmerErgebnis["untervermietung"]>, anteile: readonly { name: string; eintragenEuro: number | null; kennzahl: string | null }[] = []): string {
  if (u.zeile === null) return "Die Zeile für Untervermietung in der Anlage V-Sonstige ist für dieses Jahr noch offen: Den amtlichen Vordruck haben wir nicht geprüft.";
  const eintrag = anteile.length > 0
    ? `${anteile.map((a) => `${a.name} ${a.eintragenEuro} € (Kennzahl ${a.kennzahl})`).join(", ")}.`
    : `${u.eintragenEuro} €. Kennzahl ${u.kennzahlA}, bei einem Paar ${u.kennzahlB} für Person B.`;
  return `Untervermietung gehört in die Anlage V-Sonstige, nicht in die Anlage V: Zeile ${u.zeile}, nur der Überschuss oder Verlust, ${eintrag} Heb die Aufstellung oben auf, das Finanzamt kann danach fragen.`;
}

export function zimmerHinweise(z: Zimmer, e: ZimmerErgebnis, mitGaesten: boolean, einnahmen: Cent): string[] {
  const grenze = alsText(e.kleineEinnahmen.grenzeCent);
  const ganzesJahr = z.von.endsWith("-01-01") && z.bis.endsWith("-12-31");
  const klein = e.kleineEinnahmen.moeglich
    ? `Kleine Einnahmen: Du vermietest nur vorübergehend, und die Einnahmen von ${alsText(einnahmen)} liegen nicht über ${grenze} im Jahr. Dann kann das Finanzamt auf die Steuer dafür verzichten, wenn du einverstanden bist (R 21.2 Abs. 1 EStR). Dann zählen weder die Einnahmen noch die Kosten, auch kein Verlust. Einen Anspruch darauf gibt es nicht. Hast du mehrere Zimmer vermietet, zählen alle Einnahmen zusammen. Das Programm rechnet hier ohne diese Vereinfachung. Nimmst du sie, gehört diese Datei nicht zur Einkommensteuer.`
    : einnahmen > e.kleineEinnahmen.grenzeCent
      ? !z.voruebergehend ? null : `Kleine Einnahmen: Die Vereinfachung bis ${grenze} im Jahr passt nicht, die Einnahmen sind höher (R 21.2 Abs. 1 EStR). Dann zählt alles, nicht nur der Teil darüber.`
      : einnahmen > 0 ? `Kleine Einnahmen: Die Vereinfachung bis ${grenze} im Jahr gibt es nur, wenn du vorübergehend vermietest (R 21.2 Abs. 1 EStR). Du hast „voruebergehend“ mit false beantwortet.` : null;
  return [
    ...(klein ? [klein] : []),
    ...(z.wohnung === "gemietet" ? ["Erlaubnis: Wer zur Miete wohnt, braucht für eine Untervermietung die Erlaubnis des Vermieters (§§ 540 und 553 BGB), auch für ein einzelnes Zimmer und für Gäste. Ob du sie hast, prüft das Programm nicht."] : []),
    ...(ganzesJahr ? [] : [`Zeitraum: Vermietet war vom ${tagAlsText(z.von)} bis ${tagAlsText(z.bis)}. Trag laufende Kosten nur für diese Zeit ein, von einer Jahresrechnung nur den Teil dafür. Das Programm kürzt sie nicht.${z.wohnung === "gemietet" ? " Nur deine Miete mit „vonMonat“ und „bisMonat“ rechnet es im ersten und letzten Monat auf die Tage um." : ""}`]),
    ...(mitGaesten ? ["Gemeinsame Räume bei Gästen: Für feste Mieter ist die Teilung nach Personen entschieden. Für Gäste, die nur Tage bleiben, haben wir keine amtliche Aussage gefunden. Das Programm teilt jeden Tag für sich. An Tagen ohne Gast gehören Küche, Bad und Flur ganz zu deinem Wohnen."] : [
      ...(ohneMieter(z) > 0 ? [`Leerstand: ${ohneMieter(z) === 1 ? "An 1 Tag" : `An ${ohneMieter(z)} Tagen`} war kein Mieter da. Das Zimmer zählt auch dann, wenn du weiter jemanden gesucht hast (BFH vom 22.01.2013, IX R 19/11). Küche, Bad und Flur gehören an diesen Tagen ganz zu deinem Wohnen. Das folgt aus der Teilung nach Personen, ausdrücklich steht es nicht in dem Urteil.`] : []),
      "Umsatzsteuer: Die Miete ist steuerfrei, wenn das Zimmer für mehr als sechs Monate vermietet werden soll (§ 4 Nr. 12 UStG, UStAE Abschnitt 4.12.9). Bei kürzerer Vermietung ist sie es meist nicht. Dann zählt sie für die Grenze als Kleinunternehmer mit.",
      "Hast du über ein Portal aus dem Ausland vermietet, schuldest du auf seine Gebühr meist selbst Umsatzsteuer, auch als Kleinunternehmer (§ 13b UStG). Das rechnet „ustva“ aus einer Buchungsdatei.",
    ]),
    ...(z.moebel.some((m) => m.nutzungsdauerJahre !== null) ? ["Möbel: Die Nutzungsdauer kommt von dir. Das Programm prüft sie nicht."] : []),
    ...(z.wohnung === "eigentum" ? [`Abschreibung: Sie rechnet mit den ursprünglichen Kosten. „bisherAbgeschrieben“ enthält auch die Jahre, in denen du das Zimmer selbst genutzt hast, obwohl du dafür nichts abziehen konntest (H 7.4 EStH, „Umwidmung“).${ganzesJahr ? "" : " Abziehbar ist sie nur für die Tage der Vermietung."}`, "Verkauf: Verkaufst du innerhalb von zehn Jahren nach dem Kauf, kann der Gewinn für das vermietete Zimmer steuerpflichtig sein, auch wenn du sonst selbst dort wohnst (§ 23 EStG, BFH, IX R 20/21)."] : []),
    ...(e.untervermietung ? [
      eintragshinweis(e.untervermietung),
      ...(mitGaesten ? ["Ob bei einer gemieteten Wohnung für Gäste auch die Anlage V-FeWo nötig ist, haben wir nicht amtlich gefunden. Frag beim Finanzamt nach."] : []),
    ] : []),
  ];
}
