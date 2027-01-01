import { type Erbfallergebnis, type Erbfallschritt, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt } from "./ausgabe.ts";

function wann(s: Erbfallschritt): string {
  if (s.frist !== null) return `${s.vorbei ? "War fällig am" : "Bis"} ${tagAlsText(s.frist)}`;
  return s.wann === "sofort" ? "So bald wie möglich" : s.wann === "wartet" ? "Die Frist läuft noch nicht" : "Ohne festen Termin";
}

const schritt = (s: Erbfallschritt, i: number): string[] => [
  "", `${i + 1}. ${s.titel}`, `   ${wann(s)}`,
  ...(s.vorbei && s.id !== "ausschlagen" ? ["   Der Tag ist vorbei. Ist es noch nicht erledigt, hol es jetzt nach."] : []),
  `   ${s.tun}`, ...(s.fristText === null ? [] : [`   Gerechnet: ${s.fristText}`]), `   Grundlage: ${s.grundlage.join(", ")}`, `   Kennung: ${s.id}`,
];

export function erbfallText(e: Erbfallergebnis): string {
  return [
    `Nach dem Tod von ${e.verstorben} am ${tagAlsText(e.todestag)}`, `Liste für ${e.erbe}, Stand ${tagAlsText(e.heute)}`, "",
    ...(e.warnung === null ? [] : [`WICHTIG: ${e.warnung}`, ""]),
    e.lage,
    ...(e.schritte.length > 0 ? ["Du musst nicht alles auf einmal machen. Das Dringendste steht oben.", ...e.schritte.flatMap(schritt)] : []),
    ...liste("Erledigt:", e.erledigt.map((s) => s.titel)),
    ...liste("Hinweise:", e.hinweise),
    "", "Testament, Erbvertrag und Pflichtteil gehören zu einem Notariat oder Anwalt. Dazu sagt dieses Programm nichts.",
    ...liste("Offene Rechtsfragen:", e.offeneRechtsfragen),
    ...liste("Quellen:", e.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(e.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
