import type { Rechtsform } from "../buchungen/format.ts";
import { tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { NICHT_EINGEFORDERT } from "../holding/einlagen.ts";
import { ugRegelnGelten } from "../holding/steuern.ts";
import type { Abschlussangaben, Darlehenswandlung } from "./format.ts";

const BERATUNG = "Bitte an eine Steuerberatung wenden.";

/** Alles, was für die neuen Anteile geleistet wird: Darlehen, gewandelte Zinsen und Geld */
export const geleistet = (w: Darlehenswandlung): Cent => w.darlehen + w.zinsen + (w.zuzahlung?.betrag ?? 0);

const wandlungen = (a: Abschlussangaben): Darlehenswandlung[] => a.darlehen.flatMap((d) => (d.wandlung ? [d.wandlung] : []));

/** Was über den Nennbetrag hinausgeht, ist Kapitalrücklage (§ 272 Abs. 2 Nr. 1 HGB). Nur dieser Teil erhöht das steuerliche Einlagekonto (§ 27 Abs. 1 Satz 1 KStG). */
export const wandlungsruecklage = (a: Abschlussangaben): Cent => summe(wandlungen(a).map((w) => geleistet(w) - w.stammkapital));
/** Mit dem neuen Stammkapital: So viel steigt das Eigenkapital ohne Gewinn. */
export const wandlungseinlage = (a: Abschlussangaben): Cent => summe(wandlungen(a).map(geleistet));

/** Fälle, in denen die Umwandlung nicht sicher zu buchen ist */
export function pruefeWandlungen(a: Abschlussangaben, rechtsform: Rechtsform): string[] {
  const alle = wandlungen(a);
  if (alle.length === 0) return [];
  const fehler: string[] = [];
  const nicht = (grund: string): void => { fehler.push(`wandlung: ${grund} ${BERATUNG}`); };
  if (a.gruendung) nicht("Eine Umwandlung im Jahr der Gründung wird nicht unterstützt.");
  if (a.einlagen || ["1350", NICHT_EINGEFORDERT].some((k) => (a.vorjahr.salden.get(k) ?? 0) !== 0)) nicht("Es ist noch Stammkapital offen. Zusammen mit einer Umwandlung wird das nicht unterstützt.");
  if (a.ausschuettungen.length > 0) nicht("Eine Ausschüttung im selben Jahr wie die Umwandlung wird nicht unterstützt.");
  const vorher = a.vorjahr.salden.get("2000") ?? 0;
  // Jede Eintragung zählt für sich: Spätere Erhöhungen heilen eine frühere nicht. Was am selben Tag eingetragen ist, gilt als eine Erhöhung.
  for (const tag of [...new Set(alle.map((w) => w.eintragung))].sort()) {
    const nachher = vorher + summe(alle.filter((w) => w.eintragung <= tag).map((w) => w.stammkapital));
    if (!ugRegelnGelten(rechtsform, nachher, a.jahr)) break;
    for (const w of alle.filter((x) => x.eintragung === tag && (x.zuzahlung?.betrag ?? 0) < x.stammkapital)) {
      nicht(`Eintragung am ${tagAlsText(tag)}: Das Stammkapital der UG beträgt danach ${alsText(nachher)}. Unter 25.000,00 € muss das neue Stammkapital von ${alsText(w.stammkapital)} ganz in Geld gezahlt sein, ein Darlehen reicht dafür nicht (§ 5a Abs. 2 GmbHG, BGH, Beschluss vom 19.04.2011, II ZB 25/10). Prüf Notarvertrag und Handelsregister und trag das Geld unter „zuzahlung“ ein.`);
    }
  }
  return fehler;
}

export interface Wandlungsbuchung { soll: string; haben: "2000" | "2010"; betragCent: Cent; text: string }

/** Zuerst deckt das Geld das neue Stammkapital, dann Darlehen und Zinsen. Der Rest geht in die Kapitalrücklage. */
export function wandlungsbuchungen(w: Darlehenswandlung, darlehenskonto: string): Wandlungsbuchung[] {
  let stammkapital = w.stammkapital;
  return ([["2330", w.zuzahlung?.betrag ?? 0, "Zuzahlung"], [darlehenskonto, w.darlehen, "Darlehen"], ["2200", w.zinsen, "Zinsen"]] as const).flatMap(([soll, betrag, was]) => {
    const nennbetrag = Math.min(betrag, stammkapital);
    stammkapital -= nennbetrag;
    return [
      { soll, haben: "2000" as const, betragCent: nennbetrag, text: `Umwandlung, ${was}: neues Stammkapital` },
      { soll, haben: "2010" as const, betragCent: betrag - nennbetrag, text: `Umwandlung, ${was}: Kapitalrücklage` },
    ].filter((b) => b.betragCent !== 0);
  });
}

/** Die Frage stellt sich ab der Auszahlung, nicht erst im Jahr der Umwandlung. */
function niedrigerZins(a: Abschlussangaben): string[] {
  const namen = a.darlehen.filter((d) => d.art === "wandeldarlehen" || d.wandlung !== null).map((d) => `„${d.name}“`);
  if (namen.length === 0) return [];
  return [`Offen bei ${namen.join(", ")}: War der Zins niedrig, weil der Geldgeber Anteile bekommen kann oder konnte? Dann kann ein Teil des Geldes schon seit der Auszahlung Kapitalrücklage sein, und die Kosten für Zinsen wären höher (§ 272 Abs. 2 Nr. 2 HGB). Ob das auch für einen einfachen Darlehensvertrag gilt, haben wir nicht amtlich gefunden. Das Programm rechnet ohne. Lass das klären.`];
}

export function wandlungshinweise(a: Abschlussangaben, rechtsform: Rechtsform): string[] {
  const alle = wandlungen(a);
  if (alle.length === 0) return niedrigerZins(a);
  const vorher = a.vorjahr.salden.get("2000") ?? 0;
  const nachher = vorher + summe(alle.map((w) => w.stammkapital));
  const zinsen = summe(alle.map((w) => w.zinsen));
  return [
    `Umwandlung in Anteile: ${alsText(wandlungseinlage(a))} sind jetzt Eigenkapital, davon ${alsText(nachher - vorher)} Stammkapital und ${alsText(wandlungsruecklage(a))} Kapitalrücklage (§ 272 Abs. 1 und 2 HGB). Ein Gewinn entsteht nicht, weil Darlehen und Zinsen voll werthaltig waren (H 8.9 KStH). Die Kapitalrücklage erhöht das steuerliche Einlagekonto (§ 27 KStG). Den Betrag muss das Finanzamt zum 31.12. feststellen.`,
    "Ein Abschlag oder eine Obergrenze beim Preis der Anteile ändert hier nichts. Er entscheidet nur, wie viel Stammkapital der Geldgeber bekommt.",
    ...niedrigerZins(a),
    ...(zinsen > 0 ? [`Gewandelte Zinsen von ${alsText(zinsen)}: Sie bleiben Betriebsausgaben, obwohl kein Geld geflossen ist. Steuer muss die Gesellschaft darauf in der Regel nicht einbehalten. Anders ist es bei Anleihen, die in viele gleiche Teile zerlegt sind (§ 43 Abs. 1 Nr. 2 EStG).`] : []),
    "Kosten für Notar und Handelsregister der Kapitalerhöhung sind Ausgaben dieses Jahres, sie kürzen nicht die Kapitalrücklage (§ 248 Abs. 1 Nr. 2 HGB). Kosten für die Übernahme der Anteile trägt der neue Gesellschafter. Zahlt sie die Gesellschaft, ist das eine verdeckte Gewinnausschüttung (H 8.5 KStH).",
    ...(rechtsform === "ug" && ugRegelnGelten(rechtsform, vorher, a.jahr) && !ugRegelnGelten(rechtsform, nachher, a.jahr) ? ["Das Stammkapital der UG hat 25.000,00 € erreicht. Ab jetzt muss sie keine gesetzliche Rücklage mehr bilden, auch wenn sie weiter UG heißt (§ 5a Abs. 5 GmbHG)."] : []),
    "Halten neue Gesellschafter mehr als 50 % der Anteile, können alte Verluste verloren sein. Dann beantworte „gesellschafterwechsel“ mit true (§ 8c KStG).",
  ];
}
