import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  AKTE_ARTEN, AKTE_AUSSCHLUESSE, AKTE_FORMAT, EINKUNFTSARTEN, ERKLAERUNGSARTEN, ERKLAERUNGSORTE, type Einkunftsart, FIRMENARTEN, type Gesamtbildangaben, TAETIGKEITEN, type Abgabe, type Akte, type Akteart, type AkteAusschluss, type Aktenjahr, type Aktenzahlung, type Jahrespunkt, type Meldungen, PUNKTE, VORAUSZAHLUNG_JE_ART, ZAHLUNGSARTEN, type Zahlungsart,
} from "./format.ts";

/**
 * Name und eigene Fristen stehen im Kalender, und der liegt oft bei einem fremden Anbieter.
 * Tage und einzelne Jahreszahlen sind erlaubt, alles andere mit vielen Ziffern oder einer Währung nicht.
 */
const ohneJahre = (text: string): string => text.replace(/\b\d{1,2}\.\d{1,2}\.(?:\d{4}\b)?|\b\d{4}-\d{2}-\d{2}\b|\b20[1-3]\d\b(?!\s+\d)/g, " ");
function verraetEtwas(text: string): boolean {
  const ohneTage = ohneJahre(text);
  return /€|\b(?:eur|euro)\b/i.test(ohneTage) || /\d[\d./ '-]*\d{2}[\d./ '-]*\d/.test(ohneTage) || /\d[,.]\d/.test(ohneTage) || /\p{Cc}/u.test(text);
}

function kalendertext(l: HoldingLeser, feld: string): string {
  const text = l.text(feld);
  // „Firma 4711“ ist ein Name. Eine einzelne Zahl mit vier Ziffern darf darin stehen.
  if (verraetEtwas(feld === "name" ? text.replace(/(?<![\d./,-] ?)\b\d{4}\b(?! ?[\d./,-])/, " ") : text)) l.melde(`„${feld}“ steht auch im Kalender. Bitte ohne Beträge, Steuernummern und andere lange Nummern schreiben, Tage mit Punkt am Ende, z. B. „30.11.“.`);
  // Der Name einer Firma darf drei Ziffern haben, eine Frist wie „Miete 500“ nicht.
  else if (feld === "was" && /\d{3}/.test(ohneJahre(text).replace(/§+\s*\d+/g, " "))) l.melde(`„${feld}“ steht auch im Kalender. Bitte ohne Beträge und lange Nummern schreiben.`);
  if (text.length > 120) l.melde(`„${feld}“ ist zu lang. Möglich sind 120 Zeichen.`);
  return text;
}

/** Ein Tag, an dem etwas geschehen ist, kann nicht in der Zukunft liegen. */
function geschehen(l: HoldingLeser, feld: string, heute: Tag): Tag {
  const am = l.tag(feld);
  if (am > heute) l.melde(`„${feld}“ liegt mit dem ${tagAlsText(am)} in der Zukunft. Trag nur ein, was schon geschehen ist.`);
  return am;
}

function leseUebertragung(l: HoldingLeser): Pick<Abgabe, "transferticket" | "ergebnis"> {
  const transferticket = l.textOderNull("transferticket");
  if (transferticket !== null && transferticket.length > 100) l.melde("„transferticket“ ist zu lang. Möglich sind 100 Zeichen.");
  return { transferticket, ergebnis: l.hat("ergebnis") ? l.auswahl("ergebnis", ["angenommen", "abgelehnt"] as const) : null };
}

function leseAbgabe(l: HoldingLeser, heute: Tag): Abgabe {
  const wann = (feld: string): Tag | null => (l.hat(feld) ? geschehen(l, feld, heute) : null);
  const a: Abgabe = { frist: l.text("frist"), abgegebenAm: wann("abgegebenAm"), ...leseUebertragung(l), betrag: l.hat("betrag") ? l.betrag("betrag") : null, bezahltAm: wann("bezahltAm"), lastschrift: l.jaNein("lastschrift", false) };
  if (a.abgegebenAm === null && (a.transferticket !== null || a.ergebnis !== null)) l.melde("„transferticket“ und „ergebnis“ brauchen „abgegebenAm“.");
  return a;
}

