/** Buchungsstapel der Kanzlei lesen: Bytes in Text umwandeln, Zuordnung anwenden, Ergebnis zeigen. Schreibt nichts. */
import { basename } from "node:path";
import {
  type Buchungspaar, type Cent, type DatevDatei, type Datevlesung, type Kontogruppe, type Stapelquelle, SteuernFehler, type Vergleichsbuchung, alsEingabe, alsText, datevzuordnungVorlage, leseDatevzuordnung, leseKanzleibuchungen, leseKanzleidateien, tagAlsText,
} from "@steuern/rechenkern";
import { kurz, liste, tabelle } from "./ausgabe.ts";
import { bytes } from "./konto/dateien.ts";
import { saeubere } from "./konto/text.ts";

/** DATEV schreibt Codepage 1252 oder Unicode mit Kennung am Anfang. Die öffentlichen Musterdaten sind UTF-8 ohne Kennung. */
export function alsDatevText(inhalt: Uint8Array, name: string): { text: string; hinweis: string | null } {
  const beginnt = (...b: number[]): boolean => b.every((x, i) => inhalt[i] === x);
  const lies = (zeichensatz: string): string => {
    try {
      return new TextDecoder(zeichensatz, { fatal: true }).decode(inhalt);
    } catch {
      throw new SteuernFehler(`„${name}“: Der Zeichensatz passt nicht zur Kennung am Anfang der Datei.`);
    }
  };
  if (beginnt(0xff, 0xfe, 0, 0) || beginnt(0, 0, 0xfe, 0xff)) throw new SteuernFehler(`„${name}“ ist in UTF-32 gespeichert. Das geht hier nicht. Bitte die Kanzlei um einen Export in der Voreinstellung.`);
  if (beginnt(0xef, 0xbb, 0xbf)) return { text: lies("utf-8"), hinweis: null };
  if (beginnt(0xff, 0xfe)) return { text: lies("utf-16le"), hinweis: null };
  if (beginnt(0xfe, 0xff)) return { text: lies("utf-16be"), hinweis: null };
  if (inhalt.some((x) => x > 0x7f)) {
    try {
      return { text: new TextDecoder("utf-8", { fatal: true }).decode(inhalt), hinweis: `„${name}“ ist in UTF-8 gespeichert, aber ohne die Kennung, die DATEV dafür vorsieht. Sehen Umlaute falsch aus, sag der Kanzlei Bescheid. Beträge und Konten betrifft das nicht.` };
    } catch { /* dann Codepage 1252 */ }
  }
  return { text: new TextDecoder("windows-1252").decode(inhalt), hinweis: null };
}

export const DATEV_ZUORDNUNG_HINWEIS = [
  "Vorlage für die Zuordnung. Speichere sie außerhalb des Programms, z. B. in ~/Steuerunterlagen/2026/datev-zuordnung.json. Du füllst sie einmal aus, im nächsten Jahr kopierst du sie.",
  "Frag die Kanzlei: Welche Konten rechnen die Umsatzsteuer selbst heraus, und was bedeutet jeder Steuerschlüssel? Was null ist, ist noch offen. Rate nichts.",
  "Unter „eigenes“ stehen deine Konten. Die Namen kommen mit --eigene in die Vorlage. Danach geht es mit --kanzlei weiter, siehe docs/datev-lesen.md.",
];

/** Ohne Zuordnung die Vorlage, sonst das Ergebnis. */
export function liesDatev(pfade: readonly string[], zuordnung: string | null, eigene: Stapelquelle | null): { vorlage: string } | { lesung: Datevlesung } {
  const hinweise: string[] = [];
  const dateien = pfade.map((p): DatevDatei => {
    const name = saeubere(basename(p), 80);
    const { text, hinweis } = alsDatevText(bytes(p), name);
    if (hinweis) hinweise.push(hinweis);
    return { name, text };
  });
  const gelesen = leseKanzleidateien(dateien);
  if (zuordnung === null) return { vorlage: datevzuordnungVorlage(gelesen.stapel, gelesen.namen, eigene) };
  const lesung = leseKanzleibuchungen(gelesen, leseDatevzuordnung(zuordnung), eigene);
  return { lesung: { ...lesung, hinweise: [...hinweise, ...lesung.hinweise] } };
}

