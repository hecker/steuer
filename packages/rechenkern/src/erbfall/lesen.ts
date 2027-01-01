import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  AUFENTHALTE, BERUFUNGEN, BETRIEBE, EHEPARTNER, ENTSCHEIDUNGEN, ERBFALL_AUSSCHLUESSE, ERBFALL_FORMAT, ERBFALL_TROTZDEM, type ErbfallAusschluss, type Erbfalldatei,
  GMBH_ANTEILE, IMMOBILIEN, type Nachlass, type OffeneErklaerung, PFLICHTEN, UNVERSTEUERT, WOHNSITZE,
} from "./format.ts";

/** So weit zurück fragt das Programm nach fehlenden Steuererklärungen. */
const JAHRE_ZURUECK = 10;

function tagOderNull(l: HoldingLeser, feld: string, leer: string): Tag | null {
  if (!l.hat(feld)) l.melde(`„${feld}“ fehlt. ${leer}`);
  return !l.hat(feld) || l.roh(feld) === null ? null : l.tag(feld);
}

function nurMit(l: HoldingLeser, feld: string, erlaubt: boolean, wann: string): boolean {
  if (erlaubt) return l.antwort(feld);
  if (l.hat(feld)) l.melde(`„${feld}“ gibt es nur ${wann}.`);
  return false;
}

function leseNachlass(l: HoldingLeser): Nachlass {
  const betrieb = l.auswahl("betrieb", BETRIEBE);
  const n: Nachlass = {
    immobilie: l.auswahl("immobilie", IMMOBILIEN), betrieb,
    handelsgeschaeft: nurMit(l, "handelsgeschaeft", betrieb === "gewerbe", "bei einem Gewerbe"),
    kleinunternehmer: nurMit(l, "kleinunternehmer", betrieb !== "keiner", "mit einem Betrieb"),
    depot: l.antwort("depot"), gmbhAnteile: l.auswahl("gmbhAnteile", GMBH_ANTEILE), auslandsvermoegen: l.antwort("auslandsvermoegen"),
    schuldenHoeher: l.antwort("schuldenHoeher"), unversteuert: l.auswahl("unversteuert", UNVERSTEUERT),
  };
  l.unbekannteFelder();
  return n;
}

function leseErklaerungen(l: HoldingLeser, todesjahr: number): OffeneErklaerung[] {
  const erklaerungen = l.liste("steuererklaerungen", (x): OffeneErklaerung => {
    const jahr = x.ganzeZahl("jahr", todesjahr - JAHRE_ZURUECK, todesjahr);
    const stand = x.auswahl("stand", ["offen", "abgegeben"]);
    if (stand === "abgegeben" && x.hat("pflicht")) x.melde("„pflicht“ gibt es nur bei „offen“.");
    return { jahr, stand, pflicht: stand === "offen" ? x.auswahl("pflicht", PFLICHTEN) : null };
  });
  const jahre = erklaerungen.map((e) => e.jahr);
  if (new Set(jahre).size !== jahre.length) l.melde("In „steuererklaerungen“ steht ein Jahr doppelt.");
  // Das Vorjahr fehlt nach einem Todesfall besonders oft.
  for (const jahr of [todesjahr - 1, todesjahr]) if (!jahre.includes(jahr)) l.melde(`In „steuererklaerungen“ fehlt ${jahr}. Nötig sind das Todesjahr und das Jahr davor, auch wenn sie schon abgegeben sind.`);
  return erklaerungen.sort((a, b) => a.jahr - b.jahr);
}

function leseErledigt(l: HoldingLeser): string[] {
  const wert = l.hat("erledigt") ? l.roh("erledigt") : [];
  if (Array.isArray(wert) && wert.every((t) => typeof t === "string")) return [...new Set(wert as string[])];
  l.melde("„erledigt“ muss eine Liste mit Kennungen sein, z. B. [\"erbschaft-anzeigen\"].");
  return [];
}

