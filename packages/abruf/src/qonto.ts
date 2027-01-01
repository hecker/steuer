/** Konten, Umsätze und Belege von Qonto. Beschreibung: https://docs.qonto.com/api-reference/business-api (gelesen am 01.01.2027) */
import { type Cent, SteuernFehler, type Tag, alsText, tagAlsText } from "@steuern/rechenkern";
import type { Monatsauszug, Zeile } from "./format.ts";
import { Anbieterfehler, type Netz, type Objekt, type Zugang, anders, freitext, ganzeZahl, holeJson, liste, objekt, text } from "./verbindung.ts";
import { type Monat, berlinerTag, plusTage } from "./zeit.ts";

const Q = "Qonto";
const SEITE = 100;
/** Mehr gibt Qonto für eine Suche nicht heraus (page × per_page). */
const HOECHSTENS = 10_000;
const KENNUNG = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Je nach Art des Umsatzes steht das Gegenkonto in einem dieser Felder. */
const GEGENSEITE = ["transfer", "income", "direct_debit", "direct_debit_collection"] as const;

/** Anmeldung mit „login:geheimschlüssel“, so wie Qonto es verlangt, ohne „Bearer“. */
export const qontoZugang = (schluessel: string): Zugang => ({ anbieter: Q, basis: "https://thirdparty.qonto.com/v2/", kopf: { Authorization: schluessel } });

interface Umsatz extends Zeile {
  id: string;
  zeitpunkt: number;
  /** Kontostand direkt nach diesem Umsatz */
  standCent: Cent;
}

function leseUmsatz(t: Objekt): Umsatz {
  const id = text(Q, t, "id");
  const zeit = new Date(text(Q, t, "settled_at"));
  if (Number.isNaN(zeit.getTime())) throw anders(Q, "settled_at");
  if (t["status"] !== "completed") throw anders(Q, "status");
  if (t["currency"] !== "EUR") throw new SteuernFehler("Qonto: Ein Umsatz ist nicht in Euro. Fremdwährung wird nicht unterstützt.");
  const betrag = ganzeZahl(Q, t, "amount_cents");
  const seite = t["side"];
  if (betrag < 0 || (seite !== "credit" && seite !== "debit")) throw anders(Q, "side");
  if (t["settled_balance_cents"] === null) throw new SteuernFehler("Qonto nennt zu einem Umsatz keinen Kontostand. Ohne ihn lässt sich nicht prüfen, ob alles da ist. Lade den Auszug bei Qonto von Hand herunter.");
  const belege = Array.isArray(t["attachment_ids"]) ? t["attachment_ids"] : [];
  if (!belege.every((b): b is string => typeof b === "string" && KENNUNG.test(b))) throw anders(Q, "attachment_ids");
  const gegen = GEGENSEITE.map((feld) => t[feld]).find((g) => typeof g === "object" && g !== null) as Objekt | undefined;
  return {
    id, zeitpunkt: zeit.getTime(), tag: berlinerTag(zeit),
    betragCent: seite === "debit" && betrag !== 0 ? -betrag : betrag,
    standCent: ganzeZahl(Q, t, "settled_balance_cents"),
    // Notiz und geglätteter Name können sich später ändern. Dann wäre derselbe Umsatz beim nächsten Abruf ein anderer.
    name: freitext(t, "label"),
    zweck: freitext(t, "reference"),
    gegenkonto: gegen && gegen["counterparty_account_number_format"] === "IBAN" ? freitext(gegen, "counterparty_account_number") || null : null,
    belege,
  };
}

async function seite(netz: Netz, zugang: Zugang, konto: string, suche: readonly (readonly [string, string])[], nr: number) {
  const antwort = await holeJson(netz, zugang, "transactions", [["bank_account_id", konto], ["status[]", "completed"], ...suche, ["page", String(nr)], ["per_page", String(SEITE)]]);
  const meta = objekt(Q, antwort["meta"], "meta");
  const weiter = meta["next_page"];
  if (weiter !== null && weiter !== nr + 1) throw anders(Q, "next_page");
  return { umsaetze: liste(Q, antwort, "transactions").map(leseUmsatz), gesamt: ganzeZahl(Q, meta, "total_count"), weiter: weiter !== null };
}

/** Alle Umsätze eines Monats, älteste zuerst */
async function umsaetzeIm(netz: Netz, zugang: Zugang, konto: string, m: Monat): Promise<Umsatz[]> {
  // Einen Tag Rand auf beiden Seiten: Qonto rechnet in Weltzeit, der deutsche Tag beginnt ein oder zwei Stunden früher.
  const suche = [["settled_at_from", `${plusTage(m.von, -1)}T00:00:00.000Z`], ["settled_at_to", `${plusTage(m.bis, 1)}T23:59:59.999Z`], ["sort_by", "settled_at:asc"]] as const;
  const alle: Umsatz[] = [];
  for (let nr = 1, weiter = true; weiter; nr++) {
    const s = await seite(netz, zugang, konto, suche, nr);
    if (s.gesamt > HOECHSTENS) throw new SteuernFehler(`Qonto: Im ${m.name} sind es mehr als ${HOECHSTENS} Umsätze. So viele gibt Qonto auf diesem Weg nicht heraus. Lade den Auszug bei Qonto von Hand herunter.`);
    alle.push(...s.umsaetze);
    weiter = s.weiter;
    if (!weiter && (alle.length !== s.gesamt || new Set(alle.map((u) => u.id)).size !== alle.length)) {
      throw new SteuernFehler("Qonto: Während des Abrufs hat sich die Liste der Umsätze geändert, oder es fehlt ein Teil. Es ist nichts gespeichert. Bitte noch einmal starten.");
    }
  }
  return alle.filter((u) => u.tag >= m.von && u.tag <= m.bis).sort((a, b) => a.zeitpunkt - b.zeitpunkt);
}

