import type { Tag } from "../gemeinsam/datum.ts";
import type { Eigenheim } from "../denkmal/format.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Bundesland } from "../immobilienkauf/format.ts";
import type { Verlustangabe } from "./verluste.ts";

export const EST_FORMAT = "steuern-einkommensteuer/1";

/** „katholisch“: römisch-katholisch. „andere“: z. B. altkatholisch oder jüdisch */
export const RELIGIONSGEMEINSCHAFTEN = ["evangelisch", "katholisch", "andere"] as const;
export type Religionsgemeinschaft = (typeof RELIGIONSGEMEINSCHAFTEN)[number];

/** Fälle mit eigenen Regeln. Jede Frage braucht ein Ja oder Nein, „ja“ bricht ab. Bei einer gemeinsamen Erklärung gelten sie für beide. */
export const EST_AUSSCHLUESSE = {
  partnerGestorben: "Dein Ehe- oder Lebenspartner ist in diesem oder im letzten Jahr gestorben.",
  ehepaarGetrenntVeranlagt: "Ihr seid verheiratet oder verpartnert, habt in diesem Jahr zusammengelebt und wollt trotzdem zwei einzelne Erklärungen abgeben.",
  ausland: "Jemand von euch oder ein Kind hat nicht das ganze Jahr in Deutschland gewohnt, oder ihr hattet Einkünfte aus dem Ausland, die weder in der Auslandsdatei noch in der Datei zur Anlage KAP stehen.",
  rente: "Du hast eine Rente, Pension oder Leistung aus Riester oder betrieblicher Altersversorgung bekommen, die weder in einer Datei zur Anlage R noch in einer Datei zur Anlage N steht. Steuerfreie Renten der gesetzlichen Unfallversicherung zählen nicht.",
  kapitalOhneDatei: "Du hattest Zinsen, Dividenden oder Kursgewinne ohne Abzug von deutscher Steuer, und es gibt dafür keine Datei zur Anlage KAP.",
  weitereEinkuenfte: "Du hast privat GmbH-Anteile oder andere Dinge mit Gewinn oder Verlust verkauft, Unterhalt bekommen oder hattest weitere Einkünfte, die in keiner der Dateien stehen. Kryptowerte und Immobilien stehen in ihren eigenen Dateien.",
  weitererBetrieb: "Eine Person hat zwei Betriebe oder zwei selbständige Tätigkeiten mit eigener Gewinnermittlung, ist an einer GbR, KG oder anderen Gemeinschaft beteiligt, für die es keine Feststellungsdatei gibt, oder betreibt Land- und Forstwirtschaft.",
  betriebsende: "Du hast den Betrieb oder einen Teil davon in diesem Jahr verkauft, verschenkt oder aufgegeben.",
  verluste: "Es gibt einen Verlust aus einem anderen Jahr, der hier abgezogen werden soll und nicht unter „verlustabzug“ steht. Ein Verlustvortrag in den Dateien zu Kapital oder Krypto zählt nicht.",
  alter: "Eine Person hatte spätestens am 1. Januar dieses Jahres ihren 64. Geburtstag, und bei ihr fehlt „geboren“ (Altersentlastungsbetrag). Steht „geboren“ dort, ist die Antwort false.",
  ohneRentenversicherung: "Du bist Beamter, Richter oder Soldat, Vorstand einer AG oder beherrschender Geschäftsführer einer GmbH, oder dein Lohn ist aus anderen Gründen frei von der Rentenversicherung. Ein Minijob zählt nicht, und auch nicht, wer das ganze Jahr im Ruhestand war oder nur wegen einer vollen Altersrente keine Beiträge mehr zahlt.",
  parteispenden: "Du hast in das Vermögen einer Stiftung oder an Empfänger im Ausland gespendet, aus einem früheren Jahr ist noch ein Spendenbetrag übrig, oder du hast an eine Partei oder Wählervereinigung gezahlt, und es steht nicht in dieser Datei im Abschnitt „parteispenden“.",
  riester: "Jemand von euch zahlt in einen Riester-Vertrag oder ein Altersvorsorgedepot ein, und es gibt dafür keine Datei zur Anlage AV.",
  kuenstlersozialkasse: "Du bist über die Künstlersozialkasse versichert.",
  vorausgezahlt: "Du hast Beiträge zur Kranken- oder Pflegeversicherung für spätere Jahre im Voraus gezahlt.",
  weitereSonderausgaben: "Du willst Kosten für eine eigene erste Ausbildung, Unterhalt an geschiedene Partner oder Versorgungsleistungen absetzen.",
  unterhalt: "Du willst Unterhalt an Angehörige absetzen, z. B. an Eltern oder an ein Kind, für das es kein Kindergeld mehr gibt.",
  besondereKinder: "Es geht um Enkel, oder ein Freibetrag für ein Kind wurde zwischen Eltern, Stief- oder Großeltern übertragen oder anders als je zur Hälfte aufgeteilt.",
  energetisch: "Du willst eine energetische Sanierung deines eigenen Hauses absetzen (§ 35c EStG).",
  steuerabzug: "Von deinen Einnahmen hat jemand Steuer einbehalten, die in keiner der Dateien steht, z. B. Bauabzugsteuer.",
  sonderregeln: "Du willst eine Sonderregel nutzen, z. B. für nicht entnommene Gewinne (§ 34a EStG) oder außerordentliche Einkünfte (§ 34 EStG).",
} as const;
export type EstAusschluss = keyof typeof EST_AUSSCHLUESSE;

