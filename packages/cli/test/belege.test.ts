import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { after, test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const basis = realpathSync(mkdtempSync(join(tmpdir(), "steuern-belege-")));
after(() => rmSync(basis, { recursive: true }));
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

let nummer = 0;
function ordner(dateien: Record<string, string>): string {
  const pfad = join(basis, String(++nummer));
  mkdirSync(pfad);
  for (const [name, inhalt] of Object.entries(dateien)) {
    mkdirSync(dirname(join(pfad, name)), { recursive: true });
    writeFileSync(join(pfad, name), inhalt);
  }
  return pfad;
}
const json = (...args: string[]) => {
  const { stdout, stderr, status } = cli(...args, "--json");
  assert.equal(status, 0, stderr + stdout);
  return JSON.parse(stdout);
};
const nimmAuf = (o: string) => json("ablage", join(o, "eingang"), "--nach", join(o, "belege"), "--aufnehmen");
const bricht = (muster: RegExp, ...args: string[]) => {
  const { stdout, stderr, status } = cli(...args);
  assert.equal(status, 1, stdout);
  assert.match(stderr, muster);
};
const alles = (pfad: string): Record<string, string> => Object.fromEntries(readdirSync(pfad, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => [join(e.parentPath, e.name), readFileSync(join(e.parentPath, e.name), "utf8")]));

test("Ablage: erst ansehen, dann aufnehmen, Originale bleiben", () => {
  const o = ordner({ "eingang/miete.pdf": "M", "eingang/neu/miete-kopie.pdf": "M", "eingang/hosting.pdf": "H", "eingang/liste.csv": "x", "eingang/leer.pdf": "", "eingang/2026-03.xml": '<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">' });
  const vorher = alles(join(o, "eingang"));
  const plan = json("ablage", join(o, "eingang"), "--nach", join(o, "belege"));
  assert.equal(plan.aufgenommen, false);
  assert.equal(existsSync(join(o, "belege")), false);

  const e = nimmAuf(o);
  assert.deepEqual(e.neu.map((b: any) => b.datei), ["Beleg0001_hosting.pdf", "Beleg0002_miete.pdf"]);
  assert.deepEqual(e.neu, plan.neu);
  assert.deepEqual(e.schonDa, [{ quelle: "neu/miete-kopie.pdf", nummer: 2, datei: "Beleg0002_miete.pdf" }]);
  assert.deepEqual(e.uebergangen.map((u: any) => u.pfad), ["2026-03.xml", "leer.pdf", "liste.csv"]);
  assert.deepEqual(readdirSync(join(o, "belege")).sort(), ["Beleg0001_hosting.pdf", "Beleg0002_miete.pdf", "belegliste.json"]);
  assert.equal(readFileSync(join(o, "belege/Beleg0002_miete.pdf"), "utf8"), "M");
  assert.deepEqual(alles(join(o, "eingang")), vorher);

  // Noch einmal: nichts Neues. Dann ein neuer Beleg und ein bekannter unter anderem Namen.
  const stand = alles(join(o, "belege"));
  assert.deepEqual(nimmAuf(o).neu, []);
  assert.deepEqual(alles(join(o, "belege")), stand);
  writeFileSync(join(o, "eingang/a-umbenannt.pdf"), "H");
  writeFileSync(join(o, "eingang/b-neu.pdf"), "N");
  const zweiter = nimmAuf(o);
  assert.deepEqual(zweiter.neu.map((b: any) => b.datei), ["Beleg0003_b-neu.pdf"]);
  assert.equal(zweiter.anzahl, 3);
});

test("Ablage im Eingang: Aufgenommenes wird nicht noch einmal aufgenommen", () => {
  const o = ordner({ "alles/miete.pdf": "M" });
  const args = ["ablage", join(o, "alles"), "--nach", join(o, "alles/belege"), "--aufnehmen"];
  assert.equal(json(...args).neu.length, 1);
  const e = json(...args);
  assert.deepEqual([e.neu, e.schonDa.map((b: any) => b.quelle)], [[], ["miete.pdf"]]);
});

test("Ablage: bricht ab, statt etwas zu überschreiben oder falsch weiterzuzählen", () => {
  const neu = () => {
    const o = ordner({ "eingang/miete.pdf": "M" });
    nimmAuf(o);
    writeFileSync(join(o, "eingang/neu.pdf"), "N");
    return { o, ablage: join(o, "belege"), args: ["ablage", join(o, "eingang"), "--nach", join(o, "belege"), "--aufnehmen"] };
  };
  let f = neu();
  writeFileSync(join(f.ablage, "Beleg0001_miete.pdf"), "anders");
  bricht(/Beleg0001_miete\.pdf.*verändert/, ...f.args);
  rmSync(join(f.ablage, "Beleg0001_miete.pdf"));
  bricht(/fehlt aber in der Ablage/, ...f.args);

  f = neu();
  writeFileSync(join(f.ablage, "Beleg0002_neu.pdf"), "etwas anderes");
  bricht(/nicht in „belegliste\.json“ stehen: Beleg0002_neu\.pdf/, ...f.args);
  assert.equal(readFileSync(join(f.ablage, "Beleg0002_neu.pdf"), "utf8"), "etwas anderes");
  // Ein abgebrochener Lauf hat schon richtig kopiert, aber die Liste nicht mehr geschrieben.
  writeFileSync(join(f.ablage, "Beleg0002_neu.pdf"), "N");
  const e = json(...f.args);
  assert.equal(e.anzahl, 2);
  assert.match(e.hinweise.join(), /standen aber nicht in der Belegliste/);

  f = neu();
  writeFileSync(join(f.ablage, "belegliste.json.neu"), "");
  bricht(/anderer Lauf/, ...f.args);
  assert.deepEqual(readdirSync(f.ablage).sort(), ["Beleg0001_miete.pdf", "belegliste.json", "belegliste.json.neu"]);

  f = neu();
  rmSync(join(f.ablage, "belegliste.json"));
  writeFileSync(join(f.o, "eingang/a.pdf"), "A"); // bekäme sonst die Nummer 1 noch einmal
  bricht(/nicht in „belegliste\.json“/, ...f.args);
  writeFileSync(join(f.ablage, "belegliste.json"), "{");
  bricht(/./, ...f.args);

  bricht(/Ablage selbst/, "ablage", f.ablage, "--nach", f.ablage);
  bricht(/Gibt es den Ordner/, "ablage", join(f.o, "fehlt"), "--nach", f.ablage);
  bricht(/Gibt es den Ordner/, "ablage", join(f.o, "eingang"), "--nach", join(f.o, "fehlt/belege"));
  bricht(/Ordner des Programms/, "ablage", join(f.o, "eingang"), "--nach", join(wurzel, "beispiel/ablage"), "--aufnehmen");
  assert.equal(existsSync(join(wurzel, "beispiel/ablage")), false);
  // Derselbe Ordner über einen Link und, wo das Dateisystem nicht unterscheidet, anders geschrieben
  const umweg = join(f.o, "umweg");
  symlinkSync(wurzel, umweg, process.platform === "win32" ? "junction" : "dir");
  for (const programm of [umweg, join(dirname(wurzel), basename(wurzel).toUpperCase())].filter((p) => existsSync(p))) {
    bricht(/Ordner des Programms/, "ablage", join(f.o, "eingang"), "--nach", join(programm, "2025"), "--aufnehmen");
  }
  assert.equal(existsSync(join(wurzel, "2025")), false);
});

test("Ablage: folgt keinen symbolischen Links", { skip: process.platform === "win32" }, () => {
  const o = ordner({ "eingang/miete.pdf": "M", "fremd.pdf": "F" });
  symlinkSync(join(o, "fremd.pdf"), join(o, "eingang/link.pdf"));
  const e = nimmAuf(o);
  assert.deepEqual(e.neu.map((b: any) => b.original), ["miete.pdf"]);
  assert.match(e.hinweise.join(), /1 symbolischer Link wurde/);
});

test("Aufruf: Angaben gehören zum richtigen Befehl", () => {
  for (const [args, muster] of [
    [["ablage", "x"], /--nach/], [["belege", "x", "--nach", "y"], /nur bei „ablage“/], [["konto", "x", "--auszug", "y", "--aufnehmen"], /nur bei „ablage“/], [["belege", "x", "--angaben", "y"], /--auszug/], [["ablage"], /Ordner mit den neuen Belegen/],
  ] as const) {
    const { stderr, status } = cli(...args);
    assert.equal(status, 2);
    assert.match(stderr.split("\n")[0] ?? "", muster);
  }
});

const KONTO = join(wurzel, "packages/cli/beispiel/konto");
function kontoordner(belege: Record<string, string>, dateien: Record<string, string>): string {
  const o = ordner(dateien);
  cpSync(KONTO, o, { recursive: true });
  const datei = join(o, "buchungen-2026.json");
  const d = JSON.parse(readFileSync(datei, "utf8"));
  for (const b of d.buchungen) if (belege[b.id]) b.beleg = belege[b.id];
  writeFileSync(datei, JSON.stringify(d));
  return o;
}

test("Belege: Buchung, Umsatz und Beleg, auch über die Kopie in der Ablage", () => {
  const o = kontoordner({ e01: "Beleg0001_baeckerei.pdf", e02: "eingang/logo.pdf", a01: "hosting.pdf, fehlt.pdf", a02: "Kassenbon" }, { "eingang/baeckerei.pdf": "B", "eingang/logo.pdf": "L", "hosting.pdf": "H", "uebrig.pdf": "U", "anteile.json": '{"format": "steuern-anteilstausch/1", "x": {"beleg": "nachweis.pdf"}}', "nachweis.pdf": "S" });
  nimmAuf(o);
  const v = json("belege", join(o, "buchungen-2026.json"), "--auszug", join(o, "auszug-2026-03.xml"));
  const b = Object.fromEntries(v.buchungen.map((x: any) => [x.id, x]));
  assert.deepEqual(b.e01.belege, ["Beleg0001"]);
  assert.deepEqual(b.e02.belege, ["Beleg0002"]); // genannt ist das Original, verbunden der Beleg mit demselben Inhalt
  assert.deepEqual(b.a01.belege, ["hosting.pdf"]);
  const beleg = v.belege.find((x: any) => x.kennung === "Beleg0001");
  assert.deepEqual([beleg.buchungen, beleg.pfade.sort(), beleg.umsaetze.length], [["e01"], ["belege/Beleg0001_baeckerei.pdf", "eingang/baeckerei.pdf"], 1]);
  const u = v.umsaetze.find((x: any) => x.id === beleg.umsaetze[0]);
  assert.deepEqual([u.betragCent, u.buchungen, u.belege, u.stand], [119_000, ["e01"], ["Beleg0001"], "vorschlag"]);
  assert.deepEqual(v.buchungenOhneBeleg, ["e03", "e04", "a02"]);
  assert.deepEqual(v.belegeOhneBuchung, ["uebrig.pdf"]); // kein Auszug, kein Nachweis aus der Anteilstauschdatei
  assert.deepEqual(v.umsaetzeOhneBeides.length, 2);
  assert.deepEqual(v.nichtGefunden, [{ buchung: "a01", beleg: "fehlt.pdf", vielleicht: [] }]);

  const { stdout } = cli("belege", join(o, "buchungen-2026.json"), "--auszug", join(o, "auszug-2026-03.xml"));
  assert.match(stdout, /e01 +03\.03\.2026, 1\.190,00 € \(Vorschlag\) +Beleg0001/);
});

test("Belege: alter Name, mehrere Dateien mit dem Namen, veränderte und fehlende Kopien", () => {
  const o = kontoordner({ e01: "baeckerei.pdf", e02: "doppelt.pdf", e03: "Miete, Januar.pdf" }, { "eingang/baeckerei.pdf": "B", "eingang/c.pdf": "C", "a/doppelt.pdf": "1", "b/doppelt.pdf": "2", "Miete, Januar.pdf": "3", "Januar.pdf": "4" });
  nimmAuf(o);
  rmSync(join(o, "eingang"), { recursive: true });
  let v = json("belege", join(o, "buchungen-2026.json"));
  assert.deepEqual(v.nichtGefunden, [{ buchung: "e01", beleg: "baeckerei.pdf", vielleicht: ["Beleg0001_baeckerei.pdf"] }]);
  assert.deepEqual(v.mehrdeutig, [{ buchung: "e02", beleg: "doppelt.pdf", pfade: ["a/doppelt.pdf", "b/doppelt.pdf"] }]);
  assert.deepEqual(v.buchungen.find((b: any) => b.id === "e02").belege, []);
  assert.deepEqual(v.buchungen.find((b: any) => b.id === "e03").belege, ["Miete, Januar.pdf"]);
  assert.equal(v.umsaetze, null);

  writeFileSync(join(o, "belege/Beleg0001_baeckerei.pdf"), "anders");
  rmSync(join(o, "belege/Beleg0002_c.pdf"));
  v = json("belege", join(o, "buchungen-2026.json"));
  assert.deepEqual([v.ablageVeraendert, v.ablageFehlt], [["belege/Beleg0001_baeckerei.pdf"], ["belege/Beleg0002_c.pdf"]]);
  assert.match(cli("belege", join(o, "buchungen-2026.json")).stdout, /ACHTUNG, nach dem Aufnehmen verändert/);
});

/** Nur die erste Buchung aus dem Beispiel, mit Beleg: So gibt es keine Lücke. */
function ohneLuecke(dateien: Record<string, string>): { o: string; text: () => string } {
  const o = kontoordner({ e01: "miete.pdf" }, dateien);
  const datei = join(o, "buchungen-2026.json");
  const d = JSON.parse(readFileSync(datei, "utf8"));
  writeFileSync(datei, JSON.stringify({ ...d, buchungen: d.buchungen.filter((b: any) => b.id === "e01") }));
  return { o, text: () => cli("belege", datei).stdout };
}

test("„fehlt nichts“ steht nur da, wenn nichts fehlt und alles gelesen ist", () => {
  const { o, text } = ohneLuecke({ "miete.pdf": "M", "eingang/miete.pdf": "M" });
  assert.match(text(), /fehlt nichts\./);
  nimmAuf(o);
  assert.match(text(), /fehlt nichts\./);

  const kopie = join(o, "belege/Beleg0001_miete.pdf");
  rmSync(kopie);
  assert.match(text(), /fehlt aber in der Ablage/);
  assert.doesNotMatch(text(), /fehlt nichts\.|Nichts fehlt/);
  writeFileSync(kopie, "anders");
  assert.match(text(), /nach dem Aufnehmen verändert/);
  assert.doesNotMatch(text(), /fehlt nichts\.|Nichts fehlt/);
  writeFileSync(kopie, "M");
  assert.match(text(), /fehlt nichts\./);

  mkdirSync(join(o, ".versteckt"));
  assert.match(text(), /fehlt nichts\.[^]*Versteckt und deshalb übergangen: \.versteckt/);
});

test("Gesperrter Unterordner: Warnung statt „fehlt nichts“", { skip: process.platform === "win32" || process.getuid?.() === 0 }, () => {
  const { o, text } = ohneLuecke({ "miete.pdf": "M", "zu/beleg.pdf": "Z" });
  chmodSync(join(o, "zu"), 0);
  try {
    assert.match(text(), /ACHTUNG: Ein Teil des Ordners wurde nicht gelesen[^]*lassen sich nicht öffnen: zu/);
    assert.doesNotMatch(text(), /fehlt nichts\.|Nichts fehlt/);
  } finally {
    chmodSync(join(o, "zu"), 0o700);
  }
});

test("Nur Buchungen, Holding und Anteilstausch ordnen einen Beleg zu, andere Listen nicht", () => {
  const { o } = ohneLuecke({ "miete.pdf": "M", "stripe/rechnung-7.pdf": "S", "alt.pdf": "A" });
  const offen = () => json("belege", join(o, "buchungen-2026.json")).belegeOhneBuchung;
  assert.deepEqual(offen(), ["alt.pdf", "stripe/rechnung-7.pdf"]);
  const nennt = (format: string | null) => JSON.stringify({ ...(format === null ? {} : { format }), rechnungen: [{ beleg: "rechnung-7.pdf" }] });
  for (const format of ["stripe-rechnungen/1", "steuern-stripe/1", "steuern-buchungen-entwurf/1", null]) {
    writeFileSync(join(o, "stripe/stripe-rechnungen-2026-03.json"), nennt(format));
    assert.deepEqual(offen(), ["alt.pdf", "stripe/rechnung-7.pdf"], String(format));
  }
  for (const format of ["steuern-buchungen/1", "steuern-holding/1", "steuern-anteilstausch/1"]) {
    writeFileSync(join(o, "stripe/stripe-rechnungen-2026-03.json"), nennt(format));
    assert.deepEqual(offen(), ["alt.pdf"], format);
  }
});

test("Ablage: Dateidatum bleibt, Versteckte werden genannt, Rechnung der Firma Elster zählt", () => {
  const o = ordner({ "eingang/Rechnung_Elster_GmbH.pdf": "E", "eingang/elster-protokoll.pdf": "P", "eingang/.geheim.pdf": "G", "eingang/.DS_Store": "x" });
  const tag = new Date("2026-02-03T10:00:00Z");
  utimesSync(join(o, "eingang/Rechnung_Elster_GmbH.pdf"), tag, tag);
  const e = nimmAuf(o);
  assert.deepEqual(e.neu.map((b: any) => b.original), ["Rechnung_Elster_GmbH.pdf"]);
  assert.deepEqual(e.uebergangen.map((u: any) => u.pfad), ["elster-protokoll.pdf"]);
  assert.deepEqual(e.hinweise, ["Versteckt und deshalb übergangen: .geheim.pdf."]);
  assert.equal(statSync(join(o, "belege/Beleg0001_Rechnung_Elster_GmbH.pdf")).mtime.getTime(), tag.getTime());
});

test("Ablage: Läufe gleichzeitig in eine neue Ablage enden sauber", async () => {
  const o = ordner(Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`eingang/b${i}.pdf`, `Inhalt ${i}`])));
  const laeufe = await Promise.all([1, 2, 3].map(() => new Promise<{ code: number | null; stderr: string }>((fertig) => {
    const p = spawn(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), "ablage", join(o, "eingang"), "--nach", join(o, "belege"), "--aufnehmen"]);
    let stderr = "";
    p.stderr.on("data", (d) => { stderr += d; });
    p.on("close", (code) => fertig({ code, stderr }));
  })));
  for (const { code, stderr } of laeufe) if (code !== 0) assert.match(stderr, /^Abgebrochen, kein Ergebnis/);
  assert.ok(laeufe.some((l) => l.code === 0));
  const { belege } = JSON.parse(readFileSync(join(o, "belege/belegliste.json"), "utf8"));
  assert.deepEqual(belege.map((b: any) => b.nummer), Array.from({ length: 30 }, (_, i) => i + 1));
  assert.equal(readdirSync(join(o, "belege")).length, 31);
});

