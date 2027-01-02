/** Bücher in der App: von der Zahl bis zum Beleg, mit von Hand gerechneten Werten aus beispiel/README.md */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { berechneGmbh, berechneHolding, leseAbschlussangaben, leseBuchhaltung, leseHolding } from "@steuern/rechenkern";
import { type App, alleSeiten, neuerOrdner, starte, wurzel } from "./hilfe.ts";

const BEISPIELE = join(wurzel, "beispiel");
const lies = (name: string) => JSON.parse(readFileSync(join(BEISPIELE, name), "utf8"));
const glatt = (text: string): string => text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").replaceAll("&quot;", '"');
const zeigt = async (app: App, pfad: string, ...muster: RegExp[]): Promise<string> => {
  const { status, text } = await app.seite(pfad);
  assert.equal(status, 200, pfad);
  for (const m of muster) assert.match(glatt(text), m, pfad);
  return text;
};

/** Legt Dateien in einen neuen Ordner. Der Wert ist der Name eines Beispiels oder der Inhalt. */
function ordnerMit(dateien: Record<string, string | object>): string {
  const ordner = neuerOrdner();
  for (const [name, was] of Object.entries(dateien)) {
    mkdirSync(join(ordner, name, ".."), { recursive: true });
    writeFileSync(join(ordner, name), typeof was === "string" ? (was.endsWith(".json") ? readFileSync(join(BEISPIELE, was)) : was) : JSON.stringify(was));
  }
  return ordner;
}
const GMBH = { "buchungen-2026.json": "gmbh-2026.json", "abschluss-2026.json": "gmbh-abschluss-2026.json" };

test("GmbH: Bilanz mit Vorjahr, von der Zahl zu Konto, Buchung und Beleg", async (t) => {
  const beleg = lies("gmbh-2026.json").buchungen.find((b: { beleg?: string }) => b.beleg).beleg as string;
  const name = beleg.slice(beleg.lastIndexOf("/") + 1);
  const app = await starte(t, ordnerMit({ ...GMBH, "buchungen-2025.json": "gmbh-2025.json", "abschluss-2025.json": "gmbh-abschluss-2025.json", [beleg]: "Erfundener Beleg" }), "2027-01-10");
  const uebersicht = await zeigt(app, "/buecher?datei=buchungen-2026.json", /Bücher 2026 Mit allen Abschlussbuchungen/, /Summe 2025: 43\.080,00 € 58\.865,00 €/, /Jahresüberschuss 2025: 5\.070,00 € 10\.919,15 €/, /Anfangsbestand und Abschluss stammen aus abschluss-2026\.json im Ordner \S+ \. Die Datei nennt keine Firma\. Prüf, ob sie zu Lampenladen Glimmer GmbH/);
  assert.doesNotMatch(uebersicht, /Passt nicht|nicht bekannt/);
  const konto = /href="\.(\/konto\?[^"]*konto=1500)"/.exec(uebersicht)?.[1]?.replaceAll("&amp;", "&");
  assert.ok(konto);
  const blatt = await zeigt(app, konto, /Konto 1500/, /Anfang 01\.01\.2026/, /Ende 31\.12\.2026/);
  assert.match(blatt, /<a href="\.\/buchung\?datei=buchungen-2026\.json&amp;id=/);
  const journal = await zeigt(app, "/buecher?datei=buchungen-2026.json&zeige=journal", /Abschlussbuchung/, /Vom Programm berechnet/, /nicht im Ordner/);
  const ziel = new RegExp(`<a href="\\.(/beleg\\?[^"]*)" data-fremd>${name.replaceAll(".", "\\.")}</a>`).exec(journal)?.[1]?.replaceAll("&amp;", "&");
  assert.ok(ziel, beleg);
  await zeigt(app, ziel, new RegExp(`Beleg ${beleg.replaceAll(".", "\\.")}`));
});

