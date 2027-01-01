import { join } from "node:path";
import { parseArgs } from "node:util";
import { type Cent, SteuernFehler, alsEingabe, alsText, tagAlsText } from "@steuern/rechenkern";
import { NUR_ORDNER, type Stand, standText } from "@steuern/umgebung";
import { gleicherAuszug, oeffneZiel, schreibe, vorhanden, vorhandenerBeleg } from "./ablage.ts";
import { type Monatsauszug, alsAuszugsdatei } from "./format.ts";
import { holeQonto, qontoBeleglink, qontoZugang } from "./qonto.ts";
import type { Schluesselbund } from "./schluesselbund.ts";
import { type StripeAuszug, type StripeRechnung, holeStripe, holeStripeRechnungen, stripeZugang } from "./stripe.ts";
import { type Netz, holeBeleg } from "./verbindung.ts";
import { type Monat, berlinerTag, monateVon } from "./zeit.ts";

export const HILFE = `Aufruf:
  pnpm abruf zugang qonto                      Schlüssel einmal eingeben, er kommt in den Schlüsselbund
  pnpm abruf zugang stripe
  pnpm abruf zugang qonto --loeschen           Schlüssel wieder entfernen

  pnpm abruf qonto  --von 2026-01 [--bis 2026-03] --ziel <ordner>
  pnpm abruf stripe --von 2026-01 [--bis 2026-03] --ziel <ordner>

Nur die beiden letzten Befehle gehen ins Netz, und nur zum Lesen: qonto zu Qonto, stripe zu Stripe.
Geholt werden ganze, abgelaufene Monate. Je Konto und Monat entsteht eine Datei für „pnpm steuern konto“.
Den Schlüssel gibst du selbst im Terminal ein. Er steht in keiner Datei und in keiner Ausgabe.
Anleitung: docs/abruf.md
`;

export class Aufruffehler extends Error {}

export interface Welt extends Netz {
  jetzt: () => Date;
  bund: () => Schluesselbund;
  /** Fragt verdeckt im Terminal. null: Es sitzt kein Mensch davor. */
  frage: (text: string) => Promise<string | null>;
  melde: (text: string) => void;
}

type Anbieter = "qonto" | "stripe";
const NAME = { qonto: "Qonto", stripe: "Stripe" } as const;
const HOECHSTENS_MONATE = 12;

function lies(args: readonly string[]) {
  try {
    return parseArgs({
      args: [...args], allowPositionals: true,
      options: { von: { type: "string" }, bis: { type: "string" }, ziel: { type: "string" }, loeschen: { type: "boolean", default: false }, hilfe: { type: "boolean", short: "h", default: false } },
    });
  } catch {
    // Der Text von Node enthält die Eingabe, und die könnte ein Schlüssel sein.
    throw new Aufruffehler("Diese Angaben kennt der Befehl nicht. Den Schlüssel nie in die Befehlszeile schreiben.");
  }
}

export async function starte(args: readonly string[], welt: Welt, stand: Stand): Promise<string> {
  const { values, positionals } = lies(args);
  const fuss = `\n${standText(stand)}\n`;
  if (values.hilfe || args.length === 0) return HILFE + fuss;
  if (process.env[NUR_ORDNER] !== undefined) throw new SteuernFehler("Ein KI-Programm ohne Terminal darf nichts aus dem Netz holen. Starte den Abruf selbst im Terminal.");
  const [erstes, zweites, ...rest] = positionals;
  const istAnbieter = (t: string | undefined): t is Anbieter => t === "qonto" || t === "stripe";
  if (erstes === "zugang") {
    if (!istAnbieter(zweites) || rest.length > 0) throw new Aufruffehler("Bitte „zugang qonto“ oder „zugang stripe“. Den Schlüssel nie in die Befehlszeile schreiben.");
    if (values.von !== undefined || values.bis !== undefined || values.ziel !== undefined) throw new Aufruffehler("--von, --bis und --ziel gehören nicht zu „zugang“.");
    return (await zugang(zweites, values.loeschen, welt)) + fuss;
  }
  if (!istAnbieter(erstes) || zweites !== undefined) throw new Aufruffehler("Bitte „qonto“, „stripe“ oder „zugang“ angeben.");
  if (values.loeschen) throw new Aufruffehler("--loeschen gibt es nur bei „zugang“.");
  if (values.ziel === undefined) throw new Aufruffehler("Bitte mit --ziel den Ordner nennen, in den die Dateien sollen.");
  const monate = zeitraum(values.von, values.bis, welt.jetzt());
  const ziel = oeffneZiel(values.ziel);
  const schluessel = welt.bund().lies(erstes);
  if (schluessel === null) throw new SteuernFehler(`Im Schlüsselbund liegt kein Schlüssel für ${NAME[erstes]}. Gib ihn einmal selbst ein: pnpm abruf zugang ${erstes}`);
  return (erstes === "qonto" ? await qonto(schluessel, monate, ziel, welt) : await stripe(schluessel, monate, ziel, welt)) + fuss;
}

