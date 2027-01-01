import type { Buchhaltung } from "../buchungen/format.ts";
import { berechneEuer } from "../euer/euer.ts";
import { type Tag, jahrVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe, volleEuro } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { abgerundet, gewerbesteuer as gewerbesteuerVon, vomHundert } from "../holding/steuern.ts";
import { fristSteuererklaerungen } from "../ueberblick/ueberblick.ts";
import type { Einkommensteuerangaben } from "./format.ts";
import { solidaritaetszuschlag, tariflicheEinkommensteuer } from "./tarif.ts";

export const EST_NICHT_UNTERSTUETZT: readonly string[] = [
  "Zusammenveranlagung, Kinder, Lohn, Rente, Vermietung, Kapitalerträge und private Verkäufe",
  "Höhe der Kirchensteuer. Gezahlte Kirchensteuer wird abgezogen, die neue setzt das Finanzamt nach Landesrecht fest",
  "Beiträge zu Kapitallebens- und Rentenversicherungen aus der Zeit vor 2005",
  "Günstigerprüfung nach altem Recht für Vorsorgebeiträge, Beiträge an Versicherer im Ausland",
  "Steuerberatungskosten, Spenden und Versicherungen, die schon in der Buchungsdatei stehen: Sie dürfen hier nicht noch einmal stehen",
  "Gewerbesteuer mit Hinzurechnungen, Kürzungen, Verlusten oder mehreren Gemeinden, außer mit Werten aus den Bescheiden",
  "Zinsen, Verspätungszuschlag und Säumniszuschlag",
  "Neue Vorauszahlungen für das laufende Jahr. Sie stehen im Bescheid",
];

/** Cent zu Gunsten runden, wie es die amtliche Anleitung für die Formulare vorsieht */
const auf = (cent: Cent): Cent => volleEuro(cent + 99);
const ab = volleEuro;

export interface EstGewerbesteuer {
  messbetragCent: Cent;
  zuZahlenCent: Cent;
  /** true: aus Gewinn und Hebesatz geschätzt, nicht aus den Bescheiden */
  geschaetzt: boolean;
}

export interface EstEintragung {
  formular: string;
  text: string;
  /** So gehört es ins Feld: volle Euro, oder die Ziffer einer Auswahl */
  eingabe: string;
  /** null: offen, nicht am amtlichen Vordruck geprüft */
  zeile: number | null;
  kennzahl: string | null;
}

