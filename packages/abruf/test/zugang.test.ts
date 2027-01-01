/** Schlüsselbund und Aufruf. Der echte Schlüsselbund kommt nur in der CI unter macOS und Windows dran, nie auf einem Rechner mit eigenen Einträgen. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { Aufruffehler } from "../src/befehl.ts";
import { type Rufe, schluesselbund } from "../src/schluesselbund.ts";
import { QONTO_SCHLUESSEL, STRIPE_SCHLUESSEL, bundMit, ordner, qonto, welt } from "./hilfe.ts";

/** Ein Schlüsselbund im Speicher, der sich wie das Programm des Systems verhält. */
function nachgebaut(plattform: "darwin" | "linux" | "win32") {
  const aufrufe: { programm: string; args: readonly string[]; eingabe: string }[] = [];
  let eintrag: string | null = null;
  const rufe: Rufe = (programm, args, eingabe) => {
    aufrufe.push({ programm, args, eingabe });
    const skript = plattform === "win32" ? Buffer.from(args.at(-1) ?? "", "base64").toString("utf16le").split("\n").at(-1) ?? "" : `${args[0]} ${eingabe}`;
    const fehlt = { code: plattform === "linux" ? 1 : 44, ausgabe: "" };
    if (/Schreibe|^store|^-i add-/.test(skript)) {
      eintrag = plattform === "darwin" ? /-w (\S+)\n$/.exec(eingabe)![1]! : eingabe.trim();
      return { code: 0, ausgabe: "" };
    }
    if (/Loesche|^clear|^delete/.test(skript)) {
      eintrag = null;
      return { code: 0, ausgabe: "" };
    }
    return eintrag === null ? fehlt : { code: 0, ausgabe: plattform === "darwin" ? `${eintrag}\n` : eintrag };
  };
  return { aufrufe, bund: schluesselbund(plattform, rufe) };
}

test("Schlüsselbund je System: schreiben, lesen, löschen, und der Schlüssel steht nie in den Angaben eines Befehls", () => {
  for (const plattform of ["darwin", "linux", "win32"] as const) {
    const { aufrufe, bund } = nachgebaut(plattform);
    assert.equal(bund.lies("qonto"), null);
    bund.schreibe("qonto", QONTO_SCHLUESSEL);
    assert.equal(bund.lies("qonto"), QONTO_SCHLUESSEL);
    assert.equal(bund.loesche("qonto"), true);
    assert.equal(bund.loesche("qonto"), false);
    for (const { args } of aufrufe) {
      const klar = args.map((a) => a + Buffer.from(a, "base64").toString("utf16le")).join(" ");
      assert.ok(!klar.includes("geheim0erfunden"), plattform);
    }
  }
});

test("Schlüsselbund gesperrt oder nicht da: klare Meldung, kein Ausweichen auf eine Datei", () => {
  for (const plattform of ["darwin", "linux", "win32"] as const) {
    for (const code of [null, 36]) assert.throws(() => schluesselbund(plattform, () => ({ code, ausgabe: "" })).lies("qonto"), /Schlüsselbund lässt sich nicht öffnen/);
  }
  assert.throws(() => schluesselbund("aix"), /kennt das Programm keinen Schlüsselbund/);
  // Ein Zeilenumbruch wäre ein zweiter Befehl für „security -i“.
  assert.throws(() => nachgebaut("darwin").bund.schreibe("qonto", "abcdefgh\ndelete-keychain"), /enthält Zeichen/);
});

test("Echter Schlüsselbund", { skip: !process.env["CI"] || process.platform === "linux" ? "nur in der CI unter macOS und Windows" : false }, () => {
  const bund = schluesselbund();
  const dienst = `test-${process.pid}`;
  assert.equal(bund.lies(dienst), null);
  try {
    bund.schreibe(dienst, QONTO_SCHLUESSEL);
    bund.schreibe(dienst, `${QONTO_SCHLUESSEL}2`);
    assert.equal(bund.lies(dienst), `${QONTO_SCHLUESSEL}2`);
  } finally {
    bund.loesche(dienst);
  }
  assert.equal(bund.lies(dienst), null);
});

