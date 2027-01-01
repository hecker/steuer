/**
 * Geschätzte Zahlen. Sie stehen in jeder unserer Dateien direkt neben der Zahl, unter „schaetzungen“.
 * Die Leser der einzelnen Formate kennen das Feld nicht und brechen damit ab. Wer es herausnimmt, bekommt die Schätzungen
 * im selben Schritt zurück und muss sie zeigen. So kann keine still verschwinden.
 */
import { leseJson } from "../buchungen/json.ts";
import { Leser, istObjekt } from "../buchungen/lesen.ts";
import { type Tag, istTag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";

const FELD = "schaetzungen";

export interface Schaetzung {
  /** Wo sie steht, z. B. „Buchung „a03““ */
  ort: string;
  felder: { name: string; wert: string }[];
  grund: string;
  grundlage: string;
  /** Der Beleg, der die Schätzung ersetzt */
  ersetztDurch: string;
  /** Kennung der Buchung in einer Buchungsdatei, sonst null */
  buchung: string | null;
  /** Frühester Tag in dieser Buchung. null: kein Tag, oder keine Buchung */
  ab: Tag | null;
}

export interface Getrennt {
  /** Inhalt ohne „schaetzungen“, für die Leser der Formate */
  text: string;
  schaetzungen: Schaetzung[];
}

interface Stelle { ort: string; buchung: string | null; ab: Tag | null }

const istZahl = (wert: unknown): boolean => typeof wert === "number" || (typeof wert === "string" && /^-?\d+([.,]\d+)?$/.test(wert));
const oder = (text: string): string => text || "Datei";

function tageIn(wert: unknown): Tag[] {
  if (typeof wert === "string") return istTag(wert) ? [wert] : [];
  if (Array.isArray(wert)) return wert.flatMap(tageIn);
  return istObjekt(wert) ? Object.values(wert).flatMap(tageIn) : [];
}

function leseEintrag(roh: unknown, nr: number, objekt: Record<string, unknown>, stelle: Stelle, fehler: string[]): Schaetzung | null {
  const ort = `${oder(stelle.ort)}, „${FELD}“ Nr. ${nr}`;
  if (!istObjekt(roh)) {
    fehler.push(`${ort}: Der Eintrag braucht „felder“, „grund“, „grundlage“ und „ersetztDurch“.`);
    return null;
  }
  const l = new Leser(roh, ort, fehler);
  const namen = l.roh("felder");
  const felder: Schaetzung["felder"] = [];
  if (!Array.isArray(namen) || namen.length === 0) l.melde("„felder“ nennt die geschätzten Felder aus demselben Eintrag, z. B. [\"netto\", \"steuer\"].");
  else {
    for (const name of namen as unknown[]) {
      if (typeof name !== "string" || name === FELD || !Object.hasOwn(objekt, name)) l.melde(`Das Feld „${String(name)}“ gibt es in diesem Eintrag nicht. „${FELD}“ steht immer direkt neben der geschätzten Zahl.`);
      else if (!istZahl(objekt[name])) l.melde(`„${name}“ ist keine Zahl. Schätzen lassen sich nur Zahlen. Ist etwas anderes unklar, gehört es als Frage in die Liste offener Punkte.`);
      else felder.push({ name, wert: String(objekt[name]) });
    }
  }
  const eintrag = { ort: oder(stelle.ort), felder, grund: l.text("grund"), grundlage: l.text("grundlage"), ersetztDurch: l.text("ersetztDurch"), buchung: stelle.buchung, ab: stelle.ab };
  l.unbekannteFelder();
  return eintrag;
}

function trenne(wert: unknown, stelle: Stelle, schaetzungen: Schaetzung[], fehler: string[], tiefe: number): unknown {
  const anhaengen = (teil: string): string => (stelle.ort ? `${stelle.ort}, ${teil}` : teil);
  if (Array.isArray(wert)) {
    return wert.map((w: unknown, i) => {
      const id = istObjekt(w) && typeof w["id"] === "string" ? w["id"].trim() : "";
      const buchung = tiefe === 1 && stelle.ort === "„buchungen“";
      // Dieselbe Bezeichnung wie in den Meldungen der Leser
      const ort = buchung ? (id ? `Buchung „${id}“` : `Buchung Nr. ${i + 1}`) : `${stelle.ort} ${id ? `„${id}“` : `Nr. ${i + 1}`}`.trim();
      return trenne(w, buchung ? { ort, buchung: id || null, ab: tageIn(w).sort()[0] ?? null } : { ...stelle, ort }, schaetzungen, fehler, tiefe + 1);
    });
  }
  if (!istObjekt(wert)) return wert;
  if (Object.hasOwn(wert, FELD)) {
    const liste = wert[FELD];
    if (!Array.isArray(liste) || liste.length === 0) fehler.push(`${oder(stelle.ort)}: „${FELD}“ ist eine Liste mit mindestens einem Eintrag. Ist nichts mehr geschätzt, lass das Feld weg.`);
    else {
      const neu = liste.flatMap((e: unknown, i) => leseEintrag(e, i + 1, wert, stelle, fehler) ?? []);
      const namen = neu.flatMap((s) => s.felder.map((f) => f.name));
      const doppelt = namen.find((n, i) => namen.indexOf(n) !== i);
      if (doppelt !== undefined) fehler.push(`${oder(stelle.ort)}: „${doppelt}“ steht mehrfach unter „${FELD}“.`);
      schaetzungen.push(...neu);
    }
  }
  return Object.fromEntries(Object.entries(wert).filter(([name]) => name !== FELD).map(([name, w]) => [name, trenne(w, { ...stelle, ort: anhaengen(`„${name}“`) }, schaetzungen, fehler, tiefe + 1)]));
}

/** Nimmt die Schätzungen aus einer Datei heraus. Ohne das Feld kommt der Text unverändert zurück, auch wenn er kein gültiges JSON ist. */
export function trenneSchaetzungen(inhalt: string): Getrennt {
  if (!inhalt.includes(`"${FELD}"`)) return { text: inhalt, schaetzungen: [] };
  const daten = leseJson(inhalt);
  const schaetzungen: Schaetzung[] = [];
  const fehler: string[] = [];
  const ohne = trenne(daten, { ort: "", buchung: null, ab: null }, schaetzungen, fehler, 0);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return schaetzungen.length === 0 ? { text: inhalt, schaetzungen } : { text: JSON.stringify(ohne, null, 2), schaetzungen };
}

const werte = (s: Schaetzung): string => s.felder.map((f) => `${f.name} ${f.wert}`).join(", ");

/** Eine Schätzung in einer Zeile, für jede Ausgabe gleich */
export const schaetzungText = (s: Schaetzung, datei: string | null = null): string =>
  `${s.ort}${datei === null ? "" : ` in ${datei}`}: ${werte(s)}. Grund: ${ohnePunkt(s.grund)}. Grundlage: ${ohnePunkt(s.grundlage)}. Wird ersetzt durch: ${ohnePunkt(s.ersetztDurch)}.`;
const ohnePunkt = (text: string): string => text.replace(/\.$/, "");

const VERDACHT = /geschätzt|schätzung|schätzwert|ungefähr|(?<![\p{L}])(?:ca\.|circa)/iu;

/** Stellen, an denen ein Text nach einer Schätzung klingt, ohne dass eine Zahl daneben so markiert ist */
export function unmarkierteSchaetzungen(inhalt: string): string[] {
  const funde: string[] = [];
  const suche = (wert: unknown, ort: string, markiert: boolean): void => {
    if (typeof wert === "string") {
      if (!markiert && VERDACHT.test(wert)) funde.push(`${oder(ort)}: „${wert.length > 80 ? `${wert.slice(0, 79)}…` : wert}“`);
    } else if (Array.isArray(wert)) wert.forEach((w: unknown, i) => suche(w, `${ort} ${istObjekt(w) && typeof w["id"] === "string" ? `„${w["id"]}“` : `Nr. ${i + 1}`}`.trim(), markiert));
    else if (istObjekt(wert)) for (const [name, w] of Object.entries(wert)) suche(w, ort ? `${ort}, „${name}“` : `„${name}“`, markiert || Object.hasOwn(wert, FELD));
  };
  suche(leseJson(inhalt), "", false);
  return funde;
}
