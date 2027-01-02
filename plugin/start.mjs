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
const { eingabepfad, enthaelt } = await import("../packages/umgebung/src/index.ts");

const WURZEL = resolve(import.meta.dirname, "..");
const BEISPIELE = ["beispiel", "holding/beispiel", "packages/cli/beispiel"].map((o) => join(WURZEL, o));
const args = process.argv.slice(2);

if (args[0] === "abruf") beende("Im Plugin gibt es den Abruf bei Qonto und Stripe nicht, es öffnet keine Verbindung ins Netz. Lade die Auszüge selbst herunter, oder richte das Repo ein: https://github.com/hecker/steuer#von-hand-einrichten");
// Ohne gewählten Ordner zeigt der Server nur die erfundenen Beispiele.
if (args[0] === "mcp" && !args[1]) args[1] = BEISPIELE[0];

/** Claude löscht alte Fassungen des Plugins und beim Entfernen auch seinen Datenordner. Dort dürfen keine Unterlagen liegen. */
const fluechtig = [WURZEL, ...(process.env.CLAUDE_PLUGIN_DATA ? [resolve(process.env.CLAUDE_PLUGIN_DATA, "../..")] : [])].filter((o) => existsSync(o));
for (const arg of args.slice(1)) {
  let pfad = eingabepfad(arg.replace(/^--[a-z-]+=/, ""));
  // Kein Pfad, sondern ein Wert wie „2026-Q3“
  if (!existsSync(pfad) && !/[\\/]/.test(arg)) continue;
  while (!existsSync(pfad) && dirname(pfad) !== pfad) pfad = dirname(pfad);
  if (fluechtig.some((o) => enthaelt(o, pfad)) && !BEISPIELE.some((o) => enthaelt(o, pfad))) beende(`„${arg}“ liegt im Ordner des Plugins. Ein Update löscht ihn. Leg deine Unterlagen in einen eigenen Ordner, z. B. ~/Steuern.`);
}

process.argv = [process.argv[0], fileURLToPath(new URL("../packages/cli/src/paket.ts", import.meta.url)), ...args];
await import("../packages/cli/src/paket.ts");