test("Ein Beleg in mehreren Buchungen, auch unter verschiedenen Namen", () => {
  const o = ordner({ "eingang/miete.pdf": "M", "eingang/kopie.pdf": "M", "buchungen.json": "" });
  const d = JSON.parse(readFileSync(join(wurzel, "beispiel/steuerordner/2026/buchungen-2026.json"), "utf8"));
  d.buchungen = d.buchungen.filter((b: any) => b.art === "ausgabe").slice(0, 2).map((b: any, i: number) => ({ ...b, id: `x${i}`, beleg: ["miete.pdf", "kopie.pdf"][i] }));
  writeFileSync(join(o, "buchungen.json"), JSON.stringify(d));
  const e = json("belege", join(o, "buchungen.json"));
  assert.deepEqual(e.mehrfach.map((m: any) => m.buchungen), [["x0", "x1"]]);
  const text = cli("belege", join(o, "buchungen.json")).stdout;
  assert.match(text, /in mehreren Buchungen/);
});

test("Holdingdatei: genannte Belege, ohne Buchungen und ohne Auszug", () => {
  const o = ordner({ "fremd.pdf": "F" });
  const d = JSON.parse(readFileSync(join(wurzel, "beispiel/holding-2026.json"), "utf8"));
  const datei = join(o, "holding-2026.json");
  // Ohne genannte Belege gibt es nichts zu prüfen, also auch keine Entwarnung.
  rmSync(join(o, "fremd.pdf"));
  writeFileSync(datei, JSON.stringify(d));
  const leer = cli("belege", datei).stdout;
  assert.match(leer, /Diese Datei nennt keine Belege\./);
  assert.doesNotMatch(leer, /fehlt nichts|0 Buchungen/);
  writeFileSync(join(o, "fremd.pdf"), "F");
  d.vorgaenge[0].beleg = "vertrag.pdf";
  d.vorgaenge[1].beleg = "bank/auszug.pdf";
  writeFileSync(datei, JSON.stringify(d));
  const e = json("belege", datei);
  assert.ok(e.nichtGefunden.length === 2 && e.nichtGefunden.every((n: any) => n.buchung === null));
  assert.deepEqual(e.buchungen, []);
  for (const { beleg } of e.nichtGefunden) {
    mkdirSync(dirname(join(o, beleg)), { recursive: true });
    writeFileSync(join(o, beleg), `Inhalt ${beleg}`);
  }
  const danach = json("belege", datei);
  assert.deepEqual([danach.nichtGefunden, danach.belegeOhneBuchung.length], [[], 1]);
  const text = cli("belege", datei).stdout;
  assert.match(text, /keine Buchungsdatei/);
  assert.doesNotMatch(text, /null|Von der Buchung/);
  bricht(/nur mit einer Buchungsdatei/, "belege", datei, "--auszug", join(wurzel, "packages/cli/beispiel/konto/auszug-2026-03.xml"));
});

test("Verkauftes Anlagegut: Hinweis auf den zweiten Beleg", () => {
  const o = ordner({ "kamera.pdf": "K", "b.json": JSON.stringify({
    format: "steuern-buchungen/1", jahr: 2026, firma: { name: "Erfunden", rechtsform: "freiberufler", umsatzsteuer: "ist", voranmeldung: "quartal" },
    buchungen: [{ id: "g1", art: "anlage", text: "Kamera", gruppe: "andere", abschreibung: "linear", steuerfall: "inland-19", netto: "2100,00", steuer: "399,00", rechnungsdatum: "2026-03-10", leistungsdatum: "2026-03-10", zahlungsdatum: "2026-03-10", nutzungsdauerJahre: 7, beleg: "kamera.pdf",
      abgang: { art: "verkauf", datum: "2026-09-10", steuerfall: "regel-19", netto: "1500,00", steuer: "285,00", rechnungsdatum: "2026-09-10", zahlungsdatum: "2026-09-10" } }],
  }) });
  assert.match(json("belege", join(o, "b.json")).hinweise.join(), /für Kauf und Verkauf.*: g1/);
});
