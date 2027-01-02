import type { EstEintragung } from "../einkommensteuer/eintragungen.ts";
import { auf } from "../einkommensteuer/runden.ts";
import { jahrVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import type { Denkmalmassnahme, Eigenheim, Mietdenkmal } from "./format.ts";

export interface Denkmalabzug {
  text: string;
  /** Kosten nach Abzug der Zuschüsse bis zu diesem Jahr */
  basisCent: Cent;
  satzProzent: number;
  /** 1 im Jahr, in dem die Arbeiten fertig wurden */
  nummer: number;
  letztesJahr: number;
  betragCent: Cent;
}

/** Erhöhte Abschreibung einer Maßnahme an einem vermieteten Gebäude */
export interface Mietdenkmaljahr extends Denkmalabzug {
  /** Danach noch nicht abgezogen */
  restCent: Cent;
  /** So geht es weiter, wenn kein Zuschuss mehr kommt */
  plan: { jahr: number; betragCent: Cent }[];
}

const basis = (m: Denkmalmassnahme, jahr: number): Cent => m.kosten - summe(m.zuschuesse.filter((z) => z.jahr <= jahr).map((z) => z.betrag));

/** §§ 7h und 7i EStG. Ein Zuschuss mindert ab dem Jahr der Bewilligung, frühere Jahre bleiben (R 7a Abs. 4 EStR). */
export function erhoehteAbschreibung(m: Mietdenkmal, jahr: number, hinweise: string[]): Mietdenkmaljahr {
  const w = ladeWissen("denkmal", jahr);
  const start = jahrVon(m.abgeschlossen);
  const letztesJahr = start + w.wert("jahreAnfang") + w.wert("jahreEnde") - 1;
  const satz = (j: number): number => w.wert(j - start < w.wert("jahreAnfang") ? "satzAnfang" : "satzEnde");
  const betrag = (j: number, bisher: Cent): Cent => Math.max(0, Math.min(anteil(basis(m, j), satz(j), 100), basis(m, j) - bisher));
  const wo = `denkmal „${m.text}“`;

  let hoechstens = 0;
  for (let j = start; j < jahr; j++) hoechstens += betrag(j, hoechstens);
  // Ein Euro je Jahr geht als Rundung im Formular durch.
  const rundung = 100 * (jahr - start);
  if (m.bisherAbgezogen > hoechstens + rundung) throw new SteuernFehler(`${wo}: „bisherAbgezogen“ ist ${alsText(m.bisherAbgezogen)}. Nach den Angaben waren bis ${jahr - 1} höchstens ${alsText(hoechstens)} erlaubt. Bitte mit den letzten Steuerbescheiden vergleichen.`);
  if (m.bisherAbgezogen < hoechstens - rundung) hinweise.push(`„${m.text}“: Bis ${jahr - 1} waren ${alsText(hoechstens)} möglich, abgezogen sind ${alsText(m.bisherAbgezogen)}. Vergessene Beträge lassen sich nicht nachholen (R 7h Abs. 3 EStR). Bitte die alten Bescheide prüfen.`);
  const basisCent = basis(m, jahr);
  if (m.bisherAbgezogen > basisCent) throw new SteuernFehler(`${wo}: Es ist schon mehr abgezogen, als nach den Zuschüssen an Kosten bleibt. Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);

  const betragCent = betrag(jahr, m.bisherAbgezogen);
  const plan: Mietdenkmaljahr["plan"] = [];
  let weg = m.bisherAbgezogen + betragCent;
  for (let j = jahr + 1; j <= letztesJahr; j++) {
    const cent = betrag(j, weg);
    if (cent > 0) plan.push({ jahr: j, betragCent: cent });
    weg += cent;
  }
  if (basisCent - weg >= 100) hinweise.push(`„${m.text}“: Nach ${letztesJahr} bleiben ${alsText(basisCent - weg)} übrig. Sie kommen dann zu den Kosten des Gebäudes (§ 7h Abs. 1 Satz 5 EStG). Das rechnet das Programm nicht.`);
  return { text: m.text, basisCent, satzProzent: satz(jahr), nummer: jahr - start + 1, letztesJahr, betragCent, restCent: basisCent - m.bisherAbgezogen - betragCent, plan };
}

const zuschussText = (m: Denkmalmassnahme, basisCent: Cent): string => (basisCent === m.kosten ? "" : `, Kosten ${alsText(m.kosten)} minus Zuschüsse ${alsText(m.kosten - basisCent)}`);
const norm = (m: Denkmalmassnahme): string => (m.art === "denkmal" ? "§ 7i EStG" : "§ 7h EStG");

export const mietdenkmalRechenweg = (m: Mietdenkmal, d: Mietdenkmaljahr): string =>
  `Erhöhte Abschreibung „${m.text}“, Jahr ${d.nummer} bis ${d.letztesJahr}: ${d.satzProzent} % von ${alsText(d.basisCent)}${zuschussText(m, d.basisCent)} = ${alsText(anteil(d.basisCent, d.satzProzent, 100))}${d.betragCent < anteil(d.basisCent, d.satzProzent, 100) ? `, übrig sind nur noch ${alsText(d.betragCent)}` : ""}. Es zählt immer das ganze Jahr (${norm(m)}).`;

export const MIETDENKMAL_HINWEISE: readonly string[] = [
  "Erhöhte Abschreibung: Leg die Bescheinigung dem Finanzamt vor. Es ist an sie gebunden, prüft aber selbst, ob es Baukosten oder Reparaturen sind, welche Zuschüsse es gab und wem die Kosten gehören (R 7h Abs. 4 und 5 EStR). Ändert sich bei einem Denkmal die Planung, muss auch das vorher mit der Behörde abgestimmt sein (H 7i EStH).",
  "Verkaufst du innerhalb von zehn Jahren nach dem Kauf, erhöht jede abgezogene Abschreibung den steuerpflichtigen Gewinn, auch die erhöhte (§ 23 Abs. 3 Satz 4 EStG). Im Jahr des Verkaufs zählt noch der ganze Jahresbetrag (H 7i EStH).",
  "Reparaturen am Denkmal oder im Sanierungsgebiet, die keine Baukosten sind, kannst du mit Bescheinigung auf 2 bis 5 Jahre verteilen (§§ 11a und 11b EStG). Sie gehören unter „erhaltung“, nicht unter „denkmal“.",
];

export interface Eigenheimabzug {
  objekt: string;
  /** Volle Euro, zu Gunsten gerundet */
  abzugCent: Cent;
  basisCent: Cent;
  /** Davon im Steuerjahr fertig geworden */
  neuCent: Cent;
  oeffentlicheZuschuesseCent: Cent;
  massnahmen: Denkmalabzug[];
  /** Hält die Abgabe nicht auf, muss aber sichtbar sein. Ohne den Namen des Hauses: Den setzt jede Ausgabe selbst davor. */
  offeneRechtsfragen: string[];
}

/** § 10f EStG: jedes Jahr derselbe Teil der Kosten, wie Sonderausgaben */
export function eigenheimabzuege(liste: readonly Eigenheim[], jahr: number): Eigenheimabzug[] {
  if (liste.length === 0) return [];
  const w = ladeWissen("denkmal", jahr);
  return liste.map((g) => {
    const massnahmen = g.massnahmen.map((m): Denkmalabzug => {
      const start = jahrVon(m.abgeschlossen);
      const basisCent = basis(m, jahr);
      return { text: m.text, basisCent, satzProzent: w.wert("satzEigen"), nummer: jahr - start + 1, letztesJahr: start + w.wert("jahreEigen") - 1, betragCent: anteil(basisCent, w.wert("satzEigen"), 100) };
    });
    return {
      objekt: g.objekt, massnahmen, abzugCent: auf(summe(massnahmen.map((m) => m.betragCent))), basisCent: summe(massnahmen.map((m) => m.basisCent)),
      neuCent: summe(massnahmen.filter((m) => m.nummer === 1).map((m) => m.basisCent)), oeffentlicheZuschuesseCent: summe(g.massnahmen.map((m) => m.oeffentlicheZuschuesseImJahr)),
      offeneRechtsfragen: g.einzugImJahr ? [`Du hast ${jahr} nicht das ganze Jahr im eigenen Haus gewohnt. Gerechnet ist trotzdem der ganze Jahresbetrag, weil die Arbeiten im selben Jahr fertig wurden. Dafür spricht das Finanzgericht Niedersachsen (06.05.2013, 9 K 279/12): Entschieden hat es aber einen Auszug, das erste Jahr steht nur in der Begründung. Viele Fachleute wollen nach Monaten kürzen, und das Finanzamt kann das auch tun. Nenn ihm den Tag des Einzugs. Lass das Jahr nicht einfach aus: Nachholen geht wohl nicht (R 10f und R 7h Abs. 3 EStR).`] : [],
    };
  });
}

export const eigenheimRechenweg = (liste: readonly Eigenheimabzug[]): string[] => liste.flatMap((g) => g.massnahmen.map((m) =>
  `„${g.objekt}“, ${m.text}: ${m.satzProzent} % von ${alsText(m.basisCent)} nach Zuschüssen = ${alsText(m.betragCent)}, Jahr ${m.nummer} bis ${m.letztesJahr}. Das zählt neben dem Pauschbetrag für Sonderausgaben (§ 10f EStG).`));

/** `einkommenCent`: nach allen Abzügen. Ist es negativ, wirkt ein Teil des Abzugs nicht. */
export function eigenheimHinweise(liste: readonly Eigenheimabzug[], jahr: number, einkommenCent: Cent): string[] {
  if (liste.length === 0) return [];
  const verloren = Math.min(summe(liste.map((g) => g.abzugCent)), Math.max(0, -einkommenCent));
  const zeile = belegt(ladeWissen("denkmal", jahr), "eigenheim")?.zeile;
  return [
    ...(verloren > 0 ? [`Eigenes Denkmal: ${alsText(verloren)} vom Abzug wirken ${jahr} nicht, weil das Einkommen zu niedrig ist. § 10f EStG erlaubt keinen Übertrag in ein anderes Jahr.`] : []),
    ...liste.map((g) => `„${g.objekt}“: Jedes Haus braucht eine eigene Anlage FW, dazu die Bescheinigung als Kopie. Neben dem Abzug gehören dort${zeile ? ` in Zeile ${zeile}` : ""} auch die Kosten nach Zuschüssen hin: ${[g.neuCent > 0 ? `${jahr} fertig ${alsText(auf(g.neuCent))}` : "", g.basisCent > g.neuCent ? `aus früheren Jahren ${alsText(auf(g.basisCent - g.neuCent))}` : ""].filter(Boolean).join(", ")}.`),
    "Eigenes Denkmal: Der Abzug zählt nur für Jahre, in denen du dort wohnst. Ziehst du aus, endet er. Vermietest du danach, gelten andere Regeln, die das Programm nicht rechnet. Bei einem Verkauf erhöht dieser Abzug den Gewinn nicht, anders als die Abschreibung bei Vermietung (§ 23 Abs. 3 Satz 4 EStG).",
    "Eigenes Denkmal: Das Finanzamt prüft selbst, ob ein neues Gebäude entstanden ist, welche Zuschüsse es gab und wem die Kosten gehören. Den Abzug gibt es im ganzen Leben nur für ein Haus, bei Ehepaaren für zwei (§ 10f Abs. 3 EStG).",
  ];
}

const belegt = (w: Wissen, schluessel: string) => {
  const z = w.datei.zeilen[schluessel];
  return z?.status === "belegt" ? z : null;
};

export function eigenheimEintragungen(liste: readonly Eigenheimabzug[], jahr: number): EstEintragung[] {
  if (liste.length === 0) return [];
  const w = ladeWissen("denkmal", jahr);
  const eintrag = (objekt: string, schluessel: string, text: string, cent: Cent): EstEintragung => {
    const z = belegt(w, schluessel);
    return { formular: `Anlage FW: ${objekt}`, text, eingabe: String(cent / 100), zeile: z?.zeile ?? null, kennzahl: z ? z.kennzahl : null };
  };
  return liste.flatMap((g) => [
    eintrag(g.objekt, "eigenheim", "Abzugsbetrag bis zu 9 %, Bauantrag nach dem 31.12.2003", g.abzugCent),
    ...(g.oeffentlicheZuschuesseCent > 0 ? [eintrag(g.objekt, "zuschuss", `Zuschüsse aus öffentlichen Mitteln, ${jahr} erhalten oder bewilligt`, auf(g.oeffentlicheZuschuesseCent))] : []),
  ]);
}

export const DENKMAL_NICHT_UNTERSTUETZT = {
  vermietung: "Denkmal und Sanierungsgebiet: Objekte ohne Bescheinigung, gemeinsame Vermietung mit eigener Feststellungserklärung, Gebäude im Ausland, Arbeiten vor dem Kaufvertrag und der Rest nach zwölf Jahren. Die Steuerersparnis hängt am übrigen Einkommen und steht nur in der Einkommensteuer",
  eigenheim: "Eigenes Denkmal oder Haus im Sanierungsgebiet (§ 10f EStG): Häuser ohne Bescheinigung, Kauf mit Arbeiten, die nicht erst nach dem Kaufvertrag begannen, das Jahr des Auszugs, Einzug in einem späteren Jahr als dem der Fertigstellung (nur für dieses Jahr), teilweise vermietete oder anders genutzte Häuser, Miteigentum mit anderen, geerbte Häuser, spätere Zuschüsse, Wechsel zwischen Vermietung und eigener Nutzung und der alte Satz von 10 % bei einem Bauantrag vor 2004",
} as const;
