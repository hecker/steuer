import { homedir } from "node:os";
import { join, resolve } from "node:path";

/** Pfad aus der Befehlszeile. „~“ ersetzt unter Windows nicht jede Eingabeaufforderung selbst. */
export function eingabepfad(text: string): string {
  const voll = /^~(?=$|[\\/])/.test(text) ? join(homedir(), text.slice(1)) : text;
  // pnpm wechselt in den Projektordner. INIT_CWD ist der Ordner, in dem der Befehl eingegeben wurde.
  return resolve(process.env["INIT_CWD"] ?? process.cwd(), voll);
}
