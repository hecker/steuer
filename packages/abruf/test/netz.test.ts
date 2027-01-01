/**
 * Ohne „pnpm abruf qonto“ oder „pnpm abruf stripe“ geht nichts ins Netz. Geprüft am Quelltext und im Betrieb:
 * In jedem gestarteten Programm ist jede ausgehende Verbindung durch einen Eintrag in einer Datei ersetzt.
 */
import assert from "node:assert/strict";
import { type ChildProcess, execFile, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { ordner } from "./hilfe.ts";

const wurzel = resolve(import.meta.dirname, "../../..");
const protokoll = join(ordner(), "verbindungen.txt");
const SPERRE = `
import fs from "node:fs"; import net from "node:net"; import dns from "node:dns"; import dgram from "node:dgram";
const sperre = (was) => function () { fs.appendFileSync(${JSON.stringify(protokoll)}, was + "\\n"); throw new Error("Verbindung im Test"); };
net.Socket.prototype.connect = sperre("connect"); const lookup = dns.lookup;
// Die App lauscht auf 127.0.0.1. Node reicht auch eine fertige Adresse durch lookup, gefragt wird dabei niemand.
dns.lookup = (name, ...rest) => (net.isIP(name) ? lookup(name, ...rest) : sperre("lookup")()); dns.promises.lookup = sperre("lookup");
dgram.Socket.prototype.send = sperre("send"); dgram.Socket.prototype.connect = sperre("udp");`;
const env = { ...process.env, NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(SPERRE).replaceAll("'", "%27")}` };
const starte = (skript: string, args: readonly string[]): Promise<{ status: number; text: string }> => new Promise((fertig) => {
  execFile(process.execPath, [join(wurzel, skript), ...args], { cwd: wurzel, env, maxBuffer: 1e9 }, (fehler, stdout, stderr) => fertig({ status: fehler ? Number(fehler.code ?? -1) : 0, text: stdout + stderr })).stdin?.end();
});
const verbindungen = (): string => (existsSync(protokoll) ? readFileSync(protokoll, "utf8") : "");

test("Quelltext: fetch gibt es nur in packages/abruf, und nur der Einstieg „abruf“ lädt es", () => {
  const quellen = readdirSync(join(wurzel, "packages")).flatMap((paket) => {
    const src = join(wurzel, "packages", paket, "src");
    return (readdirSync(src, { recursive: true }) as string[]).filter((d) => /\.[jt]s$/.test(d)).map((d) => ({ name: `${paket}/${d.replaceAll("\\", "/")}`, text: readFileSync(join(src, d), "utf8").replace(/^import type .*$/gm, "") }));
  });
  const mit = (muster: RegExp): string[] => quellen.filter((q) => muster.test(q.text)).map((q) => q.name).sort();
  assert.deepEqual(mit(/(?<!sec-)\bfetch\b(?!-)/).filter((n) => !n.startsWith("abruf/")), []);
  assert.deepEqual(mit(/"node:(https|http2|net|tls|dgram|dns)(\/promises)?"|\bhttps?\.(request|get)\(|WebSocket|ls-remote/), []);
  assert.deepEqual(mit(/@steuern\/abruf|\.\.\/abruf\//), ["cli/paket.ts"]);
});

test("Die Sperre greift: fetch wird bemerkt", () => {
  const { status } = spawnSync(process.execPath, ["--input-type=module", "-e", "await fetch('https://beispiel.invalid')"], { env, encoding: "utf8" });
  assert.notEqual(status, 0);
  assert.match(verbindungen(), /connect|lookup/);
});

test("Alle Befehle aus AGENTS.md, App, MCP-Server und „abruf“ ohne Auftrag: keine Verbindung", async () => {
  const vorher = verbindungen();
  const befehle = [...readFileSync(join(wurzel, "AGENTS.md"), "utf8").matchAll(/^pnpm steuern ([^#\n]+)/gm)].map((m) => m[1]!.trim().split(/\s+/));
  assert.ok(befehle.length > 25);
  await Promise.all([0, 1].map(async (spur) => {
    // „abgabe“ endet mit 3, wenn noch etwas offen ist
    for (const args of befehle.filter((_, i) => i % 2 === spur)) assert.ok([0, 1, ...(args[0] === "abgabe" ? [3] : [])].includes((await starte("packages/cli/src/main.ts", args)).status), args.join(" "));
  }));
  for (const args of [[], ["--hilfe"], ["qonto"], ["stripe", "--von", "2026-01"], ["zugang", "qonto"]]) {
    const { status, text } = await starte("packages/abruf/src/main.ts", args);
    assert.ok([0, 1, 2].includes(status) && /Aufruf|Terminal/.test(text), args.join(" "));
  }

  const nachrichten = [
    { id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } } },
    { method: "notifications/initialized" },
    { id: 2, method: "tools/list" },
    { id: 3, method: "tools/call", params: { name: "konto", arguments: { datei: "buchungen-2026.json", auszug: ["auszug-2026-03.xml", "kreditkarte-2026-03.json"] } } },
  ].map((n) => `${JSON.stringify({ jsonrpc: "2.0", ...n })}\n`).join("");
  const mcp = spawn(process.execPath, [join(wurzel, "packages/mcp/src/main.ts"), "packages/cli/beispiel/konto"], { cwd: wurzel, env, stdio: ["pipe", "pipe", "ignore"] });
  const antworten: { id: number; result: { tools: { name: string }[]; isError?: boolean } }[] = [];
  try {
    mcp.stdin.write(nachrichten);
    for await (const zeile of createInterface({ input: mcp.stdout })) if (antworten.push(JSON.parse(zeile)) === 3) break;
  } finally {
    const ende = once(mcp, "exit");
    mcp.stdin.end();
    await ende;
  }
  assert.ok(antworten[1]!.result.tools.every((t) => !/abruf|qonto|stripe/i.test(t.name)));
  assert.ok(antworten[2]!.result && !antworten[2]!.result.isError, JSON.stringify(antworten[2]).slice(0, 2000));

  const app: ChildProcess = spawn(process.execPath, [join(wurzel, "packages/app/src/main.ts"), "--beispiel", "--ohne-browser"], { cwd: wurzel, env, stdio: ["ignore", "pipe", "inherit"] });
  try {
    let text = "";
    for await (const teil of app.stdout!) {
      text += String(teil);
      if (/http:\/\/\S+/.test(text)) break;
    }
    const antwort = await fetch(/http:\/\/\S+/.exec(text)![0]);
    assert.ok(antwort.status < 500 && (await antwort.text()).length > 0);
  } finally {
    const ende = once(app, "exit");
    app.kill();
    await ende;
  }
  assert.equal(verbindungen(), vorher);
});
