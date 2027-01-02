/**
 * Sucht in allen Dateien, die Git kennt, nach offensichtlich echten Daten: Belegdateien, IBAN, Steuernummer, Steuer-ID.
 * Findet nicht alles. Meldet nur die Stelle, nie den Fund selbst, weil Protokolle der CI öffentlich sein können.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BELEGDATEI = /\.(pdf|csv|ods|numbers|docx?|heic|tiff?|sta|mt940|camt[^/]*|pfx|p12|pem|zip|eml)$/i;
/** Excel-Dateien, Vorlagen und Add-ins, auch umbenannt, z. B. „.xlsx.bak“ */
const EXCELDATEI = /\.xl(s[xmb]?|t[xm]?|am)(?![a-z0-9])[^/]*$/i;
/** Erfundene Tabellen in einem Ordner „beispiel“ sind erlaubt, ihr Inhalt wird trotzdem geprüft. */
const BEISPIELTABELLE = /(^|\/)beispiel\/.*\.csv$/;
/**
 * In gepackte Dateien sieht die Prüfung nicht hinein. Erlaubt ist deshalb nur genau diese Datei an genau diesem Ort, mit ihrer SHA-256-Prüfsumme.
 * Wer sie ändert, liest sie vorher ganz, auch Metadaten, Kommentare und Bilder, und trägt dann die neue Prüfsumme ein.
 */
const GELESEN = new Map([["packages/cli/beispiel/konto/umsaetze-2026-03.xlsx", "83c553484d0519eea2d097bc20beb74989c24d6a9cc01607367945989d1f35ce"]]);
const FOTO = /\.jpe?g$/i;
/** Prüfsummen und Kennungen in Lockdateien sind keine Steuerdaten. */
const OHNE_INHALT = /(^|\/)pnpm-lock\.yaml$/;
/** Offizielle oder offensichtlich erfundene Beispiele, ohne Leerzeichen. */
const ERLAUBT = new Set(["DE89370400440532013000", "12/345/67890", "123/456/78901", "123/4567/8901", "9999012345678"]);

/** Prüfziffer nach ISO 13616 (Rest 97), damit beliebige Kennungen nicht auffallen. */
export function istIban(text: string): boolean {
  const iban = text.replaceAll(" ", "");
  const ziffern = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (b) => String(b.charCodeAt(0) - 55));
  return BigInt(ziffern) % 97n === 1n;
}

/** Prüfziffer nach ISO 7064 (Mod 11, 10). In den ersten zehn Stellen kommt genau eine Ziffer mehrfach vor. */
export function istSteuerId(text: string): boolean {
  const ziffern = [...text.replaceAll(" ", "")].map(Number);
  const vorne = ziffern.slice(0, 10);
  const mehrfach = [...new Set(vorne)].filter((z) => vorne.filter((x) => x === z).length > 1);
  if (ziffern[0] === 0 || mehrfach.length !== 1) return false;
  let produkt = 10;
  for (const z of vorne) {
    const s = (z + produkt) % 10 || 10;
    produkt = (s * 2) % 11;
  }
  return (11 - produkt) % 10 === ziffern[10];
}

const MUSTER: readonly { name: string; suche: RegExp; echt: (fund: string, zeile: string) => boolean }[] = [
  { name: "IBAN", suche: /\b(?:DE\d{2}(?: ?\d{4}){4} ?\d{2}|AT\d{2}(?: ?\d{4}){4}|CH\d{2}(?: ?\d{4}){4} ?\d)\b/g, echt: istIban },
  { name: "Steuernummer", suche: /(?<![\d/.-])\d{2,3}\/\d{3,4}\/\d{4,5}(?![\d/-])/g, echt: () => true },
  { name: "Steuernummer", suche: /\b\d{4}0\d{8}\b/g, echt: (_, zeile) => /steuer-?(nummer|nr)|st\.? ?-?nr/i.test(zeile) },
  { name: "Steuer-ID", suche: /(?<![\d.,-])\d{2} ?\d{3} ?\d{3} ?\d{3}(?![\d.,-])/g, echt: istSteuerId },
];

export function pruefeInhalt(datei: string, inhalt: string): string[] {
  return inhalt.split("\n").flatMap((zeile, i) =>
    MUSTER.flatMap(({ name, suche, echt }) =>
      [...zeile.matchAll(suche)]
        .filter(([fund]) => !ERLAUBT.has(fund.replaceAll(" ", "")) && echt(fund, zeile))
        .map(() => `${datei}:${i + 1}: sieht aus wie eine echte ${name}`),
    ),
  );
}

export function pruefeDateiname(datei: string, bytes?: Uint8Array): string[] {
  if (BEISPIELTABELLE.test(datei)) return [];
  if (bytes && GELESEN.get(datei) === createHash("sha256").update(bytes).digest("hex")) return [];
  if (BELEGDATEI.test(datei) || EXCELDATEI.test(datei) || (FOTO.test(datei) && !datei.startsWith("web/"))) return [`${datei}: sieht aus wie ein Beleg oder Kontoauszug`];
  return [];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const wurzel = resolve(process.argv[2] ?? join(import.meta.dirname, ".."));
  const dateien = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--deduplicate"], { cwd: wurzel, encoding: "utf8" }).split("\0").filter(Boolean);
  const funde = dateien.flatMap((datei) => {
    let bytes: Buffer | undefined;
    try {
      bytes = readFileSync(join(wurzel, datei));
    } catch {
      // gelöscht, aber noch im Index, oder Untermodul. Der Name zählt trotzdem.
    }
    const name = pruefeDateiname(datei, bytes);
    if (name.length > 0 || OHNE_INHALT.test(datei) || !bytes) return name;
    const inhalt = bytes.toString("utf8");
    return inhalt.includes("\0") ? [] : pruefeInhalt(datei, inhalt);
  });
  for (const f of funde) console.error(f);
  if (funde.length > 0) {
    console.error("\nEchte Steuerdaten gehören nicht in dieses Repo. War es echt, bitte melden: Die Daten stehen auch in der Git-Historie.\nIst es erfunden, nimm ein Beispiel aus ERLAUBT in scripts/daten.ts.");
    process.exitCode = 1;
  } else console.log(`${dateien.length} Dateien geprüft, nichts gefunden.`);
}
