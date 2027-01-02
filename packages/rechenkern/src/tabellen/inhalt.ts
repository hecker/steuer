/** Macht aus einem fertigen Ergebnis Tabellen zum Weitergeben. Hier wird nichts gerechnet, jede Zahl steht so im Ergebnis. */
import type { Buecher, Buchpruefstand, Kontoblatt } from "../buecher/format.ts";
import type { AbgangArt } from "../buchungen/format.ts";
import type { Euer, EuerPosition } from "../euer/euer.ts";
import { type Tag, tagAlsText } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Gmbhabschluss } from "../gmbh/abschluss.ts";
import type { Holdingabschluss, Posten } from "../holding/abschluss.ts";
import type { Herkunft } from "../holding/konten.ts";
import type { Exportinhalt } from "../steuerordner/export.ts";
import type { Voranmeldung } from "../umsatzsteuer/voranmeldung.ts";
import type { Mappe, Tabelle, Umstaende, Zelle } from "./format.ts";

const euro = (cent: Cent): Zelle => ({ cent });
const oder = (cent: Cent | null, text: string | null = null): Zelle => (cent === null ? text ?? "nicht bekannt" : euro(cent));
const ohneNull = (cent: Cent): Zelle => (cent === 0 ? null : euro(cent));
const am = (tag: Tag): Zelle => ({ tag });
const zahl = (n: number): Zelle => ({ zahl: n });
const wennDa = (t: Tabelle): Tabelle[] => (t.zeilen.length > 0 ? [t] : []);

const quelle = (h: Herkunft): string => (h.art === "programm" ? "berechnet" : h.art === "vorgang" ? `Vorgang ${h.id}` : h.id);
const beleg = (h: Herkunft): string => (h.art === "programm" ? "berechnet" : h.beleg ?? "fehlt");

/** Gründe, aus denen ein Ergebnis noch nicht gilt. Sie stehen über jeder Tabelle. */
export function vorlaeufigWeil(u: Umstaende, bis: Tag, mehr: readonly string[] = []): string[] {
  const n = u.schaetzungen.length;
  return [
    ...(u.heute <= bis ? ["Der Zeitraum ist noch nicht vorbei."] : []),
    ...(n === 0 ? [] : [n === 1 ? "1 Angabe ist geschätzt." : `${n} Angaben sind geschätzt.`]),
    ...(u.offen.length === 0 ? [] : ["Es gibt offene Punkte."]),
    ...mehr,
  ];
}

/** Hinweise, die eine Antwort brauchen */
const offeneHinweise = (hinweise: readonly string[]): string[] => hinweise.filter((h) => h.startsWith("Bitte klären"));

/** Warum die Bücher noch nicht gelten */
export function buecherVorlaeufigWeil(b: Buecher, umstaende: Umstaende): string[] {
  const falsch = b.pruefungen.filter((p) => p.stand === "passt-nicht").length;
  return vorlaeufigWeil({ ...umstaende, offen: [...umstaende.offen, ...offeneHinweise(b.hinweise)] }, b.stand, [
    ...(b.zwischenstand ? ["Zwischenstand ohne Abschlussbuchungen, keine Bilanz im Sinne des Gesetzes."] : []),
    ...(falsch === 0 ? [] : [falsch === 1 ? "Eine Prüfung passt nicht." : `${falsch} Prüfungen passen nicht.`]),
  ]);
}

function hinweisblatt(titel: string, u: Umstaende, e: { hinweise: readonly string[]; nichtUnterstuetzt: readonly string[] }, mehr: readonly (readonly [string, string])[] = []): Tabelle {
  return {
    name: "Hinweise", titel: `${titel}: Hinweise`, kopf: ["Art", "Text"],
    zeilen: [
      ...u.schaetzungen.map((t) => ["Geschätzt", t]), ...u.offen.map((t) => ["Offen", t]), ...mehr,
      ...e.hinweise.filter((t) => !u.offen.includes(t)).map((t) => ["Hinweis", t]),
      ...e.nichtUnterstuetzt.map((t) => ["Nicht unterstützt. Trifft es zu, stimmt das Ergebnis nicht", t]),
      ["Hinweis", "Diese Datei ist eine Kopie des Ergebnisses. Änderst du hier etwas, ändert sich die Rechnung nicht."],
    ],
  };
}

