/** Baut erfundene E-Rechnungen in beiden Arten, damit jeder Fall als UBL und als CII geprüft wird. */
import assert from "node:assert/strict";
import { type Rechnungspruefung, pruefeRechnung } from "../src/index.ts";

export interface Probeposition { menge?: string | null; preis?: string; netto?: string | null; kat?: string; satz?: string | null; name?: string | null; von?: string; bis?: string; lieferung?: string; /** nur CII, Profil EXTENDED */ zeilenart?: string }
export interface Probesteuer { kat?: string; satz?: string | null; netto?: string | null; steuer?: string | null; grund?: string; art?: string }
export interface Probepartei { name?: string | null; strasse?: string | null; plz?: string | null; ort?: string | null; land?: string | null; ustId?: string | null; steuernummer?: string | null }
export interface Probe {
  art?: string | null; nummer?: string | null; datum?: string | null; lieferung?: string | null; von?: string; bis?: string; waehrung?: string; profil?: string;
  notiz?: string; bedingungen?: string; verkaeufer?: Probepartei; kaeufer?: Probepartei; vertreter?: string; frueher?: string;
  positionen?: Probeposition[]; zuab?: { zuschlag: boolean; betrag: string; prozent?: string; grundbetrag?: string; satz?: string; kat?: string; grund?: string }[];
  steuern?: Probesteuer[];
  summen?: { positionen?: string | null; nachlass?: string; zuschlag?: string; netto?: string | null; steuer?: string | null; brutto?: string | null; bezahlt?: string; rundung?: string; zahlbar?: string | null };
}

export const VERKAEUFER: Required<Probepartei> = { name: "Muster Technik GmbH (erfunden)", strasse: "Beispielweg 1", plz: "10115", ort: "Berlin", land: "DE", ustId: "DE123456789", steuernummer: null };
export const KAEUFER: Required<Probepartei> = { name: "Atelier Beispiel (erfunden)", strasse: "Probeallee 2", plz: "20095", ort: "Hamburg", land: "DE", ustId: null, steuernummer: null };

/** 1 × 100,00 € zu 19 %: Steuer 19,00, brutto 119,00 */
export const EINFACH: Probe = {
  positionen: [{ menge: "1", preis: "100.00", netto: "100.00" }],
  steuern: [{ netto: "100.00", steuer: "19.00" }],
  summen: { positionen: "100.00", netto: "100.00", steuer: "19.00", brutto: "119.00", zahlbar: "119.00" },
};

const sicher = (t: string): string => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const e = (name: string, inhalt: string | null | undefined, attribute = ""): string => (inhalt === null || inhalt === undefined || inhalt === "" ? "" : `<${name}${attribute}>${inhalt}</${name}>`);
const t = (name: string, wert: string | null | undefined, attribute = ""): string => e(name, wert === null || wert === undefined ? null : sicher(wert), attribute);
const oder = <T>(wert: T | undefined, sonst: T): T => (wert === undefined ? sonst : wert);

function mitVorgaben(p: Probe) {
  return {
    art: oder(p.art, "380"), nummer: oder(p.nummer, "R-1001"), datum: oder(p.datum, "2026-03-05"), waehrung: p.waehrung ?? "EUR",
    lieferung: p.von || p.bis ? p.lieferung : oder(p.lieferung, "2026-03-02"),
    verkaeufer: { ...VERKAEUFER, ...p.verkaeufer }, kaeufer: { ...KAEUFER, ...p.kaeufer },
    positionen: (p.positionen ?? []).map((x) => ({ ...x, menge: oder(x.menge, "1"), name: oder(x.name, "Beratung"), kat: x.kat ?? "S", satz: oder(x.satz, x.kat && x.kat !== "S" ? null : "19") })),
    steuern: (p.steuern ?? []).map((x) => ({ ...x, kat: x.kat ?? "S", satz: oder(x.satz, x.kat && x.kat !== "S" ? null : "19"), art: x.art ?? "VAT" })),
    zuab: (p.zuab ?? []).map((x) => ({ kat: "S", satz: "19", grund: "Rabatt", ...x })), summen: p.summen ?? {},
  };
}

