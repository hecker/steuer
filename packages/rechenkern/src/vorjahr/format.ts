/** Die Vorjahrdatei: Werte aus dem Abschluss oder einer Steuererklärung des Vorjahres, jeder mit Datei und Seite. */
import type { Cent } from "../gemeinsam/geld.ts";

export const VORJAHR_FORMAT = "steuern-vorjahr/1";

export const VORJAHR_ARTEN = ["abschluss", "erklaerung"] as const;
export const ZIELE = ["gmbh", "holding"] as const;
export type Ziel = (typeof ZIELE)[number];

/** Gliederung nach § 266 HGB, gewählt nach dem Namen des Postens. Die gedruckten Nummern zählen oft anders. */
export const BILANZPOSTEN = {
  aktiva: ["A", "A.I", "A.II", "A.III", "B", "B.I", "B.II", "B.III", "B.IV", "C"],
  passiva: ["A", "A.I", "A.II", "A.III", "A.IV", "A.V", "B", "C", "D"],
} as const;
export type Bilanzseite = keyof typeof BILANZPOSTEN;

export const GUV_ARTEN = ["umsatz", "rohergebnis", "ertrag", "aufwand"] as const;

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const ABSCHLUSS_AUSSCHLUESSE = {
  entwurf: "Der Abschluss des Vorjahres ist nur ein Entwurf oder wird noch geändert.",
  geaendert: "Das Finanzamt hat für das Vorjahr andere Werte in der Bilanz angesetzt, oder sie wurden nach einer Prüfung geändert.",
  andereSteuerwerte: "Für das Vorjahr gibt es eine eigene Steuerbilanz oder Überleitung mit anderen Werten. Bei einer Holding nicht gemeint: kleine Beträge auf Konto 1600, die nur steuerlich schon abgezogen sind.",
  abweichendesWirtschaftsjahr: "Das Geschäftsjahr endete nicht am 31.12.",
  gerundet: "Die Beträge in Bilanz oder Kontenliste sind auf volle Euro gerundet.",
  ueberschuldet: "In der Bilanz steht ein „nicht durch Eigenkapital gedeckter Fehlbetrag“.",
  einlageOffen: "Stammkapital aus einer Kapitalerhöhung war noch nicht voll eingezahlt. Nicht gemeint ist offenes Stammkapital aus der Gründung: Das geht mit den Konten 1350 und 2005.",
  andereRuecklagen: "Es gibt Gewinnrücklagen, die keine gesetzliche Rücklage einer UG sind.",
  kontoImMinus: "Ein Bankkonto war am 31.12. im Minus.",
} as const;
export type AbschlussAusschluss = keyof typeof ABSCHLUSS_AUSSCHLUESSE;

export const ERKLAERUNG_AUSSCHLUESSE = {
  nichtAbgegeben: "Die Werte stammen aus einem Entwurf und nicht aus der Erklärung, die beim Finanzamt liegt.",
  zusammengefasst: "In den Zeilen stecken mehrere Betriebe, Personen oder Objekte zusammen.",
} as const;
export type ErklaerungAusschluss = keyof typeof ERKLAERUNG_AUSSCHLUESSE;

export const ANLAGEN = {
  euer: { name: "Anlage EÜR", thema: "euer" },
  "anlage-v": { name: "Anlage V", thema: "vermietung" },
  "anlage-n": { name: "Anlage N", thema: "anlage-n" },
  "anlage-kap": { name: "Anlage KAP", thema: "anlage-kap" },
} as const;
export type Vorjahresanlage = keyof typeof ANLAGEN;

/** Felder der Anlage N, in denen Tage, Kilometer oder die Steuerklasse stehen */
export const ANZAHLFELD = /^(steuerklasse|weg(Tage|Kilometer|Auto|Andere)\d|homeoffice(AndererPlatz|KeinPlatz)|verpflegung(Ueber8|AnAb|Voll))$/;

/** Ab wann eine Abweichung auffällt. Eigene Wahl dieses Programms, keine amtliche Grenze: Wann das Finanzamt nachfragt, ist nicht veröffentlicht. */
export const AUFFAELLIG = { mindestensCent: 50_000, mehrAlsProzent: 25, mindestensAnzahl: 10 } as const;
/** Die Anlage V nennt ganze Euro. Eine verteilte Reparatur darf deshalb etwas abweichen. */
export const RUNDUNG_REPARATUR_CENT = 200;

