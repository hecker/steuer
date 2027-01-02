import type { Anlage, Ausgabe, Buchhaltung } from "../buchungen/format.ts";
import type { Wertabgabe } from "../buchungen/gemischt.ts";
import { frueherer, jahrVon, monatsende, plusTage, spaeterer, tag, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, anteil } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import type { Firmenwagen } from "./format.ts";
import { BATTERIE, type Einsatz, angefangeneMonate, anlageVon, autowechsel, einsatz, einsatzIm, grundwert, stichtag, teiler } from "./monate.ts";

export const NUR_UEBERLASSEN = "Bei UG und GmbH geht ein Auto nur, wenn eine angestellte Person es laut Vertrag auch privat fahren darf („zuordnung“: „ueberlassen“). Ohne Vereinbarung ist die private Nutzung durch Gesellschafter in der Regel eine verdeckte Gewinnausschüttung. Das rechnet das Programm nicht. Bitte an eine Steuerberatung wenden.";

export const firmenwagen = (b: Pick<Buchhaltung, "fahrzeuge">): Firmenwagen[] =>
  (b.fahrzeuge ?? []).filter((f) => f.zuordnung === "ueberlassen");

/** Zeit, in der das Auto der Gesellschaft gehört. Ein Kauf nach dem Leasing schließt daran an. */
function besitz(b: Pick<Buchhaltung, "buchungen">, f: Firmenwagen): Einsatz | null {
  const gekauft = f.leasing && anlageVon(b, f);
  return f.leasing && gekauft ? { von: f.leasing.beginn, bis: gekauft.abgang?.datum ?? null } : einsatz(b, f);
}

const zeit = (f: Firmenwagen, jahr: number): { von: string; bis: string } | null => einsatzIm(f.ueberlassung, jahr);
const VORHER_GELEAST = "Hat sie es vorher geleast, trag bei diesem Fahrzeug auch „leasing“ ein, bei mehreren Verträgen mit dem Beginn des ersten.";
const person = (f: Firmenwagen): string => f.ueberlassung.person.trim().toLowerCase();

/**
 * Kürzung für Elektroautos beim Lohn. Es zählt der Tag, an dem die Gesellschaft das Auto zum ersten Mal überlassen hat
 * (BMF-Schreiben vom 05.11.2021, Rn. 22). Nur die Preisgrenzen von 70.000 € und 100.000 € verlangen, dass auch der Kauf
 * in ihre Zeit fällt (Fußnote 124 dazu). Wird nach dem Leasing gekauft, müssen beide Anfänge dasselbe ergeben.
 */
export function lohnTeiler(b: Pick<Buchhaltung, "buchungen" | "jahr">, f: Firmenwagen): number | string {
  if (f.antrieb === "verbrenner") return 1;
  const w = ladeWissen("fahrzeug", b.jahr);
  const erste = f.ueberlassung.ersteUeberlassung ?? f.ueberlassung.von;
  const ab = stichtag(w, "elektroAb");
  if (erste < ab) return `Die Gesellschaft hat das Auto schon vor ${jahrVon(ab)} zur privaten Nutzung überlassen. ${BATTERIE}`;
  const anfang = besitz(b, f)?.von ?? erste;
  if (f.antrieb === "hybrid") {
    const t = teiler(f, erste, w);
    return t === 1 && anfang <= stichtag(w, "batterieabzugBis") ? `Der Hybrid erfüllt die Bedingungen für die Hälfte nicht und ist vor ${jahrVon(stichtag(w, "batterieabzugBis")) + 1} gekauft oder geleast. ${BATTERIE}` : t;
  }
  const nach = (kauf: string): number | string => teiler(f, frueherer(erste, spaeterer(kauf, ab)), w);
  const t = nach(anfang);
  const kauf = f.leasing && anlageVon(b, f)?.leistungsdatum;
  if (kauf && nach(kauf) !== t) return `Nach dem Beginn des Leasings am ${tagAlsText(anfang)} gilt eine andere Kürzung für Elektroautos als nach dem Kauf am ${tagAlsText(kauf)}. Welcher Tag hier zählt, ist nicht geregelt. Das wird nicht unterstützt. Bitte das Finanzamt fragen.`;
  return t;
}

export interface Firmenwagenmonate {
  /** Monate (1 bis 12), die für das Auto zählen */
  monate: ReadonlyMap<string, number[]>;
  fehler: string[];
  hinweise: string[];
}

