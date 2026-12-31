import { type Buchungsvorschlag, type Formatpruefung, type Frage, KATEGORIE_TEXTE, type Partei, RECHNUNGSARTEN, type Rechnungspruefung, type Steuerschluessel, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, kurz, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

/** Mehr Zeilen helfen niemandem. Bei --json steht alles. */
const MAX_POSITIONEN = 50;

const betrag = (cent: number | null): string => (cent === null ? "fehlt" : alsText(cent));
const steuer = (s: Steuerschluessel): string => (s.kategorie === "S" ? (s.satz === null ? "Satz fehlt" : `${s.satz} %`) : KATEGORIE_TEXTE[s.kategorie ?? ""] ?? "unbekannt");
const firma = (p: Partei): string => [p.name ?? "Name fehlt", [p.strasse, [p.plz, p.ort].filter(Boolean).join(" "), p.land].filter(Boolean).join(", ")].filter(Boolean).join(", ");

function vorschlag(v: Buchungsvorschlag, i: number): string[] {
  const b = v.buchung;
  const betraege = `netto ${b.netto} €${b.steuer === undefined ? "" : `, Steuer ${b.steuer} €`}`;
  return [
    `${i + 1}. ${betraege}${b.steuerfall ? `, Steuerfall ${b.steuerfall}` : ""}${b.vorsteuerabzug === false ? ", ohne Vorsteuerabzug" : ""}${b.korrektur ? ', Gutschrift ("korrektur": true)' : ""}${b.negativerTeil ? ', Teil derselben Rechnung ("negativerTeil": true)' : ""}`,
    ...(v.moeglicheSteuerfaelle.length > 1 ? [`   Möglich: ${v.moeglicheSteuerfaelle.join(", ")}`] : []),
    `   Von dir zu bestätigen: ${v.nochOffen.join(", ")}`,
  ];
}

const fragen = (f: readonly Frage[]): string[] => [
  ...liste("Offene Fragen. Bis zur Antwort gibt es keinen Vorschlag für eine Buchung:", f.filter((x) => x.sperrt === "buchung").map((x) => x.text)),
  ...liste("Offene Fragen. Bis zur Antwort gibt es keine Vorsteuer:", f.filter((x) => x.sperrt === "vorsteuer").map((x) => x.text)),
  ...liste("Bitte noch klären:", f.filter((x) => x.sperrt === null).map((x) => x.text)),
];

export function rechnungText(p: Rechnungspruefung): string {
  const r = p.rechnung;
  const zeit = r.leistung;
  const leistung = !zeit ? "fehlt" : zeit.von === zeit.bis && zeit.bis ? tagAlsText(zeit.bis) : `${zeit.von ? tagAlsText(zeit.von) : "?"} bis ${zeit.bis ? tagAlsText(zeit.bis) : "?"}`;
  const s = r.summen;
  const waehrung = r.waehrung === "EUR" ? [] : [["Währung", r.waehrung ?? "fehlt", "Beträge unten sind keine Euro"]];
  return [
    `E-Rechnung ${r.nummer ?? "ohne Nummer"} (${r.syntax})`,
    p.fremdeTexte,
    "",
    ...tabelle(["Angabe", "In den Daten", ""], [
      ["Art", `${r.artSchluessel ?? "fehlt"}`, RECHNUNGSARTEN[r.artSchluessel ?? ""] ?? "unbekannt"],
      ["Rechnungsdatum", r.rechnungsdatum ? tagAlsText(r.rechnungsdatum) : "fehlt", ""],
      ["Leistung", leistung, ""],
      ...waehrung,
    ], []).slice(1),
    `Verkäufer: ${firma(r.verkaeufer)}`,
    `Käufer: ${firma(r.kaeufer)}`,
    "",
    ...tabelle(["Position", "Menge", "Netto", "Steuer"], r.positionen.slice(0, MAX_POSITIONEN).map((x) => [kurz(x.bezeichnung ?? "ohne Bezeichnung"), x.menge ?? (x.einzeln ? "fehlt" : ""), x.einzeln || x.nettoCent !== null ? betrag(x.nettoCent) : "", x.einzeln ? steuer(x) : ""]), [1, 2]),
    ...(r.positionen.length > MAX_POSITIONEN ? [`… und ${r.positionen.length - MAX_POSITIONEN} weitere. Alle stehen in der Ausgabe mit --json.`] : []),
    ...r.zuabschlaege.map((z) => `${z.art === "nachlass" ? "Nachlass" : "Zuschlag"}: ${kurz(z.grund ?? "ohne Grund")}, ${alsText(z.betragCent)}, ${steuer(z)}`),
    "",
    ...tabelle(["Steuer", "Netto", "Steuerbetrag"], r.steuerzeilen.map((z) => [steuer(z), betrag(z.nettoCent), betrag(z.steuerCent)]), [1, 2]),
    "",
    `Netto ${betrag(s.nettoCent)}, Steuer ${betrag(s.steuerCent)}, brutto ${betrag(s.bruttoCent)}, zu zahlen ${betrag(s.zuZahlenCent)}`,
    ...(r.zahlungsbedingungen ? [`Zahlung laut Rechnung: „${kurz(r.zahlungsbedingungen)}“`] : []),
    "",
    ...(p.rechenfehler.length === 0 ? ["Rechenfehler: keine gefunden"] : liste("Rechenfehler:", p.rechenfehler.map((f) => `${f.text}${f.unterschiedCent === null ? "" : ` Unterschied: ${alsText(f.unterschiedCent)}.`} (${f.feld})`)).slice(1)),
    "",
    p.massstab.text,
    ...(p.massstab.art === "ausland" || p.massstab.art === "keiner" ? [] : p.fehlendeAngaben.length === 0 ? ["Fehlende Pflichtangaben: keine gefunden"] : liste("Fehlende Pflichtangaben:", p.fehlendeAngaben.map((f) => `${f.angabe} (${f.feld}, ${f.fundstelle})`)).slice(1)),
    ...fragen(p.fragen),
    "",
    ...(p.buchungsvorschlaege.length === 0 ? ["Vorschlag für die Buchungsdatei: noch keiner"] : ["Vorschlag für die Buchungsdatei:", ...p.buchungsvorschlaege.flatMap(vorschlag)]),
    `Vorsteuer in diesem Vorschlag: ${alsText(p.vorsteuerVorschlagCent)}`,
    ...liste("Hinweise:", p.hinweise),
    ...nichtUnterstuetzt(p.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}

export function rechnungsformatText(f: Formatpruefung): string {
  return [
    `PDF ohne Rechnungsdaten: Rechnung vom ${tagAlsText(f.rechnungsdatum)}, Leistung bis ${tagAlsText(f.leistungsdatum)}`,
    "",
    f.ergebnis,
    ...fragen(f.fragen),
    ...liste("Hinweise:", f.hinweise),
    ...SCHLUSS,
    "",
  ].join("\n");
}
