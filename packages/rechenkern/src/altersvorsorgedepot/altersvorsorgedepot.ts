import { abgeltungsteuer } from "../aktienvergleich/aktienvergleich.ts";
import { type Cent, anteil, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT } from "../holding/format.ts";
import { vomHundert } from "../holding/steuern.ts";
import { ALTERSVORSORGE_NICHT_UNTERSTUETZT } from "./format.ts";
import { leseAltersvorsorge, vollendetZuBeginn } from "./lesen.ts";

const HUNDERT = 100 * EIN_PROZENT;
const wachse = (wert: Cent, satz: number): Cent => anteil(wert, HUNDERT + satz, HUNDERT);

export interface Zulage { grundzulageCent: Cent; bonusCent: Cent; kinderzulageCent: Cent }

export function berechneZulage(beitrag: Cent, kinder: number, bonus: boolean, w: Wissen): Zulage {
  if (beitrag < w.wert("mindesteigenbeitrag")) return { grundzulageCent: 0, bonusCent: 0, kinderzulageCent: 0 };
  const gefoerdert = Math.min(beitrag, w.wert("foerderhoechstbetrag"));
  const ersteStufe = Math.min(gefoerdert, w.wert("ersteStufeBis"));
  return {
    grundzulageCent: vomHundert(ersteStufe, w.wert("ersteStufeSatz")) + vomHundert(gefoerdert - ersteStufe, w.wert("zweiteStufeSatz")),
    bonusCent: bonus ? w.wert("bonusUnter25") : 0,
    kinderzulageCent: kinder * Math.min(gefoerdert, w.wert("kinderzulageHoechstens")),
  };
}

/** Was das Finanzamt zusätzlich zur Zulage erstattet (§ 10a Abs. 2 EStG). Der Bonus bleibt dabei außer Betracht. */
export function zusaetzlicherSteuervorteil(beitrag: Cent, zulage: Zulage, steuersatz: number): Cent {
  const anspruch = zulage.grundzulageCent + zulage.kinderzulageCent;
  return Math.max(anteil(beitrag + anspruch, steuersatz, HUNDERT) - anspruch, 0);
}

/** Normales Depot mit Fonds. Verkauft wird zuerst, was zuerst gekauft wurde (§ 20 Abs. 4 Satz 7 EStG). */
class Depot {
  private posten: { kosten: Cent; wert: Cent }[] = [];
  private verlust = 0;
  private readonly frei: number;
  private readonly pauschbetrag: Cent;
  private readonly w: Wissen;
  constructor(frei: number, pauschbetrag: Cent, w: Wissen) {
    this.frei = frei;
    this.pauschbetrag = pauschbetrag;
    this.w = w;
  }
  get wert(): Cent { return summe(this.posten.map((p) => p.wert)); }
  kaufe(betrag: Cent): void { if (betrag > 0) this.posten.push({ kosten: betrag, wert: betrag }); }
  wachse(satz: number): void { for (const p of this.posten) p.wert = wachse(p.wert, satz); }
  /** Liefert die Steuer auf den Verkauf. */
  verkaufe(betrag: Cent): Cent {
    let offen = betrag;
    let gewinn = 0;
    while (offen > 0 && this.posten.length > 0) {
      const p = this.posten[0]!;
      const teil = Math.min(offen, p.wert);
      const kosten = teil === p.wert ? p.kosten : anteil(p.kosten, teil, p.wert);
      gewinn += teil - kosten;
      p.wert -= teil;
      p.kosten -= kosten;
      offen -= teil;
      if (p.wert === 0) this.posten.shift();
    }
    const steuerbar = gewinn - Math.sign(gewinn) * vomHundert(Math.abs(gewinn), this.frei) - this.verlust;
    this.verlust = Math.max(-steuerbar, 0);
    return abgeltungsteuer(steuerbar, this.pauschbetrag, this.w);
  }
}

export interface Ansparjahr extends Zulage {
  jahr: number;
  beitragCent: Cent;
  steuervorteilCent: Cent;
  vorsorgedepotCent: Cent;
  normalesDepotCent: Cent;
}

export interface Auszahlungsjahr {
  jahr: number;
  vorsorge: { auszahlungCent: Cent; steuerCent: Cent; ausSteuervorteilCent: Cent; nettoCent: Cent };
  normal: { auszahlungCent: Cent; steuerCent: Cent; nettoCent: Cent };
}