export type Gewerbesteuerangabe =
  /** Werte aus den Bescheiden */
  | { art: "bescheid"; messbetrag: Cent; zuZahlen: Cent }
  /** Bescheide fehlen noch, aus Gewinn und Hebesatz geschätzt */
  | { art: "hebesatz"; hebesatz: number }
  /** Bescheide fehlen noch, aus der angehängten Gewerbesteuerdatei gerechnet */
  | { art: "datei" };

export const KRANKENVERSICHERUNGEN = ["arbeitnehmer", "gesetzlich", "privat"] as const;
export interface Krankenversicherung {
  /** arbeitnehmer: gesetzlich, der Arbeitgeber führt den Beitrag ab. gesetzlich: selbst gezahlt. */
  art: (typeof KRANKENVERSICHERUNGEN)[number];
  /** privat: nur der Teil für den Basisschutz */
  beitraege: Cent;
  erstattet: Cent;
  /** Steuerfreier Zuschuss des Arbeitgebers, mindert den Basisschutz */
  zuschuss: Cent;
  /** Nur gesetzlich: Der Beitrag schließt einen Anspruch auf Krankengeld ein. */
  krankengeld: boolean;
  wahlleistungen: Cent;
}

export const GEHBEHINDERUNGEN = ["nein", "G", "aG"] as const;
export interface Behinderung {
  /** 0, wenn nur „hilflosOderBlind“ festgestellt ist */
  grad: number;
  merkzeichen: (typeof GEHBEHINDERUNGEN)[number];
  hilflosOderBlind: boolean;
}

export interface EstPerson {
  name: string;
  /** Für den Altersentlastungsbetrag. Pflicht mit Rente oder Pension und für alle, die vor dem Steuerjahr 64 wurden */
  geboren: Tag | null;
  kirchensteuerpflichtig: boolean;
  /** Alter und Jahr passen zur Aktivrente, die Antwort fehlt aber. Nur bei Lohn aus einem Job ist sie nötig. */
  aktivrenteUnbeantwortet: boolean;
  /** Freiwillig. Nur bei Paaren mit einem Kirchenmitglied und Kapitalerträgen entscheidet es mit, was günstiger ist. */
  kirche: {
    land: Bundesland;
    gemeinschaft: Religionsgemeinschaft;
    badWimpfen: boolean;
    /** Ehe und Kirche galten das ganze Jahr. null: nicht beantwortet */
    ganzesJahr: boolean | null;
    /** Jemand von beiden zahlt Beiträge an eine Religionsgemeinschaft ohne Kirchensteuer. null: nicht beantwortet */
    beitraege: boolean | null;
  } | null;
  /** Welche Dateien mit --anlage dazugehören */
  anlagen: {
    /** Name der Firma in der Buchungsdatei */
    betrieb: string | null;
    lohn: boolean;
    kapital: boolean;
    krypto: boolean;
    /** Fehlt das Feld, gibt es keine Immobilienverkaufsdatei. */
    immobilienverkauf: boolean;
    /** Fehlt das Feld, gibt es keine Datei zur Anlage R. */
    rente: boolean;
    /** „objekt“ aus jeder Vermietungsdatei. Gehört es beiden, steht es bei beiden. */
    vermietung: string[];
    /** „name“ aus jeder Feststellungsdatei, z. B. einer GbR. Fehlt das Feld, gibt es keine. */
    beteiligungen: string[];
  };
  /** Elterngeld, Arbeitslosengeld, Krankengeld und Ähnliches, soweit es nicht auf der Lohnsteuerbescheinigung steht */
  lohnersatz: Cent;
  altersvorsorge: { arbeitnehmeranteil: Cent; arbeitgeberanteil: Cent; gesetzlicheRente: Cent; versorgungswerk: Cent; basisrente: Cent };
  krankenversicherung: Krankenversicherung;
  pflegeversicherung: { beitraege: Cent; erstattet: Cent; zuschuss: Cent };
  /** Andere übernehmen Krankheitskosten oder zahlen steuerfrei mit (§ 10 Abs. 4 Satz 2 EStG) */
  krankheitskostenAnspruch: boolean;
  weitereVorsorge: { arbeitslosigkeit: Cent; erwerbsunfaehigkeit: Cent; unfallHaftpflichtRisikoleben: Cent };
  behinderung: Behinderung | null;
  hinterbliebenenPauschbetrag: boolean;
  /** null bei Freiberuflern und ohne Betrieb */
  gewerbesteuer: Gewerbesteuerangabe | null;
}

