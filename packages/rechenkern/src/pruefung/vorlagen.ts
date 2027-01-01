/** Vorlagen für Briefe und die Verfahrensdokumentation. Aussagen zum Fall kommen wörtlich aus der Datei. Der Mensch prüft, ergänzt und sendet selbst. */
import { type Tag, tagAlsText } from "../gemeinsam/datum.ts";
import { type Anfrage, type Aussenpruefung, BERICHTIGUNG_STEUERN, type Berichtigung, VERFAHREN_FRAGEN, type Verfahren, type Verfahrensfrage } from "./format.ts";
import type { Anfragefrist, Berichtigungsergebnis } from "./fristen.ts";

export const PRUEFUNG_VORLAGEN = {
  antwort: "Antwort auf die Nachfrage",
  fristverlaengerung: "Bitte um mehr Zeit für die Antwort",
  verschiebung: "Antrag, den Beginn der Außenprüfung zu verschieben",
  anzeige: "Anzeige und Berichtigung eines Fehlers nach § 153 AO",
  verfahrensdokumentation: "Verfahrensdokumentation",
} as const;
export type Pruefungsvorlage = keyof typeof PRUEFUNG_VORLAGEN;

/** Ohne Text steht in `grund`, warum die Vorlage hier nicht passt. */
export interface Vorlagentext { text: string | null; grund: string | null }

const mit = (text: readonly string[]): Vorlagentext => ({ text: text.join("\n"), grund: null });
const ohne = (grund: string): Vorlagentext => ({ text: null, grund });

const brief = (name: string, betreff: string, aktenzeichen: string | null, absaetze: readonly string[]): Vorlagentext => mit([
  name, "[Anschrift]", "Steuernummer: [eintragen]", "", "An das Finanzamt [Name und Anschrift]", "", "[Ort, Datum]", "",
  betreff, ...(aktenzeichen ? [`Ihr Zeichen: ${aktenzeichen}`] : []), "",
  "Sehr geehrte Damen und Herren,", "", ...absaetze.flatMap((a) => [a, ""]),
  "Mit freundlichen Grüßen", "[Unterschrift]",
]);

export function antwort(name: string, a: Anfrage | null, f: Anfragefrist | null): Vorlagentext {
  if (!a || !f) return ohne("In der Datei fehlt der Abschnitt „anfrage“.");
  if (f.offeneFragen.length > 0) return ohne(`Diese Fragen haben noch keine Antwort: ${f.offeneFragen.join(" | ")}`);
  const anlagen = [...new Set(a.fragen.flatMap((x) => x.anlagen))];
  return brief(name, `${a.betreff}, Ihr Schreiben vom ${tagAlsText(a.schreibenVom)}`, a.aktenzeichen, [
    "zu Ihren Fragen teile ich Ihnen mit:",
    ...a.fragen.map((x, i) => `${i + 1}. ${x.frage}\n   ${x.antwort}${x.anlagen.length > 0 ? `\n   Anlagen: ${x.anlagen.map((n) => anlagen.indexOf(n) + 1).join(", ")}` : ""}`),
    ...(anlagen.length > 0 ? [`Anlagen in Kopie:\n${anlagen.map((n, i) => `${i + 1}. ${n}`).join("\n")}`] : []),
  ]);
}

export function fristverlaengerung(name: string, a: Anfrage | null, f: Anfragefrist | null, heute: Tag): Vorlagentext {
  if (!a || !f) return ohne("In der Datei fehlt der Abschnitt „anfrage“.");
  if (!f.frist) return ohne("Der Brief nennt keine Frist, die sich verlängern lässt.");
  if (!a.verlaengerung) return ohne("Unter „anfrage“ fehlt „verlaengerung“ mit „bis“ und „grund“.");
  if (a.verlaengerung.bis <= f.frist.ende || a.verlaengerung.bis < heute) return ohne("Der gewünschte Tag unter „verlaengerung“ muss nach der jetzigen Frist und in der Zukunft liegen.");
  return brief(name, `${a.betreff}, Ihr Schreiben vom ${tagAlsText(a.schreibenVom)}: Bitte um Fristverlängerung`, a.aktenzeichen, [
    `ich bitte Sie, die Frist vom ${tagAlsText(f.frist.ende)}${f.frist.vorbei ? " rückwirkend" : ""} bis zum ${tagAlsText(a.verlaengerung.bis)} zu verlängern (§ 109 Abs. 1 AO).`,
    `Grund: ${a.verlaengerung.grund}`,
    "Bitte bestätigen Sie mir die Verlängerung kurz.",
  ]);
}

