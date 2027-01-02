import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import type { HoldingLeser } from "../holding/lesen.ts";
import { DENKMAL_ARTEN, DENKMAL_KOSTENARTEN, type DenkmalArt, type Denkmalmassnahme, EIGENHEIM_AUSSCHLUESSE, EIGENHEIM_KOSTENARTEN, type Eigenheim, type Mietdenkmal } from "./format.ts";

const NICHT = "Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.";
const STELLE = {
  denkmal: { wer: "der Denkmalbehörde oder der Stelle, die das Land dafür bestimmt", norm: "§ 7i Abs. 2 EStG" },
  sanierungsgebiet: { wer: "der Gemeinde", norm: "§ 7h Abs. 2 EStG" },
} as const;

/** Ohne Bescheinigung wird nicht gerechnet. Gibt den bescheinigten Betrag zurück. */
function leseBescheinigung(l: HoldingLeser, text: string, art: DenkmalArt, abgeschlossen: Tag): Cent {
  if (!l.hat("bescheinigung") || l.roh("bescheinigung") === null) {
    l.melde(`Die Bescheinigung fehlt. Ohne sie rechnet das Programm nicht (${STELLE[art].norm}). Du brauchst eine Bescheinigung ${STELLE[art].wer} über diese Arbeiten, mit der Höhe der Kosten und der Zuschüsse, für genau dieses Gebäude oder diese Wohnung. Ist sie beantragt, aber noch nicht da, sprich vor der Abgabe mit dem Finanzamt: Nur das Finanzamt darf den Betrag bis dahin schätzen.`);
    return 0;
  }
  const b = l.abschnitt("bescheinigung", `denkmal „${text}“, bescheinigung`);
  b.text("behoerde");
  const datum = b.tag("datum");
  const betrag = b.groesserNull("betrag");
  b.nur("nurDiesesObjekt", true, "Die Bescheinigung muss für genau dieses Gebäude gelten, bei Wohnungseigentum oder einem Teil des Hauses für genau diese Wohnung oder diesen Teil. Bitte dort eine eigene Bescheinigung beantragen (H 7h EStH).");
  if (datum < abgeschlossen) b.melde("Die Bescheinigung ist älter als das Ende der Arbeiten. Eine Zusage vorab ersetzt sie nicht. Bitte prüfen.");
  b.unbekannteFelder();
  return betrag;
}

