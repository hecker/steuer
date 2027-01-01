import { type Bescheidfrist, bekanntgabe, verschoben, werktag } from "../bescheid/bescheid.ts";
import type { Zugangsweg } from "../bescheid/format.ts";
import { type Tag, jahrVon, keinWerktag, plusMonate, plusTage, spaeterer, tag, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { type Anfrage, type Aufbewahrungsangabe, type Aussenpruefung, BERICHTIGUNG_STEUERN, type Berichtigung, UNTERLAGEN, type Unterlagenart } from "./format.ts";

export interface Aufbewahrung {
  was: string;
  art: Unterlagenart;
  bezeichnung: string;
  /** Letzter Tag der Aufbewahrungsfrist, ohne Festsetzungsfrist */
  aufbewahrenBis: Tag;
  /** Ende der Festsetzungsfrist für das letzte Steuerjahr, null ohne Steuerjahr */
  festsetzungBis: Tag | null;
  /** Ab diesem Tag darf die Unterlage weg. null: Es ist noch etwas offen, deshalb gibt es keinen Tag. */
  entbehrlichAb: Tag | null;
  darfWeg: boolean;
  rechenweg: string[];
}

export interface Fristende {
  ende: Tag;
  tageNoch: number;
  vorbei: boolean;
}

export interface Anfragefrist {
  bekanntgabe: Tag;
  /** null: Der Brief nennt keine Frist. */
  frist: Fristende | null;
  offeneFragen: string[];
  rechenweg: string[];
  hinweise: string[];
}

export interface Pruefungsfristen {
  bekanntgabe: Tag;
  einspruch: Fristende;
  beginn: Tag;
  vorlaufTage: number;
  ueblicheTage: number;
  /** Ab diesem Tag darf ein qualifiziertes Mitwirkungsverlangen kommen. */
  verlangenAb: Tag;
  mitwirkung: (Fristende & { bekanntgabe: Tag; erfuelltAm: Tag | null; verzoegerungTage: number; verzoegerungsgeldCent: Cent; hoechstensCent: Cent }) | null;
  rechenweg: string[];
  hinweise: string[];
}

export interface Berichtigungsergebnis {
  steuer: string;
  jahr: number;
  /** Muss der Fehler nach diesen Angaben angezeigt werden? */
  anzeigen: boolean;
  grund: string;
  festsetzungBis: Tag;
  abgelaufen: boolean;
  rechenweg: string[];
  hinweise: string[];
}

const fristende = (ende: Tag, heute: Tag): Fristende => ({ ende, tageNoch: tageZwischen(heute, ende), vorbei: heute > ende });
const mehrzahl = (n: number, eins: string, viele: string): string => `${n} ${n === 1 ? eins : viele}`;

/**
 * Regelfall nach §§ 169, 170 AO. `abgegebenIm` null heißt: noch keine Erklärung, dann zählt der späteste Beginn.
 * Auch dieses Ende verschiebt sich auf einen Werktag (Anwendungserlass zu § 108 AO).
 */
export function festsetzungsfrist(steuerjahr: number, abgegebenIm: number | null, pflicht: boolean, w: Wissen): { frist: Bescheidfrist; rechenweg: string } {
  const spaetestens = steuerjahr + w.wert("beginnSpaetestensJahre");
  const beginn = pflicht ? Math.min(abgegebenIm ?? spaetestens, spaetestens) : steuerjahr;
  const frist = werktag(tag(beginn + w.wert("festsetzungJahre"), 12, 31));
  const warum = !pflicht ? `ohne Pflicht zur Abgabe ab Ende ${beginn} (§ 170 Abs. 1 AO)`
    : abgegebenIm === null ? `noch keine Erklärung, deshalb ab Ende ${beginn}, dem spätesten Beginn (§ 170 Abs. 2 AO)`
      : abgegebenIm > spaetestens ? `abgegeben ${abgegebenIm}, spätester Beginn ist aber Ende ${beginn} (§ 170 Abs. 2 AO)`
        : `abgegeben ${abgegebenIm}, also ab Ende ${beginn} (§ 170 Abs. 2 AO)`;
  return { frist, rechenweg: `Frist des Finanzamts für ${steuerjahr}: ${warum}, plus ${w.wert("festsetzungJahre")} Jahre: ${tagAlsText(frist.rechnerisch)}.${verschoben(frist)}` };
}

export function pruefeAufbewahrung(a: Aufbewahrungsangabe, heute: Tag, w: Wissen): Aufbewahrung {
  const [wert, bezeichnung] = UNTERLAGEN[a.art];
  const jahre = w.wert(wert);
  const aufbewahrenBis = tag(a.jahr + jahre, 12, 31);
  const rechenweg = [`Ende ${a.jahr} plus ${jahre} Jahre: ${tagAlsText(aufbewahrenBis)} (${w.datei.quellen[w.datei.werte[wert]?.quelle ?? ""]?.titel}).`];
  const festsetzung = a.steuerjahr === null ? null : festsetzungsfrist(a.steuerjahr, a.abgegebenIm, true, w);
  if (festsetzung) rechenweg.push(festsetzung.rechenweg);
  const festsetzungBis = festsetzung?.frist.ende ?? null;
  const ende = festsetzungBis === null ? aufbewahrenBis : spaeterer(aufbewahrenBis, festsetzungBis);
  if (a.nochOffen) rechenweg.push("Es ist noch etwas offen. Solange das nicht erledigt ist, endet die Frist nicht (§ 147 Abs. 3 Satz 5, § 171 AO).");
  else if (festsetzungBis !== null && festsetzungBis > aufbewahrenBis) rechenweg.push("Es zählt der spätere Tag (§ 147 Abs. 3 Satz 5 AO).");
  const entbehrlichAb = a.nochOffen ? null : plusTage(ende, 1);
  return { was: a.was, art: a.art, bezeichnung, aufbewahrenBis, festsetzungBis, entbehrlichAb, darfWeg: entbehrlichAb !== null && heute >= entbehrlichAb, rechenweg };
}

function briefBekannt(vom: Tag, zugang: Zugangsweg): { tag: Tag; rechenweg: string } {
  const { frist, weg } = bekanntgabe({ zugangsweg: zugang, bescheiddatum: vom }, ladeWissen("bescheid", jahrVon(vom)), "Datum des Briefs");
  return { tag: frist.ende, rechenweg: `Bekannt gegeben: ${weg}${verschoben(frist)}` };
}

export function pruefeAnfrage(a: Anfrage, heute: Tag): Anfragefrist {
  const bekannt = briefBekannt(a.schreibenVom, a.zugang);
  const rechenweg = [bekannt.rechenweg];
  const hinweise: string[] = [];
  let frist: Fristende | null = null;
  if (typeof a.frist === "string") {
    frist = fristende(a.frist, heute);
    rechenweg.push(`Frist: ${tagAlsText(a.frist)}, der Tag aus dem Brief.`);
    const grund = keinWerktag(a.frist);
    if (grund) hinweise.push(`Der ${tagAlsText(a.frist)} ist kein Werktag (${grund}). Das Programm verschiebt einen genannten Tag nicht. Antworte vorher.`);
  } else if (a.frist !== null) {
    const ende = werktag(plusTage(bekannt.tag, 7 * a.frist.wochen));
    frist = fristende(ende.ende, heute);
    rechenweg.push(`Frist: ${mehrzahl(a.frist.wochen, "Woche", "Wochen")} ab Bekanntgabe: ${tagAlsText(ende.rechnerisch)} (§ 108 Abs. 1 und 2 AO).${verschoben(ende)}`);
    hinweise.push("Nennt der Brief einen anderen Beginn für die Wochen, gilt der Brief.");
  } else hinweise.push("Der Brief nennt keine Frist. Frag beim Finanzamt nach dem Tag und antworte bald.");
  if (frist?.vorbei) hinweise.push("Die Frist ist vorbei. Antworte so schnell wie möglich. Das Finanzamt kann eine eigene Frist auch rückwirkend verlängern, es muss aber nicht (§ 109 Abs. 1 AO).");
  const offeneFragen = a.fragen.filter((f) => f.antwort === null).map((f) => f.frage);
  hinweise.push("Antworte nur auf das, was gefragt ist, und nur, was du belegen kannst. Merkst du dabei, dass deine Erklärung falsch war, lies zuerst den Teil zur Berichtigung.");
  return { bekanntgabe: bekannt.tag, frist, offeneFragen, rechenweg, hinweise };
}

export function pruefeAussenpruefung(a: Aussenpruefung, heute: Tag, w: Wissen): Pruefungsfristen {
  const bekannt = briefBekannt(a.anordnungVom, a.zugang);
  const rechenweg = [bekannt.rechenweg];
  const hinweise: string[] = [];
  const einspruch = werktag(plusMonate(bekannt.tag, w.wert("einspruchMonate")));
  rechenweg.push(`Einspruch gegen die Prüfungsanordnung: ein Monat ab Bekanntgabe: ${tagAlsText(einspruch.rechnerisch)} (§ 355 Abs. 1 AO).${verschoben(einspruch)}`);
  if (!a.rechtsbehelfsbelehrung) hinweise.push("Im Brief fehlt die Belehrung über den Einspruch. Dann kann die Frist ein Jahr dauern (§ 356 Abs. 2 AO). Richte dich trotzdem nach dem Monat.");
  const vorlaufTage = tageZwischen(bekannt.tag, a.beginn);
  const ueblicheTage = w.wert(a.grossbetrieb ? "vorlaufTageGross" : "vorlaufTage");
  rechenweg.push(`Zeit bis zum Beginn: ${mehrzahl(vorlaufTage, "Tag", "Tage")} ab Bekanntgabe, üblich sind ${ueblicheTage} (§ 5 Abs. 4 BpO).`);
  if (vorlaufTage < ueblicheTage) hinweise.push("Die Zeit bis zum Beginn ist kürzer als üblich. Brauchst du mehr Zeit, sprich das Finanzamt sofort darauf an.");
  if (a.verschiebung) hinweise.push("Verschiebt das Finanzamt den Beginn auf deinen Antrag, darf es die geprüften Jahre auch länger ändern (§ 171 Abs. 4 AO).");

  const sechsMonate = plusMonate(bekannt.tag, w.wert("verlangenNachMonaten"));
  const verlangenAb = plusTage(sechsMonate, 1);
  rechenweg.push(`Qualifiziertes Mitwirkungsverlangen: erst nach ${w.wert("verlangenNachMonaten")} Monaten, also frühestens ab ${tagAlsText(verlangenAb)} (§ 200a Abs. 1 AO).`);

  const jeTag = w.wert("verzoegerungJeTag");
  const hoechstens = w.wert("verzoegerungHoechstensTage");
  let mitwirkung: Pruefungsfristen["mitwirkung"] = null;
  if (a.mitwirkungsverlangen) {
    const { vom, zugang, erfuelltAm } = a.mitwirkungsverlangen;
    const verlangt = briefBekannt(vom, zugang);
    const ende = werktag(plusMonate(verlangt.tag, w.wert("verlangenErfuellenMonate")));
    rechenweg.push(`Mitwirkungsverlangen: ${verlangt.rechenweg}`, `Zu erfüllen in einem Monat: ${tagAlsText(ende.rechnerisch)} (§ 200a Abs. 1 Satz 4 AO).${verschoben(ende)}`);
    // Gezählt werden volle Tage nach Fristende. Der Tag der Erfüllung zählt mit, der heutige ist noch nicht voll.
    const volle = Math.max(0, erfuelltAm === null ? tageZwischen(ende.ende, heute) - 1 : tageZwischen(ende.ende, erfuelltAm));
    const verzoegerungTage = Math.min(volle, hoechstens);
    mitwirkung = { ...fristende(ende.ende, heute), bekanntgabe: verlangt.tag, erfuelltAm, verzoegerungTage, verzoegerungsgeldCent: verzoegerungTage * jeTag, hoechstensCent: hoechstens * jeTag };
    if (volle > 0) rechenweg.push(`Verzögerung: ${mehrzahl(volle, "voller Tag", "volle Tage")}${volle > hoechstens ? `, davon zählen ${hoechstens}` : ""}, je ${alsText(jeTag)}: ${alsText(mitwirkung.verzoegerungsgeldCent)} (§ 200a Abs. 2 AO).`);
    if (volle > 0) hinweise.push("Das Geld setzt das Finanzamt erst mit einem Bescheid fest. Es entfällt, wenn die Verspätung entschuldbar ist und du das glaubhaft machst. Ein Fehler deiner Steuerberatung zählt als deiner (§ 200a Abs. 2 Satz 6 AO).");
    if (verlangt.tag <= sechsMonate) hinweise.push("Das Mitwirkungsverlangen kam früher als sechs Monate nach der Prüfungsanordnung. Lass das prüfen, bevor die Einspruchsfrist von einem Monat vorbei ist.");
    hinweise.push("Ist etwas davon unmöglich, sag das dem Finanzamt sofort schriftlich. In begründeten Einzelfällen kann es die Frist verlängern.");
  }
  if (mitwirkung !== null && mitwirkung.erfuelltAm === null) hinweise.push("Die Verzögerung endet spätestens mit dem Tag der Schlussbesprechung (§ 200a Abs. 2 Satz 5 AO). War sie schon, zählen weniger Tage als hier gerechnet.");
  hinweise.push("Findest du vor der Prüfung einen eigenen Fehler, hol dir fachliche Hilfe, bevor du ihn meldest. Nach der Prüfungsanordnung ist eine Selbstanzeige für die geprüften Steuern und Jahre meist gesperrt (§ 371 Abs. 2 AO).");
  hinweise.push("Nach der Prüfung: Sind die Feststellungen in einem Bescheid umgesetzt, der nicht mehr anfechtbar ist, prüf deine anderen Erklärungen. Führt derselbe Sachverhalt auch in einer Erklärung zu einer Änderung, die nicht geprüft wurde, musst du das unverzüglich anzeigen und berichtigen (§ 153 Abs. 4 AO).");
  return { bekanntgabe: bekannt.tag, einspruch: fristende(einspruch.ende, heute), beginn: a.beginn, vorlaufTage, ueblicheTage, verlangenAb, mitwirkung, rechenweg, hinweise };
}

export function pruefeBerichtigung(b: Berichtigung, heute: Tag, w: Wissen): Berichtigungsergebnis {
  const { frist, rechenweg } = festsetzungsfrist(b.jahr, jahrVon(b.abgegebenAm), b.abgabepflicht, w);
  const schritte = [rechenweg];
  let festsetzungBis = frist.ende;
  if (b.angezeigtAm !== null && b.angezeigtAm <= frist.ende) {
    const danach = werktag(plusMonate(b.angezeigtAm, 12 * w.wert("nachAnzeigeJahre")));
    schritte.push(`Nach der Anzeige vom ${tagAlsText(b.angezeigtAm)} endet die Frist frühestens ein Jahr später: ${tagAlsText(danach.rechnerisch)} (§ 171 Abs. 9 AO).${verschoben(danach)}`);
    festsetzungBis = spaeterer(festsetzungBis, danach.ende);
  }
  const abgelaufen = heute > festsetzungBis;
  const hinweise: string[] = [];
  const [anzeigen, grund] = ((): [boolean, string] => {
    if (b.fehlerVon === "finanzamt") return [false, "Den Fehler hat das Finanzamt gemacht, deine Angaben waren richtig und vollständig. Dann musst du ihn nicht anzeigen (AEAO zu § 153, Nr. 5)."];
    if (b.steuerWar === "zu-hoch") return [false, "Du hast zu viel Steuer erklärt. Dafür gibt es keine Pflicht zur Anzeige nach § 153 AO."];
    if (b.angezeigtAm !== null) return [false, `Du hast den Fehler am ${tagAlsText(b.angezeigtAm)} angezeigt. Achte darauf, dass auch die richtigen Zahlen beim Finanzamt sind.`];
    if (abgelaufen) return [false, "Die normale Frist des Finanzamts ist vorbei, und damit endet auch die Pflicht zur Anzeige. Sie kann aber länger laufen. Lass das prüfen, bevor du dich darauf verlässt."];
    return [true, `Du musst den Fehler unverzüglich anzeigen und richtigstellen, also ohne vermeidbares Warten (§ 153 Abs. 1 AO).${b.steuerWar === "unklar" ? " Das gilt schon, wenn die Steuer zu niedrig gewesen sein kann." : ""}`];
  })();
  if (b.fehlerVon === "erklaerung" && b.steuerWar === "zu-hoch" && !abgelaufen) hinweise.push("Ob der Bescheid noch zu deinen Gunsten geändert werden kann, prüft das Programm nicht. Ist die Einspruchsfrist noch offen, ist das der einfachste Weg. Sie rechnet der Befehl „bescheid“.");
  if (anzeigen) {
    hinweise.push(
      `Seit du den Fehler kennst, sind ${mehrzahl(tageZwischen(b.erkanntAm, heute), "Tag", "Tage")} vergangen. Einen festen letzten Tag nennt das Gesetz nicht.`,
      "Fehlen noch Zahlen, zeig den Fehler zuerst an und nenn den Grund. Die genauen Zahlen dürfen dann nachkommen (AEAO zu § 153, Nr. 5).",
      "Wer den Fehler kennt und nicht meldet, kann damit Steuern hinterziehen (§ 370 Abs. 1 Nr. 2 AO).",
      "Nach einer Anzeige hat das Finanzamt mindestens ein Jahr ab Eingang Zeit, den Bescheid zu ändern (§ 171 Abs. 9 AO).",
      "Prüf, ob derselbe Fehler auch in anderen Jahren und Steuern steckt, z. B. in Umsatzsteuer, Gewerbesteuer und Einkommensteuer. Jede braucht eine eigene Richtigstellung.",
    );
    if (b.steuer === "einkommensteuer") hinweise.push("Bei einer gemeinsamen Erklärung zeigt der Ehepartner an, zu dessen Einkünften der Fehler gehört.");
  }
  return { steuer: BERICHTIGUNG_STEUERN[b.steuer], jahr: b.jahr, anzeigen, grund, festsetzungBis, abgelaufen, rechenweg: schritte, hinweise };
}
