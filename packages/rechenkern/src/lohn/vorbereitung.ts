import { type Tag, jahrVon, plusMonate, plusTage, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsEingabe, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT } from "../holding/format.ts";
import { bescheinigungBis } from "./anmeldung.ts";
import { type Beschaeftigung, LOHN_NICHT_UNTERSTUETZT, type Lohndatei } from "./format.ts";
import { leseLohn } from "./lesen.ts";

export const LOHN_PHASEN = ["Vor dem Beginn", "Zum Beginn", "Danach", "Jeden Monat", "Nach dem Jahresende"] as const;
export interface Lohnschritt {
  phase: (typeof LOHN_PHASEN)[number];
  /** spätester Tag, null, wenn es keinen festen gibt */
  bis: Tag | null;
  text: string;
  fundstelle: string;
}

export interface Minijobkosten {
  lohnCent: Cent;
  posten: { text: string; satz: string; cent: Cent }[];
  /** ohne Umlagen und Berufsgenossenschaft */
  summeCent: Cent;
}

export type Geschaeftsfuehrung = Extract<Beschaeftigung, { art: "geschaeftsfuehrung" }>;

export interface Gehaltspruefung {
  /** Alle Gehälter an Gesellschafter in der Geschäftsführung, für ein ganzes Jahr */
  gehaelterJahrCent: Cent;
  gewinnDanachCent: Cent | null;
  /**
   * Faustregel aus Rn. 16 des BMF-Schreibens: Danach bleibt mindestens so viel Gewinn, wie Gehalt gezahlt wird.
   * null ohne Gewinn, oder wenn es auf den Anteil der Firma an den Sozialabgaben ankommt
   */
  faustregelErfuellt: boolean | null;
  /** Wie hoch dieser Anteil im Jahr sein darf, damit die Faustregel erfüllt ist. null, wenn es darauf nicht ankommt */
  sozialabgabenHoechstensCent: Cent | null;
  beherrschend: "ja" | "moeglich";
  sozialversicherung: "in-der-regel-nicht" | "in-der-regel-ja";
}

