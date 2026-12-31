import { mkdtempSync, realpathSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { TestContext } from "node:test";
import type { Stand } from "@steuern/umgebung";
import { type Laufend, starteServer } from "../src/server.ts";

export const wurzel = resolve(import.meta.dirname, "../../..");
export const neuerOrdner = (): string => realpathSync(mkdtempSync(join(tmpdir(), "steuern-app-")));

export interface Antwort {
  status: number;
  kopf: Record<string, string | string[] | undefined>;
  text: string;
}

export function hole(port: number, pfad: string, kopf: Record<string, string> = {}, method = "GET"): Promise<Antwort> {
  return new Promise((gut, schlecht) => {
    const r = request({ host: "127.0.0.1", port, path: pfad, method, headers: kopf }, (res) => {
      const teile: Buffer[] = [];
      res.on("data", (t: Buffer) => teile.push(t));
      res.on("end", () => gut({ status: res.statusCode ?? 0, kopf: res.headers, text: Buffer.concat(teile).toString("utf8") }));
    });
    r.on("error", schlecht);
    r.end();
  });
}

export interface App {
  laufend: Laufend;
  port: number;
  cookie: string;
  /** Zufälliger Pfad vor allen Seiten */
  pfad: string;
  /** Holt eine Seite angemeldet */
  seite: (pfad: string, kopf?: Record<string, string>) => Promise<Antwort>;
}

export const STAND: Stand = { version: "9.8.7", commit: "abcdef0123456789abcdef0123456789abcdef01", freigegeben: false, geaendert: true, fehlerhaft: null };

export async function starte(t: TestContext, ordner: string, heute = "2026-10-05", stand = STAND): Promise<App> {
  const laufend = await starteServer({ wurzel: ordner, heute: () => heute, beispiel: false, stand, port: 0 });
  t.after(() => { laufend.server.closeAllConnections(); laufend.server.close(); });
  const url = new URL(laufend.adresse);
  const port = Number(url.port);
  const anmeldung = await hole(port, url.pathname + url.search);
  const cookie = String(anmeldung.kopf["set-cookie"]).split(";")[0] ?? "";
  const vorne = String(anmeldung.kopf.location).replace(/\/$/, "");
  return { laufend, port, cookie, pfad: vorne, seite: (pfad, kopf = {}) => hole(port, vorne + pfad, { cookie, ...kopf }) };
}

/** Besucht alle Seiten, die über Verweise erreichbar sind. */
export async function alleSeiten(app: App): Promise<Map<string, string>> {
  const seiten = new Map<string, string>();
  const offen = ["/"];
  for (let pfad = offen.pop(); pfad !== undefined; pfad = offen.pop()) {
    if (seiten.has(pfad)) continue;
    const { status, text } = await app.seite(pfad);
    if (status !== 200) throw new Error(`${pfad}: ${status}`);
    seiten.set(pfad, text);
    for (const [, ziel = ""] of text.matchAll(/<a [^>]*?href="([^"]+)"/g)) if (ziel.startsWith("./")) offen.push(ziel.slice(1).replaceAll("&amp;", "&"));
  }
  return seiten;
}
