/**
 * Liest CAMT.053, den Kontoauszug nach ISO 20022, in den Versionen 02 und 08.
 * Grundlage: Deutsche Kreditwirtschaft, Anlage 3 zum DFÜ-Abkommen, Version 26.11 vom 09.04.2026, Kapitel 7 (Version 08),
 * und Version 3.5, Teil 4 (Version 02). https://www.ebics.de/de/datenformate, geprüft am 31.12.2026.
 */
import { type Kontoauszug, SteuernFehler, type Umsatzangabe, tagAlsText } from "@steuern/rechenkern";
import { type Element, finde, kinder, leseXml, textVon } from "./xml.ts";
import { HOECHSTENS_ZWECK, saeubere, zuLang } from "./text.ts";
import { istKalendertag, tagDanach } from "./tag.ts";

const NAMENSRAUM = /^urn:iso:std:iso:20022:tech:xsd:camt\.(\d{3})\.001\.(\d{2})$/;

type Melde = (text: string) => SteuernFehler;

function betrag(e: Element, melde: Melde): number {
  const amt = finde(e, "Amt");
  const waehrung = amt?.attribute["Ccy"] ?? "";
  if (waehrung !== "EUR") throw melde(`Währung „${saeubere(waehrung, 10)}“ statt EUR. Fremdwährung wird nicht unterstützt.`);
  const m = /^(\d{1,11})(?:\.(\d*))?$/.exec(amt?.text.trim() ?? "");
  const nach = (m?.[2] ?? "").replace(/0+$/, "");
  if (!m || nach.length > 2) throw melde("Ein Betrag ist nicht lesbar.");
  const cent = Number(m[1]) * 100 + Number(nach.padEnd(2, "0"));
  const richtung = textVon(e, "CdtDbtInd");
  if (richtung !== "CRDT" && richtung !== "DBIT") throw melde("Bei einem Betrag fehlt, ob er Eingang oder Ausgang ist.");
  return richtung === "DBIT" && cent !== 0 ? -cent : cent;
}

/** Datum oder Datum mit Uhrzeit. Es gilt der Tag, wie ihn die Bank in Ortszeit schreibt. */
function tag(e: Element | undefined, melde: Melde): string {
  const text = textVon(e, "Dt") || textVon(e, "DtTm");
  const t = text.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}(T.*|Z|[+-]\d{2}:\d{2})?$/.test(text) || !istKalendertag(t)) throw melde("Ein Datum fehlt oder ist nicht lesbar.");
  return t;
}

interface Stand {
  code: string;
  zwischen: boolean;
  cent: number;
  tag: string;
}

/** Anfang: OPBD oder PRCD. Ende: CLBD. Bei geteilten Auszügen der Version 02 steht dafür zweimal ITBD, in dieser Reihenfolge. */
function staende(stmt: Element, melde: Melde): { anfang: Stand; ende: Stand } {
  const alle = kinder(stmt, "Bal").flatMap((b): Stand[] => {
    const code = textVon(b, "Tp/CdOrPrtry/Cd");
    if (!["OPBD", "PRCD", "CLBD", "ITBD"].includes(code)) return [];
    return [{ code, zwischen: code === "ITBD" || textVon(b, "Tp/SubTp/Cd") === "INTM", cent: betrag(b, melde), tag: tag(finde(b, "Dt"), melde) }];
  });
  const mit = (code: string): Stand[] => alle.filter((b) => b.code === code);
  const zwischen = mit("ITBD");
  const anfaenge = mit("OPBD").length > 0 ? mit("OPBD") : mit("PRCD").length > 0 ? mit("PRCD") : zwischen.splice(0, 1);
  const enden = mit("CLBD").length > 0 ? mit("CLBD") : zwischen.splice(0, 1);
  const [anfang, ende] = [anfaenge[0], enden[0]];
  if (!anfang || !ende) throw melde("Anfangsstand oder Endstand fehlt.");
  if (anfaenge.length > 1 || enden.length > 1 || zwischen.length > 0) throw melde("Es gibt mehrere Anfangs- oder Endstände. Welcher gilt, ist nicht eindeutig.");
  return { anfang, ende };
}

const iban = (konto: Element | undefined): string => (textVon(konto, "Id/IBAN") || textVon(konto, "Id/Othr/Id")).replace(/\s/g, "").toUpperCase();

