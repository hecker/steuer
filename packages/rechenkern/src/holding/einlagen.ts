import { type Tag, frueherer, jahrVon, plusMonate, tag } from "../gemeinsam/datum.ts";
import { type Cent, alsText, prozent, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import type { Gruendung } from "./gruendung.ts";
import { type Journal, PROGRAMM } from "./konten.ts";
import type { HoldingLeser } from "./lesen.ts";

/** Eingefordert, aber noch nicht gezahlt: Forderung gegen die Gesellschafter (§ 272 Abs. 1 Satz 3 HGB) */
export const EINLAGENFORDERUNG = "1350";
/** Noch nicht eingefordert: offen vom gezeichneten Kapital abgesetzt, deshalb mit negativem Saldo (§ 272 Abs. 1 Satz 2 HGB) */
export const NICHT_EINGEFORDERT = "2005";

export const NUR_NEGATIV = "Konto 2005 (nicht eingeforderte Einlagen) steht mit Minus, z. B. \"-12500,00\". Es wird vom Stammkapital auf 2000 abgezogen.";

/** Was in einem Jahr nach der Gründung mit offenen Einlagen geschah */
export interface Einlagen {
  /** In diesem Jahr neu eingefordert */
  eingefordert: Cent;
  /** Beschluss der Gesellschafter oder Vertrag, der das Geld fällig macht */
  beleg: string | null;
  einzahlungen: readonly { datum: Tag; betrag: Cent; beleg: string | null }[];
}

export interface Einlagenstand { stammkapital: Cent; forderung: Cent; nichtEingefordert: Cent }

export const einlagenstand = (saldo: (konto: string) => Cent): Einlagenstand =>
  ({ stammkapital: saldo("2000"), forderung: saldo(EINLAGENFORDERUNG), nichtEingefordert: 0 - saldo(NICHT_EINGEFORDERT) });

/** So viel muss vor der Anmeldung beim Handelsregister eingezahlt sein (§ 5a Abs. 2, § 7 Abs. 2 GmbHG). */
export function mindesteinzahlung(rechtsform: string, stammkapital: Cent, jahr: number): { ug: boolean; betrag: Cent } {
  const w = ladeWissen("gruendung", jahr);
  const ug = rechtsform === "ug" && stammkapital < ladeWissen("jahresabschluss", jahr).wert("mindeststammkapital");
  return { ug, betrag: ug ? stammkapital : Math.max(w.wert("gmbhMindesteinzahlung"), prozent(stammkapital, w.wert("gmbhMindesteinzahlungAnteil"))) };
}

/** Passt der offene Teil zu dem, was vor der Eintragung fällig war? `eingetragen`: Dann muss das Geld auch da sein. */
export function pruefeStand(s: Einlagenstand, rechtsform: string, jahr: number, eingetragen: boolean): string[] {
  if (s.nichtEingefordert === 0 && s.forderung === 0) return [];
  const { ug, betrag } = mindesteinzahlung(rechtsform, s.stammkapital, jahr);
  if (ug && (s.nichtEingefordert !== 0 || eingetragen)) {
    return ["Bei einer UG muss das ganze Stammkapital vor der Anmeldung beim Handelsregister eingezahlt sein (§ 5a Abs. 2 GmbHG). Laut Datei ist ein Teil offen. Bitte prüfen."];
  }
  const da = s.stammkapital - s.nichtEingefordert - (eingetragen ? s.forderung : 0);
  return da >= betrag ? [] : [`Eine GmbH braucht vor der Anmeldung beim Handelsregister mindestens ${alsText(betrag)} (§ 7 Abs. 2 GmbHG). Laut Datei sind nur ${alsText(da)} ${eingetragen ? "eingezahlt" : "eingefordert"}. Bitte prüfen.`];
}

/** Liest „einlagen“ in einem Jahr nach der Gründung. Nötig, solange am 1. Januar etwas offen war. */
export function leseEinlagen(kopf: HoldingLeser, jahr: number, salden: ReadonlyMap<string, Cent>): Einlagen | null {
  const { forderung, nichtEingefordert } = einlagenstand((k) => salden.get(k) ?? 0);
  if (forderung === 0 && nichtEingefordert === 0) {
    if (kopf.hat("einlagen")) {
      kopf.roh("einlagen");
      kopf.melde("„einlagen“ gibt es nur, wenn im Vorjahr Stammkapital offen war (Konto 1350 oder 2005). Andere Zahlungen der Gesellschafter gehören nicht hierher.");
    }
    return null;
  }
  if (!kopf.hat("einlagen")) {
    kopf.melde("„einlagen“ fehlt: Am 1. Januar war Stammkapital offen. Trag ein, was davon in diesem Jahr eingefordert und was gezahlt wurde. War es nichts: {\"eingefordert\": \"0,00\", \"einzahlungen\": []}.");
    return null;
  }
  const l = kopf.abschnitt("einlagen");
  const e: Einlagen = {
    eingefordert: l.positiv("eingefordert"), beleg: l.textOderNull("beleg"),
    einzahlungen: l.liste("einzahlungen", (z) => ({ datum: z.tag("datum"), betrag: z.groesserNull("betrag"), beleg: z.textOderNull("beleg") })),
  };
  l.unbekannteFelder();
  if (e.einzahlungen.some((z) => jahrVon(z.datum) !== jahr)) l.melde(`Hier stehen nur Einzahlungen aus ${jahr}.`);
  if (e.eingefordert > nichtEingefordert) l.melde(`„eingefordert“ ist höher als der Teil, der am 1. Januar noch nicht eingefordert war (${alsText(nichtEingefordert)}).`);
  const gezahlt = summe(e.einzahlungen.map((z) => z.betrag));
  if (gezahlt > forderung + e.eingefordert) l.melde(mehrGezahlt(gezahlt, forderung + e.eingefordert));
  return e;
}

export const mehrGezahlt = (gezahlt: Cent, eingefordert: Cent): string =>
  `Gezahlt sind ${alsText(gezahlt)}, eingefordert nur ${alsText(eingefordert)}. Haben die Gesellschafter beschlossen, dass auch der Rest zu zahlen ist, zählt er zu „eingefordert“ (§ 46 Nr. 2 GmbHG). Wie eine Zahlung ohne Einforderung in der Bilanz steht, ist nicht geklärt. Das wird nicht unterstützt.`;

/** Bucht Einforderung und Einzahlungen. Der Tag der Einforderung ist für die Bilanz ohne Bedeutung, er steht deshalb nicht in der Datei. */
export function bucheEinlagen(j: Journal, e: Einlagen | null, jahr: number): void {
  if (!e) return;
  const erste = e.einzahlungen.map((z) => z.datum).sort()[0] ?? tag(jahr, 12, 31);
  j.herkunft = { art: "angabe", id: "einlagen.eingefordert", text: "Stammkapital eingefordert", beleg: e.beleg };
  j.buche(erste, EINLAGENFORDERUNG, NICHT_EINGEFORDERT, e.eingefordert, "Stammkapital eingefordert");
  for (const [i, z] of e.einzahlungen.entries()) {
    j.herkunft = { art: "angabe", id: `einlagen.einzahlungen Nr. ${i + 1}`, text: "Einzahlung auf das Stammkapital", beleg: z.beleg };
    j.buche(z.datum, "1500", EINLAGENFORDERUNG, z.betrag, "Einzahlung auf das Stammkapital");
  }
  j.herkunft = PROGRAMM;
}

/** Der Mindestbetrag je Anteil lässt sich aus der Summe nicht ablesen. */
export const NUR_SUMME = "Das Programm prüft nur die Summe der Einzahlungen. Bei einer GmbH muss vor der Anmeldung beim Handelsregister aber auf jeden einzelnen Geschäftsanteil ein Viertel gezahlt sein (§ 7 Abs. 2 GmbHG). Seht nach, ob das bei allen Gesellschaftern stimmt.";

/** Was der Mensch zu offenem oder spät gezahltem Stammkapital wissen muss. `quelle`: woher die Einzahlungen dieses Jahres kommen. */
export function einlagenhinweise(s: Einlagenstand, quelle: Gruendung | Einlagen | null, holding: boolean, allein = false): string[] {
  const offen = s.forderung + s.nichtEingefordert;
  // Im Gründungsjahr ist eine Zahlung bis zur Eintragung der normale Ablauf, nach mehr als einem Monat aber nicht mehr sicher pünktlich. Den Monat haben wir gewählt.
  const ab = quelle && "eintragung" in quelle ? frueherer(quelle.eintragung, plusMonate(quelle.vertrag, 1)) : "";
  const zinsen = s.forderung > 0 || (quelle?.einzahlungen.some((z) => z.datum > ab) ?? false)
    ? ["Kam oder kommt eingefordertes Stammkapital zu spät, schulden die Gesellschafter dafür Zinsen (§ 20 GmbHG). Sie erhöhen Gewinn und Steuern. Das Programm rechnet sie nicht."] : [];
  // Im Gründungsjahr prüft das Programm die Zahlungen je Person, hier kennt es nur die Summe.
  const schenkung = !allein && quelle && !("eintragung" in quelle) && quelle.einzahlungen.length > 0
    ? ["Gibt es mehrere Gesellschafter, prüft, wer die Einzahlungen geleistet hat. Zahlt jemand mehr als seinen Teil, kann das eine Schenkung an die anderen sein (§ 7 Abs. 8 ErbStG)."] : [];
  if (offen === 0) return [...zinsen, ...schenkung];
  return [
    [
      `Vom Stammkapital sind am 31.12. ${alsText(offen)} offen.`,
      ...(s.nichtEingefordert > 0 ? [`${alsText(s.nichtEingefordert)} sind nicht eingefordert und in der Bilanz vom gezeichneten Kapital abgezogen.`] : []),
      ...(s.forderung > 0 ? [`${alsText(s.forderung)} sind eingefordert und stehen als Forderung in der Bilanz. Ist unsicher, ob sie gezahlt werden, stimmt dieser Wert nicht.`] : []),
      "Die Gesellschafter schulden das Geld weiter. Der offene Betrag selbst ändert Gewinn und Steuern nicht. In der Datei für das nächste Jahr gehört dazu der Abschnitt „einlagen“.",
    ].join(" "),
    ...zinsen,
    ...schenkung,
    ...(quelle && "eintragung" in quelle ? [] : [NUR_SUMME]),
    ...(s.nichtEingefordert > 0 ? [`Ausschütten rechnet dieses Programm nur, wenn danach Rücklagen und Gewinnvortrag noch mindestens ${alsText(s.nichtEingefordert)} betragen, so viel wie am Anfang des Jahres nicht eingefordert ist.${holding ? " Der verfügbare Gewinn im Ergebnis ist der Gewinn laut Bilanz, ohne diese Grenze." : ""}`] : []),
  ];
}

/**
 * Mit nicht eingefordertem Stammkapital rechnet das Programm nur den sicheren Fall: Auch ohne den offenen Teil deckt das Vermögen nach der
 * Ausschüttung noch das ganze Stammkapital. Mehr kann § 30 Abs. 1 GmbHG nicht verlangen. Ob weniger reicht, ist nicht amtlich belegt.
 * `ruecklagen`: Rücklagen, Vortrag und Ergebnis nach der Ausschüttung. `offen`: am 1. Januar des Jahres der Ausschüttung nicht eingefordert.
 */
export function pruefeDeckung(ruecklagen: Cent, offen: Cent, mitErgebnis = false): string | null {
  if (offen === 0 || ruecklagen >= offen) return null;
  return `Am Anfang des Jahres der Ausschüttung waren ${alsText(offen)} vom Stammkapital nicht eingefordert. Sicher erlaubt ist die Ausschüttung, wenn danach Rücklagen und Gewinnvortrag ${mitErgebnis ? "mit dem Ergebnis dieses Jahres " : ""}noch mindestens so hoch sind. Hier ${ruecklagen < 0 ? "fehlen sogar" : "bleiben nur"} ${alsText(Math.abs(ruecklagen))}. Einlagen ab dem Tag der ${mitErgebnis ? "ersten " : ""}Ausschüttung zählen nicht mit. Ob das Stammkapital trotzdem unberührt bleibt (§ 30 Abs. 1 GmbHG), haben wir nicht amtlich belegt. Das wird nicht unterstützt. Ist alles eingefordert, gilt diese Grenze ab dem nächsten Jahr nicht mehr.`;
}

/** Das Stammkapital laut Vertrag als eigene Angabe: Steht auf 2000 nur der eingezahlte Teil, ginge die Bilanz sonst trotzdem auf. */
export function pruefeVertrag(l: HoldingLeser, konto2000: Cent): void {
  if (!l.hat("stammkapitalLautVertrag")) {
    return l.melde("„stammkapitalLautVertrag“ fehlt: das ganze Stammkapital am 1. Januar, wie es im Gesellschaftsvertrag oder Handelsregister steht. Bitte dort nachsehen und nicht von Konto 2000 abschreiben. So fällt auf, wenn in der alten Bilanz nur der eingezahlte Teil steht.");
  }
  const vertrag = l.groesserNull("stammkapitalLautVertrag");
  if (vertrag > 0 && konto2000 > 0 && vertrag !== konto2000) {
    l.melde(`Laut Vertrag beträgt das Stammkapital ${alsText(vertrag)}, auf Konto 2000 stehen ${alsText(konto2000)}. Auf 2000 gehört das ganze Stammkapital. Ist ein Teil noch nicht gezahlt, steht er auf 1350 (eingefordert) oder mit Minus auf 2005 (nicht eingefordert), siehe „einlagen“ in docs/abschlussdatei.md (§ 272 Abs. 1 HGB).`);
  }
}
