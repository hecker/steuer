import {
  type AbgangArt, type Euer, type EuerPosition, type Frist, NIE_ENTHALTEN, type Sondervorauszahlung, type Voranmeldung, type Voranmeldungspflicht, type ZusammenfassendeMeldung,
  alsText, tagAlsText, umfang,
} from "@steuern/rechenkern";

type Spalten = readonly string[];

/** Setzt Spalten untereinander. Spalten in `rechts` werden rechtsbündig. */
export function tabelle(kopf: Spalten, zeilen: readonly Spalten[], rechts: readonly number[]): string[] {
  const alle = [kopf, ...zeilen];
  const breiten = kopf.map((_, i) => Math.max(...alle.map((z) => (z[i] ?? "").length)));
  return alle.map((z) => z.map((s, i) => (rechts.includes(i) ? s.padStart(breiten[i] ?? 0) : s.padEnd(breiten[i] ?? 0))).join("  ").trimEnd());
}

export const kurz = (text: string): string => (text.length > 60 ? `${text.slice(0, 59)}…` : text);
export const liste = (titel: string, punkte: readonly string[]): string[] => (punkte.length > 0 ? ["", titel, ...punkte.map((p) => `- ${p}`)] : []);
export const nichtUnterstuetzt = (punkte: readonly string[]): string[] => liste("Nicht unterstützt. Trifft etwas davon zu, stimmt dieses Ergebnis nicht:", punkte);
export const SCHLUSS = ["", "Eigene Berechnung, keine Steuerberatung. Bitte vor dem Absenden prüfen. Dieses Programm sendet nichts."];

export function umfangText(): string {
  return [
    "Was das Programm rechnet und was nicht",
    ...umfang().flatMap((u) => [
      "", `${u.titel}, ${u.jahre.join(", ").replace(/, (\d+)$/, " und $1")}`, `Für: ${u.fuerWen}`,
      ...liste("Nicht unterstützt. Trifft etwas davon zu, stimmt das Ergebnis nicht:", u.nichtUnterstuetzt),
      ...liste("Danach fragt das Programm. Trifft etwas davon zu, bricht es ab:", u.ausschluesse),
    ]),
    ...liste("Gar nicht enthalten:", NIE_ENTHALTEN),
    "",
  ].join("\n");
}

