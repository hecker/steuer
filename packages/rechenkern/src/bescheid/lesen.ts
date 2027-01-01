import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { BESCHEID_FORMAT, BESCHEID_STEUERN, type BescheidSteuerangabe, type Bescheidangaben, type Bescheidsteuer, type Zugangsweg } from "./format.ts";

const WEGE = ["post-inland", "post-ausland", "elektronisch", "zustellung", "unklar"] as const;
/** So weit dürfen Bescheiddatum und Versand auseinanderliegen, ohne dass ein Tippfehler naheliegt. */
const TAGE_ABSTAND = 31;

const UNKLAR = "Ohne den Weg gibt es keinen sicheren Tag. Kam der Bescheid mit der Post oder liegt er im Postfach von „Mein ELSTER“? Bei der Post zählt der Tag, an dem das Finanzamt den Brief aufgegeben hat, im Postfach der Tag der Bereitstellung. Im Zweifel beim Finanzamt nachfragen.";
const ZUSTELLUNG = "Bei einer förmlichen Zustellung, z. B. im gelben Umschlag, zählt der Tag der Zustellung nach eigenen Regeln (§ 122 Abs. 5 AO). Das wird nicht unterstützt. Der Tag steht auf dem Umschlag, die Frist in der Rechtsbehelfsbelehrung. Im Zweifel sofort beim Finanzamt nachfragen.";

export function leseZugangsweg(l: HoldingLeser, bescheiddatum: Tag): Zugangsweg | null {
  const weg = l.auswahl("weg", WEGE);
  if (weg === "unklar" || weg === "zustellung") {
    l.melde(weg === "unklar" ? UNKLAR : ZUSTELLUNG);
    return null;
  }
  const nahe = (feld: string, t: Tag): Tag => {
    if (t && bescheiddatum && Math.abs(tageZwischen(bescheiddatum, t)) > TAGE_ABSTAND) l.melde(`„${feld}“ (${tagAlsText(t)}) liegt mehr als ${TAGE_ABSTAND} Tage vom Datum des Bescheids (${tagAlsText(bescheiddatum)}) entfernt. Bitte beide Tage prüfen.`);
    return t;
  };
  if (weg !== "elektronisch") {
    if (!l.hat("aufgabeZurPost")) l.melde("„aufgabeZurPost“ fehlt: der Tag auf dem Poststempel. Ist er nicht bekannt, null eintragen, dann zählt das Datum des Bescheids.");
    return { weg, aufgabeZurPost: l.roh("aufgabeZurPost") === null ? null : nahe("aufgabeZurPost", l.tag("aufgabeZurPost")) };
  }
  // Seit 2026 zählt die Bereitstellung statt der Benachrichtigung (Art. 97 § 28 Abs. 2 EGAO).
  const alt = ladeWissen("bescheid", jahrVon(bescheiddatum)).datei.werte["tageNachBenachrichtigung"] !== undefined;
  const feld = alt ? "benachrichtigt" : "bereitgestellt";
  if (!l.hat(feld)) {
    l.melde(alt
      ? "„benachrichtigt“ fehlt: der Tag, an dem die E-Mail über den neuen Bescheid abgeschickt wurde. Für Bescheide aus 2025 beginnt die Frist damit."
      : "„bereitgestellt“ fehlt: der Tag, an dem der Bescheid im Postfach von „Mein ELSTER“ bereitstand. Für Bescheide ab 2026 beginnt die Frist damit, nicht mit der E-Mail.");
    return null;
  }
  const t = nahe(feld, l.tag(feld));
  if (t && alt !== (ladeWissen("bescheid", jahrVon(t)).datei.werte["tageNachBenachrichtigung"] !== undefined)) {
    l.melde("Bescheid und Bereitstellung liegen in 2025 und 2026. Dazwischen hat sich die Regel geändert, und es ist nicht eindeutig, welche gilt. Bitte beim Finanzamt nach dem Tag der Bekanntgabe fragen.");
  }
  return alt ? { weg, benachrichtigt: t } : { weg, bereitgestellt: t };
}

