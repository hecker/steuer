import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { networkInterfaces, tmpdir } from "node:os";
import { connect } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { NIE_ENTHALTEN, umfang } from "@steuern/rechenkern";
import { standText } from "@steuern/umgebung";
import { alsHtmlText } from "../src/html.ts";
import { STAND, alleSeiten, hole, neuerOrdner, starte, wurzel } from "./hilfe.ts";

const BEISPIEL = join(wurzel, "beispiel/steuerordner");
const DATEI = "/datei?datei=2026%2Fbuchungen-2026.json";

test("Hört nur auf 127.0.0.1", async (t) => {
  const app = await starte(t, BEISPIEL);
  assert.equal((app.laufend.server.address() as { address: string }).address, "127.0.0.1");
  const fremde = Object.values(networkInterfaces()).flat().find((n) => n?.family === "IPv4" && !n.internal)?.address;
  if (fremde) {
    const offen = await new Promise((gut) => {
      const s = connect({ host: fremde, port: app.port, timeout: 1000 }, () => { s.destroy(); gut(true); });
      s.on("error", () => gut(false)).on("timeout", () => { s.destroy(); gut(false); });
    });
    assert.equal(offen, false);
  }
});

test("Fremder Host, Origin oder fremde Seite wird abgelehnt, auch mit gültigem Cookie", async (t) => {
  const app = await starte(t, BEISPIEL);
  const hier = `127.0.0.1:${app.port}`;
  assert.equal((await app.seite(DATEI, { host: hier, origin: `http://${hier}`, "sec-fetch-site": "same-origin" })).status, 200);
  for (const kopf of [
    { host: "boese.example" }, { host: `boese.example:${app.port}` }, { host: `localhost:${app.port}` }, { host: "127.0.0.1" }, { host: `127.0.0.1.boese.example:${app.port}` },
    { origin: "http://boese.example" }, { origin: "null" }, { origin: "http://127.0.0.1:1" }, { origin: `https://${hier}` },
    { "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" },
  ] as Record<string, string>[]) {
    for (const pfad of [DATEI, "/stil.css"]) {
      const a = await app.seite(pfad, kopf);
      assert.equal(a.status, 403, JSON.stringify(kopf));
      assert.doesNotMatch(a.text, /Fotostudio/);
      assert.equal(a.kopf["access-control-allow-origin"], undefined);
    }
  }
});

test("Ohne Anmeldung keine Daten, die Einmaladresse gilt einmal", async (t) => {
  const app = await starte(t, BEISPIEL);
  for (const kopf of [{}, { cookie: "" }, { cookie: `${app.cookie}x` }, { cookie: `steuern-${app.port}=` }] as Record<string, string>[]) {
    const a = await hole(app.port, app.pfad + DATEI, kopf);
    assert.equal(a.status, 403);
    assert.doesNotMatch(a.text, /Fotostudio/);
  }
  assert.equal((await hole(app.port, "/?schluessel=falsch")).status, 403);
  const einmal = new URL(app.laufend.einmaladresse).search;
  const erste = await hole(app.port, `/${einmal}`);
  assert.equal(erste.status, 303);
  assert.equal(erste.kopf.location, `${app.pfad}/`);
  assert.match(app.pfad, /^\/[\w-]{22}$/);
  assert.ok(String(erste.kopf["set-cookie"]).endsWith(`; HttpOnly; SameSite=Strict; Path=${app.pfad}/`));
  assert.equal((await hole(app.port, DATEI, { cookie: app.cookie })).status, 403);
  assert.equal((await hole(app.port, `/${einmal}`)).status, 403);
});

test("Nur GET und HEAD", async (t) => {
  const app = await starte(t, BEISPIEL);
  for (const m of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]) assert.equal((await hole(app.port, app.pfad + DATEI, { cookie: app.cookie }, m)).status, 405);
  const kopf = await hole(app.port, app.pfad + DATEI, { cookie: app.cookie }, "HEAD");
  assert.deepEqual([kopf.status, kopf.text], [200, ""]);
});

