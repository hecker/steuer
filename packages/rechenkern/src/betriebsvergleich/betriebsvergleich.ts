/**
 * Ein laufender Betrieb: selbstständig bleiben, GmbH oder UG, oder dieselbe Firma unter einer Holding.
 * Die Jahre rechnet der Projektvergleich, den Wechsel die Einbringung. Hier kommt beides zusammen. Das Ergebnis empfiehlt nichts.
 */
import { type Tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { type Kippabschnitt, type Kippbereich, kippabschnitte } from "../gemeinsam/kippgrenze.ts";
import { type Quelle, ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT, type Prozent } from "../holding/format.ts";
import { ugRegelnGelten } from "../holding/steuern.ts";
import type { Projektvergleichsdatei } from "../projektvergleich/format.ts";
import { Person, beitragAuf, beitragssumme } from "../projektvergleich/person.ts";
import { type Projektmass, type Projektrang, type Projektweg, type Werte, alsProzent, baueWeg, mitGewinn, raenge, rechneWege } from "../projektvergleich/projektvergleich.ts";
import type { Projektjahr, Projektwegname } from "../projektvergleich/wege.ts";
import { BETRIEBSVERGLEICH_NICHT_UNTERSTUETZT, type Betriebsvergleichsdatei } from "./format.ts";
import { leseBetriebsvergleich } from "./lesen.ts";
import { UG_WECHSEL, type Wechsel, rechneWechsel } from "./wechsel.ts";

export type Betriebsjahr = Projektjahr & {
  gehaltCent: Cent;
  /** Was bei dir ankommt, vor deiner Steuer */
  ausschuettungCent: Cent;
};

export interface Betriebsweg extends Projektweg {
  jahre: Betriebsjahr[];
  /** Kosten und Steuer, die nur durch den Wechsel entstehen, schon in beiden Ergebnissen abgezogen */
  wechselCent: Cent;
  /** Ab Ende dieses Jahres bleibt durchgehend mindestens so viel wie als Selbstständiger. null: in den gerechneten Jahren nicht. Bei „selbstständig“ immer null */
  wiederDrin: Record<Projektmass, number | null>;
}

export interface Betriebskippgrenze {
  was: "gewinn" | "bleibt-in-firma";
  mass: Projektmass;
  titel: string;
  /** Cent im Jahr oder Prozent */
  abschnitte: Kippabschnitt<Projektwegname>[];
  bereich: Kippbereich;
  jetzt: number;
}

export interface Betriebsvergleich {
  art: "betriebsvergleich";
  name: string;
  startjahr: number;
  jahre: number;
  bleibtInFirma: Prozent;
  ergebnis: string[];
  wege: Betriebsweg[];
  raenge: Projektrang[];
  kippgrenzen: Betriebskippgrenze[];
  /** Was in „Privat übrig“ nicht abgezogen ist */
  zurTabelle: string[];
  /** null: Die Einbringungsdatei fehlt */
  wechsel: Wechsel | null;
  /** Jahre, in denen nach dem Gehalt weniger Gewinn bleibt als das Gehalt selbst */
  gehaltUeberHaelfte: number[];
  gehalt: string[];
  sperrfrist: string[];
  annahmen: string[];
  offen: string[];
  hinweise: string[];
  quellen: Pick<Quelle, "titel" | "url">[];
  nichtUnterstuetzt: readonly string[];
}

const GANZ = 100 * EIN_PROZENT;
const SCHRITT = 10_000;
const MASSE = ["bleibtCent", "allesPrivatCent"] as const;

/** Dieselben Angaben, wie der Projektvergleich sie liest. Der Betrieb ist das Projekt, ohne ihn bleibt nur das andere Einkommen. */
export function alsProjekt(d: Betriebsvergleichsdatei): Projektvergleichsdatei {
  const { betrieb: b, krankenkasse: k } = d;
  // Ohne den Betrieb bliebe der Beitrag auf das andere Einkommen, mindestens der Mindestbeitrag. Der Projektvergleich zieht nur ab, was darüber liegt.
  const sockel = k ? beitragssumme(k, beitragAuf(k, k.einnahmenOhneProjekt, d.startjahr), d.startjahr).abziehbarCent : 0;
  return {
    name: d.name, startjahr: d.startjahr, projekt: { art: b.art, hebesatz: b.hebesatz, gewinne: b.gewinne, verkaufspreis: null }, person: { ...d.person, abzuege: d.person.abzuege + sockel },
    krankenkasse: k, vorhandenerBetrieb: null, einzelunternehmen: { laufendeKosten: 0 }, privatAnteil: GANZ - d.bleibtInFirma, gehaelter: b.gewinne.map(() => d.gehalt),
    eigeneFirma: d.firma, tochter: d.holding ? d.firma : null, holding: d.holding, vorhandeneGmbh: null,
  };
}

/** Der Wechsel kostet auf beiden Wegen mit Firma gleich viel. */
const mitWechsel = (werte: readonly Werte[], wechselCent: Cent): Werte[] =>
  werte.map((w) => (w.weg === "einzelunternehmen" ? w : { ...w, bleibtCent: w.bleibtCent - wechselCent, allesPrivatCent: w.allesPrivatCent - wechselCent }));

/** Am Ende ist kein eingezahltes Geld verloren. Sonst bräuchte der Vergleich die Regeln für Verluste und die Auflösung in der Sperrfrist. */
const traegt = (werte: readonly Werte[]): boolean => werte.every((w) => w.alles.anteilsverlust.verlustCent === 0 && w.alles.ungedecktCent === 0 && w.lauf.zuschussCent === 0);

const vornBei = (werte: readonly Werte[], mass: Projektmass): Projektwegname => werte.reduce((a, b) => (b[mass] > a[mass] ? b : a)).weg;

function wiederDrin(d: Projektvergleichsdatei, person: Person, wechselCent: Cent): (weg: Projektwegname) => Betriebsweg["wiederDrin"] {
  const jeJahr = d.projekt.gewinne.map((_, i) => mitWechsel(rechneWege({ ...d, projekt: { ...d.projekt, gewinne: d.projekt.gewinne.slice(0, i + 1) }, gehaelter: d.gehaelter.slice(0, i + 1) }, person), wechselCent));
  const ab = (weg: Projektwegname, mass: Projektmass): number | null => {
    const wert = (w: readonly Werte[], name: Projektwegname): Cent => w.find((x) => x.weg === name)![mass];
    const letzteDrunter = jeJahr.findLastIndex((w) => wert(w, weg) < wert(w, "einzelunternehmen"));
    return weg === "einzelunternehmen" || letzteDrunter === jeJahr.length - 1 ? null : d.startjahr + letzteDrunter + 1;
  };
  return (weg) => ({ bleibtCent: ab(weg, "bleibtCent"), allesPrivatCent: ab(weg, "allesPrivatCent") });
}

function kippgrenzen(d: Betriebsvergleichsdatei, p: Projektvergleichsdatei, person: Person, wechselCent: Cent): Betriebskippgrenze[] {
  const gemerkt = new Map<number, Werte[]>();
  const beiGewinn = (x: Cent): Werte[] => {
    const werte = gemerkt.get(x) ?? mitWechsel(rechneWege(mitGewinn(p, x), person), wechselCent);
    gemerkt.set(x, werte);
    return werte;
  };
  const gewinne = p.projekt.gewinne;
  const jetzt = anteil(summe(gewinne), 1, gewinne.length);
  const deckt = (x: Cent): boolean => mitGewinn(p, x).projekt.gewinne.every((g, i) => g >= d.gehalt + d.firma.laufendeKosten + (i === 0 ? d.firma.gruendungskosten : 0)) && traegt(beiGewinn(x));
  // Der kleinste Gewinn, der Gehalt und Kosten in jedem Jahr deckt. Mehr Gewinn deckt sie immer auch.
  let [von, oben] = [0, Math.ceil(jetzt / SCHRITT)];
  while (von < oben) {
    const mitte = Math.floor((von + oben) / 2);
    if (deckt(mitte * SCHRITT)) oben = mitte;
    else von = mitte + 1;
  }
  const bis = jetzt <= 50_000_000 ? 50_000_000 : 2 * Math.ceil(jetzt / SCHRITT) * SCHRITT;
  const bereich: Kippbereich = { von: von * SCHRITT, bis, schritt: SCHRITT, abstand: 100_000 * Math.ceil(bis / 50_000_000) };
  return [
    ...MASSE.map((mass): Betriebskippgrenze => ({
      was: "gewinn", mass, titel: `${mass === "bleibtCent" ? "A" : "B"}. Gewinn im Jahr, im Durchschnitt`, bereich, jetzt,
      abschnitte: kippabschnitte(bereich, (x) => vornBei(beiGewinn(x), mass), Math.max(bereich.von, jetzt)),
    })),
    (() => {
      const teil: Kippbereich = { von: 0, bis: 100, schritt: 1, abstand: 1 };
      return {
        was: "bleibt-in-firma", mass: "bleibtCent", titel: "A. Teil des Gewinns nach Steuern, der in der Firma bleibt", bereich: teil, jetzt: d.bleibtInFirma / EIN_PROZENT,
        abschnitte: kippabschnitte(teil, (x) => vornBei(mitWechsel(rechneWege({ ...p, privatAnteil: GANZ - x * EIN_PROZENT }, person), wechselCent), "bleibtCent")),
      } satisfies Betriebskippgrenze;
    })(),
  ];
}

const WEGTEXT = (d: Betriebsvergleichsdatei): Record<Projektwegname, string> => {
  const firma = d.firma.rechtsform === "ug" ? "UG" : "GmbH";
  return { einzelunternehmen: "Selbstständig bleiben", "eigene-firma": firma, tochter: `${firma} unter der Holding`, "vorhandene-gmbh": "" };
};

/** Mit der Steuer, die beide Seiten einmal trifft, nur zu verschiedenen Zeiten */
function wechselkosten({ nurFrueherCent: x, nurFrueherKrankenkasseCent, zaehltCent, gesamtCent, jahr }: Wechsel): string[] {
  const was = nurFrueherKrankenkasseCent === 0 ? "Steuer" : "Steuer und Krankenkasse";
  if (x > 0 && zaehltCent >= 0) return [`Für den Wechsel brauchst du sofort ${alsText(gesamtCent)}. Im Vergleich sind davon ${alsText(zaehltCent)} abgezogen. Die übrigen ${alsText(x)} sind ${was}, die du als Selbstständiger später auch zahlen würdest.`];
  const einmal = `Der Wechsel kostet einmal ${alsText(zaehltCent)}. Das ist schon abgezogen.`;
  if (x === 0) return [einmal];
  const zusammen = gesamtCent < 0 ? `Zusammen zahlst du für ${jahr} sogar ${alsText(-gesamtCent)} weniger.` : `Zusammen brauchst du beim Wechsel sofort ${alsText(gesamtCent)}.`;
  return [einmal, x > 0
    ? `Dazu kommen ${alsText(x)} ${was} auf offene Rechnungen, Lager und offene Schulden. ${zusammen} Als Selbstständiger kämen diese ${alsText(x)} später auch, deshalb zählen sie im Vergleich nicht mit.`
    : `Dafür sparst du beim Wechsel ${alsText(-x)} ${was}, weil offene Schulden sofort zählen. ${zusammen} Als Selbstständiger sparst du diese ${alsText(-x)} später auch, deshalb zählen sie im Vergleich nicht mit.`];
}

function ergebnis(d: Betriebsvergleichsdatei, wege: readonly Betriebsweg[], wechsel: Wechsel | null, ueberHaelfte: readonly number[]): string[] {
  const satz = (wenn: string, mass: Projektmass): string => {
    const [erster, zweiter] = [...wege].sort((a, b) => b[mass] - a[mass]) as [Betriebsweg, Betriebsweg];
    const mehr = erster[mass] - zweiter[mass];
    return mehr === 0 ? `${wenn}, bleibt bei „${erster.titel}“ und „${zweiter.titel}“ gleich viel: ${alsText(erster[mass])}.` : `${wenn}, liegt „${erster.titel}“ vorn: ${alsText(erster[mass])}, ${alsText(mehr)} mehr als „${zweiter.titel}“.`;
  };
  // Ohne die Kosten des Wechsels wäre ein Jahr, ab dem sie wieder drin sind, falsch.
  const drin = wege.filter((w) => wechsel && w.weg !== "einzelunternehmen").map((w) => {
    const { bleibtCent: a, allesPrivatCent: b } = w.wiederDrin;
    const ab = (jahr: number | null): string => (jahr === null ? "in den gerechneten Jahren nicht" : `ab Ende ${jahr}`);
    return `${w.titel}: Die Kosten des Wechsels sind ${a === b ? `in A und B ${ab(a)} wieder drin` : `in A ${ab(a)} wieder drin, in B ${ab(b)}`}.`;
  });
  const versicherung = d.person.krankenversicherung;
  return [
    satz(`A. ${d.bleibtInFirma === 0 ? "Schüttet die Firma jedes Jahr alles aus, was sie darf" : `Bleiben jedes Jahr ${alsProzent(d.bleibtInFirma)} des Gewinns nach Steuern in der Firma`}`, "bleibtCent"),
    satz("B. Brauchst du am Ende alles privat", "allesPrivatCent"),
    ...drin,
    ...(wechsel ? wechselkosten(wechsel)
      : d.firma.rechtsform === "ug" ? [`Achtung: Was der Wechsel in eine UG kostet, auch an Steuer, fehlt und lässt sich hier nicht rechnen. ${UG_WECHSEL} Das Ergebnis der UG ist deshalb nur ein Zwischenstand.`]
      : ["Achtung: Was der Wechsel selbst kostet, fehlt noch, auch die Steuer darauf. Das Ergebnis der Firma ist deshalb nur ein Zwischenstand. Mit einer Einbringungsdatei (--anlage) rechnet das Programm es mit."]),
    ...(ueberHaelfte.length > 0 ? [`Achtung: ${ueberHaelfte.length === d.betrieb.gewinne.length ? "In jedem Jahr" : ueberHaelfte.join(", ")} bleibt der Firma nach dem Gehalt weniger Gewinn, als das Gehalt hoch ist. Das Finanzamt kann einen Teil des Gehalts dann eher als Ausschüttung behandeln, siehe „Gehalt“.`] : []),
    ...(d.krankenkasse || versicherung === "privat" ? [] : ["Achtung: Ohne Krankenkasse gerechnet. Die Beiträge können die Reihenfolge drehen, siehe „Offen“."]),
  ];
}

const OFFENE_KASSE: Record<Exclude<Betriebsvergleichsdatei["person"]["krankenversicherung"], "privat">, string> = {
  freiwillig: "Krankenkasse: Bist du freiwillig gesetzlich versichert, zahlst du Beitrag auf Gewinn, Gehalt und meist auch auf Ausschüttungen, bis zu einer Grenze (§ 240 SGB V). Was in der Firma bleibt, zählt nicht. Die Beiträge sind deshalb auf jedem Weg anders und fehlen hier. Mit dem Abschnitt „krankenkasse“ schätzt das Programm sie.",
  pflichtversichert: "Krankenkasse: Bist du über einen Job pflichtversichert, kostet ein Gewinn nebenher in der Regel keinen Beitrag (§ 226 Abs. 1 SGB V). Ist die Selbstständigkeit die Hauptsache, gilt das nicht (§ 5 Abs. 5 SGB V). Was für dich gilt, auch als Geschäftsführer der eigenen Firma, entscheidet die Krankenkasse.",
  familienversichert: "Krankenkasse: Die kostenlose Familienversicherung endet, wenn dein Einkommen über einer Grenze liegt oder du hauptberuflich selbstständig bist (§ 10 Abs. 1 SGB V). Dann kommen eigene Beiträge dazu. Sie fehlen hier.",
};

function gehaltstext(d: Betriebsvergleichsdatei, ueberHaelfte: readonly number[]): string[] {
  return [
    d.gehalt === 0 ? "Gerechnet ist ohne Gehalt. Dann versteuert die Firma den ganzen Gewinn, und du bekommst Geld nur über die Ausschüttung." : `Gerechnet sind ${alsText(d.gehalt)} Gehalt im Jahr. Es mindert den Gewinn der Firma, auch bei der Gewerbesteuer. Du versteuerst es wie jeden Lohn.`,
    "Ein Gehalt zählt nur, wenn es vorher klar vereinbart ist, wirklich gezahlt wird und nicht höher ist als unter Fremden. Sonst ist der zu hohe Teil eine verdeckte Gewinnausschüttung: Die Firma versteuert ihn, und du versteuerst ihn als Ausschüttung statt als Lohn (§ 8 Abs. 3 Satz 2 KStG, H 8.5 KStH).",
    `Faustregel der Finanzverwaltung: Im Regelfall ist das Gehalt angemessen, wenn der Firma danach mindestens so viel Gewinn vor Steuern bleibt, wie das Gehalt hoch ist (BMF vom 14.10.2002, Rn. 16). ${d.gehalt === 0 ? "" : ueberHaelfte.length === 0 ? "Das ist hier in jedem Jahr so. " : `Das ist hier nicht so: ${ueberHaelfte.join(", ")}. `}Auch wenn die Faustregel passt, kann das Gehalt nach Größe und Branche zu hoch sein (Rn. 17). Bei wenig Gewinn kann auch mehr angemessen sein (Rn. 18). Das entscheidet der Einzelfall.`,
  ];
}

function sperrfristtext(d: Betriebsvergleichsdatei, wechsel: Wechsel | null): string[] {
  const jahre = ladeWissen("einbringung", d.startjahr).wert("sperrfrist");
  return [
    `Geht der Betrieb zum Buchwert über, gilt eine Sperrfrist von ${jahre} Jahren (§ 22 Abs. 1 UmwStG). Verkaufst du davor Anteile, versteuerst du nachträglich den Gewinn, den es beim Wechsel zum vollen Wert gegeben hätte. Jedes volle Jahr davor senkt ihn um ein Siebtel. Freibetrag und Fünftelregelung gibt es dafür nicht.`,
    "Gewinn, den die Firma seit dem Wechsel gemacht hat, darf sie ausschütten, ohne dass das die Sperrfrist verletzt. Vorsicht, wenn mehr fließt, als am Ende des Vorjahres an Gewinn da war, z. B. eine Ausschüttung noch im Jahr des Gewinns: Dann zählt der Rest als Rückzahlung deiner Einlage. Soweit er höher ist als der Buchwert, mit dem deine Anteile steuerlich zählen, löst er die Steuer anteilig aus (§ 27 Abs. 1 Satz 3 KStG, § 22 Abs. 1 Satz 6 Nr. 3 UmwStG, Umwandlungssteuererlass Rn. 22.24).",
    "Auch das kann sie auslösen: die Firma auflösen, Stammkapital zurückzahlen, Anteile verschenken, wenn sie an eine Firma gehen, oder ins Ausland ziehen. Jedes Jahr bis zum 31.05. musst du dem Finanzamt nachweisen, wem die Anteile gehören (§ 22 Abs. 3 UmwStG).",
    ...(d.holding ? ["Unter der Holding: Die Anteile dürfen in der Sperrfrist zum Buchwert gegen neue Anteile in die Holding (§ 22 Abs. 1 Satz 6 Nr. 2 UmwStG). Danach laufen zwei Sperrfristen, und auch ein Verkauf der Holding oder durch die Holding löst sie aus. Ob dein Fall passt, prüft eine Steuerberatung vor dem Vertrag."] : []),
    ...(wechsel?.sperrfrist.jahre.some((j) => j.gewinnCent === null) ? ["In der Einbringungsdatei fehlt der Wert des Betriebs. Ohne ihn lässt sich nicht sagen, wie hoch dieser Gewinn wäre."] : []),
  ];
}

function zurTabelle(d: Betriebsvergleichsdatei): string[] {
  const mindestens = ladeWissen("projektvergleich", d.startjahr).wert("beitragMindestens");
  if (d.krankenkasse) return [`„Privat übrig“ ist noch nicht alles für dich: „Krankenkasse“ zeigt nur, was durch Betrieb oder Firma dazukommt. Den Beitrag, den du auch ohne zahlst, mindestens auf ${alsText(mindestens)} Einkommen im Jahr, musst du selbst noch abziehen.`];
  return ["„Privat übrig“ ist vor den Beiträgen zu deiner Krankenversicherung. Zieh sie selbst noch ab."];
}

function annahmen(d: Betriebsvergleichsdatei, wechsel: Wechsel | null): string[] {
  const { person: p, holding: h } = d;
  const tarifjahr = ladeWissen("vorauszahlungen", d.startjahr).wert("tarifjahr");
  const e = ladeWissen("einkommensteuer", tarifjahr);
  return [
    `Der ganze Betrieb geht zum 31.12.${d.startjahr - 1} zum Buchwert über${d.firma.rechtsform === "ug" ? ". Ob das bei einer UG geht, ist offen" : ""}. Ab dem 01.01.${d.startjahr} macht die Firma denselben Gewinn wie du sonst. Dazu kommen ihre Kosten und dein Gehalt für das ganze Jahr.`,
    `Dein anderes Einkommen bleibt jedes Jahr gleich: ${alsText(p.einkuenfte)} Einkünfte und ${alsText(p.abzuege)} Abzüge${d.krankenkasse ? " ohne Krankenkasse" : ""}${p.zusammenveranlagung ? ", von euch beiden zusammen" : ""}. Gezeigt ist die Steuer, die durch Betrieb oder Firma dazukommt.`,
    ...(d.betrieb.art === "gewerbe" ? [`Selbstständig: Gewerbesteuer fällt erst über ${alsText(e.wert("gewerbesteuerFreibetrag"))} Gewinn an. Angerechnet wird das ${e.datei.werte["gewerbesteuerFaktor"]!.wert}-fache des Messbetrags, höchstens die Gewerbesteuer und höchstens die Einkommensteuer auf den Gewinn (§ 35 EStG).`] : ["Selbstständig im freien Beruf fällt keine Gewerbesteuer an. Eine GmbH oder UG zahlt sie immer (§ 2 Abs. 2 GewStG)."]),
    "Firma: Sie hat bei der Gewerbesteuer keinen Freibetrag, und niemand kann sie anrechnen.",
    `Steuertarif von ${tarifjahr} für alle Jahre. Die Körperschaftsteuer sinkt ab 2028 jedes Jahr um einen Punkt bis auf 10 % im Jahr 2032 (§ 23 Abs. 1 KStG). Sonst gilt das Recht von ${d.startjahr} weiter.`,
    `Die Firma schüttet jedes Jahr ${alsProzent(GANZ - d.bleibtInFirma)} ihres Gewinns nach Steuern aus, höchstens was sie darf.${h ? " Die Holding gibt es nach ihren Kosten und Steuern gleich an dich weiter. Reicht ihr Geld nicht für ihre Kosten, zählt das als Minus in der Holding." : ""} Die Ausschüttung steht beim Jahr des Gewinns. Das Geld fließt erst im nächsten Jahr.`,
    p.teileinkuenfte ? "Ausschüttungen sind nach dem Teileinkünfteverfahren versteuert: 60 % zum persönlichen Steuersatz, ohne Sparer-Pauschbetrag (§ 32d Abs. 2 Nr. 3 EStG)." : "Ausschüttungen kosten 25 % und Soli, oder deinen persönlichen Steuersatz, wenn er weniger kostet (§ 32d EStG).",
    "B: Am Ende des letzten Jahres schüttet die Firma allen Gewinn aus, der seit dem Wechsel noch da ist. Sie wird nicht aufgelöst. Der eingebrachte Betrieb und das Stammkapital bleiben in ihr. Auch der Gewinn des letzten Jahres fließt dabei noch in diesem Jahr. In der Sperrfrist kann das Steuer auslösen, siehe „Sperrfrist“. Erst im Jahr danach ausgeschüttet, ist er am Ende des Vorjahres da. Auf mehrere Jahre verteilt kann die Steuer niedriger sein.",
    ...(ugRegelnGelten(d.firma.rechtsform, d.firma.stammkapital, d.startjahr) ? ["Eine UG unter 25.000 € Stammkapital legt jedes Jahr ein Viertel ihres Gewinns zurück und darf diesen Teil nicht ausschütten (§ 5a Abs. 3 GmbHG). In B ist gerechnet, dass er am Ende frei ist. Das geht erst, wenn das Stammkapital auf 25.000 € steigt (§ 5a Abs. 5 GmbHG)."] : []),
    ...(wechsel ? [
      `Steuer auf den Wechsel: gerechnet mit ${alsText(d.betrieb.gewinnDavor)} Gewinn im Jahr ${wechsel.jahr}, sonst mit denselben Angaben und demselben Tarif wie die Jahre danach. Die Ausgabe von „einbringung“ nimmt dein Einkommen aus ihrer eigenen Datei und rechnet ohne Gewerbesteuer. Der Betrag dort kann anders sein.`,
      ...(wechsel.nurFrueherCent !== 0 ? [`${wechsel.nurFrueherKrankenkasseCent === 0 ? "Steuer" : "Steuer und Krankenkasse"} auf offene Rechnungen, Lager und offene Schulden: Als Selbstständiger zählen sie, wenn das Geld fließt, spätestens wenn du aufhörst. Gerechnet ist, dass ${wechsel.nurFrueherKrankenkasseCent === 0 ? "die Steuer dann gleich hoch ist" : "beides dann gleich hoch ist"}. Ist dein Steuersatz dann ein anderer, bleibt ein Unterschied. Er zählt hier nicht mit, weil niemand den späteren Satz kennt.`] : []),
    ] : []),
    ...(d.krankenkasse ? [
      `Krankenkasse, geschätzt: ${alsProzent(d.krankenkasse.beitragssatzKranken + d.krankenkasse.beitragssatzPflege)} auf Gewinn, Gehalt${d.krankenkasse.ausschuettungenZaehlen ? " und Ausschüttungen" : ""}, bis ${alsText(d.krankenkasse.grenze)} Einkommen im Jahr (§ 240 SGB V).${d.krankenkasse.ausschuettungenZaehlen ? "" : " Ausschüttungen zählen laut deiner Angabe nicht. Nach dem Katalog des GKV-Spitzenverbands zählen Dividenden. Frag deine Krankenkasse."} Die Beiträge senken dein zu versteuerndes Einkommen.`,
    ] : p.krankenversicherung === "privat" ? ["Krankenkasse: Bei einer privaten Versicherung hängt der Beitrag nicht vom Einkommen ab. Gerechnet ist, dass er gleich bleibt."] : []),
    ...(h ? [h.gibtEsSchon ? "Holding: Es gibt sie schon. Gerechnet ist nur, was durch diese Firma dazukommt." : "Holding: Gründung und laufende Kosten sind eingerechnet. Sie hält die Anteile vom ersten Jahr an."] : []),
  ];
}

function hinweise(d: Betriebsvergleichsdatei, wechsel: Wechsel | null): string[] {
  return [
    "Haftung: Selbstständig haftest du mit deinem ganzen Vermögen. Für Schulden der Firma haftet grundsätzlich nur ihr Vermögen (§ 13 Abs. 2 GmbHG). Für alte Schulden des Betriebs haftest du weiter, und Bürgschaften können dich trotzdem treffen.",
    "Aufwand: Die Firma braucht Notariat, Handelsregister, Buchhaltung mit Bilanz, eigene Steuererklärungen und Offenlegung. Das Geld der Firma gehört nicht mehr dir, jede Entnahme braucht einen Grund, z. B. Gehalt oder Ausschüttung. Zurück zum Einzelunternehmen kostet eigene Schritte und oft Steuer.",
    "Den Buchwert gibt es nur, wenn der ganze Betrieb mit allem Wichtigen gegen neue Anteile übergeht und die Firma den Antrag rechtzeitig stellt (§ 20 Abs. 2 UmwStG). Was dafür zu tun ist, zeigt „einbringung“.",
    ...(wechsel && wechsel.vertragAm > `${d.startjahr}-01-01` ? [`Vertrag erst am ${tagAlsText(wechsel.vertragAm)}: Der Betrieb kann steuerlich rückwirkend übergehen, dein Gehalt nicht. Was du vorher bekommst, zählt als Entnahme und nicht als Gehalt (Umwandlungssteuererlass Rn. 20.16). Gerechnet ist das Gehalt für das ganze Jahr. Mit weniger Gehalt wird ${d.startjahr} etwas anders.`] : []),
    ...(wechsel && wechsel.gegenleistungCent > 0 ? [`Neben den Anteilen bekommst du beim Wechsel ${alsText(wechsel.gegenleistungCent)} von der Firma oder ein Darlehen an sie. Das ist Geld aus deinem alten Betrieb und steht nicht in der Tabelle.`] : []),
    ...(d.holding && wechsel?.holdingAm && wechsel.holdingAm > `${d.startjahr}-12-31` ? [`Holding: In der Einbringungsdatei kommt sie erst ${wechsel.holdingAm.slice(0, 4)}. Hier ist sie vom ersten Jahr an gerechnet. Was davor ausgeschüttet wird, geht direkt an dich.`] : []),
    "Künstlersozialkasse: Sie ist für Selbstständige da und trägt etwa die Hälfte der Beiträge (§§ 1 und 16 KSVG). Mit eigener Firma kann das wegfallen. Gerechnet ist sie nicht. Bist du dort versichert, frag sie vor dem Wechsel.",
    "Als Geschäftsführer der eigenen Firma kannst du rentenversicherungspflichtig sein, z. B. wenn die Firma nur einen Auftraggeber hat (§ 2 Satz 1 Nr. 9 SGB VI). Das klärt die Deutsche Rentenversicherung Bund.",
  ];
}

/** `einbringung`: Inhalt der Einbringungsdatei mit dem Wechsel dieses Betriebs, sonst null */
export function berechneBetriebsvergleich(inhalt: string, einbringung: string | null, heute: Tag): Betriebsvergleich {
  const d = leseBetriebsvergleich(inhalt);
  const p = alsProjekt(d);
  const person = new Person(p);
  const wechsel = einbringung === null ? null : rechneWechsel(d, einbringung, person, heute);
  const wechselCent = wechsel?.zaehltCent ?? 0;
  const roh = rechneWege(p, person);
  if (!traegt(roh)) throw new SteuernFehler("Nicht unterstützt: Nach Gehalt, Steuern und Kosten der Firma reicht der Gewinn nicht für die Kosten der Holding. Rechne mit weniger Gehalt oder ohne Holding.");
  const [titel, drin] = [WEGTEXT(d), wiederDrin(p, person, wechselCent)];
  const wege = roh.map((x): Betriebsweg => {
    const mit = x.weg === "einzelunternehmen" ? 0 : wechselCent;
    const w = baueWeg(x, titel[x.weg], []);
    const jahre = w.jahre.map((j): Betriebsjahr => {
      const gehaltCent = x.weg === "einzelunternehmen" ? 0 : d.gehalt;
      return { ...j, gehaltCent, ausschuettungCent: x.weg === "einzelunternehmen" ? 0 : j.privatCent + j.privateSteuerCent + j.krankenkasseCent - gehaltCent };
    });
    return { ...w, jahre, bleibtCent: w.bleibtCent - mit, allesPrivatCent: w.allesPrivatCent - mit, wechselCent: mit, wiederDrin: drin(x.weg) };
  });
  const regel = ladeWissen("betriebsvergleich", d.startjahr);
  // Gewinn vor Steuern nach dem Gehalt, gemessen am Gehalt (BMF vom 14.10.2002, Rn. 16)
  const ueberHaelfte = d.betrieb.gewinne.flatMap((g, i) => {
    const rest = g - d.firma.laufendeKosten - (i === 0 ? d.firma.gruendungskosten : 0) - d.gehalt;
    return d.gehalt > 0 && rest * 100 < d.gehalt * regel.wert("gewinnNachGehalt") ? [d.startjahr + i] : [];
  });
  const versicherung = d.person.krankenversicherung;
  return {
    art: "betriebsvergleich", name: d.name, startjahr: d.startjahr, jahre: d.betrieb.gewinne.length, bleibtInFirma: d.bleibtInFirma,
    ergebnis: ergebnis(d, wege, wechsel, ueberHaelfte), wege, raenge: raenge(wege, [["Wechsel", (w) => w.wechselCent]]), kippgrenzen: kippgrenzen(d, p, person, wechselCent), zurTabelle: zurTabelle(d), wechsel,
    gehaltUeberHaelfte: ueberHaelfte, gehalt: gehaltstext(d, ueberHaelfte), sperrfrist: sperrfristtext(d, wechsel), annahmen: annahmen(d, wechsel),
    offen: [
      ...(wechsel ? [] : d.firma.rechtsform === "ug" ? ["Kosten und Steuer des Wechsels in eine UG, siehe „Achtung“ oben. Einzelne Dinge an die UG verkaufen oder dort neu anfangen, das rechnet „einbringung“ für sich. Den Wechsel des ganzen Betriebs rechnet der Vergleich nur für eine GmbH mit."] : ["Kosten und Steuer des Wechsels: Dafür braucht es die Einbringungsdatei mit allem, was zum Betrieb gehört, und dem Wert des Betriebs. Das Format steht in docs/einbringungsdatei.md."]),
      ...(d.krankenkasse || versicherung === "privat" ? [] : [OFFENE_KASSE[versicherung]]),
    ],
    hinweise: hinweise(d, wechsel),
    quellen: [...new Map([...Object.values(regel.datei.quellen), ...(wechsel?.quellen ?? [])].map((q) => [q.url, q])).values()], nichtUnterstuetzt: BETRIEBSVERGLEICH_NICHT_UNTERSTUETZT,
  };
}