export function euerMappe(e: Euer, u: Umstaende): Mappe {
  const titel = `Einnahmenüberschussrechnung ${e.jahr}: ${e.firma}`;
  const teil = (bereich: string, p: readonly EuerPosition[]): Zelle[][] => p.map((x) => [bereich, zahl(x.zeile), x.kennzahl, x.text, euro(x.betragCent)]);
  const einnahmen = teil("Betriebseinnahmen", [...e.einnahmen, e.summeEinnahmen]);
  const ausgaben = teil("Betriebsausgaben", [...e.ausgaben, e.summeAusgaben]);
  const art: Readonly<Record<AbgangArt, string>> = { verkauf: "Verkauf", entnahme: "Entnahme", verschrottung: "Verschrottung", verlust: "Verlust" };
  return {
    titel, vorlaeufig: vorlaeufigWeil(u, `${e.jahr}-12-31`), programm: u.programm,
    tabellen: [
      {
        name: "EÜR", titel, kopf: ["Bereich", "Zeile", "Kennzahl", "Bezeichnung", "Betrag in Euro"],
        zeilen: [...einnahmen, ...ausgaben, ...teil("Ergebnis", e.ergebnis), ...teil("Weitere Angaben, ändern den Gewinn nicht", e.nachrichtlich), ...teil("Anlage AVEÜR", e.aveuer)],
        summen: [einnahmen.length - 1, einnahmen.length + ausgaben.length - 1, ...e.ergebnis.map((_, i) => einnahmen.length + ausgaben.length + i)],
      },
      ...wennDa({
        name: "Anlagegüter", titel: `${titel}: Anlagegüter`, kopf: ["Buchung", "Gekauft", "Bezeichnung", "Kosten", "Wert am Anfang", "Abschreibung", "Abgang", "Wert am Ende"],
        zeilen: e.anlageverzeichnis.map((a) => [a.id, am(a.anschaffung), a.text, euro(a.anschaffungskostenCent), euro(a.buchwertAnfangCent), euro(a.afaCent), euro(a.abgangCent), euro(a.buchwertEndeCent)]),
      }),
      ...wennDa({
        name: "Abgänge", titel: `${titel}: Abgänge`, kopf: ["Buchung", "Am", "Bezeichnung", "Art", "Abschreibung", "Restbuchwert", "Einnahme", "Umsatzsteuer"],
        zeilen: e.abgaenge.map((a) => [a.id, am(a.datum), a.text, art[a.art], euro(a.afaCent), euro(a.restbuchwertCent), euro(a.einnahmeCent), euro(a.umsatzsteuerCent)]),
      }),
      ...wennDa({
        name: "GWG", titel: `${titel}: geringwertige Wirtschaftsgüter`, kopf: ["Buchung", "Gekauft", "Bezeichnung", "Kosten"],
        zeilen: e.gwgVerzeichnis.map((g) => [g.id, am(g.anschaffung), g.text, euro(g.anschaffungskostenCent)]),
      }),
      ...wennDa({
        name: "Gemischte Geräte", titel: `${titel}: betrieblich und privat genutzte Geräte`, kopf: ["Buchung", "Bezeichnung", "Betrieblich in Prozent", "Gehört zu", "Kosten im Jahr", "Privater Teil", "Umsatzsteuer darauf"],
        zeilen: e.gemischteGeraete.map((g) => [g.id, g.text, zahl(g.betrieblichProzent), g.einkommensteuer === "betrieb" ? "Betrieb" : "privat", euro(g.aufwandCent), euro(g.privatCent), euro(g.umsatzsteuerPrivatCent)]),
      }),
      ...wennDa({
        name: "Autos", titel: `${titel}: Autos`, kopf: ["Auto", "Gehört zu", "Rechenweg"],
        zeilen: e.fahrzeuge.flatMap((f) => f.rechenweg.map((z) => [f.text, f.zuordnung === "betrieb" ? "Betrieb" : "privat", z])),
      }),
      ...wennDa({
        name: "Arbeitszimmer", titel: `${titel}: häusliches Arbeitszimmer`, kopf: ["Rechenweg"],
        zeilen: (e.arbeitszimmer?.rechenweg ?? []).map((z) => [z]),
      }),
      hinweisblatt(titel, u, e),
    ],
  };
}

/** Wie im Formular: volle Euro ohne Nachkommastellen */
const eintragen = (p: Voranmeldung["positionen"][number]): Zelle => (p.eingabe.includes(",") ? euro(p.betragCent) : zahl(p.betragCent / 100));

