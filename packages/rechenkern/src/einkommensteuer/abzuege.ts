import { type Cent, prozent, summe } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import { vomHundert } from "../holding/steuern.ts";
import type { Behinderung, Einkommensteuerangaben, EstKind, EstPerson } from "./format.ts";
import { ab, auf } from "./runden.ts";

export interface EstVorsorge {
  altersvorsorge: { beitraegeCent: Cent; hoechstensCent: Cent; arbeitgeberCent: Cent; abziehbarCent: Cent };
  sonstigeVorsorge: { basisCent: Cent; weitereCent: Cent; hoechstensCent: Cent; abziehbarCent: Cent };
  gekuerztCent: Cent;
}

/** Nur diese Angaben zählen für die Vorsorge. */
export interface Vorsorgeangaben {
  personen: readonly Pick<EstPerson, "altersvorsorge" | "krankenversicherung" | "pflegeversicherung" | "weitereVorsorge" | "krankheitskostenAnspruch">[];
  kinder: readonly Pick<EstKind, "krankenversicherung">[];
}

/** Vorsorge aller Personen zusammen. Bei Ehegatten verdoppelt sich der Höchstbetrag der Altersvorsorge, die übrigen werden addiert (§ 10 Abs. 3 und 4 EStG). `vonDerRente` sind Beiträge, die der Rententräger einbehält. */
export function vorsorge(a: Vorsorgeangaben, w: Wissen, vonDerRente: Cent = 0): EstVorsorge {
  const arbeitgeberCent = summe(a.personen.map((p) => auf(p.altersvorsorge.arbeitgeberanteil)));
  const beitraegeCent = summe(a.personen.flatMap((p) => Object.values(p.altersvorsorge).map(auf)));
  const alterHoechstens = w.wert("altersvorsorgeHoechstens") * a.personen.length;

  const gekuerzt: Cent[] = [];
  const basis = a.personen.map(({ krankenversicherung: k, pflegeversicherung: p }) => {
    const gezahlt = auf(k.beitraege) - ab(k.erstattet);
    // Krankengeldanspruch: 4 % des Beitrags zählen nicht zum Basisschutz (§ 10 Abs. 1 Nr. 3 Buchst. a Satz 4 EStG).
    const kuerzung = k.krankengeld ? vomHundert(gezahlt - ab(k.zuschuss), w.wert("krankengeldKuerzung")) : 0;
    gekuerzt.push(kuerzung);
    return gezahlt - ab(k.zuschuss) - kuerzung + auf(p.beitraege) - ab(p.erstattet) - ab(p.zuschuss);
  });
  const kinder = a.kinder.map((k) => auf(k.krankenversicherung.kranken) + auf(k.krankenversicherung.pflege));
  const basisCent = summe([...basis, ...kinder, vonDerRente]);
  const gekuerztCent = summe(gekuerzt);
  // Der Anteil für das Krankengeld bleibt eine weitere Vorsorge (§ 10 Abs. 1 Nr. 3a EStG, BMF-Schreiben zu Vorsorgeaufwendungen, Rz. 121).
  const weitereCent = gekuerztCent + summe(a.personen.flatMap((p) => [auf(p.krankenversicherung.wahlleistungen), ...Object.values(p.weitereVorsorge).map(auf)]));
  const hoechstensCent = summe(a.personen.map((p) => w.wert(p.krankheitskostenAnspruch ? "vorsorgeHoechstensMitAnspruch" : "vorsorgeHoechstens")));
  return {
    altersvorsorge: { beitraegeCent, hoechstensCent: alterHoechstens, arbeitgeberCent, abziehbarCent: Math.max(0, Math.min(beitraegeCent, alterHoechstens) - arbeitgeberCent) },
    // Der Basisschutz zählt immer voll, der Rest nur bis zum Höchstbetrag (§ 10 Abs. 4 EStG).
    sonstigeVorsorge: { basisCent, weitereCent, hoechstensCent, abziehbarCent: Math.max(basisCent, Math.min(basisCent + weitereCent, hoechstensCent)) },
    gekuerztCent,
  };
}

