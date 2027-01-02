/**
 * Schreibt den Buchungsstapel im DATEV-Format, Formatversion 13. Grundlage ist die öffentliche Beschreibung auf developer.datev.de,
 * siehe Wissen „datev“. Ein Import bei DATEV ist nicht ausprobiert.
 */
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { DATEV_IMPORT, DATEV_NICHT_UNTERSTUETZT, type DatevAngaben, type Datevstapel, type Stapelkontrolle, type Stapelquelle, type Stapelsatz, type Stapelwahl, type Zielkonto } from "./format.ts";

const folge = (n: number, name: (i: number) => readonly string[]): string[] => Array.from({ length: n }, (_, i) => name(i + 1)).flat();

/** Überschriften in der Reihenfolge der Beschreibung, mit deren Schreibweise */
export const SPALTEN: readonly string[] = [
  "Umsatz (ohne Soll/Haben-Kz)", "Soll/Haben-Kennzeichen", "WKZ Umsatz", "Kurs", "Basis-Umsatz", "WKZ Basis-Umsatz", "Konto", "Gegenkonto (ohne BU-Schlüssel)", "BU-Schlüssel", "Belegdatum",
  "Belegfeld 1", "Belegfeld 2", "Skonto", "Buchungstext", "Postensperre", "Diverse Adressnummer", "Geschäftspartnerbank", "Sachverhalt", "Zinssperre", "Beleglink",
  ...folge(8, (i) => [`Beleginfo - Art ${i}`, `Beleginfo - Inhalt ${i}`]),
  "KOST1 - Kostenstelle", "KOST2 - Kostenstelle", "Kost-Menge", "EU-Land u. UStID (Bestimmung)", "EU-Steuersatz (Bestimmung)", "Abw. Versteuerungsart", "Sachverhalt L+L", "Funktionsergänzung L+L",
  "BU 49 Hauptfunktionstyp", "BU 49 Hauptfunktionsnummer", "BU 49 Funktionsergänzung",
  ...folge(20, (i) => [`Zusatzinformation - Art ${i}`, `Zusatzinformation- Inhalt ${i}`]),
  "Stück", "Gewicht", "Zahlweise", "Forderungsart", "Veranlagungsjahr", "Zugeordnete Fälligkeit", "Skontotyp", "Auftragsnummer", "Buchungstyp", "USt-Schlüssel (Anzahlungen)", "EU-Land (Anzahlungen)",
  "Sachverhalt L+L (Anzahlungen)", "EU-Steuersatz (Anzahlungen)", "Erlöskonto (Anzahlungen)", "Herkunft-Kz", "Buchungs GUID", "KOST-Datum", "SEPA-Mandatsreferenz", "Skontosperre", "Gesellschaftername",
  "Beteiligtennummer", "Identifikationsnummer", "Zeichnernummer", "Postensperre bis", "Bezeichnung SoBil-Sachverhalt", "Kennzeichen SoBil-Buchung", "Festschreibung", "Leistungsdatum",
  "Datum Zuord. Steuerperiode", "Fälligkeit", "Generalumkehr (GU)", "Steuersatz", "Land", "Abrechnungsreferenz", "BVV-Position", "EU-Land u. UStID (Ursprung)", "EU-Steuersatz (Ursprung)", "Abw. Skontokonto",
];

/** Nummern der Zahlenfelder. Alle anderen sind Text und stehen auch leer in Anführungszeichen. */
const ZAHLENFELDER = new Set([1, 4, 5, 7, 8, 10, 13, 15, 17, 18, 19, 39, 41, 43, 44, 45, 46, 47, 88, 89, 90, 92, 93, 94, 97, 99, 100, 101, 104, 106, 108, 111, 113, 114, 115, 116, 117, 119, 122, 124, 125]);

/** Was der Zeichensatz nicht kennt, aber eine übliche Ersatzschreibung hat */
const ERSATZ: Readonly<Record<string, string>> = { "€": "EUR", "–": "-", "—": "-", "‐": "-", "‑": "-", "−": "-", "…": "...", "„": "'", "“": "'", "”": "'", "‚": "'", "‘": "'", "’": "'", "•": "-", "ẞ": "SS", "œ": "oe", "Œ": "OE", "ł": "l", "Ł": "L", "ı": "i" };

