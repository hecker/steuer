import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { GEPRUEFTE_FORMATE, NICHT_GEPRUEFTE_FORMATE } from "../src/abgabe/abgabe.ts";
import { HINWEISFELDER, OFFENE_FELDER, sammleMeldungen } from "../src/abgabe/meldungen.ts";
import {
  type Abgabeeingabe, type Buchhaltung, SteuernFehler, bereiteOffenlegungVor, berechneAnlageAv, berechneAnlageKap, berechneAnlageN, berechneAnlageR, berechneAnlageV, berechneAnlagenV, berechneAnteilstausch, berechneAuskunft, berechneEinkommensteuer, berechneEuer,
  berechneFeststellung, berechneGewerbesteuererklaerung, berechneGmbh, berechneHolding, berechneImmobilienverkauf, berechneJahreserklaerung, berechneKrypto, berechneSchenkung, berechneVoranmeldung, berechneZusammenfassendeMeldung, leseAbschlussangaben,
  leseAnlageAv, leseAnlageKap, leseAnlageN, leseAnlageR, leseBuchhaltung, leseEinkommensteuer, leseFeststellung, leseGewerbesteuerangaben, leseGrundlage, leseHolding, leseVermietung, leseVermietungen, pruefeAbgabe, umfang,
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
  { dateien: ["auto-2026.json"], mehr: { zeitraum: "2026-Q2" }, rechne: ([b]) => [leseBuchhaltung(b!), berechneVoranmeldung(buchungen(b!), "2026-Q2")] },
  { dateien: ["jahreserklaerung-2026.json"], rechne: ([b]) => [leseBuchhaltung(b!), berechneEuer(buchungen(b!)), berechneJahreserklaerung(buchungen(b!))] },
  { dateien: ["gmbh-2026.json", "gmbh-abschluss-2026.json"], rechne: ([b, a]) => [leseBuchhaltung(b!), berechneGmbh(buchungen(b!), leseAbschlussangaben(a!))] },
  { dateien: ["maklerin-2025.json", "gewerbesteuer-2025.json"], rechne: ([b, a]) => [leseBuchhaltung(b!), berechneGewerbesteuererklaerung(buchungen(b!), leseGewerbesteuerangaben(a!))] },
  { dateien: ["maklerin-einkommensteuer-2025.json", "maklerin-2025.json"], rechne: ([e, b]) => [leseBuchhaltung(b!), berechneEinkommensteuer(leseEinkommensteuer(e!), [b!], HEUTE)] },
  { dateien: ["denkmal-einkommensteuer-2025.json", "maklerin-2025.json"], rechne: ([e, b]) => [leseBuchhaltung(b!), berechneEinkommensteuer(leseEinkommensteuer(e!), [b!], HEUTE)] },
  { dateien: ["gbr-feststellung-2025.json", "gbr-2025.json"], rechne: ([f, b]) => [leseBuchhaltung(b!), berechneFeststellung(leseFeststellung(f!), leseGrundlage(b!)!)] },
  { dateien: ["offenlegung-holding-2026.json", "holding-2026.json"], rechne: ([o, h]) => [bereiteOffenlegungVor(o!, [h!], HEUTE)] },
  { dateien: ["holding-2026.json"], rechne: ([h]) => [berechneHolding(leseHolding(h!))] },
  { dateien: ["holding-gesellschafter-2026.json"], rechne: ([h]) => [berechneHolding(leseHolding(h!))] },
  { dateien: ["holding-depot-2026.json"], rechne: ([h]) => [berechneHolding(leseHolding(h!))] },
  { dateien: ["holding-gruendung-2026.json"], rechne: ([h]) => [berechneHolding(leseHolding(h!))] },
  { dateien: ["gmbh-gruendung-2026.json", "gmbh-gruendung-abschluss-2026.json"], rechne: ([b, a]) => [leseBuchhaltung(b!), berechneGmbh(buchungen(b!), leseAbschlussangaben(a!))] },
  { dateien: ["gbr-2025.json", "gbr-gewerbesteuer-2025.json", "gbr-feststellung-2025.json"], rechne: ([b, g, f]) => [leseBuchhaltung(b!), berechneGewerbesteuererklaerung(buchungen(b!), leseGewerbesteuerangaben(g!), leseFeststellung(f!))] },
  { dateien: ["ausland-einkommensteuer-2025.json", "maklerin-2025.json", "ausland-vermietungen-2025.json", "ausland-2025.json"], rechne: ([e, ...a]) => [leseBuchhaltung(a[0]!), berechneEinkommensteuer(leseEinkommensteuer(e!), a, HEUTE)] },
  { dateien: ["immobilienverkauf-2025.json"], rechne: ([v]) => [berechneImmobilienverkauf(v!, HEUTE)] },
  { dateien: ["vermietung-2025.json"], rechne: ([v]) => [berechneAnlageV(leseVermietung(v!))] },
  { dateien: ["vermietungen-2025.json"], rechne: ([v]) => [berechneAnlagenV(leseVermietungen(v!))] },
  { dateien: ["anlage-n-2026.json"], rechne: ([n]) => [berechneAnlageN(leseAnlageN(n!))] },
  { dateien: ["anlage-r-2025.json"], rechne: ([r]) => [berechneAnlageR(leseAnlageR(r!))] },
  { dateien: ["anlage-av-2025.json"], rechne: ([a]) => [berechneAnlageAv(leseAnlageAv(a!))] },
  { dateien: ["anlage-kap-2026.json"], rechne: ([k]) => [berechneAnlageKap(leseAnlageKap(k!))] },
  { dateien: ["anlage-kap-inv-2025.json"], rechne: ([k]) => [berechneAnlageKap(leseAnlageKap(k!))] },
  { dateien: ["krypto-2026.json"], mehr: { jahr: 2026 }, rechne: ([k]) => [berechneKrypto(k!, 2026, HEUTE)] },
  { dateien: ["anteilstausch-2026.json"], rechne: ([t]) => [berechneAnteilstausch(t!, HEUTE)] },
  { dateien: ["schenkung-2026.json"], rechne: ([s]) => [berechneSchenkung(s!, HEUTE)] },
  { dateien: ["schenkung-firmenanteil-2026.json"], rechne: ([s]) => [berechneSchenkung(s!, HEUTE)] },
  ...["schenkung-nachsteuer-2025.json", "schenkung-immobilie-2027.json", "erbfall-ehepartner-2025.json", "erbfall-ausland-2026.json", "erbfall-erklaerung-2026.json", "erbfall-firmenanteil-2025.json"]
    .map((name): Fall => ({ dateien: [name], rechne: ([s]) => [berechneSchenkung(s!, HEUTE)] })),
  { dateien: ["auskunft-2027.json"], rechne: ([a]) => [berechneAuskunft(a!, HEUTE)] },
];

