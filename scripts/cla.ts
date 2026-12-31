/**
 * Prüft in der CI, ob jemand der Vereinbarung für Beiträge (CLA.md) zugestimmt hat: mit dem Kästchen im Pull Request
 * und einer Zeile in CLA-ZUSTIMMUNGEN.md. Den Text im Pull Request kann man später ändern, die Zeile bleibt in der Git-Historie.
 *
 * Liest den Pull Request nur als Daten aus der Ereignisdatei von GitHub, nie über die Shell.
 */
import { appendFileSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface Anfrage {
  /** GitHub-Name der Person, die den Pull Request geöffnet hat */
  von: string;
  inhaber: string;
  text: string;
}

const DEPENDABOT = "dependabot[bot]"; // Eckige Klammern gibt es nur bei Apps, niemand kann sich so nennen.

export function fassung(cla: string): string {
  const nummer = /^Fassung (\d+\.\d+)$/m.exec(cla)?.[1];
  if (!nummer) throw new Error("CLA.md: Die Zeile „Fassung …“ fehlt.");
  return nummer;
}

/** Was zur Zustimmung fehlt. Leer heißt: alles da. */
export function pruefeZustimmung(anfrage: Anfrage, cla: string, zustimmungen: string, heute: string): string[] {
  const { von, inhaber, text } = anfrage;
  if (von === inhaber || von === DEPENDABOT) return [];
  const aktuell = fassung(cla);
  const fehlt: string[] = [];

  const sichtbar = text.replace(/<!--[\s\S]*?(-->|$)/g, "");
  const angekreuzt = sichtbar.split(/\r?\n/).some((z) => /^\s*[-*] \[[xX]\] /.test(z) && z.includes("CLA.md") && z.includes(`Fassung ${aktuell})`));
  if (!angekreuzt) fehlt.push(`Im Text des Pull Requests ist das Kästchen zur Vereinbarung (CLA, Fassung ${aktuell}) nicht angekreuzt. Fehlt die Zeile, kopier sie aus .github/pull_request_template.md.`);

  const eingetragen = zustimmungen.split(/\r?\n/).some((z) => {
    const [name, nummer, tag] = z.split("|").slice(1, -1).map((s) => s.trim());
    return name?.toLowerCase() === `@${von}`.toLowerCase() && nummer === aktuell && /^\d{4}-\d{2}-\d{2}$/.test(tag ?? "");
  });
  if (!eingetragen) fehlt.push(`In CLA-ZUSTIMMUNGEN.md fehlt deine Zeile. Häng sie im selben Pull Request unten an:\n| @${von} | ${aktuell} | ${heute} |`);
  return fehlt;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const wurzel = resolve(import.meta.dirname, "..");
  const lies = (datei: string): string => readFileSync(join(wurzel, datei), "utf8");
  const ereignis = JSON.parse(readFileSync(process.env["GITHUB_EVENT_PATH"] ?? "", "utf8"));
  const anfrage = ereignis.pull_request;
  if (!anfrage) console.log("Kein Pull Request, nichts zu prüfen.");
  else {
    const fehlt = pruefeZustimmung(
      { von: anfrage.user.login, inhaber: ereignis.repository.owner.login, text: anfrage.body ?? "" },
      lies("CLA.md"), lies("CLA-ZUSTIMMUNGEN.md"), new Date().toISOString().slice(0, 10),
    );
    if (fehlt.length === 0) console.log("Zustimmung zur CLA liegt vor oder ist nicht nötig.");
    else {
      const meldung = `Die Zustimmung zur Vereinbarung für Beiträge ist nicht vollständig:\n\n${fehlt.map((f) => `- ${f}`).join("\n")}\n`;
      console.error(meldung);
      const uebersicht = process.env["GITHUB_STEP_SUMMARY"];
      if (uebersicht) appendFileSync(uebersicht, meldung);
      process.exitCode = 1;
    }
  }
}
