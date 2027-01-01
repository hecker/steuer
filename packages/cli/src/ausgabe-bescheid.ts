import { type Bescheidvergleich, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const unterschied = (cent: number): string => `${cent > 0 ? "+" : ""}${alsText(cent)}`;

export function bescheidText(b: Bescheidvergleich): string {
  const { einspruch: e } = b;
  const zahlungen = b.steuern.flatMap((s) => {
    if (s.restCent === null) return [];
    if (s.restCent === 0) return [`${s.bezeichnung}: nichts zu zahlen`];
    return [s.zahlungBis === null ? `${s.bezeichnung}: Erstattung ${alsText(-s.restCent)}` : `${s.bezeichnung}: ${alsText(s.restCent)} zu zahlen bis ${tagAlsText(s.zahlungBis)}`];
  });
  const alle = [
    ...b.steuern.map((s) => ({ text: s.bezeichnung, ...s })),
    ...b.positionen,
  ];
  const gleich = alle.every((x) => x.unterschiedCent === 0);
  return [
    `Bescheid für ${b.jahr} vom ${tagAlsText(b.bescheiddatum)}: ${b.name}`,
    "",
    gleich ? "Das Finanzamt hat festgesetzt, was erklärt war." : "Das Finanzamt weicht von der Erklärung ab.",
    e.vorbei
      ? `Die Einspruchsfrist endete am ${tagAlsText(e.ende)}.`
      : `Einspruch möglich bis ${tagAlsText(e.ende)}, ${e.tageNoch === 0 ? "das ist heute" : `noch ${e.tageNoch} ${e.tageNoch === 1 ? "Tag" : "Tage"}`}. Er muss bis dahin beim Finanzamt sein.`,
    "",
    ...tabelle(["Was", "Erklärt", "Festgesetzt", "Unterschied"], alle.map((x) => [x.text, alsText(x.erklaertCent), alsText(x.festgesetztCent), x.unterschiedCent === 0 ? "-" : unterschied(x.unterschiedCent)]), [1, 2, 3]),
    ...liste("Zahlung:", zahlungen),
    ...liste("So ist die Frist gerechnet:", b.rechenweg),
    ...liste("Hinweise:", [
      ...b.hinweise,
      "Ob sich ein Einspruch lohnt, sagt dieses Programm nicht. Wie und wo er eingelegt wird, steht in der Rechtsbehelfsbelehrung.",
    ]),
    ...nichtUnterstuetzt(b.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
