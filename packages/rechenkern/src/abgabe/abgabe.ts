/**
 * Die Prüfung vor der Abgabe: Ist noch etwas geschätzt, gefragt oder auf dem Konto unerklärt?
 * Im Zweifel lautet die Antwort Nein. Ein Punkt zählt nur dann als „später“, wenn er sicher nach dem Zeitraum liegt.
 * Ob sich die Meldung überhaupt rechnen lässt, zeigt der Rechenweg des Formats selbst. Bricht er ab, bricht auch diese Prüfung ab.
 */
import { AKTE_FORMAT } from "../akte/format.ts";
import { FINANZIERUNG_FORMAT } from "../finanzierungsvergleich/format.ts";
import { AUSZAHLUNGSVERGLEICH_FORMAT } from "../auszahlungsvergleich/format.ts";
import { AKTIENVERGLEICH_FORMAT } from "../aktienvergleich/format.ts";
import { IMMOBILIENVERGLEICH_FORMAT } from "../immobilienvergleich/format.ts";
import { ALTERSVORSORGE_FORMAT } from "../altersvorsorgedepot/format.ts";
import { berechneAnlageKap } from "../anlage-kap/anlage-kap.ts";
import { ANLAGE_KAP_FORMAT } from "../anlage-kap/format.ts";
import { leseAnlageKap } from "../anlage-kap/lesen.ts";
import { berechneAnlageN } from "../anlage-n/anlage-n.ts";
import { ANLAGE_N_FORMAT } from "../anlage-n/format.ts";
import { leseAnlageN } from "../anlage-n/lesen.ts";
import { berechneAnteilstausch } from "../anteilstausch/anteilstausch.ts";
import { ANTEILSTAUSCH_FORMAT } from "../anteilstausch/format.ts";
import { berechneAuskunft } from "../auskunft/auskunft.ts";
import { ANMELDUNG_FORMAT } from "../anmeldung/format.ts";
import { AUFGABE_FORMAT } from "../aufgabe/format.ts";
import { AUSKUNFT_FORMAT } from "../auskunft/format.ts";
import { AUSSCHUETTUNG_FORMAT } from "../ausschuettung/format.ts";
import { BELEGLISTE_FORMAT } from "../belege/ablage.ts";
import { BESCHEID_FORMAT } from "../bescheid/format.ts";
import { WECHSEL_FORMAT } from "../beteiligungswechsel/format.ts";
import { type Firma, FORMAT } from "../buchungen/format.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt, leseBuchhaltung } from "../buchungen/lesen.ts";
import { DARLEHENSFORMAT } from "../darlehen/format.ts";
import { berechneEinkommensteuer } from "../einkommensteuer/einkommensteuer.ts";
import { EST_FORMAT } from "../einkommensteuer/format.ts";
import { leseEinkommensteuer } from "../einkommensteuer/lesen.ts";
import { ERBFALL_FORMAT } from "../erbfall/format.ts";
import { VERKAUF_FORMAT } from "../firmenverkauf/format.ts";
import { type Tag, tag, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { GEWST_FORMAT } from "../gewerbesteuer/format.ts";
import { berechneGewerbesteuererklaerung } from "../gewerbesteuer/gewerbesteuer.ts";
import { leseGewerbesteuerangaben } from "../gewerbesteuer/lesen.ts";
import { berechneGmbh } from "../gmbh/abschluss.ts";
import { GMBH_FORMAT } from "../gmbh/format.ts";
import { leseAbschlussangaben } from "../gmbh/lesen.ts";
import { berechneHolding } from "../holding/abschluss.ts";
import { HOLDING_FORMAT } from "../holding/format.ts";
import { leseHolding } from "../holding/lesen.ts";
import { AUSLAND_FORMAT } from "../ausland/format.ts";
import { IMMOBILIENVERKAUF_FORMAT } from "../immobilienverkauf/format.ts";
import { berechneImmobilienverkauf } from "../immobilienverkauf/immobilienverkauf.ts";
import { KRYPTO_FORMAT } from "../krypto/format.ts";
import { berechneKrypto } from "../krypto/krypto.ts";
import { LOHNSTEUER_FORMAT } from "../lohn/anmeldung-format.ts";
import { LOHN_FORMAT } from "../lohn/format.ts";
import { OFFENLEGUNG_FORMAT } from "../offenlegung/format.ts";
import { bereiteOffenlegungVor } from "../offenlegung/offenlegung.ts";
import { PRUEFUNG_FORMAT } from "../pruefung/format.ts";
import { SCHENKUNG_FORMAT } from "../schenkung/format.ts";
import { berechneSchenkung } from "../schenkung/schenkung.ts";
import { fristSteuererklaerungen } from "../ueberblick/ueberblick.ts";
import { berechneVoranmeldung } from "../umsatzsteuer/voranmeldung.ts";
import { type Zeitraum, leseZeitraum } from "../umsatzsteuer/zeitraum.ts";
import { type AnlageV, berechneAnlageV } from "../vermietung/anlagev.ts";
import { VERMIETUNG_FORMAT } from "../vermietung/format.ts";
import { leseVermietung } from "../vermietung/lesen.ts";
import { berechneFeststellung, leseGrundlage } from "../feststellung/feststellung.ts";
import { FESTSTELLUNG_FORMAT } from "../feststellung/format.ts";
import { leseFeststellung } from "../feststellung/lesen.ts";
import { VERMIETUNGEN_FORMAT } from "../vermietung/objekte-format.ts";
import { leseVermietungen } from "../vermietung/objekte-lesen.ts";
import { berechneAnlagenV } from "../vermietung/objekte.ts";
import { VORAUS_FORMAT } from "../vorauszahlungen/format.ts";
import { VORJAHR_FORMAT } from "../vorjahr/format.ts";
import { IMMOBILIENKAUF_FORMAT } from "../immobilienkauf/format.ts";
import { WEGZUG_FORMAT } from "../wegzug/format.ts";
import { ABGABE_NICHT_UNTERSTUETZT, type Abgabeeingabe, type Abgabepruefung, type Abgabepunkt, type Geschaetzt, type Punktart } from "./format.ts";
import { LIQUIDATION_FORMAT } from "../liquidation/format.ts";
import { VERSPAETUNG_FORMAT } from "../verspaetung/format.ts";
import { frageAb, fragenBetreffen, leseFragen } from "./fragen.ts";
import { pruefeKontoFuerAbgabe } from "./konto.ts";
import { schaetzungText, trenneSchaetzungen, unmarkierteSchaetzungen } from "./schaetzung.ts";

/** Ohne Schätzungen, also lesbar für die Leser der Formate */
interface Datei { name: string; text: string; format: string }

interface Vorhaben {
  was: string;
  jahr: number | null;
  /** Ende der Zeit, über die berichtet wird. null: Die Datei hat keinen Zeitraum */
  zeit: { von: Tag; bis: Tag } | null;
  frist: { bis: Tag; text: string } | null;
  /** Was das Format selbst noch als fehlend meldet */
  fehlt: string[];
  hinweise: string[];
}

const NICHT_PRUEFBAR: Readonly<Record<string, string>> = {
  [AUSZAHLUNGSVERGLEICH_FORMAT]: "Der Auszahlungsvergleich ist eine Rechnung mit Annahmen. Dafür gibt es nichts abzugeben.",
  [AKTIENVERGLEICH_FORMAT]: "Der Aktienvergleich ist eine Rechnung mit Annahmen. Dafür gibt es nichts abzugeben.",
  [FINANZIERUNG_FORMAT]: "Der Vergleich für Geld von den Eltern ist eine Rechnung mit Annahmen. Dafür gibt es nichts abzugeben.",
  [IMMOBILIENVERGLEICH_FORMAT]: "Der Immobilienvergleich ist eine Rechnung mit Annahmen. Dafür gibt es nichts abzugeben.",
  [ALTERSVORSORGE_FORMAT]: "Der Vergleich zum Altersvorsorgedepot ist eine Rechnung mit Annahmen. Dafür gibt es nichts abzugeben.",
  [BESCHEID_FORMAT]: "Der Steuerbescheid kommt vom Finanzamt. Dafür gibt es nichts abzugeben.",
  [VERSPAETUNG_FORMAT]: "Die Datei für verpasste Fristen rechnet nur aus, was die Verspätung kostet. Dafür gibt es nichts abzugeben.",
  [LIQUIDATION_FORMAT]: "Zur Liquidation rechnet das Programm nur Zahlen, auch aus geplanten Vorgängen. Erklärungen und Abschlüsse dafür kann es nicht vor der Abgabe prüfen.",
  [AKTE_FORMAT]: "Die Akte sammelt nur Fristen. Dafür gibt es nichts abzugeben.",
  [VORJAHR_FORMAT]: "Die Vorjahrdatei dient nur zum Übernehmen und Vergleichen. Dafür gibt es nichts abzugeben.",
  [PRUEFUNG_FORMAT]: "Die Prüfungsdatei ergibt Fristen und Vorlagen. Dafür prüft dieser Befehl nichts.",
  [BELEGLISTE_FORMAT]: "Die Belegliste gehört zur Ablage der Belege. Dafür gibt es nichts abzugeben.",
  "steuern-stand/1": "Ein festgehaltener Stand zeigt, was schon abgegeben ist. Prüf die Datei selbst, z. B. die Buchungsdatei.",
  [ERBFALL_FORMAT]: "Die Erbfalldatei ergibt nur eine Liste mit Fristen. Dafür gibt es nichts abzugeben.",
  [LOHN_FORMAT]: "Die Lohndatei bereitet eine Anstellung nur vor. Dafür gibt es nichts abzugeben.",
  [DARLEHENSFORMAT]: "Die Darlehensdatei rechnet nur Plan und Zinsen. Dafür gibt es nichts abzugeben.",
  [IMMOBILIENKAUF_FORMAT]: "Zum Immobilienkauf rechnet das Programm nur mit Annahmen. Dafür gibt es nichts abzugeben.",
  [WEGZUG_FORMAT]: "Zum Umzug ins Ausland rechnet das Programm nur Zahlen und Fristen. Die Steuererklärung dafür kann es nicht vor der Abgabe prüfen.",
  [VERKAUF_FORMAT]: "Zum Firmenverkauf rechnet das Programm nur Zahlen. Dafür gibt es nichts abzugeben.",
  [WECHSEL_FORMAT]: "Zum Beteiligungswechsel rechnet das Programm nur Folgen für Anteile und Verluste. Dafür gibt es nichts abzugeben.",
  [LOHNSTEUER_FORMAT]: "Eine Lohnsteuer-Anmeldung kann das Programm noch nicht vor der Abgabe prüfen. Die Werte zeigt „pnpm steuern lohnsteuer“.",
  [ANMELDUNG_FORMAT]: "Den Fragebogen zur steuerlichen Erfassung kann das Programm noch nicht vor der Abgabe prüfen. Die Felder zeigt „pnpm steuern anmeldung“.",
  [AUFGABE_FORMAT]: "Das Ende eines Betriebs kann das Programm noch nicht vor der Abgabe prüfen. Gewinn, Fristen und die Mitteilung an das Finanzamt zeigt „pnpm steuern aufgabe“.",
  [AUSSCHUETTUNG_FORMAT]: "Eine Gewinnausschüttung kann das Programm noch nicht vor der Abgabe prüfen. Die Werte für die Anmeldung zeigt „pnpm steuern ausschuettung“.",
  [VORAUS_FORMAT]: "Einen Antrag auf andere Vorauszahlungen kann das Programm noch nicht vor der Abgabe prüfen. Die Werte zeigt „pnpm steuern vorauszahlungen“.",
};
const NUR_ANLAGE: Readonly<Record<string, string>> = {
  [GMBH_FORMAT]: "Die Abschlussdatei gehört zu einer Buchungsdatei. Nenn zuerst die Buchungsdatei und die Abschlussdatei hinter --anlage.",
  [GEWST_FORMAT]: "Die Gewerbesteuerdatei gehört zu einer Buchungsdatei. Nenn zuerst die Buchungsdatei und die Gewerbesteuerdatei hinter --anlage.",
  [AUSLAND_FORMAT]: "Die Auslandsdatei gehört zu einer Einkommensteuerdatei. Nenn zuerst die Einkommensteuerdatei und die Auslandsdatei hinter --anlage.",
};
const BEKANNT: ReadonlySet<string> = new Set([
  FORMAT, HOLDING_FORMAT, GMBH_FORMAT, GEWST_FORMAT, OFFENLEGUNG_FORMAT, EST_FORMAT, ANLAGE_N_FORMAT, ANLAGE_KAP_FORMAT, VERMIETUNG_FORMAT, VERMIETUNGEN_FORMAT, KRYPTO_FORMAT, AUSLAND_FORMAT, IMMOBILIENVERKAUF_FORMAT,
  ANTEILSTAUSCH_FORMAT, SCHENKUNG_FORMAT, AUSKUNFT_FORMAT, FESTSTELLUNG_FORMAT, ...Object.keys(NICHT_PRUEFBAR),
]);
function oeffne(name: string, inhalt: string): { datei: Datei; geschaetzt: Geschaetzt[] } {
  try {
    const { text, schaetzungen } = trenneSchaetzungen(inhalt);
    const daten = leseJson(text);
    const format = istObjekt(daten) ? daten["format"] : undefined;
    if (typeof format !== "string" || !BEKANNT.has(format)) throw new SteuernFehler("Das ist keine Datei dieses Programms. Die erste Zeile nennt das Format, z. B. \"format\": \"steuern-buchungen/1\".");
    const grund = NICHT_PRUEFBAR[format];
    if (grund !== undefined) throw new SteuernFehler(grund);
    return { datei: { name, text, format }, geschaetzt: schaetzungen.map((s) => ({ ...s, datei: name, spaeter: false })) };
  } catch (fehler) {
    throw fehler instanceof SteuernFehler ? new SteuernFehler(fehler.meldungen.map((m) => `„${name}“: ${m}`)) : fehler;
  }
}

const ganzesJahr = (jahr: number): { von: Tag; bis: Tag } => ({ von: tag(jahr, 1, 1), bis: tag(jahr, 12, 31) });
const jahresfrist = (jahr: number, was = "Steuererklärungen"): Vorhaben["frist"] => {
  const bis = fristSteuererklaerungen(jahr);
  return { bis, text: `${was} für ${jahr} ohne Steuerberatung: bis ${tagAlsText(bis)}` };
};

/** Was die Rechnung selbst als offen meldet, hält die Abgabe auf. Ihre übrigen Hinweise bleiben sichtbar. */
const mitOffenen = (offen: readonly string[], hinweise: readonly string[]): Pick<Vorhaben, "fehlt" | "hinweise"> => ({ fehlt: [...offen], hinweise: hinweise.filter((h) => !offen.includes(h)) });

function fuerBuchungen(text: string, anlagen: readonly Datei[], z: Zeitraum | null): Vorhaben {
  const { buchhaltung, hinweise } = leseBuchhaltung(text);
  const { jahr, firma } = buchhaltung;
  const nur = (format: string): Datei[] => anlagen.filter((a) => a.format === format);
  const [abschluss, gewst, feststellung] = [nur(GMBH_FORMAT), nur(GEWST_FORMAT), nur(FESTSTELLUNG_FORMAT)];
  if (abschluss.length + gewst.length + feststellung.length < anlagen.length || abschluss.length + gewst.length > 1 || feststellung.length > gewst.length) throw new SteuernFehler("Zu einer Buchungsdatei passt hinter --anlage nur eine Abschlussdatei oder eine Gewerbesteuerdatei, bei einer GbR mit ihrer Feststellungsdatei. Für die Feststellungserklärung nenn zuerst die Feststellungsdatei. Für die Einkommensteuer nenn zuerst die Einkommensteuerdatei.");
  if (z !== null) {
    if (anlagen.length > 0) throw new SteuernFehler("Mit --zeitraum wird eine Meldung zur Umsatzsteuer geprüft. Dazu gehört keine Datei hinter --anlage.");
    if (z.jahr !== jahr) throw new SteuernFehler(`Die Buchungsdatei gilt für ${jahr}, der Zeitraum für ${z.jahr}.`);
    const was = `Umsatzsteuer ${z.bezeichnung}: ${firma.name}`;
    if (firma.voranmeldung !== z.rhythmus) {
      return {
        was, jahr, zeit: z, frist: null, fehlt: [],
        hinweise: [firma.voranmeldung === "befreit" ? "Laut Datei gibst du keine Voranmeldung ab. Die Prüfung gilt für eine Zusammenfassende Meldung."
          : `Laut Datei gibst du die Voranmeldung je ${firma.voranmeldung === "monat" ? "Monat" : "Quartal"} ab. Für ${z.bezeichnung} gilt die Prüfung nur für eine Zusammenfassende Meldung.`, "Die Frist der Zusammenfassenden Meldung zeigt „pnpm steuern zm“."],
      };
    }
    const v = berechneVoranmeldung(buchhaltung, z.schluessel);
    return {
      was, jahr, zeit: z, fehlt: [], hinweise: v.abgabe.noetig ? [] : [v.abgabe.grund],
      frist: v.frist && { bis: v.frist.faellig, text: `Voranmeldung für ${z.bezeichnung}: bis ${tagAlsText(v.frist.faellig)}${v.frist.verschobenWegen ? ` (der ${tagAlsText(v.frist.gesetzlich)} ist kein Werktag: ${v.frist.verschobenWegen})` : ""}` },
    };
  }
  const [a] = abschluss;
  const [g] = gewst;
  if (a) {
    berechneGmbh(buchhaltung, leseAbschlussangaben(a.text));
    return { was: `Jahresabschluss ${jahr}: ${firma.name}`, jahr, zeit: ganzesJahr(jahr), frist: jahresfrist(jahr), fehlt: [], hinweise: [] };
  }
  const gewerbesteuer = g && berechneGewerbesteuererklaerung(buchhaltung, leseGewerbesteuerangaben(g.text), feststellung[0] ? leseFeststellung(feststellung[0].text) : null);
  // Endet die Tätigkeit im Jahr, endet damit auch die Zeit, über die berichtet wird.
  const zeit = ganzesJahr(jahr);
  return {
    was: g ? `Gewerbesteuererklärung ${jahr}: ${firma.name}` : `Buchungen ${jahr}: ${firma.name}`, jahr,
    zeit: firma.ende && firma.ende < zeit.bis && firma.ende >= zeit.von ? { ...zeit, bis: firma.ende } : zeit,
    frist: jahresfrist(jahr), ...(gewerbesteuer ? mitOffenen(gewerbesteuer.offen, [...hinweise, ...gewerbesteuer.hinweise])
      : { fehlt: [], hinweise: ["Geprüft ist die Buchungsdatei für das ganze Jahr. Ob sich EÜR und Jahreserklärung daraus rechnen lassen, zeigen „pnpm steuern euer“ und „pnpm steuern ust-jahr“."] }),
  };
}

/** Rechnet einmal mit dem Rechenweg des Formats. Was dort abbricht, bricht auch hier ab. */
/** Für steuerfreie Miete aus dem Ausland gibt es keine Anlage V. Der Titel darf sie dann nicht nennen. */
function fuerVermietung(jahr: number, objekte: readonly Pick<AnlageV, "objekt" | "ausland">[], titel: string): Vorhaben {
  const mit = objekte.filter((o) => o.ausland === null || o.ausland.folge === "steuerpflichtig");
  const namen = (mit.length > 0 ? mit : objekte).map((o) => o.objekt).join(", ");
  const inFormular = objekte.some((o) => o.ausland?.folge !== "ohneWirkung");
  return {
    was: `${mit.length > 0 ? titel : "Steuerfreie Miete aus dem Ausland, keine Anlage V,"} ${jahr}: ${namen}`, jahr, zeit: ganzesJahr(jahr), frist: inFormular ? jahresfrist(jahr) : null, fehlt: [],
    hinweise: objekte.flatMap(({ objekt, ausland }) => ausland === null || ausland.folge === "steuerpflichtig" ? [] : [
      `Für „${objekt}“ in „${ausland.staat}“ gibt es keine Anlage V, die Miete ist in Deutschland steuerfrei. ${ausland.folge === "progression" ? "Sie gehört nur in die Anlage AUS. Prüf dafür die Einkommensteuerdatei, mit Vermietungsdatei und Auslandsdatei hinter --anlage." : "Sie gehört in kein Formular."}`,
    ]),
  };
}

function rechne(haupt: Datei, anlagen: readonly Datei[], e: Abgabeeingabe): Vorhaben {
  const z = e.zeitraum === null ? null : leseZeitraum(e.zeitraum);
  const nur = NUR_ANLAGE[haupt.format];
  if (nur !== undefined) throw new SteuernFehler(nur);
  if (haupt.format !== FORMAT && z !== null) throw new SteuernFehler("--zeitraum gibt es nur zu einer Buchungsdatei.");
  if (haupt.format === FORMAT) return fuerBuchungen(haupt.text, anlagen, z);
  const texte = anlagen.map((a) => a.text);
  const ohne = { fehlt: [], hinweise: [] };
  if (haupt.format === EST_FORMAT) {
    const r = berechneEinkommensteuer(leseEinkommensteuer(haupt.text), texte, e.heute);
    return { was: `Einkommensteuer ${r.jahr}: ${r.name}`, jahr: r.jahr, zeit: ganzesJahr(r.jahr), frist: jahresfrist(r.jahr), ...mitOffenen(r.warnungen, r.hinweise) };
  }
  if (haupt.format === FESTSTELLUNG_FORMAT) {
    const [grundlage, ...weitere] = texte.map(leseGrundlage);
    if (!grundlage || weitere.length > 0) throw new SteuernFehler("Zu einer Feststellungsdatei gehört genau eine Datei hinter --anlage: die Buchungsdatei der GbR oder die Vermietungsdatei mit „miteigentum“: true.");
    const r = berechneFeststellung(leseFeststellung(haupt.text), grundlage);
    return { was: `Feststellungserklärung ${r.jahr}: ${r.name}`, jahr: r.jahr, zeit: ganzesJahr(r.jahr), frist: { bis: r.abgabe.frist, text: `Feststellungserklärung für ${r.jahr} ohne Steuerberatung: bis ${tagAlsText(r.abgabe.frist)}` }, ...mitOffenen(r.offen, r.hinweise) };
  }
  if (haupt.format === OFFENLEGUNG_FORMAT) {
    const r = bereiteOffenlegungVor(haupt.text, texte, e.heute);
    return { was: `Offenlegung ${r.jahr}: ${r.firma}`, jahr: r.jahr, zeit: ganzesJahr(r.jahr), frist: { bis: r.frist.tag, text: r.frist.text }, fehlt: r.fehltNoch, hinweise: [] };
  }
  if (anlagen.length > 0) throw new SteuernFehler(`Zu „${haupt.name}“ gehört keine Datei hinter --anlage.`);
  switch (haupt.format) {
    case HOLDING_FORMAT: {
      const r = berechneHolding(leseHolding(haupt.text));
      return { was: `Jahresabschluss ${r.jahr}: ${r.firma}`, jahr: r.jahr, zeit: ganzesJahr(r.jahr), frist: jahresfrist(r.jahr), fehlt: [], hinweise: r.hinweise };
    }
    case VERMIETUNG_FORMAT: {
      const r = berechneAnlageV(leseVermietung(haupt.text));
      return fuerVermietung(r.jahr, [r], "Anlage V");
    }
    case VERMIETUNGEN_FORMAT: {
      const r = berechneAnlagenV(leseVermietungen(haupt.text));
      return fuerVermietung(r.jahr, r.objekte, "Anlagen V");
    }
    case ANLAGE_N_FORMAT: {
      const r = berechneAnlageN(leseAnlageN(haupt.text));
      return { was: `Anlage N ${r.jahr}: ${r.name}`, jahr: r.jahr, zeit: ganzesJahr(r.jahr), frist: jahresfrist(r.jahr), ...ohne };
    }
    case ANLAGE_KAP_FORMAT: {
      const r = berechneAnlageKap(leseAnlageKap(haupt.text));
      return { was: `Anlage KAP ${r.jahr}: ${r.name}`, jahr: r.jahr, zeit: ganzesJahr(r.jahr), frist: jahresfrist(r.jahr), ...ohne };
    }
    case KRYPTO_FORMAT: {
      if (e.jahr === null) throw new SteuernFehler("Eine Kryptodatei gilt für mehrere Jahre. Bitte das Steuerjahr angeben, z. B. --jahr 2026.");
      const r = berechneKrypto(haupt.text, e.jahr, e.heute);
      return { was: `Krypto ${r.jahr}: ${r.name}`, jahr: r.jahr, zeit: ganzesJahr(r.jahr), frist: jahresfrist(r.jahr), ...ohne };
    }
    case IMMOBILIENVERKAUF_FORMAT: {
      const r = berechneImmobilienverkauf(haupt.text, e.heute);
      return { was: `Immobilienverkauf ${r.jahr}: ${r.name}`, jahr: r.jahr, zeit: ganzesJahr(r.jahr), frist: jahresfrist(r.jahr), fehlt: r.objekte.filter((o) => o.verkauf?.geplant).map((o) => `Der Verkauf von „${o.objekt}“ ist erst geplant.`), hinweise: [] };
    }
    case ANTEILSTAUSCH_FORMAT: {
      berechneAnteilstausch(haupt.text, e.heute);
      return { was: "Nachweis zum Anteilstausch", jahr: null, zeit: null, frist: null, fehlt: [], hinweise: ["Die Fristen zeigt „pnpm steuern anteilstausch“."] };
    }
    case SCHENKUNG_FORMAT: {
      berechneSchenkung(haupt.text, e.heute);
      return { was: "Anzeige einer Schenkung oder Erbschaft", jahr: null, zeit: null, frist: null, fehlt: [], hinweise: ["Die Frist für die Anzeige zeigt „pnpm steuern schenkung“."] };
    }
    default: {
      const r = berechneAuskunft(haupt.text, e.heute);
      return { was: `Antrag auf verbindliche Auskunft: ${r.vorhaben}`, jahr: null, zeit: null, frist: null, fehlt: r.fehlt, hinweise: [] };
    }
  }
}

/** Jahr für die Fundstellen. Ohne eigenes Jahr gilt das neueste, denn abgegeben wird heute. */
const wissenFuer = (jahr: number | null) => ladeWissen("abgabe", jahr ?? Math.max(...unterstuetzteJahre("abgabe")));

export function pruefeAbgabe(e: Abgabeeingabe): Abgabepruefung {
  if (e.dateien.length === 0) throw new SteuernFehler("Es ist keine Datei angegeben.");
  const gelesen = e.dateien.map((d) => oeffne(d.name, d.text));
  const dateien = gelesen.map((g) => g.datei);
  const [haupt, ...anlagen] = dateien as [Datei, ...Datei[]];
  if (e.jahr !== null && haupt.format !== KRYPTO_FORMAT) throw new SteuernFehler("--jahr gibt es nur zu einer Kryptodatei.");
  const vorhaben = rechne(haupt, anlagen, e);
  const { zeit } = vorhaben;
  // „Später“ gibt es nur bei einer Meldung für einen Teil des Jahres. Im Jahr zählt auch eine Zahlung danach: Die Zehn-Tage-Regel (§ 11 EStG) zieht sie zurück.
  const nurBis = e.zeitraum === null || zeit === null ? null : zeit.bis;
  const wissen = wissenFuer(vorhaben.jahr);
  const offen: Abgabepunkt[] = [];
  const spaeter: Abgabepunkt[] = [];
  const hinweise = [...vorhaben.hinweise];
  const geprueft: string[] = [];
  const melde = (art: Punktart, text: string, ab: Tag | null = null): void => void (ab !== null && nurBis !== null && ab > nurBis ? spaeter : offen).push({ art, text });

  if (zeit !== null && e.heute <= zeit.bis) offen.push({ art: "zeitraum", text: `Die Zeit ist erst mit dem ${tagAlsText(zeit.bis)} vorbei. Bis dahin können Buchungen dazukommen.` });
  for (const text of vorhaben.fehlt) offen.push({ art: "angabe", text });

  const mehrere = dateien.length > 1;
  const schaetzungen = gelesen.flatMap((g) => g.geschaetzt).map((s) => ({ ...s, spaeter: s.ab !== null && nurBis !== null && s.ab > nurBis }));
  for (const s of schaetzungen) {
    const frueher = nurBis !== null && zeit !== null && s.ab !== null && s.ab < zeit.von;
    melde("schaetzung", `${schaetzungText(s, mehrere ? s.datei : null)}${frueher ? ` Die Buchung beginnt schon vor diesem Zeitraum, am ${tagAlsText(s.ab as Tag)}. Sie kann auch eine frühere Meldung betreffen und hält jede spätere auf, bis der Beleg da ist.` : ""}`, s.ab);
  }
  geprueft.push(`Schätzungen in ${dateien.map((d) => `„${d.name}“`).join(", ")}`);
  const verdacht = e.dateien.flatMap((d) => unmarkierteSchaetzungen(d.text).map((f) => (mehrere ? `„${d.name}“, ${f}` : f)));
  if (verdacht.length > 0) hinweise.push(`Das klingt nach einer Schätzung, ist aber nicht unter „schaetzungen“ markiert: ${verdacht.join("; ")}. Ist die Zahl geschätzt, markier sie.`);

  const formate = new Set(dateien.map((d) => d.format));
  const listen = e.fragen.map((f) => ({ name: f.name, fragen: leseFragen(f.text), zaehlt: fragenBetreffen(f.name.split("/").at(-1) ?? f.name, vorhaben.jahr, formate) }));
  for (const l of listen) {
    if (l.zaehlt) for (const frage of l.fragen) melde("frage", `${frage} (${l.name})`, frageAb(frage));
    else if (l.fragen.length > 0) hinweise.push(`In „${l.name}“ ${l.fragen.length === 1 ? "steht 1 offene Frage" : `stehen ${l.fragen.length} offene Fragen`} zu einem anderen Jahr oder Thema. Das zählt hier nicht.`);
  }
  const gezaehlt = listen.filter((l) => l.zaehlt);
  if (gezaehlt.length > 0) geprueft.push(`Offene Fragen in ${gezaehlt.map((l) => `„${l.name}“`).join(", ")}`);
  else hinweise.push("Neben den Dateien liegt keine passende Liste offener Punkte („offene-punkte-….md“). Fragen, die nur im Gespräch standen, kennt das Programm nicht.");

  const firmen: { datei: Datei; firma: Firma }[] = [];
  for (const d of dateien.filter((x) => x.format === FORMAT)) {
    const { buchhaltung, klaeren } = leseBuchhaltung(d.text);
    firmen.push({ datei: d, firma: buchhaltung.firma });
    for (const text of klaeren) offen.push({ art: "klaeren", text: mehrere ? `„${d.name}“: ${text}` : text });
  }

  const mitKonto = [...firmen.map((f) => f.datei), ...dateien.filter((d) => d.format === HOLDING_FORMAT)];
  const { konto } = e;
  let abgleich: Abgabepruefung["konto"] = null;
  if (mitKonto.length === 0) {
    if (konto !== null) throw new SteuernFehler("Zu diesen Dateien gibt es keinen Kontoabgleich. Lass --auszug, --kontoangaben und --ohne-auszug weg.");
  } else if (konto === null) {
    offen.push({ art: "konto", text: `Das Geschäftskonto ist nicht geprüft. ${formate.has(HOLDING_FORMAT) ? "Für eine Holdingdatei gibt es keinen Abgleich. Vergleiche das Konto selbst und begründe das mit --ohne-auszug." : "Gib den Kontoauszug mit --auszug an. Geht das nicht, vergleiche das Konto selbst und begründe das mit --ohne-auszug."}` });
  } else if (konto.art === "ohne") {
    hinweise.push(`Das Geschäftskonto hat das Programm nicht geprüft. Angegebener Grund: ${konto.grund}`);
  } else {
    const [f] = firmen;
    if (formate.has(HOLDING_FORMAT) || !f) throw new SteuernFehler("Der Kontoabgleich geht nur mit einer Buchungsdatei, nicht mit einer Holdingdatei. Vergleiche das Konto selbst und begründe das mit --ohne-auszug.");
    if (firmen.length > 1) throw new SteuernFehler("Mehrere Buchungsdateien mit Kontoauszug gehen nicht in einem Aufruf. Prüf jede Buchungsdatei einzeln mit ihrem Auszug und gib hier --ohne-auszug mit diesem Grund an.");
    try {
      const k = konto.gleicheAb(f.datei.text);
      const befund = pruefeKontoFuerAbgabe(k, f.firma, zeit ?? ganzesJahr(k.jahr), nurBis === null);
      abgleich = { ergebnis: k.ergebnis, unterschiedCent: k.vergleich.unterschiedCent };
      offen.push(...befund.offen.map((text): Abgabepunkt => ({ art: "konto", text })));
      spaeter.push(...befund.spaeter.map((text): Abgabepunkt => ({ art: "konto", text })));
      hinweise.push(...befund.hinweise, ...k.hinweise);
    } catch (fehler) {
      if (!(fehler instanceof SteuernFehler)) throw fehler;
      offen.push(...fehler.meldungen.map((m): Abgabepunkt => ({ art: "konto", text: `Der Kontoabgleich bricht ab: ${m}` })));
    }
    geprueft.push("Umsätze im Kontoauszug gegen die Buchungen");
  }

  const { frist } = vorhaben;
  if (offen.length > 0 && frist !== null) {
    const tage = tageZwischen(e.heute, frist.bis);
    if (tage < 0) hinweise.push("Der letzte Tag ist vorbei. Klär die offenen Punkte so schnell wie möglich und sprich mit deinem Finanzamt.");
    else if (formate.has(OFFENLEGUNG_FORMAT)) hinweise.push("Offene Punkte verlängern die Frist nicht.");
    else hinweise.push("Offene Punkte verlängern die Frist nicht. Reicht die Zeit nicht, frag vorher dein Finanzamt. Es kann die Frist verlängern, muss aber nicht (§ 109 Abs. 1 AO).");
  }
  if (schaetzungen.some((s) => s.buchung !== null)) hinweise.push("Vorsteuer aus einer Rechnung gibt es erst, wenn du die Rechnung hast (§ 15 Abs. 1 Satz 1 Nr. 1 Satz 2 UStG). Eine geschätzte Steuer auf eine Ausgabe rechnet das Programm nur vorläufig mit.");

  return {
    art: "abgabe", bereit: offen.length === 0, was: vorhaben.was, jahr: vorhaben.jahr, frist, offen, spaeter, schaetzungen, geprueft,
    konto: abgleich, ohneAuszug: konto?.art === "ohne" && mitKonto.length > 0 ? konto.grund : null,
    hinweise: [...new Set(hinweise)],
    regeln: Object.values(wissen.datei.werte).filter((w) => w.status === "belegt").map((w) => ({ text: w.text, fundstelle: `${wissen.datei.quellen[w.quelle]?.titel}, ${w.stelle}`, url: wissen.datei.quellen[w.quelle]?.url ?? "" })),
    offeneRechtsfragen: Object.values(wissen.datei.werte).filter((w) => w.status === "offen").map((w) => w.text),
    quellen: Object.values(wissen.datei.quellen),
    nichtUnterstuetzt: ABGABE_NICHT_UNTERSTUETZT,
  };
}
