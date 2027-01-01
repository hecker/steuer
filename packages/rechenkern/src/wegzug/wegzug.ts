import { freibetragAnteile } from "../einkommensteuer/freibetrag.ts";
import { steuerMitProgression, solidaritaetszuschlag, tarifjahr, mitTarifquellen, weitergeltenderTarif } from "../einkommensteuer/tarif.ts";
import { type Tag, jahrVon, monatsende, naechsterWerktag, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT, type Prozent } from "../holding/format.ts";
import { WEGZUG_NICHT_UNTERSTUETZT, type Wegzuganteil, type Wegzugdatei, type Wegzugeinkommen } from "./format.ts";
import { type Rate, type Rueckkehrfrist, type Wohndauer, ratenplan, rueckkehrfrist, wohndauer } from "./fristen.ts";
import { leseWegzug } from "./lesen.ts";

export interface Anteilsergebnis {
  gesellschaft: string;
  anteil: Prozent;
  /** Löst der Umzug für diese Anteile die Steuer aus? Ob ein Gewinn da ist, steht in „gewinnCent“. */
  betroffen: boolean;
  grund: string;
  /** null: zählt nicht, weil die Steuer schon einmal wegen einer Rückkehr weggefallen ist */
  wohndauer: Wohndauer | null;
  wertCent: Cent | null;
  wertGrundlage: string | null;
  anschaffungskostenCent: Cent;
  /** null: Wert unbekannt oder nicht betroffen. Verluste zählen nicht, dann 0 */
  gewinnCent: Cent | null;
  davonSteuerpflichtigCent: Cent | null;
  freibetragCent: Cent | null;
  zuVersteuernCent: Cent | null;
  /** So viel darf nach dem Umzug insgesamt ausgeschüttet werden, ohne dass es schadet */
  ausschuettungsgrenzeCent: Cent | null;
}

export interface Wegzugsteuer {
  einkommenOhneCent: Cent;
  einkommenMitCent: Cent;
  auslandNachUmzugCent: Cent;
  splitting: boolean;
  einkommensteuerOhneCent: Cent;
  einkommensteuerMitCent: Cent;
  einkommensteuerCent: Cent;
  solidaritaetszuschlagCent: Cent;
  summeCent: Cent;
}

export interface Leitungspruefung {
  gesellschaft: string;
  /** Das Programm entscheidet den Ort nie. */
  urteil: "vorher-klaeren" | "bleibt-voraussichtlich";
  text: string;
  folgen: string[];
}

export type Wegzugergebnis = "keine-wegzugsteuer" | "kein-gewinn" | "wert-fehlt" | "steuer-offen" | "steuer";

