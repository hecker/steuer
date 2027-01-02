import { jahrVon, monatVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import type { Ferienwohnung, Moebel } from "./ferienwohnung-format.ts";
import type { Vermietung, Zuordnung } from "./format.ts";

export const FERIENWOHNUNG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Ferienwohnungen und Airbnb: Ferienwohnungen im Ausland, eigene Nutzung zusammen mit normaler Umsatzsteuer, Denkmal und die Prognose, ob sich die Vermietung auf Dauer lohnt",
  "Ob eine Ferienwohnung ein Gewerbe ist. Das Programm fragt Merkmale ab und bricht bei Ja und bei Zweifeln ab. Entscheiden kann nur das Finanzamt",
];

export interface FewoEintrag {
  formular: "Anlage V-FeWo" | "Anlage V";
  zeile: number | null;
  kennzahl: string | null;
  text: string;
  eingabe: string;
}

export interface FerienwohnungErgebnis {
  tage: Ferienwohnung["tage"];
  zeitanteil: Ferienwohnung["zeitanteil"] & { prozent: string };
  moebel: { text: string; betragCent: Cent; abziehbarCent: Cent; restCent: Cent }[];
  eintragungen: FewoEintrag[];
}

const alsProzent = (zaehler: number, nenner: number): string => {
  const hundertstel = Number((BigInt(zaehler) * 10_000n) / BigInt(nenner));
  return `${Math.trunc(hundertstel / 100)},${String(hundertstel % 100).padStart(2, "0")}`;
};

/** Abschreibung eines Gegenstands in diesem Jahr, im Jahr des Kaufs nur ab dem Monat des Kaufs (§ 7 Abs. 1 Satz 4 EStG) */
export function moebelAbschreibung(m: Moebel, jahr: number): Cent {
  const rest = m.kosten - m.bisherAbgeschrieben;
  if (m.nutzungsdauerJahre === null) return rest;
  const [kauf, monate] = [jahrVon(m.angeschafft), 12 * m.nutzungsdauerJahre];
  const erster = kauf === jahr ? 0 : 12 * (jahr - kauf) - (monatVon(m.angeschafft) - 1);
  const imJahr = Math.max(0, Math.min(12 * (jahr - kauf + 1) - (monatVon(m.angeschafft) - 1), monate) - erster);
  const regulaer = Math.min(rest, anteil(m.kosten, imJahr, monate));
  // Im letzten Jahr geht der Rest auf, aber nur, was vom Runden übrig ist.
  return imJahr > 0 && erster + imJahr === monate && rest - regulaer <= 100 * m.nutzungsdauerJahre ? rest : regulaer;
}

export function schreibeMoebelAb(f: Pick<Ferienwohnung, "moebel">, jahr: number, aufVermietet: (cent: Cent, z: Zuordnung) => Cent, rechenweg: string[], hinweise: string[]): FerienwohnungErgebnis["moebel"] {
  return f.moebel.map((m) => {
    const betrag = moebelAbschreibung(m, jahr);
    const abziehbar = aufVermietet(betrag, m.zuordnung);
    const teil = abziehbar === betrag ? "" : `, davon für die Vermietung ${alsText(abziehbar)}`;
    rechenweg.push(m.nutzungsdauerJahre === null ? `${m.text}: ${alsText(betrag)} sofort abgezogen${teil}.` : `${m.text}: ${alsText(m.kosten)} auf ${m.nutzungsdauerJahre} Jahre, ${jahr} sind es ${alsText(betrag)}${teil}.`);
    if (m.nutzungsdauerJahre !== null && jahrVon(m.angeschafft) < jahr) {
      let erwartet = 0;
      for (let j = jahrVon(m.angeschafft); j < jahr; j++) erwartet += moebelAbschreibung({ ...m, bisherAbgeschrieben: erwartet }, j);
      if (Math.abs(erwartet - m.bisherAbgeschrieben) > 100 * (jahr - jahrVon(m.angeschafft))) hinweise.push(`„${m.text}“: „bisherAbgeschrieben“ ist ${alsText(m.bisherAbgeschrieben)}. Nach Kauf und Nutzungsdauer wären es ${alsText(erwartet)}. Bitte mit den letzten Steuererklärungen vergleichen.`);
    }
    return { text: m.text, betragCent: betrag, abziehbarCent: abziehbar, restCent: m.kosten - m.bisherAbgeschrieben - betrag };
  });
}

