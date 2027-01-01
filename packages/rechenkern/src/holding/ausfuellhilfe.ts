import { type Cent, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import type { Holdingabschluss } from "./abschluss.ts";

export interface Eintragung {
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
  const eintrag = (vordruck: string, was: string, betragCent: Cent, zeile: string | null = null): Eintragung => ({ vordruck, was, betragCent, zeile });
  const d = depot?.korrekturen;
  const vordruckOffen = "Körperschaftsteuererklärung, Anlage offen";
  const ausDepot = d ? [
    eintrag("Anlage GK", "Andere Werte des Depots in der Steuerbilanz", d.andereBewertung),
    eintrag("Anlage GK", "Steuerfreier Gewinn mit Aktien im Depot", -d.steuerfreierAktiengewinn, abschnitt8b),
    eintrag("Anlage GK", "5 % dieses Gewinns, nicht abziehbar", d.nichtAbziehbarAktiengewinn, abschnitt8b),
    eintrag("Anlage GK", "Nicht abziehbarer Verlust mit Aktien im Depot", d.nichtAbziehbarerAktienverlust, abschnitt8b),
    eintrag(vordruckOffen, "Vorabpauschalen der Fonds", d.vorabpauschalen),
    eintrag(vordruckOffen, "Beim Verkauf von Fonds verrechnete Vorabpauschalen", d.verrechneteVorabpauschalen),
    eintrag(vordruckOffen, "Teilfreistellung der Fonds", d.teilfreistellung),
    eintrag("Anlage GK", "Ausländische Quellensteuer im Aufwand", steueraufwand.ausland ?? 0),
    ...depot.ausland.flatMap((a) => [
      eintrag(vordruckOffen, `Einkünfte aus ${a.land}, nach Kosten`, a.einkuenfteCent),
      eintrag(vordruckOffen, `Anrechenbare Quellensteuer aus ${a.land}, vor dem Höchstbetrag`, a.anrechenbarCent),
    ]),
    eintrag("GewSt 1 A", "Halbe Teilfreistellung der Fonds (§ 20 Abs. 5 InvStG)", g.teilfreistellungFonds ?? 0),
  ] : [];
  const alle = [
    eintrag("Anlage GK", "Jahresüberschuss oder Jahresfehlbetrag laut Bilanz", jahresergebnisCent),
    eintrag("Anlage GK", "Steuerfreie Dividenden", -k.steuerfreieDividenden, abschnitt8b),
    eintrag("Anlage GK", "5 % davon, nicht abziehbar", k.nichtAbziehbarDividenden, abschnitt8b),
    eintrag("Anlage GK", "Steuerfreier Gewinn aus Anteilsverkäufen, nach Verkaufskosten", -k.steuerfreierVerkaufsgewinn, abschnitt8b),
    eintrag("Anlage GK", "5 % dieses Gewinns, nicht abziehbar", k.nichtAbziehbarVerkaufsgewinn, abschnitt8b),
    eintrag("Anlage GK", "Nicht abziehbarer Verlust aus Anteilsverkäufen", k.nichtAbziehbarerVerkaufsverlust, abschnitt8b),
    eintrag("Anlage GK", "Nicht abziehbare Abschreibung auf Beteiligungen", k.nichtAbziehbareAbschreibung, abschnitt8b),
    eintrag("Anlage GK", `Körperschaftsteuer, Soli und Gewerbesteuer ${jahr} im Aufwand`, steueraufwand.laufendesJahr),
    eintrag("Anlage GK", "Körperschaftsteuer, Soli und Gewerbesteuer für Vorjahre im Aufwand", summe(Object.values(steueraufwand.vorjahre))),
    eintrag("Anlage GK", "Andere nicht abziehbare Kosten", k.nichtAbziehbareKosten),
    eintrag("Anlage GK", "Andere Abgrenzung in der Steuerbilanz (§ 5 Abs. 5 Satz 2 EStG)", k.andereAbgrenzung),
    eintrag("Anlage Verluste", "Verbleibender Verlustvortrag am Jahresende", k.verlustvortragJahresende),
    eintrag("Anlage WA", "Einbehaltene Kapitalertragsteuer", k.anrechenbareKapitalertragsteuer),
    eintrag("Anlage WA", "Einbehaltener Soli", k.anrechenbarerSolidaritaetszuschlag),
    eintrag("Anlage KSt 1 F", "Steuerliches Einlagekonto am Jahresende", steuerlichesEinlagekontoCent),
    eintrag("GewSt 1 A", "Gewinn aus Gewerbebetrieb", g.gewinn, belegt("gewerbesteuer", "gewinn")),
    eintrag("GewSt 1 A", "Kosten vor Beginn der Gewerbesteuer, dem Gewinn hinzugerechnet", g.kostenVorBeginn),
    eintrag("GewSt 1 A", "Hinzurechnung von Dividenden unter 15 %", g.hinzurechnungDividenden),
    eintrag("GewSt 1 A", "Hinzurechnung von Zinsen", g.hinzurechnungFinanzierung),
    eintrag("GewSt 1 A", "Abgezogener Gewerbeverlust aus Vorjahren", -g.verlustabzug),
    ...ausDepot,
  ];
  return alle.filter((e) => e.betragCent !== 0);
}
