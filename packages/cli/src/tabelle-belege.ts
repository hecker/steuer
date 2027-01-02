import { type Mappe, type Umstaende, type Zelle, tagAlsText } from "@steuern/rechenkern";
import type { Belegverbindung } from "./belege.ts";

const STAND = { bestaetigt: "bestätigt", vorschlag: "Vorschlag, nicht bestätigt", "betrag-weicht-ab": "Betrag weicht ab", erklaert: "erklärt", offen: "offen", "anderes-jahr": "anderes Jahr" } as const;

/** Die Belegliste: was zusammengehört und was fehlt */
export function belegeMappe(v: Belegverbindung, u: Umstaende): Mappe {
  const titel = `Belege zu ${v.datei}`;
  const umsaetze = new Map((v.umsaetze ?? []).map((x) => [x.id, x]));
  const fehlt = new Set(v.buchungenOhneBeleg);
  const konto = (ids: readonly string[]): string => ids.map((id) => { const x = umsaetze.get(id); return x ? `${tagAlsText(x.tag)} [${id}]` : id; }).join("; ");
  const probleme: Zelle[][] = [
    ...v.ablageVeraendert.map((d) => ["Nach dem Aufnehmen verändert", null, d, null]),
    ...v.ablageFehlt.map((d) => ["Steht in der Belegliste, fehlt in der Ablage", null, d, null]),
    ...v.nichtGefunden.map((n) => ["In der Buchung genannt, nicht gefunden", n.buchung, n.beleg, n.vielleicht.length === 0 ? null : `Vielleicht: ${n.vielleicht.join(", ")}`]),
    ...v.mehrdeutig.map((n) => ["Name passt auf mehrere Dateien", n.buchung, n.beleg, n.pfade.join(", ")]),
    ...v.mehrfach.map((n) => ["Beleg steht in mehreren Buchungen", n.buchungen.join(", "), n.beleg, null]),
  ];
  return {
    titel, programm: u.programm,
    vorlaeufig: [
      ...(u.schaetzungen.length > 0 ? ["Angaben sind geschätzt."] : []),
      ...(u.offen.length > 0 ? ["Es gibt offene Punkte."] : []),
      ...(v.allesGelesen ? [] : ["Ein Teil des Ordners wurde nicht gelesen. Es kann mehr fehlen, als hier steht."]),
    ],
    tabellen: [
      {
        name: "Buchungen", titel: `${titel}: Buchungen`, kopf: ["Buchung", "Text", "Beleg laut Buchung", "Gefundener Beleg", "Umsätze auf dem Konto", "Stand"],
        zeilen: v.buchungen.map((b) => [b.id, b.text, b.beleg, b.belege.join("; "), v.umsaetze === null ? "ohne Auszug" : konto(b.umsaetze), fehlt.has(b.id) ? "Beleg fehlt" : b.belege.length > 0 ? "Beleg da" : "braucht meist keinen"]),
      },
      {
        name: "Belege", titel: `${titel}: Belege`, kopf: ["Beleg", "Dateien", "Buchungen", "Umsätze auf dem Konto", "Stand"],
        zeilen: v.belege.map((b) => [b.kennung, b.pfade.join("; "), b.buchungen.join(", "), konto(b.umsaetze), v.belegeOhneBuchung.includes(b.kennung) ? "ohne Buchung" : b.buchungen.length > 0 ? "gebucht" : "in einer anderen Datei genannt"]),
      },
      {
        name: "Umsätze", titel: `${titel}: Umsätze auf dem Konto`, kopf: ["Kennung", "Tag", "Betrag", "Name", "Zweck", "Stand", "Buchungen", "Belege"],
        zeilen: (v.umsaetze ?? []).map((x) => [x.id, { tag: x.tag }, { cent: x.betragCent }, x.name, x.zweck, STAND[x.stand], x.buchungen.join(", "), x.belege.join("; ")]),
      },
      { name: "Zu klären", titel: `${titel}: zu klären`, kopf: ["Was", "Buchung", "Beleg", "Mehr"], zeilen: probleme },
      { name: "Hinweise", titel: `${titel}: Hinweise`, kopf: ["Art", "Text"], zeilen: [...u.schaetzungen.map((t) => ["Geschätzt", t]), ...u.offen.map((t) => ["Offen", t]), ...v.hinweise.map((t) => ["Hinweis", t]), ...v.nichtUnterstuetzt.map((t) => ["Nicht unterstützt", t])] },
    ].filter((t) => t.zeilen.length > 0),
  };
}
