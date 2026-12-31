import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  SteuernFehler, berechneEuer, berechneHolding, berechneSondervorauszahlung, berechneVoranmeldung, berechneZusammenfassendeMeldung,
  bestimmeVoranmeldungspflicht, leseBuchhaltung, leseHolding, saldenlisteCsv,
} from "@steuern/rechenkern";
import { eingabepfad, ermittleStand, fehlerhaftText, standText } from "@steuern/umgebung";
import { euerText, fristenText, sondervorauszahlungText, umfangText, voranmeldungText, zmText } from "./ausgabe.ts";
import { holdingText } from "./ausgabe-holding.ts";

const HILFE = `Aufruf:
  pnpm steuern pruefen <datei>
  pnpm steuern ustva   <datei> --zeitraum 2026-Q1 [--json]
  pnpm steuern fristen <datei> [--json]
  pnpm steuern sondervorauszahlung <datei> [--json]
  pnpm steuern zm      <datei> --zeitraum 2026-Q1 [--json]
  pnpm steuern euer    <datei> [--json]
  pnpm steuern holding <datei> [--json | --saldenliste]
  pnpm steuern umfang                      was unterstützt ist und was nicht

Zeitraum: 2026-03 für einen Monat, 2026-Q1 für ein Quartal.
fristen: Meldung je Monat oder Quartal, mit allen Abgabetagen des Jahres.
sondervorauszahlung: Betrag für die Dauerfristverlängerung ab 2027.
zm: Zusammenfassende Meldung für Umsätze in andere EU-Länder, mit eigener Frist.
--saldenliste: Konten mit Salden als CSV für ein E-Bilanz-Programm.
Das Format der Buchungsdatei steht in docs/buchungsdatei.md, das der Holdingdatei in docs/holdingdatei.md.
`;

const stand = ermittleStand();
/** Steht unter jeder Ausgabe, bei --json als „programm“. */
const FUSS = `${standText(stand)}\n${stand.fehlerhaft ? `ACHTUNG: ${fehlerhaftText(stand.fehlerhaft)}\n` : ""}`;
const alsJson = (ergebnis: object): string => `${JSON.stringify({ programm: stand, ...ergebnis }, null, 2)}\n`;

class Aufruffehler extends Error {}

function heute(): string {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

function lies(datei: string): string {
  const pfad = eingabepfad(datei);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(pfad));
  } catch (fehler) {
    const grund = fehler instanceof TypeError ? "Sie ist nicht als UTF-8 gespeichert." : "Gibt es sie?";
    throw new SteuernFehler(`Die Datei „${pfad}“ lässt sich nicht lesen. ${grund}`);
  }
}

function argumente(args: string[]) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: { zeitraum: { type: "string" }, json: { type: "boolean", default: false }, saldenliste: { type: "boolean", default: false }, hilfe: { type: "boolean", short: "h", default: false } },
    });
  } catch (fehler) {
    throw new Aufruffehler(fehler instanceof Error ? fehler.message : String(fehler));
  }
}

const VORLAEUFIG = "Der Zeitraum ist noch nicht vorbei. Das Ergebnis ist vorläufig.";

function holding(inhalt: string, { json, saldenliste }: { json: boolean; saldenliste: boolean }): string {
  const abschluss = berechneHolding(leseHolding(inhalt));
  if (saldenliste) {
    process.stderr.write(FUSS); // Das E-Bilanz-Programm liest nur Konten, eine weitere Zeile würde es stören.
    return saldenlisteCsv(abschluss.saldenliste);
  }
  if (heute() <= `${abschluss.jahr}-12-31`) abschluss.hinweise.unshift(VORLAEUFIG);
  return json ? alsJson(abschluss) : holdingText(abschluss) + FUSS;
}

