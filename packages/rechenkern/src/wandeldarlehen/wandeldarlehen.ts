import { geber, insolvenzhinweis, prozentEingabe, verlustParagraf20 } from "../darlehenskrise/darlehenskrise.ts";
import type { Darlehenskrise, Krisengeldgeber } from "../darlehenskrise/format.ts";
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsEingabe, alsText } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT } from "../holding/format.ts";
import { WANDELDARLEHEN_NICHT_UNTERSTUETZT, type Wandeldatei, type Wandelereignis, type Wandelform } from "./format.ts";
import { leseWandeldatei } from "./lesen.ts";

/**
 * zinsen: Ertrag aus Zinsen. gewinn: voll zu versteuern. gewinn-frei: 95 % bleiben frei (§ 8b KStG). verlust: zählt bei § 20 EStG oder mindert die Steuer der Holding.
 * verlust-paragraf17: Darlehensverlust bei § 17 EStG. nicht-abziehbar: mindert die Steuer nicht. offen: wie der Betrag zählt, ist nicht belegt. anschaffungskosten: der neuen Anteile
 */
export type Wandelteil = "zinsen" | "gewinn" | "gewinn-frei" | "verlust" | "verlust-paragraf17" | "nicht-abziehbar" | "offen" | "anschaffungskosten";

export interface Wandelposten { teil: Wandelteil; betragCent: Cent; text: string; jahr: number | null }

/** Ein Ergebnis. Gibt es zwei, ist amtlich nicht geklärt, welches gilt. */
export interface Wandelsicht {
  name: string;
  /** offen: kein oder nicht jeder Betrag steht fest. noch-nicht: Der Verlust zählt noch nicht */
  stand: "gerechnet" | "offen" | "noch-nicht";
  text: string;
  posten: Wandelposten[];
}

