/**
 * Die einzige Stelle im ganzen Programm, die eine Verbindung ins Netz öffnet. Es gibt nur GET, also nur Lesen.
 * Der Schlüssel geht nur an die feste Adresse des Anbieters, nie an eine Weiterleitung oder einen Link aus einer Antwort.
 */
import { SteuernFehler } from "@steuern/rechenkern";

export interface Netz {
  hole: typeof fetch;
  warte: (ms: number) => Promise<void>;
}

export interface Zugang {
  anbieter: "Qonto" | "Stripe";
  basis: string;
  kopf: Readonly<Record<string, string>>;
}

export const HOECHSTENS_BELEG = 30 * 1024 * 1024;
const VERSUCHE = 5;
const WEITERLEITUNGEN = 3;

/** Der Anbieter hat geantwortet, aber nicht mit dem, was gefragt war. */
export class Anbieterfehler extends SteuernFehler {
  readonly status: number;
  constructor(text: string, status: number) {
    super(text);
    this.status = status;
  }
}

/** Die Antwort des Anbieters steht nie in einer Meldung: Sie kann Teile des Schlüssels oder fremde Texte enthalten. */
function meldung(anbieter: string, status: number, pfad: string): string {
  if (status === 401) return `${anbieter} nimmt den Schlüssel nicht an. Ist er noch gültig? Neu hinterlegen: pnpm abruf zugang ${anbieter.toLowerCase()}`;
  if (status === 403) return `${anbieter} erlaubt mit diesem Schlüssel „${pfad}“ nicht. Welche Leserechte nötig sind, steht in docs/abruf.md.`;
  if (status === 429) return `${anbieter} nimmt gerade keine weiteren Anfragen an. Bitte in ein paar Minuten noch einmal.`;
  if (status >= 500) return `${anbieter} ist gerade gestört (Status ${status}). Bitte später noch einmal.`;
  return `${anbieter} hat „${pfad}“ abgelehnt (Status ${status}).`;
}

async function mitWiederholung(netz: Netz, anbieter: string, anfrage: () => Promise<Response>): Promise<Response> {
  for (let versuch = 1; ; versuch++) {
    let antwort: Response;
    try {
      antwort = await anfrage();
    } catch {
      if (versuch === VERSUCHE) throw new SteuernFehler(`Keine Verbindung zu ${anbieter}. Bist du online?`);
      await netz.warte(1000 * 2 ** (versuch - 1));
      continue;
    }
    if ((antwort.status !== 429 && antwort.status < 500) || versuch === VERSUCHE) return antwort;
    await antwort.body?.cancel();
    const gewuenscht = Number(antwort.headers.get("retry-after") ?? "");
    const pause = Number.isFinite(gewuenscht) && gewuenscht > 0 ? Math.min(gewuenscht, 60) * 1000 : 1000 * 2 ** (versuch - 1);
    await netz.warte(pause + Math.floor(Math.random() * 250));
  }
}

