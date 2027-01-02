import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { type Vermietung, ZUORDNUNGEN } from "./format.ts";
import { leseFewoZuordnung } from "./ferienwohnung-lesen.ts";
import { NICHT_NUR_GAESTE, leseGeld, leseObjekt } from "./lesen.ts";
import { leseZimmerZuordnung } from "./zimmer-lesen.ts";
import {
  DARLEHEN_AUSSCHLUESSE, type Eigentuemer, type Objektdarlehen, PAAR_AUSSCHLUESSE, VERMIETUNGEN_FORMAT, VORJAHR_FELDER, type Vermietungen, type Vermietungsobjekt, type VorjahrFeld,
} from "./objekte-format.ts";

const NICHT = "Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.";

function leseFragen(l: HoldingLeser, fragen: Readonly<Record<string, string>>): void {
  for (const [feld, text] of Object.entries(fragen)) if (l.antwort(feld)) l.melde(`„${feld}“: ${text} ${NICHT}`);
  l.unbekannteFelder();
}

function leseEigentuemer(l: HoldingLeser, personen: readonly string[]): Eigentuemer[] {
  const liste = l.liste("eigentuemer", (e) => {
    const name = e.text("name");
    const text = e.text("anteil");
    const m = /^([1-9]\d{0,3})\/([1-9]\d{0,3})$/.exec(text);
    if (text !== "" && !m) e.melde("„anteil“ muss ein Bruch wie im Grundbuch sein, z. B. \"1/2\". Gehört das Objekt einer Person allein: \"1/1\".");
    if (name !== "" && !personen.includes(name)) e.melde(`„${name}“ steht nicht in „personen“. Der Name muss genau gleich sein.`);
    return { name, zaehler: Number(m?.[1] ?? 0), nenner: Number(m?.[2] ?? 1) };
  });
  if (new Set(liste.map((e) => e.name)).size !== liste.length) l.melde("eigentuemer: Eine Person steht mehrfach in der Liste.");
  const [a, b] = liste;
  if (!a) l.melde("„eigentuemer“ ist leer. Trag ein, wem das Objekt gehört.");
  else if (liste.every((e) => e.zaehler > 0) && liste.length <= 2 && a.zaehler * (b?.nenner ?? 1) + (b?.zaehler ?? 0) * a.nenner !== a.nenner * (b?.nenner ?? 1)) {
    l.melde("eigentuemer: Die Anteile ergeben zusammen nicht das ganze Objekt. Gehört ein Teil anderen Personen, wird das nicht unterstützt.");
  }
  return liste.sort((x, y) => personen.indexOf(x.name) - personen.indexOf(y.name));
}

function leseVorjahr(kopf: HoldingLeser): Vermietungsobjekt["vorjahr"] {
  if (!kopf.hat("vorjahr")) {
    kopf.melde("„vorjahr“ fehlt: Werte aus der letzten Anlage V zum Vergleich. Gibt es keine, null eintragen.");
    return null;
  }
  if (kopf.roh("vorjahr") === null) return null;
  const l = kopf.abschnitt("vorjahr");
  const werte: Partial<Record<VorjahrFeld, Cent>> = {};
  for (const feld of Object.keys(VORJAHR_FELDER) as VorjahrFeld[]) if (l.hat(feld)) werte[feld] = feld === "abrechnung" ? l.betrag(feld) : l.positiv(feld);
  const vorjahr = { werte, ueberschuss: l.betrag("ueberschuss") };
  l.unbekannteFelder();
  return vorjahr;
}

