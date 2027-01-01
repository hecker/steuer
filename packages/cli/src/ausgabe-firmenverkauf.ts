import { type Firmenverkauf, type Holdingverkauf, type Privatverkauf, type Sperrfristpruefung, alsText, tagAlsText } from "@steuern/rechenkern";
import { rechnung } from "./ausgabe-holding.ts";
import { SCHLUSS, liste, nichtUnterstuetzt } from "./ausgabe.ts";

const privat = (p: Privatverkauf): string[] => rechnung("Deine Steuer", [], [
  ["Davon steuerpflichtig (60 %)", p.steuerpflichtigerTeilCent],
  ...(p.freibetragCent > 0 ? [["Freibetrag", -p.freibetragCent] as [string, number]] : []),
  ["Kommt zu deinem Einkommen dazu", p.einkuenfteCent],
  [`Einkommensteuer darauf, ${p.zusammen ? "gemeinsam" : "einzeln"} versteuert`, p.einkommensteuerCent],
  ["Solidaritätszuschlag darauf", p.solidaritaetszuschlagCent],
]);

const holding = (h: Holdingverkauf): string[] => [
  ...rechnung(`Steuer der Holding (${h.name})`, [], [
    ["Davon steuerpflichtig (5 % des Gewinns)", h.nichtAbziehbarCent],
    ["Körperschaftsteuer darauf", h.koerperschaftsteuerCent],
    ["Solidaritätszuschlag darauf", h.solidaritaetszuschlagCent],
    [`Gewerbesteuer darauf, Hebesatz ${h.hebesatz} %`, h.gewerbesteuerCent],
  ]),
  ...(h.verbrauchterVerlustKoerperschaftsteuerCent > 0 || h.verbrauchterVerlustGewerbesteuerCent > 0
    ? [`Dabei verbrauchte Verluste: ${alsText(h.verbrauchterVerlustKoerperschaftsteuerCent)} bei der Körperschaftsteuer, ${alsText(h.verbrauchterVerlustGewerbesteuerCent)} bei der Gewerbesteuer`] : []),
  ...(h.ausschuettung ? rechnung("Nur als Beispiel: Die Holding zahlt dir den ganzen Gewinn aus", [], [
    ["Gewinn nach Steuern der Holding", h.ausschuettung.betragCent],
    ["Kapitalertragsteuer (25 %)", -h.ausschuettung.kapitalertragsteuerCent],
    ["Solidaritätszuschlag", -h.ausschuettung.solidaritaetszuschlagCent],
    ["Kommt bei dir an", h.ausschuettung.auszahlungCent],
  ]) : []),
];

const sperre = (s: Sperrfristpruefung): string[] => [
  "",
  ...(s.verletzt ? [
    `ACHTUNG: Der Verkauf verletzt die Sperrfrist. ${s.gruender} zahlt rückwirkend für ${s.jahr} Steuern, zusätzlich zur Steuer der Holding.`,
    `Eingebracht am ${tagAlsText(s.eingebrachtAm)}, Sperrfrist bis ${tagAlsText(s.ende)}. Sicher frei ist ein Verkauf ab ${tagAlsText(s.sicherFreiAb)}.`,
    ...rechnung("Steuer des Gründers", [], [
      [`Einbringungsgewinn II, ${s.abgelaufeneJahre} volle Jahre sind vorbei`, s.einbringungsgewinnCent],
      ["Davon steuerpflichtig (60 %)", s.steuerpflichtigCent],
      ["Beispiel: Steuer darauf bei 45 % und Soli", s.beispielsteuerCent],
    ]),
    "Das Beispiel ist nicht die echte Steuer. Sie hängt vom Einkommen des Gründers in jenem Jahr ab. Zinsen und Kirchensteuer können dazukommen.",
  ] : [`Sperrfrist: seit dem ${tagAlsText(s.ende)} vorbei. Der Verkauf löst keine Steuer beim Gründer aus.`]),
  ...s.hinweise.map((h) => `- ${h}`),
];

export function firmenverkaufText(v: Firmenverkauf): string {
  const alles = v.nennbetragCent === v.stammkapitalCent;
  return [
    `Firmenverkauf ${v.jahr}: ${v.gesellschaft}, ${alles ? "alle Anteile" : `${alsText(v.nennbetragCent)} von ${alsText(v.stammkapitalCent)} Stammkapital`}`,
    `${v.geplant ? "Geplant, Übergang" : "Übergang"} am ${tagAlsText(v.uebergang)}, verkauft ${v.holding ? "die Holding" : "eine Privatperson"}`,
    "",
    `${v.holding ? "Bleibt in der Holding" : "Bleibt dir"}: ${alsText(v.bleibtCent)}${v.sperrfrist?.verletzt ? ", ohne die Steuer des Gründers unten" : ""}`,
    `Steuer auf den Verkauf: ${alsText(v.steuerCent)}`,
    ...rechnung(v.gewinnCent < 0 ? "Verlust aus dem Verkauf" : "Gewinn aus dem Verkauf", [], [
      ["Kaufpreis", v.kaufpreisCent],
      ["Kosten des Verkaufs", 0 - v.verkaufskostenCent],
      [v.holding ? "Buchwert der Anteile" : "Anschaffungskosten der Anteile", 0 - v.anschaffungskostenCent],
      [v.gewinnCent < 0 ? "Verlust" : "Gewinn", v.gewinnCent],
    ]),
    ...(v.privat ? privat(v.privat) : []),
    ...(v.holding ? holding(v.holding) : []),
    ...(v.sperrfrist ? sperre(v.sperrfrist) : []),
    "",
    `Steuererklärung für ${v.jahr}: bis ${tagAlsText(v.frist)} (ohne Steuerberatung)`,
    ...liste("Hinweise:", v.hinweise),
    ...liste("Quellen:", v.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(v.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