export function voranmeldungMappe(v: Voranmeldung, u: Umstaende): Mappe {
  const titel = `Umsatzsteuer-Voranmeldung ${v.zeitraum.bezeichnung}: ${v.firma}`;
  return {
    titel, vorlaeufig: vorlaeufigWeil(u, v.zeitraum.bis), programm: u.programm,
    tabellen: [
      {
        name: "Voranmeldung", titel, kopf: ["Kennzahl", "Zeile", "Bezeichnung", "Eintragen", "Steuer daraus"],
        zeilen: [
          ...v.positionen.map((p) => [p.kennzahl, zahl(p.zeile), p.text, eintragen(p), p.steuerCent === null ? null : euro(p.steuerCent)]),
          [null, null, "Umsatzsteuer zusammen", null, euro(v.umsatzsteuerCent)], [null, null, "Vorsteuer zusammen", null, euro(v.vorsteuerCent)],
        ],
        summen: [v.positionen.length, v.positionen.length + 1],
      },
      {
        name: "Buchungen", titel: `${titel}: Buchungen je Kennzahl, vor dem Abrunden auf volle Euro`, kopf: ["Kennzahl", "Bezeichnung", "Buchung", "Beitrag"],
        zeilen: v.positionen.flatMap((p) => p.anteile.map((a) => [p.kennzahl, p.text, a.id, euro(a.betragCent)])),
      },
      hinweisblatt(titel, u, v, [["Abgabe", v.abgabe.grund], ...(v.frist ? [["Frist", tagAlsText(v.frist.faellig)] as const] : [])]),
    ].filter((t) => t.zeilen.length > 0),
  };
}

const PRUEFSTAND: Readonly<Record<Buchpruefstand, string>> = { passt: "passt", "nur-summe": "Summe stimmt", "passt-nicht": "PASST NICHT", offen: "offen", "ohne-konto": "ohne Konto" };