export async function holeJson(netz: Netz, zugang: Zugang, pfad: string, parameter: readonly (readonly [string, string])[] = []): Promise<Objekt> {
  const adresse = new URL(zugang.basis + pfad);
  for (const [name, wert] of parameter) adresse.searchParams.append(name, wert);
  const antwort = await mitWiederholung(netz, zugang.anbieter, () =>
    netz.hole(adresse, { method: "GET", headers: { ...zugang.kopf, Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(60_000) }));
  if (!antwort.ok) {
    await antwort.body?.cancel();
    throw new Anbieterfehler(meldung(zugang.anbieter, antwort.status, pfad.replace(/\/[0-9a-f-]{30,}$/, "")), antwort.status);
  }
  let daten: unknown;
  try {
    daten = await antwort.json();
  } catch {
    throw anders(zugang.anbieter, "kein lesbares JSON");
  }
  return objekt(zugang.anbieter, daten, "Antwort");
}

const ART = [
  { endung: "pdf", passt: (b: Uint8Array) => kopf(b, [0x25, 0x50, 0x44, 0x46]) },
  { endung: "png", passt: (b: Uint8Array) => kopf(b, [0x89, 0x50, 0x4e, 0x47]) },
  { endung: "jpg", passt: (b: Uint8Array) => kopf(b, [0xff, 0xd8, 0xff]) },
] as const;
const kopf = (b: Uint8Array, anfang: readonly number[]): boolean => anfang.every((z, i) => b[i] === z);

export interface Beleg {
  inhalt: Uint8Array;
  endung: string;
}

/** Lädt einen Beleg ohne Schlüssel. Ein Text statt des Belegs: Warum er fehlt. */
export async function holeBeleg(netz: Netz, anbieter: string, link: string): Promise<Beleg | string> {
  let adresse = URL.parse(link);
  for (let schritt = 0; schritt <= WEITERLEITUNGEN; schritt++) {
    if (adresse === null || adresse.protocol !== "https:" || adresse.username !== "" || adresse.port !== "") return "der Link ist keine sichere Adresse";
    const ziel: URL = adresse;
    const antwort = await mitWiederholung(netz, anbieter, () => netz.hole(ziel, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(120_000) }));
    if (antwort.status >= 300 && antwort.status < 400) {
      await antwort.body?.cancel();
      adresse = URL.parse(antwort.headers.get("location") ?? "", ziel.href);
      continue;
    }
    if (!antwort.ok) {
      await antwort.body?.cancel();
      return `Status ${antwort.status}`;
    }
    const inhalt = await begrenzt(antwort);
    if (inhalt === null) return "größer als 30 MB oder nicht vollständig geladen";
    const art = ART.find((a) => a.passt(inhalt));
    return art ? { inhalt, endung: art.endung } : "weder PDF noch PNG noch JPEG";
  }
  return "zu viele Weiterleitungen";
}

async function begrenzt(antwort: Response): Promise<Uint8Array | null> {
  const teile: Uint8Array[] = [];
  let groesse = 0;
  try {
    for await (const teil of antwort.body ?? []) {
      groesse += teil.length;
      if (groesse > HOECHSTENS_BELEG) return null;
      teile.push(teil);
    }
  } catch {
    return null;
  }
  return Buffer.concat(teile);
}

// ---------------------------------------------------------------- Antworten lesen: lieber abbrechen als ein Feld raten

export type Objekt = Readonly<Record<string, unknown>>;

export const anders = (anbieter: string, was: string): SteuernFehler =>
  new SteuernFehler(`${anbieter} antwortet anders als in der öffentlichen Beschreibung (${was}). Es ist nichts gespeichert. Bitte als Fehler melden, ohne echte Daten.`);

export function objekt(anbieter: string, wert: unknown, was: string): Objekt {
  if (typeof wert !== "object" || wert === null || Array.isArray(wert)) throw anders(anbieter, was);
  return wert as Objekt;
}

export function liste(anbieter: string, o: Objekt, feld: string): Objekt[] {
  const wert = o[feld];
  if (!Array.isArray(wert)) throw anders(anbieter, feld);
  return wert.map((w) => objekt(anbieter, w, feld));
}

export function text(anbieter: string, o: Objekt, feld: string): string {
  const wert = o[feld];
  if (typeof wert !== "string" || wert === "") throw anders(anbieter, feld);
  return wert;
}

/** Leer, wenn das Feld fehlt, null oder kein Text ist. Nur für Texte, von denen kein Betrag abhängt. */
export const freitext = (o: Objekt, feld: string): string => (typeof o[feld] === "string" ? o[feld].trim() : "");

export function ganzeZahl(anbieter: string, o: Objekt, feld: string): number {
  const wert = o[feld];
  if (!Number.isSafeInteger(wert)) throw anders(anbieter, feld);
  return wert as number;
}
