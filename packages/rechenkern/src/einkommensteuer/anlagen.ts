import { ANLAGE_AV_FORMAT, type AnlageAvAngaben } from "../anlage-av/format.ts";
import { leseAnlageAv } from "../anlage-av/lesen.ts";
import { type AnlageKap, berechneAnlageKap } from "../anlage-kap/anlage-kap.ts";
import { ANLAGE_KAP_FORMAT } from "../anlage-kap/format.ts";
import { leseAnlageKap } from "../anlage-kap/lesen.ts";
import { type AnlageR, berechneAnlageR } from "../anlage-r/anlage-r.ts";
import { ANLAGE_R_FORMAT } from "../anlage-r/format.ts";
import { leseAnlageR } from "../anlage-r/lesen.ts";
import { type Auslandsposten, type Auslandsstaat, jeStaat, posten } from "../ausland/anrechnung.ts";
import { AUSLAND_FORMAT, type Auslandsangaben } from "../ausland/format.ts";
import { leseAusland } from "../ausland/lesen.ts";
import { type AnlageN, berechneAnlageN } from "../anlage-n/anlage-n.ts";
import { ANLAGE_N_FORMAT } from "../anlage-n/format.ts";
import { leseAnlageN } from "../anlage-n/lesen.ts";
import { type Buchhaltung, FORMAT } from "../buchungen/format.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt, leseBuchhaltung } from "../buchungen/lesen.ts";
import { type Euer, berechneEuer } from "../euer/euer.ts";
import { type Anteilswerte, type Feststellung, type Grundlage, berechneFeststellung, grundlagenname, leseGrundlage } from "../feststellung/feststellung.ts";
import { FESTSTELLUNG_FORMAT, type Feststellungsangaben } from "../feststellung/format.ts";
import { leseFeststellung } from "../feststellung/lesen.ts";
import { type Tag, jahrVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { GEWST_FORMAT, type Gewerbesteuerangaben } from "../gewerbesteuer/format.ts";
import { type Gewerbesteuererklaerung, berechneGewerbesteuererklaerung } from "../gewerbesteuer/gewerbesteuer.ts";
import { leseGewerbesteuerangaben } from "../gewerbesteuer/lesen.ts";
import { KRYPTO_FORMAT } from "../krypto/format.ts";
import { type Kryptoergebnis, berechneKrypto } from "../krypto/krypto.ts";
import { IMMOBILIENVERKAUF_FORMAT } from "../immobilienverkauf/format.ts";
import { type Immobilienverkaufsergebnis, berechneImmobilienverkauf } from "../immobilienverkauf/immobilienverkauf.ts";
import { berechneAnlageV } from "../vermietung/anlagev.ts";
import { VERMIETUNG_FORMAT } from "../vermietung/format.ts";
import { leseVermietung } from "../vermietung/lesen.ts";
import { VERMIETUNGEN_FORMAT } from "../vermietung/objekte-format.ts";
import { leseVermietungen } from "../vermietung/objekte-lesen.ts";
import { berechneAnlagenV } from "../vermietung/objekte.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import type { Einkommensteuerangaben, EstPerson } from "./format.ts";
import { pruefeRuhestand } from "./ruhestand.ts";

/** Mit Angaben, die das Ergebnis der Anlage N nicht nennt */
export type Lohnanlage = AnlageN & { steuerklassen: number[]; homeofficeTage: number; /** Jede Bescheinigung enthält nur Pension oder Betriebsrente */ nurVersorgung: boolean; versorgungBeginntImJahr: boolean };

/** Ein Objekt oder der Anteil einer Person daran */
export interface Mietobjekt {
  objekt: string;
  /** null: Deutschland */
  staat: string | null;
  jahr: number;
  ueberschussCent: Cent;
  /** null: Die Datei für ein einzelnes Objekt nennt keinen Eigentümer. */
  person: string | null;
}

/** Anteil einer Person an einer GbR oder gemeinsamen Vermietung */
export interface Beteiligung { feststellung: Feststellung; anteil: Anteilswerte }

/** Alles, was zu einer Person gehört, schon gerechnet */
export interface Personenanlagen {
  person: EstPerson;
  betrieb: { buchhaltung: Buchhaltung; euer: Euer; hinweise: string[] } | null;
  /** nur mit „ausDatei“ */
  gewerbesteuer: Gewerbesteuererklaerung | null;
  lohn: Lohnanlage | null;
  rente: AnlageR | null;
  kapital: AnlageKap | null;
  krypto: Kryptoergebnis | null;
  immobilienverkauf: Immobilienverkaufsergebnis | null;
  /** Nur steuerpflichtige Objekte. Eine abgezogene ausländische Steuer ist schon weg. */
  vermietung: Mietobjekt[];
  beteiligungen: Beteiligung[];
  ausland: Auslandsposten[];
  /** Für Anlage AUS, Anrechnung und Steuersatz */
  auslandsstaaten: Auslandsstaat[];
}

interface Gelesen {
  betrieb: NonNullable<Personenanlagen["betrieb"]>[];
  gewerbesteuer: Gewerbesteuerangaben[];
  lohn: Lohnanlage[];
  rente: AnlageR[];
  kapital: { ergebnis: AnlageKap; veranlagung: string }[];
  krypto: Kryptoergebnis[];
  immobilienverkauf: Immobilienverkaufsergebnis[];
  vermietung: Mietobjekt[];
  ausland: Auslandsangaben[];
  altersvorsorge: AnlageAvAngaben[];
  /** „personen“ aus jeder Datei für mehrere Objekte */
  vermieter: string[][];
  /** Objekte aus diesen Dateien, die beiden gehören */
  gemeinsam: string[];
  feststellung: Feststellungsangaben[];
  /** Dateien, die zu einer Feststellungsdatei gehören */
  grundlage: Grundlage[];
}

function lies(texte: readonly string[], jahr: number, heute: Tag): Gelesen {
  const g: Gelesen = { betrieb: [], gewerbesteuer: [], lohn: [], rente: [], kapital: [], krypto: [], immobilienverkauf: [], vermietung: [], ausland: [], altersvorsorge: [], vermieter: [], gemeinsam: [], feststellung: [], grundlage: [] };
  for (const text of texte) {
    const daten = leseJson(text);
    const format = istObjekt(daten) ? daten["format"] : undefined;
    const grundlage = leseGrundlage(text);
    if (grundlage) g.grundlage.push(grundlage);
    else if (format === FESTSTELLUNG_FORMAT) g.feststellung.push(leseFeststellung(text));
    else if (format === FORMAT) {
      const { buchhaltung, hinweise } = leseBuchhaltung(text);
      g.betrieb.push({ buchhaltung, euer: berechneEuer(buchhaltung), hinweise });
    } else if (format === GEWST_FORMAT) g.gewerbesteuer.push(leseGewerbesteuerangaben(text));
    else if (format === ANLAGE_N_FORMAT) {
      const n = leseAnlageN(text);
      g.lohn.push({ ...berechneAnlageN(n), steuerklassen: n.lohnsteuerbescheinigungen.map((b) => b.steuerklasse), homeofficeTage: n.homeoffice.tageOhneBetrieb + n.homeoffice.tageOhneAnderenArbeitsplatz, nurVersorgung: n.lohnsteuerbescheinigungen.length > 0 && n.lohnsteuerbescheinigungen.every((b) => b.versorgung?.betrag === b.bruttoarbeitslohn), versorgungBeginntImJahr: n.lohnsteuerbescheinigungen.some((b) => b.versorgung?.jahr === n.jahr) });
    } else if (format === ANLAGE_R_FORMAT) g.rente.push(berechneAnlageR(leseAnlageR(text)));
    else if (format === ANLAGE_KAP_FORMAT) {
      const angaben = leseAnlageKap(text);
      g.kapital.push({ ergebnis: berechneAnlageKap(angaben), veranlagung: angaben.veranlagung });
    } else if (format === KRYPTO_FORMAT) g.krypto.push(berechneKrypto(text, jahr, heute));
    else if (format === IMMOBILIENVERKAUF_FORMAT) g.immobilienverkauf.push(berechneImmobilienverkauf(text, heute));
    else if (format === VERMIETUNG_FORMAT) {
      const { objekt, ausland, ueberschussCent } = berechneAnlageV(leseVermietung(text));
      g.vermietung.push({ objekt, staat: ausland?.staat ?? null, jahr: (daten as { jahr: number }).jahr, ueberschussCent, person: null });
    } else if (format === VERMIETUNGEN_FORMAT) {
      const v = leseVermietungen(text);
      g.vermieter.push(v.personen);
      for (const o of berechneAnlagenV(v).objekte) {
        if (o.anteile.length > 1) g.gemeinsam.push(o.objekt);
        for (const a of o.anteile) g.vermietung.push({ objekt: o.objekt, staat: o.ausland?.staat ?? null, jahr: v.jahr, ueberschussCent: a.ueberschussCent, person: a.name });
      }
    } else if (format === AUSLAND_FORMAT) g.ausland.push(leseAusland(text));
    else if (format === ANLAGE_AV_FORMAT) g.altersvorsorge.push(leseAnlageAv(text));
    else throw new SteuernFehler(`Eine Anlage hat das Format „${String(format)}“. Möglich sind Buchungsdatei, Gewerbesteuerdatei, Vermietungsdatei, Feststellungsdatei, Auslandsdatei, Kryptodatei, Immobilienverkaufsdatei und die Dateien für die Anlagen N, R, KAP und AV.`);
  }
  return g;
}

/** Rechnet jede Feststellungsdatei mit der Datei, zu der sie gehört. */
function rechneFeststellungen(g: Gelesen, jahr: number, fehler: string[]): Feststellung[] {
  const ergebnis = g.feststellung.flatMap((f) => {
    const stelle = g.grundlage.findIndex((x) => grundlagenname(x) === f.name);
    const grundlage = stelle < 0 ? undefined : g.grundlage.splice(stelle, 1)[0];
    if (f.gewerbesteuer?.art === "offen") fehler.push(`In der Feststellungsdatei „${f.name}“ ist die Gewerbesteuer offen. Ein Teil davon senkt die Einkommensteuer (§ 35 EStG). Trag dort „messbetrag“ und „zuZahlen“ ein. Gibt es noch keine Bescheide, rechnet der Befehl „gewerbesteuer“ die Werte.`);
    if (f.jahr !== jahr) fehler.push(`Die Einkommensteuerdatei ist für ${jahr}, die Feststellungsdatei für „${f.name}“ für ${f.jahr}.`);
    if (grundlage) return [berechneFeststellung(f, grundlage)];
    fehler.push(`Zur Feststellungsdatei „${f.name}“ fehlt die ${f.art === "vermietung" ? "Vermietungsdatei mit „miteigentum“: true" : "Buchungsdatei mit „rechtsform“: \"gbr\""}. Häng sie mit --anlage an, der Name muss genau gleich sein.`);
    return [];
  });
  for (const x of g.grundlage) fehler.push(`„${grundlagenname(x)}“ gehört mehreren Personen. Dazu fehlt die Feststellungsdatei mit den Anteilen. Häng sie mit --anlage an und trag den Namen unter „beteiligungen“ ein.`);
  const namen = g.feststellung.map((f) => f.name);
  if (new Set(namen).size !== namen.length) fehler.push("Eine Feststellungsdatei ist mehrfach angehängt.");
  return ergebnis;
}

/** Passen die Beteiligten zu den Personen der Erklärung? */
function pruefeBeteiligungen(a: Einkommensteuerangaben, feststellungen: readonly Feststellung[], fehler: string[]): void {
  for (const f of feststellungen) {
    const dabei = a.personen.filter((p) => f.beteiligte.some((b) => b.name === p.name));
    const genannt = a.personen.filter((p) => p.anlagen.beteiligungen.includes(f.name));
    if (genannt.length === 0) fehler.push(`Die Feststellungsdatei „${f.name}“ gehört zu keiner Person in der Einkommensteuerdatei. Trag den Namen unter „beteiligungen“ ein.`);
    for (const p of dabei) if (genannt.length > 0 && !genannt.includes(p)) fehler.push(`${p.name} ist an „${f.name}“ beteiligt, der Name fehlt dort aber unter „beteiligungen“.`);
    for (const p of genannt) if (!dabei.includes(p)) fehler.push(`${p.name} steht nicht unter „beteiligte“ in der Feststellungsdatei „${f.name}“. Der Name muss genau gleich sein.`);
    const paar = a.veranlagung === "zusammen" && dabei.length === 2 && f.beteiligte.length === 2;
    if (f.einkunftsart === "vermietung" && f.paarZusammen !== paar) fehler.push(f.paarZusammen ? `In der Feststellungsdatei „${f.name}“ steht, dass beide Beteiligten zusammen ihre Steuererklärung abgeben. Das passt nicht zur Einkommensteuerdatei.` : `In der Feststellungsdatei „${f.name}“ ist „paarZusammen“ false. Nach der Einkommensteuerdatei gebt ihr beide zusammen eure Steuererklärung ab, dann gehört true hinein.`);
  }
}

const vereinfacht = (name: string): string => name.normalize("NFC").toLowerCase().replaceAll("ß", "ss").replace(/[^\p{L}\p{N}]/gu, "");

/** Dieselbe Wohnung kann in einer Vermietungsdatei und in einer Feststellungsdatei stehen. Dann würde sie doppelt zählen. */
function pruefeDoppelt(a: Einkommensteuerangaben, g: Gelesen, fehler: string[]): void {
  const objekte = [...new Set(g.vermietung.map((v) => v.objekt))];
  for (const f of g.feststellung.filter((x) => x.art === "vermietung")) {
    const gleich = objekte.find((o) => vereinfacht(o) === vereinfacht(f.name));
    if (gleich !== undefined) {
      fehler.push(`„${gleich}“ steht in einer Vermietungsdatei und in der Feststellungsdatei „${f.name}“. Die Wohnung würde doppelt zählen. Nimm nur einen der beiden Wege und lass die anderen Dateien weg. Sind es zwei verschiedene Wohnungen, gib ihnen verschiedene Namen.`);
      continue;
    }
    if (!a.personen.every((p) => f.beteiligte.some((b) => b.name === p.name))) continue;
    for (const o of g.gemeinsam) {
      if ([o, f.name].every((n) => a.verschiedeneWohnungen.includes(n))) continue;
      fehler.push(`Euch beiden gehört „${o}“ laut Vermietungsdatei und „${f.name}“ laut Feststellungsdatei. Ist das dieselbe Wohnung? Dann nimm nur einen der beiden Wege und lass die anderen Dateien weg, sonst zählt sie doppelt. Sind es zwei verschiedene Wohnungen, trag beide Namen in der Einkommensteuerdatei unter „verschiedeneWohnungen“ ein.`);
    }
  }
}

function pruefeBetrieb({ person: p, betrieb }: Personenanlagen, jahr: number, fehler: string[]): void {
  if (betrieb === null) {
    if (p.gewerbesteuer !== null) fehler.push(`${p.name}: Ohne Betrieb gehört bei „gewerbesteuer“ null hinein.`);
    return;
  }
  const { firma } = betrieb.buchhaltung;
  if (firma.ende && jahrVon(firma.ende) <= jahr) fehler.push("Der Betrieb endete in diesem Jahr. Die Aufgabe eines Betriebs hat eigene Regeln (§ 16 EStG) und wird hier nicht unterstützt. Gewinn und Übergang rechnet der Befehl „aufgabe“. Bitte an eine Steuerberatung wenden.");
  if (firma.rechtsform === "freiberufler" && p.gewerbesteuer !== null) fehler.push("Freiberufler zahlen keine Gewerbesteuer. Bei „gewerbesteuer“ gehört null hinein. Gibt es einen Gewerbesteuerbescheid, stimmt „rechtsform“ in der Buchungsdatei nicht.");
  if (firma.rechtsform === "einzelunternehmen" && p.gewerbesteuer === null) fehler.push("Für ein Gewerbe fehlt „gewerbesteuer“: „messbetrag“ und „zuZahlen“ aus den Bescheiden, „hebesatz“ der Gemeinde oder „ausDatei“ mit einer Gewerbesteuerdatei. Bei Freiberuflern gehört „freiberufler“ als „rechtsform“ in die Buchungsdatei.");
}

/** Antworten, die sich zwischen den Dateien einer Person widersprechen */
function pruefeZusammen({ person: p, betrieb, lohn, kapital, krypto, immobilienverkauf, beteiligungen }: Personenanlagen, fehler: string[]): void {
  // Die Freigrenze gilt für alle privaten Verkäufe zusammen. Beide Dateien müssen deshalb dieselbe Summe nennen.
  const [ausKrypto, ausImmobilie] = [krypto?.veraeusserungen.gesamtCent, immobilienverkauf?.veraeusserungen.gesamtCent];
  if (ausKrypto !== undefined && ausImmobilie !== undefined && ausKrypto !== ausImmobilie) fehler.push(`${p.name}: Die Kryptodatei kommt für alle privaten Verkäufe zusammen auf ${alsText(ausKrypto)}, die Immobilienverkaufsdatei auf ${alsText(ausImmobilie)}. Trag in der Kryptodatei unter „andereVeraeusserungen“ den Gewinn aus der Immobilie ein und in der Immobilienverkaufsdatei den Gewinn aus Krypto, dann stimmen beide überein.`);
  // Mit Kirchensteuer gilt für Kapitalerträge ein anderer Satz. Beide Dateien müssen deshalb dasselbe sagen.
  if (kapital && p.kirchensteuerpflichtig && !kapital.kirchensteuer) fehler.push(`${p.name}: „kirchensteuerpflichtig“ ist true, in der Datei zur Anlage KAP steht aber keine Kirchensteuer. Für Kapitalerträge gilt dann ein anderer Steuersatz (§ 32d Abs. 1 Satz 3 bis 5 EStG). Trag dort unter „kirchensteuer“ dein Bundesland ein.`);
  if (kapital?.kirchensteuer && !p.kirchensteuerpflichtig) fehler.push(`${p.name}: In der Datei zur Anlage KAP steht Kirchensteuer, in der Einkommensteuerdatei ist „kirchensteuerpflichtig“ aber false. Was stimmt?`);
  if (kapital?.kirchensteuer && p.kirche && kapital.kirchensteuer.land !== p.kirche.land) fehler.push(`${p.name}: In der Datei zur Anlage KAP steht als Bundesland ${kapital.kirchensteuer.land}, in der Einkommensteuerdatei unter „kirche“ ${p.kirche.land}. Was stimmt?`);
  if (kapital?.kirchensteuer && p.kirche && kapital.kirchensteuer.badWimpfen !== p.kirche.badWimpfen) fehler.push(`${p.name}: „badWimpfenKatholisch“ ist in der Datei zur Anlage KAP ${kapital.kirchensteuer.badWimpfen}, in der Einkommensteuerdatei unter „kirche“ ${p.kirche.badWimpfen}. Was stimmt?`);
  if (kapital && !p.kirchensteuerpflichtig && (lohn?.kirchensteuerCent ?? 0) > 0) fehler.push(`${p.name}: Vom Lohn wurde Kirchensteuer einbehalten, „kirchensteuerpflichtig“ ist aber false. Für Kapitalerträge gilt mit Kirchensteuer ein anderer Steuersatz (§ 32d Abs. 1 Satz 3 bis 5 EStG). Warst du das ganze Jahr in der Kirche, trag true ein. Ein- und Austritt im Jahr werden zusammen mit Kapitalerträgen nicht unterstützt. Bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.`);
  if (lohn && lohn.homeofficeTage > 0 && betrieb?.buchhaltung.buchungen.some((b) => b.art === "homeoffice")) fehler.push(`${p.name}: Tage im Homeoffice stehen in der Datei zur Anlage N und in der Buchungsdatei. Die Tagespauschale und ihr Höchstbetrag gelten für alle Tätigkeiten zusammen (§ 4 Abs. 5 Satz 1 Nr. 6c, § 9 Abs. 5 EStG). Die Aufteilung wird nicht unterstützt. Welche Tage gehören wohin? Bitte mit einer Steuerberatung klären.`);
  const homeoffice = [...(lohn && lohn.homeofficeTage > 0 ? ["Datei zur Anlage N"] : []), ...(betrieb?.buchhaltung.buchungen.some((b) => b.art === "homeoffice") ? ["Buchungsdatei"] : []), ...beteiligungen.filter((b) => b.anteil.homeofficeTage > 0).map((b) => `Feststellungsdatei „${b.feststellung.name}“`)];
  if (beteiligungen.length > 0 && homeoffice.length > 1) fehler.push(`${p.name}: Tage im Homeoffice stehen in mehreren Dateien (${homeoffice.join(", ")}). Die Tagespauschale und ihr Höchstbetrag gelten für alle Tätigkeiten zusammen (§ 4 Abs. 5 Satz 1 Nr. 6c EStG). Die Aufteilung wird nicht unterstützt. Welche Tage gehören wohin? Bitte mit einer Steuerberatung klären.`);
  const b = p.behinderung;
  if (lohn && b && (b.grad >= 70 || (b.grad >= 50 && b.merkzeichen !== "nein"))) fehler.push(`${p.name}: In der Einkommensteuerdatei steht ein Grad der Behinderung von ${b.grad}, in der Datei zur Anlage N ist „behinderung“ false. Für den Arbeitsweg sind dann die tatsächlichen Kosten möglich (§ 9 Abs. 2 Satz 3 EStG). Das wird nicht unterstützt. Bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.`);
}

/** Verbindet die Auslandsdatei mit Vermietung und Betrieb. Nichts darf fehlen oder übrig bleiben. */
function ordneAuslandZu(personen: Personenanlagen[], dateien: readonly Auslandsangaben[], jahr: number, fehler: string[]): void {
  if (dateien.length > 1) fehler.push("Es ist nur eine Auslandsdatei möglich. Sie gilt für alle Personen der Erklärung.");
  const [datei] = dateien;
  if (datei && datei.jahr !== jahr) fehler.push(`Die Einkommensteuerdatei ist für ${jahr}, die Auslandsdatei für ${datei.jahr}.`);
  const offen = [...(datei?.einkuenfte ?? [])];
  for (const p of personen) {
    const { name } = p.person;
    for (const m of p.vermietung) {
      const stelle = offen.findIndex((e) => e.person === name && e.art === "vermietung" && e.text === m.objekt);
      const e = stelle < 0 ? undefined : offen.splice(stelle, 1)[0];
      if (e === undefined) {
        if (m.staat !== null) fehler.push(`„${m.objekt}“ liegt in „${m.staat}“. Dafür fehlt bei „${name}“ ein Eintrag in der Auslandsdatei. Häng sie mit --anlage an.`);
      } else if (e.staat !== m.staat) fehler.push(`„${m.objekt}“: In der Auslandsdatei steht „${e.staat}“, in der Vermietungsdatei ${m.staat === null ? "kein „staat“" : `„${m.staat}“`}.`);
      else if (datei?.jahr === jahr) p.ausland.push(posten(e, m.ueberschussCent, jahr));
    }
    for (const e of offen.filter((x) => x.person === name && x.art === "freiberuflich")) {
      offen.splice(offen.indexOf(e), 1);
      if (p.betrieb?.buchhaltung.firma.rechtsform !== "freiberufler") fehler.push(`„${e.text}“: Freiberufliche Einkünfte aus dem Ausland brauchen bei „${name}“ einen Betrieb mit der Rechtsform „freiberufler“. Bei einem Gewerbe gelten andere Regeln, das wird nicht unterstützt.`);
      else if (datei?.jahr === jahr) p.ausland.push(posten(e, null, jahr));
    }
    const abgezogen = new Map(p.ausland.filter((a) => a.art === "vermietung").map((a) => [a.text, a]));
    p.vermietung = p.vermietung.flatMap((m) => {
      const a = abgezogen.get(m.objekt);
      return a === undefined ? [m] : a.folge === "steuerpflichtig" ? [{ ...m, ueberschussCent: a.einkuenfteCent }] : [];
    });
    if (datei?.jahr === jahr) p.auslandsstaaten = jeStaat(name, p.ausland, jahr, fehler);
  }
  for (const e of offen) fehler.push(`Auslandsdatei: „${e.text}“ gehört zu keiner Person oder zu keinem Objekt in „anlagen“. Prüf die Namen „${e.person}“ und „${e.text}“.`);
  const [a, b] = personen;
  const wahl = (p: Personenanlagen | undefined, staat: string) => p?.ausland.find((x) => x.staat === staat)?.behandlung;
  for (const staat of new Set(a?.ausland.map((x) => x.staat))) {
    const [x, y] = [wahl(a, staat), wahl(b, staat)];
    if (x && y && x !== y) fehler.push(`Auslandsdatei: Ihr habt für „${staat}“ verschieden gewählt, eine Person „anrechnung“, die andere „abzug“. Das ist erlaubt (R 34c Abs. 4 Satz 2 EStR), aber der Höchstbetrag ist dafür nicht amtlich erklärt. Das wird nicht unterstützt. Wählt beide dasselbe oder fragt eine Steuerberatung.`);
  }
}

/** Die Datei zur Anlage AV gilt für die ganze Erklärung. Personen und Kinder müssen dieselben sein, sonst stimmen Höchstbetrag und Zulagen nicht. */
function pruefeAltersvorsorge(a: Einkommensteuerangaben, dateien: readonly AnlageAvAngaben[], fehler: string[]): AnlageAvAngaben | null {
  if (dateien.length > 1) fehler.push("Es ist nur eine Datei zur Anlage AV möglich. Sie gilt für alle Personen der Erklärung.");
  const [av] = dateien;
  if (!av) return null;
  if (av.jahr !== a.jahr) fehler.push(`Die Einkommensteuerdatei ist für ${a.jahr}, die Datei zur Anlage AV für ${av.jahr}.`);
  if (av.veranlagung !== a.veranlagung) fehler.push(`In der Datei zur Anlage AV steht als „veranlagung“ „${av.veranlagung}“, in der Einkommensteuerdatei „${a.veranlagung}“.`);
  if (av.personen.length !== a.personen.length || av.personen.some((p, i) => p.name !== a.personen[i]?.name)) fehler.push("In der Datei zur Anlage AV müssen dieselben Personen in derselben Reihenfolge stehen wie in der Einkommensteuerdatei, auch wenn nur eine einen Vertrag hat.");
  for (const k of a.kinder) {
    const kind = av.kinder.find((x) => x.name === k.name);
    if (!kind) fehler.push(`In der Datei zur Anlage AV fehlt das Kind „${k.name}“. Gibt es keine Kinderzulage, trag dort bei „zulage“ „keine“ oder „andere“ ein.`);
    else if (kind.geboren !== k.geboren) fehler.push(`„${k.name}“ hat in der Datei zur Anlage AV einen anderen Geburtstag als in der Einkommensteuerdatei.`);
  }
  for (const k of av.kinder) if (!a.kinder.some((x) => x.name === k.name)) fehler.push(`Das Kind „${k.name}“ aus der Datei zur Anlage AV fehlt in der Einkommensteuerdatei.`);
  return av;
}

/** Liest und rechnet alle Anlagen und ordnet sie den Personen zu. Keine darf fehlen oder übrig bleiben. */
export function ordneAnlagenZu(a: Einkommensteuerangaben, texte: readonly string[], heute: Tag): { personen: Personenanlagen[]; altersvorsorge: AnlageAvAngaben | null } {
  const g = lies(texte, a.jahr, heute);
  const fehler: string[] = [];
  pruefeDoppelt(a, g, fehler);
  const feststellungen = rechneFeststellungen(g, a.jahr, fehler);
  pruefeBeteiligungen(a, feststellungen, fehler);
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
      rente: n.rente ? nimm(g.rente, name, (x) => x.name, (x) => x.jahr, "die Datei zur Anlage R") : null,
      kapital: kapital?.ergebnis ?? null,
      krypto: n.krypto ? nimm(g.krypto, name, (x) => x.name, (x) => x.jahr, "die Kryptodatei") : null,
      immobilienverkauf: n.immobilienverkauf ? nimm(g.immobilienverkauf, name, (x) => x.name, (x) => x.jahr, "die Immobilienverkaufsdatei") : null,
      vermietung: n.vermietung.flatMap((o) => nimmObjekt(o, name) ?? []),
      beteiligungen: n.beteiligungen.flatMap((b) => {
        const feststellung = feststellungen.find((f) => f.name === b);
        const anteil = feststellung?.beteiligte.find((x) => x.name === name);
        if (!g.feststellung.some((f) => f.name === b)) fehler.push(`Es fehlt die Feststellungsdatei für „${b}“. Häng sie mit --anlage an, der Name muss genau gleich sein.`);
        return feststellung && anteil ? [{ feststellung, anteil }] : [];
      }),
      ausland: [], auslandsstaaten: [],
    };
    if (n.betrieb === null || p.betrieb !== null) pruefeBetrieb(p, a.jahr, fehler);
    pruefeZusammen(p, fehler);
    pruefeRuhestand(p, fehler);
    if (gewst && p.betrieb && fehler.length === 0) p.gewerbesteuer = berechneGewerbesteuererklaerung(p.betrieb.buchhaltung, gewst);
    return p;
  });
  ordneAuslandZu(ergebnis, g.ausland, a.jahr, fehler);
  const altersvorsorge = pruefeAltersvorsorge(a, g.altersvorsorge, fehler);
  const uebrig = [...g.betrieb.map((b) => b.buchhaltung.firma.name), ...g.gewerbesteuer.map((x) => `Gewerbesteuerdatei ${x.betrieb}`), ...g.lohn.map((x) => x.name), ...g.rente.map((x) => `Anlage R ${x.name}`), ...g.kapital.map((x) => x.ergebnis.name), ...g.krypto.map((x) => x.name), ...g.immobilienverkauf.map((x) => x.name), ...g.vermietung.map((x) => (x.person === null ? x.objekt : `${x.objekt}, Anteil von ${x.person}`))];
  if (uebrig.length > 0) fehler.push(`Diese Anlagen gehören zu keiner Person in der Einkommensteuerdatei: ${uebrig.map((u) => `„${u}“`).join(", ")}. Prüf die Namen und den Abschnitt „anlagen“.`);
  if (ergebnis.filter((p) => p.kapital !== null).length > 1) fehler.push("Bei einer gemeinsamen Erklärung ist nur eine Datei zur Anlage KAP möglich. Haben beide Kapitalerträge, wird das nicht unterstützt.");
  if (fehler.length > 0) throw new SteuernFehler([...new Set(fehler)]);
  return { personen: ergebnis, altersvorsorge };
}
