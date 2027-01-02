/** Ordnet jedes Thema einer von drei Stufen zu. Grundlage sind nur die Antworten und `umfang`. */
import type { Tag } from "../gemeinsam/datum.ts";
import { jahresabgabefrist } from "../gemeinsam/erklaerungsfrist.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Quelle, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import type { Umfang } from "../umfang.ts";
import { type Beleg, EIGNUNG_NICHT_UNTERSTUETZT, type Eignungsdatei, type Eignungsthema, type Rechenauftrag } from "./format.ts";
import { fragenZu, themen } from "./fragebogen.ts";
import { BAUT_AUF, type Fristpunkt, JAHRESFRIST, JAHR_EGAL, JAHR_GEMEINT, STOERT_NICHT, vorsichtBei } from "./fragen.ts";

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
  /** Dateien, mit denen gerechnet wurde, wie in der Eignungsdatei angegeben */
  dateien: string[];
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

const abgabetag = (jahr: number, mitBeratung: boolean, heute: Tag): Abgabetag => {
  const { bis, verschobenWegen } = jahresabgabefrist(jahr, mitBeratung);
  return { bis, verschobenWegen, vorbei: heute > bis };
};

/** § 149 Abs. 2 und 3 AO, mit § 108 Abs. 3 AO */
export function erklaerungsfrist(jahr: number, heute: Tag): Erklaerungsfrist {
  return { ohneBeratung: abgabetag(jahr, false, heute), mitBeratung: abgabetag(jahr, true, heute) };
}

function ohneFrist(thema: string, jahr: number, punkte: ReadonlySet<Fristpunkt>): string | null {
  if (!JAHRESFRIST.includes(thema)) return "Die längere Frist mit Steuerberatung gilt hier nicht.";
  if (!unterstuetzteJahre("fristen").includes(jahr)) return `Für ${jahr} kennt das Programm keine Fristen.`;
  if (punkte.has("finanzamtNenntTag")) return "Es gilt der Tag aus dem Schreiben des Finanzamts.";
  if (punkte.has("landUndForst")) return "Bei Land- und Forstwirtschaft können andere Tage gelten. Frag das Finanzamt.";
  if (punkte.has("taetigkeitBeendet") && thema === "ust-jahr") return "Der Betrieb endete in diesem Jahr. Eine längere Frist mit Steuerberatung gibt es dann nicht (§ 149 Abs. 5 AO). Endete er vor dem 31. Dezember, ist die Erklärung schon einen Monat nach dem Ende fällig (§ 18 Abs. 3 Satz 2 UStG).";
  return null;
}

/** `davon`: Wie viele Gründe nur am Jahr oder am Ende des Betriebs liegen */
interface Stand { eingabe: Eignungsthema; umfang: Umfang; gruende: string[]; unklar: string[]; davon: { jahr: number; ende: number } }
const titelVon = (s: Stand): string => `${s.umfang.titel}${s.eingabe.name === null ? "" : ` (${s.eingabe.name})`}`;

/**
 * `rechne` startet den Befehl zu einem Thema. Der Rechenkern liest selbst keine Dateien.
 * Gerechnet wird nur, wenn nach den Antworten nichts dagegen spricht.
 */
