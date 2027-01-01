import { tagAlsText } from "@steuern/rechenkern";
import { kurz, liste } from "./ausgabe.ts";
import type { Ordnerpruefung, Standvergleich } from "./steuerordner.ts";

const MAX_ZEILEN = 50;
const gekuerzt = (zeilen: readonly string[]): string[] => (zeilen.length > MAX_ZEILEN ? [...zeilen.slice(0, MAX_ZEILEN), `… und ${zeilen.length - MAX_ZEILEN} weitere, alle mit --json`] : [...zeilen]);

function standText(s: Standvergleich): string[] {
  const kopf = `${s.fuer}, abgegeben ${tagAlsText(s.abgegebenAm)} (${s.datei})`;
  if (!s.unversehrt) return ["", `ACHTUNG, ${kopf}: Dieser Stand wurde verändert. Inhalt und Prüfsumme passen nicht zusammen, er wurde nicht verglichen.`];
  const zeilen = [
    ...s.aenderungen.map((a) => `${a.wo}: ${a.vorher === null ? "neu" : kurz(a.vorher)} → ${a.nachher === null ? "gelöscht" : kurz(a.nachher)}`),
    ...s.belegeGeaendert.map((b) => `Beleg „${b}“ hat einen anderen Inhalt`),
    ...s.belegeFehlen.map((b) => `Beleg „${b}“ fehlt oder lässt sich nicht lesen`),
  ];
  return [...(zeilen.length > 0 ? liste(`Geändert seit ${kopf}:`, gekuerzt(zeilen)) : ["", `Unverändert seit ${kopf}.`]), `  Prüfsumme: ${s.pruefsumme}`];
}

export function ordnerText(o: Ordnerpruefung): string {
  const b = o.buchungen;
  const teile = [
    liste("Gleicher Betrag am selben Tag. Ist das wirklich zweimal passiert?", gekuerzt((b?.vielleichtDoppelt ?? []).map((ids) => ids.join(", ")))),
    liste("Rechnungsnummer mehrfach vergeben:", gekuerzt((b?.nummernDoppelt ?? []).map((n) => `${n.nummer}: ${n.ids.join(", ")} (${n.tage.map(tagAlsText).join(", ")})`))),
  ];
  const inBuchungen = teile.some((t) => t.length > 0);
  const inStaenden = o.staende.some((s) => !s.unversehrt || s.aenderungen.length + s.belegeGeaendert.length + s.belegeFehlen.length > 0);
  // Entwarnung nur für das, was wirklich geprüft ist, und nur, wenn beides sauber ist.
  const geprueft = [...(b ? ["Buchungen"] : []), ...(o.staende.length > 0 ? ["Ständen"] : [])].join(" und ");
  return [
    `Steuerordner rund um ${o.datei}${o.anzahlBuchungen === null ? "" : `, ${o.anzahlBuchungen} ${o.anzahlBuchungen === 1 ? "Buchung" : "Buchungen"}`}`,
    ...teile.flat(),
    ...(inBuchungen || inStaenden || geprueft === "" ? [] : ["", `Bei ${geprueft} nichts aufgefallen.`]),
    ...(b && b.ohneNummer.length > 0 ? ["", `Ohne „rechnungsnummer“ und deshalb nicht auf doppelte Nummern geprüft: ${b.ohneNummer.length} ${b.ohneNummer.length === 1 ? "Einnahme" : "Einnahmen"}.`] : []),
    ...o.staende.flatMap(standText),
    ...liste("Hinweise:", o.hinweise),
    "", "Geprüft sind Beträge, Tage, Rechnungsnummern und Prüfsummen, nicht die Belege. Dieses Programm ändert nichts und sendet nichts.", "",
  ].join("\n");
}

export const STAND_HINWEIS = (pruefsumme: string): string[] => [
  `Prüfsumme: ${pruefsumme}`,
  "Bewahr die Prüfsumme auch an einer anderen Stelle auf, z. B. in einer E-Mail an dich selbst. Nur so fällt auf, wenn jemand Datei und Prüfsumme zusammen austauscht.",
  "Eine Datei in einem normalen Ordner gilt allein nicht als unveränderbar (GoBD Rz. 110). Leg sie am besten zusätzlich auf einen Speicher, der alte Fassungen behält.",
  "Heb dazu das Übertragungsprotokoll von ELSTER auf. Es zeigt, was du wirklich gesendet hast.",
];
