import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { SteuernFehler, berechneEuer, berechneHolding, berechneVoranmeldung, leseBuchhaltung, leseHolding, saldenlisteCsv } from "@steuern/rechenkern";
import { euerText, voranmeldungText } from "./ausgabe.ts";
import { holdingText } from "./ausgabe-holding.ts";

const HILFE = `Aufruf:
  pnpm steuern pruefen <datei>
  pnpm steuern ustva   <datei> --zeitraum 2026-Q1 [--json]
  pnpm steuern euer    <datei> [--json]
  pnpm steuern holding <datei> [--json | --saldenliste]

Zeitraum: 2026-03 für einen Monat, 2026-Q1 für ein Quartal.
--saldenliste: Konten mit Salden als CSV für ein E-Bilanz-Programm.
Das Format der Buchungsdatei steht in docs/buchungsdatei.md, das der Holdingdatei in docs/holdingdatei.md.
`;

class Aufruffehler extends Error {}

function heute(): string {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

function lies(datei: string): string {
  // pnpm wechselt in den Projektordner. INIT_CWD ist der Ordner, in dem der Befehl eingegeben wurde.
  const pfad = resolve(process.env["INIT_CWD"] ?? process.cwd(), datei);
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
  if (saldenliste) return saldenlisteCsv(abschluss.saldenliste);
  if (heute() <= `${abschluss.jahr}-12-31`) abschluss.hinweise.unshift(VORLAEUFIG);
  return json ? `${JSON.stringify(abschluss, null, 2)}\n` : holdingText(abschluss);
}

function starte(args: string[]): string {
  const { values, positionals } = argumente(args);
  if (values.hilfe || positionals.length === 0) return HILFE;
  const [befehl, datei, ...rest] = positionals;
  if (!["pruefen", "ustva", "euer", "holding"].includes(befehl ?? "")) throw new Aufruffehler(`Unbekannter Befehl „${befehl}“.`);
  if (!datei) throw new Aufruffehler("Die Buchungsdatei fehlt.");
  if (rest.length > 0) throw new Aufruffehler(`Zu viele Angaben: ${rest.join(" ")}. Pfade mit Leerzeichen in Anführungszeichen setzen.`);
  if (befehl === "ustva" && !values.zeitraum) throw new Aufruffehler("Bitte den Zeitraum angeben, z. B. --zeitraum 2026-Q1.");
  if (befehl !== "ustva" && values.zeitraum) throw new Aufruffehler("--zeitraum gibt es nur bei „ustva“.");
  if (befehl === "pruefen" && values.json) throw new Aufruffehler("--json gibt es nur bei „ustva“, „euer“ und „holding“.");
  if (befehl !== "holding" && values.saldenliste) throw new Aufruffehler("--saldenliste gibt es nur bei „holding“.");
  if (values.json && values.saldenliste) throw new Aufruffehler("Bitte nur --json oder nur --saldenliste angeben.");
  if (befehl === "holding") return holding(lies(datei), values);

  const { buchhaltung, hinweise } = leseBuchhaltung(lies(datei));
  if (befehl === "pruefen") {
    const zeilen = [`In Ordnung: ${buchhaltung.buchungen.length} Buchungen für ${buchhaltung.jahr}, ${buchhaltung.firma.name}.`];
    return `${[...zeilen, ...hinweise.map((h) => `Hinweis: ${h}`)].join("\n")}\n`;
  }

  const ergebnis = befehl === "ustva" ? berechneVoranmeldung(buchhaltung, values.zeitraum ?? "") : berechneEuer(buchhaltung);
  const ende = ergebnis.art === "euer" ? `${ergebnis.jahr}-12-31` : ergebnis.zeitraum.bis;
  if (heute() <= ende) hinweise.unshift(VORLAEUFIG);
  ergebnis.hinweise.unshift(...hinweise);
  if (values.json) return `${JSON.stringify(ergebnis, null, 2)}\n`;
  return ergebnis.art === "euer" ? euerText(ergebnis) : voranmeldungText(ergebnis);
}

const eingabe = process.argv.slice(2);
// Bei npm trennt „--“ die Angaben ab, pnpm reicht es durch. Aus Gewohnheit getippt, soll es nicht stören.
const args = eingabe[0] === "--" ? eingabe.slice(1) : eingabe;
try {
  process.stdout.write(starte(args));
} catch (fehler) {
  if (fehler instanceof Aufruffehler) {
    process.stderr.write(`${fehler.message}\n\n${HILFE}`);
    process.exitCode = 2;
  } else if (fehler instanceof SteuernFehler) {
    if (args.includes("--json")) process.stdout.write(`${JSON.stringify({ fehler: fehler.meldungen }, null, 2)}\n`);
    process.stderr.write(`Abgebrochen, kein Ergebnis:\n${fehler.meldungen.map((m) => `- ${m}`).join("\n")}\n`);
    process.exitCode = 1;
  } else throw fehler;
}
