/** Reporter für „node --test“: schreibt jeden Testfall mit Ergebnis in ein lesbares Protokoll. Aufruf: pnpm protokoll */
import { arch, release, type, version as systemversion } from "node:os";
import { relative } from "node:path";
import { type Stand, ermittleStand, standText } from "@steuern/umgebung";

export interface Testfall {
  datei: string;
  name: string;
  /** Gruppe: bestandenes „describe“. Es steht als Überschrift da und zählt nicht als Testfall. */
  ergebnis: "bestanden" | "fehlgeschlagen" | "übersprungen" | "Gruppe";
  dauerMs: number;
}

export interface Umgebung {
  stand: Stand;
  zeit: Date;
  node: string;
  system: string;
}

interface Ereignis {
  type: string;
  data: { name?: string; file?: string; nesting?: number; skip?: string | boolean; todo?: string | boolean; details?: { duration_ms?: number; type?: string } };
}

/** Daran erkennt scripts/freigabe.ts ein Protokoll ohne Fehler. */
export const BESTANDEN = "| Ergebnis | **alle Tests bestanden** |";

export function protokoll(faelle: readonly Testfall[], u: Umgebung): string {
  const zahl = (e: Testfall["ergebnis"]): number => faelle.filter((f) => f.ergebnis === e).length;
  const gut = zahl("bestanden") > 0 && zahl("fehlgeschlagen") === 0;
  const dateien = [...new Set(faelle.map((f) => f.datei))].sort();
  return `# Testprotokoll steuern ${u.stand.version}

| | |
| --- | --- |
${gut ? BESTANDEN : "| Ergebnis | **nicht bestanden** |"}
| Testfälle | ${zahl("bestanden")} bestanden, ${zahl("fehlgeschlagen")} fehlgeschlagen, ${zahl("übersprungen")} übersprungen |
| Commit | ${u.stand.commit ?? "unbekannt"} |
| Stand beim Test | ${standText(u.stand)} |
| Datum | ${u.zeit.toISOString().replace("T", " ").slice(0, 19)} UTC |
| Node.js | ${u.node} |
| Betriebssystem | ${u.system} |

${dateien.map((d) => `## ${d}\n\n| Ergebnis | Testfall | Dauer |\n| --- | --- | ---: |\n${faelle.filter((f) => f.datei === d).map((f) => `| ${f.ergebnis} | ${f.name.replaceAll("|", "\\|")} | ${Math.round(f.dauerMs)} ms |`).join("\n")}`).join("\n\n")}
`;
}

export default async function* reporter(quelle: AsyncIterable<Ereignis>): AsyncGenerator<string> {
  const stand = ermittleStand();
  const faelle: Testfall[] = [];
  for await (const { type: art, data } of quelle) {
    if (art !== "test:pass" && art !== "test:fail") continue;
    faelle.push({
      datei: data.file ? relative(process.cwd(), data.file).replaceAll("\\", "/") : "ohne Datei",
      name: `${"– ".repeat(data.nesting ?? 0)}${data.name ?? ""}`,
      // Auch ein Test, der als „todo“ markiert ist, hat nichts bewiesen.
      ergebnis: data.skip !== undefined || data.todo !== undefined ? "übersprungen" : art === "test:fail" ? "fehlgeschlagen" : data.details?.type === "suite" ? "Gruppe" : "bestanden",
      dauerMs: data.details?.duration_ms ?? 0,
    });
  }
  yield protokoll(faelle, { stand, zeit: new Date(), node: process.version, system: `${type()} ${release()} (${systemversion()}), ${arch()}` });
}
