import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { OHNE_BEFEHL } from "../umfang.ts";
import { type Antworten, type Beleg, EIGNUNG_FORMAT, type Eignungsdatei, type Eignungsthema, type Rechenauftrag } from "./format.ts";
import { OHNE_BEFEHL_STAND, fragenZu, standZu, themen } from "./fragebogen.ts";

/** Eine Zeile Text, damit eine Eingabe im Dokument für die Prüfung keinen eigenen Abschnitt anfangen kann. */
const einzeilig = (text: string): string => text.replace(/[\s\p{Cc}]+/gu, " ").trim();

function texte(l: HoldingLeser, feld: string, pflicht: boolean): string[] {
  if (!pflicht && !l.hat(feld)) return [];
  const wert = l.roh(feld);
  if (Array.isArray(wert) && wert.every((t) => typeof t === "string" && einzeilig(t) !== "")) return (wert as string[]).map(einzeilig);
  l.melde(`„${feld}“ muss eine Liste mit Texten sein. Gibt es nichts, [] schreiben.`);
  return [];
}

function nummern(l: HoldingLeser, feld: string, anzahl: number): number[] {
  const wert = l.roh(feld);
  if (!Array.isArray(wert)) {
    l.melde(`„${feld}“ ist nicht beantwortet. Nenn die Nummern aus dem Fragebogen, oder [] wenn nichts davon passt.`);
    return [];
  }
  const falsch = wert.filter((n) => typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > anzahl);
  if (falsch.length > 0) l.melde(`„${feld}“ darf nur Nummern von 1 bis ${anzahl} enthalten.`);
  return falsch.length > 0 ? [] : [...new Set(wert as number[])].sort((a, b) => a - b);
}

function antworten(l: HoldingLeser, stand: string, anzahl: number, befehl: string): Antworten {
  const genannt = l.text("stand");
  if (genannt !== "" && genannt !== stand) l.melde(`Die Fragen haben sich geändert, seit sie beantwortet wurden. Geh die Liste noch einmal durch: ${befehl}. Trag danach „stand“ "${stand}" ein.`);
  const a = { trifftZu: nummern(l, "trifftZu", anzahl), unsicher: nummern(l, "unsicher", anzahl) };
  const beides = a.trifftZu.filter((n) => a.unsicher.includes(n));
  if (beides.length > 0) l.melde(`Nr. ${beides.join(", ")} steht in „trifftZu“ und in „unsicher“. Nur eines davon kann stimmen.`);
  return a;
}

function auftrag(l: HoldingLeser): Rechenauftrag {
  const a = { datei: l.text("datei"), zeitraum: l.textOderNull("zeitraum"), angaben: l.textOderNull("angaben"), anlagen: texte(l, "anlagen", false), auszuege: texte(l, "auszuege", false) };
  l.unbekannteFelder();
  return a;
}

function beleg(l: HoldingLeser): Beleg {
  return { was: einzeilig(l.text("was")), vorhanden: l.antwort("vorhanden") };
}

function leseThema(l: HoldingLeser): Eignungsthema {
  const alle = themen();
  const thema = l.auswahl("thema", alle.map((u) => u.id));
  const u = alle.find((x) => x.id === thema);
  const jahr = l.ganzeZahl("jahr", 2000, 2100);
  return {
    thema, jahr,
    name: l.hat("name") ? einzeilig(l.text("name")) : null,
    antworten: antworten(l, u ? standZu(u) : "", u ? fragenZu(u).length : 0, `pnpm steuern eignung --thema ${thema}`),
    rechnung: l.hat("rechnung") ? auftrag(l.abschnitt("rechnung")) : null,
    fragen: texte(l, "fragen", false),
    belege: l.hat("belege") ? l.liste("belege", beleg) : [],
  };
}

export function leseEignung(inhalt: string): Eignungsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== EIGNUNG_FORMAT) throw new SteuernFehler(`„format“ muss "${EIGNUNG_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const o = l.abschnitt("ohneBefehl");
  const f = l.abschnitt("frist");
  const datei: Eignungsdatei = {
    ohneBefehl: antworten(o, OHNE_BEFEHL_STAND, OHNE_BEFEHL.length, "pnpm steuern eignung"),
    anderes: texte(l, "anderes", true),
    frist: { finanzamtNenntTag: f.antwort("finanzamtNenntTag"), landUndForst: f.antwort("landUndForst"), taetigkeitBeendet: f.antwort("taetigkeitBeendet") },
    themen: l.liste("themen", leseThema),
  };
  o.unbekannteFelder();
  f.unbekannteFelder();
  l.unbekannteFelder();
  const schluessel = datei.themen.map((t) => `${t.thema} ${t.jahr}${t.name === null ? "" : ` ${t.name}`}`);
  for (const s of new Set(schluessel.filter((x, i) => schluessel.indexOf(x) !== i))) fehler.push(`„${s}“ steht doppelt unter „themen“. Sind es zwei Fälle, z. B. zwei Wohnungen, gib jedem einen eigenen „name“.`);
  if (fehler.length === 0 && datei.themen.length + datei.anderes.length + datei.ohneBefehl.trifftZu.length + datei.ohneBefehl.unsicher.length === 0) fehler.push("Die Datei nennt kein Thema. Welche es gibt, zeigt „pnpm steuern eignung“.");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return datei;
}
