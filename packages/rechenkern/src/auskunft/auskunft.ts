import { type Tag, jahrVon, naechsterWerktag, plusMonate, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { antrag } from "./antrag.ts";
import { AUSKUNFT_NICHT_UNTERSTUETZT, AUSKUNFT_STEUERN, AUSKUNFT_TEXTE, type Auskunftsdatei, type Auskunftsteuer, type Auskunfttext, type Auswirkung } from "./format.ts";
import { type Gebuehrenschritt, wertgebuehr, zeitgebuehr } from "./gebuehr.ts";
import { leseAuskunft } from "./lesen.ts";

export interface Gegenstandswert {
  zeilen: { text: string; eigeneAnsichtCent: Cent; gegenansichtCent: Cent; unterschiedCent: Cent }[];
  summeCent: Cent;
  /** Über so viele Jahre ist der Durchschnitt gebildet. 1: kein Durchschnitt */
  jahre: number;
  wertCent: Cent;
}

export type Auskunftsgebuehr =
  | { art: "wert"; gebuehrCent: Cent; schritte: Gebuehrenschritt[] }
  | { art: "zeit"; jeHalbeStundeCent: Cent; freiUnterMinuten: number; beispiele: { stunden: number; gebuehrCent: Cent }[] };

export interface Auskunftsergebnis {
  art: "auskunft";
  vorhaben: string;
  antragsteller: string[];
  eingang: Tag;
  umsetzungAb: Tag;
  heute: Tag;
  /** „umsetzungAb“ ist erreicht oder vorbei. Ist der Schritt passiert, gibt es keine Auskunft mehr. */
  zuSpaet: boolean;
  /** Gehört vor alles andere, auch vor die Vorlage: Der Schritt ist vorbei oder liegt vor der Entscheidung. */
  warnung: string | null;
  /** Was im Antrag noch fehlt. Solange etwas fehlt, gibt es keine Vorlage. */
  fehlt: string[];
  gegenstandswert: Gegenstandswert | null;
  gebuehr: Auskunftsgebuehr;
  /** Bis dahin soll das Finanzamt entscheiden. Sicher ist das nicht. */
  entscheidungBis: Tag;
  brief: string | null;
  hinweise: string[];
  offeneRechtsfragen: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

const BEISPIEL_STUNDEN = [2, 5, 10];
/** Fallen einmal an, nie jedes Jahr neu */
const EINMALIG: readonly Auskunftsteuer[] = ["schenkungsteuer", "grunderwerbsteuer"];
const UNGEKLAERT = "Sonst ist nicht amtlich geklärt, wie zu rechnen ist. Dann wird nichts berechnet. Frag das Finanzamt oder eine Steuerberatung.";

/** Der Durchschnitt gilt nur bei Dauersachverhalten (AEAO zu § 89 AO, Nr. 4.2.3). Eine einmalige Steuer würde er zu klein machen. */
function pruefeDauer(steuerarten: readonly Auskunftsteuer[], auswirkungen: readonly Auswirkung[]): void {
  const fehler = steuerarten.flatMap((steuer) => {
    const name = AUSKUNFT_STEUERN[steuer];
    if (EINMALIG.includes(steuer)) return [`${name}: Sie fällt einmal an. Der Durchschnitt mehrerer Jahre gilt nur, wenn sich ein Fall jedes Jahr auswirkt (AEAO zu § 89 AO, Nr. 4.2.3). Wirkt sich dein Fall insgesamt nur einmal aus, trag bei „zeitraum“ null ein. ${UNGEKLAERT}`];
    const zeilen = auswirkungen.filter((a) => a.steuer === steuer);
    const gleich = zeilen.filter((a) => a.eigeneAnsicht === a.gegenansicht);
    if (gleich.length === 0 || gleich.length === zeilen.length) return [];
    return [`${name}: In ${gleich.map((a) => a.jahr).join(", ")} gibt es keinen Unterschied. Der Durchschnitt mehrerer Jahre gilt nur, wenn sich ein Fall jedes Jahr auswirkt (AEAO zu § 89 AO, Nr. 4.2.3). Wirkt sich dein Fall insgesamt nur einmal aus, trag bei „zeitraum“ null ein. ${UNGEKLAERT}`];
  });
  if (fehler.length > 0) throw new SteuernFehler(fehler);
}

/** Steuer nach der eigenen Ansicht gegen Steuer nach der gegenteiligen, bei mehreren Jahren im Durchschnitt (AEAO zu § 89 AO, Nr. 4.2.2 und 4.2.3). */
function berechneWert(d: Auskunftsdatei): Gegenstandswert | null {
  if (d.gegenstandswert.art === "nicht-bestimmbar") return null;
  const zeilen = d.gegenstandswert.auswirkungen.map((a) => ({
    text: `${AUSKUNFT_STEUERN[a.steuer]}${a.jahr === null ? "" : ` ${a.jahr}`}`, eigeneAnsichtCent: a.eigeneAnsicht, gegenansichtCent: a.gegenansicht, unterschiedCent: a.gegenansicht - a.eigeneAnsicht,
  }));
  const falschHerum = zeilen.filter((z) => z.unterschiedCent < 0);
  if (falschHerum.length > 0) {
    throw new SteuernFehler(falschHerum.map((z) => `${z.text}: Nach deiner Ansicht wäre die Steuer höher als nach der gegenteiligen. Sind die Beträge vertauscht? Wenn nicht, ist nicht amtlich geklärt, wie gegenzurechnen ist. Dann wird nichts berechnet. Frag das Finanzamt oder eine Steuerberatung.`));
  }
  const summeCent = summe(zeilen.map((z) => z.unterschiedCent));
  if (summeCent === 0) throw new SteuernFehler("Nach deinen Beträgen ist die Steuer auf beiden Wegen gleich. Eine verbindliche Auskunft setzt erhebliche steuerliche Auswirkungen voraus (§ 89 Abs. 2 Satz 1 AO). Bitte die Beträge prüfen.");
  const jahre = d.zeitraum ? d.zeitraum.bis - d.zeitraum.von + 1 : 1;
  if (jahre > 1) pruefeDauer(d.steuerarten, d.gegenstandswert.auswirkungen);
  return { zeilen, summeCent, jahre, wertCent: anteil(summeCent, 1, jahre) };
}

function berechneGebuehr(wert: Gegenstandswert | null, wissen: Wissen): Auskunftsgebuehr {
  if (wert) return { art: "wert", ...wertgebuehr(wert.wertCent, wissen) };
  return {
    art: "zeit", jeHalbeStundeCent: wissen.wert("zeitgebuehrJeHalbeStunde"), freiUnterMinuten: wissen.wert("zeitgebuehrAbMinuten"),
    beispiele: BEISPIEL_STUNDEN.map((stunden) => ({ stunden, gebuehrCent: zeitgebuehr(stunden * 60, wissen) })),
  };
}

/** Prüft, ob ein Antrag auf verbindliche Auskunft möglich ist, rechnet die Gebühr und setzt die Texte des Menschen in die Vorlage. */
export function berechneAuskunft(inhalt: string, heute: Tag): Auskunftsergebnis {
  const d = leseAuskunft(inhalt);
  const wissen = ladeWissen("auskunft", jahrVon(d.eingang));
  const gegenstandswert = berechneWert(d);
  const gebuehr = berechneGebuehr(gegenstandswert, wissen);
  const monate = wissen.wert("entscheidungMonate");
  const entscheidungBis = naechsterWerktag(plusMonate(d.eingang, monate));

  const zuSpaet = d.umsetzungAb <= heute;
  const warnung = zuSpaet
    ? "ACHTUNG: Der geplante Tag ist erreicht oder vorbei. Ist der Schritt passiert, gibt es keine verbindliche Auskunft mehr."
    : d.umsetzungAb <= entscheidungBis
      ? `ACHTUNG: Die Zeit ist zu knapp. Der Schritt ist ab ${tagAlsText(d.umsetzungAb)} geplant, das Finanzamt soll aber erst bis ${tagAlsText(entscheidungBis)} entscheiden. Machst du den Schritt vorher, gibt es keine Auskunft mehr (AEAO zu § 89 AO, Nr. 3.5.2), und der Antrag kann trotzdem Gebühr kosten. Verschieb den Schritt oder frag vorher, wie lange es dauert.`
      : null;
  const fehlt = (Object.keys(AUSKUNFT_TEXTE) as Auskunfttext[]).filter((t) => d.texte[t].length === 0).map((t) => `„${t}“: ${AUSKUNFT_TEXTE[t]}`);
  if (d.erlaeuterung.length === 0) fehlt.push(`„erlaeuterung“: ${gegenstandswert ? "Wie du auf die Steuerbeträge kommst" : "Warum sich der Wert weder ausrechnen noch schätzen lässt"} (§ 89 Abs. 4 Satz 2 AO)`);

  if (zuSpaet) fehlt.push(`„umsetzungAb“: Der ${tagAlsText(d.umsetzungAb)} liegt nicht mehr in der Zukunft. Ist der Schritt passiert, ist eine Auskunft ausgeschlossen (AEAO zu § 89 AO, Nr. 3.5.2). Ist er nur verschoben, trag den neuen Tag ein.`);

  const mindestwert = wissen.wert("gebuehrAbWert");
  const hinweise = [
    ...(fehlt.length > 0 ? ["Ein unvollständiger Antrag kann abgelehnt werden und trotzdem Gebühr kosten (AEAO zu § 89 AO, Nr. 4.5.1). Füll zuerst alles aus."] : []),
    "Warte mit dem Schritt auf die schriftliche Antwort. Keine Antwort in sechs Monaten ist keine Zustimmung (AEAO zu § 89 AO, Nr. 3.5).",
    "Die Gebühr kostet der Antrag, nicht das Ja: Sie fällt auch an, wenn das Finanzamt ablehnt oder anderer Ansicht ist (AEAO zu § 89 AO, Nr. 4.1.1). Nimmst du ihn zurück, bevor die Bearbeitung beginnt, sinkt sie auf null, danach nur zum Teil (Nr. 4.5.2).",
    `Zeit zum Zahlen: ${wissen.wert("zahlungMonate")} Monat nach Bekanntgabe des Gebührenbescheids (§ 89 Abs. 3 Satz 3 AO). Das Finanzamt kann mit der Antwort bis dahin warten.`,
    ...(gegenstandswert && gegenstandswert.wertCent < mindestwert ? [`Setzt das Finanzamt einen Gegenstandswert ab ${alsText(mindestwert)} an, kommt doch eine Gebühr dazu.`, "Auskünfte gibt es nur bei erheblichen steuerlichen Auswirkungen (§ 89 Abs. 2 Satz 1 AO). Bei kleinen Beträgen kann es daran scheitern."] : []),
    ...(gegenstandswert && gegenstandswert.wertCent > wissen.wert("hoechstwert") ? [`Die Gebühr rechnet höchstens mit ${alsText(wissen.wert("hoechstwert"))}.`] : []),
    ...(gegenstandswert ? [] : ["Eine Zeitgebühr gibt es nur, wenn sich der Wert auch nicht schätzen lässt (§ 89 Abs. 6 AO). Kann das Finanzamt ihn schätzen, gilt die Gebühr aus dem Wert."]),
    ...(d.gewerbesteuer === "ausgenommen" ? ["Die Gewerbesteuer ist ausgenommen. Dann zählt sie für die Gebühr nicht mit, und die Auskunft sagt dazu nichts."] : []),
    ...(d.gewerbesteuer === "nicht-betroffen" && d.steuerarten.includes("koerperschaftsteuer") ? ["Bei einer GmbH, UG oder AG ändert sich mit der Körperschaftsteuer meist auch die Gewerbesteuer. Dann zählt sie für die Gebühr mit, wenn du sie nicht ausdrücklich ausnimmst (AEAO zu § 89 AO, Nr. 4.2.2). Prüf „gewerbesteuer“, sonst ist die Gebühr zu niedrig."] : []),
    ...(gegenstandswert && gegenstandswert.jahre > 1 ? ["Der Durchschnitt gilt nur, wenn sich der Fall jedes Jahr auswirkt (AEAO zu § 89 AO, Nr. 4.2.3). Steckt in einem Jahr eine einmalige Steuer, ist die Gebühr zu niedrig."] : []),
    ...(d.steuerarten.some((s) => s === "einkommensteuer" || s === "koerperschaftsteuer") ? ["Soli und Kirchensteuer zählen für die Gebühr nicht mit (AEAO zu § 89 AO, Nr. 4.2.2). Sie dürfen in deinen Beträgen nicht enthalten sein."] : []),
    d.einbringung
      ? "Zuständig ist das Finanzamt der übernehmenden Gesellschaft (§ 1 Abs. 3 Nr. 5 StAuskV). Für alle zusammen gibt es nur eine Gebühr, jeder haftet für den ganzen Betrag (§ 89 Abs. 3 Satz 2 AO)."
      : "Zuständig ist das Finanzamt, das nach dem Schritt für die Steuer zuständig wäre. Das muss nicht dein heutiges sein. Eine Auskunft vom falschen Finanzamt bindet nicht (AEAO zu § 89 AO, Nr. 3.3.2.2 und 3.6). Frag im Zweifel vorher dort nach.",
    ...(d.einbringung && d.empfangsbevollmaechtigt === null ? ["Ihr sollt eine Person nennen, die alle Briefe für euch bekommt: „empfangsbevollmaechtigt“ (§ 1 Abs. 2 Satz 2 StAuskV)."] : []),
    ...(!d.einbringung && d.steuerarten.length > 1 ? ["Für mehrere Steuern können verschiedene Finanzämter zuständig sein. Frag vorher, ob eines für alle antwortet (AEAO zu § 89 AO, Nr. 3.3.2.3)."] : []),
    ...(d.steuerarten.includes("schenkungsteuer") ? ["Bei einer Schenkung schulden Schenker und Beschenkter die Steuer (§ 20 Abs. 1 ErbStG). Die Auskunft bindet nur für den, der sie beantragt (§ 2 Abs. 1 StAuskV). Frag das Finanzamt für Schenkungsteuer, wer den Antrag stellen soll."] : []),
    "Die Auskunft bindet nur, wenn du den Schritt so machst wie beschrieben. Ändert sich das Gesetz, gilt sie nicht mehr. War sie falsch, kann das Finanzamt sie für die Zukunft ändern (§ 2 Abs. 1, 3 und 4 StAuskV).",
    "Das Finanzamt kann ablehnen, z. B. wenn bald ein Gesetz oder Urteil zu der Frage kommt (AEAO zu § 89 AO, Nr. 3.5.4).",
    "Das Programm prüft nicht, ob deine Ansicht stimmt, ob deine Texte genau genug sind und ob sich der Antrag lohnt. Deine Steuerbeträge übernimmt es, wie sie sind.",
  ];

  // Nur die Quellen, die zu diesem Fall gehören
  const passt = (id: string): boolean => (id === "erbstg20" ? d.steuerarten.includes("schenkungsteuer") : id === "estg42e" ? false : id.startsWith("gkg") ? gegenstandswert !== null : true);

  return {
    art: "auskunft", vorhaben: d.vorhaben, antragsteller: d.antragsteller.map((a) => a.name), eingang: d.eingang, umsetzungAb: d.umsetzungAb, heute,
    zuSpaet, warnung, fehlt, gegenstandswert, gebuehr, entscheidungBis,
    brief: fehlt.length > 0 ? null : antrag(d, gegenstandswert),
    hinweise,
    offeneRechtsfragen: [
      "Ab welchem Betrag steuerliche Auswirkungen „erheblich“ sind, steht weder im Gesetz noch im Anwendungserlass.",
      ...(d.einbringung && gegenstandswert ? ["Ob bei einem gemeinsamen Antrag die Auswirkungen aller Beteiligten zusammenzählen, steht nicht ausdrücklich im Anwendungserlass. Das Programm zählt alles zusammen, was du einträgst. Die Gebühr kann niedriger sein."] : []),
      ...(d.zeitraum && gegenstandswert && gegenstandswert.jahre > 1 ? ["Der Anwendungserlass verlangt den Durchschnitt eines Jahres, nennt aber nicht, über welche Jahre. Das Programm nimmt den Zeitraum, für den du die Auskunft beantragst."] : []),
    ],
    quellen: Object.entries(wissen.datei.quellen).filter(([id]) => passt(id)).map(([, q]) => q), nichtUnterstuetzt: AUSKUNFT_NICHT_UNTERSTUETZT,
  };
}