/** Felder mit Texten, die keine Meldung sind: Nummern, Namen, Rechenwege und Anleitungen. Ein neues Feld gehört hierher oder nach src/abgabe/meldungen.ts. */
const KEINE_MELDUNG = [
  "nichtUnterstuetzt", "nachrichtlich", "altersentlastung", "anlageverzeichnis", "aveuer", "gwgVerzeichnis", "rechenweg", "buchungen", "gruende", "anhang", "schritte", "vorschriften", "passend", "kennzahlen", "hebtSichAuf", "erklaerung", "abweichend", "anteile", "abgaenge", "gemischteGeraete", "fahrzeuge", "beteiligungen",
  "kinder", "kinderzulagen", "pflichtgruende", "eintragungen", "zellen", "auslandsrechnungen", "voranmeldungen", "ausstehendeEinlagen", "verteilung", "typischeFehler", "stichtage", "weg", "antragsteller", "immobilien", "termine", "folgen",
  "verkaeufe", "fehlendeVorabjahre", "ausschuettungen", "ausland", "anrechnungen", "anrechnung", "annahmen", "rechnungen", "zukaeufe", "bewegungen", "abgegrenzt", "darlehen", "quellen", "arten", "einzeln", "anlagen", "auswahl",
  // Namen der Formulare, z. B. „Anlage V-Sonstige“
  "vermietungFormulare",
  // Teile davon stehen schon unter „offen“ und „hinweise“.
  "nichtZugeordnet", "gewinnhinweise",
  // Eine Liste von Maßnahmen, ohne Denkmal leer. Ihre Hinweise stehen unter „hinweise“.
  "denkmal",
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

test("Krypto: Umbuchung eines Teils hält auf, wenn mehrere Käufe da lagen, eine Bestätigung gilt für die ganze Datei", () => {
  const kauf = (am: string, kaufpreis: string, wallet = "W") => ({ art: "kauf", am, wallet, wert: "BTC", menge: "1", kaufpreis, gebuehr: "0,00" });
  const um = (menge: string, am = "2026-03-01", wallet = "W", nach = "X") => ({ art: "umbuchung", am, wallet, wert: "BTC", menge, nach });
  const pruefe = (bewegungen: object[], mehr: object = {}) => abgabe([{ name: "krypto-2026.json", text: JSON.stringify({ ...JSON.parse(lies("krypto-2026.json")), bewegungen, ...mehr }) }], { jahr: 2026 });
  const zwei = [kauf("2025-06-10", "2000,00"), kauf("2026-01-10", "3000,00")];

  const nein = pruefe([...zwei, um("0,5"), um("0,2", "2026-03-02")]);
  assert.deepEqual([nein.bereit, nein.offen.length], [false, 1]);
  assert.match(nein.offen[0]!.text, /01\.03\.2026, 0,5 BTC von „W“ nach „X“; 02\.03\.2026, 0,2 BTC.*in der alten bleibt das später Gekaufte.*einmal "aeltesteBestaetigt": true/);
  const ja = pruefe([...zwei, um("0,5"), um("0,2", "2026-03-02")], { aeltesteBestaetigt: true });
  assert.deepEqual([ja.bereit, ja.offen], [true, []]);
  assert.match(ja.hinweise.join("\n"), /Nur ein Teil ging in eine andere Wallet.*Das hast du bestätigt/);
  assert.match(ja.hinweise.join("\n"), /Anlage SO 2026: Die Zeilen sind nicht am amtlichen Vordruck geprüft/);

  // Nur ein Kauf, auch wenn er schon geteilt hin und her ging, oder alles umgebucht: nichts zu fragen.
  const einer = [kauf("2025-06-10", "2000,00"), um("0,5")];
  for (const b of [einer, [...einer, um("0,2", "2026-03-02", "X", "W"), um("0,3", "2026-03-03")], [...zwei, um("2")]]) {
    const a = pruefe(b);
    assert.deepEqual([a.bereit, a.hinweise.some((h) => h.includes("Nur ein Teil"))], [true, false]);
  }
  // Zwei Käufe am selben Tag haben verschiedene Preise, deshalb zählt auch das.
  assert.equal(pruefe([kauf("2025-06-10", "2000,00"), kauf("2025-06-10", "2500,00"), um("0,5")]).bereit, false);
  assert.throws(() => pruefe(zwei, { aeltesteBestaetigt: false }), /nur mit true/);
  assert.throws(() => pruefe([...zwei, { ...um("0,5"), aeltesteBestaetigt: true }]), /aeltesteBestaetigt/);
});

const OHNE: Partial<Abgabeeingabe> = { konto: { art: "ohne", grund: "Konto von Hand verglichen" } };
const geaendert = (name: string, aendere: (d: any) => void): Datei => {
  const d = JSON.parse(lies(name));
  aendere(d);
  return { name, text: JSON.stringify(d) };
};

test("Holding: Eine ungeklärte Auslandsrechnung hält Abschluss und Offenlegung auf", () => {
  const mit = (leistung: string): Datei => geaendert("holding-2026.json", (d) => {
    d.umsatzsteuer.auslandsrechnungen = true;
    for (const v of d.vorgaenge) if (v.art === "kosten") v.anbieter = "inland";
    Object.assign(d.vorgaenge.find((v: any) => v.text === "Rechtsberatung"), { anbieter: "eu", ausland: { leistung, leistungsdatum: "2026-04-20", steuersatz: 19, rechnungssteuer: "keine" } });
  });
  // Von Hand: 1.190 € × 19 % = 226,10 €
  const muster = /^Vorläufiges Ergebnis: .*bis zu 226,10 € dazukommen.*„Rechtsberatung“ \(22\.04\.2026\): Es ist nicht geklärt/;
  const offen = abgabe([mit("unklar")], OHNE);
  assert.deepEqual([offen.bereit, offen.offen.length], [false, 1]);
  assert.match(offen.offen[0]!.text, muster);
  assert.ok(!offen.hinweise.some((h) => h.startsWith("Vorläufiges Ergebnis")), "steht doppelt da");
  const register = abgabe([{ name: "o.json", text: lies("offenlegung-holding-2026.json") }, mit("unklar")], OHNE);
  assert.ok(register.offen.some((p) => muster.test(p.text)));
  // Ohne USt-IdNr. ist Beratung aus der EU im Land des Anbieters zu versteuern (§ 3a Abs. 1 UStG).
  assert.deepEqual(abgabe([mit("andere")], OHNE).offen, []);
});

test("Kleinunternehmer: Die Frage zur Berichtigung der Vorsteuer hält auf, eine Angabe klärt sie", () => {
  const pruefe = (firma: object, trifftZu: object) => abgabe([geaendert("kleinunternehmer-2026.json", (d) => {
    Object.assign(d.firma, firma);
    // Von Hand: 150 € × 19 % = 28,50 €
    d.umsatzsteuerjahr = { voranmeldungen: { "2026-Q1": "28,50" }, trifftZu: { wechsel: false, geschaeftsveraeusserung: false, steuerausweis: false, sonderregelungen: false, ...trifftZu } };
  })], OHNE);
  const offen = pruefe({}, {});
  assert.deepEqual([offen.bereit, offen.offen.length], [false, 1]);
  assert.match(offen.offen[0]!.text, /^Bitte prüfen: .*Bei Ja gilt dieses Ergebnis nicht/);
  assert.deepEqual(pruefe({}, { vorsteuerberichtigung: false }).offen, []);
  assert.deepEqual(pruefe({ umsatzsteuerSeit: "immer" }, {}).offen, []);
});

test("Buchungsdatei für das Jahr: ohne EÜR kein Ja, ohne Jahreserklärung nur ein Hinweis", () => {
  const ganz = abgabe([{ name: "atelier-2025.json", text: lies("atelier-2025.json") }], OHNE);
  assert.ok(ganz.hinweise.some((h) => /^Die Umsatzsteuer-Jahreserklärung lässt sich .* Ein Ja gilt dafür nicht\. Grund: /.test(h)));
  assert.ok(!ganz.offen.some((p) => /lässt sich/.test(p.text)));
  // Ein Notebook für 900 € netto liegt über der Grenze von 800 € (§ 6 Abs. 2 EStG), die EÜR bricht ab.
  const zuTeuer = (d: any): void => { Object.assign(d.buchungen.find((b: any) => b.id === "g02"), { netto: "900,00", steuer: "171,00" }); };
  const beide = abgabe([geaendert("atelier-2025.json", zuTeuer)], OHNE).offen.map((p) => p.text).join("\n");
  assert.match(beide, /^Die EÜR lässt sich mit dieser Datei noch nicht rechnen\. Grund: .*800/m);
  assert.match(beide, /^Die Umsatzsteuer-Jahreserklärung lässt sich mit dieser Datei noch nicht rechnen\. Grund: /m);
  // Eine GmbH hat keine EÜR. Ohne Abschlussdatei und ohne Jahreserklärung ist gar nichts gerechnet.
  const gmbh = abgabe([geaendert("gmbh-2026.json", (d) => { delete d.umsatzsteuerjahr; })], OHNE);
  assert.equal(gmbh.bereit, false);
  assert.ok(gmbh.offen.some((p) => p.text.startsWith("Die Umsatzsteuer-Jahreserklärung lässt sich")));
});

test("Zusammenfassende Meldung: falsches Vorjahr und falsche USt-IdNr. halten auf, eine Berichtigung klärt es", () => {
  const pruefe = (aendere: (d: any) => void) => abgabe([geaendert("eu-kunden-2026.json", aendere)], { ...OHNE, zeitraum: "2026-Q1" });
  const alt = (betrag: string) => (d: any): void => {
    d.zusammenfassendeMeldung.warenVorjahr["2025-Q4"] = betrag;
    d.buchungen.push({ id: "alt", art: "einnahme", text: "Vasen", steuerfall: "eu-lieferung", ustIdKunde: "ATU12345678", netto: "30000,00", rechnungsdatum: "2025-12-10", leistungsdatum: "2025-12-10", zahlungsdatum: "2026-01-10" });
  };
  assert.deepEqual(pruefe(() => {}).offen, []);
  assert.match(pruefe(alt("20000,00")).offen.map((p) => p.text).join("\n"), /^Bitte klären: „warenVorjahr“ nennt für 2025-Q4 20\.000,00 €.*Berichtige den Betrag/);
  assert.deepEqual(pruefe(alt("30000,00")).offen, []);
  const kennung = pruefe((d) => { for (const b of d.buchungen) if (b.ustIdKunde?.startsWith("FR")) b.ustIdKunde = "FR12"; });
  assert.match(kennung.offen.map((p) => p.text).join("\n"), /^Der Aufbau passt nicht[^:]*: FR12\./);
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
  assert.ok(!eigene.hinweise.some((h) => h.startsWith("Die Gewerbesteuer ist nur geschätzt")), "steht doppelt da");
  const steuer = (gewerbesteuer: object) => (d: any) => { d.personen[0].gewerbesteuer = gewerbesteuer; };
  assert.equal(est("maklerin-einkommensteuer-2025.json", maklerin, steuer({ messbetrag: "1792,00", zuZahlen: "7347,20" })).bereit, true);
  const ausDatei = est("maklerin-einkommensteuer-2025.json", [...maklerin, text("gewerbesteuer-2025.json")], steuer({ ausDatei: true }));
  assert.ok(ausDatei.bereit && ausDatei.hinweise.some((h) => h.startsWith("Die Gewerbesteuer ist nur geschätzt oder selbst gerechnet")));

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

test("Immobilienverkauf: Eine offene Rechtsfrage ist ein Hinweis, ein nur geplanter Verkauf hält auf", () => {
  const verkauf = (aendere: (d: any) => void = () => {}) => abgabe([geaendert("immobilienverkauf-2025.json", aendere)]);
  assert.deepEqual(verkauf().offen, []);
  const geplant = verkauf((d) => {
    d.jahr = 2027;
    for (const o of d.objekte) if (o.verkauf) Object.assign(o.verkauf, { vertragAm: "2027-05-20", uebergangAm: "2027-07-01", gezahltAm: "2027-06-28" });
  });
  assert.ok(geplant.offen.some((p) => /geplant/.test(p.text)), JSON.stringify(geplant.offen));
  // Die Zeilen der Anlage SO für 2027 gibt es noch nicht. Daran kann der Mensch nichts ändern.
  assert.ok(geplant.hinweise.some((h) => /nicht am amtlichen Vordruck/.test(h)));
  assert.ok(!geplant.offen.some((p) => /nicht am amtlichen Vordruck/.test(p.text)));
});

test("Schenkung: Eine nur geplante Schenkung hält auf, eine geschehene nicht", () => {
  const am = (tag: string) => abgabe([geaendert("schenkung-2026.json", (d) => { d.am = tag; })], { heute: "2027-01-01" }).offen.map((p) => p.text).filter((t) => /geplant/.test(t));
  assert.deepEqual(am("2027-01-02"), ["Die Schenkung ist erst geplant, für den 02.01.2027."]);
  assert.deepEqual(am("2027-01-01"), []);
  assert.deepEqual(am("2026-11-20"), []);
});

test("Offene Fragen zur Geldanlage halten eine Holding nur auf, wenn sie ein Depot hat", () => {
  const fragen = [{ name: "offene-punkte-geldanlage.md", text: "- [ ] Welcher Kurs galt am 31.12.?" }];
  const offen = (name: string) => abgabe([{ name, text: lies(name) }], { fragen }).offen.filter((p) => p.art === "frage").length;
  assert.deepEqual([offen("holding-depot-2026.json"), offen("holding-2026.json")], [1, 0]);
});
