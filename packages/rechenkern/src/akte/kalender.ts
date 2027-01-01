/** Kalenderdatei nach RFC 5545. Nur Titel, Tag und Fundstelle: keine Beträge, keine Steuernummern. */
import { type Tag, plusTage } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Uebersichtsfrist, pruefzahl } from "./format.ts";

export const ICS_HINWEIS = "Im Kalender stehen Namen der Akten, Fristen und Tage, aber keine Beträge und Steuernummern. Legst du ihn bei einem Anbieter ab, sieht der diese Angaben.";

const maskiert = (text: string): string => text.replace(/[\\;,]/g, (z) => `\\${z}`).replace(/\r?\n/g, "\\n");

/** Zeilen haben höchstens 75 Bytes, Fortsetzungen beginnen mit einem Leerzeichen. Ein Zeichen wird nie zerteilt. */
function gefaltet(zeile: string): string {
  const teile: string[] = [];
  let [teil, bytes] = ["", 0];
  for (const zeichen of zeile) {
    const n = zeichen.codePointAt(0) ?? 0;
    const laenge = n < 0x80 ? 1 : n < 0x800 ? 2 : n < 0x10000 ? 3 : 4;
    if (bytes + laenge > 75) {
      teile.push(teil);
      [teil, bytes] = [" ", 1];
    }
    teil += zeichen;
    bytes += laenge;
  }
  return [...teile, teil].join("\r\n");
}

/** Immer gleich für dieselbe Frist, damit ein Kalender sie beim nächsten Mal wiedererkennt. Der Name ist daraus nicht zu lesen. steuern.dev bleibt, sonst stünde jede Frist nach dem nächsten Import doppelt da. */
const uid = (f: Uebersichtsfrist): string => `${pruefzahl(`${f.akte}\n${f.kennung}`)}@steuern.dev`;

const kurz = (t: Tag): string => t.replaceAll("-", "");

const zuTun = (f: Uebersichtsfrist): boolean => f.stand === "offen" || f.stand === "ueberfaellig";
export const hatTermine = (fristen: readonly Uebersichtsfrist[]): boolean => fristen.some(zuTun);

/** Nur was noch zu tun ist. Erledigtes fehlt, und verstrichene Möglichkeiten auch. Ein Kalender ohne Termin ist nach RFC 5545 ungültig. */
export function kalenderdatei(fristen: readonly Uebersichtsfrist[], heute: Tag): string {
  if (!hatTermine(fristen)) throw new SteuernFehler("Nach den Akten ist nichts offen. Ein Kalender ohne Termine lässt sich nicht importieren, deshalb gibt es keine Datei.");
  const termine = fristen.filter(zuTun).flatMap((f) => [
    "BEGIN:VEVENT",
    `UID:${uid(f)}`,
    `DTSTAMP:${kurz(heute)}T000000Z`,
    `DTSTART;VALUE=DATE:${kurz(f.faellig)}`,
    `DTEND;VALUE=DATE:${kurz(plusTage(f.faellig, 1))}`,
    `SUMMARY:${maskiert(`${f.akte}: ${f.titel}`)}`,
    `DESCRIPTION:${maskiert(`Letzter Tag. Grundlage: ${f.grundlage}. Ob das schon erledigt ist, steht in deiner Akte.`)}`,
    "CLASS:PRIVATE",
    "TRANSP:TRANSPARENT",
    "END:VEVENT",
  ]);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//steuer.so//steuern//DE", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Steuerfristen", ...termine, "END:VCALENDAR", ""].map(gefaltet).join("\r\n");
}
