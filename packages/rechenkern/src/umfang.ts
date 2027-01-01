/** Einzige Stelle, aus der README, Befehle, App und Freigaben nehmen, was das Programm kann und was nicht. */
import { AKTIEN_AUSSCHLUESSE, AKTIEN_NICHT_UNTERSTUETZT } from "./aktienvergleich/format.ts";
import { ALTERSVORSORGE_AUSSCHLUESSE, ALTERSVORSORGE_NICHT_UNTERSTUETZT } from "./altersvorsorgedepot/format.ts";
import { ANLAGE_KAP_NICHT_UNTERSTUETZT } from "./anlage-kap/anlage-kap.ts";
import { ANLAGE_KAP_AUSSCHLUESSE } from "./anlage-kap/format.ts";
import { ANLAGE_N_NICHT_UNTERSTUETZT } from "./anlage-n/anlage-n.ts";
import { ANLAGE_N_AUSSCHLUESSE } from "./anlage-n/format.ts";
import { TAUSCH_AUSSCHLUESSE, TAUSCH_NICHT_UNTERSTUETZT } from "./anteilstausch/format.ts";
import { AUSKUNFT_AUSSCHLUESSE, AUSKUNFT_NICHT_UNTERSTUETZT, AUSKUNFT_PRUEFT_NICHT } from "./auskunft/format.ts";
import { BESCHEID_NICHT_UNTERSTUETZT } from "./bescheid/bescheid.ts";
import { EIGNUNG_NICHT_UNTERSTUETZT } from "./eignung/format.ts";
import { EST_NICHT_UNTERSTUETZT } from "./einkommensteuer/umfang.ts";
import { EST_AUSSCHLUESSE } from "./einkommensteuer/format.ts";
import { NICHT_UNTERSTUETZT } from "./euer/euer.ts";
import { unterstuetzteJahre } from "./gemeinsam/wissen.ts";
import { GEWST_AUSSCHLUESSE, GEWST_NICHT_UNTERSTUETZT } from "./gewerbesteuer/format.ts";
import { GMBH_NICHT_UNTERSTUETZT } from "./gmbh/abschluss.ts";
import { GMBH_AUSSCHLUESSE } from "./gmbh/format.ts";
import { HOLDING_NICHT_UNTERSTUETZT } from "./holding/abschluss.ts";
import { AUSSCHLUESSE } from "./holding/format.ts";
import { KONTO_NICHT_UNTERSTUETZT } from "./konto/abgleich.ts";
import { KRYPTO_AUSSCHLUESSE, KRYPTO_NICHT_UNTERSTUETZT } from "./krypto/format.ts";
import { OFFENLEGUNG_AUSSCHLUESSE, OFFENLEGUNG_NICHT_UNTERSTUETZT } from "./offenlegung/format.ts";
import { RECHNUNG_NICHT_UNTERSTUETZT } from "./rechnung/pruefen.ts";
import { SCHENKUNG_AUSSCHLUESSE, SCHENKUNG_NICHT_UNTERSTUETZT } from "./schenkung/format.ts";
import { FRISTEN_NICHT_UNTERSTUETZT } from "./umsatzsteuer/pflicht.ts";
import { SONDERVORAUSZAHLUNG_NICHT_UNTERSTUETZT } from "./umsatzsteuer/sondervorauszahlung.ts";
import { JAHR_AUSSCHLUESSE } from "./buchungen/format.ts";
import { JAHR_NICHT_UNTERSTUETZT } from "./umsatzsteuer/jahreserklaerung.ts";
import { USTVA_NICHT_UNTERSTUETZT } from "./umsatzsteuer/voranmeldung.ts";
import { VERMIETUNG_NICHT_UNTERSTUETZT } from "./vermietung/anlagev.ts";
import { VERMIETUNG_AUSSCHLUESSE } from "./vermietung/format.ts";
import { VERSPAETUNG_AUSSCHLUESSE, VERSPAETUNG_NICHT_UNTERSTUETZT } from "./verspaetung/format.ts";
import { ZM_NICHT_UNTERSTUETZT } from "./umsatzsteuer/zusammenfassend.ts";