export function buecherMappe(b: Buecher, umstaende: Umstaende): Mappe {
  const u = { ...umstaende, offen: [...new Set([...umstaende.offen, ...offeneHinweise(b.hinweise)])] };
  const titel = `${b.zwischenstand ? `Zwischenstand am ${tagAlsText(b.stand)}` : `Bücher ${b.jahr}`}: ${b.firma}`;
  const davor = b.jahr - 1;
  const konten = (z: Buecher["guv"][number]): string => [...z.konten.map((k) => k.konto), ...(z.ausGuvCent === 0 ? [] : ["Ergebnis"])].join(", ");
  const posten = (seite: string, zeilen: Buecher["guv"]): Zelle[][] => zeilen.map((z) => [seite, z.posten, z.text, euro(z.betragCent), oder(z.vorjahrCent, z.vorjahrText), konten(z)]);
  const aktiva = posten("Vermögen", b.aktiva);
  const passiva = posten("Kapital und Schulden", b.passiva);
  const summe = (seite: string): Zelle[] => [seite, null, "Summe", euro(b.summeCent), euro(b.summeVorjahrCent), null];
  const gesamt = (f: (k: Kontoblatt) => Cent): Zelle => euro(b.konten.reduce((s, k) => s + f(k), 0));
  const blaetter: Zelle[][] = [];
  const raender: number[] = [];
  for (const k of b.konten) {
    raender.push(blaetter.length);
    blaetter.push([k.konto, k.name, null, am(`${b.jahr}-01-01`), null, null, null, euro(k.anfangCent), "Anfang", null, null]);
    blaetter.push(...k.zeilen.map((z): Zelle[] => [k.konto, k.name, zahl(z.nr), am(z.datum), z.gegenkonto, ohneNull(z.sollCent), ohneNull(z.habenCent), euro(z.saldoCent), z.text, quelle(z.herkunft), beleg(z.herkunft)]));
    raender.push(blaetter.length);
    blaetter.push([k.konto, k.name, null, am(b.stand), null, euro(k.sollCent), euro(k.habenCent), euro(k.endeCent), "Ende", null, null]);
  }
  return {
    titel, programm: u.programm,
    vorlaeufig: buecherVorlaeufigWeil(b, umstaende),
    tabellen: [
      {
        name: b.zwischenstand ? "Stand" : "Bilanz", titel: `${titel}: ${b.zwischenstand ? "Vermögen, Kapital und Schulden" : "Bilanz"}`, kopf: ["Seite", "Posten", "Text", tagAlsText(b.stand), `31.12.${davor}`, "Konten"],
        zeilen: [...aktiva, summe("Vermögen"), ...passiva, summe("Kapital und Schulden")], summen: [aktiva.length, aktiva.length + passiva.length + 1],
      },
      {
        name: "Gewinn und Verlust", titel: `${titel}: Gewinn und Verlust ab 01.01.${b.jahr}`, kopf: ["Posten", "Text", b.zwischenstand ? `bis ${tagAlsText(b.stand)}` : String(b.jahr), `ganzes Jahr ${davor}`, "Konten"],
        zeilen: [...b.guv.map((z) => [z.posten, z.text, euro(z.betragCent), oder(z.vorjahrCent, z.vorjahrText), konten(z)]),
          [null, b.zwischenstand ? "Vorläufiges Ergebnis" : b.ergebnisCent < 0 ? "Jahresfehlbetrag" : "Jahresüberschuss", euro(b.ergebnisCent), oder(b.ergebnisVorjahrCent), null]],
        summen: [b.guv.length],
      },
      {
        name: "Saldenliste", titel: `${titel}: Saldenliste, Anfang und Ende im Haben mit Minus`, kopf: ["Konto", "Name", "Anfang", "Soll", "Haben", "Ende"],
        zeilen: [...b.konten.map((k) => [k.konto, k.name, euro(k.anfangCent), euro(k.sollCent), euro(k.habenCent), euro(k.endeCent)]), [null, "Summe", gesamt((k) => k.anfangCent), gesamt((k) => k.sollCent), gesamt((k) => k.habenCent), gesamt((k) => k.endeCent)]],
        summen: [b.konten.length],
      },
      { name: "Kontoblätter", titel: `${titel}: Kontoblätter, Saldo im Haben mit Minus`, kopf: ["Konto", "Name", "Nr im Journal", "Datum", "Gegenkonto", "Soll", "Haben", "Saldo", "Text", "Quelle", "Beleg"], zeilen: blaetter, summen: raender },
      journal(titel, b.journal),
      {
        name: "Belege", titel: `${titel}: Belege`, kopf: ["Quelle", "Datum", "Text", "Stand", "Beleg", "Nr im Journal", "Konten"],
        zeilen: b.belege.map((z) => [quelle(z.herkunft), am(z.datum), z.herkunft.text, z.stand, z.stand === "berechnet" ? null : beleg(z.herkunft), z.nummern.join(", "), z.konten.join(", ")]),
      },
      {
        name: "Umsatzsteuer", titel: `${titel}: Umsatzsteuer, plus heißt an das Finanzamt zu zahlen`, kopf: ["Zeitraum", "Stand", "Laut Konten", "Dazu mit Grund", "Nach den Buchungen zu melden", "Gemeldet oder festgesetzt", "Ungeklärt", "Text"],
        zeilen: b.umsatzsteuer.map((z) => [z.bezeichnung, PRUEFSTAND[z.stand], euro(z.kontoCent), euro(z.erklaert.reduce((s, p) => s + p.betragCent, 0)), oder(z.berechnetCent, "offen"), oder(z.gemeldetCent, "nicht in der Datei"), z.berechnetCent === null ? "offen" : euro(z.ungeklaertCent), z.text]),
      },
      {
        name: "Prüfungen", titel: `${titel}: Prüfungen`, kopf: ["Stand", "Was", "Text", "Unterschied", "Konten"],
        zeilen: b.pruefungen.map((p) => [PRUEFSTAND[p.stand], p.was, p.text, p.unterschiedCent === null ? null : euro(p.unterschiedCent), p.konten.join(", ")]),
      },
      hinweisblatt(titel, u, b, [...(b.umsatzsteuerHinweis === null ? [] : [["Umsatzsteuer", b.umsatzsteuerHinweis] as const]), ...b.fehltNoch.map((t) => ["Noch nicht enthalten", t] as const)]),
    ].filter((t) => t.zeilen.length > 0),
  };
}

function journal(titel: string, saetze: readonly { datum: Tag; soll: string; haben: string; betragCent: Cent; text: string; herkunft: Herkunft; abschluss: boolean; nr?: number }[]): Tabelle {
  return {
    name: "Journal", titel: `${titel}: Journal`, kopf: ["Nr", "Datum", "Soll", "Haben", "Betrag", "Text", "Abschlussbuchung", "Quelle", "Beleg"],
    zeilen: saetze.map((z, i) => [zahl(z.nr ?? i + 1), am(z.datum), z.soll, z.haben, euro(z.betragCent), z.text, z.abschluss ? "ja" : null, quelle(z.herkunft), beleg(z.herkunft)]),
  };
}