function leseDarlehen(l: HoldingLeser, jahr: number, tage: number, objekte: ReadonlyMap<string, Vermietung | null>, hinweise: string[]): Objektdarlehen {
  const d: Objektdarlehen = {
    text: l.text("text"),
    zahlungen: l.liste("zahlungen", (z) => leseGeld(z, ["schuldzinsen", "finanzierung"] as const, jahr, tage, hinweise)),
    verwendung: l.liste("verwendung", (w) => {
      const objekt = w.text("objekt");
      const o = objekte.get(objekt);
      if (objekt !== "" && o === undefined) w.melde(`Das Objekt „${objekt}“ steht nicht in „objekte“. Der Name muss genau gleich sein. Anderes gehört zu „andereZwecke“.`);
      const betrag = w.groesserNull("betrag");
      if (o?.ferienwohnung) {
        const zuordnung = leseFewoZuordnung(w, o.ferienwohnung, o.flaeche.vermietet === o.flaeche.gesamt);
        if (zuordnung === "vermietet" && o.ferienwohnung.zeitanteil.zaehler < o.ferienwohnung.zeitanteil.nenner) w.melde(NICHT_NUR_GAESTE);
        return { objekt, betrag, zuordnung };
      }
      if (o?.zimmer) {
        if (o.zimmer.wohnung === "gemietet") w.melde("Ein Darlehen gibt es nur bei einer Wohnung, die dir gehört.");
        const zuordnung = leseZimmerZuordnung(w);
        if (zuordnung !== "gemeinsam") w.melde("Ein Darlehen gehört beim Zimmer zur ganzen Wohnung. Nimm „zuordnung“: \"wohnung\".");
        return { objekt, betrag, zuordnung };
      }
      const teilweise = o ? o.flaeche.vermietet < o.flaeche.gesamt : w.hat("zuordnung");
      return { objekt, betrag, zuordnung: teilweise || w.hat("zuordnung") ? w.auswahl("zuordnung", ZUORDNUNGEN) : "vermietet" };
    }),
    andereZwecke: l.positiv("andereZwecke"),
  };
  const ganz = new Set(d.verwendung.filter((w) => { const o = objekte.get(w.objekt); return o && !o.ferienwohnung && o.flaeche.vermietet === o.flaeche.gesamt; }).map((w) => w.objekt));
  d.verwendung = d.verwendung.map((w) => (ganz.has(w.objekt) ? { ...w, zuordnung: "vermietet" } : w));
  if (d.zahlungen.length === 0) l.melde("„zahlungen“ ist leer. Trag die Zinsen dieses Jahres ein oder lass das Darlehen weg.");
  if (d.verwendung.length === 0) l.melde("„verwendung“ ist leer. Trag ein, wofür das Geld ausgegeben wurde.");
  leseFragen(l.abschnitt("ausschluss"), DARLEHEN_AUSSCHLUESSE);
  return d;
}

/** Dieselbe Ausgabe bei zwei Objekten ist oft ein Versehen und würde doppelt abgezogen. */
function doppelte(objekte: readonly Vermietung[], darlehen: readonly Objektdarlehen[]): string[] {
  const gesehen = new Map<string, string>();
  const treffer: string[] = [];
  const pruefe = (wo: string, text: string, schluessel: string): void => {
    const k = `${text.toLowerCase()}|${schluessel}`;
    const zuerst = gesehen.get(k);
    if (zuerst === undefined) gesehen.set(k, wo);
    else if (zuerst !== wo) treffer.push(`„${text}“ steht mit denselben Angaben bei „${zuerst}“ und „${wo}“. Ist das dieselbe Ausgabe, zählt sie nur einmal.`);
  };
  for (const o of objekte) {
    o.ausgaben.filter((a) => a.betrag > 0).forEach((a) => pruefe(o.objekt, a.text, `${a.art} ${a.betrag}`));
    o.erhaltung.forEach((e) => pruefe(o.objekt, e.text, `${e.bezahlt} ${e.betrag}`));
    o.denkmal.forEach((m) => pruefe(o.objekt, m.text, `${m.beginn} ${m.kosten}`));
    (o.ferienwohnung?.moebel ?? o.zimmer?.moebel ?? []).forEach((m) => pruefe(o.objekt, m.text, `${m.angeschafft} ${m.kosten}`));
    o.fahrten.forEach((f) => pruefe(o.objekt, f.text, `${f.datum} ${f.kilometer}`));
    const namen = new Set(darlehen.map((d) => d.text.toLowerCase()));
    o.ausgaben.filter((a) => namen.has(a.text.toLowerCase())).forEach((a) => treffer.push(`„${a.text}“ steht unter „darlehen“ und bei „${o.objekt}“. Zinsen und Kosten eines aufgeteilten Darlehens gehören nur unter „darlehen“.`));
  }
  return [...new Set(treffer)];
}

export const istVermietungen = (json: string): boolean => {
  const daten = leseJson(json);
  return istObjekt(daten) && daten["format"] === VERMIETUNGEN_FORMAT;
};

