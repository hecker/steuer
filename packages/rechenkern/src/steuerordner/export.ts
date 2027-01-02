/**
 * Buchungen als CSV für eine Außenprüfung. Jede Angabe der Buchungsdatei kommt hinein, nichts wird gefiltert oder verdichtet (GoBD Rz. 173, 176).
 * Trennzeichen, Dezimalkomma und Zeilenende sind die Vorgaben aus GoBD Anlage 1 Nr. 1.4.
 */
import { trenneSchaetzungen } from "../abgabe/schaetzung.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt, leseBuchhaltung } from "../buchungen/lesen.ts";
import { istTag } from "../gemeinsam/datum.ts";
import { leseBetrag } from "../gemeinsam/geld.ts";
import { ohneFormel, wieFormel } from "../tabellen/csv.ts";
import type { Zelle } from "../tabellen/format.ts";

export const EXPORTTEILE = ["buchungen", "stammdaten", "felder"] as const;
export type Exportteil = (typeof EXPORTTEILE)[number];

export interface Export { csv: string; zeilen: number; hinweise: string[] }
/** Dieselben Angaben mit echten Beträgen und Tagen, für eine Tabelle */
export interface Exportinhalt { jahr: number; firma: string; spalten: string[]; zeilen: Zelle[][]; stammdaten: [string, Zelle][]; felder: [string, string][] }

/** Was die Felder bedeuten. Unterfelder erben den Text des ersten Teils. Ausführlich: docs/buchungsdatei.md */
export const FELDTEXTE: Readonly<Record<string, string>> = {
  id: "Eindeutige Kennung der Buchung", art: "Art der Buchung", text: "Beschreibung", beleg: "Name der Belegdatei", notiz: "Freie Anmerkung", rechnungsnummer: "Nummer der eigenen Rechnung",
  steuerfall: "Umsatzsteuerlicher Fall mit Steuersatz", netto: "Betrag ohne Umsatzsteuer in Euro", steuer: "Umsatzsteuer laut Rechnung in Euro", betrag: "Betrag in Euro", zahlbetrag: "Tatsächlich gezahlter Betrag in Euro",
  rechnungsdatum: "Tag der Rechnung", leistungsdatum: "Tag der Leistung oder Lieferung", zahlungsdatum: "Tag der Zahlung, leer bei offenen Rechnungen",
  kategorie: "Art der Ausgabe", gruppe: "Gruppe des Anlageguts", abschreibung: "Art der Abschreibung", nutzungsdauerJahre: "Nutzungsdauer in Jahren", buchwertVorjahr: "Buchwert am Ende des Vorjahres in Euro", abgang: "Verkauf oder anderer Abgang des Anlageguts",
  gemischteNutzung: "Aufteilung zwischen Betrieb und privat", fahrzeug: "Kennung des Autos aus dem Abschnitt fahrzeuge", privatauto: "Art der Kosten bei einem privaten Auto, bestimmt die abziehbare Vorsteuer", arbeitszimmer: "Raum, Art der Kosten und bezahlter Zeitraum beim häuslichen Arbeitszimmer", zeitraum: "Zeitraum der Tage im Homeoffice", empfaenger: "Empfänger eines Geschenks", ustIdKunde: "USt-IdNr. des Kunden", vorsteuerabzug: "Ob die Vorsteuer abgezogen wird", wiederkehrend: "Regelmäßige Zahlung", korrektur: "Korrektur einer früheren Rechnung",
  fuer: "Zeitraum der Umsatzsteuer", richtung: "Gezahlt oder erstattet", lastschrift: "Einzug durch das Finanzamt", tage: "Tage im Homeoffice", kilometer: "Gefahrene Kilometer", kaufAlsKleinunternehmer: "Ob der Betrieb beim Kauf Kleinunternehmer war", zahlungAlsKleinunternehmer: "Ob der Betrieb bei der Zahlung Kleinunternehmer war",
  vorschrift: "Vorschrift für die Steuerbefreiung", hilfsumsatz: "Ob der Umsatz nur ein Hilfsumsatz ist", brutto: "Betrag mit Umsatzsteuer in Euro", rechnungBezahlt: "Ob die berichtigte Rechnung schon bezahlt war",
  schaetzungen: "Geschätzte Angabe mit Grund, Grundlage und dem Beleg, der sie ersetzt", enthalten: "Ferienwohnung: Extras, die im Gastpreis enthalten sind", anteilExtras: "Ferienwohnung: Teil des Gastpreises zu 19 %, als Betrag oder pauschal", bereich: "vermietung: gehört zur privaten Ferienwohnung, nicht zum Betrieb", davonVermietung: "Teil der Umsatzsteuerzahlung, der zur Vermietung gehört, in Euro", negativerTeil: "Negativer Teil einer Rechnung, z. B. Pfand oder Rabatt",
};

function flach(wert: unknown, pfad: string): [string, unknown][] {
  if (istObjekt(wert)) return Object.entries(wert).flatMap(([k, w]) => flach(w, pfad ? `${pfad}.${k}` : k));
  if (Array.isArray(wert)) return wert.flatMap((w, i) => flach(w, `${pfad}.${i + 1}`));
  return [[pfad, wert]];
}

const alsText = (wert: unknown): string => (wert === null || wert === undefined ? "" : String(wert));

