import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { type Antworten, type Beleg, EIGNUNG_FORMAT, type Eignungsdatei, type Eignungsthema, type Rechenauftrag } from "./format.ts";
import { fragenZu, themen } from "./fragebogen.ts";

/** Eine Zeile Text, damit eine Eingabe im Dokument für die Prüfung keinen eigenen Abschnitt anfangen kann. */
const einzeilig = (text: string): string => text.replace(/[\s\p{Cc}]+/gu, " ").trim();

function texte(l: HoldingLeser, feld: string, pflicht: boolean): string[] {
  if (!pflicht && !l.hat(feld)) return [];
  const wert = l.roh(feld);
  if (Array.isArray(wert) && wert.every((t) => typeof t === "string" && einzeilig(t) !== "")) return (wert as string[]).map(einzeilig);
  l.melde(`„${feld}“ muss eine Liste mit Texten sein. Gibt es nichts, [] schreiben.`);
  return [];
}

/** Eine Antwort ist eine Liste wie ["a", "c?"]. Das Fragezeichen heißt: unsicher. */
function antworten(l: HoldingLeser, gewaehlt: readonly string[]): Antworten {
  const neu = `Die Fragen zeigt: pnpm steuern eignung ${gewaehlt.map((t) => `--thema ${t}`).join(" ")}`;
  const ergebnis = new Map<string, { trifftZu: string[]; unsicher: string[] }>();
  for (const { id, titel, punkte } of fragenZu(gewaehlt)) {
    if (!l.hat(id)) {
      l.melde(`Die Frage „${titel}“ (${id}) ist neu, geändert oder fehlt. ${neu}.`);
      continue;
    }
    const wert = l.roh(id);
    const erlaubt = punkte.map((p) => p.buchstabe);
    if (!Array.isArray(wert)) l.melde(`„${id}“ ist nicht beantwortet. Nenn die Buchstaben, die zutreffen, oder [] wenn nichts davon passt.`);
    else if (!wert.every((w) => typeof w === "string" && erlaubt.includes(w.replace(/\?$/, "")))) l.melde(`„${id}“ darf nur Buchstaben von a bis ${erlaubt.at(-1)} enthalten, bei Unsicherheit mit Fragezeichen, z. B. "a?".`);
    else {
      const a = { trifftZu: erlaubt.filter((b) => wert.includes(b)), unsicher: erlaubt.filter((b) => wert.includes(`${b}?`)) };
      const beides = a.trifftZu.filter((b) => a.unsicher.includes(b));
      if (beides.length > 0) l.melde(`„${id}“ nennt ${beides.join(", ")} mit und ohne Fragezeichen. Nur eines davon kann stimmen.`);
      ergebnis.set(id, a);
    }
  }
  l.unbekannteFelder();
  return ergebnis;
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
  return {
    thema: l.auswahl("thema", themen().map((u) => u.id)),
    name: l.hat("name") ? einzeilig(l.text("name")) : null,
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
  const gelesen = l.liste("themen", leseThema);
  const datei: Eignungsdatei = {
    jahr: l.ganzeZahl("jahr", 2000, 2100),
    themen: gelesen,
    antworten: antworten(l.abschnitt("antworten"), gelesen.map((t) => t.thema)),
    anderes: texte(l, "anderes", true),
  };
  l.unbekannteFelder();
  const schluessel = datei.themen.map((t) => `${t.thema}${t.name === null ? "" : ` ${t.name}`}`);
  for (const s of new Set(schluessel.filter((x, i) => schluessel.indexOf(x) !== i))) fehler.push(`„${s}“ steht doppelt unter „themen“. Sind es zwei Fälle, z. B. zwei Wohnungen, gib jedem einen eigenen „name“.`);
  if (fehler.length === 0 && datei.themen.length + datei.anderes.length === 0) fehler.push("Die Datei nennt kein Thema. Welche es gibt, zeigt „pnpm steuern eignung“.");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return datei;
}
