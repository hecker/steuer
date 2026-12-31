/** Liest eine E-Rechnung nach EN 16931 aus UBL oder CII. Felder in Klammern (BT-…) sind die Nummern der Norm. */
import { type Tag, istTag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, summe } from "../gemeinsam/geld.ts";
import type { Leistungszeit, Partei, Rechnung, Rechenfehler, Rechnungsposition, Steuerschluessel, Steuerzeile, Summen, Zuabschlag } from "./format.ts";
import { type Element, leseXml } from "./xml.ts";
import { type Zahl, inCent, leseZahl, mal, vonCent, zahlAlsText } from "./zahl.ts";

const UBL = "urn:oasis:names:specification:ubl:schema:xsd:";
const CII = "urn:un:unece:uncefact:data:standard:";
const CII_WURZEL = `${CII}CrossIndustryInvoice:100`;

const HOECHSTBETRAG = 999_999_999_999;
const MAX_TEXT = 300;
/** So lang ist kein ehrlicher Text. Längere kosten nur Speicher. */
const MAX_ZEICHEN = 1_000_000;

const unlesbar = (grund: string): SteuernFehler => new SteuernFehler(`Datei nicht lesbar: ${grund}`);

/** Entfernt alles, womit fremder Text die Anzeige verändern könnte: Steuerzeichen, Zeilenumbrüche, unsichtbare Zeichen. */
export function saubererText(text: string): string {
  return text.replace(/\s+/g, " ").replace(/\p{C}/gu, "").trim();
}

const kurz = (text: string): string => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text);

export interface Lesung {
  rechnung: Rechnung;
  rechenfehler: Rechenfehler[];
  hinweise: string[];
  /** Freitexte ungekürzt, um darin nach Stichworten zu suchen */
  freitext: string;
  /** Bezeichnungen der Positionen, Zuschläge und Name des Verkäufers */
  bezeichnungen: string;
  /** Von Dritten eingeforderte Beträge (Erweiterung der XRechnung), gehören nicht zur Rechnungssumme */
  fremdforderungenCent: Cent;
  /** Positionen haben Untergruppen, ihre Summe ist nicht prüfbar */
  gruppiert: boolean;
  /** Die Angaben zum Zeitpunkt der Leistung widersprechen sich */
  leistungUnklar: boolean;
  /** Der Zeitpunkt der Leistung steht nur als Liefertag bei den Positionen. Das Feld gehört nicht zum Kern der Norm. */
  leistungAusErweiterung: boolean;
  /** Angaben zu einzelnen Anzahlungen (ZUGFeRD-Profil EXTENDED) */
  anzahlungen: boolean;
}

class Leser {
  readonly rechenfehler: Rechenfehler[] = [];
  readonly hinweise: string[] = [];
  waehrung: string | null = null;
  fremdeElemente = false;
  leistungUnklar = false;
  liefertagJePosition = false;
  readonly #raeume: string;

  constructor(raeume: string) {
    this.#raeume = raeume;
  }

