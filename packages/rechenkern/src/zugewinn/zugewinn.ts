/** Zugewinnausgleich zu Lebzeiten: Anspruch nach dem BGB, Schenkungsteuer (§§ 5, 29 ErbStG) und Einkommensteuer bei Zahlung mit Sachen. */
import { type Tag, jahrVon, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, anteil, alsText, summe } from "../gemeinsam/geld.ts";
import { type Quelle, ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT } from "../holding/format.ts";
import { type Objektergebnis, rechneObjekt } from "../immobilienverkauf/immobilienverkauf.ts";
import { type Preisstand, verbraucherpreisindex, zugewinnEinerPerson } from "../schenkung/befreiung.ts";
import type { Rechenschritt } from "../schenkung/schenkung.ts";
import { type Anteilszahlung, type Ausgleichszahlung, type Zugewinndatei, ZUGEWINN_NICHT_UNTERSTUETZT } from "./format.ts";
import { leseZugewinnausgleich, pruefeZahlungen } from "./lesen.ts";

export interface Geschenkanrechnung {
  von: string;
  an: string;
  summeCent: Cent;
  /** Früher gezahlte Schenkungsteuer, die rückwirkend erlischt */
  steuerCent: Cent;
  /** Letzter Tag für die Änderung der alten Bescheide. null, wenn keine Steuer gezahlt wurde */
  aenderungBis: Tag | null;
}

export interface Anteilszahlungsergebnis {
  gesellschaft: string;
  /** Einkünfte nach § 17 EStG ab 1 %, sonst Kapitalerträge nach § 20 Abs. 2 EStG */
  nach: "§ 17" | "§ 20";
  preisCent: Cent;
  anschaffungskostenCent: Cent;
  kostenCent: Cent;
  gewinnCent: Cent;
  /** Nur § 17 und nur ein Gewinn: steuerpflichtiger Teil vor dem Freibetrag */
  steuerpflichtigCent: Cent | null;
}

export interface Ausgleichsergebnis {
  art: "zugewinn";
  namen: [string, string];
  ende: Zugewinndatei["ende"];
  geplant: boolean;
  jahr: number;
  schritte: Rechenschritt[];
  /** Zugewinn je Person, mit angerechneten Geschenken */
  zugewinnCent: [Cent, Cent];
  /** null: kein Anspruch */
  zahlt: string | null;
  bekommt: string | null;
  /** Gesetzlicher Anspruch, steuerfrei nach § 5 Abs. 2 ErbStG */
  forderungCent: Cent;
  /** Der Anspruch ist auf das Vermögen des Zahlenden begrenzt (§ 1378 Abs. 2 BGB). */
  begrenzt: boolean;
  vereinbartCent: Cent | null;
  /** Über dem Anspruch: kann eine Schenkung an den sein, der den Ausgleich bekommt */
  ueberAnspruchCent: Cent;
  /** Unter dem Anspruch: kann eine Schenkung an den sein, der zahlt */
  verzichtCent: Cent;
  geschenke: Geschenkanrechnung | null;
  bezahltCent: Cent;
  offenCent: Cent;
  immobilien: Objektergebnis[];
  anteile: Anteilszahlungsergebnis[];
  hinweise: string[];
  offeneRechtsfragen: string[];
  nichtUnterstuetzt: readonly string[];
  quellen: Quelle[];
}

