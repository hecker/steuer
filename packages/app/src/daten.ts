/** Macht aus den Dateien im Ordner das, was die Seiten zeigen. Alle Zahlen kommen aus dem Rechenkern. */
import {
  type Buchhaltung, type Buchung, type Euer, type Holdingabschluss, type Tauschergebnis, type OffeneZahlung, SteuernFehler, type Tag, type Verlauf, type Zeitraumstand,
  berechneAnteilstausch, berechneEuer, berechneHolding, fristSteuererklaerungen, leseBuchhaltung, leseHolding, monatsverlauf, offeneZahlungen, unterstuetzteJahre, voranmeldungsstaende,
} from "@steuern/rechenkern";
import { endungVon } from "./beleg.ts";
import { type Inhalt, Lesefehler, dateistand, durchsuche, liesText } from "@steuern/umgebung";

export interface Frage {
  text: string;
  /** Datei, in der sie steht */
  quelle: string;
}

export type Belegstand = "gefunden" | "nicht-gefunden" | "nur-text" | "fehlt" | "unbekannt";

export interface Belegfund {
  stand: Belegstand;
  /** Gefundene Dateien im Ordner. Mehrere, wenn die Buchung mehrere nennt oder der Name mehrfach vorkommt. */
  pfade: readonly string[];
}

interface Basis {
  pfad: string;
  geaendert: Date | null;
  /** Dateien im selben Ordner oder darunter, die wie ein Beleg aussehen und in keiner Buchung stehen */
  ungebucht: string[];
}

export interface Betrieb extends Basis {
  art: "betrieb";
  jahr: number;
  firma: string;
  buchhaltung: Buchhaltung;
  nachId: ReadonlyMap<string, Buchung>;
  hinweise: string[];
  /** Steht auch in den Hinweisen, gehört aber auf jede Übersicht */
  klaeren: string[];
  voranmeldungen: Zeitraumstand[];
  /** Zeitraum ohne gebuchte Zahlung, für den sie in einer anderen Datei derselben Firma steht */
  zahlungAnderswo: Map<string, string>;
  euer: Euer | null;
  euerFehler: readonly string[];
  verlauf: Verlauf | null;
  /** null, wenn die Frist für dieses Jahr noch nicht hinterlegt ist */
  fristErklaerungen: Tag | null;
  offeneZahlungen: OffeneZahlung[];
  belege: ReadonlyMap<string, Belegfund>;
  fragen: Frage[];
}

export interface Holding extends Basis {
  art: "holding";
  jahr: number;
  firma: string;
  abschluss: Holdingabschluss;
  fragen: Frage[];
}

/** Eingebrachte GmbH-Anteile mit Sperrfrist. Das Jahr ist das der Einbringung, die Fristen laufen weiter. */
export interface Tausch extends Basis {
  art: "anteilstausch";
  jahr: number;
  firma: string;
  ergebnis: Tauschergebnis;
  fragen: Frage[];
}

export interface Kaputt extends Basis {
  art: "kaputt";
  /** Die Datei ist vielleicht in Ordnung, aber für dieses Jahr gibt es noch keine Regeln */
  jahrFehlt: number | null;
  fehler: readonly string[];
  /** Zeilen, in denen die genannten Buchungen stehen, je Meldung. null, wenn es keine eindeutige gibt */
  zeilen: readonly (number | null)[];
  /** Holdingdatei, in der nur die Werte zum 31.12. fehlen: Ein Zwischenstand geht trotzdem. */
  laufend: { jahr: number; firma: string } | null;
  /** Kann die Buchungsdatei einer GmbH oder UG sein. `jahr` null: nicht zu erkennen */
  vielleichtBuchungen: { jahr: number | null } | null;
}

/** Ergänzt die Buchungsdatei einer GmbH oder UG */
export interface Abschlussdatei {
  pfad: string;
  /** null: fehlt oder ist nicht zu erkennen */
  jahr: number | null;
}

export type Datei = Betrieb | Holding | Tausch | Kaputt;

export interface Bestand {
  heute: Tag;
  /** Voller Pfad des Ordners */
  wurzel: string;
  dateien: Datei[];
  abschlussdateien: Abschlussdatei[];
  /** JSON-Dateien, die ein anderes Format haben */
  andere: string[];
  /** Davon die, die sich gar nicht lesen lassen. Was darin steht, weiß die App nicht. */
  unlesbar: string[];
  /** Offene Fragen, die zu keiner lesbaren Datei gehören */
  fragenOhneDatei: Frage[];
  /** Vielleicht vergessene Belege, die neben den Ordnern der Dateien liegen */
  ungebucht: string[];
  inhalt: Inhalt;
  /** Sucht einen genannten Beleg, zuerst im Ordner `nahe` */
  sucheBeleg: (beleg: string | null, nahe: string) => Belegfund;
}

