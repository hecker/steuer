import { digitaleAfa, lineareAfa } from "../euer/afa.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, prozent, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import type { AnlageNAngaben, Arbeitsmittel, Arbeitsweg, Reise } from "./format.ts";
import { type VersorgungErgebnis, rechneVersorgung } from "./versorgung.ts";

export interface Werbungskostenposten {
  text: string;
  betragCent: Cent;
  rechenweg: string[];
}

export interface AnlageNEintrag {
  /** Name der Zeile im Wissen, gleich in allen Jahren */
  schluessel: string;
  was: string;
  /** null: Zeile nicht am Vordruck geprüft */
  zeile: number | null;
  kennzahl: string | null;
  /** Betrag in Cent, bei `einheit` „Tage“ oder „km“ die Anzahl */
  wert: number;
  einheit: "Cent" | "Tage" | "km" | "Klasse" | "Zahl";
}

export interface AnlageN {
  art: "anlage-n";
  jahr: number;
  name: string;
  bruttoarbeitslohnCent: Cent;
  /** Bruttoarbeitslohn ohne Pension und Betriebsrente */
  aktivlohnCent: Cent;
  /** Pension und Betriebsrente, schon in „einkuenfteCent“ enthalten */
  versorgung: VersorgungErgebnis | null;
  /** Einbehaltene Steuern, werden auf die Einkommensteuer und ihre Zuschläge angerechnet */
  lohnsteuerCent: Cent;
  solidaritaetszuschlagCent: Cent;
  kirchensteuerCent: Cent;
  /** Steuerfrei, erhöht aber den Steuersatz (§ 32b EStG) */
  lohnersatzCent: Cent;
  posten: Werbungskostenposten[];
  /** Alle Werbungskosten, auch Gewerkschaft */
  werbungskostenCent: Cent;
  /** Höchstens so hoch wie der Lohn */
  pauschbetragCent: Cent;
  /** Zählt neben dem Pauschbetrag, sonst 0 */
  gewerkschaftZusaetzlichCent: Cent;
  abzug: "werbungskosten" | "pauschbetrag";
  abzugCent: Cent;
  /** Einkünfte aus nichtselbständiger Arbeit (§ 19 EStG), kann negativ sein */
  einkuenfteCent: Cent;
  ausfuellhilfe: AnlageNEintrag[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

/** Erkennt das Programm nicht selbst. */
export const ANLAGE_N_NICHT_UNTERSTUETZT: readonly string[] = [
  "Wie viel Einkommensteuer am Ende zu zahlen ist oder zurückkommt. Das rechnet der Befehl „est“ mit dieser Datei",
  "Steuerfreie Aufwandsentschädigungen, z. B. Übungsleiter oder Ehrenamt",
  "Korrektur der Firmenwagenbesteuerung, z. B. mit Fahrtenbuch",
  "Umzug aus beruflichen Gründen, Unfall auf dem Arbeitsweg, Berufskraftfahrer mit Übernachtung im Fahrzeug",
  "Wege zu einem Sammelpunkt oder weiträumigen Tätigkeitsgebiet",
  "Übernachtungen ab dem 49. Monat am selben Einsatzort, selbst bezahlte Anteile an gestellten Mahlzeiten",
  "Arbeitsmittel, die vorher privat genutzt oder geschenkt wurden",
  "Telefon und Internet mit nachgewiesenem höherem beruflichem Anteil",
];

const euro = (cent: Cent): string => alsText(cent);

function arbeitswege(wege: readonly Arbeitsweg[], bescheinigt: Cent, w: Wissen): Werbungskostenposten {
  const text = "Wege zur Arbeit (Entfernungspauschale)";
  if (wege.length === 0) return { text, betragCent: 0, rechenweg: [] };
  const [erste, weitere, grenze, hoechstens] = [w.wert("entfernungErste"), w.wert("entfernungWeitere"), w.wert("entfernungErsteKilometer"), w.wert("entfernungHoechstbetrag")];
  const rechenweg: string[] = [];
  let auto = 0;
  let andere = 0;
  for (const a of wege) {
    const kmAndere = a.kilometer - a.davonAuto;
    // Die niedriger bezahlten ersten 20 km entfallen zuerst auf Bus, Bahn und Rad, weil nur dort der Höchstbetrag gilt (BMF-Schreiben, Rz. 22).
    const ersteAndere = Math.min(kmAndere, grenze);
    const ersteAuto = Math.min(a.davonAuto, grenze - ersteAndere);
    const betrag = (ersteKm: number, km: number): Cent => a.tage * (ersteKm * erste + (km - ersteKm) * weitere);
    auto += betrag(ersteAuto, a.davonAuto);
    andere += betrag(ersteAndere, kmAndere);
    const kmErste = ersteAndere + ersteAuto;
    const teile = erste === weitere || a.kilometer === kmErste ? `${a.kilometer} km × ${euro(erste)}` : `(${kmErste} km × ${euro(erste)} + ${a.kilometer - kmErste} km × ${euro(weitere)})`;
    rechenweg.push(`${a.name}: ${a.tage} Tage × ${teile} = ${euro(betrag(ersteAuto, a.davonAuto) + betrag(ersteAndere, kmAndere))}`);
  }
  if (andere > hoechstens) rechenweg.push(`Ohne Auto zählen höchstens ${euro(hoechstens)} statt ${euro(andere)}`);
  const pauschale = auto + Math.min(andere, hoechstens);
  const fahrkarten = summe(wege.map((a) => a.kostenOeffentliche));
  if (fahrkarten > pauschale) rechenweg.push(`Bus und Bahn haben mit ${euro(fahrkarten)} mehr gekostet als die Pauschale von ${euro(pauschale)}. Es zählen die Kosten`);
  const vorAbzug = Math.max(pauschale, fahrkarten);
  const abzug = Math.min(vorAbzug, bescheinigt);
  if (abzug > 0) rechenweg.push(`Zuschuss des Arbeitgebers (Nr. 17 und 18 der Lohnsteuerbescheinigung): −${euro(abzug)}`);
  return { text, betragCent: vorAbzug - abzug, rechenweg };
}

function homeoffice(h: AnlageNAngaben["homeoffice"], w: Wissen): Werbungskostenposten {
  const tage = h.tageOhneBetrieb + h.tageOhneAnderenArbeitsplatz;
  const [satz, hoechstens] = [w.wert("homeofficeProTag"), w.wert("homeofficeMax")];
  const voll = tage * satz;
  const woanders = Math.min(h.tageAndereTaetigkeit * satz, hoechstens);
  const rest = hoechstens - woanders;
  return {
    text: "Homeoffice (Tagespauschale)", betragCent: Math.min(voll, rest),
    rechenweg: tage === 0 ? [] : [`${tage} Tage × ${euro(satz)} = ${euro(voll)}${voll > rest ? `, höchstens ${euro(rest)}` : ""}${woanders > 0 ? ` (Höchstbetrag ${euro(hoechstens)}, davon ${euro(woanders)} schon bei einer anderen Tätigkeit)` : ""}`],
  };
}

function arbeitsmittel(a: Arbeitsmittel, jahr: number): { betrag: Cent; weg: string } {
  const abzug = a.abzug === "verteilen" ? lineareAfa(a.preis, a.datum, a.nutzungsdauer ?? 1, jahr, null, a.name).afaCent : digitaleAfa(a.preis, a.datum, jahr).afaCent;
  const betrag = prozent(abzug, a.beruflich);
  const wie = a.abzug === "verteilen" ? `${euro(a.preis)} auf ${a.nutzungsdauer} Jahre, für ${jahr} ${euro(abzug)}` : euro(abzug);
  return { betrag, weg: `${a.name}: ${wie}${a.beruflich === 100 ? "" : `, davon ${a.beruflich} % beruflich = ${euro(betrag)}`}` };
}

interface Reiseergebnis { reisekosten: Cent; verpflegung: Cent; kuerzung: Cent }

function reise(r: Reise, w: Wissen): Reiseergebnis {
  const voll = w.wert("verpflegungVoll");
  const fahrt = r.fahrzeug === "keines" ? 0 : r.kilometer * w.wert(r.fahrzeug === "auto" ? "reiseKilometerAuto" : "reiseKilometerAndere");
  const tage = r.tage.map((t) => {
    const pauschale = t.art === "24-stunden" ? voll : w.wert("verpflegungTeil");
    const kuerzung = summe(t.mahlzeiten.map((m) => prozent(voll, w.wert(m === "fruehstueck" ? "kuerzungFruehstueck" : "kuerzungHauptmahlzeit"))));
    return { pauschale, kuerzung: Math.min(kuerzung, pauschale) };
  });
  return { reisekosten: fahrt + r.fahrkarten + r.uebernachtung + r.nebenkosten, verpflegung: summe(tage.map((t) => t.pauschale)), kuerzung: summe(tage.map((t) => t.kuerzung)) };
}

/**
 * Lohn und Werbungskosten einer Person für die Anlage N. Die Einkünfte und die einbehaltenen Steuern
 * sind der Beitrag zur Einkommensteuer, die Steuer selbst wird hier nicht gerechnet.
 */
export function berechneAnlageN(a: AnlageNAngaben): AnlageN {
  const w = ladeWissen("anlage-n", a.jahr);
  const bescheinigungen = a.lohnsteuerbescheinigungen;
  const vonAllen = (feld: "bruttoarbeitslohn" | "lohnsteuer" | "solidaritaetszuschlag" | "kirchensteuer" | "lohnersatz" | "fahrtkostenSteuerfrei" | "fahrtkostenPauschal", nur: (klasse: number) => boolean = () => true): Cent =>
    summe(bescheinigungen.filter((b) => nur(b.steuerklasse)).map((b) => b[feld]));
  const brutto = vonAllen("bruttoarbeitslohn");
  const versorgung = rechneVersorgung(a);
  // Der Arbeitnehmer-Pauschbetrag gilt nicht für Versorgungsbezüge (§ 9a Satz 1 Nr. 1 EStG).
  const aktiv = brutto - (versorgung?.bezuegeCent ?? 0);
  const hinweise: string[] = [];

  const mittel = a.arbeitsmittel.map((m) => arbeitsmittel(m, a.jahr));
  const [satz, hoechstens] = [w.wert("telefonAnteil"), w.wert("telefonMaxMonat")];
  const telefon = summe(a.telefon.map((t) => Math.max(0, Math.min(prozent(t.betrag, satz), hoechstens) - t.ersetzt)));
  const reisen = a.reisen.map((r) => {
    const e = reise(r, w);
    // Höherer Ersatz ist meist steuerpflichtiger Lohn. Er mindert keine anderen Kosten, ist hier aber nicht sicher einzuordnen.
    const netto = Math.max(0, e.reisekosten - r.ersetztReisekosten) + Math.max(0, e.verpflegung - e.kuerzung - r.ersetztVerpflegung);
    if (r.ersetztReisekosten > e.reisekosten || r.ersetztVerpflegung > e.verpflegung - e.kuerzung) hinweise.push(`${r.name}: Der Arbeitgeber hat mehr ersetzt, als abziehbar ist. Der Rest mindert keine anderen Kosten. Ob er versteuert wurde, zeigt die Lohnabrechnung.`);
    return { ...e, netto, weg: `${r.name}: Fahrt, Übernachtung, Nebenkosten ${euro(e.reisekosten)}, Verpflegung ${euro(e.verpflegung - e.kuerzung)}${r.ersetztReisekosten + r.ersetztVerpflegung > 0 ? `, ersetzt ${euro(r.ersetztReisekosten + r.ersetztVerpflegung)}` : ""}` };
  });
  const einzeln = (liste: readonly { name: string; betrag: Cent }[]): string[] => liste.map((x) => `${x.name}: ${euro(x.betrag)}`);

  const posten: Werbungskostenposten[] = [
    arbeitswege(a.arbeitswege, vonAllen("fahrtkostenSteuerfrei") + vonAllen("fahrtkostenPauschal"), w),
    homeoffice(a.homeoffice, w),
    { text: "Arbeitsmittel", betragCent: summe(mittel.map((m) => m.betrag)), rechenweg: mittel.map((m) => m.weg) },
    { text: "Telefon und Internet", betragCent: telefon, rechenweg: a.telefon.length === 0 ? [] : [`${satz} % der Rechnung, höchstens ${euro(hoechstens)} je Monat, für ${a.telefon.length} ${a.telefon.length === 1 ? "Monat" : "Monate"}`] },
    { text: "Fortbildung", betragCent: summe(a.fortbildungen.map((x) => x.betrag)), rechenweg: einzeln(a.fortbildungen) },
    { text: "Berufsverbände", betragCent: summe(a.berufsverbaende.map((x) => x.betrag)), rechenweg: einzeln(a.berufsverbaende) },
    { text: "Dienstreisen", betragCent: summe(reisen.map((r) => r.netto)), rechenweg: reisen.map((r) => r.weg) },
    { text: "Weitere Werbungskosten", betragCent: summe(a.weitere.map((x) => x.betrag)), rechenweg: einzeln(a.weitere) },
    { text: "Gewerkschaft", betragCent: a.gewerkschaft, rechenweg: [] },
  ].filter((p) => p.betragCent !== 0 || p.rechenweg.length > 0);

  const werbungskosten = summe(posten.map((p) => p.betragCent));
  // Kosten der Pension dürfen nicht neben deren Pauschbetrag als Kosten eines Jobs zählen.
  if (versorgung && aktiv === 0 && werbungskosten > 0) throw new SteuernFehler("Es gibt nur Pension oder Betriebsrente und keinen Lohn aus einem Job, aber Werbungskosten für einen Job. Kosten zur Pension gehören in „versorgungWerbungskosten“, der Beitrag zur Gewerkschaft in „versorgungGewerkschaft“. Kosten für einen früheren oder künftigen Job werden hier nicht unterstützt.");
  const pauschbetrag = Math.min(w.wert("pauschbetrag"), aktiv);
  const zusaetzlich = w.wert("gewerkschaftZusaetzlich") === 1 ? a.gewerkschaft : 0;
  const mitWerbungskosten = werbungskosten > pauschbetrag + zusaetzlich;
  const abzug = mitWerbungskosten ? werbungskosten : pauschbetrag + zusaetzlich;

  const ausfuellhilfe: AnlageNEintrag[] = [];
  const eintrag = (schluessel: string, was: string, wert: number, einheit: AnlageNEintrag["einheit"] = "Cent", immer = false): void => {
    if (wert === 0 && !immer) return;
    const z = w.datei.zeilen[schluessel];
    const belegt = z?.status === "belegt";
    ausfuellhilfe.push({ schluessel, was, zeile: belegt ? z.zeile : null, kennzahl: belegt && z.kennzahl !== "" ? z.kennzahl : null, wert, einheit });
  };
  const klassen = [...new Set(bescheinigungen.filter((b) => b.steuerklasse < 6).map((b) => b.steuerklasse))];
  if (klassen.length === 1) eintrag("steuerklasse", "Steuerklasse", klassen[0] ?? 0, "Klasse");
  if (klassen.length > 1) hinweise.push("Die Lohnsteuerbescheinigungen nennen verschiedene Steuerklassen. Welche in das Formular gehört, steht in der Anleitung von „Mein ELSTER“.");
  for (const [endung, zusatz, nur] of [["", "", (k: number) => k < 6], ["6", ", Steuerklasse 6", (k: number) => k === 6]] as const) {
    eintrag(`brutto${endung}`, `Bruttoarbeitslohn${zusatz}`, vonAllen("bruttoarbeitslohn", nur));
    eintrag(`lohnsteuer${endung}`, `Lohnsteuer${zusatz}`, vonAllen("lohnsteuer", nur));
    eintrag(`soli${endung}`, `Solidaritätszuschlag${zusatz}`, vonAllen("solidaritaetszuschlag", nur));
    eintrag(`kirchensteuer${endung}`, `Kirchensteuer${zusatz}`, vonAllen("kirchensteuer", nur));
  }
  bescheinigungen.flatMap((b) => (b.versorgung ? [{ ...b.versorgung, name: b.arbeitgeber }] : [])).forEach((v, i) => {
    eintrag(`versorgung${i + 1}`, `${v.name}: Versorgungsbezüge laut Nr. 8`, v.betrag);
    eintrag(`versorgungGrundlage${i + 1}`, `${v.name}: Bemessungsgrundlage laut Nr. 29`, v.bemessungsgrundlage);
    eintrag(`versorgungJahr${i + 1}`, `${v.name}: Jahr des Versorgungsbeginns laut Nr. 30`, v.jahr, "Zahl");
    if (v.ersterMonat === 1 && v.letzterMonat === 12) return;
    eintrag(`versorgungErster${i + 1}`, `${v.name}: erster Monat laut Nr. 31`, v.ersterMonat, "Zahl");
    eintrag(`versorgungLetzter${i + 1}`, `${v.name}: letzter Monat laut Nr. 31`, v.letzterMonat, "Zahl");
  });
  eintrag("versorgungWerbungskosten", a.versorgungGewerkschaft > 0 ? "Werbungskosten zu den Versorgungsbezügen, mit Gewerkschaft" : "Werbungskosten zu den Versorgungsbezügen", a.versorgungWerbungskosten + a.versorgungGewerkschaft);
  eintrag("lohnersatz", "Kurzarbeitergeld und andere Leistungen laut Nr. 15", vonAllen("lohnersatz"));
  a.arbeitswege.forEach((weg, i) => {
    eintrag(`wegTage${i + 1}`, `${weg.name}: aufgesucht an`, weg.tage, "Tage");
    eintrag(`wegKilometer${i + 1}`, `${weg.name}: einfache Entfernung`, weg.kilometer, "km", true);
    eintrag(`wegAuto${i + 1}`, `${weg.name}: davon mit dem Auto`, weg.davonAuto, "km");
    eintrag(`wegAndere${i + 1}`, `${weg.name}: davon mit Bus, Bahn, Rad, zu Fuß oder als Mitfahrer`, weg.kilometer - weg.davonAuto, "km");
    eintrag(`wegKosten${i + 1}`, `${weg.name}: Kosten für Bus und Bahn`, weg.kostenOeffentliche);
  });
  eintrag("zuschussSteuerfrei", "Arbeitgeberleistungen laut Nr. 17", vonAllen("fahrtkostenSteuerfrei"));
  eintrag("zuschussPauschal", "Arbeitgeberleistungen laut Nr. 18", vonAllen("fahrtkostenPauschal"));
  const betragVon = (text: string): Cent => posten.find((p) => p.text === text)?.betragCent ?? 0;
  eintrag("berufsverbaende", "Beiträge zu Berufsverbänden, auch Gewerkschaft", betragVon("Berufsverbände") + a.gewerkschaft);
  eintrag("arbeitsmittel", "Arbeitsmittel, Summe", betragVon("Arbeitsmittel"));
  // Das Finanzamt rechnet aus den Tagen selbst und kennt die Tage der anderen Tätigkeit nur aus deren Formular. Gezeigt werden deshalb nur Tage, die hier noch zählen.
  const frei = a.homeoffice.tageAndereTaetigkeit === 0 ? Infinity : Math.max(0, w.wert("homeofficeMax") / w.wert("homeofficeProTag") - a.homeoffice.tageAndereTaetigkeit);
  const ohneBetrieb = Math.min(a.homeoffice.tageOhneBetrieb, frei);
  const ohnePlatz = Math.min(a.homeoffice.tageOhneAnderenArbeitsplatz, frei - ohneBetrieb);
  eintrag("homeofficeAndererPlatz", "Homeoffice: überwiegend zu Hause, nicht im Betrieb", ohneBetrieb, "Tage");
  eintrag("homeofficeKeinPlatz", "Homeoffice: dauerhaft kein anderer Arbeitsplatz", ohnePlatz, "Tage");
  if (ohneBetrieb + ohnePlatz < a.homeoffice.tageOhneBetrieb + a.homeoffice.tageOhneAnderenArbeitsplatz) hinweise.push(`Der Höchstbetrag der Tagespauschale gilt für alle Tätigkeiten zusammen. ${a.homeoffice.tageAndereTaetigkeit} Tage zählen schon bei der anderen Tätigkeit. Hier bleiben ${ohneBetrieb + ohnePlatz} Tage, nur die gehören in das Formular.`);
  eintrag("fortbildung", "Fortbildungskosten", betragVon("Fortbildung"));
  eintrag("weitere", "Weitere Werbungskosten, auch Telefon, Summe", betragVon("Weitere Werbungskosten") + telefon);
  const tageArt = (art: string): number => a.reisen.flatMap((r) => r.tage).filter((t) => t.art === art).length;
  eintrag("reisekosten", "Reisekosten ohne Verpflegung, Summe", summe(reisen.map((r) => r.reisekosten)));
  eintrag("reiseErsatz", "Reisekosten: steuerfrei ersetzt", summe(a.reisen.map((r) => r.ersetztReisekosten)));
  eintrag("verpflegungUeber8", "Verpflegung: mehr als 8 Stunden unterwegs", tageArt("ueber-8-stunden"), "Tage");
  eintrag("verpflegungAnAb", "Verpflegung: An- und Abreisetage", tageArt("an-oder-abreise"), "Tage");
  eintrag("verpflegungVoll", "Verpflegung: 24 Stunden unterwegs", tageArt("24-stunden"), "Tage");
  eintrag("verpflegungKuerzung", "Verpflegung: Kürzung für gestellte Mahlzeiten", summe(reisen.map((r) => r.kuerzung)));
  eintrag("verpflegungErsatz", "Verpflegung: steuerfrei ersetzt", summe(a.reisen.map((r) => r.ersetztVerpflegung)));

  if (!mitWerbungskosten && aktiv > 0) hinweise.push(`Deine Werbungskosten liegen nicht über dem Pauschbetrag. Das Finanzamt zieht ihn von selbst ab, du brauchst dafür keine Belege.${zusaetzlich > 0 ? " Die Gewerkschaft zählt zusätzlich, trag sie ein." : ""}`);
  if (a.homeoffice.tageOhneBetrieb + a.homeoffice.tageOhneAnderenArbeitsplatz > 0) hinweise.push("Schreib die Tage im Homeoffice auf und heb die Liste auf. Das Finanzamt kann danach fragen.");
  if (vonAllen("lohnersatz") > 0) hinweise.push("Kurzarbeitergeld, Mutterschaftsgeld und Ähnliches sind steuerfrei, erhöhen aber den Steuersatz für dein übriges Einkommen.");
  if (ausfuellhilfe.some((e) => e.einheit === "Cent" && e.wert % 100 !== 0)) hinweise.push("Manche Felder nehmen nur ganze Euro. Wie zu runden ist, haben wir amtlich nicht belegt. Das Programm zeigt deshalb Cent.");

  return {
    art: "anlage-n", jahr: a.jahr, name: a.name, bruttoarbeitslohnCent: brutto, aktivlohnCent: aktiv, versorgung, lohnsteuerCent: vonAllen("lohnsteuer"), solidaritaetszuschlagCent: vonAllen("solidaritaetszuschlag"), kirchensteuerCent: vonAllen("kirchensteuer"),
    lohnersatzCent: vonAllen("lohnersatz"), posten, werbungskostenCent: werbungskosten, pauschbetragCent: pauschbetrag, gewerkschaftZusaetzlichCent: zusaetzlich,
    abzug: mitWerbungskosten ? "werbungskosten" : "pauschbetrag", abzugCent: abzug, einkuenfteCent: aktiv - abzug + (versorgung?.einkuenfteCent ?? 0), ausfuellhilfe, hinweise, nichtUnterstuetzt: ANLAGE_N_NICHT_UNTERSTUETZT,
  };
}
