import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, monatsende, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, leseBetrag } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { leseZeitraum } from "../umsatzsteuer/zeitraum.ts";
import {
  type EstAnnahmen, type Festsetzung, type Gewinnangabe, type GewstAnnahmen, type KstAnnahmen, NUR_BEI_GEWERBESTEUER, NUR_BEI_PERSONEN, type Rest, type UstAnnahmen, VORAUS_AUSSCHLUESSE, VORAUS_FORMAT, type VorausAusschluss, type Vorauszahlungsdatei,
} from "./format.ts";

const HOECHSTER_HEBESATZ = 2000;
const RATEN = 4;

function leseFestsetzung(l: HoldingLeser, feld: string): Festsetzung {
  const f = l.abschnitt(feld);
  const roh = f.roh("raten");
  const raten = Array.isArray(roh) ? roh.map((r: unknown) => (typeof r === "string" ? leseBetrag(r) : null)) : [];
  if (raten.length !== RATEN || raten.some((r) => r === null || r < 0)) f.melde(`„raten“ braucht genau ${RATEN} Beträge ab "0,00", in der Reihenfolge der Termine. Sie stehen im letzten Bescheid.`);
  const ergebnis = { raten: raten.map((r) => r ?? 0), gezahlt: f.positiv("gezahlt") };
  f.unbekannteFelder();
  return ergebnis;
}

/** Das Feld muss dastehen. null heißt: trifft nicht zu. */
function oderNull<T>(l: HoldingLeser, feld: string, lies: (l: HoldingLeser) => T): T | null {
  const wert = l.roh(feld);
  if (wert === null) return null;
  if (wert === undefined) {
    l.melde(`„${feld}“ fehlt. Trifft es nicht zu, null eintragen.`);
    return null;
  }
  const a = l.abschnitt(feld);
  const ergebnis = lies(a);
  a.unbekannteFelder();
  return ergebnis;
}

function leseGewinn(l: HoldingLeser, jahr: number, stand: Tag): Gewinnangabe {
  const nullOder = <T>(feld: string, lies: () => T, hilfe: string): T | null => {
    const wert = l.roh(feld);
    if (wert === undefined) l.melde(`„${feld}“ fehlt. ${hilfe}`);
    return wert === null || wert === undefined ? null : lies();
  };
  const bis = nullOder("bis", () => l.tag("bis"), "Bis zu welchem Monatsende ist alles gebucht? Noch nichts: null.");
  const bisher = nullOder("bisher", () => l.betrag("bisher"), "Soll der Gewinn aus der Buchungsdatei kommen, null eintragen.");
  if (bis !== null && (jahrVon(bis) !== jahr || bis !== monatsende(bis))) l.melde(`„bis“ muss der letzte Tag eines Monats in ${jahr} sein.`);
  if (bis !== null && bis > stand) l.melde("„bis“ liegt nach „stand“. Gebucht sein kann nur, was schon war.");
  const roh = l.roh("rest");
  const rest: Rest = roh === "hochrechnen" ? { art: "hochrechnen" } : { art: "betrag", betrag: l.betrag("rest") };
  if (bis === null && bisher !== null && bisher !== 0) l.melde("„bisher“ braucht „bis“: Bis wann gilt der Betrag?");
  if (bis === null && rest.art === "hochrechnen") l.melde("„rest“: Ohne gebuchte Monate lässt sich nichts hochrechnen. Trag den Gewinn ein, den du im ganzen Jahr erwartest.");
  if (bis === `${jahr}-12-31` && rest.art === "betrag" && rest.betrag !== 0) l.melde("„rest“: Das ganze Jahr ist gebucht. Trag \"0,00\" ein.");
  l.unbekannteFelder();
  return { bisher: bis === null ? 0 : bisher, bis, rest };
}