export function ubl(p: Probe): string {
  const d = mitVorgaben(p);
  const gutschrift = d.art === "381";
  const wurzel = gutschrift ? "CreditNote" : "Invoice";
  const geld = ` currencyID="${d.waehrung}"`;
  const kategorie = (name: string, k: { kat: string; satz: string | null; grund?: string | undefined; art?: string }): string =>
    e(name, `${t("cbc:ID", k.kat)}${t("cbc:Percent", k.satz)}${t("cbc:TaxExemptionReason", k.grund)}<cac:TaxScheme><cbc:ID>${k.art ?? "VAT"}</cbc:ID></cac:TaxScheme>`);
  const partei = (halter: string, x: Required<Probepartei>): string => `<cac:${halter}><cac:Party><cac:PostalAddress>${t("cbc:StreetName", x.strasse)}${t("cbc:CityName", x.ort)}${t("cbc:PostalZone", x.plz)}${x.land ? `<cac:Country><cbc:IdentificationCode>${x.land}</cbc:IdentificationCode></cac:Country>` : ""}</cac:PostalAddress>`
    + (x.ustId ? `<cac:PartyTaxScheme>${t("cbc:CompanyID", x.ustId)}<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : "")
    + (x.steuernummer ? `<cac:PartyTaxScheme>${t("cbc:CompanyID", x.steuernummer)}<cac:TaxScheme><cbc:ID>FC</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : "")
    + `<cac:PartyLegalEntity>${t("cbc:RegistrationName", x.name)}</cac:PartyLegalEntity></cac:Party></cac:${halter}>`;
  const zeit = (von?: string, bis?: string): string => (von || bis ? `<cac:InvoicePeriod>${t("cbc:StartDate", von)}${t("cbc:EndDate", bis)}</cac:InvoicePeriod>` : "");
  const zeile = `cac:${wurzel}Line`;
  const s = d.summen;
  return `<?xml version="1.0" encoding="UTF-8"?>
<${wurzel} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${wurzel}-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
${t("cbc:CustomizationID", p.profil ?? "urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0")}${t("cbc:ID", d.nummer)}${t("cbc:IssueDate", d.datum)}${t(`cbc:${wurzel}TypeCode`, d.art)}${t("cbc:Note", p.notiz)}${t("cbc:DocumentCurrencyCode", d.waehrung)}${zeit(p.von, p.bis)}`
    + (p.frueher ? `<cac:BillingReference><cac:InvoiceDocumentReference>${t("cbc:ID", p.frueher)}</cac:InvoiceDocumentReference></cac:BillingReference>` : "")
    + partei("AccountingSupplierParty", d.verkaeufer) + partei("AccountingCustomerParty", d.kaeufer)
    + (p.vertreter ? `<cac:TaxRepresentativeParty><cac:PartyName>${t("cbc:Name", p.vertreter)}</cac:PartyName></cac:TaxRepresentativeParty>` : "")
    + (d.lieferung ? `<cac:Delivery>${t("cbc:ActualDeliveryDate", d.lieferung)}</cac:Delivery>` : "")
    + (p.bedingungen ? `<cac:PaymentTerms>${t("cbc:Note", p.bedingungen)}</cac:PaymentTerms>` : "")
    + d.zuab.map((z) => `<cac:AllowanceCharge><cbc:ChargeIndicator>${z.zuschlag}</cbc:ChargeIndicator>${t("cbc:AllowanceChargeReason", z.grund)}${t("cbc:MultiplierFactorNumeric", z.prozent)}${t("cbc:Amount", z.betrag, geld)}${t("cbc:BaseAmount", z.grundbetrag, geld)}${kategorie("cac:TaxCategory", { kat: z.kat, satz: z.satz })}</cac:AllowanceCharge>`).join("")
    + `<cac:TaxTotal>${t("cbc:TaxAmount", s.steuer, geld)}${d.steuern.map((x) => `<cac:TaxSubtotal>${t("cbc:TaxableAmount", x.netto, geld)}${t("cbc:TaxAmount", x.steuer, geld)}${kategorie("cac:TaxCategory", x)}</cac:TaxSubtotal>`).join("")}</cac:TaxTotal>`
    + `<cac:LegalMonetaryTotal>${t("cbc:LineExtensionAmount", s.positionen, geld)}${t("cbc:TaxExclusiveAmount", s.netto, geld)}${t("cbc:TaxInclusiveAmount", s.brutto, geld)}${t("cbc:AllowanceTotalAmount", s.nachlass, geld)}${t("cbc:ChargeTotalAmount", s.zuschlag, geld)}${t("cbc:PrepaidAmount", s.bezahlt, geld)}${t("cbc:PayableRoundingAmount", s.rundung, geld)}${t("cbc:PayableAmount", s.zahlbar, geld)}</cac:LegalMonetaryTotal>`
    + d.positionen.map((x, i) => `<${zeile}><cbc:ID>${i + 1}</cbc:ID>${t(gutschrift ? "cbc:CreditedQuantity" : "cbc:InvoicedQuantity", x.menge, ' unitCode="C62"')}${t("cbc:LineExtensionAmount", x.netto, geld)}${zeit(x.von, x.bis)}${x.lieferung ? `<cac:Delivery>${t("cbc:ActualDeliveryDate", x.lieferung)}</cac:Delivery>` : ""}<cac:Item>${t("cbc:Name", x.name)}${kategorie("cac:ClassifiedTaxCategory", { kat: x.kat, satz: x.satz })}</cac:Item><cac:Price>${t("cbc:PriceAmount", x.preis, geld)}</cac:Price></${zeile}>`).join("")
    + `</${wurzel}>`;
}