const FRAGENDATEI = /^offene-punkte(?:-(\d{4}))?\.md$/;
const UNSER_NAME = /^(buchungen|holding|anteilstausch)/i;
export const ordnerVon = (pfad: string): string => pfad.slice(0, pfad.lastIndexOf("/") + 1);
const nameVon = (pfad: string): string => pfad.slice(pfad.lastIndexOf("/") + 1);

/** Jeder Listenpunkt ist eine Frage, `[x]` heißt erledigt. Anderer Text geht nicht verloren, nur Überschriften fallen weg. */
export function leseFragen(text: string): string[] {
  const fragen: { text: string; erledigt: boolean }[] = [];
  let anschluss = false;
  for (const zeile of text.split(/\r?\n/)) {
    const inhalt = zeile.trim();
    if (inhalt === "" || /^#{1,6}\s/.test(inhalt)) {
      anschluss = false;
      continue;
    }
    const punkt = /^(?:[-*+]|\d+[.)])\s+(?:\[([ xX])\]\s*)?(.*)$/.exec(inhalt);
    const letzte = fragen.at(-1);
    if (punkt) fragen.push({ text: punkt[2] ?? "", erledigt: (punkt[1] ?? " ") !== " " });
    else if (anschluss && letzte) letzte.text += ` ${inhalt}`;
    else fragen.push({ text: inhalt, erledigt: false });
    anschluss = true;
  }
  return fragen.filter((f) => !f.erledigt && f.text !== "").map((f) => f.text);
}

type Gerechnet = Omit<Betrieb, "belege" | "zahlungAnderswo" | "fragen" | "ungebucht"> | Omit<Holding, "fragen" | "ungebucht"> | Omit<Tausch, "fragen" | "ungebucht"> | Omit<Kaputt, "ungebucht"> | (Abschlussdatei & { art: "abschlussdatei" }) | { art: "unlesbar" };

interface Geladen {
  datei: Gerechnet;
  /** Belege, die in der Datei stehen, auch wenn sie sich nicht auswerten lässt */
  genannt: readonly string[];
}

/** „Buchung „a01“: …“ steht in der Zeile mit "id": "a01". Kommt die Kennung mehrfach vor, ist die Zeile nicht eindeutig. */
function zeilenZu(text: string, meldungen: readonly string[]): (number | null)[] {
  const ids = meldungen.map((m) => /^Buchung „([^“]+)“/.exec(m)?.[1]);
  const zeilen = new Map<string, number | null>();
  if (ids.some((id) => id !== undefined)) {
    text.split("\n").forEach((zeile, i) => {
      for (const [, wert = '""'] of zeile.matchAll(/"id"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) zeilen.set(wert, zeilen.has(wert) ? null : i + 1);
    });
  }
  return ids.map((id) => (id === undefined ? null : (zeilen.get(id) ?? null)));
}

const genannteBelege = (text: string): string[] => [...text.matchAll(/"beleg"\s*:\s*("(?:[^"\\\n]|\\.)*")/g)].flatMap(([, wert = '""']) => {
  try {
    return [JSON.parse(wert) as string];
  } catch {
    return [];
  }
});

