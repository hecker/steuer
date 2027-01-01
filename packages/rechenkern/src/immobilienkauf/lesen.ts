import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, monatsende, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { ZINSMETHODEN } from "../holding/format.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  AUFTEILUNG_GRUNDLAGEN, BUNDESLAENDER, type Bundesland, IMMOBILIENKAUF_AUSSCHLUESSE, IMMOBILIENKAUF_FORMAT, type Immobilienkauf, KAEUFER_VERHAELTNISSE, KREDITZWECKE, type Kaeufer, type KaeuferVerhaeltnis,
  type Kredit, NUTZUNGEN, type Nutzung, type Selbstnutzung, VERMIETUNG_BEIM_KAUF_AUSSCHLUESSE, type Vermietungsplan,
} from "./format.ts";
import { hoechsterWert } from "./gebuehren.ts";
import { rateAusTilgung } from "./kredit.ts";

const HOECHSTER_ZINS = 15;
const HOECHSTE_TILGUNG = 50;

function leseAnteil(l: HoldingLeser): Kaeufer["anteil"] {
  const m = /^([1-9]\d{0,3})\/([1-9]\d{0,3})$/.exec(l.text("anteil"));
  const anteil = { zaehler: Number(m?.[1] ?? 1), nenner: Number(m?.[2] ?? 1) };
  if (!m || anteil.zaehler > anteil.nenner) l.melde('„anteil“ muss ein Bruch in Anführungszeichen sein, z. B. "1/2". Beim einzigen Käufer "1/1".');
  return anteil;
}

/** Ergeben die Brüche zusammen genau 1? In ganzen Zahlen gerechnet, damit drei Drittel passen. */
function ergibtEins(kaeufer: readonly Kaeufer[]): boolean {
  const nenner = kaeufer.reduce((n, k) => n * BigInt(k.anteil.nenner), 1n);
  return kaeufer.reduce((s, k) => s + BigInt(k.anteil.zaehler) * (nenner / BigInt(k.anteil.nenner)), 0n) === nenner;
}

const leseKaeufer = (l: HoldingLeser): Kaeufer => ({
  name: l.text("name"), anteil: leseAnteil(l),
  verhaeltnis: l.auswahl("verhaeltnis", Object.keys(KAEUFER_VERHAELTNISSE) as KaeuferVerhaeltnis[]),
  eigenesGeld: l.positiv("eigenesGeld"), geschenktesGeld: l.positiv("geschenktesGeld"), familiendarlehen: l.positiv("familiendarlehen"),
});

function leseKredit(l: HoldingLeser, nutzung: Nutzung, kaufvertrag: Tag, hoechstens: Cent): Kredit {
  const betrag = l.groesserNull("betrag");
  if (betrag > hoechstens) l.melde(`„betrag“ darf höchstens ${alsText(hoechstens)} sein.`);
  const auszahlung = l.tag("auszahlung");
  const zinssatz = l.prozent("zinssatz", HOECHSTER_ZINS);
  const ersteRate = l.tag("ersteRate");
  const zinsbindungBis = l.tag("zinsbindungBis");
  const mitRate = l.hat("rate");
  if (mitRate === l.hat("anfangstilgung")) l.melde("Bitte genau eines angeben: „rate“ im Monat oder „anfangstilgung“ in Prozent im Jahr.");
  const anfangstilgung = mitRate ? null : l.prozent("anfangstilgung", HOECHSTE_TILGUNG);
  const rate = anfangstilgung === null ? l.groesserNull("rate") : rateAusTilgung(betrag, zinssatz, anfangstilgung);
  if (auszahlung < kaufvertrag) l.melde("„auszahlung“ liegt vor dem Kaufvertrag.");
  if (ersteRate <= auszahlung) l.melde("„ersteRate“ muss nach der Auszahlung liegen.");
  if (zinsbindungBis < ersteRate) l.melde("„zinsbindungBis“ liegt vor der ersten Rate.");
  if (jahrVon(zinsbindungBis) > jahrVon(auszahlung) + 40) l.melde("„zinsbindungBis“ liegt mehr als 40 Jahre nach der Auszahlung.");
  const tagImMonat = Number(ersteRate.slice(8, 10));
  // Sonst wäre unklar, zu welchem Jahr die Zinsen einer Rate kurz nach Neujahr gehören (§ 11 EStG).
  if (ersteRate !== monatsende(ersteRate) && tagImMonat !== 1 && (tagImMonat < 11 || tagImMonat > 28)) {
    l.melde("Raten sind nur am Monatsende, am Monatsersten oder vom 11. bis zum 28. unterstützt.");
  }
  const sondertilgungen = l.liste("sondertilgungen", (s) => {
    const eintrag = { datum: s.tag("datum"), betrag: s.groesserNull("betrag") };
    if (eintrag.datum <= auszahlung || eintrag.datum > zinsbindungBis) s.melde("„datum“ muss zwischen Auszahlung und Ende der Zinsbindung liegen.");
    return eintrag;
  }).sort((a, b) => (a.datum < b.datum ? -1 : 1));
  if (nutzung !== "gemischt" && l.hat("zweck")) l.melde("„zweck“ gibt es nur bei „nutzung“: „gemischt“.");
  return {
    name: l.text("name"), betrag, auszahlung, zinssatz, zinsmethode: l.hat("zinsmethode") ? l.auswahl("zinsmethode", ZINSMETHODEN) : "30/360",
    ersteRate, rate, anfangstilgung, zinsbindungBis, sondertilgungen,
    zweck: nutzung === "gemischt" ? l.auswahl("zweck", KREDITZWECKE) : nutzung === "vermietet" ? "vermietet" : "selbst",
  };
}

