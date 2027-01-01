import { type Abschlusszeile, type Buecher, type Cent, type Herkunft, type Kontoblatt, type Buchpruefstand, SteuernFehler, type Umsatzsteuerposten, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, kurz, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

export const ANSICHTEN = ["uebersicht", "saldenliste", "journal", "belege", "umsatzsteuer", "pruefung"] as const;
export type Ansicht = (typeof ANSICHTEN)[number];
interface Auswahl { zeige?: Ansicht | undefined; konto?: string }

const STAND: Readonly<Record<Buchpruefstand, string>> = { passt: "passt", "nur-summe": "Summe stimmt", "passt-nicht": "PASST NICHT", offen: "offen", "ohne-konto": "ohne Konto" };
/** Soll ohne Zeichen, Haben mit Minus: So lässt sich jede Spalte nachrechnen. */
const betrag = (cent: Cent): string => (cent === 0 ? "" : alsText(cent));

/** Wo die Angabe in der Datei steht */
export function quelle(h: Herkunft): string {
  if (h.art === "buchung") return h.id;
  if (h.art === "vorgang") return `Vorgang ${h.id}`;
  return h.art === "angabe" ? h.id : "berechnet";
}
const beleg = (h: Herkunft): string => (h.art === "programm" ? "berechnet" : h.beleg ?? "fehlt");

function blatt(b: Buecher, konto: string): Kontoblatt {
  const gefunden = b.konten.find((k) => k.konto === konto);
  if (!gefunden) throw new SteuernFehler(`Konto ${konto} hat in ${b.jahr} weder einen Anfangssaldo noch Buchungen. Es gibt: ${b.konten.map((k) => k.konto).join(", ")}.`);
  return gefunden;
}

/** Nur der gewünschte Teil, damit die Ausgabe klein bleibt. Ohne Auswahl alles. */
export function ausschnitt(b: Buecher, { zeige, konto }: Auswahl): object {
  if (konto !== undefined) {
    const { journal: _j, belege: _b, aktiva: _a, passiva: _p, guv: _g, konten: _k, umsatzsteuer: _u, ...kopf } = b;
    return { ...kopf, konto: blatt(b, konto) };
  }
  if (zeige === undefined) return b;
  const { journal, belege, konten, aktiva, passiva, guv, umsatzsteuer, ...kopf } = b;
  if (zeige === "umsatzsteuer") return { ...kopf, umsatzsteuer };
  if (zeige === "journal") return { ...kopf, journal };
  if (zeige === "belege") return { ...kopf, belege };
  if (zeige === "saldenliste") return { ...kopf, saldenliste: konten.map(({ zeilen: _, ...k }) => k) };
  return zeige === "pruefung" ? kopf : { ...kopf, aktiva, passiva, guv };
}

function vergleich(titel: string, kopf: readonly [string, string], zeilen: readonly Abschlusszeile[], summen: readonly (readonly [string, Cent, Cent | null])[]): string[] {
  const vorjahr = (cent: Cent | null, text: string | null = null): string => (cent === null ? text ?? "nicht bekannt" : alsText(cent));
  const konten = (z: Abschlusszeile): string => [...z.konten.map((k) => k.konto), ...(z.ausGuvCent === 0 ? [] : ["Ergebnis"])].join(", ");
  return ["", titel, ...tabelle(
    ["Posten", "", ...kopf, "Konten"],
    [...zeilen.map((z) => [z.posten, z.text, alsText(z.betragCent), vorjahr(z.vorjahrCent, z.vorjahrText), konten(z)]), ...summen.map(([text, cent, davor]) => ["", text, alsText(cent), vorjahr(davor), ""])],
    [2, 3],
  )];
}

function pruefungen(b: Buecher, alle: boolean): string[] {
  const zeilen = b.pruefungen.filter((p) => alle || p.stand !== "ohne-konto");
  return ["", "Prüfungen:", ...(b.umsatzsteuerHinweis === null ? [] : [b.umsatzsteuerHinweis]), ...zeilen.map((p) => `- ${STAND[p.stand]}: ${p.was}. ${p.text}${p.unterschiedCent === null ? "" : ` Unterschied ${alsText(p.unterschiedCent)}.`}${p.stand === "passt-nicht" && p.konten.length > 0 ? ` Konten: ${p.konten.join(", ")}.` : ""}${p.belege?.length ? ` Beleg: ${p.belege.join(", ")}.` : ""}`)];
}

function uebersicht(b: Buecher): string[] {
  const ergebnis = `${b.zwischenstand ? "Vorläufiges Ergebnis" : b.ergebnisCent < 0 ? "Jahresfehlbetrag" : "Jahresüberschuss"}`;
  const bilanz = [tagAlsText(b.stand), `31.12.${b.jahr - 1}`] as const;
  return [
    ...vergleich(`${b.zwischenstand ? "Stand" : "Bilanz"}: Vermögen`, bilanz, b.aktiva, [["Summe", b.summeCent, b.summeVorjahrCent]]),
    ...vergleich("Kapital und Schulden", bilanz, b.passiva, [["Summe", b.summeCent, b.summeVorjahrCent]]),
    ...vergleich(`Gewinn und Verlust ab 01.01.${b.jahr}`, b.zwischenstand ? [`bis ${tagAlsText(b.stand)}`, `ganzes Jahr ${b.jahr - 1}`] : [String(b.jahr), String(b.jahr - 1)], b.guv, [[ergebnis, b.ergebnisCent, b.ergebnisVorjahrCent]]),
    ...pruefungen(b, false),
    "", "Weiter bis zum Beleg: --konto 1500 für ein Konto, --zeige journal, saldenliste, belege, umsatzsteuer oder pruefung.",
  ];
}

function saldenliste(b: Buecher): string[] {
  const summe = (f: (k: Kontoblatt) => Cent): string => alsText(b.konten.reduce((s, k) => s + f(k), 0));
  return ["", "Soll steht ohne Zeichen, Haben mit Minus.", ...tabelle(["Konto", "Name", "Anfang", "Soll", "Haben", "Ende"], [
    ...b.konten.map((k) => [k.konto, kurz(k.name), betrag(k.anfangCent), betrag(k.sollCent), betrag(k.habenCent), alsText(k.endeCent)]),
    ["", "Summe", summe((k) => k.anfangCent), summe((k) => k.sollCent), summe((k) => k.habenCent), summe((k) => k.endeCent)],
  ], [2, 3, 4, 5])];
}

const journal = (b: Buecher): string[] => ["", "A: Abschlussbuchung", ...tabelle(
  ["Nr", "", "Datum", "Soll", "Haben", "Betrag", "Text", "Quelle", "Beleg"],
  b.journal.map((z) => [String(z.nr), z.abschluss ? "A" : "", tagAlsText(z.datum), z.soll, z.haben, alsText(z.betragCent), kurz(z.text), quelle(z.herkunft), beleg(z.herkunft)]), [0, 5],
)];

const kontoblatt = (b: Buecher, k: Kontoblatt): string[] => ["", `Konto ${k.konto}: ${k.name}`, "Saldo im Soll ohne Zeichen, im Haben mit Minus.", ...tabelle(
  ["Nr", "Datum", "Gegenkonto", "Soll", "Haben", "Saldo", "Text", "Quelle", "Beleg"], [
    ["", `01.01.${b.jahr}`, "", "", "", alsText(k.anfangCent), "Anfang", "", ""],
    ...k.zeilen.map((z) => [String(z.nr), tagAlsText(z.datum), z.gegenkonto, betrag(z.sollCent), betrag(z.habenCent), alsText(z.saldoCent), kurz(z.text), quelle(z.herkunft), beleg(z.herkunft)]),
    ["", tagAlsText(b.stand), "", betrag(k.sollCent), betrag(k.habenCent), alsText(k.endeCent), "Ende", "", ""],
  ], [0, 3, 4, 5],
)];

/** Je Zeitraum der Weg vom Konto zur Meldung, vollständig und mit Belegen */
function umsatzsteuer(b: Buecher): string[] {
  const posten = (p: Umsatzsteuerposten): string => `  - ${alsText(p.betragCent)}: ${p.herkunft ? `${quelle(p.herkunft)} (${kurz(p.herkunft.text)}), Beleg ${beleg(p.herkunft)}. ` : ""}${p.text}`;
  const zeilen = new Set(b.umsatzsteuer.map((z) => z.bezeichnung));
  const rest = b.pruefungen.filter((p) => p.thema === "umsatzsteuer" && !zeilen.has(p.was));
  return [
    "", "Plus heißt: an das Finanzamt zu zahlen. Die Konten sind 1430 und 2410, ohne Zahlungen und Umbuchungen.",
    ...(b.umsatzsteuerHinweis === null ? [] : [b.umsatzsteuerHinweis]),
    ...(b.umsatzsteuer.length === 0 ? ["", "Kein Zeitraum zu vergleichen."] : []),
    ...b.umsatzsteuer.flatMap((z) => {
      const jahr = z.zeitraum.endsWith("-jahr");
      const davon = (was: "berechnetCent" | "gemeldetCent"): string => {
        const [s, v] = [z.getrennt?.steuer[was] ?? null, z.getrennt?.vorsteuer[was] ?? null];
        return s === null || v === null ? "" : ` (Steuer ${alsText(s)}, Vorsteuer ${alsText(v)})`;
      };
      return [
        "", `${z.bezeichnung}: ${STAND[z.stand]}`, `- Laut Konten: ${alsText(z.kontoCent)}`,
        ...(z.erklaert.length === 0 ? [] : ["- Dazu kommt, mit Grund:", ...z.erklaert.map(posten)]),
        `- Nach den Buchungen zu melden: ${z.berechnetCent === null ? z.text : alsText(z.berechnetCent)}${davon("berechnetCent")}`,
        `- ${jahr ? "Vom Finanzamt festgesetzt" : "Gemeldet"}: ${z.gemeldetCent === null ? "steht nicht in der Datei" : alsText(z.gemeldetCent)}${davon("gemeldetCent")}`,
        ...(z.stand === "passt-nicht" ? [`- Ungeklärt: ${alsText(z.ungeklaertCent)}. ${z.text}`] : []),
        ...(z.stand === "nur-summe" || (jahr && z.stand === "offen" && z.berechnetCent !== null) ? [`- ${z.text}`] : []),
        ...(z.moeglich.length === 0 ? [] : ["- Mögliche Ursachen, mit ihrer Wirkung auf die Meldung:", ...z.moeglich.map(posten)]),
      ];
    }),
    ...pruefungen({ ...b, pruefungen: rest, umsatzsteuerHinweis: null }, true),
  ];
}

const belege = (b: Buecher): string[] => ["", ...tabelle(["Quelle", "Datum", "Text", "Beleg", "Nr im Journal"],
  b.belege.filter((z) => z.stand !== "berechnet").map((z) => [quelle(z.herkunft), tagAlsText(z.datum), kurz(z.herkunft.text), beleg(z.herkunft), z.nummern.join(", ")]), []),
  "", `Dazu ${b.belege.filter((z) => z.stand === "berechnet").length} berechnete Buchungen. Ihr Nachweis ist die Rechnung des Programms. Heb diese Ausgabe mit den Büchern auf.`];

export function buecherText(b: Buecher, { zeige = "uebersicht", konto }: Auswahl): string {
  const falsch = b.pruefungen.filter((p) => p.stand === "passt-nicht");
  // Die Hinweise gelten für die Bücher im Ganzen. Unter jedem Konto wären sie im Weg, ganz fehlen dürfen sie nicht.
  const ganz = zeige === "uebersicht" && konto === undefined;
  const teil = konto !== undefined ? kontoblatt(b, blatt(b, konto)) : { uebersicht, saldenliste, journal, belege, umsatzsteuer, pruefung: (x: Buecher) => pruefungen(x, true) }[zeige](b);
  return [
    `${b.zwischenstand ? `Zwischenstand am ${tagAlsText(b.stand)}` : `Bücher ${b.jahr}`}: ${b.firma}`,
    ...(falsch.length === 0 ? [] : ["", `ACHTUNG: ${falsch.length === 1 ? "Eine Prüfung passt" : `${falsch.length} Prüfungen passen`} nicht. Mehr mit --zeige pruefung.`]),
    ...(b.zwischenstand ? ["", "Das ist keine Bilanz im Sinne des Gesetzes, denn die Abschlussbuchungen fehlen.", ...(ganz ? liste("Noch nicht enthalten:", b.fehltNoch) : [])] : []),
    ...teil,
    ...(ganz ? [...liste("Hinweise:", b.hinweise), ...nichtUnterstuetzt(b.nichtUnterstuetzt)]
      : b.hinweise.length + b.fehltNoch.length > 0 ? ["", "Hinweise dazu stehen in der Übersicht: derselbe Befehl ohne --zeige und --konto."] : []),
    ...SCHLUSS,
    "",
  ].join("\n");
}
