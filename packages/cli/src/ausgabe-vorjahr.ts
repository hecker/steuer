import { ANLAGEN, type Pruefung, type Vergleichszeile, type Vorjahresuebernahme, type Vorjahresvergleich, alsText } from "@steuern/rechenkern";
import { SCHLUSS, kurz, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const stelle = (q: { datei: string; seite: number }): string => `${q.datei}, Seite ${q.seite}`;
const quellen = (alle: readonly { titel: string; url: string }[]): string[] => liste("Quellen:", alle.map((q) => `${q.titel}: ${q.url}`));

function pruefungen(alle: readonly Pruefung[]): string[] {
  return alle.length === 0 ? [] : ["", "Geprüft, alles geht auf", ...tabelle(["Prüfung", "Betrag"], alle.map((p) => [p.was, p.linksCent === p.rechtsCent ? alsText(p.linksCent) : `${alsText(p.linksCent)} / ${alsText(p.rechtsCent)}`]), [1])];
}

export function uebernahmeText(u: Vorjahresuebernahme): string {
  return [
    `Abschluss ${u.vonJahr} übernommen für ${u.nachJahr}: ${u.firma}`, "",
    `Bilanz, Konten und Jahresergebnis passen zusammen: ${u.pruefungen.length} Prüfungen, alle ohne Unterschied.`,
    ...liste("Noch offen:", u.offen),
    "", ...tabelle(["Neu", "Name", "Betrag", "Altes Konto", "davon", "Fundstelle"], u.konten.flatMap((k) => k.herkunft.map((h, i) => [
      i === 0 ? k.ziel : "", i === 0 ? kurz(k.name) : "", i === 0 ? alsText(k.betragCent) : "", kurz(`${h.konto} ${h.name}`), alsText(h.betragCent), stelle(h.quelle),
    ])), [2, 4]),
    "", ...tabelle(["Weitere Angabe", "Wert", "Fundstelle"], u.werte.map((w) => [w.name, w.wert, w.grund === null ? w.quellen.map(stelle).join("; ") : `ohne Fundstelle: ${w.grund}`]), [1]),
    "", `Abschnitt „vorjahr“ für ${u.nachJahr}:`, "", JSON.stringify(u.vorjahr, null, 2),
    ...liste("Hinweise:", u.hinweise),
    "", `Grundlage: ${u.quellen.map((q) => q.titel).join(", ")}. Links und einzelne Prüfungen zeigt „--json“.`, ...nichtUnterstuetzt(u.nichtUnterstuetzt), ...SCHLUSS, "",
  ].join("\n");
}

/** Anlage EÜR und AVEÜR haben dieselben Zeilennummern. */
const nummer = (z: Vergleichszeile, zeile: number | null): string => `${z.formular === "Anlage AVEÜR" ? "AVEÜR " : ""}${zeile ?? "offen"}`;
const zeigen = (z: Vergleichszeile, wert: number): string => (z.einheit === "Cent" ? alsText(wert) : String(wert));

export function vergleichText(v: Vorjahresvergleich): string {
  return [
    `${ANLAGEN[v.anlage].name} ${v.vonJahr} und ${v.nachJahr} im Vergleich: ${v.name}`,
    ...(v.auffaellig.length > 0 ? liste(`Auffällig, ${v.auffaellig.length} von ${v.zeilen.length} Zeilen:`, v.auffaellig) : ["", "Keine Zeile fällt auf."]),
    "", v.grenze,
    ...liste("Bitte klären:", v.klaeren),
    "", ...tabelle([`Zeile ${v.vonJahr}`, `Zeile ${v.nachJahr}`, "Bezeichnung", String(v.vonJahr), String(v.nachJahr), "Unterschied", "", `Fundstelle ${v.vonJahr}`], v.zeilen.map((z) => [
      z.alt ? nummer(z, z.alt.zeile) : "", z.neu ? nummer(z, z.neu.zeile) : "", kurz(z.text), z.alt ? zeigen(z, z.alt.wert) : "leer", z.neu ? zeigen(z, z.neu.wert) : "leer", zeigen(z, z.unterschied), z.auffaellig ? "!" : "", z.alt ? stelle(z.alt.quelle) : "",
    ]), [0, 1, 3, 4, 5]),
    ...pruefungen(v.pruefungen),
    ...liste("Hinweise:", v.hinweise),
    ...liste("Offene Rechtsfragen:", v.offeneRechtsfragen),
    ...quellen(v.quellen), ...nichtUnterstuetzt(v.nichtUnterstuetzt), ...SCHLUSS, "",
  ].join("\n");
}
