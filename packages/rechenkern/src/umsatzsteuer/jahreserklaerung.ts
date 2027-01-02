import { BERICHTIGUNG_NACH_WECHSEL, type Buchhaltung, type Einnahme, type Firma, type GemeldeteVoranmeldung, JAHR_AUSSCHLUESSE, type Jahresausschluss, VORSCHRIFTEN, VORSCHRIFT_BEISPIELE } from "../buchungen/format.ts";
import { type Bereichsteilung, hatVermietung, istVermietung, teile, teilungshinweis } from "../buchungen/bereich.ts";
import { entnahmesteuer } from "../buchungen/abgang.ts";
import { abziehbareVorsteuer, wertabgaben } from "../buchungen/gemischt.ts";
import { berichtigungNachWechsel, frage, ohneAngabe } from "../buchungen/kaufstatus.ts";
import { type Tag, jahrVon, keinWerktag, monatVon, monatsende, naechsterWerktag, plusTage, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsEingabe, alsText, prozent, summe, volleEuro } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { berechneFahrzeuge, deckelungGegenUmsatzsteuer } from "../fahrzeug/fahrzeug.ts";
import { FAHRZEUG_UMSATZSTEUER_NICHT_UNTERSTUETZT } from "../fahrzeug/format.ts";
import { fahrzeugwertabgaben } from "../fahrzeug/umsatzsteuer.ts";
import { firmenwagen, ueberlassungsumsaetze } from "../fahrzeug/ueberlassung.ts";
import { pruefeMeldeangaben } from "./meldeangaben.ts";
import { feiertagshinweise } from "./pflicht.ts";
import { type Anteil, BERECHNETE_KENNZAHLEN, NACH_ENDE, type Voranmeldung, ausVorgaengen, pruefeAlteVorgaenge } from "./voranmeldung.ts";
import { type Vorgang, frageNachRueckzahlung, frageNachZahlung, vorgaengeAusBuchungen } from "./vorgaenge.ts";
import { wechselmeldungen } from "./wechsel.ts";
import { type Frist, type Zeitraum, istAbzugszeitraum, leseZeitraum, monateIm, zeitraeumeImJahr } from "./zeitraum.ts";

/** Kennzahl der Voranmeldung → Zeile der Jahreserklärung, soweit eindeutig. Sonst nennt sie der Vorgang („jahreszeile“). */
const ZEILE_ZUR_KENNZAHL: Readonly<Record<string, string>> = {
  "41": "euLieferung", "89": "erwerb19", "93": "erwerb7", "46": "leistungEu", "47": "leistungEuSteuer", "84": "leistungAndere", "85": "leistungAndereSteuer",
  "60": "kundeSchuldet", "21": "euLeistung", "45": "ausland", "66": "vorsteuerRechnungen", "61": "vorsteuerErwerb", "67": "vorsteuer13b",
};
const NUR_MIT_ZEILE = new Set(["81", "86", "43", "48"]);
type Satz = "steuersatzRegel" | "steuersatzErmaessigt";
const STEUER_AUF_UMSATZ: Readonly<Record<string, Satz>> = { umsatz19: "steuersatzRegel", entnahme19: "steuersatzRegel", wertabgabe19: "steuersatzRegel", umsatz7: "steuersatzErmaessigt", entnahme7: "steuersatzErmaessigt" };
const STEUER_AUF_ERWERB: Readonly<Record<string, Satz>> = { erwerb19: "steuersatzRegel", erwerb7: "steuersatzErmaessigt" };
const SUMME_MIT_VORSTEUER = ["andereMitVorsteuer", "nato", "euVerordnung"];
const OHNE_STEUER = [
  "euLieferung", "ausfuhr", ...SUMME_MIT_VORSTEUER, "vermietung", "steuerfreiNichtGesamtumsatz", "kleinunternehmer", "steuerfreiGesamtumsatz",
  "leistungEu", "leistungAndere", "kundeSchuldet", "euLeistung", "ausland",
];
const STEUER_13B = ["leistungEuSteuer", "leistungAndereSteuer"];
const VORSTEUER = ["vorsteuerRechnungen", "vorsteuerErwerb", "vorsteuer13b"];
/** Nur diese Fragen ändern bei Kleinunternehmern etwas. */
const FRAGEN_KLEINUNTERNEHMER: readonly Jahresausschluss[] = ["wechsel", "geschaeftsveraeusserung", "steuerausweis", "sonderregelungen"];

export interface Jahresposition {
  /** leer, wenn die Zeile keine Kennzahl hat */
  kennzahl: string;
  zeile: number;
  text: string;
  betragCent: Cent;
  /** genau so in „Mein ELSTER“ eintragen */
  eingabe: string;
  /** Steuer aus dieser Bemessungsgrundlage */
  steuerCent: Cent | null;
  /** Befreiungen, die der Vordruck in dieser Zeile verlangt */
  vorschriften: string[];
  buchungen: string[];
  /** Beitrag je Buchung. Die Summe steht vor dem Abrunden auf volle Euro. */
  anteile: Anteil[];
  summeAnteileCent: Cent;
}

export interface Jahreszeile {
  kennzahl: string;
  zeile: number;
  text: string;
  betragCent: Cent;
  eingabe: string;
}

export type Jahresfrist = Omit<Frist, "dauerfristverlaengerung">;

export interface Buchungswirkung {
  id: string;
  /** Um so viel ändert diese Buchung die Vorauszahlung. Plus heißt mehr zu zahlen. */
  wirkungCent: Cent;
}

/** Ein Voranmeldungszeitraum: was gemeldet ist und was die Buchungen heute ergeben */
export interface Periodenvergleich {
  zeitraum: Zeitraum;
  /** null: nichts abgegeben oder festgesetzt */
  gemeldetCent: Cent | null;
  abgegeben: Tag | null;
  berechnetCent: Cent;
  /** berechnet minus gemeldet. Plus: Es wurde zu wenig gemeldet. */
  abweichungCent: Cent;
  /** alle Buchungen dieses Zeitraums, nur bei einer Abweichung */
  buchungen: Buchungswirkung[];
  /** Buchungen, die einzeln genau die Abweichung ergeben, z. B. weil sie bei der Abgabe noch fehlten */
  passend: string[];
  /** Kennzahlen, die anders gemeldet sind als berechnet. null: nicht verglichen, weil „kennzahlen“ fehlt */
  kennzahlen: Kennzahlabweichung[] | null;
  /** Was die eingetragenen Kennzahlen zusammen ergeben. null: nicht angegeben oder nicht zu rechnen */
  kennzahlenErgebenCent: Cent | null;
  /** Buchungen, die sich genau aufheben. Fehlten beide in der Meldung, wäre es an Kennzahl 83 nicht zu sehen. */
  hebtSichAuf: string[][];
}

export interface Kennzahlabweichung {
  kennzahl: string;
  gemeldetCent: Cent;
  /** null: Diese Kennzahl rechnet das Programm nicht */
  berechnetCent: Cent | null;
  buchungen: string[];
}

