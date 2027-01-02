/** Die Zugewinndatei: Ausgleich unter Eheleuten zu Lebzeiten, durch Ehevertrag oder Scheidung. */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Prozent } from "../holding/format.ts";
import { VERKAUF_AUSSCHLUESSE, VERKAUF_AUSSCHLUESSE_PRIVAT } from "../firmenverkauf/format.ts";
import { IMMOBILIENVERKAUF_AUSSCHLUESSE, type Verkaufsobjekt } from "../immobilienverkauf/format.ts";
import type { Vermoegensstand } from "../schenkung/befreiung-format.ts";

export const ZUGEWINN_FORMAT = "steuern-zugewinn/1";

/** Jede Frage muss mit true oder false beantwortet sein. true bricht ab. */
export const ZUGEWINN_AUSSCHLUESSE = {
  laeuftWeiter: "Ihr wollt ausgleichen, ohne die Zugewinngemeinschaft zu beenden. Dann entsteht nach dem Gesetz kein Anspruch, und die Zahlung ist eine Schenkung (§ 7 Abs. 1 Nr. 1 ErbStG, R E 5.2 Abs. 3 ErbStR). Dafür gibt es den Befehl „schenkung“.",
  rueckwirkend: "Die Zugewinngemeinschaft wurde rückwirkend vereinbart, oder ein Vertrag soll auf einen früheren Tag wirken. Das allein ist noch keine Schenkung, ein höherer Anspruch daraus kann aber eine sein (R E 5.2 Abs. 2 ErbStR).",
  abweichend: "Ein Ehevertrag ändert die Rechnung, z. B. mit einem anderen Anfangsvermögen, einer anderen Quote, einer Obergrenze oder Dingen, die nicht mitzählen. Das ist grundsätzlich keine Schenkung, ein höherer Anspruch daraus kann aber eine sein (R E 5.2 Abs. 2 ErbStR). Das Programm rechnet nur den gesetzlichen Anspruch.",
  andererGueterstand: "Ihr lebt nicht in der deutschen Zugewinngemeinschaft, sondern z. B. in Gütergemeinschaft, in der deutsch-französischen Wahl-Zugewinngemeinschaft oder nach ausländischem Recht.",
  vermoegenVermindert: "In den letzten zehn Jahren gab es große Geschenke an andere oder Verschwendung, ohne dass der andere einverstanden war, oder Schritte, um dem anderen zu schaden. Das kann zum Vermögen am Ende dazuzählen. Geschenke mit Einverständnis, z. B. gemeinsam an die Kinder, zählen nicht dazu (§ 1375 Abs. 2 und 3 BGB).",
  gericht: "Ein Gericht soll die Zugewinngemeinschaft vorzeitig aufheben, oder ihr streitet über Werte oder den Anspruch (§§ 1381, 1385 bis 1387 BGB).",
  landwirtschaft: "Zum Vermögen gehört ein Betrieb der Land- oder Forstwirtschaft. Für ihn gilt ein anderer Wert (§ 1376 Abs. 4 BGB).",
  ausland: "Einer von euch wohnt im Ausland, oder es gibt Vermögen im Ausland.",
  glaeubiger: "Einer von euch kann Schulden nicht bezahlen, oder Vermögen soll vor Gläubigern geschützt werden. Gläubiger können solche Verträge oft noch Jahre später anfechten.",
  aenderung: "Ein schon geschlossener Vertrag über den Ausgleich soll geändert oder rückgängig gemacht werden. Das wirkt für die Steuer nur in engen Ausnahmen zurück (BFH, IX R 4/23).",
} as const;

const ohne = <T extends object, K extends keyof T>(texte: T, ...felder: K[]): Omit<T, K> => Object.fromEntries(Object.entries(texte).filter(([k]) => !felder.includes(k as K))) as Omit<T, K>;

/** Wie beim Verkauf einer Immobilie. Der Preis ist hier der angerechnete Betrag, deshalb fehlen die Fragen dazu. */
export const ZUGEWINN_IMMOBILIE_AUSSCHLUESSE = {
  ...ohne(IMMOBILIENVERKAUF_AUSSCHLUESSE, "verbilligt", "raten", "verlusteAndererJahre"),
  // Hier gibt nur einer seinen Anteil ab. Deshalb ist es egal, ob ihr noch eine gemeinsame Steuererklärung abgebt.
  gesellschaft: "Das Objekt gehört einer GbR oder anderen Gesellschaft, einer Erbengemeinschaft oder außer euch beiden noch jemandem.",
};
export const ZUGEWINN_ANTEILE_AUSSCHLUESSE = {
  ...ohne(VERKAUF_AUSSCHLUESSE_PRIVAT, "besondereSteuer"),
  vor2009: "Die übertragenen Anteile oder ein Teil davon wurden vor dem 01.01.2009 erworben, und der bisherige Eigentümer hatte in den letzten fünf Jahren immer weniger als 1 %. Ein Gewinn daraus zählt nicht zu den Kapitalerträgen nach § 20 EStG, für ihn gilt noch altes Recht (§ 52 Abs. 28 Satz 11 und Abs. 31 Satz 2 EStG).",
  eigeneAnteile: "Die GmbH hält eigene Anteile.",
  einlageOffen: "Auf die übertragenen Anteile ist das Stammkapital nicht ganz eingezahlt.",
  geldAusEinlagen: VERKAUF_AUSSCHLUESSE.geldAusEinlagen,
  darlehenOderBuergschaft: VERKAUF_AUSSCHLUESSE.darlehenOderBuergschaft,
  treuhand: VERKAUF_AUSSCHLUESSE.treuhand,
  auslandGmbh: "Die GmbH sitzt im Ausland, oder der bisherige Eigentümer ist von dort zugezogen.",
};