/** Warum die Gewinnabsicht zu prüfen ist. null: Sie wird unterstellt (BMF vom 08.10.2004, Rn. 16 bis 21; BFH vom 12.08.2025, IX R 23/24). */
function grundFuerPrognose(f: Ferienwohnung, wissen: Wissen, hinweise: string[]): string | null {
  if (f.selbstnutzung !== "keine") return "Wer eine Ferienwohnung auch selbst nutzt oder sich das vorbehält, muss zeigen, dass die Vermietung auf Dauer mehr einbringt als sie kostet.";
  if (f.auslastung.length === 0) return "Ohne ortsübliche Vermietungstage lässt sich nicht prüfen, ob die Wohnung genug vermietet war.";
  const [vermietet, ortsueblich] = [summe(f.auslastung.map((a) => a.vermietet)), summe(f.auslastung.map((a) => a.ortsueblich))];
  const grenze = wissen.wert("auslastungUnterschreitung");
  const jahre = f.auslastung.length;
  const mehrJahre = jahre < wissen.wert("auslastungJahreHoechstens") ? " Verglichen wird über drei bis fünf Jahre. Vermietest du schon länger, trag unter „auslastung“ bis zu fünf Jahre ein." : "";
  const was = `${jahre === 1 ? "in diesem Jahr" : `in ${jahre} Jahren zusammen`} ${vermietet} von ${ortsueblich} ortsüblichen Tagen, das sind ${alsProzent(vermietet, ortsueblich)} %`;
  if (vermietet * 100 <= ortsueblich * (100 - grenze)) return `Die Wohnung war ${was}. Das ist mindestens ${grenze} % weniger als ortsüblich.${mehrJahre}`;
  hinweise.push(`Auslastung: Die Wohnung war ${was}. Mindestens ${grenze} % weniger als üblich wären ein Problem.${jahre < wissen.wert("auslastungJahreMindestens") ? ` Verglichen wird über drei bis fünf Jahre. Bis dahin ist das vorläufig.` : ""}`);
  return null;
}

/** Ohne Gewinnabsicht zählen weder Verluste noch Überschüsse. Die Prognose dafür rechnet das Programm nicht. */
export function pruefeGewinnabsicht(f: Ferienwohnung, ueberschussCent: Cent, wissen: Wissen, hinweise: string[]): void {
  const grund = grundFuerPrognose(f, wissen, hinweise);
  if (grund === null) return;
  const prognose = `${grund} Dafür verlangt das Finanzamt eine Prognose, in der Regel über 30 Jahre (BMF-Schreiben vom 08.10.2004, Rn. 21 und 33 bis 40). Dieses Programm rechnet sie nicht.`;
  if (f.gewinnabsicht === null) throw new SteuernFehler(`ferienwohnung: „gewinnabsicht“ fehlt. ${prognose} Trag ein, was sie ergab: „positiv“ oder „negativ“. Gibt es keine, „offen“.`);
  if (f.gewinnabsicht === "negativ") throw new SteuernFehler(`ferienwohnung: Die Prognose ist negativ. Dann zählt die Vermietung in der Einkommensteuer meist gar nicht, weder Verlust noch Überschuss. Das Programm rechnet sie deshalb nicht. Bitte an eine Steuerberatung wenden.`);
  if (f.gewinnabsicht === "offen" && ueberschussCent < 0) throw new SteuernFehler(`ferienwohnung: Die Rechnung ergibt einen Verlust, und die Prognose ist offen. ${prognose} Ohne sie ist der Verlust nicht sicher abziehbar. Bitte an eine Steuerberatung wenden.`);
  hinweise.push(f.gewinnabsicht === "positiv" ? `${prognose} Du hast „positiv“ eingetragen. Halte sie mit Belegen bereit.` : `${prognose} Sie ist offen. In diesem Jahr gibt es keinen Verlust. Für Verluste in anderen Jahren brauchst du sie.`);
}

