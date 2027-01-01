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
import { KRYPTO_FORMAT } from "../krypto/format.ts";
import { type Kryptoergebnis, berechneKrypto } from "../krypto/krypto.ts";
import { type AnlageV, berechneAnlageV } from "../vermietung/anlagev.ts";
import { VERMIETUNG_FORMAT } from "../vermietung/format.ts";
import { leseVermietung } from "../vermietung/lesen.ts";
import type { Einkommensteuerangaben, EstPerson } from "./format.ts";

/** Alles, was zu einer Person gehört, schon gerechnet */
export interface Personenanlagen {
  person: EstPerson;
  betrieb: { buchhaltung: Buchhaltung; euer: Euer; hinweise: string[] } | null;
  lohn: AnlageN | null;
  kapital: AnlageKap | null;
  krypto: Kryptoergebnis | null;
  vermietung: AnlageV[];
}

interface Gelesen {
  betrieb: NonNullable<Personenanlagen["betrieb"]>[];
  lohn: AnlageN[];
  kapital: { ergebnis: AnlageKap; veranlagung: string }[];
  krypto: Kryptoergebnis[];
  vermietung: AnlageV[];
}

function lies(texte: readonly string[], jahr: number, heute: Tag): Gelesen {
  const g: Gelesen = { betrieb: [], lohn: [], kapital: [], krypto: [], vermietung: [] };
  for (const text of texte) {
    const daten = leseJson(text);
    const format = istObjekt(daten) ? daten["format"] : undefined;
    if (format === FORMAT) {
      const { buchhaltung, hinweise } = leseBuchhaltung(text);
      g.betrieb.push({ buchhaltung, euer: berechneEuer(buchhaltung), hinweise });
    } else if (format === ANLAGE_N_FORMAT) g.lohn.push(berechneAnlageN(leseAnlageN(text)));
    else if (format === ANLAGE_KAP_FORMAT) {
      const angaben = leseAnlageKap(text);
      g.kapital.push({ ergebnis: berechneAnlageKap(angaben), veranlagung: angaben.veranlagung });
    } else if (format === KRYPTO_FORMAT) g.krypto.push(berechneKrypto(text, jahr, heute));
    else if (format === VERMIETUNG_FORMAT) g.vermietung.push(berechneAnlageV(leseVermietung(text)));
    else throw new SteuernFehler(`Eine Anlage hat das Format „${String(format)}“. Möglich sind Buchungsdatei, Vermietungsdatei, Kryptodatei und die Dateien für die Anlagen N und KAP.`);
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
  if (firma.rechtsform === "einzelunternehmen" && p.gewerbesteuer === null) fehler.push("Für ein Gewerbe fehlt „gewerbesteuer“: entweder „messbetrag“ und „zuZahlen“ aus den Bescheiden oder „hebesatz“ der Gemeinde. Bei Freiberuflern gehört „freiberufler“ als „rechtsform“ in die Buchungsdatei.");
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
  const ergebnis = a.personen.map((person): Personenanlagen => {
    const { anlagen: n, name } = person;
    const kapital = n.kapital ? nimm(g.kapital, name, (k) => k.ergebnis.name, (k) => k.ergebnis.jahr, "die Datei zur Anlage KAP") : null;
    if (kapital && kapital.veranlagung !== a.veranlagung) fehler.push(`In der Datei zur Anlage KAP steht als „veranlagung“ „${kapital.veranlagung}“, in der Einkommensteuerdatei „${a.veranlagung}“.`);
    const p: Personenanlagen = {
      person,
      betrieb: n.betrieb === null ? null : nimm(g.betrieb, n.betrieb, (b) => b.buchhaltung.firma.name, (b) => b.buchhaltung.jahr, "die Buchungsdatei"),
      lohn: n.lohn ? nimm(g.lohn, name, (x) => x.name, (x) => x.jahr, "die Datei zur Anlage N") : null,
      kapital: kapital?.ergebnis ?? null,
      krypto: n.krypto ? nimm(g.krypto, name, (x) => x.name, (x) => x.jahr, "die Kryptodatei") : null,
      vermietung: n.vermietung.flatMap((o) => nimm(g.vermietung, o, (x) => x.objekt, (x) => x.jahr, "die Vermietungsdatei") ?? []),
    };
    if (n.betrieb === null || p.betrieb !== null) pruefeBetrieb(p, a.jahr, fehler);
    return p;
  });
  const uebrig = [...g.betrieb.map((b) => b.buchhaltung.firma.name), ...g.lohn.map((x) => x.name), ...g.kapital.map((x) => x.ergebnis.name), ...g.krypto.map((x) => x.name), ...g.vermietung.map((x) => x.objekt)];
  if (uebrig.length > 0) fehler.push(`Diese Anlagen gehören zu keiner Person in der Einkommensteuerdatei: ${uebrig.map((u) => `„${u}“`).join(", ")}. Prüf die Namen und den Abschnitt „anlagen“.`);
  if (ergebnis.filter((p) => p.kapital !== null).length > 1) fehler.push("Bei einer gemeinsamen Erklärung ist nur eine Datei zur Anlage KAP möglich. Haben beide Kapitalerträge, wird das nicht unterstützt.");
  if (fehler.length > 0) throw new SteuernFehler([...new Set(fehler)]);
  return ergebnis;
}