export function leseErbfall(inhalt: string, heute: Tag): Erbfalldatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Erbfalldatei muss ein JSON-Objekt enthalten.");
  if (daten["format"] !== ERBFALL_FORMAT) throw new SteuernFehler(`Erbfalldatei: „format“ muss "${ERBFALL_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Erbfalldatei", fehler);
  l.roh("format");

  // Zuerst: Gelten die Fristen überhaupt? Sonst sind alle anderen Meldungen unwichtig.
  const a = l.abschnitt("ausschluss");
  const gruende = (Object.entries(ERBFALL_AUSSCHLUESSE) as [ErbfallAusschluss, readonly [string, string]][]).flatMap(([frage, [text, grund]]) => (a.antwort(frage) ? [`${text} ${grund}`] : []));
  a.unbekannteFelder();
  if (gruende.length > 0) throw new SteuernFehler([...gruende, ERBFALL_TROTZDEM]);

  const todestag = l.tag("todestag");
  const kenntnis = l.tag("kenntnis");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  ladeWissen("erbfall", jahrVon(todestag)); // Ein Jahr ohne Regeln bricht hier ab.

  const berufung = l.auswahl("berufung", BERUFUNGEN);
  const testament = berufung === "testament";
  if (!testament && l.hat("bekanntgabe")) l.melde("„bekanntgabe“ gibt es nur bei „testament“.");
  const entscheidung = l.auswahl("entscheidung", ENTSCHEIDUNGEN);
  const ausgeschlagen = entscheidung === "ausgeschlagen";
  if (!ausgeschlagen && l.hat("ausgeschlagenAm")) l.melde("„ausgeschlagenAm“ gibt es nur bei „ausgeschlagen“.");
  const miterben = l.antwort("miterben");
  if (!miterben && l.hat("geteiltAm")) l.melde("„geteiltAm“ gibt es nur mit Miterben.");

  const d: Erbfalldatei = {
    verstorben: l.text("verstorben"), erbe: l.text("erbe"), todestag, kenntnis, berufung,
    bekanntgabe: testament ? tagOderNull(l, "bekanntgabe", "Hat das deutsche Nachlassgericht das Testament noch nicht bekannt gegeben, null eintragen.") : null,
    testamentZuHause: l.antwort("testamentZuHause"),
    letzterWohnsitz: l.auswahl("letzterWohnsitz", WOHNSITZE), erbeBeiFristbeginn: l.auswahl("erbeBeiFristbeginn", AUFENTHALTE),
    entscheidung, ausgeschlagenAm: ausgeschlagen ? l.tag("ausgeschlagenAm") : null,
    ehepartner: l.auswahl("ehepartner", EHEPARTNER),
    miterben, geteiltAm: miterben ? tagOderNull(l, "geteiltAm", "Ist das Erbe noch nicht verteilt, null eintragen.") : null,
    nachlass: null, erklaerungen: [], erledigt: leseErledigt(l),
  };
  if (ausgeschlagen) for (const feld of ["nachlass", "steuererklaerungen"]) l.hat(feld); // Wird nach dem Ausschlagen nicht gebraucht, darf aber stehen bleiben.
  else {
    d.nachlass = leseNachlass(l.abschnitt("nachlass"));
    d.erklaerungen = leseErklaerungen(l, jahrVon(todestag));
  }
  l.unbekannteFelder();

  for (const [feld, t] of [["todestag", d.todestag], ["kenntnis", d.kenntnis], ["bekanntgabe", d.bekanntgabe], ["ausgeschlagenAm", d.ausgeschlagenAm], ["geteiltAm", d.geteiltAm]] as const) {
    if (t === null || fehler.length > 0) continue;
    if (t > heute) l.melde(`„${feld}“ (${tagAlsText(t)}) liegt in der Zukunft.`);
    if (t < todestag) l.melde(`„${feld}“ (${tagAlsText(t)}) liegt vor dem Todestag.`);
  }
  if (testament && d.bekanntgabe !== null && d.testamentZuHause) l.melde("„testamentZuHause“ und „bekanntgabe“ passen nicht zusammen. Gibt es noch ein zweites Testament, ist unklar, wer erbt: dann „erbeUnklar“ auf true.");
  if (d.geteiltAm !== null && entscheidung === "offen") l.melde("Das Erbe ist schon verteilt, die Entscheidung aber „offen“. Wer das Erbe verteilt, hat es meist angenommen. Bitte klären.");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return d;
}