export interface Altersvorsorgevergleich {
  art: "altersvorsorgedepot";
  name: string;
  von: number;
  auszahlungVon: number;
  auszahlungBis: number;
  ansparen: Ansparjahr[];
  auszahlung: Auszahlungsjahr[];
  beitraegeCent: Cent;
  zulagenCent: Cent;
  steuervorteilCent: Cent;
  vorsorge: { kapitalCent: Cent; depotAusSteuervorteilCent: Cent; steuernCent: Cent; nettoCent: Cent };
  normal: { kapitalCent: Cent; steuernCent: Cent; nettoCent: Cent };
  annahmen: string[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
  quellen: Quelle[];
}

export function berechneAltersvorsorgedepot(inhalt: string): Altersvorsorgevergleich {
  const d = leseAltersvorsorge(inhalt);
  const w = ladeWissen("altersvorsorgedepot", d.startjahr);
  const frei = d.aktienfonds ? w.wert("teilfreistellungAktienfonds") : 0;
  const normal = new Depot(frei, d.freierPauschbetrag, w);
  const erstattung = new Depot(frei, d.freierPauschbetrag, w);
  let kapital = 0;
  let bonusOffen = !d.bonusSchonErhalten;

  const ansparen: Ansparjahr[] = [];
  for (let jahr = d.startjahr; jahr < d.auszahlungVon; jahr++) {
    const bonus = bonusOffen && vollendetZuBeginn(d.geburtstag, jahr) < w.wert("bonusAltersgrenze");
    const zulage = berechneZulage(d.beitrag, d.kinder.filter((k) => k.von <= jahr && jahr <= k.bis).length, bonus, w);
    if (zulage.bonusCent > 0) bonusOffen = false;
    const steuervorteil = zusaetzlicherSteuervorteil(d.beitrag, zulage, d.steuersatzHeute);
    normal.kaufe(d.beitrag);
    normal.wachse(d.renditeAnsparen - d.kostenNormalesDepot);
    erstattung.wachse(d.renditeAnsparen - d.kostenNormalesDepot);
    erstattung.kaufe(steuervorteil);
    kapital = summe([wachse(kapital + d.beitrag, d.renditeAnsparen - d.kostenVorsorgedepot), zulage.grundzulageCent, zulage.bonusCent, zulage.kinderzulageCent]);
    ansparen.push({ jahr, beitragCent: d.beitrag, ...zulage, steuervorteilCent: steuervorteil, vorsorgedepotCent: kapital, normalesDepotCent: normal.wert });
  }

  const beginn = { kapital, erstattung: erstattung.wert, normal: normal.wert };
  const auszahlung: Auszahlungsjahr[] = [];
  for (let jahr = d.auszahlungVon; jahr <= d.auszahlungBis; jahr++) {
    const rest = d.auszahlungBis - jahr + 1;
    const rate = anteil(kapital, 1, rest);
    // Alles stammt aus geförderten Beiträgen und Zulagen und ist voll steuerpflichtig (§ 22 Nr. 5 Satz 1 EStG).
    const steuer = anteil(rate, d.steuersatzAuszahlung, HUNDERT);
    const ausErstattung = anteil(erstattung.wert, 1, rest);
    const steuerErstattung = erstattung.verkaufe(ausErstattung);
    const verkauf = anteil(normal.wert, 1, rest);
    const steuerNormal = normal.verkaufe(verkauf);
    kapital = wachse(kapital - rate, d.renditeAuszahlung - d.kostenVorsorgedepot);
    erstattung.wachse(d.renditeAuszahlung - d.kostenNormalesDepot);
    normal.wachse(d.renditeAuszahlung - d.kostenNormalesDepot);
    auszahlung.push({
      jahr,
      vorsorge: { auszahlungCent: rate, steuerCent: steuer + steuerErstattung, ausSteuervorteilCent: ausErstattung, nettoCent: rate + ausErstattung - steuer - steuerErstattung },
      normal: { auszahlungCent: verkauf, steuerCent: steuerNormal, nettoCent: verkauf - steuerNormal },
    });
  }

  const ohneZulage = ansparen.every((a) => a.grundzulageCent === 0);
  return {
    art: "altersvorsorgedepot", name: d.name, von: d.startjahr, auszahlungVon: d.auszahlungVon, auszahlungBis: d.auszahlungBis, ansparen, auszahlung,
    beitraegeCent: summe(ansparen.map((a) => a.beitragCent)),
    zulagenCent: summe(ansparen.flatMap((a) => [a.grundzulageCent, a.bonusCent, a.kinderzulageCent])),
    steuervorteilCent: summe(ansparen.map((a) => a.steuervorteilCent)),
    vorsorge: {
      kapitalCent: beginn.kapital, depotAusSteuervorteilCent: beginn.erstattung,
      steuernCent: summe(auszahlung.map((a) => a.vorsorge.steuerCent)), nettoCent: summe(auszahlung.map((a) => a.vorsorge.nettoCent)),
    },
    normal: { kapitalCent: beginn.normal, steuernCent: summe(auszahlung.map((a) => a.normal.steuerCent)), nettoCent: summe(auszahlung.map((a) => a.normal.nettoCent)) },
    annahmen: [
      "Rendite, Kosten und Steuersätze bleiben jedes Jahr gleich, wie in der Datei angegeben. In Wirklichkeit schwanken sie, und ein Depot kann Verlust machen.",
      "Der Beitrag fließt am Jahresanfang. Zulage und Steuererstattung kommen ein Jahr später dazu.",
      "Die zusätzliche Steuererstattung geht in ein normales Depot. So steckt auf beiden Wegen gleich viel eigenes Geld.",
      `Die Auszahlung läuft über einen Plan von ${d.auszahlungVon} bis ${d.auszahlungBis}, einmal im Jahr am Jahresanfang. Jedes Mal wird das Restkapital durch die verbleibenden Jahre geteilt. Das normale Depot wird genauso geleert.`,
      "Der Anspruch auf Förderung besteht in jedem Jahr bis zur Auszahlung, und die Zulage wird jedes Jahr rechtzeitig beantragt.",
      `Das normale Depot enthält ${d.aktienfonds ? `Aktienfonds, ${frei} % der Gewinne sind steuerfrei` : "Anlagen ohne Teilfreistellung"}. Steuer fällt erst beim Verkauf an.`,
    ],
    hinweise: [
      "Das ist eine Rechnung mit deinen Annahmen, keine Empfehlung und kein Versprechen. Rechne auch mit niedriger und negativer Rendite.",
      "Das Altersvorsorgedepot hat keine Garantie. Auch eingezahlte Beiträge und Zulagen können verloren gehen.",
      "Alle Regeln sind geltendes Recht mit Stand 01.01.2027, auch für spätere Jahre. Ein Gesetz kann das ändern.",
      "Das Geld ist bis zur Auszahlung gebunden. Kündigst du vorher, sind Zulagen und Steuervorteile zurückzuzahlen. An das normale Depot kommst du jederzeit.",
      "Der Antrag auf die Zulage muss spätestens bis Ende des zweiten Jahres nach dem Beitragsjahr beim Anbieter sein.",
      ...(ohneZulage ? ["Unter 120 € Beitrag im Jahr gibt es keine Zulage."] : []),
      ...(d.kinder.length > 0 ? ["Die Kinderzulage bekommt nur eine Person. Bei verheirateten Eltern verschiedenen Geschlechts ist das die Mutter, wenn beide nichts anderes beantragen."] : []),
      ...(d.foerdergruppe === "selbststaendig" ? ["Selbständige bekommen die Förderung nur für Jahre mit Einkünften aus Gewerbe oder selbständiger Arbeit und mit abgegebener Steuererklärung. Land- und Forstwirtschaft zählt dafür nicht (§ 10a Abs. 1 Satz 5 Nr. 1 EStG)."] : []),
      ...(d.foerdergruppe === "besoldung" || d.foerdergruppe === "versorgungswerk" ? ["Du musst bis Ende des Beitragsjahres bei der zuständigen Stelle in die Datenübermittlung einwilligen, sonst gibt es keine Förderung."] : []),
    ],
    nichtUnterstuetzt: ALTERSVORSORGE_NICHT_UNTERSTUETZT, quellen: Object.values(w.datei.quellen),
  };
}
