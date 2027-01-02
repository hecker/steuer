/** Stellt zu den gewählten Themen die Fragen zusammen: jede nur einmal, nur nach echten Ausschlüssen, und zuerst nur die einfachen. */
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { OHNE_BEFEHL, type Umfang, umfang, waehleThemen } from "../umfang.ts";
import { EIGNUNG_FORMAT } from "./format.ts";
import { BAUT_AUF, BLOECKE, type Deckt, EINSTIEG, type Fristpunkt, JAHRESFRIST, JAHR_GEMEINT, NUR_HINWEIS } from "./fragen.ts";
import { type OhneVergleich, OHNE_VERGLEICH, VERGLEICHE } from "./vergleiche.ts";
import { VORFRAGEN } from "./vorfragen.ts";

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
  /** Einfache Frage: Ein Ja liegt vor, wenn eines davon stimmt. Erst dann zählen die Punkte. null: Die Punkte werden gleich gefragt. */
  jaWenn: string[] | null;
  punkte: Antwortpunkt[];
}

/** `punkte` ist null, solange nur die einfache Frage dran ist. */
export type GezeigteFrage = Omit<Eignungsfrage, "punkte"> & { punkte: Antwortpunkt[] | null };

export interface Einstiegsfrage { bereich: string; frage: string; auswahl: { text: string; themen: string[] }[] }