export const GRUENDE_AB_18 = ["ausbildung", "arbeitslos", "behinderung"] as const;
export interface EstKind {
  name: string;
  geboren: Tag;
  /** Monate mit Anspruch auf Kindergeld */
  monate: number;
  grundAb18: (typeof GRUENDE_AB_18)[number] | null;
  /** voll: gemeinsames Kind bei gemeinsamer Erklärung, oder der andere Elternteil ist tot oder lebt im Ausland. Sonst halb. */
  freibetraege: "voll" | "halb";
  /** Monate, in denen das Kind bei dir wohnte und sonst kein Erwachsener */
  monateAlleinerziehend: number;
  betreuungskosten: Cent;
  schulgeld: Cent;
  /** Monate, in denen das volljährige Kind in Ausbildung war und auswärts wohnte */
  monateAuswaerts: number;
  krankenversicherung: { kranken: Cent; pflege: Cent };
  behinderung: Behinderung | null;
}

export const BELASTUNGEN = ["krankheit", "pflege", "behinderung", "sonstige"] as const;
export interface Belastung { art: (typeof BELASTUNGEN)[number]; aufwendungen: Cent; erstattet: Cent }

export interface Pflege {
  /** 5 zählt wie 4 */
  pflegegrad: number;
  /** Merkzeichen H */
  hilflos: boolean;
  /** Alle, die unbezahlt pflegen, mit dir */
  pflegende: number;
}

/** Steht im Abschnitt „parteispenden“ selbst, nicht unter „ausschluss“ */
export const PARTEISPENDEN_AUSSCHLUESSE = {
  ausgeschlosseneParteien: "Geld ging an eine Partei, die das Bundesverfassungsgericht von der staatlichen Finanzierung ausgeschlossen hat. Das senkt die Steuer nicht (§ 34g Satz 1 Nr. 1, § 10b Abs. 2 EStG).",
} as const;

export interface Einkommensteuerangaben {
  jahr: number;
  veranlagung: "einzeln" | "zusammen";
  personen: EstPerson[];
  /** Antwort auf die Nachfrage, ob eine Wohnung doppelt angehängt ist: Namen aus Vermietungs- und Feststellungsdatei, die verschiedene Wohnungen sind. Darf fehlen. */
  verschiedeneWohnungen: string[];
  kinder: EstKind[];
  /** An gemeinnützige Empfänger im Inland, ohne Parteien und Wählervereinigungen */
  spenden: Cent;
  /** Spenden und Mitgliedsbeiträge von allen Personen zusammen. null: Der Abschnitt fehlt. */
  parteispenden: { parteien: Cent; waehlervereinigungen: Cent } | null;
  kirchensteuer: { gezahlt: Cent; erstattet: Cent };
  belastungen: Belastung[];
  pflege: Pflege[];
  /** Nur Arbeitskosten, mit Rechnung und überwiesen */
  haushalt: { minijob: Cent; dienste: Cent; handwerker: Cent };
  vorauszahlungen: { einkommensteuer: Cent; solidaritaetszuschlag: Cent };
  /** Selbst bewohntes Denkmal oder Haus im Sanierungsgebiet (§ 10f EStG). Der Abschnitt darf fehlen. */
  denkmal: Eigenheim[];
  /** Verluste aus anderen Jahren (§ 10d EStG). null: Der Abschnitt fehlt. */
  verlustabzug: Verlustangabe | null;
}