/** Gilt für jede Rechnung, die noch keine Steuerberatung gegengelesen hat. Ist das geschehen, entfällt der Satz bei diesem Thema. */
const UNGEPRUEFT = "Noch keine Steuerberatung hat diese Rechnung und ihre Beispiele gegengelesen.";
const ANNAHMEN = "Das Ergebnis hängt an deinen Annahmen. Es ist keine Empfehlung.";

export interface Umfang {
  /** Name des Befehls */
  id: string;
  titel: string;
  fuerWen: string;
  jahre: readonly number[];
  /** Erkennt das Programm nicht immer selbst */
  nichtUnterstuetzt: readonly string[];
  /** Danach fragt das Programm und bricht ab */
  ausschluesse: readonly string[];
  /** Warum auch ohne Sonderfall Vorsicht nötig ist. Leer nur, wenn weder ein Steuerbetrag noch eine Erklärung herauskommt oder der Teil gegengelesen ist. */
  vorsicht: readonly string[];
  /** Jahreserklärung oder Teil davon: Dafür gibt es mit Steuerberatung eine längere Frist (§ 149 Abs. 3 AO) */
  jahresfrist: boolean;
  /** Diese Befehle liefern Zahlen dafür. Geht dort etwas nicht, stimmt auch dieses Ergebnis nicht. */
  bautAuf: readonly string[];
}