/**
 * Nur Zeichen aus ISO-8859-1. DATEV nennt ISO-8859-1 und Codepage 1252 nebeneinander, darin sind sie gleich.
 * Texte stammen von Fremden: keine Steuerzeichen, und am Anfang nichts, was eine Tabellenkalkulation als Formel ausführt.
 */
export function datevText(roh: string, hoechstens: number): string {
  const text = [...roh.normalize("NFC").replace(/[\p{C}\p{Z}]+/gu, " ").trim()].map((z) => {
    if (z.charCodeAt(0) <= 0xff && z.length === 1) return z;
    const einfach = ERSATZ[z] ?? z.normalize("NFKD").replace(/\p{M}/gu, "");
    return /^[\u0020-\u007e]+$/.test(einfach) ? einfach : "?";
  }).join("");
  return (/^[=+\-@]/.test(text) ? `'${text}` : text).slice(0, hoechstens).trim();
}

const UMLAUTE: Readonly<Record<string, string>> = { ä: "ae", ö: "oe", ü: "ue", Ä: "Ae", Ö: "Oe", Ü: "Ue", ß: "ss" };

/** Belegfeld 1 erlaubt nur Buchstaben, Ziffern und $ & % * + - /, keine Leerzeichen und keine Umlaute. */
export const belegfeld = (id: string, hoechstens: number): string => id.normalize("NFC").replace(/[äöüÄÖÜß]/g, (z) => UMLAUTE[z] ?? "").replace(/[^A-Za-z0-9_$&%*+\-/]+/g, "-").replace(/^[+\-]+/, "").slice(0, hoechstens);

const inAnfuehrung = (text: string): string => `"${text.replaceAll('"', '""')}"`;
const betragstext = (cent: Cent): string => `${Math.trunc(cent / 100)},${String(cent % 100).padStart(2, "0")}`;
const ziffern = (t: Tag): string => t.replaceAll("-", "");

/** Zerlegt eine Zeile wieder in Felder. Nur für die Kontrolle der fertigen Datei. */
function felder(zeile: string): string[] {
  const teile = zeile.match(/(?:"(?:[^"]|"")*"|[^;"]*)(?:;|$)/g) ?? [];
  // Am Zeilenende findet der Ausdruck noch eine leere Stelle, wenn das letzte Feld nicht leer ist.
  const liste = teile.map((t) => t.replace(/;$/, ""));
  return zeile.endsWith(";") ? liste : liste.slice(0, teile.at(-1) === "" ? -1 : undefined);
}

const FELDREGELN: readonly (readonly [number, RegExp])[] = [
  [1, /^(?!0{1,10},00)\d{1,10},\d{2}$/], [2, /^"[SH]"$/], [7, /^(?!0{1,9}$)\d{1,9}$/], [8, /^(?!0{1,9}$)\d{1,9}$/], [9, /^"(40)?"$/], [10, /^\d{4}$/], [11, /^"[\w$&%*+\-/]{0,36}"$/], [14, /^"(?:[^"]|""){0,60}"$/], [114, /^0$/],
];

export interface Stapelrahmen {
  /** Zeitstempel JJJJMMTTHHMMSSmmm */
  erzeugt: string;
  /** Gründe von außerhalb der Dateien, z. B. ein Zeitraum, der noch läuft */
  vorlaeufig: readonly string[];
}

