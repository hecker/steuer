import { type Firmenanteilergebnis, type Nachsteuer, type SchenkungEintrag, type Schenkungsergebnis, type Ueberwachung, SteuernFehler, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const zahl = (n: number): string => String(n).replace(".", ",");

function fristenText(u: Ueberwachung): string[] {
  const { lohnsumme, ausschuettung } = u;
  return [
    "", `Danach ${u.jahre} Jahre aufpassen, bis ${tagAlsText(u.ende)}. Prüf jedes Jahr nach dem Jahresabschluss:`,
    "- Anteil behalten, Stammkapital nicht zurückzahlen, keine wichtigen Teile des Betriebs verkaufen",
    `- Ausschüttungen: höchstens ${alsText(ausschuettung.freiCent)} mehr als Gewinne und Einlagen, gezählt bis ${tagAlsText(ausschuettung.bis)}${ausschuettung.zuVielCent === null ? "" : `. Bisher darüber: ${alsText(ausschuettung.zuVielCent)}`}`,
    ...(ausschuettung.offenCent > 0 ? [`  Offen: Ob der nicht begünstigte Teil von ${alsText(ausschuettung.offenCent)} zusätzlich ausgeschüttet werden darf. Sicher ist nur die Grenze oben`] : []),
    lohnsumme
      ? `- Löhne: zusammen mindestens ${alsText(lohnsumme.mindestensCent)} (${lohnsumme.prozent} % der Ausgangslohnsumme)${lohnsumme.bisherCent === null || lohnsumme.fehltCent === null ? "" : `. Bisher ${alsText(lohnsumme.bisherCent)}, es fehlen ${alsText(lohnsumme.fehltCent)}`}. Wird das verfehlt: Anzeige bis ${tagAlsText(lohnsumme.anzeigeBis)}`
      : "- Löhne: keine Mindestsumme nach deinen Angaben",
    "", ...tabelle(["Verkauf des ganzen Anteils", "Vom Abschlag bleiben"], u.zeitraeume.map((z) => [`${tagAlsText(z.von)} bis ${tagAlsText(z.bis)}`, `${z.bleibt} von ${u.jahre} Teilen`]), [1]),
    "Der Abzugsbetrag fällt bei einem Verkauf des ganzen Anteils immer weg. Trag einen Verkauf oder eine Auflösung unter „verstoss“ ein, dann rechnet das Programm die Nachsteuer.",
  ];
}

function firmenanteilText(f: Firmenanteilergebnis): string[] {
  return [
    "", `Anteil an ${f.gesellschaft}: Wert ${alsText(f.wertCent)}, davon steuerfrei ${alsText(f.steuerfreiCent)}`,
    f.beguenstigt ? `Begünstigt mit ${f.abschlag} % Abschlag auf ${alsText(f.beguenstigtCent)}` : `Nicht begünstigt: ${f.grund}`,
    ...(f.quoten ? [`Verwaltungsvermögen: ${zahl(f.quoten.test90)} % für die Grenze von 90 %, ${zahl(f.quoten.test20)} % für die Grenze von 20 %`] : []),
  ];
}

function nachsteuerText(n: Nachsteuer): string[] {
  const betrag = n.mindestensCent === null ? alsText(n.nachsteuerCent) : `zwischen ${alsText(n.mindestensCent)} und ${alsText(n.nachsteuerCent)}. Das Finanzamt könnte so oder so rechnen`;
  return [
    "", `Voraussichtliche Nachsteuer: ${betrag}`,
    ...n.gruende.map((g) => `- ${g}`),
    ...liste("Schriftlich beim Finanzamt anzeigen:", n.anzeigen.map((a) => `bis ${tagAlsText(a.bis)}: ${a.was}`)),
    ...liste("Warum zwei Beträge? Das ist rechtlich offen. Unten steht die höhere Nachsteuer:", n.offeneRechtsfragen),
    ...n.rechnung.flatMap((r) => ["", ...tabelle([r.titel, ""], r.schritte.map((z) => [z.text, alsText(z.betragCent)]), [1])]),
    ...liste("Zur Nachsteuer:", n.hinweise),
  ];
}

export function schenkungText(s: Schenkungsergebnis): string {
  const schenkung = s.art === "schenkung";
  // Nach einem Verstoß gibt es eine zweite Anzeige, darum steht hier, welche gemeint ist
  const anzeige = `Anzeige der ${schenkung ? "Schenkung" : "Erbschaft"} beim Finanzamt`;
  return [
    `${schenkung ? "Schenkung" : "Erbschaft"} von ${s.von} an ${s.an}, ${tagAlsText(s.am)}`,
    "",
    `Voraussichtliche Steuer${s.nachsteuer ? " vor dem Verstoß" : ""}: ${alsText(s.steuerCent)}`,
    `Steuerklasse ${"I".repeat(s.steuerklasse)}, persönlicher Freibetrag ${alsText(s.freibetragCent)} (${s.verhaeltnis})`,
    ...(s.firmenanteil ? firmenanteilText(s.firmenanteil) : []),
    ...(s.nachsteuer ? nachsteuerText(s.nachsteuer) : []),
    "", s.anzeige.noetig && s.anzeige.frist ? `${anzeige}${s.anzeige.beschenkter ? " durch den Schenker" : ""}: bis ${tagAlsText(s.anzeige.frist)} (${s.anzeige.fristText})` : `${anzeige}: nach deinen Angaben nicht nötig`,
    ...(s.anzeige.beschenkter ? [`Anzeige durch den Beschenkten: bis ${tagAlsText(s.anzeige.beschenkter.frist)} (${s.anzeige.beschenkter.fristText})`] : []),
    s.anzeige.grund,
    ...(s.brief ? ["Vorlage für den Brief: derselbe Befehl mit --schreiben"] : []),
    ...s.rechnung.flatMap((r) => ["", ...tabelle([r.titel, ""], r.schritte.map((z) => [z.text, alsText(z.betragCent)]), [1])]),
    ...(s.firmenanteil?.ueberwachung && !s.nachsteuer?.ganzWeg ? fristenText(s.firmenanteil.ueberwachung) : []),
    ...ausfuellhilfeText(s),
    ...liste("Diese Tage merken:", s.termine.map((t) => `${tagAlsText(t.am)}: ${t.was}`)),
    ...(schenkung ? [
      "", `Freibetrag für weitere Schenkungen von ${s.von}: noch ${alsText(s.freibetragRestCent)}`,
      ...s.zaehltNichtMehr.map((z) => `- ${alsText(z.wertCent)} vom ${tagAlsText(z.am)} zählen ab ${tagAlsText(z.ab)} nicht mehr mit`),
    ] : []),
    ...liste("Hinweise:", s.hinweise),
    ...liste("Quellen:", s.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(s.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}

function ausfuellhilfeText({ ausfuellhilfe: a }: Schenkungsergebnis): string[] {
  if (!a) return [];
  const inhalt = (e: SchenkungEintrag): string => [...(e.wertCent === null ? [] : [alsText(e.wertCent)]), ...(e.angabe ? [e.angabe] : []), ...(e.eintrag ? [e.eintrag] : [])].join(". ");
  return [
    "", "Zeilen in der amtlichen Steuererklärung, falls das Finanzamt sie verlangt:", "",
    ...tabelle(["Vordruck", "Zeile", "Was", "Eintragen"], a.eintraege.map((e) => [e.vordruck, e.zeile === null ? "offen" : String(e.zeile), e.was, inhalt(e)]), [1]),
    ...liste("Diese Anlagen gehören dazu:", a.anlagen),
    ...liste("Zum Ausfüllen:", a.hinweise),
  ];
}

export function anzeigeText(s: Schenkungsergebnis): string {
  if (!s.brief || !s.anzeige.frist) throw new SteuernFehler(`Für diesen Fall gibt es keine Vorlage. ${s.anzeige.grund}`);
  const strich = "-".repeat(60);
  return [
    "Vorlage, nur verwenden, wenn jeder Satz stimmt. Die eckigen Klammern füllst du selbst aus.",
    `Ankommen muss der Brief spätestens am ${tagAlsText(s.anzeige.frist)}.${s.anzeige.beschenkter ? " Das ist die Frist des Schenkers. Der Beschenkte hätte allein länger Zeit." : ""}`,
    "Zuständig ist ein Finanzamt für Erbschaft- und Schenkungsteuer, oft nicht dein eigenes. Frag dort nach oder such es auf der Seite deiner Landesfinanzverwaltung.",
    "", strich, s.brief, strich, ...SCHLUSS, "",
  ].join("\n");
}