function lade(wurzel: string, pfad: string, heute: Tag): Geladen | null {
  let geaendert: Date | null = null;
  let text = "";
  const kaputt = (fehler: readonly string[], jahrFehlt: number | null = null): Geladen =>
    ({ genannt: genannteBelege(text), datei: { art: "kaputt", pfad, geaendert, jahrFehlt, fehler, zeilen: zeilenZu(text, fehler), laufend: null, vielleichtBuchungen: vielleichtBuchungen(text) } });
  try {
    const gelesen = liesText(wurzel, pfad);
    geaendert = gelesen.geaendert;
    text = gelesen.text;
    const { format, jahr } = kopfVon(gelesen.text);
    if (format === null && !UNSER_NAME.test(nameVon(pfad))) return null;
    if (format?.startsWith("steuern-anteilstausch/")) {
      const ergebnis = berechneAnteilstausch(gelesen.text, heute);
      return { genannt: genannteBelege(text), datei: { art: "anteilstausch", pfad, geaendert, jahr: Number(ergebnis.uebergang.slice(0, 4)), firma: ergebnis.gesellschaft, ergebnis } };
    }
    // Ergänzen nur die Buchungsdatei oder gehören zu einem Befehl, der in der App keine Seite hat.
    if (format !== null && /^steuern-(vermietung|krypto|aktienvergleich|altersvorsorgedepot|einkommensteuer|bescheid|anlage-n|anlage-kap|schenkung|gewerbesteuer|auskunft|offenlegung|verspaetet)\//.test(format)) return null;
    if (format?.startsWith("steuern-abschluss/")) return { genannt: genannteBelege(text), datei: { art: "abschlussdatei", pfad, jahr } };
    const jahre = unterstuetzteJahre(format?.startsWith("steuern-holding/") ? "jahresabschluss" : "umsatzsteuer");
    if (jahr !== null && !jahre.includes(jahr)) {
      return kaputt([`Für ${jahr} gibt es hier noch keine Steuerregeln. Vorhanden: ${jahre.join(", ")}.`], jahr);
    }
    if (format?.startsWith("steuern-holding/")) {
      const voll = versuche(() => berechneHolding(leseHolding(gelesen.text)));
      if (!voll.wert) {
        const { datei, genannt } = kaputt(voll.fehler);
        const teil = versuche(() => leseHolding(gelesen.text, { laufend: true })).wert;
        return { genannt, datei: { ...datei, laufend: teil && { jahr: teil.jahr, firma: teil.gesellschaft.name } } as Gerechnet };
      }
      const abschluss = voll.wert;
      return { genannt: genannteBelege(text), datei: { art: "holding", pfad, geaendert, jahr: abschluss.jahr, firma: abschluss.firma, abschluss } };
    }
    const { buchhaltung, hinweise, klaeren } = leseBuchhaltung(gelesen.text);
    const euer = versuche(() => berechneEuer(buchhaltung));
    // Die Voranmeldung gibt es für ein neues Jahr früher als EÜR und Erklärungen.
    const mitFristen = unterstuetzteJahre("fristen").includes(buchhaltung.jahr);
    return {
      genannt: buchhaltung.buchungen.flatMap((b) => b.beleg ?? []),
      datei: {
        art: "betrieb", pfad, geaendert, jahr: buchhaltung.jahr, firma: buchhaltung.firma.name, buchhaltung, hinweise, klaeren,
        nachId: new Map(buchhaltung.buchungen.map((b) => [b.id, b])),
        voranmeldungen: voranmeldungsstaende(buchhaltung, heute),
        euer: euer.wert, euerFehler: euer.fehler,
        verlauf: euer.wert && monatsverlauf(buchhaltung, euer.wert),
        fristErklaerungen: mitFristen ? fristSteuererklaerungen(buchhaltung.jahr) : null,
        offeneZahlungen: offeneZahlungen(buchhaltung),
      },
    };
  } catch (fehler) {
    if (fehler instanceof SteuernFehler) return kaputt(fehler.meldungen);
    if (fehler instanceof Lesefehler) return UNSER_NAME.test(nameVon(pfad)) ? kaputt([fehler.message]) : { genannt: [], datei: { art: "unlesbar" } };
    return kaputt(["Beim Rechnen ist ein unerwarteter Fehler aufgetreten. Es gibt kein Ergebnis."]);
  }
}

/** Gerechnetes je Ordner, damit nicht jede Seite alles neu rechnet. Gilt nur, solange Datei und Tag gleich bleiben. */
const speicher = new Map<string, Map<string, { stand: string; geladen: Geladen | null }>>();

function ladeAlle(wurzel: string, pfade: readonly string[], heute: Tag): Map<string, Geladen | null> {
  const bisher = speicher.get(wurzel);
  const neu = new Map(pfade.flatMap((pfad) => {
    // Der Stand wird vor dem Lesen bestimmt: Ändert sich die Datei dazwischen, liest die nächste Seite neu.
    const s = dateistand(wurzel, pfad);
    const stand = `${heute} ${s}`;
    const alt = bisher?.get(pfad);
    return [[pfad, s !== null && alt?.stand === stand ? alt : { stand, geladen: lade(wurzel, pfad, heute) }] as const];
  }));
  speicher.set(wurzel, neu);
  return new Map([...neu].map(([pfad, { geladen }]) => [pfad, geladen]));
}

/** format null: nicht unsere Datei. Ist das JSON ungültig, entscheidet, ob unser Format darin steht. Den Fehler meldet dann der Rechenkern. */
function kopfVon(text: string): { format: string | null; jahr: number | null } {
  try {
    const daten: unknown = JSON.parse(text);
    if (typeof daten !== "object" || daten === null) return { format: null, jahr: null };
    const { format, jahr } = daten as Record<string, unknown>;
    if (typeof format !== "string" || !format.startsWith("steuern-")) return { format: null, jahr: null };
    return { format, jahr: Number.isInteger(jahr) ? (jahr as number) : null };
  } catch {
    if (/"steuern-abschluss\//.test(text)) return { format: "steuern-abschluss/?", jahr: null };
    return { format: /"steuern-(buchungen|holding|anteilstausch)\//.test(text) ? "steuern-?" : null, jahr: null };
  }
}

/** Im Zweifel ja: Nur wenn die Datei klar etwas anderes ist, zählt sie nicht. */
function vielleichtBuchungen(text: string): Kaputt["vielleichtBuchungen"] {
  if (/"steuern-(holding|anteilstausch)\//.test(text)) return null;
  try {
    const { jahr, firma } = (JSON.parse(text) ?? {}) as { jahr?: unknown; firma?: { rechtsform?: unknown } | null };
    const rechtsform = firma?.rechtsform;
    if (rechtsform === "einzelunternehmen" || rechtsform === "freiberufler") return null;
    return { jahr: Number.isInteger(jahr) ? (jahr as number) : null };
  } catch {
    return { jahr: null };
  }
}

function versuche<T>(rechne: () => T): { wert: T | null; fehler: readonly string[] } {
  try {
    return { wert: rechne(), fehler: [] };
  } catch (fehler) {
    if (fehler instanceof SteuernFehler) return { wert: null, fehler: fehler.meldungen };
    throw fehler;
  }
}

/** Belege haben Namen wie diese. Kontoauszüge und Tabellen gehören nicht zu einer einzelnen Buchung. */
const BELEGARTIG = new Set(["pdf", "png", "jpg", "jpeg", "gif", "webp", "heic", "heif", "tif", "tiff", "txt", "xml", "html", "htm", "eml", "msg", "doc", "docx"]);
const KEIN_BELEG = /konto-?ausz|kontoumsa|umsätze|elster|(ü|ue)bertragungsprotokoll/i;

/** macOS speichert Umlaute anders als andere Systeme, und oft zählt Groß und Klein nicht. Deshalb eine gemeinsame Schreibweise. */
const einheitlich = (name: string): string => name.normalize("NFC").replaceAll("\\", "/").toLowerCase();

/** Vergleicht nur Namen. Der Beleg selbst wird nicht geöffnet. */
function belegsuche(wurzel: string, inhalt: Inhalt): (beleg: string | null, nahe: string) => Belegfund {
  const stamm = `${einheitlich(wurzel)}/`;
  // „a/b/c.pdf“ ist auch als „b/c.pdf“ und „c.pdf“ zu finden.
  const bekannt = new Map<string, string[]>();
  for (const pfad of inhalt.dateien) {
    for (let rest = einheitlich(pfad); ; rest = rest.slice(rest.indexOf("/") + 1)) {
      const liste = bekannt.get(rest);
      if (liste) liste.push(pfad);
      else bekannt.set(rest, [pfad]);
      if (!rest.includes("/")) break;
    }
  }
  const finde = (name: string, nahe: string): string[] => {
    const voll = einheitlich(name.trim());
    const alle = bekannt.get(voll.startsWith(stamm) ? voll.slice(stamm.length) : voll.replace(/^\.\//, "")) ?? [];
    const naheliegend = alle.filter((p) => p.startsWith(nahe));
    return naheliegend.length > 0 ? naheliegend : alle;
  };
  // Eine Endung enthält einen Buchstaben, „24.08.2026“ ist keine.
  const dateiname = (name: string): boolean => /\.(?=\d*[a-z])[a-z0-9]{2,5}$/i.test(name.trim());
  return (beleg, nahe) => {
    if (beleg === null) return { stand: "fehlt", pfade: [] };
    const ganz = finde(beleg, nahe);
    if (ganz.length > 0) return { stand: "gefunden", pfade: ganz };
    const teile = beleg.split(/[,;]/).map((t) => finde(t, nahe));
    const pfade = [...new Set(teile.flat())];
    if (teile.length > 1 && teile.every((t) => t.length > 0)) return { stand: "gefunden", pfade };
    if (!dateiname(beleg)) return { stand: "nur-text", pfade };
    return { stand: inhalt.vollstaendig && inhalt.gesperrt.length === 0 ? "nicht-gefunden" : "unbekannt", pfade };
  };
}

export function ladeBestand(wurzel: string, heute: Tag): Bestand {
  const inhalt = durchsuche(wurzel);
  const suche = belegsuche(wurzel, inhalt);
  const dateien: Datei[] = [];
  const andere: string[] = [];
  const unlesbar: string[] = [];
  const abschlussdateien: Abschlussdatei[] = [];
  const benutzt = new Set<string>();
  for (const [pfad, geladen] of ladeAlle(wurzel, inhalt.dateien.filter((d) => d.toLowerCase().endsWith(".json")), heute)) {
    if (!geladen) {
      andere.push(pfad);
      continue;
    }
    const { datei, genannt } = geladen;
    if (datei.art === "unlesbar") {
      andere.push(pfad);
      unlesbar.push(pfad);
      continue;
    }
    const nahe = ordnerVon(pfad);
    for (const name of genannt) for (const p of suche(name, nahe).pfade) benutzt.add(p);
    if (datei.art === "abschlussdatei") abschlussdateien.push({ pfad, jahr: datei.jahr });
    else if (datei.art === "kaputt") dateien.push({ ...datei, ungebucht: [] });
    else if (datei.art === "holding" || datei.art === "anteilstausch") dateien.push({ ...datei, ungebucht: [], fragen: [] });
    else {
      const belege = new Map(datei.buchhaltung.buchungen.flatMap((b) => (b.beleg !== null || b.art === "einnahme" || b.art === "ausgabe" || b.art === "anlage" ? [[b.id, suche(b.beleg, nahe)]] : [])));
      dateien.push({ ...datei, ungebucht: [], belege, zahlungAnderswo: new Map(), fragen: [] });
    }
  }
  const jahr = (d: Datei): number => (d.art === "kaputt" ? 9999 : d.jahr);
  dateien.sort((a, b) => jahr(b) - jahr(a) || (a.pfad < b.pfad ? -1 : 1));

  const nachOrdner = new Map<string, Datei[]>();
  for (const d of dateien) nachOrdner.set(ordnerVon(d.pfad), [...(nachOrdner.get(ordnerVon(d.pfad)) ?? []), d]);
  const ungebucht: string[] = [];
  for (const pfad of inhalt.dateien) {
    const name = nameVon(pfad);
    if (benutzt.has(pfad) || !BELEGARTIG.has(endungVon(name)) || KEIN_BELEG.test(name.normalize("NFC"))) continue;
    // Zuständig ist die nächste Datei auf dem Weg nach oben.
    for (let ordner = ordnerVon(pfad); ; ordner = ordnerVon(ordner.slice(0, -1))) {
      const hier = nachOrdner.get(ordner);
      for (const d of hier ?? []) d.ungebucht.push(pfad);
      if (hier) break;
      if (ordner === "") {
        // Gibt es nur eine Datei, gehört es zu ihr. Bei mehreren lässt sich das nicht sagen.
        (dateien.length === 1 ? dateien[0]?.ungebucht : ungebucht)?.push(pfad);
        break;
      }
    }
  }

  // Rund um den Jahreswechsel steht die Zahlung leicht nur in der Datei des neuen Jahres.
  const betriebe = dateien.filter((d) => d.art === "betrieb");
  for (const d of betriebe) {
    for (const { gebuchtCent, zeitraum } of d.voranmeldungen) {
      const andere = gebuchtCent !== null ? undefined : betriebe.find((x) => x !== d && x.firma === d.firma && x.jahr !== d.jahr
        && x.buchhaltung.buchungen.some((b) => b.art === "umsatzsteuer" && b.fuer === zeitraum.schluessel));
      if (andere) d.zahlungAnderswo.set(zeitraum.schluessel, andere.pfad);
    }
  }

  const fragenOhneDatei: Frage[] = [];
  for (const pfad of inhalt.dateien) {
    const name = FRAGENDATEI.exec(nameVon(pfad));
    if (!name) continue;
    let fragen: Frage[];
    try {
      fragen = leseFragen(liesText(wurzel, pfad).text).map((text) => ({ text, quelle: pfad }));
    } catch (fehler) {
      fragen = [{ text: fehler instanceof Lesefehler ? fehler.message : "Die Datei lässt sich nicht lesen.", quelle: pfad }];
    }
    const passend = dateien.filter((d) => d.art !== "kaputt" && ordnerVon(d.pfad) === ordnerVon(pfad) && (!name[1] || Number(name[1]) === d.jahr));
    for (const d of passend) if (d.art !== "kaputt") d.fragen.push(...fragen);
    if (passend.length === 0) fragenOhneDatei.push(...fragen);
  }
  return { heute, wurzel, dateien, abschlussdateien, andere, unlesbar, fragenOhneDatei, ungebucht, inhalt, sucheBeleg: suche };
}
