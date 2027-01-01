/** Vorlage für den Antrag (§ 1 Abs. 1 StAuskV). Alle Aussagen zum Fall kommen wörtlich aus der Datei. Der Mensch prüft, ergänzt und sendet selbst. */
import { tagAlsText } from "../gemeinsam/datum.ts";
import { alsText } from "../gemeinsam/geld.ts";
import type { Gegenstandswert } from "./auskunft.ts";
import { AUSKUNFT_STEUERN, type Antragsteller, type Auskunftsdatei } from "./format.ts";

const ROLLE = { einbringend: ", bringt ein", uebernehmend: ", übernimmt" } as const;

const person = (a: Antragsteller): string[] => [
  `Antragsteller: ${a.name}${a.rolle ? ROLLE[a.rolle] : ""}`,
  `  ${a.art === "person" ? "Wohnsitz oder gewöhnlicher Aufenthalt" : "Sitz oder Ort der Geschäftsleitung"}: [Anschrift eintragen]`,
  "  Steuernummer: [eintragen, soweit vorhanden]",
];

/** "A, B und C" */
const aufzaehlung = (teile: readonly string[]): string => (teile.length < 2 ? teile.join("") : `${teile.slice(0, -1).join(", ")} und ${teile.at(-1)}`);

/** Zwischen zwei Absätzen steht eine leere Zeile. */
const getrennt = (absaetze: readonly string[]): string[] => absaetze.flatMap((x, i) => (i > 0 ? ["", x] : [x]));

/** Eine Gesellschaft und mehrere Beteiligte schreiben „wir“. */
const alsWir = (d: Auskunftsdatei): boolean => d.antragsteller.some((a) => a.art === "gesellschaft");

function wertangabe(d: Auskunftsdatei, w: Gegenstandswert | null): string[] {
  if (!w) return ["Der Gegenstandswert lässt sich nicht bestimmen und auch nicht schätzen:", ...d.erlaeuterung];
  return [`Der Gegenstandswert beträgt ${alsText(w.wertCent)}.`, [
    ...w.zeilen.map((z) => `- ${z.text}: ${alsText(z.eigeneAnsichtCent)} nach ${alsWir(d) ? "unserer" : "meiner"} Ansicht, ${alsText(z.gegenansichtCent)} nach der gegenteiligen, Unterschied ${alsText(z.unterschiedCent)}`),
    ...(w.jahre > 1 ? [`- Zusammen ${alsText(w.summeCent)} in ${w.jahre} Jahren, im Durchschnitt ${alsText(w.wertCent)} je Jahr`] : w.zeilen.length > 1 ? [`- Zusammen ${alsText(w.summeCent)}`] : []),
  ].join("\n"), ...d.erlaeuterung];
}

export function antrag(d: Auskunftsdatei, w: Gegenstandswert | null): string {
  const wir = alsWir(d);
  const abschnitt = (nr: number, titel: string, absaetze: readonly string[]): string[] => ["", `${nr}. ${titel}`, "", ...getrennt(absaetze)];
  const t = d.texte;
  return [
    `An das Finanzamt [zuständiges Finanzamt${d.einbringung ? " der übernehmenden Gesellschaft" : ""}]`, "", "[Ort, Datum]", "",
    "Antrag auf verbindliche Auskunft nach § 89 Abs. 2 AO", `Vorhaben: ${d.vorhaben}`, "",
    ...d.antragsteller.flatMap(person),
    ...(d.empfangsbevollmaechtigt ? [`Gemeinsam empfangsbevollmächtigt: ${d.empfangsbevollmaechtigt}, [Anschrift eintragen]`] : []), "",
    "Sehr geehrte Damen und Herren,", "",
    `${wir ? `wir beantragen${d.einbringung ? " gemeinsam" : ""}` : "ich beantrage"} eine verbindliche Auskunft zur ${aufzaehlung(d.steuerarten.map((s) => AUSKUNFT_STEUERN[s]))}${d.zeitraum ? (d.zeitraum.von === d.zeitraum.bis ? ` für das Jahr ${d.zeitraum.von}` : ` für die Jahre ${d.zeitraum.von} bis ${d.zeitraum.bis}`) : ""}.`,
    ...(d.gewerbesteuer === "ausgenommen" ? ["Die gewerbesteuerliche Beurteilung ist ausdrücklich nicht Gegenstand dieses Antrags."] : []),
    ...abschnitt(1, "Geplanter Sachverhalt", [`Der Sachverhalt ist noch nicht verwirklicht. Die Umsetzung ist frühestens ab dem ${tagAlsText(d.umsetzungAb)} geplant.`, ...t.sachverhalt]),
    ...abschnitt(2, "Besonderes steuerliches Interesse", t.interesse),
    ...abschnitt(3, "Rechtsproblem", t.rechtsproblem),
    ...abschnitt(4, wir ? "Unser Rechtsstandpunkt" : "Mein Rechtsstandpunkt", t.rechtsstandpunkt),
    ...abschnitt(5, "Rechtsfragen", t.rechtsfragen.map((f, i) => `Frage ${i + 1}: ${f}`)),
    ...abschnitt(6, "Gegenstandswert", wertangabe(d, w)),
    ...abschnitt(7, "Erklärungen", [
      `${wir ? "Wir erklären" : "Ich erkläre"}, dass über diesen Sachverhalt bei keinem anderen Finanzamt und nicht beim Bundeszentralamt für Steuern eine verbindliche Auskunft beantragt wurde.`,
      `${wir ? "Wir versichern" : "Ich versichere"}, dass alle für die Erteilung der Auskunft und für die Beurteilung erforderlichen Angaben gemacht wurden und der Wahrheit entsprechen.`,
    ]),
    "", `Fehlen Angaben oder wollen Sie vom Gegenstandswert abweichen, geben Sie ${wir ? "uns" : "mir"} bitte Gelegenheit zur Ergänzung.`,
    "", "Mit freundlichen Grüßen", "", "", ...d.antragsteller.map((a) => `[Unterschrift${a.art === "gesellschaft" ? " der Geschäftsführung, bei einer AG des Vorstands" : ""}] ${a.name}`),
  ].join("\n");
}