export function cii(p: Probe): string {
  const d = mitVorgaben(p);
  const tag = (name: string, wert: string | null | undefined, art = "udt"): string => (wert ? `<${name}><${art}:DateTimeString format="102">${wert.replaceAll("-", "")}</${art}:DateTimeString></${name}>` : "");
  const steuer = (k: { kat: string; satz: string | null; grund?: string | undefined; art?: string; netto?: string | null | undefined; steuer?: string | null | undefined }): string =>
    `${t("ram:CalculatedAmount", k.steuer)}<ram:TypeCode>${k.art ?? "VAT"}</ram:TypeCode>${t("ram:ExemptionReason", k.grund)}${t("ram:BasisAmount", k.netto)}${t("ram:CategoryCode", k.kat)}${t("ram:RateApplicablePercent", k.satz)}`;
  const partei = (name: string, x: Required<Probepartei>): string => `<ram:${name}>${t("ram:Name", x.name)}<ram:PostalTradeAddress>${t("ram:PostcodeCode", x.plz)}${t("ram:LineOne", x.strasse)}${t("ram:CityName", x.ort)}${t("ram:CountryID", x.land)}</ram:PostalTradeAddress>`
    + (x.ustId ? `<ram:SpecifiedTaxRegistration>${t("ram:ID", x.ustId, ' schemeID="VA"')}</ram:SpecifiedTaxRegistration>` : "") + (x.steuernummer ? `<ram:SpecifiedTaxRegistration>${t("ram:ID", x.steuernummer, ' schemeID="FC"')}</ram:SpecifiedTaxRegistration>` : "") + `</ram:${name}>`;
  const zeit = (von?: string, bis?: string): string => (von || bis ? `<ram:BillingSpecifiedPeriod>${tag("ram:StartDateTime", von)}${tag("ram:EndDateTime", bis)}</ram:BillingSpecifiedPeriod>` : "");
  const s = d.summen;
  return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
<rsm:ExchangedDocumentContext><ram:GuidelineSpecifiedDocumentContextParameter>${t("ram:ID", p.profil ?? "urn:cen.eu:en16931:2017")}</ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>
<rsm:ExchangedDocument>${t("ram:ID", d.nummer)}${t("ram:TypeCode", d.art)}${tag("ram:IssueDateTime", d.datum)}${p.notiz ? `<ram:IncludedNote>${t("ram:Content", p.notiz)}</ram:IncludedNote>` : ""}</rsm:ExchangedDocument>
<rsm:SupplyChainTradeTransaction>`
    + d.positionen.map((x, i) => `<ram:IncludedSupplyChainTradeLineItem><ram:AssociatedDocumentLineDocument><ram:LineID>${i + 1}</ram:LineID>${t("ram:LineStatusReasonCode", x.zeilenart)}</ram:AssociatedDocumentLineDocument><ram:SpecifiedTradeProduct>${t("ram:Name", x.name)}</ram:SpecifiedTradeProduct><ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice>${t("ram:ChargeAmount", x.preis)}</ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement><ram:SpecifiedLineTradeDelivery>${t("ram:BilledQuantity", x.menge, ' unitCode="C62"')}${x.lieferung ? `<ram:ActualDeliverySupplyChainEvent>${tag("ram:OccurrenceDateTime", x.lieferung)}</ram:ActualDeliverySupplyChainEvent>` : ""}</ram:SpecifiedLineTradeDelivery><ram:SpecifiedLineTradeSettlement><ram:ApplicableTradeTax>${steuer({ kat: x.kat, satz: x.satz })}</ram:ApplicableTradeTax>${zeit(x.von, x.bis)}<ram:SpecifiedTradeSettlementLineMonetarySummation>${t("ram:LineTotalAmount", x.netto)}</ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement></ram:IncludedSupplyChainTradeLineItem>`).join("")
    + `<ram:ApplicableHeaderTradeAgreement>${partei("SellerTradeParty", d.verkaeufer)}${partei("BuyerTradeParty", d.kaeufer)}${p.vertreter ? `<ram:SellerTaxRepresentativeTradeParty>${t("ram:Name", p.vertreter)}</ram:SellerTaxRepresentativeTradeParty>` : ""}</ram:ApplicableHeaderTradeAgreement>`
    + `<ram:ApplicableHeaderTradeDelivery>${d.lieferung ? `<ram:ActualDeliverySupplyChainEvent>${tag("ram:OccurrenceDateTime", d.lieferung)}</ram:ActualDeliverySupplyChainEvent>` : ""}</ram:ApplicableHeaderTradeDelivery>`
    + `<ram:ApplicableHeaderTradeSettlement>${t("ram:InvoiceCurrencyCode", d.waehrung)}`
    + d.steuern.map((x) => `<ram:ApplicableTradeTax>${steuer(x)}</ram:ApplicableTradeTax>`).join("") + zeit(p.von, p.bis)
    + d.zuab.map((z) => `<ram:SpecifiedTradeAllowanceCharge><ram:ChargeIndicator><udt:Indicator>${z.zuschlag}</udt:Indicator></ram:ChargeIndicator>${t("ram:CalculationPercent", z.prozent)}${t("ram:BasisAmount", z.grundbetrag)}${t("ram:ActualAmount", z.betrag)}${t("ram:Reason", z.grund)}<ram:CategoryTradeTax>${steuer({ kat: z.kat, satz: z.satz })}</ram:CategoryTradeTax></ram:SpecifiedTradeAllowanceCharge>`).join("")
    + (p.bedingungen ? `<ram:SpecifiedTradePaymentTerms>${t("ram:Description", p.bedingungen)}</ram:SpecifiedTradePaymentTerms>` : "")
    + `<ram:SpecifiedTradeSettlementHeaderMonetarySummation>${t("ram:LineTotalAmount", s.positionen)}${t("ram:ChargeTotalAmount", s.zuschlag)}${t("ram:AllowanceTotalAmount", s.nachlass)}${t("ram:TaxBasisTotalAmount", s.netto)}${t("ram:TaxTotalAmount", s.steuer, ` currencyID="${d.waehrung}"`)}${t("ram:RoundingAmount", s.rundung)}${t("ram:GrandTotalAmount", s.brutto)}${t("ram:TotalPrepaidAmount", s.bezahlt)}${t("ram:DuePayableAmount", s.zahlbar)}</ram:SpecifiedTradeSettlementHeaderMonetarySummation>`
    + (p.frueher ? `<ram:InvoiceReferencedDocument>${t("ram:IssuerAssignedID", p.frueher)}</ram:InvoiceReferencedDocument>` : "")
    + `</ram:ApplicableHeaderTradeSettlement></rsm:SupplyChainTradeTransaction></rsm:CrossIndustryInvoice>`;
}

/** Prüft beide Arten. Bis auf die Art müssen die Ergebnisse gleich sein. */
export function pruefe(p: Probe, bildBruttoCent?: number): Rechnungspruefung {
  const angaben = bildBruttoCent === undefined ? {} : { bildBruttoCent };
  const [a, b] = [pruefeRechnung(ubl(p), angaben), pruefeRechnung(cii(p), angaben)];
  const ohneArt = (x: Rechnungspruefung) => ({ ...x, rechnung: { ...x.rechnung, syntax: null, profil: null } });
  assert.deepEqual(ohneArt(a), ohneArt(b));
  return a;
}

export const gesperrt = (p: Rechnungspruefung, muster: RegExp, art: "buchung" | "vorsteuer" | null = "buchung"): void =>
  assert.ok(p.fragen.some((f) => f.sperrt === art && muster.test(f.text)), JSON.stringify(p.fragen));
export const fehlt = (p: Rechnungspruefung): string[] => p.fehlendeAngaben.map((f) => f.feld);
export const felder = (p: Rechnungspruefung): string[] => p.rechenfehler.map((f) => f.feld);
