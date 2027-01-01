import assert from "node:assert/strict";
import { test } from "node:test";
import { type Rechenergebnis, erstelleFragebogen, leseEignung, pruefeEignung, umfang } from "@steuern/rechenkern";
import { keinWerktag } from "../src/gemeinsam/datum.ts";
import { ladeWissen } from "../src/gemeinsam/wissen.ts";
import { erklaerungsfrist } from "../src/eignung/eignung.ts";
import { standVon } from "../src/eignung/fragebogen.ts";
import { bricht } from "./hilfe.ts";

const HEUTE = "2027-01-04";
const fragen = (thema: string) => erstelleFragebogen([thema]).themen[0]!;
const nr = (thema: string, text: RegExp): number => fragen(thema).fragen.find((f) => text.test(f.text))!.nr;
const thema = (id: string, jahr = 2025, mehr: object = {}) => ({ thema: id, jahr, stand: fragen(id).stand, trifftZu: [] as number[], unsicher: [] as number[], ...mehr });
const datei = (themen: object[], mehr: object = {}): string => JSON.stringify({
  format: "steuern-eignung/1",
  ohneBefehl: { stand: erstelleFragebogen([]).ohneBefehl.stand, trifftZu: [], unsicher: [] },
  anderes: [],
  frist: { finanzamtNenntTag: false, landUndForst: false, taetigkeitBeendet: false },
  themen, ...mehr,
});
const nieRechnen = (): Rechenergebnis => assert.fail("Hier darf nicht gerechnet werden");
const pruefe = (themen: object[], mehr: object = {}, rechne: Parameters<typeof pruefeEignung>[2] = nieRechnen) => pruefeEignung(leseEignung(datei(themen, mehr)), HEUTE, rechne);
const stufen = (...a: Parameters<typeof pruefe>) => pruefe(...a).themen.map((t) => t.stufe);

test("Jeder Fall aus „umfang“ ist eine Frage, und jeder führt allein zu „lass es prüfen“", () => {
  for (const u of umfang().filter((x) => x.id !== "eignung")) {
    const jahr = u.jahre[0]!;
    const { fragen: liste } = fragen(u.id);
    assert.deepEqual(liste.map((f) => f.text), [...u.ausschluesse, ...u.nichtUnterstuetzt]);
    assert.deepEqual(liste.map((f) => f.nr), liste.map((_, i) => i + 1));
    for (const f of liste) {
      for (const feld of ["trifftZu", "unsicher"]) {
        const [t] = pruefe([thema(u.id, jahr, { [feld]: [f.nr], rechnung: { datei: "x.json" } })]).themen;
        assert.equal(t!.stufe, "pruefen", `${u.id} ${f.nr}`);
        assert.ok([...t!.gruende, ...t!.unklar].some((g) => g.endsWith(f.text)), `${u.id} ${f.nr}`);
      }
    }
  }
});

test("Ohne Sonderfall: „geht hier“ nur, wo weder Steuerbetrag noch Erklärung herauskommt", () => {
  const geht = umfang().filter((u) => u.id !== "eignung" && stufen([thema(u.id, u.jahre[0])])[0] === "geht").map((u) => u.id);
  assert.deepEqual(geht, ["fristen", "rechnung", "konto"]);
  assert.match(pruefe([thema("euer")]).themen[0]!.gruende.join(), /Noch keine Steuerberatung/);
});

test("Ein Jahr, das der Befehl nicht rechnet, geht nicht", () => {
  // Umsatzsteuer-Jahreserklärung gibt es ab 2026, EÜR bis 2026
  const e = pruefe([thema("ust-jahr", 2025), thema("euer", 2027), thema("euer", 2024)]);
  assert.deepEqual(e.themen.map((t) => t.stufe), ["pruefen", "pruefen", "pruefen"]);
  assert.match(e.themen[0]!.gruende[0]!, /Das Jahr 2025 rechnet das Programm hier nicht, nur 2026, 2027/);
  assert.equal(e.themen[2]!.frist, null);
  assert.match(e.themen[2]!.ohneFristWeil!, /2024/);
});

