import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const VORAUS_FORMAT = "steuern-vorauszahlungen/1";

/** Jede Frage, die zum Fall passt, muss mit true oder false beantwortet sein. true bricht ab. */
export const VORAUS_AUSSCHLUESSE = {
  abweichendesWirtschaftsjahr: "Das Geschäftsjahr ist nicht das Kalenderjahr. Dann gelten andere Zahlungstage (§ 31 Abs. 2 KStG, § 19 Abs. 1 Satz 2 GewStG).",
  mehrereGemeinden: "Bei Gewerbesteuer: Der Betrieb hat Räume, Lager oder andere feste Orte in mehr als einer Gemeinde oder zieht in diesem Jahr um (§ 28 GewStG).",
  weitererBetrieb: "Du oder dein Partner habt noch einen weiteren Betrieb, oder ihr seid an einer GbR, KG oder OHG beteiligt (§ 35 EStG).",
  betriebsende: "Der Betrieb oder ein Teil davon wird in diesem Jahr verkauft, verschenkt oder aufgegeben.",
  ausland: "Es gibt Einkünfte aus dem Ausland, oder du wohnst nicht das ganze Jahr in Deutschland.",
  beteiligungen: "Zum Betrieb oder zur Gesellschaft gehören Anteile an anderen Firmen, oder sie ist eine Holding. Dividenden und Verkäufe zählen anders (§ 8b KStG, § 9 Nr. 2a GewStG).",
  grundbesitz: "Bei Gewerbesteuer: Ein eigenes Grundstück oder Gebäude gehört zum Betrieb (§ 9 Nr. 1 GewStG).",
  hoheFinanzierungskosten: "Bei Gewerbesteuer: Zinsen, Mieten, Leasing und Lizenzen des Betriebs können zusammen über 200.000 € im Jahr liegen (§ 8 Nr. 1 GewStG).",
  vermietungNeu: "Du erwartest einen Verlust aus einer Wohnung oder einem Haus, das du in diesem Jahr kaufst oder fertig baust. Er zählt bei Vorauszahlungen erst im nächsten Jahr (§ 37 Abs. 3 Satz 8 EStG).",
  sondertarif: "Du bekommst Elterngeld, Arbeitslosengeld oder anderen Lohnersatz, eine Abfindung oder nutzt eine andere Sonderregel für den Steuersatz (§§ 32b, 34, 34a EStG).",
  verlustAnderesJahr: "Bei der Einkommensteuer soll ein Verlust aus einem anderen Jahr zählen (§ 10d EStG).",
  befreiung: "Der Betrieb oder die Gesellschaft kann ganz oder zum Teil von der Steuer befreit sein, z. B. kleine Solaranlagen, Pflege, Unterricht oder Gemeinnützigkeit (§ 3 GewStG, § 5 KStG).",
} as const;
export type VorausAusschluss = keyof typeof VORAUS_AUSSCHLUESSE;
/** Zählen nur, wenn Gewerbesteuer anfällt. Freie Berufe betrifft das nicht. */
export const NUR_BEI_GEWERBESTEUER: readonly VorausAusschluss[] = ["mehrereGemeinden", "grundbesitz", "hoheFinanzierungskosten"];
/** Betreffen nur die Einkommensteuer, nicht GmbH und UG */
export const NUR_BEI_PERSONEN: readonly VorausAusschluss[] = ["weitererBetrieb", "vermietungNeu", "sondertarif", "verlustAnderesJahr"];

export const VORAUS_NICHT_UNTERSTUETZT: readonly string[] = [
  "Gewinn aus den Buchungen für ein Jahr ohne EÜR und für GmbH und UG. Dann trägst du den bisherigen Gewinn selbst ein",
  "Kirchensteuer. Sie fehlt im Ergebnis. Bekannte Zahlungen kannst du unter „weitereZahlungen“ eintragen",
  "Kinderfreibeträge. Bei Vorauszahlungen zählen sie nicht (§ 37 Abs. 3 Satz 12 EStG), im Steuerbescheid können sie die Steuer senken",
  "Kapitalerträge mit dem festen Satz von 25 %, Hilfe im Haushalt und Handwerker, Forschungszulage",
  "Verlustrücktrag in frühere Jahre",
  "Personengesellschaften, z. B. GbR und KG",
  "Einspruch, Stundung, Zinsen und Zuschläge",
  "Ob und wann Finanzamt oder Gemeinde dem Antrag folgen, und wie sie schon bezahlte Raten behandeln",
  "Sondervorauszahlung für die Umsatzsteuer, außer unter „weitereZahlungen“. Den Betrag rechnet der Befehl „sondervorauszahlung“",
];

/** hochrechnen: so viel je Monat wie bisher */
export type Rest = { art: "hochrechnen" } | { art: "betrag"; betrag: Cent };

export interface Gewinnangabe {
  /** null: aus der Buchungsdatei */
  bisher: Cent | null;
  /** Bis zu diesem Monatsende ist alles gebucht. null: noch nichts */
  bis: Tag | null;
  rest: Rest;
}

/** Vier Raten in der Reihenfolge der Termine, zuletzt festgesetzt, und was davon schon bezahlt ist */
export interface Festsetzung { raten: Cent[]; gezahlt: Cent }

export interface EstAnnahmen {
  veranlagung: "einzeln" | "zusammen";
  weitereEinkuenfte: { was: string; betrag: Cent }[];
  abzuege: Cent;
  /** Teil von `abzuege`, der nur über 600 € zählt (§ 37 Abs. 3 Satz 4 EStG) */
  davonSpendenUndAehnliches: Cent;
  lohnsteuer: Cent;
  soliVomLohn: Cent;
  kirchensteuerpflichtig: boolean;
  festgesetzt: Festsetzung;
  soliFestgesetzt: Festsetzung;
}

export interface KstAnnahmen {
  nichtAbziehbareKosten: Cent;
  verlustvortrag: Cent;
  festgesetzt: Festsetzung;
  soliFestgesetzt: Festsetzung;
}

export interface GewstAnnahmen {
  gemeinde: string;
  hebesatz: number;
  verlustvortrag: Cent;
  festgesetzt: Festsetzung;
}

export interface UstAnnahmen {
  voranmeldung: "monat" | "quartal";
  dauerfristverlaengerung: boolean;
  erwartet: { zeitraum: string; betrag: Cent }[];
}

export interface Vorauszahlungsdatei {
  jahr: number;
  art: "person" | "gesellschaft";
  /** Name wie in der Buchungsdatei */
  betrieb: string;
  /** Tag, für den die Angaben gelten */
  stand: Tag;
  /** Nur wenn die Tätigkeit in diesem Jahr beginnt */
  beginn: Tag | null;
  finanzamt: string;
  steuernummer: string | null;
  grund: string | null;
  gewinn: Gewinnangabe;
  einkommensteuer: EstAnnahmen | null;
  koerperschaftsteuer: KstAnnahmen | null;
  gewerbesteuer: GewstAnnahmen | null;
  umsatzsteuer: UstAnnahmen | null;
  weitereZahlungen: { was: string; betrag: Cent; faellig: Tag }[];
  /** Liegt schon auf der Seite */
  ruecklage: Cent;
}