/** Ein Betrag wie „-12,50“ ist keine Formel und bleibt, wie er ist. */
const istFormel = (wert: string): boolean => wieFormel(wert) && !/^-\d+([.,]\d+)?$/.test(wert);
/** Das Texteinschlusszeichen darf im Inhalt nicht vorkommen (GoBD Anlage 1 Nr. 4). */
const feld = (wert: string): string => `"${(istFormel(wert) ? ohneFormel(wert) : wert).replaceAll('"', "'").replace(/\s*[\r\n]+\s*/g, " ")}"`;
const alsCsv = (zeilen: readonly (readonly string[])[]): string => zeilen.map((z) => `${z.map(feld).join(";")}\r\n`).join("");

const BETRAG = "Betrag mit Dezimalkomma";
const TAG = "Datum JJJJ-MM-TT";
/** Hier kann auch ein Text wie ein Betrag aussehen, z. B. eine Rechnungsnummer „12.50“. */
const IMMER_TEXT = new Set(["id", "text", "beleg", "notiz", "rechnungsnummer", "empfaenger"]);

function art(spalte: string, werte: readonly unknown[]): string {
  if (IMMER_TEXT.has(spalte)) return "Text";
  const da = werte.filter((w) => w !== null && w !== undefined);
  if (da.length === 0) return "Text";
  if (da.every((w) => typeof w === "boolean")) return "Ja/Nein (true, false)";
  if (da.every((w) => typeof w === "number")) return "Zahl";
  if (da.every((w) => typeof w === "string" && istTag(w))) return TAG;
  if (da.every((w) => typeof w === "string" && leseBetrag(w) !== null)) return BETRAG;
  return "Text";
}

function inhaltVon(json: string) {
  const { buchhaltung } = leseBuchhaltung(trenneSchaetzungen(json).text); // Nur eine gültige Buchungsdatei geht hinaus.
  const { buchungen, ...kopf } = leseJson(json) as { buchungen: Record<string, unknown>[] };
  const zeilen = buchungen.map((b) => new Map(flach(b, "")));
  const spalten = [...new Set(["id", ...zeilen.flatMap((z) => [...z.keys()])])];
  return { buchhaltung, stammdaten: flach(kopf, ""), zeilen, spalten, arten: new Map(spalten.map((s) => [s, art(s, zeilen.map((z) => z.get(s)))])) };
}

export function exportinhalt(json: string): Exportinhalt {
  const { buchhaltung, stammdaten, zeilen, spalten, arten } = inhaltVon(json);
  const zelle = (wert: unknown, a: string): Zelle => {
    if (wert === null || wert === undefined) return null;
    const cent = a === BETRAG ? leseBetrag(String(wert)) : null;
    if (cent !== null) return { cent };
    if (a === "Zahl") return { zahl: Number(wert) };
    return a === TAG ? { tag: String(wert) } : typeof wert === "boolean" ? (wert ? "ja" : "nein") : String(wert);
  };
  return {
    jahr: buchhaltung.jahr, firma: buchhaltung.firma.name, spalten, zeilen: zeilen.map((z) => spalten.map((s) => zelle(z.get(s), arten.get(s) ?? ""))),
    stammdaten: stammdaten.map(([f, w]) => [f, zelle(w, art(f, [w]))]), felder: spalten.map((s) => [s, FELDTEXTE[s.split(".")[0] ?? ""] ?? ""]),
  };
}

export function exportiere(json: string, teil: Exportteil): Export {
  const { stammdaten, zeilen, spalten, arten } = inhaltVon(json);
  // Die Buchungsdatei erlaubt auch „1234.56“. In der CSV steht überall ein Komma.
  const inhalt = (s: string, wert: unknown): string => (arten.get(s) === BETRAG ? alsText(wert).replace(".", ",") : alsText(wert));

  const tabelle = ((): string[][] => {
    if (teil === "buchungen") return [spalten, ...zeilen.map((z) => spalten.map((s) => inhalt(s, z.get(s))))];
    if (teil === "stammdaten") return [["feld", "wert"], ...stammdaten.map(([f, w]) => [f, alsText(w)])];
    return [
      ["datei", "nummer", "spalte", "art", "bedeutung"],
      ...spalten.map((s, i) => ["buchungen", String(i + 1), s, arten.get(s) ?? "", FELDTEXTE[s.split(".")[0] ?? ""] ?? ""]),
      ["stammdaten", "1", "feld", "Text", "Name der Angabe zu Betrieb und Jahr"],
      ["stammdaten", "2", "wert", "Text", "Inhalt der Angabe"],
    ];
  })();
  const inhalte = teil === "felder" ? [] : tabelle.flat();
  return {
    csv: alsCsv(tabelle),
    zeilen: tabelle.length - 1,
    hinweise: [
      "UTF-8, Semikolon zwischen den Spalten, Dezimalkomma, Zeilenende CRLF, jede Angabe in Anführungszeichen, erste Zeile mit den Namen.",
      "Gib alle drei Teile zusammen ab: buchungen, stammdaten und felder. Frag vorher, welches Format die prüfende Person möchte. Eine index.xml erzeugt das Programm nicht.",
      ...(inhalte.some((t) => t.includes('"')) ? ["Anführungszeichen in deinen Texten stehen in der CSV als einfache Zeichen ('). Das Original bleibt, wie es ist."] : []),
      ...(inhalte.some(istFormel) ? ["Texte mit =, +, - oder @ am Anfang haben in der CSV ein einfaches Zeichen (') davor. Sonst würde eine Tabellenkalkulation sie als Formel ausführen."] : []),
      ...(inhalte.some((t) => /[\r\n]/.test(t)) ? ["Zeilenumbrüche in deinen Texten stehen in der CSV als Leerzeichen."] : []),
    ],
  };
}
