import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, keinWerktag, monatVon, monatsende, naechsterWerktag, plusTage, tag, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsEingabe, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { feiertagshinweise } from "../umsatzsteuer/pflicht.ts";
import { leseZeitraum } from "../umsatzsteuer/zeitraum.ts";
import {
  ANMELDERHYTHMEN, type Anmelderhythmus, LOHNSTEUER_AUSSCHLUESSE, LOHNSTEUER_FORMAT, LOHNSTEUER_NICHT_UNTERSTUETZT, type LohnsteuerAusschluss, type Lohnsteuerdatei, type Lohnsteuersummen,
} from "./anmeldung-format.ts";

export interface Lohnsteuerzeitraum {
  /** "2027-03", "2027-Q1" oder "2027" */
  schluessel: string;
  bezeichnung: string;
  von: Tag;
  bis: Tag;
}

export interface Lohnsteuerfrist {
  zeitraum: Lohnsteuerzeitraum;
  faellig: Tag;
  gesetzlich: Tag;
  /** z. B. "Sonntag", wenn der gesetzliche Tag kein Werktag ist */
  verschobenWegen: string | null;
}

export interface LohnsteuerEintragung {
  schluessel: string;
  zeile: number;
  kennzahl: string;
  text: string;
  /** so, wie es in das Formular gehört */
  wert: string;
}

