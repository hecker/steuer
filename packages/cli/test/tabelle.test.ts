/** `--tabelle`: In der Datei stehen dieselben Zahlen wie in der Ausgabe. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { NUR_ORDNER, leseZip } from "@steuern/umgebung";
import { type Element, kinder, leseXml } from "../src/konto/xml.ts";

const wurzel = resolve(import.meta.dirname, "../../..");
const b = (name: string): string => join(wurzel, "beispiel", name);
const neu = (): string => mkdtempSync(join(tmpdir(), "steuern-tabelle-"));
const cli = (args: readonly string[], env: Record<string, string> = {}) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel, env: { ...process.env, ...env }, maxBuffer: 1e9 });
const ok = (args: readonly string[]): string => {
  const { status, stdout, stderr } = cli(args);
  assert.equal(status, 0, stderr);
  return stdout;
};

type Blatt = { name: string; zeilen: string[][] };
function liesXlsx(pfad: string): Blatt[] {
  const z = leseZip(readFileSync(pfad), 1e9);
  const xml = (n: string): Element => leseXml(z.lies(n)?.toString() ?? "");
  return kinder(kinder(xml("xl/workbook.xml"), "sheets")[0], "sheet").map((s, i) => ({
    name: s.attribute["name"] ?? "",
    zeilen: kinder(kinder(xml(`xl/worksheets/sheet${i + 1}.xml`), "sheetData")[0], "row").map((r) => {
      // Leere Zellen fehlen in der Datei. Der Ort der Zelle sagt, in welche Spalte sie gehört.
      const zeile: string[] = [];
      for (const c of kinder(r, "c")) zeile[(c.attribute["r"] ?? "A").charCodeAt(0) - 65] = (c.kinder[0]?.name === "is" ? c.kinder[0].kinder[0]?.text : c.kinder[0]?.text) ?? "";
      return Array.from(zeile, (z) => z ?? "");
    }),
  }));
}
const cent = (t: string | undefined): number => Math.round(Number(t) * 100);
const blatt = (m: readonly Blatt[], name: string): string[][] => m.find((x) => x.name === name)?.zeilen ?? assert.fail(`Blatt „${name}“ fehlt: ${m.map((x) => x.name).join(", ")}`);

test("euer: jede Zeile aus dem Ergebnis, als Excel und als CSV", () => {
  const o = neu();
  const args = ["euer", b("atelier-2025.json")];
  const e = JSON.parse(ok([...args, "--json"]));
  ok([...args, "--tabelle", join(o, "euer.xlsx")]);
  ok([...args, "--tabelle", join(o, "euer.csv")]);
  const x = blatt(liesXlsx(join(o, "euer.xlsx")), "EÜR").slice(4);
  const soll = [...e.einnahmen, e.summeEinnahmen, ...e.ausgaben, e.summeAusgaben, ...e.ergebnis, ...e.nachrichtlich, ...e.aveuer].map((p: any) => [String(p.zeile), p.kennzahl, p.betragCent]);
  assert.deepEqual(x.map((z) => [z[1], z[2], cent(z[4])]), soll);
  const csv = readFileSync(join(o, "euer-euer.csv"), "utf8").split("\r\n").slice(5, -1);
  assert.deepEqual(csv.map((z) => Number(z.split(";").at(-1)?.replace(",", ""))), soll.map((z) => z[2]));
});

test("euer: Der Rechenweg zum Arbeitszimmer steht auf einem eigenen Blatt", () => {
  const o = neu();
  const args = ["euer", b("arbeitszimmer-2026.json")];
  const e = JSON.parse(ok([...args, "--json"]));
  ok([...args, "--tabelle", join(o, "e.xlsx")]);
  assert.ok(e.arbeitszimmer.rechenweg.length > 1);
  assert.deepEqual(blatt(liesXlsx(join(o, "e.xlsx")), "Arbeitszimmer").slice(4).map((z) => z[0]), ["Rechenweg", ...e.arbeitszimmer.rechenweg].slice(1));
});

test("ustva: Kennzahlen gleich, laufender Zeitraum und Schätzung stehen als vorläufig in der Datei", () => {
  const o = neu();
  const args = ["ustva", b("atelier-2026.json"), "--zeitraum", "2026-Q1"];
  const v = JSON.parse(ok([...args, "--json"]));
  ok([...args, "--tabelle", join(o, "u.xlsx")]);
  const x = blatt(liesXlsx(join(o, "u.xlsx")), "Voranmeldung");
  assert.deepEqual(x.slice(4, 4 + v.positionen.length).map((z) => [z[0], cent(z[3])]), v.positionen.map((p: any) => [p.kennzahl, p.betragCent]));
  const d = JSON.parse(readFileSync(b("atelier-2026.json"), "utf8"));
  d.buchungen.find((y: any) => typeof y.netto === "string").schaetzungen = [{ felder: ["netto"], grund: "Beleg fehlt", grundlage: "Vorjahr", ersetztDurch: "Rechnung" }];
  writeFileSync(join(o, "d.json"), JSON.stringify(d));
  const text = ok(["euer", join(o, "d.json"), "--tabelle", join(o, "s.csv")]);
  assert.match(text, /VORLÄUFIG, NICHT ABGEBEN/);
  const dateien = readdirSync(o).filter((n) => n.startsWith("s-"));
  assert.ok(dateien.length >= 2);
  for (const n of dateien) assert.match(readFileSync(join(o, n), "utf8"), /^.*\r\n"VORLÄUFIG, NICHT ABGEBEN: [^"]*1 Angabe ist geschätzt/);
});

test("gmbh und holding: Bilanz geht auf beiden Seiten auf, mit den Summen aus dem Ergebnis", () => {
  const o = neu();
  for (const [name, args] of [["g", ["gmbh", b("gmbh-2026.json"), "--angaben", b("gmbh-abschluss-2026.json")]], ["h", ["holding", b("holding-2026.json")]]] as const) {
    const a = JSON.parse(ok([...args, "--json"]));
    ok([...args, "--tabelle", join(o, `${name}.xlsx`)]);
    const m = liesXlsx(join(o, `${name}.xlsx`));
    const bilanz = blatt(m, "Bilanz").slice(4);
    assert.deepEqual(bilanz.filter((z) => z.includes("Summe")).map((z) => cent(z.at(-1))), [a.bilanz.summeCent, a.bilanz.summeCent]);
    for (const seite of ["Vermögen", "Kapital und Schulden"]) assert.equal(bilanz.filter((z) => z[0] === seite && !z.includes("Summe")).reduce((s, z) => s + cent(z.at(-1)), 0), a.bilanz.summeCent);
    assert.ok(blatt(m, "Gewinn und Verlust").some((z) => cent(z.at(-1)) === a.jahresergebnisCent));
    assert.ok(blatt(m, "Journal").length > 5);
  }
});

test("buecher: Saldenliste und Journal wie im Ergebnis", () => {
  const o = neu();
  const args = ["buecher", b("gmbh-2026.json"), "--angaben", b("gmbh-abschluss-2026.json")];
  const a = JSON.parse(ok([...args, "--json"]));
  ok([...args, "--tabelle", join(o, "b.xlsx")]);
  const m = liesXlsx(join(o, "b.xlsx"));
  assert.equal(blatt(m, "Journal").length - 4, a.journal.length);
  const salden = blatt(m, "Saldenliste").slice(4, 4 + a.konten.length);
  assert.deepEqual(salden.map((z) => [z[0], cent(z.at(-1))]), a.konten.map((k: any) => [k.konto, k.endeCent]));
});

test("anlage-v: Objekte, Summe, Zeilen und Rechenweg wie im Ergebnis, als Excel und als CSV", () => {
  const o = neu();
  const betrag = (t: string): number => Number(t.replace(",", ""));
  for (const [n, datei] of ["vermietung-2025", "vermietungen-2025", "ferienwohnung-2025", "denkmal-vermietung-2025", "ausland-vermietungen-2025"].entries()) {
    const args = ["anlage-v", b(`${datei}.json`)];
    const a = JSON.parse(ok([...args, "--json"]));
    ok([...args, "--tabelle", join(o, `${n}.xlsx`)]);
    ok([...args, "--tabelle", join(o, `${n}.csv`)]);
    const m = liesXlsx(join(o, `${n}.xlsx`));
    const liste: any[] = a.objekte ?? [a];
    const summe = a.summe ? [a.summe] : [];
    const personen: any[] = a.summe?.personen.length > 1 ? a.summe.personen : [];
    const soll = [...liste, ...summe].map((x) => [x.einnahmenCent, x.werbungskostenCent - x.kuerzungCent, x.ueberschussCent]);
    const objekte = blatt(m, "Objekte").slice(4);
    assert.deepEqual(objekte.slice(0, soll.length).map((z) => z.slice(2).map(cent)), soll, datei);
    assert.deepEqual(objekte.slice(soll.length).map((z) => [z[1], cent(z[4])]), personen.map((p) => [`Davon ${p.name}`, p.ueberschussCent]), datei);
    const csv = readFileSync(join(o, `${n}-objekte.csv`), "utf8").split("\r\n").slice(5, 5 + soll.length);
    assert.deepEqual(csv.map((z) => z.split(";").slice(-3).map(betrag)), soll, datei);
    assert.deepEqual(blatt(m, "Zeilen").slice(4).map((z) => [z[1], z[4], z[5] ? cent(z[5]) : null, z[6] ? Number(z[6]) : null]), liste.flatMap((x) => [
      ...x.positionen.map((p: any) => [x.objekt, p.text, p.betragCent, p.eintragenEuro]),
      ...(x.anteile ?? []).map((t: any) => [x.objekt, `Anteil ${t.name} (${t.anteil})`, null, t.eintragenEuro]),
    ]), datei);
    assert.deepEqual(blatt(m, "Rechenweg").slice(4).map((z) => z[2]), [...(a.darlehen ?? []).map((d: any) => d.rechenweg), ...liste.flatMap((x) => x.rechenweg)], datei);
    const hinweise = blatt(m, "Hinweise").map((z) => z[1]);
    for (const h of [...a.hinweise, ...a.nichtUnterstuetzt, ...(a.objekte ?? []).flatMap((x: any) => [...x.hinweise, ...(x.vorjahr?.hinweise ?? [])])]) assert.ok(hinweise.includes(h), h);
  }
  assert.ok(blatt(liesXlsx(join(o, "2.xlsx")), "Ferienwohnung").length > 4);
  assert.ok(blatt(liesXlsx(join(o, "3.xlsx")), "Erhöhte Abschreibung").length > 4);
  assert.ok(blatt(liesXlsx(join(o, "1.xlsx")), "Vorjahr").length > 4);
});

test("anlage-v: Untervermietung steht als Anlage V-Sonstige in der Datei, beim Paar je Anteil", () => {
  const o = neu();
  const mappe = (datei: string, n: string): Blatt[] => { ok(["anlage-v", datei, "--tabelle", join(o, n)]); return liesXlsx(join(o, n)); };
  const zeilen = (m: readonly Blatt[]): string[][] => blatt(m, "Zeilen").slice(4).map((z) => [z[0], z[2], z[3], z[4], z[6]].map((t) => t ?? ""));
  const roh = JSON.parse(readFileSync(b("zimmer-untermiete-2025.json"), "utf8"));
  const einzeln = mappe(b("zimmer-untermiete-2025.json"), "e.xlsx");
  assert.match(blatt(einzeln, "Objekte")[0]?.[0] ?? "", /^Anlage V-Sonstige 2025/);
  const e = zeilen(einzeln);
  // 6.240 − 5.826 = 414. Die Aufstellung selbst gehört in keine Zeile, auch nicht in eine offene.
  assert.deepEqual(e.at(-1), ["Anlage V-Sonstige", "31", "866", "Für die Anlage V-Sonstige", "414"]);
  assert.ok(e.length > 1 && e.slice(0, -1).every((z) => z[1] === "" && z[2] === "" && z[4] === ""));
  // 2026 ist die Zeile offen, und das steht nur bei dem einen Eintrag.
  writeFileSync(join(o, "j.json"), JSON.stringify(roh).replaceAll("2025", "2026"));
  assert.deepEqual(zeilen(mappe(join(o, "j.json"), "j.xlsx")).filter((z) => z[1] === "offen").map((z) => z[3]), ["Für die Anlage V-Sonstige"]);
  // Paar im selben Mietvertrag: 414 je zur Hälfte, dazu eine eigene Wohnung mit Anlage V Nr. 1
  const paar = JSON.parse(readFileSync(b("vermietungen-2025.json"), "utf8"));
  const { format: _f, jahr: _j, ...zimmer } = roh;
  delete zimmer.ausschluss.miteigentum;
  const mitZimmer = { ...zimmer, vorjahr: null, eigentuemer: paar.personen.map((name: string) => ({ name, anteil: "1/2" })) };
  const halb = [["Anlage V-Sonstige", "31", "866", `Anteil ${paar.personen[0]} (1/2)`, "207"], ["Anlage V-Sonstige", "31", "867", `Anteil ${paar.personen[1]} (1/2)`, "207"]];
  for (const [n, objekte] of [["p", [mitZimmer]], ["q", [...paar.objekte, mitZimmer]]] as const) {
    writeFileSync(join(o, `${n}.json`), JSON.stringify({ ...paar, objekte, ...(n === "p" ? { darlehen: [] } : {}) }));
    const m = mappe(join(o, `${n}.json`), `${n}.xlsx`);
    assert.match(blatt(m, "Objekte")[0]?.[0] ?? "", n === "p" ? /^Anlage V-Sonstige 2025/ : /^Anlage V 2025/);
    const z = zeilen(m);
    assert.deepEqual(z.slice(-2), halb, n);
    assert.ok(z.filter((x) => x[0] === "Anlage V-Sonstige").slice(0, -2).every((x) => x[1] === ""), n);
    assert.equal(z.some((x) => x[0] === "1"), n === "q");
  }
});

test("anlage-v: Prozente im Blatt „Mieten“ sind Zahlen", () => {
  const o = neu();
  const d = JSON.parse(readFileSync(b("vermietung-2025.json"), "utf8"));
  // 950 von 1.280 sind 74,21 %, abgeschnitten wie in der Ausgabe.
  d.wohnungen[0].ortsueblicheWarmmiete = "1280,00";
  writeFileSync(join(o, "d.json"), JSON.stringify(d));
  for (const n of ["m.xlsx", "m.csv"]) ok(["anlage-v", join(o, "d.json"), "--tabelle", join(o, n)]);
  const nr = liesXlsx(join(o, "m.xlsx")).findIndex((x) => x.name === "Mieten") + 1;
  // Ein Text stünde als t="inlineStr" in der Zelle.
  assert.match(leseZip(readFileSync(join(o, "m.xlsx")), 1e9).lies(`xl/worksheets/sheet${nr}.xml`)?.toString() ?? "", /<c r="D6" s="\d+"><v>74\.21<\/v><\/c>/);
  assert.match(readFileSync(join(o, "m-mieten.csv"), "utf8"), /;74,21\r\n/);
});

test("Anleitung zu Tabellen verweist auf den Befehl für das DATEV-Format", () => {
  const text = readFileSync(join(wurzel, "docs/tabellen.md"), "utf8");
  assert.match(text, /DATEV-Format[^\n]*\(datev\.md\)/);
  assert.doesNotMatch(text, /DATEV-Format gibt es noch nicht/);
});

test("belege und export", () => {
  const o = neu();
  const datei = b("steuerordner/2026/buchungen-2026.json");
  ok(["belege", datei, "--tabelle", join(o, "b.xlsx")]);
  ok(["export", datei, "--tabelle", join(o, "e.xlsx")]);
  assert.equal(blatt(liesXlsx(join(o, "e.xlsx")), "Buchungen").length - 4, 21);
  assert.ok(liesXlsx(join(o, "b.xlsx"))[0]?.zeilen.length);
});

test("Schreibt nie über etwas, nie in das Programm, nie im Lesebetrieb, und nie neben eine zweite Ausgabe", () => {
  const o = neu();
  const args = ["euer", b("atelier-2025.json"), "--tabelle"];
  writeFileSync(join(o, "da.xlsx"), "meins");
  writeFileSync(join(o, "c-hinweise.csv"), "meins");
  for (const [ziel, muster, status] of [
    [join(o, "da.xlsx"), /überschreibt nichts/, 1], [join(o, "c.csv"), /überschreibt nichts/, 1], [join(wurzel, "x.xlsx"), /gehört zum Programm/, 1],
    [join(o, "fehlt/x.xlsx"), /gibt es nicht/, 1], [join(o, "x.pdf"), /\.xlsx oder \.csv/, 2],
  ] as const) {
    const r = cli([...args, ziel]);
    assert.equal(r.status, status, ziel);
    assert.match(r.stderr, muster);
  }
  assert.equal(readFileSync(join(o, "da.xlsx"), "utf8"), "meins");
  // Kein halbes Ergebnis
  assert.equal(existsSync(join(o, "c-euer.csv")), false);
  assert.equal(cli([...args, join(o, "x.xlsx"), "--json"]).status, 2);
  assert.equal(cli(["zm", b("eu-kunden-2026.json"), "--zeitraum", "2026-Q1", "--tabelle", join(o, "x.xlsx")]).status, 2);
  assert.notEqual(cli([...args, join(o, "x.xlsx")], { [NUR_ORDNER]: wurzel }).status, 0);
  assert.equal(existsSync(join(o, "x.xlsx")), false);
});

test("Offenes steht in jeder Tabelle: „Bitte klären“ und Fragen neben der Datei", () => {
  const o = neu();
  const vorspann = (args: readonly string[], n: string): string => { ok([...args, "--tabelle", join(o, n)]); return liesXlsx(join(o, n))[0]?.zeilen[1]?.[0] ?? ""; };
  const d = JSON.parse(readFileSync(b("atelier-2025.json"), "utf8"));
  writeFileSync(join(o, "d.json"), JSON.stringify(d));
  const datei = join(o, "d.json");
  const wege: [string, string[]][] = [["e", ["euer", datei]], ["u", ["ustva", datei, "--zeitraum", "2025-Q1"]], ["x", ["export", datei]], ["b", ["belege", datei]]];
  for (const [n, args] of wege) assert.doesNotMatch(vorspann(args, `${n}0.xlsx`), /offene Punkte/, n);
  writeFileSync(join(o, "v.json"), readFileSync(b("vermietung-2025.json")));
  const vermietung = ["anlage-v", join(o, "v.json")];
  assert.doesNotMatch(vorspann(vermietung, "v0.xlsx"), /offene Punkte/);
  writeFileSync(join(o, "offene-punkte-vermietung.md"), "- [ ] Wofür war die Rechnung?\n");
  assert.match(vorspann(vermietung, "v1.xlsx"), /VORLÄUFIG.*offene Punkte/);
  rmSync(join(o, "offene-punkte-vermietung.md"));
  // Die Frage zu einem späteren Zeitraum hält die Voranmeldung nicht auf, ein anderes Jahr gar nichts.
  writeFileSync(join(o, "offene-punkte-2024.md"), "- [ ] Altes Jahr\n");
  writeFileSync(join(o, "offene-punkte.md"), "- [x] erledigt\n- [ ] 2025-Q3: Wofür war die Fahrt?\n");
  for (const [n, args] of wege) (n === "u" ? assert.doesNotMatch : assert.match)(vorspann(args, `${n}1.xlsx`), /VORLÄUFIG.*offene Punkte/, n);
  const hinweise = blatt(liesXlsx(join(o, "e1.xlsx")), "Hinweise");
  assert.deepEqual(hinweise.filter((z) => z[0] === "Offen"), [["Offen", "2025-Q3: Wofür war die Fahrt?"]]);
  writeFileSync(join(o, "h.json"), readFileSync(b("holding-2026.json")));
  for (const [n, args] of [["h", ["holding", join(o, "h.json")]], ["k", ["buecher", join(o, "h.json")]]] as const) assert.match(vorspann(args, `${n}.xlsx`), /offene Punkte/, n);
});

test("Kennzahl 81 steht wie im Formular in vollen Euro, und eine Datei braucht einen Namen", () => {
  const o = neu();
  ok(["ustva", b("atelier-2025.json"), "--zeitraum", "2025-Q1", "--tabelle", join(o, "u.csv")]);
  const zeile = readFileSync(join(o, "u-voranmeldung.csv"), "utf8").split("\r\n").find((z) => z.startsWith("81;") || z.startsWith('"81"')) ?? assert.fail("Kennzahl 81 fehlt");
  assert.match(zeile, /;\d+;[\d]+,\d{2}$/);
  assert.match(cli(["euer", b("atelier-2025.json"), "--tabelle", join(o, ".xlsx")]).stderr, /fehlt ein Name/);
});