export function fewoHinweise(f: Ferienwohnung, ust: { gezahlt: boolean }): string[] {
  return [
    "Ferienwohnung: Die Einordnung als Vermietung beruht auf deinen Antworten. Ob das Finanzamt ein Gewerbe sieht, entscheidet es nach dem Gesamtbild (H 15.7 (2) EStH).",
    ...(f.nebenleistungen.length > 0 ? [`Frühstück und Reinigung: Wer möblierte Zimmer vermietet, hat damit noch kein Gewerbe, wenn sie nur dazugehören (H 15.7 (2) EStH, „Vermietung möblierter Zimmer“). Anders ist es, wenn du dafür eine Organisation wie ein Hotel brauchst. Andere Mahlzeiten nennt die Stelle nicht, frag dann beim Finanzamt nach. Was Gäste dafür zahlen, gehört zu den Einnahmen, deine Kosten dafür unter „ausgaben“ mit „mieter“.${f.umsatzsteuer === "regelbesteuert" && f.nebenleistungen.includes("verpflegung") ? " Die Umsatzsteuer auf Mahlzeiten teilt das Programm nicht nach Steuersätzen auf, auch „ustva“ nicht." : ""}`] : []),
    "Einnahme ist dein Preis für den Aufenthalt, bevor das Portal deine Gebühr abzieht. Deine Gebühr ist eine eigene Ausgabe. Eine Gebühr, die der Gast zusätzlich an das Portal zahlt, gehört nicht in die Datei.",
    "Buchungsportale melden deine Einnahmen, Gebühren und die Zahl der Vermietungen an die Finanzverwaltung (§§ 13 und 14 PStTG). Vergleich deine Zahlen mit der Mitteilung des Portals.",
    "Kurtaxe, Übernachtungssteuer, Registrierung und das Verbot, Wohnraum als Ferienwohnung zu nutzen, regeln Gemeinde und Land. Das prüft dieses Programm nicht. Frag bei der Gemeinde nach.",
    "Hat ein Gast in einem Jahr bezahlt und das Portal erst im nächsten ausgezahlt? Zieht das Portal das Geld in deinem Auftrag ein, zählt der Tag, an dem der Gast bezahlt hat (R 11 EStR), auch wenn er erst später anreist. Ob das so ist, steht in deinem Vertrag mit dem Portal. Lässt es sich nicht klären, frag das Finanzamt oder eine Steuerberatung.",
    ...(f.tage.leer > 0 && f.selbstnutzung === "keine" ? ["Leere Tage zählen hier ganz zur Vermietung. Dafür darfst du die Wohnung nicht selbst nutzen. Das musst du zeigen können (BMF-Schreiben vom 08.10.2004, Rn. 17)."] : []),
    ...(f.selbstnutzung === "unklar" ? ["Deine eigene Nutzung lässt sich nicht belegen. Deshalb zählt der Leerstand je zur Hälfte zur Vermietung und zu dir (BMF-Schreiben vom 08.10.2004, Rn. 23). Nimm „unklar“ nur, wenn sich die Tage wirklich nicht klären lassen."] : []),
    ...(f.selbstnutzung !== "keine" ? ["Kurze Aufenthalte für Reparaturen, Schlüsselübergabe oder Endreinigung sind keine eigene Nutzung (BMF-Schreiben vom 08.10.2004, Rn. 19)."] : []),
    ...(f.moebel.some((m) => m.nutzungsdauerJahre !== null) ? ["Möbel: Die Nutzungsdauer kommt von dir. Das Programm prüft sie nicht."] : []),
    f.umsatzsteuer === "kleinunternehmer"
      ? `Kleinunternehmer: Auf die Gebühr eines Portals aus dem Ausland schuldest du trotzdem Umsatzsteuer und musst sie melden (§ 13b UStG). Das rechnet „ustva“ aus einer Buchungsdatei mit „rechtsform“: "vermieter" oder aus der deines Betriebs.${ust.gezahlt ? "" : " In dieser Datei steht keine gezahlte Umsatzsteuer."}`
      : "Umsatzsteuer: Voranmeldung und Jahreserklärung rechnen „ustva“ und „ust-jahr“ aus einer Buchungsdatei mit „rechtsform“: \"vermieter\" oder aus der deines Betriebs. Beide Dateien müssen dieselben Einnahmen und Kosten enthalten. Das Programm vergleicht sie nicht.",
  ];
}

/**
 * Was zusätzlich in die Formulare gehört. `nummer` ist die laufende Nummer der Anlage V, `platz` die Stelle der Ferienwohnung unter allen, ab 0.
 * Auf eine Anlage V-FeWo passen vier Wohnungen.
 */