test("Was nicht geht, zieht alles mit, was darauf aufbaut, aber nur im selben Jahr", () => {
  const auto = thema("euer", 2025, { trifftZu: [nr("euer", /Betriebliche Fahrzeuge/)] });
  // EÜR → Gewerbesteuer → Einkommensteuer
  const e = pruefe([thema("est"), thema("gewerbesteuer"), auto, thema("anlage-n"), thema("est", 2026)]);
  assert.deepEqual(e.themen.map((t) => t.stufe), ["pruefen", "pruefen", "pruefen", "vorsicht", "vorsicht"]);
  assert.match(e.themen[1]!.gruende[0]!, /braucht Zahlen aus „EÜR/);
  assert.equal(e.themen[4]!.auchKlaeren.length, 6);
  assert.deepEqual(pruefe([thema("gewerbesteuer"), thema("euer")]).themen[0]!.auchKlaeren, []);
  for (const u of umfang()) for (const b of u.bautAuf) assert.ok(umfang().some((x) => x.id === b), `${u.id}: ${b}`);
});

test("Abgabetage von Hand gerechnet, mit Wochenende", () => {
  // § 149 Abs. 2: sieben Monate nach Jahresende. Abs. 3: letzter Tag im Februar des zweiten Jahres. § 108 Abs. 3: nächster Werktag.
  const tage = (jahr: number) => {
    const { ohneBeratung: o, mitBeratung: m } = erklaerungsfrist(jahr, HEUTE);
    return [o.bis, o.verschobenWegen, o.vorbei, m.bis, m.verschobenWegen, m.vorbei];
  };
  assert.deepEqual(tage(2025), ["2026-07-31", null, true, "2027-03-01", "Sonntag", false]); // Fr 31.07.2026, So 28.02.2027
  assert.deepEqual(tage(2026), ["2027-08-02", "Samstag", false, "2028-02-29", null, false]); // Sa 31.07.2027, Schaltjahr, Di 29.02.2028
  assert.deepEqual(tage(2027), ["2028-07-31", null, false, "2029-02-28", null, false]); // Mo 31.07.2028, Mi 28.02.2029
  // Am letzten Tag ist die Frist noch nicht vorbei, am Tag danach schon.
  assert.deepEqual(["2027-02-28", "2027-03-01", "2027-03-02"].map((h) => erklaerungsfrist(2025, h).mitBeratung.vorbei), [false, false, true]);
  assert.equal(keinWerktag("2027-02-28"), "Sonntag");
});

test("Die längere Frist gilt nur für Jahreserklärungen und nicht in Sonderfällen", () => {
  const ids = umfang().filter((u) => u.id !== "eignung" && pruefe([thema(u.id, u.jahre[0])]).themen[0]!.frist !== null).map((u) => u.id);
  assert.deepEqual(ids, ["ust-jahr", "euer", "est", "gewerbesteuer", "holding", "gmbh", "anlage-v", "krypto", "anlage-n", "anlage-kap"]);

  const frist = { finanzamtNenntTag: false, landUndForst: false, taetigkeitBeendet: false };
  const beide = [thema("ust-jahr", 2026), thema("est", 2026)];
  const hat = (mehr: object) => pruefe(beide, { frist: { ...frist, ...mehr } }).themen.map((t) => t.frist !== null);
  assert.deepEqual(hat({}), [true, true]);
  assert.deepEqual(hat({ finanzamtNenntTag: true }), [false, false]);
  assert.deepEqual(hat({ landUndForst: true }), [false, false]);
  // § 149 Abs. 5 AO nimmt nur die Umsatzsteuererklärung aus.
  assert.deepEqual(hat({ taetigkeitBeendet: true }), [false, true]);

  assert.match(pruefe([thema("est")]).hinweise.join("\n"), /bloße Prüfung reicht, ist nicht belegt[\s\S]*schon vorbei/);
  assert.doesNotMatch(pruefe([thema("est", 2026)]).hinweise.join("\n"), /schon vorbei/);
  for (const offen of ["fristBeiNurPruefung", "fristNachEigenerFrist"]) for (const jahr of [2025, 2026, 2027]) bricht(() => ladeWissen("fristen", jahr).wert(offen), /nicht belegt/);
});

