/** Ergebnisse zum Herunterladen als Excel-Datei, dieselben Tabellen wie `--tabelle` im Terminal. Es entsteht keine Datei im Ordner. */
import { type Mappe, type Umstaende, abschlussMappe, buecherMappe, buecherVorlaeufigWeil, euerMappe, schaetzungText, voranmeldungMappe, vorlaeufigWeil, xlsxTeile } from "@steuern/rechenkern";
import { fehlerhaftText, packeZip, standText } from "@steuern/umgebung";
import { fuehrtBuecher, ladeBuecher, standAus, tagVon } from "./buecher.ts";
import type { Datei } from "./daten.ts";
import { type Html, html } from "./html.ts";
import { type Rahmen, adresse, vorDemAbsenden } from "./seiten.ts";

/** `teil` ist der Zeitraum der Voranmeldung oder der Stand der Bücher. */
export type Art = "euer" | "voranmeldung" | "abschluss" | "buecher";
interface Inhalt { name: string; vorlaeufig: readonly string[]; mappe: () => Mappe }

function inhaltVon(r: Rahmen, d: Datei, art: string, teil: string): Inhalt | null {
  const u = (schaetzungen: readonly string[], offen: readonly string[]): Umstaende => ({
    heute: r.bestand.heute, schaetzungen, offen, programm: r.stand === null ? "" : `${standText(r.stand)}${r.stand.fehlerhaft ? ` ACHTUNG: ${fehlerhaftText(r.stand.fehlerhaft)}` : ""}`,
  });
  if (art === "euer" && d.art === "betrieb" && d.euer) {
    const { euer } = d;
    const umstaende = u(d.schaetzungen.map((s) => schaetzungText(s)), [...d.klaeren, ...d.fragen.map((f) => f.text)]);
    return { name: `euer-${d.jahr}`, vorlaeufig: vorlaeufigWeil(umstaende, `${d.jahr}-12-31`), mappe: () => euerMappe(euer, umstaende) };
  }
  if (art === "voranmeldung" && d.art === "betrieb") {
    const z = d.voranmeldungen.find((x) => x.zeitraum.schluessel === teil);
    const v = z?.voranmeldung;
    if (!z || !v) return null;
    const { geschaetzt, fragen } = vorDemAbsenden(d, z);
    const umstaende = u(geschaetzt.map((s) => schaetzungText(s)), [...d.klaeren, ...fragen.map((f) => f.text)]);
    return { name: `voranmeldung-${z.zeitraum.schluessel.toLowerCase()}`, vorlaeufig: vorlaeufigWeil(umstaende, z.zeitraum.bis), mappe: () => voranmeldungMappe(v, umstaende) };
  }
  if (art === "abschluss" && d.art === "holding") {
    const umstaende = u(d.schaetzungen.map((s) => schaetzungText(s)), [...new Set([...d.abschluss.offen, ...d.fragen.map((f) => f.text)])]);
    return { name: `abschluss-${d.jahr}`, vorlaeufig: vorlaeufigWeil(umstaende, `${d.jahr}-12-31`), mappe: () => abschlussMappe(d.abschluss, umstaende) };
  }
  if (art === "buecher" && fuehrtBuecher(d)) {
    const stand = standAus(d, r.bestand.heute, teil);
    if (stand === undefined) return null;
    const { buecher, schaetzungen } = ladeBuecher(r.bestand, d, tagVon(stand));
    if (!buecher) return null;
    const umstaende = u(schaetzungen.map((s) => `${s.pfad}: ${schaetzungText(s)}`), d.art === "kaputt" ? [] : d.fragen.map((f) => f.text));
    return { name: `buecher-${stand}`, vorlaeufig: buecherVorlaeufigWeil(buecher, umstaende), mappe: () => buecherMappe(buecher, umstaende) };
  }
  return null;
}

export function tabelle(r: Rahmen, d: Datei, art: string, teil: string): { name: string; bytes: Buffer } | null {
  const i = inhaltVon(r, d, art, teil);
  return i && { name: `${i.name}.xlsx`, bytes: packeZip(xlsxTeile(i.mappe())) };
}

/** Verweis zum Herunterladen. Ist das Ergebnis vorläufig, steht es auch auf dem Ausdruck. */
export function weitergabe(r: Rahmen, d: Datei, art: Art, teil = ""): Html | null {
  const i = inhaltVon(r, d, art, teil);
  if (!i) return null;
  const gruende = i.vorlaeufig;
  return html`${gruende.length > 0 && html`<p class="nur-drucken"><strong>Vorläufig.</strong> ${gruende.join(" ")}</p>`}
<p class="nicht-drucken"><a href="${adresse("/tabelle", { datei: d.pfad, art, ...(teil === "" ? {} : { teil }) })}" download="${i.name}.xlsx">Als Excel-Datei laden</a>. Als PDF: Drucken mit Strg+P, am Mac mit Cmd+P, und dort „Als PDF sichern“ wählen.</p>`;
}
