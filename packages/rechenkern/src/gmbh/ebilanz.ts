import type { Buchhaltung } from "../buchungen/format.ts";
import { schreibeEBilanz } from "../ebilanz/datei.ts";
import type { Tag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { summe } from "../gemeinsam/geld.ts";
import type { Saldo } from "../holding/abschluss.ts";
import type { Gmbhabschluss } from "./abschluss.ts";
import type { Abschlussangaben } from "./format.ts";

export const E_BILANZ_HINWEIS_GMBH = "Bitte selbst prüfen: Der Anlagenspiegel kennt nur Anlagen aus der Buchungsdatei. Was ganz abgeschrieben, aber noch da ist, muss dort auch stehen, sonst sind Anschaffungskosten und Abschreibungen zu niedrig. Die Buchungsdatei trennt nicht ab: Gehalt an Gesellschafter, die die Geschäfte führen, auch ihre Firmenwagen, Kfz-Steuer, Miete an Gesellschafter und offene Rechnungen mit ihnen. Offene Löhne, Lohnsteuer und Sozialabgaben stehen zusammen bei den übrigen Schulden. Die E-Bilanz hat dafür jeweils eigene Felder.";

/** Das Geld steht im Hauptbuch auf einem Konto. Die E-Bilanz verlangt jedes Geldkonto einzeln, als 1501, 1502 und so weiter. */
function einzelneGeldkonten(a: Abschlussangaben, salden: readonly Saldo[]): { salden: Saldo[]; art: Map<string, string> } {
  const ohneArt = a.geldkonten.filter((k) => k.art === null);
  if (ohneArt.length > 0) throw new SteuernFehler(ohneArt.map((k) => `E-Bilanz: Bei „${k.name}“ in „geldkonten“ fehlt „art“: bank, kasse oder andere.`));
  const konten = a.geldkonten.map((k, i) => ({ konto: String(1501 + i), name: k.name, saldoCent: k.jahresende, art: k.art ?? "" }));
  if (konten.length > 99) throw new SteuernFehler("E-Bilanz: Mehr als 99 Geldkonten werden nicht unterstützt.");
  return {
    salden: salden.flatMap((s) => (s.konto === "1500" ? konten.filter((k) => k.saldoCent !== 0).map(({ konto, name, saldoCent }) => ({ konto, name, saldoCent })) : [s])),
    art: new Map(konten.map((k) => [k.konto, k.art])),
  };
}

const ARTEN: Readonly<Record<string, string>> = { bank: "Bank", kasse: "Kasse", andere: "andere" };

/** E-Bilanz einer kleinen GmbH oder UG mit laufendem Geschäft */
export function erstelleGmbhEBilanz({ firma }: Buchhaltung, a: Abschlussangaben, abschluss: Gmbhabschluss, erstellt: Tag): string {
  if (a.gruendung) throw new SteuernFehler("Die E-Bilanz-Datei für das Gründungsjahr wird nicht unterstützt: Zeitraum, fehlendes Vorjahr und Eröffnungsbilanz brauchen eigene Felder. Die Konten gibt --saldenliste aus.");
  const angaben = a.ebilanz;
  if (!angaben) throw new SteuernFehler("Für die E-Bilanz fehlt der Abschnitt „ebilanz“ in der Abschlussdatei: Steuernummer, Adresse, Geschäftstätigkeit und Beginn des Vorjahres. Ein Beispiel steht in docs/abschlussdatei.md.");
  if (firma.steuernummer && firma.steuernummer !== angaben.steuernummer) throw new SteuernFehler("E-Bilanz: Die Steuernummer in der Abschlussdatei ist eine andere als in der Buchungsdatei.");
  if (abschluss.saldenliste.some((s) => s.konto === "7000")) {
    const offen = a.darlehen.filter((d) => d.art === "gesellschafter" && d.zinsen === null).map((d) => `E-Bilanz: Beim Darlehen „${d.name}“ fehlt „zinsen“: So viel Zinsen bekam der Gesellschafter für dieses Jahr, "0,00" bei keinen. Dazu „ueber25Prozent“: true, wenn er mehr als 25 % der Anteile hält oder einer solchen Person nahesteht.`);
    if (offen.length > 0) throw new SteuernFehler(offen);
  }
  const geld = einzelneGeldkonten(a, abschluss.saldenliste);
  const s = abschluss.anlagenspiegel;
  return schreibeEBilanz({
    jahr: a.jahr, name: firma.name, rechtsform: firma.rechtsform, angaben,
    salden: geld.salden,
    position: ({ konto, saldoCent }, w) => {
      const art = geld.art.get(konto);
      if (art !== undefined) return w.kontenGmbh[`1500 ${ARTEN[art]}`];
      if (konto === "7630") return w.kontenGmbh[saldoCent > 0 ? "7630 Aufwand" : "7630 Ertrag"];
      return w.kontenGmbh[konto];
    },
    anlagen: (p) => {
      for (const [position, cent] of [
        ["grossCost.beginning", s.anschaffungskostenAnfangCent], ["gross.addition", s.zugangCent], ["gross.release", s.abgangCent],
        ["accDepr.beginning", s.abschreibungAnfangCent], ["accDepr.DeprPeriod.regular", s.abschreibungJahrCent], ["accDepr.release", s.abschreibungAbgangCent],
      ] as const) if (cent !== 0) p.addiere(position, cent);
    },
    jahresergebnisCent: abschluss.jahresergebnisCent, einstellungRuecklageCent: abschluss.einstellungRuecklageCent, bilanzsummeCent: abschluss.bilanz.summeCent,
    // Eingefordertes Stammkapital erhöht das Eigenkapital ohne Gewinn. Andere Einlagen sind ausgeschlossen.
    vorjahr: a.vorjahr.salden, einlagenCent: a.einlagen?.eingefordert ?? 0, ausschuettungenCent: summe(a.ausschuettungen.map((x) => x.betrag)),
  }, erstellt);
}