const leseEst = (l: HoldingLeser): EstAnnahmen => {
  const a = {
    veranlagung: l.auswahl("veranlagung", ["einzeln", "zusammen"] as const),
    weitereEinkuenfte: l.liste("weitereEinkuenfte", (e) => ({ was: e.text("was"), betrag: e.betrag("betrag") })),
    abzuege: l.positiv("abzuege"),
    davonSpendenUndAehnliches: l.positiv("davonSpendenUndAehnliches"),
    lohnsteuer: l.positiv("lohnsteuer"),
    soliVomLohn: l.positiv("soliVomLohn"),
    kirchensteuerpflichtig: l.antwort("kirchensteuerpflichtig"),
    festgesetzt: leseFestsetzung(l, "festgesetzt"),
    soliFestgesetzt: leseFestsetzung(l, "soliFestgesetzt"),
  };
  if (a.davonSpendenUndAehnliches > a.abzuege) l.melde("„davonSpendenUndAehnliches“ ist höher als „abzuege“.");
  return a;
};

const leseKst = (l: HoldingLeser): KstAnnahmen => ({
  nichtAbziehbareKosten: l.positiv("nichtAbziehbareKosten"),
  verlustvortrag: l.positiv("verlustvortrag"),
  festgesetzt: leseFestsetzung(l, "festgesetzt"),
  soliFestgesetzt: leseFestsetzung(l, "soliFestgesetzt"),
});

const leseGewst = (l: HoldingLeser, jahr: number): GewstAnnahmen => ({
  gemeinde: l.text("gemeinde"),
  hebesatz: l.ganzeZahl("hebesatz", ladeWissen("gewerbesteuer", jahr).wert("mindesthebesatz"), HOECHSTER_HEBESATZ),
  verlustvortrag: l.positiv("verlustvortrag"),
  festgesetzt: leseFestsetzung(l, "festgesetzt"),
});

function leseUst(l: HoldingLeser, jahr: number): UstAnnahmen {
  const voranmeldung = l.auswahl("voranmeldung", ["monat", "quartal"] as const);
  const dauerfristverlaengerung = l.antwort("dauerfristverlaengerung");
  const erwartet = l.liste("erwartet", (e): { zeitraum: string; betrag: Cent } => {
    const zeitraum = e.text("zeitraum");
    const betrag = e.betrag("betrag");
    try {
      const z = leseZeitraum(zeitraum);
      if (z.jahr === jahr && z.rhythmus !== voranmeldung) e.melde(`„zeitraum“ passt nicht zu „voranmeldung“: ${voranmeldung}.`);
      if (z.jahr !== jahr && z.jahr !== jahr - 1) e.melde(`„zeitraum“ muss in ${jahr} liegen, oder in ${jahr - 1}, wenn er noch nicht bezahlt ist. Ältere Zahlungen gehören in „weitereZahlungen“.`);
    } catch (fehler) {
      if (!(fehler instanceof SteuernFehler)) throw fehler;
      e.melde(fehler.message);
    }
    return { zeitraum, betrag };
  });
  const doppelt = erwartet.map((e) => e.zeitraum).filter((z, i, alle) => alle.indexOf(z) !== i);
  if (doppelt.length > 0) l.melde(`Doppelt in „erwartet“: ${doppelt.join(", ")}.`);
  // Im Vorjahr kann ein anderer Rhythmus gegolten haben, aber nicht beide zugleich.
  const vorjahr = erwartet.filter((e) => e.zeitraum.startsWith(`${jahr - 1}-`));
  if (vorjahr.some((e) => e.zeitraum.includes("Q")) && vorjahr.some((e) => !e.zeitraum.includes("Q"))) l.melde(`„erwartet“ mischt für ${jahr - 1} Monate und Quartale.`);
  return { voranmeldung, dauerfristverlaengerung, erwartet };
}