function lesePunkte(l: HoldingLeser, art: Akteart, jahr: number, pflicht: boolean, heute: Tag): Jahrespunkt[] {
  const punkte = Object.entries(PUNKTE[art]).map(([schluessel, { bezeichnung, staende, frist }]): Jahrespunkt => {
    if (!l.hat(schluessel)) l.melde(`„${schluessel}“ fehlt (${bezeichnung}). Möglich sind: ${staende.join(", ")}.`);
    const p = l.abschnitt(schluessel);
    const stand = p.auswahl("stand", staende);
    const geschehenIst = ["abgegeben", "bescheid-da", "erledigt", "offengelegt"].includes(stand);
    if (!geschehenIst && p.hat("am")) p.melde(`„am“ passt nicht zum Stand „${stand}“.`);
    const am = geschehenIst ? geschehen(p, "am", heute) : null;
    if (am !== null && am <= tag(jahr, 12, 31)) p.melde(`Der ${tagAlsText(am)} liegt vor dem Ende von ${jahr}. Das geht erst danach.`);
    const bis = p.hat("bis") ? p.tag("bis") : null;
    if (bis !== null && frist !== "erklaerung") p.melde("„bis“ gibt es nur bei Steuererklärungen, EÜR und E-Bilanz. Das Finanzamt kann diese Frist nicht verlängern.");
    if (bis !== null && bis <= tag(jahr, 12, 31)) p.melde(`„bis“ liegt vor dem Ende von ${jahr}.`);
    const grund = stand === "nicht-noetig" ? p.text("grund") : null;
    if (stand === "nicht-noetig" && schluessel === "einkommensteuer" && pflicht) p.melde("„nicht-noetig“ passt nicht zu „einkommensteuerPflicht“: true.");
    const elster = frist === "erklaerung" && (stand === "abgegeben" || stand === "bescheid-da") ? leseUebertragung(p) : { transferticket: null, ergebnis: null };
    if (stand === "bescheid-da" && elster.ergebnis === "abgelehnt") p.melde("„abgelehnt“ passt nicht zu „bescheid-da“.");
    const geprueft = stand === "bescheid-da" && p.jaNein("geprueft", false);
    p.unbekannteFelder();
    return { schluessel, stand, am, bis, grund, ...elster, geprueft };
  });
  l.unbekannteFelder();
  const am = (schluessel: string): Tag | null => punkte.find((p) => p.schluessel === schluessel)?.am ?? null;
  const [aufgestellt, festgestellt] = [am("abschluss"), am("feststellung")];
  if (art === "gesellschaft" && festgestellt !== null && (aufgestellt === null || festgestellt < aufgestellt)) l.melde("„feststellung“ geht erst, wenn der Abschluss aufgestellt ist. Bitte „abschluss“ prüfen.");
  return punkte;
}

function leseMeldungen(l: HoldingLeser): Meldungen {
  const m: Meldungen = {
    voranmeldung: l.auswahl("voranmeldung", ["monat", "quartal", "keine"]),
    dauerfristverlaengerung: l.antwort("dauerfristverlaengerung"),
    zusammenfassendeMeldung: l.auswahl("zusammenfassendeMeldung", ["monat", "quartal", "keine"]),
    lohnsteuer: l.auswahl("lohnsteuer", ["monat", "quartal", "jahr", "keine"]),
    nurSteuerfreieUmsaetze: l.jaNein("nurSteuerfreieUmsaetze", false),
  };
  if (m.voranmeldung === "keine" && m.dauerfristverlaengerung) l.melde("„dauerfristverlaengerung“ gibt es nur mit Voranmeldungen.");
  l.unbekannteFelder();
  return m;
}

function leseQuartale(l: HoldingLeser, steuer: string): number[] {
  const wert = l.roh(steuer);
  if (Array.isArray(wert) && wert.every((q: unknown) => q === 1 || q === 2 || q === 3 || q === 4) && new Set(wert).size === wert.length) return [...wert as number[]].sort();
  l.melde(`„${steuer}“ braucht die Quartale, für die ein Bescheid eine Vorauszahlung nennt, z. B. [1, 2, 3, 4]. Keine: [].`);
  return [];
}

