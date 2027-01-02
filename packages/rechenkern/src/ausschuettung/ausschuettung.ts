import { mitTarifquellen, weitergeltenderTarif } from "../einkommensteuer/tarif.ts";
import { verteilbar } from "../gemeinsam/ausschuettbar.ts";
import { type Tag, jahrVon, keinWerktag, landesfeiertage, naechsterWerktag, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsEingabe, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { abgerundet, vomHundert } from "../holding/steuern.ts";
import { AUSSCHUETTUNG_NICHT_UNTERSTUETZT, type Ausschuettungsdatei, type Empfaenger } from "./format.ts";
import { leseAusschuettung } from "./lesen.ts";
import { type Privatweg, teileinkuenfteMoeglich, vergleichePrivat } from "./privat.ts";
import { beschlussText, bescheinigungText } from "./vorlagen.ts";

export interface Kapitalertragsteuern { kapitalertragsteuerCent: Cent; solidaritaetszuschlagCent: Cent; kirchensteuerCent: Cent }

export interface Gesellschaftersteuer extends Kapitalertragsteuern {
  name: string;
  anschrift: string;
  art: Empfaenger["art"];
  /** Anteil in Prozent, auf zwei Stellen gerundet, nur zum Lesen */
  anteilProzent: string;
  bruttoCent: Cent;
  /** Rückzahlung von Einlagen, ohne Kapitalertragsteuer */
  ausEinlagekontoCent: Cent;
  religionsgemeinschaft: string | null;
  auszahlungCent: Cent;
  /** private Folgen in Worten, nur was für diesen Gesellschafter besonders ist */
  folgen: string[];
  /** null: keine Angaben für den Vergleich */
  vergleich: Privatweg[] | null;
}

export interface KapitalertragsteuerAnmeldung extends Kapitalertragsteuern {
  /** anmelden und zahlen */
  faelligAm: Tag;
  /** Warum der Tag vom Auszahlungstag abweicht, sonst null */
  verschobenWegen: string | null;
  kapitalertraegeCent: Cent;
  /** auf volle Euro abgerundet (§ 44 Abs. 1 Satz 6 EStG) */
  abzufuehrendeKapitalertragsteuerCent: Cent;
  kirchensteuerJe: { religionsgemeinschaft: string; betragCent: Cent }[];
  zuZahlenCent: Cent;
  eintragungen: { zeile: string; text: string; eingabe: string }[];
}

export interface Ausschuettungsergebnis {
  art: "ausschuettung";
  jahr: number;
  firma: string;
  beschlossenAm: Tag;
  auszahlungAm: Tag;
  betragCent: Cent;
  neuerVortragCent: Cent;
  einlagekonto: { ausschuettbarerGewinnCent: Cent; verwendetCent: Cent; bestandDanachCent: Cent };
  gesellschafter: Gesellschaftersteuer[];
  /** gilt für alle privaten Gesellschafter, sonst leer */
  privateFolgen: string[];
  anmeldung: KapitalertragsteuerAnmeldung;
  protokoll: string;
  /** null, solange `bescheinigungFehlt` etwas nennt */
  bescheinigungen: { name: string; text: string }[] | null;
  bescheinigungFehlt: string[];
  /** Eintrag für „ausschuettungen“ in der Abschlussdatei, Beträge als Text */
  fuerAbschluss: Record<string, string>;
  schritte: string[];
  hinweise: string[];
  offen: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

/** Steuerabzug auf den Kapitalertrag. Mit Kirchensteuer: Betrag / (4 + Satz) (§ 43a Abs. 1 Satz 2, § 32d Abs. 1 Satz 4 und 5 EStG) */
export function kapitalertragsteuern(kapitalertrag: Cent, kirchensteuer: Empfaenger["kirchensteuer"], jahr: number): Kapitalertragsteuern {
  const w = ladeWissen("ausschuettung", jahr);
  const satz = kirchensteuer === "keine" ? 0 : w.wert(kirchensteuer === "8" ? "kirchensteuerNiedrig" : "kirchensteuerHoch");
  const kest = satz === 0 ? vomHundert(kapitalertrag, w.wert("kapitalertragsteuer")) : anteil(kapitalertrag, 100, w.wert("kirchensteuerTeiler") * 100 + satz);
  return { kapitalertragsteuerCent: kest, solidaritaetszuschlagCent: abgerundet(kest, w.wert("soliSatz"), 1), kirchensteuerCent: vomHundert(kest, satz) };
}

/** Anteil an der Summe, der Rest geht an den letzten, damit nichts verloren geht. */
function verteile(betrag: Cent, anteile: readonly Cent[]): Cent[] {
  const gesamt = summe(anteile);
  const teile = anteile.map((a) => anteil(betrag, a, gesamt));
  return teile.map((t, i) => (i === teile.length - 1 ? betrag - summe(teile.slice(0, -1)) : t));
}

function folgen(g: Empfaenger, d: Ausschuettungsdatei, ausEinlagekonto: Cent, w: Wissen, jahr: number): string[] {
  const einlage = ausEinlagekonto === 0 ? [] : [`${alsText(ausEinlagekonto)} sind Rückzahlung von Einlagen. Darauf fällt keine Kapitalertragsteuer an (§ 20 Abs. 1 Nr. 1 Satz 3 EStG). Der Betrag senkt die Anschaffungskosten des Anteils. Was darüber liegt, kann steuerpflichtig sein. Das rechnet dieser Befehl nicht.`];
  if (g.art === "gmbh") {
    return [...einlage, "Körperschaftsteuer: Hielt die GmbH am 1. Januar mindestens 10 %, bleiben 95 % der Ausschüttung frei (§ 8b KStG). Gewerbesteuer: Dafür sind am 1. Januar mindestens 15 % nötig (§ 9 Nr. 2a GewStG). Die Kapitalertragsteuer wird trotzdem abgezogen und später mit ihrer Körperschaftsteuer verrechnet. Ihren Abschluss rechnet „holding“, dort zählt diese Ausschüttung als Dividende."];
  }
  const moeglich = teileinkuenfteMoeglich(g.anteil, d.stammkapital, g.privat?.taetigMitEinfluss ?? false, jahr);
  return [...einlage, `Teileinkünfteverfahren: ${moeglich ? "Der Anteil reicht dafür nach deinen Angaben." : `Nötig sind mindestens ${w.wert("teileinkuenfteBeteiligung")} % Anteil, oder ab ${w.wert("teileinkuenfteMitTaetigkeit")} % mit beruflicher Tätigkeit für die Gesellschaft und maßgeblichem Einfluss.`}`];
}

function privateFolgen(d: Ausschuettungsdatei, w: Wissen, jahr: number): string[] {
  const private_ = d.gesellschafter.filter((g) => g.art === "privat");
  if (private_.length === 0) return [];
  return [
    "Mit dem Abzug ist die Einkommensteuer auf die Ausschüttung in der Regel erledigt (§ 43 Abs. 5 EStG). Angeben lohnt sich nur, wenn einer der nächsten Punkte passt.",
    `Sparer-Pauschbetrag: Die eigene GmbH darf ihn nicht berücksichtigen. Ist er noch frei, geht das über die Einkommensteuererklärung mit Anlage KAP (§ 32d Abs. 4 EStG), bis ${alsText(w.wert("pauschbetrag"))} je Person.`,
    "Günstigerprüfung: Auf Antrag zählt der persönliche Steuersatz, wenn er niedriger ist. Dann müssen alle Kapitalerträge des Jahres in die Erklärung (§ 32d Abs. 6 EStG).",
    `Teileinkünfteverfahren: Auf Antrag bleiben ${w.wert("teileinkuenfteSteuerfrei")} % steuerfrei, der Rest zählt mit dem persönlichen Steuersatz, und ${w.wert("teileinkuenfteKosten")} % der Kosten sind abziehbar. Der Antrag muss spätestens mit der ersten Steuererklärung für ${jahr} gestellt sein. Er gilt auch für die ${w.wert("teileinkuenfteFolgejahre")} Jahre danach. Wer ihn widerruft, kann ihn für diesen Anteil nicht neu stellen (§ 32d Abs. 2 Nr. 3 EStG).`,
    ...(private_.some((g) => g.kirchensteuer === "keine") ? ["Zeigt die Abfrage wegen eines Sperrvermerks keine Kirchensteuer, obwohl jemand Mitglied ist, muss diese Person die Ausschüttung in der Steuererklärung angeben (§ 51a Abs. 2e EStG)."] : []),
  ];
}

function anmeldung(d: Ausschuettungsdatei, steuern: readonly Gesellschaftersteuer[], w: Wissen): KapitalertragsteuerAnmeldung {
  const faelligAm = naechsterWerktag(d.auszahlungAm);
  const kest = summe(steuern.map((g) => g.kapitalertragsteuerCent));
  const abzufuehren = abgerundet(kest, 100, w.wert("abfuehrungAbrundung"));
  const soli = summe(steuern.map((g) => g.solidaritaetszuschlagCent));
  const je = new Map<string, Cent>();
  for (const g of steuern) if (g.religionsgemeinschaft !== null) je.set(g.religionsgemeinschaft, (je.get(g.religionsgemeinschaft) ?? 0) + g.kirchensteuerCent);
  const kirchensteuer = summe([...je.values()]);
  const kapitalertraege = summe(steuern.map((g) => g.bruttoCent - g.ausEinlagekontoCent));
  const zufluss = w.zeile("anmeldungZufluss");
  const ausschuettung = w.zeile("anmeldungAusschuettung");
  const kirche = w.zeile("anmeldungKirchensteuer");
  return {
    faelligAm, verschobenWegen: faelligAm === d.auszahlungAm ? null : keinWerktag(d.auszahlungAm),
    kapitalertraegeCent: kapitalertraege, kapitalertragsteuerCent: kest, abzufuehrendeKapitalertragsteuerCent: abzufuehren, solidaritaetszuschlagCent: soli, kirchensteuerCent: kirchensteuer,
    kirchensteuerJe: [...je].map(([religionsgemeinschaft, betragCent]) => ({ religionsgemeinschaft, betragCent })),
    zuZahlenCent: abzufuehren + soli + kirchensteuer,
    eintragungen: [
      { zeile: `${ausschuettung.zeile} oder ${ausschuettung.zeile + 1}`, text: "Gewinnausschüttung", eingabe: alsEingabe(kapitalertraege) },
      { zeile: String(zufluss.zeile), text: zufluss.text, eingabe: tagAlsText(d.auszahlungAm) },
      ...[...je].map(([name, cent]) => ({ zeile: `ab ${kirche.zeile}`, text: `Kirchensteuer: ${name}`, eingabe: alsEingabe(cent) })),
    ],
  };
}

function schritte(d: Ausschuettungsdatei, a: KapitalertragsteuerAnmeldung, abfrageOffen: boolean): string[] {
  const tagText = tagAlsText(a.faelligAm);
  return [
    ...(abfrageOffen ? ["Kirchensteuer beim Bundeszentralamt für Steuern abfragen, im Onlineportal des BZSt. Trag die Antwort ein und rechne neu. Erst dann stimmen Steuer und Auszahlung."] : []),
    "Beschluss fassen und unterschreiben. Die Vorlage gibt „--protokoll“ aus. Steht die Ausschüttung schon im Beschluss aus „offenlegung --protokoll“, fass keinen zweiten. Die Geschäftsführung prüft vorher, ob die Gesellschaft danach noch alles bezahlen kann.",
    `Kapitalertragsteuer-Anmeldung in „Mein ELSTER“ bis ${tagText} abgeben, mit dem Konto der Gesellschaft. Eine Kopie des Beschlusses geht an das Finanzamt, bei dem die Gesellschaft ihre Abzugssteuern anmeldet.`,
    ...(a.zuZahlenCent > 0 ? [`${alsText(a.zuZahlenCent)} an dieses Finanzamt zahlen, auch bis ${tagText}. Plane die Laufzeit der Überweisung ein.`] : ["Steuer ist keine zu zahlen. Die Anmeldung ist trotzdem Pflicht, mit dem Grund: Leistung aus dem steuerlichen Einlagekonto (§ 45a Abs. 1 Satz 2 und 3 EStG)."]),
    `Am ${tagAlsText(d.auszahlungAm)} den Gesellschaftern die Auszahlung überweisen, nicht den Betrag vor Steuern.`,
    "Danach „ausgezahltAm“ eintragen und mit „--bescheinigung“ die Steuerbescheinigungen erzeugen. Unterschreiben und den Gesellschaftern geben.",
    "Den Eintrag „fuerAbschluss“ aus „--json“ für den nächsten Jahresabschluss aufheben. Die Befehle „gmbh“ und „holding“ brauchen ihn.",
  ];
}

/** später ausgezahlt als beschlossen: ändert die Steuer nicht */
const spaeter = (d: Ausschuettungsdatei): boolean => d.ausgezahltAm !== null && d.ausgezahltAm !== d.auszahlungAm;

/** Verlust nach dem Abschluss, soweit er feststeht. Bei einer UG nennt ihn die Datei, sonst zeigt ihn das Eigenkapital. */
function spaetererVerlust({ stammkapital, abschluss: a, vorjahresende: v }: Ausschuettungsdatei): Cent {
  return Math.max(a.spaetererVerlust, stammkapital - v.nichtEingefordert + a.jahresergebnis + a.vortrag - a.spaeterAusgeschuettet - v.eigenkapital, 0);
}

function sammleHinweise(d: Ausschuettungsdatei, a: KapitalertragsteuerAnmeldung, verwendet: Cent, heute: Tag): string[] {
  const verlust = spaetererVerlust(d);
  const feiertag = landesfeiertage(jahrVon(a.faelligAm)).get(a.faelligAm);
  return [
    ...(d.gesellschafter.some((g) => g.kirchenabfrage === "offen") ? ["Vorläufig: Bei mindestens einem Gesellschafter fehlt die Abfrage der Kirchensteuer. Gerechnet ist ohne."] : []),
    ...(a.faelligAm < heute && d.ausgezahltAm === null ? [`Der ${tagAlsText(a.faelligAm)} ist schon vorbei. Ist die Anmeldung noch nicht abgegeben, hol sie sofort nach. Es können Zuschläge dazukommen.`] : []),
    ...(a.verschobenWegen ? [`Der Auszahlungstag ist kein Werktag (${a.verschobenWegen}). Anmeldung und Zahlung haben deshalb bis ${tagAlsText(a.faelligAm)} Zeit (§ 108 Abs. 3 AO). Sicherer ist ein Werktag als Auszahlungstag.`] : []),
    ...(feiertag ? [`Am ${tagAlsText(a.faelligAm)} ist in manchen Ländern Feiertag (${feiertag}). Das Programm verschiebt die Frist deshalb nicht.`] : []),
    ...(a.kapitalertragsteuerCent !== a.abzufuehrendeKapitalertragsteuerCent ? [`Einbehalten werden ${alsText(a.kapitalertragsteuerCent)} Kapitalertragsteuer, abgeführt ${alsText(a.abzufuehrendeKapitalertragsteuerCent)}. Die Abrundung auf volle Euro steht im Gesetz (§ 44 Abs. 1 Satz 6 EStG). Der Rest bleibt in der Gesellschaft und ist ein kleiner Ertrag.`] : []),
    ...(spaeter(d) ? [`Ausgezahlt wurde erst am ${tagAlsText(d.ausgezahltAm ?? d.auszahlungAm)}. Die Steuer war trotzdem am beschlossenen Tag fällig, dem ${tagAlsText(d.auszahlungAm)} (§ 44 Abs. 2 EStG).`] : []),
    "Die Steuer wird auch abgezogen, wenn ein Gesellschafter das Teileinkünfteverfahren nutzt oder selbst eine GmbH ist. Ein Freistellungsauftrag gilt bei der eigenen GmbH nicht.",
    "Behält die Gesellschaft zu wenig ein oder führt sie zu spät ab, haftet sie dafür (§ 44 Abs. 5 EStG).",
    ...(d.vorjahresende.nichtEingefordert > 0 ? [`${alsText(d.vorjahresende.nichtEingefordert)} vom Stammkapital waren am 31.12.${jahrVon(d.auszahlungAm) - 1} nicht eingefordert. Hat die Gesellschaft seitdem Verlust gemacht, kann die Auszahlung das Stammkapital angreifen (§ 30 Abs. 1 GmbHG). Das sieht das Programm hier nicht, erst der Abschluss prüft es. Schaut vorher auf die aktuellen Zahlen.`] : []),
    ...(verlust > 0 ? [`Seit dem Abschluss ${d.abschluss.jahr} hat die Gesellschaft mindestens ${alsText(verlust)} Verlust gemacht${d.abschluss.spaetererVerlust < verlust ? " oder Gewinn in Stammkapital umgewandelt" : ""}. Der neue Vortrag hier und im Beschluss zeigt den Stand dieses Abschlusses, der Betrag ist darin nicht abgezogen. In der nächsten Bilanz steht deshalb weniger.`] : []),
    ...(verwendet > 0 ? ["Vergleiche das Einlagekonto mit dem letzten Feststellungsbescheid, bevor du bescheinigst. Ist in der Bescheinigung zu wenig Einlagenrückgewähr genannt, lässt sich das nicht mehr ändern. Ist zu viel genannt, haftet die Gesellschaft für die Steuer (§ 27 Abs. 5 KStG). Gib die Bescheinigung gleich nach der Auszahlung aus."] : []),
    ...(d.vorjahresende.einlagekonto > 0 && verwendet === 0 ? ["Das Einlagekonto bleibt, wie es ist: Zuerst gilt immer der Gewinn als ausgeschüttet (§ 27 Abs. 1 Satz 3 KStG). Die Gesellschafter können das nicht anders wählen."] : []),
    ...(d.gesellschafter.some((g) => g.privat !== null) ? ["Der private Vergleich rechnet nur mit deinen Angaben. Er ist keine Empfehlung. Das Finanzamt rundet anders, kleine Abweichungen sind normal.", ...weitergeltenderTarif(jahrVon(d.auszahlungAm)).hinweise] : []),
    "Die Vorlage für den Beschluss passt nur, wenn der Gesellschaftsvertrag nichts anderes sagt. Lies ihn vorher.",
  ];
}

const QUELLEN = ["estg43", "estg43a", "estg44", "estg45a", "estg51a", "solzg4", "estg20", "estg32d", "estg3", "estg3c", "kstg27", "kstg8b", "gewstg9", "gmbhg5a", "gmbhg29", "gmbhg30", "gmbhg46", "gmbhg48", "aeao108", "abgeltung", "esth20", "kista", "bescheinigung", "elster"] as const;

/** Steuer, Anmeldung, Beschluss, Bescheinigung und private Folgen einer Ausschüttung */
export function berechneAusschuettung(inhalt: string, heute: Tag): Ausschuettungsergebnis {
  const d = leseAusschuettung(inhalt, heute);
  const jahr = jahrVon(d.auszahlungAm);
  const w = ladeWissen("ausschuettung", jahr);

  // Auch mit offenem Stammkapital zählt der volle Nennbetrag (BMF vom 04.06.2003, Rn. 20).
  const gewinn = Math.max(d.vorjahresende.eigenkapital - d.stammkapital - d.vorjahresende.einlagekonto, 0);
  const frueherAusEinlagen = Math.max(d.fruehereAusschuettungen - gewinn, 0);
  const verwendet = Math.max(d.betrag - Math.max(gewinn - d.fruehereAusschuettungen, 0), 0);
  const anteile = d.gesellschafter.map((g) => g.anteil);
  const brutto = verteile(d.betrag, anteile);
  const einlagen = verteile(verwendet, anteile);

  const gesellschafter = d.gesellschafter.map((g, i): Gesellschaftersteuer => {
    const [bruttoCent = 0, ausEinlagekontoCent = 0] = [brutto[i], einlagen[i]];
    const steuer = kapitalertragsteuern(bruttoCent - ausEinlagekontoCent, g.kirchensteuer, jahr);
    const einbehalten = steuer.kapitalertragsteuerCent + steuer.solidaritaetszuschlagCent;
    return {
      name: g.name, anschrift: g.anschrift, art: g.art, anteilProzent: alsEingabe(anteil(g.anteil, 10_000, d.stammkapital)),
      bruttoCent, ausEinlagekontoCent, ...steuer, religionsgemeinschaft: g.religionsgemeinschaft,
      auszahlungCent: bruttoCent - einbehalten - steuer.kirchensteuerCent,
      folgen: folgen(g, d, ausEinlagekontoCent, w, jahr),
      vergleich: g.privat && vergleichePrivat(g.privat, bruttoCent - ausEinlagekontoCent, einbehalten, teileinkuenfteMoeglich(g.anteil, d.stammkapital, g.privat.taetigMitEinfluss, jahr), jahr),
    };
  });

  const a = anmeldung(d, gesellschafter, w);
  const neuerVortragCent = verteilbar({ ...d.abschluss, schonAusgeschuettet: d.abschluss.spaeterAusgeschuettet + d.fruehereAusschuettungen }) - d.betrag;
  const abfrageOffen = d.gesellschafter.some((g) => g.kirchenabfrage === "offen");
  const bescheinigungFehlt = [
    ...(w.datei.werte["bescheinigungMuster"]?.status === "belegt" ? [] : [`Für Auszahlungen ${jahr} ist das amtliche Muster hier nicht geprüft. Die Bescheinigung ist trotzdem Pflicht, wenn der Gesellschafter sie verlangt.`]),
    ...(abfrageOffen ? ["Die Abfrage der Kirchensteuer fehlt."] : []),
    ...(spaeter(d) ? ["Ausgezahlt wurde später als beschlossen. Welcher Tag dann in die Bescheinigung gehört, ist hier nicht belegt. Frag das Finanzamt oder eine Steuerberatung. Die Bescheinigung ist trotzdem Pflicht, wenn der Gesellschafter sie verlangt."] : []),
    ...(d.ausgezahltAm === null ? ["Das Geld ist noch nicht ausgezahlt. Die Bescheinigung nennt den Zahlungstag und kommt deshalb danach."] : []),
  ];
  const offeneWerte = Object.entries(w.datei.werte).filter(([name, x]) => x.status === "offen" && name !== "bescheinigungMuster").map(([, x]) => `${x.text}.`);

  const quellen = QUELLEN.map((k) => w.datei.quellen[k]).filter((q) => q !== undefined);
  return {
    art: "ausschuettung", jahr, firma: d.firma, beschlossenAm: d.beschlossenAm, auszahlungAm: d.auszahlungAm, betragCent: d.betrag, neuerVortragCent,
    einlagekonto: { ausschuettbarerGewinnCent: gewinn, verwendetCent: verwendet, bestandDanachCent: d.vorjahresende.einlagekonto - frueherAusEinlagen - verwendet },
    gesellschafter, privateFolgen: privateFolgen(d, w, jahr), anmeldung: a,
    protokoll: beschlussText(d, neuerVortragCent, gesellschafter),
    bescheinigungen: bescheinigungFehlt.length > 0 ? null : gesellschafter.map((g) => ({ name: g.name, text: bescheinigungText(d, g) })),
    bescheinigungFehlt,
    fuerAbschluss: {
      beschlossenAm: d.beschlossenAm, ausgezahltAm: d.ausgezahltAm ?? d.auszahlungAm, betrag: alsEingabe(d.betrag),
      kapitalertragsteuer: alsEingabe(a.kapitalertragsteuerCent), solidaritaetszuschlag: alsEingabe(a.solidaritaetszuschlagCent), kirchensteuer: alsEingabe(a.kirchensteuerCent),
      steuerGezahlt: alsEingabe(a.zuZahlenCent), steuerGezahltAm: a.faelligAm,
    },
    schritte: schritte(d, a, abfrageOffen),
    hinweise: sammleHinweise(d, a, verwendet, heute),
    offen: offeneWerte,
    quellen: d.gesellschafter.some((g) => g.privat !== null) ? mitTarifquellen(quellen, jahr) : quellen,
    nichtUnterstuetzt: AUSSCHUETTUNG_NICHT_UNTERSTUETZT,
  };
}