  alle(e: Element | null, name: string): Element[] {
    if (!e) return [];
    return e.kinder.filter((k) => {
      if (!k.namensraum.startsWith(this.#raeume)) this.fremdeElemente = true;
      return k.name === name && k.namensraum.startsWith(this.#raeume);
    });
  }

  /** Höchstens eines. Steht etwas zweimal da, wo es nur einmal stehen darf, ist die Datei nicht eindeutig. */
  kind(e: Element | null, ...pfad: string[]): Element | null {
    let hier = e;
    for (const name of pfad) {
      const treffer = this.alle(hier, name);
      if (treffer.length > 1) throw unlesbar(`Die Angabe „${name}“ steht mehrfach da, wo sie nur einmal stehen darf. Es ist nicht eindeutig, was gilt.`);
      hier = treffer[0] ?? null;
    }
    return hier;
  }

  /** Ungekürzter Text. Platzhalter wie „-“ zählen als leer. */
  volltext(e: Element | null): string | null {
    if (e && e.text.length > MAX_ZEICHEN) throw unlesbar("Ein Text darin ist zu lang.");
    const t = e ? saubererText(e.text) : "";
    return /[\p{L}\p{N}]/u.test(t) ? t : null;
  }

  text(e: Element | null, ...pfad: string[]): string | null {
    const t = this.volltext(this.kind(e, ...pfad));
    return t === null ? null : kurz(t);
  }

  zahl(e: Element | null, feld: string): Zahl | null {
    if (!e || e.text.trim() === "") return null;
    const z = leseZahl(e.text);
    if (!z) throw unlesbar(`In ${feld} steht keine gültige Zahl.`);
    return z;
  }

  betrag(e: Element | null, feld: string, waehrung = this.waehrung): Cent | null {
    const z = this.zahl(e, feld);
    if (!z || !e) return null;
    const cent = inCent(z);
    if (cent === null || Math.abs(cent) > HOECHSTBETRAG) throw unlesbar(`Der Betrag in ${feld} ist zu groß.`);
    if (z.stellen > 2) this.rechenfehler.push({ text: `Der Betrag ${kurz(zahlAlsText(z))} hat Bruchteile von Cent.`, feld, unterschiedCent: null });
    const w = e.attribute.get("currencyID")?.trim();
    if (w && waehrung && w !== waehrung) {
      this.rechenfehler.push({ text: `Der Betrag steht in ${kurz(saubererText(w))}, die Rechnung sonst in ${waehrung}.`, feld, unterschiedCent: null });
    }
    return cent;
  }

  tagUbl(e: Element | null, feld: string): Tag | null {
    const t = this.volltext(e);
    if (t === null) return null;
    const tag = t.replace(/(Z|[+-]\d{2}:\d{2})$/, "");
    if (!istTag(tag)) throw unlesbar(`In ${feld} steht kein gültiges Datum.`);
    return tag;
  }

  /** CII: 20260131 mit format="102" */
  tagCii(e: Element | null, feld: string): Tag | null {
    if (!e) return null;
    const s = this.kind(e, "DateTimeString") ?? this.kind(e, "DateString");
    const t = this.volltext(s);
    if (!s || t === null) return null;
    const tag = t.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
    if ((s.attribute.get("format") ?? "102") !== "102" || !istTag(tag)) throw unlesbar(`In ${feld} steht kein gültiges Datum.`);
    return tag;
  }

  schluessel(kategorie: Element | null, satz: Element | null): Steuerschluessel {
    const z = this.zahl(satz, "Steuersatz (BT-119 oder BT-152)");
    const k = this.text(kategorie);
    return { kategorie: k?.toUpperCase() ?? null, satz: z ? zahlAlsText(z) : null };
  }

  /** Menge mal Preis, minus Nachlässe, plus Zuschläge (BT-131) */
  pruefePosition(p: { name: string; menge: Zahl | null; preis: Zahl | null; basis: Zahl | null; netto: Cent | null; zuab: Cent; einheitPasst: boolean }): void {
    if (!p.menge || !p.preis || p.netto === null) return;
    const basis = p.basis ?? { ziffern: 1n, stellen: 0 };
    const roh = p.einheitPasst ? inCent(mal(p.menge, p.preis), basis) : null;
    if (roh === null) {
      this.hinweise.push(`${p.name}: Menge und Preis haben verschiedene Einheiten. Menge mal Preis ist nicht geprüft.`);
      return;
    }
    const unterschied = Math.abs(p.netto - (roh + p.zuab));
    if (unterschied === 0) return;
    if (unterschied === 1) {
      this.hinweise.push(`${p.name}: Menge mal Preis weicht um 1 Cent vom Betrag ab. Das kann an der Rundung liegen.`);
      return;
    }
    // Ist der angegebene Preis selbst gerundet, dann höchstens um eine halbe Einheit der letzten Stelle.
    const menge = { ziffern: p.menge.ziffern < 0n ? -p.menge.ziffern : p.menge.ziffern, stellen: p.menge.stellen };
    const spielraum = inCent(mal(menge, { ziffern: 5n, stellen: Math.max(p.preis.stellen, 2) + 1 }), basis) ?? 0;
    const grund = unterschied <= spielraum + 1 ? " Vielleicht ist nur der Einzelpreis gerundet. Lass es dir vom Aussteller erklären." : "";
    this.rechenfehler.push({ text: `${p.name}: Menge mal Preis passt nicht zum Betrag der Position.${grund}`, feld: "BT-131", unterschiedCent: unterschied });
  }

  /** Prozentsatz mal Grundbetrag, wenn beides angegeben ist */
  pruefeProzent(name: string, betrag: Cent, prozent: Zahl | null, grund: Cent | null, feld: string): void {
    if (!prozent || grund === null) return;
    const soll = inCent(mal(vonCent(grund), prozent), { ziffern: 100n, stellen: 0 });
    if (soll !== null && Math.abs(Math.abs(soll) - Math.abs(betrag)) > 1) {
      this.rechenfehler.push({ text: `${name}: Der Prozentsatz passt nicht zum Betrag.`, feld, unterschiedCent: Math.abs(Math.abs(soll) - Math.abs(betrag)) });
    }
  }
}

const pos = (nummer: string | null, i: number): string => `Position ${nummer === null ? i + 1 : `„${nummer.slice(0, 40)}“`}`;
const kompakt = (t: string | null): string | null => t?.replaceAll(" ", "").toUpperCase() ?? null;
const zahlText = (z: Zahl | null): string | null => (z ? zahlAlsText(z) : null);

function spanne(tage: readonly (Tag | null)[]): Leistungszeit | null {
  const da = tage.filter((t) => t !== null).sort();
  return da.length === 0 ? null : { von: da[0] ?? null, bis: da.at(-1) ?? null };
}

/** Zeitraum und Liefertag zusammen. Der Liefertag ergänzt, was im Zeitraum fehlt. */
function zusammen(l: Leser, zeitraum: Leistungszeit | null, tag: Leistungszeit | null): Leistungszeit | null {
  if (zeitraum?.von && zeitraum.bis && zeitraum.von > zeitraum.bis) l.leistungUnklar = true;
  if (!zeitraum || !tag) return zeitraum ?? tag;
  if ((zeitraum.bis && tag.bis && tag.bis > zeitraum.bis) || (zeitraum.von && tag.von && tag.von < zeitraum.von)) l.leistungUnklar = true;
  return { von: zeitraum.von ?? tag.von, bis: zeitraum.bis ?? tag.bis };
}

/** Leistung einer Position (BG-26). Der Liefertag je Position ist ein Erweiterungsfeld. */
function jePosition(l: Leser, zeitraum: Leistungszeit | null, tag: Tag | null): Leistungszeit | null {
  if (tag && !(zeitraum?.von && zeitraum.bis)) l.liefertagJePosition = true;
  return zusammen(l, zeitraum, spanne([tag]));
}

/** Wann geleistet wurde: Liefertag (BT-72), Zeitraum (BG-14) oder Zeiträume aller Positionen (BG-26) */
function leistungszeit(l: Leser, lieferung: Leistungszeit | null, zeitraum: Leistungszeit | null, positionen: readonly Rechnungsposition[]): Pick<Lesung, "leistungAusErweiterung"> & { leistung: Leistungszeit | null } {
  const kopf = zusammen(l, zeitraum, lieferung);
  const zeiten = positionen.filter((p) => p.einzeln).map((p) => p.leistung);
  if (kopf || zeiten.length === 0 || zeiten.includes(null)) return { leistung: kopf, leistungAusErweiterung: false };
  // Fehlt irgendwo Beginn oder Ende, ist beides auch für die ganze Leistung unbekannt.
  const [anfaenge, enden] = [zeiten.map((z) => z?.von ?? null), zeiten.map((z) => z?.bis ?? null)];
  return {
    leistung: { von: anfaenge.includes(null) ? null : spanne(anfaenge)?.von ?? null, bis: enden.includes(null) ? null : spanne(enden)?.bis ?? null },
    leistungAusErweiterung: l.liefertagJePosition,
  };
}

const LEERE_PARTEI: Partei = { name: null, strasse: null, plz: null, ort: null, land: null, ustId: null, steuernummer: null };

function leseUbl(wurzel: Element): Lesung {
  const l = new Leser(UBL);
  const gutschrift = wurzel.name === "CreditNote";
  l.waehrung = l.text(wurzel, "DocumentCurrencyCode");
  const partei = (halter: string): Partei => {
    const p = l.kind(wurzel, halter, "Party");
    if (!p) return LEERE_PARTEI;
    const adresse = l.kind(p, "PostalAddress");
    const nummern = l.alle(p, "PartyTaxScheme").map((s) => ({ art: l.text(s, "TaxScheme", "ID")?.toUpperCase() ?? null, id: l.text(s, "CompanyID") })).filter((n) => n.id !== null);
    const eine = (ust: boolean): string | null => {
      const ids = [...new Set(nummern.filter((n) => (n.art === "VAT") === ust).map((n) => n.id ?? ""))];
      if (ids.length > 1) throw unlesbar("Sie nennt für eine Firma mehrere Steuernummern. Es ist nicht eindeutig, welche gilt.");
      return ids[0] ?? null;
    };
    return {
      name: l.text(p, "PartyLegalEntity", "RegistrationName") ?? l.text(p, "PartyName", "Name"),
      strasse: l.text(adresse, "StreetName") ?? l.text(adresse, "AdditionalStreetName") ?? l.text(adresse, "AddressLine", "Line"),
      plz: l.text(adresse, "PostalZone"), ort: l.text(adresse, "CityName"), land: kompakt(l.text(adresse, "Country", "IdentificationCode")),
      ustId: kompakt(eine(true)), steuernummer: eine(false),
    };
  };
  const zeitraum = (e: Element | null, feld: string): Leistungszeit | null => {
    const p = l.kind(e, "InvoicePeriod");
    const von = l.tagUbl(l.kind(p, "StartDate"), feld);
    const bis = l.tagUbl(l.kind(p, "EndDate"), feld);
    return von || bis ? { von, bis } : null;
  };
  const kategorie = (e: Element | null): Steuerschluessel => l.schluessel(l.kind(e, "ID"), l.kind(e, "Percent"));
  const zuab = (e: Element, name: string, feld: string): Pick<Zuabschlag, "art" | "betragCent"> => {
    const zuschlag = l.text(e, "ChargeIndicator");
    if (zuschlag !== "true" && zuschlag !== "false" && zuschlag !== "1" && zuschlag !== "0") throw unlesbar(`${name}: Es steht nicht da, ob es ein Nachlass oder ein Zuschlag ist.`);
    const cent = l.betrag(l.kind(e, "Amount"), feld);
    if (cent === null) throw unlesbar(`${name}: Der Betrag fehlt.`);
    l.pruefeProzent(name, cent, l.zahl(l.kind(e, "MultiplierFactorNumeric"), feld), l.betrag(l.kind(e, "BaseAmount"), feld), feld);
    return zuschlag === "true" || zuschlag === "1" ? { art: "zuschlag", betragCent: cent } : { art: "nachlass", betragCent: cent === 0 ? 0 : -cent };
  };

  const positionen = l.alle(wurzel, gutschrift ? "CreditNoteLine" : "InvoiceLine").map((e, i): Rechnungsposition => {
    const nummer = l.text(e, "ID");
    const name = pos(nummer, i);
    const mengeE = l.kind(e, gutschrift ? "CreditedQuantity" : "InvoicedQuantity");
    const preisE = l.kind(e, "Price");
    const basisE = l.kind(preisE, "BaseQuantity");
    const menge = l.zahl(mengeE, "Menge (BT-129)");
    const preis = l.zahl(l.kind(preisE, "PriceAmount"), "Einzelpreis (BT-146)");
    const nettoCent = l.betrag(l.kind(e, "LineExtensionAmount"), "BT-131");
    const zuabCent = summe(l.alle(e, "AllowanceCharge").map((a) => zuab(a, name, "BT-136 oder BT-141").betragCent));
    const einheit = mengeE?.attribute.get("unitCode") ?? null;
    const basisEinheit = basisE?.attribute.get("unitCode") ?? null;
    l.pruefePosition({ name, menge, preis, basis: l.zahl(basisE, "BT-149"), netto: nettoCent, zuab: zuabCent, einheitPasst: !basisEinheit || basisEinheit === einheit });
    if (l.alle(e, "SubInvoiceLine").length > 0) l.hinweise.push(`${name} hat Unterpositionen. Sie sind nicht geprüft.`);
    const ware = l.kind(e, "Item");
    const steuern = l.alle(ware, "ClassifiedTaxCategory");
    if (steuern.length > 1) throw unlesbar(`${name} hat mehrere Steuerkategorien.`);
    return {
      nummer, bezeichnung: l.text(ware, "Name") ?? (l.alle(ware, "Description").map((d) => l.volltext(d)).filter((t) => t !== null).map(kurz)[0] ?? null),
      menge: zahlText(menge), einheit: einheit === null ? null : kurz(saubererText(einheit)), einzelpreis: zahlText(preis), nettoCent, einzeln: true,
      leistung: jePosition(l, zeitraum(e, "BG-26"), l.alle(e, "Delivery").map((d) => l.tagUbl(l.kind(d, "ActualDeliveryDate"), "Liefertag der Position")).find((t) => t !== null) ?? null), ...kategorie(steuern[0] ?? null),
    };
  });

  const zuabschlaege = l.alle(wurzel, "AllowanceCharge").map((e, i): Zuabschlag => ({
    grund: l.alle(e, "AllowanceChargeReason").map((r) => l.volltext(r)).filter((t) => t !== null).map(kurz).join(", ") || null,
    ...zuab(e, `Nachlass oder Zuschlag ${i + 1}`, "BT-92 oder BT-99"), ...kategorie(l.kind(e, "TaxCategory")),
  }));

  const zweite = l.text(wurzel, "TaxCurrencyCode");
  const steuern = l.alle(wurzel, "TaxTotal").map((e) => ({ e, waehrung: l.kind(e, "TaxAmount")?.attribute.get("currencyID")?.trim() ?? null }));
  const istZweite = (w: string | null): boolean => zweite !== null && zweite !== l.waehrung && w === zweite;
  const haupt = steuern.filter((s) => !istZweite(s.waehrung));
  const neben = steuern.filter((s) => istZweite(s.waehrung));
  if (haupt.length > 1 || neben.length > 1) throw unlesbar("Die Steuer steht mehrfach darin. Es ist nicht eindeutig, was gilt.");
  const steuerzeilen = l.alle(haupt[0]?.e ?? null, "TaxSubtotal").map((e): Steuerzeile => {
    const k = l.kind(e, "TaxCategory");
    return {
      ...kategorie(k), steuerart: l.text(k, "TaxScheme", "ID"),
      nettoCent: l.betrag(l.kind(e, "TaxableAmount"), "BT-116"), steuerCent: l.betrag(l.kind(e, "TaxAmount"), "BT-117"),
      grund: [...l.alle(k, "TaxExemptionReason"), ...l.alle(k, "TaxExemptionReasonCode")].map((r) => l.volltext(r)).filter((t) => t !== null).map(kurz).join(", ") || null,
    };
  });
  if (l.alle(wurzel, "WithholdingTaxTotal").length > 0) l.rechenfehler.push({ text: "Die Rechnung enthält eine einbehaltene Steuer. Das kennt das Programm nicht.", feld: "WithholdingTaxTotal", unterschiedCent: null });
  const s = l.kind(wurzel, "LegalMonetaryTotal");
  const b = (name: string, feld: string): Cent | null => l.betrag(l.kind(s, name), feld);
  const summen: Summen = {
    positionenCent: b("LineExtensionAmount", "BT-106"), nachlaesseCent: b("AllowanceTotalAmount", "BT-107"), zuschlaegeCent: b("ChargeTotalAmount", "BT-108"),
    nettoCent: b("TaxExclusiveAmount", "BT-109"), steuerCent: l.betrag(l.kind(haupt[0]?.e ?? null, "TaxAmount"), "BT-110"), bruttoCent: b("TaxInclusiveAmount", "BT-112"),
    schonBezahltCent: b("PrepaidAmount", "BT-113"), rundungCent: b("PayableRoundingAmount", "BT-114"), zuZahlenCent: b("PayableAmount", "BT-115"),
  };
  const nebenbetrag = neben[0] ? l.betrag(l.kind(neben[0].e, "TaxAmount"), "BT-111", zweite) : null;
  const notizen = l.alle(wurzel, "Note").map((n) => l.volltext(n)).filter((t) => t !== null);
  const bedingungen = l.alle(wurzel, "PaymentTerms").flatMap((p) => l.alle(p, "Note")).map((n) => l.volltext(n)).filter((t) => t !== null).join(" ") || null;
  const rechtliches = l.volltext(l.kind(wurzel, "AccountingSupplierParty", "Party", "PartyLegalEntity", "CompanyLegalForm"));
  const vertreter = l.kind(wurzel, "TaxRepresentativeParty");
  const verkaeufer = partei("AccountingSupplierParty");
  const { leistung, leistungAusErweiterung } = leistungszeit(l, spanne(l.alle(wurzel, "Delivery").map((d) => l.tagUbl(l.kind(d, "ActualDeliveryDate"), "Liefertag (BT-72)"))), zeitraum(wurzel, "BG-14"), positionen);
  return {
    rechnung: {
      syntax: "UBL", profil: l.text(wurzel, "CustomizationID"), nummer: l.text(wurzel, "ID"),
      artSchluessel: l.text(wurzel, gutschrift ? "CreditNoteTypeCode" : "InvoiceTypeCode") ?? (gutschrift ? "381" : null),
      rechnungsdatum: l.tagUbl(l.kind(wurzel, "IssueDate"), "Rechnungsdatum (BT-2)"),
      leistung,
      waehrung: l.waehrung, steuerInZweiterWaehrung: zweite && nebenbetrag !== null ? { waehrung: zweite, betragCent: nebenbetrag } : null,
      verkaeufer, kaeufer: partei("AccountingCustomerParty"), steuervertreter: vertreter ? l.text(vertreter, "PartyName", "Name") ?? "ohne Namen" : null,
      fruehereRechnungen: l.alle(wurzel, "BillingReference").map((r) => l.text(r, "InvoiceDocumentReference", "ID")).filter((t) => t !== null),
      positionen, zuabschlaege, steuerzeilen, summen, zahlungsbedingungen: bedingungen && kurz(bedingungen), notizen: notizen.map(kurz),
      anhaenge: l.alle(wurzel, "AdditionalDocumentReference").filter((d) => l.kind(d, "Attachment")).map((d) => l.text(d, "ID") ?? "ohne Namen"),
    },
    rechenfehler: l.rechenfehler, hinweise: ende(l), gruppiert: false, leistungUnklar: l.leistungUnklar, leistungAusErweiterung, anzahlungen: false,
    freitext: [...notizen, bedingungen, rechtliches, ...steuerzeilen.map((z) => z.grund)].filter((t) => t !== null).join(" \n "),
    bezeichnungen: [verkaeufer.name, ...positionen.map((p) => p.bezeichnung), ...zuabschlaege.map((z) => z.grund)].filter((t) => t !== null).join(" \n "),
    fremdforderungenCent: summe(l.alle(wurzel, "PrepaidPayment").map((p) => l.betrag(l.kind(p, "PaidAmount"), "BT-DEX-002") ?? 0)),
  };
}

function leseCii(wurzel: Element): Lesung {
  const l = new Leser(CII);
  const kopf = l.kind(wurzel, "ExchangedDocument");
  const handel = l.kind(wurzel, "SupplyChainTradeTransaction");
  const vertrag = l.kind(handel, "ApplicableHeaderTradeAgreement");
  const abrechnung = l.kind(handel, "ApplicableHeaderTradeSettlement");
  l.waehrung = l.text(abrechnung, "InvoiceCurrencyCode");
  const partei = (name: string): Partei => {
    const p = l.kind(vertrag, name);
    if (!p) return LEERE_PARTEI;
    const adresse = l.kind(p, "PostalTradeAddress");
    const eine = (art: "VA" | "FC"): string | null => {
      const ids = [...new Set(l.alle(p, "SpecifiedTaxRegistration").flatMap((r) => l.alle(r, "ID")).filter((i) => i.attribute.get("schemeID")?.trim().toUpperCase() === art).map((i) => l.volltext(i)).filter((t) => t !== null))];
      if (ids.length > 1) throw unlesbar("Sie nennt für eine Firma mehrere Steuernummern. Es ist nicht eindeutig, welche gilt.");
      return ids[0] === undefined ? null : kurz(ids[0]);
    };
    return {
      name: l.text(p, "Name") ?? l.text(p, "SpecifiedLegalOrganization", "TradingBusinessName"),
      strasse: l.text(adresse, "LineOne") ?? l.text(adresse, "LineTwo") ?? l.text(adresse, "LineThree"),
      plz: l.text(adresse, "PostcodeCode"), ort: l.text(adresse, "CityName"), land: kompakt(l.text(adresse, "CountryID")),
      ustId: kompakt(eine("VA")), steuernummer: eine("FC"),
    };
  };
  const zeitraum = (e: Element | null, feld: string): Leistungszeit | null => {
    const p = l.kind(e, "BillingSpecifiedPeriod");
    const von = l.tagCii(l.kind(p, "StartDateTime"), feld);
    const bis = l.tagCii(l.kind(p, "EndDateTime"), feld);
    return von || bis ? { von, bis } : null;
  };
  const kategorie = (e: Element | null): Steuerschluessel => l.schluessel(l.kind(e, "CategoryCode"), l.kind(e, "RateApplicablePercent"));
  const zuab = (e: Element, name: string, feld: string): Pick<Zuabschlag, "art" | "betragCent"> => {
    const zuschlag = l.text(e, "ChargeIndicator", "Indicator");
    if (zuschlag !== "true" && zuschlag !== "false" && zuschlag !== "1" && zuschlag !== "0") throw unlesbar(`${name}: Es steht nicht da, ob es ein Nachlass oder ein Zuschlag ist.`);
    const cent = l.betrag(l.kind(e, "ActualAmount"), feld);
    if (cent === null) throw unlesbar(`${name}: Der Betrag fehlt.`);
    l.pruefeProzent(name, cent, l.zahl(l.kind(e, "CalculationPercent"), feld), l.betrag(l.kind(e, "BasisAmount"), feld), feld);
    return zuschlag === "true" || zuschlag === "1" ? { art: "zuschlag", betragCent: cent } : { art: "nachlass", betragCent: cent === 0 ? 0 : -cent };
  };

  let gruppiert = false;
  const positionen = l.alle(handel, "IncludedSupplyChainTradeLineItem").map((e, i): Rechnungsposition => {
    const dokument = l.kind(e, "AssociatedDocumentLineDocument");
    const nummer = l.text(dokument, "LineID");
    const name = pos(nummer, i);
    const zeilenart = l.text(dokument, "LineStatusReasonCode");
    if (zeilenart || l.kind(dokument, "ParentLineID")) gruppiert = true;
    const mengeE = l.kind(e, "SpecifiedLineTradeDelivery", "BilledQuantity");
    const preisE = l.kind(e, "SpecifiedLineTradeAgreement", "NetPriceProductTradePrice");
    const basisE = l.kind(preisE, "BasisQuantity");
    const zahlung = l.kind(e, "SpecifiedLineTradeSettlement");
    const menge = l.zahl(mengeE, "Menge (BT-129)");
    const preis = l.zahl(l.kind(preisE, "ChargeAmount"), "Einzelpreis (BT-146)");
    const nettoCent = l.betrag(l.kind(zahlung, "SpecifiedTradeSettlementLineMonetarySummation", "LineTotalAmount"), "BT-131");
    const zuabCent = summe(l.alle(zahlung, "SpecifiedTradeAllowanceCharge").map((a) => zuab(a, name, "BT-136 oder BT-141").betragCent));
    const einheit = mengeE?.attribute.get("unitCode") ?? null;
    const basisEinheit = basisE?.attribute.get("unitCode") ?? null;
    l.pruefePosition({ name, menge, preis, basis: l.zahl(basisE, "BT-149"), netto: nettoCent, zuab: zuabCent, einheitPasst: !basisEinheit || basisEinheit === einheit });
    const steuern = l.alle(zahlung, "ApplicableTradeTax");
    if (steuern.length > 1) throw unlesbar(`${name} hat mehrere Steuerkategorien.`);
    const ware = l.kind(e, "SpecifiedTradeProduct");
    return {
      nummer, bezeichnung: l.text(ware, "Name") ?? l.text(ware, "Description"),
      menge: zahlText(menge), einheit: einheit === null ? null : kurz(saubererText(einheit)), einzelpreis: zahlText(preis), nettoCent,
      einzeln: !["GROUP", "INFORMATION"].includes(zeilenart?.toUpperCase() ?? ""),
      leistung: jePosition(l, zeitraum(zahlung, "BG-26"), l.tagCii(l.kind(e, "SpecifiedLineTradeDelivery", "ActualDeliverySupplyChainEvent", "OccurrenceDateTime"), "BT-X-85")), ...kategorie(steuern[0] ?? null),
    };
  });

  const zuabschlaege = [
    ...l.alle(abrechnung, "SpecifiedTradeAllowanceCharge").map((e, i): Zuabschlag => ({
      grund: l.text(e, "Reason"), ...zuab(e, `Nachlass oder Zuschlag ${i + 1}`, "BT-92 oder BT-99"), ...kategorie(l.kind(e, "CategoryTradeTax")),
    })),
    // Versandkosten im ZUGFeRD-Profil EXTENDED. Sie zählen zu den Zuschlägen.
    ...l.alle(abrechnung, "SpecifiedLogisticsServiceCharge").map((e): Zuabschlag => {
      const cent = l.betrag(l.kind(e, "AppliedAmount"), "BT-X-272");
      if (cent === null) throw unlesbar("Bei den Versandkosten fehlt der Betrag.");
      return { grund: l.text(e, "Description") ?? "Versandkosten", art: "zuschlag", betragCent: cent, ...kategorie(l.kind(e, "AppliedTradeTax")) };
    }),
  ];
  const steuerzeilen = l.alle(abrechnung, "ApplicableTradeTax").map((e): Steuerzeile => ({
    ...kategorie(e), steuerart: l.text(e, "TypeCode"),
    nettoCent: l.betrag(l.kind(e, "BasisAmount"), "BT-116"), steuerCent: l.betrag(l.kind(e, "CalculatedAmount"), "BT-117"),
    grund: [l.text(e, "ExemptionReason"), l.text(e, "ExemptionReasonCode")].filter((t) => t !== null).join(", ") || null,
  }));
  const s = l.kind(abrechnung, "SpecifiedTradeSettlementHeaderMonetarySummation");
  const b = (name: string, feld: string): Cent | null => l.betrag(l.kind(s, name), feld);
  const zweite = l.text(abrechnung, "TaxCurrencyCode");
  const steuern = l.alle(s, "TaxTotalAmount").map((e) => ({ e, zweite: zweite !== null && zweite !== l.waehrung && e.attribute.get("currencyID")?.trim() === zweite }));
  const haupt = steuern.filter((x) => !x.zweite);
  const neben = steuern.filter((x) => x.zweite);
  if (haupt.length > 1 || neben.length > 1) throw unlesbar("Die Steuer steht mehrfach darin. Es ist nicht eindeutig, was gilt.");
  const summen: Summen = {
    positionenCent: b("LineTotalAmount", "BT-106"), nachlaesseCent: b("AllowanceTotalAmount", "BT-107"), zuschlaegeCent: b("ChargeTotalAmount", "BT-108"),
    nettoCent: b("TaxBasisTotalAmount", "BT-109"), steuerCent: l.betrag(haupt[0]?.e ?? null, "BT-110"), bruttoCent: b("GrandTotalAmount", "BT-112"),
    schonBezahltCent: b("TotalPrepaidAmount", "BT-113"), rundungCent: b("RoundingAmount", "BT-114"), zuZahlenCent: b("DuePayableAmount", "BT-115"),
  };
  const nebenbetrag = neben[0] ? l.betrag(neben[0].e, "BT-111", zweite) : null;
  const notizen = l.alle(kopf, "IncludedNote").flatMap((n) => l.alle(n, "Content")).map((n) => l.volltext(n)).filter((t) => t !== null);
  const bedingungen = l.alle(abrechnung, "SpecifiedTradePaymentTerms").flatMap((p) => l.alle(p, "Description")).map((n) => l.volltext(n)).filter((t) => t !== null).join(" ") || null;
  const verkaeufer = partei("SellerTradeParty");
  const rechtliches = l.alle(l.kind(vertrag, "SellerTradeParty"), "Description").map((n) => l.volltext(n));
  const vertreter = l.kind(vertrag, "SellerTaxRepresentativeTradeParty");
  const lieferung = l.kind(handel, "ApplicableHeaderTradeDelivery", "ActualDeliverySupplyChainEvent", "OccurrenceDateTime");
  const { leistung, leistungAusErweiterung } = leistungszeit(l, spanne([l.tagCii(lieferung, "Liefertag (BT-72)")]), zeitraum(abrechnung, "BG-14"), positionen);
  return {
    rechnung: {
      syntax: "CII", profil: l.text(wurzel, "ExchangedDocumentContext", "GuidelineSpecifiedDocumentContextParameter", "ID"), nummer: l.text(kopf, "ID"),
      artSchluessel: l.text(kopf, "TypeCode"), rechnungsdatum: l.tagCii(l.kind(kopf, "IssueDateTime"), "Rechnungsdatum (BT-2)"),
      leistung,
      waehrung: l.waehrung, steuerInZweiterWaehrung: zweite && nebenbetrag !== null ? { waehrung: zweite, betragCent: nebenbetrag } : null,
      verkaeufer, kaeufer: partei("BuyerTradeParty"), steuervertreter: vertreter ? l.text(vertreter, "Name") ?? "ohne Namen" : null,
      fruehereRechnungen: l.alle(abrechnung, "InvoiceReferencedDocument").map((r) => l.text(r, "IssuerAssignedID")).filter((t) => t !== null),
      positionen, zuabschlaege, steuerzeilen, summen, zahlungsbedingungen: bedingungen && kurz(bedingungen), notizen: notizen.map(kurz),
      anhaenge: l.alle(vertrag, "AdditionalReferencedDocument").filter((d) => l.kind(d, "AttachmentBinaryObject") || l.kind(d, "URIID")).map((d) => l.text(d, "IssuerAssignedID") ?? "ohne Namen"),
    },
    rechenfehler: l.rechenfehler, hinweise: ende(l), gruppiert, leistungUnklar: l.leistungUnklar, leistungAusErweiterung,
    anzahlungen: l.alle(abrechnung, "SpecifiedAdvancePayment").length > 0,
    freitext: [...notizen, bedingungen, ...rechtliches, ...steuerzeilen.map((z) => z.grund)].filter((t) => t !== null).join(" \n "),
    bezeichnungen: [verkaeufer.name, ...positionen.map((p) => p.bezeichnung), ...zuabschlaege.map((z) => z.grund)].filter((t) => t !== null).join(" \n "),
    fremdforderungenCent: 0,
  };
}

function ende(l: Leser): string[] {
  return l.fremdeElemente ? [...l.hinweise, "Die Datei enthält Angaben, die nicht zum Format gehören. Das Programm hat sie nicht gelesen."] : l.hinweise;
}

const istUbl = (e: Element): boolean => (e.name === "Invoice" || e.name === "CreditNote") && e.namensraum === `${UBL}${e.name}-2`;
const istCii = (e: Element): boolean => e.name === "CrossIndustryInvoice" && e.namensraum === CII_WURZEL;

/** Liest die Datei, ohne sie zu bewerten. Bricht nur ab, wenn sie nicht oder nicht eindeutig lesbar ist. */
export function leseRechnung(xml: string): Lesung {
  const wurzel = leseXml(xml);
  if (istUbl(wurzel)) return leseUbl(wurzel);
  if (istCii(wurzel)) return leseCii(wurzel);
  if (wurzel.name === "CrossIndustryDocument") throw unlesbar("Das ist ZUGFeRD 1. Dieses alte Format beruht nicht auf der europäischen Norm und wird nicht unterstützt.");
  throw unlesbar("Das ist keine E-Rechnung in UBL oder CII, also weder XRechnung noch ZUGFeRD ab Version 2.");
}
