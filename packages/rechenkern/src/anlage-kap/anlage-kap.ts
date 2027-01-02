import { kapitalertragsteuern } from "../ausschuettung/ausschuettung.ts";
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, anteil, prozent, summe } from "../gemeinsam/geld.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { abgerundet } from "../holding/steuern.ts";
import { fondspreiseInFremderWaehrung } from "./fonds-lesen.ts";
import { type Fondsrechnung, fondshinweise, rechneFondsdepots } from "./fonds.ts";
import type { AnlageKapAngaben, KapKirchensteuerangaben, Wertpapier } from "./format.ts";
import { stueckText } from "./handel.ts";
import type { Bundesland } from "../immobilienkauf/format.ts";

export interface Aktienverkauf {
  depot: string;
  name: string;
  sitz: "inland" | "ausland";
  datum: Tag;
  /** in Millionstel */
  stueck: number;
  erloesCent: Cent;
  gebuehrenCent: Cent;
  /** mit den Gebühren der Käufe */
  anschaffungCent: Cent;
  gewinnCent: Cent;
  /** Aus welchen Käufen die Stücke stammen, der älteste zuerst */
  herkunft: { datum: Tag; stueck: number; kostenCent: Cent }[];
}

export interface AnlageKapEintrag {
  /** Name der Zeile im Wissen, gleich in allen Jahren */
  schluessel: string;
  was: string;
  /** null: Zeile nicht am Vordruck geprüft */
  zeile: number | null;
  kennzahl: string | null;
  wertCent: Cent;
}

/** Feld zum Ankreuzen oder Auswählen */
export interface AnlageKapAuswahl {
  schluessel: string;
  was: string;
  zeile: number | null;
  kennzahl: string | null;
  eingabe: string;
}

export interface Kapitalkirchensteuer {
  land: Bundesland;
  /** 8 oder 9 */
  satz: number;
  /** So viel niedriger ist die Steuer, weil Kirchensteuer dazukommt (§ 32d Abs. 1 Satz 3 EStG). */
  ermaessigungCent: Cent;
  kirchensteuerCent: Cent;
  einbehaltenCent: Cent;
  badWimpfen: boolean;
  /** Mindestens eine Bank hat Kapitalertragsteuer, aber keine Kirchensteuer einbehalten. */
  fehltBeiBank: boolean;
}

export interface Kapitalrechnung {
  aktienCent: Cent;
  sonstigeCent: Cent;
  /** Nach den Verlusten dieses Jahres, vor den Verlusten aus Vorjahren */
  vortragAktienVerbrauchtCent: Cent;
  vortragSonstigeVerbrauchtCent: Cent;
  nachVerlustenCent: Cent;
  sparerPauschbetragCent: Cent;
  /** Bemessungsgrundlage für 25 %, nie negativ */
  einkuenfteCent: Cent;
  /** Bleiben für kommende Jahre */
  verlustAktienCent: Cent;
  verlustSonstigeCent: Cent;
}