const HOECHSTENS = 100;
const begrenzt = (zeilen: readonly string[]): string[] => (zeilen.length <= HOECHSTENS ? [...zeilen] : [...zeilen.slice(0, HOECHSTENS), `und ${zeilen.length - HOECHSTENS} weitere, alle mit --json`]);
const zitat = (text: string): string => `„${kurz(text)}“`;
const mitSeite = (cent: Cent): string => (cent === 0 ? alsText(0) : `${alsText(Math.abs(cent))} ${cent > 0 ? "Soll" : "Haben"}`);
const buchung = (b: Vergleichsbuchung): string => `${tagAlsText(b.datum)} ${zitat(b.text || b.beleg || "ohne Text")}${b.beleg ? `, Beleg ${kurz(b.beleg)}` : ""}: ${b.betraege.map((x) => `${kurz(x.konto)} ${mitSeite(x.cent)}`).join(", ")}${b.stelle ? ` (${b.stelle})` : ""}`;
const paar = (p: Buchungspaar): string => `Kanzlei ${buchung(p.kanzlei)}. Du ${buchung(p.eigene)}`;
const gruppe = (g: Kontogruppe): string => `${g.kanzlei.join(" + ") || "kein Konto der Kanzlei"} / ${g.eigene.map(kurz).join(" + ") || "kein eigenes Konto"}: Kanzlei ${mitSeite(g.kanzleiCent)}, du ${mitSeite(g.eigeneCent)}, Unterschied ${mitSeite(g.kanzleiCent - g.eigeneCent)}`;

