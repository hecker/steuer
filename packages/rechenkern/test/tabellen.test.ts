/** Tabellen zum Weitergeben. Zahlen von Hand gerechnet, alles erfunden. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Mappe, SteuernFehler, alsCsv, vorlaeufigWeil, xlsxTeile } from "../src/index.ts";
import { ohneFormel } from "../src/tabellen/csv.ts";

const mappe = (zeilen: Mappe["tabellen"][number]["zeilen"], mehr: Partial<Mappe> = {}): Mappe => ({ titel: "T", vorlaeufig: [], programm: "Version 1", tabellen: [{ name: "Blatt", titel: "Titel", kopf: ["Text", "Betrag", "Tag"], zeilen, summen: [1] }], ...mehr });
const blatt = (m: Mappe): string => xlsxTeile(m).find((t) => t.name === "xl/worksheets/sheet1.xml")?.inhalt ?? "";

test("Excel: Beträge sind Zahlen aus ganzen Cent, Tage sind Tage", () => {
  const x = blatt(mappe([["a", { cent: -123_456 }, { tag: "2026-03-03" }], ["Summe", { cent: 5 }, null]]));
  // 46084: 01.01.2026 ist 46023, plus 31 + 28 + 2
  assert.match(x, /<c r="B6" s="6"><v>-1234\.56<\/v><\/c><c r="C6" s="17"><v>46084<\/v>/);
  assert.match(x, /<c r="B7" s="10"><v>0\.05<\/v>/);
});

test("Excel: Eine linke Spalte neben Zahlen ist eingerückt, volle Euro haben Tausenderpunkte", () => {
  const m = mappe([[{ zahl: 15 }, "112", { ganzeEuro: 10_800 }, "a"], [{ zahl: 23 }, "159", { ganzeEuro: 1 }, { tag: "2026-03-03" }]]);
  const t = { ...m.tabellen[0]!, kopf: ["Zeile", "Kennzahl", "Eintragen", "Text"] };
  const neu = { ...m, tabellen: [t] };
  const x = blatt(neu);
  const stil = xlsxTeile(neu).find((y) => y.name === "xl/styles.xml")?.inhalt ?? "";
  const xfs = [...(/<cellXfs count="(\d+)">(.*)<\/cellXfs>/.exec(stil)?.[2] ?? "").matchAll(/<xf .*?<\/xf>/g)].map((y) => y[0]);
  assert.equal(xfs.length, Number(/<cellXfs count="(\d+)"/.exec(stil)?.[1]));
  const von = (ort: string): string => xfs[Number(new RegExp(`<c r="${ort}" s="(\\d+)"`).exec(x)?.[1])] ?? "";
  // Kopf, normale Zeile und Summe: Spalten B und D beginnen links neben Zahlen
  for (const ort of ["B5", "B6", "B7", "D5", "D6", "D7"]) assert.match(von(ort), /horizontal="left"[^>]* indent="1"/, ort);
  for (const ort of ["A5", "A6", "A7", "C6", "C7"]) assert.match(von(ort), /horizontal="right"(?!.*indent)/, ort);
  // 3 ist „#,##0“
  assert.match(von("C6"), /numFmtId="3"/);
  assert.match(x, /<c r="C6" s="\d+"><v>10800<\/v>/);
  assert.equal(alsCsv(neu, t).split("\r\n")[5], '15;"112";10800;"a"');
  // Ohne Zahl davor bleibt die Spalte am Rand.
  assert.doesNotMatch(blatt(mappe([["a", { cent: 1 }, null]])), /r="A6" s="15"/);
});

test("Texte sind nie eine Formel: in Excel fest als Text, in der CSV mit Apostroph", () => {
  const boese = ['=HYPERLINK("http://boese.example";"x")', "+1", "-1", "@SUM(A1)", " =1", "＝1", "\t=1", "\u200b=1"];
  const m = mappe(boese.map((t) => [t, { cent: -100 }, null]));
  const x = xlsxTeile(m).map((t) => t.inhalt).join("");
  assert.doesNotMatch(x, /<f>|<f |TargetMode|externalLink|vbaProject/);
  assert.match(x, /t="inlineStr"><is><t xml:space="preserve">=HYPERLINK\(&quot;http/);
  const csv = alsCsv(m, m.tabellen[0]!).split("\r\n").slice(5, 5 + boese.length);
  for (const z of csv) assert.match(z, /^"'[=+\-@＝]/u);
  // Der Betrag ist eine Zahl und bleibt eine.
  assert.ok(csv.every((z) => z.endsWith(";-1,00;")));
  assert.equal(ohneFormel("RE-1"), "RE-1");
});

test("Fremder Text bricht nicht aus: XML, Steuerzeichen, Anführungszeichen, „_x0041_“", () => {
  const m = mappe([['</t><x a="1">&\u0000\u202e_x0041_;"\r\n=1', null, null]]);
  const x = blatt(m);
  assert.match(x, /&lt;\/t&gt;&lt;x a=&quot;1&quot;&gt;&amp; _x005F_x0041_;&quot; =1/);
  assert.equal(alsCsv(m, m.tabellen[0]!).split("\r\n")[5], '"</t><x a=""1"">& _x0041_;"" =1";;');
  assert.match(blatt(mappe([["x".repeat(40_000), null, null]])), /x … \(gekürzt\)<\/t>/);
});

test("Vorläufig steht in jeder Datei, mit Grund", () => {
  const u = { heute: "2026-03-31", schaetzungen: ["a", "b"], offen: ["c"], programm: "" };
  const gruende = vorlaeufigWeil(u, "2026-03-31");
  assert.deepEqual(gruende, ["Der Zeitraum ist noch nicht vorbei.", "2 Angaben sind geschätzt.", "Es gibt offene Punkte."]);
  assert.deepEqual(vorlaeufigWeil({ ...u, heute: "2026-04-01", schaetzungen: [], offen: [] }, "2026-03-31"), []);
  const m = mappe([["a", null, null]], { vorlaeufig: gruende });
  assert.match(blatt(m), /VORLÄUFIG, NICHT ABGEBEN: Der Zeitraum/);
  assert.match(blatt(m), /<oddFooter>&amp;LVORLÄUFIG/);
  assert.match(alsCsv(m, m.tabellen[0]!), /^\uFEFF"Titel";;\r\n"VORLÄUFIG, NICHT ABGEBEN: Der Zeitraum/);
  assert.doesNotMatch(blatt(mappe([["a", null, null]])), /VORLÄUFIG/);
});

test("Unerlaubte oder doppelte Blattnamen", () => {
  for (const name of ["a/b", "x".repeat(32), ""]) assert.throws(() => xlsxTeile({ ...mappe([]), tabellen: [{ name, titel: "", kopf: ["a"], zeilen: [] }] }), SteuernFehler);
  const t = mappe([]).tabellen[0]!;
  assert.throws(() => xlsxTeile({ ...mappe([]), tabellen: [t, { ...t, name: "BLATT" }] }), SteuernFehler);
});