export function erstelleDatevstapel(q: Stapelquelle, a: DatevAngaben, w: Stapelwahl, r: Stapelrahmen): { stapel: Datevstapel; inhalt: Uint8Array } {
  const wissen = ladeWissen("datev", q.jahr);
  if (jahrVon(w.von) !== q.jahr || jahrVon(w.bis) !== q.jahr || w.von > w.bis) throw new SteuernFehler(`Der Zeitraum muss in ${q.jahr} liegen.`);
  if (w.bis > q.stand) throw new SteuernFehler(`Gebucht ist nur bis ${tagAlsText(q.stand)}. Der Zeitraum endet später.`);
  if (!/^20\d{15}$/.test(r.erzeugt)) throw new SteuernFehler("Interner Fehler: Der Zeitstempel ist ungültig.");
  const falsch = q.saetze.find((s) => jahrVon(s.datum) !== q.jahr);
  if (falsch) throw new SteuernFehler(`Die Buchung „${falsch.text}“ vom ${tagAlsText(falsch.datum)} liegt nicht in ${q.jahr}. Der Stapel kennt nur Tag und Monat und würde sie falsch einordnen.`);

  const gewaehlt = (s: Stapelsatz): boolean => s.abschluss === w.abschluss && s.datum >= w.von && s.datum <= w.bis;
  const saetze = q.saetze.filter(gewaehlt);
  if (saetze.length === 0) throw new SteuernFehler(w.abschluss ? "Es gibt keine Abschlussbuchungen." : `Vom ${tagAlsText(w.von)} bis ${tagAlsText(w.bis)} gibt es keine Buchungen.`);
  if (saetze.length > wissen.wert("buchungenMax")) throw new SteuernFehler(`Der Stapel hätte ${saetze.length} Buchungen, erlaubt sind ${wissen.wert("buchungenMax")}. Nimm einen kürzeren Zeitraum mit --zeitraum.`);

  const benutzt = new Set(saetze.flatMap((s) => [s.soll, s.haben]));
  const ohne = q.konten.filter((k) => benutzt.has(k.konto) && !a.konten.has(k.konto));
  if (ohne.length > 0) throw new SteuernFehler(["Für diese Konten fehlt das Konto der Kanzlei. Frag dort nach und trag es unter „konten“ ein:", ...ohne.map((k) => `${k.konto} (${k.name})`)]);
  const ziel = (konto: string): Zielkonto => a.konten.get(konto) as Zielkonto;
  const offen = [...benutzt].map(ziel).filter((z) => z.automatik === null).map((z) => z.konto);
  if (offen.length > 0) {
    throw new SteuernFehler([
      `Frag die Kanzlei: Welche dieser Konten berechnen die Umsatzsteuer selbst aus dem gebuchten Betrag (Automatikkonten)? ${[...new Set(offen)].sort().join(", ")}`,
      "Trag die Antwort je Konto bei „automatik“ ein: true für Ja, false für Nein. Eine falsche Angabe ändert die Beträge in DATEV, deshalb nimmt das Programm nichts an.",
    ]);
  }
  const arten = new Map<string, boolean | null>();
  for (const konto of benutzt) {
    const z = ziel(konto);
    if ((arten.get(z.konto) ?? z.automatik) !== z.automatik) throw new SteuernFehler(`Das Konto ${z.konto} steht einmal mit und einmal ohne „automatik“. Frag die Kanzlei, was stimmt.`);
    arten.set(z.konto, z.automatik);
  }

  const gruende = [...r.vorlaeufig, ...(q.zwischenstand ? [`Zwischenstand vom ${tagAlsText(q.stand)} ohne Abschlussbuchungen.`] : []), ...q.offen];
  const vorlaeufig = gruende.length > 0;
  const bezeichnung = `${w.abschluss ? "Abschluss" : q.art === "euer" ? "EUER" : "Buchungen"} ${w.bezeichnung}${vorlaeufig ? " vorlaeufig" : ""}`;
  if (!/^[\w./ ]{1,30}$/.test(bezeichnung)) throw new SteuernFehler("Interner Fehler: Die Bezeichnung des Stapels ist ungültig.");

  const offenhalten = wissen.wert("keineFestschreibung");
  const aufhebung = String(wissen.wert("aufhebungAutomatik"));
  let gekuerzt = 0;
  const zeile = (s: Stapelsatz): string => {
    const [soll, haben] = [ziel(s.soll), ziel(s.haben)];
    if (soll.konto === haben.konto) throw new SteuernFehler(`Die Konten ${s.soll} und ${s.haben} zeigen beide auf ${soll.konto}. Die Buchung „${s.text}“ hätte dann auf beiden Seiten dasselbe Konto. Die Kanzlei muss zwei Konten nennen.`);
    // Der Schlüssel steht vor dem Gegenkonto. Hat nur ein Konto eine Automatik, kommt es deshalb dorthin.
    const tausch = soll.automatik && !haben.automatik;
    const [konto, gegenkonto, kennzeichen] = tausch ? [haben, soll, "H"] : [soll, haben, "S"];
    const text = datevText(s.text, wissen.wert("buchungstextMax"));
    if (datevText(s.text, 10_000) !== text) gekuerzt++;
    const werte = new Map<number, string>([
      [1, betragstext(s.betragCent)], [2, kennzeichen], [3, "EUR"], [7, String(Number(konto.konto))], [8, String(Number(gegenkonto.konto))], [9, soll.automatik || haben.automatik ? aufhebung : ""],
      [10, `${s.datum.slice(8)}${s.datum.slice(5, 7)}`], [11, belegfeld(s.id, wissen.wert("belegfeldMax"))], [14, text],
      ...(s.beleg === null ? [] : [[21, "Beleg"], [22, datevText(s.beleg, 210)]] as [number, string][]),
      ...(vorlaeufig ? [[48, "Stand"], [49, "vorlaeufig"]] as [number, string][] : []),
      [114, String(offenhalten)],
    ]);
    return SPALTEN.map((_, i) => (ZAHLENFELDER.has(i + 1) ? werte.get(i + 1) ?? "" : inAnfuehrung(werte.get(i + 1) ?? ""))).join(";");
  };
  const t = inAnfuehrung;
  const kopf = [
    t("EXTF"), wissen.wert("kopfVersion"), 21, t("Buchungsstapel"), wissen.wert("formatversion"), r.erzeugt, "", t(""), t(""), t(""), a.beraternummer, a.mandantennummer, `${q.jahr}0101`, a.sachkontenlaenge,
    ziffern(w.von), ziffern(w.bis), t(bezeichnung), t(""), w.abschluss ? 2 : 1, 0, offenhalten, t("EUR"), "", t(""), "", "", t(a.kontenrahmen === "SKR03" ? "03" : a.kontenrahmen === "SKR04" ? "04" : ""), "", "", t(""), t(""),
  ].join(";");
  const text = [kopf, SPALTEN.join(";"), ...saetze.map(zeile)].map((z) => `${z}\r\n`).join("");
  const inhalt = Uint8Array.from(text, (z) => z.charCodeAt(0));
  const konten = kontrolliere(inhalt, q, a, gewaehlt, wissen.wert("felder"));

  const ids = new Set(saetze.map((s) => s.id).filter(Boolean));
  // Steuer und Zahlung fallen oft in verschiedene Zeiträume. Genannt ist die Buchung in beiden, mit dem Tag der Steuer.
  const fremd = w.abschluss ? [] : q.selbstGeschuldet.filter((s) => ids.has(s.id) || (s.datum !== null && s.datum >= w.von && s.datum <= w.bis));
  const belegfelder = new Set([...ids].map((id) => belegfeld(id, wissen.wert("belegfeldMax"))));
  const uebrig = q.saetze.filter((s) => s.abschluss && !w.abschluss).length;
  const geaendert = [...ids].filter((id) => belegfeld(id, wissen.wert("belegfeldMax")) !== id).length;
  return {
    inhalt,
    stapel: {
      art: "datev", jahr: q.jahr, firma: q.firma, von: w.von, bis: w.bis, bezeichnung, abschluss: w.abschluss, vorlaeufig: gruende, buchungen: saetze.length, summeCent: summe(saetze.map((s) => s.betragCent)),
      konten, fehlt: q.fehlt, selbstGeschuldet: fremd, dateiname: `EXTF_${bezeichnung.replace(/[^A-Za-z0-9]+/g, "_")}.csv`,
      hinweise: [
        `${DATEV_IMPORT}.`,
        `Umsatzsteuer und Vorsteuer aus Rechnungen sind schon gebucht. Sag der Kanzlei, dass sie dort keine Steuerschlüssel ergänzen soll, sonst zählt die Steuer doppelt.${fremd.length > 0 ? " Das gilt nicht für die Buchungen mit selbst geschuldeter Umsatzsteuer: Dort fehlt die Steuer." : ""}`,
        "Überschneiden sich die Zeiträume von zwei Stapeln, sind Buchungen doppelt. Gib jeden Zeitraum nur einmal ab.",
        ...(konten.some((k) => k.automatik) ? [`Konten mit Automatik tragen den Schlüssel ${aufhebung}. Er hebt die Automatik auf, damit DATEV die Steuer nicht noch einmal herausrechnet: ${konten.filter((k) => k.automatik).map((k) => k.ziel).join(", ")}.`] : []),
        "Der Stapel ist nicht festgeschrieben. Die Kanzlei kann ihn nach dem Einlesen prüfen, ändern oder löschen.",
        ...(uebrig > 0 ? [`${uebrig} Abschlussbuchungen zum 31.12. fehlen hier. Sie kommen mit --abschluss in einen eigenen Stapel. Frag zuerst, ob die Kanzlei sie braucht oder den Abschluss selbst bucht.`] : []),
        ...(gekuerzt > 0 ? [`${gekuerzt} ${gekuerzt === 1 ? "Buchungstext ist" : "Buchungstexte sind"} gekürzt, erlaubt sind ${wissen.wert("buchungstextMax")} Zeichen.`] : []),
        ...(geaendert > 0 ? [`Bei ${geaendert} ${geaendert === 1 ? "Buchung" : "Buchungen"} ist die Kennung im Belegfeld angepasst, weil dort nur wenige Zeichen erlaubt sind.${belegfelder.size < ids.size ? " Einige sind dadurch gleich." : ""}`] : []),
        ...q.hinweise,
      ],
      nichtUnterstuetzt: DATEV_NICHT_UNTERSTUETZT.filter((x) => x !== DATEV_IMPORT),
    },
  };
}

