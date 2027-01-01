import { type Aufgabe, type Erbfallergebnis, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const wann = (a: Aufgabe): string =>
  a.frist ? `${a.dringlichkeit === "vorbei" ? "War bis" : "Bis"} ${tagAlsText(a.frist)}` : a.dringlichkeit === "sofort" ? "Möglichst bald" : "Zu klären";

export function erbfallText(e: Erbfallergebnis): string {
  return [
    `Nach dem Tod von ${e.verstorben} am ${tagAlsText(e.todestag)}`,
    `Für ${e.erbe}, Stand ${tagAlsText(e.heute)}`,
    "", "Es muss nicht alles heute sein. Das Dringendste steht oben.",
    ...e.aufgaben.flatMap((a) => [
      "", `${wann(a)}: ${a.was}`,
      ...(a.rechenweg ? [`  Gerechnet: ${a.rechenweg}`] : []),
      ...a.tun.map((t) => `  - ${t}`),
      `  Grundlage: ${a.grundlage}`,
    ]),
    ...(e.nacherklaerung.length > 0 ? [
      "", "Fehlende Einnahmen: So lange kann das Finanzamt frühestens noch Steuer festsetzen. Die Frist kann auch länger laufen.",
      ...tabelle(["Jahr", "ein Versehen", "leichtfertig", "hinterzogen"], e.nacherklaerung.map((j) => [String(j.jahr), `Ende ${j.ende.normal}`, `Ende ${j.ende.leichtfertig}`, `Ende ${j.ende.hinterzogen}`]), []),
    ] : []),
    ...liste("Gut zu wissen:", e.hinweise),
    "", "Testament, Pflichtteil und Erbvertrag gehören zu Notariat oder Anwalt. Dazu sagt dieses Programm nichts.",
    ...liste("Quellen:", e.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(e.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
