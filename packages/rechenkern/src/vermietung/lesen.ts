import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { leseMietdenkmal } from "../denkmal/lesen.ts";
import { jahrDerZahlung } from "../euer/abfluss.ts";
import { type Tag, istTag, jahrVon, monatVon, plusMonate, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, leseBetrag, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { regelFuer, unbekannterStaat } from "../ausland/staaten.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { FEWO_EINNAHMEN, FEWO_KOSTEN } from "./ferienwohnung-format.ts";
import { leseEnthalten, leseFerienwohnung, leseFewoZuordnung, leseMoebel } from "./ferienwohnung-lesen.ts";
import { GEMIETET_KOSTEN, NUR_EIGENTUM, ZIMMER_FRAGT_SELBST } from "./zimmer-format.ts";
import { leseZimmer, leseZimmerZuordnung } from "./zimmer-lesen.ts";
import { mieteImZeitraum } from "./zimmer.ts";
import {
  EINNAHME_ARTEN, ERHALTUNG_ARTEN, type Geldbewegung, KOSTEN_ARTEN, VERMIETUNG_AUSSCHLUESSE, VERMIETUNG_FORMAT, type Kaufnah, type MietEinnahmeArt, type MietKostenArt, type Vermietung, ZUORDNUNGEN, type Zuordnung,
} from "./format.ts";

export const NICHT_NUR_GAESTE = "Zinsen und Kosten der Finanzierung gehören zur ganzen Wohnung, nicht nur zu den Gästen. Nimm „zuordnung“: \"wohnung\" oder \"haus\" (BMF-Schreiben vom 08.10.2004, Rn. 40).";

/** `vonGaesten`: Zahlungen von Feriengästen sind nicht regelmäßig, die 10-Tage-Regel gilt für sie nicht.
 * Betrag mit Tag der Zahlung oder ein fester Betrag für mehrere Monate. Zählt die Zahlung zu einem anderen Jahr, ist der Betrag 0. */
export function leseGeld<A extends string>(l: HoldingLeser, arten: readonly A[], jahr: number, tage: number, hinweise: string[], vonGaesten = false): Geldbewegung<A> {
  const text = l.text("text");
  const art = l.auswahl("art", arten);
  // Nur bei der Abrechnung der Nebenkosten fließt regelmäßig Geld an den Mieter zurück.
  const cent = art === "nebenkosten-abrechnung" ? l.betrag("betrag") : l.groesserNull("betrag");
  if (l.hat("vonMonat") || l.hat("bisMonat")) {
    const von = l.ganzeZahl("vonMonat", 1, 12);
    const bis = l.ganzeZahl("bisMonat", 1, 12);
    if (bis < von) l.melde("„bisMonat“ liegt vor „vonMonat“.");
    if (l.hat("datum") || l.hat("gehoertZuJahr") || l.hat("faelligkeit")) l.melde("„vonMonat“ und „bisMonat“ gehen nicht zusammen mit „datum“, „gehoertZuJahr“ oder „faelligkeit“.");
    return { text, art, betrag: cent * Math.max(0, bis - von + 1) };
  }
  const datum = l.tag("datum");
  const regelmaessig = l.hat("gehoertZuJahr") || l.hat("faelligkeit");
  const gast = vonGaesten && art === "miete";
  if (gast && regelmaessig) l.melde("„gehoertZuJahr“ und „faelligkeit“ gelten nur für regelmäßige Zahlungen, nicht für Zahlungen von Gästen.");
  const w = regelmaessig ? { gehoertZuJahr: l.ganzeZahl("gehoertZuJahr", jahr - 1, jahr + 1), faelligkeit: l.tag("faelligkeit") } : null;
  if (w === null && jahrVon(datum) !== jahr) l.melde(`„datum“ liegt nicht in ${jahr}. ${gast ? "Zieht das Portal das Geld in deinem Auftrag ein, gehört dort der Tag hin, an dem der Gast bezahlt hat, nicht der Tag der Auszahlung (R 11 EStR). Liegt auch der in einem anderen Jahr, gehört die Einnahme in die Datei für jenes Jahr." : "Regelmäßige Zahlungen kurz vor oder nach dem Jahreswechsel brauchen „gehoertZuJahr“ und „faelligkeit“."}`);
  if (l.fehler.length > 0) return { text, art, betrag: 0 };
  const zu = jahrDerZahlung(text, datum, w, tage);
  if (zu.hinweis) hinweise.push(zu.hinweis);
  else if (zu.jahr !== jahr) hinweise.push(`„${text}“ zählt nicht für ${jahr}, sondern für ${zu.jahr}.`);
  return { text, art, betrag: zu.jahr === jahr ? cent : 0 };
}

function leseGebaeude(l: HoldingLeser, jahr: number, wissen: Wissen, ganz: boolean, zuordnung: (l: HoldingLeser) => Zuordnung): Vermietung["gebaeude"] {
  const erwerb = l.auswahl("erwerb", ["kauf", "bau"] as const);
  const fertigstellungsjahr = l.ganzeZahl("fertigstellungsjahr", 1000, jahr);
  const uebergang = l.tag("uebergang");
  const gebaeudekosten = l.groesserNull("gebaeudekosten");
  const bodenkosten = l.positiv("bodenkosten");
  const abschreibung = l.auswahl("abschreibung", ["linear", "degressiv"] as const);
  const bisherAbgeschrieben = l.positiv("bisherAbgeschrieben");
  const kaufjahr = jahrVon(uebergang);
  if (kaufjahr > jahr) l.melde(`„uebergang“ liegt nach ${jahr}. Kosten vor dem Kauf oder der Fertigstellung werden nicht unterstützt.`);
  if (erwerb === "bau" && fertigstellungsjahr !== kaufjahr) l.melde("Beim eigenen Bau ist „uebergang“ der Tag der Fertigstellung. Das Jahr passt nicht zu „fertigstellungsjahr“.");
  if (erwerb === "kauf" && fertigstellungsjahr > kaufjahr) l.melde("Das Gebäude wurde erst nach dem Übergang fertig. Kauf eines unfertigen Gebäudes wird nicht unterstützt.");
  if (kaufjahr === jahr && bisherAbgeschrieben !== 0) l.melde(`Die Abschreibung beginnt erst ${jahr}. „bisherAbgeschrieben“ muss "0,00" sein.`);

  if (abschreibung === "degressiv") {
    const stichtag = l.tag("baubeginnOderKaufvertrag");
    const zahl = Number(stichtag.replaceAll("-", ""));
    if (zahl <= wissen.wert("degressivNach") || zahl >= wissen.wert("degressivVor")) l.melde("Die degressive Abschreibung gibt es nur, wenn Baubeginn (eigener Bau) oder Kaufvertrag (Kauf) nach dem 30.09.2023 und vor dem 01.10.2029 liegen (§ 7 Abs. 5a EStG).");
    if (erwerb === "kauf" && kaufjahr !== fertigstellungsjahr) l.melde("Die degressive Abschreibung gibt es beim Kauf nur, wenn die Wohnung bis zum Ende des Jahres der Fertigstellung gekauft wurde (§ 7 Abs. 5a EStG).");
    if (stichtag > uebergang) l.melde("„baubeginnOderKaufvertrag“ liegt nach „uebergang“.");
  }
  const nachtraeglich = l.liste("nachtraeglicheKosten", (n) => {
    const eintrag = { text: n.text("text"), jahr: n.ganzeZahl("jahr", Math.min(kaufjahr, jahr), jahr), betrag: n.groesserNull("betrag"), kaufnah: n.antwort("kaufnah"), arbeiten: null as Kaufnah | null };
    const z = zuordnung(n);
    if (!ganz && z === "vermietet") n.melde("Nachträgliche Kosten nur für den vermieteten Teil werden nicht unterstützt, wenn du einen Teil selbst nutzt. Sie brauchen eine eigene Abschreibung.");
    if (eintrag.kaufnah && erwerb !== "kauf") n.melde("„kaufnah“ gibt es nur nach einem Kauf.");
    const fragen = !eintrag.kaufnah && erwerb === "kauf" && (kannKaufnahSein(uebergang, eintrag.jahr, wissen) || n.hat("erweiterung"));
    if (fragen && !n.hat("erweiterung")) n.melde("„erweiterung“ fehlt: Wurde die Wohnung größer, z. B. durch Anbau oder Ausbau des Dachs? Dann true. Sonst false, dazu „leistung“ und „netto“. Auch Arbeiten, die die Wohnung deutlich besser machen, zählen für die 15-%-Grenze (§ 6 Abs. 1 Nr. 1a EStG).");
    else if (eintrag.kaufnah || fragen && !n.jaNein("erweiterung", false)) {
      eintrag.arbeiten = { text: eintrag.text, leistung: n.tag("leistung"), netto: n.groesserNull("netto"), zuordnung: z };
      if (eintrag.arbeiten.netto > eintrag.betrag) n.melde("„netto“ ist höher als „betrag“.");
    }
    return eintrag;
  });
  if (abschreibung === "degressiv" && nachtraeglich.length > 0) l.melde("Nachträgliche Kosten bei degressiver Abschreibung werden nicht unterstützt: Wie weiter abzuschreiben ist, haben wir nicht amtlich belegt gefunden.");
  l.unbekannteFelder();
  return { erwerb, fertigstellungsjahr, uebergang, gebaeudekosten, bodenkosten, abschreibung, bisherAbgeschrieben, nachtraeglich };
}

/** Liest und prüft die Vermietungsdatei. Bei jedem Fehler wird abgebrochen. `gemeinsam`: Sie gehört zu einer Feststellungsdatei, „miteigentum“ ist dann erlaubt. */
export function leseVermietung(json: string, { gemeinsam = false } = {}): Vermietung {
  const daten = leseJson(json);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Vermietungsdatei muss ein JSON-Objekt enthalten.");
  if (daten["format"] !== VERMIETUNG_FORMAT) throw new SteuernFehler(`Vermietungsdatei: Unbekanntes Format „${String(daten["format"])}“. Erwartet wird "format": "${VERMIETUNG_FORMAT}".`);
  const fehler: string[] = [];
  const kopf = new HoldingLeser(daten, "Vermietungsdatei", fehler);
  kopf.roh("format");
  const jahr = kopf.ganzeZahl("jahr", 2000, 2100);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const v = leseObjekt(kopf, jahr, true, gemeinsam);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return v;
}

/** Ein Objekt mit allen Angaben. Fehler sammelt `kopf`. Gehört es einem Ehepaar, steht „miteigentum“ nicht in der Datei. */
export function leseObjekt(kopf: HoldingLeser, jahr: number, mitMiteigentum: boolean, gemeinsam = false): Vermietung {
  const { fehler } = kopf;
  const wissen = ladeWissen("vermietung", jahr);
  const tage = wissen.wert("kurzeZeitTage");

  const zimmerRoh = kopf.roh("zimmer");
  const gemietet = istObjekt(zimmerRoh) && zimmerRoh["wohnung"] === "gemietet";
  const ausschluss = kopf.abschnitt("ausschluss");
  for (const [feld, text] of Object.entries(VERMIETUNG_AUSSCHLUESSE)) {
    if (feld === "miteigentum" && !mitMiteigentum) continue;
    if (!ausschluss.hat(feld) && ((gemietet && NUR_EIGENTUM.has(feld)) || (istObjekt(zimmerRoh) && ZIMMER_FRAGT_SELBST.has(feld)))) continue;
    if (!ausschluss.antwort(feld) || (gemeinsam && feld === "miteigentum")) continue;
    ausschluss.melde(`„${feld}“: ${text} ${feld === "miteigentum" ? "Sonst rechnet der Befehl „feststellung“ Überschuss und Anteile, diese Datei hängst du dort mit --anlage an." : "Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden."}`);
  }
  ausschluss.unbekannteFelder();

  const f = kopf.abschnitt("wohnflaeche");
  const flaeche = { gesamt: f.groesserNull("gesamt"), vermietet: f.groesserNull("vermietet") };
  if (flaeche.vermietet > flaeche.gesamt) f.melde("„vermietet“ ist größer als „gesamt“.");
  f.unbekannteFelder();
  const ganz = flaeche.vermietet === flaeche.gesamt;
  // Der Übergang steht im Gebäude, das erst später gelesen wird. Fehler darin meldet es selbst.
  const gebaeudeRoh = kopf.roh("gebaeude");
  const uebergangRoh = istObjekt(gebaeudeRoh) ? gebaeudeRoh["uebergang"] : null;
  const uebergangTag = typeof uebergangRoh === "string" && istTag(uebergangRoh) && jahrVon(uebergangRoh) <= jahr ? uebergangRoh : null;
  const zimmerLeser = kopf.hat("zimmer") ? kopf.abschnitt("zimmer") : null;
  const zimmer = zimmerLeser && leseZimmer(zimmerLeser, jahr, flaeche, uebergangTag, { mitGaesten: kopf.hat("ferienwohnung"), paar: !mitMiteigentum });
  const ferienwohnung = kopf.hat("ferienwohnung") ? leseFerienwohnung(kopf.abschnitt("ferienwohnung"), jahr, uebergangTag ?? tag(jahr, 1, 1), ganz, gemeinsam, wissen, zimmer && { zeit: zimmer, zuordnung: leseZimmerZuordnung }) : null;
  if (zimmerLeser && zimmer) {
    if (!ferienwohnung) zimmer.moebel = zimmerLeser.liste("moebel", (m) => leseMoebel(m, jahr, false, leseZimmerZuordnung, wissen));
    else if (zimmerLeser.hat("moebel")) zimmerLeser.melde("„moebel“ steht bei Gästen unter „ferienwohnung“, nicht hier.");
    zimmerLeser.unbekannteFelder();
  }
  const zuordnung = (l: HoldingLeser): Zuordnung => {
    if (zimmer) return leseZimmerZuordnung(l);
    if (ferienwohnung) return leseFewoZuordnung(l, ferienwohnung, ganz);
    if (!ganz) return l.auswahl("zuordnung", ZUORDNUNGEN);
    if (l.hat("zuordnung")) l.auswahl("zuordnung", ZUORDNUNGEN);
    return "vermietet";
  };

  const hinweise: string[] = [];
  const objekt = kopf.text("objekt");
  const eigentumswohnung = gemietet && !kopf.hat("eigentumswohnung") ? false : kopf.antwort("eigentumswohnung");
  const staat = kopf.hat("staat") ? kopf.text("staat") : null;
  const regel = staat ? regelFuer(staat, jahr) : null;
  if (staat === "Deutschland") kopf.melde("„staat“ gibt es nur für Objekte im Ausland. Lass das Feld weg.");
  else if (staat && regel === null) kopf.melde(unbekannterStaat(staat, jahr));
  else if (staat && gemeinsam) kopf.melde("„staat“: Eine gemeinsame Vermietung im Ausland mit eigener Feststellungserklärung wird nicht unterstützt. Bitte an eine Steuerberatung wenden.");
  if (gemietet && kopf.hat("gebaeude")) kopf.melde("„gebaeude“ gibt es nur, wenn dir die Wohnung gehört. Bei einer gemieteten Wohnung zählt deine Miete, unter „ausgaben“ mit „art“: \"wohnungsmiete\".");
  const gebaeude: Vermietung["gebaeude"] = gemietet
    ? { erwerb: "bau", fertigstellungsjahr: jahr, uebergang: tag(jahr, 1, 1), gebaeudekosten: 0, bodenkosten: 0, abschreibung: "linear", bisherAbgeschrieben: 0, nachtraeglich: [] }
    : leseGebaeude(kopf.abschnitt("gebaeude"), jahr, wissen, ganz, zuordnung);
  /** Diese Listen darf weglassen, wer zur Miete wohnt. */
  const nurEigentum = <T>(feld: string, lies: (l: HoldingLeser) => T): T[] => {
    if (!gemietet) return kopf.liste(feld, lies);
    const roh = kopf.hat(feld) ? kopf.roh(feld) : [];
    if (!Array.isArray(roh) || roh.length > 0) kopf.melde(`„${feld}“ gibt es nur, wenn dir die Wohnung gehört. Hast du als Mieter Reparaturen bezahlt, gehören sie unter „ausgaben“ mit „art“: "sonstige".`);
    return [];
  };
  /** Kosten der ganzen Wohnung zählen nur für die Zeit der Vermietung. */
  const pruefeMonate = (l: HoldingLeser): void => {
    if (!zimmer || !l.hat("vonMonat") || !l.hat("bisMonat")) return;
    const [von, bis] = [Number(l.roh("vonMonat")), Number(l.roh("bisMonat"))];
    if (von < monatVon(zimmer.von) || bis > monatVon(zimmer.bis)) l.melde(`„vonMonat“ und „bisMonat“ liegen außerhalb der Vermietung vom ${tagAlsText(zimmer.von)} bis ${tagAlsText(zimmer.bis)}. Kosten zählen nur für diese Zeit.`);
  };
  const enthalten = ferienwohnung?.umsatzsteuer === "regelbesteuert" ? ferienwohnung.enthalten : null;
  /** Steuer in einem Betrag. Zahlungen für mehrere Monate nennen sie je Monat, Beträge eines anderen Jahres zählen nicht. */
  const steuerIn = (l: HoldingLeser, feld: "umsatzsteuer" | "vorsteuer", betrag: Cent): Cent => {
    if (!l.hat(feld)) {
      l.melde(`„${feld}“ fehlt: ${feld === "umsatzsteuer" ? "Wie viel Umsatzsteuer steckt in diesem Betrag?" : "Wie viel davon ziehst du als Vorsteuer ab?"} Keine: "0,00".`);
      return 0;
    }
    const einzeln = leseBetrag(String(l.roh("betrag"))) ?? 0;
    return einzeln <= 0 ? 0 : leseEnthalten(l, feld, einzeln) * (betrag / einzeln);
  };
  const einnahme = (l: HoldingLeser): Vermietung["einnahmen"][number] => {
    if (!ferienwohnung) return leseGeld(l, EINNAHME_ARTEN, jahr, tage, hinweise);
    const e = leseGeld<MietEinnahmeArt>(l, FEWO_EINNAHMEN, jahr, tage, hinweise, true);
    if (!enthalten) {
      if (e.art === "umsatzsteuer-erstattet") l.melde("„umsatzsteuer-erstattet“ gibt es nur bei normaler Umsatzsteuer. Als Kleinunternehmer bekommst du keine Vorsteuer zurück.");
      return e;
    }
    if (e.art === "umsatzsteuer-erstattet") return e;
    const steuer = steuerIn(l, "umsatzsteuer", e.betrag);
    enthalten.vereinnahmt += steuer;
    return { ...e, betrag: e.betrag - steuer };
  };
  const pruefeGanzeWohnung = (l: HoldingLeser, art: MietKostenArt, z: Zuordnung): void => {
    if (["wohnungsmiete", "schuldzinsen", "finanzierung"].includes(art) && z !== "gemeinsam") l.melde(`„${art}“ gehört zur ganzen Wohnung. Nimm „zuordnung“: "wohnung".`);
  };
  const ausgabe = (l: HoldingLeser): Vermietung["ausgaben"][number] => {
    pruefeMonate(l);
    const arten: readonly MietKostenArt[] = gemietet ? [...GEMIETET_KOSTEN, ...(ferienwohnung ? ["umsatzsteuer-gezahlt"] as const : [])] : ferienwohnung ? FEWO_KOSTEN : KOSTEN_ARTEN;
    const a = leseGeld(l, arten, jahr, tage, hinweise);
    if (zimmer && a.art === "wohnungsmiete" && l.hat("vonMonat") && l.fehler.length === 0) {
      const [von, bis] = [Number(l.roh("vonMonat")), Number(l.roh("bisMonat"))];
      const betrag = mieteImZeitraum(zimmer, jahr, a.betrag / (bis - von + 1), von, bis);
      if (betrag < a.betrag) hinweise.push(`„${a.text}“: Im ersten oder letzten Monat zählen nur die Tage der Vermietung, zusammen ${alsText(betrag)} statt ${alsText(a.betrag)}.`);
      a.betrag = betrag;
    }
    if (!ferienwohnung) {
      const z = zuordnung(l);
      if (zimmer) pruefeGanzeWohnung(l, a.art, z);
      return { ...a, zuordnung: z };
    }
    // Steuer auf Umsätze gehört immer zur Vermietung.
    if (a.art === "umsatzsteuer-gezahlt") return { ...a, zuordnung: "vermietet" };
    const z = zuordnung(l);
    if (zimmer) pruefeGanzeWohnung(l, a.art, z);
    const geteilt = !zimmer && ferienwohnung.zeitanteil.zaehler < ferienwohnung.zeitanteil.nenner;
    if (geteilt && z === "vermietet" && (a.art === "schuldzinsen" || a.art === "finanzierung")) l.melde(NICHT_NUR_GAESTE);
    if (enthalten) enthalten.vorsteuer += steuerIn(l, "vorsteuer", a.betrag);
    return { ...a, zuordnung: z };
  };
  const v: Vermietung = {
    jahr, flaeche, hinweise, objekt, staat, eigentumswohnung, gebaeude,
    wohnungen: kopf.liste("wohnungen", (l) => ({ name: l.text("name"), vereinbart: l.groesserNull("vereinbarteWarmmiete"), ortsueblich: l.groesserNull("ortsueblicheWarmmiete"), angehoerige: l.antwort("angehoerige") })),
    einnahmen: kopf.liste("einnahmen", einnahme),
    ausgaben: kopf.liste("ausgaben", ausgabe),
    fahrten: kopf.liste("fahrten", (l) => {
      const fahrt = { text: l.text("text"), datum: l.tag("datum"), kilometer: l.ganzeZahl("kilometer", 1, 5000), zuordnung: zuordnung(l) };
      if (jahrVon(fahrt.datum) !== jahr) l.melde(`„datum“ liegt nicht in ${jahr}.`);
      return fahrt;
    }),
    erhaltung: nurEigentum("erhaltung", (l) => {
      const e = {
        text: l.text("text"), art: l.auswahl("art", ERHALTUNG_ARTEN), bezahlt: l.tag("bezahlt"), leistung: l.tag("leistung"), betrag: l.groesserNull("betrag"), netto: l.groesserNull("netto"),
        zuordnung: zuordnung(l), verteilenAufJahre: l.ganzeZahl("verteilenAufJahre", 1, wissen.wert("verteilungHoechstens")),
      };
      if (jahrVon(e.bezahlt) !== jahr) l.melde(`„bezahlt“ liegt nicht in ${jahr}. Es zählt der Tag der Zahlung.`);
      if (e.netto > e.betrag) l.melde("„netto“ ist höher als „betrag“.");
      if (enthalten) {
        const vorsteuer = l.positiv("vorsteuer");
        if (vorsteuer > e.betrag - e.netto) l.melde("„vorsteuer“ ist höher als der Unterschied zwischen „betrag“ und „netto“.");
        enthalten.vorsteuer += vorsteuer;
      }
      return e;
    }),
    weitereArbeiten: nurEigentum("weitereArbeiten", (l) => ({ text: l.text("text"), leistung: l.tag("leistung"), netto: l.groesserNull("netto"), zuordnung: zuordnung(l) })),
    erhaltungFrueher: nurEigentum("erhaltungFrueher", (l) => {
      const e = { jahr: l.ganzeZahl("jahr", jahr - wissen.wert("verteilungHoechstens") + 1, jahr - 1), betrag: l.groesserNull("betrag"), jahre: l.ganzeZahl("jahre", wissen.wert("verteilungMindestens"), wissen.wert("verteilungHoechstens")), netto: 0 };
      const netto = l.hat("netto") ? l.positiv("netto") : null;
      if (netto !== null && netto > e.betrag) l.melde("„netto“ ist höher als „betrag“.");
      // Lange nach dem Kauf zählt die Angabe nicht, auch wenn sie dasteht.
      if (gebaeude.erwerb === "kauf" && kannKaufnahSein(gebaeude.uebergang, e.jahr, wissen)) {
        if (netto !== null) e.netto = netto;
        else l.melde(`„netto“ fehlt: Was kosteten diese Arbeiten ohne Umsatzsteuer, soweit sie bis zum ${tagAlsText(endeKaufnah(gebaeude.uebergang, wissen))} gemacht wurden? Sie zählen für die 15-%-Grenze. Ohne jährliche Wartung und später entstandene Schäden, bei keinen anderen Arbeiten "0,00". Stehen sie schon unter „weitereArbeiten“, nimm sie dort heraus.`);
      }
      if (e.jahr + e.jahre <= jahr) l.melde(`Die Verteilung aus ${e.jahr} endete schon ${e.jahr + e.jahre - 1}. Lass den Eintrag weg.`);
      return e;
    }),
    denkmal: leseMietdenkmal(kopf, jahr, gebaeude.uebergang, gebaeude.erwerb === "kauf" ? endeKaufnah(gebaeude.uebergang, wissen) : null),
    ferienwohnung,
    zimmer,
  };
  kopf.unbekannteFelder();
  if (regel && !regel.eu && gebaeude.abschreibung === "degressiv") fehler.push("gebaeude: Die degressive Abschreibung gibt es nur für Gebäude in der EU und im EWR (§ 7 Abs. 5a EStG). Nimm „linear“.");

  if (v.denkmal.length > 0) {
    const nicht = "Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.";
    if (staat) kopf.melde("„denkmal“: Die erhöhte Abschreibung gibt es nur für Gebäude in Deutschland (§§ 7h und 7i EStG).");
    if (gemeinsam) kopf.melde(`„denkmal“: Erhöhte Abschreibung bei einer gemeinsamen Vermietung mit eigener Feststellungserklärung. ${nicht}`);
    if (gebaeude.abschreibung === "degressiv") kopf.melde(`„denkmal“: Erhöhte Abschreibung zusammen mit degressiver Abschreibung. ${nicht}`);
  }

  if (zimmer) {
    const nicht = "Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.";
    if (v.wohnungen.length > 0) kopf.melde("„wohnungen“ muss bei einem Zimmer leer sein: []. Der Vergleich mit der ortsüblichen Miete gilt für ganze Wohnungen.");
    if (staat) kopf.melde(`„zimmer“: Ein Zimmer im Ausland. ${nicht}`);
    if (gemeinsam) kopf.melde(`„zimmer“: Ein Zimmer in einer Wohnung, die mehreren gehört, mit eigener Feststellungserklärung. ${nicht}`);
    const belegt = summe(zimmer.belegung.map((b) => b.tage));
    if (ferienwohnung && belegt !== ferienwohnung.tage.vermietet) kopf.melde(`zimmer: „belegung“ hat ${belegt} Tage, unter „nutzung“ stehen ${ferienwohnung.tage.vermietet} vermietete. Beides muss gleich sein: Trag für jeden vermieteten Tag ein, wie viele Gäste da waren.`);
    if (!ferienwohnung && belegt === 0 && v.einnahmen.some((e) => e.art === "miete" && e.betrag > 0)) kopf.melde("zimmer: „belegung“ ist leer, es gibt aber Miete. Trag ein, an wie vielen Tagen Mieter da waren. Miete für frühere Jahre hat die „art“ „miete-frueherer-jahre“.");
    if (v.denkmal.length > 0) kopf.melde(`„zimmer“: Erhöhte Abschreibung als Denkmal oder im Sanierungsgebiet. ${nicht}`);
    if (gebaeude.abschreibung === "degressiv") kopf.melde(`„zimmer“: Degressive Abschreibung. ${nicht}`);
    if (gebaeude.nachtraeglich.some((n) => n.kaufnah)) kopf.melde(`„zimmer“: Arbeiten, die wegen der 15-%-Grenze über die Abschreibung laufen. ${nicht}`);
    const moebel = ferienwohnung?.moebel ?? zimmer.moebel;
    if (zimmer.bis < tag(jahr, 12, 31) && moebel.some((m) => m.nutzungsdauerJahre !== null)) kopf.melde(`„moebel“: Die Vermietung endete am ${tagAlsText(zimmer.bis)}, es gibt aber Möbel, die noch abgeschrieben werden. Was danach mit ihnen geschieht, rechnet das Programm nicht. ${nicht}`);
    if (zimmer.von > tag(jahr, 1, 1) && moebel.some((m) => jahrVon(m.angeschafft) < jahr)) kopf.melde(`„moebel“: Die Vermietung begann erst am ${tagAlsText(zimmer.von)}, die Möbel sind älter. ${nicht}`);
  }

  if (ferienwohnung) {
    const nicht = "Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.";
    ferienwohnung.enthalten.vorsteuer += summe(ferienwohnung.moebel.map((m) => m.vorsteuer));
    if (v.wohnungen.length > 0) kopf.melde("„wohnungen“ muss bei einer Ferienwohnung leer sein: []. Der Vergleich mit der ortsüblichen Miete gilt für dauerhafte Vermietung.");
    if (staat) kopf.melde(`„ferienwohnung“: Eine Ferienwohnung im Ausland. ${nicht}`);
    if (v.denkmal.length > 0) kopf.melde(`„ferienwohnung“: Erhöhte Abschreibung als Denkmal oder im Sanierungsgebiet. ${nicht}`);
    if (gebaeude.abschreibung === "degressiv") kopf.melde("„ferienwohnung“: Die degressive Abschreibung gibt es nur für Gebäude, die Wohnzwecken dienen. Eine Ferienwohnung zählt nicht dazu (R 7.2 Abs. 1 EStR, H 7.2 EStH). Nimm „linear“.");
    if (v.erhaltung.some((e) => e.verteilenAufJahre > 1) || v.erhaltungFrueher.length > 0) kopf.melde("„ferienwohnung“: Reparaturen auf mehrere Jahre verteilen geht nur, wenn das Gebäude überwiegend Wohnzwecken dient (§ 82b EStDV). Eine Ferienwohnung zählt nicht dazu (R 7.2 Abs. 1 EStR, H 7.2 EStH). Liegt sie in einem Haus, das sonst bewohnt wird, oder wurde früher verteilt, frag eine Steuerberatung.");
  }

  const { uebergang } = v.gebaeude;
  const vorher = (wo: string, text: string, leistung: string): void => {
    if (leistung < uebergang) fehler.push(`${wo} „${text}“: Die Arbeiten liegen vor dem Übergang der Wohnung. Das wird nicht unterstützt.`);
  };
  v.erhaltung.forEach((e) => vorher("erhaltung", e.text, e.leistung));
  v.weitereArbeiten.forEach((e) => vorher("weitereArbeiten", e.text, e.leistung));
  v.gebaeude.nachtraeglich.forEach((n) => n.arbeiten && vorher("nachtraeglicheKosten", n.text, n.arbeiten.leistung));
  const verteilt = new Set(v.erhaltung.map((e) => e.verteilenAufJahre).filter((n) => n > 1));
  if (verteilt.size > 1) fehler.push("erhaltung: Alle Reparaturen, die du verteilst, brauchen für ein Jahr dieselbe Zahl in „verteilenAufJahre“ (R 21.1 Abs. 6 EStR).");
  const jahre = v.erhaltungFrueher.map((e) => e.jahr);
  if (new Set(jahre).size !== jahre.length) fehler.push("erhaltungFrueher: Ein Jahr steht mehrfach in der Liste. Zähle die Beträge eines Jahres zusammen.");
  if (jahre.some((j) => j < jahrVon(uebergang))) fehler.push("erhaltungFrueher: Ein Eintrag liegt vor dem Jahr des Übergangs.");
  if (!ferienwohnung && !zimmer && v.wohnungen.length === 0 && v.einnahmen.length > 0) fehler.push("„wohnungen“ ist leer, es gibt aber Einnahmen. Trag jede vermietete Wohnung ein.");
  if (new Set(v.wohnungen.map((w) => w.angehoerige)).size > 1) fehler.push("wohnungen: Ein Teil ist an Angehörige vermietet, ein Teil an andere. Das wird nicht unterstützt, weil die Einnahmen in verschiedene Zeilen gehören.");
  return v;
}

/** Letzter Tag, an dem Arbeiten noch für die 15-%-Grenze zählen */
export const endeKaufnah = (uebergang: Tag, wissen: Wissen): Tag => plusMonate(uebergang, 12 * wissen.wert("kaufnahJahre"));

/** Können Kosten dieses Jahres Arbeiten aus den drei Jahren betreffen? Ein Jahr Luft, weil Rechnung und Zahlung später kommen können. */
const kannKaufnahSein = (uebergang: Tag, jahr: number, wissen: Wissen): boolean => jahr <= jahrVon(endeKaufnah(uebergang, wissen)) + 1;