function leseJahr(l: HoldingLeser, art: Akteart, jahre: readonly number[], heute: Tag): Aktenjahr {
  const jahr = l.ganzeZahl("jahr", 1900, 2999);
  if (!jahre.includes(jahr)) l.melde(`Das Jahr ${jahr} wird nicht unterstützt. Vorhanden: ${jahre.join(", ")}. Eine alte Frist kannst du unter „weitere“ eintragen.`);
  const einkommensteuerPflicht = art === "person" && l.antwort("einkommensteuerPflicht");
  const v = l.abschnitt("vorauszahlungen");
  const vorauszahlungen = VORAUSZAHLUNG_JE_ART[art].map((steuer) => ({ steuer, quartale: leseQuartale(v, steuer) }));
  v.unbekannteFelder();
  return {
    jahr, einkommensteuerPflicht, vorauszahlungen,
    steuerberatung: l.antwort("steuerberatung"),
    punkte: lesePunkte(l.abschnitt("stand"), art, jahr, einkommensteuerPflicht, heute),
    meldungen: art === "person" ? null : leseMeldungen(l.abschnitt("meldungen")),
  };
}

function leseZahlung(l: HoldingLeser, name: string, heute: Tag): Aktenzahlung {
  const z: Aktenzahlung = {
    am: geschehen(l, "am", heute),
    richtung: l.auswahl("richtung", ["an", "von"]),
    partner: l.text("partner"),
    art: l.auswahl("art", Object.keys(ZAHLUNGSARTEN) as Zahlungsart[]),
    betrag: l.groesserNull("betrag"),
  };
  if (z.partner === name) l.melde("„partner“ ist diese Akte selbst. Gemeint ist die andere Seite.");
  return z;
}

function leseGesamtbild(l: HoldingLeser): Gesamtbildangaben {
  const texte = (feld: string): string[] => {
    const wert = l.roh(feld);
    if (Array.isArray(wert) && wert.every((x: unknown) => typeof x === "string" && x.trim() !== "")) return wert as string[];
    l.melde(`„${feld}“ muss eine Liste mit Texten sein. Gibt es nichts, [] schreiben.`);
    return [];
  };
  const arten = Object.keys(EINKUNFTSARTEN);
  const einkuenfte = texte("einkuenfte").filter((e): e is Einkunftsart => {
    if (!arten.includes(e)) l.melde(`„${e}“ unter „einkuenfte“ gibt es nicht. Möglich sind: ${arten.join(", ")}. Alles andere gehört in eigenen Worten unter „anderes“.`);
    return arten.includes(e);
  });
  const bild: Gesamtbildangaben = {
    einkuenfte: [...new Set(einkuenfte)], anderes: texte("anderes"),
    betriebe: l.liste("betriebe", (x) => ({ akte: x.text("akte"), taetigkeit: x.auswahl("taetigkeit", TAETIGKEITEN), gleichesFinanzamt: x.antwort("gleichesFinanzamt") })),
    firmen: l.liste("firmen", (x) => ({ akte: x.text("akte"), art: x.auswahl("art", FIRMENARTEN) })),
    beteiligungen: l.liste("beteiligungen", (x) => {
      const b = { von: x.text("von"), an: x.text("an"), anteil: x.prozent("anteil", 100) };
      if (b.anteil === 0) x.melde("„anteil“ muss größer als 0 sein.");
      return b;
    }),
    darlehen: l.liste("darlehen", (x) => ({ von: x.text("von"), an: x.text("an"), zinsen: x.antwort("zinsen") })),
    erklaerungen: l.hat("erklaerungen") ? l.liste("erklaerungen", (x) => {
      const e = { jahr: x.ganzeZahl("jahr", 2025, 2100), von: x.text("von"), an: x.text("an"), art: x.auswahl("art", ERKLAERUNGSARTEN), wo: x.auswahl("wo", ERKLAERUNGSORTE), betragCent: x.betrag("betrag"), grund: x.text("grund") };
      if (e.betragCent === 0) x.melde("„betrag“ darf nicht 0 sein.");
      if (e.art === "darlehen" && (e.wo !== "empfaenger" || e.betragCent < 0)) x.melde("Bei „darlehen“ gehört „wo“ auf \"empfaenger\", und der Betrag ist der aus der Abschlussdatei, ohne Minus.");
      return e;
    }) : [],
  };
  l.unbekannteFelder();
  return bild;
}

