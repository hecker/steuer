/** Häusliches Arbeitszimmer in der EÜR: Jahrespauschale oder Kosten nach Fläche und Zeit. */
import type { Buchhaltung, Firma } from "../buchungen/format.ts";
import { abziehbareVorsteuer } from "../buchungen/gemischt.ts";
import { jahrVon, monatVon, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { jahresabschreibung, linearerSatz } from "../vermietung/anlagev.ts";
import { type Raumausgabe, dasJahr, nurHaelfte, qm, schnitt, tageIn, zimmermonate } from "./anteil.ts";
import type { Arbeitsraum, Arbeitszimmer, Raumkosten } from "./format.ts";

export interface Arbeitszimmereintrag {
  abzug: Arbeitszimmer["abzug"];
  /** Jahrespauschale oder Kosten, in der EÜR abgezogen */
  abziehbarCent: Cent;
  /** Kosten, die neben der Jahrespauschale nur genannt werden */
  nichtAbziehbarCent: Cent;
  /** Im Abzug enthalten, für die Hinzurechnung bei der Gewerbesteuer */
  mieteCent: Cent;
  zinsenCent: Cent;
  /** Anteil je Raum oder Buchung */
  anteile: { id: string; betragCent: Cent }[];
  privatCent: Cent;
  rechenweg: string[];
}

/** Abschreibung des Gebäudes im Privatvermögen, nur bis 2025 (R 4.7 Abs. 2 Satz 4 EStR, § 8 EStDV) */
function raumabschreibung(r: Arbeitsraum, jahr: number, rechenweg: string[]): Cent {
  const g = r.gebaeude;
  const zeit = schnitt(dasJahr(jahr), r);
  if (g === null || zeit === null || r.flaeche === null || r.wohnflaeche === null) return 0;
  const satz = linearerSatz(ladeWissen("vermietung", jahr), g.fertigstellungsjahr);
  const monateVorher = (jahr - jahrVon(g.uebergang)) * 12 - monatVon(g.uebergang) + 1;
  const rest = g.kosten - jahresabschreibung(g.kosten, g.kosten, satz, monateVorher);
  const ganz = jahresabschreibung(g.kosten, rest, satz, 12);
  const teil = anteil(ganz, r.flaeche * tageIn(zeit), r.wohnflaeche * tageIn(dasJahr(jahr)));
  rechenweg.push(`${r.text}: Abschreibung der ganzen Wohnung ${alsText(ganz)} (${String(satz).replace(".", ",")} % von ${alsText(g.kosten)}${rest < g.kosten && ganz === rest ? ", höchstens der Rest" : ""}), davon ${qm(r.flaeche)} von ${qm(r.wohnflaeche)} und ${tageIn(zeit)} von ${tageIn(dasJahr(jahr))} Tagen = ${alsText(teil)}`);
  return teil;
}

/** `bezahlt`: Ausgaben für das Zimmer, die in diesem Jahr zählen, mit ihrem Anteil ohne abziehbare Vorsteuer */
export function berechneArbeitszimmer(b: Buchhaltung, bezahlt: readonly { buchung: Raumausgabe; kostenCent: Cent }[], wissen: Wissen): Arbeitszimmereintrag | null {
  const zimmer = b.arbeitszimmer;
  if (!zimmer) return null;
  const rechenweg: string[] = [];
  const kosten = bezahlt.map(({ buchung, kostenCent }) => ({ id: buchung.id, betragCent: kostenCent }));
  const von = (art: Raumkosten["kosten"]): Cent => summe(bezahlt.filter((x) => x.buchung.arbeitszimmer.kosten === art).map((x) => x.kostenCent));
  for (const { buchung: x, kostenCent } of bezahlt) rechenweg.push(beschreibe(b.firma, x, kostenCent, zimmer));
  const privatCent = summe(bezahlt.map(({ buchung: x, kostenCent }) => x.netto + x.steuer - kostenCent - abziehbareVorsteuer(b.firma, x)));
  if (zimmer.abzug === "jahrespauschale") {
    const jeMonat = wissen.wert("arbeitszimmerJeMonat");
    const monate = [...zimmermonate(zimmer, b.jahr).values()];
    const anteile = zimmer.raeume.map((r) => ({ id: r.id, betragCent: monate.filter((id) => id === r.id).length * jeMonat })).filter((x) => x.betragCent !== 0);
    const abziehbarCent = wissen.wert("arbeitszimmerJahr") - (12 - monate.length) * jeMonat;
    return {
      abzug: zimmer.abzug, abziehbarCent, nichtAbziehbarCent: summe(kosten.map((x) => x.betragCent)), mieteCent: 0, zinsenCent: 0, anteile, privatCent,
      rechenweg: [`Jahrespauschale ${alsText(wissen.wert("arbeitszimmerJahr"))}${monate.length === 12 ? "" : `, minus ${12 - monate.length} volle Monate ohne Mittelpunkt im Zimmer × ${alsText(jeMonat)} = ${alsText(abziehbarCent)}`}`, ...rechenweg],
    };
  }
  const afa = zimmer.raeume.map((r) => ({ id: r.id, betragCent: raumabschreibung(r, b.jahr, rechenweg) })).filter((x) => x.betragCent !== 0);
  const anteile = [...kosten, ...afa];
  return { abzug: zimmer.abzug, abziehbarCent: summe(anteile.map((x) => x.betragCent)), nichtAbziehbarCent: 0, mieteCent: von("miete"), zinsenCent: von("zinsen"), anteile, privatCent, rechenweg };
}

function beschreibe(firma: Firma, x: Raumausgabe, kostenCent: Cent, zimmer: Arbeitszimmer): string {
  const r = zimmer.raeume.find((y) => y.id === x.arbeitszimmer.raum);
  const vorsteuer = abziehbareVorsteuer(firma, x);
  const z = x.arbeitszimmer.zeitraum;
  const gemeinsam = z && r ? schnitt(z, r) : null;
  const wie = !z || !r || gemeinsam === null ? "nur für das Zimmer, ganz" : `${qm(r.flaeche ?? 0)} von ${qm(r.wohnflaeche ?? 0)}${nurHaelfte(r, x.arbeitszimmer) ? ", bei zwei Mietern höchstens die Hälfte" : ""}${tageIn(gemeinsam) === tageIn(z) ? "" : ` und ${tageIn(gemeinsam)} von ${tageIn(z)} Tagen (${tagAlsText(gemeinsam.von)} bis ${tagAlsText(gemeinsam.bis)})`}`;
  return `${x.text}: ${alsText(x.netto + x.steuer)}, ${wie} = ${alsText(kostenCent + vorsteuer)}${vorsteuer === 0 ? "" : `, davon ${alsText(vorsteuer)} Vorsteuer`}`;
}
