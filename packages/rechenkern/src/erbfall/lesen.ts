import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  ANNAHMEN, AUFENTHALTE, BETRIEBSARTEN, UMSATZSTEUER, type Betriebsangaben, ERBFALL_AUSSCHLUESSE, ERBFALL_FORMAT, type ErbfallAusschluss, type Erbfalldatei, type Nacherklaerungsangaben, type Testamentangaben,
} from "./format.ts";

const FRUEHESTES_JAHR = 1990;

/** Wert oder ausdrücklich null. Fehlt das Feld, ist die Frage nicht beantwortet. */
function oderNull<T>(l: HoldingLeser, feld: string, lies: () => T): T | null {
  if (!l.hat(feld)) {
    l.melde(`„${feld}“ fehlt. Trifft es nicht zu, null schreiben.`);
    return null;
  }
  return l.roh(feld) === null ? null : lies();
}

function unterabschnitt<T>(l: HoldingLeser, feld: string, lies: (a: HoldingLeser) => T): T | null {
  return oderNull(l, feld, () => {
    const a = l.abschnitt(feld);
    const ergebnis = lies(a);
    a.unbekannteFelder();
    return ergebnis;
  });
}

const leseTestament = (l: HoldingLeser): Testamentangaben => ({
  bekanntgabe: oderNull(l, "bekanntgabe", () => l.tag("bekanntgabe")),
  eroeffnetUndVerhaeltnisKlar: l.antwort("eroeffnetUndVerhaeltnisKlar"),
});

const leseBetrieb = (l: HoldingLeser): Betriebsangaben => ({
  art: l.auswahl("art", BETRIEBSARTEN),
  fortgefuehrtSeit: oderNull(l, "fortgefuehrtSeit", () => l.tag("fortgefuehrtSeit")),
  geschlossenAm: oderNull(l, "geschlossenAm", () => l.tag("geschlossenAm")),
});

function leseNacherklaerung(l: HoldingLeser, todesjahr: number): Nacherklaerungsangaben {
  if (l.antwort("selbstBeteiligt")) {
    l.melde("Du wusstest schon früher davon, hast mitgemacht oder es betrifft auch deine eigene Steuererklärung. Dann kann es um eine Straftat gehen, und jedes Schreiben an das Finanzamt zählt. Schreib noch nichts und sprich sofort mit einer Steuerberatung oder Anwaltskanzlei, die sich mit Steuerstrafrecht auskennt.");
  }
  if (l.antwort("verfahrenOderPruefung")) {
    l.melde("Das Finanzamt prüft oder ermittelt schon. Sprich vor jeder Antwort mit einer Steuerberatung oder Anwaltskanzlei.");
  }
  const jahre = l.liste("jahre", (j) => {
    const jahr = j.ganzeZahl("jahr", FRUEHESTES_JAHR, todesjahr - 1);
    const abgegebenIn = oderNull(j, "abgegebenIn", () => j.ganzeZahl("abgegebenIn", FRUEHESTES_JAHR, todesjahr));
    if (abgegebenIn !== null && abgegebenIn < jahr) j.melde(`Die Erklärung für ${jahr} kann nicht schon ${abgegebenIn} abgegeben worden sein.`);
    return { jahr, abgegebenIn };
  }).sort((a, b) => a.jahr - b.jahr);
  if (jahre.length === 0) l.melde("„jahre“ ist leer. Für welche Jahre fehlen Einnahmen? Ist das noch unklar, kläre es zuerst mit einer Steuerberatung.");
  if (new Set(jahre.map((j) => j.jahr)).size < jahre.length) l.melde("In „jahre“ steht ein Jahr doppelt.");
  return { ausserhalbEuEfta: l.antwort("ausserhalbEuEfta"), jahre };
}

