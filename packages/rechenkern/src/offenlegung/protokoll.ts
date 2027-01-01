/** Vorlage für Feststellung und Gewinnverwendung (§§ 29, 42a, 46 bis 48 GmbHG). Sie geht nicht an das Unternehmensregister. */
import { verteilbar, verteilbarText } from "../gemeinsam/ausschuettbar.ts";
import { tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import type { Offenlegungsdatei } from "./format.ts";

export interface Ergebnisverwendung {
  jahresergebnisCent: Cent;
  vortragCent: Cent;
  /** Nur UG, steht schon in der Bilanz */
  gesetzlicheRuecklageCent: Cent;
  /** seit dem Ende des Geschäftsjahres, steht in der Bilanz noch im Vortrag */
  schonAusgeschuettetCent: Cent;
  ausschuettungCent: Cent;
  neuerVortragCent: Cent;
  /** je Gesellschafter, nach Anteilen (§ 29 Abs. 3 GmbHG) */
  verteilung: { name: string; betragCent: Cent }[];
}

export interface Abschlusszahlen { bilanzsummeCent: Cent; jahresergebnisCent: Cent; vortragCent: Cent; gesetzlicheRuecklageCent: Cent; stammkapitalCent: Cent }

export function ergebnisverwendung(d: Offenlegungsdatei, z: Abschlusszahlen): Ergebnisverwendung | null {
  if (!d.beschluss) return null;
  const { gesellschafter, ausschuettung } = d.beschluss;
  const anteile = summe(gesellschafter.map((g) => g.anteil));
  if (anteile !== z.stammkapitalCent) {
    throw new SteuernFehler(`Die Anteile der Gesellschafter ergeben ${alsText(anteile)}, das Stammkapital ist ${alsText(z.stammkapitalCent)}. Trag alle Gesellschafter mit ihrem Anteil am Stammkapital ein. Hält die Gesellschaft eigene Anteile, wird das nicht unterstützt.`);
  }
  const ungerade = gesellschafter.find((g) => g.anteil % 100 !== 0);
  if (ungerade) throw new SteuernFehler(`Der Anteil von ${ungerade.name} muss auf volle Euro lauten (§ 5 Abs. 2 GmbHG).`);
  const stand = { jahresergebnis: z.jahresergebnisCent, vortrag: z.vortragCent, gesetzlicheRuecklage: z.gesetzlicheRuecklageCent, schonAusgeschuettet: d.beschluss.fruehereAusschuettungen };
  const verfuegbar = verteilbar(stand);
  if (ausschuettung > Math.max(verfuegbar, 0)) throw new SteuernFehler(`${verteilbarText(stand)} Rücklagen auflösen wird nicht unterstützt.`);
  const verteilung = ausschuettung === 0 ? [] : gesellschafter.map((g) => ({ name: g.name, betragCent: anteil(ausschuettung, g.anteil, anteile) }));
  if (ausschuettung > 0 && gesellschafter.some((g) => (BigInt(ausschuettung) * BigInt(g.anteil)) % BigInt(anteile) !== 0n)) {
    throw new SteuernFehler("Die Ausschüttung lässt sich nicht auf den Cent genau nach Anteilen verteilen. Bitte einen Betrag wählen, der aufgeht.");
  }
  return {
    jahresergebnisCent: z.jahresergebnisCent, vortragCent: z.vortragCent, gesetzlicheRuecklageCent: z.gesetzlicheRuecklageCent,
    schonAusgeschuettetCent: stand.schonAusgeschuettet, ausschuettungCent: ausschuettung, neuerVortragCent: verfuegbar - ausschuettung, verteilung,
  };
}

export const stimmen = (anteil: Cent): string => String(anteil / 100).replace(/\B(?=(\d{3})+$)/g, ".");
const ergebnisname = (cent: Cent): string => (cent < 0 ? "Jahresfehlbetrag" : "Jahresüberschuss");
export const person = (g: { name: string; vertretenDurch: string | null }): string => `${g.name}${g.vertretenDurch ? `, vertreten durch ${g.vertretenDurch}` : ""}`;
export const ABSTIMMUNG = "Ja-Stimmen: [Zahl]   Nein-Stimmen: [Zahl]   Enthaltungen: [Zahl]   Ergebnis: [angenommen oder abgelehnt]";

export function protokollText(d: Offenlegungsdatei, z: Abschlusszahlen, v: Ergebnisverwendung): string {
  const b = d.beschluss;
  if (!b) throw new SteuernFehler("Interner Fehler: Protokoll ohne Beschluss.");
  const am = d.festgestelltAm ? tagAlsText(d.festgestelltAm) : "[TT.MM.JJJJ]";
  const allein = b.gesellschafter.length === 1;
  const betrag = (text: string, cent: Cent): string => `- ${text}: ${alsText(cent)}`;
  const abstimmung = allein ? [] : ["", ABSTIMMUNG];
  return [
    allein ? "Niederschrift über einen Gesellschafterbeschluss" : "Niederschrift über die Gesellschafterversammlung",
    "",
    `Gesellschaft: ${d.firma}, Sitz ${d.sitz}`,
    `Handelsregister: ${d.registergericht}, ${d.registernummer}`,
    `Ort und Tag: ${b.ort}, ${am}`,
    ...(allein
      ? [`Alleiniger Gesellschafter: ${person(b.gesellschafter[0] ?? { name: "", vertretenDurch: null })}`, "", "Der alleinige Gesellschafter hält alle Geschäftsanteile. Er hält eine Gesellschafterversammlung ab, verzichtet auf Form und Frist der Einberufung und beschließt:"]
      : [
        "Leitung der Versammlung: [Name]", "", "Anwesend oder vertreten:",
        ...b.gesellschafter.map((g) => `- ${person(g)}: Anteil ${alsText(g.anteil)}, ${stimmen(g.anteil)} Stimmen`),
        "", `Alle Gesellschafter sind anwesend oder vertreten und verzichten auf Form und Frist der Einberufung.${b.gesellschafter.some((g) => g.vertretenDurch !== null) ? " Nötige Vollmachten liegen in Textform vor." : ""}`,
      ]),
    "", "1. Jahresabschluss",
    `Der Jahresabschluss zum 31.12.${d.jahr} mit einer Bilanzsumme von ${alsText(z.bilanzsummeCent)} und einem ${ergebnisname(z.jahresergebnisCent)} von ${alsText(Math.abs(z.jahresergebnisCent))} wird festgestellt.`,
    ...abstimmung,
    "", "2. Verwendung des Ergebnisses",
    "Das Ergebnis wird so verwendet:",
    betrag(ergebnisname(v.jahresergebnisCent), v.jahresergebnisCent),
    ...(v.vortragCent === 0 ? [] : [betrag(v.vortragCent < 0 ? "Verlustvortrag" : "Gewinnvortrag", v.vortragCent)]),
    ...(v.gesetzlicheRuecklageCent === 0 ? [] : [betrag("Gesetzliche Rücklage nach § 5a Abs. 3 GmbHG", -v.gesetzlicheRuecklageCent)]),
    ...(v.schonAusgeschuettetCent === 0 ? [] : [betrag(`Seit dem 31.12.${d.jahr} schon ausgeschüttet`, -v.schonAusgeschuettetCent)]),
    ...(v.ausschuettungCent === 0 ? [] : [betrag("Ausschüttung", -v.ausschuettungCent)]),
    betrag("Vortrag auf neue Rechnung", v.neuerVortragCent),
    ...(b.auszahlungAm === null ? [] : [
      `Die Ausschüttung wird am ${tagAlsText(b.auszahlungAm)} ausgezahlt, vermindert um einzubehaltende Steuern${allein ? "." : ". Auf die Gesellschafter entfallen vor Steuern:"}`,
      ...(allein ? [] : v.verteilung.map((x) => betrag(x.name, x.betragCent))),
    ]),
    ...abstimmung,
    "", "",
    "______________________________",
    allein ? `${b.ort}, ${am}, Unterschrift des Gesellschafters` : `${b.ort}, ${am}, Unterschrift der Versammlungsleitung`,
    "",
  ].join("\n");
}
