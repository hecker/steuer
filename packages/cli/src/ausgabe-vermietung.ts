import { type AnlageV, type AnlagenV, alsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const ergebnis = (cent: number): string => `${cent < 0 ? "Verlust" : "Überschuss"}: ${alsText(Math.abs(cent))}`;
const frei = (a: Pick<AnlageV, "ausland">): boolean => a.ausland !== null && a.ausland.folge !== "steuerpflichtig";
/** Untervermietung einer gemieteten Wohnung ist nur eine Zahl in einem anderen Formular. */
const untervermietung = (a: Pick<AnlageV, "zimmer">) => a.zimmer?.untervermietung ?? null;
const OFFEN = "„offen“ heißt: Die Zeile ist nicht am amtlichen Vordruck geprüft.";

function koerper(a: Omit<AnlageV, "art" | "jahr" | "nichtUnterstuetzt">, anteile: AnlagenV["objekte"][number]["anteile"]): string[] {
  const zeilen: { zeile: number | null; kennzahl: string | null; text: string; betragCent: number | null; eintragenEuro: number | null }[] = [...a.positionen, ...anteile.map((t) => ({ zeile: t.zeile, kennzahl: t.kennzahl, text: `Anteil ${t.name} (${t.anteil})`, betragCent: null, eintragenEuro: t.eintragenEuro }))];
  const u = untervermietung(a);
  if (u && anteile.length === 0) zeilen.push({ zeile: u.zeile, kennzahl: u.kennzahlA, text: `Für die ${u.formular}`, betragCent: a.ueberschussCent, eintragenEuro: u.eintragenEuro });
  return [
    ...tabelle(["Zeile", "Kz", "Was", "Genau", "Eintragen"], zeilen.map((p, i) => [p.zeile === null ? (frei(a) || (u && i < a.positionen.length) ? "–" : "offen") : String(p.zeile), p.kennzahl ?? "", p.text, p.betragCent === null ? "" : alsText(p.betragCent), p.eintragenEuro === null ? "" : `${p.eintragenEuro} €`]), [0, 1, 3, 4]),
    ...(a.ferienwohnung && a.ferienwohnung.eintragungen.length > 0 ? ["", "Dazu zur Ferienwohnung eintragen:", ...tabelle(["Formular", "Zeile", "Kz", "Was", "Eintrag"], a.ferienwohnung.eintragungen.map((e) => [e.formular, e.zeile === null ? "offen" : String(e.zeile), e.kennzahl ?? "", e.text, e.eingabe]), [1, 2])] : []),
    ...liste("Rechenweg:", a.rechenweg),
    ...liste("Erhöhte Abschreibung, so geht es weiter:", a.denkmal.map((d) => `${d.text}: ${d.plan.length > 0 ? d.plan.map((p) => `${p.jahr} ${alsText(p.betragCent)}`).join(", ") : "damit fertig"}`)),
    ...liste("Verteilte Reparaturen, so geht es weiter:", a.verteilung.map((v) => `aus ${v.ausJahr}: ${alsText(v.betragCent)} auf ${v.jahre} Jahre, jetzt ${alsText(v.diesesJahrCent)}, ${v.restCent > 0 ? `danach noch ${alsText(v.restCent)} bis ${v.letztesJahr}` : "damit fertig"}`)),
    ...liste("Miete im Vergleich zur ortsüblichen Miete:", a.mieten.map((m) => `${m.name}: ${m.prozent} %`)),
  ];
}

export function anlageVText(a: AnlageV): string {
  return [
    `${frei(a) ? "Steuerfrei, keine Anlage V" : untervermietung(a)?.formular ?? "Anlage V"} ${a.jahr}, Vermietung: ${a.objekt}`,
    "",
    ergebnis(a.ueberschussCent),
    "",
    ...(frei(a) ? [] : [OFFEN]),
    ...koerper(a, []),
    ...liste("Hinweise:", a.hinweise),
    ...nichtUnterstuetzt(a.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}

export function anlagenVText(a: AnlagenV): string {
  const { summe: s } = a;
  return [
    `${a.objekte.every((o) => untervermietung(o)) ? "Anlage V-Sonstige" : "Anlage V"} ${a.jahr}, Vermietung: ${a.objekte.length === 1 ? "1 Objekt" : `${a.objekte.length} Objekte`}`,
    "",
    `Zusammen ${ergebnis(s.ueberschussCent)}`,
    ...(s.personen.length > 1 ? s.personen.map((p) => `${p.name}, ${ergebnis(p.ueberschussCent)}`) : []),
    "",
    ...tabelle(["Nr.", "Objekt", "Einnahmen", "Kosten", "Ergebnis"], a.objekte.map((o) => [o.nummer !== null ? String(o.nummer) : untervermietung(o) ? "–" : "frei", o.objekt, alsText(o.einnahmenCent), alsText(o.werbungskostenCent - o.kuerzungCent), alsText(o.ueberschussCent)]), [0, 2, 3, 4]),
    ...liste("Darlehen, aufgeteilt:", a.darlehen.map((d) => d.rechenweg)),
    "",
    OFFEN,
    ...a.objekte.flatMap((o) => [
      "", `== ${o.nummer !== null ? `Anlage V Nr. ${o.nummer}` : untervermietung(o)?.formular ?? "Steuerfrei, keine Anlage V"}: ${o.objekt} ==`, "", ergebnis(o.ueberschussCent), "",
      ...koerper(o, o.anteile),
      ...(o.vorjahr ? [
        "", `Vergleich mit ${a.jahr - 1}:`,
        ...tabelle(["Was", String(a.jahr - 1), String(a.jahr), ""], o.vorjahr.zeilen.map((z) => [z.text, z.vorjahrCent === null ? "nicht genannt" : alsText(z.vorjahrCent), alsText(z.jahrCent), z.auffaellig ? "auffällig" : ""]), [1, 2]),
        ...liste("Bitte prüfen, ob sich das erklären lässt (eigene Schwelle des Programms, keine des Finanzamts):", o.vorjahr.hinweise),
      ] : []),
      ...liste("Hinweise zu diesem Objekt:", o.hinweise),
    ]),
    ...liste("Hinweise für alle:", a.hinweise),
    ...nichtUnterstuetzt(a.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
