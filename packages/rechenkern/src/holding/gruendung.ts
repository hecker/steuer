import { type Tag, frueherer, jahrVon, tag, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, prozent, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import type { Posten, Saldo } from "./abschluss.ts";
import { EINLAGENFORDERUNG, NICHT_EINGEFORDERT, NUR_SUMME, mehrGezahlt, mindesteinzahlung, pruefeStand } from "./einlagen.ts";
import type { Holdinggesellschafter, Vorjahr } from "./format.ts";
import type { HoldingLeser } from "./lesen.ts";

/** Steht im Jahr der Gründung an der Stelle von „vorjahr“. */
export interface Gruendung {
  /** Tag beim Notar. Hier beginnen Geschäftsjahr und Körperschaftsteuer. */
  vertrag: Tag;
  /** Tag der Eintragung in das Handelsregister */
  eintragung: Tag;
  /** Erste Tätigkeit nach außen, null: noch keine */
  geschaeftsbeginn: Tag | null;
  stammkapital: Cent;
  /** Zahlung über das Stammkapital hinaus */
  aufgeld: Cent;
  /** Teil von Stammkapital und Aufgeld, der laut Vertrag sofort zu zahlen ist */
  sofortFaellig: Cent;
  /** Teil davon, der bis zum 31.12. eingefordert war. Was sofort fällig ist, zählt mit. */
  eingefordert: Cent;
  /** `gesellschafter`: nur bei einer Holding mit mehreren Gesellschaftern */
  einzahlungen: readonly { datum: Tag; betrag: Cent; gesellschafter: string | null; beleg: string | null }[];
  /** Höchstbetrag laut Gesellschaftsvertrag, den die Gesellschaft an Gründungskosten trägt */
  kostenLautVertrag: Cent;
}

export const OHNE_GRUENDUNG = "--eroeffnung gibt es nur im Gründungsjahr, mit dem Abschnitt „gruendung“ in der Datei.";

/** Steht überall, wo der Mensch die Eröffnungsbilanz bekommt (Wissen: `tagDerEroeffnungsbilanz`). */
export const EROEFFNUNGSTAG = "Als Stichtag der Eröffnungsbilanz nimmt das Programm den Tag beim Notar. Das ist eine Annahme: Das Gesetz sagt nur „zu Beginn seines Handelsgewerbes“ (§ 242 Abs. 1 HGB).";

export interface Eroeffnungsbilanz {
  aktiva: Posten[];
  passiva: Posten[];
  summeCent: Cent;
  gezeichnetesKapitalCent: Cent;
  /** Steht offen abgesetzt neben dem gezeichneten Kapital */
  nichtEingefordertCent: Cent;
}

export interface Gruendungsergebnis {
  beginn: Tag;
  eintragung: Tag;
  gewerbesteuerBeginn: Tag;
  eroeffnungsbilanz: Eroeffnungsbilanz;
  /** Von der Gesellschaft getragen, mit Umsatzsteuer */
  gruendungskostenCent: Cent;
}

/** `jePerson`: Jede Einzahlung nennt, wer sie geleistet hat. `eroeffnung`: nur für die Eröffnungsbilanz, der Stand zum 31.12. zählt nicht. */
export function leseGruendung(l: HoldingLeser, jahr: number, { jePerson = false, eroeffnung = false }: { jePerson?: boolean; eroeffnung?: boolean } = {}): Gruendung {
  ladeWissen("gruendung", jahr);
  const vertrag = l.tag("vertrag");
  const eintragung = l.tag("eintragung");
  const stammkapital = l.groesserNull("stammkapital");
  const aufgeld = l.positiv("aufgeld");
  const g: Gruendung = {
    vertrag, eintragung, stammkapital, aufgeld,
    geschaeftsbeginn: l.hat("geschaeftsbeginn") ? l.tagOderNull("geschaeftsbeginn") : null,
    sofortFaellig: l.groesserNull("sofortFaellig"),
    eingefordert: l.hat("eingefordert") ? l.groesserNull("eingefordert") : stammkapital + aufgeld,
    einzahlungen: l.liste("einzahlungen", (z) => ({ datum: z.tag("datum"), betrag: z.groesserNull("betrag"), gesellschafter: jePerson ? z.text("gesellschafter") : null, beleg: z.textOderNull("beleg") })),
    kostenLautVertrag: l.positiv("kostenLautVertrag"),
  };
  if (!l.hat("geschaeftsbeginn")) l.melde("„geschaeftsbeginn“ fehlt: Tag der ersten Tätigkeit nach außen, z. B. erster Auftrag, Werbung, Eröffnung oder Kauf einer Beteiligung. null, wenn es noch keine gab.");
  l.nur("nurGeld", true, "Ein Teil der Einlage ist kein Geld, z. B. ein Betrieb, Anteile oder Geräte (Sacheinlage). Das wird nicht unterstützt. Bei einer UG ist es verboten (§ 5a Abs. 2 GmbHG).");
  l.unbekannteFelder();
  if (l.fehler.length > 0) return g;

  if (jahrVon(vertrag) !== jahr) l.melde(`„vertrag“ liegt nicht in ${jahr}. „gruendung“ gibt es nur im Jahr der Gründung, danach „vorjahr“.`);
  if (eintragung < vertrag) l.melde("„eintragung“ liegt vor „vertrag“.");
  if (g.geschaeftsbeginn !== null && g.geschaeftsbeginn < vertrag) {
    l.melde("„geschaeftsbeginn“ liegt vor „vertrag“. Vor dem Notartermin gibt es die Gesellschaft noch nicht. Was die Gründer davor tun, ist nicht ihr Geschäft und wird nicht unterstützt.");
  }
  const einlagen = g.stammkapital + g.aufgeld;
  if (g.sofortFaellig > einlagen) l.melde("„sofortFaellig“ ist höher als „stammkapital“ und „aufgeld“ zusammen.");
  else if (g.aufgeld > 0 && g.sofortFaellig < einlagen) l.melde("Aufgeld und ein Stammkapital, das nicht ganz sofort zu zahlen ist, werden zusammen nicht unterstützt: Wie das spätere Aufgeld in der Eröffnungsbilanz steht, ist nicht geklärt.");
  if (g.einzahlungen.some((z) => z.datum < vertrag)) l.melde("Eine Einzahlung liegt vor „vertrag“. Ob sie die Einlage erfüllt, ist nicht sicher. Das wird nicht unterstützt.");
  if (g.einzahlungen.some((z) => jahrVon(z.datum) > jahr)) l.melde(`Hier stehen nur Einzahlungen aus ${jahr}.`);
  const gezahlt = summe(g.einzahlungen.map((z) => z.betrag));
  // Ohne Stand zum 31.12. ist eingefordert, was laut Vertrag sofort fällig oder schon gezahlt ist.
  if (eroeffnung && !l.hat("eingefordert")) g.eingefordert = Math.max(g.sofortFaellig, Math.min(gezahlt, einlagen));
  if (g.eingefordert > einlagen) l.melde("„eingefordert“ ist höher als „stammkapital“ und „aufgeld“ zusammen.");
  if (g.eingefordert < g.sofortFaellig) l.melde("„eingefordert“ ist niedriger als „sofortFaellig“. Was laut Vertrag sofort zu zahlen ist, zählt mit.");
  if (!eroeffnung && gezahlt < einlagen) {
    if (g.aufgeld > 0) l.melde(`Am 31.12. fehlen ${alsText(einlagen - gezahlt)} von Stammkapital und Aufgeld. Offene Einlagen zusammen mit Aufgeld werden nicht unterstützt: Im steuerlichen Einlagekonto zählt Aufgeld erst, wenn es gezahlt ist.`);
    else if (!l.hat("eingefordert")) l.melde(`Eingezahlt sind ${alsText(gezahlt)}, vereinbart ${alsText(einlagen)}. Dass am 31.12. noch ${alsText(einlagen - gezahlt)} fehlen, ist bei einer GmbH erlaubt. Es fehlt aber „eingefordert“: So viel vom Stammkapital war bis zum 31.12. zu zahlen, nach dem Vertrag oder nach einem Beschluss der Gesellschafter.`);
  }
  if (!eroeffnung && gezahlt > g.eingefordert && gezahlt <= einlagen) l.melde(mehrGezahlt(gezahlt, g.eingefordert));
  if (gezahlt > einlagen) l.melde(`Eingezahlt sind ${alsText(gezahlt)}, vereinbart nur ${alsText(einlagen)}. Der Rest ist Aufgeld oder ein Darlehen. Bitte klären.`);
  return g;
}

/** So viel Geld muss vor der Anmeldung beim Handelsregister da sein (§ 5a Abs. 2, § 7 Abs. 2 GmbHG). */
export function pruefeEinzahlung(g: Gruendung, rechtsform: string): string[] {
  const jahr = jahrVon(g.vertrag);
  const gezahlt = summe(g.einzahlungen.map((z) => z.betrag));
  const stand = { stammkapital: g.stammkapital, forderung: g.eingefordert - g.aufgeld - gezahlt, nichtEingefordert: g.stammkapital + g.aufgeld - g.eingefordert };
  const falsch = g.aufgeld > 0 ? [] : pruefeStand(stand, rechtsform, jahr, false);
  if (falsch.length > 0) return falsch.map((f) => `gruendung: ${f}`);
  // Zahlungen aus dem nächsten Jahr stehen hier nicht. Darauf weist das Ergebnis hin.
  if (jahrVon(g.eintragung) > jahr) return [];
  const vorher = summe(g.einzahlungen.filter((z) => z.datum <= g.eintragung).map((z) => z.betrag));
  const { ug, betrag: noetig } = mindesteinzahlung(rechtsform, g.stammkapital, jahr);
  if (vorher >= noetig) return [];
  const regel = ug
    ? "Bei einer UG muss das ganze Stammkapital vor der Anmeldung beim Handelsregister eingezahlt sein (§ 5a Abs. 2 GmbHG)"
    : `Bei einer GmbH müssen vor der Anmeldung beim Handelsregister mindestens ${alsText(noetig)} eingezahlt sein (§ 7 Abs. 2 GmbHG)`;
  return [`gruendung: ${regel}. Bis zur Eintragung am ${tagAlsText(g.eintragung)} sind es laut Datei nur ${alsText(vorher)}. Bitte die Tage prüfen.`];
}

/** Mehrere Gründer: Von dem, was bis zum 31.12. gezahlt ist, kommt von jedem genau sein Teil, vor der Anmeldung bei der UG alles und bei der GmbH ein Viertel (§ 5a Abs. 2, § 7 Abs. 2, § 19 Abs. 1 GmbHG). `eroeffnung`: Der Stand zum 31.12. zählt nicht. */
export function pruefeEinzahlungJePerson(g: Gruendung, rechtsform: string, gesellschafter: readonly Holdinggesellschafter[], eroeffnung: boolean): string[] {
  if (gesellschafter.length < 2) return [];
  const jahr = jahrVon(g.vertrag);
  const ug = rechtsform === "ug" && g.stammkapital < ladeWissen("jahresabschluss", jahr).wert("mindeststammkapital");
  const viertel = ladeWissen("gruendung", jahr).wert("gmbhMindesteinzahlungAnteil");
  const gesamt = summe(g.einzahlungen.map((z) => z.betrag));
  const unbekannt = g.einzahlungen.filter((z) => !gesellschafter.some((p) => p.name === z.gesellschafter));
  return [
    ...unbekannt.map((z) => `gruendung: Die Einzahlung vom ${tagAlsText(z.datum)} nennt „${z.gesellschafter}“. Dieser Name steht nicht bei den Gesellschaftern.`),
    ...gesellschafter.flatMap(({ name, anteil: nennbetrag }) => {
      if (nennbetrag === null) return [];
      const eigene = g.einzahlungen.filter((z) => z.gesellschafter === name);
      const gezahlt = summe(eigene.map((z) => z.betrag));
      const soll = anteil(gesamt, nennbetrag, g.stammkapital);
      if (!eroeffnung && Math.abs(gezahlt - soll) > 1) {
        return [`gruendung: ${name} hat ${alsText(gezahlt)} eingezahlt. Nach dem Anteil am Stammkapital wären es ${alsText(soll)}. Zahlt jemand mehr oder weniger als seinen Teil, kann das eine Schenkung an die anderen sein (§ 7 Abs. 8 ErbStG). Das wird nicht unterstützt.`];
      }
      // Wie in pruefeEinzahlung: Zahlungen aus dem nächsten Jahr stehen hier nicht.
      if (jahrVon(g.eintragung) > jahr) return [];
      const vorher = summe(eigene.filter((z) => z.datum <= g.eintragung).map((z) => z.betrag));
      const noetig = ug ? nennbetrag : prozent(nennbetrag, viertel);
      if (vorher >= noetig) return [];
      return [`gruendung: Vor der Anmeldung beim Handelsregister muss ${name} mindestens ${alsText(noetig)} eingezahlt haben (${ug ? "§ 5a Abs. 2" : "§ 7 Abs. 2"} GmbHG). Bis zur Eintragung am ${tagAlsText(g.eintragung)} sind es laut Datei nur ${alsText(vorher)}. Bitte die Tage prüfen.`];
    }),
  ];
}

/** Anfangswerte der neuen Gesellschaft in der Form des Vorjahres */
export function anfangswerte(g: Gruendung): Vorjahr {
  const salden = new Map([[EINLAGENFORDERUNG, g.eingefordert], [NICHT_EINGEFORDERT, g.eingefordert - g.stammkapital - g.aufgeld], ["2000", g.stammkapital], ["2010", g.aufgeld]].filter((s): s is [string, Cent] => s[1] !== 0));
  // Aufgeld zählt zum steuerlichen Einlagekonto, Stammkapital nicht (§ 27 Abs. 1 Satz 1, Abs. 2 Satz 3 KStG).
  return { salden, verlustvortragKoerperschaftsteuer: 0, verlustvortragGewerbesteuer: 0, verlustbescheid: null, einlagekonto: g.aufgeld, feststellung: null, umsatz: 0, arbeitnehmer: 0, abgrenzungNurHandelsbilanz: 0 };
}

/** Konten der Eröffnungsbilanz, Soll positiv. Sofort fällig ist nur, was der Vertrag sagt, nicht was bis zum 31.12. eingefordert wurde. */
export function eroeffnungssalden(g: Gruendung, name: (konto: string) => string): Saldo[] {
  const offen = g.stammkapital + g.aufgeld - g.sofortFaellig;
  return ([[EINLAGENFORDERUNG, g.sofortFaellig], ["2000", 0 - g.stammkapital], [NICHT_EINGEFORDERT, offen], ["2010", 0 - g.aufgeld]] as const)
    .filter(([, saldoCent]) => saldoCent !== 0).map(([konto, saldoCent]) => ({ konto, name: name(konto), saldoCent }));
}

/** Bilanz am Tag des Vertrags: Vermögen ist nur der Anspruch auf die eingeforderten Einlagen (§ 272 Abs. 1 HGB). */
export function eroeffnungsbilanz(g: Gruendung): Eroeffnungsbilanz {
  const nichtEingefordert = g.stammkapital + g.aufgeld - g.sofortFaellig;
  return {
    aktiva: [{ posten: "B.II.5", text: "Eingeforderte, noch nicht eingezahlte Einlagen", betragCent: g.sofortFaellig }],
    passiva: [
      { posten: "A.I", text: nichtEingefordert === 0 ? "Gezeichnetes Kapital" : "Eingefordertes Kapital", betragCent: g.stammkapital - nichtEingefordert },
      ...(g.aufgeld === 0 ? [] : [{ posten: "A.II", text: "Kapitalrücklage", betragCent: g.aufgeld }]),
    ],
    summeCent: g.sofortFaellig,
    gezeichnetesKapitalCent: g.stammkapital,
    nichtEingefordertCent: nichtEingefordert,
  };
}

/** Eintragung in das Handelsregister oder eine frühere Tätigkeit nach außen (R 2.5 Abs. 2 GewStR) */
export const gewerbesteuerBeginn = (g: Gruendung): Tag => (g.geschaeftsbeginn === null ? g.eintragung : frueherer(g.eintragung, g.geschaeftsbeginn));

/**
 * Teil der Kosten dieses Jahres, der vor den Beginn der Gewerbesteuer gehört. Gründungskosten gehören ganz dorthin, wenn es eine solche Zeit gibt,
 * denn Rechnungen dazu kommen oft später. Kosten für einen Zeitraum werden nach Tagen geteilt, sonst zählt der Tag der Leistung.
 */
export function vorGewerbesteuer(g: Gruendung, betrag: Cent, leistung: Tag, zeitraum: { von: Tag; bis: Tag } | null, gruendungskosten: boolean): Cent {
  const beginn = gewerbesteuerBeginn(g);
  if (gruendungskosten) return beginn > g.vertrag ? betrag : 0;
  if (!zeitraum) return leistung < beginn ? betrag : 0;
  const bis = frueherer(zeitraum.bis, tag(jahrVon(g.vertrag), 12, 31));
  if (beginn <= zeitraum.von || bis < zeitraum.von) return 0;
  return beginn > bis ? betrag : anteil(betrag, tageZwischen(zeitraum.von, beginn), tageZwischen(zeitraum.von, bis) + 1);
}

/** Freibetrag für Zinsen und Mieten, auf die Tage der Gewerbesteuer gekürzt. Ob er in einem kurzen Jahr wirklich zu kürzen ist, ist offen. */
export function gekuerzterFreibetrag(g: Gruendung): Cent {
  const jahr = jahrVon(g.vertrag);
  const ende = tag(jahr, 12, 31);
  const tage = Math.max(tageZwischen(gewerbesteuerBeginn(g), ende) + 1, 0);
  return anteil(ladeWissen("gewerbesteuer", jahr).wert("finanzierungFreibetrag"), tage, tageZwischen(tag(jahr, 1, 1), ende) + 1);
}

/** `kosten`: Zinsen und Mieten ab Beginn der Gewerbesteuer. Kommt es auf die Kürzung an, bricht der Abschluss ab. */
export function pruefeFreibetrag(g: Gruendung, kosten: Cent): void {
  const gekuerzt = gekuerzterFreibetrag(g);
  if (kosten > gekuerzt && gewerbesteuerBeginn(g) <= tag(jahrVon(g.vertrag), 12, 31)) {
    throw new SteuernFehler(`Zinsen, Mieten, Leasing und Lizenzen können ab Beginn der Gewerbesteuer zusammen ${alsText(kosten)} erreichen. Für den Rest des Gründungsjahres wären anteilig nur ${alsText(gekuerzt)} frei (§ 8 Nr. 1 GewStG). Ob der Freibetrag in einem kurzen Jahr zu kürzen ist, haben wir nicht amtlich belegt. Das wird nicht unterstützt.`);
  }
}

/** Umsatz auf zwölf Monate hochgerechnet. Wie § 267 HGB bei einem kürzeren ersten Jahr zu lesen ist, ist offen. */
export function hochgerechneterUmsatz(g: Gruendung, umsatz: Cent): Cent {
  const jahr = jahrVon(g.vertrag);
  const ende = tag(jahr, 12, 31);
  return anteil(umsatz, tageZwischen(tag(jahr, 1, 1), ende) + 1, tageZwischen(g.vertrag, ende) + 1);
}

const KLINGT_NACH_GRUENDUNG = /notar|handelsregister|registergericht|amtsgericht|gründung|gesellschaftsvertrag|gewerbeanmeldung/i;

export interface Kostenposten { name: string; text: string; bruttoCent: Cent; gruendungskosten: boolean }

/** Prüft die Gründungskosten gegen den Vertrag und sammelt, was der Mensch wissen muss. */
export function pruefeGruendungskosten(g: Gruendung, kosten: readonly Kostenposten[], markieren: string): { summeCent: Cent; hinweise: string[] } {
  const markiert = kosten.filter((k) => k.gruendungskosten);
  const gesamt = summe(markiert.map((k) => k.bruttoCent));
  if (gesamt > g.kostenLautVertrag) {
    throw new SteuernFehler(`Die Gesellschaft hat ${alsText(gesamt)} Gründungskosten gezahlt (mit Umsatzsteuer), laut Gesellschaftsvertrag trägt sie höchstens ${alsText(g.kostenLautVertrag)}. Den Rest schulden die Gründer. Zahlt ihn die Gesellschaft, droht eine verdeckte Gewinnausschüttung (§ 8 Abs. 3 KStG). Haben die Gründer den Rest schon erstattet, kann das Programm auch das nicht abbilden. Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);
  }
  const verdacht = kosten.filter((k) => !k.gruendungskosten && KLINGT_NACH_GRUENDUNG.test(k.text));
  return {
    summeCent: gesamt,
    hinweise: [
      ...verdacht.map((k) => `${k.name} („${k.text}“) klingt nach Gründungskosten, ist aber nicht so gekennzeichnet. Gehört es dazu, ${markieren}. Das Programm prüft sonst nicht, ob der Gesellschaftsvertrag die Kosten deckt.`),
      ...(markiert.length === 0 && verdacht.length === 0 ? ["Es gibt keine Gründungskosten. Hat die Gesellschaft Notar oder Handelsregister bezahlt, fehlen sie. Haben die Gründer sie selbst bezahlt, ist nichts zu tun."] : []),
    ],
  };
}

/** `ganzDavor`: Kosten ohne Zeitraum, deren Leistungstag vor dem Beginn liegt. `kostenDanach`: solche ab dem Beginn. `angabe`: wo ein Zeitraum hingehört. */
export function gruendungshinweise(g: Gruendung, kostenVorBeginn: Cent, ganzDavor: readonly string[], kostenDanach: readonly string[], rechtsform: string, angabe: string): string[] {
  const jahr = jahrVon(g.vertrag);
  const gezahltBis = (ende: Tag): Cent => summe(g.einzahlungen.filter((z) => z.datum <= ende).map((z) => z.betrag));
  const beginn = gewerbesteuerBeginn(g);
  return [
    `Das erste Geschäftsjahr geht vom ${tagAlsText(g.vertrag)} bis 31.12.${jahr} (Rumpfgeschäftsjahr). Steht im Gesellschaftsvertrag ein anderes Ende als der 31.12., gilt dieser Abschluss nicht.`,
    "Die Eröffnungsbilanz ist eine eigene Bilanz (§ 242 Abs. 1 HGB). Auch sie geht elektronisch an das Finanzamt (§ 5b Abs. 1 Satz 4 EStG). Diese Datei schreibt --ebilanz zusammen mit --eroeffnung, die für den Jahresabschluss --ebilanz allein. Zum Unternehmensregister gehört die Eröffnungsbilanz nicht.",
    `${EROEFFNUNGSTAG} Eine eigene Frist für die Datei nennt § 5b EStG nicht.`,
    ...(beginn > tag(jahr, 12, 31)
      ? [`Die Gewerbesteuer beginnt erst am ${tagAlsText(beginn)}. Für ${jahr} gibt es keine Gewerbesteuer und keinen Verlustvortrag dafür.`]
      : [`Die Gewerbesteuer beginnt am ${tagAlsText(beginn)}: mit der Eintragung in das Handelsregister oder einer früheren Tätigkeit nach außen (R 2.5 Abs. 2 GewStR).`]),
    ...(kostenVorBeginn !== 0 ? [`${alsText(kostenVorBeginn)} Kosten aus der Zeit davor mindern die Gewerbesteuer nicht, die Körperschaftsteuer schon. Die Gründung und ihre Vorbereitung zählen für die Gewerbesteuer noch nicht (BFH, Urteil vom 24.01.2017, I R 81/15).`] : []),
    ...(ganzDavor.length > 0 && beginn <= tag(jahr, 12, 31) ? [`Ganz zur Zeit vor dem ${tagAlsText(beginn)} zählen: ${ganzDavor.join(", ")}. Gilt davon etwas auch für die Zeit danach, z. B. eine im Voraus bezahlte Miete, trag den Zeitraum ${angabe} ein. Sonst ist die Gewerbesteuer zu hoch.`] : []),
    ...(kostenDanach.length > 0 && beginn > g.vertrag && beginn <= tag(jahr, 12, 31) ? [`Kosten ohne Zeitraum mit Leistungstag ab dem ${tagAlsText(beginn)} zählen ganz zur Zeit danach: ${kostenDanach.join(", ")}. Rechnet eine davon auch Tage davor nach, z. B. Strom, Telefon oder Buchführung für frühere Monate, trag den Zeitraum ${angabe} ein. Sonst ist die Gewerbesteuer zu niedrig.`] : []),
    ...(jahrVon(g.eintragung) > jahr && gezahltBis(tag(jahr, 12, 31)) < g.stammkapital ? ["Das Programm prüft nicht, ob vor der Anmeldung beim Handelsregister genug eingezahlt war. Bei einer GmbH sind es mindestens 12.500 € und ein Viertel jedes Anteils (§ 7 Abs. 2 GmbHG), bei einer UG unter 25.000 € alles (§ 5a Abs. 2 GmbHG)."] : []),
    ...(jahrVon(g.eintragung) === jahr && gezahltBis(g.eintragung) < g.stammkapital && !mindesteinzahlung(rechtsform, g.stammkapital, jahr).ug && g.einzahlungen.some((z) => z.gesellschafter === null) ? [NUR_SUMME] : []),
    ...(g.aufgeld > 0 ? [`${alsText(g.aufgeld)} Aufgeld stehen in der Kapitalrücklage und im steuerlichen Einlagekonto. Trag das Einlagekonto in die Steuererklärung ein, sonst stellt das Finanzamt es zu niedrig fest (§ 27 Abs. 2 KStG).`] : []),
  ];
}