export function leseAkte(pfad: string, inhalt: string, heute: Tag): Akte {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== AKTE_FORMAT) throw new SteuernFehler(`„format“ muss "${AKTE_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const art = l.auswahl("art", Object.keys(AKTE_ARTEN) as Akteart[]);
  // Ohne die Art sind alle weiteren Meldungen falsch.
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const name = kalendertext(l, "name");
  if (!l.hat("seit")) l.melde("„seit“ fehlt: Tag, an dem Betrieb oder Gesellschaft begann, oder null, wenn es vor 2025 war. Bei Personen null.");
  const seit = l.roh("seit") === null || !l.hat("seit") ? null : l.tag("seit");
  if (!l.hat("allesErledigtBis")) l.melde("„allesErledigtBis“ fehlt: Bis zu welchem Tag sind alle fälligen Meldungen und Vorauszahlungen erledigt? null, wenn das niemand sicher weiß.");
  const allesErledigtBis = l.roh("allesErledigtBis") === null || !l.hat("allesErledigtBis") ? null : geschehen(l, "allesErledigtBis", heute);
  const unterstuetzt = unterstuetzteJahre("uebersicht");
  const akte: Akte = {
    pfad, name, art, seit, allesErledigtBis,
    jahre: l.liste("jahre", (x) => leseJahr(x, art, unterstuetzt, heute)).sort((a, b) => a.jahr - b.jahr),
    abgaben: l.liste("abgaben", (x) => leseAbgabe(x, heute)),
    erledigt: l.liste("erledigt", (x) => ({ frist: x.text("frist"), am: geschehen(x, "am", heute) })),
    weitere: l.liste("weitere", (x) => ({ was: kalendertext(x, "was"), bis: x.tag("bis"), erledigtAm: x.hat("erledigtAm") && x.roh("erledigtAm") !== null ? geschehen(x, "erledigtAm", heute) : null })),
    zahlungen: l.liste("zahlungen", (x) => leseZahlung(x, name, heute)),
    gesamtbild: l.hat("gesamtbild") ? leseGesamtbild(l.abschnitt("gesamtbild")) : null,
  };
  if (akte.gesamtbild !== null && art !== "person") l.melde("„gesamtbild“ gehört nur in die Akte der Person.");
  if (akte.jahre.length === 0) l.melde("„jahre“ ist leer. Trag mindestens ein Jahr ein.");
  const doppelt = <T>(werte: readonly T[]): T[] => [...new Set(werte.filter((w, i) => werte.indexOf(w) !== i))];
  for (const j of doppelt(akte.jahre.map((x) => x.jahr))) l.melde(`Das Jahr ${j} steht doppelt unter „jahre“.`);
  for (const f of doppelt([...akte.erledigt, ...akte.abgaben].map((x) => x.frist))) l.melde(`„${f}“ steht doppelt unter „erledigt“ oder „abgaben“.`);
  for (const w of doppelt(akte.weitere.map((x) => `${x.was}, ${tagAlsText(x.bis)}`))) l.melde(`„${w}“ steht doppelt unter „weitere“.`);
  if (seit !== null) for (const { jahr } of akte.jahre) if (jahr < jahrVon(seit)) l.melde(`Das Jahr ${jahr} liegt vor „seit“ (${tagAlsText(seit)}).`);
  const a = l.abschnitt("ausschluss");
  for (const [frage, text] of Object.entries(AKTE_AUSSCHLUESSE) as [AkteAusschluss, string][]) if (a.antwort(frage)) fehler.push(`Nicht unterstützt: ${text}`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return akte;
}