export function leseErbfall(inhalt: string, heute: Tag): Erbfalldatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== ERBFALL_FORMAT) throw new SteuernFehler(`„format“ muss "${ERBFALL_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const todestag = l.tag("todestag");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  if (todestag > heute) throw new SteuernFehler(`Der Todestag ${tagAlsText(todestag)} liegt in der Zukunft.`);
  const todesjahr = jahrVon(todestag);
  ladeWissen("erbfall", todesjahr);

  const n = l.abschnitt("nachlass");
  const datei: Erbfalldatei = {
    todestag,
    verstorben: l.text("verstorben"),
    erbe: l.text("erbe"),
    bekanntSeit: l.tag("bekanntSeit"),
    annahme: l.auswahl("annahme", ANNAHMEN),
    letzterWohnsitzNurAusland: l.antwort("letzterWohnsitzNurAusland"),
    aufenthaltBeiFristbeginn: oderNull(l, "aufenthaltBeiFristbeginn", () => l.auswahl("aufenthaltBeiFristbeginn", AUFENTHALTE)),
    testament: unterabschnitt(l, "testament", leseTestament),
    erben: l.ganzeZahl("erben", 1, 1000),
    aufteilung: unterabschnitt(l, "aufteilung", (a) => ({ am: a.tag("am"), rueckwirkend: a.antwort("rueckwirkend") })),
    verheiratet: l.antwort("verheiratet"),
    steuerberatung: l.antwort("steuerberatung"),
    umsatzsteuer: l.auswahl("umsatzsteuer", UMSATZSTEUER),
    offeneJahre: l.liste("offeneJahre", (j) => j.ganzeZahl("jahr", FRUEHESTES_JAHR, todesjahr - 1)).sort((a, b) => a - b),
    nachlass: {
      immobilie: n.antwort("immobilie"),
      vermietung: n.antwort("vermietung"),
      depot: n.antwort("depot"),
      firmenanteile: n.antwort("firmenanteile"),
      ausland: n.antwort("ausland"),
      betrieb: unterabschnitt(n, "betrieb", leseBetrieb),
    },
    unversteuert: unterabschnitt(l, "unversteuert", (u) => leseNacherklaerung(u, todesjahr)),
  };
  n.unbekannteFelder();

  /** Jeder dieser Tage liegt zwischen dem Todestag und heute. */
  const pruefeTag = (feld: string, t: Tag | null | undefined): void => {
    if (!t) return;
    if (t < todestag) l.melde(`„${feld}“ (${tagAlsText(t)}) liegt vor dem Todestag.`);
    if (t > heute) l.melde(`„${feld}“ (${tagAlsText(t)}) liegt in der Zukunft.`);
  };
  const betrieb = datei.nachlass.betrieb;
  if (fehler.length === 0) {
    pruefeTag("bekanntSeit", datei.bekanntSeit);
    pruefeTag("bekanntgabe", datei.testament?.bekanntgabe);
    pruefeTag("aufteilung.am", datei.aufteilung?.am);
    pruefeTag("fortgefuehrtSeit", betrieb?.fortgefuehrtSeit);
    pruefeTag("geschlossenAm", betrieb?.geschlossenAm);
    if (betrieb?.fortgefuehrtSeit && betrieb.geschlossenAm && betrieb.geschlossenAm < betrieb.fortgefuehrtSeit) l.melde("„geschlossenAm“ liegt vor „fortgefuehrtSeit“.");
    const begonnen = datei.testament?.bekanntgabe !== null;
    if (begonnen && datei.aufenthaltBeiFristbeginn === null) l.melde("„aufenthaltBeiFristbeginn“ fehlt. Wo warst du an dem Tag, an dem die Frist begann? Bei einem Testament ist das meist der Tag der Bekanntgabe durch das Gericht.");
    if (!begonnen && datei.aufenthaltBeiFristbeginn !== null) l.melde("Das Gericht hat das Testament noch nicht bekannt gegeben, also hat die Frist noch nicht begonnen. Schreib bei „aufenthaltBeiFristbeginn“ null. Trag später ein, wo du am Tag der Bekanntgabe warst.");
    if (datei.aufteilung && datei.erben === 1) l.melde("Bei nur einem Erben gibt es keine Aufteilung. Schreib bei „aufteilung“ null.");
    if (datei.nachlass.vermietung && !datei.nachlass.immobilie) l.melde("„vermietung“ ist true, „immobilie“ aber false. Gehört die vermietete Immobilie zum Nachlass, setz beides auf true. Untervermietung wird nicht unterstützt.");
    if (new Set(datei.offeneJahre).size < datei.offeneJahre.length) l.melde("In „offeneJahre“ steht ein Jahr doppelt.");
    if (datei.annahme === "ausgeschlagen") l.melde("Wer wirksam ausgeschlagen hat, gilt nicht als Erbe (§ 1953 Abs. 1 BGB). Die Liste gilt dann nicht. Hast du für die Ausschlagung etwas bekommen oder bekommst du einen Pflichtteil oder ein Vermächtnis, frag eine Steuerberatung. Das Erbe geht an andere, oft an deine Kinder. Für sie läuft eine eigene Frist.");
  }

  const a = l.abschnitt("ausschluss");
  for (const [frage, text] of Object.entries(ERBFALL_AUSSCHLUESSE) as [ErbfallAusschluss, string][]) if (a.antwort(frage)) fehler.push(`Nicht unterstützt: ${text}`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return datei;
}
