import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";

const wurzel = resolve(import.meta.dirname, "..");
const basis = realpathSync(mkdtempSync(join(tmpdir(), "steuern plugin ")));
after(() => rmSync(basis, { recursive: true, force: true }));
const lies = (datei: string): string => readFileSync(join(wurzel, datei), "utf8");

/** So legt Claude ein Plugin ab: nur die Dateien aus Git, ohne node_modules, und hier mit Leerzeichen im Pfad. */
const plugin = join(basis, "plugins/cache/steuer-so/steuern/0123456789ab");
const dateien = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--deduplicate"], { cwd: wurzel, encoding: "utf8" }).split("\0").filter((d) => d !== "" && !/^web\//.test(d));
for (const d of dateien) {
  mkdirSync(dirname(join(plugin, d)), { recursive: true });
  cpSync(join(wurzel, d), join(plugin, d));
}
const START = join(plugin, "plugin/start.mjs");
const daten = join(basis, "Steuern");
cpSync(join(wurzel, "beispiel/steuerordner"), daten, { recursive: true });

const env = (mehr: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => {
  const { INIT_CWD: _, ...rest } = process.env; // setzt pnpm
  return { ...rest, ...mehr };
};
const starte = (args: string[], optionen: { cwd?: string; input?: string; env?: NodeJS.ProcessEnv; node?: string[] } = {}) =>
  spawnSync(process.execPath, [...(optionen.node ?? []), START, ...args], { cwd: optionen.cwd ?? basis, encoding: "utf8", env: env(optionen.env), ...(optionen.input === undefined ? {} : { input: optionen.input }) });

test("Plugin ohne installierte Pakete: Beispiel ergibt 476,92 €, wie im Repo", () => {
  const args = (ordner: string): string[] => ["ustva", join(ordner, "2026/buchungen-2026.json"), "--zeitraum", "2026-Q3"];
  const hier = starte(args(join(plugin, "beispiel/steuerordner")));
  assert.equal(hier.status, 0, hier.stderr);
  // Von Hand: 3.500,00 € × 19 % = 665,00 €, davon ab 188,08 € Vorsteuer
  assert.match(hier.stdout, /Vorauszahlung von 476,92 €/);
  assert.match(hier.stdout, /Frist: 12\.10\.2026/);
  assert.match(hier.stdout, /Commit 0123456789ab/);
  const repo = spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args(daten)], { encoding: "utf8", env: env() });
  const ohneStand = (t: string): string => t.replace(/^Version .*$/gm, "");
  assert.equal(ohneStand(starte(args(daten)).stdout), ohneStand(repo.stdout));
  // Auch wenn jemand in den Ordner des Plugins wechselt
  assert.equal(starte(["ustva", "beispiel/steuerordner/2026/buchungen-2026.json", "--zeitraum", "2026-Q3"], { cwd: plugin }).status, 0);
});

function frageServer(ordner: string, aufrufe: [string, object][]): any[] {
  const zeilen = [
    { id: 0, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } } },
    ...aufrufe.map(([name, werte], i) => ({ id: i + 1, method: "tools/call", params: { name, arguments: werte } })),
  ].map((n) => JSON.stringify({ jsonrpc: "2.0", ...n }));
  // Der Server endet mit der Eingabe und bricht dann offene Rechnungen ab. Deshalb hält ein Kind sie offen, bis alles da ist.
  const skript = `const k = require("node:child_process").spawn(process.execPath, ${JSON.stringify([START, "mcp", ordner])}, { stdio: ["pipe", "pipe", "inherit"] });
let t = ""; k.stdout.on("data", (d) => { t += d; if (t.split("\\n").length > ${zeilen.length}) k.stdin.end(); }); k.on("exit", () => process.stdout.write(t)); k.stdin.write(${JSON.stringify(`${zeilen.join("\n")}\n`)});`;
  const { stdout, stderr } = spawnSync(process.execPath, ["-e", skript], { cwd: basis, encoding: "utf8", env: env(), timeout: 60_000 });
  const antworten = stdout.trim().split("\n").map((z) => JSON.parse(z));
  assert.equal(antworten.length, zeilen.length, stderr);
  return antworten.sort((a, b) => a.id - b.id).slice(1).map((a) => a.result);
}

test("MCP-Server des Plugins: ohne Ordner nur Beispiele mit Hinweis, sonst nur der genannte Ordner", () => {
  const [liste, ustva] = frageServer("", [["dateien", {}], ["ustva", { datei: "steuerordner/2026/buchungen-2026.json", zeitraum: "2026-Q3" }]]);
  assert.match(JSON.parse(liste.content[0].text).hinweis, /erfundenen Beispiele/);
  assert.equal(ustva.isError, false);
  assert.equal(JSON.parse(ustva.content[0].text).programm.commit, "0123456789ab");
  const [eigene, fremd] = frageServer(daten, [["dateien", {}], ["pruefen", { datei: join(plugin, "beispiel/atelier-2025.json") }]]);
  const inhalt = JSON.parse(eigene.content[0].text);
  assert.equal(inhalt.hinweis, undefined);
  assert.ok(inhalt.dateien.includes("2026/buchungen-2026.json"));
  assert.equal(fremd.isError, true);
});

