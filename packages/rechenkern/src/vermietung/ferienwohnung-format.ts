/** Der Abschnitt „ferienwohnung“ der Vermietungsdatei: eine ganze Wohnung, die tage- oder wochenweise an wechselnde Gäste vermietet wird */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Zuordnung } from "./format.ts";

/** Merkmale für ein Gewerbe. Nur „nein“ rechnet weiter (H 15.7 (2) EStH). */
export const GEWERBE_MERKMALE = {
  verpflegung: "Gäste bekommen Frühstück oder andere Mahlzeiten.",
  service: "Während des Aufenthalts wird geputzt, werden Betten gemacht oder die Gäste betreut, wie im Hotel oder in einer Pension. Endreinigung und frische Wäsche zur Anreise sind nicht gemeint.",
  rezeption: "Es ist ständig jemand für die Gäste da, wie an der Rezeption eines Hotels, oder die Wohnung wird wie ein Hotelzimmer jederzeit ohne Buchung vergeben.",
  wohnanlage: "Die Wohnung liegt mit vielen gleichartigen in einer Ferienanlage, und eine Organisation wirbt für alle und verwaltet sie wie ein Hotel.",
  betrieb: "Du vermietest so viele Unterkünfte, oder die Gäste wechseln so oft, dass du dafür eine Organisation wie eine Pension brauchst, z. B. ein Büro oder eigenes Personal.",
} as const;
export type GewerbeMerkmal = keyof typeof GEWERBE_MERKMALE;
export const MERKMAL_ANTWORTEN = ["nein", "ja", "unklar"] as const;

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const FERIENWOHNUNG_AUSSCHLUESSE = {
  auchLangfristig: "Die Wohnung war im selben Jahr auch auf Dauer an einen festen Mieter vermietet.",
  verbilligt: "Freunde, Angehörige oder andere Gäste haben weniger bezahlt als Fremde. Kostenlose Aufenthalte sind nicht gemeint, sie zählen als eigene Nutzung.",
  vorsteuerGebaeude: "Aus Kauf, Bau oder Umbau des Hauses wurde Vorsteuer abgezogen, oder das ist geplant.",
  wechsel: "Seit dem Kauf der Wohnung oder der Möbel hast du zwischen Kleinunternehmer und normaler Umsatzsteuer gewechselt.",
  moebelGebraucht: "Möbel oder Geräte, die noch abgeschrieben werden, hast du vorher privat genutzt oder geschenkt bekommen.",
  moebelAbgang: "Möbel oder Geräte, die noch abgeschrieben werden, wurden in diesem Jahr verkauft, weggeworfen oder privat mitgenommen.",
} as const;

export const SELBSTNUTZUNG_ARTEN = ["keine", "beschraenkt", "jederzeit", "unklar"] as const;
export type Selbstnutzung = (typeof SELBSTNUTZUNG_ARTEN)[number];
export const GEWINNABSICHT = ["positiv", "negativ", "offen"] as const;
export const FEWO_UMSATZSTEUER = ["kleinunternehmer", "regelbesteuert"] as const;
/** Für Gäste, für die ganze Wohnung oder für das ganze Haus */
export const FEWO_ZUORDNUNGEN = { gaeste: "vermietet", wohnung: "wohnung", haus: "gemeinsam" } as const satisfies Record<string, Zuordnung>;
export const FEWO_EINNAHMEN = ["miete", "garage", "umsatzsteuer-erstattet"] as const;
export const FEWO_KOSTEN = ["schuldzinsen", "finanzierung", "nicht-umgelegt", "sonstige", "umsatzsteuer-gezahlt"] as const;

export interface Moebel {
  text: string;
  angeschafft: Tag;
  /** Kosten, von denen abgeschrieben wird: bei Kleinunternehmern mit Umsatzsteuer, sonst ohne */
  kosten: Cent;
  netto: Cent;
  /** Vorsteuer, die in diesem Jahr bezahlt wurde, nur bei normaler Umsatzsteuer */
  vorsteuer: Cent;
  /** null: im Jahr des Kaufs ganz abgezogen */
  nutzungsdauerJahre: number | null;
  bisherAbgeschrieben: Cent;
  zuordnung: Zuordnung;
}

export interface Ferienwohnung {
  /** Frühstück oder Reinigung beim einzelnen Zimmer, sonst leer */
  nebenleistungen: GewerbeMerkmal[];
  umsatzsteuer: (typeof FEWO_UMSATZSTEUER)[number];
  selbstnutzung: Selbstnutzung;
  tage: { vermietet: number; selbst: number; leer: number; gesamt: number };
  /** nur bei „beschraenkt“ */
  vorbehalten: number | null;
  /** Teil der Kosten, der zur Vermietung gehört */
  zeitanteil: { zaehler: number; nenner: number };
  /** Zusammenhängende Jahre bis zu diesem Jahr. Leer: ortsübliche Tage nicht bekannt */
  auslastung: { jahr: number; vermietet: number; ortsueblich: number }[];
  gewinnabsicht: (typeof GEWINNABSICHT)[number] | null;
  /** null, wenn die Wohnung auch selbst genutzt wird */
  nachweise: { vermittlerSchliesstAus: boolean; inDerNaehe: boolean; andereFerienwohnung: boolean } | null;
  moebel: Moebel[];
  /** Was in den Einnahmen und Ausgaben an Umsatzsteuer steckt. Bei Kleinunternehmern 0 */
  enthalten: { vereinnahmt: Cent; vorsteuer: Cent };
}
