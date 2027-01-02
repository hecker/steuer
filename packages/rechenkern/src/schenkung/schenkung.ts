import { AUSKUNFT_VORHER } from "../auskunft/format.ts";
import { type Tag, jahrVon, landesfeiertage, monatsende, naechsterWerktag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { adoptionshinweise, adoptionsquellen } from "./adoption.ts";
import { type Anrechnung, auslandImBrief, auslandshinweise, auslandsquellen, rechneAnrechnung, rechneAuslandsposten, staatsname } from "./ausland.ts";
import { GESCHENK_BEFREIUNGEN } from "./befreiung-format.ts";
import { befreiungsquellen, befreiungswissen, rechneGegenstaende, rechnePflege, rechneZugewinn } from "./befreiung.ts";
import { type Ausfuellhilfe, ausfuellhilfe, erklaerungsquellen } from "./erklaerung.ts";
import { SCHENKUNG_NICHT_UNTERSTUETZT, type FruehererErwerb, type Schenkungsdatei, type Steuerklasse, VERHAELTNISSE } from "./format.ts";
import { type Firmenanteilergebnis, berechneFirmenanteil } from "./firmenanteil.ts";
import { type Immobilienergebnis, type Termin, immobilieImBrief, immobilienhinweise, immobilienquellen, nichtAbziehbar, rechneImmobilie } from "./immobilie.ts";
import { leseSchenkung } from "./lesen.ts";
import { type Korrektur, type Verstossfolge, verstossfolge } from "./nachsteuer.ts";
import { abgerundet, einordnung, nachJahren, steuer, zeitraumBeginn } from "./tarif.ts";
import { gekuerzterVersorgungsfreibetrag, versorgungsquellen } from "./versorgung.ts";

export interface Rechenschritt { text: string; betragCent: Cent }

export interface Anzeigefrist { frist: Tag; fristText: string }

/** Steuer, die nach einem Verstoß gegen die Regeln für Firmenvermögen dazukommt */
export interface Nachsteuer extends Omit<Verstossfolge, "korrekturen"> {
  /** Ganze Steuer nach dem Verstoß. Die Nachsteuer ist der Unterschied zu `steuerCent` */
  neueSteuerCent: Cent;
  nachsteuerCent: Cent;
  /** Nur wenn das Recht offen ist: Dann liegt die Nachsteuer zwischen diesem Betrag und `nachsteuerCent` */
  mindestensCent: Cent | null;
}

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
  /** Wert und Steuerbefreiung eines GmbH-Anteils, mit Fristen danach. Sonst null */
  firmenanteil: Firmenanteilergebnis | null;
  /** Steuer, die das Finanzamt voraussichtlich festsetzt */
  steuerCent: Cent;
  nachsteuer: Nachsteuer | null;
  /** In `steuerCent` schon abgezogen (§ 19a ErbStG) */
  entlastungCent: Cent;
  immobilien: Omit<Immobilienergebnis, "schritte">[];
  /** Ausländische Steuer je Staat und was davon die deutsche mindert */
  anrechnung: Anrechnung[];
  /** Steuer, wenn die Befreiung für ein geerbtes Familienheim rückwirkend wegfällt. null ohne solche Befreiung */
  ohneFamilienheimCent: Cent | null;
  /** Steuer, wenn das Finanzamt ein als üblich oder angemessen markiertes Geschenk nicht anerkennt. null ohne solches Geschenk */
  ohneGeschenkbefreiungCent: Cent | null;
  termine: Termin[];
  rechnung: { titel: string; schritte: Rechenschritt[] }[];
  /** `frist` gilt für Erben oder Schenker. `beschenkter` steht nur da, wenn der Beschenkte später davon erfahren hat und deshalb länger Zeit hat */
  anzeige: { noetig: boolean; grund: string; frist: Tag | null; fristText: string | null; beschenkter: Anzeigefrist | null };
  /** So viel Freibetrag bleibt für weitere Schenkungen derselben Person */
  freibetragRestCent: Cent;
  /** Ab diesem Tag zählt der Erwerb bei neuen Schenkungen nicht mehr mit */
  zaehltNichtMehr: { am: Tag; wertCent: Cent; ab: Tag }[];
  brief: string | null;
  /** Zeilen der amtlichen Steuererklärung, null ohne den Abschnitt `erklaerung` */
  ausfuellhilfe: Ausfuellhilfe | null;
  hinweise: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

/** Quellen, die nur für den Anteil an einer Firma zählen */
const NUR_FIRMENANTEIL = /^(erbstg13|handbuch7|bfhPool|bfh90|erlass90|handbuch13|erbstg19a|handbuch19a|bewg)/;

/** Gleicher Tag nach `monate` Monaten, sonst der letzte des Monats (§ 188 Abs. 2 und 3 BGB). */
function nachMonaten(t: Tag, monate: number): Tag {
  const ende = monatsende(t, monate);
  return Number(t.slice(8)) < Number(ende.slice(8)) ? `${ende.slice(0, 8)}${t.slice(8)}` : ende;
}

/** Steuer auf volle Euro, zugunsten des Steuerpflichtigen (H E 10.1 „Abrundung/Aufrundung“). */
const volleEuro = (cent: number): Cent => Math.floor(cent / 100) * 100;

/** Freibetrag, den die früheren Erwerbe verbraucht haben, höchstens der heutige (R E 14.1 Abs. 3, H E 14.1 Abs. 3 und 4). */
function verbraucht(fruehere: readonly FruehererErwerb[], damals: Cent, heutiger: Cent): Cent {
  let summeBisher = 0;
  for (const f of fruehere) summeBisher += f.freibetragVerbraucht ?? Math.min(f.wert, Math.max(0, damals - summeBisher));
  return Math.min(summeBisher, heutiger);
}

/** Drei Monate ab Kenntnis, am Wochenende oder Feiertag bis zum nächsten Werktag (§ 30 Abs. 1 ErbStG, § 108 Abs. 3 AO). */
function fristAb(kenntnis: Tag, wissen: Wissen, hinweise: string[]): Anzeigefrist {
  const monate = wissen.wert("anzeigeMonate");
  const ende = nachMonaten(kenntnis, monate);
  const frist = naechsterWerktag(ende);
  const feiertag = landesfeiertage(jahrVon(frist)).get(frist);
  if (feiertag) hinweise.push(`Der ${tagAlsText(frist)} ist in manchen Bundesländern ein Feiertag (${feiertag}). Richte dich trotzdem nach diesem Tag.`);
  return { frist, fristText: `${monate} Monate ab ${tagAlsText(kenntnis)}${frist === ende ? "" : `. Der ${tagAlsText(ende)} ist kein Werktag, deshalb verschoben (§ 108 Abs. 3 AO)`}` };
}

function anzeige(d: Schenkungsdatei, wissen: Wissen, hinweise: string[]): Schenkungsergebnis["anzeige"] {
  const unnoetig = (grund: string) => ({ noetig: false, grund, frist: null, fristText: null, beschenkter: null });
  if (d.urkunde === "deutscher-notar") return unnoetig("Ein deutscher Notar hat die Schenkung beurkundet und meldet sie (§ 30 Abs. 3 Satz 2 ErbStG).");
  if (d.urkunde === "testament-eroeffnet" && !d.auslandsvermoegen && !d.firmenanteil && d.immobilien.length === 0) {
    hinweise.push("Ohne eigene Anzeige geht es nur, wenn du aus dem eröffneten Testament oder Erbvertrag erbst und daraus klar hervorgeht, wie du mit dem Verstorbenen verwandt bist. Im Zweifel anzeigen.");
    return unnoetig("Ein deutsches Gericht, ein deutscher Notar oder ein deutscher Konsul hat das Testament oder den Erbvertrag eröffnet (§ 30 Abs. 3 Satz 1 ErbStG).");
  }
  if (d.art === "erbfall") return { noetig: true, grund: `Wer erbt, muss das schriftlich anzeigen (§ 30 Abs. 1 ErbStG).${d.urkunde === "testament-eroeffnet" && (d.firmenanteil || d.immobilien.length > 0) ? ` Mit ${d.firmenanteil ? "einem GmbH-Anteil" : "einer Immobilie"} gilt das auch bei eröffnetem Testament (§ 30 Abs. 3 Satz 1 ErbStG).` : ""}`, ...fristAb(d.bekanntSeit, wissen, hinweise), beschenkter: null };
  // Der Schenker kennt die Schenkung ab dem Tag der Ausführung, auch wenn der Beschenkte erst später davon erfährt.
  const schenker = fristAb(d.am, wissen, hinweise);
  const beschenkter = d.bekanntSeit > d.am ? fristAb(d.bekanntSeit, wissen, hinweise) : null;
  return {
    noetig: true, ...schenker, beschenkter,
    grund: `Beide müssen die Schenkung schriftlich anzeigen, Schenker und Beschenkter (§ 30 Abs. 1 und 2 ErbStG).${beschenkter ? " Jeder hat seine eigene Frist. Ein gemeinsamer Brief muss bis zur früheren ankommen." : ""}`,
  };
}

/** Was das Finanzamt wissen will, ist genauer als die Auswahl in der Datei (§ 30 Abs. 4 Nr. 5 ErbStG). */
const verhaeltnisImBrief = (d: Schenkungsdatei): string =>
  d.verhaeltnis === "sonstige" ? "[eintragen, z. B. Großneffe oder Lebensgefährtin]" : `[genau eintragen, zur Auswahl: ${VERHAELTNISSE[d.verhaeltnis]}]`;

function brief(d: Schenkungsdatei, immobilien: readonly Immobilienergebnis[], firma: Firmenanteilergebnis | null): string {
  const schenkung = d.art === "schenkung";
  const geber = schenkung ? "Schenker" : "Verstorbene Person";
  const person = (wer: string, name: string): string[] => [`${wer}: ${name}`, "  Steuer-Identifikationsnummer: [eintragen]", "  Beruf: [eintragen]", `  ${wer === "Verstorbene Person" ? "Letzte Anschrift" : "Anschrift"}: [eintragen]`];
  return [
    "An das Finanzamt [zuständig für Erbschaft- und Schenkungsteuer]", "", "[Ort, Datum]", "",
    `Anzeige ${schenkung ? "einer Schenkung" : "eines Erwerbs von Todes wegen"} nach § 30 ErbStG`, "",
    "Sehr geehrte Damen und Herren,", "", "hiermit wird folgender Erwerb angezeigt:", "",
    ...person(geber, d.von), ...person(schenkung ? "Beschenkte Person" : "Erwerber", d.an), "",
    ...(schenkung ? [`Ausgeführt am: ${tagAlsText(d.am)}`, ...(d.bekanntSeit > d.am ? [`Der beschenkten Person bekannt seit: ${tagAlsText(d.bekanntSeit)}`] : []), "Rechtsgrund: Schenkung"] : [`Todestag: ${tagAlsText(d.am)}`, "Sterbeort: [eintragen]", `Kenntnis seit: ${tagAlsText(d.bekanntSeit)}`, "Rechtsgrund: [gesetzliche Erbfolge, Testament, Vermächtnis oder Pflichtteil]"]),
    `Verhältnis des Erwerbers: ${verhaeltnisImBrief(d)}`, "",
    "Gegenstand und Wert:",
    ...(d.firmenanteil && firma ? [`- Geschäftsanteil an ${d.firmenanteil.gesellschaft}, Nennbetrag ${alsText(d.firmenanteil.uebertragen)}: ${alsText(firma.wertCent)}`] : []),
    ...d.immobilien.flatMap((x, i) => immobilieImBrief(x, immobilien[i] as Immobilienergebnis)),
    ...(d.ausland ? auslandImBrief(d.ausland) : []),
    ...d.positionen.map((p) => `- ${p.was}: ${alsText(p.betrag)}${p.steuerfrei ? `, ${GESCHENK_BEFREIUNGEN[p.steuerfrei]}` : ""}`),
    ...(d.gegenstaende && d.gegenstaende.hausrat > 0 ? [`- Hausrat: ${alsText(d.gegenstaende.hausrat)}`] : []), ...(d.gegenstaende && d.gegenstaende.andere > 0 ? [`- Andere bewegliche Gegenstände [aufzählen]: ${alsText(d.gegenstaende.andere)}`] : []),
    ...(d.abzuege.length > 0 ? ["Davon gehen ab:", ...d.abzuege.map((p) => `- ${p.was}: ${alsText(p.betrag)}`)] : []), "",
    ...(d.fruehere.length > 0
      ? ["Frühere Zuwendungen derselben Person:", ...d.fruehere.map((f) => `- ${tagAlsText(f.am)}: [Art eintragen], ${alsText(f.wert)}`)]
      : ["Frühere Zuwendungen derselben Person: keine"]),
    ...(d.ausland && d.ausland.steuern.length > 0 ? ["", "Im Ausland gezahlte Steuer, deren Anrechnung nach § 21 ErbStG beantragt wird:", ...d.ausland.steuern.map((s) => `- ${staatsname(s.staat)}: ${alsText(s.betrag)}, entstanden am ${tagAlsText(s.entstandenAm)}`), "Bescheid und Zahlungsbeleg: [beilegen]"] : []),
    ...(d.pflege ? ["", "Der Erwerber hat die Person gepflegt oder unterhalten. Der Freibetrag nach § 13 Abs. 1 Nr. 9 ErbStG wird beantragt. Nachweise: [eintragen]"] : []),
    ...(d.zugewinn ? ["", `Güterstand: Zugewinngemeinschaft seit ${tagAlsText(d.zugewinn.beginn)}. Der Ausgleich nach § 5 Abs. 1 ErbStG wird beantragt. Aufstellung der Vermögen: [beilegen]`] : []),
    ...(d.steuerUebernahme ? ["", schenkung ? "Die Schenkungsteuer übernimmt: [Schenker oder andere Person eintragen]" : "Die Steuer soll nach dem Willen der verstorbenen Person zahlen: [eintragen]"] : []),
    "", "Mit freundlichen Grüßen", "", "", schenkung ? "[Unterschriften von Schenker und beschenkter Person]" : "[Unterschrift]",
  ].join("\n");
}

/** Wege, die das Recht offen lässt. `hoch` ergibt die höhere Steuer und steht im Ergebnis, `niedrig` nur als Hinweis. */
type Auslegung = "hoch" | "niedrig";

/** Entlastungsbetrag. Gerundet wie in H E 19a.2 und 19a.3: Anteil und eigene Steuer nach oben, Steuer nach Klasse I nach unten. */
function entlastung(rest: Cent, anfall: Cent, eigeneSteuer: Cent, steuerKlasse1: Cent) {
  const nenner = BigInt(Math.max(rest, anfall));
  const hundertstel = (BigInt(rest) * 10_000n + nenner - 1n) / nenner;
  const eigenCent = Number((BigInt(eigeneSteuer) * hundertstel + 999_999n) / 1_000_000n) * 100;
  const klasse1Cent = Number((BigInt(steuerKlasse1) * hundertstel) / 1_000_000n) * 100;
  return { anteilProzent: Number(hundertstel) / 100, eigenCent, klasse1Cent, entlastungCent: Math.min(eigeneSteuer, Math.max(0, eigenCent - klasse1Cent)) };
}

/** Für Nebenrechnungen zur ersten Steuer */
const ohneVerstoss = (f: Schenkungsdatei["firmenanteil"]): Schenkungsdatei["firmenanteil"] => f && { ...f, stand: null, verstoss: null };

function zugewinnhinweise(d: Schenkungsdatei, nichtAbgezogen: Cent, freiCent: Cent, ohneGegenstaendeCent: Cent, steuerCent: Cent): string[] {
  return [
    "Der Zugewinnausgleich hier gilt nur für die Steuer. Geld bekommst du dadurch nicht. Das Finanzamt will das Vermögen von euch beiden am Anfang und am Ende sehen, mit Belegen.",
    ...(d.zugewinn?.indexTodesjahr ? ["Den Preisindex für das Todesjahr hast du selbst eingetragen. Vergleich ihn mit dem Wert, den das Bundesfinanzministerium später veröffentlicht."] : []),
    ...(steuerCent > 0 && ohneGegenstaendeCent > freiCent ? [`Steuerfreier Hausrat und steuerfreie Gegenstände kürzen hier den Zugewinnausgleich, von ${alsText(ohneGegenstaendeCent)} auf ${alsText(freiCent)}. Ob das so sein muss, ist rechtlich offen (§ 5 Abs. 1 Satz 6 ErbStG). Die Steuer ist deshalb eine Obergrenze.`] : []),
    ...(steuerCent > 0 && nichtAbgezogen > 0 ? ["Ein Teil der übrigen Schulden zählt nicht, weil er auf Steuerfreies entfällt. Ob das den Zugewinnausgleich wieder erhöht, ist für uns nicht amtlich belegt. Das Programm erhöht ihn nicht. Die Steuer ist deshalb eine Obergrenze."] : []),
  ];
}

/** Schenkung- und Erbschaftsteuer für einen Erwerb, mit früheren Erwerben derselben Person (§§ 10, 14 bis 19 ErbStG). */
export const berechneSchenkung = (inhalt: string, heute: Tag): Schenkungsergebnis => rechne(leseSchenkung(inhalt, heute), heute);

/** Rechnet den Fall mit weniger Befreiung noch einmal. Alles andere bleibt, wie es am Tag des Erwerbs war (§ 175 Abs. 1 Satz 1 Nr. 2 AO). */
function rechneNachsteuer(d: Schenkungsdatei, heute: Tag, folge: Verstossfolge, bisher: { steuerCent: Cent; entlastungCent: Cent }): Nachsteuer {
  const { korrekturen, ...rest } = folge;
  const neu = korrekturen.map((k) => rechne(d, heute, { ...k, entlastungCent: bisher.entlastungCent })).sort((a, b) => b.steuerCent - a.steuerCent);
  const [hoechste] = neu as [Schenkungsergebnis];
  // Der Anteil für § 19a ErbStG ist auf 0,01 % gerundet. Bei einem sehr kleinen Verkauf kann die neue Steuer dadurch ein paar Euro unter der alten liegen
  const mehr = (steuerCent: Cent): Cent => Math.max(0, steuerCent - bisher.steuerCent);
  const nachsteuerCent = mehr(hoechste.steuerCent);
  const mindestens = mehr((neu.at(-1) as Schenkungsergebnis).steuerCent);
  const rundung = nachsteuerCent - (hoechste.steuerCent - bisher.steuerCent);
  return {
    ...rest, neueSteuerCent: hoechste.steuerCent, nachsteuerCent,
    mindestensCent: mindestens === nachsteuerCent ? null : mindestens,
    offeneRechtsfragen: mindestens === nachsteuerCent ? [] : rest.offeneRechtsfragen,
    rechnung: [...rest.rechnung, ...hoechste.rechnung.slice((hoechste.firmenanteil?.rechnung.length ?? 0) + d.immobilien.length).map((b) => ({ ...b, titel: `Nach dem Verstoß: ${b.titel}` })), { titel: "Nachsteuer", schritte: [
      { text: "Steuer nach dem Verstoß", betragCent: hoechste.steuerCent },
      { text: "Steuer bisher", betragCent: -bisher.steuerCent },
      ...(rundung > 0 ? [{ text: "Unterschied aus der Rundung, zählt nicht", betragCent: rundung }] : []),
      { text: "Nachsteuer", betragCent: nachsteuerCent },
    ] }],
  };
}

function rechne(d: Schenkungsdatei, heute: Tag, korrektur: (Korrektur & { entlastungCent: Cent }) | null = null, auslegung: Auslegung = "hoch"): Schenkungsergebnis {
  const wissen = ladeWissen("schenkung", jahrVon(d.am));
  const { klasse, freibetragCent } = einordnung(d.verhaeltnis, d.art, wissen);
  const hinweise: string[] = [];

  const vorVerstoss = d.firmenanteil ? berechneFirmenanteil(d.firmenanteil, d.am, heute, wissen) : null;
  const folge = d.firmenanteil && vorVerstoss && !korrektur ? verstossfolge(d.firmenanteil, vorVerstoss, heute, klasse, wissen) : null;
  const firma = vorVerstoss && korrektur ? { ...vorVerstoss, steuerfreiCent: korrektur.steuerfreiCent, restCent: korrektur.entlastetCent } : vorVerstoss;
  if (folge && d.steuerUebernahme) throw new SteuernFehler("Nicht unterstützt: Nach dem Erwerb gab es einen Verstoß gegen die Regeln für Firmenvermögen, und die Steuer hat jemand anderes übernommen. Ob das auch für die Nachsteuer gilt, hängt von eurer Vereinbarung ab (R E 13a.1 Abs. 3 ErbStR). Bitte an eine Steuerberatung wenden. Für die Anzeige beim Finanzamt läuft meist nur ein Monat (§ 13a Abs. 7 ErbStG).");
  if (folge && d.pflege && klasse !== 1 && ((firma?.restCent ?? 0) > 0 || folge.korrekturen.some((k) => k.entlastetCent > 0))) throw new SteuernFehler("Nicht unterstützt: Nach dem Erwerb gab es einen Verstoß gegen die Regeln für Firmenvermögen, und es gibt den Freibetrag für Pflege in Steuerklasse II oder III. Wie hoch die Entlastung nach § 19a ErbStG ist, ist dann offen, und damit auch die Nachsteuer. Bitte an eine Steuerberatung wenden. Für die Anzeige beim Finanzamt läuft meist nur ein Monat (§ 13a Abs. 7 ErbStG).");
  if (firma) hinweise.push(...firma.hinweise);
  const versorgungsrest = gekuerzterVersorgungsfreibetrag(d, wissen);
  hinweise.push(...versorgungsrest.hinweise);

  const immobilien = d.immobilien.map((i) => rechneImmobilie(i, d, ladeWissen("schenkung-immobilie", jahrVon(d.am))));
  const rechnung: Schenkungsergebnis["rechnung"] = [...(firma?.rechnung ?? []), ...immobilien.map((i) => ({ titel: `Immobilie: ${i.was}`, schritte: i.schritte }))];
  const imAusland = (d.ausland?.vermoegen ?? []).map((p) => rechneAuslandsposten(p, d.am));
  rechnung.push(...imAusland.map((p, i) => ({ titel: `${staatsname(d.ausland?.vermoegen[i]?.staat ?? "")}: ${p.was}`, schritte: p.schritte })));
  const einzelne = [...immobilien, ...imAusland];
  const befreiung = befreiungswissen(d.am);
  const gegenstaende = d.gegenstaende ? rechneGegenstaende(d.gegenstaende, klasse, befreiung) : null;
  const erwerb: Rechenschritt[] = [
    ...(firma ? [{ text: `Anteil an ${firma.gesellschaft}`, betragCent: firma.wertCent }] : []),
    ...(firma && firma.steuerfreiCent > 0 ? [{ text: "Davon steuerfrei als Firmenvermögen", betragCent: -firma.steuerfreiCent }] : []),
    ...einzelne.map((i) => ({ text: i.was, betragCent: i.restCent })),
    ...d.positionen.flatMap((p) => [{ text: p.was, betragCent: p.betrag }, ...(p.steuerfrei ? [{ text: `Davon ab: ${GESCHENK_BEFREIUNGEN[p.steuerfrei]}`, betragCent: -p.betrag }] : [])]), ...(gegenstaende?.schritte ?? []), ...d.abzuege.map((p) => ({ text: p.was, betragCent: -p.betrag })),
  ];
  const nichtAbgezogen = nichtAbziehbar({ positionen: [...d.positionen, ...(d.gegenstaende ? [{ was: "Gegenstände", betrag: d.gegenstaende.hausrat + d.gegenstaende.andere, steuerfrei: null, formular: null }] : [])], abzuege: d.abzuege }, einzelne, firma);
  if (nichtAbgezogen > 0) erwerb.push({ text: "Nicht abziehbar: Anteil der Schulden, der auf Steuerfreies entfällt", betragCent: nichtAbgezogen });
  // Steuerfreies zählt nicht mit, und nur Schulden, die zu einem Gegenstand gehören, gehen ab. Freibeträge und alle anderen Schulden und Kosten nicht (R E 19a.2 Abs. 1 Satz 3 und 4)
  let vermoegensanfall = (firma ? firma.wertCent - firma.steuerfreiCent : 0) + summe(immobilien.map((i) => i.restCent))
    + summe(d.positionen.filter((p) => !p.steuerfrei).map((p) => p.betrag)) + (d.gegenstaende ? d.gegenstaende.hausrat + d.gegenstaende.andere : 0) - (gegenstaende?.befreitCent ?? 0) - summe(d.abzuege.filter((a) => a.art === "position").map((a) => a.betrag));
  if (d.erbfallkosten) {
    const { nachgewiesen, pauschale } = d.erbfallkosten;
    const abzug = Math.max(nachgewiesen, pauschale);
    if (abzug > 0) erwerb.push({ text: nachgewiesen > pauschale ? "Erbfallkosten laut Belegen" : "Erbfallkosten, Pauschale", betragCent: -abzug });
  }
  const bisher = (): Cent => Math.max(0, summe(erwerb.map((s) => s.betragCent)));
  if (d.pflege) {
    const { freiCent, schritte } = rechnePflege(d.pflege, befreiung);
    rechnung.push({ titel: "Freibetrag für Pflege (§ 13 Abs. 1 Nr. 9 ErbStG)", schritte });
    const frei = Math.min(freiCent, bisher());
    erwerb.push({ text: "Freibetrag für Pflege, höchstens der Erwerb", betragCent: -frei });
    // R E 19a.2 Abs. 1 Satz 3 nennt alle Befreiungen nach § 13, R E 10.1 zieht diese erst nach dem Vermögensanfall ab
    if (auslegung === "niedrig") vermoegensanfall -= frei;
  }
  // Ob etwas eine Obergrenze ist, zählt nur, wenn am Ende Steuer bleibt.
  let zugewinnCent = 0;
  let zumZugewinn = (_: Cent): string[] => [];
  if (d.zugewinn) {
    const befreit = summe(einzelne.map((i) => i.befreitCent - (i.lastenCent - i.abziehbarCent))) + (firma?.steuerfreiCent ?? 0) + (gegenstaende?.befreitCent ?? 0);
    const erworben = summe([firma?.wertCent ?? 0, ...d.positionen.map((p) => p.betrag), d.gegenstaende?.hausrat ?? 0, d.gegenstaende?.andere ?? 0, ...einzelne.map((i) => i.wertCent - i.lastenCent), ...d.abzuege.map((a) => -a.betrag)]);
    const nachlass = d.zugewinn.steuerwert + d.zugewinn.vertraege;
    if (erworben > nachlass) throw new SteuernFehler(`Die Angaben passen nicht zusammen: Du bekommst nach Schulden ${alsText(erworben)}, aber „steuerwert“ und „vertraege“ unter „zugewinn“ sind zusammen nur ${alsText(nachlass)}. Bitte prüfen.`);
    const { freiCent, schritte } = rechneZugewinn(d.zugewinn, d.am, befreit);
    rechnung.push({ titel: "Zugewinnausgleich (§ 5 Abs. 1 ErbStG)", schritte });
    erwerb.push({ text: "Zugewinnausgleich, höchstens der Erwerb", betragCent: -Math.min(freiCent, bisher()) });
    zugewinnCent = freiCent;
    const ohneGegenstaendeCent = rechneZugewinn(d.zugewinn, d.am, befreit - (gegenstaende?.befreitCent ?? 0)).freiCent;
    zumZugewinn = (steuerCent) => zugewinnhinweise(d, nichtAbgezogen, freiCent, ohneGegenstaendeCent, steuerCent);
  }
  if (d.steuerUebernahme) {
    const ohne = bisher();
    const netto = abgerundet(ohne - Math.min(versorgungsrest.freiCent, ohne) - freibetragCent);
    const darauf = steuer(netto, klasse, wissen);
    const ohneEntlastung = darauf.steuerCent;
    const mindert = auslegung === "niedrig" && firma && firma.restCent > 0 && klasse !== 1 ? entlastung(firma.restCent, vermoegensanfall, ohneEntlastung, steuer(netto, 1, wissen).steuerCent).entlastungCent : 0;
    const uebernommen = ohneEntlastung - mindert;
    rechnung.push({ titel: "Übernommene Steuer (§ 10 Abs. 2 ErbStG)", schritte: [
      { text: "Erwerb ohne die Steuer", betragCent: ohne },
      { text: "Zu versteuern nach Freibeträgen, auf 100 € abgerundet", betragCent: netto },
      { text: `Steuer darauf, ${darauf.satz} %${darauf.haerteausgleich ? " mit Härteausgleich" : ""}`, betragCent: ohneEntlastung },
    ] });
    erwerb.push({ text: "Übernommene Steuer, zählt als weiteres Geschenk", betragCent: uebernommen });
    if (auslegung === "hoch") vermoegensanfall += uebernommen;
    hinweise.push(`Die Steuer zahlt jemand anderes. Deshalb zählt sie selbst zum Erwerb, aber nur einmal. ${d.art === "schenkung" ? "Das gilt, wenn es zur Schenkung so vereinbart ist. " : ""}Zahlt diese Person nicht, kann sich das Finanzamt trotzdem an den Empfänger halten (§ 20 Abs. 1 ErbStG).`);
  }
  const wertCent = bisher();
  erwerb.push({ text: "Wert des Erwerbs", betragCent: wertCent });
  rechnung.push({ titel: d.art === "schenkung" ? "Was geschenkt wurde" : "Was geerbt wurde", schritte: erwerb });

  if (versorgungsrest.schritte.length > 0) rechnung.push({ titel: "Versorgungsfreibetrag (§ 17 ErbStG)", schritte: versorgungsrest.schritte });
  // Mehr als den Erwerb selbst kann dieser Freibetrag nicht mindern, er gilt nicht für frühere Schenkungen.
  const versorgung = Math.min(versorgungsrest.freiCent, wertCent);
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
    const rest = volleEuro(Math.max(0, steuerGesamt.steuerCent - abzug));
    const mindestens = Math.max(rest, steuerAllein.steuerCent);
    const hoechstens = volleEuro((wertCent * wissen.wert("hoechstanteil")) / 100);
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
    if (hoechstens < mindestens && d.ausland && d.ausland.steuern.length > 0) throw new SteuernFehler("Nicht unterstützt: Die Steuer ist auf die Hälfte des Erwerbs begrenzt (§ 14 Abs. 3 ErbStG), und es gibt ausländische Steuer. In welcher Reihenfolge beides gilt, ist für uns nicht amtlich belegt. Ohne „steuern“ rechnet das Programm eine Obergrenze.");
    if (hoechstens < mindestens) rechnung.push({ titel: "Obergrenze: die Hälfte dieses Erwerbs (§ 14 Abs. 3 ErbStG)", schritte: [{ text: "Höchste Steuer", betragCent: hoechstens }] });
  }
  let entlastungCent = 0;
  if (korrektur?.entlastungFest) {
    entlastungCent = Math.min(steuerCent, korrektur.entlastungCent);
    steuerCent -= entlastungCent;
    rechnung.push({ titel: "Entlastung für Firmenvermögen (§ 19a ErbStG), wie vor dem Verstoß", schritte: [{ text: "Entlastung", betragCent: entlastungCent }, { text: "Steuer danach", betragCent: steuerCent }] });
  } else if (firma && firma.restCent > 0 && klasse !== 1 && steuerCent > 0) {
    if (fruehere.length > 0) throw new SteuernFehler("Auf den Teil des Firmenanteils, der zu versteuern ist, gibt es in Steuerklasse II und III eine Entlastung (§ 19a ErbStG). Zusammen mit früheren Schenkungen derselben Person rechnet das Programm sie nicht. Bitte an eine Steuerberatung wenden.");
    const e = entlastung(firma.restCent, vermoegensanfall, steuerCent, steuer(allein, 1, wissen).steuerCent);
    entlastungCent = e.entlastungCent;
    steuerCent -= entlastungCent;
    rechnung.push({ titel: `Entlastung für Firmenvermögen: Steuersatz wie Steuerklasse I (§ 19a ErbStG), Anteil ${String(e.anteilProzent).replace(".", ",")} %`, schritte: [
      { text: `Anteil an der Steuer nach Klasse ${"I".repeat(klasse)}`, betragCent: e.eigenCent },
      { text: "Anteil an der Steuer nach Klasse I", betragCent: -e.klasse1Cent },
      { text: "Entlastung", betragCent: e.entlastungCent },
      { text: "Steuer danach", betragCent: steuerCent },
    ] });
  }
  let anrechnung: Anrechnung[] = [];
  if (d.ausland && d.ausland.steuern.length > 0) {
    const gesamt = summe([...einzelne.map((i) => i.restCent), ...d.positionen.map((p) => (p.steuerfrei ? 0 : p.betrag)), ...(gegenstaende?.schritte.map((s) => s.betragCent) ?? []), ...d.abzuege.map((a) => (a.art === "position" ? -a.betrag : 0))]);
    const a = rechneAnrechnung(d.ausland, d.am, imAusland, gesamt, steuerCent, fruehere.length > 0);
    anrechnung = a.anrechnungen;
    steuerCent = volleEuro(Math.max(0, steuerCent - summe(anrechnung.map((x) => x.angerechnetCent))));
    if (anrechnung.length > 0) rechnung.push({ titel: "Anrechnung der Steuer aus dem Ausland (§ 21 ErbStG)", schritte: [...a.schritte, { text: "Bleibt an deutscher Steuer, auf volle Euro", betragCent: steuerCent }] });
    hinweise.push(...a.hinweise);
  }
  if (steuerCent > 0 && steuerCent <= wissen.wert("kleinbetrag")) {
    hinweise.push(`Gerechnet sind ${alsText(steuerCent)}. Bis ${alsText(wissen.wert("kleinbetrag"))} setzt das Finanzamt keine Steuer fest (§ 22 ErbStG).`);
    steuerCent = 0;
  }
  hinweise.push(...auslandshinweise(d, anrechnung, fruehere.length > 0, steuerCent));

  const offeneEntlastung = firma !== null && firma.restCent > 0 && klasse !== 1 && !korrektur && auslegung === "hoch" && (d.pflege !== null || d.steuerUebernahme);
  const niedrigerCent = offeneEntlastung ? rechne({ ...d, firmenanteil: ohneVerstoss(d.firmenanteil) }, heute, null, "niedrig").steuerCent : steuerCent;
  if (niedrigerCent < steuerCent) {
    hinweise.push(`Wie ${[d.pflege && "der Freibetrag für Pflege", d.steuerUebernahme && "die übernommene Steuer"].filter((x) => x).join(" und ")} bei der Entlastung für Firmenvermögen zählt, ist für uns nicht amtlich belegt (§ 19a Abs. 3 ErbStG). Die Steuer ist deshalb eine Obergrenze. Günstiger gerechnet wären es ${alsText(niedrigerCent)}.`);
  }
  const nachsteuer = folge ? rechneNachsteuer(d, heute, folge, { steuerCent, entlastungCent }) : null;

  if (nachsteuer && d.zugewinn && (nichtAbgezogen > 0 || (gegenstaende?.befreitCent ?? 0) > 0)) nachsteuer.hinweise.push(`Auch der Zugewinnausgleich ist neu gerechnet.${steuerCent > 0 ? " Die bisherige Steuer hier ist eine Obergrenze. Steht im Bescheid weniger, ist die Nachsteuer höher. Zieh dafür den Betrag aus dem Bescheid von der neuen Steuer ab." : ""}`);
  hinweise.push(...zumZugewinn(Math.max(steuerCent, nachsteuer?.neueSteuerCent ?? 0)));
  const mitNachsteuer = (nachsteuer?.nachsteuerCent ?? 0) > 0;
  if ((steuerCent > 0 || mitNachsteuer) && versorgungsrest.schritte.length > 0 && d.versorgung && d.versorgung.renten.length > 0) hinweise.push("Beginnt eine Rente erst nach dem Sterbevierteljahr oder später, ist das nicht abgezinst. R E 17 ErbStR nennt dafür keinen Abzug. Die Steuer kann dadurch etwas zu hoch sein.");
  if (d.verhaeltnis === "ehepartner" && d.art === "erbfall" && (steuerCent > 0 || mitNachsteuer) && !d.zugewinn) hinweise.push(`Ohne Ehevertrag ist meist ein Teil als Zugewinnausgleich steuerfrei (§ 5 ErbStG). Der ist hier nicht abgezogen. Die Steuer ist dann eine Obergrenze.${mitNachsteuer ? " Das gilt auch für die neue Steuer nach dem Verstoß. Die Nachsteuer kann deshalb viel niedriger sein, auch null." : ""} Mit dem Abschnitt „zugewinn“ rechnet das Programm ihn${d.ausland?.steuern.length ? ", aber nicht zusammen mit Steuer aus dem Ausland" : ""}.`);
  if (d.pflege) hinweise.push("Den Freibetrag für Pflege gibt es nur, soweit das Geschenk oder Erbe ein angemessener Lohn dafür ist. Das entscheidet das Finanzamt. Sammle Nachweise: Pflegegrad oder Attest, Art und Dauer der Hilfe.");
  const ohneGeschenkbefreiungCent = d.positionen.some((p) => p.steuerfrei) ? rechne({ ...d, firmenanteil: ohneVerstoss(d.firmenanteil), positionen: d.positionen.map((p) => ({ ...p, steuerfrei: null })) }, heute).steuerCent : null;
  if (ohneGeschenkbefreiungCent !== null) hinweise.push(`Für übliche Geschenke, Unterhalt und Ausbildung gibt es keinen festen Betrag. Es kommt auf Anlass und Vermögen an, und das Finanzamt entscheidet. Zu viel Unterhalt ist ganz steuerpflichtig, nicht nur der Teil darüber (§ 13 Abs. 2 ErbStG). Ohne diese Befreiung wäre die Steuer ${alsText(ohneGeschenkbefreiungCent)}.`);
  hinweise.push(...adoptionshinweise(d));
  if (klasse !== 1 && !d.adoption) hinweise.push("Gab es in der Familie eine Adoption? Dann kann eine günstigere Steuerklasse gelten (§ 15 Abs. 1a ErbStG). Mit dem Abschnitt „adoption“ prüft das Programm, welches Verhältnis gilt. Die Frist für die Anzeige läuft trotzdem weiter.");
  const a = anzeige(d, wissen, hinweise);
  if (a.frist && a.frist < heute) hinweise.unshift(`Die Frist für die Anzeige ist ${a.beschenkter ? "für den Schenker " : ""}am ${tagAlsText(a.frist)} abgelaufen${a.beschenkter && a.beschenkter.frist < heute ? `, für den Beschenkten am ${tagAlsText(a.beschenkter.frist)}` : ""}. Ist sie noch nicht beim Finanzamt, hol sie bald nach. Wer sie verschweigt, kann Steuern hinterziehen.`);
  if (a.noetig && steuerCent === 0) hinweise.push("Auch ohne Steuer gehört der Erwerb angezeigt: Das Finanzamt zählt ihn zehn Jahre lang mit.");
  hinweise.push("Zu zahlen ist erst nach dem Bescheid. Eine Steuererklärung gibst du nur ab, wenn das Finanzamt sie verlangt. Es muss dir dafür mindestens einen Monat Zeit geben (§ 31 Abs. 1 ErbStG).");
  if (firma) hinweise.unshift("Das Bundesverfassungsgericht prüft die Steuerbefreiung für Firmenvermögen (1 BvR 804/22). Die Regeln können sich ändern. Am 01.01.2027 gab es kein Urteil, gerechnet ist mit dem Gesetz von diesem Tag. Prüf vor jedem Schritt den Stand.");
  else if (jahrVon(d.am) >= 2027) hinweise.push("Ein Verfahren zur Erbschaftsteuer liegt beim Bundesverfassungsgericht. Gerechnet ist mit dem Gesetz, Stand 01.01.2027. Prüf vor größeren Schritten, ob es sich geändert hat.");

  if (d.art === "schenkung" && d.am > heute) hinweise.push(`Ist vor der Schenkung eine Rechtsfrage offen? ${AUSKUNFT_VORHER}`);

  const ohneFamilienheimCent = d.art === "erbfall" && d.immobilien.some((i) => i.familienheim) ? rechne({ ...d, firmenanteil: ohneVerstoss(d.firmenanteil), immobilien: d.immobilien.map((i) => ({ ...i, familienheim: null })) }, heute).steuerCent : null;
  const zuImmobilien = d.immobilien.length > 0 ? immobilienhinweise(d, heute, steuerCent, ohneFamilienheimCent) : { hinweise: [], termine: [] };
  hinweise.push(...zuImmobilien.hinweise);

  const jahre = wissen.wert("zusammenrechnungJahre");
  return {
    art: d.art, von: d.von, an: d.an, am: d.am, heute, verhaeltnis: VERHAELTNISSE[d.verhaeltnis], steuerklasse: klasse, freibetragCent, wertCent, firmenanteil: firma, steuerCent, nachsteuer, entlastungCent,
    immobilien: immobilien.map(({ schritte: _, ...rest }) => rest), anrechnung, ohneFamilienheimCent, ohneGeschenkbefreiungCent, termine: zuImmobilien.termine, rechnung,
    anzeige: a,
    freibetragRestCent: Math.max(0, freibetragCent - frueherCent - wertCent),
    zaehltNichtMehr: [...fruehere.map((f) => ({ am: f.am, wertCent: f.wert })), { am: d.am, wertCent }].map((e) => ({ ...e, ab: nachJahren(e.am, jahre) })),
    brief: a.noetig ? brief(d, immobilien, firma) : null,
    ausfuellhilfe: ausfuellhilfe(d, immobilien, imAusland, zugewinnCent),
    hinweise, quellen: [...Object.entries(wissen.datei.quellen).filter(([name]) => firma !== null || !NUR_FIRMENANTEIL.test(name)).map(([, q]) => q), ...immobilienquellen(d), ...befreiungsquellen(d), ...versorgungsquellen(d), ...auslandsquellen(d), ...adoptionsquellen(d), ...erklaerungsquellen(d)], nichtUnterstuetzt: SCHENKUNG_NICHT_UNTERSTUETZT,
  };
}
