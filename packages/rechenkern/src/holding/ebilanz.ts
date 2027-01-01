import { type Tag, tag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { type EBilanzwissen, ladeWissen } from "../gemeinsam/wissen.ts";
import type { Holdingabschluss } from "./abschluss.ts";
import type { EBilanzangaben, Holding } from "./format.ts";
import { type Konto, kontenplan } from "./konten.ts";

export const E_BILANZ_HINWEIS = "Die Datei ist ein Entwurf: gebaut nach der amtlichen Taxonomie, aber nicht mit ERiC geprüft, dem Prüfprogramm der Finanzverwaltung. Vor der Abgabe in einem E-Bilanz-Programm prüfen. „Mein ELSTER“ nimmt keine E-Bilanz an. Bei mehreren Bankkonten verlangt das Finanzamt jedes einzeln, das Programm kennt nur eines.";

const FINANZANLAGEN = ["A.III.1", "A.III.3", "A.III.6"];

interface Nachweis {
  konto: string;
  name: string;
  position: string;
  betragCent: Cent;
}

/** Werte je Position. Jeder Betrag zählt auch in allen Oberpositionen mit. */
class Positionen {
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

/** Schlüssel in der Zuordnung der Wissensdatei */
function zuordnung(h: Holding, konto: Konto, sollCent: Cent): string {
  if (/^10\d\d$/.test(konto.nummer)) return `beteiligung ${konto.posten}`;
  if (/^25\d\d$/.test(konto.nummer)) return `einlage ${konto.posten}`;
  if (konto.nummer === "4430") return sollCent > 0 ? "4430 Aufwand" : "4430 Ertrag";
  const darlehen = h.darlehen.find((d) => d.konto === konto.nummer);
  if (!darlehen) return konto.nummer;
  return darlehen.art === "an-gesellschafter" || darlehen.art === "vom-gesellschafter" ? `darlehen ${darlehen.art}` : "ausleihung";
}

function kontennachweise(h: Holding, a: Holdingabschluss, w: EBilanzwissen): Nachweis[] {
  const plan = kontenplan(h);
  const mitVerwendung = a.einstellungRuecklageCent > 0;
  return a.saldenliste.map(({ konto: nummer, name, saldoCent }) => {
    const konto = plan.get(nummer);
    if (!konto) throw new SteuernFehler(`Interner Fehler: Konto ${nummer} fehlt im Kontenplan.`);
    const falscheSeite = (konto.art === "aktiv" && saldoCent < 0) || (konto.art === "passiv" && saldoCent > 0);
    if (falscheSeite && nummer !== "2020" && nummer !== "2040") {
      throw new SteuernFehler(`E-Bilanz: Konto ${nummer} (${name}) steht mit ${alsText(Math.abs(saldoCent))} auf der falschen Seite der Bilanz. Das wird nicht unterstützt.`);
    }
    const position = mitVerwendung && nummer === "2040" ? w.ergebnisverwendung["2040"]
      : mitVerwendung && nummer === "2020" ? w.ergebnisverwendung[saldoCent < 0 ? "2020 Gewinn" : "2020 Verlust"]
      : w.konten[zuordnung(h, konto, saldoCent)];
    if (!position?.[0]) throw new SteuernFehler(`E-Bilanz: Für das Konto ${nummer} (${name}) fehlt die Position.`);
    return { konto: nummer, name, position: position[0], betragCent: position[1] === "soll" ? saldoCent : -saldoCent };
  });
}

/** Entwicklung der Finanzanlagen zu Anschaffungskosten (Anlagenspiegel, brutto) */
function bucheAnlagen(p: Positionen, h: Holding, a: Holdingabschluss, angaben: EBilanzangaben): void {
  const plan = kontenplan(h);
  const istAnlage = (nummer: string): boolean => FINANZANLAGEN.includes(plan.get(nummer)?.posten ?? "");
  const anfang = summe([...h.vorjahr.salden].filter(([nummer]) => istAnlage(nummer)).map(([, cent]) => cent));
  const frueher = new Map(angaben.fruehereAbschreibungen.map((x) => [x.beteiligung, x.betrag]));
  const abgeschrieben = summe([...frueher.values()]);
  // 0,00 heißt „war vorhanden“, leer heißt „gab es nicht“ (FAQ der Finanzverwaltung). Nur die Summe steht immer da.
  p.addiere("all", 0);
  if (anfang + abgeschrieben !== 0) p.addiere("grossCost.beginning", anfang + abgeschrieben);
  if (abgeschrieben !== 0) p.addiere("accDepr.beginning", abgeschrieben);
  for (const v of h.vorgaenge) {
    if (v.art !== "anteilsverkauf") continue;
    const betrag = frueher.get(v.beteiligung) ?? 0;
    if (betrag === 0) continue;
    if (v.verkaufteAnteile !== v.anteileVorher) throw new SteuernFehler(`E-Bilanz: „${v.beteiligung}“ wurde früher abgeschrieben und in diesem Jahr nur teilweise verkauft. Wie sich die Abschreibung verteilt, wird nicht unterstützt.`);
    p.addiere("gross.release", betrag);
    p.addiere("accDepr.release", betrag);
    frueher.delete(v.beteiligung);
  }
  for (const s of a.buchungen) {
    // Zwischen zwei Finanzanlagen, z. B. bei einer Wandlung, ändert sich die Summe nicht.
    if (istAnlage(s.soll) === istAnlage(s.haben)) continue;
    if (istAnlage(s.soll)) p.addiere("gross.addition", s.betragCent);
    else if (s.soll === "4200") p.addiere("accDepr.DeprPeriod.extraordinary", s.betragCent);
    // Eine gezahlte Einlage war schon beim Einfordern ein Zugang.
    else if (s.soll.startsWith("25")) p.addiere("gross.addition", -s.betragCent);
    else p.addiere("gross.release", s.betragCent);
  }
}

function bucheBetriebsvermoegen(p: Positionen, h: Holding): void {
  const vonArt = (art: "einlage" | "ausschuettung"): Cent => summe(h.vorgaenge.flatMap((v) => (v.art === art ? [v.betrag] : [])));
  p.addiere("BVV.profitLoss.assetsCurrentYear", p.wert("bs.eqLiab.equity"));
  p.addiere("BVV.profitLoss.assetsPreviousYear.assets", summe(["2000", "2010", "2015", "2020", "2030"].map((k) => h.vorjahr.salden.get(k) ?? 0)));
  for (const [position, cent] of [["withdrawalDistrib", vonArt("ausschuettung")], ["contribution", vonArt("einlage")]] as const) {
    if (cent !== 0) p.addiere(`BVV.profitLoss.${position}`, cent);
  }
}

function pruefe(p: Positionen, h: Holding, a: Holdingabschluss): void {
  const { rechtsform } = h.gesellschaft;
  const gleich: [string, Cent, Cent][] = [
    ["Aktiva", p.wert("bs.ass"), a.bilanz.summeCent],
    ["Passiva", p.wert("bs.eqLiab"), a.bilanz.summeCent],
    ["Jahresergebnis", p.wert("is.netIncome"), a.jahresergebnisCent],
    ["Betriebsvermögensvergleich", p.wert("BVV.profitLoss"), a.jahresergebnisCent],
    ["Anlagenspiegel", p.wert("all"), p.wert("bs.ass.fixAss")],
    ...(rechtsform === "ug" && a.einstellungRuecklageCent > 0 ? [["Bilanzgewinn", p.wert("incomeUse.gainLoss"), p.wert("bs.eqLiab.equity.profitLoss")] as [string, Cent, Cent]] : []),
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

function stammdaten(h: Holding, e: EBilanzangaben, mitVerwendung: boolean, erstellt: Tag): Stammdatum[] {
  const { gesellschaft: g, jahr } = h;
  const bestandteil = (name: string, wert: string | null): Stammdatum => [`genInfo.report.id.reportElement.reportElements.${name}`, wert];
  const gesellschafter = "genInfo.company.id.shareholder";
  const nummer = "genInfo.company.id.idNo.type.companyId";
  return [
    ["genInfo.doc.id.generationDate", erstellt],
    ["genInfo.report.id.reportStatus", [["genInfo.report.id.reportStatus.reportStatus.E", "endgültig"]]],
    ["genInfo.report.id.revisionStatus", [["genInfo.report.id.revisionStatus.revisionStatus.E", "erstmalig"]]],
    ["genInfo.report.id.reportElement", [
      bestandteil("B", "Bilanz"), bestandteil("GuV", "GuV"), bestandteil("BVV", "Steuerlicher Betriebsvermögensvergleich"),
      bestandteil("BAL", "Anlagenspiegel (brutto)"), bestandteil("KS", "Kontensalden zu einer oder mehreren Positionen"),
      bestandteil("EV", mitVerwendung ? "Ergebnisverwendung" : null),
      ...["EB", "KKE", "SGE", "SGEP", "STU"].map((name) => bestandteil(name, null)),
    ]],
    ["genInfo.report.id.reportElement.reportElements.transmissionNotYetPossible", null],
    ["genInfo.report.id.statementType", [["genInfo.report.id.statementType.statementType.E", "Jahresabschluss"]]],
    ["genInfo.report.id.statementType.tax", [["genInfo.report.id.statementType.tax.statementTypeTax.GHB", null]]],
    ["genInfo.report.id.incomeStatementendswithBalProfit", String(mitVerwendung)],
    // Handels- und Steuerbilanz sind gleich, sonst bricht das Programm vorher ab.
    ["genInfo.report.id.accountingStandard", [["genInfo.report.id.accountingStandard.accountingStandard.HAOE", "deutsches Handelsrecht (sog. Einheitsbilanz)"]]],
    ["genInfo.report.id.specialAccountingStandard", [["genInfo.report.id.specialAccountingStandard.K", "Kerntaxonomie"]]],
    ["genInfo.report.id.incomeStatementFormat", [["genInfo.report.id.incomeStatementFormat.incomeStatementFormat.GKV", "Gesamtkostenverfahren"]]],
    ["genInfo.report.id.consolidationRange", [["genInfo.report.id.consolidationRange.consolidationRange.EA", "Einzelabschluss"]]],
    ["genInfo.report.period.fiscalYearBegin", tag(jahr, 1, 1)],
    ["genInfo.report.period.fiscalYearEnd", tag(jahr, 12, 31)],
    ["genInfo.report.period.balSheetClosingDate", tag(jahr, 12, 31)],
    ["genInfo.report.period.fiscalPreviousYearBegin", e.vorjahrBeginn],
    ["genInfo.report.period.fiscalPreviousYearEnd", tag(jahr - 1, 12, 31)],
    ["genInfo.report.period.balSheetClosingDatePreviousYear", tag(jahr - 1, 12, 31)],
    ["genInfo.company.id.name", g.name],
    ["genInfo.company.id.legalStatus", [g.rechtsform === "ug"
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

function kopf(jahr: number, steuernummer: string, stand: string): string[] {
  const basis = "http://www.xbrl.de/taxonomies";
  const einheit = `<xbrli:entity><xbrli:identifier scheme="http://www.rzf-nrw.de/Steuernummer">${steuernummer}</xbrli:identifier></xbrli:entity>`;
  const zeitraum = `<xbrli:period><xbrli:startDate>${tag(jahr, 1, 1)}</xbrli:startDate><xbrli:endDate>${tag(jahr, 12, 31)}</xbrli:endDate></xbrli:period>`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<xbrli:xbrl xmlns:xbrli="http://www.xbrl.org/2003/instance" xmlns:link="http://www.xbrl.org/2003/linkbase" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xbrldi="http://xbrl.org/2006/xbrldi" xmlns:iso4217="http://www.xbrl.org/2003/iso4217" xmlns:de-gcd="${basis}/de-gcd-${stand}" xmlns:de-gaap-ci="${basis}/de-gaap-ci-${stand}">`,
    `  <link:schemaRef xlink:type="simple" xlink:href="${basis}/de-gcd-${stand}/de-gcd-${stand}-shell.xsd"/>`,
    `  <link:schemaRef xlink:type="simple" xlink:href="${basis}/de-gaap-ci-${stand}/de-gaap-ci-${stand}-shell-fiscal.xsd"/>`,
    `  <xbrli:context id="I-AKTJAHR">${einheit}<xbrli:period><xbrli:instant>${tag(jahr, 12, 31)}</xbrli:instant></xbrli:period></xbrli:context>`,
    `  <xbrli:context id="D-AKTJAHR">${einheit}${zeitraum}</xbrli:context>`,
    `  <xbrli:context id="D-ANLAGEN">${einheit}${zeitraum}<xbrli:scenario><xbrldi:explicitMember dimension="de-gaap-ci:dim_changes.nt.ass.gross">de-gaap-ci:bs.ass.fixAss</xbrldi:explicitMember><xbrldi:explicitMember dimension="de-gaap-ci:dim_taxTrans">de-gaap-ci:dim_taxBal</xbrldi:explicitMember></xbrli:scenario></xbrli:context>`,
    '  <xbrli:unit id="EUR"><xbrli:measure>iso4217:EUR</xbrli:measure></xbrli:unit>',
    '  <xbrli:unit id="PURE"><xbrli:measure>xbrli:pure</xbrli:measure></xbrli:unit>',
  ];
}

/** E-Bilanz nach § 5b EStG als XBRL-Datei, mit Kontennachweisen. Es wird nichts versendet. */
export function erstelleEBilanz(h: Holding, a: Holdingabschluss, erstellt: Tag): string {
  const w = ladeWissen("ebilanz", h.jahr).datei.ebilanz;
  if (!w) throw new SteuernFehler("Interner Fehler: Die Taxonomie fehlt.");
  const angaben = h.ebilanz;
  if (!angaben) throw new SteuernFehler("Für die E-Bilanz fehlt der Abschnitt „ebilanz“ in der Holdingdatei: Steuernummer, Adresse, Geschäftstätigkeit, Beginn des Vorjahres und frühere Abschreibungen. Ein Beispiel steht in docs/holdingdatei.md.");
  if (a.steuerbilanz.abgrenzungHandelsbilanzCent !== a.steuerbilanz.abgrenzungSteuerbilanzCent || h.vorjahr.abgrenzungNurHandelsbilanz !== 0) {
    throw new SteuernFehler("E-Bilanz: Handelsbilanz und Steuer weichen bei der Abgrenzung voneinander ab. Dafür braucht die E-Bilanz eine Überleitungsrechnung (§ 60 Abs. 2 EStDV). Das wird nicht unterstützt.");
  }
  if (erstellt <= tag(h.jahr, 12, 31)) throw new SteuernFehler(`E-Bilanz: Das Jahr ${h.jahr} ist noch nicht vorbei.`);
  const mitVerwendung = a.einstellungRuecklageCent > 0;
  const p = new Positionen(w.summen);
  const nachweise = kontennachweise(h, a, w);
  for (const n of nachweise) p.addiere(n.position, n.betragCent);
  if (mitVerwendung) {
    p.addiere("incomeUse.gainLoss.netIncome", a.jahresergebnisCent);
    p.addiere("bs.eqLiab.equity.profitLoss", p.wert("incomeUse.gainLoss"));
  } else p.addiere("bs.eqLiab.equity.netIncome", a.jahresergebnisCent);
  p.addiere("is.netIncome", 0);
  bucheAnlagen(p, h, a, angaben);
  bucheBetriebsvermoegen(p, h);
  pruefe(p, h, a);

  const { bilanz, guv, betriebsvermoegen, ergebnisverwendung, anlagen } = w.pflicht;
  const namen = new Set([...bilanz, ...guv, ...betriebsvermoegen, ...(mitVerwendung ? ergebnisverwendung : []), ...anlagen, ...p.werte.keys()]);
  const kontext = (name: string): string => (name.startsWith("bs.") ? "I-AKTJAHR" : /^(all$|gross|accDepr|revaluation)/.test(name) ? "D-ANLAGEN" : "D-AKTJAHR");
  const zahlen = [...namen].map((name) => {
    const wert = p.werte.get(name);
    const merkmale = `contextRef="${kontext(name)}" unitRef="EUR"`;
    return wert === undefined ? `  <de-gaap-ci:${name} ${merkmale} xsi:nil="true"/>` : `  <de-gaap-ci:${name} ${merkmale} decimals="2">${euro(wert)}</de-gaap-ci:${name}>`;
  });
  const konto = "de-gaap-ci:detailedInformation.accountbalances";
  return [
    ...kopf(h.jahr, angaben.steuernummer, w.stand),
    ...stammdaten(h, angaben, mitVerwendung, erstellt).flatMap((s) => schreibeStammdatum(s, 1)),
    ...zahlen,
    ...nachweise.flatMap((n) => [
      "  <de-gaap-ci:detailedInformation.accountBalances>",
      `    <${konto}.positionName contextRef="D-AKTJAHR">de-gaap-ci:${n.position}</${konto}.positionName>`,
      `    <${konto}.accountNumber contextRef="D-AKTJAHR">${n.konto}</${konto}.accountNumber>`,
      `    <${konto}.accountDescription contextRef="D-AKTJAHR">${xml(n.name)}</${konto}.accountDescription>`,
      `    <${konto}.amount contextRef="D-AKTJAHR" unitRef="EUR" decimals="2">${euro(n.betragCent)}</${konto}.amount>`,
      "  </de-gaap-ci:detailedInformation.accountBalances>",
    ]),
    "</xbrli:xbrl>",
    "",
  ].join("\n");
}
