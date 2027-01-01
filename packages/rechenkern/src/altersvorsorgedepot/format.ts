import type { Cent } from "../gemeinsam/geld.ts";
import type { Tag } from "../gemeinsam/datum.ts";
import type { Prozent } from "../holding/format.ts";

export const ALTERSVORSORGE_FORMAT = "steuern-altersvorsorgedepot/1";

export const ALTERSVORSORGE_AUSSCHLUESSE = {
  alterVertrag: "Ein Riester-Vertrag oder anderer geförderter Vertrag aus der Zeit vor 2027. Für ihn gilt altes Recht, und ein neuer Vertrag stellt ihn auf neues Recht um (§ 52 Abs. 50a EStG)",
  weitererVertrag: "Beiträge zu einem weiteren geförderten Vertrag, auch über den Betrieb",
  ehepartnerMitVertrag: "Ehe- oder Lebenspartner mit eigenem geförderten Vertrag, oder Förderung nur über den Partner",
  eigenheim: "Geld aus dem Vertrag für ein Haus oder eine Wohnung",
  fruehereAuszahlung: "Kündigung, Auszahlung vor der Rente oder ein Todesfall. Dann sind Zulagen und Steuervorteile meist zurückzuzahlen (§ 93 EStG)",
  ausland: "Wohnsitz oder Steuerpflicht außerhalb Deutschlands, jetzt oder später",
  fruehstartrente: "Übertragung aus einer Frühstartrente",
  kirchensteuer: "Kirchensteuer",
} as const;
export type Altersausschluss = keyof typeof ALTERSVORSORGE_AUSSCHLUESSE;

export const ALTERSVORSORGE_NICHT_UNTERSTUETZT: readonly string[] = [
  "Beiträge über 1.800 € im Jahr. Sie sind erlaubt, aber nicht gefördert und werden anders besteuert",
  "Lebenslange Rente, Garantieprodukte und eine Einmalzahlung zu Beginn (bis zu 30 % sind erlaubt)",
  "Wechselnde Beiträge, Beitragspausen und Jahre ohne Anspruch auf Förderung",
  "Vorabpauschale im normalen Depot. Ohne sie sieht das normale Depot etwas besser aus, als es ist",
  "Abschlusskosten und Kosten je Beitrag oder Order",
  "Kranken- und Pflegeversicherung auf die Auszahlung und die Werbungskostenpauschale von 102 €",
  "Günstigerprüfung für Kapitalerträge und der genaue Steuertarif. Es zählt der eingegebene Steuersatz",
];

/** Wer den Zuschuss bekommt (§ 10a Abs. 1 EStG) */
export const FOERDERGRUPPEN = ["pflichtversichert", "besoldung", "selbststaendig", "versorgungswerk"] as const;
export type Foerdergruppe = (typeof FOERDERGRUPPEN)[number];

export interface Kindergeldjahre { von: number; bis: number }

export interface Altersvorsorgedatei {
  name: string;
  geburtstag: Tag;
  foerdergruppe: Foerdergruppe;
  startjahr: number;
  /** Erstes und letztes Jahr der Auszahlung */
  auszahlungVon: number;
  auszahlungBis: number;
  beitrag: Cent;
  bonusSchonErhalten: boolean;
  kinder: Kindergeldjahre[];
  steuersatzHeute: Prozent;
  steuersatzAuszahlung: Prozent;
  renditeAnsparen: number;
  renditeAuszahlung: number;
  kostenVorsorgedepot: Prozent;
  kostenNormalesDepot: Prozent;
  aktienfonds: boolean;
  freierPauschbetrag: Cent;
}
