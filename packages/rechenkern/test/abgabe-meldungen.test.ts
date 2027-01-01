import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { GEPRUEFTE_FORMATE, NICHT_GEPRUEFTE_FORMATE } from "../src/abgabe/abgabe.ts";
import { HINWEISFELDER, OFFENE_FELDER, sammleMeldungen } from "../src/abgabe/meldungen.ts";
import {
  type Abgabeeingabe, type Buchhaltung, SteuernFehler, bereiteOffenlegungVor, berechneAnlageKap, berechneAnlageN, berechneAnlageV, berechneAnlagenV, berechneAnteilstausch, berechneAuskunft, berechneEinkommensteuer, berechneEuer,
  berechneFeststellung, berechneGewerbesteuererklaerung, berechneGmbh, berechneHolding, berechneJahreserklaerung, berechneKrypto, berechneSchenkung, berechneVoranmeldung, berechneZusammenfassendeMeldung, leseAbschlussangaben,
  leseAnlageKap, leseAnlageN, leseBuchhaltung, leseEinkommensteuer, leseFeststellung, leseGewerbesteuerangaben, leseGrundlage, leseHolding, leseVermietung, leseVermietungen, pruefeAbgabe, umfang,
} from "../src/index.ts";

const beispiele = resolve(import.meta.dirname, "../../../beispiel");
const quelltext = resolve(import.meta.dirname, "../src");
const lies = (name: string): string => readFileSync(join(beispiele, name), "utf8");
const HEUTE = "2027-01-02";
type Datei = { name: string; text: string };
const abgabe = (dateien: Datei[], mehr: Partial<Abgabeeingabe> = {}) => pruefeAbgabe({ dateien, fragen: [], zeitraum: null, jahr: null, konto: null, heute: HEUTE, ...mehr });
const buchungen = (text: string): Buchhaltung => leseBuchhaltung(text).buchhaltung;

interface Fall { dateien: string[]; mehr?: Partial<Abgabeeingabe>; rechne: (texte: string[]) => unknown[] }
/** Je Aufruf von „abgabe“ dieselbe Rechnung noch einmal direkt. Eine neue Dateiart braucht hier einen Eintrag, sonst schlägt der Test unten an. */
const FAELLE: Fall[] = [
  { dateien: ["eu-kunden-2026.json"], mehr: { zeitraum: "2026-Q1" }, rechne: ([b]) => [leseBuchhaltung(b!), berechneVoranmeldung(buchungen(b!), "2026-Q1"), berechneZusammenfassendeMeldung(buchungen(b!), "2026-Q1")] },
  { dateien: ["eu-kunden-2026.json"], mehr: { zeitraum: "2026-02" }, rechne: ([b]) => [leseBuchhaltung(b!), berechneZusammenfassendeMeldung(buchungen(b!), "2026-02")] },
  { dateien: ["jahreserklaerung-2026.json"], rechne: ([b]) => [leseBuchhaltung(b!), berechneEuer(buchungen(b!)), berechneJahreserklaerung(buchungen(b!))] },
  { dateien: ["gmbh-2026.json", "gmbh-abschluss-2026.json"], rechne: ([b, a]) => [leseBuchhaltung(b!), berechneGmbh(buchungen(b!), leseAbschlussangaben(a!))] },
  { dateien: ["maklerin-2025.json", "gewerbesteuer-2025.json"], rechne: ([b, a]) => [leseBuchhaltung(b!), berechneGewerbesteuererklaerung(buchungen(b!), leseGewerbesteuerangaben(a!))] },
  { dateien: ["maklerin-einkommensteuer-2025.json", "maklerin-2025.json"], rechne: ([e, b]) => [leseBuchhaltung(b!), berechneEinkommensteuer(leseEinkommensteuer(e!), [b!], HEUTE)] },
  { dateien: ["gbr-feststellung-2025.json", "gbr-2025.json"], rechne: ([f, b]) => [leseBuchhaltung(b!), berechneFeststellung(leseFeststellung(f!), leseGrundlage(b!)!)] },
  { dateien: ["offenlegung-holding-2026.json", "holding-2026.json"], rechne: ([o, h]) => [bereiteOffenlegungVor(o!, [h!], HEUTE)] },
  { dateien: ["holding-2026.json"], rechne: ([h]) => [berechneHolding(leseHolding(h!))] },
  { dateien: ["vermietung-2025.json"], rechne: ([v]) => [berechneAnlageV(leseVermietung(v!))] },
  { dateien: ["vermietungen-2025.json"], rechne: ([v]) => [berechneAnlagenV(leseVermietungen(v!))] },
  { dateien: ["anlage-n-2026.json"], rechne: ([n]) => [berechneAnlageN(leseAnlageN(n!))] },
  { dateien: ["anlage-kap-2026.json"], rechne: ([k]) => [berechneAnlageKap(leseAnlageKap(k!))] },
  { dateien: ["krypto-2026.json"], mehr: { jahr: 2026 }, rechne: ([k]) => [berechneKrypto(k!, 2026, HEUTE)] },
  { dateien: ["anteilstausch-2026.json"], rechne: ([t]) => [berechneAnteilstausch(t!, HEUTE)] },
  { dateien: ["schenkung-2026.json"], rechne: ([s]) => [berechneSchenkung(s!, HEUTE)] },
  { dateien: ["schenkung-firmenanteil-2026.json"], rechne: ([s]) => [berechneSchenkung(s!, HEUTE)] },
  { dateien: ["auskunft-2027.json"], rechne: ([a]) => [berechneAuskunft(a!, HEUTE)] },
];