/** Liest und prüft die Datei für mehrere Objekte. Bei jedem Fehler wird abgebrochen. */
export function leseVermietungen(json: string): Vermietungen {
  const daten = leseJson(json);
  if (!istObjekt(daten) || daten["format"] !== VERMIETUNGEN_FORMAT) throw new SteuernFehler(`Vermietungsdatei: Erwartet wird "format": "${VERMIETUNGEN_FORMAT}".`);
  const fehler: string[] = [];
  const kopf = new HoldingLeser(daten, "Vermietungsdatei", fehler);
  kopf.roh("format");
  const jahr = kopf.ganzeZahl("jahr", 2000, 2100);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const wissen = ladeWissen("vermietung", jahr);

  const roh = kopf.roh("personen");
  const personen = Array.isArray(roh) && roh.every((p): p is string => typeof p === "string" && p.trim() !== "") ? roh.map((p) => p.trim()) : [];
  const hoechstens = wissen.wert("eigentuemerHoechstens");
  if (personen.length === 0 || personen.length > hoechstens || new Set(personen).size !== personen.length) kopf.melde(`„personen“ muss eine Liste mit einem Namen sein, bei einem Ehepaar mit gemeinsamer Erklärung mit ${hoechstens} verschiedenen Namen.`);
  if (personen.length > 1) leseFragen(kopf.abschnitt("paar"), PAAR_AUSSCHLUESSE);
  else if (kopf.hat("paar")) kopf.melde("„paar“ gibt es nur mit zwei Namen in „personen“.");

  const liste = kopf.roh("objekte");
  if (!Array.isArray(liste) || liste.length === 0) kopf.melde("Die Liste „objekte“ fehlt oder ist leer. Jedes Haus und jede Eigentumswohnung ist ein Eintrag.");
  const objekte: Vermietungsobjekt[] = [];
  const namen = new Map<string, Vermietung | null>();
  for (const [i, eintrag] of (Array.isArray(liste) ? liste as unknown[] : []).entries()) {
    const o = istObjekt(eintrag) ? eintrag : {};
    const name = typeof o["objekt"] === "string" ? o["objekt"].trim() : "";
    const eigene: string[] = [];
    const l = new HoldingLeser(o, "Objekt", eigene);
    const eigentuemer = leseEigentuemer(l, personen);
    const vorjahr = leseVorjahr(l);
    const angaben = leseObjekt(l, jahr, eigentuemer.length < 2);
    if (angaben.zimmer?.wohnung === "gemietet") {
      if (eigentuemer.length === 2 && eigentuemer.some((e) => e.zaehler * 2 !== e.nenner)) eigene.push("„eigentuemer“: Vermietet ihr ein Zimmer eurer gemieteten Wohnung zusammen, trag bei beiden \"1/2\" ein (§ 742 BGB). Habt ihr etwas anderes vereinbart, wird das nicht unterstützt.");
      if (vorjahr !== null) eigene.push("„vorjahr“: Den Vergleich gibt es nur für die Anlage V, nicht für die Untervermietung. Trag null ein.");
    }
    if (namen.has(name)) eigene.push("Diesen Namen gibt es mehrfach. Jedes Objekt braucht einen eigenen.");
    namen.set(name, eigene.length === 0 ? angaben : null);
    fehler.push(...eigene.map((f) => `objekte Nr. ${i + 1}${name ? ` „${name}“` : ""}, ${f}`));
    objekte.push({ angaben, eigentuemer, vorjahr });
  }
  const hinweise: string[] = [];
  const darlehen = kopf.liste("darlehen", (l) => leseDarlehen(l, jahr, wissen.wert("kurzeZeitTage"), namen, hinweise));
  kopf.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);

  hinweise.push(...doppelte(objekte.map((o) => o.angaben), darlehen));
  for (const { angaben: a } of objekte) {
    const geliehen = summe(darlehen.flatMap((d) => d.verwendung.filter((w) => w.objekt === a.objekt).map((w) => w.betrag)));
    const kosten = summe([a.gebaeude.gebaeudekosten, a.gebaeude.bodenkosten, ...a.gebaeude.nachtraeglich.map((n) => n.betrag), ...a.erhaltung.map((e) => e.betrag), ...a.erhaltungFrueher.map((e) => e.betrag), ...a.denkmal.map((m) => m.kosten), ...(a.ferienwohnung?.moebel ?? a.zimmer?.moebel ?? []).map((m) => m.kosten)]);
    if (geliehen > kosten) hinweise.push(`„${a.objekt}“: Aus den Darlehen sollen ${alsText(geliehen)} in das Objekt geflossen sein. Kauf und Arbeiten in der Datei kosten zusammen nur ${alsText(kosten)}. Bitte „verwendung“ prüfen.`);
  }
  return { jahr, personen, objekte, darlehen, hinweise };
}