/** Liest die fertige Datei wieder ein und vergleicht jedes Konto mit der Saldenliste. Passt etwas nicht, gibt es keine Datei. */
function kontrolliere(inhalt: Uint8Array, q: Stapelquelle, a: DatevAngaben, gewaehlt: (s: Stapelsatz) => boolean, anzahl: number): Stapelkontrolle[] {
  const interner = (text: string): SteuernFehler => new SteuernFehler(`Interner Fehler: ${text} Es gibt keine Datei.`);
  const zeilen = Array.from(inhalt, (z) => String.fromCharCode(z)).join("").split("\r\n").slice(0, -1).map(felder);
  if (zeilen[0]?.length !== 31 || zeilen.slice(1).some((z) => z.length !== anzahl)) throw interner("Die Zahl der Felder stimmt nicht.");
  const summen = new Map<number, { soll: Cent; haben: Cent }>();
  const addiere = (konto: number, seite: "soll" | "haben", cent: Cent): void => {
    const s = summen.get(konto) ?? { soll: 0, haben: 0 };
    s[seite] += cent;
    summen.set(konto, s);
  };
  for (const z of zeilen.slice(2)) {
    const schlecht = FELDREGELN.find(([nr, regel]) => !regel.test(z[nr - 1] ?? ""));
    if (schlecht) throw interner(`Feld ${schlecht[0]} (${SPALTEN[schlecht[0] - 1]}) passt nicht zur Beschreibung.`);
    const cent = Number((z[0] ?? "").replace(",", ""));
    const soll = z[1] === '"S"';
    addiere(Number(z[6]), soll ? "soll" : "haben", cent);
    addiere(Number(z[7]), soll ? "haben" : "soll", cent);
  }
  const rest = q.saetze.filter((s) => !gewaehlt(s));
  const ergebnis = new Map<string, Stapelkontrolle>();
  for (const k of q.konten) {
    // Saldenliste ohne das, was absichtlich nicht im Stapel steht
    const sollCent = k.sollCent - summe(rest.filter((s) => s.soll === k.konto).map((s) => s.betragCent));
    const habenCent = k.habenCent - summe(rest.filter((s) => s.haben === k.konto).map((s) => s.betragCent));
    if (sollCent === 0 && habenCent === 0) continue;
    const z = a.konten.get(k.konto);
    if (!z) throw interner(`Konto ${k.konto} steht in der Saldenliste, aber nicht im Stapel.`);
    const e = ergebnis.get(z.konto) ?? { ziel: z.konto, konten: [], automatik: z.automatik === true, sollCent: 0, habenCent: 0 };
    e.konten.push({ konto: k.konto, name: k.name });
    e.sollCent += sollCent;
    e.habenCent += habenCent;
    ergebnis.set(z.konto, e);
  }
  const liste = [...ergebnis.values()].sort((x, y) => x.ziel.localeCompare(y.ziel));
  for (const e of liste) {
    const s = summen.get(Number(e.ziel));
    if (s?.soll !== e.sollCent || s.haben !== e.habenCent) throw interner(`Konto ${e.ziel} hat im Stapel Soll ${alsText(s?.soll ?? 0)} und Haben ${alsText(s?.haben ?? 0)}, laut Saldenliste ${alsText(e.sollCent)} und ${alsText(e.habenCent)}.`);
  }
  if (summen.size !== liste.length) throw interner("Im Stapel stehen Konten, die nicht in der Saldenliste sind.");
  return liste;
}