function rechneAnspruch(d: Zugewinndatei, jahr: number, schritte: Rechenschritt[]) {
  const { stichtag } = d.ende;
  const endjahr = jahrVon(stichtag);
  const preise: Preisstand = {
    am: stichtag, index: verbraucherpreisindex(endjahr, jahr) ?? d.preisindexEnde, wissensjahr: jahr,
    fehlt: `„preisindexEnde“ fehlt: Den Jahreswert der Verbraucherpreise für ${endjahr} (2020 = 100) kennt das Programm noch nicht. Trag den neuesten Wert des Statistischen Bundesamts ein, bei einem Plan den letzten veröffentlichten Monat. Das Ergebnis ist dann vorläufig.`,
  };
  const geber = d.geschenke[0]?.von ?? null;
  const geschenkt = summe(d.geschenke.map((g) => g.wert));
  const nochDa = summe(d.geschenke.map((g) => g.nochDa));
  const [a, b] = d.personen.map((p): Cent => {
    const beschenkt = geber !== null && p.name !== geber;
    if (beschenkt) schritte.push({ text: `${p.name}: vom Vermögen am Ende abgezogen, was von den Geschenken noch da ist`, betragCent: -nochDa });
    const gewinn = zugewinnEinerPerson(p.name, beschenkt ? { ...p, ende: p.ende - nochDa } : p, d.beginn, preise, 0, schritte);
    if (p.name !== geber) return gewinn;
    schritte.push({ text: `${p.name}: Zugewinn mit den Geschenken von ${alsText(geschenkt)}`, betragCent: gewinn + geschenkt });
    return gewinn + geschenkt;
  }) as [Cent, Cent];

  const [hoch] = a >= b ? d.personen : [d.personen[1]];
  const halb = anteil(Math.abs(a - b), 1, 2);
  schritte.push({ text: "Die Hälfte des Unterschieds", betragCent: halb });
  if (geber !== null) {
    if (hoch.name !== geber || halb < geschenkt) throw new SteuernFehler(`Nicht unterstützt: Die Geschenke von ${geber} sind höher als der Ausgleich, den ${geber} schuldet, oder ${geber} schuldet keinen. Wie dann gerechnet wird, ist nicht amtlich belegt (§ 1380 BGB). Bitte vor der Unterschrift an eine Steuerberatung und ein Notariat wenden.`);
    schritte.push({ text: "Davon ab: die Geschenke", betragCent: -geschenkt });
  }
  const grenze = Math.max(0, hoch.ende);
  const ungekuerzt = halb - geschenkt;
  const begrenzt = ungekuerzt > grenze;
  if (begrenzt && geber !== null) throw new SteuernFehler(`Nicht unterstützt: Der Ausgleich ist höher als das Vermögen von ${geber}, und es gibt Geschenke. Wie beides zusammen gerechnet wird, ist nicht amtlich belegt (§ 1378 Abs. 2, § 1380 BGB). Bitte vor der Unterschrift an eine Steuerberatung und ein Notariat wenden.`);
  if (begrenzt) schritte.push({ text: `Höchstens das Vermögen von ${hoch.name} am Ende`, betragCent: grenze });
  const forderungCent = Math.min(ungekuerzt, grenze);
  schritte.push({ text: "Gesetzlicher Anspruch", betragCent: forderungCent });
  return { zugewinnCent: [a, b] as [Cent, Cent], zahlt: hoch.name, forderungCent, begrenzt, geschenkt };
}

function rechneAnteile(z: Anteilszahlung): Anteilszahlungsergebnis {
  const wissen = ladeWissen("firmenverkauf", jahrVon(z.uebergangAm));
  const gewinnCent = z.betrag - z.anschaffungskosten - z.kosten;
  const wesentlich = z.hoechsterAnteil >= wissen.wert("mindestanteil") * EIN_PROZENT;
  return {
    gesellschaft: z.gesellschaft, nach: wesentlich ? "§ 17" : "§ 20", preisCent: z.betrag, anschaffungskostenCent: z.anschaffungskosten, kostenCent: z.kosten, gewinnCent,
    steuerpflichtigCent: wesentlich && gewinnCent > 0 ? anteil(gewinnCent, wissen.wert("steuerpflichtigerTeil"), 100) : null,
  };
}

const istSache = (z: Ausgleichszahlung): boolean => z.art !== "geld";
/** Diese Quellen zeigt das Ergebnis nur, wenn der Fall vorkommt. */
const NUR_WENN: Readonly<Record<string, (d: Zugewinndatei) => boolean>> = {
  bgb1380: (d) => d.geschenke.length > 0, erbstg29: (d) => d.geschenke.length > 0 || d.ende.durch === "scheidung", ao175: (d) => d.geschenke.length > 0, ao169: (d) => d.geschenke.length > 0,
  bgb1384: (d) => d.ende.durch === "scheidung", bgb1931: (d) => d.ende.danach === "guetertrennung",
  bgb364: (d) => d.zahlungen.some(istSache), bfhAnteile: (d) => d.zahlungen.some(istSache), bfhIrrtum: (d) => d.zahlungen.some(istSache),
  fgNiedersachsen: (d) => d.zahlungen.some(istSache), fgMuenster: (d) => d.zahlungen.some(istSache),
  estg17: (d) => d.zahlungen.some((z) => z.art === "gmbh-anteil"), estg52: (d) => d.zahlungen.some((z) => z.art === "gmbh-anteil"), estg32d: (d) => d.stundung === "verzinst" || d.zahlungen.some((z) => z.art === "gmbh-anteil"),
  estg20: (d) => d.stundung === "verzinst" || d.zahlungen.some((z) => z.art === "gmbh-anteil"),
  bgb311b: (d) => d.zahlungen.some((z) => z.art === "immobilie"), gmbhg15: (d) => d.zahlungen.some((z) => z.art === "gmbh-anteil"),
  estg23: (d) => d.zahlungen.some((z) => z.art === "immobilie"), grestg3: (d) => d.zahlungen.some((z) => z.art === "immobilie"),
  bfhStundung: (d) => d.stundung === "zinslos",
};