export function fewoEintragungen(v: Pick<Vermietung, "jahr" | "objekt" | "flaeche">, f: Ferienwohnung, nummer: number, platz: number): FewoEintrag[] {
  const wissen = ladeWissen("vermietung", v.jahr);
  const jaNein = (ja: boolean): string => (ja ? "1 = Ja" : "2 = Nein");
  const e = (schluessel: string, text: string, eingabe: string): FewoEintrag => {
    const z = wissen.datei.zeilen[schluessel];
    const belegt = z?.status === "belegt";
    const fewo = schluessel.startsWith("fewo");
    const versatz = fewo ? (platz % wissen.wert("fewoJeAnlage")) * wissen.wert("fewoZeilenabstand") : 0;
    return { formular: fewo ? "Anlage V-FeWo" : "Anlage V", zeile: belegt ? z.zeile + versatz : null, kennzahl: (belegt && z.kennzahl) || null, text, eingabe };
  };
  const qm = `${Math.trunc(v.flaeche.vermietet / 100)},${String(v.flaeche.vermietet % 100).padStart(2, "0")} m²`;
  const selbst = f.selbstnutzung !== "keine";
  // Ist die eigene Nutzung begrenzt, zählt die vorbehaltene Zeit, und leere Tage stehen bei den vermieteten (Anleitung zur Anlage V-FeWo, Zeile 9).
  const tage = f.vorbehalten === null ? f.tage : { selbst: f.vorbehalten, vermietet: f.tage.gesamt - f.vorbehalten, leer: 0 };
  return [
    e("alsFerienwohnung", "Als Ferienwohnung genutzt. Für andere kurz vermietete Wohnungen das Feld „kurzfristig vermietet“ daneben", "1 = Ja"),
    ...(v.flaeche.vermietet < v.flaeche.gesamt ? [e("ferienwohnungFlaeche", "Als Ferienwohnung genutzter Wohnraum im Haus", qm)] : []),
    ...(f.enthalten.vorsteuer > 0 ? [e("enthalteneVorsteuer", "In den Werbungskosten enthaltene Vorsteuer, zählt nicht noch einmal", alsText(f.enthalten.vorsteuer))] : []),
    e("fewoNummer", "Laufende Nummer der Anlage V", String(nummer)),
    e("fewoBezeichnung", "Bezeichnung der Ferienwohnung", v.objekt),
    e("fewoFlaeche", "Wohnfläche", qm),
    e("fewoSelbst", "Selbst genutzt oder dafür vorbehalten", jaNein(selbst)),
    e("fewoTage", "Tage: selbst genutzt / vermietet / leer", `${tage.selbst} / ${tage.vermietet} / ${tage.leer}`),
    ...(f.nachweise ? [
      e("fewoOrtsueblich", "Ortsübliche Vermietungstage im Jahr", String(f.auslastung.at(-1)?.ortsueblich ?? "nicht bekannt")),
      e("fewoVermittler", "Fremder Vermittler, eigene Nutzung im Vertrag ausgeschlossen", jaNein(f.nachweise.vermittlerSchliesstAus)),
      e("fewoNaehe", "Im sonst selbst genutzten Haus oder ganz in der Nähe", jaNein(f.nachweise.inDerNaehe)),
      e("fewoAndere", "Am selben Ort noch eine eigene Ferienwohnung, die du selbst nutzt", jaNein(f.nachweise.andereFerienwohnung)),
    ] : []),
  ];
}

export const zeitanteilText = (f: Ferienwohnung, zimmer = false): string => {
  const { vermietet, selbst, leer, gesamt } = f.tage;
  const prozent = alsProzent(f.zeitanteil.zaehler, f.zeitanteil.nenner);
  const weg = {
    keine: "keine eigene Nutzung, leere Tage gehören zur Vermietung",
    beschraenkt: `${f.vorbehalten ?? 0} Tage sind dir vorbehalten, die übrigen ${gesamt - (f.vorbehalten ?? 0)} von ${gesamt} gehören zur Vermietung`,
    jederzeit: `Leerstand wird geteilt wie Vermietung zu eigener Nutzung, also ${vermietet} zu ${selbst} Tagen`,
    unklar: `${vermietet} vermietete Tage und die Hälfte von ${leer} leeren Tagen, von ${gesamt}`,
  }[f.selbstnutzung];
  return `Nutzung: ${vermietet} Tage vermietet, ${selbst} selbst genutzt, ${leer} leer. Zur Vermietung gehören ${prozent} % der Kosten für ${zimmer ? "das Zimmer" : "die Wohnung"}: ${weg} (BMF-Schreiben vom 08.10.2004, Rn. 16 bis 23).`;
};

export const zeitanteilErgebnis = (f: Ferienwohnung): FerienwohnungErgebnis["zeitanteil"] => ({ ...f.zeitanteil, prozent: alsProzent(f.zeitanteil.zaehler, f.zeitanteil.nenner) });
