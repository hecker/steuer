import { type Tag, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { type EBilanzwissen, type Taxonomieposition, ladeWissen } from "../gemeinsam/wissen.ts";
import type { Saldo } from "../holding/abschluss.ts";
import type { Gesellschaftsangaben } from "../holding/format.ts";

export const E_BILANZ_HINWEIS = "Die Datei ist ein Entwurf: gebaut nach der amtlichen Taxonomie, aber nicht mit ERiC geprüft, dem Prüfprogramm der Finanzverwaltung. Vor der Abgabe in einem E-Bilanz-Programm prüfen. „Mein ELSTER“ nimmt keine E-Bilanz an.";

const TAXONOMIE_6_9 = "2025-04-01";

export interface Nachweis {
  konto: string;
  name: string;
  position: string;
  betragCent: Cent;
}

/** Ein Betrag je Position, um den die Steuerbilanz von der Handelsbilanz abweicht. Plus heißt: dort höher. */
export interface Abweichung {
  position: string;
  /** Schon in früheren Jahren entstanden, nur bei der Bilanz */
  vorjahreCent: Cent;
  jahrCent: Cent;
}

/** Was Holding und GmbH für die Datei liefern */
export interface Bilanzdaten {
  jahr: number;
  name: string;
  rechtsform: string;
  angaben: Gesellschaftsangaben;
  salden: readonly Saldo[];
  /** Position eines Kontos, außer der Ergebnisverwendung */
  position: (saldo: Saldo, w: EBilanzwissen) => Taxonomieposition | undefined;
  /** Füllt den Anlagenspiegel */
  anlagen: (p: Positionen) => void;
  jahresergebnisCent: Cent;
  einstellungRuecklageCent: Cent;
  bilanzsummeCent: Cent;
  /** Schlusssalden des Vorjahres */
  vorjahr: ReadonlyMap<string, Cent>;
  /** Nur im Gründungsjahr: Beginn und Eigenkapital der Eröffnungsbilanz. Sie tritt an die Stelle des Vorjahres (§ 6 Abs. 1 EStDV). */
  eroeffnung: { am: Tag; eigenkapitalCent: Cent } | null;
  einlagenCent: Cent;
  ausschuettungenCent: Cent;
  /** Leer, wenn Handels- und Steuerbilanz gleich sind */
  abweichungen?: readonly Abweichung[];
}

/** Was Holding und GmbH für die Datei der Eröffnungsbilanz liefern */
export interface Eroeffnungsdaten extends Pick<Bilanzdaten, "jahr" | "name" | "rechtsform" | "angaben" | "salden" | "position"> {
  /** Tag der Eröffnungsbilanz, zugleich Beginn des Wirtschaftsjahres */
  am: Tag;
  bilanzsummeCent: Cent;
}

/** Werte je Position. Jeder Betrag zählt auch in allen Oberpositionen mit. */
export class Positionen {
  readonly werte = new Map<string, Cent>();
  private readonly summen: EBilanzwissen["summen"];

  constructor(summen: EBilanzwissen["summen"]) {
    this.summen = summen;
  }

  addiere(position: string, betrag: Cent): void {
    let [ziel, wert] = [position, betrag];
    for (;;) {
      this.werte.set(ziel, summe([this.werte.get(ziel) ?? 0, wert]));
      const ober = this.summen[ziel];
      if (!ober) return;
      ziel = String(ober[0]);
      wert *= Number(ober[1]);
    }
  }

  wert(position: string): Cent {
    return this.werte.get(position) ?? 0;
  }
}

function kontennachweise(d: Pick<Bilanzdaten, "salden" | "position">, w: EBilanzwissen, mitVerwendung: boolean): Nachweis[] {
  return d.salden.map((saldo) => {
    const { konto, name, saldoCent } = saldo;
    const position = mitVerwendung && konto === "2040" ? w.ergebnisverwendung["2040"]
      : mitVerwendung && konto === "2020" ? w.ergebnisverwendung[saldoCent < 0 ? "2020 Gewinn" : "2020 Verlust"]
      : d.position(saldo, w);
    if (!position?.[0]) throw new SteuernFehler(`E-Bilanz: Für das Konto ${konto} (${name}) fehlt die Position.`);
    return { konto, name, position: position[0], betragCent: position[1] === "soll" ? saldoCent : -saldoCent };
  });
}

/** Überleitung von der Handels- zur Steuerbilanz (§ 60 Abs. 2 EStDV). Sie gilt je Position, deshalb auch für jede Oberposition. */
interface Ueberleitung {
  vorjahre: Positionen;
  jahr: Positionen;
}

const steuerwert = (p: Positionen, u: Ueberleitung, position: string): Cent => p.wert(position) + u.vorjahre.wert(position) + u.jahr.wert(position);

/** Mit den Werten der Steuerbilanz (Technischer Leitfaden, B.14.3.2.12) */
function bucheBetriebsvermoegen(p: Positionen, u: Ueberleitung, d: Bilanzdaten): void {
  p.addiere("BVV.profitLoss.assetsCurrentYear", steuerwert(p, u, "bs.eqLiab.equity"));
  const anfang = d.eroeffnung ? d.eroeffnung.eigenkapitalCent : summe(["2000", "2005", "2010", "2015", "2020", "2030"].map((k) => d.vorjahr.get(k) ?? 0));
  p.addiere("BVV.profitLoss.assetsPreviousYear.assets", anfang + u.vorjahre.wert("bs.eqLiab.equity"));
  for (const [position, cent] of [["withdrawalDistrib", d.ausschuettungenCent], ["contribution", d.einlagenCent]] as const) {
    if (cent !== 0) p.addiere(`BVV.profitLoss.${position}`, cent);
  }
}

function pruefe(p: Positionen, u: Ueberleitung, d: Bilanzdaten, mitVerwendung: boolean): void {
  const mehr = u.jahr.wert("bs.eqLiab.equity");
  const gleich: [string, Cent, Cent][] = [
    ["Aktiva", p.wert("bs.ass"), d.bilanzsummeCent],
    ["Passiva", p.wert("bs.eqLiab"), d.bilanzsummeCent],
    ["Jahresergebnis", p.wert("is.netIncome"), d.jahresergebnisCent],
    ["Überleitung der Vorjahre", u.vorjahre.wert("bs.ass"), u.vorjahre.wert("bs.eqLiab")],
    ["Überleitung des Jahres", u.jahr.wert("bs.ass"), u.jahr.wert("bs.eqLiab")],
    ["Ergebnis der Steuerbilanz", steuerwert(p, u, "is.netIncome"), d.jahresergebnisCent + mehr],
    ["Betriebsvermögensvergleich", p.wert("BVV.profitLoss"), d.jahresergebnisCent + mehr],
    ["Anlagenspiegel", p.wert("all"), steuerwert(p, u, "bs.ass.fixAss")],
    ...(mitVerwendung ? [["Bilanzgewinn", p.wert("incomeUse.gainLoss"), p.wert("bs.eqLiab.equity.profitLoss")] as [string, Cent, Cent]] : []),
  ];
  for (const [name, ist, soll] of gleich) {
    if (ist !== soll) throw new SteuernFehler(`Interner Fehler: E-Bilanz, ${name}: ${alsText(ist)} statt ${alsText(soll)}.`);
  }
}

/** Zeichen mit Bedeutung in XML ersetzen, Steuerzeichen sind dort verboten. */
const xml = (text: string): string =>
  text.replace(/[\u0000-\u001f\u007f\ufffe\uffff]|\p{Cs}/gu, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const euro = (cent: Cent): string => `${cent < 0 ? "-" : ""}${Math.floor(Math.abs(cent) / 100)}.${String(Math.abs(cent) % 100).padStart(2, "0")}`;

/** Stammdaten (GCD). `null` ist ein Mussfeld ohne Wert, eine Liste ein Tupel. */
type Stammdatum = readonly [string, string | null | readonly Stammdatum[]];

/** Woraus der Bericht besteht und für welche Zeit er gilt */
interface Bericht {
  art: "jahresabschluss" | "eroeffnungsbilanz";
  beginn: Tag;
  ende: Tag;
  stichtag: Tag;
  mitVerwendung: boolean;
  uebergeleitet: boolean;
}

function stammdaten(d: Pick<Bilanzdaten, "jahr" | "name" | "rechtsform" | "angaben">, stand: string, b: Bericht, erstellt: Tag): Stammdatum[] {
  const { jahr, angaben: e } = d;
  const { mitVerwendung, uebergeleitet } = b;
  const abschluss = b.art === "jahresabschluss";
  // Im Gründungsjahr gibt es kein Vorjahr. Die Mussfelder bleiben leer.
  const vorjahrEnde = e.vorjahrBeginn === null ? null : tag(jahr - 1, 12, 31);
  const bestandteil = (name: string, wert: string | null): Stammdatum => [`genInfo.report.id.reportElement.reportElements.${name}`, wert];
  const gesellschafter = "genInfo.company.id.shareholder";
  const nummer = "genInfo.company.id.idNo.type.companyId";
  return [
    ["genInfo.doc.id.generationDate", erstellt],
    ["genInfo.report.id.reportStatus", [["genInfo.report.id.reportStatus.reportStatus.E", "endgültig"]]],
    ["genInfo.report.id.revisionStatus", [["genInfo.report.id.revisionStatus.revisionStatus.E", "erstmalig"]]],
    ["genInfo.report.id.reportElement", [
      bestandteil("B", abschluss ? "Bilanz" : null), bestandteil("GuV", abschluss ? "GuV" : null), bestandteil("BVV", abschluss ? "Steuerlicher Betriebsvermögensvergleich" : null),
      bestandteil("BAL", abschluss ? "Anlagenspiegel (brutto)" : null), bestandteil("KS", "Kontensalden zu einer oder mehreren Positionen"),
      bestandteil("EV", mitVerwendung ? "Ergebnisverwendung" : null),
      bestandteil("STU", uebergeleitet ? "steuerliche Überleitungsrechnung" : null),
      bestandteil("EB", abschluss ? null : "Eröffnungsbilanz ohne GuV"),
      ...["KKE", "SGE", "SGEP"].map((name) => bestandteil(name, null)),
    ]],
    // Mit der Taxonomie 6.10 gestrichen
    ...(stand === TAXONOMIE_6_9 ? [bestandteil("transmissionNotYetPossible", null)] : []),
    ["genInfo.report.id.statementType", [abschluss
      ? ["genInfo.report.id.statementType.statementType.E", "Jahresabschluss"]
      : ["genInfo.report.id.statementType.statementType.EB", "Eröffnungsbilanz"]]],
    ["genInfo.report.id.statementType.tax", [["genInfo.report.id.statementType.tax.statementTypeTax.GHB", null]]],
    ["genInfo.report.id.incomeStatementendswithBalProfit", String(mitVerwendung)],
    ["genInfo.report.id.accountingStandard", [uebergeleitet
      ? ["genInfo.report.id.accountingStandard.accountingStandard.HGBM", "deutsches Handelsrecht"]
      : ["genInfo.report.id.accountingStandard.accountingStandard.HAOE", "deutsches Handelsrecht (sog. Einheitsbilanz)"]]],
    ["genInfo.report.id.specialAccountingStandard", [["genInfo.report.id.specialAccountingStandard.K", "Kerntaxonomie"]]],
    ["genInfo.report.id.incomeStatementFormat", [["genInfo.report.id.incomeStatementFormat.incomeStatementFormat.GKV", "Gesamtkostenverfahren"]]],
    ["genInfo.report.id.consolidationRange", [["genInfo.report.id.consolidationRange.consolidationRange.EA", "Einzelabschluss"]]],
    ["genInfo.report.period.fiscalYearBegin", b.beginn],
    ["genInfo.report.period.fiscalYearEnd", b.ende],
    ["genInfo.report.period.balSheetClosingDate", b.stichtag],
    ["genInfo.report.period.fiscalPreviousYearBegin", e.vorjahrBeginn],
    ["genInfo.report.period.fiscalPreviousYearEnd", vorjahrEnde],
    ["genInfo.report.period.balSheetClosingDatePreviousYear", vorjahrEnde],
    ["genInfo.company.id.name", d.name],
    ["genInfo.company.id.legalStatus", [d.rechtsform === "ug"
      ? ["genInfo.company.id.legalStatus.legalStatus.UG", "Unternehmergesellschaft (haftungsbeschränkt)"]
      : ["genInfo.company.id.legalStatus.legalStatus.GMBH", "Gesellschaft mit beschränkter Haftung"]]],
    ["genInfo.company.id.location.street", e.strasse],
    ["genInfo.company.id.location.houseNo", e.hausnummer],
    ["genInfo.company.id.location.zipCode", e.plz],
    ["genInfo.company.id.location.city", e.ort],
    ["genInfo.company.id.location.country", "Deutschland"],
    ["genInfo.company.id.idNo", [
      [`${nummer}.ST13`, e.steuernummer], [`${nummer}.STID`, null], [`${nummer}.STWID`, null], [`${nummer}.BF4`, e.steuernummer.slice(0, 4)],
    ]],
    ["genInfo.company.id.business", e.geschaeftstaetigkeit],
    ["genInfo.company.id.incomeClassification", [["genInfo.company.id.incomeClassification.trade", "Einkünfte aus Gewerbebetrieb"]]],
    ["genInfo.company.id.optionKStGs1a", null],
    ["genInfo.company.id.domesticBranchOfForeignCompany", [["genInfo.company.id.domesticBranchOfForeignCompany.other", null]]],
    ["genInfo.company.id.entityWithTaxablePurposeBusiness", [["genInfo.company.id.entityWithTaxablePurposeBusiness.normal", null]]],
    // Nur für Personengesellschaften, als Mussfeld trotzdem leer dabei
    [gesellschafter, [
      [`${gesellschafter}.name`, null], [`${gesellschafter}.id`, null],
      [`${gesellschafter}.group`, [[`${gesellschafter}.group.genPartnerFullyLiable`, null]]],
      [`${gesellschafter}.currentnumber`, null], [`${gesellschafter}.taxnumber`, null], [`${gesellschafter}.taxid`, null], [`${gesellschafter}.WID`, null],
      [`${gesellschafter}.legalStatus`, [[`${gesellschafter}.legalStatus.legalStatus.NPP`, null]]],
      [`${gesellschafter}.ShareDivideKey`, [[`${gesellschafter}.ShareDivideKey.numerator`, null], [`${gesellschafter}.ShareDivideKey.denominator`, null]]],
      [`${gesellschafter}.SpecialBalanceRequired`, null], [`${gesellschafter}.extensionRequired`, null],
    ]],
    ["genInfo.report.id.accordingTo", [
      ["genInfo.report.id.accordingTo.name", null],
      ["genInfo.report.id.accordingTo.idNo", [[`${nummer}.ST13`, null], [`${nummer}.BF4`, null]]],
      ["genInfo.report.id.accordingTo.yearEnd", null],
    ]],
  ];
}

function schreibeStammdatum([name, wert]: Stammdatum, tiefe: number): string[] {
  const rand = "  ".repeat(tiefe);
  const marke = `de-gcd:${name}`;
  if (Array.isArray(wert)) return [`${rand}<${marke}>`, ...(wert as readonly Stammdatum[]).flatMap((s) => schreibeStammdatum(s, tiefe + 1)), `${rand}</${marke}>`];
  // Die einzige Zahl in den Stammdaten braucht auch leer eine Einheit.
  const einheit = name.endsWith("shareholder.currentnumber") ? ' unitRef="PURE"' : "";
  if (wert === null) return [`${rand}<${marke} contextRef="D-AKTJAHR"${einheit} xsi:nil="true"/>`];
  return [`${rand}<${marke} contextRef="D-AKTJAHR">${xml(String(wert))}</${marke}>`];
}

function kopf({ art, beginn, stichtag }: Bericht, steuernummer: string, stand: string): string[] {
  const basis = "http://www.xbrl.de/taxonomies";
  const einheit = `<xbrli:entity><xbrli:identifier scheme="http://www.rzf-nrw.de/Steuernummer">${steuernummer}</xbrli:identifier></xbrli:entity>`;
  // Kontensalden gelten für das Ende des Zeitraums (Technischer Leitfaden, B.14.7). Bei der Eröffnungsbilanz endet er deshalb am Stichtag, nicht mit dem Wirtschaftsjahr (B.8.1, B.8.4).
  const zeitraum = `<xbrli:period><xbrli:startDate>${beginn}</xbrli:startDate><xbrli:endDate>${stichtag}</xbrli:endDate></xbrli:period>`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<xbrli:xbrl xmlns:xbrli="http://www.xbrl.org/2003/instance" xmlns:link="http://www.xbrl.org/2003/linkbase" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xbrldi="http://xbrl.org/2006/xbrldi" xmlns:iso4217="http://www.xbrl.org/2003/iso4217" xmlns:de-gcd="${basis}/de-gcd-${stand}" xmlns:de-gaap-ci="${basis}/de-gaap-ci-${stand}">`,
    `  <link:schemaRef xlink:type="simple" xlink:href="${basis}/de-gcd-${stand}/de-gcd-${stand}-shell.xsd"/>`,
    `  <link:schemaRef xlink:type="simple" xlink:href="${basis}/de-gaap-ci-${stand}/de-gaap-ci-${stand}-shell-fiscal.xsd"/>`,
    `  <xbrli:context id="I-AKTJAHR">${einheit}<xbrli:period><xbrli:instant>${stichtag}</xbrli:instant></xbrli:period></xbrli:context>`,
    `  <xbrli:context id="D-AKTJAHR">${einheit}${zeitraum}</xbrli:context>`,
    // Jeder Kontext muss benutzt sein (Technischer Leitfaden, B.14.7). Eine Eröffnungsbilanz hat keinen Anlagenspiegel.
    ...(art === "eroeffnungsbilanz" ? [] : [`  <xbrli:context id="D-ANLAGEN">${einheit}${zeitraum}<xbrli:scenario><xbrldi:explicitMember dimension="de-gaap-ci:dim_changes.nt.ass.gross">de-gaap-ci:bs.ass.fixAss</xbrldi:explicitMember><xbrldi:explicitMember dimension="de-gaap-ci:dim_taxTrans">de-gaap-ci:dim_taxBal</xbrldi:explicitMember></xbrli:scenario></xbrli:context>`]),
    '  <xbrli:unit id="EUR"><xbrli:measure>iso4217:EUR</xbrli:measure></xbrli:unit>',
    '  <xbrli:unit id="PURE"><xbrli:measure>xbrli:pure</xbrli:measure></xbrli:unit>',
  ];
}

/** Ein Tupel mit allen Abweichungen. Nur Positionen mit Betrag, leere Einträge sind unzulässig (Technischer Leitfaden, B.15.1). */
function schreibeUeberleitung({ vorjahre, jahr }: Ueberleitung): string[] {
  const basis = "de-gaap-ci:hbst.transfer";
  const betrag = (name: string, cent: Cent): string => `      <${name} contextRef="D-AKTJAHR" unitRef="EUR" decimals="2">${euro(cent)}</${name}>`;
  const eintraege = (anfang: string, art: string, mitVorjahren: boolean): string[] =>
    [...new Set([...vorjahre.werte.keys(), ...jahr.werte.keys()])].filter((name) => name.startsWith(anfang) && (vorjahre.wert(name) !== 0 || jahr.wert(name) !== 0)).flatMap((name) => [
      `    <${basis}.${art}>`,
      `      <${basis}.${art}.name contextRef="D-AKTJAHR">de-gaap-ci:${name}</${basis}.${art}.name>`,
      betrag(`${basis}.${art}.changeValueActualPeriod`, jahr.wert(name)),
      ...(mitVorjahren ? [betrag(`${basis}.${art}.changeValuePreviousPeriod`, vorjahre.wert(name))] : []),
      `    </${basis}.${art}>`,
    ]);
  return [
    `  <${basis}>`,
    `    <${basis}.kind><${basis}.kind.changeValue contextRef="D-AKTJAHR">Änderung der Wertansätze</${basis}.kind.changeValue></${basis}.kind>`,
    ...eintraege("bs.ass", "bsAss", true), ...eintraege("bs.eqLiab", "bsEqLiab", true), ...eintraege("is.", "isChangeNetIncome", false),
    `  </${basis}>`,
  ];
}

const kontext = (name: string): string => (name.startsWith("bs.") ? "I-AKTJAHR" : /^(all$|gross|accDepr|revaluation)/.test(name) ? "D-ANLAGEN" : "D-AKTJAHR");

/** Stammdaten, Beträge und Kontennachweise. `pflicht`: Mussfelder, ohne Wert stehen sie leer da. */
function schreibeDatei(d: Parameters<typeof stammdaten>[0], b: Bericht, stand: string, erstellt: Tag, pflicht: readonly string[], p: Positionen, nachweise: readonly Nachweis[], ueberleitung: readonly string[]): string {
  const zahlen = [...new Set([...pflicht, ...p.werte.keys()])].map((name) => {
    const wert = p.werte.get(name);
    const merkmale = `contextRef="${kontext(name)}" unitRef="EUR"`;
    return wert === undefined ? `  <de-gaap-ci:${name} ${merkmale} xsi:nil="true"/>` : `  <de-gaap-ci:${name} ${merkmale} decimals="2">${euro(wert)}</de-gaap-ci:${name}>`;
  });
  const konto = "de-gaap-ci:detailedInformation.accountbalances";
  return [
    ...kopf(b, d.angaben.steuernummer, stand),
    ...stammdaten(d, stand, b, erstellt).flatMap((s) => schreibeStammdatum(s, 1)),
    ...zahlen,
    ...ueberleitung,
    ...nachweise.flatMap((n) => [
      "  <de-gaap-ci:detailedInformation.accountBalances>",
      `    <${konto}.positionName contextRef="D-AKTJAHR">de-gaap-ci:${n.position}</${konto}.positionName>`,
      `    <${konto}.accountNumber contextRef="D-AKTJAHR">${n.konto}</${konto}.accountNumber>`,
      `    <${konto}.accountDescription contextRef="D-AKTJAHR">${xml(n.name)}</${konto}.accountDescription>`,
      `    <${konto}.amount contextRef="D-AKTJAHR" unitRef="EUR" decimals="2">${euro(n.betragCent)}</${konto}.amount>`,
      // Neu in 6.10. „true“ nur, wenn es zu einer Position kein Konto gibt (Änderungsnachweis 6.10).
      ...(stand === TAXONOMIE_6_9 ? [] : [`    <${konto}.notPossible contextRef="D-AKTJAHR" xsi:nil="true"/>`]),
      "  </de-gaap-ci:detailedInformation.accountBalances>",
    ]),
    "</xbrli:xbrl>",
    "",
  ].join("\n");
}

/** Eröffnungsbilanz nach § 5b Abs. 1 Satz 4 EStG: nur Bilanz und Kontennachweise, ohne GuV und Anlagenspiegel. */
export function schreibeEroeffnungsbilanz(d: Eroeffnungsdaten, erstellt: Tag): string {
  const w = ladeWissen("ebilanz", d.jahr).datei.ebilanz;
  if (!w) throw new SteuernFehler("Interner Fehler: Die Taxonomie fehlt.");
  // Der Stichtag muss vor dem Tag der Übermittlung liegen (Technischer Leitfaden, B.14.3.1.4).
  if (erstellt <= d.am) throw new SteuernFehler(`Eröffnungsbilanz: Die Datei gibt es erst nach dem ${tagAlsText(d.am)}.`);
  const p = new Positionen(w.summen);
  const nachweise = kontennachweise(d, w, false);
  for (const n of nachweise) p.addiere(n.position, n.betragCent);
  for (const [name, position] of [["Aktiva", "bs.ass"], ["Passiva", "bs.eqLiab"]] as const) {
    if (p.wert(position) !== d.bilanzsummeCent) throw new SteuernFehler(`Interner Fehler: Eröffnungsbilanz, ${name}: ${alsText(p.wert(position))} statt ${alsText(d.bilanzsummeCent)}.`);
  }
  const bericht: Bericht = { art: "eroeffnungsbilanz", beginn: d.am, ende: tag(d.jahr, 12, 31), stichtag: d.am, mitVerwendung: false, uebergeleitet: false };
  return schreibeDatei(d, bericht, w.stand, erstellt, w.pflicht.bilanz, p, nachweise, []);
}

/** E-Bilanz nach § 5b EStG als XBRL-Datei, mit Kontennachweisen. Es wird nichts versendet. */
export function schreibeEBilanz(d: Bilanzdaten, erstellt: Tag): string {
  const w = ladeWissen("ebilanz", d.jahr).datei.ebilanz;
  if (!w) throw new SteuernFehler("Interner Fehler: Die Taxonomie fehlt.");
  if (erstellt <= tag(d.jahr, 12, 31)) throw new SteuernFehler(`E-Bilanz: Das Jahr ${d.jahr} ist noch nicht vorbei.`);
  const mitVerwendung = d.einstellungRuecklageCent > 0;
  const p = new Positionen(w.summen);
  const nachweise = kontennachweise(d, w, mitVerwendung);
  for (const n of nachweise) p.addiere(n.position, n.betragCent);
  if (mitVerwendung) {
    p.addiere("incomeUse.gainLoss.netIncome", d.jahresergebnisCent);
    p.addiere("bs.eqLiab.equity.profitLoss", p.wert("incomeUse.gainLoss"));
  } else p.addiere("bs.eqLiab.equity.netIncome", d.jahresergebnisCent);
  p.addiere("is.netIncome", 0);
  // 0,00 heißt „war vorhanden“, leer heißt „gab es nicht“ (FAQ der Finanzverwaltung). Nur die Summe steht immer da.
  p.addiere("all", 0);
  d.anlagen(p);
  const u: Ueberleitung = { vorjahre: new Positionen(w.summen), jahr: new Positionen(w.summen) };
  for (const a of d.abweichungen ?? []) {
    u.vorjahre.addiere(a.position, a.vorjahreCent);
    u.jahr.addiere(a.position, a.jahrCent);
  }
  const uebergeleitet = [...u.vorjahre.werte.values(), ...u.jahr.werte.values()].some((cent) => cent !== 0);
  bucheBetriebsvermoegen(p, u, d);
  pruefe(p, u, d, mitVerwendung);

  const { bilanz, guv, betriebsvermoegen, ergebnisverwendung, anlagen } = w.pflicht;
  const pflicht = [...bilanz, ...guv, ...betriebsvermoegen, ...(mitVerwendung ? ergebnisverwendung : []), ...anlagen];
  const ende = tag(d.jahr, 12, 31);
  const bericht: Bericht = { art: "jahresabschluss", beginn: d.eroeffnung?.am ?? tag(d.jahr, 1, 1), ende, stichtag: ende, mitVerwendung, uebergeleitet };
  return schreibeDatei(d, bericht, w.stand, erstellt, pflicht, p, nachweise, uebergeleitet ? schreibeUeberleitung(u) : []);
}
