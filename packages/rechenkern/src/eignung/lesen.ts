import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { type Antworten, type Beleg, EIGNUNG_FORMAT, EIGNUNG_FORMAT_ALT, type Eignungsdatei, type Eignungsthema, JA, NEIN, type Rechenauftrag, WEISS_NICHT } from "./format.ts";
import { aufruf, fragenZu, themen } from "./fragebogen.ts";

/** Eine Zeile Text, damit eine Eingabe im Dokument für die Prüfung keinen eigenen Abschnitt anfangen kann. */
const einzeilig = (text: string): string => text.replace(/[\s\p{Cc}]+/gu, " ").trim();

function texte(l: HoldingLeser, feld: string, pflicht: boolean): string[] {
  if (!pflicht && !l.hat(feld)) return [];
  const wert = l.roh(feld);
  if (Array.isArray(wert) && wert.every((t) => typeof t === "string" && einzeilig(t) !== "")) return (wert as string[]).map(einzeilig);
  l.melde(`„${feld}“ muss eine Liste mit Texten sein. Gibt es nichts, [] schreiben.`);
  return [];
}

/** Eine Antwort ist „nein“, „weiß nicht“ oder eine Liste wie ["a", "c?"]. Das Fragezeichen heißt: unsicher. */
function antworten(l: HoldingLeser, gewaehlt: readonly string[]): Antworten {
  const neu = `Die Fragen zeigt: ${aufruf(gewaehlt)}`;
  const ergebnis = new Map<string, { trifftZu: string[]; unsicher: string[]; offen: boolean }>();
  const ohneEinzelheiten: string[] = [];
  for (const { id, titel, jaWenn, punkte } of fragenZu(gewaehlt)) {
    if (!l.hat(id)) {
      l.melde(`Die Frage „${titel}“ (${id}) ist neu, geändert oder fehlt. ${neu}.`);
      continue;
    }
    const wert = l.roh(id);
    if (jaWenn !== null && (wert === NEIN || wert === WEISS_NICHT)) {
      ergebnis.set(id, { trifftZu: [], unsicher: [], offen: wert === WEISS_NICHT });
      continue;
    }
    if (jaWenn !== null && wert === JA) {
      ohneEinzelheiten.push(id);
      continue;
    }
    const erlaubt = punkte.map((p) => p.buchstabe);
    if (!Array.isArray(wert)) l.melde(jaWenn === null
      ? `„${id}“ ist nicht beantwortet. Nenn die Buchstaben, die zutreffen, oder [] wenn nichts davon passt.`
      : `„${id}“ ist nicht beantwortet. Möglich sind "${NEIN}", "${WEISS_NICHT}" und "${JA}", nach einem Ja dann die Buchstaben aus den Einzelheiten.`);
    else if (!wert.every((w) => typeof w === "string" && erlaubt.includes(w.replace(/\?$/, "")))) l.melde(`„${id}“ darf nur Buchstaben von a bis ${erlaubt.at(-1)} enthalten, bei Unsicherheit mit Fragezeichen, z. B. "a?".`);
    else {
      const a = { trifftZu: erlaubt.filter((b) => wert.includes(b)), unsicher: erlaubt.filter((b) => wert.includes(`${b}?`)), offen: false };
      const beides = a.trifftZu.filter((b) => a.unsicher.includes(b));
      if (beides.length > 0) l.melde(`„${id}“ nennt ${beides.join(", ")} mit und ohne Fragezeichen. Nur eines davon kann stimmen.`);
      ergebnis.set(id, a);
    }
  }
  if (ohneEinzelheiten.length > 0) l.melde(`Nach einem Ja fehlen noch die Einzelheiten. Die Fragen zeigt: ${aufruf(gewaehlt, ohneEinzelheiten)}. Ersetz "${JA}" dann durch die Buchstaben, die zutreffen, oder durch [].`);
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

/** Alte Antworten lassen sich nicht umrechnen: Damals standen andere Fragen da. */
function ausAlterVersion(daten: Record<string, unknown>): string {
  const liste = Array.isArray(daten["themen"]) ? daten["themen"] as unknown[] : [];
  const bekannt = liste.flatMap((t) => (istObjekt(t) ? themen().filter((u) => u.id === t["thema"]).map((u) => u.id) : []));
  return `Die Datei stammt aus einer älteren Version mit anderen Fragen. Ihre Antworten zählen nicht mehr. Die neuen, kürzeren Fragen zeigt: ${aufruf(bekannt)}. Setz „format“ auf "${EIGNUNG_FORMAT}" und ersetz alles unter „antworten“. Der Rest kann bleiben.`;
}

export function leseEignung(inhalt: string): Eignungsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] === EIGNUNG_FORMAT_ALT) throw new SteuernFehler(ausAlterVersion(daten));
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
