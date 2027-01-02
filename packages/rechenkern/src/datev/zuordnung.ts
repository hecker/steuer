/** Was die Dateien der Kanzlei nicht sagen: welche Konten und Schlüssel Steuer enthalten und welches eigene Konto dazugehört. Steht einmal in einer Datei. */
import { leseJson } from "../buchungen/json.ts";
import { Leser, istObjekt } from "../buchungen/lesen.ts";
import type { Tag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import { ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import type { Kanzleistapel } from "./einlesen.ts";
import type { Stapelquelle } from "./format.ts";

export const DATEV_ZUORDNUNG_FORMAT = "datevzuordnung/1";

/** „andere“: geht hier nicht, jede Buchung damit wird einzeln genannt */
export const KONTO_STEUER = ["nie", "schluessel", "automatik", "andere"] as const;
export const SCHLUESSEL_ARTEN = ["steuer", "aufhebung", "nichts", "andere"] as const;

export interface Steuerziel {
  /** In Hundertstel Prozent, 19 % sind 1900 */
  satz: number;
  steuerkonto: string;
}

/** null heißt überall: noch nicht beantwortet */
export interface Kanzleikonto {
  name: string;
  steuer: (typeof KONTO_STEUER)[number] | null;
  /** Nur bei „automatik“ */
  ziel: Steuerziel | null;
  /** Eigene Konten, die zusammen diesem Konto entsprechen. Leer: kein Gegenstück */
  eigenes: string[] | null;
}

export interface Steuerschluessel {
  art: (typeof SCHLUESSEL_ARTEN)[number] | null;
  ziel: Steuerziel | null;
  generalumkehr: boolean | null;
}

export interface Saldenzeile {
  name: string;
  /** Soll ist Plus, Haben ist Minus */
  saldoCent: Cent;
  anfangCent: Cent | null;
  sollCent: Cent | null;
  habenCent: Cent | null;
}

export interface Datevzuordnung {
  fuer: Stapelquelle["art"] | null;
  jahr: number;
  /** Nur im Jahr der Gründung: erster Tag. Der Mensch bestätigt damit, dass das Wirtschaftsjahr trotzdem am 31. Dezember endet */
  wirtschaftsjahrAb: Tag | null;
  sachkontenlaenge: number;
  vortragskonten: string[] | null;
  sammelkonten: { debitoren: string | null; kreditoren: string | null };
  konten: ReadonlyMap<string, Kanzleikonto>;
  schluessel: ReadonlyMap<string, Steuerschluessel>;
  saldenliste: { bis: Tag; quelle: string; konten: ReadonlyMap<string, Saldenzeile> } | null;
}

/** Sachkonten haben immer die volle Länge. Im Stapel fehlen Nullen am Anfang. */
export const volleNummer = (konto: string, laenge: number): string => String(Number(konto)).padStart(laenge, "0");
export const istPersonenkonto = (konto: string, laenge: number): boolean => konto.length === laenge + 1;

const AUFHEBUNG = (): string => String(ladeWissen("datev", Math.max(...unterstuetzteJahre("datev"))).wert("aufhebungAutomatik"));

export function leseDatevzuordnung(json: string): Datevzuordnung {
  const daten = leseJson(json);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Zuordnung der Konten muss ein JSON-Objekt enthalten.");
  if (daten["format"] !== DATEV_ZUORDNUNG_FORMAT) throw new SteuernFehler(`Zuordnung der Konten: Unbekanntes Format „${String(daten["format"])}“. Erwartet wird "format": "${DATEV_ZUORDNUNG_FORMAT}".`);
  const fehler: string[] = [];
  const l = new Leser(daten, "Zuordnung", fehler);
  const da = (x: Leser, feld: string): boolean => x.hat(feld) && x.roh(feld) !== null;
  for (const feld of ["format", "beraternummer", "mandantennummer", "eigeneKonten"]) l.roh(feld);
  const jahr = l.ganzeZahl("jahr", 2000, 2099);
  const wirtschaftsjahrAb = da(l, "wirtschaftsjahrAb") ? l.tag("wirtschaftsjahrAb") : null;
  if (wirtschaftsjahrAb && !wirtschaftsjahrAb.startsWith(`${jahr}-`)) l.melde(`„wirtschaftsjahrAb“ muss in ${jahr} liegen.`);
  const sachkontenlaenge = l.ganzeZahl("sachkontenlaenge", 4, 8);
  const nummer = (x: Leser, feld: string, wert: unknown): string => {
    if (typeof wert === "string" && /^\d+$/.test(wert) && wert.length === sachkontenlaenge && Number(wert) > 0) return wert;
    x.melde(`„${feld}“: „${String(wert)}“ ist kein Konto mit ${sachkontenlaenge} Ziffern. Nummern stehen in Anführungszeichen, mit Nullen am Anfang.`);
    return "";
  };
  const objekt = (x: Leser, feld: string): Record<string, unknown> => {
    if (!da(x, feld)) return {};
    const roh = x.roh(feld);
    if (istObjekt(roh)) return roh;
    x.melde(`„${feld}“ muss in geschweiften Klammern stehen.`);
    return {};
  };
  const eintraege = (feld: string): [string, Leser][] => Object.entries(objekt(l, feld)).flatMap(([name, wert]): [string, Leser][] => {
    if (istObjekt(wert)) return [[name, new Leser(wert, `„${feld}“, ${name}`, fehler)]];
    l.melde(`„${feld}“, ${name} muss in geschweiften Klammern stehen.`);
    return [];
  });
  const steuerziel = (x: Leser, noetig: boolean): Steuerziel | null => {
    const [mitSatz, mitKonto] = [da(x, "satz"), da(x, "steuerkonto")];
    if (!noetig) {
      if (mitSatz || mitKonto) x.melde("„satz“ und „steuerkonto“ gibt es nur, wenn hier Steuer herausgerechnet wird.");
      return null;
    }
    const satz = mitSatz ? x.roh("satz") : null;
    const hundertstel = typeof satz === "number" ? Math.round(satz * 100) : 0;
    if (typeof satz !== "number" || hundertstel <= 0 || hundertstel >= 10_000 || Math.abs(satz * 100 - hundertstel) > 1e-6) x.melde("„satz“ fehlt oder ist ungültig. Es ist der Steuersatz in Prozent als Zahl, z. B. 19.");
    if (!mitKonto) x.melde("„steuerkonto“ fehlt: Auf welches Konto bucht DATEV die Steuer?");
    return { satz: hundertstel, steuerkonto: mitKonto ? nummer(x, "steuerkonto", x.roh("steuerkonto")) : "" };
  };

  const fuer = da(l, "fuer") ? l.auswahl("fuer", ["euer", "gmbh", "holding"] as const) : null;
  const vortrag = da(l, "vortragskonten") ? l.roh("vortragskonten") : null;
  if (vortrag !== null && !Array.isArray(vortrag)) l.melde("„vortragskonten“ ist eine Liste, z. B. [\"9000\"]. Gibt es keine, trag [] ein.");
  const vortragskonten = Array.isArray(vortrag) ? vortrag.map((k) => nummer(l, "vortragskonten", k)) : null;
  const s = new Leser(objekt(l, "sammelkonten"), "„sammelkonten“", fehler);
  const sammel = (feld: string): string | null => (da(s, feld) ? nummer(s, feld, s.roh(feld)) : null);
  const sammelkonten = { debitoren: sammel("debitoren"), kreditoren: sammel("kreditoren") };
  s.unbekannteFelder();

  const konten = new Map<string, Kanzleikonto>();
  for (const [konto, k] of eintraege("konten")) {
    nummer(l, "konten", konto);
    const steuer = da(k, "steuer") ? k.auswahl("steuer", KONTO_STEUER) : null;
    const eigenes = da(k, "eigenes") ? k.roh("eigenes") : null;
    if (eigenes !== null && !(Array.isArray(eigenes) && eigenes.every((e) => typeof e === "string" && e !== ""))) k.melde("„eigenes“ ist eine Liste deiner Konten, z. B. [\"1800\"]. Gibt es keines, trag [] ein.");
    konten.set(konto, { name: k.textOderNull("name") ?? "", steuer, ziel: steuer === null ? (k.roh("satz"), k.roh("steuerkonto"), null) : steuerziel(k, steuer === "automatik"), eigenes: Array.isArray(eigenes) ? eigenes.map(String) : null });
    k.unbekannteFelder();
  }
  const schluessel = new Map<string, Steuerschluessel>();
  for (const [bu, k] of eintraege("schluessel")) {
    const art = da(k, "art") ? k.auswahl("art", SCHLUESSEL_ARTEN) : null;
    schluessel.set(bu, { art, ziel: art === null ? (k.roh("satz"), k.roh("steuerkonto"), null) : steuerziel(k, art === "steuer"), generalumkehr: da(k, "generalumkehr") ? k.jaNein("generalumkehr", false) : null });
    k.unbekannteFelder();
  }

  let saldenliste: Datevzuordnung["saldenliste"] = null;
  if (da(l, "saldenliste")) {
    const x = new Leser(objekt(l, "saldenliste"), "„saldenliste“", fehler);
    const zeilen = new Map<string, Saldenzeile>();
    for (const [konto, wert] of Object.entries(objekt(x, "konten"))) {
      if (!/^\d+$/.test(konto) || ![sachkontenlaenge, sachkontenlaenge + 1].includes(konto.length)) x.melde(`„${konto}“ ist kein Konto mit ${sachkontenlaenge} Ziffern und kein Konto eines Kunden oder Lieferanten mit ${sachkontenlaenge + 1}.`);
      if (!istObjekt(wert)) {
        x.melde(`Konto ${konto} muss in geschweiften Klammern stehen.`);
        continue;
      }
      const z = new Leser(wert, `„saldenliste“, ${konto}`, fehler);
      const wenn = (feld: string): Cent | null => (da(z, feld) ? z.betrag(feld) : null);
      zeilen.set(konto, { name: z.textOderNull("name") ?? "", saldoCent: z.betrag("saldo"), anfangCent: wenn("anfang"), sollCent: wenn("soll"), habenCent: wenn("haben") });
      z.unbekannteFelder();
    }
    if (zeilen.size === 0) x.melde("Es steht kein Konto darin. Ohne Saldenliste trag null ein.");
    saldenliste = { bis: x.tag("bis"), quelle: x.text("quelle"), konten: zeilen };
    x.unbekannteFelder();
  }
  l.unbekannteFelder();

  const ziele = [...[...konten.values()].flatMap((k) => (k.ziel ? [k.ziel.steuerkonto] : [])), ...[...schluessel.values()].flatMap((k) => (k.ziel ? [k.ziel.steuerkonto] : []))];
  for (const konto of new Set(ziele.filter(Boolean))) {
    const k = konten.get(konto);
    if (!k) l.melde(`Das Steuerkonto ${konto} fehlt unter „konten“. Trag es dort mit "steuer": "nie" ein.`);
    else if (k.steuer !== null && k.steuer !== "nie") l.melde(`Das Steuerkonto ${konto} nimmt Steuer auf und enthält selbst keine. Dort gehört "steuer": "nie" hin.`);
  }
  for (const k of vortragskonten ?? []) if (["automatik", "schluessel"].includes(konten.get(k)?.steuer ?? "")) l.melde(`Das Vortragskonto ${k} kann keine Steuer enthalten.`);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return { fuer, jahr, wirtschaftsjahrAb, sachkontenlaenge, vortragskonten, sammelkonten, konten, schluessel, saldenliste };
}

/** Vorlage mit allen Sachkonten und Schlüsseln aus den Stapeln. Nichts davon ist beantwortet, nur die Aufhebung der Automatik steht im Wissen. */
export function datevzuordnungVorlage(stapel: readonly Kanzleistapel[], namen: ReadonlyMap<string, string>, eigene: Stapelquelle | null): string {
  const [erster] = stapel;
  if (!erster) throw new SteuernFehler("Es ist kein Buchungsstapel dabei.");
  const laenge = erster.sachkontenlaenge;
  const nummern = new Set<string>();
  const bu = new Set<string>();
  let personen = false;
  for (const z of stapel.flatMap((s) => s.zeilen)) {
    for (const konto of [z.feld(7), z.feld(8)]) {
      if (!/^\d+$/.test(konto)) continue;
      const voll = volleNummer(konto, laenge);
      if (voll.length === laenge && Number(voll) > 0) nummern.add(voll);
      else if (istPersonenkonto(voll, laenge)) personen = true;
    }
    if (z.feld(9) !== "") bu.add(z.feld(9));
  }
  const leer = { satz: null, steuerkonto: null };
  return `${JSON.stringify({
    format: DATEV_ZUORDNUNG_FORMAT, jahr: erster.jahr, ...(erster.beginn.endsWith("-01-01") ? {} : { wirtschaftsjahrAb: null }), beraternummer: erster.beraternummer, mandantennummer: erster.mandantennummer, sachkontenlaenge: laenge, fuer: eigene?.art ?? null, vortragskonten: null,
    ...(personen ? { sammelkonten: { debitoren: null, kreditoren: null } } : {}),
    konten: Object.fromEntries([...nummern].sort().map((k) => [k, { name: namen.get(String(Number(k))) ?? null, steuer: null, ...leer, eigenes: null }])),
    schluessel: Object.fromEntries([...bu].sort().map((k) => [k, k === AUFHEBUNG() ? { art: "aufhebung", generalumkehr: false } : { art: null, ...leer, generalumkehr: null }])),
    saldenliste: null,
    ...(eigene === null ? {} : { eigeneKonten: Object.fromEntries(eigene.konten.map((k) => [k.konto, k.name])) }),
  }, null, 2)}\n`;
}