test("Strenge Kopfzeilen, kein Skript, nichts Fremdes auf allen Seiten", async (t) => {
  const app = await starte(t, join(wurzel, "beispiel"));
  const { kopf } = await app.seite(DATEI.replace("2026", "steuerordner%2F2026"));
  const csp = String(kopf["content-security-policy"]);
  assert.match(csp, /^default-src 'none';/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.doesNotMatch(csp, /script-src|unsafe|http|\*/);
  assert.match(csp, /form-action 'none'/);
  // Nur die Suche hat ein Formular. Es darf nur an die App gehen.
  assert.equal((await app.seite("/buchungen?datei=atelier-2025.json")).kopf["content-security-policy"], csp.replace("form-action 'none'", "form-action 'self'"));
  assert.equal(kopf["cache-control"], "no-store");
  assert.equal(kopf["x-content-type-options"], "nosniff");
  assert.equal(kopf["referrer-policy"], "no-referrer");
  const seiten = await alleSeiten(app);
  assert.ok(seiten.size > 60);
  for (const [pfad, text] of seiten) {
    assert.doesNotMatch(text, /<script|<iframe|<img|<object|<style| style=| on[a-z]+=/i, pfad);
    for (const [, ziel = ""] of text.matchAll(/(?:href|src)="([^"]*)"/g)) assert.match(ziel, /^(#|\.\/)/, pfad);
    for (const [form] of text.matchAll(/<form[^>]*>/g)) assert.equal(form, '<form class="filter" action="./buchungen" method="get" role="search">', pfad);
    assert.doesNotMatch(text.replace(/(nie unter|höchstens bis) null/g, ""), /undefined|NaN|\[object|\bnull\b/, pfad);
  }
  assert.doesNotMatch(readFileSync(join(wurzel, "packages/app/src/stil.css"), "utf8"), /url\(|@import/);
});

test("Pfade aus der Adresse öffnen nichts", async (t) => {
  const fremd = neuerOrdner();
  const o = neuerOrdner();
  writeFileSync(join(fremd, "buchungen-2026.json"), readFileSync(join(BEISPIEL, "2026/buchungen-2026.json")));
  symlinkSync(join(fremd, "buchungen-2026.json"), join(o, "buchungen-2026.json"));
  symlinkSync(fremd, join(o, "2026"));
  const app = await starte(t, o);
  assert.match((await app.seite("/")).text, /noch keine Buchungsdatei[\s\S]*symbolische Links\): 2/);
  for (const p of [`${fremd}/buchungen-2026.json`, "../../../etc/passwd", "buchungen-2026.json", "2026/buchungen-2026.json", "", "%00"]) {
    const a = await app.seite(`/datei?datei=${encodeURIComponent(p)}`);
    assert.equal(a.status, 404, p);
    assert.doesNotMatch(a.text, /Fotostudio|root:/);
  }
  for (const p of ["/../package.json", "/%2e%2e/package.json", "/main.ts", "//boese.example/", "/__proto__", "/constructor"]) {
    assert.notEqual((await app.seite(p)).status, 200, p);
    assert.notEqual((await hole(app.port, p, { cookie: app.cookie })).status, 200, p);
  }
});

test("Inhalte aus Dateien bleiben Text", async (t) => {
  const o = neuerOrdner();
  const boese = `"><script>alert(1)</script><img src=x onerror='alert(2)'>`;
  const daten = {
    format: "steuern-buchungen/1", jahr: 2026, firma: { name: boese, rechtsform: "freiberufler", umsatzsteuer: "ist", voranmeldung: "quartal" },
    buchungen: [{ id: boese, art: "ausgabe", text: `\u202e${boese}`, beleg: boese, notiz: boese, kategorie: "miete", steuerfall: "ohne-umsatzsteuer", netto: "1,00", rechnungsdatum: "2026-01-05", leistungsdatum: "2026-01-05", zahlungsdatum: "2026-01-05" }],
  };
  writeFileSync(join(o, "buchungen-2026.json"), JSON.stringify(daten));
  writeFileSync(join(o, "buchungen-kaputt.json"), JSON.stringify({ ...daten, [boese]: 1 }));
  writeFileSync(join(o, "offene-punkte-2026.md"), `- ${boese}`);
  if (process.platform !== "win32") writeFileSync(join(o, "<b onclick=1>.json"), "{");
  const seiten = await alleSeiten(await starte(t, o));
  assert.ok(seiten.size >= 8);
  for (const [pfad, text] of seiten) {
    assert.doesNotMatch(text, /<script|<img|<b |\u202e/, pfad);
  }
  assert.match([...seiten.values()].join(), /&lt;script&gt;/);
});

test("Leerer Ordner, kaputte Datei, Reparatur ohne Neustart", async (t) => {
  const o = neuerOrdner();
  const app = await starte(t, o);
  assert.match((await app.seite("/")).text, /noch keine Buchungsdatei/);
  const datei = join(o, "buchungen-2026.json");
  writeFileSync(datei, '{"format": "steuern-buchungen/1", ');
  assert.match((await app.seite("/")).text, /lässt sich nicht auswerten[\s\S]*kein gültiges JSON/);
  writeFileSync(join(o, "ergebnis.json"), "{}");
  writeFileSync(datei, readFileSync(join(BEISPIEL, "2026/buchungen-2026.json")));
  assert.match((await app.seite("/")).text, /476,92/);
});

test("Kaputte Datei neben guter: steht oben, die gute bleibt sichtbar", async (t) => {
  const o = neuerOrdner();
  writeFileSync(join(o, "buchungen-2025.json"), "[]");
  writeFileSync(join(o, "buchungen-2026.json"), readFileSync(join(BEISPIEL, "2026/buchungen-2026.json")));
  assert.match((await (await starte(t, o)).seite("/")).text, /buchungen-2025\.json[\s\S]*in Ordnung bringen[\s\S]*Umsatzsteuer 3\. Quartal 2026/);
});

test("Ändert keine Datei", async (t) => {
  const o = neuerOrdner();
  mkdirSync(join(o, "2026"));
  writeFileSync(join(o, "2026/buchungen-2026.json"), readFileSync(join(BEISPIEL, "2026/buchungen-2026.json")));
  const stand = () => (readdirSync(o, { recursive: true }) as string[]).sort().map((p) => { const s = statSync(join(o, p)); return [p, s.mtimeMs, s.size, s.ino]; });
  const vorher = stand();
  await alleSeiten(await starte(t, o));
  assert.deepEqual(stand(), vorher);
  for (const f of readdirSync(join(wurzel, "packages/app/src")).filter((x) => x.endsWith(".ts"))) {
    assert.doesNotMatch(readFileSync(join(wurzel, "packages/app/src", f), "utf8"), /writeFile|appendFile|createWriteStream|unlink|rename|mkdir|\brm(Sync)?\(|\bfetch\(|https?:\/\/(?!\$\{)/, f);
  }
});

test("Fehlende Fristen: kurzer Satz mit Link, volle Liste bei den Grenzen", async (t) => {
  const app = await starte(t, join(wurzel, "beispiel"));
  for (const p of ["/", DATEI.replace("2026", "steuerordner%2F2026"), "/datei?datei=holding-2026.json"]) {
    assert.match((await app.seite(p)).text, /<p>Nicht alle Fristen stehen hier\. <a href="\.\/grenzen#fristen">Was fehlt<\/a>/, p);
  }
  const { text } = await app.seite("/grenzen");
  const liste = text.slice(text.indexOf('<section id="fristen">'));
  for (const f of ["Einkommensteuer, Körperschaftsteuer und Gewerbesteuer", "Sondervorauszahlung", "Zusammenfassende Meldung", "Lohnsteuer", "Jahresabschluss", "Bescheiden", "Fristverlängerungen"]) assert.ok(liste.includes(f), f);
});

test("Der Gewinn nennt sichtbar, was nicht unterstützt ist", async (t) => {
  const { text } = await (await starte(t, BEISPIEL)).seite("/gewinn?datei=2026%2Fbuchungen-2026.json");
  const stelle = text.indexOf("Trifft etwas davon zu, stimmt dieses Ergebnis nicht:");
  assert.ok(stelle > 0);
  assert.equal(text.slice(0, stelle).split("<details").length, text.slice(0, stelle).split("</details>").length);
});

test("Jede Seite nennt Version und Commit, eine fehlerhafte Version warnt oben", async (t) => {
  const fehlerhaft = { version: "9.8.7", gemeldet: "2027-02-01", kurz: "Erfunden.", fehler: "Erfundener Fehler.", wasTun: "Bitte 9.8.8 verwenden." };
  for (const [pfad, text] of await alleSeiten(await starte(t, BEISPIEL))) {
    assert.ok(text.includes(`<p>${standText(STAND)}</p>\n</footer>`), pfad);
    assert.doesNotMatch(text, /Achtung/, pfad);
  }
  for (const [pfad, text] of await alleSeiten(await starte(t, BEISPIEL, "2026-10-05", { ...STAND, fehlerhaft }))) {
    assert.match(text.slice(0, text.indexOf("<main")), /Achtung:<\/strong> Version 9\.8\.7 ist fehlerhaft: Erfundener Fehler\. Bitte 9\.8\.8/, pfad);
  }
});

test("Voranmeldung und Übersicht der Grenzen nennen alle nicht unterstützten Fälle", async (t) => {
  const app = await starte(t, BEISPIEL);
  const [ustva] = umfang();
  const voranmeldung = (await app.seite("/umsatzsteuer?datei=2026%2Fbuchungen-2026.json")).text;
  for (const p of ustva?.nichtUnterstuetzt ?? []) assert.ok(voranmeldung.includes(alsHtmlText(p)), p);
  const { text } = await app.seite("/grenzen");
  for (const p of [...umfang().flatMap((u) => [u.titel, ...u.nichtUnterstuetzt, ...u.ausschluesse]), ...NIE_ENTHALTEN]) assert.ok(text.includes(alsHtmlText(p)), p);
});

test("Start über die Befehlszeile: Adresse im Terminal führt zur App", async (t) => {
  const kind: ChildProcess = spawn(process.execPath, [join(wurzel, "packages/app/src/main.ts"), "--beispiel", "--ohne-browser"], { stdio: ["ignore", "pipe", "inherit"] });
  t.after(() => kind.kill());
  let ausgabe = "";
  await new Promise<void>((gut, schlecht) => {
    kind.stdout?.on("data", (teil: Buffer) => { ausgabe += teil.toString("utf8"); if (ausgabe.includes("Version ")) gut(); });
    kind.on("exit", (code) => schlecht(new Error(`Beendet mit ${code}: ${ausgabe}`)));
  });
  const adresse = new URL(/http:\S+/.exec(ausgabe)?.[0] ?? "");
  const port = Number(adresse.port);
  const anmeldung = await hole(port, adresse.pathname + adresse.search);
  assert.equal(anmeldung.status, 303);
  const seite = await hole(port, String(anmeldung.kopf.location), { cookie: String(anmeldung.kopf["set-cookie"]).split(";")[0] ?? "" });
  assert.match(seite.text, /Fotostudio/);
});

test("Start ohne Ordner: Steuerunterlagen, sonst der frühere Ordner Steuern, nie der des Programms", (t) => {
  const nutzer = mkdtempSync(join(tmpdir(), "steuern-nutzer-"));
  t.after(() => rmSync(nutzer, { recursive: true, force: true }));
  const meldung = (): string => spawnSync(process.execPath, [join(wurzel, "packages/app/src/main.ts"), "--ohne-browser"], { encoding: "utf8", env: { ...process.env, HOME: nutzer, USERPROFILE: nutzer } }).stderr;
  const [neu, frueher] = [join(nutzer, "Steuerunterlagen"), join(nutzer, "Steuern")];
  assert.ok(meldung().startsWith(`Den Ordner „${neu}“ gibt es nicht.`));
  symlinkSync(wurzel, frueher, process.platform === "win32" ? "junction" : "dir");
  assert.ok(meldung().startsWith(`Den Ordner „${neu}“ gibt es nicht.`));
  unlinkSync(frueher);
  // Dateien statt Ordner: So endet der Start mit einer Meldung, die den gewählten Namen nennt.
  writeFileSync(frueher, "");
  assert.ok(meldung().startsWith(`„${frueher}“ ist kein Ordner`));
  writeFileSync(neu, "");
  assert.ok(meldung().startsWith(`„${neu}“ ist kein Ordner`));
});

test("Start ohne Ordner: Gibt es beide, nennen Terminal und Seite den anderen", async (t) => {
  const nutzer = mkdtempSync(join(tmpdir(), "steuern-nutzer-"));
  t.after(() => rmSync(nutzer, { recursive: true, force: true }));
  for (const name of ["Steuerunterlagen", "Steuern"]) mkdirSync(join(nutzer, name));
  const hinweis = /auch den Ordner Steuern\. Die App zeigt hier nur Steuerunterlagen\. Den anderen zeigt: pnpm app ~\/Steuern/;
  const starteApp = async (...args: string[]): Promise<{ ausgabe: string; seite: string }> => {
    const kind = spawn(process.execPath, [join(wurzel, "packages/app/src/main.ts"), "--ohne-browser", ...args], { env: { ...process.env, HOME: nutzer, USERPROFILE: nutzer } });
    t.after(() => kind.kill());
    let ausgabe = "";
    await new Promise<void>((gut, schlecht) => {
      kind.stdout.on("data", (teil: Buffer) => { ausgabe += teil.toString("utf8"); if (ausgabe.includes("Version ")) gut(); });
      kind.on("exit", (code) => schlecht(new Error(`Beendet mit ${code}: ${ausgabe}`)));
    });
    const adresse = new URL(/http:\S+/.exec(ausgabe)?.[0] ?? "");
    const anmeldung = await hole(Number(adresse.port), adresse.pathname + adresse.search);
    return { ausgabe, seite: (await hole(Number(adresse.port), String(anmeldung.kopf.location), { cookie: String(anmeldung.kopf["set-cookie"]).split(";")[0] ?? "" })).text };
  };
  const ohne = await starteApp();
  assert.match(ohne.ausgabe, hinweis);
  assert.match(ohne.seite, hinweis);
  const mit = await starteApp(join(nutzer, "Steuerunterlagen"));
  assert.doesNotMatch(mit.ausgabe + mit.seite, hinweis);
  // Eine zweite Kopie des Programms, ein Verweis auf denselben Ordner und eine Datei sind kein zweiter Ordner mit Unterlagen.
  const frueher = join(nutzer, "Steuern");
  const ohneHinweis = async (): Promise<void> => {
    const app = await starteApp();
    assert.doesNotMatch(app.ausgabe + app.seite, hinweis);
  };
  mkdirSync(join(frueher, "packages/app/src"), { recursive: true });
  writeFileSync(join(frueher, "packages/app/src/main.ts"), "");
  await ohneHinweis();
  rmSync(frueher, { recursive: true });
  symlinkSync(join(nutzer, "Steuerunterlagen"), frueher, process.platform === "win32" ? "junction" : "dir");
  await ohneHinweis();
  unlinkSync(frueher);
  writeFileSync(frueher, "");
  await ohneHinweis();
});

test("Dunkler Modus: Text hebt sich in beiden Modi mindestens 4,5:1 vom Grund ab, gedruckt wird hell", () => {
  const css = readFileSync(join(wurzel, "packages/app/src/stil.css"), "utf8");
  const [hell, dunkel] = [...css.matchAll(/:root \{([^}]*)\}/g)].map((m) => new Map([...(m[1] ?? "").matchAll(/--([a-z]+): #([0-9a-f]{6});/g)].map((x) => [x[1] ?? "", x[2] ?? ""])));
  assert.ok(hell && dunkel);
  assert.deepEqual([...dunkel.keys()], [...hell.keys()]);
  assert.match(css, /@media screen and \(prefers-color-scheme: dark\)/);
  const helligkeit = (farbe: string): number => [0.2126, 0.7152, 0.0722].reduce((summe, anteil, i) => {
    const x = parseInt(farbe.slice(i * 2, i * 2 + 2), 16) / 255;
    return summe + anteil * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  }, 0);
  for (const farben of [hell, dunkel]) {
    const kontrast = (a: string, b: string): number => {
      const [x = 0, y = 0] = [a, b].map((n) => helligkeit(farben.get(n) ?? "")).sort((p, q) => q - p);
      return (x + 0.05) / (y + 0.05);
    };
    for (const text of ["text", "leise", "akzent", "warnung"]) assert.ok(kontrast(text, "grund") >= 4.5, text);
    assert.ok(kontrast("text", "markiert") >= 4.5);
    assert.ok(kontrast("rahmen", "grund") >= 3);
  }
});
