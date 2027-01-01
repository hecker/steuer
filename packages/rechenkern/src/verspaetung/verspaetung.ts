import { type Bescheidfrist, bekanntgabe, regionaleFeiertage, verschoben, werktag } from "../bescheid/bescheid.ts";
import { type Tag, jahrVon, monatsende, plusMonate, plusTage, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, volleEuro } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import {
  ERKLAERUNGEN, type SpaeteZahlung, VERSPAETUNG_NICHT_UNTERSTUETZT, type VerspaeteteErklaerung, type VerspaeteteOffenlegung, ZAHLUNGSSTEUERN,
} from "./format.ts";
import { leseVerspaetung } from "./lesen.ts";
import { angefangeneMonate, gesetzlicheFrist, jahreswert, monatsabschluss, nurWegenWochenende, volleMonate } from "./monate.ts";
import { type Vorlage, erstelleVorlagen } from "./vorlagen.ts";

/** Sätze stehen im Wissen in Hundertstel Prozent. */
const HUNDERTSTEL = 10_000;
/** Bis zu diesem Jahr ist der Zinssatz geprüft. */
const ZINSSATZ_GEPRUEFT_BIS = 2027;

export interface Verspaetungszuschlag {
  /** "muss": nach dem Gesetz festzusetzen. "kann": das Finanzamt entscheidet. "offen": hängt von etwas ab, das noch fehlt. "keiner": rechtzeitig */
  ergebnis: "muss" | "kann" | "offen" | "keiner";
  grund: string;
  monate: number;
  /** Kleinster und größter möglicher Betrag. bis null: erst mit der festgesetzten Steuer zu rechnen */
  vonCent: Cent;
  bisCent: Cent | null;
  /** Mindestbetrag, wenn er festgesetzt wird */
  mindestensCent: Cent;
  /** Es wird noch mehr, solange die Erklärung fehlt. */
  laeuftWeiter: boolean;
}

export interface Zinsen {
  beginn: Tag;
  ende: Tag;
  /** Betrag, der verzinst wird, abgerundet */
  verzinstCent: Cent;
  monateBis2026: number;
  monateAb2027: number;
  betragCent: Cent;
  /** Wegen einer freiwilligen Zahlung kann es weniger sein. */
  hoechstens: boolean;
  laeuftWeiter: boolean;
}

export interface Erklaerungsfolge {
  bezeichnung: string;
  jahr: number;
  /** null: Die Abgabe war nicht Pflicht. */
  abgabe: Bescheidfrist | null;
  zuschlag: Verspaetungszuschlag;
  /** null: keine Zinsen nach dem Gesetz oder nicht zu rechnen, siehe zinsenGrund */
  zinsen: Zinsen | null;
  zinsenGrund: string | null;
  bekanntgabe: Bescheidfrist | null;
  einspruch: (Bescheidfrist & { vorbei: boolean }) | null;
  /** Nachzahlung fällig, null: nicht bekannt oder nichts zu zahlen */
  faelligAm: Tag | null;
  rechenweg: string[];
  hinweise: string[];
}

export interface Saeumnis {
  bezeichnung: string;
  faellig: Bescheidfrist;
  /** Erster Tag der Säumnis */
  beginn: Tag;
  schonfristBis: Tag;
  grundbetragCent: Cent;
  monate: number;
  betragCent: Cent;
  offen: boolean;
  /** Ab diesem Tag kommt ein weiterer Monat dazu. null: bezahlt */
  naechsterMonatAb: Tag | null;
  jeMonatCent: Cent;
  rechenweg: string[];
  hinweise: string[];
}

export interface Ordnungsgeldstand {
  frist: Tag;
  stand: "rechtzeitig" | "noch-zeit" | "ohne-androhung" | "nachfrist-laeuft" | "nachfrist-eingehalten" | "nachfrist-versaeumt";
  nachfrist: Bescheidfrist | null;
  /** Spanne des Ordnungsgelds aus diesem Verfahren */
  vonCent: Cent;
  bisCent: Cent;
  kostenCent: Cent;
  beschwerde: (Bescheidfrist & { vorbei: boolean }) | null;
  erklaerung: string[];
}

/** Was zu tun ist. bis null: sofort, ohne festen letzten Tag */
export interface Schritt {
  bis: Tag | null;
  text: string;
}

