import { type Anteilszahlungsergebnis, type Ausgleichsergebnis, type Objektergebnis, alsText, tagAlsText } from "@steuern/rechenkern";
import { rechnung } from "./ausgabe-holding.ts";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

function immobilie(o: Objektergebnis, zahlt: string): string[] {
  const v = o.verkauf;
  if (v === null) return [];
  const kopf = ["", `${o.objekt}: gilt als Verkauf durch ${zahlt} am ${tagAlsText(v.vertragAm)}`];
  const spaeter = `Die zehn Jahre seit dem Kauf enden am ${tagAlsText(o.frist.endet)}.`;
  if (v.stand === "frist-vorbei") return [...kopf, `Kein steuerpflichtiger Gewinn. ${spaeter}`];
  if (v.stand === "selbst-bewohnt") return [...kopf, "Kein steuerpflichtiger Gewinn, weil selbst bewohnt."];
  return [...kopf, spaeter, ...rechnung(v.stand === "teilweise" ? "Gewinn oder Verlust, nur der Teil, der nicht selbst bewohnt ist" : "Gewinn oder Verlust", [
    ["angerechneter Betrag", v.preisCent], ["Kauf, Nebenkosten und Bau", -v.anschaffungskostenCent], ["Abschreibung, schon abgezogen", v.abschreibungCent], ["Kosten der Übertragung", -v.werbungskostenCent],
  ], [[v.gewinnCent < 0 ? "Verlust (§ 23 EStG)" : "Gewinn (§ 23 EStG)", v.gewinnCent]])];
}

function anteile(a: Anteilszahlungsergebnis, zahlt: string): string[] {
  return ["", `Anteile an der ${a.gesellschaft}: gelten als Verkauf durch ${zahlt}`, ...rechnung("Gewinn oder Verlust", [
    ["angerechneter Betrag", a.preisCent], ["Anschaffungskosten", -a.anschaffungskostenCent], ["Kosten der Übertragung", -a.kostenCent],
  ], [[`${a.gewinnCent < 0 ? "Verlust" : "Gewinn"} (${a.nach} EStG)`, a.gewinnCent], ...(a.steuerpflichtigCent === null ? [] : [["davon steuerpflichtig, vor dem Freibetrag", a.steuerpflichtigCent] as [string, number]])])];
}

function anspruch(e: Ausgleichsergebnis): string[] {
  if (e.zahlt === null) return ["Nach dem Gesetz muss niemand einen Ausgleich zahlen."];
  return [
    `Gesetzlicher Anspruch: ${e.zahlt} schuldet ${e.bekommt} ${alsText(e.forderungCent)}.`,
    "Dieser Betrag ist keine Schenkung, wenn die Zugewinngemeinschaft wirklich endet und die Angaben stimmen (§ 5 Abs. 2 ErbStG).",
  ];
}

function vertrag(e: Ausgleichsergebnis): string[] {
  if (e.vereinbartCent === null) return [];
  const anders = e.ueberAnspruchCent > 0 ? `${alsText(e.ueberAnspruchCent)} liegen über dem Anspruch und können eine Schenkung an ${e.bekommt} sein.`
    : e.verzichtCent > 0 ? `${alsText(e.verzichtCent)} liegen unter dem Anspruch. Der Verzicht kann eine Schenkung an ${e.zahlt} sein.`
    : "Das ist genau der gesetzliche Anspruch.";
  return ["", `Vereinbart: ${alsText(e.vereinbartCent)}. ${anders}`];
}

function geschenke({ geschenke: g }: Ausgleichsergebnis): string[] {
  if (g === null) return [];
  return ["", `Geschenke von ${g.von} an ${g.an}: ${alsText(g.summeCent)} sind angerechnet.`,
    g.aenderungBis === null ? "Für sie wurde keine Schenkungsteuer gezahlt." : `Die damals gezahlte Schenkungsteuer von ${alsText(g.steuerCent)} erlischt rückwirkend (§ 29 Abs. 1 Nr. 3 ErbStG). Änderung beantragen spätestens bis ${tagAlsText(g.aenderungBis)}, besser gleich.`];
}

export function zugewinnText(e: Ausgleichsergebnis): string {
  const zahlt = e.zahlt ?? "";
  return [
    `Zugewinnausgleich zu Lebzeiten: ${e.namen.join(" und ")}`,
    `Ende der Zugewinngemeinschaft: ${tagAlsText(e.ende.beendetAm)}${e.geplant ? " (geplant)" : ""}, durch ${e.ende.durch === "scheidung" ? `Scheidung. Für das Vermögen zählt der ${tagAlsText(e.ende.stichtag)}` : `Ehevertrag, danach ${e.ende.danach === "guetertrennung" ? "Gütertrennung" : "wieder Zugewinngemeinschaft"}`}.`,
    "", ...anspruch(e),
    "", ...tabelle(["Rechnung", "Euro"], e.schritte.map((s) => [s.text, alsText(s.betragCent)]), [1]),
    ...vertrag(e), ...geschenke(e),
    ...(e.bezahltCent === 0 ? [] : ["", `Mit den eingetragenen Zahlungen erledigt: ${alsText(e.bezahltCent)}. Noch offen: ${alsText(e.offenCent)}.`]),
    ...e.immobilien.flatMap((o) => immobilie(o, zahlt)), ...e.anteile.flatMap((a) => anteile(a, zahlt)),
    ...liste("Offen:", e.offeneRechtsfragen),
    ...liste("Hinweise:", e.hinweise),
    ...liste("Quellen:", e.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(e.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