export interface Lohnvorbereitung {
  art: "lohn-vorbereitung";
  arbeitgeber: string;
  jahr: number;
  beginn: Tag;
  beschaeftigung: Beschaeftigung["art"];
  /** Was vor dem Beginn noch fehlt */
  fehlt: string[];
  minijobGrenzeCent: Cent;
  /** Mindestlohn für die vereinbarten Stunden, null bei Geschäftsführung */
  mindestlohnMonatCent: Cent | null;
  kosten: Minijobkosten | null;
  gehalt: Gehaltspruefung | null;
  ergebnis: string[];
  schritte: Lohnschritt[];
  hinweise: string[];
  offeneRechtsfragen: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

/** § 8 Abs. 1a SGB IV: Mindestlohn × 130 / 3, auf volle Euro aufgerundet */
export function minijobGrenze(wissen: Wissen): Cent {
  return Math.ceil((wissen.wert("mindestlohn") * wissen.wert("minijobFaktor")) / (wissen.wert("minijobTeiler") * 100)) * 100;
}

/** Zehn Wochenstunden entsprechen 130/3 Stunden im Monat (§ 8 Abs. 1a SGB IV), eine also 13/3. Aufgerundet auf ganze Cent. */
export function mindestlohnImMonat(wochenstunden: number, wissen: Wissen): Cent {
  return Math.ceil((wissen.wert("mindestlohn") * wochenstunden * wissen.wert("minijobFaktor")) / (wissen.wert("minijobTeiler") * 10 * 100));
}

const alsSatz = (satz: number): string => `${String(satz).replace(".", ",")} %`;

function pruefeArbeit(b: Extract<Beschaeftigung, { wochenstunden: number }>, wissen: Wissen): Cent {
  const grenze = minijobGrenze(wissen);
  const mindestens = mindestlohnImMonat(b.wochenstunden, wissen);
  const fehler: string[] = [];
  if (b.monatslohn < mindestens) fehler.push(`${alsText(b.monatslohn)} im Monat sind zu wenig: Für ${alsEingabe(b.wochenstunden)} Stunden in der Woche sind es mit dem Mindestlohn von ${alsText(wissen.wert("mindestlohn"))} mindestens ${alsText(mindestens)} (§ 1 MiLoG).`);
  if (b.art === "minijob" && b.monatslohn > grenze) fehler.push(`${alsText(b.monatslohn)} liegen über der Minijob-Grenze von ${alsText(grenze)} (§ 8 Abs. 1a SGB IV). Das ist kein Minijob. Nimm „angestellt“ oder einen niedrigeren Lohn mit weniger Stunden.`);
  if (b.art === "angestellt" && b.monatslohn <= grenze) fehler.push(`${alsText(b.monatslohn)} liegen nicht über der Minijob-Grenze von ${alsText(grenze)} (§ 8 Abs. 1a SGB IV). Das ist ein Minijob, nimm „minijob“.`);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return mindestens;
}

function minijobkosten(b: Extract<Beschaeftigung, { art: "minijob" }>, wissen: Wissen): Minijobkosten {
  const posten = ([
    // Zehntelprozent, damit 14,6 + 2,9 genau 17,5 ergibt
    ...(b.gesetzlichKrankenversichert ? [["Krankenversicherung", (wissen.wert("krankenversicherungAllgemein") * 10 + wissen.wert("zusatzbeitrag") * 10) / 10]] : []),
    ["Rentenversicherung", wissen.wert("minijobRente")],
    ["Pauschsteuer", wissen.wert("minijobPauschsteuer")],
  ] as [string, number][]).map(([text, satz]) => ({ text, satz: alsSatz(satz), cent: anteil(b.monatslohn, Math.round(satz * 10), 1000) }));
  return { lohnCent: b.monatslohn, posten, summeCent: summe([b.monatslohn, ...posten.map((p) => p.cent)]) };
}

/** Wer die Hälfte hält oder alle Beschlüsse verhindern kann, ist in der Regel nicht versicherungspflichtig. */
export function sozialversicherungNachAnteil(b: Pick<Geschaeftsfuehrung, "anteil" | "sperrminoritaet">, wissen: Wissen): Gehaltspruefung["sozialversicherung"] {
  return b.anteil >= wissen.wert("beherrschendAb") * EIN_PROZENT || b.sperrminoritaet === "umfassend" ? "in-der-regel-nicht" : "in-der-regel-ja";
}

/** `abgabenEnthalten`: Vom Gewinn ist der Anteil der Firma an den Sozialabgaben schon abgezogen. */
export function pruefeGehalt(b: Geschaeftsfuehrung, wissen: Wissen, abgabenEnthalten = false): Gehaltspruefung {
  const gehaelterJahrCent = (b.monatsgehalt + b.weitereGehaelter) * 12;
  const gewinnDanachCent = b.gewinnVorGehalt === null ? null : b.gewinnVorGehalt - gehaelterJahrCent;
  const sozialversicherung = sozialversicherungNachAnteil(b, wissen);
  const grenze = minijobGrenze(wissen);
  if (sozialversicherung === "in-der-regel-ja" && b.monatsgehalt <= grenze) throw new SteuernFehler(`Ein Gehalt bis ${alsText(grenze)} im Monat wäre hier ein Minijob in der Geschäftsführung. Das wird nicht unterstützt. Bitte an ein Lohnbüro oder eine Steuerberatung wenden.`);
  // Der Jahresüberschuss sinkt auch um den Anteil der Firma an den Sozialabgaben. Ihn kennt nur das Lohnprogramm.
  const mitSozialabgaben = !abgabenEnthalten && (sozialversicherung === "in-der-regel-ja" || b.weitereGehaelter > 0);
  const luft = gewinnDanachCent === null ? null : gewinnDanachCent - gehaelterJahrCent;
  const kommtDaraufAn = luft !== null && luft >= 0 && mitSozialabgaben;
  return {
    gehaelterJahrCent, gewinnDanachCent, faustregelErfuellt: luft === null || kommtDaraufAn ? null : luft >= 0, sozialabgabenHoechstensCent: kommtDaraufAn ? luft : null,
    // Mehr als die Hälfte der Stimmen ist die Regel, mit besonderen Umständen reicht weniger (H 8.5 III KStH).
    beherrschend: b.anteil > 50 * EIN_PROZENT ? "ja" : "moeglich", sozialversicherung,
  };
}

function schritte(d: Lohndatei, versichert: boolean, wissen: Wissen): Lohnschritt[] {
  const { beginn } = d;
  const b = d.beschaeftigung;
  const jahr = jahrVon(beginn);
  const gehalt = b.art === "geschaeftsfuehrung";
  const minijob = b.art === "minijob";
  const stelle = minijob ? "die Minijob-Zentrale" : "die Krankenkasse der Person";
  const s: (Lohnschritt | false)[] = [
    gehalt && { phase: "Vor dem Beginn", bis: plusTage(beginn, -1), text: "Gesellschafter beschließen Anstellung und Gehalt und halten es schriftlich fest. Bei nur einem Gesellschafter: sofort nach dem Beschluss aufschreiben und unterschreiben.", fundstelle: "§ 46 Nr. 5 und § 48 Abs. 3 GmbHG" },
    gehalt && { phase: "Vor dem Beginn", bis: plusTage(beginn, -1), text: "Anstellungsvertrag unterschreiben: Aufgaben, Beginn, fester Betrag, Tag der Zahlung, Urlaub, Krankheit, Kündigung. Danach genau so zahlen.", fundstelle: "R 8.5 Abs. 2 KStR" },
    gehalt && { phase: "Vor dem Beginn", bis: null, text: "Sozialversicherung klären: Bei der Deutschen Rentenversicherung Bund kannst du die Feststellung schon vor dem Beginn beantragen.", fundstelle: "§ 7a Abs. 1 und 4a SGB IV" },
    !d.bereitsArbeitgeber && versichert && { phase: "Vor dem Beginn", bis: null, text: "Betriebsnummer elektronisch bei der Bundesagentur für Arbeit beantragen. Ohne sie geht keine Meldung.", fundstelle: "§ 18i Abs. 1 SGB IV" },
    { phase: "Vor dem Beginn", bis: null, text: `Lohnprogramm oder Lohnbüro wählen.${d.bereitsArbeitgeber ? "" : " Dem Finanzamt mitteilen, dass du jetzt Arbeitgeber bist, und fragen, wie oft du Lohnsteuer anmeldest."}`, fundstelle: "§ 41a EStG" },
    !gehalt && { phase: "Vor dem Beginn", bis: null, text: "Ausweis ansehen. Braucht die Person einen Aufenthaltstitel: prüfen, ob er Arbeit erlaubt, und eine Kopie aufbewahren.", fundstelle: "§ 4a Abs. 5 AufenthG" },
    { phase: "Vor dem Beginn", bis: null, text: `Angaben holen: Steuer-Identifikationsnummer, Geburtstag, ob es das Hauptarbeitsverhältnis ist${versichert ? `, Sozialversicherungsnummer${minijob ? ", weitere Jobs, Art der Krankenversicherung" : ", Krankenkasse"}` : ""}.`, fundstelle: "§ 39e Abs. 4 Satz 1 EStG" },
    versichert && d.sofortmeldung && { phase: "Zum Beginn", bis: beginn, text: "Sofortmeldung an die Rentenversicherung, spätestens wenn die Arbeit beginnt. In deiner Branche ist sie Pflicht.", fundstelle: "§ 28a Abs. 4 SGB IV" },
    !gehalt && { phase: "Zum Beginn", bis: beginn, text: `Arbeitsvertrag, Teil 1: Name und Anschrift beider Seiten, Lohn und Arbeitszeit ${d.sofortmeldung ? "auf Papier mit Unterschrift aushändigen. Eine E-Mail reicht in deiner Branche nicht." : "aushändigen, auf Papier oder als Datei mit Bitte um Empfangsbestätigung."}`, fundstelle: "§ 2 Abs. 1 NachwG" },
    { phase: "Zum Beginn", bis: beginn, text: minijob ? "Steuer festlegen: 2 % Pauschsteuer an die Minijob-Zentrale oder Lohnsteuer nach Steuerklasse. Nur im zweiten Fall Steuerdaten (ELStAM) abrufen." : "Steuerdaten der Person (ELStAM) mit dem Lohnprogramm abrufen.", fundstelle: minijob ? "§ 40a Abs. 2 EStG" : "§ 39e Abs. 4 Satz 2 EStG" },
    minijob && { phase: "Zum Beginn", bis: null, text: "Rentenversicherung: Die Person zahlt einen eigenen Anteil, außer sie beantragt schriftlich bei dir die Befreiung. Den Antrag aufbewahren und melden. Bei voller Altersrente nach der Regelaltersgrenze zahlt sie nichts, außer sie will. Dein Beitrag bleibt gleich.", fundstelle: "§ 6 Abs. 1b, § 5 Abs. 4 und § 172 Abs. 3 SGB VI" },
    !gehalt && { phase: "Danach", bis: plusTage(beginn, wissen.wert("nachweisTage")), text: "Arbeitsvertrag, Teil 2: Beginn, Befristung, Ort, Tätigkeit, Probezeit, Überstunden und Arbeit auf Abruf.", fundstelle: "§ 2 Abs. 1 NachwG" },
    !d.bereitsArbeitgeber && versichert && { phase: "Danach", bis: plusTage(beginn, 28), text: "Berufsgenossenschaft: prüfen, ob der Betrieb angemeldet ist, und melden, dass es jetzt Beschäftigte gibt. Ein neuer Betrieb meldet sich innerhalb einer Woche nach der Eröffnung.", fundstelle: "§ 192 Abs. 1 und 2 SGB VII" },
    !gehalt && { phase: "Danach", bis: plusMonate(beginn, wissen.wert("nachweisMonate")), text: "Arbeitsvertrag, Teil 3: Urlaub, Fortbildung, Altersvorsorge, Kündigung und geltende Tarifverträge. Am einfachsten steht alles von Anfang an in einem Vertrag.", fundstelle: "§ 2 Abs. 1 NachwG" },
    versichert && { phase: "Danach", bis: plusTage(beginn, wissen.wert("anmeldungWochen") * 7), text: `Anmeldung an ${stelle}, mit der ersten Lohnabrechnung, spätestens an diesem Tag.`, fundstelle: "§ 28a SGB IV, § 6 DEÜV" },
    { phase: "Jeden Monat", bis: null, text: "Lohn abrechnen und überweisen, Lohnkonto führen.", fundstelle: "§ 41 EStG" },
    versichert && { phase: "Jeden Monat", bis: null, text: `Beiträge an ${stelle} zahlen, spätestens am drittletzten Bankarbeitstag desselben Monats. Den Tag nennt das Lohnprogramm.`, fundstelle: "§ 23 Abs. 1 SGB IV" },
    !gehalt && (minijob || d.sofortmeldung) && { phase: "Jeden Monat", bis: null, text: `Beginn, Ende und Dauer jedes Arbeitstags aufschreiben, spätestens ${wissen.wert("aufzeichnungTage")} Tage danach, und zwei Jahre aufbewahren.`, fundstelle: "§ 17 Abs. 1 MiLoG" },
    { phase: "Jeden Monat", bis: null, text: minijob ? "Lohnsteuer-Anmeldung: nur nötig, wenn es andere Lohnsteuer gibt oder das Finanzamt dich nicht befreit hat. Zeitraum und Frist zeigt „pnpm steuern lohnsteuer“." : "Lohnsteuer anmelden und zahlen, je nach Höhe monatlich, im Quartal oder jährlich. Zeitraum, Zeilen und Frist zeigt „pnpm steuern lohnsteuer“.", fundstelle: minijob ? "§ 41a Abs. 1 Satz 4 EStG, R 41a.1 Abs. 1 LStR" : "§ 41a EStG" },
    versichert && { phase: "Nach dem Jahresende", bis: tag(jahr + 1, 2, wissen.wert("jahresmeldungTag")), text: `Jahresmeldung zur Sozialversicherung an ${stelle}, mit der ersten Abrechnung im neuen Jahr, spätestens an diesem Tag. Meist sendet sie das Lohnprogramm.`, fundstelle: minijob ? "§ 10 Abs. 1 und § 13 Abs. 1 DEÜV" : "§ 10 Abs. 1 DEÜV" },
    versichert && { phase: "Nach dem Jahresende", bis: tag(jahr + 1, 2, wissen.wert("unfallmeldungTag")), text: "Löhne des Jahres für die Berufsgenossenschaft melden (Jahresmeldung zur Unfallversicherung).", fundstelle: "§ 28a Abs. 2a SGB IV" },
    !minijob && { phase: "Nach dem Jahresende", bis: bescheinigungBis(jahr), text: "Lohnsteuerbescheinigung elektronisch senden und der Person geben.", fundstelle: "§ 41b Abs. 1 EStG, § 93c Abs. 1 Nr. 1 AO" },
  ];
  return s.filter((x) => x !== false);
}

export const versicherungstext = (g: Gehaltspruefung): string => (g.sozialversicherung === "in-der-regel-nicht"
  ? "Sozialversicherung: in der Regel keine Pflicht, weil du Beschlüsse verhindern kannst. Kranken- und Altersvorsorge zahlst du dann selbst. Sicher ist es erst mit der Feststellung der Deutschen Rentenversicherung Bund."
  : "Sozialversicherung: in der Regel Pflicht, weil du nicht alle Beschlüsse verhindern kannst. Die Krankenkasse lässt deinen Status von der Deutschen Rentenversicherung Bund prüfen (§ 7a Abs. 1 Satz 2 SGB IV).");

export function gehaltstexte(b: Geschaeftsfuehrung, g: Gehaltspruefung): { ergebnis: string[]; fehlt: string[]; hinweise: string[] } {
  const ergebnis = [
    g.beherrschend === "ja"
      ? "Mehr als die Hälfte der Anteile: Du beherrschst die Firma in der Regel. Das Finanzamt erkennt nur an, was vorher klar vereinbart war und genau so gezahlt wird. Alles andere ist eine verdeckte Gewinnausschüttung und mindert den Gewinn nicht (R 8.5 Abs. 2 KStR)."
      : "Höchstens die Hälfte der Anteile: Auch dann kannst du als beherrschend gelten, z. B. wenn mehrere Gesellschafter gemeinsam handeln. Behandle den Vertrag so, als wäre es so: vorher, klar, schriftlich und genau so gezahlt (H 8.5 KStH).",
    versicherungstext(g),
    ...(g.gewinnDanachCent === null ? [] : [g.sozialabgabenHoechstensCent !== null
      ? `Gehälter im Jahr: ${alsText(g.gehaelterJahrCent)}. Danach bleiben ${alsText(g.gewinnDanachCent)} Gewinn vor Steuern. Davon geht noch der Anteil der Firma an den Sozialabgaben ab${g.sozialversicherung === "in-der-regel-ja" ? "" : ", wenn für die anderen Gehälter Pflicht besteht"}. Nur wenn er höchstens ${alsText(g.sozialabgabenHoechstensCent)} im Jahr beträgt, ist die Faustregel der Finanzverwaltung erfüllt, die im Regelfall für ein angemessenes Gehalt spricht (BMF 14.10.2002, Rn. 16). Den Anteil nennt das Lohnprogramm. Eine Obergrenze nach Größe und Branche gilt trotzdem (Rn. 17).`
      : g.faustregelErfuellt
      ? `Gehälter im Jahr: ${alsText(g.gehaelterJahrCent)}. Danach bleiben ${alsText(g.gewinnDanachCent)} Gewinn vor Steuern, also mindestens genauso viel. Nach der Faustregel der Finanzverwaltung spricht das im Regelfall für ein angemessenes Gehalt (BMF 14.10.2002, Rn. 16). Eine Obergrenze nach Größe und Branche gilt trotzdem (Rn. 17).`
      : `Gehälter im Jahr: ${alsText(g.gehaelterJahrCent)}. Danach bleiben ${alsText(g.gewinnDanachCent)} vor Steuern, also weniger als die Gehälter. Die Faustregel der Finanzverwaltung hilft dir dann nicht (BMF 14.10.2002, Rn. 16). Zu hoch ist das Gehalt deshalb nicht automatisch: Bei wenig Gewinn zählt das untere Ende vergleichbarer Gehälter (Rn. 18).`]),
  ];
  const fehlt = [
    ...(b.beschlussAm === null ? ["Beschluss der Gesellschafter über Anstellung und Gehalt („beschlussAm“)."] : []),
    ...(b.vertragAm === null ? ["Unterschriebener Anstellungsvertrag („vertragAm“)."] : []),
    ...(b.befreiung181 === false ? ["Befreiung vom Verbot, Verträge mit sich selbst zu schließen (§ 181 BGB). Sie muss in der Satzung und im Handelsregister stehen, sonst ist dein Vertrag mit der eigenen Firma nicht wirksam (§ 35 Abs. 3 GmbHG, H 8.5 KStH). Das macht ein Notariat."] : []),
  ];
  const hinweise = [
    "Ob das Gehalt angemessen ist, hängt von deinen Aufgaben, der Größe der Firma, dem Gewinn und dem ab, was andere für dieselbe Arbeit bekommen. Feste Beträge gibt es nicht (BMF 14.10.2002, Rn. 10 bis 22). Heb Vergleiche auf, z. B. eine Gehaltsstudie deiner Branche.",
    "Mehrere Geschäftsführer oder ein zweiter Job senken, was als angemessen gilt. Es zählt alles zusammen, was die Firma dir gibt.",
    "Zahl pünktlich und in der vereinbarten Höhe. Lässt du Gehalt ausfallen oder änderst es rückwirkend, gefährdest du die Anerkennung. Eine Änderung gilt nur für die Zukunft.",
    "Das Gehalt senkt den Gewinn der Firma und ist bei dir Lohn. Auch ohne Sozialversicherung behält die Firma Lohnsteuer ein.",
    ...(g.sozialversicherung === "in-der-regel-nicht"
      ? ["Arbeitet die Firma auf Dauer und im Wesentlichen nur für einen Kunden und hat keine versicherungspflichtigen Beschäftigten, kannst du als Selbständiger rentenversicherungspflichtig sein (§ 2 Satz 1 Nr. 9 SGB VI). Frag die Rentenversicherung."]
      : ["Zum Gehalt kommt der Anteil der Firma an den Sozialabgaben. Er senkt den Gewinn zusätzlich."]),
  ];
  return { ergebnis, fehlt, hinweise };
}

/** Zeigt vor der ersten Anstellung, was zu tun ist, bis wann und was es kostet. Rechnet keinen Lohn ab. */
export function bereiteLohnVor(inhalt: string, heute: Tag): Lohnvorbereitung {
  const d = leseLohn(inhalt);
  const wissen = ladeWissen("lohn", jahrVon(d.beginn));
  const b = d.beschaeftigung;
  const grenze = minijobGrenze(wissen);
  const gehalt = b.art === "geschaeftsfuehrung" ? pruefeGehalt(b, wissen) : null;
  const mindestlohnMonatCent = b.art === "geschaeftsfuehrung" ? null : pruefeArbeit(b, wissen);
  const kosten = b.art === "minijob" ? minijobkosten(b, wissen) : null;
  const texte = b.art === "geschaeftsfuehrung" && gehalt ? gehaltstexte(b, gehalt) : { ergebnis: [], fehlt: [], hinweise: [] };
  const versichert = gehalt?.sozialversicherung !== "in-der-regel-nicht";
  const mindestlohn = alsText(wissen.wert("mindestlohn"));
  const liste = schritte(d, versichert, wissen);
  const passt = (id: string): boolean => {
    if (/^(gmbhg|ksth|bmf2002|statusRund|sgb4_7a|sgb6_2$)/.test(id)) return gehalt !== null;
    if (/^(sgb5_|zusatz|sgb6_|aag7|estg40a)/.test(id)) return kosten !== null;
    if (id === "deuev13") return kosten !== null;
    if (id === "sgb4_20") return b.art === "angestellt";
    if (/^(nachwg|milo|aufenthg)/.test(id)) return gehalt === null;
    if (/^(sgb|deuev)/.test(id)) return versichert;
    return !/^(estg41b|ao93c)/.test(id) || kosten === null;
  };

  return {
    art: "lohn-vorbereitung", arbeitgeber: d.arbeitgeber, jahr: jahrVon(d.beginn), beginn: d.beginn, beschaeftigung: b.art, fehlt: texte.fehlt,
    minijobGrenzeCent: grenze, mindestlohnMonatCent, kosten, gehalt,
    ergebnis: [
      ...texte.ergebnis,
      ...(b.art === "minijob" ? [`Minijob: ${alsText(b.monatslohn)} im Monat liegen nicht über der Grenze von ${alsText(grenze)} (§ 8 Abs. 1a SGB IV). Für ${alsEingabe(b.wochenstunden)} Stunden in der Woche sind mindestens ${alsText(mindestlohnMonatCent ?? 0)} zu zahlen.`] : []),
      ...(b.art === "angestellt" ? [`Kein Minijob: ${alsText(b.monatslohn)} im Monat liegen über der Grenze von ${alsText(grenze)} (§ 8 Abs. 1a SGB IV). Es gelten Lohnsteuer nach Steuerklasse und alle Zweige der Sozialversicherung. Für ${alsEingabe(b.wochenstunden)} Stunden in der Woche sind mindestens ${alsText(mindestlohnMonatCent ?? 0)} zu zahlen.`] : []),
    ],
    schritte: liste,
    hinweise: [
      ...(d.beginn <= heute ? [`Der ${tagAlsText(d.beginn)} ist erreicht oder vorbei. ${texte.fehlt.length > 0 ? "Was oben fehlt, lässt sich nicht rückwirkend nachholen. Nimm einen späteren Beginn und zahl vorher kein Gehalt." : "Hol Versäumtes sofort nach."}`] : []),
      ...texte.hinweise,
      ...(b.art === "angestellt" && b.monatslohn <= wissen.wert("uebergangsbereichBis") ? [`Bis ${alsText(wissen.wert("uebergangsbereichBis"))} im Monat gilt der Übergangsbereich: Die Person zahlt weniger Beiträge (§ 20 Abs. 2 SGB IV). Das Lohnprogramm rechnet das.`] : []),
      ...(b.art === "angestellt" ? ["Zum Lohn kommt dein Anteil an den Sozialabgaben, dazu Umlagen und Berufsgenossenschaft. Wie viel, zeigt das Lohnprogramm."] : []),
      ...(b.art === "minijob" ? ["Dazu kommen Umlagen für Krankheit, Mutterschaft und Insolvenzgeld und der Beitrag zur Berufsgenossenschaft. Sie fehlen in der Summe.", "Die Rechnung nimmt die 2 % Pauschsteuer an. Bei Lohnsteuer nach Steuerklasse fällt sie weg.", ...(b.gesetzlichKrankenversichert ? [] : ["Ohne gesetzliche Krankenversicherung zahlst du keinen Beitrag zur Krankenversicherung (§ 249b SGB V). Lass dir die private Versicherung nachweisen."])] : []),
      ...(gehalt ? [] : [`Der Mindestlohn von ${mindestlohn} gilt für jede gearbeitete Stunde. Arbeitet die Person länger als vereinbart, muss der Lohn steigen${b.art === "minijob" ? ", und die Grenze kann überschritten sein" : ""}. In manchen Branchen ist der Mindestlohn höher.`]),
      ...(versichert && !d.sofortmeldung ? ["Eine Sofortmeldung ist nach deinen Angaben nicht nötig. Welche Branchen sie brauchen, steht in § 28a Abs. 4 SGB IV."] : []),
      ...(gehalt ? [] : ["Beurteile vor dem Beginn die Gefahren am Arbeitsplatz und schreib sie auf (§§ 5 und 6 ArbSchG)."]),
      "Fällt ein Tag auf ein Wochenende oder einen Feiertag, erledige es vorher. Nur der Tag für die Lohnsteuerbescheinigung ist schon verschoben (§ 108 Abs. 3 AO).",
    ],
    offeneRechtsfragen: [
      ...(kosten ? ["Die Umlagen für 2027 sind nicht amtlich belegt: Der neue Satz der Insolvenzgeldumlage war am Prüfdatum nicht verkündet, und die Seite der Minijob-Zentrale war nicht erreichbar. Die aktuellen Sätze nennt die Minijob-Zentrale."] : []),
      ...(gehalt ? ["Die Regeln zur Sozialversicherung stammen aus einem Rundschreiben vom 01.04.2022. Ob es eine neuere Fassung gibt, ist nicht geprüft."] : []),
    ],
    quellen: Object.entries(wissen.datei.quellen).filter(([id]) => passt(id)).map(([, q]) => q), nichtUnterstuetzt: LOHN_NICHT_UNTERSTUETZT,
  };
}