/** Felder mit Texten, die keine Meldung sind: Nummern, Namen, Rechenwege und Anleitungen. Ein neues Feld gehört hierher oder nach src/abgabe/meldungen.ts. */
const KEINE_MELDUNG = [
  "nichtUnterstuetzt", "nachrichtlich", "anlageverzeichnis", "aveuer", "gwgVerzeichnis", "rechenweg", "buchungen", "gruende", "anhang", "schritte", "vorschriften", "passend", "kennzahlen", "hebtSichAuf", "erklaerung", "abweichend", "anteile", "abgaenge", "gemischteGeraete", "beteiligungen",
  "kinder", "pflichtgruende", "eintragungen", "zellen", "auslandsrechnungen", "voranmeldungen", "ausstehendeEinlagen", "verteilung", "typischeFehler", "stichtage", "weg", "antragsteller", "immobilien", "termine", "folgen",
];

/** Unabhängig vom Sammler: jedes Feld mit einer Liste von Texten und jede „warnung“, mit dem Namen des Feldes darüber */
function textfelder(wert: unknown, name = "", gefunden: { feld: string; ueber: string; texte: string[] }[] = []): typeof gefunden {
  if (Array.isArray(wert)) for (const x of wert) textfelder(x, name, gefunden);
  else if (typeof wert === "object" && wert !== null) {
    for (const [feld, x] of Object.entries(wert)) {
      if (Array.isArray(x) && x.every((t) => typeof t === "string")) gefunden.push({ feld, ueber: name, texte: x });
      else if (/warnung/i.test(feld) && (x === null || typeof x === "string")) gefunden.push({ feld, ueber: name, texte: x === null ? [] : [x] });
      else textfelder(x, feld, gefunden);
    }
  }
  return gefunden;
}
const passt = (liste: readonly string[], f: { feld: string; ueber: string }): boolean => liste.includes(f.feld) || liste.includes(`${f.ueber}.${f.feld}`);

test("Jede geprüfte Dateiart zeigt alle Meldungen ihrer Rechnung, und Offenes hält auf", () => {
  const neu = new Set<string>();
  for (const { dateien, mehr, rechne } of FAELLE) {
    const texte = dateien.map(lies);
    const ergebnisse = rechne(texte);
    const a = abgabe(dateien.map((name, i) => ({ name, text: texte[i]! })), mehr);
    const offen = a.offen.map((p) => p.text);
    const felder = textfelder(ergebnisse);
    assert.ok(felder.some((f) => passt(HINWEISFELDER, f) && f.texte.length > 0), `${dateien.join()}: Das Beispiel hat keinen Hinweis, damit prüft dieser Test nichts.`);
    for (const f of felder) {
      const wo = `${dateien.join()}: Feld „${f.feld}“`;
      const [haelt, zeigt] = [passt(OFFENE_FELDER, f), passt(HINWEISFELDER, f)];
      if (!haelt && !zeigt && !KEINE_MELDUNG.includes(f.feld)) neu.add(f.feld);
      for (const t of f.texte) {
        if (haelt) assert.ok(offen.some((x) => x.endsWith(t)), `${wo} hält nicht auf: ${t}`);
        else if (zeigt) assert.ok([...offen, ...a.hinweise].some((x) => x.endsWith(t)), `${wo} ist verschluckt: ${t}`);
      }
    }
    assert.equal(a.bereit, offen.length === 0);
  }
  assert.deepEqual([...neu], [], "Diese Felder sind neu. Ordne sie ein: in src/abgabe/meldungen.ts oder unter KEINE_MELDUNG.");
});