/** Was neben dem Umsatz selbst in der Datei steht und nicht verglichen wird. Der Mensch soll es trotzdem erfahren. */
interface Zaehler { sammler: number; entgelte: number; zuLang: number }

function umsatz(n: Element, eigenes: string, melde: Melde, z: Zaehler): Umsatzangabe {
  const betragCent = betrag(n, melde);
  const einzelne = kinder(n, "NtryDtls").flatMap((d) => kinder(d, "TxDtls"));
  if (einzelne.length > 1) z.sammler++;
  if (finde(n, "Chrgs") || einzelne.some((t) => finde(t, "Chrgs"))) z.entgelte++;
  const seiten = einzelne.map((t) => {
    const p = finde(t, "RltdPties");
    const seite = (rolle: string) => ({
      name: textVon(p, `Ultmt${rolle}/Pty/Nm`) || textVon(p, `Ultmt${rolle}/Nm`) || textVon(p, `${rolle}/Pty/Nm`) || textVon(p, `${rolle}/Nm`),
      konto: iban(finde(p, `${rolle}Acct`)),
    });
    // Bei Rückgaben (RtrInf) bleiben die Rollen der ursprünglichen Zahlung stehen, dann ist die Gegenseite die andere (Kapitel 7.1.7.4).
    const gegenrolle = (betragCent < 0) !== (finde(t, "RtrInf") !== undefined) ? "Cdtr" : "Dbtr";
    const [gegen, andere] = [seite(gegenrolle), seite(gegenrolle === "Cdtr" ? "Dbtr" : "Cdtr")];
    return gegen.konto === eigenes && andere.konto !== eigenes ? andere : gegen;
  });
  const zweck = einzelne.flatMap((t) => {
    const nummer = textVon(t, "Refs/EndToEndId");
    return [
      ...kinder(finde(t, "RmtInf"), "Ustrd").map((u) => u.text),
      ...kinder(finde(t, "RmtInf"), "Strd").map((r) => textVon(r, "CdtrRefInf/Ref")),
      ...(nummer === "NOTPROVIDED" ? [] : [nummer]),
    ];
  });
  const namen = [...new Set(seiten.map((s) => s.name).filter(Boolean))];
  const konten = [...new Set(seiten.map((s) => s.konto))];
  const storno = textVon(n, "RvslInd");
  const text = [...zweck.filter((x) => x !== ""), ...(zweck.some((x) => x !== "") ? [] : [textVon(n, "AddtlNtryInf")])].join(" ");
  if (text.length > HOECHSTENS_ZWECK) z.zuLang++;
  return {
    buchungstag: tag(finde(n, "BookgDt"), melde),
    wertstellung: finde(n, "ValDt") ? tag(finde(n, "ValDt"), melde) : null,
    betragCent,
    name: saeubere(namen.join(", "), 300),
    zweck: saeubere(text),
    gegenkonto: konten.length === 1 && konten[0] ? saeubere(konten[0], 40) : null,
    storno: storno === "true" || storno === "1",
    rueckgabe: einzelne.some((t) => finde(t, "RtrInf") !== undefined),
  };
}