function starte(args: string[]): string {
  const { values, positionals } = argumente(args);
  if (values.hilfe || positionals.length === 0) return `${HILFE}\n${FUSS}`;
  const [befehl, datei, ...rest] = positionals;
  if (befehl === "umfang" && args.length === 1) return `${umfangText()}\n${FUSS}`;
  if (!["pruefen", "ustva", "zm", "fristen", "sondervorauszahlung", "euer", "holding"].includes(befehl ?? "")) throw new Aufruffehler(`Unbekannter Befehl „${befehl}“.`);
  if (!datei) throw new Aufruffehler("Die Buchungsdatei fehlt.");
  if (rest.length > 0) throw new Aufruffehler(`Zu viele Angaben: ${rest.join(" ")}. Pfade mit Leerzeichen in Anführungszeichen setzen.`);
  const mitZeitraum = befehl === "ustva" || befehl === "zm";
  if (mitZeitraum && !values.zeitraum) throw new Aufruffehler("Bitte den Zeitraum angeben, z. B. --zeitraum 2026-Q1.");
  if (!mitZeitraum && values.zeitraum) throw new Aufruffehler("--zeitraum gibt es nur bei „ustva“ und „zm“.");
  if (befehl === "pruefen" && values.json) throw new Aufruffehler("--json gibt es nicht bei „pruefen“.");
  if (befehl !== "holding" && values.saldenliste) throw new Aufruffehler("--saldenliste gibt es nur bei „holding“.");
  if (values.json && values.saldenliste) throw new Aufruffehler("Bitte nur --json oder nur --saldenliste angeben.");
  if (befehl === "holding") return holding(lies(datei), values);

  const { buchhaltung, hinweise, klaeren } = leseBuchhaltung(lies(datei));
  if (befehl === "pruefen") {
    const zeilen = [`${klaeren.length > 0 ? "Gelesen, aber noch etwas zu klären" : "In Ordnung"}: ${buchhaltung.buchungen.length} Buchungen für ${buchhaltung.jahr}, ${buchhaltung.firma.name}.`];
    return `${[...zeilen, ...hinweise.map((h) => `Hinweis: ${h}`), "", "Was nicht unterstützt ist, zeigt „pnpm steuern umfang“."].join("\n")}\n${FUSS}`;
  }

  if (befehl === "fristen" || befehl === "sondervorauszahlung") {
    // Hinweise zu einzelnen Buchungen gehören nicht hierher, sie stehen bei „pruefen“ und „ustva“.
    const ergebnis = befehl === "fristen" ? bestimmeVoranmeldungspflicht(buchhaltung) : berechneSondervorauszahlung(buchhaltung);
    if (values.json) return alsJson(ergebnis);
    return (ergebnis.art === "voranmeldungspflicht" ? fristenText(ergebnis) : sondervorauszahlungText(ergebnis)) + FUSS;
  }
  if (befehl === "zm") {
    const zm = berechneZusammenfassendeMeldung(buchhaltung, values.zeitraum ?? "");
    if (heute() <= (zm.meldungen.at(-1)?.bis ?? zm.zeitraum.bis)) hinweise.unshift(VORLAEUFIG);
    zm.hinweise.unshift(...hinweise);
    return values.json ? alsJson(zm) : zmText(zm) + FUSS;
  }

  const ergebnis = befehl === "ustva" ? berechneVoranmeldung(buchhaltung, values.zeitraum ?? "") : berechneEuer(buchhaltung);
  const ende = ergebnis.art === "euer" ? `${ergebnis.jahr}-12-31` : ergebnis.zeitraum.bis;
  if (heute() <= ende) hinweise.unshift(VORLAEUFIG);
  ergebnis.hinweise.unshift(...hinweise);
  if (values.json) return alsJson(ergebnis);
  return (ergebnis.art === "euer" ? euerText(ergebnis) : voranmeldungText(ergebnis)) + FUSS;
}

const eingabe = process.argv.slice(2);
// Bei npm trennt „--“ die Angaben ab, pnpm reicht es durch. Aus Gewohnheit getippt, soll es nicht stören.
const args = eingabe[0] === "--" ? eingabe.slice(1) : eingabe;
try {
  process.stdout.write(starte(args));
} catch (fehler) {
  if (fehler instanceof Aufruffehler) {
    process.stderr.write(`${fehler.message}\n\n${HILFE}\n${FUSS}`);
    process.exitCode = 2;
  } else if (fehler instanceof SteuernFehler) {
    if (args.includes("--json")) process.stdout.write(alsJson({ fehler: fehler.meldungen }));
    process.stderr.write(`Abgebrochen, kein Ergebnis:\n${fehler.meldungen.map((m) => `- ${m}`).join("\n")}\n\n${FUSS}`);
    process.exitCode = 1;
  } else throw fehler;
}