export interface Lohnsteueranmeldung {
  art: "lohnsteuer-anmeldung";
  arbeitgeber: string;
  jahr: number;
  zeitraum: Lohnsteuerzeitraum;
  berichtigt: boolean;
  rhythmus: Anmelderhythmus;
  rhythmusGrund: string;
  eintragungen: LohnsteuerEintragung[];
  gesamtCent: Cent;
  /** bei einer Berichtigung: neuer minus bisheriger Gesamtbetrag */
  unterschiedCent: Cent | null;
  /** Was noch zu überweisen ist. 0 bei Beträgen unter 1 € */
  zuZahlenCent: Cent;
  frist: Lohnsteuerfrist;
  /** Alle Zeiträume des Jahres */
  fristen: Lohnsteuerfrist[];
  hinweise: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

const RHYTHMUS: Readonly<Record<Anmelderhythmus, string>> = { monat: "jeden Monat", quartal: "jedes Quartal", jahr: "einmal im Jahr" };
/** Rundung je Person: Der Soli der einzelnen Löhne darf zusammen so viel über dem Höchstsatz liegen. */
const RUNDUNG_CENT = 1;

function zeitraum(schluessel: string): Lohnsteuerzeitraum & { rhythmus: Anmelderhythmus } {
  if (/^\d{4}$/.test(schluessel)) return { schluessel, bezeichnung: `Jahr ${schluessel}`, von: tag(Number(schluessel), 1, 1), bis: tag(Number(schluessel), 12, 31), rhythmus: "jahr" };
  if (!/^\d{4}-(?:0[1-9]|1[0-2]|Q[1-4])$/.test(schluessel)) throw new SteuernFehler(`„${schluessel}“ ist kein Zeitraum für die Lohnsteuer-Anmeldung. Beispiele: 2027-03 für März, 2027-Q1 für das 1. Quartal, 2027 für das ganze Jahr.`);
  const { bezeichnung, von, bis, rhythmus } = leseZeitraum(schluessel);
  return { schluessel, bezeichnung, von, bis, rhythmus };
}

function zeitraeume(jahr: number, rhythmus: Anmelderhythmus): Lohnsteuerzeitraum[] {
  const schluessel = rhythmus === "jahr" ? [`${jahr}`]
    : rhythmus === "quartal" ? [1, 2, 3, 4].map((q) => `${jahr}-Q${q}`)
      : Array.from({ length: 12 }, (_, i) => tag(jahr, i + 1, 1).slice(0, 7));
  return schluessel.map((s) => {
    const { bezeichnung, von, bis } = zeitraum(s);
    return { schluessel: s, bezeichnung, von, bis };
  });
}

function frist(z: Lohnsteuerzeitraum, wissen: Wissen): Lohnsteuerfrist {
  const gesetzlich = plusTage(z.bis, wissen.wert("abgabetag"));
  return { zeitraum: z, faellig: naechsterWerktag(gesetzlich), gesetzlich, verschobenWegen: keinWerktag(gesetzlich) };
}

function leseSummen(l: HoldingLeser): Lohnsteuersummen {
  const berichtigt = l.antwort("berichtigt");
  if (!berichtigt && l.hat("bisherGesamt")) l.melde("„bisherGesamt“ gibt es nur mit „berichtigt“: true.");
  return {
    zeitraum: l.text("zeitraum"),
    arbeitnehmer: l.ganzeZahl("arbeitnehmer", 0, 100_000),
    lohnsteuer: l.positiv("lohnsteuer"),
    pauschaleLohnsteuer: l.positiv("pauschaleLohnsteuer"),
    pauschaleLohnsteuer37b: l.positiv("pauschaleLohnsteuer37b"),
    solidaritaetszuschlag: l.positiv("solidaritaetszuschlag"),
    kirchensteuerEvangelisch: l.positiv("kirchensteuerEvangelisch"),
    kirchensteuerKatholisch: l.positiv("kirchensteuerKatholisch"),
    kirchensteuerPauschal: l.positiv("kirchensteuerPauschal"),
    gesamt: l.positiv("gesamt"),
    bisherGesamt: berichtigt ? l.positiv("bisherGesamt") : null,
  };
}

export function leseLohnsteuer(inhalt: string): Lohnsteuerdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Lohnsteuerdatei muss ein JSON-Objekt enthalten.");
  if (daten["format"] !== LOHNSTEUER_FORMAT) throw new SteuernFehler(`Lohnsteuerdatei: „format“ muss "${LOHNSTEUER_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Lohnsteuerdatei", fehler);
  l.roh("format");

  const a = l.abschnitt("ausschluss");
  for (const [frage, text] of Object.entries(LOHNSTEUER_AUSSCHLUESSE) as [LohnsteuerAusschluss, string][]) {
    if (a.antwort(frage)) a.melde(`„${frage}“: ${text} Das wird nicht unterstützt. Bitte mit dem Lohnprogramm anmelden oder an eine Steuerberatung wenden.`);
  }
  a.unbekannteFelder();

  const jahr = l.ganzeZahl("jahr", 2000, 2100);
  const betriebSeit = l.tag("betriebSeit");
  const lohnSeit = l.tag("lohnSeit");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  ladeWissen("lohnsteuer", jahr); // Ein Jahr ohne Regeln bricht hier ab.
  if (jahrVon(betriebSeit) > jahr) l.melde(`„betriebSeit“ liegt nach ${jahr}.`);
  if (jahrVon(lohnSeit) > jahr) l.melde(`„lohnSeit“ liegt nach ${jahr}. Dann gibt es noch nichts anzumelden.`);
  if (lohnSeit < betriebSeit) l.melde("„lohnSeit“ liegt vor „betriebSeit“. Gab es schon vor der Eröffnung Lohn, trag diesen Tag auch bei „betriebSeit“ ein.");

  const neu = jahrVon(betriebSeit) === jahr;
  const ersterLohn = jahrVon(lohnSeit) === jahr;
  const nullbar = (feld: string): Cent | null => {
    if (!l.hat(feld)) l.melde(`„${feld}“ fehlt. Gibt es keinen Betrag, null eintragen.`);
    return (l.roh(feld) ?? null) === null ? null : l.positiv(feld);
  };
  const lohnsteuerVorjahr = nullbar("lohnsteuerVorjahr");
  const lohnsteuerErsterVollerMonat = nullbar("lohnsteuerErsterVollerMonat");
  if (neu && lohnsteuerVorjahr !== null) l.melde(`Der Betrieb besteht erst seit ${tagAlsText(betriebSeit)}. „lohnsteuerVorjahr“ muss dann null sein.`);
  if (!neu && lohnsteuerVorjahr === null) l.melde(`„lohnsteuerVorjahr“ fehlt: die Lohnsteuer für ${jahr - 1}, einbehalten und pauschal. Gab es keine, "0,00" eintragen.`);
  if (ersterLohn && (lohnsteuerVorjahr ?? 0) > 0) l.melde(`Lohn gibt es erst seit ${tagAlsText(lohnSeit)}, „lohnsteuerVorjahr“ ist aber nicht 0,00. Eines davon stimmt nicht.`);
  if (!ersterLohn && lohnsteuerErsterVollerMonat !== null) l.melde("„lohnsteuerErsterVollerMonat“ zählt nur, wenn es in diesem Jahr den ersten Lohn gab. Sonst null eintragen.");
  if (!l.hat("rhythmusLautFinanzamt")) l.melde("„rhythmusLautFinanzamt“ fehlt. Hat das Finanzamt nichts mitgeteilt, null eintragen.");
  const rhythmusLautFinanzamt = (l.roh("rhythmusLautFinanzamt") ?? null) === null ? null : l.auswahl("rhythmusLautFinanzamt", ANMELDERHYTHMEN);

  const datei: Lohnsteuerdatei = { arbeitgeber: l.text("arbeitgeber"), jahr, betriebSeit, lohnSeit, lohnsteuerVorjahr, lohnsteuerErsterVollerMonat, rhythmusLautFinanzamt, anmeldungen: l.liste("anmeldungen", leseSummen) };
  l.unbekannteFelder();
  const doppelt = datei.anmeldungen.map((x) => x.zeitraum).filter((z, i, alle) => alle.indexOf(z) !== i);
  if (doppelt.length > 0) fehler.push(`Mehrere Einträge für ${[...new Set(doppelt)].join(", ")}. Je Zeitraum gibt es nur eine Anmeldung. Bei einer Berichtigung den alten Eintrag ersetzen.`);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return datei;
}

/** Jahresbetrag = Betrag × zaehler / nenner. Verglichen wird ohne Rundung. */
interface Umrechnung { zaehler: number; nenner: number }

function stufe(cent: Cent, u: Umrechnung, wissen: Wissen): Anmelderhythmus {
  const bis = (grenze: string): boolean => cent * u.zaehler <= wissen.wert(grenze) * u.nenner;
  return bis("grenzeJahr") ? "jahr" : bis("grenzeQuartal") ? "quartal" : "monat";
}

interface Ergebnis { rhythmus: Anmelderhythmus | null; grund: string }

/** Erster voller Kalendermonat ab einem Tag, als Monatserster */
const ersterVollerMonat = (ab: Tag): Tag => (ab.endsWith("-01") ? ab : plusTage(monatsende(ab), 1));

/** § 41a Abs. 2 EStG, wenn die Betriebsstätte seit `seit` besteht. null, wenn es sich so nicht sicher bestimmen lässt */
function rhythmusSeit(seit: Tag, d: Lohnsteuerdatei, wissen: Wissen): Ergebnis {
  const vorjahr = d.jahr - 1;
  const grenzen = `Bis ${alsText(wissen.wert("grenzeJahr"))} einmal im Jahr, bis ${alsText(wissen.wert("grenzeQuartal"))} jedes Quartal, darüber jeden Monat`;
  if (jahrVon(seit) === d.jahr) {
    const monat = ersterVollerMonat(seit);
    // Vor dem ersten Lohn gab es keine Lohnsteuer. Ein Monat, in dem der Lohn erst anfing, steht nicht in der Datei.
    const betrag = monat === ersterVollerMonat(d.lohnSeit) ? d.lohnsteuerErsterVollerMonat : plusTage(monatsende(monat), 1) <= d.lohnSeit ? 0 : null;
    if (betrag === null) return { rhythmus: null, grund: "Maßgebend ist die Lohnsteuer des ersten vollen Kalendermonats nach der Eröffnung, auf ein Jahr umgerechnet (§ 41a Abs. 2 Satz 4 EStG). Sie steht noch nicht in der Datei („lohnsteuerErsterVollerMonat“)." };
    return { rhythmus: stufe(betrag, { zaehler: 12, nenner: 1 }, wissen), grund: `Neu in diesem Jahr: Lohnsteuer des ersten vollen Kalendermonats ${alsText(betrag)} × 12 = ${alsText(betrag * 12)}. ${grenzen} (§ 41a Abs. 2 Satz 2 und 4 EStG).` };
  }
  const cent = d.lohnsteuerVorjahr ?? 0;
  if (seit <= tag(vorjahr, 1, 1)) return { rhythmus: stufe(cent, { zaehler: 1, nenner: 1 }, wissen), grund: `Lohnsteuer ${vorjahr}: ${alsText(cent)}. ${grenzen} (§ 41a Abs. 2 Satz 2 EStG).` };

  // Wie umzurechnen ist, steht nicht im Gesetz. Nur wenn jeder Weg zum selben Ergebnis führt, ist es sicher.
  const angefangen = 13 - monatVon(seit);
  const voll = seit.endsWith("-01") ? angefangen : angefangen - 1;
  const wege: Umrechnung[] = [
    { zaehler: 12, nenner: angefangen }, ...(voll > 0 ? [{ zaehler: 12, nenner: voll }] : []),
    { zaehler: tageZwischen(tag(vorjahr, 1, 1), tag(d.jahr, 1, 1)), nenner: tageZwischen(seit, tag(d.jahr, 1, 1)) },
  ];
  const stufen = new Set(wege.map((u) => stufe(cent, u, wissen)));
  const jahresbetraege = wege.map((u) => anteil(cent, u.zaehler, u.nenner));
  const spanne = [Math.min(...jahresbetraege), Math.max(...jahresbetraege)].map(alsText);
  const gerechnet = `Lohnsteuer ${vorjahr}: ${alsText(cent)} seit ${tagAlsText(seit)}, auf ein Jahr umgerechnet ${spanne[0] === spanne[1] ? spanne[0] : `je nach Rechenweg ${spanne[0]} bis ${spanne[1]}`}`;
  const [einzige] = stufen;
  return stufen.size === 1 && einzige
    ? { rhythmus: einzige, grund: `${gerechnet}. ${grenzen} (§ 41a Abs. 2 Satz 2 und 3 EStG).` }
    : { rhythmus: null, grund: `${gerechnet}. Ob nach Monaten oder Tagen umzurechnen ist, steht nicht im Gesetz (§ 41a Abs. 2 Satz 3 EStG). Hier führen die Wege zu verschiedenen Zeiträumen.` };
}

/**
 * Das Gesetz fragt, seit wann die Betriebsstätte besteht, also der Ort, an dem der Lohn ermittelt wird (§ 41 Abs. 2 EStG).
 * Die Anleitung zum Formular (Nr. 6) spricht vom Betrieb. Sicher ist nur, was nach beidem gleich ist.
 */
function gesetzlicherRhythmus(d: Lohnsteuerdatei, wissen: Wissen): Ergebnis {
  const betrieb = rhythmusSeit(d.betriebSeit, d, wissen);
  const lohn = rhythmusSeit(d.lohnSeit, d, wissen);
  if (betrieb.rhythmus === lohn.rhythmus && (betrieb.rhythmus !== null || d.betriebSeit === d.lohnSeit)) return lohn;
  return { rhythmus: null, grund: `Den Betrieb gibt es seit ${tagAlsText(d.betriebSeit)}, Lohn seit ${tagAlsText(d.lohnSeit)}. Welcher Tag zählt, ist nicht eindeutig: Das Gesetz fragt nach der Betriebsstätte, in der Lohn ermittelt wird (§ 41 Abs. 2, § 41a Abs. 2 EStG), die Anleitung zum Formular (Nr. 6) nach dem Betrieb. Ab dem Betrieb: ${betrieb.rhythmus ? RHYTHMUS[betrieb.rhythmus] : "noch nicht sicher"}. Ab dem ersten Lohn: ${lohn.rhythmus ? RHYTHMUS[lohn.rhythmus] : "noch nicht sicher"}. ${lohn.grund}` };
}

function bestimmeRhythmus(d: Lohnsteuerdatei, wissen: Wissen): { rhythmus: Anmelderhythmus; grund: string; hinweise: string[] } {
  const gesetz = gesetzlicherRhythmus(d, wissen);
  const amt = d.rhythmusLautFinanzamt;
  if (amt === null) {
    if (gesetz.rhythmus === null) throw new SteuernFehler(`${gesetz.grund} Frag das Finanzamt, wie oft du anmeldest, und trag die Antwort bei „rhythmusLautFinanzamt“ ein.`);
    return { rhythmus: gesetz.rhythmus, grund: gesetz.grund, hinweise: [] };
  }
  return {
    rhythmus: amt, grund: `Mitteilung des Finanzamts: ${RHYTHMUS[amt]}.`,
    hinweise: gesetz.rhythmus !== null && gesetz.rhythmus !== amt
      ? [`Nach dem Gesetz wäre ${RHYTHMUS[gesetz.rhythmus]} anzumelden. ${gesetz.grund} Gerechnet wird mit der Mitteilung des Finanzamts. Frag dort nach, ob sie für ${d.jahr} noch gilt.`]
      : [],
  };
}

/** Setzt die Summen aus dem Lohnprogramm in die Zeilen der Lohnsteuer-Anmeldung und rechnet Gesamtbetrag und Frist. */
export function berechneLohnsteuer(inhalt: string, schluessel: string, heute: Tag): Lohnsteueranmeldung {
  const d = leseLohnsteuer(inhalt);
  const wissen = ladeWissen("lohnsteuer", d.jahr);
  const { rhythmus, grund, hinweise: zumRhythmus } = bestimmeRhythmus(d, wissen);

  const passend = zeitraeume(d.jahr, rhythmus).filter((z) => z.bis >= d.lohnSeit);
  const fremd = [schluessel, ...d.anmeldungen.map((a) => a.zeitraum)].filter((s) => !passend.some((z) => z.schluessel === zeitraum(s).schluessel));
  if (fremd.length > 0) throw new SteuernFehler(`${[...new Set(fremd)].join(", ")} passt nicht. Anzumelden ist ${RHYTHMUS[rhythmus]}: ${passend.map((z) => z.schluessel).join(", ")}. ${grund}`);
  const z = passend.find((x) => x.schluessel === schluessel);
  const s = d.anmeldungen.find((a) => a.zeitraum === schluessel);
  if (!z || !s) throw new SteuernFehler(`Für ${schluessel} steht nichts in „anmeldungen“. Gab es keine Lohnsteuer, trag überall "0,00" ein: Auch dann ist anzumelden, außer das Finanzamt hat dich befreit.`);

  const verbleibend = summe([s.lohnsteuer, s.pauschaleLohnsteuer, s.pauschaleLohnsteuer37b]);
  const kirche = summe([s.kirchensteuerPauschal, s.kirchensteuerEvangelisch, s.kirchensteuerKatholisch]);
  const gesamtCent = summe([verbleibend, s.solidaritaetszuschlag, kirche]);
  const fehler: string[] = [];
  if (gesamtCent !== s.gesamt) fehler.push(`Die einzelnen Beträge ergeben zusammen ${alsText(gesamtCent)}, „gesamt“ aus dem Lohnprogramm ist ${alsText(s.gesamt)}. Fehlt ein Betrag oder steht einer doppelt? Die 2 % Pauschsteuer für Minijobs gehört nicht dazu.`);
  const soliHoechstens = anteil(verbleibend, wissen.wert("soliSatz") * 10, 1000) + RUNDUNG_CENT;
  if (s.solidaritaetszuschlag > soliHoechstens) fehler.push(`Soli ${alsText(s.solidaritaetszuschlag)} ist zu hoch: Mehr als 5,5 % der Lohnsteuer (${alsText(soliHoechstens)}) sind es nie (§ 4 SolZG). Sind Beträge vertauscht?`);
  if (kirche > verbleibend) fehler.push("Die Kirchensteuer ist höher als die Lohnsteuer. Sind Beträge vertauscht?");
  if (gesamtCent > 0 && s.arbeitnehmer === 0) fehler.push("„arbeitnehmer“ ist 0, aber es gibt Lohnsteuer. Gezählt werden alle, auch Aushilfen, Teilzeit, Minijobs und angestellte Geschäftsführer.");
  if (fehler.length > 0) throw new SteuernFehler(fehler.map((f) => `${z.bezeichnung}: ${f}`));

  const berichtigt = s.bisherGesamt !== null;
  const eintragungen: LohnsteuerEintragung[] = [];
  const trage = (feld: string, wert: string, zeigen: boolean): void => {
    if (!zeigen) return;
    const { zeile, kennzahl, text } = wissen.zeile(feld);
    eintragungen.push({ schluessel: feld, zeile, kennzahl, text, wert });
  };
  // Bei einer Berichtigung zählt jede Zeile neu, auch eine, die jetzt 0 ist (Anleitung Nr. 13).
  const betrag = (feld: string, cent: Cent, immer = false): void => trage(feld, alsEingabe(cent), immer || berichtigt || cent !== 0);
  trage("berichtigt", "1", berichtigt);
  trage("arbeitnehmer", String(s.arbeitnehmer), true);
  betrag("lohnsteuer", s.lohnsteuer, true);
  betrag("pauschal", s.pauschaleLohnsteuer);
  betrag("pauschal37b", s.pauschaleLohnsteuer37b);
  betrag("verbleibend", verbleibend, true);
  betrag("soli", s.solidaritaetszuschlag);
  betrag("kirchePauschal", s.kirchensteuerPauschal);
  betrag("kircheEvangelisch", s.kirchensteuerEvangelisch);
  betrag("kircheKatholisch", s.kirchensteuerKatholisch);
  betrag("gesamt", gesamtCent, true);

  const fristen = passend.map((x) => frist(x, wissen));
  const f = frist(z, wissen);
  const unterschiedCent = s.bisherGesamt === null ? null : gesamtCent - s.bisherGesamt;
  const offen = unterschiedCent ?? gesamtCent;
  const klein = offen > 0 && offen < wissen.wert("kleinbetrag");
  return {
    art: "lohnsteuer-anmeldung", arbeitgeber: d.arbeitgeber, jahr: d.jahr, zeitraum: z, berichtigt, rhythmus, rhythmusGrund: grund, eintragungen,
    gesamtCent, unterschiedCent, zuZahlenCent: klein ? 0 : Math.max(offen, 0), frist: f, fristen,
    hinweise: [
      ...(heute <= z.bis ? ["Der Zeitraum ist noch nicht vorbei. Das Ergebnis ist vorläufig."] : []),
      ...(heute > f.faellig && !berichtigt ? [`Der ${tagAlsText(f.faellig)} ist vorbei. Hast du noch nicht angemeldet und gezahlt, hol es sofort nach. Je angefangenem Monat kommt ${wissen.wert("saeumnisProzent")} % Säumniszuschlag auf die offene Steuer ohne Kirchensteuer dazu, und das Finanzamt kann einen Verspätungszuschlag festsetzen (Anleitung zum Formular, Nr. 7 und 10). Den Säumniszuschlag rechnet „pnpm steuern verspaetet“.`] : []),
      ...zumRhythmus,
      ...(klein ? [`Beträge unter ${alsText(wissen.wert("kleinbetrag"))} erhebt das Finanzamt nicht (Anleitung zum Formular, Nr. 8). Anzumelden ist trotzdem.`] : []),
      ...(unterschiedCent !== null && unterschiedCent < 0 ? [`Gegenüber der letzten Anmeldung sind es ${alsText(-unterschiedCent)} weniger. Hattest du sie schon bezahlt, erstattet oder verrechnet das Finanzamt den Unterschied.`] : []),
      ...(berichtigt ? ["Berichtigung: Übertrag alle Zeilen, nicht nur den Unterschied. Den Grund teilst du dem Finanzamt gesondert mit (Anleitung zum Formular, Nr. 13). Die Frist unten ist die der ersten Anmeldung."] : []),
      ...(gesamtCent === 0 ? ["Auch ohne Lohnsteuer ist anzumelden. Davon befreit bist du erst, wenn du dem Finanzamt mitteilst, dass keine Lohnsteuer anfällt (§ 41a Abs. 1 Satz 4 EStG). Das gilt auch, wenn es nur Minijobs mit 2 % Pauschsteuer gibt (R 41a.1 Abs. 1 LStR)."] : []),
      "Zähl bei den Arbeitnehmern alle mit, auch Minijobs. Ihre 2 % Pauschsteuer gehen an die Minijob-Zentrale und stehen nicht in dieser Anmeldung (Anleitung zum Formular, Nr. 2 und 11).",
      "Eine Dauerfristverlängerung wie bei der Umsatzsteuer gibt es für die Lohnsteuer nicht.",
      `Gib bei der Überweisung Steuernummer, „Lohnsteuer“, ${z.bezeichnung} und den Gesamtbetrag an.`,
      ...feiertagshinweise(fristen),
      "Viele Lohnprogramme senden die Anmeldung selbst. Dann nicht noch einmal in „Mein ELSTER“ eingeben, sondern nur vergleichen.",
    ],
    quellen: Object.values(wissen.datei.quellen), nichtUnterstuetzt: LOHNSTEUER_NICHT_UNTERSTUETZT,
  };
}

/** Letzter Tag des Februars im Folgejahr, auf einen Werktag verschoben: Lohnsteuerbescheinigung (§ 93c Abs. 1 Nr. 1 AO) */
export const bescheinigungBis = (jahr: number): Tag => naechsterWerktag(monatsende(tag(jahr + 1, 2, 1)));
