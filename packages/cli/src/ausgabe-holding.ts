import { type Auslandsrechnung, type Depotabschluss, type Holdingabschluss, type Holdingumsatzsteuer, type Offenlegung, type Posten, type Steuerbilanz, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

type Zeile = readonly [text: string, cent: number];

/** Posten mit Betrag, leere Zeilen fallen weg, Summen am Ende bleiben immer stehen. */
export function rechnung(titel: string, zeilen: readonly Zeile[], ergebnis: readonly Zeile[]): string[] {
  const alle = [...zeilen.filter(([, cent]) => cent !== 0), ...ergebnis].map(([text, cent]) => [text, alsText(cent)]);
  return ["", ...tabelle([titel, ""], alle, [1])];
}

export const posten = (p: readonly Posten[]): Zeile[] => p.map((x) => [`${x.posten}. ${x.text}`, x.betragCent]);

const ERGEBNIS: Record<Offenlegung["ergebnis"], string> = {
  offenlegen: "Der Abschluss muss offengelegt werden. Hinterlegen ist nicht erlaubt.",
  "hinterlegen-moeglich": "Hinterlegen reicht aus. Offenlegen ist freiwillig möglich.",
  "nicht-eindeutig": "Nicht eindeutig. Das Programm legt sich nicht fest. Bitte vor dem Einreichen klären.",
};

export const ANHANG: Record<Offenlegung["anhang"], string> = {
  noetig: "In den Anhang gehören mindestens:",
  "entbehrlich-mit-angaben-unter-der-bilanz": "Ein Anhang kann entfallen, wenn Haftungen und Kredite an die Geschäftsführung unter der Bilanz stehen. Sonst gehören hinein:",
  "nicht-eindeutig": "Ob ein Anhang nötig ist, hängt an der Größe. Wird er erstellt, gehören mindestens hinein:",
};

function erstattung(cent: number): Zeile {
  return cent >= 0 ? ["Erstattung", cent] : ["Noch zu zahlen", -cent];
}

export function offenlegungText(o: Offenlegung): string[] {
  return [
    "", "Offenlegen oder hinterlegen",
    ERGEBNIS[o.ergebnis],
    ...o.gruende.map((g) => `- ${g}`),
    `Frist: ${tagAlsText(o.frist)}`,
    ...o.wege.flatMap((w) => ["", `Weg „${w.weg}“, Gebühr ${alsText(w.gebuehrCent)}:`, ...w.folgen.map((f) => `- ${f}`)]),
  ];
}

const AUSLAND: Record<Auslandsrechnung["ergebnis"], string> = {
  "steuer-nach-13b": "Umsatzsteuer geschuldet",
  "keine-deutsche-steuer": "keine deutsche Umsatzsteuer",
  offen: "offen",
};

function umsatzsteuerText(u: Holdingumsatzsteuer): string[] {
  if (u.auslandsrechnungen.length === 0 && u.voranmeldungen.length === 0 && u.vorsteuerCent === 0) return [];
  return [
    ...rechnung("Umsatzsteuer", [], [
      ["Geschuldet für Leistungen aus dem Ausland (§ 13b UStG)", u.geschuldetCent],
      ["Abziehbare Vorsteuer", 0 - u.vorsteuerCent],
      erstattung(u.vorsteuerCent - u.geschuldetCent),
    ]),
    ...liste("Rechnungen aus dem Ausland:", u.auslandsrechnungen.map((r) =>
      `${tagAlsText(r.rechnungstag)}, ${r.text}, ${alsText(r.betragCent)}: ${AUSLAND[r.ergebnis]}${r.steuerCent === 0 ? "" : ` ${alsText(r.steuerCent)}`}${r.ergebnis === "offen" ? `, höchstens ${alsText(r.moeglicheSteuerCent)}` : ""}. ${r.grund}`)),
    ...liste("Nötige Umsatzsteuer-Voranmeldungen, ohne Dauerfristverlängerung:", u.voranmeldungen.map((m) =>
      `${m.zeitraum}, bis ${tagAlsText(m.frist)}: ${m.nullmeldung
        ? "Nullmeldung"
        : m.positionen.map((p) => `Kennzahl ${p.kennzahl} (Zeile ${p.zeile}) ${p.eingabe}`).join(", ")}`)),
    ...(u.jahreserklaerungNoetig ? ["", "Dazu kommt eine Umsatzsteuererklärung für das Jahr. Dieses Programm füllt sie nicht aus."] : []),
  ];
}

/** Zeigt, wo die Steuer von der Handelsbilanz abweicht. Ohne kleine Abgrenzung und ohne Unterschied entfällt der Teil. */
function steuerbilanzText(s: Steuerbilanz): string[] {
  const unterschied = s.abgrenzungHandelsbilanzCent - s.abgrenzungSteuerbilanzCent;
  if (s.wahl === null && unterschied === 0 && s.ergebnisCent === 0) return [];
  const wahl = s.wahl === null ? "" : `, gewählt „${s.wahl}“`;
  return [
    ...rechnung(`Abgrenzung kleiner Beträge (§ 5 Abs. 5 Satz 2 EStG)${wahl}`, [], [
      ["Abgegrenzt in der Handelsbilanz", s.abgrenzungHandelsbilanzCent],
      ["Abgegrenzt in der Steuerbilanz", s.abgrenzungSteuerbilanzCent],
      ["Unterschied", unterschied],
      ["Änderung am steuerlichen Ergebnis dieses Jahres", s.ergebnisCent],
    ]),
    ...liste("Rechnungen, die in das nächste Jahr reichen:", s.rechnungen.map((r) =>
      `${tagAlsText(r.rechnungstag)}, ${r.text}, ${alsText(r.ausgabeCent)}: ${alsText(r.abgegrenztCent)} für später, ${r.steuerlichSofort ? "steuerlich sofort abgezogen" : "steuerlich auch verteilt"}`)),
  ];
}

function depotText(d: Depotabschluss | null): string[] {
  if (!d) return [];
  const { korrekturen: k } = d;
  return [
    ...(d.positionen.length === 0 ? [] : ["", ...tabelle(
      ["Depot am Jahresende", "Menge", "Gekauft für", "Kurswert", "Handelsbilanz", "Steuerbilanz", "Vorabpauschalen"],
      d.positionen.map((p) => [`${p.name} (${p.zuordnung === "anlage" ? "Anlage" : "Umlauf"})`, p.menge, alsText(p.anschaffungskostenCent), alsText(p.kurswertCent), alsText(p.handelsbilanzCent), alsText(p.steuerbilanzCent), alsText(p.vorabpauschalenCent)]),
      [1, 2, 3, 4, 5, 6],
    ), "Vorabpauschalen: schon versteuert, stehen nur in der Steuerbilanz und mindern später den Gewinn beim Verkauf."]),
    "", ...tabelle(
      ["Gewinn und Verlust im Depot", "Verkäufe", "Erträge", "Bewertung", "Gebühren", "Quellensteuer", "Zusammen"],
      [...d.wertpapiere.map((w) => [w.name, w.summe] as const), ["Zusammen", d.summe] as const].map(([name, s]) => [name, ...[s.verkauf, s.ertraege, s.bewertung, s.gebuehren, s.quellensteuer, s.ergebnis].map((cent) => alsText(cent))]),
      [1, 2, 3, 4, 5, 6],
    ), "Werte der Handelsbilanz, vor den Steuern der Gesellschaft. Gebühren beim Kauf gehören zu den Anschaffungskosten, Gebühren beim Verkauf mindern den Gewinn daraus.",
    ...rechnung("Korrekturen aus dem Depot für die Steuer", [
      ["Andere Werte in der Steuerbilanz", k.andereBewertung],
      ["Vorabpauschalen der Fonds", k.vorabpauschalen],
      ["Beim Verkauf verrechnete Vorabpauschalen", k.verrechneteVorabpauschalen],
      ["Gewinn mit Aktien", k.steuerfreierAktiengewinn],
      ["5 % davon", k.nichtAbziehbarAktiengewinn],
      ["Verlust mit Aktien", k.nichtAbziehbarerAktienverlust],
      ["Teilfreistellung der Fonds", k.teilfreistellung],
    ], [["Zusammen", Object.values(k).reduce((a, b) => a + b, 0)]]),
    ...(Object.values(k).some((cent) => cent !== 0) ? ["In die E-Bilanz gehören davon nur andere Werte und Vorabpauschalen, auch die verrechneten. Alles andere steht nur in den Steuererklärungen."] : []),
    ...liste("Vorabpauschalen:", d.vorabpauschalen.map((v) =>
      `${v.fonds}, für ${v.fuerJahr}: ${alsText(v.betragCent)}, zugeflossen am ${tagAlsText(v.zufluss)}, einbehaltene Kapitalertragsteuer ${alsText(v.kapitalertragsteuerCent)}`)),
    ...liste("Ausländische Quellensteuer:", d.ausland.map((a) =>
      `${a.land}: einbehalten ${alsText(a.einbehaltenCent)}, anrechenbar ${alsText(a.anrechenbarCent)}, angerechnet ${alsText(a.angerechnetCent)}${a.angerechnetCent < a.anrechenbarCent ? `, verfallen ${alsText(a.anrechenbarCent - a.angerechnetCent)}. Mehr geht nicht, weil die deutsche Körperschaftsteuer auf diese Einkünfte oder insgesamt nicht höher ist. Auf Antrag ist statt der Anrechnung ein Abzug möglich (§ 34c Abs. 2 EStG), das rechnet dieses Programm nicht` : ""}`)),
  ];
}

/** „2026“, im Gründungsjahr „10.04.2026 bis 31.12.2026“ */
export const zeitraum = (a: Pick<Holdingabschluss, "jahr" | "gruendung">): string => (a.gruendung ? `${tagAlsText(a.gruendung.beginn)} bis 31.12.${a.jahr}` : String(a.jahr));

/** Gezeichnetes Kapital und nicht eingeforderter Teil stehen offen neben dem Posten (§ 272 Abs. 1 HGB). */
export const kapitalText = (k: { gezeichnetesKapitalCent: number; nichtEingefordertCent: number }): string[] =>
  (k.nichtEingefordertCent === 0 ? [] : [`Gezeichnetes Kapital ${alsText(k.gezeichnetesKapitalCent)}, davon noch nicht eingefordert ${alsText(k.nichtEingefordertCent)}. Beides steht in der Bilanz neben dem eingeforderten Kapital (§ 272 Abs. 1 HGB)`]);

export function eroeffnungText({ gruendung: g }: Pick<Holdingabschluss, "gruendung">): string[] {
  if (!g) return [];
  const { eroeffnungsbilanz: e } = g;
  return [
    ...rechnung(`Eröffnungsbilanz am ${tagAlsText(g.beginn)}: Vermögen`, posten(e.aktiva), [["Summe", e.summeCent]]),
    ...rechnung("Kapital", posten(e.passiva), [["Summe", e.summeCent]]),
    ...liste("Davon:", kapitalText(e)),
  ];
}

type Steuerzahlen = Pick<Holdingabschluss, "jahr" | "jahresergebnisCent" | "ergebnisVorSteuernCent" | "koerperschaftsteuer" | "gewerbesteuer" | "steueraufwand">;

export function steueraufwandText(a: Steuerzahlen): string[] {
  const s = a.steueraufwand;
  return [
    ...rechnung("Steuern im Aufwand, werden wieder hinzugerechnet", [
      ["Jahresergebnis", a.jahresergebnisCent],
      [`Körperschaftsteuer, Soli und Gewerbesteuer ${a.jahr}`, s.laufendesJahr],
      ["Körperschaftsteuer für Vorjahre", s.vorjahre.koerperschaftsteuer],
      ["Soli für Vorjahre", s.vorjahre.solidaritaetszuschlag],
      ["Gewerbesteuer für Vorjahre", s.vorjahre.gewerbesteuer],
      ["Ausländische Quellensteuer", s.ausland ?? 0],
    ], [["Ergebnis vor Steuern", a.ergebnisVorSteuernCent]]),
  ];
}

export function steuernText({ koerperschaftsteuer: k, gewerbesteuer: g }: Steuerzahlen): string[] {
  return [
    ...rechnung("Körperschaftsteuer", [
      ["Ergebnis vor Steuern", k.ergebnisVorSteuern],
      ["Steuerfreie Dividenden (ab 10 %)", k.steuerfreieDividenden],
      ["5 % davon", k.nichtAbziehbarDividenden],
      ["Gewinn aus Anteilsverkäufen nach Kosten", k.steuerfreierVerkaufsgewinn],
      ["5 % davon", k.nichtAbziehbarVerkaufsgewinn],
      ["Verlust aus Anteilsverkäufen", k.nichtAbziehbarerVerkaufsverlust],
      ["Abschreibung auf Beteiligungen und Darlehen", k.nichtAbziehbareAbschreibung],
      ["Nicht abziehbare Kosten", k.nichtAbziehbareKosten],
      ["Andere Abgrenzung als in der Handelsbilanz", k.andereAbgrenzung],
      ["Korrekturen aus dem Depot, einzeln oben", k.korrekturDepot ?? 0],
    ], [
      ["Einkommen vor Verlustabzug", k.einkommenVorVerlustabzug],
      ["Verlustabzug", k.verlustabzug],
      ["Zu versteuern", k.zuVersteuerndesEinkommen],
      ...(k.anrechnungAusland ? [["Angerechnete ausländische Steuer", 0 - k.anrechnungAusland] as const] : []),
      [k.anrechnungAusland ? "Körperschaftsteuer nach Anrechnung" : "Körperschaftsteuer", k.koerperschaftsteuer],
      ["Schon einbehalten oder vorausgezahlt", k.anrechenbareKapitalertragsteuer + k.vorauszahlungenKoerperschaftsteuer],
      erstattung(k.erstattungKoerperschaftsteuer),
      ["Soli", k.solidaritaetszuschlag],
      ["Schon einbehalten oder vorausgezahlt", k.anrechenbarerSolidaritaetszuschlag + k.vorauszahlungenSolidaritaetszuschlag],
      erstattung(k.erstattungSolidaritaetszuschlag),
      ["Verlustvortrag am Jahresende", k.verlustvortragJahresende],
    ]),
    ...rechnung("Gewerbesteuer", [
      ["Gewinn", g.gewinn],
      ["Kosten vor Beginn der Gewerbesteuer", g.kostenVorBeginn],
      ["Hinzurechnung Zinsen", g.hinzurechnungFinanzierung],
      ["Hinzurechnung Dividenden unter 15 %", g.hinzurechnungDividenden],
      ["Halbe Teilfreistellung der Fonds", g.teilfreistellungFonds ?? 0],
    ], [
      ["Gewerbeertrag vor Verlustabzug", g.ertragVorVerlustabzug],
      ["Verlustabzug", g.verlustabzug],
      ["Gewerbeertrag, abgerundet", g.gewerbeertragAbgerundet],
      ["Messbetrag", g.messbetrag],
      [`Gewerbesteuer bei Hebesatz ${g.hebesatzProzent} %`, g.gewerbesteuer],
      ["Vorauszahlungen", g.vorauszahlungen],
      erstattung(-g.nachzahlung),
      ["Verlustvortrag am Jahresende", g.verlustvortragJahresende],
    ]),
  ];
}

export function holdingText(a: Holdingabschluss): string {
  const { bilanz: b } = a;
  return [
    `Jahresabschluss und Steuern ${a.jahr}: ${a.firma}`,
    "",
    `${a.jahresergebnisCent >= 0 ? "Jahresüberschuss" : "Jahresfehlbetrag"}: ${alsText(Math.abs(a.jahresergebnisCent))}`,
    ...liste("Gerechnet mit diesen Annahmen:", a.annahmen.map((x) => `${x.thema}, gewählt „${x.gewaehlt}“: ${x.text}`)),
    ...eroeffnungText(a),
    ...rechnung(`Bilanz am 31.12.${a.jahr}: Vermögen`, posten(b.aktiva), [["Summe", b.summeCent]]),
    ...rechnung("Kapital und Schulden", posten(b.passiva), [["Summe", b.summeCent]]),
    ...liste("Davon:", [
      ...kapitalText(b),
      ...(b.davonVortragCent === null ? [] : [`Im Bilanzgewinn enthaltener Vortrag: ${alsText(b.davonVortragCent)}`]),
      ...(b.davonForderungenGegenGesellschafterCent === 0 ? [] : [`Forderungen gegen Gesellschafter: ${alsText(b.davonForderungenGegenGesellschafterCent)}`]),
      ...(b.davonVerbindlichkeitenGegenueberGesellschafterCent === 0 ? [] : [`Verbindlichkeiten gegenüber Gesellschaftern: ${alsText(b.davonVerbindlichkeitenGegenueberGesellschafterCent)}`]),
      ...a.ausstehendeEinlagen.map((e) => `Offene Einlage bei ${e.beteiligung}: ${alsText(e.offenCent)}, davon eingefordert und als Schuld gebucht ${alsText(e.eingefordertCent)}, nicht in der Bilanz ${alsText(e.nichtEingefordertCent)}`),
    ]),
    ...rechnung(`Gewinn- und Verlustrechnung ${zeitraum(a)}`, posten(a.guv), [
      [`17. ${a.jahresergebnisCent >= 0 ? "Jahresüberschuss" : "Jahresfehlbetrag"}`, a.jahresergebnisCent],
      ...(a.einstellungRuecklageCent === 0 ? [] : [["Davon in die gesetzliche Rücklage", a.einstellungRuecklageCent] as const]),
    ]),
    ...steueraufwandText(a),
    ...steuerbilanzText(a.steuerbilanz),
    ...depotText(a.depot),
    ...steuernText(a),
    ...umsatzsteuerText(a.umsatzsteuer),
    ...rechnung("Für das nächste Jahr", [], [
      ["Verfügbarer Gewinn für eine Ausschüttung", a.ausschuettbarerGewinnFolgejahrCent],
      ["Steuerliches Einlagekonto", a.steuerlichesEinlagekontoCent],
    ]),
    ...offenlegungText(a.offenlegung),
    ...liste(ANHANG[a.offenlegung.anhang], a.anhang),
    ...liste("Fristen:", a.fristen.map((f) => `${tagAlsText(f.bis)}: ${f.was}`)),
    "", "Ausfüllhilfe. „offen“ heißt: Die Zeile ist nicht am amtlichen Vordruck geprüft.",
    ...tabelle(["Vordruck", "Zeile", "Was", "Betrag"], a.ausfuellhilfe.map((e) => [e.vordruck, e.zeile ?? "offen", e.was, alsText(e.betragCent)]), [3]),
    ...liste("Hinweise:", a.hinweise),
    ...nichtUnterstuetzt(a.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