test("Jede Dateiart im Quelltext ist geprüft oder klar als nicht geprüft genannt", () => {
  const dateien = readdirSync(quelltext, { recursive: true, encoding: "utf8" }).filter((n) => n.endsWith(".ts"));
  // Kontoauszug und Kontoangaben heißen nicht „steuern-…“. Sie kommen über --auszug und --kontoangaben dazu.
  const formate = new Set(dateien.flatMap((n) => [...readFileSync(join(quelltext, n), "utf8").matchAll(/FORMAT\w* = "(steuern-[a-z-]+\/\d+)"/g)].map((m) => m[1]!)));
  assert.ok(formate.size >= 30, String(formate.size));
  for (const f of formate) {
    assert.equal(Number(GEPRUEFTE_FORMATE.includes(f)) + Number(NICHT_GEPRUEFTE_FORMATE.includes(f)), 1, `${f} fehlt in src/abgabe/abgabe.ts oder steht doppelt da.`);
  }
  const mitFall = new Set(FAELLE.flatMap((f) => f.dateien).map((n) => JSON.parse(lies(n)).format));
  assert.deepEqual(GEPRUEFTE_FORMATE.filter((f) => !mitFall.has(f)), [], "Für diese Dateiart fehlt ein Eintrag in FAELLE.");
});

test("Der Sammler findet auch tiefe Meldungen und sagt, zu welcher Wohnung sie gehören", () => {
  const e = { offen: ["A"], hinweise: ["A", "B"], warnung: null, teile: [{ objekt: "Wohnung 1", hinweise: ["C"], vorjahr: { hinweise: ["D"] } }, { fehlt: ["E"] }], folgen: ["egal"], versaeumnis: { folgen: ["F"] }, offeneRechtsfragen: ["G"] };
  assert.deepEqual(sammleMeldungen([e, { warnungen: ["H"], warnung: "I" }]), { offen: ["A", "E", "H"], hinweise: ["B", "„Wohnung 1“: C", "„Wohnung 1“: D", "F", "Nicht amtlich geklärt: G", "I"] });
  // Zahlen, Ja/Nein und Text in einem gleichnamigen Feld stören nicht.
  assert.deepEqual(sammleMeldungen([{ offen: true, fehlt: 3, hinweise: [1] }]), { offen: [], hinweise: [] });
});

test("Anmeldung und Aufgabe: nicht geprüft, mit klarer Meldung und in der Liste der Grenzen", () => {
  for (const [name, muster] of [["anmeldung-2027.json", /Fragebogen zur steuerlichen Erfassung kann das Programm noch nicht vor der Abgabe prüfen/], ["aufgabe-2026.json", /Ende eines Betriebs kann das Programm noch nicht vor der Abgabe prüfen/]] as const) {
    assert.throws(() => abgabe([{ name, text: lies(name) }]), (e) => e instanceof SteuernFehler && muster.test(e.meldungen.join("\n")));
  }
  const grenzen = umfang().flatMap((b) => b.nichtUnterstuetzt).join("\n");
  assert.match(grenzen, /Fragebogen zur steuerlichen Erfassung und Mitteilungen zum Ende eines Betriebs/);
});

test("Krypto: Umbuchung eines Teils hält auf, bis der Mensch die Reihenfolge bestätigt", () => {
  const kauf = (am: string, kaufpreis: string) => ({ art: "kauf", am, wallet: "W", wert: "BTC", menge: "1", kaufpreis, gebuehr: "0,00" });
  const datei = (mehr: object, menge = "1"): Datei => ({ name: "krypto-2026.json", text: JSON.stringify({ ...JSON.parse(lies("krypto-2026.json")), bewegungen: [kauf("2025-06-10", "2000,00"), kauf("2026-01-10", "3000,00"), { art: "umbuchung", am: "2026-03-01", wallet: "W", wert: "BTC", menge, nach: "X", ...mehr }] }) });
  const nein = abgabe([datei({})], { jahr: 2026 });
  assert.equal(nein.bereit, false);
  assert.match(nein.offen.map((p) => p.text).join("\n"), /^Umbuchung vom 01\.03\.2026: Nur ein Teil von BTC.*„?"aeltesteBestaetigt": true/);
  const ja = abgabe([datei({ aeltesteBestaetigt: true })], { jahr: 2026 });
  assert.deepEqual([ja.bereit, ja.offen], [true, []]);
  assert.match(ja.hinweise.join("\n"), /Nur ein Teil von BTC.*Das hast du bestätigt/);
  assert.match(ja.hinweise.join("\n"), /Anlage SO 2026: Die Zeilen sind nicht am amtlichen Vordruck geprüft/);
  assert.equal(abgabe([datei({}, "2")], { jahr: 2026 }).bereit, true);
  assert.throws(() => abgabe([datei({ aeltesteBestaetigt: false })], { jahr: 2026 }), /nur mit true/);
});