function zeitraum(von: string | undefined, bis: string | undefined, jetzt: Date): Monat[] {
  const gueltig = (t: string): boolean => /^20\d{2}-(0[1-9]|1[0-2])$/.test(t);
  const letzter = bis ?? von;
  if (von === undefined || letzter === undefined || !gueltig(von) || !gueltig(letzter)) throw new Aufruffehler("Bitte Monate angeben, z. B. --von 2026-01 --bis 2026-03.");
  if (von > letzter) throw new Aufruffehler("--von liegt nach --bis.");
  const monate = monateVon(von, letzter);
  if (monate.length > HOECHSTENS_MONATE) throw new Aufruffehler(`Höchstens ${HOECHSTENS_MONATE} Monate auf einmal.`);
  // Ein laufender Monat wüchse noch. Beim nächsten Abruf gäbe es dieselben Umsätze dann in zwei verschiedenen Dateien.
  if ((monate.at(-1) as Monat).bis >= berlinerTag(jetzt)) throw new SteuernFehler(`Der Monat ${letzter} ist noch nicht zu Ende. Geholt werden nur abgelaufene Monate, damit kein Umsatz doppelt oder halb hineinkommt.`);
  return monate;
}

async function zugang(anbieter: Anbieter, loeschen: boolean, welt: Welt): Promise<string> {
  const bund = welt.bund();
  if (loeschen) {
    return bund.loesche(anbieter)
      ? `Der Schlüssel für ${NAME[anbieter]} ist aus dem Schlüsselbund entfernt. Bei ${NAME[anbieter]} gilt er weiter, bis du ihn dort löschst.\n`
      : `Im Schlüsselbund lag kein Schlüssel für ${NAME[anbieter]}.\n`;
  }
  const frage = async (text: string): Promise<string> => {
    const antwort = await welt.frage(text);
    if (antwort === null) throw new SteuernFehler("Den Schlüssel gibt ein Mensch selbst im Terminal ein. Ein KI-Agent darf ihn nicht sehen, auch nicht im Chat.");
    return antwort.trim();
  };
  let schluessel: string;
  if (anbieter === "qonto") {
    const login = await frage("Login von Qonto (steht beim API-Schlüssel), die Eingabe bleibt unsichtbar: ");
    const geheim = await frage("Geheimer Schlüssel von Qonto: ");
    if (!/^[A-Za-z0-9._-]+$/.test(login) || !/^[A-Za-z0-9._-]+$/.test(geheim)) throw new SteuernFehler("Login oder Schlüssel sind leer oder enthalten falsche Zeichen. Es ist nichts gespeichert.");
    schluessel = `${login}:${geheim}`;
  } else {
    schluessel = await frage("Eingeschränkter Schlüssel von Stripe (beginnt mit rk_live_), die Eingabe bleibt unsichtbar: ");
    if (!/^rk_live_[A-Za-z0-9_]+$/.test(schluessel)) {
      throw new SteuernFehler("Das ist kein eingeschränkter Schlüssel aus dem Live-Modus. Er beginnt mit „rk_live_“. Ein Schlüssel mit „sk_“ darf alles, auch Geld bewegen, und wird deshalb nicht angenommen. Es ist nichts gespeichert.");
    }
  }
  bund.schreibe(anbieter, schluessel);
  return `Der Schlüssel für ${NAME[anbieter]} liegt im Schlüsselbund. Bisher gab es keine Verbindung zu ${NAME[anbieter]}.\n`;
}

// ---------------------------------------------------------------- Dateien

interface Plan {
  datei: string;
  auszug: Monatsauszug;
  alt: string | null;
}