export function voranmeldungText(v: Voranmeldung): string {
  const { frist } = v;
  const zeilen = v.positionen.map((p) => [
    p.kennzahl, String(p.zeile), kurz(p.text), p.eingabe, p.steuerCent === null ? "" : alsText(p.steuerCent),
  ]);
  const verschoben = frist?.verschobenWegen ? ` (der ${tagAlsText(frist.gesetzlich)} ist kein Werktag: ${frist.verschobenWegen})` : "";
  return [
    `Umsatzsteuer-Voranmeldung ${v.zeitraum.bezeichnung}: ${v.firma}`,
    "",
    v.abgabe.grund,
    ...(frist ? [`Frist: ${tagAlsText(frist.faellig)}${verschoben}${frist.dauerfristverlaengerung ? ", mit Dauerfristverlängerung" : ""}`] : []),
    "",
    ...tabelle(["Kz", "Zeile", "Bezeichnung", "Eintragen", "Steuer daraus"], zeilen, [0, 1, 3, 4]),
    "",
    `Umsatzsteuer ${alsText(v.umsatzsteuerCent)}, Vorsteuer ${alsText(v.vorsteuerCent)}`,
    ...liste("Hinweise:", v.hinweise),
    ...nichtUnterstuetzt(v.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}

const mitGrund = (f: Frist): string => `${tagAlsText(f.faellig)}${f.verschobenWegen ? ` (${tagAlsText(f.gesetzlich)}: ${f.verschobenWegen})` : ""}`;

export function fristenText(p: Voranmeldungspflicht): string {
  const was = { monat: "Meldung jeden Monat", quartal: "Meldung jedes Quartal", keine: "Keine laufenden Voranmeldungen" }[p.rhythmus];
  return [
    `Umsatzsteuer-Voranmeldungen ${p.jahr}: ${p.firma}`,
    "",
    `${was}. ${p.grund}`,
    ...liste("Rechenweg:", p.rechenweg),
    ...(p.fristen.length === 0 ? [] : [
      "",
      ...tabelle(["Zeitraum", "Abgabe und Zahlung bis", "mit Dauerfristverlängerung"], p.fristen.map((f) => [f.zeitraum.bezeichnung, mitGrund(f.ohneDauerfrist), mitGrund(f.mitDauerfrist)]), []),
    ]),
    ...liste("Hinweise:", p.hinweise),
    ...nichtUnterstuetzt(p.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}

export function sondervorauszahlungText(s: Sondervorauszahlung): string {
  return [
    `Sondervorauszahlung ${s.jahr}: ${s.firma}`,
    "",
    s.grund,
    ...(s.frist ? [`Anmelden und zahlen bis: ${mitGrund(s.frist)}`] : []),
    ...(s.positionen.length === 0 ? [] : [
      "",
      ...tabelle(["Zeile", "Kz", "Bezeichnung", "Betrag", "Eintragen"], s.positionen.map((p) => [String(p.zeile), p.kennzahl, kurz(p.text), alsText(p.betragCent), p.eingabe ?? "offen"]), [0, 1, 3, 4]),
    ]),
    ...liste("Rechenweg:", s.rechenweg),
    ...liste("Hinweise:", s.hinweise),
    ...nichtUnterstuetzt(s.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}

export function zmText(z: ZusammenfassendeMeldung): string {
  return [
    `Zusammenfassende Meldung ${z.zeitraum.bezeichnung}: ${z.firma}`,
    "",
    z.abgabe.grund,
    ...(z.grundRhythmus ? [z.grundRhythmus] : []),
    ...z.meldungen.flatMap((m) => (!m.noetig ? (z.abgabe.noetig ? ["", `${m.bezeichnung}: keine Umsätze, keine Meldung.`] : []) : [
      "", `Meldung für ${m.bezeichnung}`,
      `Frist: ${tagAlsText(m.frist.faellig)}${m.frist.verschobenWegen ? ` (der ${tagAlsText(m.frist.gesetzlich)} ist kein Werktag: ${m.frist.verschobenWegen})` : ""}, ohne Dauerfristverlängerung`,
      "",
      ...tabelle(
        ["USt-IdNr.", "Art", "Kennzeichen", "Betrag", "Eintragen"],
        [...m.zeilen.map((x) => [x.ustId, x.art === "ware" ? "Ware" : "Leistung", x.kennzeichen, alsText(x.betragCent), x.eingabe ?? "offen"]), ["Summe", "", "", alsText(m.summeCent), ""]],
        [2, 3, 4],
      ),
    ])),
    ...(z.abgleich.length === 0 ? [] : [
      "", "Abgleich mit der Voranmeldung, ganzes Quartal, Buchung für Buchung",
      ...tabelle(
        ["Voranmeldung für", "Kz", "Meldung", "Voranmeldung", "dort eingetragen", ""],
        z.abgleich.map((a) => [a.voranmeldung, a.kennzahl, alsText(a.meldungCent), a.voranmeldungCent === null ? "offen" : alsText(a.voranmeldungCent), a.eingetragenCent === null ? "offen" : alsText(a.eingetragenCent), a.stimmt === null ? "offen, siehe Hinweise" : a.stimmt ? "stimmt" : `WEICHT AB: ${a.abweichend.join(", ")}`]),
        [1, 2, 3, 4],
      ),
    ]),
    ...liste("Hinweise:", z.hinweise),
    ...nichtUnterstuetzt(z.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}

const ABGANG: Readonly<Record<AbgangArt, string>> = { verkauf: "Verkauf", entnahme: "Entnahme", verschrottung: "Verschrottung", verlust: "Verlust" };

export function euerText(e: Euer): string {
  const block = (titel: string, positionen: readonly EuerPosition[]): string[] =>
    positionen.length === 0 ? [] : [
      "", titel,
      ...tabelle(["Zeile", "Kz", "Bezeichnung", "Betrag"], positionen.map((p) => [String(p.zeile), p.kennzahl, kurz(p.text), alsText(p.betragCent)]), [0, 1, 3]),
    ];
  const mitAbgang = e.anlageverzeichnis.some((a) => a.abgangCent !== 0);
  return [
    `Einnahmenüberschussrechnung ${e.jahr}: ${e.firma}`,
    "",
    `${e.gewinnCent >= 0 ? "Gewinn" : "Verlust"}: ${alsText(Math.abs(e.gewinnCent))}`,
    ...block("Betriebseinnahmen", [...e.einnahmen, e.summeEinnahmen]),
    ...block("Betriebsausgaben", [...e.ausgaben, e.summeAusgaben]),
    ...block("Ergebnis", e.ergebnis),
    ...block("Weitere Angaben (ändern den Gewinn nicht)", e.nachrichtlich),
    ...block("Anlage AVEÜR (Anlageverzeichnis)", e.aveuer),
    ...(e.anlageverzeichnis.length === 0 ? [] : [
      "", "Anlagegüter einzeln",
      ...tabelle(
        ["Gekauft", "Bezeichnung", "Kosten", "Wert Anfang", "Abschreibung", ...(mitAbgang ? ["Abgang"] : []), "Wert Ende"],
        e.anlageverzeichnis.map((a) => [tagAlsText(a.anschaffung), kurz(a.text), alsText(a.anschaffungskostenCent), alsText(a.buchwertAnfangCent), alsText(a.afaCent), ...(mitAbgang ? [alsText(a.abgangCent)] : []), alsText(a.buchwertEndeCent)]),
        [2, 3, 4, 5, 6],
      ),
    ]),
    ...(e.abgaenge.length === 0 ? [] : [
      "", "Verkauft, entnommen, verschrottet oder verloren",
      ...tabelle(
        ["Am", "Bezeichnung", "Art", "Abschreibung", "Restbuchwert", "Einnahme", "Umsatzsteuer"],
        e.abgaenge.map((a) => [tagAlsText(a.datum), kurz(a.text), ABGANG[a.art], alsText(a.afaCent), alsText(a.restbuchwertCent), alsText(a.einnahmeCent), alsText(a.umsatzsteuerCent)]),
        [3, 4, 5, 6],
      ),
    ]),
    ...(e.gwgVerzeichnis.length === 0 ? [] : [
      "", "Verzeichnis der geringwertigen Wirtschaftsgüter",
      ...tabelle(["Gekauft", "Bezeichnung", "Kosten"], e.gwgVerzeichnis.map((g) => [tagAlsText(g.anschaffung), kurz(g.text), alsText(g.anschaffungskostenCent)]), [2]),
    ]),
    ...(e.gemischteGeraete.length === 0 ? [] : [
      "", "Betrieblich und privat genutzte Geräte",
      ...tabelle(
        ["Bezeichnung", "Betrieblich", "Gehört zu", "Kosten im Jahr", "Privater Teil", "Umsatzsteuer darauf"],
        e.gemischteGeraete.map((g) => [kurz(g.text), `${g.betrieblichProzent} %`, g.einkommensteuer === "betrieb" ? "Betrieb" : "privat", alsText(g.aufwandCent), alsText(g.privatCent), alsText(g.umsatzsteuerPrivatCent)]),
        [1, 3, 4, 5],
      ),
    ]),
    ...liste("Hinweise:", e.hinweise),
    ...nichtUnterstuetzt(e.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
