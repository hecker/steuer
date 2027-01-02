/**
 * Einstieg im Plugin für Claude: dieselben Befehle wie „pnpm steuern“, „pnpm app“ und „pnpm mcp“, ohne Installation von Paketen.
 * Bewusst JavaScript: So erscheint auch mit einer zu alten Node-Version eine klare Meldung.
 */
import { existsSync } from "node:fs";
import * as modul from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

function beende(text) {
  process.stderr.write(`${text}\n`);
  process.exit(1);
}

if (!modul.registerHooks || !process.features.typescript) beende(`steuern braucht Node.js ab Version 22.18, hier läuft ${process.version}. Eine neue Version gibt es auf https://nodejs.org.`);

await import("./pakete.mjs");
// Der MCP-Server startet jede Rechnung als eigenen Prozess. Auch der muss die Pakete finden.
process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ""} --import=${new URL("./pakete.mjs", import.meta.url).href}`.trim();
const { eingabepfad, enthaelt, pluginsOrdner } = await import("../packages/umgebung/src/index.ts");

const WURZEL = resolve(import.meta.dirname, "..");
const BEISPIELE = ["beispiel", "holding/beispiel", "packages/cli/beispiel"].map((o) => join(WURZEL, o));
const args = process.argv.slice(2);

if (args[0] === "abruf") beende("Im Plugin gibt es den Abruf bei Qonto und Stripe nicht, es öffnet keine Verbindung ins Netz. Lade die Auszüge selbst herunter, oder richte das Repo ein: https://github.com/hecker/steuer#von-hand-einrichten");
// Ohne gewählten Ordner zeigt der Server nur die erfundenen Beispiele.
if (args[0] === "mcp" && !args[1]) args[1] = BEISPIELE[0];

/** Claude Code löscht in seinem Ordner für Plugins bei Updates und beim Entfernen. Dort dürfen keine Unterlagen liegen. */
const fluechtig = [WURZEL, pluginsOrdner(WURZEL), process.env.CLAUDE_PLUGIN_DATA && resolve(process.env.CLAUDE_PLUGIN_DATA, "../..")].filter((o) => o && existsSync(o));
/** Hier steht freier Text, auch mit Schrägstrich, und nie ein Pfad. */
const FREITEXT = ["--ohne-auszug", "--fuer", "--konto"];
for (const [i, arg] of args.entries()) {
  const name = /^--[a-z-]+(?==)/.exec(arg)?.[0];
  const option = name ?? args[i - 1];
  if (i === 0 || FREITEXT.includes(option)) continue;
  const wert = name ? arg.slice(name.length + 1) : arg;
  let pfad = eingabepfad(wert);
  // Kein Pfad, sondern ein Wert wie „2026-Q3“. Das Ziel von --nach ist immer einer, auch ohne Schrägstrich.
  if (!existsSync(pfad) && !/[\\/]/.test(wert) && option !== "--nach") continue;
  while (!existsSync(pfad) && dirname(pfad) !== pfad) pfad = dirname(pfad);
  // Die Beispiele darf jeder lesen, aber niemand legt dort Belege ab.
  if (fluechtig.some((o) => enthaelt(o, pfad)) && (option === "--nach" || !BEISPIELE.some((o) => enthaelt(o, pfad)))) beende(`„${wert}“ liegt im Ordner des Plugins oder in einem anderen Ordner, den Claude Code für Plugins nutzt. Ein Update kann ihn löschen. Leg deine Unterlagen in einen eigenen Ordner, z. B. ~/Steuerunterlagen.`);
}

process.argv = [process.argv[0], fileURLToPath(new URL("../packages/cli/src/paket.ts", import.meta.url)), ...args];
await import("../packages/cli/src/paket.ts");