/** Prüft alle Dateien, bevor die erste geschrieben wird. */
function plane(ziel: string, auszuege: readonly Monatsauszug[]): Plan[] {
  const ibanEnde = (a: Monatsauszug): string => (a.herkunft === "stripe" ? "" : `-${a.konto.slice(-6)}`);
  const plaene = auszuege.map((auszug): Plan => {
    const datei = `${auszug.herkunft}${ibanEnde(auszug)}-${auszug.monat.name}.json`;
    return { datei, auszug, alt: vorhanden(ziel, datei) };
  });
  if (new Set(plaene.map((p) => p.datei)).size !== plaene.length) throw new SteuernFehler("Zwei Konten enden auf dieselben sechs Zeichen. Das wird nicht unterstützt.");
  const anders = plaene.filter((p) => p.alt !== null && !gleicherAuszug(p.alt, alsAuszugsdatei(p.auszug, () => undefined)));
  if (anders.length > 0) {
    throw new SteuernFehler(anders.map((p) => `„${join(ziel, p.datei)}“ gibt es schon, mit anderen Umsätzen oder Ständen. Sie bleibt, wie sie ist, und es ist nichts gespeichert. Vergleiche sie mit dem Anbieter. Willst du sie ersetzen, verschiebe sie vorher selbst.`));
  }
  return plaene;
}

function schreibeAuszug(ziel: string, { datei, auszug, alt }: Plan, pfade: ReadonlyMap<string, string>): string {
  const inhalt = alsAuszugsdatei(auszug, (b) => pfade.get(b));
  if (inhalt !== alt) schreibe(ziel, datei, inhalt);
  const wie = alt === null ? "neu" : inhalt === alt ? "unverändert" : "Umsätze unverändert, Belege aktualisiert";
  return `${datei} (${wie}): ${auszug.zeilen.length} Umsätze, Anfang ${alsText(auszug.anfangCent)}, Ende ${alsText(auszug.endeCent)}`;
}

/** Lädt jeden Beleg einmal. Fehlt einer, steht das im Ergebnis, die Umsätze kommen trotzdem. */
async function ladeBelege(ziel: string, welt: Welt, anbieter: string, belege: readonly { id: string; pfad: string; was: string; link: () => Promise<{ link: string } | { fehlt: string }> }[]) {
  const pfade = new Map<string, string>();
  const fehlen: string[] = [];
  let neu = 0;
  for (const { id, pfad, was, link } of belege) {
    const da = vorhandenerBeleg(ziel, pfad);
    if (da !== undefined) {
      pfade.set(id, da);
      continue;
    }
    if (pfade.has(id)) continue;
    const adresse = await link();
    const beleg = "fehlt" in adresse ? adresse.fehlt : await holeBeleg(welt, anbieter, adresse.link);
    if (typeof beleg === "string") {
      fehlen.push(`${was}: Der Beleg fehlt, ${beleg}. Lade ihn bei ${anbieter} von Hand herunter.`);
      continue;
    }
    schreibe(ziel, `${pfad}.${beleg.endung}`, beleg.inhalt);
    pfade.set(id, `${pfad}.${beleg.endung}`);
    neu++;
  }
  return { pfade, fehlen, neu };
}

const punkte = (zeilen: readonly string[]): string => zeilen.map((z) => `- ${z}\n`).join("");
const abschnitt = (titel: string, zeilen: readonly string[]): string => (zeilen.length === 0 ? "" : `\n${titel}\n${punkte(zeilen)}`);
const WEITER = (ziel: string, dateien: readonly string[]): string =>
  dateien.length === 0 ? "" : `\nWeiter mit dem Abgleich:\npnpm steuern konto <buchungsdatei> ${dateien.map((d) => `--auszug "${join(ziel, d)}"`).join(" ")}\n`;

async function qonto(schluessel: string, monate: readonly Monat[], ziel: string, welt: Welt): Promise<string> {
  const zugangsdaten = qontoZugang(schluessel);
  welt.melde("Verbindung zu Qonto (thirdparty.qonto.com), nur lesend.\n");
  const { auszuege, hinweise } = await holeQonto(welt, zugangsdaten, monate);
  const plaene = plane(ziel, auszuege);
  const { pfade, fehlen, neu } = await ladeBelege(ziel, welt, "Qonto", auszuege.flatMap((a) => a.zeilen.flatMap((z) => z.belege.map((id) => ({
    id, pfad: `belege/qonto/${a.monat.name}/${z.tag}_${id}`, was: `Umsatz vom ${tagAlsText(z.tag)} über ${alsText(z.betragCent)}`, link: () => qontoBeleglink(welt, zugangsdaten, id),
  })))));
  const zeilen = plaene.map((p) => schreibeAuszug(ziel, p, pfade));
  return `Von Qonto geholt nach „${ziel}“:\n${punkte(zeilen)}Belege: ${pfade.size}, davon neu ${neu}\n${abschnitt("Es fehlt etwas:", fehlen)}${abschnitt("Hinweise:", hinweise)}${WEITER(ziel, plaene.map((p) => p.datei))}`;
}

