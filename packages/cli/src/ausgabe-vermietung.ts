import { type AnlageV, alsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

export function anlageVText(a: AnlageV): string {
  return [
    `Anlage V ${a.jahr}, Vermietung: ${a.objekt}`,
    "",
    `${a.ueberschussCent < 0 ? "Verlust" : "Überschuss"}: ${alsText(Math.abs(a.ueberschussCent))}`,
    "",
    "„offen“ heißt: Die Zeile ist nicht am amtlichen Vordruck geprüft.",
    ...tabelle(["Zeile", "Kz", "Was", "Genau", "Eintragen"], a.positionen.map((p) => [p.zeile === null ? "offen" : String(p.zeile), p.kennzahl ?? "", p.text, alsText(p.betragCent), p.eintragenEuro === null ? "" : `${p.eintragenEuro} €`]), [0, 1, 3, 4]),
    ...liste("Rechenweg:", a.rechenweg),
    ...liste("Miete im Vergleich zur ortsüblichen Miete:", a.mieten.map((m) => `${m.name}: ${m.prozent} %`)),
    ...liste("Hinweise:", a.hinweise),
    ...nichtUnterstuetzt(a.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