test("Unterlagen im Ordner des Plugins: Abbruch, ein Update würde sie löschen", () => {
  const innen = join(plugin, "meine");
  cpSync(daten, innen, { recursive: true });
  const datenordner = join(basis, "plugins/data/steuern-steuer-so");
  cpSync(daten, join(datenordner, "Steuern"), { recursive: true });
  const mitDaten = { env: { CLAUDE_PLUGIN_DATA: datenordner } };
  for (const r of [
    starte(["mcp", innen], { input: "" }),
    starte(["ustva", join(innen, "2026/buchungen-2026.json"), "--zeitraum", "2026-Q3"]),
    starte(["ablage", join(daten, "2026/belege"), "--nach", join(innen, "neu/belege")]),
    starte(["ablage", join(daten, "2026/belege"), `--nach=${join(innen, "neu/belege")}`]),
    starte(["mcp", join(datenordner, "Steuern")], { input: "", ...mitDaten }),
  ]) {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /liegt im Ordner des Plugins/);
    assert.equal(r.stdout, "");
  }
  assert.equal(starte(["mcp", daten], { input: "", ...mitDaten }).status, 0);
});

test("Kein Abruf im Plugin, und mit zu altem Node eine klare Meldung", () => {
  const abruf = starte(["abruf", "qonto"]);
  assert.equal(abruf.status, 1);
  assert.match(abruf.stderr, /öffnet keine Verbindung/);
  const alt = starte(["umfang"], { node: ["--no-experimental-strip-types"] });
  // Neuere Versionen kennen den Schalter vielleicht nicht mehr.
  if (!/bad option/.test(alt.stderr)) assert.match(alt.stderr, /^steuern braucht Node\.js ab Version 22\.18/);
});

test("Manifest: Dateien sind da, keine Version, keine Hosts", () => {
  const manifest = JSON.parse(lies(".claude-plugin/plugin.json"));
  const markt = JSON.parse(lies(".claude-plugin/marketplace.json"));
  assert.deepEqual(markt.plugins, [{ name: manifest.name, source: "./" }]);
  // Mit fester Version bekäme niemand ein Update, bis sie steigt. Ohne zählt der Commit.
  assert.equal(manifest.version, undefined);
  assert.deepEqual(manifest.network, { hosts: [] });
  assert.deepEqual(manifest.mcpServers.steuern, { command: "node", args: ["${CLAUDE_PLUGIN_ROOT}/plugin/start.mjs", "mcp", "${user_config.ordner}"] });
  assert.equal(manifest.userConfig.ordner.default, "");
  assert.deepEqual(manifest.skills, ["./plugin/skills/"]);
  assert.deepEqual(readdirSync(join(wurzel, "plugin/skills")).sort(), [...readdirSync(join(wurzel, ".agents/skills")), "start"].sort());
  for (const name of readdirSync(join(wurzel, "plugin/skills"))) {
    for (const [, pfad = ""] of lies(`plugin/skills/${name}/SKILL.md`).matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([\w./-]+\.(?:md|mjs))/g)) assert.ok(dateien.includes(pfad), `${name}: ${pfad}`);
  }
  for (const abschnitt of ["Regeln, die immer gelten", "Einrichten und Beispiel zeigen"]) assert.match(lies("AGENTS.md"), new RegExp(`^## ${abschnitt}$`, "m"));
});

/** https://claude.com/docs/plugins/pre-submission-checklist, gelesen am 02.01.2027. Nur was die Prüfung dort stoppt und was sich hier prüfen lässt. */
test("Regeln des Verzeichnisses: Dateien im Repo", () => {
  const alle = execFileSync("git", ["ls-files", "-z"], { cwd: wurzel, encoding: "utf8" }).split("\0").filter(Boolean);
  assert.ok(alle.length < 10_000);
  for (const d of alle.filter((n) => /(^|\/)\.gitattributes$/.test(n))) assert.doesNotMatch(lies(d).replace(/^#.*$/gm, ""), /export-ignore|export-subst|filter|ident|working-tree-encoding/, d);
  assert.deepEqual(alle.filter((d) => /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|__MACOSX)(\/|$)|[:]|[. ](\/|$)|(^|\/)(con|prn|aux|nul|com\d|lpt\d)(\.|\/|$)/i.test(d)), []);
  assert.equal(new Set(alle.map((d) => d.toLowerCase())).size, alle.length);
  assert.doesNotMatch(execFileSync("git", ["ls-files", "-s"], { cwd: wurzel, encoding: "utf8" }), /^1[26]0000/m);
  const zuGross = alle.filter((d) => lstatSync(join(wurzel, d), { throwIfNoEntry: false })?.size ?? 0 > 0).filter((d) => lstatSync(join(wurzel, d)).size >= 256 * 1024 && !/\.(png|jpe?g|gif|webp|woff2?)$/.test(d));
  assert.deepEqual(zuGross, []);
});
