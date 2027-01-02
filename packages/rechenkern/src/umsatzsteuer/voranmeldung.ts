import { FAHRZEUG_UMSATZSTEUER_NICHT_UNTERSTUETZT } from "../fahrzeug/format.ts";
import { fahrzeugwertabgaben } from "../fahrzeug/umsatzsteuer.ts";
import { ueberlassungsumsaetze } from "../fahrzeug/ueberlassung.ts";
import type { Buchhaltung, Firma } from "../buchungen/format.ts";
import { type Bereichsteilung, hatVermietung, istVermietung, teile, teilungshinweis, vermietungshinweis } from "../buchungen/bereich.ts";
import { entnahmesteuer } from "../buchungen/abgang.ts";
import { summeWertabgaben, wertabgaben } from "../buchungen/gemischt.ts";
import { type Tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsEingabe, alsText, prozent, summe, volleEuro } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { alsKlaeren, pruefeMeldeangaben } from "./meldeangaben.ts";
import { type Vorgang, frageNachRueckzahlung, frageNachZahlung, vorgaengeAusBuchungen } from "./vorgaenge.ts";
import { pruefeWechsel } from "./wechsel.ts";
import { type Frist, type Zeitraum, abgabefrist, gleicherZeitraum, istAbzugszeitraum, istVerlaengert, leseZeitraum } from "./zeitraum.ts";

/** Kennzahlen in Reihenfolge des Vordrucks. "grundlage" wird in vollen Euro eingetragen, "steuer" mit Cent. */
const GRUNDLAGEN = ["81", "86", "41", "43", "48", "89", "93", "46", "84", "60", "21", "45"];
export const STEUER_AUF_GRUNDLAGE: Readonly<Record<string, "steuersatzRegel" | "steuersatzErmaessigt">> = {
  "81": "steuersatzRegel", "86": "steuersatzErmaessigt", "89": "steuersatzRegel", "93": "steuersatzErmaessigt",
};
const EIGENE_STEUERFELDER = ["47", "85"];
const VORSTEUER = ["66", "61", "67"];
/** Kennzahlen, die das Programm aus Buchungen rechnet */
export const BERECHNETE_KENNZAHLEN: ReadonlySet<string> = new Set([...GRUNDLAGEN, ...EIGENE_STEUERFELDER, ...VORSTEUER]);

/** Was eine Buchung zu einer Kennzahl oder Zeile beiträgt */
export interface Anteil {
  id: string;
  betragCent: Cent;
}

export interface Position {
  kennzahl: string;
  zeile: number;
  text: string;
  betragCent: Cent;
  /** genau so in „Mein ELSTER“ eintragen */
  eingabe: string;
  /** Steuer, die das Formular aus dieser Bemessungsgrundlage selbst berechnet */
  steuerCent: Cent | null;
  buchungen: string[];
  /** Beitrag je Buchung. Die Summe steht vor dem Abrunden auf volle Euro. */
  anteile: Anteil[];
  summeAnteileCent: Cent;
}