export interface Einkommensteuer {
  art: "einkommensteuer";
  jahr: number;
  firma: string;
  /** Laut EÜR, auf den Cent */
  gewinnCent: Cent;
  /** In vollen Euro */
  einkuenfteCent: Cent;
  altersvorsorge: { beitraegeCent: Cent; hoechstensCent: Cent; abziehbarCent: Cent };
  sonstigeVorsorge: { basisCent: Cent; weitereCent: Cent; hoechstensCent: Cent; abziehbarCent: Cent };
  /** Spenden und Kirchensteuer, mindestens der Pauschbetrag */
  uebrigeSonderausgaben: { spendenCent: Cent; kirchensteuerCent: Cent; pauschbetrag: boolean; abziehbarCent: Cent };
  zuVersteuernCent: Cent;
  tariflicheSteuerCent: Cent;
  gewerbesteuer: EstGewerbesteuer | null;
  /** § 35 EStG */
  ermaessigungGewerbesteuerCent: Cent;
  einkommensteuerCent: Cent;
  solidaritaetszuschlagCent: Cent;
  vorauszahlungen: { einkommensteuerCent: Cent; solidaritaetszuschlagCent: Cent };
  /** Positiv: noch zu zahlen. Negativ: Erstattung. */
  abschluss: { einkommensteuerCent: Cent; solidaritaetszuschlagCent: Cent; summeCent: Cent };
  /** Ohne Steuerberatung */
  abgabefrist: Tag;
  eintragungen: EstEintragung[];
  rechenweg: string[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

/** Krankengeldanspruch: 4 % des Beitrags nach Erstattung zählen nicht zum Basisschutz (§ 10 Abs. 1 Nr. 3 Buchst. a Satz 4 EStG). */
function vorsorge(a: Einkommensteuerangaben, w: Wissen): Pick<Einkommensteuer, "altersvorsorge" | "sonstigeVorsorge"> & { gekuerztCent: Cent } {
  const { krankenversicherung: k, pflegeversicherung: p, weitereVorsorge: v } = a;
  const beitraegeCent = summe(Object.values(a.altersvorsorge).map(auf));
  const alterHoechstens = w.wert("altersvorsorgeHoechstens");

  const kranken = auf(k.beitraege) - ab(k.erstattet);
  const gekuerztCent = k.krankengeld ? vomHundert(kranken, w.wert("krankengeldKuerzung")) : 0;
  const basisCent = kranken - gekuerztCent + auf(p.beitraege) - ab(p.erstattet);
  const weitereCent = summe([auf(k.wahlleistungen), ...Object.values(v).map(auf)]);
  const hoechstensCent = w.wert(a.krankheitskostenAnspruch ? "vorsorgeHoechstensMitAnspruch" : "vorsorgeHoechstens");
  return {
    altersvorsorge: { beitraegeCent, hoechstensCent: alterHoechstens, abziehbarCent: Math.min(beitraegeCent, alterHoechstens) },
    // Der Basisschutz zählt immer voll, der Rest nur bis zum Höchstbetrag (§ 10 Abs. 4 EStG).
    sonstigeVorsorge: { basisCent, weitereCent, hoechstensCent, abziehbarCent: Math.max(basisCent, Math.min(basisCent + weitereCent, hoechstensCent)) },
    gekuerztCent,
  };
}

function gewerbesteuer(a: Einkommensteuerangaben, gewinn: Cent, w: Wissen): EstGewerbesteuer | null {
  const g = a.gewerbesteuer;
  if (g === null) return null;
  if (g.art === "bescheid") return { messbetragCent: g.messbetrag, zuZahlenCent: g.zuZahlen, geschaetzt: false };
  const ertrag = abgerundet(gewinn, 100, ladeWissen("gewerbesteuer", a.jahr).wert("ertragAbrundung"));
  const s = gewerbesteuerVon(ertrag - w.wert("gewerbesteuerFreibetrag"), g.hebesatz, a.jahr);
  return { messbetragCent: s.messbetrag, zuZahlenCent: s.gewerbesteuer, geschaetzt: true };
}

const VORSORGE = "Anlage Vorsorgeaufwand";
const SONDER = "Anlage Sonderausgaben";
/** Felder, deren Zeile und Kennzahl im Wissen stehen, sobald sie am amtlichen Vordruck geprüft sind */
const FELDER = {
  versorgungswerk: [VORSORGE, "Beiträge zum berufsständischen Versorgungswerk"],
  gesetzlicheRente: [VORSORGE, "Beiträge zur gesetzlichen Rentenversicherung"],
  basisrente: [VORSORGE, "Beiträge zur Basisrente (Rürup)"],
  krankenGesetzlich: [VORSORGE, "Gesetzliche Krankenversicherung, selbst gezahlt"],
  krankenKrankengeld: [VORSORGE, "Davon mit Anspruch auf Krankengeld"],
  pflegeGesetzlich: [VORSORGE, "Soziale Pflegeversicherung"],
  erstattetGesetzlich: [VORSORGE, "Erstattete Beiträge zur Kranken- und Pflegeversicherung"],
  erstattetKrankengeld: [VORSORGE, "Davon Krankenversicherung mit Anspruch auf Krankengeld"],
  wahlleistungenGesetzlich: [VORSORGE, "Wahlleistungen und Zusatzversicherungen"],
  krankenPrivat: [VORSORGE, "Private Krankenversicherung, nur Basisschutz"],
  pflegePrivat: [VORSORGE, "Private Pflege-Pflichtversicherung"],
  erstattetPrivat: [VORSORGE, "Erstattete Beiträge zur Kranken- und Pflegeversicherung"],
  wahlleistungenPrivat: [VORSORGE, "Wahlleistungen und Zusatzversicherungen"],
  arbeitslosigkeit: [VORSORGE, "Versicherungen gegen Arbeitslosigkeit"],
  erwerbsunfaehigkeit: [VORSORGE, "Eigenständige Berufs- oder Erwerbsunfähigkeitsversicherung"],
  unfallHaftpflichtRisikoleben: [VORSORGE, "Unfall-, Haftpflicht- und Risikolebensversicherung"],
  krankheitskosten: [VORSORGE, "Anspruch auf steuerfreie Zuschüsse oder Beihilfen: 2 = Nein"],
  kirchensteuerGezahlt: [SONDER, "Gezahlte Kirchensteuer"],
  kirchensteuerErstattet: [SONDER, "Erstattete Kirchensteuer"],
  spenden: [SONDER, "Spenden und Mitgliedsbeiträge im Inland, laut Bestätigungen"],
} as const;

function eintragungen(a: Einkommensteuerangaben, einkuenfteCent: Cent, steuer: EstGewerbesteuer | null, w: Wissen): EstEintragung[] {
  const ergebnis: EstEintragung[] = [];
  const offen = (formular: string, text: string, cent: Cent): void => {
    ergebnis.push({ formular, text, eingabe: String(cent / 100), zeile: null, kennzahl: null });
  };
  const zeile = (schluessel: keyof typeof FELDER, eingabe: string): void => {
    const [formular, text] = FELDER[schluessel];
    const z = w.datei.zeilen[schluessel];
    const belegt = z?.status === "belegt" ? z : null;
    ergebnis.push({ formular, text, eingabe, zeile: belegt?.zeile ?? null, kennzahl: belegt?.kennzahl ?? null });
  };
  const betrag = (schluessel: keyof typeof FELDER, cent: Cent): void => {
    if (cent !== 0) zeile(schluessel, String(cent / 100));
  };

  offen(steuer === null ? "Anlage S" : "Anlage G", steuer === null ? "Gewinn aus freiberuflicher Tätigkeit" : "Gewinn als Einzelunternehmer", einkuenfteCent);
  if (steuer !== null && steuer.messbetragCent > 0) {
    const woher = steuer.geschaetzt ? ", geschätzt: Wert aus dem Bescheid nehmen" : "";
    offen("Anlage G", `Gewerbesteuer-Messbetrag${woher}`, ab(steuer.messbetragCent));
    offen("Anlage G", `Tatsächlich zu zahlende Gewerbesteuer${woher}`, auf(steuer.zuZahlenCent));
  }
  const { krankenversicherung: k, pflegeversicherung: p, weitereVorsorge: v } = a;
  for (const feld of ["versorgungswerk", "gesetzlicheRente", "basisrente"] as const) betrag(feld, auf(a.altersvorsorge[feld]));
  const erstattet = ab(k.erstattet) + ab(p.erstattet);
  if (k.art === "gesetzlich") {
    betrag("krankenGesetzlich", auf(k.beitraege));
    if (k.krankengeld) betrag("krankenKrankengeld", auf(k.beitraege));
    betrag("pflegeGesetzlich", auf(p.beitraege));
    betrag("erstattetGesetzlich", erstattet);
    if (k.krankengeld) betrag("erstattetKrankengeld", ab(k.erstattet));
    betrag("wahlleistungenGesetzlich", auf(k.wahlleistungen));
  } else {
    betrag("krankenPrivat", auf(k.beitraege));
    betrag("pflegePrivat", auf(p.beitraege));
    betrag("erstattetPrivat", erstattet);
    betrag("wahlleistungenPrivat", auf(k.wahlleistungen));
  }
  for (const feld of ["arbeitslosigkeit", "erwerbsunfaehigkeit", "unfallHaftpflichtRisikoleben"] as const) betrag(feld, auf(v[feld]));
  if (!a.krankheitskostenAnspruch) zeile("krankheitskosten", "2");
  betrag("kirchensteuerGezahlt", auf(a.kirchensteuer.gezahlt));
  betrag("kirchensteuerErstattet", ab(a.kirchensteuer.erstattet));
  betrag("spenden", auf(a.spenden));
  return ergebnis;
}

function pruefe({ jahr, firma }: Buchhaltung, a: Einkommensteuerangaben): void {
  const fehler: string[] = [];
  if (a.jahr !== jahr) fehler.push(`Die Einkommensteuerdatei ist für ${a.jahr}, die Buchungsdatei für ${jahr}.`);
  if (firma.rechtsform === "ug" || firma.rechtsform === "gmbh") fehler.push("UG und GmbH zahlen Körperschaftsteuer. Dafür gibt es die Befehle „gmbh“ und „holding“.");
  if (firma.ende && jahrVon(firma.ende) <= jahr) fehler.push("Der Betrieb endete in diesem Jahr. Die Aufgabe eines Betriebs hat eigene Regeln (§ 16 EStG) und wird nicht unterstützt. Bitte an eine Steuerberatung wenden.");
  if (firma.rechtsform === "freiberufler" && a.gewerbesteuer !== null) fehler.push("Freiberufler zahlen keine Gewerbesteuer. Bei „gewerbesteuer“ gehört null hinein. Gibt es einen Gewerbesteuerbescheid, stimmt „rechtsform“ in der Buchungsdatei nicht.");
  if (firma.rechtsform === "einzelunternehmen" && a.gewerbesteuer === null) fehler.push("Für ein Gewerbe fehlt „gewerbesteuer“: entweder „messbetrag“ und „zuZahlen“ aus den Bescheiden oder „hebesatz“ der Gemeinde. Bei Freiberuflern gehört „freiberufler“ als „rechtsform“ in die Buchungsdatei.");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
}

/** Rechnet Einkommensteuer und Soli. Der Gewinn kommt aus der Buchungsdatei. */
export function berechneEinkommensteuer(buchhaltung: Buchhaltung, angaben: Einkommensteuerangaben): Einkommensteuer {
  pruefe(buchhaltung, angaben);
  const { jahr } = angaben;
  const w = ladeWissen("einkommensteuer", jahr);
  const euer = berechneEuer(buchhaltung);
  if (euer.gewinnCent < 0) throw new SteuernFehler("Das Jahr endet mit Verlust. Er kann in andere Jahre übertragen werden (§ 10d EStG). Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.");

  const einkuenfteCent = ab(euer.gewinnCent);
  const { altersvorsorge, sonstigeVorsorge, gekuerztCent } = vorsorge(angaben, w);

  const spendenCent = auf(angaben.spenden);
  const spendenHoechstens = abgerundet(einkuenfteCent, w.wert("spendenGrenze"), 1);
  if (spendenCent > spendenHoechstens) throw new SteuernFehler(`Die Spenden liegen über ${w.wert("spendenGrenze")} % der Einkünfte (${alsText(spendenHoechstens)}). Der Rest geht in spätere Jahre über (§ 10b Abs. 1 EStG). Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);
  const kirchensteuerCent = auf(angaben.kirchensteuer.gezahlt) - ab(angaben.kirchensteuer.erstattet);
  const pauschbetrag = spendenCent + kirchensteuerCent <= w.wert("sonderausgabenPauschbetrag");
  const uebrige = pauschbetrag ? w.wert("sonderausgabenPauschbetrag") : spendenCent + kirchensteuerCent;

  const zuVersteuernCent = ab(Math.max(einkuenfteCent - altersvorsorge.abziehbarCent - sonstigeVorsorge.abziehbarCent - uebrige, 0));
  const tariflich = tariflicheEinkommensteuer(zuVersteuernCent, jahr);
  const steuer = gewerbesteuer(angaben, einkuenfteCent, w);
  const ermaessigung = steuer === null ? 0 : Math.min(steuer.messbetragCent * w.wert("gewerbesteuerFaktor"), auf(steuer.zuZahlenCent), tariflich);
  const einkommensteuerCent = tariflich - ermaessigung;
  const soli = solidaritaetszuschlag(einkommensteuerCent, jahr);
  const { einkommensteuer: vorausEst, solidaritaetszuschlag: vorausSoli } = angaben.vorauszahlungen;

  const s = sonstigeVorsorge;
  const rechenweg = [
    `Gewinn laut EÜR ${alsText(euer.gewinnCent)}, auf volle Euro abgerundet: ${alsText(einkuenfteCent)}.`,
    `Altersvorsorge: gezahlt ${alsText(altersvorsorge.beitraegeCent)}, Höchstbetrag ${alsText(altersvorsorge.hoechstensCent)}, abziehbar ${alsText(altersvorsorge.abziehbarCent)} (§ 10 Abs. 3 EStG).`,
    ...(gekuerztCent > 0 ? [`Krankenversicherung mit Krankengeld: ${w.wert("krankengeldKuerzung")} % sind kein Basisschutz, das sind ${alsText(gekuerztCent)} (§ 10 Abs. 1 Nr. 3 EStG).`] : []),
    s.basisCent >= s.hoechstensCent
      ? `Kranken- und Pflegeversicherung: Der Basisschutz ${alsText(s.basisCent)} ist voll abziehbar. Er erreicht den Höchstbetrag ${alsText(s.hoechstensCent)}, weitere Versicherungen (${alsText(s.weitereCent)}) bringen nichts mehr (§ 10 Abs. 4 EStG).`
      : `Kranken- und Pflegeversicherung ${alsText(s.basisCent)} und weitere Versicherungen ${alsText(s.weitereCent)}, zusammen höchstens ${alsText(s.hoechstensCent)}: abziehbar ${alsText(s.abziehbarCent)} (§ 10 Abs. 4 EStG).`,
    pauschbetrag
      ? `Spenden und Kirchensteuer ${alsText(spendenCent + kirchensteuerCent)} liegen nicht über dem Pauschbetrag. Es zählen ${alsText(uebrige)} (§ 10c EStG).`
      : `Spenden ${alsText(spendenCent)} und gezahlte abzüglich erstatteter Kirchensteuer ${alsText(kirchensteuerCent)}: ${alsText(uebrige)}.`,
    `Zu versteuern, auf volle Euro abgerundet: ${alsText(zuVersteuernCent)}. Steuer nach dem Grundtarif (§ 32a EStG): ${alsText(tariflich)}.`,
    ...(steuer === null ? [] : [
      ...(steuer.geschaetzt ? [`Gewerbesteuer geschätzt: Gewinn auf volle 100 € abgerundet, minus Freibetrag ${alsText(w.wert("gewerbesteuerFreibetrag"))}, ergibt Messbetrag ${alsText(steuer.messbetragCent)} und Gewerbesteuer ${alsText(steuer.zuZahlenCent)}.`] : []),
      `Angerechnete Gewerbesteuer: der kleinste Betrag aus ${w.wert("gewerbesteuerFaktor")} × Messbetrag (${alsText(steuer.messbetragCent * w.wert("gewerbesteuerFaktor"))}), zu zahlender Gewerbesteuer (${alsText(auf(steuer.zuZahlenCent))}) und Einkommensteuer (${alsText(tariflich)}): ${alsText(ermaessigung)} (§ 35 EStG).`,
    ]),
    `Soli: Freigrenze ${alsText(w.wert("soliFreigrenze"))}, ${soli === 0 ? "nicht überschritten" : `Soli ${alsText(soli)}`} (§§ 3 und 4 SolzG).`,
  ];
  const hinweise = [
    ...euer.hinweise,
    ...(steuer?.geschaetzt ? ["Die Gewerbesteuer ist nur geschätzt. Sobald Messbescheid und Gewerbesteuerbescheid da sind, trag deren Werte ein und rechne neu."] : []),
    ...(angaben.kirchensteuerpflichtig ? ["Du bist in der Kirche. Das Finanzamt setzt zusätzlich Kirchensteuer fest. Dieses Programm berechnet sie nicht, sie fehlt in der Nachzahlung."] : []),
    "Kleine Rundungen sind möglich: Das Finanzamt kann bei einzelnen Beträgen um einen Euro anders runden.",
  ];
  const abschluss = { einkommensteuerCent: einkommensteuerCent - vorausEst, solidaritaetszuschlagCent: soli - vorausSoli };
  return {
    art: "einkommensteuer", jahr, firma: buchhaltung.firma.name,
    gewinnCent: euer.gewinnCent, einkuenfteCent, altersvorsorge, sonstigeVorsorge,
    uebrigeSonderausgaben: { spendenCent, kirchensteuerCent, pauschbetrag, abziehbarCent: uebrige },
    zuVersteuernCent, tariflicheSteuerCent: tariflich, gewerbesteuer: steuer, ermaessigungGewerbesteuerCent: ermaessigung,
    einkommensteuerCent, solidaritaetszuschlagCent: soli,
    vorauszahlungen: { einkommensteuerCent: vorausEst, solidaritaetszuschlagCent: vorausSoli },
    abschluss: { ...abschluss, summeCent: abschluss.einkommensteuerCent + abschluss.solidaritaetszuschlagCent },
    abgabefrist: fristSteuererklaerungen(jahr),
    eintragungen: eintragungen(angaben, einkuenfteCent, steuer, w),
    rechenweg, hinweise, nichtUnterstuetzt: EST_NICHT_UNTERSTUETZT,
  };
}
