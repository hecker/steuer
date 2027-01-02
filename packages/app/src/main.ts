import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { eingabepfad, enthaelt, ermittleStand, fehlerhaftText, oeffneOrdner, standText } from "@steuern/umgebung";
import { starteServer } from "./server.ts";

const HILFE = `Aufruf:
  pnpm app                    zeigt den Ordner ~/Steuerunterlagen
  pnpm app <ordner>           zeigt einen anderen Ordner
  pnpm app --beispiel         zeigt eine erfundene Firma

  --ohne-browser              öffnet den Browser nicht von selbst
  --port <nummer>             sonst wird ein freier Port genommen

Noch kein Ordner da? Leg einen für deine Belege an, z. B. Steuerunterlagen in deinem Benutzerordner. Die App erklärt dann den Rest.
Die App läuft nur auf diesem Rechner, liest nur und sendet nichts. Beenden mit Strg+C.
`;

const PROGRAMM = resolve(import.meta.dirname, "../../..");
const BEISPIEL = join(PROGRAMM, "beispiel/steuerordner");
/** Fester Tag, damit das Beispiel immer dasselbe zeigt */
const BEISPIELTAG = "2026-10-05";

/** Früher hieß der Ordner „Steuern“. Auf Mac und Windows kann das auch der Ordner des Programms sein, dann zählt er nicht. */
function standardordner(): { pfad: string; hinweis: string | null } {
  const [neu, frueher] = [join(homedir(), "Steuerunterlagen"), join(homedir(), "Steuern")];
  if (!existsSync(frueher) || enthaelt(PROGRAMM, frueher)) return { pfad: neu, hinweis: null };
  if (!existsSync(neu)) return { pfad: frueher, hinweis: null };
  // Kein zweiter Ordner mit Unterlagen: Verweis auf den neuen, eine Datei oder eine andere Kopie des Programms
  if (enthaelt(neu, frueher) || !statSync(frueher).isDirectory() || existsSync(join(frueher, "packages/app/src/main.ts"))) return { pfad: neu, hinweis: null };
  return { pfad: neu, hinweis: "In deinem Benutzerordner gibt es auch den Ordner Steuern. Die App zeigt hier nur Steuerunterlagen. Den anderen zeigt: pnpm app ~/Steuern" };
}

function heute(): string {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

function oeffneBrowser(adresse: string): void {
  const [befehl, args] = process.platform === "darwin" ? ["open", [adresse]] as const
    : process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", adresse]] as const
    : ["xdg-open", [adresse]] as const;
  const kind = spawn(befehl, args, { stdio: "ignore", detached: true });
  kind.on("error", () => {}); // Die Adresse steht im Terminal.
  kind.unref();
}

function beende(text: string, code: number): never {
  process.stderr.write(`${text}\n`);
  process.exit(code);
}

function argumente() {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { beispiel: { type: "boolean", default: false }, "ohne-browser": { type: "boolean", default: false }, port: { type: "string", default: "0" }, hilfe: { type: "boolean", short: "h", default: false } },
    });
    if (positionals.length > 1) throw new Error("Zu viele Angaben. Pfade mit Leerzeichen in Anführungszeichen setzen.");
    if (positionals.length > 0 && values.beispiel) throw new Error("Bitte einen Ordner oder --beispiel angeben, nicht beides.");
    if (!/^\d{1,5}$/.test(values.port) || Number(values.port) > 65535) throw new Error("--port braucht eine Zahl bis 65535.");
    return { ...values, ordner: positionals[0] };
  } catch (fehler) {
    return beende(`${fehler instanceof Error ? fehler.message : String(fehler)}\n\n${HILFE}`, 2);
  }
}

const stand = ermittleStand();
const args = argumente();
if (args.hilfe) {
  process.stdout.write(`${HILFE}\n${standText(stand)}\n`);
  process.exit(0);
}
const { pfad, hinweis } = args.beispiel ? { pfad: BEISPIEL, hinweis: null } : args.ordner !== undefined ? { pfad: eingabepfad(args.ordner), hinweis: null } : standardordner();
if (!existsSync(pfad)) beende(`Den Ordner „${pfad}“ gibt es nicht.\n\n${HILFE}`, 1);

let wurzel: string;
try {
  wurzel = oeffneOrdner(pfad);
} catch {
  beende(`„${pfad}“ ist kein Ordner oder lässt sich nicht öffnen.`, 1);
}
try {
  const { adresse, einmaladresse } = await starteServer({ wurzel, heute: args.beispiel ? () => BEISPIELTAG : heute, beispiel: args.beispiel, hinweis, stand, port: Number(args.port) });
  process.stdout.write(`steuern zeigt „${wurzel}“. Nur lesen, nur auf diesem Rechner.\n${hinweis ? `${hinweis}\n` : ""}\n  ${adresse}\n\nDie Adresse nicht weitergeben. Beenden mit Strg+C.\n${standText(stand)}\n${stand.fehlerhaft ? `ACHTUNG: ${fehlerhaftText(stand.fehlerhaft)}\n` : ""}`);
  if (!args["ohne-browser"]) oeffneBrowser(einmaladresse);
} catch (fehler) {
  beende((fehler as NodeJS.ErrnoException).code === "EADDRINUSE" ? `Port ${args.port} ist schon belegt. Ohne --port wird ein freier genommen.` : "Die App konnte nicht starten.", 1);
}