export function pruefeEignung(datei: Eignungsdatei, heute: Tag, rechne: (thema: string, jahr: number, auftrag: Rechenauftrag) => Rechenergebnis): Eignung {
  const alle = themen();
  const { jahr } = datei;
  const fragen = fragenZu(datei.themen.map((t) => t.thema));
  const punkte = fragen.flatMap((f) => f.punkte.map((p) => ({ ...p, zu: datei.antworten.get(f.id)?.trifftZu.includes(p.buchstabe), unsicher: datei.antworten.get(f.id)?.unsicher.includes(p.buchstabe) })));
  // Bei „weiß nicht“ kann jeder Punkt dahinter zutreffen.
  const offen = fragen.filter((f) => datei.antworten.get(f.id)?.offen);
  // Auch bei Unsicherheit nennt das Programm keinen Tag, der zu spät sein könnte.
  const fristpunkte = new Set([...punkte.filter((p) => p.zu || p.unsicher), ...offen.flatMap((f) => f.punkte)].flatMap((p) => p.frist ?? []));
  const staende = datei.themen.map((eingabe): Stand => {
    const u = alle.find((x) => x.id === eingabe.thema) as Umfang;
    const meine = punkte.filter((p) => p.themen.includes(u.id));
    const falschesJahr = u.jahre.includes(jahr) || JAHR_EGAL.includes(u.id) ? [] : [`Das Jahr ${jahr} rechnet das Programm hier nicht, nur ${u.jahre.join(", ")}.${JAHR_GEMEINT[u.id] === undefined ? "" : ` ${JAHR_GEMEINT[u.id]}`}`];
    return {
      eingabe, umfang: u, davon: { jahr: falschesJahr.length, ende: meine.filter((p) => p.frist === "taetigkeitBeendet" && (p.zu || p.unsicher)).length },
      gruende: [...falschesJahr, ...meine.filter((p) => p.zu).map((p) => `Das kann das Programm nicht: ${p.text}`)],
      unklar: [...offen.filter((f) => f.punkte.some((p) => p.themen.includes(u.id))).map((f) => f.titel), ...meine.filter((p) => p.unsicher).map((p) => p.text)],
    };
  });
  const bautAuf = (s: Stand): readonly string[] => BAUT_AUF[s.umfang.id] ?? [];
  const grundlagen = (s: Stand): Stand[] => staende.filter((x) => bautAuf(s).includes(x.umfang.id));
  const gesperrt = (s: Stand): boolean => s.gruende.length + s.unklar.length > 0 || schlechte(s).length > 0;
  const schlechte = (s: Stand): Stand[] => grundlagen(s).filter((x) => {
    const egal = STOERT_NICHT[s.umfang.id];
    return egal !== undefined && x.davon[egal] > 0 && x.gruende.length + x.unklar.length === x.davon[egal] ? schlechte(x).length > 0 : gesperrt(x);
  });

  const rechenwege = new Map<Stand, string>();
  const ohneJahr: string[] = [];
  for (const s of staende) {
    const { thema, rechnung } = s.eingabe;
    if (rechnung === null || gesperrt(s)) continue;
    const ergebnis = rechne(thema, jahr, rechnung);
    if ("abbruch" in ergebnis) s.gruende.push(...ergebnis.abbruch.map((m) => `Das Programm hat beim Rechnen abgebrochen: ${m} Ist nur etwas falsch eingetragen, berichtige es und starte neu.`));
    else if (ergebnis.jahr !== null && ergebnis.jahr !== jahr) throw new SteuernFehler(`„${titelVon(s)}“: Die Datei „${rechnung.datei}“ gehört zu ${ergebnis.jahr}, unter „jahr“ steht ${jahr}.`);
    else {
      rechenwege.set(s, ergebnis.text);
      if (ergebnis.jahr === null && !JAHR_EGAL.includes(thema)) ohneJahr.push(titelVon(s));
      if (ergebnis.warnung) s.gruende.push(`Das Programm warnt: ${ergebnis.warnung}`);
    }
  }

  const ergebnisse = staende.map((s): Themenergebnis => {
    const { id } = s.umfang;
    const { fragen, belege, rechnung: r } = s.eingabe;
    const vorsicht = vorsichtBei(id, jahr);
    const schlecht = schlechte(s);
    const stufe: Stufe = gesperrt(s) ? "pruefen" : vorsicht.length > 0 ? "vorsicht" : "geht";
    const weil = ohneFrist(id, jahr, fristpunkte);
    return {
      thema: id, titel: titelVon(s), jahr, stufe,
      gruende: [...s.gruende, ...schlecht.map((x) => `Es braucht Zahlen aus „${titelVon(x)}“. Dort gilt: ${STUFEN.pruefen}.`), ...(stufe === "vorsicht" ? vorsicht : [])],
      unklar: s.unklar,
      auchKlaeren: bautAuf(s).filter((b) => !grundlagen(s).some((x) => x.umfang.id === b)).map((b) => alle.find((u) => u.id === b)?.titel ?? b),
      frist: weil === null ? erklaerungsfrist(jahr, heute) : null,
      ohneFristWeil: weil,
      dateien: r ? [r.datei, ...(r.angaben === null ? [] : [r.angaben]), ...r.anlagen, ...r.auszuege] : [],
      rechenweg: stufe === "pruefen" ? null : rechenwege.get(s) ?? null,
      fragen, belege,
    };
  });

  const nichtHier = datei.anderes;
  const fristen = ergebnisse.flatMap((e) => e.frist ?? []);
  const hinweise: string[] = ["Was das Programm zu einem Thema sonst nicht ausrechnet oder liefert, zeigt „pnpm steuern umfang“. Lies es, bevor du etwas abgibst."];
  if (ohneJahr.length > 0) hinweise.push(`Ob die Datei zu ${jahr} gehört, hat das Programm hier nicht verglichen: ${ohneJahr.join("; ")}. Sieh selbst nach.`);
  const mitKapital = ergebnisse.some((e) => e.thema === "anlage-kap");
  if (mitKapital) hinweise.push("Hat die Bank von Zinsen, Dividenden oder Kursgewinnen Steuer abgezogen, bei Mitgliedern einer Kirche auch Kirchensteuer, ist damit in der Regel alles bezahlt. Du musst sie dann nicht angeben (§ 43 Abs. 5, § 51a Abs. 3 EStG). Angeben musst du, wovon keine Steuer abgezogen wurde (§ 32d Abs. 3 EStG) oder trotz Kirchensteuerpflicht keine Kirchensteuer, z. B. bei einem Sperrvermerk (§ 51a Abs. 2d und 2e EStG). Für Erträge von Angehörigen oder der eigenen GmbH gelten andere Regeln (§ 32d Abs. 2 EStG).");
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
    quellen: ["ao149", "ao109", "stberg3", "stberg4", ...(mitKapital ? ["estg32d", "estg43", "estg51a"] : [])].flatMap((id) => quellen[id] ?? []),
    nichtUnterstuetzt: EIGNUNG_NICHT_UNTERSTUETZT,
  };
}