test("Einkommensteuer: Aus dem Hebesatz geschätzte Gewerbesteuer hält auf, eigene und die der GbR", () => {
  const est = (name: string, anlagen: Datei[], aendere: (d: any) => void = () => {}) => {
    const d = JSON.parse(lies(name));
    aendere(d);
    return abgabe([{ name, text: JSON.stringify(d) }, ...anlagen], { konto: { art: "ohne", grund: "Konto von Hand verglichen" } });
  };
  const text = (name: string): Datei => ({ name, text: lies(name) });
  const maklerin = [text("maklerin-2025.json")];
  const eigene = est("maklerin-einkommensteuer-2025.json", maklerin);
  assert.deepEqual([eigene.bereit, eigene.offen.length], [false, 1]);
  assert.match(eigene.offen[0]!.text, /nur aus dem Hebesatz geschätzt.*"ausDatei": true/);
  const steuer = (gewerbesteuer: object) => (d: any) => { d.personen[0].gewerbesteuer = gewerbesteuer; };
  assert.equal(est("maklerin-einkommensteuer-2025.json", maklerin, steuer({ messbetrag: "1792,00", zuZahlen: "7347,20" })).bereit, true);
  assert.equal(est("maklerin-einkommensteuer-2025.json", [...maklerin, text("gewerbesteuer-2025.json")], steuer({ ausDatei: true })).bereit, true);

  const gbr = (gewerbesteuer: object): Datei[] => [{ name: "f.json", text: JSON.stringify({ ...JSON.parse(lies("gbr-feststellung-2025.json")), gewerbesteuer }) }, ...["gbr-2025.json", "vermietung-gemeinsam-2025.json", "vermietung-feststellung-2025.json"].map(text)];
  const geschaetzt = est("gbr-einkommensteuer-2025.json", gbr({ hebesatz: 410, hinzurechnungenOderKuerzungen: false }));
  assert.deepEqual([geschaetzt.bereit, geschaetzt.offen.length], [false, 1]);
  assert.match(geschaetzt.offen[0]!.text, /^Die Gewerbesteuer von „.+“ ist nur aus dem Hebesatz geschätzt/);
  // Von Hand: Gewinn und Vergütungen 72.000 (volle 100 €) − 24.500 = 47.500 × 3,5 % = 1.662 (ab), × 410 % = 6.814,20
  assert.equal(est("gbr-einkommensteuer-2025.json", gbr({ messbetrag: "1662,00", zuZahlen: "6814,20" })).bereit, true);
});

test("Feststellung: Der Rat bei geschätzter Gewerbesteuer heißt nicht nur warten", () => {
  const f = berechneFeststellung(leseFeststellung(lies("gbr-feststellung-2025.json")), leseGrundlage(lies("gbr-2025.json"))!);
  const rat = f.hinweise.find((h) => h.startsWith("Messbetrag und Gewerbesteuer sind geschätzt"));
  assert.match(rat ?? "", /Wartet nicht auf die Bescheide, wenn die Frist vorher abläuft: Tragt „messbetrag“ und „zuZahlen“ aus der Gewerbesteuererklärung der GbR ein/);
});

test("Anteilstausch und Auskunft: Versäumnis und Warnung stehen auch vor der Abgabe da", () => {
  const tausch = JSON.parse(lies("anteilstausch-2026.json"));
  const spaet = abgabe([{ name: "t.json", text: JSON.stringify(tausch) }], { heute: "2029-01-15" });
  const r = berechneAnteilstausch(JSON.stringify(tausch), "2029-01-15");
  assert.ok(r.versaeumnis);
  assert.match(spaet.hinweise.join("\n"), /ACHTUNG: Ein früherer Nachweis fehlt oder kam zu spät/);
  for (const t of [...r.versaeumnis.folgen, ...r.versaeumnis.nochMoeglich]) assert.ok(spaet.hinweise.includes(t), t);

  const d = JSON.parse(lies("auskunft-2027.json"));
  const knapp = { name: "a.json", text: JSON.stringify({ ...d, umsetzungAb: "2027-03-01" }) };
  assert.match(abgabe([knapp]).hinweise.join("\n"), /ACHTUNG: Die Zeit ist zu knapp/);
});
