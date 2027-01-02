/**
 * Mappe als Teile einer Excel-Datei (Office Open XML, ECMA-376 Teil 1, Kapitel 18). Verpackt werden sie außerhalb des Rechenkerns.
 * Texte stehen als „inlineStr“ im Blatt und haben das Format Text: Kein Programm wertet sie als Formel aus, auch nicht nach dem Bearbeiten.
 * Die Datei enthält keine Formeln, keine Makros und keine Verweise nach außen.
 */
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsEingabe } from "../gemeinsam/geld.ts";
import { KOPFZEILE, type Mappe, type Tabelle, type Zelle, vorspann, zellentext } from "./format.ts";

const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PAKET = "http://schemas.openxmlformats.org/package/2006";
const TYP = "application/vnd.openxmlformats-officedocument.spreadsheetml";
const KOPF = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const HOECHSTENS_ZEILEN = 1_048_576;

const ZEICHEN: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const xml = (text: string): string => text.replace(/[&<>"]/g, (z) => ZEICHEN[z] ?? "");
/** Excel liest „_x0041_“ in einem Text als Zeichen mit dieser Nummer. So bleibt der Text, wie er ist. */
const inhalt = (text: string): string => xml(zellentext(text).replace(/_(?=x[0-9a-f]{4}_)/gi, "_x005F_"));

/** Nummern der Formate in `STILE` */
const S = { text: 0, titel: 1, leise: 2, warnung: 3, kopf: 4, kopfRechts: 5, betrag: 6, tag: 7, zahl: 8, summe: 9, summeBetrag: 10, summeZahl: 11, summeTag: 12, ganzeEuro: 13, summeGanzeEuro: 14, textEinzug: 15, kopfEinzug: 16, tagEinzug: 17, summeEinzug: 18, summeTagEinzug: 19 } as const;

const schrift = (mehr: string, groesse: number, farbe: string): string => `<font>${mehr}<sz val="${groesse}"/><color rgb="FF${farbe}"/><name val="Arial"/><family val="2"/></font>`;
/**
 * Beginnt eine Spalte links neben einer rechtsbündigen, ist sie eingerückt. Sonst kleben beide aneinander: „15 112“ für Zeile und Kennzahl.
 * Ein Einzug rechts geht nicht: LibreOffice lässt ihn weg, wenn Zahlen mit verschiedenem Format aufeinander folgen.
 */
const MIT_EINZUG: Readonly<Record<number, number>> = { [S.text]: S.textEinzug, [S.kopf]: S.kopfEinzug, [S.tag]: S.tagEinzug, [S.summe]: S.summeEinzug, [S.summeTag]: S.summeTagEinzug };
const xf = (format: number, font: number, linie: number, rechts: boolean, umbruch = true, einzug = false): string =>
  `<xf numFmtId="${format}" fontId="${font}" fillId="0" borderId="${linie}" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${rechts ? "right" : "left"}" vertical="top"${einzug ? ' indent="1"' : ""}${umbruch ? ' wrapText="1"' : ""}/></xf>`;
const linie = (oben: string, unten: string): string => `<border><left/><right/>${oben ? `<top style="${oben}"><color rgb="FF1B1B1F"/></top>` : "<top/>"}${unten ? `<bottom style="${unten}"><color rgb="FF1B1B1F"/></bottom>` : "<bottom/>"}<diagonal/></border>`;
/** 49 ist das eingebaute Format Text. 4 ist „#,##0.00“ und 3 „#,##0“, jedes Programm zeigt sie mit den Zeichen seiner Sprache. */
const STILE = `<styleSheet xmlns="${NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\.mm\\.yyyy"/></numFmts><fonts count="5">${[
  schrift("", 10, "1B1B1F"), schrift("<b/>", 14, "1B1B1F"), schrift("", 9, "55555E"), schrift("<b/>", 10, "B3261E"), schrift("<b/>", 10, "1B1B1F"),
].join("")}</fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="3">${linie("", "")}${linie("", "thin")}${linie("thin", "")}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="20">${[
  xf(49, 0, 0, false), xf(49, 1, 0, false, false), xf(49, 2, 0, false, false), xf(49, 3, 0, false, false), xf(49, 4, 1, false), xf(49, 4, 1, true),
  xf(4, 0, 0, true, false), xf(164, 0, 0, false, false), xf(0, 0, 0, true, false), xf(49, 4, 2, false), xf(4, 4, 2, true, false), xf(0, 4, 2, true, false), xf(164, 4, 2, false, false),
  xf(3, 0, 0, true, false), xf(3, 4, 2, true, false),
  xf(49, 0, 0, false, true, true), xf(49, 4, 1, false, true, true), xf(164, 0, 0, false, false, true), xf(49, 4, 2, false, true, true), xf(164, 4, 2, false, false, true),
].join("")}</cellXfs><cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

const spalte = (i: number): string => (i < 26 ? "" : spalte(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
const serie = (tag: string): number => Date.parse(`${tag}T00:00:00Z`) / 86_400_000 + 25_569;
const istZahl = (z: Zelle | undefined): boolean => typeof z === "object" && z !== null && !("tag" in z);

function zelle(z: Zelle, ort: string, fett: boolean, einzug: boolean): string {
  const stil = (s: number): number => (einzug ? MIT_EINZUG[s] ?? s : s);
  if (z === null || z === "") return fett ? `<c r="${ort}" s="${S.summe}"/>` : "";
  if (typeof z === "string") return `<c r="${ort}" s="${stil(fett ? S.summe : S.text)}" t="inlineStr"><is><t xml:space="preserve">${inhalt(z)}</t></is></c>`;
  if ("cent" in z) return `<c r="${ort}" s="${fett ? S.summeBetrag : S.betrag}"><v>${alsEingabe(z.cent).replace(",", ".")}</v></c>`;
  if ("ganzeEuro" in z) return `<c r="${ort}" s="${fett ? S.summeGanzeEuro : S.ganzeEuro}"><v>${z.ganzeEuro}</v></c>`;
  if ("tag" in z) return `<c r="${ort}" s="${stil(fett ? S.summeTag : S.tag)}"><v>${serie(z.tag)}</v></c>`;
  return `<c r="${ort}" s="${fett ? S.summeZahl : S.zahl}"><v>${z.zahl}</v></c>`;
}

/** Breite nach dem Inhalt, damit kein Betrag als „####“ erscheint */
function breite(t: Tabelle, i: number, eingerueckt: boolean): number {
  const laenge = (z: Zelle | undefined): number => (z === null || z === undefined ? 0 : typeof z === "string" ? z.length : "cent" in z ? alsEingabe(z.cent).length * 1.35 : "ganzeEuro" in z ? String(z.ganzeEuro).length * 1.35 : 10);
  const inhalt = t.zeilen.reduce((m, z) => Math.max(m, laenge(z[i])), 0);
  return Math.min(Math.max(8, inhalt + 2, (t.kopf[i]?.length ?? 0) + 3) + (eingerueckt ? 2 : 0), 60);
}

function blatt(m: Mappe, t: Tabelle, erstes: boolean): string {
  if (t.zeilen.length + KOPFZEILE > HOECHSTENS_ZEILEN) throw new SteuernFehler(`„${t.titel}“ hat mehr Zeilen, als Excel zeigen kann.`);
  const summen = new Set(t.summen);
  const zahlen = t.kopf.map((_, i) => t.zeilen.some((z) => istZahl(z[i])));
  const eingerueckt = t.kopf.map((_, i) => i > 0 && zahlen[i - 1] === true);
  const [titel, status, programm] = vorspann(m, t);
  const oben = ([[titel, S.titel], [status, m.vorlaeufig.length > 0 ? S.warnung : S.leise], [programm, S.leise]] as const)
    .map(([text, s], i) => `<row r="${i + 1}"><c r="A${i + 1}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${inhalt(text)}</t></is></c></row>`).join("");
  const kopf = `<row r="${KOPFZEILE}">${t.kopf.map((k, i) => `<c r="${spalte(i)}${KOPFZEILE}" s="${zahlen[i] ? S.kopfRechts : eingerueckt[i] ? S.kopfEinzug : S.kopf}" t="inlineStr"><is><t xml:space="preserve">${inhalt(k)}</t></is></c>`).join("")}</row>`;
  const zeilen = t.zeilen.map((z, n) => `<row r="${n + KOPFZEILE + 1}">${z.map((x, i) => zelle(x, `${spalte(i)}${n + KOPFZEILE + 1}`, summen.has(n), eingerueckt[i] === true)).join("")}</row>`).join("");
  const ende = `${spalte(t.kopf.length - 1)}${t.zeilen.length + KOPFZEILE}`;
  // „&“ leitet in Kopf- und Fußzeile einen Befehl ein.
  const fuss = `${m.vorlaeufig.length > 0 ? "&LVORLÄUFIG" : ""}&C${t.name.replaceAll("&", "&&")}&RSeite &P von &N`;
  return `<worksheet xmlns="${NS}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${ende}"/><sheetViews><sheetView showGridLines="0"${erstes ? ' tabSelected="1"' : ""} workbookViewId="0"><pane ySplit="${KOPFZEILE}" topLeftCell="A${KOPFZEILE + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="14"/><cols>${t.kopf.map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="${breite(t, i, eingerueckt[i] === true)}" customWidth="1"/>`).join("")}</cols><sheetData>${oben}${kopf}${zeilen}</sheetData><pageMargins left="0.6" right="0.6" top="0.6" bottom="0.7" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${t.kopf.length > 5 ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>${xml(fuss)}</oddFooter></headerFooter><ignoredErrors><ignoredError sqref="A1:${ende}" numberStoredAsText="1"/></ignoredErrors></worksheet>`;
}

/** Name im Archiv und Inhalt. Die Reihenfolge bleibt, `[Content_Types].xml` steht vorn. */
export function xlsxTeile(m: Mappe): { name: string; inhalt: string }[] {
  const namen = m.tabellen.map((t) => t.name);
  if (namen.length === 0 || new Set(namen.map((n) => n.toLowerCase())).size < namen.length || namen.some((n) => !/^[^[\]:*?/\\']{1,31}$/.test(n))) throw new SteuernFehler("Interner Fehler: Der Name eines Blatts ist nicht erlaubt.");
  const nr = m.tabellen.map((_, i) => i + 1);
  const verweise = (liste: readonly (readonly [string, string])[]): string => `<Relationships xmlns="${PAKET}/relationships">${liste.map(([typ, ziel], i) => `<Relationship Id="rId${i + 1}" Type="${REL}/${typ}" Target="${ziel}"/>`).join("")}</Relationships>`;
  return [
    ["[Content_Types].xml", `<Types xmlns="${PAKET}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYP}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYP}.styles+xml"/>${nr.map((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${TYP}.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", verweise([["officeDocument", "xl/workbook.xml"]])],
    ["xl/workbook.xml", `<workbook xmlns="${NS}" xmlns:r="${REL}"><bookViews><workbookView/></bookViews><sheets>${namen.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames>${namen.map((n, i) => `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${xml(n)}'!$${KOPFZEILE}:$${KOPFZEILE}</definedName>`).join("")}</definedNames></workbook>`],
    ["xl/_rels/workbook.xml.rels", verweise([...nr.map((n) => ["worksheet", `worksheets/sheet${n}.xml`] as const), ["styles", "styles.xml"]])],
    ["xl/styles.xml", STILE],
    ...m.tabellen.map((t, i) => [`xl/worksheets/sheet${i + 1}.xml`, blatt(m, t, i === 0)] as const),
  ].map(([name = "", text = ""]) => ({ name, inhalt: KOPF + text }));
}
