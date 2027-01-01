import { SteuernFehler } from "@steuern/rechenkern";
import { ermittleStand, standText } from "@steuern/umgebung";
import { Aufruffehler, HILFE, starte } from "./befehl.ts";
import { schluesselbund } from "./schluesselbund.ts";
import { frageVerdeckt } from "./terminal.ts";

const eingabe = process.argv.slice(2);
const args = eingabe[0] === "--" ? eingabe.slice(1) : eingabe;
const stand = ermittleStand();
try {
  process.stdout.write(await starte(args, {
    hole: fetch,
    warte: (ms) => new Promise((fertig) => setTimeout(fertig, ms)),
    jetzt: () => new Date(),
    bund: () => schluesselbund(),
    frage: frageVerdeckt,
    melde: (text) => process.stderr.write(text),
  }, stand));
} catch (fehler) {
  if (fehler instanceof Aufruffehler) {
    process.stderr.write(`${fehler.message}\n\n${HILFE}\n${standText(stand)}\n`);
    process.exitCode = 2;
  } else if (fehler instanceof SteuernFehler) {
    process.stderr.write(`Abgebrochen:\n${fehler.meldungen.map((m) => `- ${m}`).join("\n")}\n\n${standText(stand)}\n`);
    process.exitCode = 1;
  } else throw fehler;
}
