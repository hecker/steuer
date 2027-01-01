import { alsEinnahme } from "../buchungen/abgang.ts";
import type { Buchhaltung, Einnahme, Zeitspanne } from "../buchungen/format.ts";
import { type Tag, jahrVon, monatVon, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe, volleEuro } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { berechneVoranmeldung } from "./voranmeldung.ts";
import { type Vorgang, frageNachRueckzahlung, frageNachZahlung, korrekturtag, rechnungSpaetestensFolgemonat, vorgaengeAusBuchungen } from "./vorgaenge.ts";
import { type Frist, type Zeitraum, abgabefrist, leseZeitraum, monateIm } from "./zeitraum.ts";

export type ZmArt = "ware" | "leistung";

/** Eine Zeile der Meldung: ein Kunde und eine Art von Umsatz */
export interface ZmZeile {
  ustId: string;
  art: ZmArt;
  /** Spalte 3 des Vordrucks, leer bei Waren */
  kennzeichen: string;
  betragCent: Cent;
  /** Ganze Euro für das Formular. null: Der Betrag hat Cent, und dafür gibt es keine amtliche Regel. */
  eingabe: string | null;
  /** false: Der Aufbau passt nicht zur Liste des Bundeszentralamts. Ob die Nummer gültig ist, wird nie geprüft. */
  aufbauPasst: boolean;
  buchungen: string[];
}

export interface ZmMeldung {
  bezeichnung: string;
  von: Tag;
  bis: Tag;
  /** false: keine Umsätze, also keine Meldung */
  noetig: boolean;
  frist: Frist;
  zeilen: ZmZeile[];
  summeCent: Cent;
}

/** Vergleich mit einer Voranmeldung. Gezeigt werden immer alle Voranmeldungen des Quartals. */
export interface ZmAbgleich {
  /** Voranmeldungszeitraum, z. B. „April 2026“ */
  voranmeldung: string;
  kennzahl: string;
  text: string;
  /** Umsätze der Meldung, die in diesen Voranmeldungszeitraum gehören */
  meldungCent: Cent;
  /** null: Die Voranmeldung bricht mit einer Frage ab, es gibt nichts zu vergleichen */
  voranmeldungCent: Cent | null;
  /** Was in der Voranmeldung steht, in vollen Euro */
  eingetragenCent: Cent | null;
  /** true nur, wenn jede einzelne Buchung auf beiden Seiten steht, nicht schon bei gleicher Summe. null: offen, weil die Voranmeldung abbricht */
  stimmt: boolean | null;
  /** Buchungen, die nur auf einer Seite stehen oder mit anderem Betrag */
  abweichend: string[];
}