export function datevLesenText(l: Datevlesung): string {
  const v = l.vergleich;
  const ungleich = v?.gruppen.filter((g) => g.kanzleiCent !== g.eigeneCent) ?? [];
  return [
    `Buchungen der Kanzlei im DATEV-Format, ${l.jahr}`,
    ...l.stapel.map((s) => `- ${s.datei}: ${s.bezeichnung ? `${zitat(s.bezeichnung)}, ` : ""}${tagAlsText(s.von)} bis ${tagAlsText(s.bis)}${s.abschluss ? ", Abschluss" : ""}, ${s.buchungen} ${s.buchungen === 1 ? "Buchung" : "Buchungen"}`),
    ...(l.unklar.length > 0 ? liste(`UNVOLLSTÄNDIG: ${l.unklar.length} von ${l.gebucht + l.unklar.length} Buchungen ${l.unklar.length === 1 ? "ist unklar und fehlt" : "sind unklar und fehlen"} in allen Summen. Frag die Kanzlei danach:`, begrenzt(l.unklar.map((u) => `${u.datei}, Zeile ${u.zeile}, Datum ${u.datum}, ${u.betrag}, Konto ${u.konto} an ${u.gegenkonto}${u.schluessel ? `, Schlüssel ${u.schluessel}` : ""}${u.beleg ? `, Beleg ${kurz(u.beleg)}` : ""}${u.text ? `, ${zitat(u.text)}` : ""}: ${u.gruende.join("; ")}`))) : []),
    ...(l.doppelt.length > 0 ? liste(`VIELLEICHT DOPPELT: ${l.doppelt.length} ${l.doppelt.length === 1 ? "Buchung steht" : "Buchungen stehen"} genauso in zwei Dateien. In den Summen ${l.doppelt.length === 1 ? "zählt sie" : "zählen sie"} mehrfach. Frag die Kanzlei, ob es verschiedene echte Buchungen sind, und lass sonst eine Datei weg:`, begrenzt(l.doppelt.map((d) => `${d.datei}, Zeile ${d.zeile}, wie ${d.wieDatei}, Zeile ${d.wieZeile}: Datum ${d.datum}, ${d.betrag}, Konto ${d.konto} an ${d.gegenkonto}${d.beleg ? `, Beleg ${kurz(d.beleg)}` : ""}${d.text ? `, ${zitat(d.text)}` : ""}`))) : []),
    ...(l.ueberschneidungen.length > 0 ? ["", ...l.ueberschneidungen] : []),
    "", "Summen je Konto der Kanzlei. Im Saldo ist Soll Plus und Haben Minus:",
    ...tabelle(["Konto", "Anfangswert", "Soll", "Haben", "Saldo", "Name"], l.konten.map((k) => [k.konto, alsText(k.anfangCent), alsText(k.sollCent), alsText(k.habenCent), alsText(k.saldoCent), kurz(k.name)]), [1, 2, 3, 4]),
    "", ...(l.abweichungen === null ? ["Saldenliste der Kanzlei: nicht angegeben. Ohne sie ist nicht sicher, dass der Stapel vollständig ist."]
      : l.abweichungen.length === 0 ? [l.unklar.length > 0 ? "Saldenliste der Kanzlei: Die Summen passen, obwohl Buchungen unklar sind. Frag nach, warum." : "Saldenliste der Kanzlei: Alle Konten passen."]
      : ["Saldenliste der Kanzlei: Diese Konten passen nicht:", ...begrenzt(l.abweichungen.map((a) => `- ${a.konto}${a.name ? ` ${kurz(a.name)}` : ""}, ${a.was}: im Stapel ${alsText(a.stapelCent)}, in der Liste ${alsText(a.listeCent)}, Unterschied ${alsText(a.stapelCent - a.listeCent)}`))]),
    ...(v === null ? [] : [
      "", `Vergleich mit deinen Buchungen: ${v.gleich} ${v.gleich === 1 ? "Buchung" : "Buchungen"} der Kanzlei ${v.gleich === 1 ? "stimmt" : "stimmen"} überein.`,
      ...(ungleich.length === 0 ? ["Alle Summen je Konto sind gleich."] : liste("Diese Summen sind verschieden (Konto der Kanzlei / dein Konto):", begrenzt(ungleich.map(gruppe)))),
      ...liste("Fehlt bei dir:", begrenzt(v.fehltEigene.map(buchung))), ...liste("Fehlt bei der Kanzlei:", begrenzt(v.fehltKanzlei.map(buchung))),
      ...liste("Gleicher Beleg, aber andere Beträge oder Konten:", begrenzt(v.anders.map(paar))), ...liste("Gleicher Tag, aber andere Beträge oder Konten. Das kann dieselbe Buchung sein, vergleich die Belege:", begrenzt(v.vielleicht.map(paar))),
      ...liste("Gleiche Beträge, aber an einem anderen Tag:", begrenzt(v.andererTag.map(paar))),
      ...liste("Hinweise zum Vergleich:", [...(l.unklar.length > 0 ? ["Unklare Buchungen der Kanzlei sind nicht verglichen. Sie können unter „Fehlt bei der Kanzlei“ auftauchen."] : []), ...v.hinweise]),
    ]),
    ...(l.anfangswerte === null ? liste(`Anfangswerte für ${l.jahr + 1}: keine.`, begrenzt(l.anfangswerteFehlen)) : [
      ...liste(`Anfangswerte für ${l.jahr + 1}, für die Konten in der Vorjahrdatei (docs/vorjahrdatei.md). Vergleich sie dort mit dem fertigen Abschluss:`, l.anfangswerte.konten.map((k) => `${k.konto} ${kurz(k.name)}: „ziel“ ${k.ziel}, ${k.seite === "aktiva" ? "Aktiva" : "Passiva"}, „betrag“ "${alsEingabe(k.betragCent)}"`)),
      `Ergebnis des Jahres laut Stapel: ${alsText(l.anfangswerte.ergebnisCent)}. Es steht auf keinem dieser Konten und gehört in der Vorjahrdatei auf 2030.`,
    ]),
    ...liste("Hinweise:", l.hinweise), ...liste("Nicht unterstützt:", l.nichtUnterstuetzt),
    "", "Die Dateien enthalten Steuerdaten. Dieses Programm ändert sie nicht und sendet nichts.", "",
  ].join("\n");
}