test("Zugang: Eingabe im Terminal, ohne Verbindung, ohne den Schlüssel in der Ausgabe", async () => {
  const antworten = ["firma-erfunden-1 ", "geheim0erfunden0qonto", STRIPE_SCHLUESSEL];
  const bund = bundMit({});
  const { starte, anfragen } = welt([], { bund: () => bund, frage: async () => antworten.shift() ?? "" });
  const ausgaben = [await starte("zugang", "qonto"), await starte("zugang", "stripe")];
  assert.deepEqual([...bund.inhalt], [["qonto", QONTO_SCHLUESSEL], ["stripe", STRIPE_SCHLUESSEL]]);
  assert.doesNotMatch(ausgaben.join(), /geheim0|firma-erfunden/);
  assert.match(await starte("zugang", "qonto", "--loeschen"), /entfernt/);
  assert.equal(bund.inhalt.has("qonto"), false);
  assert.equal(anfragen.length, 0);
});

test("Zugang: kein Mensch am Terminal, Schlüssel mit allen Rechten oder aus dem Testmodus: nichts gespeichert", async () => {
  const bund = bundMit({});
  await assert.rejects(welt([], { bund: () => bund }).starte("zugang", "stripe"), /gibt ein Mensch selbst im Terminal ein/);
  for (const falsch of ["sk_live_erfunden", "rk_test_erfunden", "pk_live_erfunden", ""]) {
    await assert.rejects(welt([], { bund: () => bund, frage: async () => falsch }).starte("zugang", "stripe"), (f: Error) => /kein eingeschränkter Schlüssel/.test(f.message) && (falsch === "" || !f.message.includes(falsch)));
  }
  assert.equal(bund.inhalt.size, 0);
});

test("Ohne vollständigen Befehl, ohne Schlüssel oder für einen laufenden Monat: keine Verbindung", async () => {
  const ziel = ordner();
  const { starte, anfragen } = welt([qonto([])]);
  assert.match(await starte(), /Nur die beiden letzten Befehle gehen ins Netz/);
  assert.match(await starte("--hilfe"), /Aufruf/);
  for (const args of [["qonto"], ["qonto", "--ziel", ziel], ["bank", "--von", "2026-01", "--ziel", ziel], ["qonto", "stripe", "--von", "2026-01", "--ziel", ziel], ["qonto", "--von", "2026-13", "--ziel", ziel], ["qonto", "--von", "2026-03", "--bis", "2026-02", "--ziel", ziel], ["qonto", "--von", "2025-01", "--bis", "2026-01", "--ziel", ziel], ["qonto", "--schluessel", STRIPE_SCHLUESSEL], ["zugang", "qonto", STRIPE_SCHLUESSEL]]) {
    await assert.rejects(starte(...args), (f: Error) => f instanceof Aufruffehler && !f.message.includes(STRIPE_SCHLUESSEL), args.join(" "));
  }
  // Heute ist der 10.07.2026: Juni geht, Juli nicht.
  await assert.rejects(starte("qonto", "--von", "2026-07", "--ziel", ziel), /noch nicht zu Ende/);
  await assert.rejects(welt([], { bund: () => bundMit({}) }).starte("qonto", "--von", "2026-01", "--ziel", ziel), /kein Schlüssel für Qonto/);
  assert.equal(anfragen.length, 0);
  // In Deutschland ist es schon der 1. Juli, in Weltzeit noch der 30. Juni.
  const nachts = welt([qonto([])], { jetzt: () => new Date("2026-06-30T22:05:00Z") });
  await nachts.starte("qonto", "--von", "2026-06", "--ziel", ziel);
  assert.ok(nachts.anfragen.length > 0);
});

test("Für ein KI-Programm ohne Terminal gesperrt", async () => {
  process.env["STEUERN_NUR_ORDNER"] = ordner();
  try {
    const { starte, anfragen } = welt([qonto([])]);
    await assert.rejects(starte("qonto", "--von", "2026-01", "--ziel", ordner()), /darf nichts aus dem Netz holen/);
    assert.equal(anfragen.length, 0);
  } finally {
    delete process.env["STEUERN_NUR_ORDNER"];
  }
});