export interface Wandelergebnis {
  art: "wandeldarlehen";
  /** Nur beim Ausfall, steht dann ganz oben */
  insolvenz: string[];
  jahr: number;
  gesellschaft: string;
  darlehen: string;
  geldgeber: string;
  form: Wandelform;
  ereignis: Wandelereignis;
  datum: Tag;
  geplant: boolean;
  gezahltCent: Cent;
  zinsenOffenCent: Cent;
  sichten: Wandelsicht[];
  /** Vorgänge für die Holdingdatei, in dieser Reihenfolge. null: geht nicht, der Grund steht in `uebernahmeText` */
  uebernahme: { datei: "holdingdatei"; vorgaenge: Record<string, unknown>[] } | null;
  uebernahmeText: string;
  offeneRechtsfragen: string[];
  hinweise: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

const ERGEBNIS = "Ergebnis";
const sichtbar = (posten: Wandelposten[]): Wandelposten[] => posten.filter((p) => p.betragCent !== 0);

const SAFE_OFFEN = "Was ein SAFE steuerlich ist, eine Forderung oder schon eine Art Anteil, haben wir amtlich nicht geklärt gefunden.";

function wandlung(d: Wandeldatei, e: Extract<Wandeldatei["ereignis"], { art: "wandlung" }>, eigen: Wissen): Wandelsicht[] {
  const jahr = jahrVon(d.datum);
  const privat = d.geldgeber.art === "privat";
  const zinsen: Wandelposten[] = [{
    teil: "zinsen", betragCent: d.zinsenOffen, jahr,
    text: privat ? `Zinsen: ${e.zinsen === "bar" ? "ausgezahlt" : "gelten mit der Umwandlung als gezahlt"}, Kapitalertrag (§ 20 Abs. 1 Nr. 7, § 11 EStG)` : "Zinsen: Ertrag in der Zeit, in der sie entstanden sind, ein Teil kann schon in früheren Abschlüssen stehen",
  }];
  const gewandelt = e.zinsen === "gewandelt" ? d.zinsenOffen : 0;
  const kosten = d.gezahlt + gewandelt + e.zuzahlung;
  const anteile = (betragCent: Cent): Wandelposten => ({ teil: "anschaffungskosten", betragCent, jahr: null, text: "Anschaffungskosten der neuen Anteile" });
  const zusammen = `Die neuen Anteile kosten, was du dafür gegeben hast: ${alsText(d.gezahlt)} gezahlt${gewandelt > 0 ? `, ${alsText(gewandelt)} Zinsen` : ""}${e.zuzahlung > 0 ? ` und ${alsText(e.zuzahlung)} dazu in Geld` : ""}.`;
  const ohne: Wandelsicht = { name: "Ohne Gewinn", stand: "gerechnet", text: `${zusammen} Ein Gewinn zählt erst, wenn du die Anteile verkaufst.`, posten: sichtbar([...zinsen, anteile(kosten)]) };
  if (e.wertDerAnteile === null) {
    return [ohne, { name: "Tausch", stand: "offen", posten: sichtbar(zinsen), text: "Nach dieser Ansicht tauschst du deine Forderung gegen Anteile. Sind die Anteile mehr wert als das, was du dafür gegeben hast, ist der Unterschied sofort Gewinn. Ohne den Wert der Anteile steht hier kein Betrag." }];
  }
  const unterschied = e.wertDerAnteile - kosten;
  if (unterschied === 0) return [{ ...ohne, name: ERGEBNIS, text: `${zusammen} Die Anteile sind genauso viel wert. Deshalb entsteht nach beiden Ansichten kein Gewinn.` }];
  const gewinn = unterschied > 0;
  const posten: Wandelposten = gewinn
    ? { teil: !privat && d.form === "safe" ? "offen" : "gewinn", betragCent: unterschied, jahr, text: privat ? "Gewinn aus dem Tausch (§ 20 Abs. 2 Satz 1 Nr. 7 EStG)" : d.form === "safe" ? "Gewinn aus dem Tausch" : "Gewinn aus dem Tausch: voll zu versteuern" }
    : { teil: "offen", betragCent: -unterschied, jahr, text: "Verlust aus dem Tausch: Ob er zählt, ist offen" };
  const wie = !gewinn ? " Ob ein Verlust bei einer Umwandlung, zu der du dich selbst entschieden hast, anerkannt wird, haben wir nicht amtlich belegt."
    : privat ? " Dafür gilt der feste Steuersatz (BMF vom 14.05.2025, Rn. 135)."
    : d.form === "safe" ? ` Als Forderung wäre der Gewinn voll zu versteuern, als Anteil blieben ${100 - eigen.wert("pauschal")} % frei (§ 8b Abs. 2 und 3 KStG).`
    : " Die Steuerfreiheit nach § 8b Abs. 2 KStG gilt nur für Gewinne aus Anteilen, nicht aus einer Forderung.";
  return [ohne, {
    name: "Tausch", stand: posten.teil === "offen" ? "offen" : "gerechnet", posten: sichtbar([...zinsen, posten, anteile(e.wertDerAnteile)]),
    text: `Nach dieser Ansicht tauschst du deine Forderung gegen Anteile. Es zählt, was die Anteile am Tag der Umwandlung wert sind: ${alsText(e.wertDerAnteile)}. Der Unterschied zu ${alsText(kosten)} zählt sofort, obwohl kein Geld fließt.${wie}`,
  }];
}

/** Gewinn oder Verlust einer Holding. Über 25 % Anteil zählt ein Verlust nur mit Nachweis (§ 8b Abs. 3 Satz 4 bis 7 KStG). */
function holdingposten(d: Wandeldatei, ergebnis: Cent, w: Wissen): { posten: Wandelposten[]; text: string } {
  const g = d.geldgeber;
  const jahr = jahrVon(d.datum);
  const grenze = w.wert("abzugsverbot");
  if (ergebnis >= 0) return { posten: sichtbar([{ teil: "gewinn", betragCent: ergebnis, jahr, text: "Gewinn: voll zu versteuern" }]), text: "Der Gewinn aus einer Forderung ist voll zu versteuern. Die Steuerfreiheit nach § 8b Abs. 2 KStG gilt nur für Anteile." };
  const gegenbeweis = g.art === "holding" ? g.gegenbeweis : null;
  const abziehbar = gegenbeweis === null || gegenbeweis === "ja";
  return {
    posten: [{ teil: abziehbar ? "verlust" : "nicht-abziehbar", betragCent: -ergebnis, jahr, text: abziehbar ? "Verlust: mindert Körperschaftsteuer und Gewerbesteuer" : "Verlust: mindert nur das Jahresergebnis, nicht die Steuer (§ 8b Abs. 3 Satz 4 KStG)" }],
    text: gegenbeweis === null ? `Die Holding ist und war mit höchstens ${grenze} % beteiligt. Das Abzugsverbot gilt für sie nicht.`
      : gegenbeweis === "ja" ? "Abziehbar ist der Verlust nur, weil du nachweisen kannst: Auch ein Fremder hätte das Geld so gegeben oder noch nicht zurückverlangt (§ 8b Abs. 3 Satz 7 KStG)."
      : `Die Holding ist oder war mit mehr als ${grenze} % beteiligt oder steht so jemandem nahe. Dann ist der Verlust nicht abziehbar, außer ein Fremder hätte das Geld nachweislich auch so gegeben oder noch nicht zurückverlangt (§ 8b Abs. 3 Satz 4 bis 7 KStG).`,
  };
}

const ZINSLOS: Wandelsicht = { name: ERGEBNIS, stand: "offen", posten: [], text: "Ohne Zinsen zählt ein Verlust nur, wenn mit dem Geld insgesamt etwas verdient werden sollte. Ob die Aussicht auf Anteile dafür reicht, haben wir nicht amtlich belegt. Deshalb steht hier kein Betrag." };
const MIT_ANTEILEN = (w: Wissen): string => `ab ${w.wert("wesentlicheBeteiligung")} % Anteil in den letzten fünf Jahren, direkt oder über eine andere Firma`;

function verkauf(d: Wandeldatei, e: Extract<Wandeldatei["ereignis"], { art: "verkauf" }>, w: Wissen, eigen: Wissen): Wandelsicht[] {
  const g = d.geldgeber;
  const jahr = jahrVon(d.datum);
  if (g.art === "holding") {
    const ergebnis = e.preis - e.kosten - d.gezahlt - d.zinsenOffen;
    const forderung = holdingposten(d, ergebnis, w);
    const rechnung = `Gerechnet ist: Preis minus Kosten minus ${alsText(d.gezahlt)}${d.zinsenOffen > 0 ? ` minus ${alsText(d.zinsenOffen)} Zinsen, die schon Ertrag waren` : ""}.`;
    if (d.form === "wandeldarlehen") return [{ name: ERGEBNIS, stand: "gerechnet", posten: forderung.posten, text: `${rechnung} ${forderung.text}` }];
    if (ergebnis === 0) return [{ name: ERGEBNIS, stand: "gerechnet", posten: [], text: `${rechnung} Es bleibt weder Gewinn noch Verlust.` }];
    return [
      { name: "SAFE als Forderung", stand: "gerechnet", posten: forderung.posten, text: `${rechnung} ${forderung.text}` },
      {
        name: "SAFE wie ein Anteil", stand: "gerechnet",
        posten: [ergebnis > 0
          ? { teil: "gewinn-frei", betragCent: ergebnis, jahr, text: `Gewinn: ${100 - eigen.wert("pauschal")} % bleiben frei` }
          : { teil: "nicht-abziehbar", betragCent: -ergebnis, jahr, text: "Verlust: mindert nur das Jahresergebnis, nicht die Steuer (§ 8b Abs. 3 Satz 3 KStG)" }],
        text: ergebnis > 0 ? `Ein Gewinn aus Anteilen ist frei, aber ${eigen.wert("pauschal")} % davon gelten als Kosten, die nicht abziehbar sind (§ 8b Abs. 2 und 3 KStG).` : "Ein Verlust aus Anteilen ist nie abziehbar.",
      },
    ];
  }
  if (g.mittelbar || g.hoechsterAnteil >= w.wert("wesentlicheBeteiligung") * EIN_PROZENT) {
    return [{ name: ERGEBNIS, stand: "offen", posten: [], text: `Ohne Betrag, weil du an der Firma beteiligt bist oder warst (${MIT_ANTEILEN(w)}). Dann kann der Verkauf zu § 20 oder zu § 17 EStG gehören, z. B. wenn die Kapitalerhöhung schon beschlossen ist (H 17 Abs. 2 EStH „Anwartschaften“). Für die Steuerberatung brauchst du den Vertrag, alle Anteile der letzten fünf Jahre und den Kaufvertrag.` }];
  }
  const ergebnis = e.preis - e.kosten - d.gezahlt;
  if (ergebnis < 0 && d.zinslos) return [ZINSLOS];
  const zinsen = d.zinsenOffen > 0 ? " Offene Zinsen, die der Käufer mitbezahlt, stecken im Preis und zählen mit (BMF vom 14.05.2025, Rn. 50)." : "";
  return [{
    name: ERGEBNIS, stand: "gerechnet",
    posten: sichtbar([{ teil: ergebnis >= 0 ? "gewinn" : "verlust", betragCent: Math.abs(ergebnis), jahr, text: `${ergebnis >= 0 ? "Gewinn" : "Verlust"} bei den Kapitalerträgen (§ 20 Abs. 2 Satz 1 Nr. 7 EStG)` }]),
    text: `Gerechnet ist: Preis minus Kosten minus ${alsText(d.gezahlt)}.${zinsen}${ergebnis >= 0 ? " Dafür gilt der feste Steuersatz. Eine Bank zieht hier keine Steuer ab, der Gewinn gehört in die Steuererklärung (§ 32d Abs. 3 EStG)." : ` ${verlustParagraf20(w, true)}`}`,
  }];
}

/** Ein Ausfall folgt denselben Regeln wie bei jedem Darlehen, deshalb rechnet ihn das Modul zur Krise. */
function alsKrise(d: Wandeldatei, e: Extract<Wandeldatei["ereignis"], { art: "ausfall" }>): Darlehenskrise {
  const g = d.geldgeber;
  const geldgeber: Krisengeldgeber = g.art === "privat" ? { name: g.name, art: "gesellschafter", hoechsterAnteil: g.hoechsterAnteil, mittelbar: g.mittelbar } : g;
  return { gesellschaft: d.gesellschaft, darlehen: d.darlehen, datum: d.datum, gewaehrtAm: d.gezahltAm, offenVorher: d.gezahlt, betrag: d.gezahlt, geldgeber, krise: e.krise, ereignis: { art: "ausfall", grund: e.grund } };
}

const KRISENTEIL = { paragraf17: "verlust-paragraf17", paragraf20: "verlust", abziehbar: "verlust", "nicht-abziehbar": "nicht-abziehbar" } as const;

function ausfall(d: Wandeldatei, e: Extract<Wandeldatei["ereignis"], { art: "ausfall" }>, w: Wissen): Wandelsicht[] {
  const g = d.geldgeber;
  const folge = geber(alsKrise(d, e), w);
  const jahr = jahrVon(d.datum);
  if (folge.stand === "noch-nicht") return [{ name: ERGEBNIS, stand: "noch-nicht", text: folge.text, posten: [] }];
  const posten: Wandelposten[] = folge.posten.map((p) => ({ teil: KRISENTEIL[p.teil as keyof typeof KRISENTEIL] ?? "offen", betragCent: p.betragCent, text: p.text, jahr: p.jahr }));
  if (g.art === "privat") {
    if (d.form === "safe") return [{ name: ERGEBNIS, stand: "offen", posten: [], text: `${SAFE_OFFEN} Davon hängt ab, ob und wo der Verlust zählt. Deshalb steht hier kein Betrag.` }];
    if (d.zinslos && folge.stand === "gerechnet") return [ZINSLOS];
    return [{ name: ERGEBNIS, stand: folge.stand, text: folge.text, posten }];
  }
  const sicher = g.gegenbeweis === null;
  const zinsen: Wandelposten[] = sichtbar([{
    teil: sicher ? "verlust" : "offen", betragCent: d.zinsenOffen, jahr,
    text: sicher ? "Offene Zinsen: waren Ertrag und sind jetzt Verlust" : "Offene Zinsen: Ob dieser Verlust die Steuer mindert, ist offen",
  }]);
  const forderung: Wandelsicht = { name: ERGEBNIS, stand: !sicher && d.zinsenOffen > 0 ? "offen" : "gerechnet", text: folge.text, posten: [...posten, ...zinsen] };
  if (d.form === "wandeldarlehen") return [forderung];
  // Nicht abziehbar ist der Verlust dann als Forderung und als Anteil.
  if (g.gegenbeweis === "nein" || g.gegenbeweis === "unklar") return [{ ...forderung, text: `${folge.text} Als Anteil wäre er auch nicht abziehbar (§ 8b Abs. 3 Satz 3 KStG). Deshalb ist das Ergebnis hier klar.` }];
  return [{ ...forderung, name: "SAFE als Forderung" }, {
    name: "SAFE wie ein Anteil", stand: "gerechnet", text: "Ein Verlust aus Anteilen ist nie abziehbar.",
    posten: [{ teil: "nicht-abziehbar", betragCent: d.gezahlt, jahr, text: "Verlust: mindert nur das Jahresergebnis, nicht die Steuer (§ 8b Abs. 3 Satz 3 KStG)" }],
  }];
}

function uebernahme(d: Wandeldatei, sichten: readonly Wandelsicht[], geplant: boolean): Pick<Wandelergebnis, "uebernahme" | "uebernahmeText"> {
  const nicht = (uebernahmeText: string) => ({ uebernahme: null, uebernahmeText });
  const g = d.geldgeber;
  const e = d.ereignis;
  if (g.art === "privat") return nicht("Eine Privatperson macht keinen Jahresabschluss. Die Werte gehören in ihre Steuererklärung.");
  if (geplant) return nicht("Noch nicht geschehen. In den Jahresabschluss kommt es erst, wenn es passiert ist.");
  const basis = (art: string, text: string) => ({ art, datum: d.datum, text: `${text} ${d.darlehen}` });
  const fertig = (text: string, ...vorgaenge: Record<string, unknown>[]) => ({ uebernahme: { datei: "holdingdatei" as const, vorgaenge }, uebernahmeText: `Für den Jahresabschluss der Holding: in dieser Reihenfolge unter „vorgaenge“ in die Holdingdatei. Die Namen müssen dort genauso in „darlehen“ und „beteiligungen“ stehen.${text}` });
  if (e.art === "wandlung") {
    return fertig(
      ` Der Abschluss rechnet nur ohne Gewinn. Dafür steht unter „annahmen“: "wandlung": "ohne-gewinn"${d.form === "safe" ? " und „safe“" : ""}. Willst du der anderen Ansicht folgen, kann ihn das Programm nicht machen.`,
      { ...basis("wandlung", "Umwandlung"), darlehen: d.darlehen, beteiligung: d.gesellschaft, anteil: prozentEingabe(e.neuerAnteil), zinsen: e.zinsen, mitAbschlag: e.mitAbschlag },
      ...(e.zuzahlung > 0 ? [{ ...basis("anteilskauf", "Zuzahlung zur Umwandlung"), beteiligung: d.gesellschaft, anteil: "0", betrag: alsEingabe(e.zuzahlung) }] : []),
      ...(e.zinsen === "bar" && d.zinsenOffen > 0 ? [{ ...basis("zinszahlung", "Zinsen"), darlehen: d.darlehen, betrag: alsEingabe(d.zinsenOffen) }] : []),
    );
  }
  if (e.art === "verkauf") {
    if (d.form === "safe") return nicht(`${SAFE_OFFEN} Den Verkauf kann der Jahresabschluss der Holding deshalb nicht übernehmen.`);
    if (g.gegenbeweis !== null && sichten[0]?.posten.some((p) => p.teil !== "gewinn")) return nicht("Einen Verlust aus dem Verkauf bei mehr als 25 % Anteil oder mit einer nahestehenden Person kann der Jahresabschluss der Holding nicht übernehmen.");
    return fertig("", { ...basis("darlehen-verkauf", "Verkauf"), darlehen: d.darlehen, preis: alsEingabe(e.preis), kosten: alsEingabe(e.kosten), hoechsterAnteil: prozentEingabe(g.hoechsterAnteil), nahestehend: g.nahestehend });
  }
  const nein = "Diesen Jahresabschluss der Holding kann das Programm nicht machen: Beantworte dort „ausleihungGefaehrdet“ mit true.";
  if (sichten.length !== 1 || sichten[0]?.stand !== "gerechnet") return nicht(`Das Ergebnis steht noch nicht fest. ${nein}`);
  if (g.nahestehend) return nicht(`Es geht um eine nahestehende Person, bei höchstens 25 % eigenem Anteil. ${nein}`);
  return fertig("", {
    ...basis("darlehen-verlust", "Ausfall"), darlehen: d.darlehen, betrag: alsEingabe(d.gezahlt), anlass: "ausfall", werthaltig: "0,00",
    ...(g.hoechsterAnteil === 0 ? {} : { beteiligung: d.gesellschaft }), hoechsterAnteil: prozentEingabe(g.hoechsterAnteil),
    ...(g.gegenbeweis === null ? { nahestehend: false } : { gegenbeweis: g.gegenbeweis === "ja" }),
  });
}

export function berechneWandeldarlehen(inhalt: string, heute: Tag): Wandelergebnis {
  const d = leseWandeldatei(inhalt, heute);
  const jahr = jahrVon(d.datum);
  const eigen = ladeWissen("wandeldarlehen", jahr);
  const w = ladeWissen("darlehenskrise", jahr);
  const e = d.ereignis;
  const g = d.geldgeber;
  const geplant = d.datum > heute;
  const sichten = e.art === "wandlung" ? wandlung(d, e, eigen) : e.art === "verkauf" ? verkauf(d, e, w, eigen) : ausfall(d, e, w);
  const privat = g.art === "privat";
  const ueberZehn = privat && g.hoechsterAnteil >= w.wert("eigenerSteuersatz") * EIN_PROZENT;
  return {
    art: "wandeldarlehen", insolvenz: e.art === "ausfall" ? insolvenzhinweis(w) : [], jahr, gesellschaft: d.gesellschaft, darlehen: d.darlehen, geldgeber: g.name, form: d.form, ereignis: e.art, datum: d.datum, geplant,
    gezahltCent: d.gezahlt, zinsenOffenCent: d.zinsenOffen, sichten, ...uebernahme(d, sichten, geplant),
    offeneRechtsfragen: [
      ...(e.art === "wandlung" && sichten.length > 1 ? ["Entsteht bei der Umwandlung schon ein Gewinn? Für Wandelanleihen sagt § 20 Abs. 4a Satz 3 EStG nein. Ob das auch für einen einfachen Vertrag mit einer GmbH oder UG gilt, haben wir amtlich nicht gefunden. Lass es klären, bevor du die Steuererklärung abgibst, und leg dem Finanzamt offen, wie du gerechnet hast."] : []),
      ...(d.form === "safe" ? [SAFE_OFFEN] : []),
      ...(!privat && g.gegenbeweis === "unklar" && e.art !== "wandlung" ? ["Kann die Holding nachweisen, dass auch ein Fremder das Geld so gegeben oder noch nicht zurückverlangt hätte? Solange das offen ist, rechnet das Programm einen Verlust ohne Abzug."] : []),
    ],
    hinweise: [
      ...(e.art === "wandlung" && privat && d.zinsenOffen > 0 ? [`Die Zinsen gehören in die Steuererklärung ${jahr}, auch wenn kein Geld auf dem Konto ankam. ${ueberZehn ? `Ab ${w.wert("eigenerSteuersatz")} % Anteil gilt dafür meist dein persönlicher Steuersatz (§ 32d Abs. 2 Nr. 1 EStG).` : `Unter ${w.wert("eigenerSteuersatz")} % Anteil gilt dafür der feste Steuersatz. Hältst du nach der Umwandlung mindestens ${w.wert("eigenerSteuersatz")} %, oder steht dir ein Gesellschafter mit so viel Anteil nahe, lass das prüfen.`}`] : []),
      ...(e.art === "wandlung" && e.mitAbschlag ? ["Umgewandelt wurde mit Abschlag: Du hast mehr Anteile bekommen als neue Geldgeber für dasselbe Geld. Genau dieser Vorteil ist nach der Ansicht „Tausch“ sofort Gewinn."] : []),
      ...(e.art === "wandlung" ? [`Heb Vertrag, Gesellschafterliste und den Nachweis für den Wert auf, bis die Anteile verkauft sind. ${privat ? `Ab ${w.wert("wesentlicheBeteiligung")} % Anteil zählt ein Verkauf später nach § 17 EStG.` : `Ein späterer Gewinn aus den Anteilen ist für die Holding meist zu ${100 - eigen.wert("pauschal")} % frei (§ 8b KStG).`}`] : []),
      ...(privat && e.art === "ausfall" && d.zinsenOffen > 0 ? ["Die offenen Zinsen hast du nie bekommen und nie versteuert. Sie sind kein Verlust (BMF vom 14.05.2025, Rn. 60)."] : []),
      ...(geplant ? [`Der ${tagAlsText(d.datum)} liegt in der Zukunft. Rechne mit den echten Zahlen neu, wenn es passiert ist.`] : []),
    ],
    quellen: [...new Map([...Object.values(eigen.datei.quellen), ...(e.art === "ausfall" ? Object.values(w.datei.quellen) : [])].map((q) => [q.url, q])).values()],
    nichtUnterstuetzt: WANDELDARLEHEN_NICHT_UNTERSTUETZT,
  };
}