/** Eltern ohne gemeinsame Erklärung bekommen Höchst- und Pauschbeträge je zur Hälfte. */
const teil = (k: Pick<EstKind, "freibetraege">, cent: Cent): Cent => (k.freibetraege === "voll" ? cent : cent / 2);

export const betreuung = (k: EstKind, w: Wissen): Cent => Math.min(auf(prozent(k.betreuungskosten, w.wert("betreuungAnteil"))), teil(k, w.wert("betreuungHoechstens")));
export const schulgeld = (k: EstKind, w: Wissen): Cent => Math.min(auf(prozent(k.schulgeld, w.wert("schulgeldAnteil"))), teil(k, w.wert("schulgeldHoechstens")));
export const ausbildungsfreibetrag = (k: EstKind, w: Wissen): Cent => auf(teil(k, w.wert("ausbildungsfreibetrag") / 12 * k.monateAuswaerts));
/** Freibeträge nach § 32 Abs. 6 EStG. „voll“ ist das Doppelte der Beträge je Elternteil. */
export const kinderfreibetrag = (k: Pick<EstKind, "freibetraege" | "monate">, w: Wissen): Cent => (w.wert("kinderfreibetrag") + w.wert("betreuungsfreibetrag")) * (k.freibetraege === "voll" ? 2 : 1) / 12 * k.monate;
export const kindergeld = (k: Pick<EstKind, "freibetraege" | "monate">, w: Wissen): Cent => teil(k, w.wert("kindergeldMonat") * k.monate);

/** Freibetrag oder Kindergeld, für jedes Kind einzeln, das älteste zuerst (§ 31 EStG). `rest` ist das Einkommen nach den Freibeträgen, die mehr bringen. */
export function familienausgleich<K extends { freibetragCent: Cent; kindergeldCent: Cent }>(kinder: readonly K[], einkommen: Cent, steuer: (einkommen: Cent) => Cent): { rest: Cent; kinder: (K & { ersparnisCent: Cent; freibetragBesser: boolean })[] } {
  let rest = einkommen;
  const werte = kinder.map((k) => {
    const ersparnisCent = steuer(rest) - steuer(rest - k.freibetragCent);
    const freibetragBesser = ersparnisCent > k.kindergeldCent;
    if (freibetragBesser) rest -= k.freibetragCent;
    return { ...k, ersparnisCent, freibetragBesser };
  });
  return { rest, kinder: werte };
}

/** § 24b EStG. Der Monat mit den meisten Kindern zählt als erstes Kind. */
export function entlastungsbetrag(kinder: readonly EstKind[], w: Wissen): Cent {
  const monate = kinder.map((k) => k.monateAlleinerziehend).sort((x, y) => y - x);
  return summe(monate.map((m, i) => w.wert(i === 0 ? "entlastungAlleinerziehende" : "entlastungWeiteresKind") / 12 * m));
}

function pauschbetrag(b: Behinderung, w: Wissen): Cent {
  return w.wert(b.hilflosOderBlind ? "behinderungHilflos" : `behinderung${b.grad}`);
}

/** § 33 Abs. 2a EStG, zählt zu den Aufwendungen vor der zumutbaren Belastung */
export function fahrtkosten(b: Behinderung, w: Wissen): Cent {
  if (b.hilflosOderBlind || b.merkzeichen === "aG") return w.wert("fahrtkostenAussergewoehnlich");
  return b.grad >= 80 || (b.grad >= 70 && b.merkzeichen === "G") ? w.wert("fahrtkostenBehinderung") : 0;
}

export interface EstBelastungen {
  aufwendungenCent: Cent;
  zumutbarCent: Cent;
  abziehbarCent: Cent;
  /** Behinderung, Hinterbliebene, Pflege und auswärtige Ausbildung, ohne zumutbare Belastung */
  pauschbetraegeCent: Cent;
}