export interface Verspaetung {
  art: "verspaetung";
  name: string;
  stand: Tag;
  schritte: Schritt[];
  erklaerungen: Erklaerungsfolge[];
  zahlungen: Saeumnis[];
  offenlegung: Ordnungsgeldstand | null;
  vorlagen: Vorlage[];
  hinweise: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

/** Hundertstel Prozent als Text: 25 wird „0,25 %“, 30 wird „0,3 %“ */
export const prozentText = (satz: number): string => `${String(satz / 100).replace(".", ",")} %`;

const volle = (n: number): string => (n === 1 ? "1 voller Monat" : `${n} volle Monate`);
const WOCHENENDE = "Der letzte volle Monat endete an einem Wochenende oder Feiertag. Ob sich auch dieses Ende auf den nächsten Werktag verschiebt, ist offen. Dann wäre es ein Monat weniger.";

function abgabefrist(e: VerspaeteteErklaerung, w: Wissen): Bescheidfrist {
  return e.fristBis !== null ? werktag(e.fristBis) : gesetzlicheFrist(w, e.jahr, e.fristart === "steuerberatung");
}

/** Steuer nach Abzug von Vorauszahlungen und einbehaltener Steuer. null: noch nicht bekannt */
const unterschied = (e: VerspaeteteErklaerung): Cent | null => (e.festgesetzt === null ? null : e.festgesetzt - e.vorauszahlungen - e.abzugsbetraege);

/** § 152 AO. Gezählt wird bis zum Eingang, ohne Erklärung bis der erste Bescheid wirksam wird (Abs. 9). */
function verspaetungszuschlag(e: VerspaeteteErklaerung, frist: Tag | null, bekannt: Tag | null, heute: Tag, w: Wissen, rechenweg: string[], hinweise: string[]): Verspaetungszuschlag {
  const laeuftWeiter = e.eingegangenAm === null && bekannt === null;
  const bis = [e.eingegangenAm, bekannt].filter((t) => t !== null).sort()[0] ?? heute;
  if (frist === null) return { ergebnis: "keiner", grund: "Du musstest diese Erklärung nicht abgeben. Ohne Pflicht gibt es keinen Verspätungszuschlag (§ 152 Abs. 1 Satz 1 AO).", monate: 0, vonCent: 0, bisCent: 0, mindestensCent: 0, laeuftWeiter: false };
  const monate = angefangeneMonate(plusTage(frist, 1), bis);
  const nichts = { monate, vonCent: 0, bisCent: 0, mindestensCent: 0, laeuftWeiter };
  if (monate === 0) return { ...nichts, ergebnis: "keiner", grund: laeuftWeiter ? `Die Erklärung ist noch nicht zu spät. Zeit ist bis ${tagAlsText(frist)}.` : "Die Frist ist eingehalten." };

  const messbetrag = e.steuer === "gewerbesteuermessbetrag";
  const rest = unterschied(e);
  const jeMonatMindest = w.wert(messbetrag ? "zuschlagMessbetrag" : "zuschlagMindest");
  const deckel = (cent: Cent): Cent => Math.min(volleEuro(cent), w.wert("zuschlagHoechst"));
  const mindestensCent = deckel(monate * jeMonatMindest);
  // Erst malnehmen, dann auf volle Euro abrunden: je Monat können Bruchteile von Cent entstehen.
  const jeMonat = messbetrag ? jeMonatMindest * HUNDERTSTEL : rest === null ? null : Math.max(rest * w.wert("zuschlagSatz"), jeMonatMindest * HUNDERTSTEL);
  const betragCent = jeMonat === null ? null : deckel(Math.floor((monate * jeMonat) / HUNDERTSTEL));

  rechenweg.push(`Verspätung: ${tagAlsText(plusTage(frist, 1))} bis ${tagAlsText(bis)}${laeuftWeiter ? " (heute)" : bis === e.eingegangenAm ? " (Eingang der Erklärung)" : " (erster Bescheid, § 152 Abs. 9 AO)"}, das ${monate === 1 ? "ist 1 angefangener Monat" : `sind ${monate} angefangene Monate`}.`);
  if (messbetrag) rechenweg.push(`Zuschlag: ${monate} × ${alsText(jeMonatMindest)} (§ 152 Abs. 6 AO).`);
  else if (rest !== null) rechenweg.push(`Zuschlag je Monat: ${prozentText(w.wert("zuschlagSatz"))} von ${alsText(Math.max(rest, 0))}, mindestens ${alsText(jeMonatMindest)}. Mal ${monate} ${monate === 1 ? "Monat" : "Monate"}, abgerundet auf volle Euro: ${alsText(betragCent ?? 0)} (§ 152 Abs. 5 und 10 AO).`);
  if (nurWegenWochenende(plusTage(frist, 1), bis)) hinweise.push(WOCHENENDE);

  const kann = (grund: string): Verspaetungszuschlag => ({ ergebnis: "kann", grund, monate, vonCent: 0, bisCent: betragCent, mindestensCent, laeuftWeiter });
  const offen = (grund: string): Verspaetungszuschlag => ({ ...kann(grund), ergebnis: "offen" });
  if (e.abgabepflicht === null) return offen("Es ist nicht geklärt, ob du diese Erklärung abgeben musstest. Ohne Pflicht gibt es keinen Zuschlag (§ 152 Abs. 1 Satz 1 AO). Der Betrag gilt nur, wenn die Abgabe Pflicht war.");
  if (e.fristart === "verlaengert") return kann("Das Finanzamt hatte die Frist verlängert. Dann muss es keinen Zuschlag festsetzen, darf es aber (§ 152 Abs. 3 Nr. 1 AO).");
  // Für die Gewerbesteuererklärung gelten diese beiden Ausnahmen nicht (§ 152 Abs. 6 Satz 1 AO).
  if (!messbetrag && e.festgesetzt !== null && e.festgesetzt <= 0) return kann("Die Steuer ist 0 € oder negativ. Dann muss das Finanzamt keinen Zuschlag festsetzen, darf es aber (§ 152 Abs. 3 Nr. 2 AO).");
  if (rest !== null && !messbetrag && rest <= 0) return kann("Vorauszahlungen und einbehaltene Steuer decken die Steuer. Dann muss das Finanzamt keinen Zuschlag festsetzen, darf es aber (§ 152 Abs. 3 Nr. 3 AO).");

  const monatePflicht = jahreswert(w, "zuschlagPflichtMonate", e.jahr);
  const pflicht = e.fristart === "angeordnet" ? { rechnerisch: frist, ende: frist } : werktag(monatsende(`${e.jahr}-12-01`, monatePflicht));
  if (bis <= pflicht.rechnerisch) return kann(`Ein Zuschlag ist erst Pflicht, wenn die Erklärung nach dem ${tagAlsText(pflicht.rechnerisch)} noch fehlt. Davor entscheidet das Finanzamt (§ 152 Abs. 1 und 2 AO).`);
  if (bis <= pflicht.ende) return offen(`Der letzte Tag vor der Pflicht, der ${tagAlsText(pflicht.rechnerisch)}, war kein Werktag. Viel spricht dafür, dass er sich auf den ${tagAlsText(pflicht.ende)} verschiebt (§ 108 Abs. 3 AO), ausdrücklich geregelt ist es nicht. Davon hängt ab, ob das Finanzamt den Zuschlag festsetzen muss oder nur darf.`);
  if (betragCent === null) return offen("Ob das Finanzamt den Zuschlag festsetzen muss, hängt davon ab, ob noch Steuer zu zahlen ist. Die Steuer steht noch nicht fest.");
  return {
    ergebnis: "muss", monate, vonCent: betragCent, bisCent: betragCent, mindestensCent, laeuftWeiter,
    grund: e.fristart === "angeordnet" ? "Das Finanzamt hatte die Erklärung zu einem festen Tag angefordert. Danach muss es den Zuschlag festsetzen (§ 152 Abs. 2 Nr. 3 AO)." : `Die Erklärung fehlte nach dem ${tagAlsText(pflicht.ende)} noch. Dann muss das Finanzamt den Zuschlag festsetzen (§ 152 Abs. 2 Nr. 1 AO).`,
  };
}

/** § 233a und § 238 AO. Der Zinslauf beginnt immer an einem Monatsersten, Jahresgrenze und Monatsgrenze fallen deshalb zusammen. */
function nachzahlungszinsen(e: VerspaeteteErklaerung, bekannt: Tag | null, heute: Tag, w: Wissen, rechenweg: string[], hinweise: string[]): { zinsen: Zinsen | null; grund: string | null } {
  const keine = (grund: string) => ({ zinsen: null, grund });
  if (e.steuer === "gewerbesteuermessbetrag") return keine("Zinsen zur Gewerbesteuer rechnet die Gemeinde. Das wird nicht unterstützt.");
  const beginn = plusTage(monatsende(`${e.jahr}-12-01`, jahreswert(w, "zinslaufMonate", e.jahr)), 1);
  // Eine Umsatzsteuer-Jahreserklärung mit Nachzahlung gilt ab Eingang als Festsetzung (§ 168 AO).
  const anmeldung = e.steuer === "umsatzsteuer" ? e.eingegangenAm : null;
  const wirksam = [anmeldung, bekannt].filter((t) => t !== null).sort()[0] ?? null;
  const ende = wirksam ?? heute;
  const rest = unterschied(e);
  if (rest === null) return keine(`Zinsen laufen ab ${tagAlsText(beginn)}, wenn noch Steuer zu zahlen ist. Die Steuer steht noch nicht fest.`);
  if (rest < 0) return keine("Es kommt Geld zurück. Zinsen darauf rechnet das Programm nicht.");
  const gerundet = Math.floor(rest / w.wert("zinsRundung")) * w.wert("zinsRundung");
  const monate = volleMonate(beginn, ende);
  const monateBis2026 = Math.min(monate, volleMonate(beginn, "2026-12-31"));
  const monateAb2027 = monate - monateBis2026;
  const genau = gerundet * (monateBis2026 * w.wert("zinsBis2026") + monateAb2027 * w.wert("zinsAb2027"));
  const voll = volleEuro(Math.floor(genau / HUNDERTSTEL));
  if (monate === 0) return keine(wirksam === null ? `Zinsen laufen erst ab ${tagAlsText(beginn)}, und nur für volle Monate.` : `Keine Zinsen: Sie laufen erst ab ${tagAlsText(beginn)}, und nur für volle Monate (§ 233a Abs. 2, § 238 Abs. 1 AO).`);
  rechenweg.push(`Zinsen: ${alsText(rest)}, abgerundet ${alsText(gerundet)}, vom ${tagAlsText(beginn)} bis ${tagAlsText(ende)}${wirksam === null ? " (heute)" : ""}. ${[
    ...(monateBis2026 > 0 ? [`${volle(monateBis2026)} zu ${prozentText(w.wert("zinsBis2026"))}`] : []), ...(monateAb2027 > 0 ? [`${volle(monateAb2027)} zu ${prozentText(w.wert("zinsAb2027"))}`] : []),
  ].join(" und ")}, abgerundet auf volle Euro: ${alsText(voll)} (§ 233a, § 238 Abs. 1a und § 239 Abs. 2 AO).`);
  if (jahrVon(ende) > ZINSSATZ_GEPRUEFT_BIS) hinweise.push(`Der Zinssatz ist nur bis ${ZINSSATZ_GEPRUEFT_BIS} geprüft. Bitte nachsehen, ob er noch gilt (§ 238 Abs. 1a AO).`);
  if (voll < w.wert("zinsMindest")) return keine(`Zinsen unter ${alsText(w.wert("zinsMindest"))} werden nicht festgesetzt (§ 239 Abs. 2 AO).${wirksam === null ? " Das ist der Stand heute, es kann noch mehr werden." : ""}`);
  if (e.vorabGezahlt) hinweise.push("Du hast vor dem Bescheid freiwillig gezahlt. Für diesen Teil entfallen die Zinsen ab der Zahlung (§ 233a Abs. 8 AO). Gerechnet ist nur der Höchstbetrag.");
  return { zinsen: { beginn, ende, verzinstCent: gerundet, monateBis2026, monateAb2027, betragCent: voll, hoechstens: e.vorabGezahlt, laeuftWeiter: wirksam === null }, grund: null };
}

function erklaerungsfolge(e: VerspaeteteErklaerung, heute: Tag, schritte: Schritt[]): Erklaerungsfolge {
  const w = ladeWissen("verspaetung", e.jahr);
  const bezeichnung = ERKLAERUNGEN[e.steuer];
  const name = `${bezeichnung} ${e.jahr}`;
  const abgabe = e.abgabepflicht === false ? null : abgabefrist(e, w);
  const rechenweg = abgabe ? [`Abgabe bis ${tagAlsText(abgabe.rechnerisch)}.${verschoben(abgabe)}`] : [];
  const hinweise: string[] = [];
  let bekannt: Bescheidfrist | null = null;
  let einspruch: Erklaerungsfolge["einspruch"] = null;
  let faelligAm: Tag | null = null;
  const rest = unterschied(e);

  if (e.bescheid) {
    const b = e.bescheid;
    const wb = ladeWissen("bescheid", jahrVon(b.bescheiddatum));
    const { frist, weg } = bekanntgabe(b, wb);
    bekannt = frist;
    const monat = werktag(plusMonate(frist.ende, wb.wert("einspruchMonate")));
    const ende = b.rechtsbehelfsbelehrung ? monat : werktag(plusMonate(frist.ende, 12 * wb.wert("ohneBelehrungJahre")));
    einspruch = { ...ende, vorbei: heute > ende.ende };
    rechenweg.push(`${weg}${verschoben(frist)} Ab dann gilt der Bescheid als bekannt gegeben.`, `Einspruch: ${b.rechtsbehelfsbelehrung ? "ein Monat (§ 355 Abs. 1 AO)" : "ein Jahr (§ 356 Abs. 2 AO)"} danach, bis ${tagAlsText(ende.rechnerisch)}.${verschoben(ende)}`);
    if (rest !== null && rest > 0) faelligAm = werktag(plusMonate(frist.ende, wb.wert(e.steuer === "umsatzsteuer" ? "zahlungMonateUmsatzsteuer" : "zahlungMonateEinkommensteuer"))).ende;
    if (!b.rechtsbehelfsbelehrung) hinweise.push(`Ohne Rechtsbehelfsbelehrung gilt ein Jahr. Sie steht meist am Ende des Bescheids. Ist sie doch da, endet die Frist schon am ${tagAlsText(monat.ende)}. Nur dieser Tag ist sicher.`);

    const eingelegt = b.einspruchAm !== null && b.einspruchAm <= ende.ende;
    if (b.einspruchAm !== null && !eingelegt) hinweise.push("Der Einspruch kam nach dem Ende der Frist an. Ohne Wiedereinsetzung ist er unzulässig.");
    if (!einspruch.vorbei && !eingelegt) schritte.push({ bis: heute <= monat.ende ? monat.ende : ende.ende, text: `${name}: ${b.geschaetzt ? "Stimmt die Schätzung nicht, muss der Einspruch bis dahin beim Finanzamt sein. Die fehlende Erklärung kann danach folgen." : "Letzter Tag für einen Einspruch, falls du einen einlegen willst."}` });
    if (b.geschaetzt) {
      hinweise.push(e.abgabepflicht === null ? "Eine Schätzung ersetzt keine Pflicht zur Abgabe. Ob du abgeben musst, ist noch zu klären. Musst du, gilt das weiter (§ 149 Abs. 1 Satz 4 AO)." : "Die Schätzung ersetzt die Erklärung nicht. Du musst sie weiter abgeben (§ 149 Abs. 1 Satz 4 AO).");
      hinweise.push(b.vorbehalt
        ? "Der Bescheid steht unter Vorbehalt der Nachprüfung. Solange der gilt, kannst du auch nach der Einspruchsfrist eine Änderung beantragen, mit der fertigen Erklärung (§ 164 Abs. 2 AO). Das Finanzamt kann den Vorbehalt aber jederzeit aufheben. Und nur ein Einspruch macht eine Aussetzung der Zahlung möglich."
        : "Im Bescheid steht kein Vorbehalt der Nachprüfung. Dann zählt die Einspruchsfrist besonders: Danach lässt sich die Schätzung nur noch in wenigen Fällen ändern.");
      hinweise.push("Ein Einspruch verschiebt die Zahlung nicht (§ 361 Abs. 1 AO).");
    }
    if (einspruch.vorbei && !eingelegt && !b.vorbehalt) hinweise.push("Die Einspruchsfrist ist nach dieser Rechnung vorbei. Warst du ohne eigenes Verschulden verhindert, kannst du Wiedereinsetzung beantragen: innerhalb eines Monats, nachdem das Hindernis weg ist, zusammen mit dem Einspruch (§ 110 AO). Frag sofort eine Steuerberatung oder das Finanzamt.");
  } else if (e.steuer === "umsatzsteuer" && e.eingegangenAm !== null && rest !== null && rest > 0) {
    faelligAm = werktag(plusMonate(e.eingegangenAm, w.wert("umsatzsteuerJahrFaellig"))).ende;
  }

  const zuschlag = verspaetungszuschlag(e, abgabe?.ende ?? null, bekannt?.ende ?? null, heute, w, rechenweg, hinweise);
  const { zinsen, grund } = nachzahlungszinsen(e, bekannt?.ende ?? null, heute, w, rechenweg, hinweise);
  if (e.fristart === "aufgefordert") hinweise.push("Die Frist aus der Aufforderung zählt nur, wenn du vorher davon ausgehen konntest, keine Erklärung abgeben zu müssen (§ 152 Abs. 5 Satz 3 AO). Sonst rechnet das Finanzamt ab der gesetzlichen Frist, und es wird mehr.");
  if (zuschlag.ergebnis !== "keiner" && e.bescheid?.geschaetzt) hinweise.push("Gerechnet ist mit der geschätzten Steuer. Ändert das Finanzamt den Bescheid, ändern sich auch Zuschlag und Zinsen (§ 152 Abs. 12, § 233a Abs. 5 AO).");
  if (zuschlag.ergebnis !== "keiner" && e.bescheid) hinweise.push("Ein Verspätungszuschlag ist eine eigene Entscheidung, auch wenn er mit auf dem Steuerbescheid steht (§ 152 Abs. 11 AO). Ein Einspruch nur gegen die Steuer greift ihn nicht an. Sinkt die Steuer, passt das Finanzamt ihn an (§ 152 Abs. 12 AO). Bist du aus einem anderen Grund gegen ihn, muss das im Einspruch stehen. Kam er mit eigenem Schreiben, hat er eine eigene Frist.");
  if (zuschlag.ergebnis === "kann") hinweise.push("Ist die Verspätung entschuldbar und machst du das glaubhaft, entfällt dieser Zuschlag (§ 152 Abs. 1 Satz 2 AO).");
  if (abgabe === null) {
    if (e.eingegangenAm === null) hinweise.push(`Du kannst die Erklärung freiwillig abgeben, z. B. für eine Erstattung.${e.steuer === "einkommensteuer" ? " Bis wann, nennt „est“." : ""}`);
  } else if (e.eingegangenAm === null && e.abgabepflicht === null) {
    schritte.push({ bis: heute <= abgabe.ende ? abgabe.ende : null, text: `${name}: klären, ob du eine Erklärung abgeben musst, z. B. beim Finanzamt. Wenn ja, abgeben.` });
  } else if (e.eingegangenAm === null) {
    schritte.push({ bis: heute <= abgabe.ende ? abgabe.ende : null, text: `${name}: Erklärung abgeben.${zuschlag.laeuftWeiter && zuschlag.monate > 0 ? ` Ab ${tagAlsText(plusTage(monatsabschluss(plusTage(abgabe.ende, 1), zuschlag.monate), 1))} zählt ein weiterer Monat für den Zuschlag.` : ""}` });
  }
  if (faelligAm !== null && faelligAm >= heute) schritte.push({ bis: faelligAm, text: `${name}: Nachzahlung muss beim Finanzamt sein, soweit noch offen. Steht im Bescheid ein anderer Tag, gilt der.` });
  hinweise.push(...regionaleFeiertage([...(abgabe ? [abgabe.ende] : []), ...(bekannt ? [bekannt.ende] : []), ...(einspruch ? [einspruch.ende] : []), ...(faelligAm ? [faelligAm] : [])]));
  return { bezeichnung, jahr: e.jahr, abgabe, zuschlag, zinsen, zinsenGrund: grund, bekanntgabe: bekannt, einspruch, faelligAm, rechenweg, hinweise };
}

/** § 240 AO */
function saeumnis(z: SpaeteZahlung, heute: Tag, w: Wissen, schritte: Schritt[]): Saeumnis {
  const bezeichnung = ZAHLUNGSSTEUERN[z.steuer];
  const faellig = werktag(z.faelligAm);
  // Bei verspäteter Anmeldung beginnt die Säumnis erst am Tag nach ihrem Eingang (Anwendungserlass zu § 240 AO, Nr. 1).
  const spaetAngemeldet = z.angemeldetAm !== null && z.angemeldetAm > faellig.ende;
  const letzter = spaetAngemeldet && z.angemeldetAm !== null ? z.angemeldetAm : faellig.ende;
  const beginn = plusTage(letzter, 1);
  const schonfrist = werktag(plusTage(letzter, w.wert("schonfristTage")));
  const grundbetragCent = Math.floor(z.betrag / w.wert("saeumnisRundung")) * w.wert("saeumnisRundung");
  const jeMonatCent = (grundbetragCent * w.wert("saeumnisSatz")) / HUNDERTSTEL;
  const offen = z.gezahltAm === null;
  const bis = z.gezahltAm ?? heute;
  const lastschrift = z.mandatRechtzeitig === true;
  const monate = lastschrift || bis <= schonfrist.ende ? 0 : angefangeneMonate(beginn, bis);
  const rechenweg = [
    `Fällig am ${tagAlsText(faellig.rechnerisch)}.${verschoben(faellig)}`,
    ...(spaetAngemeldet ? [`Angemeldet erst am ${tagAlsText(letzter)}. Die Säumnis beginnt am Tag danach.`] : []),
    ...(lastschrift ? ["Das Mandat lag rechtzeitig vor. Dann gilt die Steuer als am Fälligkeitstag gezahlt (§ 224 Abs. 2 Nr. 3 AO)."] : [...(z.weg === "lastschrift" ? ["Das Mandat kam erst nach der Fälligkeit. Dann zählt der Tag, an dem das Geld beim Amt war."] : []), `Schonfrist: bis ${tagAlsText(schonfrist.ende)} (§ 240 Abs. 3 AO).`]),
    ...(monate > 0 ? [`Säumnis vom ${tagAlsText(beginn)} bis ${tagAlsText(bis)}${offen ? " (heute)" : ""}: ${monate === 1 ? "1 angefangener Monat" : `${monate} angefangene Monate`}. ${prozentText(w.wert("saeumnisSatz"))} von ${alsText(grundbetragCent)} × ${monate} = ${alsText(monate * jeMonatCent)} (§ 240 Abs. 1 AO).`] : []),
  ];
  if (offen) {
    const nochZeit = heute <= faellig.ende;
    schritte.push({ bis: nochZeit ? faellig.ende : null, text: `${bezeichnung}: ${alsText(z.betrag)} ${nochZeit ? `müssen bis dahin ${z.steuer === "gewerbesteuer" ? "bei der Gemeinde" : "beim Finanzamt"} sein` : "zahlen"}.` });
  }
  return {
    bezeichnung, faellig, beginn, schonfristBis: schonfrist.ende, grundbetragCent, monate, betragCent: monate * jeMonatCent, offen, jeMonatCent,
    naechsterMonatAb: !offen ? null : monate === 0 ? plusTage(schonfrist.ende, 1) : plusTage(monatsabschluss(beginn, monate), 1),
    rechenweg,
    hinweise: [
      ...(monate > 0 && nurWegenWochenende(beginn, bis) ? [WOCHENENDE] : []),
      ...(lastschrift && bis > schonfrist.ende ? ["Abgebucht wurde erst deutlich nach der Fälligkeit. Lag das nur am Amt, schadet es dir nicht. Scheiterte vorher eine Abbuchung, z. B. weil Geld auf dem Konto fehlte, gilt das nicht (Anwendungserlass zu § 224 AO, Nr. 2). Dann „mandatRechtzeitig“: false eintragen und neu rechnen."] : []),
      ...(monate > 0 ? ["Säumniszuschläge entstehen von selbst, ohne Bescheid. Auf Antrag kann das Finanzamt sie erlassen, z. B. bei plötzlicher Krankheit oder einem offenbaren Versehen nach sonst pünktlicher Zahlung (Anwendungserlass zu § 240 AO, Nr. 5)."] : []),
      ...(spaetAngemeldet ? ["Für die verspätete Anmeldung kann zusätzlich ein Verspätungszuschlag kommen. Das Gesetz nennt dafür keinen Satz, der Betrag ist offen (§ 152 Abs. 8 AO)."] : []),
      ...regionaleFeiertage([faellig.ende, schonfrist.ende]),
    ],
  };
}

/** § 325 und § 335 HGB */
function ordnungsgeld(o: VerspaeteteOffenlegung, heute: Tag, w: Wissen, schritte: Schritt[]): Ordnungsgeldstand {
  const frist = plusMonate(o.stichtag, w.wert("offenlegungMonate"));
  const fehlt = o.offengelegtAm === null;
  const wochen = (t: Tag, n: number) => werktag(plusTage(t, 7 * n));
  const basis = { frist, nachfrist: null, vonCent: 0, bisCent: 0, kostenCent: 0, beschwerde: null };
  const wochenende = werktag(frist).verschobenWegen;
  const faq = `${wochenende === null ? "" : `Dieser Tag ist kein Werktag (${wochenende}). Ob sich die Frist dann verschiebt, ist nicht belegt. `}Eine längere Frist gibt es nicht, auch nicht mit Steuerberatung.`;
  if (!o.androhung) {
    if (!fehlt && (o.offengelegtAm ?? "") <= frist) return { ...basis, stand: "rechtzeitig", erklaerung: ["Rechtzeitig offengelegt."] };
    if (fehlt && heute <= frist) {
      schritte.push({ bis: frist, text: "Jahresabschluss offenlegen." });
      return { ...basis, stand: "noch-zeit", erklaerung: [`Noch Zeit bis ${tagAlsText(frist)}. ${faq}`] };
    }
    if (fehlt) schritte.push({ bis: null, text: "Jahresabschluss offenlegen, bevor das Bundesamt für Justiz ein Ordnungsgeld androht." });
    return { ...basis, stand: "ohne-androhung", erklaerung: [
      `Die Frist endete am ${tagAlsText(frist)}. ${faq}`,
      `Ein Ordnungsgeld kommt nicht sofort. Zuerst droht das Bundesamt für Justiz es an. Danach bleiben ${w.wert("nachfristWochen")} Wochen (§ 335 Abs. 3 HGB).`,
      ...(fehlt ? [] : ["Ob nach der verspäteten Offenlegung noch ein Verfahren kommt, sagt das Programm nicht."]),
    ] };
  }

  const { zugestelltAm, betrag } = o.androhung;
  const nachfrist = wochen(zugestelltAm, w.wert("nachfristWochen"));
  const kostenCent = w.wert("verfahrensgebuehr") + w.wert("zustellauslagen");
  const erklaerung = [
    `Androhung zugestellt am ${tagAlsText(zugestelltAm)}, plus ${w.wert("nachfristWochen")} Wochen: ${tagAlsText(nachfrist.rechnerisch)}.${nachfrist.verschobenWegen === null ? "" : ` Das ist kein Werktag (${nachfrist.verschobenWegen}), also gilt der ${tagAlsText(nachfrist.ende)} (§ 222 Abs. 2 ZPO).`}`,
    `Die Kosten der Androhung von ${alsText(kostenCent)} je Person fallen auch an, wenn du rechtzeitig nachholst.`,
  ];
  const beschwerdefrist = o.festsetzung ? wochen(o.festsetzung.zugestelltAm, w.wert("beschwerdeWochen")) : null;
  const beschwerde = beschwerdefrist && { ...beschwerdefrist, vorbei: heute > beschwerdefrist.ende };
  const mit = { frist, nachfrist, kostenCent, beschwerde };
  if (!fehlt && (o.offengelegtAm ?? "") <= nachfrist.ende) {
    if (beschwerde && !beschwerde.vorbei) schritte.push({ bis: beschwerde.ende, text: "Ordnungsgeld trotz Offenlegung in der Nachfrist: Beschwerde muss bis dahin beim Bundesamt für Justiz sein." });
    return { ...mit, stand: "nachfrist-eingehalten", vonCent: 0, bisCent: 0, erklaerung: [...erklaerung, "Innerhalb der Nachfrist offengelegt. Dann darf aus dieser Androhung kein Ordnungsgeld folgen, wenn die Unterlagen vollständig waren."] };
  }
  if (fehlt && heute <= nachfrist.ende && !o.festsetzung) {
    schritte.push({ bis: nachfrist.ende, text: `Jahresabschluss vollständig offenlegen. Danach wird ein Ordnungsgeld festgesetzt, angedroht sind ${alsText(betrag)}. Ist die Androhung falsch, muss bis dahin der Einspruch beim Bundesamt für Justiz sein.` });
    return { ...mit, stand: "nachfrist-laeuft", vonCent: 0, bisCent: betrag, erklaerung: [...erklaerung, "Ein Einspruch hält die Nachfrist nicht an (§ 335 Abs. 3 Satz 4 HGB)."] };
  }

  const gesenkt = Math.min(betrag, w.wert(o.groesse === "kleinst-hinterlegung" ? "ordnungsgeldKleinst" : o.groesse === "klein" ? "ordnungsgeldKlein" : "ordnungsgeldUebrige"));
  // Nur was vor der Entscheidung geschah, senkt den Betrag (§ 335 Abs. 4 Satz 3 HGB).
  const nachEntscheidung = !fehlt && o.festsetzung !== null && (o.offengelegtAm ?? "") > o.festsetzung.datum;
  const amTagDerEntscheidung = !fehlt && o.festsetzung?.datum === o.offengelegtAm;
  if (fehlt) schritte.push({ bis: null, text: o.festsetzung
    ? "Jahresabschluss offenlegen. Mit dem Ordnungsgeld wurde schon das nächste angedroht, dafür läuft eine neue Nachfrist."
    : `Jahresabschluss offenlegen, bevor das Bundesamt für Justiz entscheidet. Dann sinkt das Ordnungsgeld auf höchstens ${alsText(gesenkt)}.` });
  if (beschwerde && !beschwerde.vorbei) schritte.push({ bis: beschwerde.ende, text: "Ordnungsgeld: letzter Tag für die Beschwerde beim Bundesamt für Justiz, falls du eine einlegen willst." });
  const voll = (fehlt && o.festsetzung !== null) || nachEntscheidung;
  return {
    ...mit, stand: "nachfrist-versaeumt",
    vonCent: voll ? betrag : 0, bisCent: voll || fehlt || amTagDerEntscheidung ? betrag : gesenkt,
    erklaerung: [
      ...erklaerung, "Die Nachfrist ist versäumt. Dann muss ein Ordnungsgeld festgesetzt werden, außer ein Einspruch hat Erfolg (§ 335 Abs. 4 HGB).",
      voll ? "Bei der Entscheidung fehlte die Offenlegung noch. Dann bleibt es beim angedrohten Betrag."
        : amTagDerEntscheidung ? `Offenlegung und Entscheidung liegen am selben Tag. Kam die Offenlegung zuerst, sind es höchstens ${alsText(gesenkt)}, sonst der angedrohte Betrag.`
        : `Ist vor der Entscheidung offengelegt, sinkt das Ordnungsgeld auf ${alsText(gesenkt)}. War die Nachfrist nur wenig überschritten, auf weniger. Wie viel, entscheidet das Bundesamt.`,
      "Warst du ohne Verschulden verhindert, geht ein Antrag auf Wiedereinsetzung: schriftlich, zwei Wochen nachdem das Hindernis weg ist (§ 335 Abs. 5 HGB).",
      ...(beschwerde ? [`Beschwerde gegen das Ordnungsgeld: bis ${tagAlsText(beschwerde.ende)}${beschwerde.vorbei ? ", das ist vorbei" : ""}. Solange darüber nicht entschieden ist, musst du das Ordnungsgeld nicht zahlen (§ 335a Abs. 1 HGB).`] : []),
    ],
  };
}

/** Was eine verpasste Frist kostet, was zuerst zu tun ist und welche Vorlagen passen. Ob ein Antrag Erfolg hat, sagt es nicht. */
export function berechneVerspaetung(inhalt: string, heute: Tag): Verspaetung {
  const d = leseVerspaetung(inhalt, heute);
  const w = ladeWissen("verspaetung", Math.max(...unterstuetzteJahre("verspaetung")));
  const schritte: Schritt[] = [];
  const erklaerungen = d.erklaerungen.map((e) => erklaerungsfolge(e, heute, schritte));
  const zahlungen = d.zahlungen.map((z) => saeumnis(z, heute, w, schritte));
  const offenlegung = d.offenlegung && ordnungsgeld(d.offenlegung, heute, w, schritte);
  // Erst feste Tage, der früheste zuerst, dann was sofort zu tun ist.
  schritte.sort((a, b) => ((a.bis ?? "9999") < (b.bis ?? "9999") ? -1 : (a.bis ?? "9999") > (b.bis ?? "9999") ? 1 : 0));
  const q = w.datei.quellen;
  const genutzt = [...(d.erklaerungen.length ? ["ao149", "ao152", "aeao152", "egao36", "ao233a", "ao238", "jstg2026"] : []), ...(d.zahlungen.length ? ["ao240", "aeao240"] : []), ...(d.offenlegung ? ["hgb335", "hgb335a", "bfj"] : [])];
  return {
    art: "verspaetung", name: d.name, stand: heute, schritte, erklaerungen, zahlungen, offenlegung,
    vorlagen: erstelleVorlagen(d, erklaerungen, zahlungen, heute, prozentText(w.wert("zinsStundungAussetzung"))),
    hinweise: [
      ...(d.erklaerungen.some((e) => e.steuer === "einkommensteuer" || e.steuer === "koerperschaftsteuer") ? ["Gerechnet ist ohne Soli. Ob das Finanzamt ihn beim Verspätungszuschlag mitzählt, ist offen. Zinsen gibt es auf den Soli nicht."] : []),
      ...(d.erklaerungen.length ? ["Ein Verspätungszuschlag oder Zinsen gelten erst mit Bescheid. Steht dort ein anderer Betrag, frag nach dem Rechenweg."] : []),
    ],
    quellen: genutzt.flatMap((name) => q[name] ?? []), nichtUnterstuetzt: VERSPAETUNG_NICHT_UNTERSTUETZT,
  };
}
