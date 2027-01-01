/** Die Website hat eine Adresse, sie steht in web/src/adresse.ts. Die frühere bleibt nur, wo sie gebraucht wird. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { ADRESSE, NAME } from "../web/src/adresse.ts";

const wurzel = resolve(import.meta.dirname, "..");
const lies = (datei: string): string => readFileSync(resolve(wurzel, datei), "utf8");

/** Nur diese Stellen, je mit Grund. */
const ERLAUBT: Readonly<Record<string, RegExp>> = {
  "web/src/config.ts": /fruehere: \[.*\]/g, // für Datenschutz und Impressum
  "web/pruefung/worker.test.ts": /'steuern\.dev'/g, // von dort geht nichts an die Statistik
  "web/wrangler.jsonc": /\/\/ steuern\.dev bleibt zugeordnet|"pattern": "steuern\.dev"/g, // hält die Umleitung am Leben
  "packages/rechenkern/src/akte/kalender.ts": /@steuern\.dev`|steuern\.dev bleibt/g, // Kennung schon importierter Termine
  "packages/abruf/src/schluesselbund.ts": /`steuern\.dev \$\{dienst\}`/g, // Name schon gespeicherter Schlüssel
  "docs/abruf.md": /`steuern\.dev (qonto|stripe)`/g,
  "scripts/adresse.test.ts": /[^]*/g,
};

const reste = (datei: string, text: string): string[] =>
  text.replace(ERLAUBT[datei] ?? /$^/, "").split("\n").filter((zeile) => /steuern\.dev/i.test(zeile)).map((zeile) => `${datei}: ${zeile.trim().slice(0, 160)}`);

test("Die frühere Adresse steht nur noch an den erlaubten Stellen", () => {
  const dateien = execFileSync("git", ["grep", "-lIi", "--untracked", "-F", "steuern.dev"], { cwd: wurzel, encoding: "utf8" }).trim().split("\n");
  assert.deepEqual(dateien.flatMap((d) => reste(d, lies(d))), []);
  assert.deepEqual(Object.keys(ERLAUBT).filter((d) => !dateien.includes(d)), [], "Nicht mehr nötige Ausnahme bitte streichen");
});

test("Der Test erkennt alte Adressen, auch in Dateien mit Ausnahme", () => {
  assert.equal(reste("README.md", "Website: https://steuern.dev").length, 1);
  assert.equal(reste("README.md", "Mail: kontakt@steuern.dev").length, 1);
  assert.equal(reste("README.md", "Website: https://steuer.so").length, 0);
  assert.equal(reste("web/wrangler.jsonc", '{ "pattern": "steuern.dev" }\n// https://steuern.dev').length, 1);
});

test("Feste Dateien nennen dieselbe Adresse wie adresse.ts", () => {
  for (const [datei, text] of [
    ["web/public/robots.txt", `Sitemap: ${ADRESSE}/sitemap.xml`],
    ["web/public/_headers", `Link: <${ADRESSE}/:splat>; rel="canonical"`],
    ["web/public/_headers", `Link: <${ADRESSE}/>; rel="canonical"`],
    ["web/wrangler.jsonc", `{ "pattern": "${NAME}", "custom_domain": true }`],
    ["README.md", `Website: <${ADRESSE}>`],
    ["llms.txt", `Website: ${ADRESSE}`],
    ["CITATION.cff", `url: "${ADRESSE}"`],
    ["LICENSE.md", `(${ADRESSE})`],
    ["LICENSE-VORLAGEN.md", `(${ADRESSE})`],
  ] as const) assert.ok(lies(datei).includes(text), `${datei}: ${text}`);
});