export interface Wegzug {
  art: "wegzug";
  name: string;
  jahr: number;
  letzterTag: Tag;
  land: string;
  ergebnis: Wegzugergebnis;
  kurz: string;
  anteile: Anteilsergebnis[];
  /** Summe aller Firmen, null, solange ein Wert fehlt */
  zuVersteuernCent: Cent | null;
  steuer: Wegzugsteuer | null;
  /** Warum keine Steuer gerechnet ist */
  steuerFehlt: string | null;
  steuererklaerungBis: Tag;
  raten: Rate[];
  rueckkehr: Rueckkehrfrist | null;
  pflichten: string[];
  leitung: Leitungspruefung[];
  /** Nur zum Nachschlagen, das Programm wendet kein Abkommen an. */
  abkommen: string[];
  eintragen: string[];
  hinweise: string[];
  offeneRechtsfragen: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

const dauerText = (d: Wohndauer): string => {
  const jahre = Math.trunc(d.monate / 12);
  return [jahre > 0 ? `${jahre} Jahre` : "", d.monate % 12 > 0 ? `${d.monate % 12} Monate` : "", d.tage > 0 ? `${d.tage} Tage` : ""].filter(Boolean).join(", ") || "0 Tage";
};

function pruefeAnteil(a: Wegzuganteil, d: Wegzugdatei, w: Wissen): Anteilsergebnis {
  const dauer = d.rueckkehrregelGenutzt || a.vorbesitzer.some((v) => v.rueckkehrregelGenutzt)
    ? null
    : wohndauer([...d.wohnzeiten, ...a.vorbesitzer.flatMap((v) => v.wohnzeiten)], d.letzterTag, w);
  const basis = { gesellschaft: a.gesellschaft, anteil: a.anteil, wertCent: a.wert, wertGrundlage: a.wertGrundlage, anschaffungskostenCent: a.anschaffungskosten, wohndauer: dauer };
  const leer = { gewinnCent: null, davonSteuerpflichtigCent: null, freibetragCent: null, zuVersteuernCent: null, ausschuettungsgrenzeCent: null };
  const genannt = a.vorbesitzer.length > 0 ? "du oder die Vorbesitzer" : "du";
  if (a.hoechsterAnteil < w.wert("beteiligungProzent") * EIN_PROZENT) {
    return { ...basis, ...leer, betroffen: false, grund: `Dein Anteil lag in den letzten ${w.wert("beteiligungJahre")} Jahren immer unter ${w.wert("beteiligungProzent")} % (§ 17 Abs. 1 EStG).` };
  }
  if (dauer && !dauer.genug) {
    return { ...basis, ...leer, betroffen: false, grund: `In den zwölf Jahren vor dem Umzug (ab ${tagAlsText(dauer.ab)}) ${a.vorbesitzer.length > 0 ? "haben" : "hast"} ${genannt} ${dauerText(dauer)} in Deutschland gewohnt. Nötig sind ${w.wert("mindestJahre")} Jahre (§ 6 Abs. 2 AStG).` };
  }
  const grund = dauer
    ? `Mindestens ${w.wert("beteiligungProzent")} % in den letzten ${w.wert("beteiligungJahre")} Jahren, und ${genannt} ${a.vorbesitzer.length > 0 ? "haben" : "hast"} ${dauerText(dauer)} der letzten zwölf Jahre in Deutschland gewohnt.`
    : `Mindestens ${w.wert("beteiligungProzent")} % in den letzten ${w.wert("beteiligungJahre")} Jahren. Die Wohnzeit zählt nicht, weil die Wegzugsteuer schon einmal wegen einer Rückkehr weggefallen ist (§ 6 Abs. 2 Satz 4 AStG).`;
  if (a.wert === null) return { ...basis, ...leer, betroffen: true, grund };
  const gewinn = Math.max(0, a.wert - a.anschaffungskosten);
  const steuerpflichtig = anteil(gewinn, w.wert("steuerpflichtigerTeil"), 100);
  const frei = freibetragAnteile(steuerpflichtig, a.bruch, w.datei.jahr).bleibt;
  return {
    ...basis, betroffen: true, grund, gewinnCent: gewinn, davonSteuerpflichtigCent: steuerpflichtig, freibetragCent: frei, zuVersteuernCent: steuerpflichtig - frei,
    ausschuettungsgrenzeCent: Math.trunc((a.wert * w.wert("ausschuettungProzent")) / 100),
  };
}

/** Steuer mit dem Gewinn minus Steuer ohne ihn (BMF-Schreiben vom 15.12.2026, Tz. 6.4) */
function berechneSteuer(e: Wegzugeinkommen, gewinn: Cent, umzugsjahr: number): Wegzugsteuer {
  const jahr = tarifjahr(umzugsjahr);
  const ohne = steuerMitProgression(e.zuVersteuern, e.auslandNachUmzug, jahr, e.splitting).steuerCent;
  const mit = steuerMitProgression(e.zuVersteuern + gewinn, e.auslandNachUmzug, jahr, e.splitting).steuerCent;
  const soli = solidaritaetszuschlag(mit, jahr, e.splitting) - solidaritaetszuschlag(ohne, jahr, e.splitting);
  return {
    einkommenOhneCent: e.zuVersteuern, einkommenMitCent: e.zuVersteuern + gewinn, auslandNachUmzugCent: e.auslandNachUmzug, splitting: e.splitting,
    einkommensteuerOhneCent: ohne, einkommensteuerMitCent: mit, einkommensteuerCent: mit - ohne, solidaritaetszuschlagCent: soli, summeCent: mit - ohne + soli,
  };
}

function pruefeLeitung(a: Wegzuganteil, w: Wissen): Leitungspruefung {
  const frist = `${w.wert("leitungMeldungMonate")} Monat`;
  if (a.leitung === "nicht") {
    return { gesellschaft: a.gesellschaft, urteil: "bleibt-voraussichtlich", text: "Du führst das Tagesgeschäft nicht. Zieht nur ein Gesellschafter um, ändert das den Ort der Geschäftsleitung nicht, solange andere das Tagesgeschäft weiter am selben Ort führen.", folgen: ["Entscheidest du nach dem Umzug doch im Alltag mit, gilt das nicht mehr."] };
  }
  return {
    gesellschaft: a.gesellschaft, urteil: "vorher-klaeren",
    text: a.leitung === "allein"
      ? "Der Ort der Geschäftsleitung ist dort, wo das Tagesgeschäft tatsächlich geführt wird. Das kann auch deine Wohnung sein. Führst du die Firma allein vom neuen Land aus, zieht die Geschäftsleitung voraussichtlich mit um."
      : "Der Ort der Geschäftsleitung ist dort, wo das Tagesgeschäft tatsächlich geführt wird. Leiten mehrere an verschiedenen Orten, kommt es auf das Gewicht der Aufgaben an, bei kaufmännischer und technischer Leitung auf die kaufmännische. Es kann auch mehrere Orte geben.",
    folgen: [
      a.sitz === "inland"
        ? "Mit Sitz in Deutschland bleibt die Firma hier voll steuerpflichtig (§ 1 Abs. 1 KStG). Das neue Land kann sie zusätzlich besteuern. Welcher Staat zurücktritt, sagt nur das Abkommen."
        : "Die Firma hat ihren Sitz im Ausland. Zieht auch die Leitung aus Deutschland weg, kann ihre volle Steuerpflicht hier enden (§ 1 Abs. 1 KStG).",
      "Verliert Deutschland das Recht, Vermögen der Firma zu besteuern, gilt es als zum vollen Wert verkauft. Dann zahlt die Firma Steuer, ohne dass Geld fließt (§ 12 Abs. 1 KStG). Auch bei den Gesellschaftern kann der Umzug der Leitung wie ein Verkauf zählen (§ 17 Abs. 5 EStG).",
      `Zieht die Leitung um, muss die Firma das innerhalb von ${frist} dem Finanzamt und der Gemeinde melden (§ 137 AO).`,
      "Die Jahresabschlüsse „holding“ und „gmbh“ in diesem Programm gelten dann nicht mehr.",
    ],
  };
}

function kurztext(ergebnis: Wegzugergebnis, zuVersteuern: Cent | null, steuer: Wegzugsteuer | null): string {
  switch (ergebnis) {
    case "keine-wegzugsteuer": return "Nach deinen Angaben löst der Umzug keine Wegzugsteuer nach § 6 AStG aus.";
    case "kein-gewinn": return "Der Umzug löst die Wegzugsteuer aus, nach deinen Werten gibt es aber keinen Gewinn zu versteuern.";
    case "wert-fehlt": return "ACHTUNG: Der Umzug löst die Wegzugsteuer aus, als hättest du deine Anteile verkauft. Ohne den Wert aller Anteile lässt sich nicht sagen, wie hoch sie ist.";
    case "steuer-offen": return `ACHTUNG: Der Umzug löst die Wegzugsteuer aus, als hättest du deine Anteile verkauft. Zu versteuern sind ${alsText(zuVersteuern ?? 0)}.`;
    case "steuer": return `ACHTUNG: Der Umzug löst voraussichtlich ${alsText(steuer?.summeCent ?? 0)} Steuer aus, obwohl du nichts verkaufst.`;
  }
}

function eintragen(w: Wissen, rueckkehr: boolean, ausland: boolean): string[] {
  const z = w.datei.zeilen;
  const [fremd, waEst, zurueck, von, bis] = [z["waEstAusland"], z["waEstBeteiligung"], z["waEstRueckkehr"], z["anlageGVon"], z["anlageGBis"]];
  if (!fremd || !waEst || !zurueck || !von || !bis) return [`Der Gewinn gehört in die Einkommensteuererklärung, 2025 in Anlage WA-ESt und Anlage G. Die Zeilen für ${w.datei.jahr} sind offen.`];
  return [
    ...(ausland ? [`${fremd.formular}, Zeile ${fremd.zeile}: Einkünfte nach dem Umzug, die Deutschland nicht besteuert`] : []),
    `${waEst.formular}, Zeile ${waEst.zeile}: „Ja“`,
    `${von.formular}, Zeilen ${von.zeile} bis ${bis.zeile}: Gewinn aus den Anteilen`,
    ...(rueckkehr ? [`${zurueck.formular}, Zeile ${zurueck.zeile}: geplante Rückkehr`] : []),
  ];
}

/** Was beim Umzug ins Ausland mit Anteilen an einer GmbH steuerlich passiert */
export function berechneWegzug(inhalt: string): Wegzug {
  const d = leseWegzug(inhalt);
  const jahr = jahrVon(d.letzterTag);
  const w = ladeWissen("wegzug", jahr);
  const anteile = d.anteile.map((a) => pruefeAnteil(a, d, w));
  const betroffen = anteile.filter((a) => a.betroffen);
  const ausProzent = new Set(d.anteile.filter((a) => a.ausProzent && a.anteil !== 100 * EIN_PROZENT).map((a) => a.gesellschaft));
  const wertFehlt = betroffen.some((a) => a.zuVersteuernCent === null);
  const zuVersteuern = wertFehlt ? null : summe(betroffen.map((a) => a.zuVersteuernCent ?? 0));
  const steuer = zuVersteuern !== null && zuVersteuern > 0 && d.einkommen ? berechneSteuer(d.einkommen, zuVersteuern, jahr) : null;
  const ergebnis: Wegzugergebnis = betroffen.length === 0 ? "keine-wegzugsteuer" : wertFehlt ? "wert-fehlt" : zuVersteuern === 0 ? "kein-gewinn" : steuer ? "steuer" : "steuer-offen";
  const faellt = ergebnis === "wert-fehlt" || ergebnis === "steuer-offen" || ergebnis === "steuer";

  const raten = faellt && d.bescheid !== null && steuer?.einkommensteuerCent !== 0 ? ratenplan(d.bescheid, steuer?.einkommensteuerCent ?? null, w) : [];
  const ersteVerschoben = raten[0]?.keinWerktag ?? null;
  const jahreswechsel = d.letzterTag.endsWith("-12-31");
  const rueckkehr = faellt ? rueckkehrfrist(d.letzterTag, d.rueckkehr, w) : null;

  const pflichten = faellt ? [
    `Raten beantragen: Auf Antrag zahlst du in ${w.wert("raten")} gleichen Jahresraten ohne Zinsen, meist nur mit einer Sicherheit, z. B. einer Bürgschaft (§ 6 Abs. 4 AStG). Ohne Antrag ist alles einen Monat nach dem Bescheid fällig.`,
    `Zahl die erste Rate innerhalb von ${w.wert("ersteRateMonate")} Monat nach dem Bescheid, auch wenn über deinen Antrag noch nicht entschieden ist. Ist bis dahin nicht mindestens ein Siebtel der Steuer gezahlt, gibt es keine Raten und alles ist sofort fällig (BMF-Schreiben vom 15.12.2026, Tz. 6.4.1).`,
    `Halte zur ersten Rate auch das Geld für den Rest aus dem Bescheid bereit${steuer && steuer.solidaritaetszuschlagCent > 0 ? `, z. B. den Soli auf die Anteile von ${alsText(steuer.solidaritaetszuschlagCent)}` : steuer ? "" : ", z. B. für den Soli"}. Er steckt nicht in den Raten.`,
    "Jedes Jahr bis 31. Juli dem Finanzamt deine Anschrift mitteilen und bestätigen, dass dir die Anteile noch gehören, zum ersten Mal im Jahr nach der Abgabe der Steuererklärung. Das gilt, solange du Raten zahlst oder die Steuer aufgeschoben ist.",
    `Innerhalb von ${w.wert("meldungMonate")} Monat melden: Verkauf, Schenkung oder Vererbung von Anteilen, Insolvenz, und wenn die Ausschüttungen seit dem Umzug zusammen über ${w.wert("ausschuettungProzent")} % des Werts liegen.`,
    "Zahlst du eine Rate zu spät oder meldest du etwas nicht, ist der ganze Rest innerhalb eines Monats fällig. Bei Verkauf, Schenkung und zu hohen Ausschüttungen ist es der Teil, der darauf entfällt.",
    "Für Mitteilungen gibt es den amtlichen Vordruck „ASt – Mitteilung nach § 6 AStG“. Zuständig bleibt das Finanzamt von vor dem Umzug.",
  ] : [];

  const hinweise = [
    ...(faellt ? [
      "Die Steuer entsteht auch, wenn du nach einem Abkommen künftig nur im neuen Land besteuert wirst (BMF-Schreiben vom 15.12.2026, Tz. 6.1.7). Sie entsteht auch bei einem Umzug in die EU.",
      "Den Wert deiner Anteile prüft das Finanzamt. Maßgeblich sind zuerst Verkäufe an Fremde aus dem letzten Jahr, sonst der Ertragswert, mindestens aber der Substanzwert (§ 11 Abs. 2 BewG). Ein anderer Wert ändert die Steuer stark. Lass ihn vor dem Umzug ermitteln.",
      "Sinkt der Wert nach dem Umzug, bleibt die Steuer trotzdem bestehen (BMF-Schreiben vom 15.12.2026, Tz. 6.1.5.3).",
    ] : []),
    ...(anteile.some((a) => a.gewinnCent === 0) ? ["Ein Verlust aus einer Firma zählt nicht und mindert den Gewinn aus einer anderen nicht (BMF-Schreiben vom 15.12.2026, Tz. 6.1.4)."] : []),
    ...(betroffen.some((a) => (a.freibetragCent ?? 0) > 0 && ausProzent.has(a.gesellschaft)) ? ["Dein Anteil steht als Prozentzahl in der Datei. Ist sie gerundet, kann der Freibetrag leicht abweichen. Genau wird er mit „nennbetrag“ und „stammkapital“ statt „anteil“."] : []),
    ...(steuer ? [
      ...weitergeltenderTarif(jahr).hinweise,
      `${alsText(steuer.einkommensteuerCent)} Einkommensteuer sind der Unterschied zwischen der Steuer mit und ohne den Gewinn. Andere Abzüge von der Steuer und die Kirchensteuer rechnet das Programm nicht.`,
      "Was du nach dem Umzug verdienst und Deutschland nicht besteuert, erhöht im Umzugsjahr den Steuersatz (§ 32b Abs. 1 Satz 1 Nr. 2 EStG). Fehlt es bei „auslandNachUmzug“, ist die Steuer zu niedrig.",
    ] : []),
    ...(raten.length > 1 && raten.some((r) => r.keinWerktag && r.nummer > 1) ? ["Fällt der 31. Juli auf ein Wochenende, sorg dafür, dass das Geld am letzten Werktag davor da ist. Eine verspätete Rate macht den ganzen Rest fällig."] : []),
    ...(rueckkehr && rueckkehr.urteil !== null && rueckkehr.urteil !== "zu-spaet" ? ["Willst du zurückkommen, kannst du beantragen, dass du bis dahin gar keine Raten zahlst. Stell den Antrag früh, am besten mit der Steuererklärung. Kommst du dann doch nicht zurück, kommen Zinsen dazu (§ 6 Abs. 4 Satz 7 und 8 AStG)."] : []),
    ...(rueckkehr?.urteil === "nur-mit-verlaengerung" ? [`Deine Rückkehr am ${tagAlsText(d.rueckkehr ?? "")} liegt nach Ablauf der sieben Jahre. Die Steuer fällt nur weg, wenn das Finanzamt die Frist vorher auf Antrag verlängert.`] : []),
    ...(rueckkehr?.urteil === "zu-spaet" ? [`Deine Rückkehr am ${tagAlsText(d.rueckkehr ?? "")} liegt nach der längsten möglichen Frist. Die Steuer fällt dann nicht weg.`] : []),
    ...(ergebnis === "keine-wegzugsteuer" ? ["Das gilt nur, wenn alle Zeiten und Anteile stimmen. Hast du Anteile geschenkt bekommen oder geerbt, zählt auch die Zeit der Vorbesitzer in Deutschland."] : []),
    ...(jahreswechsel ? ["Du ziehst zum Jahreswechsel um. Ein Tag später gehört die Steuer in ein anderes Jahr. Leg den genauen Tag fest und heb Belege auf, z. B. das Protokoll der Wohnungsübergabe."] : []),
    "Die Abmeldung beim Amt reicht nicht. Es zählt, ob du wirklich keine Wohnung mehr hast, die du behalten und nutzen kannst (§ 8 AO).",
    "Hast du Anteile in eine Holding eingebracht, prüf die Sperrfrist: Befehl „anteilstausch“, Schritt „umzug“.",
    "Hast du die deutsche Staatsangehörigkeit und ziehst in ein Land mit niedrigen Steuern, kann Deutschland dich noch zehn Jahre lang stärker besteuern (§ 2 AStG).",
  ];

  const leitet = d.anteile.some((a) => a.leitung !== "nicht");
  const passt = (id: string): boolean => (id === "estg32b" ? steuer !== null : ["ao137", "kstg1", "kstg12"].includes(id) ? leitet : true);
  const quellen = Object.entries(w.datei.quellen).filter(([id]) => passt(id)).map(([, q]) => q);
  return {
    art: "wegzug", name: d.name, jahr, letzterTag: d.letzterTag, land: d.land, ergebnis, kurz: kurztext(ergebnis, zuVersteuern, steuer), anteile,
    zuVersteuernCent: betroffen.length === 0 ? 0 : zuVersteuern, steuer,
    steuerFehlt: ergebnis === "steuer-offen" ? "Die Steuer ist nicht gerechnet, weil „einkommen“ fehlt." : null,
    steuererklaerungBis: naechsterWerktag(monatsende(tag(jahr, 12, 31), ladeWissen("fristen", jahr).wert("steuererklaerung"))),
    raten, rueckkehr, pflichten,
    leitung: d.anteile.map((a) => pruefeLeitung(a, w)),
    abkommen: [
      `Ob es ein Abkommen mit ${d.land} gibt und was darin steht, findest du beim Bundesfinanzministerium unter „Staatenbezogene Informationen“ und in der jährlichen Liste der Abkommen.`,
      "Lies dort drei Stellen: wo du als ansässig giltst (meist Artikel 4), wer den Verkauf von Anteilen besteuert (meist Artikel 13) und wo eine Firma ansässig ist, die in einem Staat sitzt und im anderen geleitet wird (meist Artikel 4 Absatz 3).",
      "Einige Abkommen verhindern, dass derselbe Wertzuwachs später noch einmal besteuert wird. Das BMF nennt als Beispiele Italien, Kanada, Neuseeland, die Schweiz und die USA, dazu Dänemark und Schweden (Schreiben vom 15.12.2026, Tz. 6.1.7).",
    ],
    eintragen: faellt || ergebnis === "kein-gewinn" ? eintragen(w, d.rueckkehr !== null, d.einkommen === null || d.einkommen.auslandNachUmzug > 0) : [],
    hinweise,
    offeneRechtsfragen: [
      ...(rueckkehr && rueckkehr.urteil !== null && rueckkehr.urteil !== "zu-spaet" ? ["Was gilt, wenn beim Termin der ersten Rate noch nicht über den Antrag wegen der Rückkehr entschieden ist, sagt das BMF-Schreiben nicht ausdrücklich. Der Rat, ihn früh zu stellen, ist deshalb nur Vorsicht."] : []),
      ...(raten.length > 0 ? ["Wie ein Betrag auf die Raten verteilt wird, der sich nicht durch sieben teilen lässt, ist nicht geregelt. Die erste Rate trägt hier die übrigen Cent.", "Ob auch der Soli in Raten gezahlt werden kann, steht nicht ausdrücklich im Gesetz. In den Raten steckt nur die Einkommensteuer.", "Ob sich der feste Termin 31. Juli am Wochenende auf den nächsten Werktag verschiebt, sagt das BMF-Schreiben nicht. Rechne nicht damit."] : []),
      ...(raten.length > 0 && ersteVerschoben !== null && raten[0] && jahrVon(raten[0].faellig) + 1 !== jahrVon(raten[1]?.faellig ?? "") ? ["Die erste Rate rutscht ins neue Jahr. Ob dann auch die weiteren Raten ein Jahr später beginnen, ist nicht geregelt. Hier steht der frühere Termin."] : []),
      ...(rueckkehr ? ["Ob sich die Frist für die Rückkehr am Wochenende verschiebt, ist nicht geregelt. Hier steht der frühere Tag."] : []),
    ],
    quellen: steuer ? mitTarifquellen(quellen, jahr) : quellen,
    nichtUnterstuetzt: WEGZUG_NICHT_UNTERSTUETZT,
  };
}