const RECHNUNGEN_FORMAT = "stripe-rechnungen/1";

function alsRechnungsdatei(monat: Monat, rechnungen: readonly StripeRechnung[], pfade: ReadonlyMap<string, string>): string {
  const betrag = (cent: Cent | null): string | null => (cent === null ? null : alsEingabe(cent));
  return `${JSON.stringify({
    format: RECHNUNGEN_FORMAT, monat: monat.name,
    rechnungen: rechnungen.map((r) => ({
      nummer: r.nummer, datum: r.datum, ausgestellt: r.ausgestellt, status: r.status, bezahltAm: r.bezahltAm, kunde: r.kunde, waehrung: r.waehrung,
      brutto: betrag(r.bruttoCent), netto: betrag(r.nettoCent), steuer: betrag(r.bruttoCent === null || r.nettoCent === null ? null : r.bruttoCent - r.nettoCent), gutschriften: betrag(r.gutschriftenCent),
      beleg: pfade.get(r.id) ?? null,
    })),
  }, null, 2)}\n`;
}

const summenText = ({ monat, summen: s }: StripeAuszug): string =>
  `${monat.name}: Zahlungen ${alsText(s.zahlungenCent)}, Erstattungen ${alsText(s.erstattungenCent)}, Gebühren ${alsText(s.gebuehrenCent)}, Auszahlungen ${alsText(s.auszahlungenCent)}${s.anpassungenCent === 0 ? "" : `, Anpassungen ${alsText(s.anpassungenCent)}`}`;

async function stripe(schluessel: string, monate: readonly Monat[], ziel: string, welt: Welt): Promise<string> {
  const zugangsdaten = stripeZugang(schluessel);
  welt.melde("Verbindung zu Stripe (api.stripe.com), nur lesend.\n");
  const auszuege = await holeStripe(welt, zugangsdaten, monate);
  const plaene = plane(ziel, auszuege);
  const { rechnungen, entwuerfe } = await holeStripeRechnungen(welt, zugangsdaten);
  const im = (m: Monat): StripeRechnung[] => rechnungen.filter((r) => r.ausgestellt >= m.von && r.ausgestellt <= m.bis);
  const { pfade, fehlen, neu } = await ladeBelege(ziel, welt, "Stripe", monate.flatMap((m) => im(m).map((r) => ({
    id: r.id, pfad: `belege/stripe/${m.name}/${`${r.nummer}_${r.id}`.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 120)}`, was: `Rechnung vom ${tagAlsText(r.datum)}`, link: async () => (r.link === null ? { fehlt: "Stripe nennt keinen Link" } : { link: r.link }),
  }))));
  const zeilen = plaene.map((p) => schreibeAuszug(ziel, p, pfade));
  const listen = monate.filter((m) => im(m).length > 0).map((m) => {
    const datei = `stripe-rechnungen-${m.name}.json`;
    const alt = vorhanden(ziel, datei);
    const inhalt = alsRechnungsdatei(m, im(m), pfade);
    if (alt !== inhalt) schreibe(ziel, datei, inhalt);
    return `${datei} (${alt === null ? "neu" : alt === inhalt ? "unverändert" : "aktualisiert"}): ${im(m).length} Rechnungen`;
  });
  const fremd = monate.flatMap(im).filter((r) => r.bruttoCent === null).length;
  const hinweise = [
    ...(entwuerfe > 0 ? [`Entwürfe bei Stripe: ${entwuerfe}. Sie sind noch keine Rechnungen und fehlen hier.`] : []),
    ...(fremd > 0 ? [`Rechnungen in Fremdwährung: ${fremd}. In der Liste steht dort kein Betrag, er steht im PDF.`] : []),
    "Auszahlungen sind Umbuchungen auf dein Bankkonto, keine Einnahmen. Gib beim Abgleich auch den Auszug der Bank an.",
  ];
  return `Von Stripe geholt nach „${ziel}“:\n${punkte([...zeilen, ...listen])}Rechnungen als PDF: ${pfade.size}, davon neu ${neu}\n${abschnitt("Gebühren getrennt vom Umsatz:", auszuege.map(summenText))}${abschnitt("Es fehlt etwas:", fehlen)}${abschnitt("Hinweise:", hinweise)}${WEITER(ziel, plaene.map((p) => p.datei))}`;
}
