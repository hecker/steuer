import { type Buchhaltung, FORMAT } from "../buchungen/format.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt, leseBuchhaltung } from "../buchungen/lesen.ts";
import { type Euer, berechneEuer } from "../euer/euer.ts";
import { type Tag, jahrVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsEingabe, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { abgerundet, gewerbesteuer as gewerbesteuerVon } from "../holding/steuern.ts";
import { fristSteuererklaerungen } from "../ueberblick/ueberblick.ts";
import { type AnlageV, berechneAnlageV } from "../vermietung/anlagev.ts";
import { VERMIETUNG_FORMAT } from "../vermietung/format.ts";
import { leseVermietung } from "../vermietung/lesen.ts";
import { type Beteiligter, FESTSTELLUNG_NICHT_UNTERSTUETZT, type FeststellungArt, type Feststellungsangaben, type Gemeinschaft, SONDERKOSTEN } from "./format.ts";

/** Woraus der gemeinsame Gewinn oder Überschuss kommt */
export type Grundlage =
  | { art: "betrieb"; buchhaltung: Buchhaltung; euer: Euer; hinweise: string[] }
  | { art: "vermietung"; anlageV: AnlageV };

export interface Anteilswerte {
  name: string;
  /** z. B. "1/3" */
  anteil: string;
  vorabgewinnCent: Cent;
  /** Anteil am Rest nach dem festen Schlüssel */
  anteilCent: Cent;
  /** Von der GbR bezahlte Arbeit, als Ausgabe der GbR gebucht */
  verguetungCent: Cent;
  /** Eigene Kosten mit Kilometern und Homeoffice */
  eigeneKostenCent: Cent;
  homeofficeTage: number;
  /** Diese Zahl geht in die Einkommensteuer der Person. */
  einkuenfteCent: Cent;
  messbetragCent: Cent | null;
  gewerbesteuerCent: Cent | null;
}

export interface Feststellungseintrag {
  formular: string;
  /** null: gilt für die ganze Gemeinschaft */
  person: string | null;
  text: string;
  eingabe: string;
  /** null: offen */
  zeile: number | null;
  /** null: offen oder ohne Kennzahl */
  kennzahl: string | null;
}

export interface Feststellung {
  art: "feststellung";
  jahr: number;
  name: string;
  einkunftsart: FeststellungArt;
  gemeinschaft: Gemeinschaft;
  paarZusammen: boolean;
  /** Gewinn laut EÜR oder Überschuss aus der Vermietung, vor dem, was nur einzelne betrifft */
  ergebnisCent: Cent;
  /** Nach Abzug der Vorabgewinne, wird nach dem Schlüssel verteilt */
  verteiltCent: Cent;
  beteiligte: Anteilswerte[];
  /** Summe über alle Beteiligten, wird festgestellt */
  summeCent: Cent;
  gewerbesteuer: { messbetragCent: Cent; zuZahlenCent: Cent; geschaetzt: boolean } | null;
  /** false: Das Finanzamt kann darauf verzichten (§ 180 Abs. 3 AO) */
  pflicht: boolean;
  abgabe: { frist: Tag; wer: string; wie: string; finanzamt: string };
  eintragungen: Feststellungseintrag[];
  rechenweg: string[];
  hinweise: string[];
  /** Ausgaben, die eine beteiligte Person nennen und nicht zugeordnet sind. Auch in „gewinnhinweise“. */
  nichtZugeordnet: string[];
  /** Teil der Hinweise: kann Gewinn und Anteile ändern. Gehört deshalb auch zu Gewerbesteuer und Einkommensteuer. */
  gewinnhinweise: string[];
  /** Teil der Hinweise: muss vor der Abgabe dieser Erklärung geklärt sein */
  offen: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

/** Verteilt nach Bruchteilen auf ganze Cent. Was beim Abrunden übrig bleibt, geht an die größten Reste, bei Gleichstand an den früheren Eintrag. */
export function verteile(cent: Cent, anteile: readonly Beteiligter["anteil"][]): Cent[] {
  const betrag = BigInt(Math.abs(cent));
  const teile = anteile.map(({ zaehler, nenner }, i) => {
    const produkt = betrag * BigInt(zaehler);
    return { i, ganz: produkt / BigInt(nenner), rest: produkt % BigInt(nenner), nenner: BigInt(nenner) };
  });
  const uebrig = Number(betrag - teile.reduce((s, t) => s + t.ganz, 0n));
  if (uebrig < 0 || uebrig >= anteile.length) throw new SteuernFehler("Interner Fehler: Die Anteile ergeben kein Ganzes.");
  const reihenfolge = [...teile].sort((a, b) => {
    const unterschied = b.rest * a.nenner - a.rest * b.nenner;
    return unterschied === 0n ? a.i - b.i : unterschied > 0n ? 1 : -1;
  });
  const extra = new Set(reihenfolge.slice(0, uebrig).map((t) => t.i));
  return teile.map((t) => {
    const teil = Number(t.ganz) + (extra.has(t.i) ? 1 : 0);
    return cent < 0 && teil !== 0 ? -teil : teil;
  });
}

const istGemeinsameVermietung = (daten: Record<string, unknown>): boolean => istObjekt(daten["ausschluss"]) && daten["ausschluss"]["miteigentum"] === true;

/** Liest eine Buchungsdatei mit „gbr“ oder eine Vermietungsdatei mit „miteigentum“. null: eine andere Datei. */
export function leseGrundlage(text: string): Grundlage | null {
  const daten = leseJson(text);
  if (!istObjekt(daten)) return null;
  if (daten["format"] === FORMAT && istObjekt(daten["firma"]) && daten["firma"]["rechtsform"] === "gbr") {
    const { buchhaltung, hinweise } = leseBuchhaltung(text);
    return { art: "betrieb", buchhaltung, euer: berechneEuer(buchhaltung), hinweise };
  }
  if (daten["format"] === VERMIETUNG_FORMAT && istGemeinsameVermietung(daten)) return { art: "vermietung", anlageV: berechneAnlageV(leseVermietung(text, { gemeinsam: true })) };
  return null;
}

export const grundlagenname = (g: Grundlage): string => (g.art === "betrieb" ? g.buchhaltung.firma.name : g.anlageV.objekt);
const jahrDer = (g: Grundlage): number => (g.art === "betrieb" ? g.buchhaltung.jahr : g.anlageV.jahr);

function pruefe(a: Feststellungsangaben, g: Grundlage): void {
  const fehler: string[] = [];
  if ((a.art === "vermietung") !== (g.art === "vermietung")) fehler.push(a.art === "vermietung" ? "Zu „vermietung“ gehört eine Vermietungsdatei, keine Buchungsdatei." : `Zu „${a.art}“ gehört eine Buchungsdatei, keine Vermietungsdatei.`);
  if (grundlagenname(g) !== a.name) fehler.push(`Die Feststellungsdatei gehört zu „${a.name}“, die andere Datei zu „${grundlagenname(g)}“. Der Name muss genau gleich sein.`);
  if (jahrDer(g) !== a.jahr) fehler.push(`Die Feststellungsdatei ist für ${a.jahr}, die andere Datei für ${jahrDer(g)}. Beide müssen dasselbe Jahr haben.`);
  if (g.art === "betrieb") {
    const { ende } = g.buchhaltung.firma;
    if (ende && jahrVon(ende) <= a.jahr) fehler.push("Die GbR endete in diesem Jahr oder davor. Auflösung und Verkauf haben eigene Regeln (§ 16 EStG) und werden nicht unterstützt. Bitte an eine Steuerberatung wenden.");
  }
  if (fehler.length > 0) throw new SteuernFehler(fehler);
}

/** Was die GbR für die Arbeit einer Person bezahlt und in diesem Jahr abgezogen hat */
function verguetung(b: Beteiligter, { buchhaltung, euer }: Extract<Grundlage, { art: "betrieb" }>, fehler: string[]): Cent {
  return summe(b.verguetungen.map((id) => {
    const buchung = buchhaltung.buchungen.find((x) => x.id === id);
    if (buchung === undefined || buchung.art !== "ausgabe") {
      fehler.push(`${b.name}: „${id}“ ist keine Ausgabe in der Buchungsdatei.`);
      return 0;
    }
    if (buchung.steuerfall !== "ohne-umsatzsteuer") {
      fehler.push(`${b.name}: „${id}“ enthält Umsatzsteuer. Rechnungen mit Umsatzsteuer von Beteiligten an die GbR werden nicht unterstützt. Bitte an eine Steuerberatung wenden.`);
      return 0;
    }
    const cent = summe(euer.ausgaben.flatMap((p) => p.anteile.filter((x) => x.id === id).map((x) => x.betragCent)));
    if (cent <= 0 || cent !== buchung.netto) fehler.push(`${b.name}: „${id}“ ist in ${buchhaltung.jahr} nicht in voller Höhe als Ausgabe abgezogen. Als Vergütung zählt nur, was die GbR in diesem Jahr bezahlt und ganz abgezogen hat.`);
    return cent;
  }));
}

/** Schätzung wie im Gewerbesteuerbescheid: volle 100 €, Freibetrag, Hebesatz (§ 11 GewStG) */
function gewerbesteuer(a: Feststellungsangaben, ertragCent: Cent): Feststellung["gewerbesteuer"] {
  const g = a.gewerbesteuer;
  if (g === null || g.art === "offen") return null;
  if (g.art === "bescheid") return { messbetragCent: g.messbetrag, zuZahlenCent: g.zuZahlen, geschaetzt: false };
  const ertrag = abgerundet(Math.max(ertragCent, 0), 100, ladeWissen("gewerbesteuer", a.jahr).wert("ertragAbrundung"));
  const s = gewerbesteuerVon(ertrag - ladeWissen("einkommensteuer", a.jahr).wert("gewerbesteuerFreibetrag"), g.hebesatz, a.jahr);
  return { messbetragCent: s.messbetrag, zuZahlenCent: s.gewerbesteuer, geschaetzt: true };
}

/** Ausgaben, in deren Text eine beteiligte Person vorkommt, ohne dass sie als Vergütung zugeordnet sind */
function vergessen(a: Feststellungsangaben, { buchhaltung }: Extract<Grundlage, { art: "betrieb" }>): string[] {
  const woerter = (text: string): string[] => text.toLowerCase().match(/[\p{L}-]{2,}/gu) ?? [];
  const zugeordnet = new Set([...a.beteiligte.flatMap((b) => b.verguetungen), ...a.keineVerguetung]);
  return buchhaltung.buchungen.flatMap((x) => {
    if (x.art !== "ausgabe" || zugeordnet.has(x.id)) return [];
    const text = new Set(woerter(`${x.text} ${x.notiz ?? ""}`));
    // Was in Klammern steht, ist ein Zusatz und kein Name.
    const wer = a.beteiligte.filter((b) => woerter(b.name.replace(/\([^)]*\)/g, "")).some((n) => text.has(n)));
    return wer.length > 0 ? [`Ausgabe „${x.id}“ nennt ${wer.map((b) => b.name).join(" und ")}, steht aber nicht unter „verguetungen“. Hat die GbR damit die Arbeit dieser Person bezahlt, trag „${x.id}“ dort ein, sonst fehlt das Geld in ihren Einkünften. War es etwas anderes, z. B. erstattete Auslagen, trag „${x.id}“ unter „keineVerguetung“ ein.`] : [];
  });
}

interface Posten { zeile: string; text: string; betragCent: Cent }

/** Eigene Kosten einer Person, nach Zeilen der Anlage SE zusammengezählt */
function eigenePosten(b: Beteiligter, a: Feststellungsangaben): Posten[] {
  const pauschalen = a.art === "vermietung" ? null : ladeWissen("euer", a.jahr);
  const jeKilometer = pauschalen ? pauschalen.wert("kilometerPauschale") : ladeWissen("vermietung", a.jahr).wert("kilometerCent");
  const posten: Posten[] = b.eigeneKosten.map((k) => ({ zeile: k.art ? SONDERKOSTEN[k.art] : "", text: k.text, betragCent: k.betrag }));
  if (pauschalen && b.homeofficeTage > 0) posten.push({ zeile: "seHomeoffice", text: `Homeoffice, ${b.homeofficeTage} Tage`, betragCent: Math.min(b.homeofficeTage * pauschalen.wert("homeofficeProTag"), pauschalen.wert("homeofficeMax")) });
  if (b.kilometer > 0) posten.push({ zeile: pauschalen ? "seKilometer" : "", text: `${b.kilometer} km mit dem privaten Auto`, betragCent: b.kilometer * jeKilometer });
  return posten;
}

/** Teilt Gewinn oder Überschuss auf und rechnet dazu, was nur einzelne betrifft. */
export function berechneFeststellung(a: Feststellungsangaben, g: Grundlage): Feststellung {
  pruefe(a, g);
  const w = ladeWissen("feststellung", a.jahr);
  const fehler: string[] = [];
  const ergebnisCent = g.art === "betrieb" ? g.euer.gewinnCent : g.anlageV.ueberschussCent;
  const vorab = summe(a.beteiligte.map((b) => b.vorabgewinn));
  if (vorab > 0 && vorab > ergebnisCent) fehler.push(`Die Vorabgewinne (${alsText(vorab)}) sind höher als der Gewinn (${alsText(ergebnisCent)}). Was dann gilt, hängt vom Vertrag ab. Bekommt jemand sein Geld auch ohne Gewinn, ist es keine Gewinnverteilung, sondern eine Vergütung: Dann gehört es als Ausgabe in die Buchungsdatei und unter „verguetungen“ (H 15.8 (3) EStH).`);
  if (g.art === "betrieb") for (const id of a.keineVerguetung) if (!g.buchhaltung.buchungen.some((x) => x.id === id && x.art === "ausgabe")) fehler.push(`„keineVerguetung“: „${id}“ ist keine Ausgabe in der Buchungsdatei.`);
  const verguetungen = a.beteiligte.map((b) => (g.art === "betrieb" ? verguetung(b, g, fehler) : 0));
  if (fehler.length > 0) throw new SteuernFehler(fehler);

  const verteiltCent = ergebnisCent - vorab;
  const teile = verteile(verteiltCent, a.beteiligte.map((b) => b.anteil));
  const posten = a.beteiligte.map((b) => eigenePosten(b, a));
  const einkuenfte = a.beteiligte.map((b, i) => b.vorabgewinn + (teile[i] ?? 0) + (verguetungen[i] ?? 0) - summe((posten[i] ?? []).map((p) => p.betragCent)));
  const summeCent = summe(einkuenfte);
  const steuer = gewerbesteuer(a, summeCent);

  // Der Messbetrag folgt dem festen Schlüssel, ohne Vorabgewinn und Vergütung (§ 35 Abs. 2 Satz 2 EStG).
  const hundert = 100 * 10 ** w.wert("anteilStellen");
  const satz = (b: Beteiligter): number => anteil(hundert, b.anteil.zaehler, b.anteil.nenner);
  const beteiligte = a.beteiligte.map((b, i): Anteilswerte => ({
    name: b.name, anteil: `${b.anteil.zaehler}/${b.anteil.nenner}`,
    vorabgewinnCent: b.vorabgewinn, anteilCent: teile[i] ?? 0, verguetungCent: verguetungen[i] ?? 0,
    eigeneKostenCent: summe((posten[i] ?? []).map((p) => p.betragCent)), homeofficeTage: b.homeofficeTage,
    einkuenfteCent: einkuenfte[i] ?? 0,
    messbetragCent: steuer && anteil(steuer.messbetragCent, satz(b), hundert),
    gewerbesteuerCent: steuer && anteil(steuer.zuZahlenCent, satz(b), hundert),
  }));

  const ergebnis = {
    art: "feststellung" as const, jahr: a.jahr, name: a.name, einkunftsart: a.art, gemeinschaft: a.gemeinschaft, paarZusammen: a.paarZusammen,
    ergebnisCent, verteiltCent, beteiligte, summeCent, gewerbesteuer: steuer, pflicht: !a.paarZusammen,
    abgabe: {
      frist: fristSteuererklaerungen(a.jahr),
      wer: a.gemeinschaft === "gbr" ? "Die GbR gibt ab, für sie handelt, wer sie nach dem Vertrag vertritt. Tut sie es nicht, kann das Finanzamt es von jedem Beteiligten verlangen (§ 181 Abs. 2 AO)." : "Jeder von euch ist verpflichtet. Gibt einer ab, sind die anderen frei (§ 181 Abs. 2 AO).",
      wie: "Nur elektronisch, z. B. über „Mein ELSTER“. Auf Papier geht es nur, wenn das Finanzamt in einem Härtefall zustimmt (§ 181 Abs. 2a AO).",
      finanzamt: {
        gewerblich: "Zuständig ist das Finanzamt, in dessen Bezirk die Geschäftsleitung der GbR sitzt (§ 18 Abs. 1 Nr. 2 AO).",
        freiberuflich: "Zuständig ist das Finanzamt, von dessen Bezirk aus die GbR überwiegend arbeitet (§ 18 Abs. 1 Nr. 3 AO).",
        vermietung: "Zuständig ist das Finanzamt, von dessen Bezirk aus ihr das Haus oder die Wohnung verwaltet (§ 18 Abs. 1 Nr. 4 AO).",
      }[a.art],
    },
  };
  const nichtZugeordnet = g.art === "betrieb" ? vergessen(a, g) : [];
  const gewinn = gewinnhinweise(ergebnis, a, g, nichtZugeordnet);
  const steueroffen = gewerbesteuerOffen(ergebnis, a);
  return {
    ...ergebnis,
    eintragungen: eintragungen(ergebnis, a, g, posten, w),
    rechenweg: rechenweg(ergebnis, a, posten),
    hinweise: hinweise(ergebnis, a, w, gewinn, steueroffen),
    nichtZugeordnet,
    gewinnhinweise: gewinn,
    offen: [...nichtZugeordnet, ...steueroffen],
    quellen: quellen(a, g, w),
    nichtUnterstuetzt: FESTSTELLUNG_NICHT_UNTERSTUETZT,
  };
}

type Kern = Omit<Feststellung, "eintragungen" | "rechenweg" | "hinweise" | "nichtZugeordnet" | "gewinnhinweise" | "offen" | "quellen" | "nichtUnterstuetzt">;

function eintragungen(e: Kern, a: Feststellungsangaben, g: Grundlage, posten: readonly Posten[][], w: Wissen): Feststellungseintrag[] {
  const liste: Feststellungseintrag[] = [];
  const zeile = (schluessel: string, eingabe: string, person: string | null = null, zusatz = ""): void => {
    const z = w.zeile(schluessel);
    liste.push({ formular: z.formular ?? "", person, text: z.text + zusatz, eingabe, zeile: z.zeile, kennzahl: z.kennzahl === "" ? null : z.kennzahl });
  };
  const betrag = (schluessel: string, cent: Cent, person: string | null = null, zusatz = ""): void => {
    if (cent !== 0) zeile(schluessel, alsEingabe(cent), person, zusatz);
  };
  zeile("rechtsfaehig", a.gemeinschaft === "gbr" ? "1" : "2");
  zeile("aufteilung", "2");
  for (const b of a.beteiligte) zeile("anteil", `${b.anteil.zaehler} / ${b.anteil.nenner}`, b.name);

  if (g.art === "vermietung") {
    for (const p of g.anlageV.positionen) {
      if (p.schluessel === "ueberschuss") zeile("ueberschuss", alsEingabe(p.betragCent), null, p.betragCent === e.ergebnisCent ? "" : ", vor der Kürzung");
      else if (p.schluessel !== "kuerzung") liste.push({ formular: "Anlage FE-V-Objekt", person: null, text: p.text, eingabe: alsEingabe(p.betragCent), zeile: null, kennzahl: null });
    }
  }
  zeile(`${a.art}Schluessel`, alsEingabe(e.verteiltCent));
  const saldo = (b: Anteilswerte): Cent => b.verguetungCent - b.eigeneKostenCent;
  const vorab = summe(e.beteiligte.map((b) => b.vorabgewinnCent));
  if (a.art !== "vermietung") betrag(`${a.art}Vorab`, vorab);
  if (e.beteiligte.some((b) => saldo(b) !== 0)) zeile(`${a.art}Saldo`, alsEingabe(summe(e.beteiligte.map(saldo))));
  const geschaetzt = e.gewerbesteuer?.geschaetzt ? ", geschätzt: Wert aus dem Bescheid nehmen" : "";
  if (e.gewerbesteuer) {
    betrag("messbetrag", e.gewerbesteuer.messbetragCent, null, geschaetzt);
    betrag("gewerbesteuer", e.gewerbesteuer.zuZahlenCent, null, geschaetzt);
  }
  for (const b of e.beteiligte) {
    if (a.art !== "vermietung") betrag(`${a.art}VorabPerson`, b.vorabgewinnCent, b.name);
    betrag(`${a.art}SaldoPerson`, saldo(b), b.name);
    betrag("messbetragPerson", b.messbetragCent ?? 0, b.name, geschaetzt);
    betrag("gewerbesteuerPerson", b.gewerbesteuerCent ?? 0, b.name, geschaetzt);
  }
  // Wie im Vordruck: erst die Zeilen für alle, dann je Zeile die Personen
  const einkuenfte = w.zeile(`${a.art}Schluessel`).formular;
  const ab = liste.findIndex((e) => e.formular === einkuenfte);
  liste.push(...liste.splice(ab).sort((x, y) => (x.zeile ?? 0) - (y.zeile ?? 0)));
  if (a.art === "vermietung") return liste;
  e.beteiligte.forEach((b, i) => {
    const eigene = posten[i] ?? [];
    if (b.verguetungCent === 0 && eigene.length === 0) return;
    betrag("seTaetigkeit", b.verguetungCent, b.name);
    zeile("seEinnahmen", alsEingabe(b.verguetungCent), b.name);
    for (const schluessel of new Set([...Object.values(SONDERKOSTEN), "seHomeoffice", "seKilometer"])) betrag(schluessel, summe(eigene.filter((p) => p.zeile === schluessel).map((p) => p.betragCent)), b.name);
    zeile("seSumme", alsEingabe(b.eigeneKostenCent), b.name);
    zeile("seErgebnis", alsEingabe(saldo(b)), b.name);
  });
  return liste;
}

function rechenweg(e: Kern, a: Feststellungsangaben, posten: readonly Posten[][]): string[] {
  const vermietung = a.art === "vermietung";
  const weg = [vermietung ? `Überschuss aus der Vermietung: ${alsText(e.ergebnisCent)}.` : `Gewinn der GbR laut EÜR: ${alsText(e.ergebnisCent)}.`];
  const vorab = e.ergebnisCent - e.verteiltCent;
  if (vorab > 0) weg.push(`Vorabgewinne: ${alsText(vorab)}. Der Rest von ${alsText(e.verteiltCent)} wird nach den Anteilen verteilt.`);
  e.beteiligte.forEach((b, i) => {
    weg.push(`${b.name}: ${b.anteil} von ${alsText(e.verteiltCent)} = ${alsText(b.anteilCent)}${b.vorabgewinnCent > 0 ? `, dazu Vorabgewinn ${alsText(b.vorabgewinnCent)}` : ""}${b.verguetungCent > 0 ? `, dazu Vergütung ${alsText(b.verguetungCent)}` : ""}${b.eigeneKostenCent > 0 ? `, abzüglich eigener Kosten ${alsText(b.eigeneKostenCent)}` : ""}: ${alsText(b.einkuenfteCent)}.`);
    for (const p of posten[i] ?? []) weg.push(`${b.name}, eigene Kosten: ${p.text} ${alsText(p.betragCent)}.`);
  });
  if (summe(e.beteiligte.map((b) => b.verguetungCent)) > 0) weg.push("Vergütungen für die eigene Arbeit sind in der EÜR abgezogen und zählen bei der Person wieder dazu (§ 15 Abs. 1 Satz 1 Nr. 2, § 18 Abs. 4 EStG).");
  if (e.gewerbesteuer) {
    if (e.gewerbesteuer.geschaetzt) weg.push(`Gewerbesteuer geschätzt: Gewerbeertrag ${alsText(e.summeCent)} mit Vergütungen und eigenen Kosten, auf volle 100 € abgerundet, minus Freibetrag ${alsText(ladeWissen("einkommensteuer", a.jahr).wert("gewerbesteuerFreibetrag"))}, ergibt Messbetrag ${alsText(e.gewerbesteuer.messbetragCent)} und Gewerbesteuer ${alsText(e.gewerbesteuer.zuZahlenCent)}.`);
    if (e.gewerbesteuer.messbetragCent > 0) weg.push("Messbetrag und Gewerbesteuer werden nur nach den festen Anteilen verteilt, in Prozent mit zwei Nachkommastellen. Vorabgewinne und Vergütungen zählen dabei nicht (§ 35 Abs. 2 EStG).");
  }
  return weg;
}

function gewinnhinweise(e: Kern, a: Feststellungsangaben, g: Grundlage, nichtZugeordnet: readonly string[]): string[] {
  const eigene = e.beteiligte.some((b) => b.eigeneKostenCent > 0);
  return [
    ...nichtZugeordnet,
    // Zeilen und Rundung der Anlage V gelten in der Anlage FE-V-Objekt nicht.
    ...(g.art === "betrieb" ? [...g.hinweise, ...g.euer.hinweise] : g.anlageV.hinweise.filter((h) => !h.includes("der Anlage V") && !h.includes("In die Anlage V"))),
    ...(g.art === "vermietung" && g.anlageV.kuerzungCent !== 0 ? [`Die Miete ist so niedrig, dass ${alsText(g.anlageV.kuerzungCent)} der Kosten nicht zählen. In welche Zeile der Anlage FE-V-Objekt die Kürzung gehört, ist offen.`] : []),
    ...(g.art === "vermietung" && g.anlageV.ferienwohnung ? [`Ferienwohnung: ${g.anlageV.ferienwohnung.tage.vermietet} Tage vermietet, ${g.anlageV.ferienwohnung.tage.leer} leer. In welches Formular der Feststellungserklärung diese Angaben gehören, haben wir nicht geprüft. Fragt das Finanzamt.`] : []),
    ...(eigene ? ["Eigene Kosten für die Gemeinschaft zählen nur in der Feststellungserklärung, nicht später in der eigenen Steuererklärung. Hat die Gemeinschaft das Geld erstattet, ist es eine Ausgabe der Gemeinschaft und gehört nicht hierher."] : []),
    ...(e.beteiligte.some((b) => b.homeofficeTage > 0) ? [`Die Tagespauschale ist auf ${alsText(ladeWissen("euer", a.jahr).wert("homeofficeMax"))} im Jahr begrenzt, für alle Tätigkeiten einer Person zusammen. Hat jemand sie auch an anderer Stelle abgezogen, darf die Summe nicht darüber liegen.`] : []),
  ];
}

/** Ohne festen Wert fehlt etwas in der Erklärung. Ergibt die Schätzung 0, ist nichts einzutragen. */
function gewerbesteuerOffen(e: Kern, a: Feststellungsangaben): string[] {
  return [
    ...(a.gewerbesteuer?.art === "offen" ? ["Messbetrag und Gewerbesteuer sind offen und fehlen in den Eintragungen. Wartet nicht auf die Bescheide, wenn die Frist vorher abläuft: Tragt „messbetrag“ und „zuZahlen“ aus der Gewerbesteuererklärung der GbR ein und rechnet neu. Kommen die Bescheide vor der Abgabe, nehmt deren Werte. Vorher geht auch die Einkommensteuer der Beteiligten nicht."] : []),
    ...(e.gewerbesteuer?.geschaetzt && e.gewerbesteuer.messbetragCent > 0 ? ["Messbetrag und Gewerbesteuer sind geschätzt, ohne Hinzurechnungen und Kürzungen. Wartet nicht auf die Bescheide, wenn die Frist vorher abläuft: Tragt „messbetrag“ und „zuZahlen“ aus der Gewerbesteuererklärung der GbR ein und rechnet neu. Kommen die Bescheide vor der Abgabe, nehmt deren Werte. Gebt die Schätzung nicht ab."] : []),
  ];
}

function hinweise(e: Kern, a: Feststellungsangaben, w: Wissen, gewinn: readonly string[], steueroffen: readonly string[]): string[] {
  const grenze = ladeWissen("gewerbesteuererklaerung", a.jahr).wert("erklaerungspflichtUeber");
  const glatt = a.beteiligte.every((b) => BigInt(Math.abs(e.verteiltCent)) * BigInt(b.anteil.zaehler) % BigInt(b.anteil.nenner) === 0n);
  return [
    ...(a.paarZusammen ? ["Ihr seid ein Paar mit gemeinsamer Steuererklärung. Dann ist meist keine Feststellung nötig, und ihr gebt nur eine Anlage V mit euren Anteilen ab. Ob das reicht, entscheidet das Finanzamt (§ 180 Abs. 3 AO). Verlangt es eine Erklärung oder gab es bisher eine, gebt sie ab."] : []),
    ...gewinn,
    ...(a.art === "gewerblich" && e.summeCent > grenze ? [`Der Gewerbeertrag liegt über ${alsText(grenze)}. Die GbR muss zusätzlich eine eigene Gewerbesteuererklärung abgeben (§ 25 GewStDV). Die Steuer schuldet die GbR, nicht ihr einzeln (§ 5 Abs. 1 Satz 3 GewStG). Die rechnet der Befehl „gewerbesteuer“, mit dieser Datei hinter --anlage.`] : []),
    ...steueroffen,
    ...(a.art === "freiberuflich" ? [`Ein freier Beruf bleibt es nur, wenn alle Beteiligten selbst freiberuflich arbeiten. Gewerbliche Umsätze können den ganzen Gewinn gewerblich machen. Nach der Rechtsprechung passiert das nicht, solange sie höchstens ${w.wert("gewerblichUmsatzProzent")} % des Umsatzes und höchstens ${alsText(w.wert("gewerblichUmsatzHoechstens"))} betragen (H 15.8 (5) EStH).`] : []),
    ...(glatt ? [] : [`${a.art === "vermietung" ? "Der Überschuss" : "Der Gewinn"} lässt sich nicht auf den Cent genau teilen. Das Programm gibt die übrigen Cent den größten Resten. Wie das Finanzamt das macht, ist nicht belegt. Der Bescheid kann um einen Cent abweichen.`]),
    `Das Programm nimmt die Anteile aus eurer Datei. ${a.gemeinschaft === "gbr" ? "Sie müssen zu eurem Vertrag passen. Ist nichts vereinbart, zählen die Werte eurer Beiträge, sonst gleiche Teile (§ 709 Abs. 3 BGB)." : "Sie müssen zum Grundbuch passen (§§ 743 und 748 BGB)."}`,
    "Das Finanzamt stellt die Anteile mit einem eigenen Bescheid fest. Er gilt für eure Einkommensteuer, auch wenn er von dieser Rechnung abweicht. Einen Fehler darin könnt ihr nur mit einem Einspruch gegen diesen Bescheid angreifen, nicht gegen den Einkommensteuerbescheid (§ 182 Abs. 1, § 351 Abs. 2 AO).",
    a.gemeinschaft === "gbr" ? "Der Bescheid geht an die GbR und gilt damit für alle Beteiligten (§ 183 AO)." : "Nennt in der Erklärung eine Person, die Post für alle bekommt (§ 183a AO).",
    "Jeder Beteiligte trägt seinen Anteil in seine eigene Einkommensteuererklärung ein. Häng dafür diese Datei und die Datei mit den Zahlen an den Befehl „est“ an.",
  ];
}

function quellen(a: Feststellungsangaben, g: Grundlage, w: Wissen): Quelle[] {
  const zinsen = g.art === "betrieb" && g.buchhaltung.buchungen.some((b) => b.art === "ausgabe" && b.kategorie.startsWith("schuldzinsen"));
  const ids = ["ao180", "ao181", "ao182", "ao351", "ao18", ...(a.gemeinschaft === "gbr" ? ["ao183", "bgb709"] : ["ao183a", "bgb743", "bgb748"]),
    ...(a.art === "vermietung" ? ["esth21", "aeao180"] : ["estg15", "esth15", "esth4", "euerVordruck", "estr42", ...(zinsen ? ["bmfZinsen"] : [])]), ...(a.art === "freiberuflich" ? ["estg18"] : []), ...(a.art === "gewerblich" ? ["estg35", "bmf35", "gewstg5", "gewstg11", "gewsth7", "gewstr10a"] : []), "elster"];
  return ids.flatMap((id) => w.datei.quellen[id] ?? []);
}