test("Gerechnet wird nur ohne Hindernis. Ein Abbruch ändert die Stufe, auch darüber", () => {
  const mit = (id: string) => thema(id, 2025, { rechnung: { datei: `${id}.json` } });
  const ok = pruefe([mit("euer"), mit("est")], {}, (id, jahr, a) => ({ text: `${id} ${a.datei}`, jahr }));
  assert.deepEqual(ok.themen.map((t) => t.rechenweg), ["euer euer.json", "est est.json"]);

  // Die Einkommensteuer ist schon gerechnet, wenn die EÜR abbricht. Ihr Ergebnis darf trotzdem nicht erscheinen.
  const e = pruefe([mit("est"), mit("euer")], {}, (id, jahr) => (id === "euer" ? { abbruch: ["Fahrzeug geht nicht."] } : { text: "falsch", jahr }));
  assert.deepEqual(e.themen.map((t) => [t.stufe, t.rechenweg]), [["pruefen", null], ["pruefen", null]]);
  assert.match(e.themen[1]!.gruende[0]!, /abgebrochen: Fahrzeug geht nicht\./);

  const gewarnt = pruefe([thema("auskunft", 2026, { rechnung: { datei: "a.json" } })], {}, (_, jahr) => ({ text: "Gebühr", jahr, warnung: "Zu spät." })).themen[0]!;
  assert.deepEqual([gewarnt.stufe, gewarnt.gruende, gewarnt.rechenweg], ["pruefen", ["Das Programm warnt: Zu spät."], null]);

  bricht(() => pruefe([mit("euer")], {}, () => ({ text: "", jahr: 2026 })), /gehört zu 2026, unter „jahr“ steht 2025/);
});

test("Was es hier gar nicht gibt, steht als „nicht hier“ da", () => {
  const { stand } = erstelleFragebogen([]).ohneBefehl;
  const e = pruefe([], { anderes: ["Grunderwerbsteuer"], ohneBefehl: { stand, trifftZu: [3], unsicher: [1] } });
  assert.deepEqual([e.nichtHier.length, e.nichtHier[0], e.nichtHier[2]], [3, "Personengesellschaften, z. B. GbR", "Grunderwerbsteuer"]);
  assert.match(e.nichtHier[1]!, /^Unsicher/);
});

test("Nicht gefragt ist nicht nein: Vorlage, Lücken und alte Antworten brechen ab", () => {
  const { vorlage } = erstelleFragebogen(["euer"]);
  bricht(() => leseEignung(JSON.stringify(vorlage)), /„jahr“[\s\S]*„trifftZu“ ist nicht beantwortet|„trifftZu“ ist nicht beantwortet/);
  const falsch = (themen: object[], muster: RegExp, mehr: object = {}) => bricht(() => leseEignung(datei(themen, mehr)), muster);
  falsch([thema("euer", 2025, { stand: "00000000" })], /Die Fragen haben sich geändert/);
  falsch([thema("euer", 2025, { trifftZu: [0] })], /Nummern von 1 bis/);
  falsch([thema("euer", 2025, { trifftZu: [fragen("euer").fragen.length + 1] })], /Nummern von 1 bis/);
  falsch([thema("euer", 2025, { trifftZu: [1], unsicher: [1] })], /in „trifftZu“ und in „unsicher“/);
  falsch([thema("euer"), thema("euer")], /doppelt/);
  falsch([{ ...thema("euer"), thema: "eignung" }], /„thema“/);
  falsch([thema("euer", 2025, { extra: 1 })], /extra/);
  falsch([], /nennt kein Thema/);
  falsch([thema("euer")], /landUndForst/, { frist: { finanzamtNenntTag: false, taetigkeitBeendet: false } });
  bricht(() => erstelleFragebogen(["lohn"]), /„lohn“ gibt es nicht/);
  assert.equal(pruefe([thema("anlage-v", 2025, { name: "Wohnung A" }), thema("anlage-v", 2025, { name: "Wohnung B" })]).themen.length, 2);
});

test("Der Stand ändert sich mit jedem neuen, geänderten oder verschobenen Fall", () => {
  // FNV-1a mit 32 Bit, bekannte Prüfwerte: "" = 811c9dc5, "a" = e40c292c
  assert.deepEqual([standVon([]), standVon(["a"])], ["811c9dc5", "e40c292c"]);
  assert.equal(new Set([["a", "b"], ["b", "a"], ["a", "b", "c"], ["a", "B"]].map(standVon)).size, 4);
});

test("Text aus der Datei kann im Dokument keinen Abschnitt anfangen", () => {
  const e = pruefe([thema("euer", 2025, { name: "A\n# B", fragen: ["Eins\n## Zwei"], belege: [{ was: "C\n\n- D", vorhanden: false }] })]);
  assert.doesNotMatch([e.themen[0]!.titel, ...e.themen[0]!.fragen, e.themen[0]!.belege[0]!.was].join(""), /\n/);
});