function leseFlaeche(l: HoldingLeser, feld: string): number {
  const wert = l.roh(feld);
  const m = typeof wert === "string" ? /^(\d{1,5})(?:[.,](\d{1,2}))?$/.exec(wert) : null;
  const flaeche = m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : 0;
  if (flaeche === 0) l.melde(`„${feld}“ muss die Wohnfläche in Quadratmetern sein, z. B. "72,50".`);
  return flaeche;
}

function leseVermietungsplan(l: HoldingLeser, k: Pick<Immobilienkauf, "nutzung" | "kaufvertrag" | "uebergang" | "kaeufer">, grundstueck: Cent, gruende: string[]): Vermietungsplan {
  const fertigstellungsjahr = l.ganzeZahl("fertigstellungsjahr", 1000, 2100);
  const abschreibung = l.auswahl("abschreibung", ["linear", "degressiv"] as const);
  if (fertigstellungsjahr > jahrVon(k.uebergang)) l.melde("Das Gebäude wird erst nach dem Übergang fertig. Das wird nicht unterstützt.");
  if (abschreibung === "degressiv" && fertigstellungsjahr !== jahrVon(k.uebergang)) {
    l.melde("Die degressive Abschreibung gibt es beim Kauf nur, wenn die Wohnung bis zum Ende des Jahres der Fertigstellung gekauft wurde (§ 7 Abs. 5a EStG).");
  }
  const a = l.abschnitt("aufteilung");
  const aufteilung = { grundlage: a.auswahl("grundlage", AUFTEILUNG_GRUNDLAGEN), boden: a.groesserNull("boden"), gebaeude: a.groesserNull("gebaeude") };
  a.unbekannteFelder();
  if (aufteilung.grundlage === "kaufvertrag" && aufteilung.boden + aufteilung.gebaeude !== grundstueck) {
    a.melde(`„boden“ und „gebaeude“ ergeben ${alsText(aufteilung.boden + aufteilung.gebaeude)}. Steht die Aufteilung im Kaufvertrag, müssen es ${alsText(grundstueck)} sein.`);
  }
  const gemischt = k.nutzung === "gemischt";
  let flaeche = { gesamt: 1, vermietet: 1 };
  if (gemischt) {
    flaeche = { gesamt: leseFlaeche(l, "flaecheGesamt"), vermietet: leseFlaeche(l, "flaecheVermietet") };
    if (flaeche.vermietet >= flaeche.gesamt && flaeche.gesamt > 0) l.melde("„flaecheVermietet“ muss kleiner als „flaecheGesamt“ sein. Ist alles vermietet, gilt „nutzung“: „vermietet“.");
  }
  const mietbeginn = l.tag("mietbeginn");
  if (mietbeginn < k.uebergang) l.melde("„mietbeginn“ liegt vor „uebergang“. Wohnt schon jemand dort, trag den Tag des Übergangs ein: Ab da gehört die Miete dir.");
  let steuer: Vermietungsplan["steuer"] = null;
  if (!l.hat("steuer")) l.melde("„steuer“ fehlt: zu versteuerndes Einkommen ohne diese Vermietung, oder null, wenn die Wirkung auf die Steuer nicht gerechnet werden soll.");
  else if (l.roh("steuer") !== null) {
    const s = l.abschnitt("steuer");
    steuer = { zuVersteuerndesEinkommen: s.positiv("zuVersteuerndesEinkommen"), zusammen: s.antwort("zusammenveranlagung") };
    s.unbekannteFelder();
    if (k.kaeufer.length > 2 || k.kaeufer.length === 2 && !steuer.zusammen) l.melde("Mehrere Käufer ohne gemeinsame Steuererklärung: Die Steuer je Person wird nicht unterstützt. Setz „steuer“ auf null.");
  }
  const aus = l.abschnitt("ausschluss");
  for (const [feld, text] of Object.entries(VERMIETUNG_BEIM_KAUF_AUSSCHLUESSE)) if (aus.antwort(feld)) gruende.push(`Nicht unterstützt: ${text}.`);
  aus.unbekannteFelder();
  const plan = {
    fertigstellungsjahr, abschreibung, aufteilung, flaeche, mietbeginn,
    mieteImMonat: l.groesserNull("mieteImMonat"), nichtUmgelegtImJahr: l.positiv("nichtUmgelegtImJahr"), reparaturenImJahr: l.positiv("reparaturenImJahr"),
    getrenntBezahlt: gemischt && l.antwort("getrenntBezahlt"), steuer,
  };
  l.unbekannteFelder();
  return plan;
}

