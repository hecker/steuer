/** Buchungsstapel im DATEV-Format: Eingaben zusammenstellen, Datei schreiben, Ergebnis zeigen. Überschreibt nie etwas und sendet nichts. */
import { closeSync, openSync, realpathSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { type Datevstapel, type Stapelquelle, type Stapelwahl, SteuernFehler, type Tag, alsText, ausBuechern, ausEuer, berechneBuecher, leseBuchhaltung, leseJahresdateien, leseZeitraum, tagAlsText } from "@steuern/rechenkern";
import { NUR_ORDNER, eingabepfad, enthaelt } from "@steuern/umgebung";
import { kurz, liste } from "./ausgabe.ts";

const PROGRAMM = realpathSync(resolve(import.meta.dirname, "../../.."));

/** Eine Buchungsdatei allein ist eine EÜR, alles andere ein Jahresabschluss. */
export function datevQuelle(inhalte: readonly string[], stand: Tag | null): Stapelquelle {
  const [erste = ""] = inhalte;
  if (inhalte.length === 1 && /"format"\s*:\s*"steuern-buchungen\/1"/.test(erste)) {
    const { buchhaltung, hinweise } = leseBuchhaltung(erste);
    if (buchhaltung.firma.rechtsform === "ug" || buchhaltung.firma.rechtsform === "gmbh") throw new SteuernFehler("Zu einer GmbH oder UG gehört die Abschlussdatei, z. B. --angaben abschluss-2026.json. Das Format steht in docs/abschlussdatei.md.");
    if (stand !== null) throw new SteuernFehler("--stand gibt es nur für GmbH, UG und Holding. Bei der EÜR reicht --zeitraum.");
    const q = ausEuer(buchhaltung);
    return { ...q, hinweise: [...q.hinweise, ...hinweise] };
  }
  const dateien = leseJahresdateien(inhalte, { laufend: stand !== null });
  return ausBuechern(berechneBuecher(dateien, { stand }), dateien);
}

export function datevWahl(q: Stapelquelle, zeitraum: string | null, abschluss: boolean): Stapelwahl {
  if (zeitraum === null) return { von: `${q.jahr}-01-01`, bis: q.stand, bezeichnung: String(q.jahr), abschluss };
  const z = leseZeitraum(zeitraum);
  if (z.jahr !== q.jahr) throw new SteuernFehler(`Die Dateien sind für ${q.jahr}, der Zeitraum für ${z.jahr}.`);
  return { von: z.von, bis: z.bis, bezeichnung: `${zeitraum.slice(5)}/${z.jahr}`, abschluss };
}

/** JJJJMMTTHHMMSSmmm in Ortszeit */
export function zeitstempel(d: Date): string {
  const teile: [number, number][] = [[d.getFullYear(), 4], [d.getMonth() + 1, 2], [d.getDate(), 2], [d.getHours(), 2], [d.getMinutes(), 2], [d.getSeconds(), 2], [d.getMilliseconds(), 3]];
  return teile.map(([wert, stellen]) => String(wert).padStart(stellen, "0")).join("");
}

/** Schreibt eine neue Datei in einen Ordner außerhalb des Programms und nennt ihren Pfad. */
export function schreibeNeu(eingabe: string, name: string, inhalt: Uint8Array): string {
  if (process.env[NUR_ORDNER] !== undefined) throw new SteuernFehler("Hier wird nur gelesen. Den Stapel schreibt das Programm nur im Terminal.");
  let ordner: string;
  try {
    ordner = realpathSync(eingabepfad(eingabe));
    if (!statSync(ordner).isDirectory()) throw new Error();
  } catch {
    throw new SteuernFehler(`Den Ordner „${eingabe}“ gibt es nicht. --nach braucht einen Ordner, den Namen der Datei vergibt das Programm.`);
  }
  if (enthaelt(PROGRAMM, ordner)) throw new SteuernFehler("Der Ordner gehört zum Programm. Deine Daten gehören nach außerhalb, z. B. nach ~/Steuerunterlagen/2026.");
  const pfad = join(ordner, name);
  let griff: number;
  try {
    griff = openSync(pfad, "wx", 0o600);
  } catch (fehler) {
    throw new SteuernFehler((fehler as NodeJS.ErrnoException).code === "EEXIST" ? `„${pfad}“ gibt es schon. Verschieb die alte Datei oder nimm einen anderen Ordner, das Programm überschreibt nichts.` : `„${pfad}“ lässt sich nicht schreiben. Ist der Ordner gesperrt?`);
  }
  try {
    writeFileSync(griff, inhalt);
  } catch {
    closeSync(griff);
    unlinkSync(pfad);
    throw new SteuernFehler(`„${pfad}“ lässt sich nicht schreiben. Ist der Speicher voll?`);
  }
  closeSync(griff);
  return pfad;
}

export const DATEV_VORLAGE_HINWEIS = [
  "Vorlage für die Angaben der Kanzlei. Speichere sie außerhalb des Programms, z. B. in ~/Steuerunterlagen/2026/datev-angaben.json.",
  "Die Kanzlei nennt Beraternummer, Mandantennummer, Kontenrahmen, Länge der Sachkonten und zu jedem Konto ihre Nummer. Bei „automatik“ sagt sie, ob das Konto die Umsatzsteuer selbst berechnet: true oder false.",
  "Das Programm schlägt keine Nummern vor. Danach geht es mit --kanzlei weiter, siehe docs/datev.md.",
];

/** Ähnliche Namen unterscheiden sich am Ende, z. B. im Steuersatz. Deshalb fehlt die Mitte. */
const kurzerName = (name: string): string => (name.length > 80 ? `${name.slice(0, 29)}…${name.slice(-50)}` : name);

export function datevText(s: Datevstapel, pfad: string | null): string {
  return [
    `Buchungsstapel im DATEV-Format: ${kurz(s.firma)}, ${tagAlsText(s.von)} bis ${tagAlsText(s.bis)}${s.abschluss ? ", nur Abschlussbuchungen" : ""}`,
    `Bezeichnung: ${s.bezeichnung}`,
    ...liste("VORLÄUFIG. So steht es auch in der Datei, in der Bezeichnung und bei jeder Buchung:", s.vorlaeufig),
    "", `${s.buchungen} ${s.buchungen === 1 ? "Buchung" : "Buchungen"}, zusammen ${alsText(s.summeCent)}.`,
    ...liste("Summen je Konto der Kanzlei, aus der fertigen Datei gelesen und mit den eigenen Konten verglichen:", s.konten.map((k) => `${k.ziel}${k.automatik ? " (Automatik aufgehoben)" : ""}: Soll ${alsText(k.sollCent)}, Haben ${alsText(k.habenCent)}. ${k.konten.map((e) => `${/^\d+$/.test(e.konto) ? `${e.konto} ` : ""}${kurzerName(e.name)}`).join("; ")}`)),
    ...liste("Nicht im Stapel, die Kanzlei muss es selbst buchen (Beträge für das ganze Jahr):", s.fehlt.map((f) => `${f.name}: ${alsText(f.betragCent)}. ${f.grund}: ${f.ids.map((id) => kurz(id)).join(", ")}`)),
    ...liste("Umsatzsteuer, die du selbst schuldest (§ 13b UStG, Einkäufe in anderen EU-Ländern). Sie steht NICHT im Stapel. Zeig der Kanzlei diese Liste, sie muss die Steuer selbst buchen, jede nur einmal:", s.selbstGeschuldet.map((x) => `${kurz(x.id)}, ${kurz(x.text)}${x.vermietung ? " (Vermietung, nicht Betrieb)" : ""}: ${alsText(x.steuerCent)} Steuer, ${alsText(x.vorsteuerCent)} Vorsteuer, ${x.datum === null ? "Tag noch offen" : `zählt am ${tagAlsText(x.datum)}`}`)),
    ...liste("Hinweise:", s.hinweise),
    ...liste("Nicht unterstützt:", s.nichtUnterstuetzt),
    "", pfad === null ? "Das ist die Vorschau. Die Datei entsteht mit --nach und einem Ordner." : `Geschrieben: ${pfad}`,
    "Die Datei enthält deine Steuerdaten. Gib sie nur der Kanzlei. Dieses Programm sendet nichts.", "",
  ].join("\n");
}
