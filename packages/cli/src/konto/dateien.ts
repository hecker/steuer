/** Liest die Auszüge von der Festplatte und reicht sie an den Rechenkern weiter. Verändert keine Datei. */
import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";
import { KEINE_ANGABEN, type Kontoabgleich, type Kontoangaben, type Kontoauszug, SteuernFehler, gleicheKontoAb, leseAuszugsdatei, leseBuchhaltung, leseKontoangaben } from "@steuern/rechenkern";
import { Lesefehler, ausFreigabe, eingabepfad } from "@steuern/umgebung";
import { leseCamt } from "./camt.ts";
import { leseCsv } from "./csv.ts";
import { istXlsx, leseXlsx } from "./xlsx.ts";
import { HOECHSTENS_ZWECK, saeubere, zuLang } from "./text.ts";

/** Die Deutsche Kreditwirtschaft empfiehlt höchstens 20 MB je CAMT-Datei (Anlage 3, Version 26.11, Kapitel 7). */
export const HOECHSTENS_BYTES = 20 * 1024 * 1024;

export function bytes(datei: string): Uint8Array {
  try {
    const frei = ausFreigabe(datei, HOECHSTENS_BYTES);
    if (frei) return frei;
  } catch (fehler) {
    if (fehler instanceof Lesefehler) throw new SteuernFehler(`„${saeubere(datei, 80)}“: ${fehler.message}`);
    throw fehler;
  }
  const pfad = eingabepfad(datei);
  let groesse: number;
  try {
    const s = statSync(pfad);
    if (!s.isFile()) throw new SteuernFehler(`„${pfad}“ ist keine Datei. Bitte jeden Auszug einzeln mit --auszug angeben.`);
    groesse = s.size;
  } catch (fehler) {
    if (fehler instanceof SteuernFehler) throw fehler;
    throw new SteuernFehler(`Die Datei „${pfad}“ lässt sich nicht lesen. Gibt es sie?`);
  }
  if (groesse > HOECHSTENS_BYTES) throw new SteuernFehler(`Die Datei „${pfad}“ ist größer als 20 MB. Bitte für kürzere Zeiträume herunterladen.`);
  if (groesse === 0) throw new SteuernFehler(`Die Datei „${pfad}“ ist leer.`);
  try {
    return readFileSync(pfad);
  } catch {
    throw new SteuernFehler(`Die Datei „${pfad}“ lässt sich nicht lesen.`);
  }
}

function utf8(inhalt: Uint8Array, quelle: string): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(inhalt);
  } catch {
    throw new SteuernFehler(`${quelle}: Die Datei ist nicht als UTF-8 gespeichert.`);
  }
}

/** Auch ein übertragener Auszug enthält Texte von Fremden. */
function ausJson(text: string, quelle: string): Kontoauszug {
  const a = leseAuszugsdatei(text.replace(/^\uFEFF/, ""), quelle);
  const umsaetze = a.umsaetze.map((u) => ({ ...u, name: saeubere(u.name, 300), zweck: saeubere(u.zweck), gegenkonto: u.gegenkonto === null ? null : saeubere(u.gegenkonto, 40) }));
  const gekuerzt = a.umsaetze.filter((u) => u.zweck.length > HOECHSTENS_ZWECK).length;
  return { ...a, konto: saeubere(a.konto, 80), umsaetze, hinweise: [...a.hinweise, ...zuLang(quelle, gekuerzt)] };
}

function auszuege(datei: string, angaben: Kontoangaben): Kontoauszug[] {
  const quelle = saeubere(basename(datei), 80);
  const inhalt = bytes(datei);
  const anfang = new TextDecoder("latin1").decode(inhalt.subarray(0, 200)).replace(/^ï»¿/, "").trimStart();
  // So beginnen die alten Excel-Dateien (.xls) und solche mit Passwort.
  if (anfang.startsWith("\u00d0\u00cf\u0011\u00e0")) throw new SteuernFehler(`${quelle}: Das ist eine alte Excel-Datei (.xls) oder eine mit Passwort. Bitte in Excel ohne Passwort als .xlsx speichern.`);
  if (istXlsx(inhalt)) {
    if (angaben.excel === null) throw new SteuernFehler(`${quelle}: Das ist eine Excel-Datei. Beschreibe ihre Spalten unter „excel“ und gib die Datei mit --angaben an. Das Programm rät sie nicht. Anleitung: docs/kontoabgleich.md`);
    return [leseXlsx(inhalt, angaben.excel, quelle)];
  }
  if (anfang.startsWith("PK\u0003\u0004")) throw new SteuernFehler(`${quelle}: Das ist eine ZIP-Datei. Bitte zuerst entpacken und die Dateien darin angeben.`);
  if (anfang.startsWith("%PDF")) throw new SteuernFehler(`${quelle}: PDF wird nicht gelesen. Bitte bei der Bank als CAMT.053, CSV oder Excel herunterladen. Gibt es nur ein PDF, lass es in eine Datei übertragen, die das Programm prüft. Anleitung: docs/auszugsdatei.md`);
  if (/^(\{1:|:20:)/.test(anfang)) throw new SteuernFehler(`${quelle}: Das sieht nach MT940 aus und wird nicht unterstützt. Bitte bei der Bank als CAMT.053, CSV oder Excel herunterladen.`);
  if (anfang.startsWith("<")) return leseCamt(utf8(inhalt, quelle), quelle);
  if (anfang.startsWith("{")) return [ausJson(utf8(inhalt, quelle), quelle)];
  if (angaben.csv === null) {
    throw new SteuernFehler(`${quelle}: Das ist kein CAMT.053. Ist es eine CSV-Datei, beschreibe ihre Spalten unter „csv“ und gib die Datei mit --angaben an. Das Programm rät sie nicht. Anleitung: docs/kontoabgleich.md`);
  }
  return [leseCsv(inhalt, angaben.csv, quelle)];
}

export function gleicheDateienAb(buchungen: string, dateien: readonly string[], angabendatei: string | undefined): Kontoabgleich {
  const { buchhaltung, hinweise } = leseBuchhaltung(buchungen);
  const angaben = angabendatei === undefined ? KEINE_ANGABEN : leseKontoangaben(utf8(bytes(angabendatei), saeubere(basename(angabendatei), 80)));
  const ergebnis = gleicheKontoAb(buchhaltung, dateien.flatMap((d) => auszuege(d, angaben)), angaben);
  const namen = new Set(dateien.map((d) => saeubere(basename(d), 80)));
  for (const { datei } of [...(angaben.csv?.auszuege ?? []), ...(angaben.excel?.auszuege ?? [])]) {
    if (!namen.has(saeubere(datei, 80))) ergebnis.hinweise.push(`Unter „auszuege“ steht „${saeubere(datei, 80)}“, diese Datei ist hier nicht dabei. Ihre Kontostände sind nicht geprüft. Ist der Name richtig geschrieben?`);
  }
  ergebnis.hinweise.push(...hinweise);
  return ergebnis;
}