test("Zwischenstand: heißt nicht Bilanz und nennt, was fehlt", async (t) => {
  const app = await starte(t, ordnerMit(GMBH), "2026-10-05");
  // Ohne Wunsch im laufenden Jahr der letzte volle Monat
  const text = await zeigt(app, "/buecher?datei=buchungen-2026.json", /Zwischenstand September 2026/, /keine Bilanz im Sinne des Gesetzes/, /Noch nicht enthalten Abschreibungen/, /Summe 2025: 43\.080,00 € 60\.827,00 €/, /Vorläufiges Ergebnis 2025: nicht bekannt 21\.257,00 €/, /Passt: Geld am 30\.09\.2026/);
  assert.match(text, /stand=2026-10"/);
  assert.doesNotMatch(text, /stand=2026-11"/);
  await zeigt(app, "/buecher?datei=buchungen-2026.json&stand=2026-10", /Vorläufig, der Monat läuft noch/);
  await zeigt(app, "/buecher?datei=buchungen-2026.json&stand=2026", /Vorläufig, das Jahr läuft noch/);
});

test("Umsatzsteuer: Was nicht passt, steht offen da, mit Betrag, Buchung und Beleg", async (t) => {
  const gmbh = lies("gmbh-2026.json");
  gmbh.umsatzsteuerjahr.voranmeldungen["2026-Q3"] = "0,00"; // Auf den Konten stehen -57,00
  gmbh.umsatzsteuerjahr.voranmeldungen["2026-Q4"] = "1558,00"; // Ohne Kennzahlen
  const app = await starte(t, ordnerMit({ ...GMBH, "buchungen-2026.json": gmbh }), "2027-01-10");
  const text = await zeigt(app, "/buecher?datei=buchungen-2026.json&zeige=umsatzsteuer", /2 Prüfungen passen nicht\./, /Voranmeldung 1\. Quartal 2026 Passt Was Betrag Laut Konten -19,00 € Nach den Buchungen zu melden Steuer 45,60 € , Vorsteuer 64,60 € -19,00 € Gemeldet Steuer 45,60 € , Vorsteuer 64,60 € -19,00 €/,
    /Voranmeldung 3\. Quartal 2026 Passt nicht .*?Gemeldet 0,00 € Ungeklärt 57,00 € Mögliche Ursachen/, /Voranmeldung 4\. Quartal 2026 Summe stimmt /, /Jahreserklärung 2026 Offen [^<]*?abgegebene Jahreserklärung ist damit nicht verglichen/, /Passt nicht: Zahlung Umsatzsteuer 3\. Quartal 2026/, /Offen: Zahlung Umsatzsteuer 4\. Quartal 2026/);
  assert.equal(text.match(/<details open>/g)?.length, 1);
  for (const seite of [text, (await app.seite("/buecher?datei=buchungen-2026.json")).text]) assert.equal(seite.match(/Zwei Fehler können sich aufheben/g)?.length, 1);
  assert.match(text, /Mögliche Ursachen[\s\S]*?<a href="\.\/buchung\?datei=buchungen-2026\.json/);
});

test("Überzogenes Konto: Hinweis statt Warnung, und der Auszug steht bei der Prüfung", async (t) => {
  const app = await starte(t, ordnerMit(GMBH), "2026-10-05");
  const mai = await zeigt(app, "/buecher?datei=buchungen-2026.json&stand=2026-05", /Hinweise .*?Das Geld auf Konto 1500 ist am 31\.05\.2026 im Minus: -/);
  assert.doesNotMatch(glatt(mai), /Passt nicht|verlass dich nicht/);
  await zeigt(app, "/buecher?datei=buchungen-2026.json", /Passt: Geld am 30\.09\.2026 .*? Beleg belege\/auszug-09\.pdf/);
});

test("Fehlt ein Wert zum 31.12., bleibt der Zwischenstand sichtbar", async (t) => {
  const angaben = lies("gmbh-abschluss-2026.json");
  for (const k of angaben.geldkonten) delete k.jahresende;
  const holding = lies("holding-2026.json");
  delete holding.jahresende;
  const app = await starte(t, ordnerMit({ "buchungen-2026.json": "gmbh-2026.json", "abschluss-2026.json": angaben, "h/holding-2026.json": holding }), "2026-10-05");
  await zeigt(app, "/buecher?datei=buchungen-2026.json&stand=2026", /Dafür gibt es kein Ergebnis/, /jahresende/, /Wähle dafür oben einen Monat/);
  await zeigt(app, "/buecher?datei=buchungen-2026.json&stand=2026-09", /60\.827,00 €/);
  await zeigt(app, "/datei?datei=h%2Fholding-2026.json", /lässt sich nicht auswerten/, /Der Abschluss geht noch nicht/);
  await zeigt(app, "/buecher?datei=h%2Fholding-2026.json&stand=2026-06", /163\.319,50 €/, /Vorläufiges Ergebnis [^€]*118\.972,00 €/);
});

test("Jahr der Gründung: keine Bücher, die Abschlussdatei geht an keine andere Firma", async (t) => {
  const gruendung = { "neu-2026.json": "gmbh-gruendung-2026.json", "neu-abschluss-2026.json": "gmbh-gruendung-abschluss-2026.json" };
  const app = await starte(t, ordnerMit({ ...gruendung, "h/holding.json": "holding-gruendung-2026.json", "zwei/gmbh.json": "gmbh-2026.json", "zwei/neu.json": "gmbh-gruendung-2026.json", "zwei/abschluss.json": "gmbh-gruendung-abschluss-2026.json" }), "2027-01-10");
  for (const datei of ["neu-2026.json", "h%2Fholding.json"]) {
    assert.equal((await app.seite(`/buecher?datei=${datei}`)).status, 404, datei);
    assert.doesNotMatch((await app.seite(`/datei?datei=${datei}`)).text, /buecher\?/, datei);
  }
  await zeigt(app, "/buecher?datei=zwei%2Fgmbh.json", /könnte zu mehreren Buchungsdateien gehören/);
});

test("Jahr nach der Gründung: Die App sagt nicht, dass Dateien fehlen", async (t) => {
  const holding = lies("holding-gruendung-2026.json");
  const erstes = berechneHolding(leseHolding(JSON.stringify(holding)));
  Object.assign(holding, { jahr: 2027, gruendung: undefined, vorjahr: { ...erstes.folgejahr.vorjahr, feststellung: "2027-05-03" }, vorgaenge: [] });
  holding.beteiligungen[0].anteilJahresbeginn = "5";
  holding.ebilanz.vorjahrBeginn = "2026-08-03";
  holding.jahresende.rueckstellungAbschluss = "0,00";
  const [buchungen, angaben] = [lies("gmbh-gruendung-2026.json"), lies("gmbh-gruendung-abschluss-2026.json")];
  const gmbh = berechneGmbh(leseBuchhaltung(JSON.stringify(buchungen)).buchhaltung, leseAbschlussangaben(JSON.stringify(angaben)));
  const neu = { ...buchungen, jahr: 2027, firma: { ...buchungen.firma, voranmeldung: "monat" }, buchungen: [buchungen.buchungen.find((b: { id: string }) => b.id === "g01"), { ...buchungen.buchungen.find((b: { id: string }) => b.id === "e02"), zahlungsdatum: "2027-01-10" }] };
  const abschluss = {
    ...angaben, jahr: 2027, gruendung: undefined, ebilanz: { ...angaben.ebilanz, vorjahrBeginn: "2026-04-10" }, vorjahr: { ...gmbh.folgejahr.vorjahr, steuernErledigt: false }, geldkonten: [{ name: "Geschäftskonto", jahresende: "47600,00" }], // 41.650 + 5.950
    rueckstellungen: [{ name: "Jahresabschluss", art: "uebrige", vorjahr: "1500,00", verbraucht: "0,00", aufgeloest: "0,00", jahresende: "1500,00" }],
  };
  // Eine Schätzung aus dem Jahr der Gründung geht hier nicht ein.
  const geschaetzt = { ...angaben, schaetzungen: [{ felder: ["vorraete"], grund: "Inventur fehlt noch", grundlage: "Zählung im Regal", ersetztDurch: "Inventurliste" }] };
  const app = await starte(t, ordnerMit({ "h/holding-2026.json": "holding-gruendung-2026.json", "h/holding-2027.json": holding, "g/b-2026.json": buchungen, "g/a-2026.json": geschaetzt, "g/b-2027.json": neu, "g/a-2027.json": abschluss }), "2028-01-10");
  for (const datei of ["h%2Fholding-2027.json", "g%2Fb-2027.json"]) {
    const text = await zeigt(app, `/buecher?datei=${datei}`, /Offen: Anfang 2027 gleich Schluss 2026 Nicht geprüft: 2026 ist das Jahr der Gründung\. Bücher gibt es dafür noch nicht/);
    assert.doesNotMatch(text, /Die Dateien für 2026 sind nicht dabei|Vorjahr passt nicht|Geschätzte Angaben/, datei);
  }
  await zeigt(await starte(t, ordnerMit({ "holding-2027.json": holding }), "2028-01-10"), "/buecher?datei=holding-2027.json", /Die Dateien für 2026 sind nicht dabei/);
});

test("Geschätzte Angaben der Abschlussdatei stehen auf jeder Seite der Bücher", async (t) => {
  const angaben = lies("gmbh-abschluss-2026.json");
  angaben.schaetzungen = [{ felder: ["vorraete"], grund: "Inventur fehlt noch", grundlage: "Zählung im Regal", ersetztDurch: "Inventurliste" }];
  const app = await starte(t, ordnerMit({ "buchungen-2026.json": "gmbh-2026.json", "abschluss-2026.json": angaben }), "2027-01-10");
  for (const zeige of ["uebersicht", "journal", "belege"]) await zeigt(app, `/buecher?datei=buchungen-2026.json&zeige=${zeige}`, /Geschätzte Angaben Vorläufig.*abschluss-2026\.json.*Inventur fehlt noch/);
  await zeigt(app, "/konto?datei=buchungen-2026.json&konto=1500", /Geschätzte Angaben Vorläufig/);
});

test("Die App rät nicht, welche Abschlussdatei gilt", async (t) => {
  const kein = /Dafür gibt es kein Ergebnis/;
  const ohne = await starte(t, ordnerMit({ "b.json": "gmbh-2026.json", "a.json": "gmbh-abschluss-2025.json" }), "2027-01-10");
  await zeigt(ohne, "/buecher?datei=b.json", kein, /Es fehlt die Abschlussdatei für 2026/);
  const zwei = await starte(t, ordnerMit({ "b.json": "gmbh-2026.json", "a1.json": "gmbh-abschluss-2026.json", "a2.json": "gmbh-abschluss-2026.json" }), "2027-01-10");
  await zeigt(zwei, "/buecher?datei=b.json", kein, /mehrere Abschlussdateien: a1\.json, a2\.json/);
  const andere = lies("gmbh-2026.json");
  andere.firma.name = "Andere GmbH (erfunden)";
  const firmen = await starte(t, ordnerMit({ "b1.json": "gmbh-2026.json", "b2.json": andere, "a.json": "gmbh-abschluss-2026.json" }), "2027-01-10");
  for (const b of ["b1.json", "b2.json"]) await zeigt(firmen, `/buecher?datei=${b}`, kein, /könnte zu mehreren Buchungsdateien gehören/);
  const getrennt = await starte(t, ordnerMit({ "x/b.json": "gmbh-2026.json", "x/a.json": "gmbh-abschluss-2026.json", "y/b.json": andere, "y/a.json": "gmbh-abschluss-2026.json" }), "2027-01-10");
  await zeigt(getrennt, "/buecher?datei=x%2Fb.json", /58\.865,00 €/, /stammen aus a\.json im Ordner [^ ]+\/x \./);
});

test("Die Abschlussdatei einer anderen Firma wird nie still genommen", async (t) => {
  const kein = /Dafür gibt es kein Ergebnis/;
  const b = lies("gmbh-2026.json");
  b.firma.name = "Andere GmbH (erfunden)";
  const mit = (aendere: (d: ReturnType<typeof lies>) => void): object => { const d = lies("gmbh-2026.json"); aendere(d); return d; };
  const steuerFalsch = mit((d) => { d.buchungen[0].steuer = "381,00"; });
  const fall = async (dateien: Record<string, string | object>, ...muster: RegExp[]): Promise<void> => { await zeigt(await starte(t, ordnerMit(dateien), "2027-01-10"), `/buecher?datei=${encodeURIComponent(Object.keys(dateien).find((n) => n.endsWith("b.json")) ?? "")}`, ...muster); };
  // Firma A ist fehlerhaft, Firma B hat noch keine Abschlussdatei: im selben Ordner und in eigenen Ordnern
  const mehrere = /könnte zu mehreren Buchungsdateien gehören: .*Nicht auswerten lässt sich: a\.json\./;
  await fall({ "b.json": b, "a.json": steuerFalsch, "abschluss.json": "gmbh-abschluss-2026.json" }, kein, mehrere);
  await fall({ "b.json": b, "a.json": mit((d) => { delete d.jahr; }), "abschluss.json": "gmbh-abschluss-2026.json" }, kein, mehrere);
  await fall({ "b.json": b, "a.json": '{ "format": "steuern-buchungen/1", "jahr": 2026,', "abschluss.json": "gmbh-abschluss-2026.json" }, kein, mehrere);
  const anderswo = /In einem anderen Ordner liegt: A\/abschluss\.json\. Die App nimmt sie nicht/;
  await fall({ "B/b.json": b, "A/a.json": steuerFalsch, "A/abschluss.json": "gmbh-abschluss-2026.json" }, kein, anderswo);
  await fall({ "b.json": b, "A/a.json": steuerFalsch, "A/abschluss.json": "gmbh-abschluss-2026.json" }, kein, anderswo);
  // Firma A hat nur die Abschlussdatei
  await fall({ "B/b.json": b, "A/abschluss.json": "gmbh-abschluss-2026.json" }, kein, anderswo);
  // Die eigene Abschlussdatei ist fehlerhaft, daneben liegt eine fremde
  await fall({ "b.json": b, "x.json": '{ "format": "steuern-abschluss/1", "jahr": 2026,', "y.json": "gmbh-abschluss-2026.json" }, kein, /mehrere Abschlussdateien: x\.json, y\.json/);
  const unlesbar = ordnerMit({ "b.json": b, "abschluss.json": "gmbh-abschluss-2026.json" });
  writeFileSync(join(unlesbar, "a.json"), Buffer.from('{"jahr": 2026, "firma": "M\xfcller"}', "latin1"));
  await zeigt(await starte(t, unlesbar, "2027-01-10"), "/buecher?datei=b.json", kein, /nicht lesen lassen: a\.json/);
  writeFileSync(join(unlesbar, "a.json"), Buffer.from('\ufeff{"format": "steuern-buchungen/1", "text": "Müller"}', "utf16le"));
  await zeigt(await starte(t, unlesbar, "2027-01-10"), "/buecher?datei=b.json", kein, /nicht lesen lassen: a\.json/);
  // Ohne erkennbares Format, aber mit unseren Feldern: Die Zeile fehlt, ist vertippt, oder das JSON ist kaputt. Jede kann zu einer zweiten Firma gehören.
  const { format: _, ...ohneZeile } = lies("gmbh-2026.json");
  const { format: _a, ...ohneAbschluss } = lies("gmbh-abschluss-2026.json");
  for (const a of [ohneZeile, { ...ohneZeile, format: "steurn-buchungen/1" }, { ...ohneZeile, fromat: "steuern-buchungen/1" }, { format: "steurn-abschluss/1" }, ohneAbschluss, { jahr: 2026, firma: { name: "Erfunden" } },
    JSON.stringify(ohneZeile).slice(0, 300), JSON.stringify(ohneAbschluss).slice(0, 120), "{ jahr: 2026, buchungen: ["]) {
    await fall({ "b.json": b, "a.json": a, "abschluss.json": "gmbh-abschluss-2026.json" }, kein, /Ob die Abschlussdatei abschluss\.json zu b\.json gehört, ist nicht sicher\. Ohne erkennbares Format: a\.json\./);
  }
  await fall({ "b.json": b, "x.json": ohneZeile }, kein, /Es fehlt die Abschlussdatei für 2026\..*Ohne erkennbares Format: x\.json/);
  await fall({ "b.json": b, "abschluss.json": "gmbh-abschluss-2026.json", "A/a.json": ohneZeile }, /58\.865,00 €/);
  // Ein Beleg, der wie ein anderes Format heißt, macht aus der Buchungsdatei der anderen Firma keine fremde Datei.
  for (const beleg of ["steuern-bescheid/2026.pdf", "steuern-holding/2026.pdf", "steuern-anteilstausch/1", "steuern-akte/2026.pdf"]) {
    const a = mit((d) => { d.buchungen[0].steuer = "381,00"; d.buchungen[0].beleg = beleg; });
    const { format: _f, ...ohne } = a as Record<string, unknown>;
    for (const [inhalt, muster] of [[a, mehrere], [JSON.stringify(a).slice(0, -1), mehrere], [ohne, /nicht sicher\. Ohne erkennbares Format: a\.json/], [`{ "beleg": "${beleg}", "buchungen": [`, kein]] as const) {
      await fall({ "b.json": b, "a.json": inhalt, "abschluss.json": "gmbh-abschluss-2026.json" }, kein, muster);
    }
    await fall({ "b.json": b, "buchungen-a.json": JSON.stringify(ohne).slice(0, -1), "abschluss.json": "gmbh-abschluss-2026.json" }, kein, /könnte zu mehreren Buchungsdateien gehören/);
  }
  // Fremde Dateien ohne unsere Felder sperren nichts, auch nicht leer, kaputt, mit unserem Dateinamen oder in anderer Kodierung.
  const paypal = { transaction_details: [{ transaction_info: { transaction_id: "ERFUNDEN1", transaction_amount: { currency_code: "EUR", value: "-12.50" }, transaction_note: "Firma Müller, Jahr 2026" } }] };
  const fremd = ordnerMit({ "b.json": b, "abschluss.json": "gmbh-abschluss-2026.json", "paypal.json": paypal, "buchungen-paypal.json": paypal, "halb.json": JSON.stringify(paypal).slice(0, 90), "leer.json": "", "buchungen-leer.json": "", "x1.json": {}, "x2.json": "[]", "x3.json": "null", "x4.json": "kein JSON", "x5.json": '{ "format": "steuern-offenlegung/1", "jahr": 2026, "firma": "Erfunden",' });
  writeFileSync(join(fremd, "latin1.json"), Buffer.from('{"note": "M\xfcller"}', "latin1"));
  const app = await starte(t, fremd, "2027-01-10");
  await zeigt(app, "/buecher?datei=b.json", /58\.865,00 €/, /stammen aus abschluss\.json/);
  await zeigt(app, "/", /anderes Format und werden nicht gezeigt: [^.]*halb\.json, latin1\.json, leer\.json, paypal\.json/);
  // Kontoangaben und Auszüge liegen laut Anleitung neben der Buchungsdatei. Sie enthalten das Feld „buchungen“, auch kaputt sperren sie nichts.
  const neben = (pfad: string): string => readFileSync(new URL(`../../cli/beispiel/${pfad}`, import.meta.url), "utf8");
  const angaben = neben("abgabe/konto-2026.json");
  const stripe = { format: "stripe-rechnungen/1", rechnungen: [{ nummer: "E-1", buchungen: [] }] };
  await fall({ "b.json": b, "abschluss.json": "gmbh-abschluss-2026.json", "konto-2026.json": angaben, "konto-halb.json": angaben.slice(0, 200), "kreditkarte.json": neben("konto/kreditkarte-2026-03.json"), "stripe-rechnungen-2026-03.json": stripe }, /58\.865,00 €/, /stammen aus abschluss\.json/);
  // Was klar etwas anderes ist, stört nicht: andere Jahre, andere Rechtsform, eigene Ordner
  const ok = [/58\.865,00 €/, /stammen aus abschluss\.json/];
  await fall({ "b.json": b, "abschluss.json": "gmbh-abschluss-2026.json", "a.json": mit((d) => { d.jahr = 2025; }), "c.json": mit((d) => { d.firma.rechtsform = "freiberufler"; d.buchungen[0].steuer = "381,00"; }), "A/a.json": steuerFalsch, "A/abschluss.json": "gmbh-abschluss-2026.json" }, ...ok);
});

test("Passt das Vorjahr nicht, steht das oben, und der Vergleich nutzt die Anfangswerte", async (t) => {
  const angaben = lies("gmbh-abschluss-2025.json");
  angaben.hebesatz = 400;
  const app = await starte(t, ordnerMit({ ...GMBH, "buchungen-2025.json": "gmbh-2025.json", "abschluss-2025.json": angaben }), "2027-01-10");
  const text = await zeigt(app, "/buecher?datei=buchungen-2026.json", /Vorjahr passt nicht/, /Schluss 2025/, /58\.865,00 €/, /2025: nicht bekannt/);
  assert.ok(text.indexOf("Vorjahr passt nicht") < text.indexOf("<h2>Vermögen</h2>"));
});

test("Falscher Kontostand: Warnung auf jeder Ansicht", async (t) => {
  const angaben = lies("gmbh-abschluss-2026.json");
  angaben.geldkonten[0].staende[0].betrag = "48.071,00".replace(".", "");
  const app = await starte(t, ordnerMit({ "b.json": "gmbh-2026.json", "a.json": angaben }), "2026-10-05");
  for (const zeige of ["uebersicht", "saldenliste", "journal", "belege", "umsatzsteuer"]) await zeigt(app, `/buecher?datei=b.json&zeige=${zeige}`, /Eine Prüfung passt nicht\./);
  await zeigt(app, "/buecher?datei=b.json", /Passt nicht: Geld am 30\.09\.2026 .*? Unterschied 1,00 €/);
});

test("Unbekannte Werte in der Adresse ergeben 404, andere Firmen haben keine Bücher", async (t) => {
  const app = await starte(t, ordnerMit({ "gmbh-2026.json": "gmbh-2026.json", "gmbh-abschluss-2026.json": "gmbh-abschluss-2026.json", "atelier-2026.json": "atelier-2026.json" }), "2027-01-10");
  for (const p of ["stand=2025", "stand=2026-13", "stand=2026-9", "stand=__proto__", "zeige=constructor", "zeige=x"]) assert.equal((await app.seite(`/buecher?datei=gmbh-2026.json&${p}`)).status, 404, p);
  for (const k of ["", "9999", "__proto__", "<script>"]) assert.equal((await app.seite(`/konto?datei=gmbh-2026.json&konto=${encodeURIComponent(k)}`)).status, 404, k);
  assert.equal((await app.seite("/buecher?datei=atelier-2026.json")).status, 404);
  assert.doesNotMatch((await app.seite("/datei?datei=atelier-2026.json")).text, /buecher/);
});

test("Die Buchung nennt ihre Buchungssätze, Belege der Abschlussdatei gelten nicht als ungebucht", async (t) => {
  const beleg = (lies("gmbh-abschluss-2026.json").darlehen as { beleg?: string }[]).find((d) => d.beleg)?.beleg ?? "";
  const app = await starte(t, ordnerMit({ ...GMBH, [beleg]: "Erfunden", "vergessen.txt": "Erfunden" }), "2027-01-10");
  const id = lies("gmbh-2026.json").buchungen[0].id as string;
  await zeigt(app, `/buchung?datei=buchungen-2026.json&id=${id}`, /Buchungssätze In den Büchern für 2026/, /\d{4} an \d{4}/);
  const offen = await zeigt(app, "/offen?datei=buchungen-2026.json", /vergessen\.txt/);
  assert.ok(beleg !== "" && !offen.includes(beleg), beleg);
});

test("Fremder Text bleibt auf allen Seiten der Bücher Text", async (t) => {
  const boese = `"><script>alert(1)</script>`;
  const buchungen = lies("gmbh-2026.json");
  for (const b of buchungen.buchungen) { b.text = boese + b.text; b.beleg = boese; }
  const angaben = lies("gmbh-abschluss-2026.json");
  for (const d of angaben.darlehen) d.beleg = boese;
  const seiten = await alleSeiten(await starte(t, ordnerMit({ "b.json": buchungen, "a.json": angaben }), "2026-02-10"));
  assert.ok([...seiten.keys()].some((p) => p.startsWith("/konto")));
  for (const [pfad, text] of seiten) assert.doesNotMatch(text, /<script/, pfad);
});