/** Gilt für alles, was statt Geld übertragen wird */
export const ZUGEWINN_SACHE_AUSSCHLUESSE = {
  andererWert: "Was übertragen wird, ist mehr oder weniger wert als der Betrag, der dafür angerechnet wird. Dann ist es zum Teil geschenkt.",
  schulden: "Mit der Immobilie oder den Anteilen gehen Schulden über, z. B. ein Kredit, oder es gibt dafür noch eine andere Gegenleistung.",
  vorbehalt: "Der bisherige Eigentümer behält einen Nießbrauch, ein Wohnrecht oder ein Recht auf Rückgabe.",
  ohneAnrechnung: "Im Vertrag steht kein Betrag, der angerechnet wird, sondern z. B. nur ein gegenseitiger Verzicht oder auch Unterhalt, oder ein Ehevertrag legt die Sache selbst als Ausgleich fest. Beim gegenseitigen Verzicht hat das FG Münster einen Verkauf angenommen (Urteil vom 18.06.2026, 8 K 901/23 E). Der BFH prüft das noch (Az. IX R 10/26).",
} as const;

export const ZUGEWINN_NICHT_UNTERSTUETZT: readonly string[] = [
  "Ob ein Wechsel des Güterstands für euch gut ist, was im Ehevertrag stehen soll, und was er für Unterhalt, Renten und Erbe heißt",
  "Werte prüfen: Immobilien, Firmen und andere Dinge zählen mit dem Wert, den du einträgst",
  "Zahlung mit Aktien, Fonds, Krypto, einem Betrieb, Anteilen an einer Personengesellschaft und anderen Sachen",
  "Die Einkommensteuer selbst. Der Befehl nennt nur den Gewinn aus der Immobilie oder den Anteilen",
  "Die Schenkungsteuer auf einen Betrag über dem gesetzlichen Anspruch und auf einen Verzicht. Der Befehl nennt nur den Betrag",
  "Geschenke, die zusammen mehr wert sind als der Anspruch, und Geschenke in beide Richtungen",
  "Versorgungsausgleich, Unterhalt und die Aufteilung von Hausrat",
  "Kosten für Notar, Grundbuch und Gericht",
];

export const ZUGEWINN_ENDEN = ["ehevertrag", "scheidung"] as const;
export const ZUGEWINN_DANACH = ["guetertrennung", "wieder-zugewinn"] as const;

export interface Ehepartner extends Vermoegensstand { name: string }

/** Geschenk von einem Ehepartner an den anderen, das angerechnet wird (§ 1380 BGB) */
export interface Vorausempfang {
  was: string;
  von: string;
  am: Tag;
  /** Wert am Tag des Geschenks */
  wert: Cent;
  /** Was davon am Ende noch im Vermögen des Beschenkten steckt */
  nochDa: Cent;
  /** Damals festgesetzte und gezahlte Schenkungsteuer */
  steuer: Cent;
}

export interface Geldzahlung { art: "geld"; betrag: Cent }
export interface Immobilienzahlung { art: "immobilie"; betrag: Cent; vertragAm: Tag; uebergangAm: Tag; objekteInFuenfJahren: number; /** „verkauf“ ist aus dem angerechneten Betrag gebildet */ objekt: Verkaufsobjekt }
export interface Anteilszahlung {
  art: "gmbh-anteil";
  betrag: Cent;
  gesellschaft: string;
  stammkapital: Cent;
  nennbetrag: Cent;
  /** Höchster Anteil in den letzten fünf Jahren */
  hoechsterAnteil: Prozent;
  anschaffungskosten: Cent;
  kosten: Cent;
  vertragAm: Tag;
  uebergangAm: Tag;
}
export type Ausgleichszahlung = Geldzahlung | Immobilienzahlung | Anteilszahlung;

export interface Zugewinndatei {
  beginn: Tag;
  ende: {
    durch: (typeof ZUGEWINN_ENDEN)[number];
    /** Tag, für den das Endvermögen zählt. Ehevertrag: Tag beim Notar. Scheidung: Zustellung des Antrags (§ 1384 BGB) */
    stichtag: Tag;
    /** Tag, an dem die Zugewinngemeinschaft endet und der Anspruch entsteht (§ 1378 Abs. 3 BGB) */
    beendetAm: Tag;
    /** Nur bei einem Ehevertrag */
    danach: (typeof ZUGEWINN_DANACH)[number] | null;
  };
  /** Preisindex am Stichtag in Zehnteln, wenn das Wissen ihn noch nicht hat */
  preisindexEnde: number | null;
  personen: [Ehepartner, Ehepartner];
  geschenke: Vorausempfang[];
  /** Im Vertrag festgelegter Ausgleich. null: noch nichts festgelegt */
  vereinbart: Cent | null;
  zahlungen: Ausgleichszahlung[];
  /** Was nicht sofort bezahlt wird. null: nichts bleibt offen oder noch nicht geregelt */
  stundung: "verzinst" | "zinslos" | null;
}