export interface AnlageKap {
  art: "anlage-kap";
  jahr: number;
  name: string;
  verkaeufe: Aktienverkauf[];
  /** Zinsen und Dividenden, ohne Fonds */
  auslandsertraegeCent: Cent;
  /** Fonds in ausländischen Depots (Anlage KAP-INV), null: keine */
  fonds: Fondsrechnung | null;
  rechnung: Kapitalrechnung;
  /** 25 % vor Anrechnung und vor der Ermäßigung bei Kirchensteuer */
  steuerVorAnrechnungCent: Cent;
  auslaendischeSteuerCent: Cent;
  /** Höchstens so hoch wie die Steuer */
  angerechnetCent: Cent;
  steuerCent: Cent;
  solidaritaetszuschlagCent: Cent;
  /** null: keine Kirchensteuer */
  kirchensteuer: Kapitalkirchensteuer | null;
  einbehalteneSteuerCent: Cent;
  einbehaltenerSolidaritaetszuschlagCent: Cent;
  /** Mit Kirchensteuer. Positiv: Nachzahlung, negativ: Erstattung */
  nachzahlungCent: Cent;
  ausfuellhilfe: AnlageKapEintrag[];
  auswahl: AnlageKapAuswahl[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

/** Erkennt das Programm nicht selbst. */
export const ANLAGE_KAP_NICHT_UNTERSTUETZT: readonly string[] = [
  "Günstigerprüfung: ob die Steuer mit deinem persönlichen Steuersatz niedriger wäre als 25 %. Das prüft der Befehl „est“ mit dieser Datei",
  "Kirchensteuer, wenn du im Jahr ein- oder ausgetreten oder in ein Land mit anderem Satz gezogen bist",
  "Kirchensteuer, die eine Bank einbehalten hat, obwohl du in keiner Kirche bist",
  "Anlage KAP-BET, z. B. für Erträge aus Personengesellschaften",
  "Fonds im ausländischen Depot: ob die angegebene Fondsart und die früheren Vorabpauschalen stimmen, und Anteile, die vor 2018 gekauft sind",
  "Ob die ausländische Steuer nach dem Abkommen wirklich in dieser Höhe anrechenbar ist",
  "Kryptowährungen, sie gehören nicht in die Anlage KAP",
  "Zinsen vom Finanzamt auf Steuererstattungen, Erträge aus Lebensversicherungen",
  "Wertlos gewordene oder ausgebuchte Aktien im ausländischen Depot",
];

/** FIFO je Depot und Aktie (§ 20 Abs. 4 Satz 7 EStG). */
export function verkaeufeNachFifo(depot: string, w: Wertpapier): Aktienverkauf[] {
  const nachTag = <T extends { datum: Tag }>(liste: readonly T[]): T[] => [...liste].sort((a, b) => a.datum.localeCompare(b.datum));
  const bestand = nachTag(w.kaeufe).map((k) => ({ datum: k.datum, stueck: k.stueck, kosten: k.betrag + k.gebuehren }));
  return nachTag(w.verkaeufe).map((v) => {
    let offen = v.stueck;
    const herkunft: Aktienverkauf["herkunft"] = [];
    for (const posten of bestand) {
      if (offen === 0) break;
      const stueck = Math.min(offen, posten.stueck);
      if (stueck === 0) continue;
      // Der letzte Rest eines Kaufs bekommt den letzten Cent, so geht jeder Kauf genau auf.
      const kosten = anteil(posten.kosten, stueck, posten.stueck);
      posten.stueck -= stueck;
      posten.kosten -= kosten;
      offen -= stueck;
      herkunft.push({ datum: posten.datum, stueck, kostenCent: kosten });
    }
    const anschaffung = summe(herkunft.map((h) => h.kostenCent));
    return { depot, name: w.name, sitz: w.sitz, datum: v.datum, stueck: v.stueck, erloesCent: v.betrag, gebuehrenCent: v.gebuehren, anschaffungCent: anschaffung, gewinnCent: v.betrag - v.gebuehren - anschaffung, herkunft };
  });
}

/** Reihenfolge nach Rn. 118 des BMF-Schreibens: Verluste des Jahres, dann Aktienvortrag, dann übriger Vortrag, zuletzt der Pauschbetrag. */
export function verrechneVerluste(aktien: Cent, sonstige: Cent, vortrag: { aktien: Cent; sonstige: Cent }, pauschbetrag: Cent): Kapitalrechnung {
  const aktiengewinn = Math.max(0, aktien);
  const verlustSonstige = Math.max(0, -sonstige);
  const ausAktien = Math.min(verlustSonstige, aktiengewinn);
  const aktienRest = aktiengewinn - ausAktien;
  const vortragAktien = Math.min(vortrag.aktien, aktienRest);
  const positiv = aktienRest - vortragAktien + Math.max(0, sonstige);
  const vortragSonstige = Math.min(vortrag.sonstige, positiv);
  const nachVerlusten = positiv - vortragSonstige;
  const sparer = Math.min(pauschbetrag, nachVerlusten);
  return {
    aktienCent: aktien, sonstigeCent: sonstige, vortragAktienVerbrauchtCent: vortragAktien, vortragSonstigeVerbrauchtCent: vortragSonstige, nachVerlustenCent: nachVerlusten, sparerPauschbetragCent: sparer, einkuenfteCent: nachVerlusten - sparer,
    verlustAktienCent: vortrag.aktien - vortragAktien + Math.max(0, -aktien), verlustSonstigeCent: vortrag.sonstige - vortragSonstige + verlustSonstige - ausAktien,
  };
}

const kirchensteuersatz = (k: KapKirchensteuerangaben, w: Wissen): number => w.wert(k.badWimpfenKatholisch ? "kirchensteuerBadWimpfen" : `kirchensteuer${k.land}`);

/** Steuer nach § 32d Abs. 1 Satz 3 bis 5 EStG mit der Kirchensteuer darauf: (Erträge − 4 × ausländische Steuer) / (4 + Satz) */
function mitKirchensteuer(ertraege: Cent, auslaendisch: Cent, satz: number, jahr: number): { steuer: Cent; kirchensteuer: Cent } {
  const teiler = ladeWissen("ausschuettung", jahr).wert("kirchensteuerTeiler");
  if (satz !== 8 && satz !== 9) throw new SteuernFehler(`Ein Kirchensteuersatz von ${satz} % wird nicht unterstützt.`);
  const s = kapitalertragsteuern(Math.max(0, ertraege - teiler * auslaendisch), satz === 8 ? "8" : "9", jahr);
  return { steuer: s.kapitalertragsteuerCent, kirchensteuer: s.kirchensteuerCent };
}

/** Abgeltungsteuer einer Person. Beträge gelten für alle angegebenen Banken und Depots zusammen. */
export function berechneAnlageKap(a: AnlageKapAngaben): AnlageKap {
  const w = ladeWissen("anlage-kap", a.jahr);
  const satz = w.wert("steuersatz");
  const hinweise: string[] = [];
  const von = (feld: Exclude<keyof AnlageKapAngaben["steuerbescheinigungen"][number], "bank">): Cent => summe(a.steuerbescheinigungen.map((b) => b[feld]));

  const verkaeufe = a.auslandsdepots.flatMap((d) => d.wertpapiere.flatMap((p) => verkaeufeNachFifo(d.name, p))).filter((v) => jahrVon(v.datum) === a.jahr);
  const ertraege = a.auslandsdepots.flatMap((d) => d.ertraege);
  const auslandsertraege = summe(ertraege.map((e) => e.betrag));
  // Je Ertrag höchstens 25 % (§ 32d Abs. 5 Satz 1 EStG). Was der andere Staat erstattet, zählt nicht.
  const fonds = rechneFondsdepots(a.auslandsdepots, a.jahr, satz);
  const anrechenbar = (fonds?.auslaendischeSteuerCent ?? 0) + summe(ertraege.map((e) => Math.min(e.quellensteuer - e.erstattungsanspruch, prozent(e.betrag, satz))));
  if (ertraege.some((e) => e.quellensteuer - e.erstattungsanspruch > prozent(e.betrag, satz))) hinweise.push(`Bei mindestens einem Ertrag war die ausländische Steuer höher als ${satz} %. Mehr wird nicht angerechnet.`);

  const pauschbetrag = w.wert(a.veranlagung === "zusammen" ? "sparerPauschbetragZusammen" : "sparerPauschbetrag");
  const anderswo = a.sparerPauschbetragAnderswo;
  if (anderswo + von("sparerPauschbetrag") > pauschbetrag) hinweise.push(`Deine Banken haben zusammen ${alsText(anderswo + von("sparerPauschbetrag"))} freigestellt, erlaubt sind ${alsText(pauschbetrag)}. Pass deine Freistellungsaufträge an.`);
  if (anderswo > pauschbetrag) hinweise.push("Auch für die Erträge, die hier nicht stehen, wurde zu viel freigestellt. Gib dafür die Steuerbescheinigungen an, sonst ist das Ergebnis unvollständig.");
  const rechnung = verrechneVerluste(
    von("aktiengewinneVorVerrechnung") - von("verlusteAktien") + summe(verkaeufe.map((v) => v.gewinnCent)),
    von("kapitalertraege") - von("aktiengewinneVorVerrechnung") - von("verlusteOhneAktien") + auslandsertraege + (fonds?.steuerpflichtigCent ?? 0),
    a.verlustvortrag, Math.max(0, pauschbetrag - anderswo),
  );

  const vorAnrechnung = prozent(rechnung.einkuenfteCent, satz);
  const auslaendisch = von("auslaendischeSteuerAngerechnet") + von("auslaendischeSteuerNichtAngerechnet") + anrechenbar;
  const angerechnet = Math.min(auslaendisch, vorAnrechnung);
  const kirchensatz = a.kirchensteuer && kirchensteuersatz(a.kirchensteuer, w);
  const ermaessigt = kirchensatz === null ? null : mitKirchensteuer(rechnung.einkuenfteCent, angerechnet, kirchensatz, a.jahr);
  const steuer = ermaessigt?.steuer ?? vorAnrechnung - angerechnet;
  const fehltBei = a.kirchensteuer ? a.steuerbescheinigungen.filter((b) => b.kapitalertragsteuer > 0 && b.kirchensteuer === 0) : [];
  const kirchensteuer: Kapitalkirchensteuer | null = a.kirchensteuer && ermaessigt && kirchensatz !== null
    ? { land: a.kirchensteuer.land, satz: kirchensatz, ermaessigungCent: vorAnrechnung - angerechnet - steuer, kirchensteuerCent: ermaessigt.kirchensteuer, einbehaltenCent: von("kirchensteuer"), badWimpfen: a.kirchensteuer.badWimpfenKatholisch, fehltBeiBank: fehltBei.length > 0 } : null;
  const soli = abgerundet(steuer, w.wert("solidaritaetszuschlag"), 1);

  const ort = (schluessel: string): { zeile: number | null; kennzahl: string | null } => {
    const z = w.datei.zeilen[schluessel];
    const belegt = z?.status === "belegt";
    return { zeile: belegt ? z.zeile : null, kennzahl: belegt && z.kennzahl !== "" ? z.kennzahl : null };
  };
  const auswahl: AnlageKapAuswahl[] = fehltBei.length === 0 ? [] : [
    { schluessel: "steuereinbehaltPruefen", was: "Antrag auf Überprüfung des Steuereinbehalts, damit auch die Steuer der Bank sinkt", ...ort("steuereinbehaltPruefen"), eingabe: "1 = Ja" },
    { schluessel: "ohneKirchensteuerabzug", was: "Kirchensteuerpflichtig, Kapitalertragsteuer ohne Kirchensteuer einbehalten", ...ort("ohneKirchensteuerabzug"), eingabe: "1 = Ja" },
  ];
  const ausfuellhilfe: AnlageKapEintrag[] = [];
  const eintrag = (schluessel: string, was: string, wertCent: Cent, immer = false): void => {
    if (wertCent === 0 && !immer) return;
    ausfuellhilfe.push({ schluessel, was, ...ort(schluessel), wertCent });
  };
  const mitBank = a.steuerbescheinigungen.length > 0;
  eintrag("kapitalertraege", "Kapitalerträge laut Steuerbescheinigungen", von("kapitalertraege"), mitBank);
  eintrag("aktiengewinne", "darin Gewinne aus Aktienverkäufen", von("aktiengewinne"));
  eintrag("verlusteOhneAktien", "Nicht ausgeglichene Verluste ohne Aktien", von("verlusteOhneAktien"));
  eintrag("verlusteAktien", "Nicht ausgeglichene Verluste aus Aktienverkäufen", von("verlusteAktien"));
  eintrag("sparerErklaert", "Sparer-Pauschbetrag, verbraucht für die Erträge laut Steuerbescheinigungen", von("sparerPauschbetrag"), mitBank);
  eintrag("sparerAnderswo", "Sparer-Pauschbetrag, verbraucht für Erträge, die du nicht angibst", anderswo, true);
  const ausland = verkaeufe.filter((v) => v.sitz === "ausland");
  const inland = verkaeufe.filter((v) => v.sitz === "inland");
  const netto = (liste: readonly Aktienverkauf[]): Cent => summe(liste.map((v) => v.gewinnCent));
  if (a.auslandsdepots.some((d) => d.fonds.length === 0 || d.wertpapiere.length + d.ertraege.length > 0)) eintrag("auslaendischeErtraege", "Ausländische Kapitalerträge, Gewinne und Verluste zusammengerechnet", auslandsertraege + netto(ausland), true);
  eintrag("inlandAktienImAuslandsdepot", "Gewinn oder Verlust mit Aktien deutscher Firmen im ausländischen Depot", netto(inland));
  eintrag("auslandAktiengewinne", "darin Gewinne aus Aktienverkäufen im ausländischen Depot", summe(verkaeufe.map((v) => Math.max(0, v.gewinnCent))));
  eintrag("auslandAktienverluste", "darin Verluste aus Aktienverkäufen im ausländischen Depot, ohne Minus", summe(verkaeufe.map((v) => Math.max(0, -v.gewinnCent))));
  eintrag("kapitalertragsteuer", "Kapitalertragsteuer", von("kapitalertragsteuer"));
  eintrag("soli", "Solidaritätszuschlag", von("solidaritaetszuschlag"));
  eintrag("kirchensteuer", "Kirchensteuer zur Kapitalertragsteuer", von("kirchensteuer"));
  eintrag("steuerAngerechnet", "Angerechnete ausländische Steuern", von("auslaendischeSteuerAngerechnet"));
  eintrag("steuerNichtAngerechnet", "Anrechenbare, noch nicht angerechnete ausländische Steuern", von("auslaendischeSteuerNichtAngerechnet") + anrechenbar);

  if (a.auslandsdepots.length > 0) hinweise.push("Erträge aus ausländischen Depots und Konten musst du angeben, auch wenn das Geld nie nach Deutschland kam (§ 32d Abs. 3 EStG). Die Steuer darauf hat noch niemand einbehalten.");
  if (fonds) hinweise.push(...fondshinweise(a.auslandsdepots, fonds, a.jahr, satz));
  if (inland.length > 0) hinweise.push("Ob Gewinne mit Aktien deutscher Firmen im ausländischen Depot in die Zeile für inländische oder ausländische Erträge gehören, ist offen. Frag das Finanzamt.");
  if (ertraege.some((e) => e.quellensteuer > 0)) hinweise.push("Angerechnet wird nur die Steuer, die das Abkommen mit dem Land erlaubt, bei Dividenden oft 15 %. Die Sätze stehen in der Liste „Anrechenbare ausländische Quellensteuer“ des Bundeszentralamts für Steuern. Was darüber liegt, gehört in „erstattungsanspruch“.");
  if (a.kursquelle !== null) hinweise.push(`Wechselkurse: ${a.kursquelle}. Für Zinsen, Dividenden und Ausschüttungen nennt das Finanzministerium den Devisenbriefkurs am Tag der Gutschrift, für Käufe und Verkäufe zählt der Handelstag, nicht der Tag der Abrechnung.${a.auslandsdepots.some((d) => d.fonds.some(fondspreiseInFremderWaehrung)) ? " Für die Fondspreise unter „vorjahr“ gelten die Referenzkurse der Europäischen Zentralbank." : ""}`);
  for (const b of a.steuerbescheinigungen) {
    if ((b.verlusteAktien > 0 && b.aktiengewinne > 0) || (b.verlusteOhneAktien > 0 && b.kapitalertraege > 0)) hinweise.push(`${b.bank}: Gewinne und nicht ausgeglichene Verluste derselben Art stehen zusammen auf der Bescheinigung. Das ist ungewöhnlich, prüf die Zeilen.`);
    const grundlage = b.kapitalertraege - b.sparerPauschbetrag;
    const erwartet = kirchensatz !== null && b.kirchensteuer > 0
      ? mitKirchensteuer(grundlage, b.auslaendischeSteuerAngerechnet, kirchensatz, a.jahr).steuer : Math.max(0, prozent(grundlage, satz) - b.auslaendischeSteuerAngerechnet);
    if (Math.abs(erwartet - b.kapitalertragsteuer) > 100) hinweise.push(`${b.bank}: Zu den Erträgen passen ${alsText(erwartet)} Kapitalertragsteuer, auf der Bescheinigung stehen ${alsText(b.kapitalertragsteuer)}. Prüf, ob alle Zahlen richtig abgeschrieben sind.`);
    const kirche = kirchensatz === null || b.kirchensteuer === 0 ? 0 : prozent(b.kapitalertragsteuer, kirchensatz);
    if (b.kirchensteuer > 0 && Math.abs(kirche - b.kirchensteuer) > 100) hinweise.push(`${b.bank}: Zur Kapitalertragsteuer passen bei ${kirchensatz} % ${alsText(kirche)} Kirchensteuer, auf der Bescheinigung stehen ${alsText(b.kirchensteuer)}. Prüf den Betrag und das Bundesland.`);
  }
  if (mitBank) hinweise.push("Verluste bei einer deutschen Bank zählen hier nur, wenn sie auf der Bescheinigung stehen. Dafür musst du sie bis zum 15. Dezember des Jahres beantragen, sonst verrechnet die Bank sie im nächsten Jahr selbst.");
  if (fehltBei.length > 0) hinweise.push(`${fehltBei.map((b) => b.bank).join(" und ")}: Die Bank hat Kapitalertragsteuer einbehalten, aber keine Kirchensteuer, z. B. wegen eines Sperrvermerks. Dann musst du diese Kapitalertragsteuer erklären, die Kirchensteuer wird nachträglich festgesetzt (§ 51a Abs. 2d und 2e EStG). Die niedrigere Steuer gibt es dabei nur mit dem Antrag auf Überprüfung des Steuereinbehalts.`);
  if (kirchensteuer) {
    hinweise.push("Die Kirchensteuer auf Kapitalerträge mit festem Steuersatz zählt nicht als Sonderausgabe, weil die Steuer dafür schon niedriger ist (§ 10 Abs. 1 Nr. 4 EStG). Trag sie nicht bei der gezahlten Kirchensteuer ein.");
    hinweise.push("Ob das Finanzamt Bruchteile eines Cents bei der Kirchensteuer rundet oder weglässt, haben wir amtlich nicht belegt. Ein Cent Unterschied ist möglich.");
    if (kirchensteuer.land === "BY") hinweise.push("In Bayern setzt das Kirchensteueramt die Kirchensteuer fest, nicht das Finanzamt (Art. 13a BayKirchStG). Sie kommt mit eigenem Bescheid.");
  }
  if (mitBank && a.auslandsdepots.length === 0 && fehltBei.length === 0) hinweise.push("Ohne ausländische Erträge ist die Anlage KAP meist freiwillig. Sie lohnt sich, wenn hier eine Erstattung steht.");
  if (rechnung.einkuenfteCent > 0) hinweise.push(`Liegt dein persönlicher Steuersatz unter ${satz} %, kann ein Antrag auf Günstigerprüfung Geld sparen. Das prüft der Befehl „est“ mit dieser Datei.`);
  if (rechnung.verlustAktienCent > 0) hinweise.push("Verluste aus Aktien zählen nur gegen Gewinne aus Aktien. Das Bundesverfassungsgericht hat diese Grenze am 17.11.2026 für verfassungswidrig erklärt (2 BvL 3/21). Bis zu einem neuen Gesetz, längstens bis zum 31.12.2027, gilt sie weiter.");
  if ([...ausfuellhilfe, ...(fonds?.ausfuellhilfe ?? [])].some((e) => e.wertCent % 100 !== 0)) hinweise.push("Manche Felder nehmen nur ganze Euro. Wie zu runden ist, haben wir amtlich nicht belegt. Das Programm zeigt deshalb Cent.");

  const [einbehalten, soliEinbehalten] = [von("kapitalertragsteuer"), von("solidaritaetszuschlag")];
  return {
    art: "anlage-kap", jahr: a.jahr, name: a.name, verkaeufe, auslandsertraegeCent: auslandsertraege, fonds, rechnung, steuerVorAnrechnungCent: vorAnrechnung, auslaendischeSteuerCent: auslaendisch, angerechnetCent: angerechnet, steuerCent: steuer,
    solidaritaetszuschlagCent: soli, einbehalteneSteuerCent: einbehalten, einbehaltenerSolidaritaetszuschlagCent: soliEinbehalten, kirchensteuer,
    nachzahlungCent: steuer + soli + (kirchensteuer?.kirchensteuerCent ?? 0) - einbehalten - soliEinbehalten - (kirchensteuer?.einbehaltenCent ?? 0),
    ausfuellhilfe, auswahl, hinweise, nichtUnterstuetzt: ANLAGE_KAP_NICHT_UNTERSTUETZT,
  };
}

export const herkunftText = (v: Aktienverkauf): string =>
  `${v.name}, ${stueckText(v.stueck)} Stück am ${tagAlsText(v.datum)}: ${alsText(v.erloesCent)} − ${alsText(v.gebuehrenCent)} Gebühren − ${v.herkunft.map((h) => `${alsText(h.kostenCent)} (${stueckText(h.stueck)} Stück vom ${tagAlsText(h.datum)})`).join(" − ")} = ${alsText(v.gewinnCent)}`;