export interface Fundstelle { datei: string; seite: number }
export interface Fundwert { betrag: Cent; quelle: Fundstelle }

export interface AltesKonto extends Fundwert {
  /** Nummer und Name im alten Kontenplan */
  konto: string;
  name: string;
  /** Konto dieses Programms */
  ziel: string;
}
export interface Bilanzzeile extends Fundwert { posten: string; text: string; konten: AltesKonto[] }
export interface Guvzeile extends Fundwert { art: (typeof GUV_ARTEN)[number]; text: string }

/** Steht in einem Bescheid oder an anderer Stelle. Ohne Fundstelle gibt es nur die 0, mit Begründung. */
export interface Einzelwert { wert: number; quelle: Fundstelle | null; grund: string | null }
export const EINZELWERTE = {
  verlustvortragKoerperschaftsteuer: "Verlustvortrag Körperschaftsteuer",
  verlustvortragGewerbesteuer: "Verlustvortrag Gewerbesteuer",
  einlagekonto: "Steuerliches Einlagekonto",
  arbeitnehmer: "Arbeitnehmer im Durchschnitt",
  abgrenzungNurHandelsbilanz: "Konto 1600, steuerlich schon abgezogen",
} as const;
export type Einzelwertname = keyof typeof EINZELWERTE;

export interface Vorjahresabschluss {
  art: "abschluss";
  jahr: number;
  firma: string;
  rechtsform: "gmbh" | "ug";
  fuer: Ziel;
  bilanz: Record<Bilanzseite, { zeilen: Bilanzzeile[]; summe: Fundwert }>;
  guv: Guvzeile[];
  jahresergebnis: Fundwert;
  einstellungRuecklage: Fundwert | null;
  /** null: noch offen */
  weitere: Partial<Record<Einzelwertname, Einzelwert | null>>;
}

export interface Erklaerungszeile {
  schluessel: string;
  formular: string;
  zeile: number;
  kennzahl: string;
  text: string;
  /** Cent, bei `anzahl` Tage, Kilometer oder Steuerklasse */
  wert: number;
  anzahl: boolean;
  quelle: Fundstelle;
}
export interface Vorjahreserklaerung {
  art: "erklaerung";
  jahr: number;
  anlage: Vorjahresanlage;
  name: string;
  zeilen: Erklaerungszeile[];
}

export const VORJAHR_ABSCHLUSS_NICHT_UNTERSTUETZT: readonly string[] = [
  "PDF selbst lesen: Die Zahlen überträgt dein KI-Agent oder du. Das Programm prüft Summen und Zusammenhang, nicht das PDF",
  "Ein Konto, das im richtigen Posten steht, aber falsch zugeordnet ist. Geh die Zuordnung selbst durch",
  "Abschluss ohne Kontenliste oder ohne Gewinn- und Verlustrechnung",
  "Posten ohne Konto in diesem Programm, z. B. Grundstücke, latente Steuern, Sonderposten, Pensionen. Solche Fälle brechen ab",
  "Listen, die nicht in der Bilanz stehen: Anlagegüter, Darlehen, Rückstellungen und Beteiligungen einzeln. Das Programm nennt, was du noch brauchst",
  "Abschlüsse von Einzelunternehmen, Personengesellschaften, Vereinen und Gesellschaften, die weder zu „gmbh“ noch zu „holding“ passen",
];

export const VORJAHR_ERKLAERUNG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Andere Formulare als die Anlagen EÜR mit AVEÜR, V, N und KAP, z. B. Hauptvordruck, Vorsorgeaufwand, Kinder, Umsatzsteuer, Gewerbesteuer und Körperschaftsteuer",
  "Formulare aus Jahren, deren Zeilen dieses Programm nicht am Vordruck geprüft hat. Sie brechen ab",
  "Zeilen, die das Programm nicht kennt, z. B. Sonderabschreibung oder Investitionsabzugsbetrag. Auch sie brechen ab",
  "Anlage KAP-INV für Fonds in ausländischen Depots. Enthält die Datei des neuen Jahres solche Fonds, weist das Programm darauf hin",
  "Anlage V mit Kürzung wegen verbilligter Vermietung",
  "Summenprüfung bei den Anlagen N und KAP: Diese Vordrucke haben keine Summe über alle Zeilen. Übertragungsfehler fallen dort nicht auf",
  "Vorhersage, ob das Finanzamt nachfragt. Ab wann es das tut, ist nicht veröffentlicht",
];