export function leseVorauszahlungen(inhalt: string): Vorauszahlungsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Vorauszahlungsdatei muss ein JSON-Objekt sein.");
  if (daten["format"] !== VORAUS_FORMAT) throw new SteuernFehler(`Vorauszahlungsdatei: „format“ muss "${VORAUS_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Vorauszahlungsdatei", fehler);
  l.roh("format");
  const jahr = l.ganzeZahl("jahr", 2000, 2100);
  const stand = l.tag("stand");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const w = ladeWissen("vorauszahlungen", jahr); // bricht bei einem Jahr ohne Wissen ab
  const letzterTag = monatsende(`${jahr}-12-31`, w.wert("anpassungMonate"));
  if (jahrVon(stand) < jahr) l.melde(`„stand“ liegt vor ${jahr}. Trag den Tag ein, für den deine Angaben gelten.`);
  if (stand > letzterTag) l.melde(`Die Vorauszahlungen für ${jahr} lassen sich nur bis ${tagAlsText(letzterTag)} anpassen (§ 37 Abs. 3 Satz 3 EStG, § 19 Abs. 3 GewStG). Jetzt zählt die Steuererklärung.`);

  const text = (feld: string): string | null => (l.roh(feld) === null ? null : l.textOderNull(feld));
  const art = l.auswahl("art", ["person", "gesellschaft"] as const);
  const a: Vorauszahlungsdatei = {
    jahr, art, stand,
    betrieb: l.text("betrieb"),
    beginn: l.hat("beginn") && l.roh("beginn") !== null ? l.tag("beginn") : null,
    finanzamt: l.text("finanzamt"),
    steuernummer: text("steuernummer"),
    grund: text("grund"),
    gewinn: leseGewinn(l.abschnitt("gewinn"), jahr, stand),
    einkommensteuer: oderNull(l, "einkommensteuer", leseEst),
    koerperschaftsteuer: oderNull(l, "koerperschaftsteuer", leseKst),
    gewerbesteuer: oderNull(l, "gewerbesteuer", (g) => leseGewst(g, jahr)),
    umsatzsteuer: oderNull(l, "umsatzsteuer", (u) => leseUst(u, jahr)),
    weitereZahlungen: l.liste("weitereZahlungen", (z) => ({ was: z.text("was"), betrag: z.groesserNull("betrag"), faellig: z.tag("faellig") })),
    ruecklage: l.positiv("ruecklage"),
  };
  if (!l.hat("beginn")) l.melde(`„beginn“ fehlt. Lief der Betrieb schon vor ${jahr}, null eintragen.`);
  if (a.beginn !== null && (jahrVon(a.beginn) !== jahr || a.beginn > stand)) l.melde(`„beginn“ gibt es nur, wenn die Tätigkeit in ${jahr} und vor „stand“ begonnen hat. Sonst null.`);
  if (a.beginn !== null && a.gewinn.bis !== null && a.gewinn.bis < a.beginn) l.melde("„bis“ liegt vor „beginn“.");
  if (art === "person" && (a.einkommensteuer === null || a.koerperschaftsteuer !== null)) l.melde("Bei „person“ gehört „einkommensteuer“ ausgefüllt und „koerperschaftsteuer“ auf null.");
  if (art === "gesellschaft" && (a.koerperschaftsteuer === null || a.einkommensteuer !== null)) l.melde("Bei „gesellschaft“ gehört „koerperschaftsteuer“ ausgefüllt und „einkommensteuer“ auf null.");
  if (art === "gesellschaft" && a.gewerbesteuer === null) l.melde("GmbH und UG zahlen immer Gewerbesteuer (§ 2 Abs. 2 GewStG). „gewerbesteuer“ fehlt.");
  for (const z of a.weitereZahlungen) if (z.faellig < stand) l.melde(`„weitereZahlungen“, ${z.was}: „faellig“ liegt vor „stand“. Ist es noch offen, trag „stand“ als Tag ein.`);

  const x = l.abschnitt("ausschluss");
  const trifftZu = (frage: VorausAusschluss): boolean => !(NUR_BEI_GEWERBESTEUER.includes(frage) && a.gewerbesteuer === null) && !(NUR_BEI_PERSONEN.includes(frage) && art === "gesellschaft");
  for (const [frage, text] of Object.entries(VORAUS_AUSSCHLUESSE) as [VorausAusschluss, string][]) {
    if (trifftZu(frage)) {
      if (x.antwort(frage)) fehler.push(`Nicht unterstützt: ${text} Bitte an eine Steuerberatung wenden.`);
    } else x.jaNein(frage, false); // darf fehlen, die Antwort ändert hier nichts
  }
  x.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return a;
}