export interface Fragebogen {
  art: "eignungsfragen";
  /** 1: Themen finden, 2: einfache Fragen, 3: Einzelheiten zu jedem Ja */
  schritt: 1 | 2 | 3;
  /** Schritt 1, leer wenn Themen gewählt sind */
  einstieg: Einstiegsfrage[];
  ohneBefehl: readonly string[];
  /** Nur in Schritt 1: Fragen wie „Lohnt sich …?“ und der Vergleich, der sie beantwortet */
  vergleiche: { thema: string; skill: string; titel: string; fragen: readonly string[]; passtWenn: string; zuerstFragen: string[] }[];
  /** Nur in Schritt 1: Solche Fragen beantwortet das Programm nicht. */
  ohneVergleich: readonly OhneVergleich[];
  themen: { thema: string; titel: string; fuerWen: string; jahre: readonly number[]; /** nur wenn nicht das Steuerjahr gemeint ist */ jahrGemeint: string | null; brauchtAuch: string[] }[];
  fragen: GezeigteFrage[];
  /** Nur in Schritt 2. Zum Ausfüllen. null heißt: noch nicht gefragt. So lässt sich die Datei nicht auswerten. */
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

type Offen = Omit<Antwortpunkt, "buchstabe">;

/** Alle Punkte zu den Themen, in ihren Listen */
function listenZu(gewaehlt: readonly string[]): { id: string; titel: string; punkte: Offen[] }[] {
  const teil = themen().filter((u) => gewaehlt.includes(u.id));
  const mitFrist = teil.some((u) => JAHRESFRIST.includes(u.id));
  const listen: { id: string; titel: string; punkte: Offen[] }[] = BLOECKE.map((b) => ({
    id: b.id, titel: b.titel,
    punkte: b.punkte.map((p) => ({ text: p.text, themen: teil.filter((u) => faelle(u).some((f) => passt(p.deckt, u.id, f))).map((u) => u.id), frist: (mitFrist && p.frist) || null })),
  }));
  // Fälle ohne eigene Frage: mit dem Satz aus `umfang`, gleiche Sätze nur einmal
  const gefragt = new Map<string, Offen>();
  for (const u of teil) {
    const punkte = faelle(u).filter((f) => !BLOECKE.some((b) => b.punkte.some((p) => passt(p.deckt, u.id, f)))).flatMap((text) => {
      const schon = gefragt.get(text);
      if (schon) { schon.themen.push(u.id); return []; }
      const neu: Offen = { text, themen: [u.id], frist: null };
      gefragt.set(text, neu);
      return [neu];
    });
    listen.push({ id: u.id, titel: u.titel, punkte });
  }
  return listen.map((l) => ({ ...l, punkte: l.punkte.filter((p) => p.themen.length > 0 || p.frist) }));
}

export function fragenZu(gewaehlt: readonly string[]): Eignungsfrage[] {
  const listen = listenZu(gewaehlt);
  const frei = new Set(listen.flatMap((l) => l.punkte));
  const einfach = VORFRAGEN.filter((v) => (v.mit?.some((t) => gewaehlt.includes(t)) ?? true) && !v.ohne?.some((t) => gewaehlt.includes(t))).flatMap((v) => {
    const dahinter: Offen[] = [];
    const jaWenn = v.teile.flatMap(([text, ...anfaenge]) => {
      const meine = [...frei].filter((p) => anfaenge.some((a) => p.text.startsWith(a)));
      dahinter.push(...meine.filter((p) => !dahinter.includes(p)));
      return meine.length > 0 ? [text] : [];
    });
    if (dahinter.length < 2) return [];
    for (const p of dahinter) frei.delete(p);
    return [{ id: v.id, titel: v.frage, jaWenn, punkte: dahinter }];
  });
  // Was hinter keiner einfachen Frage steht, wird direkt gefragt.
  const voll = listen.map((l) => ({ ...l, punkte: l.punkte.filter((p) => frei.has(p)) })).filter((l) => l.punkte.length > 0);
  // Listen mit ein oder zwei Punkten kommen zusammen, damit es nicht viele kleine werden.
  const kurz = voll.filter((l) => l.punkte.length <= 2);
  const direkt = kurz.length < 2 ? voll : [...voll.filter((l) => !kurz.includes(l)), { id: "ausserdem", titel: "Außerdem", punkte: kurz.flatMap((l) => l.punkte) }];
  return [...einfach, ...direkt.map((l) => ({ ...l, id: `liste-${l.id}`, jaWenn: null }))].map((l) => {
    const punkte = l.punkte.map((p, i) => ({ buchstabe: String.fromCharCode(97 + i), ...p }));
    const inhalt = [...(l.jaWenn === null ? [] : [l.titel, ...l.jaWenn]), ...punkte.map((p) => p.text)];
    return { id: `${l.id}-${pruefzeichen(inhalt).slice(0, 4)}`, titel: l.titel, jaWenn: l.jaWenn, punkte };
  });
}

/** Der Aufruf, der die Fragen zu diesen Themen zeigt */
export const aufruf = (gewaehlt: readonly string[], ja: readonly string[] = []): string => ["pnpm steuern eignung", ...[...new Set(gewaehlt)].map((t) => `--thema ${t}`), ...ja.map((id) => `--ja ${id}`)].join(" ");

/** Themen, die noch in keiner Frage stehen, kommen mit ihrem Titel in die letzte. */
function einstieg(alle: readonly Umfang[]): Einstiegsfrage[] {
  const genannt = new Set(EINSTIEG.flatMap((e) => e.auswahl.flatMap((a) => a.themen)));
  const rest = alle.filter((u) => !genannt.has(u.id)).map((u) => ({ text: u.titel, themen: [u.id] }));
  return EINSTIEG.map((e, i) => ({ bereich: e.bereich, frage: e.frage, auswahl: [...e.auswahl.map((a) => ({ text: a.text, themen: [...a.themen] })), ...(i === EINSTIEG.length - 1 ? rest : [])] }));
}

/** `ja`: Kennungen der einfachen Fragen, auf die der Mensch ja gesagt hat. Dann kommen nur deren Einzelheiten. */
export function erstelleFragebogen(gewaehlt: readonly string[], ja: readonly string[] = []): Fragebogen {
  const alle = themen();
  const gewaehlte = waehleThemen(alle, gewaehlt);
  const ohneWahl = gewaehlt.length === 0;
  const teil = ohneWahl ? alle : gewaehlte;
  const alleFragen = fragenZu(gewaehlt);
  const einfach = alleFragen.filter((f) => f.jaWenn !== null);
  const fremd = ja.filter((id) => !einfach.some((f) => f.id === id));
  if (fremd.length > 0) throw new SteuernFehler(ohneWahl ? "Zu „--ja“ gehören dieselben Themen wie bei den Fragen davor, z. B. „--thema est“." : `Die Frage „${fremd.join("“, „")}“ gibt es zu diesen Themen nicht, oder sie hat sich geändert. Die Fragen zeigt: ${aufruf(gewaehlt)}.`);
  const schritt = ohneWahl ? 1 : ja.length > 0 ? 3 : 2;
  const fragen = schritt === 3 ? einfach.filter((f) => ja.includes(f.id)) : alleFragen.map((f): GezeigteFrage => (f.jaWenn === null ? f : { ...f, punkte: null }));
  return {
    art: "eignungsfragen",
    schritt,
    einstieg: ohneWahl ? einstieg(alle) : [],
    ohneBefehl: ohneWahl ? OHNE_BEFEHL : [],
    vergleiche: ohneWahl ? VERGLEICHE.map(({ entscheidend, ...v }) => ({ ...v, zuerstFragen: entscheidend.map((e) => e.text) })) : [],
    ohneVergleich: ohneWahl ? OHNE_VERGLEICH : [],
    themen: teil.map((u) => ({ thema: u.id, titel: u.titel, fuerWen: u.fuerWen, jahre: u.jahre, jahrGemeint: JAHR_GEMEINT[u.id] ?? null, brauchtAuch: (BAUT_AUF[u.id] ?? []).filter((b) => !gewaehlt.includes(b)) })),
    fragen,
    vorlage: schritt !== 2 ? null : {
      format: EIGNUNG_FORMAT,
      jahr: null,
      themen: teil.map((u) => ({ thema: u.id, fragen: [], belege: [] })),
      antworten: Object.fromEntries(fragen.map((f) => [f.id, null])),
      anderes: [],
    },
  };
}