function leseSelbstnutzung(l: HoldingLeser, uebergang: Tag, w: Wissen): Selbstnutzung {
  const ergebnis: Selbstnutzung = { handwerker: null, sanierung: null };
  for (const feld of ["handwerker", "sanierung"]) if (!l.hat(feld)) l.melde(`„${feld}“ fehlt. Gibt es nichts, null eintragen.`);
  const unter = "Öffentlich geförderte Arbeiten (Zuschuss oder verbilligter Kredit) zählen hier nicht. Bitte weglassen.";
  if (l.roh("handwerker")) {
    const h = l.abschnitt("handwerker");
    ergebnis.handwerker = { jahr: h.ganzeZahl("jahr", jahrVon(uebergang), 2100), arbeitskosten: h.groesserNull("arbeitskosten") };
    h.nur("rechnungUndUeberweisung", true, "Ohne Rechnung und Zahlung auf das Konto des Betriebs gibt es nichts (§ 35a Abs. 5 EStG). Bitte weglassen.");
    h.nur("gefoerdert", false, unter);
    h.unbekannteFelder();
  }
  if (l.roh("sanierung")) {
    const s = l.abschnitt("sanierung");
    const sanierung = { text: s.text("text"), beginn: s.tag("beginn"), abschluss: s.tag("abschluss"), kosten: s.groesserNull("kosten"), herstellungBegonnen: s.tag("herstellungBegonnen") };
    s.nur("bescheinigungFachunternehmen", true, "Ohne Bescheinigung des Fachunternehmens nach amtlichem Muster gibt es nichts (§ 35c Abs. 1 Satz 7 EStG). Bitte weglassen.");
    s.nur("gefoerdert", false, unter);
    s.nur("auchAlsHandwerker", false, "Für dieselben Kosten gibt es nur § 35a oder § 35c EStG. Bitte an einer Stelle weglassen.");
    s.nur("nurSelbstBewohnt", true, "Du musst die Wohnung in jedem der drei Jahre ausschließlich selbst bewohnen (§ 35c Abs. 1 Satz 2 EStG). Bitte weglassen.");
    s.nur("vorherSchonGutGenug", false, "Erfüllte das Haus die Anforderungen schon vorher, gibt es nichts (§ 35c Abs. 3 Satz 2 EStG). Bitte weglassen.");
    if (sanierung.beginn < uebergang) s.melde("„beginn“ liegt vor dem Übergang. Gefördert wird nur das eigene Gebäude.");
    if (sanierung.abschluss < sanierung.beginn) s.melde("„abschluss“ liegt vor „beginn“.");
    const [ab, vor] = [w.wert("sanierungAbJahr"), w.wert("sanierungVorJahr")];
    if (jahrVon(sanierung.abschluss) < ab) s.melde(`Sanierungen, die vor ${ab} fertig wurden, werden nicht unterstützt. Für sie galten andere Sätze.`);
    if (jahrVon(sanierung.abschluss) >= vor) s.melde(`Die Maßnahme muss vor dem 01.01.${vor} fertig sein (§ 52 Abs. 35a EStG).`);
    s.unbekannteFelder();
    ergebnis.sanierung = sanierung;
  }
  l.unbekannteFelder();
  return ergebnis;
}

