import { istObjekt, leseBuchhaltung } from "../buchungen/lesen.ts";
import { FORMAT } from "../buchungen/format.ts";
import { leseJson } from "../buchungen/json.ts";
import { type Tag, jahrVon, keinWerktag, monatsende, naechsterWerktag, tag, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { ugRegelnGelten } from "../holding/steuern.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, leseBetrag, summe } from "../gemeinsam/geld.ts";
import { type Quelle, ladeWissen } from "../gemeinsam/wissen.ts";
import { berechneGmbh } from "../gmbh/abschluss.ts";
import { GMBH_FORMAT } from "../gmbh/format.ts";
import { GMBH_KONTEN } from "../gmbh/konten.ts";
import { leseAbschlussangaben } from "../gmbh/lesen.ts";
import { type Posten, type Saldo, berechneHolding } from "../holding/abschluss.ts";
import { depotbewertung } from "../holding/depot/format.ts";
import { HOLDING_FORMAT, type Holdinggesellschafter } from "../holding/format.ts";
import { type Konto, kontenplan } from "../holding/konten.ts";
import { EINLAGENFORDERUNG, NICHT_EINGEFORDERT, pruefeDeckung } from "../holding/einlagen.ts";
import { leseHolding } from "../holding/lesen.ts";
import type { Groessenklasse, Offenlegung } from "../holding/offenlegung.ts";
import { type Bilanzzeile, type Registerbilanz, mitDavon, mitNichtEingefordert, registerbilanz } from "./bilanz.ts";
import { type Dokumentblock, sichtbareZeichen } from "./dokument.ts";
import { type Anhangsangaben, type Einreichungsweg, HAFTUNGSARTEN, OFFENLEGUNG_NICHT_UNTERSTUETZT, type Offenlegungsdatei, PERSONENGRUPPEN, type Zweijahresbetrag } from "./format.ts";
import { leseOffenlegung } from "./lesen.ts";
import { type Abschlusszahlen, type Ergebnisverwendung, ergebnisverwendung, protokollText } from "./protokoll.ts";

/** Was beide Arten von Abschluss gemeinsam haben */
interface Quellabschluss {
  art: "gmbh" | "holding";
  jahr: number;
  sitz: string;
  rechtsform: "gmbh" | "ug";
  aktiva: Posten[];
  passiva: Posten[];
  summeCent: Cent;
  jahresergebnisCent: Cent;
  einstellungRuecklageCent: Cent;
  saldenliste: Saldo[];
  konten: Konto[];
  vorjahr: ReadonlyMap<string, Cent>;
  /** Nur im Gründungsjahr: erster Tag des Geschäftsjahres. Dann gibt es kein Vorjahr. */
  gruendung: Tag | null;
  offenlegung: Offenlegung;
  arbeitnehmer: number;
  stammkapitalCent: Cent;
  /** Nur die Beträge, die das Programm kennt. Darunter dürfen die Angaben nicht liegen. */
  forderungenGesellschafter: Zweijahresbetrag;
  schuldenGesellschafter: Zweijahresbetrag;
  /** nur Holding. `schuldetCent`: Darlehen und offene Zinsen dieser Person */
  gesellschafter: (Holdinggesellschafter & { schuldetCent: Cent })[] | null;
  offeneEinlagenCent: Cent;
  /** Was im Abschluss selbst offen ist. Hinterlegt wird erst der fertige. */
  offen: readonly string[];
  darlehen: boolean;
  /** nur Holding: Sätze zur Bewertung des Depots */
  depotbewertung: readonly string[];
}

export interface Einreichung {
  art: "offenlegung";
  jahr: number;
  firma: string;
  weg: Einreichungsweg;
  groessenklasse: Groessenklasse;
  /** Was eingereicht wird */
  umfang: "bilanz" | "bilanz-und-anhang";
  gruende: string[];
  frist: { tag: Tag; stand: "offen" | "abgelaufen" | "eingehalten" | "zu-spaet"; text: string };
  feststellungBis: Tag;
  /** Fertig zum Hochladen? Sonst der Grund, warum es noch keine Datei gibt */
  fehltNoch: string[];
  dokument: Dokumentblock[];
  kosten: { gebuehrCent: Cent; jahresgebuehrCent: Cent; umwandlungOhneUmsatzsteuerCent: Cent; zeichen: number; identifizierungCent: { ausweis: Cent; video: Cent } };
  ergebnisverwendung: Ergebnisverwendung | null;
  /** Vorlage für den Beschluss, null ohne „beschluss“ */
  protokoll: string | null;
  schritte: string[];
  hinweise: string[];
  offeneRechtsfragen: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

const ANLAGEN = "Hinter --anlage gehören die Dateien des Abschlusses: bei einer Holding die Holdingdatei, sonst Buchungsdatei und Abschlussdatei.";

function formatVon(inhalt: string): string {
  const daten = leseJson(inhalt);
  return istObjekt(daten) ? String(daten["format"]) : "";
}

const stammkapital = (salden: readonly Saldo[]): Cent => -(salden.find((s) => s.konto === "2000")?.saldoCent ?? 0);

/** Im Gründungsjahr beginnen die Konten mit der Eröffnung. Das ist kein Vorjahr und gehört nicht in dessen Spalte. */
const ohneVorjahr = (gruendung: { vertrag: Tag } | null, salden: ReadonlyMap<string, Cent>): Pick<Quellabschluss, "vorjahr" | "gruendung"> =>
  gruendung ? { vorjahr: new Map(), gruendung: gruendung.vertrag } : { vorjahr: salden, gruendung: null };

function ausHolding(inhalt: string): Quellabschluss {
  const h = leseHolding(inhalt);
  const a = berechneHolding(h);
  const vorher = (konten: string[]): Cent => summe(konten.map((k) => h.vorjahr.salden.get(k) ?? 0));
  const darlehen = (art: string): string[] => h.darlehen.filter((d) => d.art === art).map((d) => d.konto);
  const schuldet = (name: string): Cent => summe(h.darlehen.filter((d) => d.art === "an-gesellschafter" && d.gesellschafter === name)
    .map((d) => (a.saldenliste.find((s) => s.konto === d.konto)?.saldoCent ?? 0) + (leseBetrag(a.folgejahr.zinsenJahresbeginn[d.name] ?? "0,00") ?? 0)));
  return {
    art: "holding", jahr: h.jahr, sitz: h.gesellschaft.sitz, rechtsform: h.gesellschaft.rechtsform,
    aktiva: a.bilanz.aktiva, passiva: a.bilanz.passiva, summeCent: a.bilanz.summeCent, jahresergebnisCent: a.jahresergebnisCent, einstellungRuecklageCent: a.einstellungRuecklageCent,
    saldenliste: a.saldenliste, konten: [...kontenplan(h).values()], ...ohneVorjahr(h.gruendung, h.vorjahr.salden), offenlegung: a.offenlegung, arbeitnehmer: 0, stammkapitalCent: stammkapital(a.saldenliste),
    forderungenGesellschafter: { jahr: a.bilanz.davonForderungenGegenGesellschafterCent, vorjahr: vorher([...darlehen("an-gesellschafter"), "1310"]) },
    schuldenGesellschafter: { jahr: a.bilanz.davonVerbindlichkeitenGegenueberGesellschafterCent, vorjahr: vorher([...darlehen("vom-gesellschafter"), "2310"]) },
    gesellschafter: h.gesellschaft.gesellschafter.map((g) => ({ ...g, schuldetCent: schuldet(g.name) })), offeneEinlagenCent: summe(a.ausstehendeEinlagen.map((e) => e.nichtEingefordertCent)), offen: a.offen,
    darlehen: a.bilanz.davonVerbindlichkeitenGegenueberGesellschafterCent !== 0, depotbewertung: h.depot ? depotbewertung(h.depot) : [],
  };
}

function ausGmbh(buchungen: string, angaben: string): Quellabschluss {
  const { buchhaltung } = leseBuchhaltung(buchungen);
  const a = leseAbschlussangaben(angaben);
  const g = berechneGmbh(buchhaltung, a);
  return {
    art: "gmbh", jahr: g.jahr, sitz: a.sitz, rechtsform: buchhaltung.firma.rechtsform === "ug" ? "ug" : "gmbh",
    aktiva: g.bilanz.aktiva, passiva: g.bilanz.passiva, summeCent: g.bilanz.summeCent, jahresergebnisCent: g.jahresergebnisCent, einstellungRuecklageCent: g.einstellungRuecklageCent,
    saldenliste: g.saldenliste, konten: [...GMBH_KONTEN.values()], ...ohneVorjahr(a.gruendung, a.vorjahr.salden), offenlegung: g.offenlegung, arbeitnehmer: a.arbeitnehmer, stammkapitalCent: stammkapital(g.saldenliste),
    forderungenGesellschafter: { jahr: 0, vorjahr: 0 },
    schuldenGesellschafter: { jahr: g.bilanz.davonVerbindlichkeitenGegenueberGesellschafterCent, vorjahr: a.vorjahr.salden.get("2300") ?? 0 },
    gesellschafter: null, offeneEinlagenCent: 0, offen: [], darlehen: a.darlehen.some((d) => d.art !== "kaution" && d.jahresende !== 0), depotbewertung: [],
  };
}

function liesAbschluss(anlagen: readonly string[]): Quellabschluss {
  const formate = anlagen.map(formatVon);
  const eine = (format: string): string | undefined => (formate.filter((f) => f === format).length === 1 ? anlagen[formate.indexOf(format)] : undefined);
  const [holding, buchungen, angaben] = [eine(HOLDING_FORMAT), eine(FORMAT), eine(GMBH_FORMAT)];
  if (anlagen.length === 1 && holding !== undefined) return ausHolding(holding);
  if (anlagen.length === 2 && buchungen !== undefined && angaben !== undefined) return ausGmbh(buchungen, angaben);
  throw new SteuernFehler(ANLAGEN);
}

/** Alle üblichen Abkürzungen von „Gesellschaft mit beschränkter Haftung“, z. B. „mbH“, „G.m.b.H.“, „Ges.m.b.H.“ (§ 4 GmbHG) */
const GMBH_ZUSATZ = /(?<!\p{L})(?:gg|g|ges)?\.?\s*m\.?\s*b\.?\s*h(?!\p{L})|gesellschaft\s+mit\s+beschränkter\s+haftung/iu;
const UG_ZUSATZ = /haftungsbeschränkt/i;

const gleich = (a: string, b: string): boolean => a.trim().toLocaleLowerCase("de") === b.trim().toLocaleLowerCase("de");

/** Widersprüche zwischen Offenlegungsdatei und Abschluss. Alle auf einmal, damit der Mensch nicht mehrmals suchen muss. */
function pruefeZusammenhang(d: Offenlegungsdatei, q: Quellabschluss, mitAnhang: boolean): void {
  const fehler: string[] = [];
  if (d.jahr !== q.jahr) throw new SteuernFehler(`Die Offenlegungsdatei ist für ${d.jahr}, der Abschluss für ${q.jahr}.`);
  if (!gleich(d.sitz, q.sitz)) fehler.push(`Der Sitz ist „${d.sitz}“, im Abschluss steht „${q.sitz}“.`);
  const name = d.firma.normalize("NFC");
  // Ab dem Mindeststammkapital ist sie eine GmbH, darf ihren Namen als UG aber behalten (§ 5a Abs. 5 GmbHG).
  const nurUg = q.stammkapitalCent < ladeWissen("jahresabschluss", d.jahr).wert("mindeststammkapital");
  if (!UG_ZUSATZ.test(name) && (nurUg || !GMBH_ZUSATZ.test(name))) {
    fehler.push(nurUg
      ? "„firma“ braucht den Zusatz „UG (haftungsbeschränkt)“ oder „Unternehmergesellschaft (haftungsbeschränkt)“ (§ 5a Abs. 1 GmbHG)."
      : "„firma“ muss genau so lauten wie im Handelsregister, mit „GmbH“, „mbH“ oder „Gesellschaft mit beschränkter Haftung“ (§ 4 GmbHG). Wer als UG begonnen hat, darf „UG (haftungsbeschränkt)“ behalten.");
  }
  const { ergebnis } = q.offenlegung;
  if (d.weg === "hinterlegen" && ergebnis === "offenlegen") fehler.push(`Hinterlegen ist nicht erlaubt: ${q.offenlegung.gruende.join(" ")} Möglich ist „veroeffentlichen“.`);
  if (d.weg === "hinterlegen" && ergebnis === "nicht-eindeutig") fehler.push(`Ob Hinterlegen erlaubt ist, steht nicht fest: ${q.offenlegung.gruende.join(" ")} Das Programm bereitet dann nur „veroeffentlichen“ vor. Bitte fachlich klären lassen.`);
  if (mitAnhang && d.anhang === null) {
    fehler.push(ergebnis === "nicht-eindeutig"
      ? `„anhang“ fehlt. Er ist nötig, weil nicht feststeht, ob die Gesellschaft eine Kleinstgesellschaft ist: ${q.offenlegung.gruende.join(" ")}`
      : "„anhang“ fehlt. Diese Gesellschaft braucht einen Anhang (§ 264 Abs. 1, § 326 Abs. 1 HGB).");
  }
  if (!mitAnhang && d.anhang !== null) fehler.push("„anhang“ ist hier nicht nötig: Bei einer Kleinstgesellschaft reichen die Angaben unter der Bilanz. Bitte weglassen, damit nicht mehr öffentlich wird als nötig.");
  const mindestens = (feld: string, angegeben: Zweijahresbetrag, bekannt: Zweijahresbetrag): void => {
    if (angegeben.jahr < bekannt.jahr || angegeben.vorjahr < bekannt.vorjahr) fehler.push(`„${feld}“ ist zu niedrig. Im Abschluss stehen schon ${alsText(bekannt.jahr)} und im Vorjahr ${alsText(bekannt.vorjahr)}.`);
  };
  mindestens("forderungenGegenGesellschafter", d.forderungenGegenGesellschafter, q.forderungenGesellschafter);
  mindestens("schuldenGegenueberGesellschaftern", d.schuldenGegenueberGesellschaftern, q.schuldenGesellschafter);
  for (const g of q.gesellschafter ?? []) {
    if (g.schuldetCent <= 0 || d.kredite.length > 0 || !d.geschaeftsfuehrung.some((n) => gleich(n, g.name))) continue;
    fehler.push(`${g.name} führt die Geschäfte und schuldet der Gesellschaft ${alsText(g.schuldetCent)}. Ein Kredit an die Geschäftsführung gehört in „kredite“ (§ 285 Nr. 9 Buchst. c HGB).`);
  }
  if (q.gruendung !== null) {
    for (const feld of ["forderungenUeberEinJahr", "schuldenUeberEinJahr", "forderungenGegenGesellschafter", "schuldenGegenueberGesellschaftern"] as const) {
      if (d[feld].vorjahr !== 0) fehler.push(`„${feld}“: Im Jahr der Gründung gibt es kein Vorjahr. „vorjahr“ muss "0,00" sein.`);
    }
  }
  const schulden = summe(q.passiva.filter((p) => p.posten.startsWith("C")).map((p) => p.betragCent));
  if (d.anhang) {
    if (d.anhang.schuldenUeberFuenfJahre > d.schuldenUeberEinJahr.jahr) fehler.push("„schuldenUeberFuenfJahre“ ist höher als „schuldenUeberEinJahr“.");
    if (summe(d.anhang.gesicherteSchulden.map((s) => s.betrag)) > schulden) fehler.push("„gesicherteSchulden“ sind zusammen höher als alle Verbindlichkeiten in der Bilanz.");
  }
  const [erster, ...weitere] = q.gesellschafter ?? [];
  if (erster && d.beschluss) {
    const genannt = d.beschluss.gesellschafter;
    const passt = genannt.length === weitere.length + 1 && [erster, ...weitere].every((g) => genannt.some((x) => gleich(x.name, g.name) && (g.anteil === null || x.anteil === g.anteil)));
    if (!passt) {
      fehler.push(weitere.length === 0
        ? `In der Holdingdatei ist ${erster.name} der einzige Gesellschafter. „beschluss“ nennt andere.`
        : `In der Holdingdatei sind die Gesellschafter ${[erster, ...weitere].map((g) => `${g.name} (${alsText(g.anteil ?? 0)})`).join(", ")}. „beschluss“ nennt andere Namen oder Anteile.`);
    }
  }
  if (fehler.length > 0) throw new SteuernFehler(fehler);
}

const betrag = (cent: Cent): string => alsText(cent).replace(/ €$/, "");

function bilanztabelle(titel: string, zeilen: readonly Bilanzzeile[], gesamt: Zweijahresbetrag, jahr: number, mitVorjahr: boolean): Dokumentblock {
  const spalten = (jetzt: string, vorher: string): string[] => (mitVorjahr ? [jetzt, vorher] : [jetzt]);
  return {
    art: "tabelle", betraege: true,
    zeilen: [
      { zellen: [titel, ...spalten(`31.12.${jahr} EUR`, `31.12.${jahr - 1} EUR`)], fett: true },
      ...zeilen.map((z) => ({ zellen: [z.ebene === "vorspalte" ? z.text : z.ebene === "davon" ? `davon ${z.text}` : `${z.posten.split(".").at(-1)}. ${z.text}`, ...spalten(betrag(z.jahr), betrag(z.vorjahr))], fett: z.ebene === 1 })),
      { zellen: ["Bilanzsumme", ...spalten(betrag(gesamt.jahr), betrag(gesamt.vorjahr))], fett: true },
    ],
  };
}

function haftungstexte(d: Offenlegungsdatei): string[] {
  if (d.haftungen.length === 0) return ["Haftungsverhältnisse nach § 251 HGB bestehen nicht."];
  return d.haftungen.map((h) => `${HAFTUNGSARTEN[h.art]}: ${alsText(h.betrag)}. ${h.sicherheit === null ? "Sicherheiten sind dafür nicht gegeben." : `Gegebene Sicherheit: ${h.sicherheit}.`}${h.gegenueberVerbundenen ? " Die Verpflichtung besteht gegenüber verbundenen oder assoziierten Unternehmen." : ""}${h.altersversorgung ? " Sie betrifft die Altersversorgung." : ""}${h.fuerOrgane ? " Sie besteht zugunsten von Mitgliedern der Geschäftsführung, des Aufsichtsrats oder des Beirats." : ""}`);
}

function kredittexte(d: Offenlegungsdatei): string[] {
  if (d.kredite.length === 0) return ["Vorschüsse und Kredite an Mitglieder der Geschäftsführung, eines Aufsichtsrats oder eines Beirats bestehen nicht."];
  return d.kredite.map((k) => `Vorschüsse und Kredite an ${PERSONENGRUPPEN[k.an]}: ${alsText(k.betrag)}. Zinssatz: ${k.zinssatz}. Bedingungen: ${k.bedingungen}. Im Geschäftsjahr zurückgezahlt: ${alsText(k.zurueckgezahlt)}, erlassen: ${alsText(k.erlassen)}.`);
}

/** § 285 Nr. 3a HGB: Gesamtbetrag, davon Altersversorgung und verbundene Unternehmen jeweils gesondert */
function verpflichtungstexte(v: Anhangsangaben["verpflichtungen"]): string[] {
  if (v.length === 0) return [];
  const gesamt = (liste: Anhangsangaben["verpflichtungen"]): Cent => summe(liste.map((x) => x.betrag));
  const davon = (text: string, cent: Cent): string[] => (cent === 0 ? [] : [`Davon ${text}: ${alsText(cent)}.`]);
  return [
    `Gesamtbetrag der sonstigen finanziellen Verpflichtungen, die nicht in der Bilanz stehen: ${alsText(gesamt(v))}.`,
    ...davon("für die Altersversorgung", gesamt(v.filter((x) => x.altersversorgung))),
    ...davon("gegenüber verbundenen oder assoziierten Unternehmen", gesamt(v.filter((x) => x.gegenueberVerbundenen))),
    `Im Einzelnen: ${v.map((x) => `${x.was}, ${alsText(x.betrag)}`).join("; ")}.`,
  ];
}

/** Bewertung so, wie „gmbh“ und „holding“ rechnen. Weicht etwas ab, bricht die Frage „andereMethoden“ ab. */
function bewertungstexte(q: Quellabschluss, b: Registerbilanz): string[] {
  const aktiv = (...posten: string[]): boolean => b.aktiva.some((z) => posten.includes(z.posten));
  const passiv = (posten: string): boolean => b.passiva.some((z) => z.posten === posten);
  return [
    "Die Bewertung geht davon aus, dass die Gesellschaft weitergeführt wird." + (q.gruendung === null ? " Die Methoden sind dieselben wie im Vorjahr." : ""),
    ...(aktiv("A.I", "A.II") ? ["Immaterielle Anlagen und Sachanlagen sind zu Anschaffungskosten bewertet, abnutzbare vermindert um lineare Abschreibungen."] : []),
    ...(q.art === "gmbh" && q.saldenliste.some((s) => s.konto === "6110") ? ["Geringwertige Anlagen sind im Jahr des Kaufs voll abgeschrieben."] : []),
    ...(aktiv("A.III") ? ["Finanzanlagen sind zu Anschaffungskosten bewertet, bei voraussichtlich dauernder Wertminderung mit dem niedrigeren Wert."] : []),
    ...q.depotbewertung.map((satz) => `${satz}.`.replace(/\.\.$/, ".")),
    ...(aktiv("B.I") ? ["Vorräte sind zu Anschaffungskosten oder zum niedrigeren Marktwert bewertet."] : []),
    ...(aktiv("B.II", "B.IV") ? [`Forderungen, sonstige Vermögensgegenstände${q.depotbewertung.length > 0 ? " ohne Kryptowerte" : ""} und Guthaben sind zum Nennwert bewertet.`] : []),
    ...(passiv("B") ? ["Rückstellungen sind in Höhe des Betrags angesetzt, der nach vernünftiger kaufmännischer Beurteilung nötig ist."] : []),
    ...(passiv("C") ? ["Verbindlichkeiten sind mit dem Erfüllungsbetrag angesetzt."] : []),
  ];
}

function anhangbloecke(d: Offenlegungsdatei, q: Quellabschluss, b: Registerbilanz): Dokumentblock[] {
  const a = d.anhang;
  if (!a) return [];
  const jahre = ladeWissen("offenlegung", d.jahr).wert("langeLaufzeit");
  const absatz = (text: string): Dokumentblock => ({ art: "absatz", text });
  return [
    { art: "titel", text: `Anhang zum 31.12.${d.jahr}` },
    { art: "abschnitt", text: "Bilanzierung und Bewertung" },
    ...bewertungstexte(q, b).map(absatz),
    { art: "abschnitt", text: "Verbindlichkeiten" },
    absatz(a.schuldenUeberFuenfJahre === 0 ? `Verbindlichkeiten mit einer Restlaufzeit von mehr als ${jahre} Jahren bestehen nicht.` : `Verbindlichkeiten mit einer Restlaufzeit von mehr als ${jahre} Jahren: ${alsText(a.schuldenUeberFuenfJahre)}.`),
    ...(a.gesicherteSchulden.length === 0 ? [absatz("Durch Pfandrechte oder ähnliche Rechte gesicherte Verbindlichkeiten bestehen nicht.")]
      : [absatz(`Durch Pfandrechte oder ähnliche Rechte gesicherte Verbindlichkeiten: ${alsText(summe(a.gesicherteSchulden.map((s) => s.betrag)))}.`), ...a.gesicherteSchulden.map((s) => absatz(`Davon ${alsText(s.betrag)}, Sicherheit: ${s.sicherheit}.`))]),
    { art: "abschnitt", text: "Haftung und sonstige finanzielle Verpflichtungen" },
    ...haftungstexte(d).map(absatz),
    ...verpflichtungstexte(a.verpflichtungen).map(absatz),
    { art: "abschnitt", text: "Weitere Angaben" },
    absatz(`Durchschnittliche Zahl der Arbeitnehmer im Geschäftsjahr: ${q.arbeitnehmer}.`),
    ...kredittexte(d).map(absatz),
    ...a.weitere.map(absatz),
  ];
}

function baueDokument(d: Offenlegungsdatei, q: Quellabschluss, b: Registerbilanz, mitAnhang: boolean): Dokumentblock[] {
  const zeile = (...zellen: string[]) => ({ zellen, fett: false });
  const offen = (t: Tag | null): string => (t === null ? "[TT.MM.JJJJ]" : tagAlsText(t));
  return [
    { art: "titel", text: `Jahresabschluss zum 31.12.${d.jahr}` },
    { art: "tabelle", betraege: false, zeilen: [
      { zellen: ["Gesellschaft", d.firma], fett: true },
      zeile("Sitz", d.sitz), zeile("Registergericht", d.registergericht), zeile("Registernummer", d.registernummer), zeile("Geschäftsjahr", `${tagAlsText(q.gruendung ?? tag(d.jahr, 1, 1))} bis 31.12.${d.jahr}`),
    ] },
    { art: "titel", text: `Bilanz zum 31.12.${d.jahr}` },
    bilanztabelle("Aktiva", b.aktiva, b.summe, d.jahr, q.gruendung === null),
    bilanztabelle("Passiva", b.passiva, b.summe, d.jahr, q.gruendung === null),
    ...(mitAnhang ? anhangbloecke(d, q, b) : [
      { art: "abschnitt" as const, text: "Angaben unter der Bilanz" },
      ...[...haftungstexte(d), ...kredittexte(d)].map((text) => ({ art: "absatz" as const, text })),
    ]),
    { art: "abschnitt", text: "Feststellung und Unterzeichnung" },
    { art: "absatz", text: `Der Jahresabschluss wurde am ${offen(d.festgestelltAm)} festgestellt.` },
    { art: "absatz", text: `Unterzeichnet am ${offen(d.unterzeichnetAm)} von der Geschäftsführung: ${d.geschaeftsfuehrung.join(", ")}.` },
  ];
}

function berechneFrist(d: Offenlegungsdatei, q: Quellabschluss, heute: Tag): Einreichung["frist"] {
  const bis = q.offenlegung.frist;
  const w = ladeWissen("jahresabschluss", d.jahr);
  const spaet = `Das Bundesamt für Justiz kann ein Ordnungsgeld von ${alsText(w.wert("ordnungsgeldMindest"))} bis ${alsText(w.wert("ordnungsgeldHoechst"))} androhen. Nach der Androhung bleiben ${w.wert("ordnungsgeldNachfrist")} Wochen zum Nachholen. Kommt der Abschluss erst danach, aber noch vor der Entscheidung, sinkt das Ordnungsgeld auf ${alsText(ladeWissen("offenlegung", d.jahr).wert(d.weg === "hinterlegen" ? "ordnungsgeldKleinstHerabgesetzt" : "ordnungsgeldKleinHerabgesetzt"))} (§ 335 Abs. 1 und 4 HGB).`;
  const kein = keinWerktag(bis);
  const vielleicht = (am: Tag): string => (kein && am <= naechsterWerktag(bis) ? ` Dieser Tag war ein ${kein}. Ob sich die Frist dann auf den ${tagAlsText(naechsterWerktag(bis))} verschiebt, ist nicht belegt.` : "");
  if (d.uebermitteltAm !== null) {
    return d.uebermitteltAm <= bis
      ? { tag: bis, stand: "eingehalten", text: `Übermittelt am ${tagAlsText(d.uebermitteltAm)}, die Frist endete am ${tagAlsText(bis)}. Es zählt der Tag der Übermittlung (§ 325 Abs. 4 HGB).` }
      : { tag: bis, stand: "zu-spaet", text: `Übermittelt am ${tagAlsText(d.uebermitteltAm)}, die Frist endete schon am ${tagAlsText(bis)}.${vielleicht(d.uebermitteltAm)} ${spaet}` };
  }
  const tage = tageZwischen(heute, bis);
  if (tage < 0) return { tag: bis, stand: "abgelaufen", text: `Die Frist ist am ${tagAlsText(bis)} abgelaufen.${vielleicht(heute)} Reich den Abschluss so bald wie möglich ein. ${spaet}` };
  return {
    tag: bis, stand: "offen",
    text: `Spätestens am ${tagAlsText(bis)}, ${tage === 0 ? "also heute" : tage === 1 ? "noch ein Tag" : `noch ${tage} Tage`}.${kein ? ` Der Tag ist ein ${kein}. Dass sich die Frist dann verschiebt, ist nicht belegt. Reich vorher ein.` : ""} Eine Fristverlängerung gibt es nicht.`,
  };
}

function baueSchritte(d: Offenlegungsdatei, mitAnhang: boolean): string[] {
  const hinterlegen = d.weg === "hinterlegen";
  return [
    ...(d.festgestelltAm === null ? ["Die Gesellschafter stellen den vollständigen Abschluss fest, auch mit Gewinn- und Verlustrechnung. Die Vorlage für das Protokoll schreibt --protokoll. Danach „festgestelltAm“ eintragen."] : []),
    ...(d.unterzeichnetAm === null ? ["Alle Geschäftsführer unterschreiben den vollständigen Abschluss mit Datum. Danach „unterzeichnetAm“ eintragen."] : []),
    "Registrier dich auf www.publikations-plattform.de und identifizier dich dort. Das ist einmal für jeden Menschen nötig, der übermittelt. Mach das früh, nicht erst am letzten Tag.",
    `Leg dort einen Auftrag an: Jahresabschluss ${hinterlegen ? "hinterlegen" : "veröffentlichen"}, Geschäftsjahr ${d.jahr}.`,
    `Lad die RTF-Datei hoch oder trag ${mitAnhang ? "Bilanz und Anhang" : "die Bilanz"} in das Formular im Browser ein, wenn es angeboten wird. Das Formular spart die Umwandlungskosten.`,
    ...(hinterlegen ? ["Bestätige dort selbst, dass die Gesellschaft an den maßgeblichen Stichtagen zwei der drei Grenzen für Kleinstgesellschaften einhält (§ 326 Abs. 2 HGB)."] : []),
    "Prüf die Vorschau und die angezeigten Kosten und schick den Auftrag selbst ab. Protokoll und Gewinn- und Verlustrechnung lädst du nicht hoch.",
    "Sieh später unter „Meine Daten“ bei den Aufträgen nach. Ist der Abschluss eingestellt, lad dort den Beleg als PDF herunter und leg ihn in deinen Steuerordner. Trag „uebermitteltAm“ ein.",
  ];
}

function sammleHinweise(d: Offenlegungsdatei, q: Quellabschluss, mitAnhang: boolean, feststellungBis: Tag, heute: Tag): string[] {
  const ausschuettung = d.beschluss?.ausschuettung ?? 0;
  return [
    "Die Datei ersetzt nicht den vollständigen Jahresabschluss. Den unterschreibt die Geschäftsführung, mit Gewinn- und Verlustrechnung. Er bleibt in deinen Unterlagen.",
    q.gruendung === null
      ? `Vergleiche die Spalte 31.12.${d.jahr - 1} mit der Bilanz, die für ${d.jahr - 1} festgestellt wurde.`
      : "Im Jahr der Gründung gibt es kein Vorjahr, deshalb steht in der Bilanz nur eine Spalte. Die Eröffnungsbilanz gehört nicht zu den Unterlagen: Eingereicht wird der festgestellte Jahresabschluss (§ 325 Abs. 1 Satz 1 Nr. 1, § 242 Abs. 3 HGB).",
    ...(d.festgestelltAm === null && heute > feststellungBis ? [`Feststellen mussten die Gesellschafter bis ${tagAlsText(feststellungBis)} (§ 42a Abs. 2 GmbHG). Holt das gleich nach. Ohne Feststellung hält auch das Einreichen die Frist nicht ein.`] : []),
    ...(d.festgestelltAm !== null && d.festgestelltAm > feststellungBis ? [`Festgestellt wurde erst am ${tagAlsText(d.festgestelltAm)}, nach der Frist am ${tagAlsText(feststellungBis)} (§ 42a Abs. 2 GmbHG). Die Frist für das Unternehmensregister ändert das nicht.`] : []),
    ...(q.offenlegung.ergebnis === "nicht-eindeutig" ? ["Ob Hinterlegen reichen würde, ist nicht eindeutig. Diese Datei zeigt deshalb mehr: Bilanz mit römischen Zahlen und Anhang."] : []),
    ...(q.darlehen && d.schuldenUeberEinJahr.jahr === 0 ? ["Es gibt Darlehen, aber keine Schulden mit mehr als einem Jahr Restlaufzeit. Prüf das am Tilgungsplan und am Vertrag."] : []),
    ...(mitAnhang && q.offeneEinlagenCent > 0 && d.anhang?.verpflichtungen.length === 0 ? [`Bei Beteiligungen sind ${alsText(q.offeneEinlagenCent)} Einlage noch nicht eingefordert und stehen nicht in der Bilanz. Ist das für die Finanzlage wichtig, gehört es in „verpflichtungen“ (§ 285 Nr. 3a HGB).`] : []),
    ...(mitAnhang ? ["Angaben zur Gewinn- und Verlustrechnung fehlen hier, das ist erlaubt (§ 326 Abs. 1 Satz 2 HGB). In den Anhang des vollständigen Abschlusses gehören auch ungewöhnlich hohe oder seltene Erträge und Aufwendungen (§ 285 Nr. 31 HGB)."] : []),
    ...(d.weg === "veroeffentlichen" ? ["Nach dem Veröffentlichen kann jeder die Unterlagen lesen, auch die Namen darin."] : []),
    ...(d.weg === "veroeffentlichen" && !mitAnhang ? ["Hinterlegen würde hier reichen. Ist erst veröffentlicht, lässt sich das nicht mehr in eine Hinterlegung ändern (§ 2 der Nutzungsbedingungen)."] : []),
    ...(d.beschluss ? ["Die Vorlage für den Beschluss enthält keine Entlastung: Über die eigene Entlastung darf niemand abstimmen (§ 47 Abs. 4 GmbHG). Lies vorher den Gesellschaftsvertrag."] : []),
    ...(ausschuettung > 0 ? [
      "Bei einer Ausschüttung behält die Gesellschaft in der Regel Kapitalertragsteuer ein und meldet und zahlt sie am Tag der Auszahlung (§ 44 Abs. 1 EStG). Das rechnet „ausschuettung“, mit Steuerbescheinigung für die Gesellschafter.",
      "Die Geschäftsführung muss vor der Auszahlung prüfen, ob die Gesellschaft danach noch alles bezahlen kann und das Stammkapital erhalten bleibt (§ 30 GmbHG, § 15b InsO).",
      ...(q.art === "gmbh" ? ["Der Abschluss für das Jahr der Auszahlung braucht die Ausschüttung in der Abschlussdatei, unter „ausschuettungen“."] : []),
    ] : []),
  ];
}

/** Bereitet Hinterlegen oder Veröffentlichen vor. `anlagen` sind die Dateien des Abschlusses, er wird neu gerechnet. */
export function bereiteOffenlegungVor(inhalt: string, anlagen: readonly string[], heute: Tag): Einreichung {
  const d = leseOffenlegung(inhalt, heute);
  const q = liesAbschluss(anlagen);
  const kleinst = q.offenlegung.groessenklasse === "kleinst";
  const mitAnhang = !kleinst;
  pruefeZusammenhang(d, q, mitAnhang);
  const w = ladeWissen("offenlegung", d.jahr);
  const abschlusswissen = ladeWissen("jahresabschluss", d.jahr);

  const b = registerbilanz({
    aktiva: q.aktiva, passiva: q.passiva, summeCent: q.summeCent, konten: q.konten, vorjahr: q.vorjahr,
    tiefe: kleinst ? "buchstaben" : "roemisch", mitRuecklage: q.einstellungRuecklageCent > 0,
  });
  const schulden = b.passiva.find((z) => z.posten === "C") ?? { jahr: 0, vorjahr: 0 };
  const saldo = (konto: string): Cent => -(q.saldenliste.find((s) => s.konto === konto)?.saldoCent ?? 0);
  b.aktiva = mitDavon(b.aktiva, kleinst ? "B" : "B.II", [
    { text: "Forderungen mit einer Restlaufzeit von mehr als einem Jahr", ...d.forderungenUeberEinJahr },
    { text: "Forderungen gegen Gesellschafter", ...d.forderungenGegenGesellschafter },
    { text: "eingeforderte, noch nicht eingezahlte Einlagen", jahr: 0 - saldo(EINLAGENFORDERUNG), vorjahr: q.vorjahr.get(EINLAGENFORDERUNG) ?? 0 },
  ], { text: "Forderungen und sonstige Vermögensgegenstände", ...b.forderungen });
  const nichtEingefordert = { jahr: 0 - saldo(NICHT_EINGEFORDERT), vorjahr: 0 - (q.vorjahr.get(NICHT_EINGEFORDERT) ?? 0) };
  const betrag = d.beschluss?.ausschuettung ?? 0;
  const ungedeckt = betrag > 0 ? pruefeDeckung(summe(["2010", "2015", "2020"].map(saldo)) + q.jahresergebnisCent - q.einstellungRuecklageCent - betrag, nichtEingefordert.jahr) : null;
  if (ungedeckt) throw new SteuernFehler(`beschluss: ${ungedeckt}`);
  b.passiva = mitNichtEingefordert(b.passiva, { jahr: q.stammkapitalCent, vorjahr: q.vorjahr.get("2000") ?? 0 }, nichtEingefordert);
  b.passiva = mitDavon(b.passiva, "C", [
    { text: "mit einer Restlaufzeit bis zu einem Jahr", jahr: Math.max(schulden.jahr - d.schuldenUeberEinJahr.jahr, 0), vorjahr: Math.max(schulden.vorjahr - d.schuldenUeberEinJahr.vorjahr, 0) },
    { text: "mit einer Restlaufzeit von mehr als einem Jahr", ...d.schuldenUeberEinJahr },
    { text: "gegenüber Gesellschaftern", ...d.schuldenGegenueberGesellschaftern },
  ]);
  // Steht in der Bilanz ein Bilanzgewinn, gehört der enthaltene Vortrag dazu (§ 268 Abs. 1 Satz 2 HGB).
  if (!kleinst && q.einstellungRuecklageCent > 0) {
    const vortrag = { jahr: saldo("2020"), vorjahr: q.vorjahr.get("2020") ?? 0 };
    if (vortrag.jahr !== 0 || vortrag.vorjahr !== 0) {
      b.passiva = b.passiva.flatMap((z): Bilanzzeile[] => (z.posten === "A.IV" ? [z, { posten: "", ebene: "davon", text: vortrag.jahr < 0 || vortrag.vorjahr < 0 ? "Gewinnvortrag oder Verlustvortrag" : "Gewinnvortrag", ...vortrag }] : [z]));
    }
  }

  const zahlen: Abschlusszahlen = {
    bilanzsummeCent: q.summeCent, jahresergebnisCent: q.jahresergebnisCent, vortragCent: saldo("2020"), gesetzlicheRuecklageCent: q.einstellungRuecklageCent, stammkapitalCent: q.stammkapitalCent,
  };
  const auszahlungAm = d.beschluss?.auszahlungAm ?? null;
  if (auszahlungAm !== null && jahrVon(auszahlungAm) > d.jahr + 1 && ugRegelnGelten(q.rechtsform, q.stammkapitalCent, d.jahr)) {
    throw new SteuernFehler(`Die Ausschüttung einer UG aus dem Abschluss ${d.jahr} erst ${jahrVon(auszahlungAm)} wird hier nicht unterstützt: Ein Verlust in der Zwischenzeit kann den Gewinn schon verbraucht haben (§ 5a Abs. 3 GmbHG). Das prüft „ausschuettung“.`);
  }
  const verwendung = ergebnisverwendung(d, zahlen);
  const dokument = baueDokument(d, q, b, mitAnhang);
  const zeichen = sichtbareZeichen(dokument);
  const feststellungBis = monatsende(tag(d.jahr, 12, 31), abschlusswissen.wert("feststellungKlein"));
  return {
    art: "offenlegung",
    jahr: d.jahr,
    firma: d.firma,
    weg: d.weg,
    groessenklasse: q.offenlegung.groessenklasse,
    umfang: mitAnhang ? "bilanz-und-anhang" : "bilanz",
    gruende: q.offenlegung.gruende,
    frist: berechneFrist(d, q, heute),
    feststellungBis,
    fehltNoch: [
      ...q.offen,
      ...(d.festgestelltAm === null ? ["Der Abschluss ist noch nicht festgestellt. Vorher eingereicht, hält er die Frist nicht ein (§ 325 Abs. 1 HGB)."] : []),
      ...(d.unterzeichnetAm === null ? ["Der Abschluss ist noch nicht unterschrieben (§ 245 HGB)."] : []),
    ],
    dokument,
    kosten: {
      // Die Gebühr hängt an der Größe, nicht am Weg. Steht die Größe nicht fest, gilt die höhere.
      gebuehrCent: abschlusswissen.wert(kleinst ? "gebuehrOffenlegungKleinst" : "gebuehrOffenlegungKlein"),
      jahresgebuehrCent: w.wert("jahresgebuehr"),
      umwandlungOhneUmsatzsteuerCent: anteil(zeichen, Math.round(w.wert("umwandlungJeZeichen") * 100), 100),
      zeichen,
      identifizierungCent: { ausweis: w.wert("identifizierungAusweis"), video: w.wert("identifizierungVideo") },
    },
    ergebnisverwendung: verwendung,
    protokoll: verwendung ? protokollText(d, zahlen, verwendung) : null,
    schritte: d.uebermitteltAm === null ? baueSchritte(d, mitAnhang) : ["Leg den PDF-Beleg in deinen Steuerordner, wenn er noch fehlt. Du findest ihn auf der Plattform unter „Meine Daten“ bei den Aufträgen, sobald der Abschluss eingestellt ist."],
    hinweise: sammleHinweise(d, q, mitAnhang, feststellungBis, heute),
    // „vergleichAmErstenStichtag“ betrifft nur das Gründungsjahr.
    offeneRechtsfragen: Object.entries(w.datei.werte).filter(([name, x]) => x.status === "offen" && (q.gruendung !== null || name !== "vergleichAmErstenStichtag")).map(([, x]) => `${x.text}.`),
    quellen: Object.values(w.datei.quellen),
    nichtUnterstuetzt: OFFENLEGUNG_NICHT_UNTERSTUETZT,
  };
}