export const umfang = (): readonly Umfang[] => [
  {
    id: "ustva",
    titel: "Umsatzsteuer-Voranmeldung",
    fuerWen: "Einzelunternehmen, Freiberufler, UG, GmbH, Kleinunternehmer",
    jahre: unterstuetzteJahre("umsatzsteuer"),
    nichtUnterstuetzt: USTVA_NICHT_UNTERSTUETZT,
    ausschluesse: [],
    vorsicht: [UNGEPRUEFT],
    jahresfrist: false,
    bautAuf: [],
  },
  {
    id: "fristen",
    titel: "Abgabefristen der Voranmeldung, je Monat oder je Quartal",
    fuerWen: "Einzelunternehmen, Freiberufler, UG, GmbH, Kleinunternehmer",
    jahre: unterstuetzteJahre("umsatzsteuer"),
    nichtUnterstuetzt: FRISTEN_NICHT_UNTERSTUETZT,
    ausschluesse: [],
    vorsicht: [],
    jahresfrist: false,
    bautAuf: [],
  },
  {
    id: "sondervorauszahlung",
    titel: "Sondervorauszahlung für die Dauerfristverlängerung",
    fuerWen: "Firmen, die je Monat melden",
    jahre: unterstuetzteJahre("sondervorauszahlung"),
    nichtUnterstuetzt: SONDERVORAUSZAHLUNG_NICHT_UNTERSTUETZT,
    ausschluesse: [],
    vorsicht: [UNGEPRUEFT],
    jahresfrist: false,
    bautAuf: [],
  },
  {
    id: "zm",
    titel: "Zusammenfassende Meldung für Umsätze in andere EU-Länder",
    fuerWen: "Einzelunternehmen, Freiberufler, UG, GmbH",
    jahre: unterstuetzteJahre("zusammenfassende-meldung"),
    nichtUnterstuetzt: ZM_NICHT_UNTERSTUETZT,
    ausschluesse: [],
    vorsicht: [UNGEPRUEFT],
    jahresfrist: false,
    bautAuf: [],
  },
  {
    id: "ust-jahr",
    titel: "Umsatzsteuer-Jahreserklärung mit Abgleich der Voranmeldungen",
    fuerWen: "Einzelunternehmen, Freiberufler, UG, GmbH, Kleinunternehmer",
    jahre: unterstuetzteJahre("umsatzsteuerjahr"),
    nichtUnterstuetzt: JAHR_NICHT_UNTERSTUETZT,
    ausschluesse: Object.values(JAHR_AUSSCHLUESSE),
    vorsicht: [UNGEPRUEFT],
    jahresfrist: true,
    bautAuf: ["ustva"],
  },
  {
    id: "euer",
    titel: "EÜR (Gewinn für das Finanzamt)",
    fuerWen: "Einzelunternehmen und Freiberufler",
    jahre: unterstuetzteJahre("euer"),
    nichtUnterstuetzt: NICHT_UNTERSTUETZT,
    ausschluesse: [],
    vorsicht: [UNGEPRUEFT],
    jahresfrist: true,
    bautAuf: [],
  },
  {
    id: "est",
    titel: "Einkommensteuer mit Soli, für Alleinstehende, Paare und Familien",
    fuerWen: "Angestellte, Selbstständige und Vermieter, einzeln oder als Paar mit gemeinsamer Erklärung, mit Kindern, auch mit Kapitalerträgen und Krypto",
    jahre: unterstuetzteJahre("einkommensteuer"),
    nichtUnterstuetzt: EST_NICHT_UNTERSTUETZT,
    ausschluesse: Object.values(EST_AUSSCHLUESSE),
    vorsicht: [UNGEPRUEFT],
    jahresfrist: true,
    bautAuf: ["euer", "gewerbesteuer", "anlage-n", "anlage-v", "anlage-kap", "krypto"],
  },
  {
    id: "gewerbesteuer",
    titel: "Gewerbesteuererklärung für Einzelunternehmen, mit Freibetrag, Messbetrag und Gewerbesteuer",
    fuerWen: "Einzelunternehmen mit Gewerbe und EÜR, mit Räumen in nur einer Gemeinde",
    jahre: unterstuetzteJahre("gewerbesteuererklaerung"),
    nichtUnterstuetzt: GEWST_NICHT_UNTERSTUETZT,
    ausschluesse: Object.values(GEWST_AUSSCHLUESSE),
    vorsicht: [UNGEPRUEFT],
    jahresfrist: true,
    bautAuf: ["euer"],
  },
  {
    id: "holding",
    titel: "Jahresabschluss kleine Holding mit Körperschaft- und Gewerbesteuer",
    fuerWen: "GmbH und UG mit Beteiligungen, einem Gesellschafter, ohne Angestellte und Umsätze",
    jahre: unterstuetzteJahre("jahresabschluss"),
    nichtUnterstuetzt: HOLDING_NICHT_UNTERSTUETZT,
    ausschluesse: Object.values(AUSSCHLUESSE),
    vorsicht: [UNGEPRUEFT],
    jahresfrist: true,
    bautAuf: [],
  },
  {
    id: "gmbh",
    titel: "Jahresabschluss GmbH und UG mit laufendem Geschäft, mit Körperschaft- und Gewerbesteuer",
    fuerWen: "Kleine GmbH und UG, auch mit Angestellten, ab dem zweiten Geschäftsjahr",
    jahre: unterstuetzteJahre("jahresabschluss"),
    nichtUnterstuetzt: GMBH_NICHT_UNTERSTUETZT,
    ausschluesse: Object.values(GMBH_AUSSCHLUESSE),
    vorsicht: [UNGEPRUEFT],
    jahresfrist: true,
    bautAuf: [],
  },
  {
    id: "offenlegung",
    titel: "Offenlegung: Bilanz, Anhang und Beschluss für das Unternehmensregister vorbereiten",
    fuerWen: "Kleine GmbH und UG, deren Abschluss das Programm gerechnet hat, auch Holdings",
    jahre: unterstuetzteJahre("offenlegung"),
    nichtUnterstuetzt: OFFENLEGUNG_NICHT_UNTERSTUETZT,
    ausschluesse: Object.values(OFFENLEGUNG_AUSSCHLUESSE),
    vorsicht: [UNGEPRUEFT],
    jahresfrist: false,
    bautAuf: ["holding", "gmbh"],
  },
  {
    id: "bescheid",
    titel: "Steuerbescheid mit der Erklärung vergleichen, mit Ende der Einspruchsfrist",
    fuerWen: "Alle mit einem Bescheid vom Finanzamt über Einkommensteuer, Körperschaftsteuer, Soli, Umsatzsteuer oder Gewerbesteuer-Messbetrag. Die Jahre meinen das Datum des Bescheids",
    jahre: unterstuetzteJahre("bescheid"),
    nichtUnterstuetzt: BESCHEID_NICHT_UNTERSTUETZT,
    ausschluesse: [],
    vorsicht: [UNGEPRUEFT, "Vergleich den letzten Tag für den Einspruch mit dem Text im Bescheid."],
    jahresfrist: false,
    bautAuf: [],
  },
  {
    id: "rechnung",
    titel: "E-Rechnungen lesen und prüfen (XRechnung, ZUGFeRD)",
    fuerWen: "Alle, die Rechnungen von anderen Firmen bekommen",
    jahre: unterstuetzteJahre("rechnung"),
    nichtUnterstuetzt: RECHNUNG_NICHT_UNTERSTUETZT,
    ausschluesse: [],
    vorsicht: [],
    jahresfrist: false,
    bautAuf: [],
  },
  {
    id: "konto",
    titel: "Kontoauszug mit den Buchungen abgleichen",
    fuerWen: "alle mit einer Buchungsdatei und Auszügen als CAMT.053 oder CSV",
    jahre: unterstuetzteJahre("umsatzsteuer"),
    nichtUnterstuetzt: KONTO_NICHT_UNTERSTUETZT,
    ausschluesse: [],
    vorsicht: [],
    jahresfrist: false,
    bautAuf: [],
  },
  {
    id: "anteilstausch",
    titel: "Anteilstausch: GmbH-Anteile zum Buchwert in die eigene Holding, mit Sperrfrist und jährlichem Nachweis",
    fuerWen: "Gründer, die ihre GmbH- oder UG-Anteile privat halten oder hielten, mit Holding in Deutschland",
    jahre: unterstuetzteJahre("anteilstausch"),
    nichtUnterstuetzt: TAUSCH_NICHT_UNTERSTUETZT,
    ausschluesse: Object.values(TAUSCH_AUSSCHLUESSE),
    vorsicht: [UNGEPRUEFT],
    jahresfrist: false,
    bautAuf: [],
  },
  {
    id: "anlage-v",
    titel: "Anlage V: Überschuss aus der Vermietung einer Wohnung oder eines Hauses",
    fuerWen: "Menschen, denen eine vermietete Wohnung oder ein Haus in Deutschland privat und allein gehört",
    jahre: unterstuetzteJahre("vermietung"),
    nichtUnterstuetzt: VERMIETUNG_NICHT_UNTERSTUETZT,
    ausschluesse: Object.values(VERMIETUNG_AUSSCHLUESSE),
    vorsicht: [UNGEPRUEFT],
    jahresfrist: true,
    bautAuf: [],
  },
  {
    id: "krypto",
    titel: "Krypto privat: Gewinne aus Verkäufen, Staking und Lending, mit Haltefrist und Freigrenzen",
    fuerWen: "Privatpersonen mit Wohnsitz in Deutschland",
    jahre: unterstuetzteJahre("krypto"),
    nichtUnterstuetzt: KRYPTO_NICHT_UNTERSTUETZT,
    ausschluesse: Object.values(KRYPTO_AUSSCHLUESSE),
    vorsicht: [UNGEPRUEFT],
    jahresfrist: true,
    bautAuf: [],
  },
  {
    id: "aktienvergleich",
    titel: "Aktien privat oder in der Holding: Vergleich über mehrere Jahre, mit Annahmen",
    fuerWen: "Privatpersonen mit eigener Holding-GmbH oder dem Plan dazu",
    jahre: unterstuetzteJahre("aktienvergleich"),
    nichtUnterstuetzt: AKTIEN_NICHT_UNTERSTUETZT,
    ausschluesse: Object.values(AKTIEN_AUSSCHLUESSE),
    vorsicht: [UNGEPRUEFT, ANNAHMEN],
    jahresfrist: false,
    bautAuf: [],
  },
  {
    id: "altersvorsorgedepot",
    titel: "Altersvorsorgedepot: Zulagen, Steuervorteil und Vergleich mit einem normalen Depot, mit Annahmen",
    fuerWen: "Privatpersonen mit Anspruch auf die Förderung und einem neuen Vertrag ab 2027",
    jahre: unterstuetzteJahre("altersvorsorgedepot"),
    nichtUnterstuetzt: ALTERSVORSORGE_NICHT_UNTERSTUETZT,
    ausschluesse: Object.values(ALTERSVORSORGE_AUSSCHLUESSE),
    vorsicht: [UNGEPRUEFT, ANNAHMEN],
    jahresfrist: false,
    bautAuf: [],
  },
  {
    id: "anlage-n",
    titel: "Anlage N: Lohn und Werbungskosten, mit Vergleich zum Pauschbetrag",
    fuerWen: "Angestellte mit Lohnsteuerbescheinigung",
    jahre: unterstuetzteJahre("anlage-n"),
    nichtUnterstuetzt: ANLAGE_N_NICHT_UNTERSTUETZT,
    ausschluesse: Object.values(ANLAGE_N_AUSSCHLUESSE),
    vorsicht: [UNGEPRUEFT],
    jahresfrist: true,
    bautAuf: [],
  },
  {
    id: "anlage-kap",
    titel: "Anlage KAP: Zinsen, Dividenden und Aktien, mit Verlusten, ausländischer Steuer und 25 % Steuer",
    fuerWen: "Privatpersonen ohne Kirchensteuer, mit Konten oder Depots im In- und Ausland",
    jahre: unterstuetzteJahre("anlage-kap"),
    nichtUnterstuetzt: ANLAGE_KAP_NICHT_UNTERSTUETZT,
    ausschluesse: Object.values(ANLAGE_KAP_AUSSCHLUESSE),
    vorsicht: [UNGEPRUEFT],
    jahresfrist: true,
    bautAuf: [],
  },
  {
    id: "schenkung",
    titel: "Schenkung- und Erbschaftsteuer mit Freibetrag, Zehnjahresregel und Anzeige an das Finanzamt",
    fuerWen: "Privatpersonen, die Geld, Wertpapiere oder Gegenstände geschenkt bekommen oder erben",
    jahre: unterstuetzteJahre("schenkung"),
    nichtUnterstuetzt: SCHENKUNG_NICHT_UNTERSTUETZT,
    ausschluesse: Object.values(SCHENKUNG_AUSSCHLUESSE),
    vorsicht: [UNGEPRUEFT],
    jahresfrist: false,
    bautAuf: [],
  },
  {
    id: "verspaetet",
    titel: "Zu spät dran: Verspätungszuschlag, Säumniszuschlag, Zinsen, Schätzung und Ordnungsgeld, mit Fristen und Vorlagen",
    fuerWen: "Alle, die eine Frist beim Finanzamt verpasst haben, und GmbH oder UG mit verspäteter Offenlegung. Die Jahre meinen das Steuerjahr",
    jahre: unterstuetzteJahre("verspaetung"),
    nichtUnterstuetzt: VERSPAETUNG_NICHT_UNTERSTUETZT,
    ausschluesse: Object.values(VERSPAETUNG_AUSSCHLUESSE),
    vorsicht: [UNGEPRUEFT],
    jahresfrist: false,
    bautAuf: [],
  },
  {
    id: "auskunft",
    titel: "Verbindliche Auskunft vor einem großen Schritt: Voraussetzungen, Gebühr und Vorlage für den Antrag",
    fuerWen: "Privatpersonen, Selbständige, GmbH und UG, für die in Deutschland ein Finanzamt zuständig ist",
    jahre: unterstuetzteJahre("auskunft"),
    nichtUnterstuetzt: [...AUSKUNFT_PRUEFT_NICHT, ...AUSKUNFT_NICHT_UNTERSTUETZT],
    ausschluesse: Object.values(AUSKUNFT_AUSSCHLUESSE).map(([frage]) => frage),
    vorsicht: [UNGEPRUEFT],
    jahresfrist: false,
    bautAuf: [],
  },
  {
    id: "eignung",
    titel: "Selbst machen oder prüfen lassen: Fragebogen und Unterlagen für eine einmalige Prüfung",
    fuerWen: "Alle, die vor der Arbeit wissen wollen, ob ihr Fall hier geht",
    jahre: unterstuetzteJahre("fristen"),
    nichtUnterstuetzt: EIGNUNG_NICHT_UNTERSTUETZT,
    ausschluesse: [],
    vorsicht: [],
    jahresfrist: false,
    bautAuf: [],
  },
];

/** Ganze Fälle, für die es keinen Befehl gibt */
export const OHNE_BEFEHL: readonly string[] = [
  "Einkommensteuer mit Rente oder Einkünften aus dem Ausland, und die Lohnsteuer für Arbeitgeber",
  "Bilanz für Einzelunternehmen, Vereine und mittelgroße oder große Gesellschaften",
  "Personengesellschaften, z. B. GbR",
];

export const NIE_ENTHALTEN: readonly string[] = [
  ...OHNE_BEFEHL,
  "Versand an das Finanzamt, auch der Antrag auf Dauerfristverlängerung und die E-Bilanz. Die E-Bilanz-Datei ist ein Entwurf",
];
