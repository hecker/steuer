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
  const genannt = (g: { buchung: string | null; beleg: string }): string => (g.buchung === null ? g.beleg : `${g.buchung}: ${g.beleg}`);
  const b = o.buchungen;
  const teile = [
    liste("Buchungen ohne Beleg:", gekuerzt(o.ohneBeleg)),
    liste("Beleg genannt, aber nicht im Ordner gefunden:", gekuerzt(o.nichtGefunden.map(genannt))),
    liste("Beleg ist nur ein Text, keine Datei:", gekuerzt(o.nurText.map(genannt))),
    liste("Ein Beleg steht in mehreren Buchungen. Stimmt das, z. B. bei zwei Steuersätzen?", gekuerzt(o.mehrfachGenutzt.map((m) => `${m.beleg}: ${m.buchungen.join(", ")}`))),
    liste("Gleicher Inhalt unter verschiedenen Namen. Wurde etwas doppelt gebucht?", gekuerzt(o.gleicherInhalt.map((p) => p.join(" = ")))),
    liste("Belege im Ordner, die in keiner Buchung stehen:", gekuerzt(o.nichtZugeordnet)),
    liste("Gleicher Betrag am selben Tag. Ist das wirklich zweimal passiert?", gekuerzt((b?.vielleichtDoppelt ?? []).map((ids) => ids.join(", ")))),
    liste("Rechnungsnummer mehrfach vergeben:", gekuerzt((b?.nummernDoppelt ?? []).map((n) => `${n.nummer}: ${n.ids.join(", ")} (${n.tage.map(tagAlsText).join(", ")})`))),
  ];
  const offen = teile.some((t) => t.length > 0);
  return [
    `Steuerordner rund um ${o.datei}${o.anzahlBuchungen === null ? "" : `, ${o.anzahlBuchungen} Buchungen`}`,
    ...(offen ? teile.flat() : ["", "Nichts aufgefallen."]),
    ...(b && b.ohneNummer.length > 0 ? ["", `Ohne „rechnungsnummer“ und deshalb nicht auf doppelte Nummern geprüft: ${b.ohneNummer.length} Einnahmen.`] : []),
    ...o.staende.flatMap(standText),
    ...liste("Hinweise:", o.hinweise),
    "", "Geprüft sind Namen, Beträge, Tage und Prüfsummen, nicht der Inhalt der Belege. Dieses Programm ändert nichts und sendet nichts.", "",
  ].join("\n");
}

export const STAND_HINWEIS = (pruefsumme: string): string[] => [
  `Prüfsumme: ${pruefsumme}`,
  "Bewahr die Prüfsumme auch an einer anderen Stelle auf, z. B. in einer E-Mail an dich selbst. Nur so fällt auf, wenn jemand Datei und Prüfsumme zusammen austauscht.",
  "Eine Datei in einem normalen Ordner gilt allein nicht als unveränderbar (GoBD Rz. 110). Leg sie am besten zusätzlich auf einen Speicher, der alte Fassungen behält.",
  "Heb dazu das Übertragungsprotokoll von ELSTER auf. Es zeigt, was du wirklich gesendet hast.",
];