export function leseImmobilienkauf(inhalt: string): Immobilienkauf {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== IMMOBILIENKAUF_FORMAT) throw new SteuernFehler(`„format“ muss "${IMMOBILIENKAUF_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const kaufvertrag = l.tag("kaufvertrag");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const w = ladeWissen("immobilienkauf", jahrVon(kaufvertrag));
  const hoechstens = hoechsterWert(w);

  const gruende: string[] = [];
  const aus = l.abschnitt("ausschluss");
  for (const [feld, text] of Object.entries(IMMOBILIENKAUF_AUSSCHLUESSE)) if (aus.antwort(feld)) gruende.push(`Nicht unterstützt: ${text}.`);
  aus.unbekannteFelder();

  const kopf = {
    objekt: l.text("objekt"), bundesland: l.auswahl("bundesland", Object.keys(BUNDESLAENDER) as Bundesland[]),
    art: l.auswahl("art", ["wohnung", "einfamilienhaus", "mehrfamilienhaus"] as const), nutzung: l.auswahl("nutzung", NUTZUNGEN), uebergang: l.tag("uebergang"),
  };
  if (kopf.uebergang < kaufvertrag) l.melde("„uebergang“ liegt vor dem Kaufvertrag.");
  if (jahrVon(kopf.uebergang) > jahrVon(kaufvertrag) + 1) l.melde("„uebergang“ liegt mehr als ein Jahr nach dem Jahr des Kaufvertrags. Das wird nicht unterstützt.");
  const p = l.abschnitt("kaufpreis");
  const kaufpreis = { gesamt: p.groesserNull("gesamt"), davonInventar: p.positiv("davonInventar"), uebernommeneLeistungen: p.positiv("uebernommeneLeistungen") };
  if (kaufpreis.davonInventar >= kaufpreis.gesamt && kaufpreis.gesamt > 0) p.melde("„davonInventar“ muss kleiner als „gesamt“ sein.");
  if (kaufpreis.gesamt + kaufpreis.uebernommeneLeistungen > hoechstens) p.melde(`Mehr als ${alsText(hoechstens)} werden nicht unterstützt.`);
  p.unbekannteFelder();
  if (kaufpreis.davonInventar > 0 && kopf.nutzung !== "selbst") gruende.push("Nicht unterstützt: Inventar in einer vermieteten Wohnung. Möbel und Küche brauchen eine eigene Abschreibung, und Nebenkosten wären auch auf sie zu verteilen.");

  const kaeufer = l.liste("kaeufer", leseKaeufer);
  if (kaeufer.length === 0) l.melde("„kaeufer“ braucht mindestens eine Person.");
  else if (!ergibtEins(kaeufer)) l.melde("Die Anteile der Käufer ergeben zusammen nicht das ganze Haus.");

  if (!l.hat("steuerbescheid")) l.melde("„steuerbescheid“ fehlt: Datum des Bescheids über die Grunderwerbsteuer, oder null, wenn er noch nicht da ist.");
  const steuerbescheid = l.tagOderNull("steuerbescheid");
  if (steuerbescheid !== null && steuerbescheid < kaufvertrag) l.melde("„steuerbescheid“ liegt vor dem Kaufvertrag.");

  const n = l.abschnitt("notar");
  const notar = { vollzug: n.auswahl("vollzug", ["voll", "nur-behoerden", "keiner"] as const), betreuung: n.antwort("betreuung"), weitereAuslagen: n.positiv("weitereAuslagen") };
  n.unbekannteFelder();

  let grundschuld: Immobilienkauf["grundschuld"] = null;
  if (!l.hat("grundschuld")) l.melde("„grundschuld“ fehlt. Ohne Grundschuld null eintragen.");
  else if (l.roh("grundschuld") !== null) {
    const g = l.abschnitt("grundschuld");
    grundschuld = { betrag: g.groesserNull("betrag"), brief: g.antwort("brief") };
    if (grundschuld.betrag > hoechstens) g.melde(`„betrag“ darf höchstens ${alsText(hoechstens)} sein.`);
    g.unbekannteFelder();
  }
  let makler: Immobilienkauf["makler"] = null;
  if (!l.hat("makler")) l.melde("„makler“ fehlt. Ohne Makler null eintragen.");
  else if (l.roh("makler") !== null) {
    const m = l.abschnitt("makler");
    makler = { betrag: m.groesserNull("betrag"), verkaeuferZahlt: null };
    if (!m.hat("verkaeuferZahlt")) m.melde("„verkaeuferZahlt“ fehlt: Was zahlt der Verkäufer demselben Makler? Ist es nicht bekannt, null eintragen.");
    else if (m.roh("verkaeuferZahlt") !== null) makler.verkaeuferZahlt = m.positiv("verkaeuferZahlt");
    m.unbekannteFelder();
  }
  const weitereKosten = l.liste("weitereKosten", (k) => ({ text: k.text("text"), betrag: k.groesserNull("betrag") }));
  const kredite = l.liste("kredite", (k) => leseKredit(k, kopf.nutzung, kaufvertrag, hoechstens));

  const grundstueck = kaufpreis.gesamt - kaufpreis.davonInventar;
  const vermietung = kopf.nutzung === "selbst" ? null : leseVermietungsplan(l.abschnitt("vermietung"), { ...kopf, kaufvertrag, kaeufer }, grundstueck, gruende);
  if (kopf.nutzung === "selbst" && l.hat("vermietung")) l.melde("„vermietung“ passt nicht zu „nutzung“: „selbst“.");
  const selbstnutzung = kopf.nutzung === "vermietet" ? null : leseSelbstnutzung(l.abschnitt("selbstnutzung"), kopf.uebergang, w);
  if (kopf.nutzung === "vermietet" && l.hat("selbstnutzung")) l.melde("„selbstnutzung“ passt nicht zu „nutzung“: „vermietet“. Reparaturen an vermieteten Wohnungen sind Werbungskosten.");
  if (kopf.nutzung === "gemischt" && kopf.art === "wohnung") l.melde("„gemischt“ ist nur für ein Haus mit mindestens zwei Wohnungen unterstützt, nicht für einzelne Zimmer einer Wohnung.");
  if (vermietung && !vermietung.getrenntBezahlt && kredite.some((k) => k.zweck !== "gemeinsam") && kopf.nutzung === "gemischt") {
    l.melde("Ein Kredit hat „zweck“ „vermietet“ oder „selbst“, aber „getrenntBezahlt“ ist false. Ohne getrennte Zahlung werden die Zinsen nach Fläche verteilt: Dann gilt für alle Kredite „gemeinsam“.");
  }
  l.unbekannteFelder();
  const zuFrueh = kredite.find((k) => jahrVon(k.auszahlung) > jahrVon(kopf.uebergang));
  if (zuFrueh && vermietung) l.melde(`Der Kredit „${zuFrueh.name}“ wird erst nach dem Jahr des Übergangs (${tagAlsText(kopf.uebergang)}) ausgezahlt. Ob er noch zum Kauf gehört, ist unklar. Das wird nicht unterstützt.`);
  if (fehler.length + gruende.length > 0) throw new SteuernFehler([...fehler, ...gruende]);
  return { ...kopf, kaufvertrag, kaufpreis, kaeufer, steuerbescheid, notar, grundschuld, makler, weitereKosten, kredite, vermietung, selbstnutzung };
}

export const eigenmittel = (k: Kaeufer): Cent => summe([k.eigenesGeld, k.geschenktesGeld, k.familiendarlehen]);
