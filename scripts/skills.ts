/**
 * Gepflegt werden Skills nur in .agents/skills. Claude Code liest diesen Ordner nicht, deshalb entsteht
 * dort je Skill ein kurzer Verweis. Symbolische Links fallen aus: Git legt sie unter Windows oft als Textdatei an.
 * Die Regel „Kein eigener Betrag“ steht in packages/umgebung und kommt von dort in jeden Skill und in AGENTS.md.
 * Das Plugin für Claude bekommt eigene Verweise in plugin/skills, weil dort Pfade und Befehle anders lauten.
 *
 * node scripts/skills.ts            Verweise schreiben
 * node scripts/skills.ts --pruefen  nur vergleichen
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { KEIN_EIGENER_BETRAG, REGELANFANG } from "@steuern/umgebung";

const QUELLE = ".agents/skills";
const ZIEL = ".claude/skills";
const PLUGIN = "plugin/skills";
const ERZEUGT = `<!-- Erzeugt mit "pnpm skills". Nicht von Hand ändern. -->`;
/** Claude setzt hier den Ordner des Plugins ein. */
const ORDNER = "${CLAUDE_PLUGIN_ROOT}";

const IM_PLUGIN = `Lies vorher in \`${ORDNER}/AGENTS.md\` den Abschnitt „Regeln, die immer gelten“. Im Plugin gilt außerdem:

- **Befehle:** Statt \`pnpm steuern …\` schreibst du \`node "${ORDNER}/plugin/start.mjs" …\`, statt \`pnpm app …\` \`node "${ORDNER}/plugin/start.mjs" app …\`. Sie laufen in jedem Ordner. \`pnpm install\` ist nicht nötig. \`pnpm abruf\` gibt es im Plugin nicht. Zeig dem Menschen diese langen Befehle nicht. Sag, was er schreiben kann, z. B. „Zeig mir die App“, und starte sie selbst.
- **Pfade:** \`docs/…\`, \`beispiel/…\`, \`packages/…\`, \`holding/…\` und \`.agents/…\` liegen in \`${ORDNER}\`.
- **Unterlagen:** Lies nur in dem Ordner, den der Mensch nennt, z. B. \`~/Steuerunterlagen\`. Speichere nie etwas in \`${ORDNER}\`, auch nicht in einem anderen Ordner unter \`plugins\` von Claude Code. Ein Update kann ihn löschen.
- **Ohne Terminal:** Nimm die Werkzeuge des MCP-Servers „steuern“, zuerst \`anleitung\`. Er liest nur in dem Ordner, der beim Plugin eingestellt ist. Steht bei \`dateien\` ein \`hinweis\`, sind es nur erfundene Beispiele.`;

const START = `---
name: start
description: steuern kennenlernen. Zeigt das Beispiel mit erfundenen Zahlen und fragt dann, welche Steuermeldung ansteht. Verwenden bei „steuern einrichten“, „steuern ausprobieren“, „Beispiel zeigen“, „Was kann steuern?“, „Wie fange ich an?“.
---

Lies jetzt \`${ORDNER}/AGENTS.md\` vollständig und folge dem Abschnitt „Einrichten und Beispiel zeigen“ ab Schritt 4. Die Schritte 1 bis 3 entfallen, das Programm ist schon da. Meldet ein Befehl, dass Node.js fehlt oder zu alt ist, frag vor der Installation.

${IM_PLUGIN}

${ERZEUGT}
`;

interface Verweise { repo: string; plugin: string }

function verweise(name: string, skill: string): Verweise {
  const kopf = /^---\n([\s\S]*?)\n---\n/.exec(skill)?.[1];
  if (!kopf || !new RegExp(`^name: ${name}$`, "m").test(kopf) || !/^description: \S/m.test(kopf)) {
    throw new Error(`${QUELLE}/${name}/SKILL.md: Der Kopf braucht „name: ${name}“ und „description“.`);
  }
  return {
    repo: `---\n${kopf}\n---\n\nLies jetzt \`${QUELLE}/${name}/SKILL.md\` im Wurzelordner dieses Repos vollständig und folge der Anleitung dort.\n\n${ERZEUGT}\n`,
    plugin: `---\n${kopf}\n---\n\nLies jetzt \`${ORDNER}/${QUELLE}/${name}/SKILL.md\` vollständig und folge der Anleitung dort.\n\n${IM_PLUGIN}\n\n${ERZEUGT}\n`,
  };
}

/** Setzt die gemeinsame Regel ein. Wo sie in der Anleitung steht, legt fest, wer sie schreibt. */
function mitRegel(pfad: string, text: string): string {
  const zeilen = text.split("\n");
  const stellen = zeilen.flatMap((z, i) => (z.startsWith(REGELANFANG) ? [i] : []));
  if (stellen.length !== 1) throw new Error(`${pfad}: Hier muss genau eine Zeile mit „${REGELANFANG}“ beginnen, am besten nach den festen Regeln. Den Rest schreibt „pnpm skills“.`);
  return zeilen.with(stellen[0]!, KEIN_EIGENER_BETRAG).join("\n");
}

/** Gibt die Abweichungen zurück. Ohne `nurPruefen` werden fehlende und veraltete Verweise und die gemeinsame Regel geschrieben. */
export function skills(wurzel: string, nurPruefen: boolean): string[] {
  const namen = (ordner: string): string[] => (existsSync(join(wurzel, ordner)) ? readdirSync(join(wurzel, ordner)) : []);
  const lies = (pfad: string): string => readFileSync(pfad, "utf8").replaceAll("\r\n", "\n");
  const quellen = namen(QUELLE);
  if (quellen.includes("start")) throw new Error(`${QUELLE}/start: Dieser Name gehört dem Einstieg im Plugin.`);
  const soll = new Map([[`${PLUGIN}/start`, START]]);
  for (const name of quellen) {
    const { repo, plugin } = verweise(name, lies(join(wurzel, QUELLE, name, "SKILL.md")));
    soll.set(`${ZIEL}/${name}`, repo).set(`${PLUGIN}/${name}`, plugin);
  }
  const meldungen = [ZIEL, PLUGIN].flatMap((ordner) => namen(ordner).map((n) => `${ordner}/${n}`)).filter((o) => !soll.has(o)).map((o) => `${o} hat keine Quelle. Skills gehören nach ${QUELLE}.`);
  for (const pfad of [...quellen.map((name) => `${QUELLE}/${name}/SKILL.md`), "AGENTS.md"]) {
    const ist = lies(join(wurzel, pfad));
    const text = mitRegel(pfad, ist);
    if (text === ist) continue;
    if (nurPruefen) meldungen.push(`${pfad}: Die Regel „Kein eigener Betrag“ ist veraltet. Bitte „pnpm skills“ ausführen.`);
    else writeFileSync(join(wurzel, pfad), text);
  }
  for (const [ordner, text] of soll) {
    const ziel = join(wurzel, ordner, "SKILL.md");
    if (existsSync(ziel) && lies(ziel) === text) continue;
    if (nurPruefen) meldungen.push(`${ordner}/SKILL.md ist veraltet oder fehlt. Bitte „pnpm skills“ ausführen.`);
    else {
      mkdirSync(join(wurzel, ordner), { recursive: true });
      writeFileSync(ziel, text);
    }
  }
  return meldungen;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const meldungen = skills(resolve(import.meta.dirname, ".."), process.argv.includes("--pruefen"));
  for (const m of meldungen) console.error(m);
  if (meldungen.length > 0) process.exitCode = 1;
}
