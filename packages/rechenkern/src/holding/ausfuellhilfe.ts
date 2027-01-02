import { type Cent, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import type { Holdingabschluss } from "./abschluss.ts";

export type Eintragungsschluessel =
  | "ergebnis" | "dividenden" | "dividendenPauschal" | "verkaufsgewinn" | "verkaufsgewinnPauschal" | "verkaufsverlust" | "abschreibung" | "steuernJahr" | "steuernVorjahre" | "nichtAbziehbar" | "abgrenzung"
  | "verlustvortrag" | "kapitalertragsteuer" | "solidaritaetszuschlag" | "einlagekonto"
  | "gewerbegewinn" | "gewerbeVorBeginn" | "gewerbeDividenden" | "gewerbeZinsen" | "gewerbeverlust"
  | "depotBewertung" | "depotAktiengewinn" | "depotAktiengewinnPauschal" | "depotAktienverlust" | "fondsVorabpauschalen" | "fondsVerrechnet" | "fondsTeilfreistellung"
  | "steuernAusland" | "auslandEinkuenfte" | "auslandSteuer" | "gewerbeTeilfreistellung";

export interface Eintragung {
  schluessel: Eintragungsschluessel;
  vordruck: string;
  was: string;
  betragCent: Cent;
  /** Zeile im Vordruck, nur wenn an der amtlichen Quelle geprüft. Sonst null: offen. */
  zeile: string | null;
}

type Zahlen = Pick<Holdingabschluss, "jahr" | "jahresergebnisCent" | "koerperschaftsteuer" | "gewerbesteuer" | "steueraufwand" | "steuerlichesEinlagekontoCent"> & { depot?: Holdingabschluss["depot"] };

/** Welche Zahl in welchen Vordruck gehört */
export function ausfuellhilfe({ jahr, jahresergebnisCent, koerperschaftsteuer: k, gewerbesteuer: g, steueraufwand, steuerlichesEinlagekontoCent, depot }: Zahlen): Eintragung[] {
  const belegt = (thema: string, schluessel: string): string | null => {
    const z = ladeWissen(thema, jahr).datei.zeilen[schluessel];
    return z?.status === "belegt" ? String(z.zeile) : null;
  };
  // Belegt ist nur der Abschnitt, nicht die einzelne Zeile.
  const abschnitt8b = belegt("koerperschaftsteuer", "paragraf8b") === null ? null : "Abschnitt § 8b, Zeilen 150 bis 195";
  const eintrag = (schluessel: Eintragungsschluessel, vordruck: string, was: string, betragCent: Cent, zeile: string | null = null): Eintragung => ({ schluessel, vordruck, was, betragCent, zeile });
  const d = depot?.korrekturen;
  const vordruckOffen = "Körperschaftsteuererklärung, Anlage offen";
  const ausDepot = d ? [
    eintrag("depotBewertung", "Anlage GK", "Andere Werte des Depots in der Steuerbilanz", d.andereBewertung),
    eintrag("depotAktiengewinn", "Anlage GK", "Steuerfreier Gewinn mit Aktien im Depot", -d.steuerfreierAktiengewinn, abschnitt8b),
    eintrag("depotAktiengewinnPauschal", "Anlage GK", "5 % dieses Gewinns, nicht abziehbar", d.nichtAbziehbarAktiengewinn, abschnitt8b),
    eintrag("depotAktienverlust", "Anlage GK", "Nicht abziehbarer Verlust mit Aktien im Depot", d.nichtAbziehbarerAktienverlust, abschnitt8b),
    eintrag("fondsVorabpauschalen", vordruckOffen, "Vorabpauschalen der Fonds", d.vorabpauschalen),
    eintrag("fondsVerrechnet", vordruckOffen, "Beim Verkauf von Fonds verrechnete Vorabpauschalen", d.verrechneteVorabpauschalen),
    eintrag("fondsTeilfreistellung", vordruckOffen, "Teilfreistellung der Fonds", d.teilfreistellung),
    eintrag("steuernAusland", "Anlage GK", "Ausländische Quellensteuer im Aufwand", steueraufwand.ausland ?? 0),
    ...depot.ausland.flatMap((a) => [
      eintrag("auslandEinkuenfte", vordruckOffen, `Einkünfte aus ${a.land}, nach Kosten`, a.einkuenfteCent),
      eintrag("auslandSteuer", vordruckOffen, `Anrechenbare Quellensteuer aus ${a.land}, vor dem Höchstbetrag`, a.anrechenbarCent),
    ]),
    eintrag("gewerbeTeilfreistellung", "GewSt 1 A", "Halbe Teilfreistellung der Fonds (§ 20 Abs. 5 InvStG)", g.teilfreistellungFonds ?? 0),
  ] : [];
  const alle = [
    eintrag("ergebnis", "Anlage GK", "Jahresüberschuss oder Jahresfehlbetrag laut Bilanz", jahresergebnisCent),
    eintrag("dividenden", "Anlage GK", "Steuerfreie Dividenden", -k.steuerfreieDividenden, abschnitt8b),
    eintrag("dividendenPauschal", "Anlage GK", "5 % davon, nicht abziehbar", k.nichtAbziehbarDividenden, abschnitt8b),
    eintrag("verkaufsgewinn", "Anlage GK", "Steuerfreier Gewinn aus Anteilsverkäufen, nach Verkaufskosten", -k.steuerfreierVerkaufsgewinn, abschnitt8b),
    eintrag("verkaufsgewinnPauschal", "Anlage GK", "5 % dieses Gewinns, nicht abziehbar", k.nichtAbziehbarVerkaufsgewinn, abschnitt8b),
    eintrag("verkaufsverlust", "Anlage GK", "Nicht abziehbarer Verlust aus Anteilsverkäufen", k.nichtAbziehbarerVerkaufsverlust, abschnitt8b),
    eintrag("abschreibung", "Anlage GK", "Nicht abziehbare Abschreibung auf Beteiligungen und Darlehen", k.nichtAbziehbareAbschreibung, abschnitt8b),
    eintrag("steuernJahr", "Anlage GK", `Körperschaftsteuer, Soli und Gewerbesteuer ${jahr} im Aufwand`, steueraufwand.laufendesJahr),
    eintrag("steuernVorjahre", "Anlage GK", "Körperschaftsteuer, Soli und Gewerbesteuer für Vorjahre im Aufwand", summe(Object.values(steueraufwand.vorjahre))),
    eintrag("nichtAbziehbar", "Anlage GK", "Andere nicht abziehbare Kosten", k.nichtAbziehbareKosten),
    eintrag("abgrenzung", "Anlage GK", "Andere Abgrenzung in der Steuerbilanz (§ 5 Abs. 5 Satz 2 EStG)", k.andereAbgrenzung),
    eintrag("verlustvortrag", "Anlage Verluste", "Verbleibender Verlustvortrag am Jahresende", k.verlustvortragJahresende),
    eintrag("kapitalertragsteuer", "Anlage WA", "Einbehaltene Kapitalertragsteuer", k.anrechenbareKapitalertragsteuer),
    eintrag("solidaritaetszuschlag", "Anlage WA", "Einbehaltener Soli", k.anrechenbarerSolidaritaetszuschlag),
    eintrag("einlagekonto", "Anlage KSt 1 F", "Steuerliches Einlagekonto am Jahresende", steuerlichesEinlagekontoCent),
    eintrag("gewerbegewinn", "GewSt 1 A", "Gewinn aus Gewerbebetrieb", g.gewinn, belegt("gewerbesteuer", "gewinn")),
    eintrag("gewerbeVorBeginn", "GewSt 1 A", "Kosten vor Beginn der Gewerbesteuer, dem Gewinn hinzugerechnet", g.kostenVorBeginn),
    eintrag("gewerbeDividenden", "GewSt 1 A", "Hinzurechnung von Dividenden unter 15 %", g.hinzurechnungDividenden),
    eintrag("gewerbeZinsen", "GewSt 1 A", "Hinzurechnung von Zinsen", g.hinzurechnungFinanzierung),
    eintrag("gewerbeverlust", "GewSt 1 A", "Abgezogener Gewerbeverlust aus Vorjahren", -g.verlustabzug),
    ...ausDepot,
  ];
  return alle.filter((e) => e.betragCent !== 0);
}
