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
    // Je Abruf eine eigene Verbindung: App und Test teilen sich einen Prozess. Rechnet er länger als 5 Sekunden am Stück, schließt die App eine offene.
    const r = request({ host: "127.0.0.1", port, path: pfad, method, headers: kopf, agent: false }, (res) => {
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
  const besucht = new Set<string>();
  const offen = ["/"];
  for (let pfad = offen.pop(); pfad !== undefined; pfad = offen.pop()) {
    if (besucht.has(pfad)) continue;
    besucht.add(pfad);
    const { status, text } = await app.seite(pfad);
    if (status !== 200) throw new Error(`${pfad}: ${status}`);
    // Eine Excel-Datei ist keine Seite. Dass der Verweis geht, ist hier schon geprüft.
    if (pfad.startsWith("/tabelle?")) continue;
    seiten.set(pfad, text);
    for (const [, ziel = ""] of text.matchAll(/<a [^>]*?href="([^"]+)"/g)) if (ziel.startsWith("./")) offen.push(ziel.slice(1).replaceAll("&amp;", "&"));
  }
  return seiten;
}

/**
 * Prüft, dass etwas höchstens `mal` so lange dauert wie eine einfache Arbeit an denselben Daten. Feste Grenzen in
 * Millisekunden scheitern auf langsamen Rechnern. Last von außen macht nur langsamer, deshalb zählt je der schnellste Versuch.
 */
export async function hoechstens(t: TestContext, was: string, mal: number, vergleich: () => unknown, arbeit: () => unknown): Promise<void> {
  const messe = async (f: () => unknown): Promise<number> => { const start = performance.now(); await f(); return performance.now() - start; };
  let [a, b] = [Infinity, Infinity];
  for (let i = 0; i < 6 && (i < 2 || b > a * mal); i++) {
    a = Math.min(a, await messe(vergleich));
    b = Math.min(b, await messe(arbeit));
  }
  t.diagnostic(`${was}: ${b.toFixed(1)} ms, Vergleich ${a.toFixed(1)} ms, Verhältnis ${(b / a).toFixed(1)} von höchstens ${mal}`);
  if (b > a * mal) throw new Error(`${was} ist zu langsam: ${(b / a).toFixed(1)}-mal so lange wie der Vergleich, erlaubt ist ${mal}.`);
}

/** Die App zeigt statt der Kennung einen Verweis auf die Buchung. Zum Vergleich wird beides zur Kennung. */
export function ausApp(text: string): string[] {
  const abschnitt = /<h2>Hinweise<\/h2>[\s\S]*?<\/section>/.exec(text)?.[0] ?? "";
  return [...abschnitt.matchAll(/<li>([\s\S]*?)<\/li>/g)].map(([, li = ""]) =>
    li.replace(/<a href="[^"]*[?;]id=([^"&]+)"[^>]*>[^<]*<\/a>/g, (_, id: string) => `[${decodeURIComponent(id)}]`)
      .replace(/<[^>]*>/g, "").replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&"));
}

/** Erledigt alles, aber höchstens `zugleich` auf einmal. Sonst stehen sich die Programme auf kleinen Rechnern im Weg. */
export async function nebeneinander<T>(liste: readonly T[], zugleich: number, erledige: (x: T) => Promise<void>): Promise<void> {
  const rest = liste.values();
  await Promise.all(Array.from({ length: zugleich }, async () => { for (const x of rest) await erledige(x); }));
}