function auszug(stmt: Element, quelle: string): Kontoauszug {
  const melde: Melde = (text) => new SteuernFehler(`${quelle}: ${text}`);
  const konto = iban(finde(stmt, "Acct"));
  if (!konto) throw melde("Das Konto fehlt.");
  const waehrung = textVon(stmt, "Acct/Ccy");
  if (waehrung !== "" && waehrung !== "EUR") throw melde(`Das Konto wird in „${saeubere(waehrung, 10)}“ geführt. Fremdwährung wird nicht unterstützt.`);
  const { anfang, ende } = staende(stmt, melde);
  const hinweise: string[] = [];
  let vorgemerkt = 0;
  const z: Zaehler = { sammler: 0, entgelte: 0, zuLang: 0 };
  const umsaetze = kinder(stmt, "Ntry").flatMap((n, i): Umsatzangabe[] => {
    const an: Melde = (text) => melde(`Umsatz Nr. ${i + 1}: ${text}`);
    const status = textVon(n, "Sts/Cd") || textVon(n, "Sts");
    if (["PDNG", "FUTR", "INFO"].includes(status)) {
      vorgemerkt++;
      return [];
    }
    if (status !== "BOOK") throw an("Es ist nicht erkennbar, ob er schon gebucht ist.");
    return [umsatz(n, konto, an, z)];
  });
  if (vorgemerkt > 0) hinweise.push(`${quelle}: ${vorgemerkt} ${vorgemerkt === 1 ? "vorgemerkter Umsatz zählt" : "vorgemerkte Umsätze zählen"} nicht.`);
  if (z.sammler > 0) hinweise.push(`${quelle}: ${z.sammler} ${z.sammler === 1 ? "Umsatz fasst" : "Umsätze fassen"} mehrere Zahlungen zusammen. Verglichen wird nur die Summe, die Einzelbeträge stehen im Auszug.`);
  if (z.entgelte > 0) hinweise.push(`${quelle}: Bei ${z.entgelte} ${z.entgelte === 1 ? "Umsatz" : "Umsätzen"} nennt die Bank ein Entgelt. Weicht der Betrag von der Buchung ab, kann es daran liegen.`);
  hinweise.push(...zuLang(quelle, z.zuLang));

  const zeitraum = finde(stmt, "FrToDt");
  const grenze = (name: string): string | null => {
    const text = textVon(zeitraum, name).slice(0, 10);
    return istKalendertag(text) ? text : null;
  };
  // PRCD ist der Endstand des vorigen Auszugs, der Zeitraum beginnt also am Tag danach.
  const beginn = grenze("FrDtTm") ?? (anfang.code === "PRCD" ? tagDanach(anfang.tag) : anfang.tag);
  const tage = umsaetze.map((u) => u.buchungstag);
  if (anfang.code === "OPBD" && grenze("FrDtTm") === null && anfang.tag < ende.tag && !tage.includes(anfang.tag)) {
    hinweise.push(`${quelle}: Der Zeitraum steht nicht ausdrücklich in der Datei. Der Anfangsstand trägt den ${tagAlsText(anfang.tag)}, manche Banken nennen dort den Vortag. Fehlt eine Buchung von diesem Tag auf dem Konto, prüfe den vorigen Auszug.`);
  }
  const nummer = Number(textVon(stmt, "ElctrncSeqNb") || textVon(stmt, "LglSeqNb") || Number.NaN);
  const seite = Number(textVon(stmt, "StmtPgntn/PgNb") || 0);
  return {
    quelle, konto,
    nummer: Number.isSafeInteger(nummer * 10_000 + seite) ? nummer * 10_000 + seite : null,
    // Ein älterer Buchungstag ist eine Nachbuchung und verschiebt den Beginn nicht. Ob etwas fehlt, zeigen die Stände.
    von: beginn < ende.tag ? beginn : ende.tag,
    bis: tage.reduce((a, b) => (b > a ? b : a), grenze("ToDtTm") ?? ende.tag),
    zeitraumBekannt: true,
    anfangCent: anfang.cent,
    endeCent: ende.cent,
    zwischenstand: ende.zwischen,
    umsaetze,
    hinweise,
  };
}

export function leseCamt(inhalt: string, quelle: string): Kontoauszug[] {
  let wurzel: Element;
  try {
    wurzel = leseXml(inhalt);
  } catch (fehler) {
    if (fehler instanceof SteuernFehler) throw new SteuernFehler(fehler.meldungen.map((m) => `${quelle}: ${m}`));
    throw fehler;
  }
  const m = NAMENSRAUM.exec(wurzel.attribute["namensraum"] ?? "");
  if (!m || wurzel.name !== "Document") throw new SteuernFehler(`${quelle}: Das ist kein Kontoauszug im Format CAMT.053.`);
  if (m[1] !== "053") throw new SteuernFehler(`${quelle}: Das ist CAMT.${m[1]}. Darin stehen keine vollständigen Auszüge. Bitte CAMT.053 herunterladen.`);
  if (m[2] !== "02" && m[2] !== "08") throw new SteuernFehler(`${quelle}: CAMT.053 in Version ${m[2]} wird nicht unterstützt, nur 02 und 08.`);
  const auszuege = kinder(finde(wurzel, "BkToCstmrStmt"), "Stmt");
  if (auszuege.length === 0) throw new SteuernFehler(`${quelle}: In der Datei steht kein Kontoauszug.`);
  return auszuege.map((s) => auszug(s, quelle));
}

