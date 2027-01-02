import { type AnlageAv, berechneAnlageAv } from "../anlage-av/anlage-av.ts";
import { type AvEntscheidung, type Steuerstand, avWerte, pruefeGuenstiger } from "../anlage-av/guenstiger.ts";
import { type Anrechnung, type Auslandsstaat, auslandEintragungen, rechneAn } from "../ausland/anrechnung.ts";
import { type Eigenheimabzug, eigenheimEintragungen, eigenheimHinweise, eigenheimRechenweg, eigenheimabzuege } from "../denkmal/rechnen.ts";
import { type Tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, prozent, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { abgerundet, gewerbesteuer as gewerbesteuerVon } from "../holding/steuern.ts";
import { fristSteuererklaerungen } from "../ueberblick/ueberblick.ts";
import {
  type EstBelastungen, type EstVorsorge, belastungen, betreuung, entlastungsbetrag, familienausgleich, haerteausgleich, haushaltsnah, kinderfreibetrag, kindergeld, schulgeld, vorsorge,
} from "./abzuege.ts";
import type { Auslandsposten } from "../ausland/anrechnung.ts";
import { regelFuer } from "../ausland/staaten.ts";
import { type Mietobjekt, type Personenanlagen, ordneAnlagenZu } from "./anlagen.ts";
import { anlageSoHinweis } from "../krypto/krypto.ts";
import { type Altersentlastung, altersentlastung } from "./altersentlastung.ts";
import { type EstEintragung, eintragungen } from "./eintragungen.ts";
import { krankengeldHinweise, pflichtMitRente, rentenvorsorge } from "./ruhestand.ts";
import type { Feststellung } from "../feststellung/feststellung.ts";
import type { FeststellungArt } from "../feststellung/format.ts";
import type { Einkommensteuerangaben, EstPerson } from "./format.ts";
import { anrechenbareGewerbesteuer, ermaessigungGewerbesteuer } from "./gewerbeanrechnung.ts";
import { type EstVerluste, rechneVerluste, verlustEintragungen, verlustHinweise, verlustOffen, verlustRechenweg } from "./verluste.ts";
import { type Bereich, kirchensteuerAnstieg, kirchgeldMoeglichAb } from "./kirchensteuer.ts";
import { type EstParteispenden, ermaessigungParteispenden, parteispenden, parteispendenHinweise, parteispendenRechenweg } from "./parteispenden.ts";
import { ab, auf, einkunft } from "./runden.ts";
import { solidaritaetszuschlag, steuerMitProgression } from "./tarif.ts";
import { EST_NICHT_UNTERSTUETZT } from "./umfang.ts";

export interface EstGewerbesteuer {
  name: string;
  /** Nur bei einem Anteil: Name der GbR */
  beteiligung?: string;
  messbetragCent: Cent;
  zuZahlenCent: Cent;
  /** true: aus Gewinn und Hebesatz geschätzt, nicht aus den Bescheiden */
  geschaetzt: boolean;
}

/** Einkünfte in vollen Euro, null ohne die Anlage */
export interface EstPersonenwerte {
  name: string;
  betrieb: { firma: string; freiberuf: boolean; gewinnCent: Cent; einkuenfteCent: Cent } | null;
  /** Anteile an GbR und gemeinsamer Vermietung laut Feststellungsdatei */
  beteiligungen: { name: string; einkunftsart: FeststellungArt; anteilCent: Cent; einkuenfteCent: Cent }[];
  lohnCent: Cent | null;
  /** Davon Pension oder Betriebsrente vom früheren Arbeitgeber */
  versorgungCent: Cent | null;
  /** Steuerpflichtiger Teil der Renten nach Werbungskosten. null ohne Datei zur Anlage R */
  renteCent: Cent | null;
  /** Mit Anteilen an gemeinsamer Vermietung */
  vermietungCent: Cent | null;
  /** Wohin die eigene Vermietung gehört */
  vermietungFormulare: Mietobjekt["formular"][];
  /** Mit Immobilienverkaufsdatei nur Staking, Lending und Airdrops, die Verkäufe stehen dann in „privateVerkaeufeCent“. */
  kryptoCent: Cent | null;
  /** Alle privaten Verkäufe zusammen, auch Krypto. null ohne Immobilienverkaufsdatei */
  privateVerkaeufeCent: Cent | null;
  /** Steuerfrei, erhöht aber den Steuersatz */
  lohnersatzCent: Cent;
  /** Je Staat, ohne Einkünfte ohne Folgen für die Steuer */
  ausland: Auslandsstaat[];
}

export interface EstKindwerte {
  name: string;
  freibetragCent: Cent;
  kindergeldCent: Cent;
  /** Weniger Steuer durch den Freibetrag */
  ersparnisCent: Cent;
  /** true: Der Freibetrag bringt mehr. Dann zählt er, und das Kindergeld kommt zur Steuer dazu. */
  freibetragBesser: boolean;
}

/** Alles, was davon abhängt, ob Kapitalerträge im normalen Tarif stehen */
interface Lauf {
  summeEinkuenfteCent: Cent;
  /** § 24a EStG, je Person, die alt genug ist */
  altersentlastung: Altersentlastung[];
  altersentlastungCent: Cent;
  alleinerziehendCent: Cent;
  /** Negativ in einem Jahr mit Verlust */
  gesamtbetragCent: Cent;
  /** Verluste aus anderen Jahren und neuer Verlust (§ 10d EStG). null: weder noch */
  verluste: EstVerluste | null;
  /** Mindestens der Pauschbetrag */
  uebrigeSonderausgaben: { spendenCent: Cent; /** Zählt erst in späteren Jahren (§ 10b Abs. 1 Satz 9 EStG) */ spendenVortragCent: Cent; /** § 10b Abs. 2 EStG */ parteispendenCent: Cent; kirchensteuerCent: Cent; betreuungCent: Cent; schulgeldCent: Cent; pauschbetrag: boolean; abziehbarCent: Cent };
  belastungen: EstBelastungen;
  einkommenCent: Cent;
  haerteausgleichCent: Cent;
  /** Einkünfte ohne Lohnsteuerabzug nach ihrem Teil des Altersentlastungsbetrags (§ 46 Abs. 2 Nr. 1 EStG) */
  nebeneinkuenfteCent: Cent;
  kinder: EstKindwerte[];
  zuVersteuernCent: Cent;
  /** Durchschnittlicher Steuersatz bei Lohnersatz und steuerfreien Einkünften aus dem Ausland, sonst null */
  progression: { lohnersatzCent: Cent; auslandCent: Cent; satz: string } | null;
  tariflicheSteuerCent: Cent;
  /** Auf Kapitalerträge im normalen Tarif (§ 32d Abs. 6 EStG) und auf andere Einkünfte (§ 34c EStG) */
  auslaendischeSteuerCent: Cent;
  /** § 34c Abs. 1 EStG, je Staat */
  anrechnungen: Anrechnung[];
  /** § 35 EStG */
  ermaessigungGewerbesteuerCent: Cent;
  /** § 34g EStG */
  ermaessigungParteispendenCent: Cent;
  /** Die Steuer reicht nicht für die ganze Ermäßigung */
  parteispendenGekappt: boolean;
  /** § 35a EStG */
  ermaessigungHaushaltCent: Cent;
  kindergeldCent: Cent;
  einkommensteuerCent: Cent;
  solidaritaetszuschlagCent: Cent;
  /** Anrechnung für die Steuer, nach der sich der Soli richtet */
  anrechnungenSoli: Anrechnung[];
  /** § 51a Abs. 2 EStG: mit allen Kinderfreibeträgen, ohne § 35 EStG */
  kirchensteuerBasisCent: Cent;
  /** Zu versteuern, wenn alle Kinderfreibeträge zählen (§ 51a Abs. 2 EStG) */
  kirchgeldEinkommenCent: Cent;
  /** Tarifliche Steuer, wenn alle Kinderfreibeträge zählen, für Soli und Kirchensteuer */
  tariflichMitFreibetraegenCent: Cent;
}

export interface EstKapitalkirchensteuer {
  satz: number;
  /** Mit festem Satz: Kirchensteuer darauf. Im normalen Tarif: was durch die Kapitalerträge dazukommt. null: hängt vom Landesrecht ab */
  betragCent: Cent | null;
  einbehaltenCent: Cent;
  /** Positiv: noch zu zahlen. Negativ: Erstattung. */
  restCent: Cent | null;
}

export interface Einkommensteuer extends Omit<Lauf, "solidaritaetszuschlagCent" | "anrechnungenSoli" | "kirchensteuerBasisCent" | "kirchgeldEinkommenCent" | "tariflichMitFreibetraegenCent" | "nebeneinkuenfteCent" | "parteispendenGekappt">, Omit<EstVorsorge, "gekuerztCent"> {
  art: "einkommensteuer";
  jahr: number;
  /** Alle Personen, mit „und“ verbunden */
  name: string;
  veranlagung: "einzeln" | "zusammen";
  /** Vor dem Ergebnis zu lesen: Trifft eine Warnung zu, ist das Ergebnis falsch. */
  warnungen: string[];
  /** Muss vor der Abgabe geklärt sein. Steht auch in „warnungen“ oder „hinweise“. */
  offen: string[];
  personen: EstPersonenwerte[];
  /** Selbst bewohntes Denkmal oder Haus im Sanierungsgebiet, je Gebäude (§ 10f EStG) */
  denkmal: Eigenheimabzug[];
  gewerbesteuer: EstGewerbesteuer[];
  /** null ohne den Abschnitt „parteispenden“ */
  parteispenden: EstParteispenden | null;
  /** Riester und Altersvorsorgedepot (§ 10a EStG). null ohne Datei zur Anlage AV. Beim Abzug ist „zulageCent“ in „einkommensteuerCent“ enthalten. */
  anlageAv: AvEntscheidung | null;
  /** „ersparnisCent“ zählt Soli und Kirchensteuer mit. Hängt die Kirchensteuer vom Landesrecht ab, ist es der kleinste mögliche Betrag, dann steht „ersparnisMindestens“ dabei.
   * tarif: Die Erträge stehen in „summeEinkuenfteCent“ und „tariflicheSteuerCent“. abgeltung: „steuerCent“ ist in „einkommensteuerCent“ enthalten. */
  kapital: { besteuerung: "abgeltung" | "tarif"; einkuenfteCent: Cent; steuerCent: Cent; ersparnisCent: Cent; ersparnisMindestens?: true } | null;
  /** Nur wenn die Person mit den Kapitalerträgen in der Kirche ist. Andere Kirchensteuer fehlt. */
  kirchensteuerKapital: EstKapitalkirchensteuer | null;
  solidaritaetszuschlagCent: Cent;
  /** Schon einbehalten oder gezahlt */
  angerechnet: {
    lohnsteuerCent: Cent; kapitalertragsteuerCent: Cent; vorauszahlungenCent: Cent;
    soliLohnCent: Cent; soliKapitalCent: Cent; soliVorauszahlungenCent: Cent;
  };
  /** Positiv: noch zu zahlen. Negativ: Erstattung. „summeCent“ enthält auch „kirchensteuerKapital.restCent“. */
  abschluss: { einkommensteuerCent: Cent; solidaritaetszuschlagCent: Cent; summeCent: Cent };
  /** Ohne Steuerberatung, wenn eine Erklärung Pflicht ist */
  abgabefrist: Tag;
  /** Warum nach den Eingaben eine Erklärung Pflicht oder sehr wahrscheinlich Pflicht ist, obwohl es nur Lohn gibt. Nicht alle Gründe sind erkennbar. */
  pflichtgruende: string[];
  /** Nur Lohn und kein Grund für eine Pflicht erkennbar: Dann kann bis zu diesem Tag Zeit sein (§ 169 AO). */
  freiwilligBis: Tag | null;
  eintragungen: EstEintragung[];
  rechenweg: string[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

/** Hinweise aus den Feststellungsdateien, jeder einmal und mit dem Namen der Gemeinschaft davor */
const ausFeststellung = (anlagen: readonly Personenanlagen[], was: (f: Feststellung) => readonly string[]): string[] =>
  [...new Set(anlagen.flatMap((p) => p.beteiligungen.flatMap(({ feststellung: f }) => was(f).map((h) => `„${f.name}“: ${h}`))))];

/** Dieselbe Wohnung unter zwei Namen erkennt das Programm nicht. Darum fragt es, bis „verschiedeneWohnungen“ jedes Paar bestätigt. */
function doppelteWohnung(anlagen: readonly Personenanlagen[], bestaetigt: readonly string[]): string[] {
  const objekte = anlagen.flatMap((p) => p.vermietung.map((v) => v.objekt));
  const gemeinsam = anlagen.flatMap((p) => p.beteiligungen.filter((b) => b.feststellung.einkunftsart === "vermietung").map((b) => b.feststellung.name));
  const offen = objekte.flatMap((o) => gemeinsam.filter((g) => !bestaetigt.includes(o) || !bestaetigt.includes(g)).map((g) => [o, g] as const));
  if (offen.length === 0) return [];
  const namen = (liste: string[]): string => [...new Set(liste)].map((n) => `„${n}“`).join(", ");
  return [`Sind das wirklich verschiedene Wohnungen? Laut Vermietungsdatei: ${namen(offen.map(([o]) => o))}. Laut Feststellungsdatei: ${namen(offen.map(([, g]) => g))}. Ist eine davon dieselbe unter anderem Namen, zählt sie hier doppelt und das Ergebnis ist falsch. Lass dann einen der beiden Wege weg und rechne neu. Sind alle verschieden, trag die Namen in der Einkommensteuerdatei unter „verschiedeneWohnungen“ ein.`];
}

const geplanteVerkaeufe = (anlagen: readonly Personenanlagen[]): string[] => anlagen.some((p) => p.immobilienverkauf?.objekte.some((o) => o.verkauf?.geplant))
  ? ["In der Immobilienverkaufsdatei steht ein Verkauf, der erst geplant ist. Das Ergebnis gilt nur, wenn er genau so kommt."] : [];

/** Lohnersatz nach Abzug des Arbeitnehmer-Pauschbetrags, soweit der Lohn ihn nicht schon verbraucht (§ 32b Abs. 2 Nr. 1 EStG) */
function lohnersatz({ person, lohn }: Personenanlagen, jahr: number): Cent {
  const gesamt = ab(person.lohnersatz + (lohn?.lohnersatzCent ?? 0));
  const pausch = ladeWissen("anlage-n", jahr).wert("pauschbetrag");
  const frei = lohn === null ? pausch : lohn.abzug === "pauschbetrag" ? pausch - lohn.pauschbetragCent : 0;
  return Math.max(0, ab(gesamt - frei));
}

/** Steuerfrei nach einem Abkommen, zählt aber für den Steuersatz (§ 32b Abs. 1 Satz 1 Nr. 3 EStG) */
const freigestellt = (staaten: readonly Auslandsstaat[]): Cent => summe(staaten.filter((s) => s.folge === "progression").map((s) => s.einkuenfteCent));

/** Gründe für eine Pflicht trotz Lohnsteuerabzug, soweit die Eingaben sie zeigen (§ 46 Abs. 2, § 32d Abs. 3 EStG, § 56 EStDV) */
function pflichtgruende(a: Einkommensteuerangaben, anlagen: readonly Personenanlagen[], w: Wissen): string[] {
  const grenze = w.wert("pflichtGrenze");
  const loehne = anlagen.flatMap((p) => p.lohn ?? []);
  // Vor Abzug des Pauschbetrags: Im Zweifel gilt die frühere Frist.
  const ersatz = summe(anlagen.map((p) => p.person.lohnersatz + (p.lohn?.lohnersatzCent ?? 0)));
  const frei = freigestellt(anlagen.flatMap((p) => p.auslandsstaaten));
  const erstattet = summe(a.personen.map((p) => p.krankenversicherung.erstattet + p.pflegeversicherung.erstattet));
  const lohnGrenze = (w.wert("grundfreibetrag") + w.wert("sonderausgabenPauschbetrag")) * a.personen.length + ladeWissen("anlage-n", a.jahr).wert("pauschbetrag");
  const klasse = (k: number): boolean => loehne.some((l) => l.steuerklassen.includes(k));
  return [
    ...(ersatz + frei > grenze ? [`${frei === 0 ? "Lohnersatz" : ersatz === 0 ? "steuerfreie Einkünfte aus dem Ausland" : "Lohnersatz und steuerfreie Einkünfte aus dem Ausland"} über ${alsText(grenze)} (§ 46 Abs. 2 Nr. 1 EStG)`] : []),
    ...(klasse(6) ? ["Lohn mit Steuerklasse 6, also in der Regel von mehreren Arbeitgebern gleichzeitig (§ 46 Abs. 2 Nr. 2 EStG)"] : []),
    ...(erstattet > grenze && summe(loehne.map((l) => l.bruttoarbeitslohnCent)) > lohnGrenze ? [`erstattete Beiträge zur Kranken- und Pflegeversicherung über ${alsText(grenze)} (§ 46 Abs. 2 Nr. 3 EStG)`] : []),
    ...(loehne.length > 1 && klasse(5) ? ["beide mit Lohn, einer davon mit Steuerklasse 5 (§ 46 Abs. 2 Nr. 3a EStG)"] : []),
    ...(anlagen.some(({ kapital: k }) => k && (k.auslandsertraegeCent > 0 || k.verkaeufe.some((v) => v.gewinnCent > 0) || k.fonds?.mitErtrag)) ? ["Kapitalerträge ohne deutschen Steuerabzug, z. B. aus einem ausländischen Depot (§ 32d Abs. 3 EStG)"] : []),
    ...((a.verlustabzug?.vortrag.length ?? 0) > 0 ? [`ein festgestellter Verlustvortrag zum 31.12.${a.jahr - 1} (§ 56 Satz 2 EStDV)`] : []),
    ...(anlagen.some(({ kapital: k }) => k?.kirchensteuer?.fehltBeiBank) ? ["Kapitalerträge, von denen die Bank keine Kirchensteuer einbehalten hat (§ 51a Abs. 2d und 2e EStG)"] : []),
  ];
}

const verkaeufe = (p: Personenanlagen | undefined): { zuVersteuernCent: Cent; verlustCent: Cent } =>
  (p?.immobilienverkauf ?? p?.krypto)?.veraeusserungen ?? { zuVersteuernCent: 0, verlustCent: 0 };

/** Bei gemeinsamer Erklärung mindert der Verlust der einen Person den steuerpflichtigen Gewinn der anderen (BMF-Schreiben zu § 23 EStG, Rz. 41). */
const verlustVomPartner = (anlagen: readonly Personenanlagen[], i: number): Cent => Math.min(verkaeufe(anlagen[i]).zuVersteuernCent, summe(anlagen.filter((_, k) => k !== i).map((p) => verkaeufe(p).verlustCent)));

function personenwerte(p: Personenanlagen, jahr: number, partnerverlust: Cent): EstPersonenwerte {
  const verkauf = verkaeufe(p).zuVersteuernCent - partnerverlust;
  const leistungen = p.krypto?.leistungen.zuVersteuernCent ?? 0;
  const privateVerkaeufeCent = p.immobilienverkauf && einkunft(verkauf);
  const b = p.betrieb;
  const beteiligungen = p.beteiligungen.map(({ feststellung: f, anteil: a }) => ({ name: f.name, einkunftsart: f.einkunftsart, anteilCent: a.einkuenfteCent, einkuenfteCent: einkunft(a.einkuenfteCent) }));
  const gemeinsam = beteiligungen.filter((x) => x.einkunftsart === "vermietung");
  return {
    name: p.person.name,
    betrieb: b && { firma: b.buchhaltung.firma.name, freiberuf: b.buchhaltung.firma.rechtsform === "freiberufler", gewinnCent: b.euer.gewinnCent, einkuenfteCent: einkunft(b.euer.gewinnCent) },
    beteiligungen,
    lohnCent: p.lohn && einkunft(p.lohn.einkuenfteCent),
    versorgungCent: p.lohn?.versorgung?.einkuenfteCent ?? null,
    renteCent: p.rente && einkunft(p.rente.einkuenfteCent + verkauf + leistungen) - einkunft(verkauf + leistungen),
    vermietungCent: p.vermietung.length + gemeinsam.length === 0 ? null : einkunft(summe(p.vermietung.map((v) => v.ueberschussCent))) + summe(gemeinsam.map((x) => x.einkuenfteCent)),
    vermietungFormulare: [...new Set(p.vermietung.map((v) => v.formular))].sort(),
    // Sonstige Einkünfte werden zusammen nur einmal gerundet.
    kryptoCent: p.krypto && einkunft(verkauf + leistungen) - (privateVerkaeufeCent ?? 0),
    privateVerkaeufeCent,
    lohnersatzCent: lohnersatz(p, jahr),
    ausland: p.auslandsstaaten,
  };
}

function gewerbesteuer({ person, gewerbesteuer: erklaerung }: Personenanlagen, gewinn: Cent, jahr: number, w: Wissen): EstGewerbesteuer | null {
  const g = person.gewerbesteuer;
  if (g === null) return null;
  if (g.art === "bescheid") return { name: person.name, messbetragCent: g.messbetrag, zuZahlenCent: g.zuZahlen, geschaetzt: false };
  if (g.art === "datei") {
    if (erklaerung === null) throw new SteuernFehler("Interner Fehler: Die Gewerbesteuerdatei wurde nicht gerechnet.");
    return { name: person.name, messbetragCent: erklaerung.messbetragCent, zuZahlenCent: erklaerung.gewerbesteuerCent, geschaetzt: true };
  }
  const ertrag = abgerundet(Math.max(gewinn, 0), 100, ladeWissen("gewerbesteuer", jahr).wert("ertragAbrundung"));
  const s = gewerbesteuerVon(ertrag - w.wert("gewerbesteuerFreibetrag"), g.hebesatz, jahr);
  return { name: person.name, messbetragCent: s.messbetrag, zuZahlenCent: s.gewerbesteuer, geschaetzt: true };
}

/** Anteile der Person an der Gewerbesteuer ihrer Gesellschaften (§ 35 Abs. 2 EStG) */
const ausBeteiligungen = ({ person, beteiligungen }: Personenanlagen): EstGewerbesteuer[] => beteiligungen.flatMap(({ feststellung: f, anteil: a }) =>
  f.gewerbesteuer ? [{ name: person.name, beteiligung: f.name, messbetragCent: a.messbetragCent ?? 0, zuZahlenCent: a.gewerbesteuerCent ?? 0, geschaetzt: f.gewerbesteuer.geschaetzt }] : []);

/** Eigener Betrieb und Anteile derselben Einkunftsart zusammen, Verluste verrechnet */
const betrieblich = (p: EstPersonenwerte, freiberuf: boolean): Cent =>
  (p.betrieb?.freiberuf === freiberuf ? p.betrieb.einkuenfteCent : 0) + summe(p.beteiligungen.filter((b) => b.einkunftsart === (freiberuf ? "freiberuflich" : "gewerblich")).map((b) => b.einkuenfteCent));
/** Je Einkunftsart ein Wert, darauf kommt es beim Höchstbetrag nach § 35 EStG an. */
const gewerblicheEinkuenfte = (p: EstPersonenwerte): Cent => betrieblich(p, false);
const ohneLohnUndRente = (p: EstPersonenwerte): Cent => betrieblich(p, false) + betrieblich(p, true) + (p.vermietungCent ?? 0) + (p.kryptoCent ?? 0) + (p.privateVerkaeufeCent ?? 0);
const einzelne = (p: EstPersonenwerte): Cent[] => [betrieblich(p, false), betrieblich(p, true), p.lohnCent ?? 0, p.vermietungCent ?? 0, (p.kryptoCent ?? 0) + (p.privateVerkaeufeCent ?? 0) + (p.renteCent ?? 0)];
const positive = (werte: readonly Cent[]): Cent => summe(werte.filter((x) => x > 0));

interface Eingang {
  a: Einkommensteuerangaben;
  anlagen: readonly Personenanlagen[];
  personen: EstPersonenwerte[];
  steuern: EstGewerbesteuer[];
  v: EstVorsorge;
  denkmal: Eigenheimabzug[];
  partei: EstParteispenden | null;
  /** Gesetzt in der Gegenprobe: gilt nur, wo die Steuer für die Ermäßigung nicht reicht */
  parteiGegenprobe: EstParteispenden | null;
  /** Nur beim Abzug nach § 10a EStG: was vom Einkommen abgeht und was zur Steuer kommt */
  av: { abzugCent: Cent; zulageCent: Cent } | null;
  w: Wissen;
}

type ImTarif = { einkuenfteCent: Cent; auslandCent: Cent; kirchensteuerCent: Cent; ohne: Lauf };

/** Vom Einkommen zur Steuer. `kapital` sind Kapitalerträge im normalen Tarif, mit der ausländischen Steuer und der einbehaltenen Kirchensteuer darauf. */
function rechne(x: Eingang, kapital: ImTarif | null): Lauf {
  const lauf = rechneMit(x, x.partei, kapital);
  return lauf.parteispendenGekappt && x.parteiGegenprobe ? rechneMit(x, x.parteiGegenprobe, kapital) : lauf;
}

function rechneMit({ a, anlagen, personen, steuern, v, denkmal, av, w }: Eingang, partei: EstParteispenden | null, kapital: ImTarif | null): Lauf {
  const { jahr } = a;
  const splitting = a.veranlagung === "zusammen";
  const ohneKapital = summe(personen.flatMap(einzelne));
  const summeEinkuenfteCent = ohneKapital + (kapital?.einkuenfteCent ?? 0);
  // Ein Verlust wird nicht um Entlastungsbeträge erhöht (R 10d Abs. 1 EStR).
  const verlustjahr = ohneKapital < 0;
  // Kapitalerträge zählen nur im normalen Tarif mit (R 24a Abs. 1 Satz 2 EStR).
  const entlastung = verlustjahr ? [] : anlagen.flatMap((p, i) => {
    const werte = personen[i];
    return werte ? altersentlastung(werte.name, p.person.geboren, jahr, p.lohn?.aktivlohnCent ?? 0, ohneLohnUndRente(werte) + (p.kapital ? kapital?.einkuenfteCent ?? 0 : 0)) ?? [] : [];
  });
  const altersentlastungCent = verlustjahr ? 0 : Math.min(summe(entlastung.map((x) => x.betragCent)), summeEinkuenfteCent);
  const alleinerziehendCent = verlustjahr ? 0 : Math.min(entlastungsbetrag(a.kinder, w), summeEinkuenfteCent - altersentlastungCent);
  const gesamtbetragCent = summeEinkuenfteCent - altersentlastungCent - alleinerziehendCent;
  // Der Abzug mindert nicht den Gesamtbetrag der Einkünfte: Grenzen für Spenden und Belastungen bleiben gleich (§ 2 Abs. 3 und 4 EStG).
  const verluste = rechneVerluste(a, gesamtbetragCent, personen.map((p) => summe(einzelne(p))));

  const gespendet = auf(a.spenden);
  const spendenHoechstens = abgerundet(Math.max(gesamtbetragCent, 0), w.wert("spendenGrenze"), 1);
  if (!verlustjahr && gespendet > spendenHoechstens) throw new SteuernFehler(`Die Spenden liegen über ${w.wert("spendenGrenze")} % der Einkünfte (${alsText(spendenHoechstens)}). Der Rest geht in spätere Jahre über (§ 10b Abs. 1 EStG). Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);
  const pausch = w.wert("sonderausgabenPauschbetrag") * a.personen.length;
  // Was nach Verlust, Vorsorge und Pauschbetrag keinen Platz hat, geht in spätere Jahre (§ 10b Abs. 1 Satz 9 EStG).
  const spendenCent = Math.min(gespendet, Math.max(0, gesamtbetragCent - (verluste?.vortragAbzugCent ?? 0) - (verluste?.ruecktragAbzugCent ?? 0) - v.altersvorsorge.abziehbarCent - v.sonstigeVorsorge.abziehbarCent - pausch));
  // Im normalen Tarif ist auch die Kirchensteuer auf Kapitalerträge abziehbar (§ 10 Abs. 1 Nr. 4 EStG, BMF zur Abgeltungsteuer, Rn. 150).
  const kirchensteuerCent = auf(a.kirchensteuer.gezahlt + (kapital?.kirchensteuerCent ?? 0)) - ab(a.kirchensteuer.erstattet);
  const betreuungCent = summe(a.kinder.map((k) => betreuung(k, w)));
  const schulgeldCent = summe(a.kinder.map((k) => schulgeld(k, w)));
  // Parteispenden haben eine eigene Grenze und zählen nicht zu den 20 % (§ 10b Abs. 2 EStG).
  const parteispendenCent = partei?.sonderausgabenCent ?? 0;
  const gezahlt = spendenCent + parteispendenCent + kirchensteuerCent + betreuungCent + schulgeldCent;
  const uebrige = Math.max(gezahlt, pausch);

  const b = belastungen(a, gesamtbetragCent, w);
  const einkommenCent = gesamtbetragCent - (verluste?.vortragAbzugCent ?? 0) - (verluste?.ruecktragAbzugCent ?? 0) - v.altersvorsorge.abziehbarCent - v.sonstigeVorsorge.abziehbarCent - (av?.abzugCent ?? 0) - uebrige - b.abziehbarCent - b.pauschbetraegeCent - summe(denkmal.map((d) => d.abzugCent));
  const neben = personen.some((p) => p.lohnCent !== null) ? summe(personen.map((p) => ohneLohnUndRente(p) + (p.renteCent ?? 0))) : 0;
  // Kapitalerträge im Tarif sind hier keine Nebeneinkünfte. Was wegen ihnen an Altersentlastung dazukommt, entfällt nicht auf die Nebeneinkünfte.
  const ueberLohn = (je: readonly Altersentlastung[]): Cent => summe(je.map((x) => Math.max(0, x.betragCent - x.lohnanteilCent)));
  const nebenEntlastung = ueberLohn(kapital?.ohne.altersentlastung ?? entlastung);
  const haerteausgleichCent = haerteausgleich(neben, w, ueberLohn(entlastung), nebenEntlastung);
  const vorKindern = einkommenCent - haerteausgleichCent;

  const ersatz = summe(personen.map((p) => p.lohnersatzCent));
  const frei = freigestellt(personen.flatMap((p) => p.ausland));
  const tarif = (cent: Cent): { steuerCent: Cent; satz: string | null } => steuerMitProgression(ab(Math.max(cent, 0)), ersatz + frei, jahr, splitting);

  const sortiert = [...a.kinder].sort((x, y) => x.geboren.localeCompare(y.geboren)).map((k) => ({ name: k.name, freibetragCent: kinderfreibetrag(k, w), kindergeldCent: kindergeld(k, w) }));
  const { rest, kinder }: { rest: Cent; kinder: EstKindwerte[] } = familienausgleich(sortiert, vorKindern, (cent) => tarif(cent).steuerCent);

  const alle = positive(personen.flatMap(einzelne)) + (kapital?.einkuenfteCent ?? 0);
  const gewerblich = positive(personen.map(gewerblicheEinkuenfte));
  // Ohne positive gewerbliche Einkünfte zählt der Messbetrag dieser Person nicht, auch nicht beim Partner (BMF zu § 35 EStG, Rn. 10).
  const anrechenbar = anrechenbareGewerbesteuer(steuern.filter((s) => personen.some((p) => p.name === s.name && gewerblicheEinkuenfte(p) > 0)), w);
  const haushalt = haushaltsnah(a.haushalt, w);
  const ermaessigungPartei = ermaessigungParteispenden(partei);
  const staaten = personen.flatMap((p) => p.ausland);
  const ermaessigt = (cent: Cent, ohneKapitalSteuer: Anrechnung[] | undefined, tariflichOhneKapital: Cent): { tariflich: Cent; satz: string | null; ausland: Cent; je: Anrechnung[]; gewerbe: Cent; partei: Cent; haushalt: Cent; rest: Cent; fuerKirche: Cent } => {
    const { steuerCent: tariflich, satz } = tarif(cent);
    const aufKapital = kapital ? Math.min(ab(kapital.auslandCent), Math.max(0, tariflich - tariflichOhneKapital)) : 0;
    // Kapitalerträge zählen auch im normalen Tarif nicht für den Höchstbetrag (§ 34c Abs. 1 Satz 3 EStG). Er kommt deshalb aus der Rechnung ohne sie.
    const je = ohneKapitalSteuer ?? rechneAn(staaten, tariflich, ab(Math.max(cent, 0)));
    const ausland = aufKapital + summe(je.map((s) => s.angerechnetCent));
    const gemindert = tariflich - ausland;
    const gewerbe = ermaessigungGewerbesteuer(gemindert, gewerblich, alle, anrechenbar);
    // Reihenfolge: ausländische Steuer, § 35, § 34g, § 35a EStG (R 2 Abs. 2 EStR).
    const fuerPartei = Math.min(ermaessigungPartei, gemindert - gewerbe);
    const fuerHaushalt = Math.min(haushalt, gemindert - gewerbe - fuerPartei);
    return { tariflich, satz, ausland, je, gewerbe, partei: fuerPartei, haushalt: fuerHaushalt, rest: gemindert - gewerbe - fuerPartei - fuerHaushalt, fuerKirche: Math.max(0, gemindert - ermaessigungPartei - haushalt) };
  };

  const zuVersteuernCent = ab(Math.max(rest, 0));
  const e = ermaessigt(rest, kapital?.ohne.anrechnungen, kapital?.ohne.tariflicheSteuerCent ?? 0);
  const kindergeldCent = summe(kinder.map((k) => (k.freibetragBesser ? k.kindergeldCent : 0)));
  // Für den Soli zählen die Freibeträge immer, auch wenn das Kindergeld besser war (§ 3 Abs. 2 SolzG).
  const mitAllenFreibetraegen = vorKindern - summe(kinder.map((k) => k.freibetragCent));
  const soli = ermaessigt(mitAllenFreibetraegen, kapital?.ohne.anrechnungenSoli, kapital?.ohne.tariflichMitFreibetraegenCent ?? 0);
  return {
    summeEinkuenfteCent, altersentlastung: entlastung, altersentlastungCent, nebeneinkuenfteCent: Math.max(0, neben - nebenEntlastung), alleinerziehendCent, gesamtbetragCent, verluste, kirchensteuerBasisCent: soli.fuerKirche + (av?.zulageCent ?? 0), kirchgeldEinkommenCent: ab(Math.max(mitAllenFreibetraegen, 0)), tariflichMitFreibetraegenCent: soli.tariflich,
    uebrigeSonderausgaben: { spendenCent, spendenVortragCent: gespendet - spendenCent, parteispendenCent, kirchensteuerCent, betreuungCent, schulgeldCent, pauschbetrag: gezahlt <= pausch, abziehbarCent: uebrige },
    belastungen: b, einkommenCent, haerteausgleichCent, kinder, zuVersteuernCent,
    progression: e.satz === null ? null : { lohnersatzCent: ersatz, auslandCent: frei, satz: e.satz },
    tariflicheSteuerCent: e.tariflich, auslaendischeSteuerCent: e.ausland, anrechnungen: e.je, anrechnungenSoli: soli.je, ermaessigungGewerbesteuerCent: e.gewerbe, ermaessigungParteispendenCent: e.partei, parteispendenGekappt: e.partei < ermaessigungPartei, ermaessigungHaushaltCent: e.haushalt,
    // Die Zulage kommt nach allen Ermäßigungen dazu (§ 2 Abs. 6 Satz 2 EStG, R 2 Abs. 2 EStR), auch in der Basis der Kirchensteuer (§ 51a Abs. 2 EStG). Beim Soli ist das nicht geklärt, hier zählt sie mit.
    kindergeldCent, einkommensteuerCent: e.rest + ab(kindergeldCent) + (av?.zulageCent ?? 0),
    solidaritaetszuschlagCent: solidaritaetszuschlag(soli.rest + (av?.zulageCent ?? 0), jahr, splitting),
  };
}

/** Kapitalerträge mit festem Satz oder im normalen Tarif, für eine Rechnung mit oder ohne Abzug nach § 10a EStG */
interface Kapitalweg {
  fest: Lauf;
  /** null ohne Kapitalerträge */
  tarif: Lauf | null;
  imTarif: boolean;
  /** Welcher der beiden Wege günstiger ist, hängt vom Kirchensteuerrecht des Landes ab. Das hält nur auf, wenn dieser Weg am Ende zählt. */
  unklar: boolean;
  /** Mindestens so viel spart der normale Tarif, genau so viel bei `ersparnisGenau`. */
  ersparnis: Cent;
  ersparnisGenau: boolean;
  /** Um so viel steigt die Kirchensteuer im normalen Tarif */
  anstieg: Bereich;
}

const laufVon = (x: Kapitalweg, imTarif: boolean): Lauf => (imTarif && x.tarif ? x.tarif : x.fest);
/** Sagt, welche Angabe fehlt. Fehlt keine, geht der Fall nicht. */
function kirchensteuerUnklar(personen: readonly EstPerson[]): SteuernFehler {
  const [mitglied, zweites] = personen.filter((p) => p.kirchensteuerpflichtig);
  const k = mitglied?.kirche ?? null;
  const fehlt = zweites ? [] : [
    ...(k ? [] : ["„land“ (Bundesland)", "„gemeinschaft“ (welche Kirche)"]),
    ...((k?.ganzesJahr ?? null) === null ? ["„ganzesJahr“ (ob Ehe und Kirche das ganze Jahr galten)"] : []),
    ...((k?.beitraege ?? null) === null ? ["„beitraegeAndereGemeinschaft“ (ob jemand von euch Beiträge an eine Religionsgemeinschaft ohne Kirchensteuer zahlt)"] : []),
  ];
  return new SteuernFehler(`Günstigerprüfung: ${zweites ? "Ihr seid beide in der Kirche, aber euer Kirchensteuersatz oder die Zeit in der Kirche ist verschieden" : "Nur eine Person ist in der Kirche"}. Ob der normale Tarif für die Kapitalerträge günstiger ist, hängt hier von eurer Kirchensteuer ab${zweites ? "" : " und davon, ob ihr Kirchgeld zahlt und wie viel"}. ${fehlt.length > 0
    ? `Es fehlt in der Einkommensteuerdatei bei ${mitglied?.name ?? "der Person in der Kirche"} unter „kirche“: ${fehlt.join(", ")}. Trag das ein und rechne noch einmal. Bleibt es danach offen, wird der Fall nicht unterstützt.`
    : "Mit euren Angaben ist das nicht sicher zu entscheiden, der Fall wird nicht unterstützt."} Dann bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden. Das Ergebnis mit festem Satz zeigt der Befehl „anlage-kap“.`);
}

/**
 * Abzug oder Zulage, wenn es auch Kapitalerträge gibt. Ist bei einem der beiden Wege offen, wie die Kapitalerträge besteuert werden, muss jede Möglichkeit zum selben Ergebnis führen.
 * „ungefaehr“: Die Entscheidung steht fest, die Höhe der Ersparnis hängt aber vom offenen Weg ab.
 */
function vergleicheAltersvorsorge(av: AnlageAv, ohne: Kapitalweg, mit: Kapitalweg, festSteuer: Cent, a: Einkommensteuerangaben): { entscheidung: AvEntscheidung; ungefaehr: boolean } {
  const offen = ohne.unklar || mit.unklar;
  const stand = (x: Kapitalweg, imTarif: boolean, zulage: Cent): Steuerstand => {
    const lauf = laufVon(x, imTarif);
    const fest = imTarif ? 0 : festSteuer;
    // Bei gemischten Wegen gehört die feste Steuer auch zum Vergleich nach Tarif. Sonst hebt sie sich auf.
    return { tariflicheSteuerCent: lauf.tariflicheSteuerCent + (offen ? fest : 0), festzusetzenCent: lauf.einkommensteuerCent - zulage + fest, kinder: lauf.kinder, kapitalImTarif: !offen && imTarif };
  };
  const pruefe = (o: boolean, m: boolean): AvEntscheidung => pruefeGuenstiger(av, stand(ohne, o, 0), stand(mit, m, avWerte(av).zulageCent));
  if (!offen) return { entscheidung: pruefe(ohne.imTarif, mit.imTarif), ungefaehr: false };
  if (ohne.unklar && mit.unklar) throw kirchensteuerUnklar(a.personen);
  const klar = ohne.unklar ? mit.imTarif : ohne.imTarif;
  // Ein Weg, der abbricht, tritt vielleicht gar nicht ein. Seine Meldung gilt nur, wenn alle abbrechen, sonst liegt es an der offenen Kirchensteuer.
  const wege = ([[klar, klar], [!klar, !klar], ohne.unklar ? [!klar, klar] : [klar, !klar]] as const).map(([o, m]) => {
    try {
      return pruefe(o, m);
    } catch (fehler) {
      if (fehler instanceof SteuernFehler) return fehler;
      throw fehler;
    }
  });
  const [entscheidung] = wege;
  if (entscheidung instanceof SteuernFehler && wege.every((x) => x instanceof SteuernFehler)) throw entscheidung;
  if (!entscheidung || entscheidung instanceof SteuernFehler || wege.some((x) => x instanceof SteuernFehler || x.guenstiger !== entscheidung.guenstiger)) throw kirchensteuerUnklar(a.personen);
  return { entscheidung, ungefaehr: true };
}

/** Alles, was sich ändern könnte, wenn ein nicht ausgenutzter Teil der Parteispenden doch als Sonderausgabe zählt */
const entscheidend = (e: Einkommensteuer): string => JSON.stringify([e.abschluss, e.einkommensteuerCent, e.kapital?.besteuerung, e.kirchensteuerKapital?.betragCent, e.anlageAv?.guenstiger, e.kinder.map((k) => k.freibetragBesser)]);

/** Rechnet Einkommensteuer und Soli. Die Einkünfte kommen aus den Anlagen, jede wird hier mit ihren eigenen Regeln gerechnet. */
export function berechneEinkommensteuer(a: Einkommensteuerangaben, anlagenTexte: readonly string[], heute: Tag): Einkommensteuer {
  const { ergebnis, parteispendenGekappt } = berechne(a, anlagenTexte, heute, false);
  if (!parteispendenGekappt || (ergebnis.parteispenden?.parteienCent ?? 0) === 0) return ergebnis;
  // Reicht die Steuer nicht für die Ermäßigung, ist offen, welche Spenden noch als Sonderausgaben zählen (§ 10b Abs. 2 Satz 2 EStG: „gewährt“). Meist bleibt das Ergebnis gleich.
  const unklar = (): SteuernFehler => new SteuernFehler("Parteispenden: Deine Steuer ist zu niedrig für die ganze Ermäßigung. Ob der Rest als Sonderausgabe zählt, haben wir amtlich nicht geklärt gefunden (§ 10b Abs. 2 Satz 2 EStG), und hier hängt das Ergebnis davon ab. Das wird nicht unterstützt. Bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.");
  let gegenprobe: Einkommensteuer;
  try {
    gegenprobe = berechne(a, anlagenTexte, heute, true).ergebnis;
  } catch (fehler) {
    throw fehler instanceof SteuernFehler ? unklar() : fehler;
  }
  if (entscheidend(gegenprobe) !== entscheidend(ergebnis)) throw unklar();
  return ergebnis;
}

function berechne(a: Einkommensteuerangaben, anlagenTexte: readonly string[], heute: Tag, gegenprobe: boolean): { ergebnis: Einkommensteuer; parteispendenGekappt: boolean } {
  const { jahr } = a;
  const w = ladeWissen("einkommensteuer", jahr);
  const { personen: anlagen, altersvorsorge } = ordneAnlagenZu(a, anlagenTexte, heute);
  const personen = anlagen.map((p, i) => personenwerte(p, jahr, verlustVomPartner(anlagen, i)));
  const steuerJe = anlagen.map((p, i) => gewerbesteuer(p, personen[i]?.betrieb?.einkuenfteCent ?? 0, jahr, w));
  const anteilJe = anlagen.map(ausBeteiligungen);
  const steuern = anlagen.flatMap((_, i) => [...(steuerJe[i] ? [steuerJe[i]] : []), ...(anteilJe[i] ?? [])]);
  const v = vorsorge(a, w, summe(anlagen.map((p) => rentenvorsorge(p.rente))));
  const denkmal = eigenheimabzuege(a.denkmal, jahr);
  const partei = parteispenden(a, w);
  const eingang: Eingang = { a, anlagen, personen, steuern, v, denkmal, partei, parteiGegenprobe: gegenprobe ? parteispenden(a, w, true) : null, av: null, w };

  // Kapitalerträge: erst mit dem festen Satz, dann im normalen Tarif. Der kleinere Betrag zählt (§ 32d Abs. 6 EStG).
  const kap = anlagen.find((p) => p.kapital !== null);
  const k = kap?.kapital ?? null;
  const festSteuer = k ? ab(k.steuerCent) : 0;
  const festSoli = k ? abgerundet(festSteuer, w.wert("soliSatz"), 1) : 0;
  const kirche = k?.kirchensteuer ?? null;
  const festKirche = kirche ? prozent(festSteuer, kirche.satz) : 0;
  const verlustjahr = summe(personen.flatMap(einzelne)) < 0;
  if (k && (verlustjahr || a.verlustabzug)) throw new SteuernFehler(`${verlustjahr ? "Die Einkünfte ergeben zusammen einen Verlust" : "Es gibt einen Verlust aus einem anderen Jahr"}, und es gibt Kapitalerträge. Ob der normale Tarif dann günstiger ist, hängt davon ab, wie viel Verlust er verbraucht (§ 32d Abs. 6, § 10d EStG). Das wird nicht unterstützt. Hat die Bank von allen Erträgen Steuer einbehalten und willst du daran nichts ändern, lass die Datei zur Anlage KAP weg und setz „kapital“ auf false. Sonst bitte an eine Steuerberatung wenden.`);
  if (verlustjahr && personen.some((p) => p.ausland.length > 0)) throw new SteuernFehler("Die Einkünfte ergeben zusammen einen Verlust, und es gibt Einkünfte aus dem Ausland. Wie sie zusammen zählen, wird nicht unterstützt (§ 2a, § 10d EStG). Bitte an eine Steuerberatung wenden.");
  const mitglieder = a.personen.filter((p) => p.kirchensteuerpflichtig);
  const mitglied = mitglieder.length === 1 ? mitglieder[0] : undefined;
  // Zwei Mitglieder mit verschiedenen Ländern können verschiedene Sätze haben.
  const verschiedeneLaender = new Set([...(kirche ? [kirche.land] : []), ...mitglieder.flatMap((p) => p.kirche?.land ?? [])]).size > 1;
  const mitKapital = (x: Eingang): Kapitalweg => {
    const ohne = rechne(x, null);
    const mit = k && k.rechnung.einkuenfteCent > 0
      ? rechne(x, { einkuenfteCent: ab(k.rechnung.einkuenfteCent), auslandCent: k.auslaendischeSteuerCent, kirchensteuerCent: kirche?.einbehaltenCent ?? 0, ohne })
      : null;
    if (!mit) return { fest: ohne, tarif: null, imTarif: false, unklar: false, ersparnis: 0, ersparnisGenau: true, anstieg: { vonCent: 0, bisCent: 0 } };
    const { dazu: anstieg, imVergleich } = kirchensteuerAnstieg({
      jahr, basisOhneCent: ohne.kirchensteuerBasisCent, basisMitCent: mit.kirchensteuerBasisCent, einkommenOhneCent: ohne.kirchgeldEinkommenCent, einkommenMitCent: mit.kirchgeldEinkommenCent,
      kapitalCent: kirche ? mit.summeEinkuenfteCent - ohne.summeEinkuenfteCent : 0, festeKirchensteuerCent: festKirche,
      kinderfreibetraege: { cent: summe(ohne.kinder.map((x) => x.freibetragCent)), einseitig: a.kinder.some((x) => x.freibetraege === "halb") },
      satz: verschiedeneLaender ? null : kirche?.satz ?? null, land: kirche?.land ?? mitglied?.kirche?.land ?? null, gemeinschaft: kirche?.badWimpfen ? "katholisch" : mitglied?.kirche?.gemeinschaft ?? null, badWimpfen: kirche?.badWimpfen || mitglieder.some((p) => p.kirche?.badWimpfen) || (kirche || mitglied?.kirche ? false : null),
      // Für die Person mit den Kapitalerträgen steht es schon in der Datei zur Anlage KAP. Sind beide in der Kirche, zählt nur ein ausdrückliches Nein.
      ganzesJahrInDerKirche: mitglieder.every((p) => (kirche && p === kap?.person) || (mitglied ? p.kirche?.ganzesJahr === true : p.kirche?.ganzesJahr !== false)),
      vollesKirchgeld: mitglied?.kirche?.ganzesJahr === true && mitglied.kirche.beitraege === false,
      personen: a.personen.map((p, i) => {
        const ohneCent = summe(personen[i] ? einzelne(personen[i]) : []);
        const entlastung = (lauf: Lauf): Cent => summe(lauf.altersentlastung.filter((x) => x.name === p.name).map((x) => x.betragCent));
        return { mitglied: p.kirchensteuerpflichtig, entlastungOhneCent: entlastung(ohne), entlastungMitCent: entlastung(mit), ohneCent, mitCent: ohneCent + (kap?.person === p ? mit.summeEinkuenfteCent - ohne.summeEinkuenfteCent : 0) };
      }),
    });
    const vorKirche = ohne.einkommensteuerCent + ohne.solidaritaetszuschlagCent + festSteuer + festSoli + festKirche - mit.einkommensteuerCent - mit.solidaritaetszuschlagCent;
    const ersparnis = vorKirche - imVergleich.bisCent;
    return { fest: ohne, tarif: mit, imTarif: ersparnis > 0, unklar: ersparnis > 0 !== vorKirche - imVergleich.vonCent > 0, ersparnis, ersparnisGenau: imVergleich.vonCent === imVergleich.bisCent, anstieg };
  };
  const ohneAbzug = mitKapital(eingang);

  // Altersvorsorge: Zulage oder Abzug, der bessere Weg zählt (§ 10a Abs. 2 EStG). Verglichen wird nur die Einkommensteuer, ohne Soli und Kirchensteuer.
  const av = altersvorsorge && berechneAnlageAv({ ...altersvorsorge, zuVersteuerndesEinkommen: null });
  const mitAbzug = av && mitKapital({ ...eingang, av: avWerte(av) });
  const vergleich = av && mitAbzug && vergleicheAltersvorsorge(av, ohneAbzug, mitAbzug, festSteuer, a);
  const entscheidung = vergleich && vergleich.entscheidung;
  const weg = mitAbzug && entscheidung?.guenstiger === "abzug" ? mitAbzug : ohneAbzug;
  if (weg.unklar) throw kirchensteuerUnklar(a.personen);
  const { imTarif, ersparnis, ersparnisGenau, anstieg } = weg;
  const lauf = laufVon(weg, imTarif);
  const einkommensteuerCent = lauf.einkommensteuerCent + (imTarif ? 0 : festSteuer);
  const soli = lauf.solidaritaetszuschlagCent + (imTarif ? 0 : festSoli);

  const angerechnet = {
    lohnsteuerCent: auf(summe(anlagen.map((p) => p.lohn?.lohnsteuerCent ?? 0))),
    kapitalertragsteuerCent: auf(k?.einbehalteneSteuerCent ?? 0),
    vorauszahlungenCent: a.vorauszahlungen.einkommensteuer,
    soliLohnCent: summe(anlagen.map((p) => p.lohn?.solidaritaetszuschlagCent ?? 0)),
    soliKapitalCent: k?.einbehaltenerSolidaritaetszuschlagCent ?? 0,
    soliVorauszahlungenCent: a.vorauszahlungen.solidaritaetszuschlag,
  };
  const estRest = einkommensteuerCent - angerechnet.lohnsteuerCent - angerechnet.kapitalertragsteuerCent - angerechnet.vorauszahlungenCent;
  const soliRest = soli - angerechnet.soliLohnCent - angerechnet.soliKapitalCent - angerechnet.soliVorauszahlungenCent;

  const genau = anstieg.vonCent === anstieg.bisCent;
  const kirchenbetrag = imTarif ? (genau ? anstieg.vonCent : null) : festKirche;
  const kirchensteuerKapital: EstKapitalkirchensteuer | null = kirche && { satz: kirche.satz, betragCent: kirchenbetrag, einbehaltenCent: kirche.einbehaltenCent, restCent: kirchenbetrag === null ? null : kirchenbetrag - kirche.einbehaltenCent };
  const kirchenrest = kirchensteuerKapital?.restCent ?? 0;

  const nurLohn = personen.every((p) => p.betrieb === null && p.beteiligungen.length === 0 && p.vermietungCent === null && p.kryptoCent === null && p.privateVerkaeufeCent === null && p.renteCent === null) && personen.some((p) => p.lohnCent !== null);
  const pflicht = nurLohn ? pflichtgruende(a, anlagen, w) : [];
  const betriebe = personen.map((p, i) => (p.betrieb ? { freiberuf: p.betrieb.freiberuf, gewinnCent: p.betrieb.einkuenfteCent, steuer: steuerJe[i] ?? null } : null));
  const anteile = anlagen.map((p, i) => p.beteiligungen.map(({ feststellung: f }, n) => ({
    name: f.name, einkunftsart: f.einkunftsart, paarZusammen: f.paarZusammen, einkuenfteCent: personen[i]?.beteiligungen[n]?.einkuenfteCent ?? 0,
    steuer: anteilJe[i]?.find((s) => s.beteiligung === f.name) ?? null,
  })));
  const nichtZugeordnet = ausFeststellung(anlagen, (f) => f.nichtZugeordnet);
  const kapital = k && { besteuerung: imTarif ? "tarif" as const : "abgeltung" as const, einkuenfteCent: k.rechnung.einkuenfteCent, steuerCent: imTarif ? 0 : festSteuer, ersparnisCent: Math.max(ersparnis, 0), ...(imTarif && !ersparnisGenau ? { ersparnisMindestens: true as const } : {}) };
  const { solidaritaetszuschlagCent: _, anrechnungenSoli: _soli, kirchensteuerBasisCent: _basis, kirchgeldEinkommenCent: _kirchgeld, tariflichMitFreibetraegenCent: _tariflich, nebeneinkuenfteCent: _neben, parteispendenGekappt: _gekappt, ...werte } = lauf;
  const ergebnis: Omit<Einkommensteuer, "rechenweg" | "hinweise"> = {
    art: "einkommensteuer", jahr, name: personen.map((p) => p.name).join(" und "), veranlagung: a.veranlagung, warnungen: [...doppelteWohnung(anlagen, a.verschiedeneWohnungen), ...geplanteVerkaeufe(anlagen), ...nichtZugeordnet], offen: [...nichtZugeordnet, ...offenePunkte(anlagen, steuern), ...verlustOffen(lauf.verluste, jahr), ...(av?.offen ?? [])], personen, denkmal,
    ...werte, altersvorsorge: v.altersvorsorge, sonstigeVorsorge: v.sonstigeVorsorge,
    gewerbesteuer: steuern, parteispenden: partei, anlageAv: entscheidung, kapital, kirchensteuerKapital, einkommensteuerCent, solidaritaetszuschlagCent: soli, angerechnet,
    abschluss: { einkommensteuerCent: estRest, solidaritaetszuschlagCent: soliRest, summeCent: estRest + soliRest + kirchenrest },
    abgabefrist: fristSteuererklaerungen(jahr),
    pflichtgruende: pflicht,
    freiwilligBis: nurLohn && pflicht.length === 0 ? `${jahr + w.wert("antragsfrist")}-12-31` as Tag : null,
    eintragungen: [...eintragungen(a, betriebe, anteile, imTarif && kap ? kap.person : null, w, anlagen.map((p) => p.rente?.vorsorge ?? null)), ...auslandEintragungen(personen, jahr), ...eigenheimEintragungen(denkmal, jahr), ...verlustEintragungen(lauf.verluste, jahr), ...(av?.ausfuellhilfe ?? [])],
    nichtUnterstuetzt: EST_NICHT_UNTERSTUETZT,
  };
  // Auch die Wege, die am Ende nicht zählen: Sie entscheiden mit, was günstiger ist.
  const parteispendenGekappt = [ohneAbzug, mitAbzug].some((x) => x && (x.fest.parteispendenGekappt || x.tarif?.parteispendenGekappt));
  return { parteispendenGekappt, ergebnis: { ...ergebnis, rechenweg: rechenweg(ergebnis, v, anlagen, av, w), hinweise: [...pflichtMitRente(anlagen, weg.fest.gesamtbetragCent, weg.fest.nebeneinkuenfteCent, w), ...krankengeldHinweise(anlagen, a.jahr), ...hinweise(ergebnis, a, anlagen), ...(av ? avHinweise(ergebnis, av, vergleich?.ungefaehr === true, a) : [])] } };
}

function rechenweg(e: Omit<Einkommensteuer, "rechenweg" | "hinweise">, v: EstVorsorge, anlagen: readonly Personenanlagen[], av: AnlageAv | null, w: Wissen): string[] {
  const { sonstigeVorsorge: s, altersvorsorge: alter, uebrigeSonderausgaben: u, belastungen: b } = e;
  const zusammen = e.veranlagung === "zusammen";
  const wer = (name: string): string => (zusammen ? `${name}: ` : "");
  const weg: string[] = [];
  for (const p of e.personen) {
    if (p.betrieb) weg.push(`${wer(p.name)}Gewinn laut EÜR ${alsText(p.betrieb.gewinnCent)}, in vollen Euro ${alsText(p.betrieb.einkuenfteCent)}.`);
    for (const b of p.beteiligungen) weg.push(`${wer(p.name)}Anteil an „${b.name}“ ${alsText(b.anteilCent)}, in vollen Euro ${alsText(b.einkuenfteCent)}. Den Weg dorthin zeigt der Befehl „feststellung“.`);
    if (p.lohnCent !== null) weg.push(`${wer(p.name)}Lohn nach Abzug der Werbungskosten oder des Pauschbetrags ${alsText(p.lohnCent)}${p.versorgungCent === null ? "" : `, davon Pension oder Betriebsrente ${alsText(p.versorgungCent)}`} (Anlage N).`);
    if (p.renteCent !== null) weg.push(`${wer(p.name)}Renten, steuerpflichtiger Teil nach Werbungskosten oder Pauschbetrag ${alsText(p.renteCent)} (Anlage R). Den Weg dorthin zeigt der Befehl „anlage-r“.`);
    if (p.vermietungCent !== null) weg.push(`${wer(p.name)}Vermietung ${alsText(p.vermietungCent)} (${p.beteiligungen.some((b) => b.einkunftsart === "vermietung") ? "mit Anteilen an gemeinsamer Vermietung" : p.vermietungFormulare.join(" und ")}).`);
    if (p.privateVerkaeufeCent !== null) weg.push(`${wer(p.name)}Private Verkäufe nach der Freigrenze ${alsText(p.privateVerkaeufeCent)}, auch aus Krypto (§ 23 EStG).`);
    if (p.kryptoCent !== null) weg.push(`${wer(p.name)}Krypto nach den Freigrenzen ${alsText(p.kryptoCent)} (§§ 22 und 23 EStG).`);
  }
  anlagen.forEach((p, i) => {
    const cent = verlustVomPartner(anlagen, i);
    if (cent > 0) weg.push(`${wer(p.person.name)}Gewinn aus privaten Verkäufen um den Verlust der anderen Person gemindert: ${alsText(cent)} (BMF-Schreiben zu § 23 EStG, Rz. 41).`);
  });
  for (const x of e.altersentlastung) weg.push(`${wer(x.name)}Altersentlastungsbetrag: ${String(x.satz).replace(".", ",")} % von ${alsText(x.grundlageCent)}, höchstens ${alsText(x.hoechstensCent)}, ergibt ${alsText(x.betragCent)}. Maßgebend ist das Jahr ${x.jahr}, Renten und Pensionen zählen nicht mit (§ 24a EStG).`);
  if (e.alleinerziehendCent > 0) weg.push(`Entlastungsbetrag für Alleinerziehende: ${alsText(e.alleinerziehendCent)} (§ 24b EStG).`);
  weg.push(...verlustRechenweg(e.verluste, e.jahr, zusammen));
  if (alter.beitraegeCent > 0) weg.push(`Altersvorsorge: gezahlt ${alsText(alter.beitraegeCent)}, Höchstbetrag ${alsText(alter.hoechstensCent)}${alter.arbeitgeberCent > 0 ? `, abzüglich des steuerfreien Anteils der Arbeitgeber ${alsText(alter.arbeitgeberCent)}` : ""}: abziehbar ${alsText(alter.abziehbarCent)} (§ 10 Abs. 3 EStG).`);
  if (v.gekuerztCent > 0) weg.push(`Krankenversicherung mit Krankengeld: ${w.wert("krankengeldKuerzung")} % sind kein Basisschutz, das sind ${alsText(v.gekuerztCent)}. Sie zählen zu den weiteren Versicherungen (§ 10 Abs. 1 Nr. 3 und 3a EStG).`);
  weg.push(s.basisCent >= s.hoechstensCent
    ? `Kranken- und Pflegeversicherung: Der Basisschutz ${alsText(s.basisCent)} ist voll abziehbar. Er erreicht den Höchstbetrag ${alsText(s.hoechstensCent)}, weitere Versicherungen (${alsText(s.weitereCent)}) bringen nichts mehr (§ 10 Abs. 4 EStG).`
    : `Kranken- und Pflegeversicherung ${alsText(s.basisCent)} und weitere Versicherungen ${alsText(s.weitereCent)}, zusammen höchstens ${alsText(s.hoechstensCent)}: abziehbar ${alsText(s.abziehbarCent)} (§ 10 Abs. 4 EStG).`);
  if (av && e.anlageAv) weg.push(...av.rechenweg, e.anlageAv.guenstiger === "abzug"
    ? `Anlage AV: Der Abzug spart ${alsText(e.anlageAv.ersparnisCent)} Einkommensteuer, mehr als die Zulage von ${alsText(av.zulageCent)}. Abgezogen werden ${alsText(e.anlageAv.abzugCent)}, die Zulage ${alsText(e.anlageAv.zulageCent)} kommt zur Steuer dazu. Es bleiben ${alsText(e.anlageAv.zusaetzlichCent)} (§ 10a Abs. 2 EStG).`
    : `Anlage AV: Der Abzug würde ${alsText(e.anlageAv.ersparnisCent)} Einkommensteuer sparen, nach allen Ermäßigungen gerechnet. Das ist nicht mehr als die Zulage von ${alsText(av.zulageCent)}. Es bleibt bei der Zulage im Vertrag, abgezogen wird nichts (§ 10a Abs. 2 EStG).`);
  const posten = ([["Spenden", u.spendenCent], ["Parteispenden", u.parteispendenCent], ["Kirchensteuer", u.kirchensteuerCent], ["Kinderbetreuung", u.betreuungCent], ["Schulgeld", u.schulgeldCent]] as const).filter(([, c]) => c > 0);
  weg.push(u.pauschbetrag
    ? `Spenden, Kirchensteuer, Kinderbetreuung und Schulgeld liegen nicht über dem Pauschbetrag. Es zählen ${alsText(u.abziehbarCent)} (§ 10c EStG).`
    : `Weitere Sonderausgaben: ${posten.map(([t, c]) => `${t} ${alsText(c)}`).join(", ")}. Zusammen ${alsText(u.abziehbarCent)}.`);
  if (b.aufwendungenCent > 0) weg.push(`Außergewöhnliche Belastungen ${alsText(b.aufwendungenCent)}, davon selbst zu tragen ${alsText(b.zumutbarCent)}: abziehbar ${alsText(b.abziehbarCent)} (§ 33 EStG).`);
  if (b.pauschbetraegeCent > 0) weg.push(`Pauschbeträge für Behinderung, Hinterbliebene, Pflege und auswärtige Ausbildung: ${alsText(b.pauschbetraegeCent)} (§§ 33a und 33b EStG).`);
  weg.push(...eigenheimRechenweg(e.denkmal));
  if (e.haerteausgleichCent > 0) weg.push(`Kleine Nebeneinkünfte neben dem Lohn: ${alsText(e.haerteausgleichCent)} bleiben frei (§ 46 Abs. 3 EStG, § 70 EStDV).`);
  for (const k of e.kinder) weg.push(`${k.name}: Der Freibetrag ${alsText(k.freibetragCent)} spart ${alsText(k.ersparnisCent)}, das Kindergeld beträgt ${alsText(k.kindergeldCent)}. ${k.freibetragBesser ? "Der Freibetrag ist besser. Das Kindergeld wird dafür zur Steuer gerechnet" : "Das Kindergeld ist besser oder gleich gut, der Freibetrag zählt nur für den Soli"} (§ 31 EStG).`);
  const steuerfrei = e.progression && ([["Lohnersatz", e.progression.lohnersatzCent], ["Einkünfte aus dem Ausland", e.progression.auslandCent]] as const).filter(([, c]) => c > 0).map(([t, c]) => `${t} ${alsText(c)}`);
  weg.push(e.progression && steuerfrei
    ? `Zu versteuern: ${alsText(e.zuVersteuernCent)}. ${steuerfrei.join(" und ")} ${steuerfrei.length === 1 && e.progression.auslandCent === 0 ? "ist steuerfrei, erhöht" : "sind steuerfrei, erhöhen"} aber den Steuersatz auf ${e.progression.satz} %. Steuer: ${alsText(e.tariflicheSteuerCent)} (§§ 32a und 32b EStG).`
    : `Zu versteuern, auf volle Euro abgerundet: ${alsText(e.zuVersteuernCent)}. Steuer nach dem ${zusammen ? "Splittingtarif" : "Grundtarif"} (§ 32a EStG): ${alsText(e.tariflicheSteuerCent)}.`);
  for (const s of e.anrechnungen) weg.push(`Steuer aus „${s.staat}“: ${alsText(s.steuerCent)} auf Einkünfte von ${alsText(s.einkuenfteCent)}. Höchstens zählt der deutsche Durchschnittssatz darauf, ${alsText(s.hoechstensCent)}. Angerechnet: ${alsText(s.angerechnetCent)} (§ 34c Abs. 1 EStG).`);
  for (const p of e.personen) for (const s of p.ausland) if (s.abgezogenCent > 0) weg.push(`${wer(p.name)}Steuer aus „${s.staat}“ ${alsText(s.abgezogenCent)} ist schon von den Einkünften abgezogen (§ 34c Abs. 2 EStG).`);
  for (const g of e.gewerbesteuer) {
    if (g.beteiligung !== undefined) {
      if (g.messbetragCent > 0) weg.push(`${wer(g.name)}Gewerbesteuer von „${g.beteiligung}“, Anteil${g.geschaetzt ? ", geschätzt" : ""}: Messbetrag ${alsText(g.messbetragCent)}, Gewerbesteuer ${alsText(g.zuZahlenCent)}.`);
      continue;
    }
    const datei = anlagen.some((p) => p.person.name === g.name && p.gewerbesteuer !== null);
    if (datei) weg.push(`${wer(g.name)}Gewerbesteuer aus der Gewerbesteuerdatei gerechnet: Messbetrag ${alsText(g.messbetragCent)}, Gewerbesteuer ${alsText(g.zuZahlenCent)}. Den Weg dorthin zeigt der Befehl „gewerbesteuer“.`);
    else if (g.geschaetzt) weg.push(`${wer(g.name)}Gewerbesteuer geschätzt: Gewinn auf volle 100 € abgerundet, minus Freibetrag ${alsText(w.wert("gewerbesteuerFreibetrag"))}, ergibt Messbetrag ${alsText(g.messbetragCent)} und Gewerbesteuer ${alsText(g.zuZahlenCent)}.`);
  }
  for (const p of e.personen) if (gewerblicheEinkuenfte(p) <= 0 && e.gewerbesteuer.some((g) => g.name === p.name && g.messbetragCent > 0)) weg.push(`${wer(p.name)}Die gewerblichen Einkünfte sind zusammen nicht positiv. Der Messbetrag zählt deshalb nicht für die Anrechnung (BMF zu § 35 EStG, Rn. 10).`);
  if (e.gewerbesteuer.length > 0) weg.push(`Angerechnete Gewerbesteuer: ${w.wert("gewerbesteuerFaktor")} × Messbetrag, höchstens die zu zahlende Gewerbesteuer${e.gewerbesteuer.length > 1 ? ", für jeden Betrieb einzeln," : ""} und der Teil der Einkommensteuer, der auf das Gewerbe fällt: ${alsText(e.ermaessigungGewerbesteuerCent)} (§ 35 EStG).`);
  weg.push(...parteispendenRechenweg(e.parteispenden, e.ermaessigungParteispendenCent, w));
  if (e.ermaessigungHaushaltCent > 0) weg.push(`Hilfe im Haushalt und Handwerker: ${w.wert("haushaltAnteil")} % der Arbeitskosten bis zu den Höchstbeträgen, das sind ${alsText(e.ermaessigungHaushaltCent)} weniger Steuer (§ 35a EStG).`);
  const kap = anlagen.find((p) => p.kapital)?.kapital;
  const kirche = e.kirchensteuerKapital;
  const mitKirche = anlagen.some((p) => p.person.kirchensteuerpflichtig) ? ", Soli und Kirchensteuer mitgerechnet" : "";
  if (e.kapital && kap) weg.push(e.kapital.besteuerung === "tarif"
    ? `Kapitalerträge ${alsText(e.kapital.einkuenfteCent)}: Der normale Tarif ist um ${e.kapital.ersparnisMindestens ? "mindestens " : ""}${alsText(e.kapital.ersparnisCent)} günstiger als der feste Satz${mitKirche}. Sie stehen deshalb in den Einkünften (§ 32d Abs. 6 EStG).`
    : `Kapitalerträge ${alsText(e.kapital.einkuenfteCent)}: Der feste Satz ist mindestens so günstig wie der normale Tarif${mitKirche}. Steuer ${alsText(e.kapital.steuerCent)}${kirche ? `, wegen der Kirchensteuer schon ermäßigt` : ""} (§ 32d EStG).`);
  if (kirche && kirche.betragCent !== null) weg.push(e.kapital?.besteuerung === "tarif"
    ? `Kirchensteuer, die durch die Kapitalerträge dazukommt: ${kirche.satz} % der zusätzlichen Einkommensteuer, ${alsText(kirche.betragCent)} (§ 51a EStG). Die Kirchensteuer auf dein übriges Einkommen fehlt hier.`
    : `Kirchensteuer auf die Kapitalerträge: ${kirche.satz} % von ${alsText(e.kapital?.steuerCent ?? 0)}, das sind ${alsText(kirche.betragCent)} (§ 51a EStG).`);
  weg.push(`Soli: Freigrenze ${alsText(w.wert(zusammen ? "soliFreigrenzeSplitting" : "soliFreigrenze"))} für die Steuer nach dem Tarif${e.kapital?.besteuerung === "abgeltung" ? ", auf die feste Steuer für Kapitalerträge ohne Freigrenze" : ""}: ${alsText(e.solidaritaetszuschlagCent)} (§§ 3 und 4 SolzG).`);
  return weg;
}

function avHinweise(e: Omit<Einkommensteuer, "rechenweg" | "hinweise">, av: AnlageAv, ungefaehr: boolean, a: Einkommensteuerangaben): string[] {
  const abzug = e.anlageAv?.guenstiger === "abzug";
  const nurEinMitglied = a.personen.some((p) => p.kirchensteuerpflichtig) && a.personen.some((p) => !p.kirchensteuerpflichtig);
  const ohneUrteil = e.ermaessigungGewerbesteuerCent + e.ermaessigungParteispendenCent + e.auslaendischeSteuerCent > 0;
  return [
    ...av.hinweise,
    ...(e.anlageAv?.ermaessigungEntscheidet ? [`Altersvorsorge: Nach dem Steuertarif allein wäre der Abzug besser. Durch deine Ermäßigungen bringt er aber nicht mehr als die Zulage, deshalb entfällt er (Bundesfinanzhof, Urteil vom 09.04.2025, X R 11/21).${ohneUrteil ? " Das Urteil nennt nur Haushaltshilfen und Handwerker. Dass es auch für Gewerbesteuer, Parteispenden und ausländische Steuer gilt, ist unser eigener Schluss." : ""}`] : []),
    ...(abzug && e.anlageAv?.aufteilung && e.anlageAv.aufteilung.length > 1 ? [`Den Steuervorteil über die Zulage hinaus stellt das Finanzamt für jede Person fest: ${e.anlageAv.aufteilung.map((x) => `${x.name} ${alsText(x.betragCent)}`).join(", ")} (§ 10a Abs. 4 EStG). Auf die Steuer hat das keinen Einfluss.`] : []),
    ...(abzug && av.zulageCent % 100 !== 0 ? ["Ob das Finanzamt die Zulage auf volle Euro abrundet, haben wir amtlich nicht belegt. Die Steuer kann um bis zu einen Euro abweichen."] : []),
    ...(abzug && e.solidaritaetszuschlagCent > 0 && (e.anlageAv?.zulageCent ?? 0) > 0 ? ["Ob die Zulage auch beim Soli zur Steuer kommt, haben wir amtlich nicht belegt. Das Programm rechnet sie mit, der Soli kann etwas niedriger sein."] : []),
    // Sind alle in der Kirche, hebt sich die Zulage beim Anteil der Kapitalerträge auf.
    ...(abzug && nurEinMitglied && e.kapital?.besteuerung === "tarif" && e.kirchensteuerKapital && e.kirchensteuerKapital.betragCent !== 0 && (e.anlageAv?.zulageCent ?? 0) > 0 ? ["Die Zulage zählt hier auch bei der Kirchensteuer auf die Kapitalerträge zur Steuer. Das folgt aus dem Wortlaut (§ 51a Abs. 2 und § 2 Abs. 6 EStG), ein amtliches Beispiel haben wir nicht gefunden."] : []),
    ...(ungefaehr ? ["Altersvorsorge: Ob Abzug oder Zulage besser ist, steht fest. Wie viel der Abzug genau spart, hängt vom Kirchensteuerrecht deines Landes ab und kann abweichen. Auf die Steuer hat das keinen Einfluss."] : []),
  ];
}

function auslandHinweise(e: Omit<Einkommensteuer, "rechenweg" | "hinweise">, ausland: readonly Auslandsposten[]): string[] {
  if (ausland.length === 0) return [];
  const verloren = e.anrechnungen.filter((s) => s.angerechnetCent < s.steuerCent);
  const ohne = [...new Set(ausland.filter((p) => p.folge === "ohneWirkung").map((p) => `„${p.staat}“`))];
  const abzug = ausland.some((p) => p.behandlung === "abzug" && p.steuerCent > 0);
  // Das Verzeichnis im Handbuch hat den Stand 01.01.2025.
  const verzeichnis = e.jahr === 2025 ? [] : [...new Set(ausland.filter((p) => p.steuerCent > 0 && regelFuer(p.staat, e.jahr)?.methode === "ohneAbkommen").map((p) => `„${p.staat}“`))];
  return [
    ...verloren.map((s) => `Von der Steuer aus „${s.staat}“ gehen ${alsText(s.steuerCent - s.angerechnetCent)} verloren, mehr als der Höchstbetrag wird nicht angerechnet. Bei Vermietung kannst du stattdessen „abzug“ wählen. Rechne zum Vergleich auch damit.`),
    ...(ausland.some((p) => p.behandlung && p.steuerCent > 0) ? ["Ausländische Steuer: Es zählt nur, was festgesetzt und gezahlt ist und was du nicht zurückholen kannst. Du brauchst den Steuerbescheid oder die Quittung aus dem Ausland, bei Bedarf übersetzt (§ 68b EStDV). Umgerechnet wird mit dem Euro-Referenzkurs der Europäischen Zentralbank oder dem monatlichen Umsatzsteuer-Umrechnungskurs (R 34c Abs. 1 EStR)."] : []),
    ...(verzeichnis.length > 0 ? [`${verzeichnis.join(" und ")}: Ob die Steuer von dort zählt, steht in einem amtlichen Verzeichnis mit Stand 01.01.2025. Ein neueres haben wir nicht gefunden. Frag vor der Abgabe beim Finanzamt nach, ob das für ${e.jahr} noch gilt.`] : []),
    ...(abzug ? ["Abgezogene ausländische Steuer: Trag sie in der Anlage V des Objekts zusätzlich bei den sonstigen Kosten ein. Der Befehl „anlage-v“ kennt sie nicht."] : []),
    ...(ohne.length > 0 ? [`Miete aus ${ohne.join(" und ")} ist in Deutschland steuerfrei und ändert auch den Steuersatz nicht. Sie gehört in kein Formular.`] : []),
    ...(ausland.some((p) => p.art === "freiberuflich") ? ["Freiberufliche Einkünfte aus dem Ausland: In der Buchungsdatei muss das volle Honorar stehen, vor Abzug der ausländischen Steuer. Die Steuer darf dort nicht als Ausgabe stehen. Das prüft das Programm nicht."] : []),
  ];
}

/**
 * Eine Schätzung aus dem Hebesatz gehört nicht in die Erklärung. Ergibt sie 0, ist nichts einzutragen.
 * Wer die Gewerbesteuer mit der Gewerbesteuerdatei rechnet („ausDatei“), schätzt nicht.
 */
const ausHebesatz = (anlagen: readonly Personenanlagen[], g: EstGewerbesteuer): boolean => g.geschaetzt && g.messbetragCent > 0
  && (g.beteiligung !== undefined || anlagen.some((p) => p.person.name === g.name && p.person.gewerbesteuer?.art === "hebesatz"));

function offenePunkte(anlagen: readonly Personenanlagen[], steuern: readonly EstGewerbesteuer[]): string[] {
  const geschaetzt = steuern.filter((g) => ausHebesatz(anlagen, g));
  const gemeinsam = [...new Set(geschaetzt.flatMap((g) => g.beteiligung ?? []))];
  const eigene = geschaetzt.filter((g) => g.beteiligung === undefined);
  return [
    ...anlagen.flatMap((p) => p.krypto?.offen.map((o) => `Krypto: ${o}`) ?? []),
    ...gemeinsam.map((name) => `Die Gewerbesteuer von „${name}“ ist nur aus dem Hebesatz geschätzt. Trag in der Feststellungsdatei „messbetrag“ und „zuZahlen“ aus den Bescheiden oder aus der Gewerbesteuererklärung ein.`),
    ...eigene.map((g) => `Die Gewerbesteuer von ${g.name} ist nur aus dem Hebesatz geschätzt. Trag „messbetrag“ und „zuZahlen“ aus den Bescheiden ein. Fehlen sie noch, rechne mit einer Gewerbesteuerdatei und trag "ausDatei": true ein.`),
  ];
}

function kirchenhinweise(e: Omit<Einkommensteuer, "rechenweg" | "hinweise">, anlagen: readonly Personenanlagen[]): string[] {
  const k = anlagen.flatMap((p) => p.kapital?.kirchensteuer ?? [])[0];
  const tarif = e.kapital?.besteuerung === "tarif";
  if (!k || !e.kirchensteuerKapital) return [];
  return [
    ...(k.fehltBeiBank ? ["Eine Bank hat keine Kirchensteuer einbehalten. Wähl in der Anlage KAP aus, was der Befehl „anlage-kap“ dafür nennt. Sonst fehlt die Kirchensteuer, oder die Steuer der Bank bleibt zu hoch."] : []),
    ...(k.land === "BY" ? ["In Bayern setzt das Kirchensteueramt die Kirchensteuer fest, nicht das Finanzamt (Art. 13a BayKirchStG). Sie kommt mit eigenem Bescheid."] : []),
    ...(tarif && k.einbehaltenCent > 0 ? [`Im normalen Tarif zählt die Kirchensteuer der Bank als Sonderausgabe (BMF zur Abgeltungsteuer, Rn. 150). Das Programm hat ${alsText(k.einbehaltenCent)} dazugerechnet. Im Feld für gezahlte Kirchensteuer steht sie nicht. Prüf im Bescheid, ob das Finanzamt sie abgezogen hat.`] : []),
    ...(!tarif ? ["Die Kirchensteuer auf Kapitalerträge mit festem Satz ist keine Sonderausgabe (§ 10 Abs. 1 Nr. 4 EStG). Sie darf nicht unter „kirchensteuer“ in der Einkommensteuerdatei stehen."] : []),
    ...(e.kirchensteuerKapital.betragCent === null ? [`Nur eine Person ist in der Kirche, oder ihr habt verschiedene Sätze. Wie viel Kirchensteuer auf die Kapitalerträge im normalen Tarif entfällt, regelt euer Land. Der Betrag fehlt deshalb${k.einbehaltenCent > 0 ? `, ebenso die ${alsText(k.einbehaltenCent)}, die die Bank schon einbehalten hat. Sie werden auf die Kirchensteuer angerechnet` : ""}.`] : []),
  ];
}

function hinweise(e: Omit<Einkommensteuer, "rechenweg" | "hinweise">, a: Einkommensteuerangaben, anlagen: readonly Personenanlagen[]): string[] {
  const [mitglied, zweites] = a.personen.filter((p) => p.kirchensteuerpflichtig);
  const kirche = mitglied?.kirche ?? null;
  const kapKirche = anlagen.find((p) => p.person === mitglied)?.kapital?.kirchensteuer ?? null;
  const kirchgeldAb = mitglied && !zweites && a.personen.length > 1
    ? kirchgeldMoeglichAb({ jahr: e.jahr, land: kirche?.land ?? kapKirche?.land ?? null, gemeinschaft: kirche?.gemeinschaft ?? (kapKirche?.badWimpfen ? "katholisch" : null), badWimpfen: kirche?.badWimpfen ?? kapKirche?.badWimpfen ?? null })
    : null;
  // Die Person mit den Kapitalerträgen hat es schon in der Datei zur Anlage KAP beantwortet.
  const ganzesJahrAngenommen = zweites && (e.kapital?.einkuenfteCent ?? 0) > 0
    ? anlagen.filter((p) => !p.kapital && (p.person.kirche?.ganzesJahr ?? null) === null).map((p) => p.person.name) : [];
  const lohnkirche = summe(anlagen.map((p) => p.lohn?.kirchensteuerCent ?? 0));
  const halb = a.kinder.some((k) => k.freibetraege === "halb");
  // Steuerklasse 6 allein beweist nicht, dass es mehrere Arbeitgeber gleichzeitig gab.
  const nurKlasse6 = e.pflichtgruende.length === 1 && anlagen.some((p) => p.lohn?.steuerklassen.includes(6));
  const ausland = anlagen.flatMap((p) => p.ausland);
  return [
    ...(e.pflichtgruende.length > 0 ? [`${nurKlasse6 ? "Sehr wahrscheinlich musst du eine Erklärung abgeben" : "Die Erklärung ist Pflicht"}: ${e.pflichtgruende.join(", ")}. Sie ist ${nurKlasse6 ? "dann " : ""}schon am ${tagAlsText(e.abgabefrist)} fällig, nicht erst nach vier Jahren wie eine freiwillige. Auch nach diesem Tag musst du sie noch abgeben.`] : []),
    ...anlagen.flatMap((p) => [...(p.betrieb?.hinweise ?? []), ...(p.betrieb?.euer.hinweise ?? [])]),
    ...ausFeststellung(anlagen, (f) => f.gewinnhinweise.filter((h) => !f.nichtZugeordnet.includes(h))),
    ...e.offen.filter((o) => !e.warnungen.includes(o)),
    ...anlagen.flatMap((p) => p.immobilienverkauf?.offeneRechtsfragen.map((o) => `Immobilienverkauf, offen: ${o}`) ?? []),
    ...(anlagen.some((p) => p.krypto) ? [anlageSoHinweis(e.jahr)] : []),
    ...(anlagen.some((p) => p.lohn || p.rente || p.kapital || p.krypto || p.immobilienverkauf || p.vermietung.length > 0) ? [`Die Zeilen der Anlagen N, R, KAP, KAP-INV, V${anlagen.some((p) => p.vermietung.some((v) => v.formular === "Anlage V-Sonstige")) ? ", V-Sonstige" : ""} und SO und weitere Hinweise zeigen die eigenen Befehle: „anlage-n“, „anlage-r“, „anlage-kap“, „anlage-v“, „krypto“ und „immobilienverkauf“.`] : []),
    ...(anlagen.some((p) => p.beteiligungen.length > 0) ? ["Bei gemeinsamen Einkünften zählt am Ende der Feststellungsbescheid, auch wenn er von dieser Rechnung abweicht. Kommt er erst nach deinem Steuerbescheid, ändert das Finanzamt deinen Bescheid (§ 175 Abs. 1 Satz 1 Nr. 1 AO). Weitere Hinweise zeigt der Befehl „feststellung“."] : []),
    ...verlustHinweise(e.verluste, e.jahr, e.pflichtgruende.length > 0),
    ...(e.uebrigeSonderausgaben.spendenVortragCent > 0 ? [`Von den Spenden zählen ${alsText(e.uebrigeSonderausgaben.spendenVortragCent)} ${e.jahr} nicht, weil danach nichts mehr zu versteuern ist. Sie gehen in spätere Jahre. Das Finanzamt stellt den Betrag mit einem eigenen Bescheid fest (§ 10b Abs. 1 Satz 9 und 10 EStG).`] : []),
    ...auslandHinweise(e, ausland),
    ...eigenheimHinweise(e.denkmal, e.jahr, e.einkommenCent),
    ...parteispendenHinweise(e.parteispenden, e.ermaessigungParteispendenCent, anlagen.some((p) => p.betrieb || p.beteiligungen.length > 0)),
    ...(e.gewerbesteuer.some((g) => g.geschaetzt && !ausHebesatz(anlagen, g)) ? ["Die Gewerbesteuer ist nur geschätzt oder selbst gerechnet. Sobald Messbescheid und Gewerbesteuerbescheid da sind, trag deren Werte ein und rechne neu."] : []),
    ...(a.personen.some((p) => p.kirchensteuerpflichtig) ? [e.kirchensteuerKapital && e.kirchensteuerKapital.betragCent !== null
      ? "Wer in der Kirche ist, zahlt zusätzlich Kirchensteuer auf das übrige Einkommen. Dieses Programm berechnet sie nicht, sie fehlt im Ergebnis. Enthalten ist nur die Kirchensteuer auf die Kapitalerträge."
      : "Wer in der Kirche ist, zahlt zusätzlich Kirchensteuer. Dieses Programm berechnet sie nicht, sie fehlt im Ergebnis."] : []),
    ...(kirchgeldAb !== null && e.zuVersteuernCent >= kirchgeldAb ? ["Nur einer von euch ist in der Kirche. Je nach Land und Kirche kann statt der Kirchensteuer das besondere Kirchgeld gelten, wenn es höher ist. Ob Kirchensteuer auf Kapitalerträge dann dazukommt oder angerechnet wird, steht im Kirchensteuergesetz des Landes. Das Kirchgeld fehlt im Ergebnis."] : []),
    ...kirchenhinweise(e, anlagen),
    ...ganzesJahrAngenommen.map((name) => `Annahme: ${name} war das ganze Jahr in der Kirche. Stimmt das nicht, kann für die Kapitalerträge eine andere Besteuerung günstiger sein. Trag dann bei ${name} unter „kirche“ „ganzesJahr“ mit false ein, mit „land“ und „gemeinschaft“, und rechne noch einmal.`),
    ...(lohnkirche > auf(a.kirchensteuer.gezahlt) ? [`Vom Lohn wurden ${alsText(lohnkirche)} Kirchensteuer einbehalten. Unter „kirchensteuer“ steht weniger. Einbehaltene Kirchensteuer gehört dort dazu.`] : []),
    ...(e.freiwilligBis ? ["Nur mit Lohn ist die Erklärung oft freiwillig. In deinen Angaben zeigt nichts eine Pflicht, aber nicht alle Gründe stehen dort. Pflicht ist sie z. B. auch bei Steuerklasse IV mit Faktor, einem Freibetrag für den Lohnsteuerabzug oder Kapitalerträgen ohne deutschen Steuerabzug, die hier fehlen (§ 46 Abs. 2, § 32d Abs. 3 EStG). Dann gilt die frühere Frist."] : []),
    ...(e.kapital?.besteuerung === "tarif" ? ["Der normale Tarif für Kapitalerträge gilt nur auf Antrag. Setz dafür die Auswahl in der Anlage KAP und gib dort alle Kapitalerträge an, auch die mit Steuerabzug."] : []),
    ...(halb ? ["Bei „halb“ zählen die Höchst- und Pauschbeträge für das Kind je Elternteil zur Hälfte. Habt ihr etwas anderes vereinbart, gehört das in die Anlage K oder zur Steuerberatung."] : []),
    ...(a.haushalt.dienste > 0 && a.kinder.some((k) => k.betreuungskosten > 0) ? ["Kinderbetreuung zählt nur als Sonderausgabe, nicht noch einmal als Hilfe im Haushalt (§ 35a Abs. 5 EStG)."] : []),
    ...(a.veranlagung === "einzeln" && a.haushalt.minijob + a.haushalt.dienste + a.haushalt.handwerker > 0 ? ["Wohnst du mit einer anderen alleinstehenden Person in einem Haushalt, gelten die Höchstbeträge für Hilfe im Haushalt und Handwerker für euch beide zusammen nur einmal (§ 35a Abs. 5 Satz 4 EStG). Das Programm rechnet mit den vollen Höchstbeträgen. Zieht die andere Person auch etwas ab, kann das zu viel sein."] : []),
    `${a.verlustabzug === null ? `Stellt ein Bescheid zum 31.12.${e.jahr - 1} einen Verlustvortrag fest, trag ihn unter „verlustabzug“ ein. ` : ""}Was in einer Buchungs- oder Vermietungsdatei steht, gehört nicht noch einmal in die Einkommensteuerdatei.`,
    "Das Finanzamt kann einzelne Beträge um einen Euro anders runden.",
  ];
}