/**
 * Mögliche Stände nach den letzten Umsätzen. Haben mehrere denselben Zeitpunkt, ist ihre Reihenfolge offen:
 * Der letzte ist der, auf dessen Stand kein anderer aufsetzt.
 */
function letzteStaende(umsaetze: readonly Umsatz[]): Cent[] {
  const spaetester = Math.max(...umsaetze.map((u) => u.zeitpunkt));
  const gruppe = umsaetze.filter((u) => u.zeitpunkt === spaetester);
  const enden = gruppe.filter((u) => !gruppe.some((x) => x !== u && x.standCent - x.betragCent === u.standCent));
  return [...new Set((enden.length > 0 ? enden : gruppe).map((u) => u.standCent))];
}

/** Stand vor dem ersten Monat: der Stand nach dem letzten Umsatz davor. Gab es keinen, war das Konto leer. */
async function staendeVor(netz: Netz, zugang: Zugang, konto: string, tag: Tag): Promise<Cent[]> {
  const davor: Umsatz[] = [];
  for (let nr = 1; ; nr++) {
    const s = await seite(netz, zugang, konto, [["settled_at_to", `${tag}T00:00:00.000Z`], ["sort_by", "settled_at:desc"]], nr);
    davor.push(...s.umsaetze.filter((u) => u.tag < tag));
    // Umsätze mit demselben Zeitpunkt können auf zwei Seiten liegen. Erst ein älterer zeigt, dass alle da sind.
    if (!s.weiter || davor.some((u) => u.zeitpunkt < (davor[0] as Umsatz).zeitpunkt)) return davor.length > 0 ? letzteStaende(davor) : [0];
  }
}

export interface QontoErgebnis {
  auszuege: Monatsauszug[];
  hinweise: string[];
}

export async function holeQonto(netz: Netz, zugang: Zugang, monate: readonly Monat[]): Promise<QontoErgebnis> {
  const organisation = objekt(Q, (await holeJson(netz, zugang, "organization"))["organization"], "organization");
  const konten = liste(Q, organisation, "bank_accounts").filter((k) => k["is_external_account"] !== true);
  if (konten.length === 0) throw new SteuernFehler("Qonto nennt kein Konto, das dieser Schlüssel lesen darf.");
  const ergebnis: QontoErgebnis = { auszuege: [], hinweise: [] };
  for (const k of konten) {
    const id = text(Q, k, "id");
    const iban = text(Q, k, "iban").replace(/\s/g, "").toUpperCase();
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) throw new SteuernFehler("Qonto nennt die IBAN eines Kontos nicht vollständig. Das ist so, solange Qonto deine Angaben noch prüft. Bitte danach noch einmal.");
    const kurz = `${iban.slice(0, 4)}…${iban.slice(-4)}`;
    if (k["currency"] !== "EUR") throw new SteuernFehler(`Qonto: Das Konto ${kurz} wird nicht in Euro geführt. Fremdwährung wird nicht unterstützt.`);
    const jeMonat: Umsatz[][] = [];
    for (const m of monate) jeMonat.push(await umsaetzeIm(netz, zugang, id, m));
    let moeglich = await staendeVor(netz, zugang, id, (monate[0] as Monat).von);
    const auszuege: Monatsauszug[] = [];
    monate.forEach((monat, i) => {
      const umsaetze = jeMonat[i] ?? [];
      const summe = umsaetze.reduce((s, u) => s + u.betragCent, 0);
      const enden = umsaetze.length > 0 ? letzteStaende(umsaetze) : moeglich;
      const passend = moeglich.filter((a) => enden.includes(a + summe));
      const [anfangCent] = passend;
      if (anfangCent === undefined || passend.length > 1) {
        throw new SteuernFehler(`Qonto, Konto ${kurz}, ${tagAlsText(monat.von)} bis ${tagAlsText(monat.bis)}: Anfangsstand ${moeglich.map(alsText).join(" oder ")} plus Umsätze ${alsText(summe)} passt nicht sicher zum Endstand ${enden.map(alsText).join(" oder ")}. Es ist nichts gespeichert. Lade den Auszug bei Qonto von Hand herunter.`);
      }
      moeglich = [anfangCent + summe];
      auszuege.push({ herkunft: "qonto", konto: iban, monat, anfangCent, endeCent: anfangCent + summe, zeilen: umsaetze.filter((u) => u.betragCent !== 0) });
    });
    if (auszuege.every((a) => a.zeilen.length === 0 && a.anfangCent === 0)) ergebnis.hinweise.push(`Konto ${kurz}: keine Umsätze und Stand 0,00 €, deshalb keine Datei.`);
    else ergebnis.auszuege.push(...auszuege);
  }
  return ergebnis;
}

/**
 * Der Link gilt nur 30 Minuten. Deshalb wird er erst direkt vor dem Laden geholt.
 * Fehlt ein einzelner Beleg, hält das die Umsätze nicht auf. Nur ein Schlüssel, der nicht reicht, oder zu viele Anfragen beenden den Abruf.
 */
export async function qontoBeleglink(netz: Netz, zugang: Zugang, id: string): Promise<{ link: string } | { fehlt: string }> {
  try {
    const { attachment } = await holeJson(netz, zugang, `attachments/${id}`);
    const link = typeof attachment === "object" && attachment !== null ? freitext(attachment as Objekt, "url") : "";
    return link === "" ? { fehlt: "Qonto nennt keinen Link" } : { link };
  } catch (fehler) {
    if (fehler instanceof Anbieterfehler && ![401, 403, 429].includes(fehler.status)) return { fehlt: `Status ${fehler.status}` };
    throw fehler;
  }
}