export function berechneZugewinnausgleich(inhalt: string, heute: Tag): Ausgleichsergebnis {
  const d = leseZugewinnausgleich(inhalt, heute);
  const jahr = jahrVon(d.ende.beendetAm);
  const wissen = ladeWissen("zugewinn", jahr);
  const schritte: Rechenschritt[] = [];
  const { zugewinnCent, zahlt, forderungCent, begrenzt, geschenkt } = rechneAnspruch(d, jahr, schritte);
  const gesamt = d.vereinbart ?? forderungCent;
  // Auch ohne Anspruch kann etwas vereinbart sein. Wer dann zahlt, ist unbekannt.
  if (forderungCent === 0 && geschenkt === 0 && gesamt > 0) throw new SteuernFehler(`Nach dem Gesetz gibt es keinen Anspruch auf Ausgleich. Die vereinbarten ${alsText(gesamt)} können ganz eine Schenkung sein (R E 5.2 ErbStR). Trag bei „vereinbart“ null ein, um die Rechnung zu sehen. Die Schenkungsteuer rechnet „schenkung“.`);
  pruefeZahlungen(d, forderungCent);

  const bezahltCent = summe(d.zahlungen.map((z) => z.betrag));
  const ueberAnspruchCent = Math.max(0, gesamt - forderungCent);
  const verzichtCent = Math.max(0, forderungCent - gesamt);
  const offenCent = gesamt - bezahltCent;
  const beteiligt = forderungCent > 0 || geschenkt > 0;
  const andere = d.personen.find((p) => p.name !== zahlt)?.name ?? "";
  const gezahlteSteuer = summe(d.geschenke.map((g) => g.steuer));
  const geschenke: Geschenkanrechnung | null = geschenkt === 0 ? null : {
    von: zahlt, an: andere, summeCent: geschenkt, steuerCent: gezahlteSteuer,
    aenderungBis: gezahlteSteuer > 0 ? tag(jahr + wissen.wert("festsetzungsjahre"), 12, 31) : null,
  };
  const immobilien = d.zahlungen.flatMap((z) => (z.art === "immobilie" ? [rechneObjekt(z.objekt, ladeWissen("immobilienverkauf", jahrVon(z.uebergangAm)).wert("frist"), heute)] : []));
  const anteile = d.zahlungen.flatMap((z) => (z.art === "gmbh-anteil" ? [rechneAnteile(z)] : []));
  const sachen = d.zahlungen.some(istSache);
  const vertrag = d.ende.durch === "ehevertrag";
  const scheidungsausnahme = immobilien.some((o) => o.verkauf?.teile.some((t) => t.frei === "scheidung"));

  const notarSachen = [...(immobilien.length > 0 ? ["Immobilien (§ 311b BGB)"] : []), ...(anteile.length > 0 ? ["GmbH-Anteile (§ 15 Abs. 3 GmbHG)"] : [])].join(" und ");
  const geplant = d.ende.beendetAm > heute;

  const hinweise = [
    vertrag
      ? "Ein Ehevertrag gilt nur, wenn ihr beide gleichzeitig beim Notar wart (§ 1410 BGB). Vorher gibt es keinen Anspruch, und eine Zahlung davor kann eine Schenkung sein."
      : "Eine Vereinbarung über den Ausgleich vor der Scheidung gilt nur mit Notar oder vor Gericht. Den Anspruch gibt es erst, wenn die Scheidung rechtskräftig ist (§ 1378 Abs. 3 BGB). Geld, das vorher fließt, kann zuerst eine Schenkung sein. Die Steuer darauf erlischt erst, wenn es auf den Ausgleich angerechnet wird (§ 29 Abs. 1 Nr. 3 ErbStG).",
    "Lasst Vertrag und Rechnung vor der Unterschrift von Notariat und Steuerberatung prüfen. Die Schritte lassen sich kaum zurücknehmen. Habt ihr verschiedene Interessen, braucht jeder eine eigene Beratung.",
    "Das Finanzamt kann die Rechnung nachprüfen. Hebt Verzeichnisse, Kontoauszüge und Gutachten für beide Stichtage auf. Ohne Verzeichnis des Anfangsvermögens wird vermutet, dass alles am Ende Zugewinn ist (§ 1377 Abs. 3 BGB).",
    "Ansprüche auf Renten und andere Versorgung gehören nicht in die Rechnung (§ 2 Abs. 4 VersAusglG).",
    ...(d.ende.danach === "wieder-zugewinn" ? ["Rückkehr in die Zugewinngemeinschaft: Steuerfrei bleibt der Ausgleich nur, wenn sie wirklich beendet und der Anspruch abgerechnet wird (BFH, II R 29/02). Steht der Wechsel nur auf dem Papier, kann das Finanzamt ihn als Schenkung oder Missbrauch behandeln (§ 42 AO). Der neue Zugewinn beginnt bei null, mit dem Vermögen nach dem Ausgleich."] : []),
    ...(d.ende.danach === "guetertrennung" ? ["Gütertrennung gilt auch im Todesfall: Der Erbteil nach dem Gesetz kann kleiner werden, der Pflichtteil der Kinder größer, und der steuerfreie Zugewinn beim Erben fällt weg (§§ 1371, 1931 BGB, § 5 Abs. 1 ErbStG)."] : []),
    ...(begrenzt ? ["Der Anspruch ist auf das Vermögen begrenzt, das am Ende da war (§ 1378 Abs. 2 BGB)."] : []),
    ...(ueberAnspruchCent > 0 ? ["Mehr als der gesetzliche Anspruch: Ändert ein Ehevertrag oder ein Vertrag zur Scheidung den Ausgleich, ist das grundsätzlich keine Schenkung. Der höhere Teil kann aber eine sein, vor allem wenn es euch in erster Linie um das Erbe geht (R E 5.2 Abs. 2 ErbStR). Freibetrag und Steuer rechnet „schenkung“, mit allen Geschenken aus zehn Jahren."] : []),
    ...(verzichtCent > 0 ? ["Weniger als der gesetzliche Anspruch: Ändert schon der Vertrag selbst den Ausgleich, ist das grundsätzlich keine Schenkung (R E 5.2 Abs. 2 ErbStR). Wer aber auf einen Anspruch verzichtet, den er schon geltend gemacht hat, kann damit etwas schenken (R E 5.2 Abs. 1 ErbStR). Freibetrag und Steuer rechnet „schenkung“."] : []),
    ...(geschenke ? ["Geschenke zählen nur, wenn sie angerechnet werden sollen. Im Zweifel gilt das für Geschenke, die größer sind als unter Eheleuten üblich (§ 1380 Abs. 1 BGB). Lasst die Anrechnung in den Vertrag schreiben."] : []),
    ...(geschenke?.aenderungBis ? ["Die alte Steuer kommt nicht von selbst zurück. Der Beschenkte beantragt beim Finanzamt, das den Bescheid geschickt hat, die Änderung (§ 29 Abs. 1 Nr. 3 ErbStG, § 175 Abs. 1 Satz 1 Nr. 2 AO). Hat ein angerechnetes Geschenk einen anderen Bescheid beeinflusst, rechnet das Programm das nicht neu."] : []),
    ...(sachen ? [
      "Bezahlen mit einer Immobilie oder Anteilen ist für die Einkommensteuer ein Verkauf, auch wenn kein Geld fließt (BFH, IX B 114/10). Die Steuer zahlt, wer überträgt, und dafür braucht er eigenes Geld.",
      "Ein Irrtum über diese Steuer lässt sich nur in engen Ausnahmen rückgängig machen (BFH, IX R 4/23).",
      `Auch ${notarSachen} gehen nur mit Notar über.`,
    ] : []),
    ...(immobilien.length > 0 ? [
      "Grunderwerbsteuer fällt unter Ehepartnern nicht an, nach der Scheidung nur dann nicht, wenn es um die Aufteilung des Vermögens geht (§ 3 Nr. 4 und 5 GrEStG).",
      "Wer die Immobilie bekommt, hat sie gekauft. Für einen späteren Verkauf beginnen neue zehn Jahre.",
      "Ein steuerpflichtiger Gewinn zählt mit allen privaten Verkäufen des Jahres zusammen. Die Steuer darauf rechnet das Programm nicht.",
    ] : []),
    ...(anteile.length > 0 ? ["Prüft im Gesellschaftsvertrag der GmbH, ob die anderen Gesellschafter zustimmen müssen."] : []),
    ...(anteile.some((a) => a.nach === "§ 17" && a.gewinnCent > 0) ? ["Der steuerpflichtige Teil ist vor dem Freibetrag nach § 17 Abs. 3 EStG gerechnet. Freibetrag und Steuer zeigt „firmenverkauf“ mit dem angerechneten Betrag als Kaufpreis, wenn er dem Wert der Anteile entspricht."] : []),
    ...(anteile.some((a) => a.nach === "§ 20" && a.gewinnCent > 0) ? ["Den Gewinn aus Anteilen unter 1 % muss der bisherige Eigentümer selbst in der Steuererklärung angeben, weil keine Bank Steuer abzieht (§ 32d Abs. 3 EStG)."] : []),
    ...(anteile.some((a) => a.gewinnCent < 0) ? ["Bei den Anteilen entsteht ein Verlust. Ob und womit er verrechnet werden darf, prüft das Programm nicht."] : []),
    ...(d.stundung === "verzinst" ? [`Zinsen auf den offenen Betrag muss ${andere} versteuern (§ 20 Abs. 1 Nr. 7 EStG) und selbst in der Steuererklärung angeben.`] : []),
    ...(d.stundung === "zinslos" ? ["Ohne Zinsen entstehen keine Kapitalerträge, und die Stundung allein ist keine Schenkung (BFH, VIII R 30/24). Legt fest, wann gezahlt wird."] : []),
    ...(d.stundung === null && offenCent > 0 && d.zahlungen.length > 0 ? [`${alsText(offenCent)} sind noch nicht geregelt. Legt fest, wann und wie sie gezahlt werden.`] : []),
    ...(geplant && vertrag ? ["Das Ende der Zugewinngemeinschaft ist erst geplant. Es zählt das Vermögen genau an diesem Tag. Rechne dann neu."] : []),
    ...(geplant && !vertrag ? [`Die Scheidung ist noch nicht rechtskräftig. Für das Vermögen zählt trotzdem der Tag, an dem der Antrag zugestellt wird (§ 1384 BGB), hier der ${tagAlsText(d.ende.stichtag)}.${d.ende.stichtag > heute ? " Auch er ist erst geplant. Rechne nach der Zustellung neu." : ""}`] : []),
  ];
  const offeneRechtsfragen = [
    ...(schritte.some((s) => s.text.includes(" mal ")) ? [`Preise: Das Programm rechnet mit Jahreswerten, so wie die Finanzverwaltung im Erbfall (H E 5.1 (2) ErbStH). Ob zu Lebzeiten stattdessen Monatswerte zählen, ist nicht amtlich belegt.${d.preisindexEnde === null ? "" : " Der Wert am Ende kommt aus deiner Angabe und ist vorläufig, bis es den Jahreswert gibt."}`] : []),
    ...(d.ende.danach === "wieder-zugewinn" ? ["Wie lange die Gütertrennung vor der Rückkehr dauern muss, ist nicht amtlich belegt."] : []),
    ...(d.zahlungen.some((z) => z.art !== "geld" && z.vertragAm < d.ende.beendetAm) ? ["Der Vertrag über die Sache ist älter als der Anspruch. Das Programm rechnet sie als Verkauf, weil sie erst danach übergeht. Ob es auf den Vertrag ankommt, ist nicht amtlich belegt. Bei einem Grundstück, das auf einen künftigen Anspruch angerechnet wurde, hat das FG Niedersachsen einen Kauf angenommen (9 K 170/24). Der BFH prüft das noch (IX R 4/26)."] : []),
    ...(scheidungsausnahme ? ["Scheidung: Ob die neue Ausnahme für selbst bewohnte Wohnungen (§ 23 Abs. 1 Satz 1 Nr. 1 Satz 4 EStG) auch gilt, wenn die Wohnung auf den Zugewinn angerechnet wird, hat das Finanzamt noch nicht veröffentlicht."] : []),
  ];
  return {
    art: "zugewinn", namen: [d.personen[0].name, d.personen[1].name], ende: d.ende, geplant, jahr, schritte, zugewinnCent,
    zahlt: beteiligt ? zahlt : null, bekommt: beteiligt ? andere : null, forderungCent, begrenzt, vereinbartCent: d.vereinbart, ueberAnspruchCent, verzichtCent, geschenke, bezahltCent, offenCent,
    immobilien, anteile, hinweise, offeneRechtsfragen, nichtUnterstuetzt: ZUGEWINN_NICHT_UNTERSTUETZT,
    quellen: Object.entries(wissen.datei.quellen).filter(([id]) => (NUR_WENN[id] ?? (() => true))(d)).map(([, q]) => q),
  };
}
