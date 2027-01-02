import { type Cent, anteil, prozent, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { BUNDESLAENDER, type Bundesland } from "../immobilienkauf/format.ts";
import type { Religionsgemeinschaft } from "./format.ts";
import { ab } from "./runden.ts";
import { tariflicheEinkommensteuer } from "./tarif.ts";

/** Einkünfte und Steuer einmal ohne und einmal mit den Kapitalerträgen im normalen Tarif */
export interface Kirchenvergleich {
  jahr: number;
  /** Summe der Einkünfte je Person, und ihr Altersentlastungsbetrag */
  personen: { mitglied: boolean; ohneCent: Cent; mitCent: Cent; entlastungOhneCent: Cent; entlastungMitCent: Cent }[];
  /** Einkommensteuer nach § 51a Abs. 2 EStG: immer mit Kinderfreibeträgen, ohne Anrechnung der Gewerbesteuer */
  basisOhneCent: Cent;
  basisMitCent: Cent;
  /** Zu versteuerndes Einkommen nach § 51a Abs. 2 EStG, also nach allen Kinderfreibeträgen. Danach richtet sich das Kirchgeld. */
  einkommenOhneCent: Cent;
  einkommenMitCent: Cent;
  /** Kapitalerträge und die Kirchensteuer auf ihre feste Steuer. 0, wenn sie nicht dem Mitglied gehören */
  kapitalCent: Cent;
  festeKirchensteuerCent: Cent;
  /** Kinderfreibeträge zusammen. `einseitig`: Mindestens einer steht vielleicht nur einer Person zu. */
  kinderfreibetraege: { cent: Cent; einseitig: boolean };
  /** null: Satz des Mitglieds nicht bekannt */
  satz: number | null;
  /** Wohnsitz des Mitglieds, null: nicht bekannt */
  land: Bundesland | null;
  /** Kirche des Mitglieds, null: nicht bekannt */
  gemeinschaft: Religionsgemeinschaft | null;
  /** null: Ob das Mitglied in Bad Wimpfen wohnt, ist nicht bekannt. */
  badWimpfen: boolean | null;
  /** Sicher: Alle Mitglieder waren das ganze Jahr in der Kirche. */
  ganzesJahrInDerKirche: boolean;
  /** Sicher: Auch die Ehe galt das ganze Jahr, und niemand zahlt Beiträge, die vom Kirchgeld abgehen. */
  vollesKirchgeld: boolean;
}

export interface Bereich {
  vonCent: Cent;
  bisCent: Cent;
}
/** Liegen beide Grenzen auseinander, entscheidet eine Regel, die nicht belegt oder nicht bekannt ist. Jede mögliche liegt im Bereich. */
export interface Kirchenanstieg {
  /** So viel Kirchensteuer und Kirchgeld kommt durch die Kapitalerträge im normalen Tarif dazu. */
  dazu: Bereich;
  /** Kirchensteuer und Kirchgeld im normalen Tarif, minus beim festen Satz alles außer der Kirchensteuer auf die feste Steuer. Wird diese auf das Kirchgeld angerechnet, ist es mehr als `dazu`. */
  imVergleich: Bereich;
}

type Aufteilung = "grundtarif" | "einkuenfte";
/** Gelesene Gesetze und Kirchensteuerordnungen (Wissen „anlage-kap“, kirchensteuerAufteilung…). Für andere Gemeinschaften in HH und SH gelten beide Regeln als möglich. */
const AUFTEILUNG: Record<Bundesland, Aufteilung> = {
  HH: "grundtarif", MV: "grundtarif", SH: "grundtarif", BW: "grundtarif", BE: "grundtarif", BB: "grundtarif", HB: "grundtarif", HE: "grundtarif", NI: "grundtarif", NW: "grundtarif", RP: "grundtarif", SL: "grundtarif", SN: "grundtarif", ST: "grundtarif", TH: "grundtarif", BY: "einkuenfte",
};
/** Hier ist klar, dass Kinderfreibeträge bei der Aufteilung nicht von den Einkünften abgehen. Die anderen Gesetze verweisen allgemein auf § 51a EStG. */
const OHNE_KINDERFREIBETRAG: readonly Bundesland[] = ["BE", "BY", "HE", "NW", "SL", "SN"];
const AUFTEILUNG_JE_KIRCHE: readonly Bundesland[] = ["HH", "SH"];
/** Hier kommt die Kirchensteuer auf die feste Steuer ausdrücklich zum Kirchgeld dazu (Wissen, kirchgeldDaneben). Sonst kann sie auch angerechnet werden. */
const ALLE: readonly Religionsgemeinschaft[] = ["evangelisch", "katholisch", "andere"];
const DANEBEN: Partial<Record<Bundesland, readonly Religionsgemeinschaft[]>> = { NW: ALLE, SH: ALLE, SN: ["evangelisch", "katholisch"], TH: ["evangelisch", "katholisch"], HH: ["evangelisch", "katholisch"], MV: ["evangelisch"], BE: ["evangelisch"], BB: ["evangelisch"], ST: ["katholisch"] };
/** Hier nennt das Land für alle Gemeinschaften dieselbe Tabelle. Welche davon Kirchgeld erheben, prüft das Programm nicht (Wissen, kirchgeldErhebtAndere). */
const ANDERE_NACH_TABELLE: readonly Bundesland[] = ["BW", "BE", "BB", "HB", "MV", "NI", "NW", "RP", "SN", "TH"];
/** In einem Teil des Landes (Bistum Limburg, Landeskirche Anhalts) ist nur die Tabelle von 2022 belegt (Wissen, kirchgeldAeltereFrueher). */
const AELTERE_TABELLE: Partial<Record<Bundesland, Religionsgemeinschaft>> = { HE: "katholisch", ST: "evangelisch" };

/** Welche Teile der gemeinsamen Steuer auf das Mitglied entfallen können. Gleiche Stelle in der Liste, gleiche Regel. */
function teile(basis: Cent, mitglied: Cent, andere: Cent, { jahr, kinderfreibetraege: k }: Kirchenvergleich, { land, gemeinschaft }: Moeglichkeit): Cent[][] {
  const nach = (x: Cent, y: Cent): Cent[] => (x + y === 0 ? [0, basis] : [anteil(basis, x, x + y)]);
  const grundtarif = (fuerMitglied: Cent, fuerAndere: Cent): Cent[] => {
    const [m, a] = [mitglied - fuerMitglied, andere - fuerAndere].map((x) => tariflicheEinkommensteuer(ab(Math.max(x, 0)), jahr));
    return nach(m ?? 0, a ?? 0);
  };
  const regel = gemeinschaft === "andere" && AUFTEILUNG_JE_KIRCHE.includes(land) ? undefined : AUFTEILUNG[land];
  const mitKindern = k.cent > 0 && !OHNE_KINDERFREIBETRAG.includes(land);
  return [
    ...(regel === "einkuenfte" ? [] : [grundtarif(0, 0), ...(mitKindern ? [grundtarif(k.cent / 2, k.cent / 2), ...(k.einseitig ? [grundtarif(k.cent, 0), grundtarif(0, k.cent)] : [])] : [])]),
    ...(regel === "grundtarif" ? [] : [nach(ab(Math.max(mitglied, 0)), ab(Math.max(andere, 0)))]),
  ];
}

/** Besonderes Kirchgeld nach der Tabelle, in Cent im Jahr */
export function besonderesKirchgeld(einkommenCent: Cent, jahr: number): Cent {
  const w = ladeWissen("anlage-kap", jahr);
  const stufen = Array.from({ length: 13 }, (_, i) => i + 1).filter((n) => ab(einkommenCent) >= w.wert(`kirchgeld${n}Ab`));
  return stufen.length === 0 ? 0 : w.wert(`kirchgeld${stufen.length}`);
}

interface Moeglichkeit {
  satz: number;
  land: Bundesland;
  gemeinschaft: Religionsgemeinschaft;
  /** So viel früher als in der Tabelle beginnen die Stufen. null: Diese Kirche erhebt kein Kirchgeld. */
  frueherCent: Cent | null;
  /** Die Tabelle ist nicht belegt. Jeder Betrag bis zu diesem ist möglich. */
  offen: boolean;
  /** Die Kirchensteuer auf die feste Steuer kommt sicher zum Kirchgeld dazu. */
  daneben: boolean;
}

/**
 * Zählt bei der Aufteilung die Summe der Einkünfte (0) oder der Gesamtbetrag der Einkünfte, also nach dem Altersentlastungsbetrag (1)?
 * Die Gesetze nennen die Summe, nur das Saarland den Gesamtbetrag. Bremen und andere Gemeinschaften in HH und SH sind offen (Wissen, kirchensteuerAufteilungAlter).
 */
function entlastungsAbzuege({ land, gemeinschaft }: Moeglichkeit): readonly number[] {
  if (land === "HB" || (gemeinschaft === "andere" && AUFTEILUNG_JE_KIRCHE.includes(land))) return [0, 1];
  return land === "SL" ? [1] : [0];
}

/** Jede Möglichkeit für Satz und Kirchgeld, die zu Land und Kirche passt */
function moeglichkeiten(v: Pick<Kirchenvergleich, "satz" | "land" | "gemeinschaft" | "badWimpfen">, w: Wissen): Moeglichkeit[] {
  const laender = v.land === null ? (Object.keys(BUNDESLAENDER) as Bundesland[]) : [v.land];
  const kirchen: readonly Religionsgemeinschaft[] = v.gemeinschaft === null ? ["evangelisch", "katholisch", "andere"] : [v.gemeinschaft];
  return laender.flatMap((land) => kirchen.flatMap((gemeinschaft): Moeglichkeit[] => {
    const basis = { satz: v.satz ?? w.wert(`kirchensteuer${land}`), land, gemeinschaft, offen: false, daneben: DANEBEN[land]?.includes(gemeinschaft) ?? false };
    if (gemeinschaft === "andere") return ANDERE_NACH_TABELLE.includes(land) ? [{ ...basis, frueherCent: null }, { ...basis, frueherCent: 0 }] : [{ ...basis, frueherCent: w.wert("kirchgeldOffenFrueher"), offen: true }];
    const inBadWimpfen: Moeglichkeit = { ...basis, satz: w.wert("kirchensteuerBadWimpfen"), frueherCent: 0 };
    const ausBw = land === "BW" && gemeinschaft === "katholisch";
    if (ausBw && v.badWimpfen) return [inBadWimpfen];
    const erhebt = w.datei.werte[`kirchgeldErhebt${land}${gemeinschaft === "evangelisch" ? "Ev" : "Rk"}`]?.wert ?? null;
    return [
      ...(erhebt !== 1 ? [{ ...basis, frueherCent: null }] : []),
      ...(erhebt !== 0 ? [{ ...basis, frueherCent: 0 }] : []),
      ...(AELTERE_TABELLE[land] === gemeinschaft ? [{ ...basis, frueherCent: w.wert("kirchgeldAeltereFrueher") }] : []),
      ...(ausBw && v.badWimpfen === null ? [inBadWimpfen] : []),
    ];
  }));
}

/** Ab diesem Einkommen ist Kirchgeld möglich. null: In dieser Kirche gibt es keins. */
export function kirchgeldMoeglichAb(v: Pick<Kirchenvergleich, "jahr" | "land" | "gemeinschaft" | "badWimpfen">): Cent | null {
  const w = ladeWissen("anlage-kap", v.jahr);
  const frueher = moeglichkeiten({ ...v, satz: null }, w).flatMap((m) => m.frueherCent ?? []);
  return frueher.length === 0 ? null : w.wert("kirchgeld1Ab") - Math.max(...frueher);
}

/**
 * Was vom Kirchgeld bleiben kann, erst beim kleineren und dann beim größeren Einkommen. Galten Ehe oder Kirche nur einige Monate, schrumpfen beide Beträge im selben Verhältnis, Beiträge des Partners gehen von beiden gleich ab.
 * Gesucht werden nur die Enden. Sie liegen am Rand und dort, wo das Kirchgeld die Kirchensteuer überholt (`knickeKlein`, `knickeGross`).
 */
function gekuerzt(klein: Cent, gross: Cent, knickeKlein: readonly Cent[], knickeGross: readonly Cent[]): [Cent, Cent][] {
  const mehr = gross - klein;
  const stellen = [0, klein, ...knickeKlein, ...knickeGross.flatMap((x) => [x - mehr, gross === 0 ? 0 : Math.floor((x * klein) / gross)])].filter((x) => x >= 0 && x <= klein);
  return stellen.flatMap((x): [Cent, Cent][] => [[x, klein === 0 ? 0 : Math.floor((x * gross) / klein)], [x, x + mehr]]);
}

const bereich = (werte: readonly Cent[]): Bereich => ({ vonCent: Math.min(...werte), bisCent: Math.max(...werte) });

/** Um wie viel Kirchensteuer und Kirchgeld steigen, wenn die Kapitalerträge im normalen Tarif stehen */
export function kirchensteuerAnstieg(v: Kirchenvergleich): Kirchenanstieg {
  const mitglieder = v.personen.filter((p) => p.mitglied);
  if (mitglieder.length === 0) return { dazu: { vonCent: 0, bisCent: 0 }, imVergleich: { vonCent: 0, bisCent: 0 } };
  const w = ladeWissen("anlage-kap", v.jahr);
  if (mitglieder.length === v.personen.length) {
    const alleSaetze = Object.keys(BUNDESLAENDER).map((land) => w.wert(`kirchensteuer${land}`));
    // In Bad Wimpfen können Ehepartner verschiedene Sätze haben.
    const saetze = v.satz === null || (v.badWimpfen && v.personen.length > 1) ? alleSaetze : [v.satz];
    const steigt = bereich(saetze.map((s) => prozent(v.basisMitCent - v.basisOhneCent, s)));
    if (v.ganzesJahrInDerKirche) return { dazu: steigt, imVergleich: steigt };
    // In den übrigen Monaten war nur die Person mit den Kapitalerträgen in der Kirche, auch mit Kirchgeld.
    const allein = kirchensteuerAnstieg({ ...v, personen: v.personen.map((p) => ({ ...p, mitglied: p.mitCent !== p.ohneCent })), ganzesJahrInDerKirche: true, vollesKirchgeld: false });
    const beides = (x: Bereich): Bereich => bereich([steigt.vonCent, steigt.bisCent, x.vonCent, x.bisCent]);
    return { dazu: beides(allein.dazu), imVergleich: beides(allein.imVergleich) };
  }

  const andere = v.personen.filter((p) => !p.mitglied);
  const vonOhne = (wer: typeof andere, abzug: number): Cent => summe(wer.map((p) => p.ohneCent - abzug * p.entlastungOhneCent));
  const vonMit = (wer: typeof andere, abzug: number): Cent => summe(wer.map((p) => p.mitCent - abzug * p.entlastungMitCent));
  const fest = v.festeKirchensteuerCent;
  // War das Mitglied nur einige Monate in der Kirche, zählt auch von der Kirchensteuer nur ein Teil.
  const dazu: Cent[] = v.ganzesJahrInDerKirche ? [] : [0];
  const imVergleich: Cent[] = [...dazu];
  for (const m of moeglichkeiten(v, w)) {
    const kirchgeld = (einkommen: Cent): Cent => (m.frueherCent === null ? 0 : besonderesKirchgeld(einkommen + m.frueherCent, v.jahr));
    const [kgOhne, kgMit, kgMitKapital] = [kirchgeld(v.einkommenOhneCent), kirchgeld(v.einkommenMitCent), kirchgeld(v.einkommenOhneCent + v.kapitalCent)];
    const abzuege = entlastungsAbzuege(m);
    const ohne = abzuege.flatMap((z) => teile(v.basisOhneCent, vonOhne(mitglieder, z), vonOhne(andere, z), v, m));
    const mit = abzuege.flatMap((z) => teile(v.basisMitCent, vonMit(mitglieder, z), vonMit(andere, z), v, m));
    mit.forEach((werte, regel) => {
      for (const x of werte) for (const y of ohne[regel] ?? []) {
        const [steuerMit, steuerOhne] = [prozent(x, m.satz), prozent(y, m.satz)];
        const paare = (klein: Cent, gross: Cent, knickeKlein: Cent[], knickeGross: Cent[]): [Cent, Cent][] =>
          m.offen ? [0, klein, ...knickeKlein, ...knickeGross].filter((z) => z <= klein).flatMap((z): [Cent, Cent][] => [[z, z], [z, gross]])
            : v.vollesKirchgeld ? [[klein, gross]] : gekuerzt(klein, gross, knickeKlein, knickeGross);
        // Ist das Kirchgeld höher als die Kirchensteuer, gilt es an ihrer Stelle.
        for (const [o, t] of paare(kgOhne, kgMit, [steuerOhne, steuerOhne + fest], [steuerMit])) {
          const imTarif = Math.max(steuerMit, t);
          dazu.push(imTarif - Math.max(steuerOhne, o));
          imVergleich.push(imTarif - Math.max(steuerOhne, o));
          // Angerechnet: Die Kirchensteuer auf die feste Steuer zählt beim Vergleich mit dem Kirchgeld mit.
          if (!m.daneben) imVergleich.push(imTarif - (Math.max(steuerOhne + fest, o) - fest));
        }
        // In Rheinland-Pfalz zählen dafür auf Antrag auch die Kapitalerträge zum Einkommen (§ 5 Abs. 2 KiStG).
        // Ob sie dann auch den Altersentlastungsbetrag erhöhen, ist offen. Hier steht der höchste Betrag, der Vergleich ohne sie steht oben, alles andere liegt dazwischen.
        if (m.land === "RP" && v.kapitalCent > 0) for (const [t, k] of paare(kgMit, Math.max(kgMitKapital, kgMit), [steuerMit], [steuerOhne + fest])) imVergleich.push(Math.max(steuerMit, t) - (Math.max(steuerOhne + fest, k) - fest));
      }
    });
  }
  return { dazu: bereich(dazu), imVergleich: bereich(imVergleich) };
}