/** Was für Vermietung und eigenes Haus gleich ist. `uebergang`: ab wann das Gebäude der Person gehört */
function leseMassnahme(l: HoldingLeser, jahr: number, uebergang: Tag, kostenarten: readonly Denkmalmassnahme["kostenart"][]): Denkmalmassnahme {
  const vorher = l.fehler.length;
  const art = l.auswahl("art", DENKMAL_ARTEN);
  const m: Denkmalmassnahme = {
    text: l.text("text"), art, kostenart: l.auswahl("kostenart", kostenarten), beginn: l.tag("beginn"), abgeschlossen: l.tag("abgeschlossen"), kosten: l.groesserNull("kosten"), bescheinigt: 0,
    zuschuesse: l.liste("zuschuesse", (z) => ({ jahr: z.ganzeZahl("jahr", 1990, jahr), betrag: z.groesserNull("betrag") })),
  };
  const kaufvertrag = m.kostenart === "kauf" ? l.tag("kaufvertrag") : null;
  const abstimmung = l.hat("abstimmung") && l.roh("abstimmung") !== null ? l.tag("abstimmung") : null;
  if (art === "denkmal") l.nur("schutzBesteht", true, `Das Gebäude steht nicht mehr unter Denkmalschutz. Im Jahr des Wegfalls gibt es die erhöhte Abschreibung noch, dann ist „schutzBesteht“ true. Ab dem nächsten Jahr nicht mehr (R 7i Abs. 3 EStR). ${NICHT}`);
  // Mit unlesbaren Angaben führen die Prüfungen nur in die Irre.
  if (l.fehler.length > vorher) {
    for (const feld of ["bescheinigung", "kostenNurHier"]) l.roh(feld);
    return m;
  }

  m.bescheinigt = leseBescheinigung(l, m.text, art, m.abgeschlossen);
  if (m.bescheinigt > 0 && m.kosten > m.bescheinigt) l.melde(`„kosten“ sind höher als der bescheinigte Betrag ${alsText(m.bescheinigt)}. Nur bescheinigte Kosten zählen.`);
  if (abstimmung === null) {
    l.melde(art === "denkmal"
      ? "„abstimmung“ fehlt: An welchem Tag waren die Arbeiten mit der Denkmalbehörde abgestimmt? Ohne Abstimmung vor Beginn gibt es keine Förderung (§ 7i Abs. 1 Satz 6 EStG)."
      : "„abstimmung“ fehlt: An welchem Tag hast du den Vertrag mit der Gemeinde über diese Arbeiten geschlossen oder ihr Gebot bekommen? Freiwillige Arbeiten ohne Vertrag sind nicht begünstigt (R 7h Abs. 6 EStR).");
  } else if (abstimmung >= m.beginn) {
    l.melde(art === "denkmal"
      ? `Die Arbeiten begannen am ${tagAlsText(m.beginn)}, abgestimmt waren sie erst am ${tagAlsText(abstimmung)}. Die Abstimmung muss vor dem Beginn liegen (H 7i EStH, BFH vom 26.04.2023, X R 4/21). ${NICHT}`
      : `Die Arbeiten begannen am ${tagAlsText(m.beginn)}, der Vertrag mit der Gemeinde oder ihr Gebot ist vom ${tagAlsText(abstimmung)}. Die Arbeiten müssen darauf beruhen (R 7h Abs. 6 EStR). ${NICHT}`);
  }
  if (m.abgeschlossen < m.beginn) l.melde("„abgeschlossen“ liegt vor „beginn“.");
  if (jahrVon(m.abgeschlossen) > jahr) l.melde(`Die Arbeiten sind ${jahr} noch nicht fertig. Die Förderung beginnt erst im Jahr, in dem sie fertig sind. Lass den Eintrag bis dahin weg.`);
  if (kaufvertrag !== null && m.beginn <= kaufvertrag) l.melde(`Die Arbeiten begannen nicht nach dem Kaufvertrag vom ${tagAlsText(kaufvertrag)}. Beim Kauf zählen nur Arbeiten danach. Eine Aufteilung wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);
  if (m.kostenart === "kauf" ? jahrVon(m.abgeschlossen) < jahrVon(uebergang) : m.beginn < uebergang) l.melde(`Die Arbeiten liegen vor dem Übergang am ${tagAlsText(uebergang)}${m.kostenart === "kauf" ? ", sie waren schon in einem früheren Jahr fertig" : ""}. ${NICHT}`);
  if (summe(m.zuschuesse.map((z) => z.betrag)) >= m.kosten) l.melde("Die Zuschüsse decken die Kosten ganz. Dann bleibt nichts abzuziehen, lass den Eintrag weg.");
  l.nur("kostenNurHier", true, "Diese Kosten dürfen nirgends sonst stehen, auch nicht in den Kosten des Gebäudes, bei Reparaturen oder Handwerkern. Nimm sie dort heraus und setz dann „kostenNurHier“ auf true.");
  return m;
}

/** Abschnitt „denkmal“ eines vermieteten Objekts. `kaufnahBis`: Ende der drei Jahre nach dem Kauf, null nach eigenem Bau */
export function leseMietdenkmal(kopf: HoldingLeser, jahr: number, uebergang: Tag, kaufnahBis: Tag | null): Mietdenkmal[] {
  if (!kopf.hat("denkmal")) return [];
  const w = ladeWissen("denkmal", jahr);
  const jahre = w.wert("jahreAnfang") + w.wert("jahreEnde");
  return kopf.liste("denkmal", (l) => {
    const m = leseMassnahme(l, jahr, uebergang, DENKMAL_KOSTENARTEN);
    const ende = jahrVon(m.abgeschlossen) + jahre - 1;
    if (l.fehler.length === 0 && ende < jahr) l.melde(`Die erhöhte Abschreibung endete ${ende}, nach ${jahre} Jahren. Ist alles abgezogen, lass den Eintrag weg. Ist noch ein Rest übrig, gehört er zu den Kosten des Gebäudes (§ 7h Abs. 1 Satz 5 EStG). Diesen Fall rechnet das Programm nicht. Bitte an eine Steuerberatung wenden.`);
    let kaufnahNetto: Cent | null = null;
    // Nach den drei Jahren zählen die Angaben nicht, auch wenn sie dastehen.
    for (const feld of ["erweiterung", "netto"]) l.roh(feld);
    if (m.kostenart === "herstellung" && kaufnahBis !== null && m.beginn <= kaufnahBis) {
      if (!l.hat("erweiterung")) l.melde(`„erweiterung“ fehlt: Wurde die Wohnung größer? Dann true. Sonst false, dazu „netto“: was die Arbeiten bis zum ${tagAlsText(kaufnahBis)} ohne Umsatzsteuer kosteten, nach Abzug von Zuschüssen. Sie zählen für die 15-%-Grenze (BMF-Schreiben vom 26.01.2026, Rn. 66).`);
      else if (!l.jaNein("erweiterung", false)) {
        kaufnahNetto = l.groesserNull("netto");
        if (kaufnahNetto > m.kosten) l.melde("„netto“ ist höher als „kosten“.");
      }
    }
    return { ...m, bisherAbgezogen: l.positiv("bisherAbgezogen"), kaufnahNetto };
  });
}

/** Abschnitt „denkmal“ der Einkommensteuerdatei: selbst bewohnte Gebäude */
export function leseEigenheime(l: HoldingLeser, jahr: number, zusammen: boolean): Eigenheim[] {
  const w = ladeWissen("denkmal", jahr);
  const jahre = w.wert("jahreEigen");
  const andere = l.ganzeZahl("andereGebaeude", 0, 20);
  const gebaeude = l.liste("gebaeude", (g): Eigenheim => {
    const objekt = g.text("objekt");
    const uebergang = g.tag("uebergang");
    const einzug = g.tag("einzug");
    const a = g.abschnitt("ausschluss", `denkmal „${objekt}“, ausschluss`);
    for (const [feld, text] of Object.entries(EIGENHEIM_AUSSCHLUESSE)) if (a.antwort(feld)) a.melde(`„${feld}“: ${text} ${NICHT}`);
    a.unbekannteFelder();
    const massnahmen = g.liste("massnahmen", (x) => {
      const m = leseMassnahme(x, jahr, uebergang, EIGENHEIM_KOSTENARTEN);
      const fertig = jahrVon(m.abgeschlossen);
      if (x.fehler.length === 0 && fertig + jahre - 1 < jahr) x.melde(`Der Abzug endete ${fertig + jahre - 1}, nach ${jahre} Jahren. Lass den Eintrag weg.`);
      if (m.zuschuesse.some((z) => z.jahr > fertig)) x.melde(`Ein Zuschuss wurde erst nach ${fertig} bewilligt. Wie er hier wirkt, haben wir nicht amtlich belegt gefunden. ${NICHT}`);
      const imJahr = summe(m.zuschuesse.filter((z) => z.jahr === jahr).map((z) => z.betrag));
      x.roh("zuschuesseOeffentlich");
      const oeffentlich = imJahr > 0 ? x.positiv("zuschuesseOeffentlich") : 0;
      if (oeffentlich > imJahr) x.melde(`„zuschuesseOeffentlich“ ist höher als die Zuschüsse aus ${jahr}.`);
      return { ...m, oeffentlicheZuschuesseImJahr: oeffentlich };
    });
    if (massnahmen.length === 0) g.melde("„massnahmen“ ist leer. Trag die Arbeiten ein oder lass das Gebäude weg.");
    // Wer vorher zur Miete dort wohnte, nutzt erst ab dem Übergang ein eigenes Gebäude.
    const erster = einzug > uebergang ? einzug : uebergang;
    const start = jahrVon(erster);
    const imJahr = start === jahr && erster > `${jahr}-01-01`;
    if (g.fehler.length === 0 && start > jahr) g.melde(`Du bist erst ${start} eingezogen oder Eigentümer geworden. Den Abzug gibt es nur für Jahre, in denen du im eigenen Haus wohnst. Lass das Gebäude für ${jahr} weg.`);
    const frueher = massnahmen.filter((m) => jahrVon(m.abgeschlossen) < jahr);
    if (g.fehler.length === 0 && imJahr && frueher.length > 0) g.melde(`Du bist ${jahr} eingezogen oder Eigentümer geworden, aber ${frueher.map((m) => `„${m.text}“`).join(", ")} war schon vorher fertig. Ob dann der ganze Jahresbetrag zählt, ist amtlich offen. Dafür spricht ein Urteil des Finanzgerichts Niedersachsen (06.05.2013, 9 K 279/12), die meisten Fachleute wollen nach Monaten kürzen. Lass das Jahr nicht einfach aus: Nachholen geht wohl nicht (R 10f und R 7h Abs. 3 EStR). Ab ${jahr + 1} rechnet das Programm, wenn du das ganze Jahr dort wohnst. ${NICHT}`);
    return { objekt, massnahmen, einzugImJahr: imJahr };
  });
  if (gebaeude.length === 0) l.melde("„gebaeude“ ist leer. Gibt es kein gefördertes Haus, lass „denkmal“ weg.");
  if (new Set(gebaeude.map((g) => g.objekt)).size !== gebaeude.length) l.melde("gebaeude: Ein Name steht mehrfach in der Liste. Mehrere Arbeiten an einem Haus gehören zusammen unter „massnahmen“.");
  const erlaubt = w.wert(zusammen ? "gebaeudePaar" : "gebaeudeEinzeln");
  if (gebaeude.length + andere > erlaubt) l.melde(`Den Abzug gibt es im ganzen Leben nur für ${zusammen ? `${erlaubt} Gebäude zusammen bei einem Ehepaar` : "ein Gebäude"} (§ 10f Abs. 3 EStG, BFH vom 24.05.2023, X R 22/20). Mit „andereGebaeude“ sind es ${gebaeude.length + andere}. ${NICHT}`);
  return gebaeude;
}