/** Stufenweise: Jeder Satz gilt nur für den Teil der Einkünfte in seiner Stufe (BFH VI R 75/14). */
export function zumutbareBelastung(einkuenfte: Cent, kinder: number, splitting: boolean, w: Wissen): Cent {
  const gruppe = kinder >= 3 ? "VieleKinder" : kinder > 0 ? "Kinder" : splitting ? "Splitting" : "Grund";
  const grenzen = [0, w.wert("belastungStufe1Bis"), w.wert("belastungStufe2Bis"), Number.MAX_SAFE_INTEGER];
  return summe([1, 2, 3].map((i) => prozent(Math.max(0, Math.min(einkuenfte, grenzen[i] ?? 0) - (grenzen[i - 1] ?? 0)), w.wert(`belastung${gruppe}${i}`))));
}

export function belastungen(a: Einkommensteuerangaben, einkuenfte: Cent, w: Wissen): EstBelastungen {
  const aufwendungenCent = summe([
    ...a.belastungen.map((b) => auf(b.aufwendungen) - ab(b.erstattet)),
    ...a.personen.map((p) => (p.behinderung ? fahrtkosten(p.behinderung, w) : 0)),
    ...a.kinder.map((k) => (k.behinderung ? teil(k, fahrtkosten(k.behinderung, w)) : 0)),
  ]);
  const zumutbarCent = zumutbareBelastung(Math.max(0, einkuenfte), a.kinder.length, a.veranlagung === "zusammen", w);
  return {
    aufwendungenCent, zumutbarCent,
    abziehbarCent: auf(Math.max(0, aufwendungenCent - zumutbarCent)),
    pauschbetraegeCent: summe([
      ...a.personen.flatMap((p) => [p.behinderung ? pauschbetrag(p.behinderung, w) : 0, p.hinterbliebenenPauschbetrag ? w.wert("hinterbliebene") : 0]),
      ...a.kinder.flatMap((k) => [k.behinderung ? teil(k, pauschbetrag(k.behinderung, w)) : 0, ausbildungsfreibetrag(k, w)]),
      ...a.pflege.map((p) => auf(Math.ceil(w.wert(`pflege${p.hilflos ? 4 : Math.min(p.pflegegrad, 4)}`) / p.pflegende))),
    ]),
  };
}

/** § 35a EStG: 20 % der Arbeitskosten, je Art mit eigenem Höchstbetrag */
export function haushaltsnah(h: Einkommensteuerangaben["haushalt"], w: Wissen): Cent {
  const arten = [[h.minijob, "minijobHoechstens"], [h.dienste, "diensteHoechstens"], [h.handwerker, "handwerkerHoechstens"]] as const;
  return summe(arten.map(([kosten, grenze]) => Math.min(auf(prozent(kosten, w.wert("haushaltAnteil"))), w.wert(grenze))));
}

/**
 * Kleine Nebeneinkünfte neben Lohn bleiben frei. Bis 410 € mindert sie der ganze Altersentlastungsbetrag, der über den Anteil des Lohns
 * hinausgeht (§ 46 Abs. 3 Satz 2 EStG), darüber nur der Teil, der auf die Nebeneinkünfte entfällt (§ 70 Satz 1 EStDV).
 */
export function haerteausgleich(nebeneinkuenfte: Cent, w: Wissen, entlastung: Cent, darauf: Cent): Cent {
  if (nebeneinkuenfte <= 0) return 0;
  if (nebeneinkuenfte <= w.wert("nebeneinkuenfteFrei")) return Math.max(0, nebeneinkuenfte - entlastung);
  const rest = Math.max(0, nebeneinkuenfte - darauf);
  return Math.max(0, Math.min(rest, w.wert("nebeneinkuenfteBis") - rest));
}
