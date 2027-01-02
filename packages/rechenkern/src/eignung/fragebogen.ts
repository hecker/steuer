/** Stellt zu den gewählten Themen die Fragen zusammen: jede nur einmal, und nur nach echten Ausschlüssen. */
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { OHNE_BEFEHL, type Umfang, umfang } from "../umfang.ts";
import { EIGNUNG_FORMAT } from "./format.ts";
import { BAUT_AUF, BLOECKE, type Deckt, EINSTIEG, type Fristpunkt, JAHRESFRIST, JAHR_GEMEINT, NUR_HINWEIS } from "./fragen.ts";

export interface Antwortpunkt {
  /** a, b, c … */
  buchstabe: string;
  text: string;
  /** Trifft er zu, geht es bei diesen Themen nicht. */
  themen: string[];
  frist: Fristpunkt | null;
}

export interface Eignungsfrage {
  /** Name und Prüfzeichen der Liste. Ändert sich die Liste, passt die alte Antwort nicht mehr. */
  id: string;
  titel: string;
  punkte: Antwortpunkt[];
}

export interface Einstiegsfrage { frage: string; auswahl: { text: string; themen: string[] }[] }

export interface Fragebogen {
  art: "eignungsfragen";
  /** Schritt 1, leer wenn Themen gewählt sind */
  einstieg: Einstiegsfrage[];
  ohneBefehl: readonly string[];
  themen: { thema: string; titel: string; fuerWen: string; jahre: readonly number[]; /** nur wenn nicht das Steuerjahr gemeint ist */ jahrGemeint: string | null; brauchtAuch: string[] }[];
  fragen: Eignungsfrage[];
  /** Zum Ausfüllen. null heißt: noch nicht gefragt. So lässt sich die Datei nicht auswerten. */
  vorlage: object | null;
}

/** FNV-1a mit 32 Bit */
export function pruefzeichen(texte: readonly string[]): string {
  let h = 0x811c9dc5;
  for (const zeichen of texte.join("\n")) h = Math.imul(h ^ (zeichen.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}

/** Dieser Befehl selbst ist kein Thema. */
export const themen = (): readonly Umfang[] => umfang().filter((u) => u.id !== "eignung");

const passt = (deckt: Deckt, thema: string, fall: string): boolean => (deckt[thema] ?? []).some((anfang) => fall.startsWith(anfang));
/** Alles, wonach gefragt werden muss. Was nicht als Hinweis bekannt ist, zählt als Ausschluss. */
export const faelle = (u: Umfang): string[] => [...u.ausschluesse, ...u.nichtUnterstuetzt.filter((t) => !passt(NUR_HINWEIS, u.id, t))];

export function fragenZu(gewaehlt: readonly string[]): Eignungsfrage[] {
  const teil = themen().filter((u) => gewaehlt.includes(u.id));
  const mitFrist = teil.some((u) => JAHRESFRIST.includes(u.id));
  const listen = BLOECKE.map((b) => ({
    id: b.id, titel: b.titel,
    punkte: b.punkte.map((p) => ({ text: p.text, themen: teil.filter((u) => faelle(u).some((f) => passt(p.deckt, u.id, f))).map((u) => u.id), frist: (mitFrist && p.frist) || null })),
  }));
  // Fälle ohne eigene Frage: mit dem Satz aus `umfang`, gleiche Sätze nur einmal
  const gefragt = new Map<string, { text: string; themen: string[]; frist: null }>();
  for (const u of teil) {
    const punkte = faelle(u).filter((f) => !BLOECKE.some((b) => b.punkte.some((p) => passt(p.deckt, u.id, f)))).flatMap((text) => {
      const schon = gefragt.get(text);
      if (schon) { schon.themen.push(u.id); return []; }
      const neu = { text, themen: [u.id], frist: null };
      gefragt.set(text, neu);
      return [neu];
    });
    listen.push({ id: u.id, titel: u.titel, punkte });
  }
  const voll = listen.map((l) => ({ ...l, punkte: l.punkte.filter((p) => p.themen.length > 0 || p.frist) })).filter((l) => l.punkte.length > 0);
  // Listen mit ein oder zwei Punkten kommen zusammen, damit es nicht viele kleine werden.
  const kurz = voll.filter((l) => l.punkte.length <= 2);
  const gruppen = kurz.length < 2 ? voll : [...voll.filter((l) => !kurz.includes(l)), { id: "ausserdem", titel: "Außerdem", punkte: kurz.flatMap((l) => l.punkte) }];
  return gruppen.map((l) => {
    const punkte = l.punkte.map((p, i) => ({ buchstabe: String.fromCharCode(97 + i), ...p }));
    return { id: `${l.id}-${pruefzeichen(punkte.map((p) => p.text)).slice(0, 4)}`, titel: l.titel, punkte };
  });
}

/** Themen, die noch in keiner Frage stehen, kommen mit ihrem Titel in die letzte. */
function einstieg(alle: readonly Umfang[]): Einstiegsfrage[] {
  const genannt = new Set(EINSTIEG.flatMap((e) => e.auswahl.flatMap((a) => a.themen)));
  const rest = alle.filter((u) => !genannt.has(u.id)).map((u) => ({ text: u.titel, themen: [u.id] }));
  return EINSTIEG.map((e, i) => ({ frage: e.frage, auswahl: [...e.auswahl.map((a) => ({ text: a.text, themen: [...a.themen] })), ...(i === EINSTIEG.length - 1 ? rest : [])] }));
}

export function erstelleFragebogen(gewaehlt: readonly string[]): Fragebogen {
  const alle = themen();
  const unbekannt = gewaehlt.filter((id) => !alle.some((u) => u.id === id));
  if (unbekannt.length > 0) throw new SteuernFehler(`Das Thema „${unbekannt.join("“, „")}“ gibt es nicht. Möglich: ${alle.map((u) => u.id).join(", ")}.`);
  const ohneWahl = gewaehlt.length === 0;
  const teil = ohneWahl ? alle : alle.filter((u) => gewaehlt.includes(u.id));
  const fragen = fragenZu(gewaehlt);
  return {
    art: "eignungsfragen",
    einstieg: ohneWahl ? einstieg(alle) : [],
    ohneBefehl: ohneWahl ? OHNE_BEFEHL : [],
    themen: teil.map((u) => ({ thema: u.id, titel: u.titel, fuerWen: u.fuerWen, jahre: u.jahre, jahrGemeint: JAHR_GEMEINT[u.id] ?? null, brauchtAuch: (BAUT_AUF[u.id] ?? []).filter((b) => !gewaehlt.includes(b)) })),
    fragen,
    vorlage: ohneWahl ? null : {
      format: EIGNUNG_FORMAT,
      jahr: null,
      themen: teil.map((u) => ({ thema: u.id, fragen: [], belege: [] })),
      antworten: Object.fromEntries(fragen.map((f) => [f.id, null])),
      anderes: [],
    },
  };
}