function leseSteuer(l: HoldingLeser): BescheidSteuerangabe {
  const steuer = l.auswahl("steuer", Object.keys(BESCHEID_STEUERN) as Bescheidsteuer[]);
  const messbetrag = steuer === "gewerbesteuermessbetrag";
  // Nur bei der Umsatzsteuer kann die Steuer selbst ein Überschuss sein.
  const betrag = (feld: string): number => (steuer === "umsatzsteuer" ? l.betrag(feld) : l.positiv(feld));
  const a = {
    steuer, erklaert: betrag("erklaert"), festgesetzt: betrag("festgesetzt"),
    bezahlt: messbetrag ? null : betrag("bezahlt"),
    restLautBescheid: !messbetrag && l.hat("restLautBescheid") ? l.betrag("restLautBescheid") : null,
  };
  if (messbetrag && (l.hat("bezahlt") || l.hat("restLautBescheid"))) l.melde("Der Messbetrag wird nicht bezahlt. Zahlen musst du erst nach dem Gewerbesteuerbescheid der Gemeinde. „bezahlt“ und „restLautBescheid“ weglassen.");
  return a;
}

/** Liest und prüft die Bescheiddatei. Bei jedem Fehler wird abgebrochen. */
export function leseBescheid(json: string): Bescheidangaben {
  const daten = leseJson(json);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Bescheiddatei muss ein JSON-Objekt enthalten.");
  if (daten["format"] !== BESCHEID_FORMAT) throw new SteuernFehler(`Bescheiddatei: Unbekanntes Format „${String(daten["format"])}“. Erwartet wird "format": "${BESCHEID_FORMAT}".`);
  const fehler: string[] = [];
  const kopf = new HoldingLeser(daten, "Bescheiddatei", fehler);
  kopf.roh("format");
  const bescheiddatum = kopf.tag("bescheiddatum");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  ladeWissen("bescheid", jahrVon(bescheiddatum)); // Ein Jahr ohne Regeln bricht hier ab.

  const name = kopf.text("name");
  const jahr = kopf.ganzeZahl("jahr", 2000, jahrVon(bescheiddatum));
  const l = kopf.abschnitt("bekanntgabe");
  const zugangsweg = leseZugangsweg(l, bescheiddatum);
  let angekommen: Tag | null = null;
  if (zugangsweg && zugangsweg.weg !== "elektronisch" && l.hat("angekommen") && l.roh("angekommen") !== null) {
    angekommen = l.tag("angekommen");
    if (angekommen && angekommen < (zugangsweg.aufgabeZurPost ?? bescheiddatum)) l.melde("„angekommen“ liegt vor dem Versand. Bitte prüfen.");
  }
  if (zugangsweg) l.unbekannteFelder();
  const rechtsbehelfsbelehrung = kopf.antwort("rechtsbehelfsbelehrung");
  const steuern = kopf.liste("steuern", leseSteuer);
  const positionen = kopf.liste("positionen", (p) => ({ text: p.text("text"), erklaert: p.betrag("erklaert"), festgesetzt: p.betrag("festgesetzt") }));
  if (steuern.length === 0) kopf.melde("„steuern“ ist leer. Mindestens eine festgesetzte Steuer wird gebraucht.");
  const doppelt = steuern.map((s) => s.steuer).filter((s, i, alle) => alle.indexOf(s) !== i);
  for (const s of new Set(doppelt)) kopf.melde(`„${s}“ steht doppelt in „steuern“.`);
  kopf.unbekannteFelder();
  if (fehler.length > 0 || !zugangsweg) throw new SteuernFehler(fehler);
  return { name, jahr, bescheiddatum, zugangsweg, angekommen, rechtsbehelfsbelehrung, steuern, positionen };
}