export function verschiebung(name: string, a: Aussenpruefung | null, heute: Tag): Vorlagentext {
  if (!a) return ohne("In der Datei fehlt der Abschnitt „aussenpruefung“.");
  if (!a.verschiebung) return ohne("Unter „aussenpruefung“ fehlt „verschiebung“ mit „bis“ und „grund“.");
  if (heute >= a.beginn) return ohne("Der angekündigte Beginn ist schon da oder vorbei. Ruf die prüfende Person an.");
  return brief(name, `Prüfungsanordnung vom ${tagAlsText(a.anordnungVom)}: Antrag auf einen späteren Beginn`, a.aktenzeichen, [
    `die Außenprüfung (${a.steuern}, ${a.zeitraum}) soll am ${tagAlsText(a.beginn)} beginnen. Ich beantrage, den Beginn auf den ${tagAlsText(a.verschiebung.bis)} zu verlegen (§ 197 Abs. 2 AO).`,
    `Wichtiger Grund: ${a.verschiebung.grund}`,
    "Einen Nachweis füge ich bei: [Nachweis nennen oder diesen Satz streichen]",
    "Bitte bestätigen Sie mir den neuen Beginn kurz.",
  ]);
}

export function anzeige(name: string, b: Berichtigung | null, e: Berichtigungsergebnis | null): Vorlagentext {
  if (!b || !e) return ohne("In der Datei fehlt der Abschnitt „berichtigung“.");
  if (!e.anzeigen) return ohne(e.grund);
  const steuer = `${BERICHTIGUNG_STEUERN[b.steuer]} ${b.jahr}`;
  return brief(name, `${steuer}: Anzeige und Berichtigung nach § 153 AO`, null, [
    `in meiner Erklärung zur ${steuer} vom ${tagAlsText(b.abgegebenAm)} habe ich nachträglich einen Fehler erkannt. Die Steuer kann dadurch zu niedrig gewesen sein. Ich zeige das hiermit an und stelle es richtig.`,
    `Bisher erklärt: ${b.falsch}`,
    `Richtig ist: ${b.richtig}`,
    `Erkannt habe ich den Fehler am ${tagAlsText(b.erkanntAm)}. So ist er entstanden: [kurz und wahr beschreiben]`,
    "Die berichtigte Erklärung: [liegt bei / folgt bis zum …, weil …]",
    "Bitte ändern Sie die Steuerfestsetzung entsprechend.",
  ]);
}

const TEILE: readonly [string, readonly Verfahrensfrage[]][] = [
  ["1. Allgemeine Beschreibung", ["taetigkeit", "zustaendig"]],
  ["2. So wird gearbeitet", ["rechnungenSchreiben", "belegeEmpfangen", "papierbelege", "belegeAblegen", "buchen", "aendern", "kontrolle"]],
];

const OFFEN = "[offen: bitte beschreiben]";

/** Gliederung nach GoBD Rz. 153: allgemeine Beschreibung, Anwenderdokumentation, technische Systemdokumentation, Betriebsdokumentation */
export function verfahrensdokumentation(name: string, v: Verfahren | null): Vorlagentext {
  if (!v) return ohne("In der Datei fehlt der Abschnitt „verfahren“.");
  const teil = (titel: string, fragen: readonly Verfahrensfrage[]): string[] => [titel, "", ...fragen.flatMap((f) => [VERFAHREN_FRAGEN[f], v.antworten[f] ?? OFFEN, ""])];
  const aenderungen = [...v.aenderungen].sort((a, b) => (a.am < b.am ? -1 : a.am > b.am ? 1 : 0));
  return mit([
    `Verfahrensdokumentation ${name}`, `Gültig ab ${tagAlsText(v.gueltigAb)}`, "",
    ...TEILE.flatMap(([titel, fragen]) => teil(titel, fragen)),
    "3. Technik", "",
    ...(v.programme.length > 0 ? v.programme.map((p) => `- ${p.name}, Version ${p.version}: ${p.wofuer}`) : [OFFEN]), "",
    ...teil("4. Betrieb und Sicherheit", ["sichern", "aufbewahren"]),
    "5. Änderungen an diesem Dokument", "",
    ...(aenderungen.length > 0 ? aenderungen.map((a) => `- ${tagAlsText(a.am)}: ${a.was}`) : ["- noch keine"]), "",
    "Alte Fassungen werden mit ihrem Gültigkeitszeitraum aufbewahrt.", "",
    "[Ort, Datum, Unterschrift]",
  ]);
}