export interface Umsatzsteuerjahreserklaerung {
  art: "umsatzsteuer-jahreserklaerung";
  jahr: number;
  firma: string;
  abgabe: { noetig: boolean; grund: string };
  /** Abgabefrist ohne Steuerberatung, null wenn nichts abzugeben ist */
  frist: Jahresfrist | null;
  /** Angaben ohne Betrag, z. B. Besteuerungsart */
  angaben: { kennzahl: string; zeile: number; text: string; eingabe: string }[];
  positionen: Jahresposition[];
  berechnung: Jahreszeile[];
  /** Kennzahl 816 */
  jahressteuerCent: Cent;
  /** Angemeldet oder festgesetzt, nie das Gezahlte */
  vorauszahlungssoll: { herkunft: "voranmeldungen" | "festsetzung"; voranmeldungenCent: Cent; sondervorauszahlungCent: Cent; summeCent: Cent };
  /** Kennzahl 820: positiv zahlen, negativ Erstattung */
  restCent: Cent;
  /** Fälligkeit der Abschlusszahlung, nur wenn der Tag des Eingangs bekannt und etwas zu zahlen ist */
  zahlung: Jahresfrist | null;
  vergleich: Periodenvergleich[];
  /** Woher der Rest kommt. Die drei Teile ergeben zusammen den Rest. null bei Festsetzung für das Jahr. */
  aufteilung: { rundungCent: Cent; abweichungenCent: Cent; ohneMeldungCent: Cent } | null;
  erklaerung: string[];
  /** Nur wenn Betrieb und Vermietung in einer Datei stehen. `rest` null: nicht zu teilen, der Grund steht in den Hinweisen. */
  bereiche?: { jahressteuer: Bereichsteilung; rest: Bereichsteilung | null };
  /** Hält die Abgabe auf. Dieselben Texte stehen auch unter `hinweise`. */
  offen: string[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

/** Was die Fragen unter „trifftZu“ nicht abdecken */
export const JAHR_NICHT_UNTERSTUETZT: readonly string[] = [
  "Umsätze vor dem Wechsel zum Kleinunternehmer mit Zahlung danach, Käufe vor diesem Wechsel mit Rechnung oder Gutschrift danach, Zahlung vor und Leistung nach einem Wechsel zwischen Kleinunternehmer und normaler Besteuerung",
  "Berichtigung der Vorsteuer (§ 15a UStG) für Ware, Material oder Leistungen, die vor einem solchen Wechsel gekauft oder angezahlt und erst danach geliefert, verkauft oder verbraucht wurden",
  ...FAHRZEUG_UMSATZSTEUER_NICHT_UNTERSTUETZT,
  "Organschaft, Anlage UN für Unternehmen mit Sitz im Ausland",
  "Ist-Versteuerung nur für einen Teil des Unternehmens",
  "Kleinunternehmer mit Waren aus dem EU-Ausland oder mit Anlagegütern, für die § 13b-Steuer anfällt",
  "Gemischt genutzte Leistungen mit § 13b-Steuer, z. B. Software aus dem Ausland, die auch privat genutzt wird",
  "Gebäude, für die Vorsteuer abgezogen wurde und die in diesem Jahr erstmals genutzt werden (Zeile 95, Kennzahl 370)",
  "Verlängerte Abgabefrist mit Steuerberatung und Fristverlängerungen auf Antrag",
];

const verschoben = (gesetzlich: Tag): Jahresfrist => ({ faellig: naechsterWerktag(gesetzlich), gesetzlich, verschobenWegen: keinWerktag(gesetzlich) });

/** Gleicher Tag `monate` später, höchstens der letzte Tag des Monats (§ 108 Abs. 1 AO, § 188 Abs. 2 und 3 BGB). */
function monateSpaeter(t: Tag, monate: number): Tag {
  const ende = monatsende(t, monate);
  return t.slice(8) < ende.slice(8) ? ende.slice(0, 8) + t.slice(8) : ende;
}

/** Abgabefrist ohne Steuerberatung. Nur ein Ende vor Dezember verkürzt sie, ein Beginn im Jahr nicht (UStAE Abschnitt 18.1 Abs. 4). */
export function erklaerungsfrist(jahr: number, ende: Tag, wissen: Wissen): Jahresfrist {
  const silvester = tag(jahr, 12, 31);
  if (ende >= silvester) return verschoben(monatsende(silvester, wissen.wert("abgabeMonate")));
  // Die Frist beginnt mit dem Tag nach dem Ende und zählt ihn mit. Sie endet am Tag davor im nächsten Monat, fehlt er dort, am Monatsletzten.
  const beginn = plusTage(ende, 1);
  const gleicherTag = monateSpaeter(beginn, wissen.wert("abgabeMonateBeiEnde"));
  return verschoben(gleicherTag.slice(8) < beginn.slice(8) ? gleicherTag : plusTage(gleicherTag, -1));
}

const frageNachBerichtigung = (klein: boolean, wissen: Wissen): string =>
  `${klein ? BERICHTIGUNG_NACH_WECHSEL : JAHR_AUSSCHLUESSE.vorsteuerberichtigung}. War die Umsatzsteuer beim Kauf je Gegenstand höchstens ${alsText(wissen.wert("berichtigungMindestVorsteuer"))}, antworte mit Nein (§ 44 Abs. 1 UStDV).`;

/** War ein Kleinunternehmer nach den Angaben früher normal besteuert? */
const hatGewechselt = ({ firma, buchungen }: Buchhaltung): boolean =>
  (firma.umsatzsteuerSeit !== null && firma.umsatzsteuerSeit !== "immer")
  || buchungen.some((b) => ((b.art === "ausgabe" || b.art === "anlage") && b.kaufAlsKleinunternehmer === false) || (b.art === "einnahme" && b.zahlungAlsKleinunternehmer === false));

/** Kleinunternehmer mit offenem Stand: Käufe vor einem Wechsel stehen oft nicht in dieser Datei. Bei Ja wäre das Ergebnis falsch, deshalb hält die Frage die Abgabe auf. */
function frageAnKleinunternehmer(buchhaltung: Buchhaltung, wissen: Wissen, noetig: boolean): string[] {
  const { jahr, firma, umsatzsteuerjahr: a } = buchhaltung;
  if (firma.umsatzsteuer !== "kleinunternehmer" || a?.trifftZu.vorsteuerberichtigung === false) return [];
  const gewechselt = hatGewechselt(buchhaltung);
  if (gewechselt ? noetig : firma.umsatzsteuerSeit === "immer" || (firma.gruendung !== null && jahrVon(firma.gruendung) === jahr)) return [];
  return [`Bitte prüfen: ${gewechselt ? "" : "Warst du nie normal besteuert, trag bei „firma“ „umsatzsteuerSeit“: „immer“ ein. Sonst: "}${frageNachBerichtigung(true, wissen)} Bei Ja gilt dieses Ergebnis nicht. Das rechnet das Programm nicht, frag das Finanzamt. Bei Nein trag unter „umsatzsteuerjahr“, „trifftZu“ „vorsteuerberichtigung“: false ein.`];
}

/** Bricht bei „ja“ ab und gibt die offenen Fragen zurück. */
function offeneFragen(buchhaltung: Buchhaltung, wissen: Wissen, alleNoetig: boolean): string[] {
  const { firma, umsatzsteuerjahr: a, umsatzsteuerangaben } = buchhaltung;
  const klein = firma.umsatzsteuer === "kleinunternehmer";
  const fragen = !klein ? (Object.keys(JAHR_AUSSCHLUESSE) as Jahresausschluss[]) : [...FRAGEN_KLEINUNTERNEHMER, ...(hatGewechselt(buchhaltung) ? ["vorsteuerberichtigung" as const] : [])];
  const text = (f: Jahresausschluss): string =>
    f === "vorsteuerberichtigung" ? frageNachBerichtigung(klein, wissen) : `${JAHR_AUSSCHLUESSE[f]}${JAHR_AUSSCHLUESSE[f].endsWith("?") ? "" : "."}`;
  // Ein Ja zählt auch ohne bekannten Wechsel.
  const ja = [...new Set<Jahresausschluss>([...fragen, "vorsteuerberichtigung"])].filter((f) => a?.trifftZu[f] === true);
  if (ja.length > 0) throw new SteuernFehler(ja.map((f) => `umsatzsteuerjahr, „trifftZu“: „${f}“ ist true, die Antwort ist also Ja. Diesen Fall rechnet das Programm für die Jahreserklärung nicht. Die Frage war: ${text(f)} Bitte mit Finanzamt oder Steuerberatung klären.`));
  if (!alleNoetig) return [];
  const fehlt = fragen.filter((f) => a?.trifftZu[f] === undefined).map((f) => `umsatzsteuerjahr, „trifftZu“: „${f}“ fehlt. Trag true für Ja oder false für Nein ein. ${text(f)}`);
  if ((firma.rechtsform === "ug" || firma.rechtsform === "gmbh") && !umsatzsteuerangaben?.sonderfall) fehlt.push("umsatzsteuerangaben: „sonderfall“ fehlt. Gehört die Gesellschaft steuerlich zu einer anderen Firma? Dann „organschaft“, sonst „keiner“.");
  return fehlt;
}

/** Verkäufe von Anlagegütern sind wie Einnahmen, mit denselben Angaben. */
function umsatzZu(buchungen: Buchhaltung["buchungen"], id: string): Pick<Einnahme, "steuerfall" | "vorschrift" | "hilfsumsatz"> | null {
  const b = buchungen.find((x) => x.id === id);
  if (b?.art === "einnahme") return b;
  return b?.art === "anlage" && b.abgang?.art === "verkauf" ? b.abgang : null;
}

/** Ordnet jeden Vorgang des Jahres einer Zeile zu. Fehlt dafür eine Angabe, steht die Frage in `fehlt`, statt still eine Zeile zu wählen. */
function nachZeilen({ buchungen }: Buchhaltung, vorgaenge: readonly Vorgang[]): { zeilen: Map<string, Vorgang[]>; fehlt: string[] } {
  const zeilen = new Map<string, Vorgang[]>();
  const unbekannt = new Set<string>();
  const ohneVorschrift = new Map<keyof typeof VORSCHRIFTEN, Set<string>>();
  const ohneHilfsumsatz = new Set<string>();
  for (const v of vorgaenge) {
    const schluessel = v.jahreszeile ?? (NUR_MIT_ZEILE.has(v.kennzahl) ? undefined : ZEILE_ZUR_KENNZAHL[v.kennzahl]);
    if (schluessel !== undefined) {
      zeilen.set(schluessel, [...(zeilen.get(schluessel) ?? []), v]);
      continue;
    }
    const b = umsatzZu(buchungen, v.id);
    if (b?.steuerfall !== "steuerfrei-mit-vorsteuer" && b?.steuerfall !== "steuerfrei-ohne-vorsteuer") unbekannt.add(`Buchung „${v.id}“: Für Kennzahl ${v.kennzahl} ist keine Zeile der Jahreserklärung bekannt. Das wird nicht unterstützt.`);
    else if (b.vorschrift) ohneHilfsumsatz.add(v.id);
    else ohneVorschrift.set(b.steuerfall, (ohneVorschrift.get(b.steuerfall) ?? new Set()).add(v.id));
  }
  const namen = (ids: Iterable<string>): string => [...ids].map((id) => `„${id}“`).join(", ");
  return { zeilen, fehlt: [
    ...unbekannt,
    ...[...ohneVorschrift].map(([fall, ids]) => `Buchung ${namen(ids)}: „vorschrift“ fehlt. Wofür hast du das Geld bekommen? ${VORSCHRIFT_BEISPIELE[fall]}. Passt nichts davon, steht die Nummer oft auf deiner Rechnung oder im Bescheid. Alle erlaubten Nummern: docs/buchungsdatei.md. Davon hängt die Zeile der Jahreserklärung ab.`),
    ...(ohneHilfsumsatz.size > 0 ? [`Buchung ${namen(ohneHilfsumsatz)}: „hilfsumsatz“ fehlt. Machst du das nur nebenbei, neben deinem eigentlichen Geschäft? Beispiel: Eine Fotografin bekommt Zinsen, weil sie einem Kunden Geld geliehen hat. Dann true. Verdienst du damit hauptsächlich dein Geld, z. B. als Kreditvermittler, dann false. Davon hängt die Zeile ab (§ 19 Abs. 2 UStG).`] : []),
  ] };
}

/** Kleinunternehmer tragen auch steuerfreie Entnahmen und private Nutzung in ihre Zeile ein. In der Voranmeldung stehen sie nicht. */
function wertabgabenKleinunternehmer({ jahr, firma, buchungen, fahrzeuge }: Buchhaltung): { vorgaenge: Vorgang[]; fehlt: string[] } {
  const fehlt: string[] = [];
  if (firma.umsatzsteuer !== "kleinunternehmer") return { vorgaenge: [], fehlt };
  const wieRegel: Firma = { ...firma, umsatzsteuer: "ist" };
  for (const b of buchungen) {
    if (b.art === "anlage" && b.gruppe === "kfz" && fahrzeuge?.some((f) => f.id === b.fahrzeug) && abziehbareVorsteuer(wieRegel, b) !== 0 && b.kaufAlsKleinunternehmer !== true && jahrVon(b.leistungsdatum) < jahr) fehlt.push(`Buchung „${b.id}“: Das Auto ist vor diesem Jahr gekauft. Warst du da noch kein Kleinunternehmer, gehören private Fahrten in die Jahreserklärung. Das wird nicht unterstützt. Warst du es schon, trag „kaufAlsKleinunternehmer“: true ein.`);
  }
  const vorgaenge = buchungen.flatMap((b) => {
    if (b.art !== "anlage") return [];
    if (b.abgang?.art === "entnahme" && jahrVon(b.abgang.datum) === jahr && ohneAngabe(b, jahr)) fehlt.push(`Buchung „${b.id}“: „kaufAlsKleinunternehmer“ fehlt: ${frage(firma, b)} Davon hängt ab, ob die Entnahme in die Jahreserklärung gehört.`);
    if (b.kaufAlsKleinunternehmer !== false) return [];
    const eintrag = (betrag: Cent, datum: Tag): Vorgang => ({ id: b.id, kennzahl: "48", betrag, datum, jahreszeile: "kleinunternehmer" });
    const nutzung = wertabgaben(wieRegel, b, jahr).map((w) => eintrag(w.betrag, w.datum));
    const entnahme = b.abgang?.art === "entnahme" && jahrVon(b.abgang.datum) === jahr ? entnahmesteuer(wieRegel, b) : null;
    if (entnahme && b.gruppe === "immateriell") fehlt.push(`Buchung „${b.id}“: Die Entnahme von Software mit Vorsteuerabzug wird nicht unterstützt.`);
    else if (entnahme && b.abgang?.art === "entnahme" && b.abgang.einkaufspreis === null) fehlt.push(`Buchung „${b.id}“, „abgang“: „einkaufspreis“ fehlt. Was würde ein gleiches, gleich altes Gut am Tag der Entnahme ohne Umsatzsteuer kosten? Steuer fällt nicht an, der Betrag gehört aber in die Jahreserklärung.`);
    return [...nutzung, ...(entnahme && b.abgang ? [eintrag(entnahme.grundlage, b.abgang.datum)] : [])];
  });
  return { vorgaenge, fehlt };
}

/** Berichtigung der Vorsteuer nach einem Wechsel der Besteuerung (§ 15a Abs. 1 UStG). Nötig: Abbruch. Unklar: Hinweis. */
function pruefeBerichtigungen({ jahr, firma, buchungen }: Buchhaltung): string[] {
  const treffer = buchungen.flatMap((b) => (b.art === "anlage" ? [{ id: b.id, ...berichtigungNachWechsel(firma, b, jahr) }] : []));
  const ja = treffer.filter((t) => t.noetig === "ja");
  if (ja.length > 0) throw new SteuernFehler(ja.map((t) => `Buchung „${t.id}“: Beim Kauf warst du ${firma.umsatzsteuer === "kleinunternehmer" ? "noch kein" : "noch"} Kleinunternehmer. Von ${alsText(t.steuer)} Umsatzsteuer aus dem Kauf ist deshalb ein Teil zu berichtigen (§ 15a UStG). Er gehört in diese Jahreserklärung. Das Programm rechnet das nicht. Bitte mit Finanzamt oder Steuerberatung klären.`));
  return treffer.filter((t) => t.noetig === "unklar").map((t) => `Offen: „${t.id}“ hast du unter einer anderen Besteuerung gekauft. Ob von ${alsText(t.steuer)} Umsatzsteuer noch ein Teil zu berichtigen ist (§ 15a UStG), hängt davon ab, ob der Zeitraum bei einem Jahr Nutzungsdauer ein oder fünf Jahre lang ist. Gerechnet ist ohne Berichtigung. Frag das Finanzamt.`);
}

interface Zeilenrechnung {
  positionen: Jahresposition[];
  steuerUmsaetze: Cent;
  steuerErwerbe: Cent;
  steuer13b: Cent;
  vorsteuer: Cent;
}

function rechneZeilen(buchhaltung: Buchhaltung, zeilen: ReadonlyMap<string, Vorgang[]>, wissen: Wissen): Zeilenrechnung {
  const saetze = ladeWissen("umsatzsteuer", buchhaltung.jahr);
  const positionen: Jahresposition[] = [];
  const position = (schluessel: string, betragCent: Cent, steuerCent: Cent | null, eingabe: string, eigene: readonly Vorgang[]): void => {
    const { kennzahl, zeile, text } = wissen.zeile(schluessel);
    const buchungen = [...new Set(eigene.map((v) => v.id))];
    const anteile = buchungen.map((id) => ({ id, betragCent: summe(eigene.filter((v) => v.id === id).map((v) => v.betrag)) }));
    const genannt = buchungen.flatMap((id) => {
      const vorschrift = umsatzZu(buchhaltung.buchungen, id)?.vorschrift;
      return vorschrift ? [vorschrift === "lohnveredelung" ? "§ 4 Nr. 1 a, § 7" : vorschrift] : [];
    });
    const vorschriften = schluessel === "summeMitVorsteuer" ? [] : [...new Set(genannt)].filter((v) => v.startsWith("§"));
    positionen.push({ kennzahl, zeile, text, betragCent, eingabe, steuerCent, vorschriften, buchungen, anteile, summeAnteileCent: summe(anteile.map((x) => x.betragCent)) });
  };
  /** Bemessungsgrundlagen in vollen Euro, erst über das ganze Jahr abgerundet */
  const grundlage = (schluessel: string, satz: Satz | null): Cent => {
    const eigene = zeilen.get(schluessel);
    if (!eigene) return 0;
    const betrag = volleEuro(summe(eigene.map((v) => v.betrag)));
    const steuer = satz ? prozent(betrag, saetze.wert(satz)) : null;
    position(schluessel, betrag, steuer, String(betrag / 100), eigene);
    return steuer ?? betrag;
  };
  const mitCent = (schluessel: string): Cent => {
    const eigene = zeilen.get(schluessel);
    if (!eigene) return 0;
    const betrag = summe(eigene.map((v) => v.betrag));
    position(schluessel, betrag, null, alsEingabe(betrag), eigene);
    return betrag;
  };
  const steuerUmsaetze = summe(Object.entries(STEUER_AUF_UMSATZ).map(([s, satz]) => grundlage(s, satz)));
  const steuerErwerbe = summe(Object.entries(STEUER_AUF_ERWERB).map(([s, satz]) => grundlage(s, satz)));
  const ohneSteuer = new Map(OHNE_STEUER.map((s) => [s, grundlage(s, null)]));
  const teile = SUMME_MIT_VORSTEUER.filter((s) => zeilen.has(s));
  if (teile.length > 0) {
    const gesamt = summe(teile.map((s) => ohneSteuer.get(s) ?? 0));
    position("summeMitVorsteuer", gesamt, null, String(gesamt / 100), teile.flatMap((s) => zeilen.get(s) ?? []));
  }
  const steuer13b = summe(STEUER_13B.map(mitCent));
  const vorsteuer = summe(VORSTEUER.map(mitCent));
  positionen.sort((a, b) => a.zeile - b.zeile || Number(a.kennzahl) - Number(b.kennzahl));
  return { positionen, steuerUmsaetze, steuerErwerbe, steuer13b, vorsteuer };
}

/** Rechnet einen Zeitraum wie die Voranmeldung, aber ohne Sondervorauszahlung und unabhängig vom Rhythmus der Firma. */
export const alsVoranmeldung = (firma: Firma, z: Zeitraum, vorgaenge: readonly Vorgang[]): Voranmeldung =>
  ausVorgaengen({ ...firma, voranmeldung: z.rhythmus, dauerfristverlaengerung: false, sondervorauszahlung: null }, z, vorgaenge);

export function vergleiche(firma: Firma, z: Zeitraum, gemeldet: GemeldeteVoranmeldung | null, sondervorauszahlung: Cent, vorgaenge: readonly Vorgang[]): Periodenvergleich & { ohneAbzugCent: Cent } {
  const eigene = vorgaenge.filter((v) => v.datum !== null && v.datum >= z.von && v.datum <= z.bis);
  const ohne = (...ids: string[]): Cent => alsVoranmeldung(firma, z, eigene.filter((v) => !ids.includes(v.id))).vorauszahlungCent;
  const { positionen, vorauszahlungCent: ohneAbzugCent } = alsVoranmeldung(firma, z, eigene);
  const abzug = istAbzugszeitraum(z, firma) ? sondervorauszahlung : 0;
  const berechnetCent = ohneAbzugCent - abzug;
  const gemeldetCent = gemeldet?.betrag ?? null;
  const abweichungCent = berechnetCent - (gemeldetCent ?? 0);
  const wirkungen = gemeldetCent === null ? [] : [...new Set(eigene.map((v) => v.id))].map((id) => ({ id, wirkungCent: ohneAbzugCent - ohne(id) }));
  const buchungen = abweichungCent === 0 ? [] : wirkungen;

  let kennzahlen: Kennzahlabweichung[] | null = null;
  let kennzahlenErgebenCent: Cent | null = null;
  const eingetragen = gemeldet?.kennzahlen ?? null;
  if (eingetragen) {
    const berechnet = new Map(positionen.filter((p) => p.kennzahl !== "83").map((p) => [p.kennzahl, p]));
    kennzahlen = [...new Set([...Object.keys(eingetragen), ...berechnet.keys(), ...(abzug > 0 ? ["39"] : [])])].sort().flatMap((kennzahl) => {
      const bekannt = kennzahl === "39" || BERECHNETE_KENNZAHLEN.has(kennzahl);
      const soll = kennzahl === "39" ? abzug : berechnet.get(kennzahl)?.betragCent ?? 0;
      const ist = eingetragen[kennzahl] ?? 0;
      return ist === soll ? [] : [{ kennzahl, gemeldetCent: ist, berechnetCent: bekannt ? soll : null, buchungen: berechnet.get(kennzahl)?.buchungen ?? [] }];
    });
    if (kennzahlen.every((k) => k.berechnetCent !== null)) {
      const einzeln = Object.entries(eingetragen).filter(([kz]) => kz !== "39").map(([kennzahl, betrag]): Vorgang => ({ id: kennzahl, kennzahl, betrag, datum: z.von }));
      kennzahlenErgebenCent = alsVoranmeldung(firma, z, einzeln).vorauszahlungCent - (eingetragen["39"] ?? 0);
    }
  }

  const hebtSichAuf: string[][] = [];
  if (gemeldetCent !== null && !eingetragen) {
    const frei = wirkungen.filter((w) => w.wirkungCent !== 0);
    while (frei.length > 1) {
      const w = frei.shift() as Buchungswirkung;
      const i = frei.findIndex((x) => x.wirkungCent === -w.wirkungCent && ohne(w.id, x.id) === ohneAbzugCent);
      if (i >= 0) hebtSichAuf.push([w.id, (frei.splice(i, 1)[0] as Buchungswirkung).id]);
    }
  }
  return {
    zeitraum: z, gemeldetCent, abgegeben: gemeldet?.abgegeben ?? null, berechnetCent, abweichungCent, ohneAbzugCent, buchungen,
    passend: buchungen.filter((b) => b.wirkungCent === abweichungCent).map((b) => b.id), kennzahlen, kennzahlenErgebenCent, hebtSichAuf,
  };
}

const plusMinus = (cent: Cent): string => `${alsText(Math.abs(cent))} ${cent > 0 ? "mehr" : "weniger"}`;
const aufzaehlung = (ids: readonly string[]): string => ids.map((id) => `„${id}“`).join(", ");
/** So trägt man das Ende der Verlängerung ein. */
const bisAngabe = (z: Zeitraum): string => `Trag dann in „firma“ „dauerfristverlaengerungBis“: "${z.schluessel}" ein.`;

function erklaereZeitraum(p: Periodenvergleich, sondervorauszahlung: Cent, vielleichtVerzicht: boolean): string[] {
  const { bezeichnung } = p.zeitraum;
  if (p.gemeldetCent === null) return p.abweichungCent === 0 ? [] : [`${bezeichnung}: nichts gemeldet, die Buchungen ergeben ${alsText(p.berechnetCent)}.`];
  const texte: string[] = [];
  if (p.abweichungCent !== 0) {
    const kopf = `${bezeichnung}: gemeldet ${alsText(p.gemeldetCent)}, die Buchungen ergeben ${alsText(p.berechnetCent)}, also ${plusMinus(p.abweichungCent)}.`;
    const grund = p.passend.length === 1 ? `Genau so viel macht die Buchung ${aufzaehlung(p.passend)} aus. Fehlte sie bei der Abgabe?`
      : p.passend.length > 1 ? `Genau so viel macht jede dieser Buchungen aus: ${aufzaehlung(p.passend)}. Fehlte eine davon bei der Abgabe?`
      : sondervorauszahlung > 0 && Math.abs(p.abweichungCent) === sondervorauszahlung
        ? `Das ist genau die Sondervorauszahlung. Wurde sie im letzten Monat der Dauerfristverlängerung abgezogen (Kennzahl 39), und ist Kennzahl 83 nach dem Abzug eingetragen?${vielleichtVerzicht ? " Oder endete die Dauerfristverlängerung schon früher im Jahr? Dann trag in „firma“ „dauerfristverlaengerungBis“ mit dem letzten Monat ein, für den sie galt." : ""}`
      : `Keine einzelne Buchung erklärt das. ${p.buchungen.length === 0 ? "Für diesen Zeitraum gibt es keine Buchung. Fehlt eine in der Datei?" : `Zu diesem Zeitraum gehören: ${aufzaehlung(p.buchungen.map((b) => b.id))}. Fehlt eine Buchung in der Datei, wurde eine geändert, oder stimmt der gemeldete Betrag nicht?`}`;
    texte.push(`${kopf} ${grund}`);
  }
  if (p.kennzahlen && p.kennzahlen.length > 0) {
    const einzeln = p.kennzahlen.map((k) => (k.berechnetCent === null
      ? `Kennzahl ${k.kennzahl} mit ${alsText(k.gemeldetCent)} rechnet das Programm nicht, bitte selbst prüfen`
      : `Kennzahl ${k.kennzahl}: gemeldet ${alsText(k.gemeldetCent)}, die Buchungen ergeben ${alsText(k.berechnetCent)}${k.buchungen.length > 0 ? ` (${aufzaehlung(k.buchungen)})` : ""}`));
    texte.push(`${bezeichnung}: ${p.abweichungCent === 0 ? "Kennzahl 83 stimmt, einzelne Kennzahlen aber nicht. Mehrere Fehler können sich aufheben. " : ""}${einzeln.join(". ")}.`);
  }
  if (p.kennzahlenErgebenCent !== null && p.kennzahlenErgebenCent !== p.gemeldetCent) {
    texte.push(`${bezeichnung}: Die eingetragenen Kennzahlen ergeben zusammen ${alsText(p.kennzahlenErgebenCent)}, unter „betrag“ stehen ${alsText(p.gemeldetCent)}. Fehlt eine Kennzahl, ist eine falsch abgeschrieben, oder hat das Finanzamt anders festgesetzt?`);
  }
  return texte;
}

const nummern = (monate: readonly number[], jahr: number): string[] => monate.map((m) => `${jahr}-${String(m).padStart(2, "0")}`);

/** Umsatzsteuer-Jahreserklärung (Vordruck USt 2 A) mit Abgleich der Voranmeldungen. */
export function berechneJahreserklaerung(buchhaltung: Buchhaltung): Umsatzsteuerjahreserklaerung {
  const { jahr, firma, umsatzsteuerjahr: a } = buchhaltung;
  const wissen = ladeWissen("umsatzsteuerjahr", jahr);
  if (buchhaltung.umsatzsteuerangaben?.sonderfall === "organschaft") {
    throw new SteuernFehler("Laut Datei gehört die Firma steuerlich zu einer anderen („organschaft“). Dann gibt meist nur die andere Firma die Jahreserklärung ab. Das wird nicht unterstützt. Bitte mit Finanzamt oder Steuerberatung klären.");
  }
  const klein = firma.umsatzsteuer === "kleinunternehmer";
  const befreit = firma.voranmeldung === "befreit";
  const erster = tag(jahr, 1, 1);
  const letzter = tag(jahr, 12, 31);
  const beginn = firma.gruendung !== null && firma.gruendung > erster ? firma.gruendung : erster;
  const ende = firma.ende && firma.ende < letzter ? firma.ende : letzter;
  if (beginn > letzter) throw new SteuernFehler(`firma: „gruendung“ (${tagAlsText(beginn)}) liegt nach ${jahr}. Für ${jahr} gibt es dann keine Jahreserklärung. Bitte „gruendung“ oder „jahr“ prüfen.`);

  const alle = vorgaengeAusBuchungen(buchhaltung);
  const imJahr = (t: Tag | null | undefined): boolean => !!t && jahrVon(t) === jahr;
  const vorgaenge = alle.filter((v) => imJahr(v.datum));
  // Gutschriften, bei denen offen ist, ob sie in dieses Jahr gehören. Innerhalb des Jahres fragt der Vergleich je Zeitraum.
  const unklar = alle.filter((v) => v.oder !== undefined && imJahr(v.datum) !== imJahr(v.oder));
  const zuFrueh = alle.filter((v) => v.aenderung && v.datum && v.datum <= letzter && jahrVon(v.datum) !== jahrVon(v.aenderung));
  const rhythmus = firma.voranmeldung === "quartal" ? "quartal" : "monat";
  const aktiv = zeitraeumeImJahr(jahr, rhythmus).filter((z) => z.bis >= beginn && z.von <= ende);
  const daneben = (von: Tag, bis: Tag): string => [...new Set(vorgaenge.filter((v) => (v.datum ?? "") > von && (v.datum ?? "") < bis).map((v) => `„${v.id}“`))].join(", ");
  const davor = daneben("", aktiv[0]?.von ?? "");
  const danach = daneben(aktiv.at(-1)?.bis ?? letzter, "9999");
  if (davor) throw new SteuernFehler(`Vor dem Beginn der Tätigkeit am ${tagAlsText(beginn)} gibt es Buchungen: ${davor}. Vorbereitungen zählen schon als Beginn. Bitte „gruendung“ oder das Datum prüfen.`);
  if (danach) throw new SteuernFehler(`Nach dem Ende der Tätigkeit am ${tagAlsText(ende)} gibt es Buchungen: ${danach}. ${NACH_ENDE}`);

  const meldungen = a?.voranmeldungen ?? [];
  const gemeldetCent = summe(meldungen.map((v) => v.betrag ?? 0));
  const hat13b = [...vorgaenge, ...unklar, ...zuFrueh].some((v) => v.kennzahl === "47" || v.kennzahl === "85");
  const noetig = !klein || hat13b || a?.abgeben === true;
  const ganzesJahr = { von: erster, bis: letzter, bezeichnung: String(jahr) };
  pruefeAlteVorgaenge(buchhaltung, ganzesJahr, alle, "Diese Jahreserklärung");
  const fehlt = offeneFragen(buchhaltung, wissen, noetig);
  fehlt.push(...wechselmeldungen(buchhaltung, ganzesJahr, "jahreserklaerung"));
  const berichtigungOffen = pruefeBerichtigungen(buchhaltung);
  const ungeklaert = frageAnKleinunternehmer(buchhaltung, wissen, noetig);
  if (noetig && zuFrueh.length > 0) fehlt.push(frageNachRueckzahlung(zuFrueh.map((v) => v.id)));
  if (noetig && unklar.length > 0) fehlt.push(frageNachZahlung(unklar.map((v) => v.id), String(jahr)));
  if (!klein && a?.abgeben) fehlt.push("umsatzsteuerjahr: „abgeben“ gibt es nur für Kleinunternehmer. Alle anderen geben die Jahreserklärung immer ab. Bitte weglassen.");
  if (a?.eingang && a.eingang <= ende) fehlt.push(`umsatzsteuerjahr: „eingang“ (${tagAlsText(a.eingang)}) liegt vor dem Ablauf des Zeitraums am ${tagAlsText(ende)}. Die Jahreserklärung kommt danach. Bitte prüfen.`);
  if (a?.keineSondervorauszahlung && firma.dauerfristverlaengerung && firma.voranmeldung === "monat") fehlt.push("umsatzsteuerjahr: „keineSondervorauszahlung“ passt nicht zu „dauerfristverlaengerung“: true. Mit Verlängerung und Meldung je Monat gibt es eine Sondervorauszahlung. War sie 0, trag \"sondervorauszahlung\": \"0,00\" ein.");

  const kopf = { art: "umsatzsteuer-jahreserklaerung", jahr, firma: firma.name, nichtUnterstuetzt: JAHR_NICHT_UNTERSTUETZT } as const;
  if (!noetig) {
    if (fehlt.length > 0) throw new SteuernFehler(fehlt);
    if (gemeldetCent !== 0 || (a?.festgesetzt ?? 0) !== 0) {
      throw new SteuernFehler(`Laut Buchungen schuldest du als Kleinunternehmer ${jahr} keine Umsatzsteuer, gemeldet oder festgesetzt ist aber welche. Fehlt eine Buchung mit § 13b-Steuer? Sonst trag unter „umsatzsteuerjahr“ "abgeben": true ein, dann rechnet das Programm die Jahreserklärung.`);
    }
    return {
      ...kopf, frist: null, angaben: [], positionen: [], berechnung: [], jahressteuerCent: 0,
      vorauszahlungssoll: { herkunft: "voranmeldungen", voranmeldungenCent: 0, sondervorauszahlungCent: 0, summeCent: 0 }, restCent: 0, zahlung: null, vergleich: [], aufteilung: null, erklaerung: [],
      abgabe: { noetig: false, grund: `Kleinunternehmer ohne § 13b-Steuer geben für ${jahr} keine Umsatzsteuer-Jahreserklärung ab (§ 19 Abs. 1 Satz 2 UStG).` },
      offen: ungeklaert,
      hinweise: [
        ...ungeklaert,
        "Verlangt das Finanzamt eine Jahreserklärung, trag unter „umsatzsteuerjahr“ \"abgeben\": true ein (§ 149 Abs. 1 Satz 2 AO).",
        "Eine Erklärung ist auch nötig bei Waren oder neuen Fahrzeugen aus dem EU-Ausland oder wenn auf einer Rechnung zu Unrecht Umsatzsteuer steht. Das erkennt das Programm nicht.",
      ],
    };
  }

  const hinweise: string[] = [];
  const pruefung = pruefeMeldeangaben(buchhaltung);
  const offen = [...pruefung.unentscheidbar, ...pruefung.klaeren];
  if (befreit && offen.length > 0 && !a?.befreiungBestaetigt) {
    fehlt.push(...offen.map((t) => `Bitte klären: ${t}`), "umsatzsteuerjahr: Warst du wirklich von Voranmeldungen befreit? Hast du dazu einen Bescheid oder eine Mitteilung vom Finanzamt, trag \"befreiungBestaetigt\": true ein. Sonst „voranmeldung“ ändern und die Voranmeldungen eintragen.");
  }

  const festgesetzt = a?.festgesetzt ?? null;
  const zeitraeume = meldungen.map((v) => ({ z: leseZeitraum(v.zeitraum), v })).sort((x, y) => (x.z.von < y.z.von ? -1 : 1));
  const mitSondervorauszahlung = festgesetzt === null && firma.dauerfristverlaengerung && firma.voranmeldung === "monat";
  const nurJahr = wertabgabenKleinunternehmer(buchhaltung);
  const zuordnung = nachZeilen(buchhaltung, [...vorgaenge, ...nurJahr.vorgaenge]);
  fehlt.push(...nurJahr.fehlt, ...zuordnung.fehlt);
  if (unterstuetzteJahre("euer").includes(jahr)) fehlt.push(...deckelungGegenUmsatzsteuer(buchhaltung, berechneFahrzeuge(buchhaltung)));
  else if (buchhaltung.fahrzeuge?.some((f) => f.zuordnung === "betrieb" && f.umsatzsteuerWert === "pauschal")) hinweise.push(`Private Fahrten mit dem Auto sind mit der 1-%-Regel versteuert. Sind die echten Kosten ${jahr} kleiner als die 1-%-Werte, gilt das nicht. Prüfen kann das Programm es erst mit der EÜR, die es für ${jahr} noch nicht gibt.`);
  const ueberlassen = new Set(ueberlassungsumsaetze(buchhaltung).map((w) => w.id));
  for (const f of firmenwagen(buchhaltung)) if (ueberlassen.has(f.id)) hinweise.push(`Der Firmenwagen „${f.text}“ (${f.id}) ist als Umsatz zu 19 % enthalten, gerechnet mit 1 % und 0,03 % vom vollen Listenpreis, ohne Kürzung für Elektroautos.`);
  const versteuert = new Set(fahrzeugwertabgaben(buchhaltung).filter((w) => w.betrag !== 0).map((w) => w.id));
  for (const f of buchhaltung.fahrzeuge ?? []) {
    if (f.zuordnung !== "betrieb" || f.umsatzsteuerWert !== "kilometer" || !versteuert.has(f.id)) continue;
    hinweise.push(`Die privaten Fahrten mit „${f.text}“ (${f.id}) sind nach Kilometern versteuert: ${f.kilometer?.privat ?? 0} von ${f.kilometer?.gesamt ?? 0} km privat. Sind das noch angenommene Kilometer, trag vor der Abgabe die echten für ${jahr} ein.`);
  }
  if (mitSondervorauszahlung && firma.sondervorauszahlung === null) fehlt.push("firma: „sondervorauszahlung“ fehlt. Das ist der Betrag, den du für die Dauerfristverlängerung im Voraus angemeldet hast oder den das Finanzamt festgesetzt hat. Er gehört zum Vorauszahlungssoll. Gab es keinen, trag \"0,00\" ein.");
  if (festgesetzt === null) fehlt.push(...fehlendeVoranmeldungen());
  // Alles auf einmal fragen, nicht eins nach dem anderen.
  if (fehlt.length > 0) throw new SteuernFehler(fehlt);

  const { positionen, steuerUmsaetze, steuerErwerbe, steuer13b, vorsteuer } = rechneZeilen(buchhaltung, zuordnung.zeilen, wissen);
  const zwischensumme = steuerUmsaetze + steuerErwerbe + steuer13b;
  const jahressteuerCent = zwischensumme - vorsteuer;

  // Vorauszahlungssoll: das Angemeldete oder Festgesetzte. Gebuchte Zahlungen spielen keine Rolle.
  const sondervorauszahlungCent = mitSondervorauszahlung ? firma.sondervorauszahlung ?? 0 : 0;
  const sollCent = festgesetzt ?? gemeldetCent + sondervorauszahlungCent;
  const restCent = jahressteuerCent - sollCent;

  const zeile = (schluessel: string, betragCent: Cent): Jahreszeile => {
    const { kennzahl, zeile: nr, text } = wissen.zeile(schluessel);
    return { kennzahl, zeile: nr, text, betragCent, eingabe: alsEingabe(betragCent) };
  };
  const berechnung = [
    zeile("steuerUmsaetze", steuerUmsaetze), zeile("steuerErwerbe", steuerErwerbe), zeile("steuer13b", steuer13b), zeile("zwischensumme", zwischensumme),
    zeile("vorsteuer", vorsteuer), zeile("verbleibenderBetrag", jahressteuerCent), zeile("umsatzsteuer", jahressteuerCent),
    zeile("jahressteuer", jahressteuerCent), zeile("vorauszahlungssoll", sollCent), zeile("rest", restCent),
  ];

  const angaben: Umsatzsteuerjahreserklaerung["angaben"] = [];
  const angabe = (schluessel: string, eingabe: string): void => {
    const { kennzahl, zeile: nr, text } = wissen.zeile(schluessel);
    angaben.push({ kennzahl, zeile: nr, text, eingabe });
  };
  if (beginn !== erster || ende !== letzter) angabe("dauer", `${tagAlsText(beginn).slice(0, 6)} bis ${tagAlsText(ende).slice(0, 6)}`);
  if (!klein) angabe("besteuerungsart", firma.umsatzsteuer === "soll" ? "1" : "2");

  /** Zu wenig gemeldet? „vielleicht“: Das kann auch am Ende der Dauerfristverlängerung liegen. */
  let zuWenig: "ja" | "vielleicht" | "nein" = "nein";
  const { vergleich, aufteilung, erklaerung } = gleicheAb();
  const frist = erklaerungsfrist(jahr, ende, wissen);
  const zahlung = a?.eingang && restCent > 0 ? verschoben(monateSpaeter(a.eingang, wissen.wert("zahlungMonate"))) : null;
  const bereiche = teileBereiche();
  sammleHinweise();

  const grund = restCent > 0 ? `Abschlusszahlung von ${alsText(restCent)}${zahlung ? `, fällig am ${tagAlsText(zahlung.faellig)}` : ", fällig einen Monat nach dem Eingang der Erklärung"} (§ 18 Abs. 4 UStG).`
    : restCent < 0 ? `Erstattung von ${alsText(-restCent)}, sobald das Finanzamt zustimmt (§ 168 AO).`
    : "Nichts zu zahlen und nichts zu erstatten. Die Jahreserklärung ist trotzdem abzugeben.";
  return {
    ...kopf, abgabe: { noetig: true, grund }, frist, angaben, positionen, berechnung, jahressteuerCent,
    vorauszahlungssoll: { herkunft: festgesetzt === null ? "voranmeldungen" : "festsetzung", voranmeldungenCent: festgesetzt === null ? gemeldetCent : 0, sondervorauszahlungCent, summeCent: sollCent },
    restCent, zahlung, vergleich, aufteilung, erklaerung, ...(bereiche ? { bereiche } : {}), offen: ungeklaert, hinweise,
  };

  /** Der Rest der Vermietung ist ihre Jahressteuer ohne ihre Teile der Voranmeldungen, wie „ustva“ sie nennt. */
  function teileBereiche(): Umsatzsteuerjahreserklaerung["bereiche"] {
    if (!hatVermietung(buchhaltung)) return undefined;
    const ids = new Set(buchhaltung.buchungen.filter(istVermietung).map((b) => b.id));
    const eigene = vorgaenge.filter((v) => ids.has(v.id));
    const r = rechneZeilen(buchhaltung, nachZeilen(buchhaltung, eigene).zeilen, wissen);
    const vermietung = r.steuerUmsaetze + r.steuerErwerbe + r.steuer13b - r.vorsteuer;
    const jahressteuer = teile(jahressteuerCent, vermietung);
    hinweise.push(`Jahressteuer: Auf die Vermietung entfallen ${alsText(jahressteuer.vermietungCent)}, auf den Betrieb ${alsText(jahressteuer.betriebCent)}. Ein Betrag mit Minus ist ein Überschuss.`);
    if (festgesetzt !== null || vergleich.some((p) => p.gemeldetCent !== null && p.abweichungCent !== 0)) {
      hinweise.push(`Wie sich der Rest auf Betrieb und Vermietung verteilt, lässt sich nicht rechnen, weil ${festgesetzt !== null ? "das Finanzamt für das ganze Jahr festgesetzt hat" : "mindestens eine Voranmeldung nicht zu den Buchungen passt"}. Für „davonVermietung“ bei der Zahlung für ${jahr}-jahr frag das Finanzamt oder eine Steuerberatung.`);
      return { jahressteuer, rest: null };
    }
    const schon = summe(zeitraeume.filter(({ v }) => v.betrag !== null).map(({ z }) => alsVoranmeldung(firma, z, eigene).vorauszahlungCent));
    const rest = teile(restCent, vermietung - schon);
    hinweise.push(teilungshinweis(rest, "Rest der Jahreserklärung"));
    if (rest.vermietungCent !== 0 || rest.betriebCent !== 0) hinweise.push("Das gilt, wenn bei den Zahlungen der Voranmeldungen der Teil der Vermietung aus „ustva“ steht und bei einer Sondervorauszahlung \"0,00\".");
    return { jahressteuer, rest };
  }

  /** Fehlt eine Voranmeldung, wäre das Soll zu niedrig. Nie als 0 zählen. */
  function fehlendeVoranmeldungen(): string[] {
    const da = new Set(zeitraeume.flatMap(({ z }) => monateIm(z)));
    const pflicht = befreit ? [] : klein
      ? aktiv.filter((z) => vorgaenge.some((v) => (v.kennzahl === "47" || v.kennzahl === "85") && (v.datum ?? "") >= z.von && (v.datum ?? "") <= z.bis))
      : aktiv;
    const fehlend = pflicht.flatMap((z) => {
      const monate = monateIm(z).filter((m) => m >= monatVon(beginn) && m <= monatVon(ende));
      const luecke = monate.filter((m) => !da.has(m));
      return luecke.length === 0 ? [] : luecke.length === monate.length ? [z.schluessel] : nummern(luecke, jahr);
    });
    if (fehlend.length === 0) return [];
    return [`umsatzsteuerjahr: In „voranmeldungen“ fehlen: ${fehlend.join(", ")}. Bitte je Zeitraum die zuletzt gemeldete oder festgesetzte Kennzahl 83 eintragen, bei einer Nullmeldung "0,00". Gab es keine Meldung und keinen Bescheid, trag null ein.${!klein && firma.gruendung === null ? " Hast du erst im Jahr angefangen, trag „gruendung“ ein." : ""}`];
  }

  /** Ohne Dauerfristverlängerung in der Datei kann eine vergessene Sondervorauszahlung den Rest zu hoch machen. Dann erst fragen. */
  function frageNachSondervorauszahlung(gemeldete: readonly Periodenvergleich[]): void {
    if (klein || firma.voranmeldung !== "monat" || firma.dauerfristverlaengerung || a?.keineSondervorauszahlung) return;
    const auffaellig = gemeldete.filter((p) => p.abweichungCent > 0 || (p.kennzahlen ?? []).some((k) => k.kennzahl === "39"));
    if (auffaellig.length === 0) return;
    throw new SteuernFehler(`Für ${auffaellig.map((p) => p.zeitraum.bezeichnung).join(", ")} passt die Meldung nicht zu den Buchungen. Hattest du ${jahr}, auch nur für einen Teil des Jahres, eine Dauerfristverlängerung (einen Monat mehr Zeit für die Voranmeldungen)? Ja: Trag in „firma“ "dauerfristverlaengerung": true ein, dazu „sondervorauszahlung“ mit dem Betrag, den du dafür im Voraus gezahlt hast. Endete sie im Jahr, auch „dauerfristverlaengerungBis“ mit dem letzten Monat, für den sie galt, z. B. "${jahr}-06". Nein: Trag unter „umsatzsteuerjahr“ "keineSondervorauszahlung": true ein.`);
  }

  function gleicheAb(): Pick<Umsatzsteuerjahreserklaerung, "vergleich" | "aufteilung" | "erklaerung"> {
    if (festgesetzt !== null) {
      return { vergleich: [], aufteilung: null, erklaerung: [`Das Finanzamt hat für ${jahr} schon ${alsText(festgesetzt)} festgesetzt. Dieser Betrag ersetzt die Voranmeldungen und die Sondervorauszahlung. Der Rest ist der Unterschied zur neuen Berechnung.`] };
    }
    if (!meldungen.some((v) => v.betrag !== null) && sondervorauszahlungCent === 0) {
      return { vergleich: [], aufteilung: { rundungCent: 0, abweichungenCent: 0, ohneMeldungCent: restCent }, erklaerung: ["Es gab keine Vorauszahlungen. Der Rest ist die Steuer des ganzen Jahres."] };
    }
    const da = new Set(zeitraeume.flatMap(({ z }) => monateIm(z)));
    const uebrig = zeitraeumeImJahr(jahr, rhythmus).flatMap((z) => {
      const frei = monateIm(z).filter((m) => !da.has(m));
      return frei.length === monateIm(z).length ? [z] : nummern(frei, jahr).map(leseZeitraum);
    });
    const alleZeilen = [
      ...zeitraeume.map(({ z, v }) => vergleiche(firma, z, v, sondervorauszahlungCent, vorgaenge)),
      ...uebrig.map((z) => vergleiche(firma, z, null, sondervorauszahlungCent, vorgaenge)),
    ].sort((x, y) => (x.zeitraum.von < y.zeitraum.von ? -1 : 1));
    const rundungCent = jahressteuerCent - summe(alleZeilen.map((p) => p.ohneAbzugCent));
    const mitMeldung = alleZeilen.filter((p) => p.gemeldetCent !== null);
    const teile = {
      rundungCent,
      abweichungenCent: summe(mitMeldung.map((p) => p.abweichungCent)),
      ohneMeldungCent: summe(alleZeilen.filter((p) => p.gemeldetCent === null).map((p) => p.berechnetCent)),
    };
    frageNachSondervorauszahlung(mitMeldung);
    // Nach einem Verzicht im Jahr geht die Sondervorauszahlung früher ab. Fehlt die Angabe, weichen zwei Monate genau um sie ab.
    const letzte = alleZeilen.find((p) => istAbzugszeitraum(p.zeitraum, firma));
    const offenesEnde = sondervorauszahlungCent > 0 && !firma.dauerfristverlaengerungBis;
    const nichtAbgezogen = offenesEnde && letzte?.gemeldetCent !== null && letzte?.abweichungCent === -sondervorauszahlungCent;
    const mehr = offenesEnde ? mitMeldung.filter((p) => p !== letzte && p.abweichungCent === sondervorauszahlungCent) : [];
    const verzicht = nichtAbgezogen && mehr.length === 1 ? mehr[0] : undefined;
    const texte = alleZeilen.flatMap((p) => {
      if (!verzicht || (p !== verzicht && p !== letzte)) return erklaereZeitraum(p, sondervorauszahlungCent, !firma.dauerfristverlaengerungBis);
      const kennzahlen = erklaereZeitraum({ ...p, abweichungCent: 0 }, sondervorauszahlungCent, false);
      if (p === letzte) return kennzahlen;
      return [`${p.zeitraum.bezeichnung} und ${letzte?.zeitraum.bezeichnung}: Beide weichen um genau ${alsText(sondervorauszahlungCent)} ab, das ist die Sondervorauszahlung. Zusammen hebt sich das auf. Endete deine Dauerfristverlängerung schon mit ${p.zeitraum.bezeichnung}, z. B. weil du darauf verzichtet hast? Dann ist beides richtig gemeldet. ${bisAngabe(p.zeitraum)}`, ...kennzahlen];
    });
    if (texte.length === 0 && mitMeldung.length > 0) texte.push(mitMeldung.every((p) => p.kennzahlen !== null)
      ? "Alle Voranmeldungen passen zu den Buchungen, auch jede einzelne Kennzahl. Nur Fehler, die sich in derselben Kennzahl aufheben, wären nicht zu sehen."
      : "Die gemeldeten Beträge (Kennzahl 83) stimmen mit den Buchungen überein.");
    const nurSumme = mitMeldung.filter((p) => p.kennzahlen === null);
    if (nurSumme.length > 0) {
      const paare = nurSumme.flatMap((p) => p.hebtSichAuf.map((ids) => `${ids.map((id) => `„${id}“`).join(" und ")} (${p.zeitraum.bezeichnung})`));
      texte.push(`Nicht geprüft sind die einzelnen Kennzahlen${nurSumme.length === mitMeldung.length ? "" : ` für ${nurSumme.map((p) => p.zeitraum.bezeichnung).join(", ")}`}. Verglichen ist ${nurSumme.length === mitMeldung.length ? "" : "dort "}nur Kennzahl 83. Fehlten im selben Zeitraum z. B. eine Einnahme und eine Ausgabe mit gleich viel Steuer, wäre das so nicht zu sehen. Dasselbe gilt für einen vergessenen Umsatz ohne deutsche Steuer, z. B. an eine Firma in einem anderen EU-Land.${paare.length > 0 ? ` Genau aufheben würden sich ${paare.slice(0, 3).join(", ")}${paare.length > 3 ? ` und ${paare.length - 3} weiteren Paaren` : ""}. Standen sie in der Meldung?` : ""} Für die volle Prüfung trag je Voranmeldung „kennzahlen“ ein.`);
    }
    zuWenig = mitMeldung.some((p) => p.abweichungCent > 0 && p !== verzicht) ? (nichtAbgezogen || mehr.length > 0 ? "vielleicht" : "ja") : "nein";
    if (rundungCent !== 0) texte.push(`${alsText(rundungCent)} kommen nur vom Runden: Die Voranmeldungen lassen die Cent der Umsätze jedes Mal weg, die Jahreserklärung nur einmal.`);
    const angegeben = new Set(meldungen.map((v) => v.zeitraum));
    return {
      vergleich: alleZeilen.filter((p) => p.berechnetCent !== 0 || angegeben.has(p.zeitraum.schluessel)).map(({ ohneAbzugCent: _, ...p }) => p),
      aufteilung: teile, erklaerung: texte,
    };
  }

  function sammleHinweise(): void {
    const nr = (schluessel: string): string => {
      const z = wissen.zeile(schluessel);
      return `Zeile ${z.zeile}${z.kennzahl ? ` (Kennzahl ${z.kennzahl})` : ""}`;
    };
    const hatPosition = (...schluessel: string[]): boolean => positionen.some((p) => schluessel.some((s) => wissen.zeile(s).zeile === p.zeile));
    if (zuWenig !== "nein") {
      hinweise.push(`${zuWenig === "vielleicht" ? "Klär zuerst, ob deine Dauerfristverlängerung schon früher im Jahr endete (siehe oben). Bleibt danach eine Abweichung, gilt: " : ""}Für mindestens einen Zeitraum wurde zu wenig gemeldet. Wer das bemerkt, muss es dem Finanzamt unverzüglich anzeigen und berichtigen (§ 153 AO). Ob die Jahreserklärung dafür reicht oder die Voranmeldung zu berichtigen ist, prüft das Programm nicht.`);
    }
    const ohne = zeitraeume.filter(({ v }) => v.betrag === null).map(({ z }) => z.bezeichnung);
    if (ohne.length > 0) hinweise.push(`Nicht gemeldet und nicht festgesetzt: ${ohne.join(", ")}. Im Vorauszahlungssoll zählt dafür 0,00 €. War die Voranmeldung Pflicht, frag das Finanzamt, ob du sie noch abgeben musst.`);
    if (festgesetzt === null) {
      const ausserhalb = zeitraeume.filter(({ z, v }) => (v.betrag ?? 0) !== 0 && (z.bis < beginn || z.von > ende)).map(({ z }) => z.bezeichnung);
      if (ausserhalb.length > 0) hinweise.push(`Bitte klären: Für ${ausserhalb.join(", ")} ist ein Betrag gemeldet, obwohl die Tätigkeit nach der Datei nur vom ${tagAlsText(beginn)} bis ${tagAlsText(ende)} lief. Er zählt zum Vorauszahlungssoll.`);
      if (befreit && meldungen.some((v) => v.betrag !== null)) hinweise.push("Bitte klären: Laut Datei bist du von Voranmeldungen befreit, es sind aber welche eingetragen. Sie zählen zum Vorauszahlungssoll.");
      else if (!befreit && zeitraeume.some(({ z }) => z.rhythmus !== firma.voranmeldung)) hinweise.push(`Laut Datei meldest du je ${firma.voranmeldung === "monat" ? "Monat" : "Quartal"}, eingetragen sind auch andere Zeiträume. Gerechnet wird mit den eingetragenen.`);
      if (firma.voranmeldung === "monat" && !firma.dauerfristverlaengerung && !klein && !a?.keineSondervorauszahlung) hinweise.push("Gerechnet ist ohne Sondervorauszahlung, weil in der Datei keine Dauerfristverlängerung steht. Gab es eine, trag „dauerfristverlaengerung“ und „sondervorauszahlung“ ein, auch wenn sie im Jahr endete. Gab es keine, trag unter „umsatzsteuerjahr“ \"keineSondervorauszahlung\": true ein.");
      const zuFrueh = zeitraeume.filter(({ z, v }) => v.abgegeben !== null && v.abgegeben <= z.bis).map(({ z }) => z.bezeichnung);
      if (zuFrueh.length > 0) hinweise.push(`„abgegeben“ liegt vor dem Ende des Zeitraums: ${zuFrueh.join(", ")}. Bitte das Datum prüfen.`);
    } else if (meldungen.length > 0) hinweise.push("Wegen „festgesetzt“ zählen die eingetragenen Voranmeldungen nicht zusätzlich.");
    if (festgesetzt !== null) hinweise.push(`Hast du für ${jahr} schon eine Jahreserklärung abgegeben? Dann ist das eine berichtigte Erklärung: Trag in ${nr("berichtigt")} eine 1 ein. Hat das Finanzamt nur geschätzt und du gibst zum ersten Mal ab, bleibt das Feld leer.`);
    hinweise.push(...berichtigungOffen, ...ungeklaert);
    if (befreit && a?.befreiungBestaetigt && offen.length > 0) hinweise.push("Du hast die Befreiung von Voranmeldungen bestätigt. Gerechnet wird damit, geprüft hat das Programm sie nicht.");
    if (klein && a?.abgeben !== true) hinweise.push("Als Kleinunternehmer gibst du die Jahreserklärung ab, weil du Steuer nach § 13b UStG schuldest (§ 18 Abs. 4a UStG).");
    if (firma.gruendung !== null && jahrVon(firma.gruendung) === jahr && !klein) hinweise.push(`Hast du ${jahr} neu angefangen und auf die Kleinunternehmerregelung verzichtet? Ob dann in Zeile 18 (Kennzahl 136) ein Datum gehört, sagt die Anleitung nicht eindeutig. Bitte beim Finanzamt nachfragen.`);
    if (a?.eingang && a.eingang > frist.faellig) hinweise.push(`„eingang“ liegt nach der Frist am ${tagAlsText(frist.faellig)}. Ohne Fristverlängerung oder Steuerberatung kann ein Verspätungszuschlag kommen.`);
    if (hatPosition("euLieferung", "euLeistung")) hinweise.push(`Umsätze in ${nr("euLieferung")} und ${nr("euLeistung")} müssen zu deinen Zusammenfassenden Meldungen passen. „pnpm steuern zm“ stellt sie je Zeitraum zusammen und vergleicht sie mit der Voranmeldung.`);
    if (hatPosition("ausland", "euLeistung")) hinweise.push(`Wäre ein Umsatz aus ${nr("euLeistung")} oder ${nr("ausland")} in Deutschland steuerfrei ohne Vorsteuerabzug, z. B. Unterricht oder Heilbehandlung, gehört er zusätzlich in ${nr("schliessenVorsteuerAus")}. Dann ist auch die Vorsteuer für Ausgaben dazu nicht abziehbar.`);
    if (hatPosition("steuerfreiNichtGesamtumsatz", "steuerfreiGesamtumsatz", "vermietung")) hinweise.push("Es gibt steuerfreie Umsätze ohne Vorsteuerabzug. Für Ausgaben, die dazu gehören, ist die Vorsteuer nicht abziehbar („vorsteuerabzug“: false). Bei gemischt genutzten Ausgaben nur den abziehbaren Teil getrennt buchen.");
    if (buchhaltung.buchungen.some(({ id }) => { const b = umsatzZu(buchhaltung.buchungen, id); return b?.steuerfall === "steuerfrei-mit-vorsteuer" && /^§ 4 Nr\. (8|10|11)/.test(b.vorschrift ?? ""); })) hinweise.push("Umsätze nach § 4 Nr. 8, 10 und 11 UStG erlauben den Vorsteuerabzug nur in den Fällen des § 15 Abs. 3 Nr. 1 Buchst. b UStG, z. B. wenn der Kunde außerhalb der EU sitzt. Bitte prüfen.");
    const korrektur = (art: string): string[] => buchhaltung.buchungen.flatMap((b) => ("korrektur" in b && b.korrektur && (b.art === "einnahme" ? "einnahme" : "ausgabe") === art && vorgaenge.some((v) => v.id === b.id) ? [`„${b.id}“`] : []));
    if (!klein && korrektur("einnahme").length > 0) hinweise.push(`Korrekturen ${korrektur("einnahme").join(", ")}: Kam das Geld nicht, weil der Kunde nicht zahlen konnte, trag die Minderung zusätzlich in ${nr("uneinbringlich")} ein.`);
    if (!klein && korrektur("ausgabe").length > 0) hinweise.push(`Korrekturen ${korrektur("ausgabe").join(", ")}: Hast du die Rechnung nicht bezahlen können, trag die Minderung der Vorsteuer zusätzlich in ${nr("vorsteuerUneinbringlich")} ein.`);
    const unbezahlt = (gutschrift: boolean): string => [...new Set(alle.filter((v) => v.datum === null && v.betrag < 0 === gutschrift).map((v) => v.id))].join(", ");
    if (unbezahlt(false)) hinweise.push(`Ist-Versteuerung: noch nicht bezahlt und deshalb nicht enthalten: ${unbezahlt(false)}.`);
    if (unbezahlt(true)) hinweise.push(`Gutschriften, noch nicht zurückgezahlt oder verrechnet und deshalb nicht enthalten: ${unbezahlt(true)}.`);
    hinweise.push("Mit Steuerberatung gilt meist eine längere Abgabefrist (§ 149 Abs. 3 AO).", ...feiertagshinweise([frist, ...(zahlung ? [zahlung] : [])]));
  }
}
