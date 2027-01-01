import { type AnlageKap, berechneAnlageKap } from "../anlage-kap/anlage-kap.ts";
import { ANLAGE_KAP_FORMAT } from "../anlage-kap/format.ts";
import { leseAnlageKap } from "../anlage-kap/lesen.ts";
import { type AnlageN, berechneAnlageN } from "../anlage-n/anlage-n.ts";
import { ANLAGE_N_FORMAT } from "../anlage-n/format.ts";
import { leseAnlageN } from "../anlage-n/lesen.ts";
import { type Buchhaltung, FORMAT } from "../buchungen/format.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt, leseBuchhaltung } from "../buchungen/lesen.ts";
import { type Euer, berechneEuer } from "../euer/euer.ts";
import { type Tag, jahrVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { GEWST_FORMAT, type Gewerbesteuerangaben } from "../gewerbesteuer/format.ts";
import { type Gewerbesteuererklaerung, berechneGewerbesteuererklaerung } from "../gewerbesteuer/gewerbesteuer.ts";
import { leseGewerbesteuerangaben } from "../gewerbesteuer/lesen.ts";
import { KRYPTO_FORMAT } from "../krypto/format.ts";
import { type Kryptoergebnis, berechneKrypto } from "../krypto/krypto.ts";
import { berechneAnlageV } from "../vermietung/anlagev.ts";
import { VERMIETUNG_FORMAT } from "../vermietung/format.ts";
import { leseVermietung } from "../vermietung/lesen.ts";
import { VERMIETUNGEN_FORMAT } from "../vermietung/objekte-format.ts";
import { leseVermietungen } from "../vermietung/objekte-lesen.ts";
import { berechneAnlagenV } from "../vermietung/objekte.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Einkommensteuerangaben, EstPerson } from "./format.ts";

/** Mit Angaben, die das Ergebnis der Anlage N nicht nennt */
export type Lohnanlage = AnlageN & { steuerklassen: number[]; homeofficeTage: number };

/** Ein Objekt oder der Anteil einer Person daran */
export interface Mietobjekt {
  objekt: string;
  jahr: number;
  ueberschussCent: Cent;
  /** null: Die Datei für ein einzelnes Objekt nennt keinen Eigentümer. */
  person: string | null;
}

/** Alles, was zu einer Person gehört, schon gerechnet */
export interface Personenanlagen {
  person: EstPerson;
  betrieb: { buchhaltung: Buchhaltung; euer: Euer; hinweise: string[] } | null;
  /** nur mit „ausDatei“ */
  gewerbesteuer: Gewerbesteuererklaerung | null;
  lohn: Lohnanlage | null;
  kapital: AnlageKap | null;
  krypto: Kryptoergebnis | null;
  vermietung: Mietobjekt[];
}

interface Gelesen {
  betrieb: NonNullable<Personenanlagen["betrieb"]>[];
  gewerbesteuer: Gewerbesteuerangaben[];
  lohn: Lohnanlage[];
  kapital: { ergebnis: AnlageKap; veranlagung: string }[];
  krypto: Kryptoergebnis[];
  vermietung: Mietobjekt[];
  /** „personen“ aus jeder Datei für mehrere Objekte */
  vermieter: string[][];
}

function lies(texte: readonly string[], jahr: number, heute: Tag): Gelesen {
  const g: Gelesen = { betrieb: [], gewerbesteuer: [], lohn: [], kapital: [], krypto: [], vermietung: [], vermieter: [] };
  for (const text of texte) {
    const daten = leseJson(text);
    const format = istObjekt(daten) ? daten["format"] : undefined;
    if (format === FORMAT) {
      const { buchhaltung, hinweise } = leseBuchhaltung(text);
      g.betrieb.push({ buchhaltung, euer: berechneEuer(buchhaltung), hinweise });
    } else if (format === GEWST_FORMAT) g.gewerbesteuer.push(leseGewerbesteuerangaben(text));
    else if (format === ANLAGE_N_FORMAT) {
      const n = leseAnlageN(text);
      g.lohn.push({ ...berechneAnlageN(n), steuerklassen: n.lohnsteuerbescheinigungen.map((b) => b.steuerklasse), homeofficeTage: n.homeoffice.tageOhneBetrieb + n.homeoffice.tageOhneAnderenArbeitsplatz });
    } else if (format === ANLAGE_KAP_FORMAT) {
      const angaben = leseAnlageKap(text);
      g.kapital.push({ ergebnis: berechneAnlageKap(angaben), veranlagung: angaben.veranlagung });
    } else if (format === KRYPTO_FORMAT) g.krypto.push(berechneKrypto(text, jahr, heute));
    else if (format === VERMIETUNG_FORMAT) {
      const { objekt, ueberschussCent } = berechneAnlageV(leseVermietung(text));
      g.vermietung.push({ objekt, jahr: (daten as { jahr: number }).jahr, ueberschussCent, person: null });
    } else if (format === VERMIETUNGEN_FORMAT) {
      const v = leseVermietungen(text);
      g.vermieter.push(v.personen);
      for (const o of berechneAnlagenV(v).objekte) for (const a of o.anteile) g.vermietung.push({ objekt: o.objekt, jahr: v.jahr, ueberschussCent: a.ueberschussCent, person: a.name });
    } else throw new SteuernFehler(`Eine Anlage hat das Format „${String(format)}“. Möglich sind Buchungsdatei, Gewerbesteuerdatei, Vermietungsdatei, Kryptodatei und die Dateien für die Anlagen N und KAP.`);
  }
  return g;
}

function pruefeBetrieb({ person: p, betrieb }: Personenanlagen, jahr: number, fehler: string[]): void {
  if (betrieb === null) {
    if (p.gewerbesteuer !== null) fehler.push(`${p.name}: Ohne Betrieb gehört bei „gewerbesteuer“ null hinein.`);
    return;
  }
  const { firma } = betrieb.buchhaltung;
  if (firma.ende && jahrVon(firma.ende) <= jahr) fehler.push("Der Betrieb endete in diesem Jahr. Die Aufgabe eines Betriebs hat eigene Regeln (§ 16 EStG) und wird nicht unterstützt. Bitte an eine Steuerberatung wenden.");
  if (firma.rechtsform === "freiberufler" && p.gewerbesteuer !== null) fehler.push("Freiberufler zahlen keine Gewerbesteuer. Bei „gewerbesteuer“ gehört null hinein. Gibt es einen Gewerbesteuerbescheid, stimmt „rechtsform“ in der Buchungsdatei nicht.");
  if (firma.rechtsform === "einzelunternehmen" && p.gewerbesteuer === null) fehler.push("Für ein Gewerbe fehlt „gewerbesteuer“: „messbetrag“ und „zuZahlen“ aus den Bescheiden, „hebesatz“ der Gemeinde oder „ausDatei“ mit einer Gewerbesteuerdatei. Bei Freiberuflern gehört „freiberufler“ als „rechtsform“ in die Buchungsdatei.");
}

/** Antworten, die sich zwischen den Dateien einer Person widersprechen */
function pruefeZusammen({ person: p, betrieb, lohn, kapital }: Personenanlagen, fehler: string[]): void {
  if (kapital && (p.kirchensteuerpflichtig || (lohn?.kirchensteuerCent ?? 0) > 0)) fehler.push(`${p.name}: ${p.kirchensteuerpflichtig ? "„kirchensteuerpflichtig“ ist true" : "Vom Lohn wurde Kirchensteuer einbehalten"}, und es gibt Kapitalerträge. Mit Kirchensteuer gilt für sie ein anderer Steuersatz (§ 32d Abs. 1 Satz 3 bis 5 EStG). Das wird nicht unterstützt. Bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.`);
  if (lohn && lohn.homeofficeTage > 0 && betrieb?.buchhaltung.buchungen.some((b) => b.art === "homeoffice")) fehler.push(`${p.name}: Tage im Homeoffice stehen in der Datei zur Anlage N und in der Buchungsdatei. Die Tagespauschale und ihr Höchstbetrag gelten für alle Tätigkeiten zusammen (§ 4 Abs. 5 Satz 1 Nr. 6c, § 9 Abs. 5 EStG). Die Aufteilung wird nicht unterstützt. Welche Tage gehören wohin? Bitte mit einer Steuerberatung klären.`);
  const b = p.behinderung;
  if (lohn && b && (b.grad >= 70 || (b.grad >= 50 && b.merkzeichen !== "nein"))) fehler.push(`${p.name}: In der Einkommensteuerdatei steht ein Grad der Behinderung von ${b.grad}, in der Datei zur Anlage N ist „behinderung“ false. Für den Arbeitsweg sind dann die tatsächlichen Kosten möglich (§ 9 Abs. 2 Satz 3 EStG). Das wird nicht unterstützt. Bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.`);
}

/** Liest und rechnet alle Anlagen und ordnet sie den Personen zu. Keine darf fehlen oder übrig bleiben. */
export function ordneAnlagenZu(a: Einkommensteuerangaben, texte: readonly string[], heute: Tag): Personenanlagen[] {
  const g = lies(texte, a.jahr, heute);
  const fehler: string[] = [];
  const nimm = <T>(liste: T[], name: string, von: (x: T) => string, jahrDer: (x: T) => number, was: string): T | null => {
    const stelle = liste.findIndex((x) => von(x) === name);
    const treffer = stelle < 0 ? undefined : liste.splice(stelle, 1)[0];
    if (treffer === undefined) fehler.push(`Es fehlt ${was} für „${name}“. Häng sie mit --anlage an, der Name muss genau gleich sein.`);
    else if (jahrDer(treffer) !== a.jahr) fehler.push(`Die Einkommensteuerdatei ist für ${a.jahr}, ${was} für „${name}“ für ${jahrDer(treffer)}.`);
    return treffer ?? null;
  };
  // Die erste Person ist im Vordruck Person A. Sonst landet ein Anteil in der falschen Kennzahl.
  for (const personen of g.vermieter) {
    if (personen.length !== a.personen.length || personen.some((p, i) => p !== a.personen[i]?.name)) fehler.push(`In der Vermietungsdatei stehen unter „personen“ ${personen.map((p) => `„${p}“`).join(" und ")}. Dort müssen dieselben Personen in derselben Reihenfolge stehen wie in der Einkommensteuerdatei, auch wenn nur einer etwas gehört.`);
  }
  const nimmObjekt = (objekt: string, name: string): Mietobjekt | null => {
    const fremd = g.vermietung.filter((x) => x.objekt === objekt).map((x) => x.person);
    if (fremd.length > 0 && !fremd.includes(null) && !fremd.includes(name)) {
      fehler.push(`„${objekt}“ gehört nach der Vermietungsdatei nicht „${name}“, oder es steht bei dieser Person doppelt.`);
      return null;
    }
    return nimm(g.vermietung, objekt, (x) => (x.person === null || x.person === name ? x.objekt : ""), (x) => x.jahr, "die Vermietungsdatei");
  };
  const ergebnis = a.personen.map((person): Personenanlagen => {
    const { anlagen: n, name } = person;
    const kapital = n.kapital ? nimm(g.kapital, name, (k) => k.ergebnis.name, (k) => k.ergebnis.jahr, "die Datei zur Anlage KAP") : null;
    if (kapital && kapital.veranlagung !== a.veranlagung) fehler.push(`In der Datei zur Anlage KAP steht als „veranlagung“ „${kapital.veranlagung}“, in der Einkommensteuerdatei „${a.veranlagung}“.`);
    const gewst = person.gewerbesteuer?.art === "datei" && n.betrieb !== null ? nimm(g.gewerbesteuer, n.betrieb, (x) => x.betrieb, (x) => x.jahr, "die Gewerbesteuerdatei") : null;
    const p: Personenanlagen = {
      person,
      gewerbesteuer: null,
      betrieb: n.betrieb === null ? null : nimm(g.betrieb, n.betrieb, (b) => b.buchhaltung.firma.name, (b) => b.buchhaltung.jahr, "die Buchungsdatei"),
      lohn: n.lohn ? nimm(g.lohn, name, (x) => x.name, (x) => x.jahr, "die Datei zur Anlage N") : null,
      kapital: kapital?.ergebnis ?? null,
      krypto: n.krypto ? nimm(g.krypto, name, (x) => x.name, (x) => x.jahr, "die Kryptodatei") : null,
      vermietung: n.vermietung.flatMap((o) => nimmObjekt(o, name) ?? []),
    };
    if (n.betrieb === null || p.betrieb !== null) pruefeBetrieb(p, a.jahr, fehler);
    pruefeZusammen(p, fehler);
    if (gewst && p.betrieb && fehler.length === 0) p.gewerbesteuer = berechneGewerbesteuererklaerung(p.betrieb.buchhaltung, gewst);
    return p;
  });
  const uebrig = [...g.betrieb.map((b) => b.buchhaltung.firma.name), ...g.gewerbesteuer.map((x) => `Gewerbesteuerdatei ${x.betrieb}`), ...g.lohn.map((x) => x.name), ...g.kapital.map((x) => x.ergebnis.name), ...g.krypto.map((x) => x.name), ...g.vermietung.map((x) => (x.person === null ? x.objekt : `${x.objekt}, Anteil von ${x.person}`))];
  if (uebrig.length > 0) fehler.push(`Diese Anlagen gehören zu keiner Person in der Einkommensteuerdatei: ${uebrig.map((u) => `„${u}“`).join(", ")}. Prüf die Namen und den Abschnitt „anlagen“.`);
  if (ergebnis.filter((p) => p.kapital !== null).length > 1) fehler.push("Bei einer gemeinsamen Erklärung ist nur eine Datei zur Anlage KAP möglich. Haben beide Kapitalerträge, wird das nicht unterstützt.");
  if (fehler.length > 0) throw new SteuernFehler([...new Set(fehler)]);
  return ergebnis;
}
