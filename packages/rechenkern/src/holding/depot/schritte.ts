/** Woraus sich das Ergebnis des Depots zusammensetzt: je Wertpapier jeder Schritt mit seiner Wirkung auf alle Summen */
import type { Tag } from "../../gemeinsam/datum.ts";
import { type Cent, summe } from "../../gemeinsam/geld.ts";
import type { Buchungssatz, Herkunft } from "../konten.ts";
import type { Depotbewegung, Wertpapier } from "./format.ts";
import { depotkonten } from "./konten.ts";

export type Depotschrittart = Depotbewegung["art"] | "jahresanfang" | "vorabpauschale" | "jahresende";

/** Was ein Schritt ändert, in Cent. Jede Summe im Depot ist die Summe dieser Werte, Bestände dazu mit dem Stand am 1. Januar. */
export interface Depotwirkung {
  // Bestände
  anschaffungskosten: Cent;
  /** Buchwert in der Handelsbilanz */
  handelsbilanz: Cent;
  steuerbilanz: Cent;
  /** Versteuerte, noch nicht verrechnete Vorabpauschalen, nur in der Steuerbilanz */
  ausgleichsposten: Cent;
  // Ergebnis in der Handelsbilanz, aus den Buchungssätzen. Aufwand ist negativ.
  verkauf: Cent;
  ertraege: Cent;
  bewertung: Cent;
  gebuehren: Cent;
  quellensteuer: Cent;
  /** Die fünf Werte darüber zusammen, vor den Steuern der Gesellschaft auf das Einkommen */
  ergebnis: Cent;
  // Änderungen für die Steuer, mit den Vorzeichen der Depotkorrekturen
  andereBewertung: Cent;
  vorabpauschalen: Cent;
  verrechneteVorabpauschalen: Cent;
  steuerfreierAktiengewinn: Cent;
  nichtAbziehbarerAktienverlust: Cent;
  /** Worauf bei einem Fonds die Teilfreistellung wirkt */
  fondsertrag: Cent;
  // Einbehaltene Steuern
  kapitalertragsteuer: Cent;
  solidaritaetszuschlag: Cent;
  auslandEinbehalten: Cent;
  auslandAnrechenbar: Cent;
}

export interface Depotzeile {
  text: string;
  betragCent: Cent;
}

export interface Depotschritt {
  art: Depotschrittart;
  datum: Tag;
  /** Änderung der Stückzahl, Abgang mit Minus. null: keine */
  menge: string | null;
  herkunft: Herkunft;
  /** Ergibt zusammen `ergebnis`. Leer, wenn es nichts zusammenzuzählen gibt. */
  rechenweg: Depotzeile[];
  ergebnis: Depotzeile;
  wirkung: Depotwirkung;
  buchungen: Buchungssatz[];
}

export type Depotwerte = Pick<Depotwirkung, "anschaffungskosten" | "handelsbilanz" | "steuerbilanz" | "ausgleichsposten">;
type Bestand = Depotwerte & { menge: string };

export interface Depotrechnung {
  name: string;
  art: Wertpapier["art"];
  zuordnung: Wertpapier["zuordnung"];
  /** Am 1. Januar. null: noch nicht im Depot */
  anfang: Bestand | null;
  /** Am 31.12., nach einem vollständigen Verkauf alles 0 */
  ende: Bestand;
  /** Am 31.12. null: nichts mehr da */
  kurswertCent: Cent | null;
  /** Nur Fonds: So viel Prozent von `fondsertrag` bleiben steuerfrei. `betragCent` hat das Vorzeichen der Depotkorrekturen. */
  teilfreistellung: { satzProzent: number; betragCent: Cent } | null;
  summe: Depotwirkung;
  schritte: Depotschritt[];
}

type Gemerkt = Omit<Depotwirkung, "verkauf" | "ertraege" | "bewertung" | "gebuehren" | "quellensteuer" | "ergebnis" | "kapitalertragsteuer" | "solidaritaetszuschlag">;

/** Bestände und steuerliche Summen vorher und nachher, das Ergebnis aus den Buchungssätzen des Schritts */
export function wirkungAus(w: Wertpapier, vorher: Gemerkt, nachher: Gemerkt, buchungen: readonly Buchungssatz[]): Depotwirkung {
  const k = depotkonten(w);
  const soll = (...konten: string[]): Cent => summe(buchungen.map((b) => (konten.includes(b.soll) ? b.betragCent : 0) - (konten.includes(b.haben) ? b.betragCent : 0)));
  const ergebnis = {
    verkauf: 0 - soll(k.gewinn, k.verlust),
    // Kryptowerte haben keinen laufenden Ertrag, ihr Ertragskonto ist das Gewinnkonto.
    ertraege: k.ertrag === k.gewinn ? 0 : 0 - soll(k.ertrag),
    bewertung: 0 - soll(k.abschreibung, k.zuschreibung),
    gebuehren: 0 - soll("4250"),
    quellensteuer: 0 - soll("4440", "4445"),
  };
  const aenderung = (feld: keyof Gemerkt): Cent => nachher[feld] - vorher[feld];
  return {
    anschaffungskosten: aenderung("anschaffungskosten"), handelsbilanz: aenderung("handelsbilanz"), steuerbilanz: aenderung("steuerbilanz"), ausgleichsposten: aenderung("ausgleichsposten"),
    ...ergebnis, ergebnis: summe(Object.values(ergebnis)),
    andereBewertung: aenderung("andereBewertung"), vorabpauschalen: aenderung("vorabpauschalen"), verrechneteVorabpauschalen: aenderung("verrechneteVorabpauschalen"),
    steuerfreierAktiengewinn: aenderung("steuerfreierAktiengewinn"), nichtAbziehbarerAktienverlust: aenderung("nichtAbziehbarerAktienverlust"), fondsertrag: aenderung("fondsertrag"),
    kapitalertragsteuer: soll("1400"), solidaritaetszuschlag: soll("1410"),
    auslandEinbehalten: aenderung("auslandEinbehalten"), auslandAnrechenbar: aenderung("auslandAnrechenbar"),
  };
}

export function zusammen(wirkungen: readonly Depotwirkung[]): Depotwirkung {
  const von = (feld: keyof Depotwirkung): Cent => summe(wirkungen.map((w) => w[feld]));
  return {
    anschaffungskosten: von("anschaffungskosten"), handelsbilanz: von("handelsbilanz"), steuerbilanz: von("steuerbilanz"), ausgleichsposten: von("ausgleichsposten"),
    verkauf: von("verkauf"), ertraege: von("ertraege"), bewertung: von("bewertung"), gebuehren: von("gebuehren"), quellensteuer: von("quellensteuer"), ergebnis: von("ergebnis"),
    andereBewertung: von("andereBewertung"), vorabpauschalen: von("vorabpauschalen"), verrechneteVorabpauschalen: von("verrechneteVorabpauschalen"),
    steuerfreierAktiengewinn: von("steuerfreierAktiengewinn"), nichtAbziehbarerAktienverlust: von("nichtAbziehbarerAktienverlust"), fondsertrag: von("fondsertrag"),
    kapitalertragsteuer: von("kapitalertragsteuer"), solidaritaetszuschlag: von("solidaritaetszuschlag"), auslandEinbehalten: von("auslandEinbehalten"), auslandAnrechenbar: von("auslandAnrechenbar"),
  };
}
