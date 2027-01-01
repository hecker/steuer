/** Ordnet jedes Thema einer von drei Stufen zu. Grundlage sind nur die Antworten und `umfang`. */
import { type Tag, keinWerktag, monatsende, naechsterWerktag, tag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Quelle, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { OHNE_BEFEHL, type Umfang } from "../umfang.ts";
import { type Beleg, EIGNUNG_NICHT_UNTERSTUETZT, type Eignungsdatei, type Eignungsthema, type Rechenauftrag } from "./format.ts";
import { fragenZu, themen } from "./fragebogen.ts";

export const STUFEN = { geht: "Geht hier", vorsicht: "Geht mit Vorsicht", pruefen: "Lass es prüfen" } as const;
export type Stufe = keyof typeof STUFEN;

export interface Abgabetag {
  bis: Tag;
  /** Warum die Frist nicht am Monatsende endet, sonst null */
  verschobenWegen: string | null;
  vorbei: boolean;
}

export interface Erklaerungsfrist {
  ohneBeratung: Abgabetag;
  /** Nur mit Auftrag zur Erstellung der Erklärung, nicht bei einer bloßen Prüfung */
  mitBeratung: Abgabetag;
}

/** Was der Befehl geliefert hat: seine Ausgabe oder die Meldungen beim Abbruch */
export type Rechenergebnis = { text: string; jahr: number | null; warnung?: string | null } | { abbruch: readonly string[] };

export interface Themenergebnis {
  thema: string;
  titel: string;
  jahr: number;
  stufe: Stufe;
  gruende: string[];
  /** Punkte, bei denen der Mensch unsicher ist */
  unklar: string[];
  /** Themen, die Zahlen dafür liefern und hier fehlen */
  auchKlaeren: string[];
  frist: Erklaerungsfrist | null;
  ohneFristWeil: string | null;
  /** Ausgabe des Befehls. null, wenn nichts zu rechnen war oder das Ergebnis nicht stimmen würde */
  rechenweg: string | null;
  fragen: string[];
  belege: Beleg[];
}

export interface Eignung {
  art: "eignung";
  heute: Tag;
  themen: Themenergebnis[];
  /** Was das Programm gar nicht kann und der Mensch braucht */
  nichtHier: string[];
  hinweise: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

const abgabetag = (jahr: number, monate: number, heute: Tag): Abgabetag => {
  const ende = monatsende(tag(jahr, 12, 31), monate);
  const bis = naechsterWerktag(ende);
  return { bis, verschobenWegen: keinWerktag(ende), vorbei: heute > bis };
};

/** § 149 Abs. 2 und 3 AO, mit § 108 Abs. 3 AO */
export function erklaerungsfrist(jahr: number, heute: Tag): Erklaerungsfrist {
  const w = ladeWissen("fristen", jahr);
  return { ohneBeratung: abgabetag(jahr, w.wert("steuererklaerung"), heute), mitBeratung: abgabetag(jahr, w.wert("steuererklaerungMitBeratung"), heute) };
}

function ohneFrist(u: Umfang, jahr: number, { frist }: Eignungsdatei): string | null {
  if (!u.jahresfrist) return "Die längere Frist mit Steuerberatung gilt hier nicht.";
  if (!unterstuetzteJahre("fristen").includes(jahr)) return `Für ${jahr} kennt das Programm keine Fristen.`;
  if (frist.finanzamtNenntTag) return "Es gilt der Tag aus dem Schreiben des Finanzamts.";
  if (frist.landUndForst) return "Bei Land- und Forstwirtschaft können andere Tage gelten. Frag das Finanzamt.";
  if (frist.taetigkeitBeendet && u.id === "ust-jahr") return "Endete die Tätigkeit im Jahr, ist die Umsatzsteuererklärung früher fällig, und eine längere Frist mit Steuerberatung gibt es nicht (§ 18 Abs. 3 UStG, § 149 Abs. 5 AO).";
  return null;
}

interface Stand { eingabe: Eignungsthema; umfang: Umfang; gruende: string[]; unklar: string[] }
const titelVon = (s: Stand): string => `${s.umfang.titel}${s.eingabe.name === null ? "" : ` (${s.eingabe.name})`}`;

function pruefeThema(eingabe: Eignungsthema, umfang: Umfang): Stand {
  const fragen = fragenZu(umfang);
  const text = (nr: number): string => fragen[nr - 1]?.text ?? "";
  const gruende = umfang.jahre.includes(eingabe.jahr) ? [] : [`Das Jahr ${eingabe.jahr} rechnet das Programm hier nicht, nur ${umfang.jahre.join(", ")}.`];
  for (const nr of eingabe.antworten.trifftZu) gruende.push(`${fragen[nr - 1]?.folge === "abbruch" ? "Das Programm bricht hier ab" : "Das Ergebnis würde nicht stimmen"}: ${text(nr)}`);
  return { eingabe, umfang, gruende, unklar: eingabe.antworten.unsicher.map(text) };
}

/**
 * `rechne` startet den Befehl zu einem Thema. Der Rechenkern liest selbst keine Dateien.
 * Gerechnet wird nur, wenn nach den Antworten nichts dagegen spricht.
 */
export function pruefeEignung(datei: Eignungsdatei, heute: Tag, rechne: (thema: string, jahr: number, auftrag: Rechenauftrag) => Rechenergebnis): Eignung {
  const alle = themen();
  const staende = datei.themen.map((t) => pruefeThema(t, alle.find((u) => u.id === t.thema) as Umfang));
  const grundlagen = (s: Stand): Stand[] => staende.filter((x) => s.umfang.bautAuf.includes(x.umfang.id) && x.eingabe.jahr === s.eingabe.jahr);
  const gesperrt = (s: Stand): boolean => s.gruende.length + s.unklar.length > 0 || grundlagen(s).some(gesperrt);

  const rechenwege = new Map<Stand, string>();
  for (const s of staende) {
    const { thema, jahr, rechnung } = s.eingabe;
    if (rechnung === null || gesperrt(s)) continue;
    const ergebnis = rechne(thema, jahr, rechnung);
    if ("abbruch" in ergebnis) s.gruende.push(...ergebnis.abbruch.map((m) => `Das Programm hat beim Rechnen abgebrochen: ${m} Ist nur etwas falsch eingetragen, berichtige es und starte neu.`));
    else if (ergebnis.jahr !== null && ergebnis.jahr !== jahr) throw new SteuernFehler(`„${titelVon(s)}“: Die Datei „${rechnung.datei}“ gehört zu ${ergebnis.jahr}, unter „jahr“ steht ${jahr}.`);
    else {
      rechenwege.set(s, ergebnis.text);
      if (ergebnis.warnung) s.gruende.push(`Das Programm warnt: ${ergebnis.warnung}`);
    }
  }

  const ergebnisse = staende.map((s): Themenergebnis => {
    const { id, bautAuf, vorsicht } = s.umfang;
    const { jahr, fragen, belege } = s.eingabe;
    const schlecht = grundlagen(s).filter(gesperrt);
    const stufe: Stufe = gesperrt(s) ? "pruefen" : vorsicht.length > 0 ? "vorsicht" : "geht";
    const weil = ohneFrist(s.umfang, jahr, datei);
    return {
      thema: id, titel: titelVon(s), jahr, stufe,
      gruende: [...s.gruende, ...schlecht.map((x) => `Es braucht Zahlen aus „${titelVon(x)}“. Dort gilt: ${STUFEN.pruefen}.`), ...(stufe === "vorsicht" ? vorsicht : [])],
      unklar: s.unklar,
      auchKlaeren: bautAuf.filter((b) => !grundlagen(s).some((x) => x.umfang.id === b)).map((b) => alle.find((u) => u.id === b)?.titel ?? b),
      frist: weil === null ? erklaerungsfrist(jahr, heute) : null,
      ohneFristWeil: weil,
      rechenweg: stufe === "pruefen" ? null : rechenwege.get(s) ?? null,
      fragen, belege,
    };
  });

  const ohne = datei.ohneBefehl;
  const nichtHier = [...ohne.trifftZu.map((n) => OHNE_BEFEHL[n - 1] ?? ""), ...ohne.unsicher.map((n) => `Unsicher, ob das zutrifft: ${OHNE_BEFEHL[n - 1] ?? ""}`), ...datei.anderes];
  const fristen = ergebnisse.flatMap((e) => e.frist ?? []);
  const hinweise: string[] = [];
  if (fristen.length > 0) {
    hinweise.push(
      "Die Tage gelten, wenn du eine Erklärung abgeben musst. Für freiwillige Erklärungen von Angestellten gelten sie nicht (§ 149 Abs. 3 Nr. 1 AO, § 46 Abs. 2 Nr. 8 EStG).",
      "Die längere Frist gibt es nur, wenn jemand mit Befugnis beauftragt ist, die Erklärung zu erstellen, z. B. Steuerberatung, Rechtsanwalt oder Lohnsteuerhilfeverein (§ 149 Abs. 3 AO). Dass eine bloße Prüfung reicht, ist nicht belegt. Rechne dann mit der kürzeren Frist.",
      "Das Finanzamt kann auch mit Steuerberatung einen früheren Tag verlangen, z. B. nach einer verspäteten Erklärung oder einer hohen Nachzahlung im Vorjahr (§ 149 Abs. 4 AO). Dann gilt der Tag aus dem Schreiben.",
      "Wird es ohne Steuerberatung knapp, kannst du beim Finanzamt eine längere Frist beantragen (§ 109 Abs. 1 AO). Ob es zustimmt, entscheidet das Finanzamt.",
    );
    if (fristen.some((f) => f.ohneBeratung.vorbei && !f.mitBeratung.vorbei)) hinweise.push("Eine Frist ohne Steuerberatung ist schon vorbei. Ob ein Auftrag jetzt noch hilft, ist nicht belegt. Klär das sofort mit der Steuerberatung oder dem Finanzamt und warte nicht mit der Abgabe.");
  }
  if (nichtHier.length + ergebnisse.filter((e) => e.stufe === "pruefen").length > 0) {
    hinweise.push("Lohnsteuerhilfevereine helfen nur Mitgliedern und nur bei der Einkommensteuer, z. B. Angestellten und Rentnern. Bei Gewerbe, selbständiger Arbeit, Land- und Forstwirtschaft oder umsatzsteuerpflichtigen Umsätzen dürfen sie in der Regel nicht helfen (§ 4 StBerG).");
  }
  // §§ 149, 109 AO, §§ 3, 4 StBerG sind in allen Jahren dieselben.
  const { quellen } = ladeWissen("fristen", Math.max(...unterstuetzteJahre("fristen"))).datei;
  return {
    art: "eignung", heute, themen: ergebnisse, nichtHier, hinweise,
    quellen: ["ao149", "ao109", "stberg3", "stberg4"].flatMap((id) => quellen[id] ?? []),
    nichtUnterstuetzt: EIGNUNG_NICHT_UNTERSTUETZT,
  };
}