/**
 * Jeder angefangene Monat zählt ganz (R 8.1 Abs. 9 Nr. 1 Satz 4 LStR). Wechselt eine Person das Auto im Monat,
 * zählt der Monat nur für das Auto, das sie länger hatte (BMF-Schreiben vom 03.03.2022, Rn. 15).
 */
export function zaehleFirmenwagenmonate(b: Pick<Buchhaltung, "fahrzeuge" | "jahr">): Firmenwagenmonate {
  const [fehler, hinweise]: [string[], string[]] = [[], []];
  const alle = firmenwagen(b);
  const monate = new Map(alle.map((f) => [f.id, angefangeneMonate(zeit(f, b.jahr))]));
  for (const name of new Set(alle.map(person))) {
    const eigene = alle.filter((f) => person(f) === name);
    const zugleich = eigene.flatMap((f, i) => eigene.slice(i + 1).filter((g) => {
      const [erst, dann] = f.ueberlassung.von <= g.ueberlassung.von ? [f, g] : [g, f];
      return erst.ueberlassung.von === dann.ueberlassung.von || (erst.ueberlassung.bis ?? "9999-12-31") > dann.ueberlassung.von;
    }).map((g) => `fahrzeuge: „${f.id}“ und „${g.id}“ sind derselben Person zur selben Zeit überlassen. Das wird nicht unterstützt (BMF-Schreiben vom 03.03.2022, Rn. 25). Bitte an ein Lohnbüro oder eine Steuerberatung wenden.`));
    if (zugleich.length > 0) {
      fehler.push(...zugleich);
      continue;
    }
    for (const x of autowechsel(eigene.map((f) => ({ id: f.id, von: f.ueberlassung.von, bis: f.ueberlassung.bis })), b.jahr)) {
      if (typeof x === "string") {
        fehler.push(x);
        continue;
      }
      if (x.tageAlt === x.tageNeu) {
        fehler.push(`fahrzeuge: Im Monat ${x.monat} waren „${x.alt.id}“ und „${x.neu.id}“ gleich viele Tage überlassen. Welches Auto dann zählt, ist amtlich nicht geregelt. Das wird nicht unterstützt. Bitte das Finanzamt fragen.`);
        continue;
      }
      const entfernungen = new Set(eigene.filter((f) => f.id === x.alt.id || f.id === x.neu.id).map((f) => f.ueberlassung.entfernung));
      if (entfernungen.size > 1) fehler.push(`fahrzeuge: „${x.alt.id}“ und „${x.neu.id}“ wechseln im Monat ${x.monat} und haben verschiedene „wege“. Das wird nicht unterstützt.`);
      const [zaehlt, ohne] = x.tageAlt > x.tageNeu ? [x.alt, x.neu] : [x.neu, x.alt];
      monate.set(ohne.id, (monate.get(ohne.id) ?? []).filter((m) => m !== x.monat));
      hinweise.push(`Autowechsel im Monat ${x.monat}: Der Monat zählt nur für „${zaehlt.id}“. Die Person hatte es an mehr Tagen.`);
    }
  }
  return { monate, fehler, hinweise };
}

/** Werte eines Monats nach der 1-%-Regel. Der Grundwert ist ein Vielfaches von 100 €, deshalb bleibt kein Rest. */
export function monatswerte(f: Firmenwagen, grund: Cent, jahr: number): { privatCent: Cent; wegeCent: Cent } {
  const w = ladeWissen("fahrzeug", jahr);
  return {
    privatCent: anteil(grund, w.wert("lohnPrivatSatz"), 100),
    wegeCent: anteil(grund, w.wert("lohnWegeSatz") * (f.ueberlassung.entfernung ?? 0), 10_000),
  };
}

/** Die Umsatzsteuer steckt in den Werten für den Lohn und wird herausgerechnet. Keine Kürzung für Elektroautos, kein Abschlag von 20 % (UStAE Abschnitt 15.23 Abs. 11). */
export function monatsumsatz(f: Firmenwagen, jahr: number): { grundCent: Cent; bruttoCent: Cent; nettoCent: Cent } {
  const grundCent = grundwert(f.listenpreis, 1, ladeWissen("fahrzeug", jahr));
  const { privatCent, wegeCent } = monatswerte(f, grundCent, jahr);
  const satz = ladeWissen("umsatzsteuer", jahr).wert("steuersatzRegel");
  return { grundCent, bruttoCent: privatCent + wegeCent, nettoCent: anteil(privatCent + wegeCent, 100, 100 + satz) };
}

