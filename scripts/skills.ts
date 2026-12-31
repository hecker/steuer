/**
 * Gepflegt werden Skills nur in .agents/skills. Claude Code liest diesen Ordner nicht, deshalb entsteht
 * dort je Skill ein kurzer Verweis. Symbolische Links fallen aus: Git legt sie unter Windows oft als Textdatei an.
 *
 * node scripts/skills.ts            Verweise schreiben
 * node scripts/skills.ts --pruefen  nur vergleichen
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const QUELLE = ".agents/skills";
const ZIEL = ".claude/skills";

function verweis(name: string, skill: string): string {
  const kopf = /^---\n([\s\S]*?)\n---\n/.exec(skill)?.[1];
  if (!kopf || !new RegExp(`^name: ${name}$`, "m").test(kopf) || !/^description: \S/m.test(kopf)) {
    throw new Error(`${QUELLE}/${name}/SKILL.md: Der Kopf braucht „name: ${name}“ und „description“.`);
  }
  return `---\n${kopf}\n---\n\nLies jetzt \`${QUELLE}/${name}/SKILL.md\` im Wurzelordner dieses Repos vollständig und folge der Anleitung dort.\n\n<!-- Erzeugt mit "npm run skills". Nicht von Hand ändern. -->\n`;
}

/** Gibt die Abweichungen zurück. Ohne `nurPruefen` werden fehlende und veraltete Verweise geschrieben. */
export function skills(wurzel: string, nurPruefen: boolean): string[] {
  const namen = (ordner: string): string[] => (existsSync(join(wurzel, ordner)) ? readdirSync(join(wurzel, ordner)) : []);
  const lies = (pfad: string): string => readFileSync(pfad, "utf8").replaceAll("\r\n", "\n");
  const quellen = namen(QUELLE);
  const meldungen = namen(ZIEL).filter((n) => !quellen.includes(n)).map((n) => `${ZIEL}/${n} hat keine Quelle. Skills gehören nach ${QUELLE}.`);
  for (const name of quellen) {
    const soll = verweis(name, lies(join(wurzel, QUELLE, name, "SKILL.md")));
    const ziel = join(wurzel, ZIEL, name, "SKILL.md");
    if (existsSync(ziel) && lies(ziel) === soll) continue;
    if (nurPruefen) meldungen.push(`${ZIEL}/${name}/SKILL.md ist veraltet oder fehlt. Bitte „npm run skills“ ausführen.`);
    else {
      mkdirSync(join(wurzel, ZIEL, name), { recursive: true });
      writeFileSync(ziel, soll);
    }
  }
  return meldungen;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const meldungen = skills(resolve(import.meta.dirname, ".."), process.argv.includes("--pruefen"));
  for (const m of meldungen) console.error(m);
  if (meldungen.length > 0) process.exitCode = 1;
}