export function abschlussMappe(a: Gmbhabschluss | Holdingabschluss, u: Umstaende): Mappe {
  const titel = `Jahresabschluss ${a.jahr}: ${a.firma}`;
  const bilanz = (name: string, zusatz: string, tag: Tag, b: { aktiva: readonly Posten[]; passiva: readonly Posten[]; summeCent: Cent }): Tabelle => {
    const seite = (s: string, p: readonly Posten[]): Zelle[][] => [...p.map((x) => [s, x.posten, x.text, euro(x.betragCent)]), [s, null, "Summe", euro(b.summeCent)]];
    return { name, titel: `${titel}: ${zusatz}`, kopf: ["Seite", "Posten", "Text", tagAlsText(tag)], zeilen: [...seite("Vermögen", b.aktiva), ...seite("Kapital und Schulden", b.passiva)], summen: [b.aktiva.length, b.aktiva.length + b.passiva.length + 1] };
  };
  const offen = a.art === "holding" ? a.offen : [];
  const umstaende = { ...u, offen: [...new Set([...u.offen, ...offen])] };
  return {
    titel, vorlaeufig: vorlaeufigWeil(umstaende, `${a.jahr}-12-31`), programm: u.programm,
    tabellen: [
      bilanz("Bilanz", "Bilanz", `${a.jahr}-12-31`, a.bilanz),
      {
        name: "Gewinn und Verlust", titel: `${titel}: Gewinn- und Verlustrechnung`, kopf: ["Posten", "Text", a.gruendung ? `${tagAlsText(a.gruendung.beginn)} bis 31.12.${a.jahr}` : String(a.jahr)],
        zeilen: [...a.guv.map((p) => [p.posten, p.text, euro(p.betragCent)]), ["17", a.jahresergebnisCent < 0 ? "Jahresfehlbetrag" : "Jahresüberschuss", euro(a.jahresergebnisCent)],
          ...(a.einstellungRuecklageCent === 0 ? [] : [[null, "Davon in die gesetzliche Rücklage", euro(a.einstellungRuecklageCent)]])],
        summen: [a.guv.length],
      },
      ...(a.gruendung ? [bilanz("Eröffnungsbilanz", "Eröffnungsbilanz", a.gruendung.beginn, a.gruendung.eroeffnungsbilanz)] : []),
      { name: "Saldenliste", titel: `${titel}: Saldenliste, Haben mit Minus`, kopf: ["Konto", "Name", "Saldo"], zeilen: a.saldenliste.map((s) => [s.konto, s.name, euro(s.saldoCent)]) },
      journal(titel, a.buchungen),
      { name: "Ausfüllhilfe", titel: `${titel}: Ausfüllhilfe. „offen“ heißt: nicht am amtlichen Vordruck geprüft`, kopf: ["Vordruck", "Zeile", "Was", "Betrag"], zeilen: a.ausfuellhilfe.map((e) => [e.vordruck, e.zeile ?? "offen", e.was, euro(e.betragCent)]) },
      hinweisblatt(titel, umstaende, a),
    ],
  };
}

/** Die Buchungsdatei selbst: jede Buchung mit jeder Angabe, wie bei `export` */
export function buchungenMappe(e: Exportinhalt, u: Umstaende): Mappe {
  const titel = `Buchungen ${e.jahr}: ${e.firma}`;
  return {
    titel, vorlaeufig: vorlaeufigWeil(u, `${e.jahr}-12-31`), programm: u.programm,
    tabellen: [
      { name: "Buchungen", titel, kopf: e.spalten, zeilen: e.zeilen },
      { name: "Stammdaten", titel: `${titel}: Angaben zu Betrieb und Jahr`, kopf: ["Angabe", "Inhalt"], zeilen: e.stammdaten },
      { name: "Felder", titel: `${titel}: Was die Spalten bedeuten`, kopf: ["Spalte", "Bedeutung"], zeilen: e.felder },
      ...wennDa({ name: "Hinweise", titel: `${titel}: Hinweise`, kopf: ["Art", "Text"], zeilen: [...u.schaetzungen.map((t) => ["Geschätzt", t]), ...u.offen.map((t) => ["Offen", t])] }),
    ],
  };
}