/** Überlassung je Monat, netto zu 19 %: tauschähnlicher Umsatz gegen Arbeitsleistung (§ 1 Abs. 1 Nr. 1, § 3 Abs. 12 Satz 2 UStG). Auch ohne Vorsteuer aus dem Kauf. */
export function ueberlassungsumsaetze(b: Buchhaltung): (Wertabgabe & { id: string })[] {
  const { monate } = zaehleFirmenwagenmonate(b);
  return firmenwagen(b).flatMap((f) => (monate.get(f.id) ?? []).map((m) => ({ id: f.id, datum: monatsende(tag(b.jahr, m, 1)), betrag: monatsumsatz(f, b.jahr).nettoCent })));
}

export interface Ueberlassungsmonat {
  fahrzeug: string;
  text: string;
  /** letzter Tag des Monats */
  datum: string;
  /** Wert für den Lohn, derselbe wie im Befehl „firmenwagen“ */
  lohnCent: Cent;
  umsatzsteuerCent: Cent;
}

/**
 * Werte für die Buchführung. Der Lohn ist Personalaufwand, die Umsatzsteuer darin eine Schuld, der Rest ein Ertrag in gleicher Höhe:
 * Das Auto kostet über Abschreibung, Raten und laufende Kosten schon Gewinn. Zusätzlich mindert ihn nur die Umsatzsteuer.
 */
export function ueberlassungsmonate(b: Buchhaltung): Ueberlassungsmonat[] {
  const { monate } = zaehleFirmenwagenmonate(b);
  return firmenwagen(b).flatMap((f) => {
    const t = lohnTeiler(b, f);
    if (typeof t === "string") throw new SteuernFehler(`Fahrzeug „${f.id}“: ${t}`);
    const { privatCent, wegeCent } = monatswerte(f, grundwert(f.listenpreis, t, ladeWissen("fahrzeug", b.jahr)), b.jahr);
    const { bruttoCent, nettoCent } = monatsumsatz(f, b.jahr);
    const werte = { lohnCent: privatCent + wegeCent, umsatzsteuerCent: bruttoCent - nettoCent };
    if (werte.lohnCent < werte.umsatzsteuerCent) throw new SteuernFehler(`Fahrzeug „${f.id}“: Der Wert für den Lohn ist kleiner als die Umsatzsteuer darauf. Stimmt „listenpreis“? Gemeint ist der Neupreis bei der ersten Zulassung, nicht der Kaufpreis.`);
    return (monate.get(f.id) ?? []).map((m) => ({ fahrzeug: f.id, text: f.text, datum: monatsende(tag(b.jahr, m, 1)), ...werte }));
  });
}

