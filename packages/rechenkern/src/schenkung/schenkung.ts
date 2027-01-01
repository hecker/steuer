import { type Tag, jahrVon, landesfeiertage, monatVon, monatsende, naechsterWerktag, plusTage, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { SCHENKUNG_NICHT_UNTERSTUETZT, type FruehererErwerb, type Schenkungsdatei, type Steuerklasse, VERHAELTNISSE } from "./format.ts";
import { leseSchenkung } from "./lesen.ts";
import { abgerundet, einordnung, steuer } from "./tarif.ts";

export interface Rechenschritt { text: string; betragCent: Cent }

export interface Schenkungsergebnis {
  art: "schenkung" | "erbfall";
  von: string;
  an: string;
  am: Tag;
  heute: Tag;
  verhaeltnis: string;
  steuerklasse: Steuerklasse;
  freibetragCent: Cent;
  /** Wert des Erwerbs nach Abzügen, vor dem Freibetrag */
  wertCent: Cent;
  /** Steuer, die das Finanzamt voraussichtlich festsetzt */
  steuerCent: Cent;
  rechnung: { titel: string; schritte: Rechenschritt[] }[];
  anzeige: { noetig: boolean; grund: string; frist: Tag | null; fristText: string | null };
  /** So viel Freibetrag bleibt für weitere Schenkungen derselben Person */
  freibetragRestCent: Cent;
  /** Ab diesem Tag zählt der Erwerb bei neuen Schenkungen nicht mehr mit */
  zaehltNichtMehr: { am: Tag; wertCent: Cent; ab: Tag }[];
  brief: string | null;
  hinweise: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

const nachJahren = (t: Tag, jahre: number): Tag => tag(jahrVon(t) + jahre, monatVon(t), Number(t.slice(8)));

/** Gleicher Tag nach `monate` Monaten, sonst der letzte des Monats (§ 188 Abs. 2 und 3 BGB). */
function nachMonaten(t: Tag, monate: number): Tag {
  const ende = monatsende(t, monate);
  return Number(t.slice(8)) < Number(ende.slice(8)) ? `${ende.slice(0, 8)}${t.slice(8)}` : ende;
}

/** Erster Tag des Zehnjahreszeitraums. Er wird zurückgerechnet, der Tag des letzten Erwerbs zählt mit (R E 14.1 Abs. 1). */
export const zeitraumBeginn = (am: Tag, wissen: Wissen): Tag => plusTage(nachJahren(am, -wissen.wert("zusammenrechnungJahre")), 1);

function versorgungsfreibetrag(d: Schenkungsdatei, wissen: Wissen): Cent {
  if (d.art !== "erbfall") return 0;
  if (d.verhaeltnis === "ehepartner") return wissen.wert("versorgungEhepartner");
  const { geburtstag } = d;
  if (d.verhaeltnis !== "kind" || geburtstag === null) return 0;
  for (const i of [1, 2, 3, 4]) if (d.am <= nachJahren(geburtstag, wissen.wert(`versorgungKindAlter${i}`))) return wissen.wert(`versorgungKind${i}`);
  return d.am < nachJahren(geburtstag, wissen.wert("versorgungKindAlter5")) ? wissen.wert("versorgungKind5") : 0;
}

/** Freibetrag, den die früheren Erwerbe verbraucht haben, höchstens der heutige (R E 14.1 Abs. 3, H E 14.1 Abs. 3 und 4). */
function verbraucht(fruehere: readonly FruehererErwerb[], damals: Cent, heutiger: Cent): Cent {
  let summeBisher = 0;
  for (const f of fruehere) summeBisher += f.freibetragVerbraucht ?? Math.min(f.wert, Math.max(0, damals - summeBisher));
  return Math.min(summeBisher, heutiger);
}

function anzeige(d: Schenkungsdatei, wissen: Wissen, hinweise: string[]): Schenkungsergebnis["anzeige"] {
  if (d.art === "schenkung" && d.urkunde === "deutscher-notar") return { noetig: false, grund: "Ein deutscher Notar hat die Schenkung beurkundet und meldet sie (§ 30 Abs. 3 Satz 2 ErbStG).", frist: null, fristText: null };
  if (d.art === "erbfall" && d.urkunde !== "keine" && d.urkunde !== "ausland" && !d.auslandsvermoegen) {
    hinweise.push("Ohne eigene Anzeige geht es nur, wenn aus dem eröffneten Testament klar hervorgeht, wie du mit dem Verstorbenen verwandt bist. Im Zweifel anzeigen.");
    return { noetig: false, grund: "Ein deutsches Gericht oder ein deutscher Notar hat das Testament oder den Erbvertrag eröffnet (§ 30 Abs. 3 Satz 1 ErbStG).", frist: null, fristText: null };
  }
  const monate = wissen.wert("anzeigeMonate");
  const ende = nachMonaten(d.bekanntSeit, monate);
  const frist = naechsterWerktag(ende);
  const feiertag = landesfeiertage(jahrVon(frist)).get(frist);
  if (feiertag) hinweise.push(`Der ${tagAlsText(frist)} ist in manchen Bundesländern ein Feiertag (${feiertag}). Richte dich trotzdem nach diesem Tag.`);
  return {
    noetig: true, frist,
    grund: d.art === "schenkung" ? "Beide müssen die Schenkung schriftlich anzeigen, Schenker und Beschenkter (§ 30 Abs. 1 und 2 ErbStG)." : "Wer erbt, muss das schriftlich anzeigen (§ 30 Abs. 1 ErbStG).",
    fristText: `${monate} Monate ab ${tagAlsText(d.bekanntSeit)}${frist === ende ? "" : `. Der ${tagAlsText(ende)} ist kein Werktag, deshalb verschoben (§ 108 Abs. 3 AO)`}`,
  };
}

function brief(d: Schenkungsdatei): string {
  const schenkung = d.art === "schenkung";
  const geber = schenkung ? "Schenker" : "Verstorbene Person";
  const person = (wer: string, name: string): string[] => [`${wer}: ${name}`, "  Steuer-Identifikationsnummer: [eintragen]", "  Beruf: [eintragen]", `  ${wer === "Verstorbene Person" ? "Letzte Anschrift" : "Anschrift"}: [eintragen]`];
  return [
    "An das Finanzamt [zuständig für Erbschaft- und Schenkungsteuer]", "", "[Ort, Datum]", "",
    `Anzeige ${schenkung ? "einer Schenkung" : "eines Erwerbs von Todes wegen"} nach § 30 ErbStG`, "",
    "Sehr geehrte Damen und Herren,", "", "hiermit wird folgender Erwerb angezeigt:", "",
    ...person(geber, d.von), ...person(schenkung ? "Beschenkte Person" : "Erwerber", d.an), "",
    ...(schenkung ? [`Ausgeführt am: ${tagAlsText(d.am)}`, "Rechtsgrund: Schenkung"] : [`Todestag: ${tagAlsText(d.am)}`, "Sterbeort: [eintragen]", `Kenntnis seit: ${tagAlsText(d.bekanntSeit)}`, "Rechtsgrund: [gesetzliche Erbfolge, Testament, Vermächtnis oder Pflichtteil]"]),
    `Verhältnis des Erwerbers: ${d.verhaeltnis === "sonstige" ? "[eintragen, z. B. Großneffe oder Lebensgefährtin]" : VERHAELTNISSE[d.verhaeltnis]}`, "",
    "Gegenstand und Wert:", ...d.positionen.map((p) => `- ${p.was}: ${alsText(p.betrag)}`),
    ...(d.abzuege.length > 0 ? ["Davon gehen ab:", ...d.abzuege.map((p) => `- ${p.was}: ${alsText(p.betrag)}`)] : []), "",
    ...(d.fruehere.length > 0
      ? ["Frühere Zuwendungen derselben Person:", ...d.fruehere.map((f) => `- ${tagAlsText(f.am)}: [Art eintragen], ${alsText(f.wert)}`)]
      : ["Frühere Zuwendungen derselben Person: keine"]),
    "", "Mit freundlichen Grüßen", "", "", schenkung ? "[Unterschriften von Schenker und beschenkter Person]" : "[Unterschrift]",
  ].join("\n");
}

/** Schenkung- und Erbschaftsteuer für einen Erwerb, mit früheren Erwerben derselben Person (§§ 10, 14 bis 19 ErbStG). */
export function berechneSchenkung(inhalt: string, heute: Tag): Schenkungsergebnis {
  const d = leseSchenkung(inhalt, heute);
  const wissen = ladeWissen("schenkung", jahrVon(d.am));
  const { klasse, freibetragCent } = einordnung(d.verhaeltnis, d.art, wissen);
  const hinweise: string[] = [];

  const erwerb: Rechenschritt[] = [...d.positionen.map((p) => ({ text: p.was, betragCent: p.betrag })), ...d.abzuege.map((p) => ({ text: p.was, betragCent: -p.betrag }))];
  if (d.erbfallkosten) {
    const { nachgewiesen, pauschale } = d.erbfallkosten;
    const abzug = Math.max(nachgewiesen, pauschale);
    if (abzug > 0) erwerb.push({ text: nachgewiesen > pauschale ? "Erbfallkosten laut Belegen" : "Erbfallkosten, Pauschale", betragCent: -abzug });
  }
  const wertCent = Math.max(0, summe(erwerb.map((s) => s.betragCent)));
  erwerb.push({ text: "Wert des Erwerbs", betragCent: wertCent });
  const rechnung = [{ titel: d.art === "schenkung" ? "Was geschenkt wurde" : "Was geerbt wurde", schritte: erwerb }];

  // Mehr als den Erwerb selbst kann dieser Freibetrag nicht mindern, er gilt nicht für frühere Schenkungen.
  const versorgung = Math.min(versorgungsfreibetrag(d, wissen), wertCent);
  const allein = abgerundet(wertCent - versorgung - freibetragCent);
  const steuerAllein = steuer(allein, klasse, wissen);
  const einzeln: Rechenschritt[] = [
    { text: "Wert des Erwerbs", betragCent: wertCent },
    ...(versorgung > 0 ? [{ text: "Besonderer Versorgungsfreibetrag", betragCent: -versorgung }] : []),
    { text: "Persönlicher Freibetrag, höchstens der Wert", betragCent: -Math.min(freibetragCent, wertCent - versorgung) },
    { text: "Zu versteuern, auf 100 € abgerundet", betragCent: allein },
    { text: `Steuer, ${steuerAllein.satz} %${steuerAllein.haerteausgleich ? " mit Härteausgleich" : ""}`, betragCent: steuerAllein.steuerCent },
  ];

  const beginn = zeitraumBeginn(d.am, wissen);
  const fruehere = d.fruehere.filter((f) => f.am >= beginn);
  const zuAlt = d.fruehere.filter((f) => f.am < beginn);
  if (zuAlt.length > 0) hinweise.push(`Nicht mitgezählt, weil älter als zehn Jahre: Erwerb vom ${zuAlt.map((f) => tagAlsText(f.am)).join(", ")}.`);
  const frueherCent = summe(fruehere.map((f) => f.wert));
  let steuerCent = steuerAllein.steuerCent;
  if (fruehere.length === 0) rechnung.push({ titel: "Steuer", schritte: einzeln });
  else {
    const gesamt = abgerundet(frueherCent + wertCent - versorgung - freibetragCent);
    const steuerGesamt = steuer(gesamt, klasse, wissen);
    const weg = verbraucht(fruehere, einordnung(d.verhaeltnis, "schenkung", wissen).freibetragCent, freibetragCent);
    const frueherSteuerpflichtig = abgerundet(frueherCent - weg);
    const gedacht = steuer(frueherSteuerpflichtig, klasse, wissen).steuerCent;
    const tatsaechlich = summe(fruehere.map((f) => f.steuer));
    const abzug = Math.max(gedacht, tatsaechlich);
    const rest = Math.max(0, steuerGesamt.steuerCent - abzug);
    const mindestens = Math.max(rest, steuerAllein.steuerCent);
    const hoechstens = Math.floor((wertCent * wissen.wert("hoechstanteil")) / 100);
    steuerCent = Math.min(mindestens, hoechstens);
    rechnung.push(
      { titel: "Zusammen mit früheren Erwerben derselben Person in zehn Jahren", schritte: [
        ...fruehere.map((f) => ({ text: `Erwerb vom ${tagAlsText(f.am)}`, betragCent: f.wert })),
        { text: "Dieser Erwerb", betragCent: wertCent },
        ...(versorgung > 0 ? [{ text: "Besonderer Versorgungsfreibetrag", betragCent: -versorgung }] : []),
        { text: "Persönlicher Freibetrag, nur einmal", betragCent: -Math.min(freibetragCent, frueherCent + wertCent - versorgung) },
        { text: "Zu versteuern, auf 100 € abgerundet", betragCent: gesamt },
        { text: `Steuer auf alles, ${steuerGesamt.satz} %${steuerGesamt.haerteausgleich ? " mit Härteausgleich" : ""}`, betragCent: steuerGesamt.steuerCent },
      ] },
      { titel: "Davon geht die Steuer für die früheren Erwerbe ab", schritte: [
        { text: "Frühere Erwerbe", betragCent: frueherCent },
        { text: "Dafür verbrauchter Freibetrag", betragCent: -weg },
        { text: "Steuer darauf nach heutigem Recht", betragCent: gedacht },
        { text: "Steuer, die dafür zu zahlen war", betragCent: tatsaechlich },
        { text: "Abzug, der höhere Betrag", betragCent: -abzug },
        { text: "Steuer für diesen Erwerb, nie unter null", betragCent: rest },
      ] },
      { titel: "Mindeststeuer: dieser Erwerb allein (§ 14 Abs. 1 Satz 4 ErbStG)", schritte: einzeln },
    );
    if (hoechstens < mindestens) rechnung.push({ titel: "Obergrenze: die Hälfte dieses Erwerbs (§ 14 Abs. 3 ErbStG)", schritte: [{ text: "Höchste Steuer", betragCent: hoechstens }] });
  }
  if (steuerCent > 0 && steuerCent <= wissen.wert("kleinbetrag")) {
    hinweise.push(`Gerechnet sind ${alsText(steuerCent)}. Bis ${alsText(wissen.wert("kleinbetrag"))} setzt das Finanzamt keine Steuer fest (§ 22 ErbStG).`);
    steuerCent = 0;
  }

  if (d.verhaeltnis === "ehepartner" && d.art === "erbfall" && steuerCent > 0) hinweise.push("Ohne Ehevertrag ist meist ein Teil als Zugewinnausgleich steuerfrei (§ 5 ErbStG). Der ist hier nicht abgezogen. Die Steuer ist dann eine Obergrenze.");
  if (klasse !== 1) hinweise.push("Gab es in der Familie eine Adoption? Dann kann eine günstigere Steuerklasse gelten (§ 15 Abs. 1a ErbStG). Kläre das früh. Die Frist für die Anzeige läuft trotzdem weiter.");
  const a = anzeige(d, wissen, hinweise);
  if (a.frist && a.frist < heute) hinweise.unshift(`Die Frist für die Anzeige ist am ${tagAlsText(a.frist)} abgelaufen. Ist sie noch nicht beim Finanzamt, hol sie sofort nach. Eine verschwiegene Schenkung oder Erbschaft kann Steuerhinterziehung sein.`);
  if (a.noetig && steuerCent === 0) hinweise.push("Auch ohne Steuer gehört der Erwerb angezeigt: Das Finanzamt zählt ihn zehn Jahre lang mit.");
  hinweise.push("Zu zahlen ist erst nach dem Bescheid. Eine Steuererklärung gibst du nur ab, wenn das Finanzamt sie verlangt. Es muss dir dafür mindestens einen Monat Zeit geben (§ 31 Abs. 1 ErbStG).");
  if (jahrVon(d.am) >= 2027) hinweise.push("Ein Verfahren zur Erbschaftsteuer liegt beim Bundesverfassungsgericht. Gerechnet ist mit dem Gesetz, Stand 01.01.2027. Prüf vor größeren Schritten, ob es sich geändert hat.");

  const jahre = wissen.wert("zusammenrechnungJahre");
  return {
    art: d.art, von: d.von, an: d.an, am: d.am, heute, verhaeltnis: VERHAELTNISSE[d.verhaeltnis], steuerklasse: klasse, freibetragCent, wertCent, steuerCent, rechnung,
    anzeige: a,
    freibetragRestCent: Math.max(0, freibetragCent - frueherCent - wertCent),
    zaehltNichtMehr: [...fruehere.map((f) => ({ am: f.am, wertCent: f.wert })), { am: d.am, wertCent }].map((e) => ({ ...e, ab: nachJahren(e.am, jahre) })),
    brief: a.noetig ? brief(d) : null,
    hinweise, quellen: Object.values(wissen.datei.quellen), nichtUnterstuetzt: SCHENKUNG_NICHT_UNTERSTUETZT,
  };
}
