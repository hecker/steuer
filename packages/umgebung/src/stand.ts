/** Welche Fassung des Programms gerade läuft. Nur aus Dateien und Git auf diesem Rechner, nie aus dem Netz. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

export interface Fehlerhaft {
  version: string;
  /** JJJJ-MM-TT */
  gemeldet: string;
  /** Nur für die Startseite der Website, höchstens 300 Zeichen */
  kurz: string;
  /** Nur mit `true` warnt auch die Startseite */
  website?: boolean;
  /** Was falsch ist und wen es betrifft */
  fehler: string;
  wasTun: string;
}

export interface Stand {
  version: string;
  /** null: nicht feststellbar */
  commit: string | null;
  /** Genau der Stand, der unter dieser Version freigegeben wurde */
  freigegeben: boolean;
  /** Dateien weichen vom Commit ab. null: ohne Git nicht feststellbar */
  geaendert: boolean | null;
  fehlerhaft: Fehlerhaft | null;
}

function git(wurzel: string, ...args: string[]): string {
  // Ohne GIT_DIR und Ähnliches, sonst antwortet Git in einem Hook für ein anderes Repo.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith("GIT_")));
  return execFileSync("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", ...args], { cwd: wurzel, env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
}

type Herkunft = Pick<Stand, "commit" | "geaendert"> & { marken: string[] };

function ausGit(wurzel: string): Herkunft | null {
  try {
    // Die erste Zeile ist nur leer, wenn das Programm selbst das Repo ist und nicht als Kopie in einem fremden liegt.
    const [unterordner, commit = ""] = git(wurzel, "rev-parse", "--show-prefix", "HEAD").split(/\r?\n/);
    if (unterordner !== "" || !/^[0-9a-f]{40,64}$/.test(commit)) return null;
    return {
      commit,
      geaendert: git(wurzel, "status", "--porcelain", "--untracked-files=no").trim() !== "",
      marken: git(wurzel, "tag", "--points-at", "HEAD").split(/\r?\n/),
    };
  } catch {
    return null; // kein Git, kein Repo, oder Git verweigert den Ordner
  }
}

export const ARCHIVDATEI = "packages/umgebung/archiv.txt";

/** Inhalt von archiv.txt in Paketen ohne Git. Im Repo selbst steht dort „unbekannt“. */
export const archivtext = (s: Stand): string => `commit ${s.geaendert ? "unbekannt" : s.commit ?? "unbekannt"}\nnamen ${s.freigegeben ? `tag: v${s.version}` : ""}\n`;

function ausArchiv(wurzel: string): Herkunft {
  const text = readFileSync(join(wurzel, ARCHIVDATEI), "utf8");
  const namen = /^namen (.*)$/m.exec(text)?.[1] ?? "";
  // Claude kopiert das Plugin ohne Git in einen Ordner, der wie der Commit heißt: „…/cache/steuer-so/steuern/0123456789ab“.
  const ausPlugin = /[\\/]plugins[\\/]cache[\\/][^\\/]+[\\/]steuern[\\/]([0-9a-f]{12})$/.exec(wurzel)?.[1];
  return {
    commit: /^commit ([0-9a-f]{40,64})\r?$/m.exec(text)?.[1] ?? ausPlugin ?? null,
    geaendert: null,
    marken: [...namen.matchAll(/tag: ([^,\s]+)/g)].map((m) => m[1] ?? ""),
  };
}

export function ermittleStand(wurzel = resolve(import.meta.dirname, "../../..")): Stand {
  const lies = (datei: string): unknown => JSON.parse(readFileSync(join(wurzel, datei), "utf8"));
  const { version } = lies("package.json") as { version: string };
  const { commit, geaendert, marken } = ausGit(wurzel) ?? ausArchiv(wurzel);
  return {
    version,
    commit,
    freigegeben: commit !== null && marken.includes(`v${version}`) && geaendert !== true,
    geaendert,
    fehlerhaft: (lies("fehlerhafte-versionen.json") as Fehlerhaft[]).find((f) => f.version === version) ?? null,
  };
}

/** Eine Zeile für das Ende jeder Ausgabe */
export function standText(s: Stand): string {
  return [
    `Version ${s.version}`,
    `Commit ${s.commit?.slice(0, 12) ?? "unbekannt"}`,
    s.freigegeben ? "freigegeben" : "nicht freigegeben",
    ...(s.geaendert ? ["Dateien geändert"] : s.geaendert === null ? ["ohne Git nicht prüfbar, ob Dateien geändert sind"] : []),
  ].join(", ");
}

export const fehlerhaftText = (f: Fehlerhaft): string => `Version ${f.version} ist fehlerhaft: ${f.fehler} ${f.wasTun}`;