export function pruefeFirmenwagen(b: Buchhaltung, kosten: readonly (Ausgabe | Anlage)[], fehler: string[], hinweise: string[]): void {
  const { firma, jahr } = b;
  const alle = firmenwagen(b);
  const silvester = tag(jahr, 12, 31);
  for (const f of b.fahrzeuge ?? []) if (f.zuordnung !== "ueberlassen") fehler.push(`Fahrzeug „${f.id}“: ${NUR_UEBERLASSEN}`);
  if ((b.fahrzeuge ?? []).length === 0) fehler.push(`Buchung ${kosten.map((x) => `„${x.id}“`).join(", ")}: Zu den Autokosten fehlt der Abschnitt „fahrzeuge“. ${NUR_UEBERLASSEN}`);
  if (alle.length > 0 && firma.umsatzsteuer === "kleinunternehmer") fehler.push("fahrzeuge: Firmenwagen bei Kleinunternehmern werden nicht unterstützt. Die Überlassung ist ein Umsatz und zählt für die Umsatzgrenze mit. Bitte an eine Steuerberatung wenden.");
  for (const f of alle) {
    const u = f.ueberlassung;
    const melde = (text: string): void => void fehler.push(`Fahrzeug „${f.id}“: ${text}`);
    const eigene = kosten.filter((x) => x.fahrzeug === f.id);
    const anlagen = eigene.filter((x) => x.art === "anlage");
    const privat = eigene.filter((x) => x.art === "ausgabe" && x.privatauto);
    if (privat.length > 0) melde(`„privatauto“ gibt es nur bei einem privaten Auto, dieses gehört der Gesellschaft: ${privat.map((x) => `„${x.id}“`).join(", ")}.`);
    if (f.listenpreis === 0) melde("„listenpreis“ muss größer als 0,00 sein.");
    const kauf = anlagen[0]?.leistungsdatum;
    if (f.leasing && kauf && ![0, 1].includes(tageZwischen(f.leasing.ende, kauf))) melde(`Das Leasing endet am ${tagAlsText(f.leasing.ende)}, gekauft ist das Auto am ${tagAlsText(kauf)}. Beides muss aneinander anschließen. Trag bei „ende“ den letzten Tag ein, an dem es geleast war.`);
    if (f.leasing ? anlagen.length > 1 : anlagen.length !== 1) melde(anlagen.length === 0 ? "Es fehlt der Kauf als „anlage“ mit „gruppe“: „kfz“ oder der Abschnitt „leasing“. Die Gesellschaft muss das Auto selbst gekauft oder geleast haben." : "Es gehören mehrere Anlagen dazu. Jedes Auto braucht ein eigenes Fahrzeug.");
    if (!f.leasing && eigene.some((x) => x.art === "ausgabe" && x.kategorie === "kfzLeasing")) melde("Es hat Leasingraten, aber der Abschnitt „leasing“ fehlt.");
    const e = besitz(b, f);
    if (!e) continue;
    const erste = u.ersteUeberlassung;
    if (u.von < e.von) melde(`Es ist ab dem ${tagAlsText(u.von)} überlassen, gehört der Gesellschaft aber erst seit dem ${tagAlsText(e.von)}. ${VORHER_GELEAST}`);
    else if (erste && erste < e.von) melde(`„ersteUeberlassung“ ist der ${tagAlsText(erste)}, das Auto gehört der Gesellschaft aber erst seit dem ${tagAlsText(e.von)}. ${VORHER_GELEAST}`);
    if (e.bis !== null && (u.bis === null ? e.bis < silvester : u.bis > e.bis)) melde(`Die Gesellschaft hat das Auto nur bis zum ${tagAlsText(e.bis)}. Trag bei „bis“ den letzten Tag der privaten Nutzung ein, spätestens diesen.`);
    if (firma.gruendung && e.von < firma.gruendung) melde(`Es gehört seit dem ${tagAlsText(e.von)} der Gesellschaft, die Tätigkeit begann laut „firma“ erst am ${tagAlsText(firma.gruendung)}. Ein eingebrachtes Auto wird nicht unterstützt.`);
    if (firma.ende && (u.bis === null ? firma.ende < silvester : u.bis > firma.ende)) melde(`Die Tätigkeit endet am ${tagAlsText(firma.ende)}, die Überlassung läuft länger. Trag bei „bis“ den letzten Tag ein.`);
    const da = einsatzIm(e, jahr);
    const genutzt = zeit(f, jahr);
    const frei = !da ? [] : !genutzt ? [da] : [{ von: da.von, bis: plusTage(genutzt.von, -1) }, { von: plusTage(genutzt.bis, 1), bis: da.bis }].filter((z) => z.von <= z.bis);
    if (frei.length > 0) hinweise.push(`„${f.id}“ gehört der Gesellschaft, ist aber ${frei.map((z) => `vom ${tagAlsText(z.von)} bis zum ${tagAlsText(z.bis)}`).join(" und ")} niemandem überlassen. Gerechnet ist für diese Tage keine private Nutzung. Fuhr es doch jemand privat, stimmt das Ergebnis nicht.`);
    const t = lohnTeiler(b, f);
    if (typeof t === "string") melde(t);
  }
  if (fehler.length > 0) return;
  const wahl = zaehleFirmenwagenmonate(b);
  fehler.push(...wahl.fehler);
  hinweise.push(...wahl.hinweise);
  const ohne = b.buchungen.filter((x) => x.art === "ausgabe" && x.kategorie === "fahrtkosten" && !x.fahrzeug && jahrVon(x.leistungsdatum) === jahr);
  if (alle.length > 0 && ohne.length > 0) hinweise.push(`Gehören diese Fahrtkosten zu einem Auto der Gesellschaft, z. B. Tanken, Strom oder Werkstatt? Dann trag dort „fahrzeug“ ein: ${ohne.map((x) => `„${x.id}“`).join(", ")}. Bei Bahn, Flug und Taxi ist nichts zu tun.`);
}