export interface ZusammenfassendeMeldung {
  art: "zusammenfassende-meldung";
  jahr: number;
  firma: string;
  zeitraum: Zeitraum;
  abgabe: { noetig: boolean; grund: string };
  /** Wie oft Waren zu melden sind. gemischt: Die Grenze wurde im zweiten Monat des Quartals überschritten. null: Kleinunternehmer oder keine Waren */
  rhythmusWaren: "monat" | "quartal" | "gemischt" | null;
  grundRhythmus: string | null;
  meldungen: ZmMeldung[];
  abgleich: ZmAbgleich[];
  /** Hält die Abgabe auf. Dieselben Texte stehen auch unter `hinweise`. */
  offen: string[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

export const ZM_NICHT_UNTERSTUETZT: readonly string[] = [
  "Dreiecksgeschäfte mit Waren zwischen drei EU-Ländern. Sie zählen auch für die Grenze zur monatlichen Meldung mit.",
  "Eigene Waren in ein anderes EU-Land bringen, z. B. in ein Lager dort, auch Konsignationslager",
  "Verkauf neuer Fahrzeuge in andere EU-Länder",
  "Dienstleistungen, die im Land des Kunden steuerfrei sind. Sie gehören nicht in die Meldung.",
  "Dauerleistungen über mehr als ein Jahr ohne Teilabrechnung: Sie zählen spätestens am Jahresende",
  "Meldung einmal im Jahr für Firmen, die von Voranmeldungen befreit sind (§ 18a Abs. 9 UStG)",
  "Berichtigung einer schon abgegebenen Meldung, eigene Meldung einer Organgesellschaft",
];

export interface Umsatz {
  id: string;
  ustId: string;
  art: ZmArt;
  betrag: Cent;
  datum: Tag;
  /** Gutschrift ohne Angabe, ob die Rechnung schon bezahlt war: der Tag, der dann gelten würde. null: noch nicht zurückgezahlt */
  oder?: Tag | null;
  /** Das Geld floss laut Buchung vor der Änderung zurück: der Tag der Änderung */
  aenderung?: Tag;
  leistungsdatum: Tag;
  /** Rechnung in einem früheren Monat als die Lieferung */
  rechnungVorher: boolean;
}

/** Quartale fortlaufend gezählt, damit der Jahreswechsel kein Sonderfall ist */
const quartalNr = (t: Tag): number => jahrVon(t) * 4 + Math.ceil(monatVon(t) / 3) - 1;
const quartalVon = (nr: number): Zeitraum => leseZeitraum(`${Math.floor(nr / 4)}-Q${(nr % 4) + 1}`);
const monat = (t: Tag): string => t.slice(0, 7);
const inSpanne = (s: Zeitspanne | null, m: string): boolean => s !== null && m >= s.seit && (s.bis === null || m <= s.bis);
const moeglicheTage = (u: Umsatz): Tag[] => [u.datum, ...(u.oder ? [u.oder] : [])];
/** Ob die fehlende Angabe zur Zahlung ändert, wohin der Umsatz gehört */
const strittig = (u: Umsatz, ort: (t: Tag) => number | string): boolean => u.oder !== undefined && (u.oder === null || ort(u.oder) !== ort(u.datum));
const ids = (liste: readonly { id: string }[]): string => [...new Set(liste.map((x) => `„${x.id}“`))].join(", ");

/** Zeitraum nach § 18a Abs. 8 UStG. Änderungen zählen, wenn sie eintreten oder das Geld zurückfließt, egal wann die Gutschrift geschrieben ist (UStAE 18a.4, 17.1 Abs. 2). */
function alsUmsatz(b: Omit<ReturnType<typeof alsEinnahme>, "korrektur" | "rechnungBezahlt" | "vorschrift"> & Pick<Einnahme, "korrektur" | "rechnungBezahlt">): Umsatz[] {
  if ((b.steuerfall !== "eu-lieferung" && b.steuerfall !== "eu-leistung") || b.ustIdKunde === null) return [];
  const ware = b.steuerfall === "eu-lieferung" && !b.korrektur;
  const { datum, oder, aenderung } = b.korrektur ? korrekturtag(b) : { datum: ware ? rechnungSpaetestensFolgemonat(b) : b.leistungsdatum };
  if (datum === null) return [];
  return [{
    id: b.id, ustId: b.ustIdKunde, art: b.steuerfall === "eu-lieferung" ? "ware" : "leistung", betrag: b.netto,
    datum, ...(oder !== undefined && { oder }), ...(aenderung && { aenderung }),
    leistungsdatum: b.leistungsdatum,
    rechnungVorher: ware && monat(b.rechnungsdatum) < monat(b.leistungsdatum),
  }];
}

interface Rhythmus {
  art: "monat" | "quartal" | "gemischt";
  grund: string;
  hinweise: string[];
}

/** Vorjahr laut Angabe kleiner als in der Datei. Kein Abbruch: Eine Gutschrift aus dem Vorjahr kann in dieser Datei fehlen. */
function widerspruchVorjahr({ jahr, zusammenfassendeMeldung: angaben }: Buchhaltung, umsaetze: readonly Umsatz[], quartal: Zeitraum, wissen: Wissen): string[] {
  const nr = quartalNr(quartal.von);
  return (angaben?.warenVorjahr ?? []).flatMap(({ zeitraum, betrag }) => {
    const q = leseZeitraum(zeitraum);
    if (q.jahr === jahr || quartalNr(q.von) < nr - wissen.wert("vorquartale")) return [];
    const inDatei = umsaetze.filter((u) => u.art === "ware" && moeglicheTage(u).some((t) => t >= q.von && t <= q.bis));
    const betragDatei = summe(inDatei.map((u) => u.betrag));
    if (betragDatei <= betrag) return [];
    return [`Bitte klären: „warenVorjahr“ nennt für ${zeitraum} ${alsText(betrag)}, in dieser Datei stehen dafür aber ${alsText(betragDatei)} (${ids(inDatei)}). Das passt nur, wenn Gutschriften aus diesem Quartal hier fehlen. Gerechnet ist mit deiner Angabe. Berichtige den Betrag oder trag die Gutschriften nach. Lag die Summe über ${alsText(wissen.wert("grenzeWarenQuartal"))}, meldest du je Monat.`];
  });
}

function bestimmeRhythmus({ firma, buchungen, zusammenfassendeMeldung: angaben }: Buchhaltung, umsaetze: readonly Umsatz[], quartal: Zeitraum, wissen: Wissen): Rhythmus {
  const grenze = wissen.wert("grenzeWarenQuartal");
  const nr = quartalNr(quartal.von);
  const waren = (n: number): Umsatz[] => umsaetze.filter((u) => u.art === "ware" && quartalNr(u.datum) === n);
  const endsumme = (n: number): Cent => summe(waren(n).map((u) => u.betrag));
  /** Tag, an dem die Summe im Quartal erstmals über der Grenze liegt */
  const ueberschritten = (n: number): Tag | null => {
    const tage = [...new Set(waren(n).map((u) => u.datum))].sort();
    return tage.find((t) => summe(waren(n).filter((u) => u.datum <= t).map((u) => u.betrag)) > grenze) ?? null;
  };
  // Nur im laufenden Quartal offen: „im Laufe“ in Satz 3. Für vorige Quartale zählt nach Satz 2 die Summe am Ende.
  const wiederDarunter = (): string[] => (ueberschritten(nr) !== null && endsumme(nr) <= grenze
    ? [`Offen: Im ${quartal.bezeichnung} lag die Summe der Waren zwischendurch über ${alsText(grenze)}, am Ende durch Gutschriften nicht mehr. Ob dann weiter je Monat zu melden ist, ist nicht ausdrücklich geregelt. Das Programm bleibt beim Monat. Frag im Zweifel das Bundeszentralamt.`]
    : []);

  const unbekannt: string[] = [];
  const fraglich: Umsatz[] = [];
  const leer: string[] = [];
  for (let n = nr - 1; n >= nr - wissen.wert("vorquartale"); n--) {
    const q = quartalVon(n);
    const vorBeginn = firma.gruendung !== null && q.bis < firma.gruendung;
    if (vorBeginn && waren(n).length > 0) {
      throw new SteuernFehler(`${q.bezeichnung} liegt vor dem Beginn der Tätigkeit am ${tagAlsText(firma.gruendung as Tag)}. Es gibt aber Waren dafür: ${ids(waren(n))}. Bitte „gruendung“ oder das Datum prüfen.`);
    }
    const eigenesJahr = q.jahr === quartal.jahr;
    // Die Datei kennt nur das eigene Jahr vollständig. Für das Vorjahr zählt die Angabe.
    const betrag = eigenesJahr ? endsumme(n) : angaben?.warenVorjahr?.find((v) => v.zeitraum === q.schluessel)?.betrag ?? (vorBeginn ? 0 : null);
    // Fehlt bei Gutschriften die Angabe zur Zahlung, kann die Summe höher oder niedriger sein. Es zählt nur, wenn die Grenze dazwischen liegt.
    const offen = eigenesJahr ? umsaetze.filter((u) => u.art === "ware" && moeglicheTage(u).some((t) => quartalNr(t) === n) && strittig(u, quartalNr)) : [];
    if (offen.length > 0) {
      const sicher = summe(waren(n).filter((u) => !offen.includes(u)).map((u) => u.betrag));
      if (sicher > grenze && sicher + summe(offen.map((u) => u.betrag)) <= grenze) {
        fraglich.push(...offen);
        continue;
      }
    }
    if (betrag === null) unbekannt.push(q.schluessel);
    else if (betrag > grenze) return { art: "monat", grund: `Im ${q.bezeichnung} lagen die Waren in andere EU-Länder über ${alsText(grenze)}. Deshalb meldest du sie je Monat.`, hinweise: [] };
    if (eigenesJahr && !vorBeginn && waren(n).length === 0 && !buchungen.some((b) => "leistungsdatum" in b && b.leistungsdatum >= q.von && b.leistungsdatum <= q.bis)) leer.push(q.bezeichnung);
  }

  const seit = ueberschritten(nr);
  const stelle = seit === null ? null : monatVon(seit) - monatVon(quartal.von);
  const drueber = seit === null ? "" : `Am ${tagAlsText(seit)} lagen die Waren in andere EU-Länder im ${quartal.bezeichnung} über ${alsText(grenze)}.`;
  if (stelle === 0) return { art: "monat", grund: `${drueber} Deshalb meldest du sie je Monat.`, hinweise: wiederDarunter() };
  const gewaehlt = angaben?.warenMonatlich ?? null;
  const monate = [0, 1, 2].map((i) => monat(tag(quartal.jahr, monatVon(quartal.von) + i, 1)));
  if (gewaehlt !== null && monate.some((m) => inSpanne(gewaehlt, m))) {
    const bindung = wissen.wert("bindungMonate");
    const nummer = (m: string): number => Number(m.slice(0, 4)) * 12 + Number(m.slice(5));
    return {
      art: "monat", grund: "Du meldest Waren freiwillig je Monat („warenMonatlich“).",
      hinweise: [
        `Die freiwillige monatliche Meldung zeigst du dem Bundeszentralamt in der ersten Monatsmeldung an. Sie gilt bis zum Widerruf, mindestens ${bindung} Monate.`,
        ...(gewaehlt.bis !== null && nummer(gewaehlt.bis) - nummer(gewaehlt.seit) + 1 < bindung ? [`Bitte klären: „warenMonatlich“ endet vor Ablauf der ${bindung} Monate. Das geht nur in begründeten Einzelfällen und schriftlich beim Bundeszentralamt.`] : []),
        ...(monate.every((m) => inSpanne(gewaehlt, m)) ? [] : [`„warenMonatlich“ gilt nur für einen Teil des Quartals. Das Programm rechnet das ganze ${quartal.bezeichnung} je Monat.`]),
      ],
    };
  }
  if (fraglich.length > 0 && waren(nr).length > 0) throw new SteuernFehler(frageNachZahlung(fraglich.map((u) => u.id), quartalVon(quartalNr((fraglich[0] as Umsatz).datum)).bezeichnung));
  if (unbekannt.length > 0 && waren(nr).length > 0) {
    throw new SteuernFehler(`Ob du Waren je Monat oder je Quartal meldest, hängt auch vom Vorjahr ab. Trag in „zusammenfassendeMeldung“ unter „warenVorjahr“ die Summe der Waren in andere EU-Länder ein, notfalls "0,00", für: ${[...unbekannt].reverse().join(", ")}. Hast du erst danach angefangen, reicht „gruendung“.`);
  }
  const ohneBuchungen = leer.length === 0 ? [] : [`Ohne Buchungen in dieser Datei und deshalb mit 0,00 € gerechnet: ${leer.reverse().join(", ")}. Gab es dort Waren in andere EU-Länder, trag sie nach.`];
  if (stelle === 1) {
    return {
      art: "gemischt", grund: `${drueber} Deshalb meldest du die ersten beiden Monate zusammen und ab dann je Monat.`,
      hinweise: ["Statt einer Meldung für beide Monate gehen auch zwei einzelne, mit derselben Frist.", ...wiederDarunter(), ...ohneBuchungen],
    };
  }
  if (stelle === 2) {
    return {
      art: "quartal", grund: `${drueber} Dieses Quartal meldest du noch zusammen, ab dem nächsten Monat je Monat.`,
      hinweise: ["Statt einer Meldung für das Quartal gehen auch drei einzelne für die Monate, mit derselben Frist.", ...wiederDarunter(), ...ohneBuchungen],
    };
  }
  return { art: "quartal", grund: `Waren in andere EU-Länder liegen in diesem und den ${wissen.wert("vorquartale")} vorigen Quartalen nicht über ${alsText(grenze)}. Deshalb reicht eine Meldung je Quartal.`, hinweise: ohneBuchungen };
}

/** Monatsnummern je Meldung, z. B. [[4, 5], [6]] */
function gruppen(rhythmus: Rhythmus["art"], quartal: Zeitraum): number[][] {
  const [a = 0, b = 0, c = 0] = monateIm(quartal);
  return { monat: [[a], [b], [c]], gemischt: [[a, b], [c]], quartal: [[a, b, c]] }[rhythmus];
}

function zeilenAus(umsaetze: readonly Umsatz[], wissen: Wissen): ZmZeile[] {
  const schluessel = [...new Set(umsaetze.map((u) => `${u.ustId} ${u.art === "ware" ? 0 : 1}`))].sort();
  return schluessel.map((s) => {
    const eigene = umsaetze.filter((u) => `${u.ustId} ${u.art === "ware" ? 0 : 1}` === s);
    const { ustId, art } = eigene[0] as Umsatz;
    const betragCent = summe(eigene.map((u) => u.betrag));
    const muster = wissen.datei.ustIdNr?.[ustId.slice(0, 2)];
    return {
      ustId, art, betragCent,
      kennzeichen: art === "leistung" ? String(wissen.wert("kennzeichenLeistung")) : "",
      eingabe: betragCent % 100 === 0 ? String(betragCent / 100) : null,
      aufbauPasst: muster !== undefined && new RegExp(`^(?:${muster})$`).test(ustId.slice(2)),
      buchungen: [...new Set(eigene.map((u) => u.id))],
    };
  });
}

/** Je Voranmeldung und Buchung. Nur die Summe zu vergleichen, würde Fehler übersehen, die sich aufheben. */
export function vergleicheVoranmeldungen(vorgaenge: readonly Vorgang[], umsaetze: readonly Umsatz[], perioden: readonly Zeitraum[], jahr: number): ZmAbgleich[] {
  const wissen = ladeWissen("umsatzsteuer", jahr);
  return perioden.flatMap((p) => ([["21", "leistung"], ["41", "ware"]] as const).flatMap(([kennzahl, art]): ZmAbgleich[] => {
    const inPeriode = (x: { datum: Tag | null }): boolean => x.datum !== null && x.datum >= p.von && x.datum <= p.bis;
    const meldung = umsaetze.filter((u) => u.art === art && inPeriode(u));
    const voranmeldung = vorgaenge.filter((v) => v.kennzahl === kennzahl && inPeriode(v));
    if (meldung.length === 0 && voranmeldung.length === 0) return [];
    const betrag = (liste: readonly { id: string; betrag: Cent }[], id: string): Cent | null => {
      const eigene = liste.filter((x) => x.id === id);
      return eigene.length === 0 ? null : summe(eigene.map((x) => x.betrag));
    };
    const abweichend = [...new Set([...meldung, ...voranmeldung].map((x) => x.id))].filter((id) => betrag(meldung, id) !== betrag(voranmeldung, id));
    const voranmeldungCent = summe(voranmeldung.map((v) => v.betrag));
    return [{
      voranmeldung: p.bezeichnung, kennzahl, text: wissen.zeile(kennzahl).text, meldungCent: summe(meldung.map((u) => u.betrag)),
      voranmeldungCent, eingetragenCent: volleEuro(voranmeldungCent), stimmt: abweichend.length === 0, abweichend,
    }];
  }));
}

/** Warum es für den Zeitraum keine Voranmeldung gibt, oder null */
function abbruch(buchhaltung: Buchhaltung, p: Zeitraum): string | null {
  try {
    berechneVoranmeldung(buchhaltung, p.schluessel);
    return null;
  } catch (e) {
    if (e instanceof SteuernFehler) return e.meldungen.join(" ");
    throw e;
  }
}

/**
 * Zusammenfassende Meldung nach § 18a UStG. Ein Quartal zeigt alle Meldungen darin, ein Monat nur die, zu der er gehört.
 * Zeitraum und Frist hängen nicht davon ab, wie oft die Firma Voranmeldungen abgibt.
 */
export function berechneZusammenfassendeMeldung(buchhaltung: Buchhaltung, zeitraumText: string): ZusammenfassendeMeldung {
  const { jahr, firma, zusammenfassendeMeldung: angaben } = buchhaltung;
  const zeitraum = leseZeitraum(zeitraumText);
  if (zeitraum.jahr !== jahr) throw new SteuernFehler(`Die Buchungsdatei gilt für ${jahr}, der Zeitraum für ${zeitraum.jahr}.`);
  const wissen = ladeWissen("zusammenfassende-meldung", jahr);
  const kopf = { art: "zusammenfassende-meldung" as const, jahr, firma: firma.name, zeitraum, nichtUnterstuetzt: ZM_NICHT_UNTERSTUETZT };
  // Verkaufte Anlagegüter sind Lieferungen wie andere auch.
  const alle = buchhaltung.buchungen.flatMap((b) => (b.art === "einnahme" ? alsUmsatz(b) : b.art === "anlage" && b.abgang?.art === "verkauf" ? alsUmsatz(alsEinnahme(b, b.abgang)) : []));
  if (firma.umsatzsteuer === "kleinunternehmer") {
    const alt = alle.filter((u) => u.datum >= zeitraum.von && u.datum <= zeitraum.bis);
    if (alt.length > 0) throw new SteuernFehler(`Verkauf in ein anderes EU-Land vor der Kleinunternehmerregelung, der erst ${zeitraum.bezeichnung} zu melden ist: ${ids(alt)}. Diese Meldung wird nicht unterstützt.`);
    return { ...kopf, abgabe: { noetig: false, grund: "Kleinunternehmer geben keine Zusammenfassende Meldung ab (§ 18a Abs. 4 UStG)." }, rhythmusWaren: null, grundRhythmus: null, meldungen: [], abgleich: [], offen: [], hinweise: [] };
  }

  const quartal = quartalVon(quartalNr(zeitraum.von));
  const imQuartal = alle.filter((u) => u.datum >= quartal.von && u.datum <= quartal.bis);
  const imQuartalOderAnders = alle.filter((u) => moeglicheTage(u).some((t) => quartalNr(t) === quartalNr(quartal.von)));
  const { gruendung } = firma;
  if (gruendung !== null && quartal.bis < gruendung && imQuartal.length > 0) {
    throw new SteuernFehler(`${quartal.bezeichnung} liegt vor dem Beginn der Tätigkeit am ${tagAlsText(gruendung)}. Es gibt aber Umsätze dafür: ${ids(imQuartal)}. Bitte „gruendung“ oder das Datum prüfen.`);
  }

  // Wie in der Voranmeldung: Der richtige Tag der Rückzahlung kann auch in jedem späteren Quartal liegen.
  const zuFrueh = (ort: (u: Umsatz, t: Tag) => number): void => {
    const frage = alle.filter((u) => u.aenderung && u.datum <= quartal.bis && ort(u, u.datum) !== ort(u, u.aenderung));
    if (frage.length > 0) throw new SteuernFehler(frageNachRueckzahlung(frage.map((u) => u.id)));
  };
  zuFrueh((_, t) => quartalNr(t));
  const frage = imQuartalOderAnders.filter((u) => strittig(u, quartalNr));
  if (frage.length > 0) throw new SteuernFehler(frageNachZahlung(frage.map((u) => u.id), quartal.bezeichnung));

  const rhythmus = bestimmeRhythmus(buchhaltung, alle, quartal, wissen);
  const teile = gruppen(rhythmus.art, quartal);
  const letzter = monatVon(quartal.bis);
  /** Leistungen stehen bei monatlicher Meldung im letzten Monat des Quartals, außer man wählt den eigenen Monat (§ 18a Abs. 2 und 3 UStG). */
  const meldemonat = (u: Umsatz): number =>
    u.art === "ware" || rhythmus.art === "quartal" || inSpanne(angaben?.leistungenMonatlich ?? null, monat(u.datum)) ? monatVon(u.datum) : letzter;

  // Beide Tage im Quartal, aber in verschiedenen Meldungen. Bei Waren kann auch der Tag der Überschreitung davon abhängen.
  const teilVon = (u: Umsatz, datum: Tag): number => teile.findIndex((monate) => monate.includes(meldemonat({ ...u, datum })));
  const ohneGutschriften = summe(imQuartal.filter((u) => u.art === "ware" && u.betrag > 0).map((u) => u.betrag));
  const grenzeMoeglich = ohneGutschriften > wissen.wert("grenzeWarenQuartal");
  zuFrueh((u, t) => {
    if (quartalNr(u.datum) !== quartalNr(quartal.von)) return rhythmus.art === "quartal" ? 0 : meldemonat({ ...u, datum: t });
    return u.art === "ware" && grenzeMoeglich ? monatVon(t) : teilVon(u, t);
  });
  const frageMonat = imQuartal.filter((u) => strittig(u, (t) => teilVon(u, t)) || (u.art === "ware" && strittig(u, monat) && grenzeMoeglich));
  if (frageMonat.length > 0) throw new SteuernFehler(frageNachZahlung(frageMonat.map((u) => u.id), leseZeitraum(monat((frageMonat[0] as Umsatz).datum)).bezeichnung));

  const je = teile.map((monate) => {
    const umsaetze = imQuartal.filter((u) => monate.includes(meldemonat(u)));
    const [erster = letzter] = monate;
    const { bis, bezeichnung } = leseZeitraum(monat(tag(jahr, monate.at(-1) ?? erster, 1)));
    const zeilen = zeilenAus(umsaetze, wissen);
    const name = { 1: bezeichnung, 2: `${leseZeitraum(monat(tag(jahr, erster, 1))).bezeichnung.split(" ")[0]} und ${bezeichnung}`, 3: quartal.bezeichnung }[monate.length] ?? bezeichnung;
    const meldung: ZmMeldung = { bezeichnung: name, von: tag(jahr, erster, 1), bis, noetig: zeilen.length > 0, frist: abgabefrist(bis, false, wissen), zeilen, summeCent: summe(zeilen.map((z) => z.betragCent)) };
    return { meldung, umsaetze };
  }).filter(({ meldung }) => meldung.von <= zeitraum.bis && meldung.bis >= zeitraum.von);

  const meldungen = je.map((t) => t.meldung);
  const gezeigt = je.flatMap((t) => t.umsaetze);
  const zeilen = meldungen.flatMap((m) => m.zeilen);
  const waren = imQuartal.some((u) => u.art === "ware");
  const noetig = meldungen.some((m) => m.noetig);
  const hinweise: string[] = [];
  const offen: string[] = [];
  const haeltAuf = (...texte: string[]): void => { offen.push(...texte); hinweise.push(...texte); };

  if (imQuartal.length > 0) haeltAuf(...widerspruchVorjahr(buchhaltung, alle, quartal, wissen));
  if (waren) hinweise.push(...rhythmus.hinweise);
  if (zeitraum.rhythmus === "monat" && meldungen.some((m) => m.von !== zeitraum.von || m.bis !== zeitraum.bis)) {
    hinweise.push(`Für ${zeitraum.bezeichnung} allein gibt es keine Meldung. Gezeigt ist die, zu der der Monat gehört.`);
  }
  const verschoben = imQuartal.filter((u) => u.art === "leistung" && meldemonat(u) !== monatVon(u.datum));
  if (verschoben.length > 0) {
    const ziel = leseZeitraum(monat(quartal.bis)).bezeichnung;
    hinweise.push(`Du meldest Waren je Monat. Leistungen aus den Monaten davor stehen deshalb in der Meldung für ${ziel}: ${ids(verschoben)}. Willst du sie im eigenen Monat melden, trag „leistungenMonatlich“ ein.`);
    if (!waren) hinweise.push(`Offen: In diesem Quartal gibt es keine Waren. Ob du dann ${ziel} oder das ganze Quartal ankreuzt, ist nicht ausdrücklich geregelt. Die Frist ist dieselbe.`);
  }
  if (rhythmus.art === "quartal" && imQuartal.some((u) => u.art === "leistung" && inSpanne(angaben?.leistungenMonatlich ?? null, monat(u.datum)))) {
    hinweise.push("„leistungenMonatlich“ wirkt hier nicht: Leistungen gehen nur dann je Monat, wenn auch Waren je Monat gemeldet werden (§ 18a Abs. 3 UStG).");
  }
  // Auch dort zeigen, wo die Lieferung liegt. Sonst sieht nur ein Zeitraum die offene Frage.
  const vorher = alle.filter((u) => u.rechnungVorher && (gezeigt.includes(u) || meldungen.some((m) => u.leistungsdatum >= m.von && u.leistungsdatum <= m.bis)));
  if (vorher.length > 0) {
    hinweise.push(`Offen: Rechnung in einem früheren Monat als die Lieferung (${ids(vorher)}). Das Gesetz nennt den Zeitraum der Rechnung, setzt aber eine ausgeführte Lieferung voraus. Das Programm nimmt wie in Kennzahl 41 den Tag der Rechnung, auch für die Grenze. Frag im Zweifel das Bundeszentralamt.`);
  }
  const nichtZurueck = buchhaltung.buchungen.filter((b) => b.art === "einnahme" && b.korrektur && b.rechnungBezahlt && b.zahlungsdatum === null && b.ustIdKunde !== null && b.steuerfall.startsWith("eu-"));
  if (nichtZurueck.length > 0) hinweise.push(`Gutschriften, noch nicht zurückgezahlt und deshalb nicht enthalten: ${ids(nichtZurueck)}.`);
  if (zeilen.some((z) => z.eingabe === null)) {
    hinweise.push("Offen: Die Meldung nimmt nur ganze Euro an. Ob du Cent abschneidest oder rundest, sagt keine der amtlichen Quellen. Frag das Bundeszentralamt. Das Programm rundet deshalb nicht.");
  }
  const falsch = zeilen.filter((z) => !z.aufbauPasst);
  if (falsch.length > 0) haeltAuf(`Der Aufbau passt nicht zur Liste des Bundeszentralamts, bitte vor dem Melden prüfen: ${[...new Set(falsch.map((z) => z.ustId))].join(", ")}.`);

  let abgleich: ZmAbgleich[] = [];
  if (firma.voranmeldung === "befreit") {
    if (noetig) hinweise.push("Du bist von Voranmeldungen befreit. Deshalb gibt es keinen Abgleich. Unter weiteren Bedingungen reicht eine Meldung im Jahr (§ 18a Abs. 9 UStG), das prüft das Programm nicht. Die Meldung hier geht immer.");
  } else {
    const perioden = firma.voranmeldung === "quartal" ? [quartal] : [0, 1, 2].map((i) => leseZeitraum(monat(tag(jahr, monatVon(quartal.von) + i, 1))));
    const abgebrochen = perioden.flatMap((p) => {
      const grund = abbruch(buchhaltung, p);
      return grund === null ? [] : [{ bezeichnung: p.bezeichnung, grund, betroffen: alle.some((u) => moeglicheTage(u).some((t) => t >= p.von && t <= p.bis)) }];
    });
    abgleich = vergleicheVoranmeldungen(vorgaengeAusBuchungen(buchhaltung), alle, perioden, jahr)
      .map((a) => (abgebrochen.some((o) => o.bezeichnung === a.voranmeldung) ? { ...a, voranmeldungCent: null, eingetragenCent: null, stimmt: null, abweichend: [] } : a));
    const [erste, ...weitere] = abgebrochen.filter((o) => o.betroffen);
    if (erste) hinweise.push(`Offen: Die Voranmeldung für ${[erste, ...weitere].map((o) => o.bezeichnung).join(", ")} bricht ab, deshalb gibt es dort keinen Abgleich. Meldung für ${erste.bezeichnung}: ${erste.grund}`);
    const anders = [...new Set(abgleich.flatMap((a) => a.abweichend))].map((id) => ({ id }));
    if (anders.length > 0) {
      haeltAuf(`Bitte klären: Meldung und Voranmeldung stimmen bei diesen Buchungen nicht überein: ${ids(anders)}. Beide müssen denselben Zeitraum nehmen (§ 18a Abs. 7 und 8, § 18b UStG). Vermutlich ist das ein Fehler im Programm, bitte melden.`);
    }
  }
  if (noetig) {
    if (firma.dauerfristverlaengerung) hinweise.push("Deine Dauerfristverlängerung gilt nur für die Voranmeldung, nicht für diese Meldung.");
    hinweise.push(
      "Ob die USt-IdNrn. gültig sind, prüft das Programm nicht. Das machst du beim Bundeszentralamt für Steuern.",
      "Schon gemeldet und jetzt andere Zahlen? War die Meldung falsch, berichtige sie innerhalb eines Monats, nachdem du es bemerkt hast (§ 18a Abs. 10 UStG).",
    );
  }

  return {
    ...kopf,
    abgabe: noetig
      ? { noetig, grund: "Du musst Umsätze in andere EU-Länder an das Bundeszentralamt für Steuern melden." }
      : { noetig, grund: "Dafür gibt es keine Umsätze, die zu melden sind. Du gibst keine Zusammenfassende Meldung ab, auch keine Nullmeldung." },
    rhythmusWaren: waren ? rhythmus.art : null,
    grundRhythmus: waren ? rhythmus.grund : null,
    meldungen, abgleich, offen, hinweise,
  };
}