export interface Voranmeldung {
  art: "umsatzsteuer-voranmeldung";
  jahr: number;
  firma: string;
  zeitraum: Zeitraum;
  abgabe: { noetig: boolean; grund: string };
  /** null, wenn für den Zeitraum nichts abzugeben ist */
  frist: Frist | null;
  positionen: Position[];
  /** Zeile 37 des Vordrucks */
  umsatzsteuerCent: Cent;
  vorsteuerCent: Cent;
  /** Kennzahl 83: positiv zahlen, negativ Erstattung */
  vorauszahlungCent: Cent;
  /** Nur wenn Betrieb und Vermietung in einer Datei stehen: wie sich Kennzahl 83 rechnerisch teilt */
  bereiche?: Bereichsteilung;
  /** true: nichts einzutragen, aber abzugeben */
  nullmeldung: boolean;
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

/** Fälle, die diese Berechnung nicht abdeckt und nicht immer selbst erkennt. */
export const USTVA_NICHT_UNTERSTUETZT: readonly string[] = [
  "Einfuhrumsatzsteuer für Waren von außerhalb der EU",
  "Verkauf an Privatkunden im EU-Ausland (OSS), Dreiecksgeschäfte, neue Fahrzeuge aus dem EU-Ausland",
  "Umsätze zu 0 % (z. B. Photovoltaik), Differenzbesteuerung, Reiseleistungen, Durchschnittssätze für Landwirte",
  ...FAHRZEUG_UMSATZSTEUER_NICHT_UNTERSTUETZT,
  "Entnahme von Waren oder Leistungen für private Zwecke (Geräte und andere Anlagegüter gehen)",
  "Verkauf unter Wert an Angehörige oder Gesellschafter (Mindestbemessungsgrundlage, § 10 Abs. 5 UStG)",
  "Entnahme von Software, aus deren Kauf Vorsteuer abziehbar war",
  "Gemischt genutzte Leistungen mit § 13b-Steuer, z. B. Software aus dem Ausland, die auch privat genutzt wird",
  "Berichtigung der Vorsteuer in späteren Jahren, nach einem Wechsel der Besteuerung oder beim Verkauf (§ 15a UStG), selbst zu Unrecht ausgewiesene Steuer (§ 14c UStG)",
  "Wechsel der Besteuerung während des Jahres (Ist, Soll, Kleinunternehmer), Umsätze vor dem Wechsel zum Kleinunternehmer mit Zahlung danach, Käufe vor diesem Wechsel mit Rechnung oder Gutschrift danach, Zahlung vor und Leistung nach einem Wechsel zwischen Kleinunternehmer und normaler Besteuerung, Organschaft",
  "Kleinunternehmer mit Waren aus dem EU-Ausland oder mit Anlagegütern, für die § 13b-Steuer anfällt",
];

/** Unternehmer bleibst du, bis alles abgewickelt ist (UStAE Abschnitt 2.6 Abs. 6). */
export const NACH_ENDE = "Die Tätigkeit endet erst, wenn alles abgewickelt ist, auch späte Verkäufe und Zahlungen. Bitte „ende“ oder das Datum prüfen. Läuft noch die Versteuerung der privaten Nutzung eines Geräts, ist es beim Ende verkauft oder entnommen. Das wird nicht unterstützt.";

export function berechneVoranmeldung(buchhaltung: Buchhaltung, zeitraumText: string): Voranmeldung {
  const zeitraum = leseZeitraum(zeitraumText);
  if (zeitraum.jahr !== buchhaltung.jahr) {
    throw new SteuernFehler(`Die Buchungsdatei gilt für ${buchhaltung.jahr}, der Zeitraum für ${zeitraum.jahr}.`);
  }
  const { unentscheidbar, klaeren } = pruefeMeldeangaben(buchhaltung);
  const offen = alsKlaeren([...unentscheidbar, ...klaeren]);
  // Sonst hieße es hier, es sei nur die Jahreserklärung abzugeben.
  if (offen.length > 0 && (buchhaltung.firma.voranmeldung === "befreit" || buchhaltung.umsatzsteuerangaben?.sonderfall === "organschaft")) throw new SteuernFehler(offen);
  pruefeWechsel(buchhaltung, zeitraum);
  const vorgaenge = vorgaengeAusBuchungen(buchhaltung);
  pruefeAlteVorgaenge(buchhaltung, zeitraum, vorgaenge, "Diese Voranmeldung");
  const ergebnis = ausVorgaengen(buchhaltung.firma, zeitraum, vorgaenge);
  if (hatVermietung(buchhaltung) && ergebnis.abgabe.noetig) {
    const ids = new Set(buchhaltung.buchungen.filter(istVermietung).map((b) => b.id));
    const allein = ausVorgaengen({ ...buchhaltung.firma, dauerfristverlaengerung: false, sondervorauszahlung: null }, zeitraum, vorgaenge.filter((v) => ids.has(v.id)));
    ergebnis.bereiche = teile(ergebnis.vorauszahlungCent, allein.vorauszahlungCent);
    ergebnis.hinweise.push(teilungshinweis(ergebnis.bereiche, "Kennzahl 83"));
    if (ergebnis.positionen.some((p) => p.kennzahl === "39")) ergebnis.hinweise.push("Die abgezogene Sondervorauszahlung zählt hier ganz zum Betrieb. Das passt nur, wenn bei ihrer Zahlung „davonVermietung“: \"0,00\" steht.");
  }
  ergebnis.hinweise.push(...vermietungshinweis(buchhaltung));
  const beginn = buchhaltung.firma.gruendung;
  const ende = buchhaltung.firma.ende ?? null;
  if ((beginn !== null && zeitraum.bis < beginn) || (ende !== null && zeitraum.von > ende)) {
    const davor = beginn !== null && zeitraum.bis < beginn;
    const text = `${zeitraum.bezeichnung} liegt ${davor ? `vor dem Beginn der Tätigkeit am ${tagAlsText(beginn)}` : `nach dem Ende der Tätigkeit am ${tagAlsText(ende ?? "")}`}.`;
    if (ergebnis.positionen.length > 1) throw new SteuernFehler(`${text} Es gibt aber Buchungen dafür: ${[...new Set(ergebnis.positionen.flatMap((x) => x.buchungen))].map((id) => `„${id}“`).join(", ")}. ${davor ? "Vorbereitungen zählen schon als Beginn. Bitte „gruendung“ oder das Datum prüfen." : NACH_ENDE}`);
    Object.assign(ergebnis, {
      abgabe: { noetig: false, grund: `${text} Dafür gibst du keine Voranmeldung ab, außer das Finanzamt fordert dazu auf.` }, frist: null, nullmeldung: false,
    } satisfies Partial<Voranmeldung>);
  }
  for (const b of buchhaltung.buchungen) {
    const privat = b.art === "anlage" ? summeWertabgaben(wertabgaben(buchhaltung.firma, b, buchhaltung.jahr).filter((w) => w.datum >= zeitraum.von && w.datum <= zeitraum.bis)) : 0;
    if (privat !== 0) ergebnis.hinweise.push(`Kennzahl 81 enthält ${alsText(privat)} für die private Nutzung von „${b.text}“ (${b.id}). ${b.art === "anlage" && b.abgang ? "Mit dem Abgang endet das." : "Behalte das Gerät jedes Jahr in der Datei, bis die Verteilung endet."}`);
    const entnahme = b.art === "anlage" && b.abgang && b.abgang.datum >= zeitraum.von && b.abgang.datum <= zeitraum.bis ? entnahmesteuer(buchhaltung.firma, b) : null;
    if (entnahme && entnahme.grundlage !== 0) ergebnis.hinweise.push(`Kennzahl ${entnahme.satz === ladeWissen("umsatzsteuer", buchhaltung.jahr).wert("steuersatzRegel") ? "81" : "86"} enthält ${alsText(entnahme.grundlage)} für die Entnahme von „${b.text}“ (${b.id}): der heutige Einkaufspreis, nicht der Kaufpreis von damals (§ 10 Abs. 4 UStG).`);
  }
  const autos = fahrzeugwertabgaben(buchhaltung).filter((w) => w.datum >= zeitraum.von && w.datum <= zeitraum.bis);
  const ueberlassen = ueberlassungsumsaetze(buchhaltung).filter((w) => w.datum >= zeitraum.von && w.datum <= zeitraum.bis);
  for (const f of buchhaltung.fahrzeuge ?? []) {
    const firmenwagen = summeWertabgaben(ueberlassen.filter((w) => w.id === f.id));
    if (firmenwagen !== 0) ergebnis.hinweise.push(`Kennzahl 81 enthält ${alsText(firmenwagen)} netto für den Firmenwagen „${f.text}“ (${f.id}), den eine angestellte Person privat fahren darf. Gerechnet ist mit 1 % und 0,03 % vom vollen Listenpreis, ohne Kürzung für Elektroautos. Die Werte für den Lohn zeigt „firmenwagen“, sie können kleiner sein.`);
    const privat = summeWertabgaben(autos.filter((w) => w.id === f.id));
    if (f.zuordnung !== "betrieb" || privat === 0) continue;
    ergebnis.hinweise.push(`Kennzahl 81 enthält ${alsText(privat)} für private Fahrten mit „${f.text}“ (${f.id}). ${f.umsatzsteuerWert === "pauschal"
      ? "Gerechnet ist mit der 1-%-Regel, ohne Kürzung für Elektroautos. Sind die echten Kosten des Jahres am Ende kleiner als die 1-%-Werte, gilt das nicht mehr. Das prüft die EÜR."
      : `Gerechnet ist mit ${f.kilometer?.privat ?? 0} von ${f.kilometer?.gesamt ?? 0} km privat. Die Kilometer gelten für das ganze Jahr. Vor Jahresende sind sie eine Annahme, z. B. nach dem Vorjahr. Trag vor der Jahreserklärung die echten ein, sie gleicht den Unterschied aus.`}`);
  }
  if (buchhaltung.buchungen.some((b) => b.art === "einnahme" && b.steuerfall === "steuerfrei-ohne-vorsteuer")) {
    ergebnis.hinweise.push("Es gibt steuerfreie Umsätze ohne Vorsteuerabzug. Für Ausgaben, die dazu gehören, ist die Vorsteuer nicht abziehbar („vorsteuerabzug“: false). Bei gemischt genutzten Ausgaben nur den abziehbaren Teil getrennt buchen.");
  }
  return ergebnis;
}

const EU_ERWERB = ["89", "93"];
const BEI_KLEINUNTERNEHMERN: ReadonlySet<string> = new Set(["48", "46", "47", "84", "85"]);

/** Umsätze und Vorsteuer aus der Zeit vor der Kleinunternehmerregelung können noch zu melden sein. Das rechnet das Programm nicht. */
export function pruefeAlteVorgaenge({ firma, buchungen }: Buchhaltung, zeitraum: Pick<Zeitraum, "von" | "bis" | "bezeichnung">, vorgaenge: readonly Vorgang[], was: string): void {
  if (firma.umsatzsteuer !== "kleinunternehmer") return;
  const alt = vorgaenge.filter((v) => [v.datum, v.oder].some((t) => t && t >= zeitraum.von && t <= zeitraum.bis) && !BEI_KLEINUNTERNEHMERN.has(v.kennzahl));
  const ids = (welche: (v: Vorgang) => boolean): string => [...new Set(alt.filter(welche).map((v) => `„${v.id}“`))].join(", ");
  const ausKauf = (v: Vorgang): boolean => VORSTEUER.includes(v.kennzahl) || EU_ERWERB.includes(v.kennzahl);
  const korrekturen = new Set(buchungen.filter((b) => "korrektur" in b && b.korrektur).map((b) => b.id));
  const umsaetze = ids((v) => !ausKauf(v));
  const kaeufe = ids((v) => ausKauf(v) && !korrekturen.has(v.id));
  const gutschriften = ids((v) => ausKauf(v) && korrekturen.has(v.id));
  const meldungen = [
    ...(umsaetze ? [`Umsatz vor der Kleinunternehmerregelung, bezahlt ${zeitraum.bezeichnung}: ${umsaetze}. Hast du damals nach Zahlungseingang versteuert (Ist-Versteuerung), ist die Umsatzsteuer jetzt zu melden. Bei Soll-Versteuerung war sie schon beim Verkauf fällig. ${was} wird nicht unterstützt.`] : []),
    ...(kaeufe ? [`Kauf vor der Kleinunternehmerregelung, Rechnung erst ${zeitraum.bezeichnung}: ${kaeufe}. Die Vorsteuer daraus ist noch abziehbar, und bei Waren aus dem EU-Ausland ist die Erwerbsteuer zu melden (UStAE Abschnitt 15.1 Abs. 5 und 6). ${was} wird nicht unterstützt.`] : []),
    ...(gutschriften ? [`Gutschrift in ${zeitraum.bezeichnung} zu einem Kauf vor der Kleinunternehmerregelung: ${gutschriften}. Die Vorsteuer, die du damals abgezogen hast, geht zu diesem Teil an das Finanzamt zurück (§ 17 Abs. 1 UStG, UStAE Abschnitt 19.7 Abs. 8). ${was} wird nicht unterstützt.`] : []),
  ];
  if (meldungen.length > 0) throw new SteuernFehler(meldungen);
}

/** Rechnet aus Vorgängen, egal aus welcher Art von Buchführung sie stammen. */
export function ausVorgaengen(firma: Firma, zeitraum: Zeitraum, vorgaenge: readonly Vorgang[]): Voranmeldung {
  const wissen = ladeWissen("umsatzsteuer", zeitraum.jahr);
  if (firma.voranmeldung === "befreit") {
    throw new SteuernFehler("Laut Buchungsdatei ist die Firma von Voranmeldungen befreit. Dann ist nur die Jahreserklärung abzugeben. Sie rechnet „pnpm steuern ust-jahr“.");
  }
  if (firma.voranmeldung !== zeitraum.rhythmus) {
    throw new SteuernFehler(`Die Firma meldet laut Buchungsdatei je ${firma.voranmeldung === "monat" ? "Monat" : "Quartal"}. „${zeitraum.schluessel}“ passt nicht dazu.`);
  }

  const hinweise: string[] = [];
  const liegtDrin = (t: Tag | null): boolean => t !== null && t >= zeitraum.von && t <= zeitraum.bis;
  const imZeitraum = vorgaenge.filter((v) => liegtDrin(v.datum));
  const unklar = vorgaenge.filter((v) => v.oder !== undefined && liegtDrin(v.datum) !== liegtDrin(v.oder));
  // Der richtige Tag der Rückzahlung kann in jedem späteren Zeitraum liegen, deshalb auch dort fragen.
  const zuFrueh = vorgaenge.filter((v) => v.aenderung && v.datum && v.datum <= zeitraum.bis && !gleicherZeitraum(v.datum, v.aenderung, zeitraum.rhythmus));
  // Kleinunternehmer melden nur § 13b-Steuer. Ohne sie ist die Antwort egal.
  const wichtig = (fraglich: readonly Vorgang[]): boolean => fraglich.length > 0 && (firma.umsatzsteuer !== "kleinunternehmer" || [...imZeitraum, ...fraglich].some((v) => EIGENE_STEUERFELDER.includes(v.kennzahl)));
  if (wichtig(zuFrueh)) throw new SteuernFehler(frageNachRueckzahlung(zuFrueh.map((v) => v.id)));
  if (wichtig(unklar)) throw new SteuernFehler(frageNachZahlung(unklar.map((v) => v.id), zeitraum.bezeichnung));
  const positionen: Position[] = [];
  const vorhanden = (kz: string): boolean => imZeitraum.some((v) => v.kennzahl === kz);
  const position = (kennzahl: string, betragCent: Cent, steuerCent: Cent | null, eingabe: string): void => {
    const { zeile, text } = wissen.zeile(kennzahl);
    const eigene = imZeitraum.filter((v) => v.kennzahl === kennzahl);
    const buchungen = [...new Set(eigene.map((v) => v.id))];
    const anteile = buchungen.map((id) => ({ id, betragCent: summe(eigene.filter((v) => v.id === id).map((v) => v.betrag)) }));
    positionen.push({ kennzahl, zeile, text, betragCent, eingabe, steuerCent, buchungen, anteile, summeAnteileCent: summe(anteile.map((a) => a.betragCent)) });
  };
  const betrag = (kz: string): Cent => summe(imZeitraum.filter((v) => v.kennzahl === kz).map((v) => v.betrag));

  const steuern: Cent[] = [];
  for (const kz of GRUNDLAGEN.filter(vorhanden)) {
    const grundlage = volleEuro(betrag(kz));
    const satz = STEUER_AUF_GRUNDLAGE[kz];
    const steuer = satz ? prozent(grundlage, wissen.wert(satz)) : null;
    if (steuer !== null) steuern.push(steuer);
    position(kz, grundlage, steuer, String(grundlage / 100));
  }
  for (const kz of EIGENE_STEUERFELDER.filter(vorhanden)) {
    const b = betrag(kz);
    steuern.push(b);
    position(kz, b, null, alsEingabe(b));
  }
  const abzuege: Cent[] = [];
  for (const kz of VORSTEUER.filter(vorhanden)) {
    const b = betrag(kz);
    abzuege.push(b);
    position(kz, b, null, alsEingabe(b));
  }

  const umsatzsteuerCent = summe(steuern);
  const vorsteuerCent = summe(abzuege);
  let vorauszahlungCent = umsatzsteuerCent - vorsteuerCent;

  if (firma.dauerfristverlaengerung && zeitraum.rhythmus === "monat" && istAbzugszeitraum(zeitraum, firma)) {
    if (firma.sondervorauszahlung === null) {
      throw new SteuernFehler(zeitraum.schluessel.endsWith("-12") ? "firma: Für Dezember fehlt „sondervorauszahlung“ (festgesetzter Betrag, notfalls \"0,00\"). Sie wird im Dezember abgezogen." : `firma: Für ${zeitraum.bezeichnung} fehlt „sondervorauszahlung“ (festgesetzter Betrag, notfalls "0,00"). Endet die Tätigkeit oder die Dauerfristverlängerung im Jahr, wird sie im letzten Monat davon abgezogen.`);
    }
    if (firma.sondervorauszahlung > 0) {
      vorauszahlungCent -= firma.sondervorauszahlung;
      position("39", firma.sondervorauszahlung, null, alsEingabe(firma.sondervorauszahlung));
    }
  }
  const nullmeldung = positionen.length === 0;
  position("83", vorauszahlungCent, null, alsEingabe(vorauszahlungCent));
  positionen.sort((a, b) => a.zeile - b.zeile || Number(a.kennzahl) - Number(b.kennzahl));

  const offen = (gutschrift: boolean): string => [...new Set(vorgaenge.filter((v) => v.datum === null && v.betrag < 0 === gutschrift).map((v) => v.id))].join(", ");
  if (offen(false)) hinweise.push(`Ist-Versteuerung: noch nicht bezahlt und deshalb nicht enthalten: ${offen(false)}.`);
  if (offen(true)) hinweise.push(`Gutschriften, noch nicht zurückgezahlt oder verrechnet und deshalb nicht enthalten: ${offen(true)}.`);
  if (vorhanden("21") || vorhanden("41")) {
    hinweise.push("Für Umsätze in Kennzahl 21 und 41 ist zusätzlich eine Zusammenfassende Meldung an das Bundeszentralamt für Steuern nötig, mit eigener Frist. „pnpm steuern zm“ stellt sie zusammen.");
  }

  const abgabe = abgabepflicht(firma, zeitraum, EIGENE_STEUERFELDER.some(vorhanden), nullmeldung, vorauszahlungCent);
  return {
    art: "umsatzsteuer-voranmeldung",
    jahr: zeitraum.jahr,
    firma: firma.name,
    zeitraum,
    abgabe,
    frist: abgabe.noetig ? abgabefrist(zeitraum.bis, istVerlaengert(firma, zeitraum.bis), wissen) : null,
    positionen,
    umsatzsteuerCent,
    vorsteuerCent,
    vorauszahlungCent,
    nullmeldung: nullmeldung && abgabe.noetig,
    hinweise,
    nichtUnterstuetzt: USTVA_NICHT_UNTERSTUETZT,
  };
}

function abgabepflicht(firma: Firma, zeitraum: Zeitraum, hat13b: boolean, nullmeldung: boolean, zahlung: Cent): { noetig: boolean; grund: string } {
  if (firma.umsatzsteuer === "kleinunternehmer") {
    return hat13b
      ? { noetig: true, grund: `Auch Kleinunternehmer schulden die Steuer nach § 13b UStG und melden sie für diesen Zeitraum: ${alsText(zahlung)}. Vorsteuer gibt es nicht.` }
      : { noetig: false, grund: `Kleinunternehmer ohne § 13b-Steuer im Zeitraum ${zeitraum.bezeichnung}: keine Voranmeldung nötig, außer das Finanzamt fordert dazu auf.` };
  }
  if (nullmeldung) return { noetig: true, grund: "Keine Umsätze und keine Vorsteuer: Eine Nullmeldung ist trotzdem abzugeben." };
  return { noetig: true, grund: zahlung >= 0 ? `Vorauszahlung von ${alsText(zahlung)} bis zur Frist zahlen.` : `Erstattung von ${alsText(-zahlung)}, sobald das Finanzamt zustimmt.` };
}
