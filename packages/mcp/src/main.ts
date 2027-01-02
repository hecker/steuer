import { homedir } from "node:os";
import { eingabepfad, enthaelt, ermittleStand, oeffneOrdner, standText } from "@steuern/umgebung";
import { bediene } from "./protokoll.ts";

const HILFE = `Aufruf:
  pnpm mcp <ordner>           z. B. ~/Steuerunterlagen

Verbindet ein KI-Programm mit dem Rechenprogramm. Es kann nur in diesem Ordner lesen, ändert nichts und sendet nichts ab.
Was das KI-Programm liest, geht an seinen Anbieter. Mehr dazu: docs/mcp.md
`;

function beende(text: string, code: number): never {
  process.stderr.write(`${text}\n`);
  process.exit(code);
}

const args = process.argv.slice(2);
const stand = ermittleStand();
if (args[0] === "--hilfe" || args[0] === "-h") {
  process.stdout.write(`${HILFE}\n${standText(stand)}\n`);
  process.exit(0);
}
if (args.length !== 1 || !args[0] || args[0].startsWith("--")) beende(HILFE, 2);

let wurzel: string;
try {
  wurzel = oeffneOrdner(eingabepfad(args[0]));
} catch {
  beende(`„${eingabepfad(args[0])}“ ist kein Ordner oder lässt sich nicht öffnen.`, 1);
}
if (enthaelt(wurzel, homedir())) {
  beende("Das ist dein ganzer Benutzerordner oder mehr. Bitte nur den Ordner mit deinen Steuerunterlagen freigeben, z. B. ~/Steuerunterlagen.", 1);
}

if (process.stdin.isTTY) {
  // Von Hand gestartet, es hört kein KI-Programm zu. Dann hilft der Eintrag für dessen Einstellungen.
  const eintrag = { mcpServers: { steuern: { command: process.execPath, args: [import.meta.filename, wurzel] } } };
  process.stdout.write(`Freigegeben wird „${wurzel}“, nur zum Lesen.\nTrag das in die Einstellungen deines KI-Programms ein. Es startet den Server dann selbst:\n\n${JSON.stringify(eintrag, null, 2)}\n\nWas das KI-Programm liest, geht an seinen Anbieter. Mehr dazu: docs/mcp.md\n${standText(stand)}\n`);
} else {
  process.stderr.write(`steuern liest nur in „${wurzel}“. ${standText(stand)}\n`);
  process.stdout.on("error", () => process.exit(0));
  await bediene(wurzel, stand, process.stdin, process.stdout);
  process.exit(0);
}
