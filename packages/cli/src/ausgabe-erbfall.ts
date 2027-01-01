import { type Aufgabe, type Erbfallergebnis, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const wann = (a: Aufgabe): string =>
  a.dringlichkeit === "klaeren" ? `Zu klären${a.frist ? `, im Zweifel bis ${tagAlsText(a.frist)}` : ""}`
  : a.frist ? `${a.dringlichkeit === "vorbei" ? "War bis" : "Bis"} ${tagAlsText(a.frist)}` : a.dringlichkeit === "sofort" ? "Möglichst bald" : "Ohne festen Termin";

export function erbfallText(e: Erbfallergebnis): string {
  return [
    `Nach dem Tod von ${e.verstorben} am ${tagAlsText(e.todestag)}`,
    `Für ${e.erbe}, Stand ${tagAlsText(e.heute)}`,
    "", "Es muss nicht alles heute sein. Das Wichtigste steht oben.",
    ...e.aufgaben.flatMap((a) => [
      "", `${wann(a)}: ${a.was}`,
      ...(a.rechenweg ? [`  Gerechnet: ${a.rechenweg}`] : []),
      ...a.tun.map((t) => `  - ${t}`),
      `  Grundlage: ${a.grundlage}`,
    ]),
    ...(e.nacherklaerung.length > 0 ? [
      "", "Fehlende Einnahmen: Rechne mindestens bis zu diesem Jahr damit, dass das Finanzamt Steuer nachfordert. Es kann auch länger dauern.",
      ...tabelle(["Jahr", "ein Versehen", "leichtfertig", "hinterzogen"], e.nacherklaerung.map((j) => [String(j.jahr), `Ende ${j.ende.normal}`, `Ende ${j.ende.leichtfertig}`, `Ende ${j.ende.hinterzogen}`]), []),
    ] : []),
    ...liste("Schon erledigt:", e.erledigt),
    ...liste("Gut zu wissen:", e.hinweise),
    "", "Testament, Pflichtteil und Erbvertrag gehören zu Notariat oder Anwalt. Dazu sagt dieses Programm nichts.",
    "Die Links zu allen Quellen zeigt --json.",
    ...nichtUnterstuetzt(e.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
