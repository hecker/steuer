/**
 * Liest MT940, den Kontoauszug im Format von SWIFT.
 * Grundlage: Deutsche Kreditwirtschaft, Anlage 3 zum DFÜ-Abkommen, Version 3.5 vom 21.11.2021, Teil 5, Kapitel 5.1,
 * https://www.postbank.de/dam/postbank/pdf/firmenkunden/Postbank-DFUe-Spezifikationen-Anlage-3-20211121.pdf, geprüft am 02.01.2027.
 * Seit November 2025 ist CAMT.053 der einzige Standard. Manche Banken bieten MT940 noch an.
 */
import { type Kontoauszug, SteuernFehler, type Umsatzangabe, tagAlsText } from "@steuern/rechenkern";
import { istKalendertag } from "./tag.ts";
import { HOECHSTENS_ZWECK, saeubere, zuLang } from "./text.ts";

type Melde = (text: string) => SteuernFehler;
interface Feld { name: string; text: string; zeile: number }

const BEKANNT = new Set(["20", "21", "25", "25P", "28", "28C", "60F", "60M", "61", "86", "62F", "62M", "64", "65"]);
/** Diese Felder gibt es nur in MT942, den Umsätzen des laufenden Tages. */
const NUR_MT942 = new Set(["34F", "13", "13D", "90C", "90D"]);

function dekodiere(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Zerlegt die Datei in Nachrichten. Jede beginnt mit :20: und endet mit „-“ oder der nächsten. */
function nachrichten(text: string, melde: Melde): Feld[][] {
  const alle: Feld[][] = [];
  let felder: Feld[] | null = null;
  text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n").forEach((roh, i) => {
    const zeile = i + 1;
    // Manche Banken packen jede Nachricht in die Hülle von SWIFT: {1:…}{2:…}{4: vor der ersten Zeile, -} am Ende.
    const inhalt = felder === null ? roh.replace(/^\s*(?:\{[1-35]:[^\n]*\})*\{4:/, "") : roh;
    const m = /^:([0-9A-Z]{2,3}):(.*)$/.exec(inhalt);
    if (m?.[1] === "20") alle.push(felder = [{ name: "20", text: m[2] ?? "", zeile }]);
    else if (felder === null) {
      if (inhalt.trim() !== "" && !/^\s*\{[1-5]:.*\}$/.test(inhalt)) throw melde(`Zeile ${zeile} gehört zu keinem Auszug. Die Datei ist unvollständig oder kein MT940.`);
    } else if (/^-(\}.*)?\s*$/.test(inhalt)) felder = null;
    else if (m) felder.push({ name: m[1] ?? "", text: m[2] ?? "", zeile });
    else (felder.at(-1) as Feld).text += `\n${inhalt}`;
  });
  return alle;
}

/** JJMMTT: über 79 heißt 19JJ, sonst 20JJ (Kapitel 5.1, Nr. 10). */
function tag(text: string, melde: Melde): string {
  const t = `${Number(text.slice(0, 2)) > 79 ? "19" : "20"}${text.slice(0, 2)}-${text.slice(2, 4)}-${text.slice(4, 6)}`;
  if (!istKalendertag(t)) throw melde("Ein Datum ist nicht lesbar.");
  return t;
}

/** Der Buchungstag steht ohne Jahr da. Es gilt das Jahr, mit dem er am nächsten an der Wertstellung liegt. */
function buchungstag(mmtt: string, wertstellung: string, melde: Melde): string {
  const abstand = (t: string): number => Math.abs(Date.parse(t) - Date.parse(wertstellung));
  const [naechster] = [-1, 0, 1].map((n) => `${Number(wertstellung.slice(0, 4)) + n}-${mmtt.slice(0, 2)}-${mmtt.slice(2)}`).filter(istKalendertag).sort((a, b) => abstand(a) - abstand(b));
  if (naechster === undefined) throw melde("Ein Buchungstag ist nicht lesbar.");
  return naechster;
}

const alsCent = (euro = "", cent = ""): number => Number(euro) * 100 + Number(cent.padEnd(2, "0"));

interface Stand { zwischen: boolean; cent: number; tag: string | null }

function stand(f: Feld, melde: Melde): Stand {
  const m = /^([CD])(\d{6})([A-Z]{3})(\d{1,12}),(\d{0,2})\s*$/.exec(f.text);
  if (!m) throw melde(`Zeile ${f.zeile}: Der Kontostand ist nicht lesbar.`);
  if (m[3] !== "EUR") throw melde(`Das Konto wird in „${m[3]}“ geführt. Fremdwährung wird nicht unterstützt.`);
  const cent = alsCent(m[4], m[5]);
  return { zwischen: f.name.endsWith("M"), cent: m[1] === "D" && cent !== 0 ? -cent : cent, tag: m[2] === "000000" ? null : tag(m[2] ?? "", (text) => melde(`Zeile ${f.zeile}: ${text}`)) };
}

/** Volle Zeilen hat die Bank mitten im Wort getrennt, kürzere sind am Wortende zu Ende. */
const fuege = (teile: readonly string[], voll: number): string => teile.reduce((text, teil, i) => text + (i === 0 || (teile[i - 1] ?? "").length >= voll ? "" : " ") + teil, "");

interface Angaben { name: string; konto: string; zweck: string; entgelt: boolean; rueckgabe: boolean }

const BEZEICHNER = /^(EREF|KREF|MREF|CRED|DEBT|COAM|OAMT|SVWZ|ABWA|ABWE)\+/;

/** Feld :86:, gegliedert mit „?20“ und so weiter (Kapitel 5.1.4) oder als freier Text */
function mehrzweck(roh: string): Angaben {
  const zeilen = roh.split("\n");
  const ganz = zeilen.join("");
  if (!/^\d{3}\?\d{2}/.test(ganz)) return { name: "", konto: "", zweck: fuege(zeilen, 65), entgelt: /\/CHGS\//.test(ganz), rueckgabe: false };
  const teile = new Map<string, string>();
  let letzter = "";
  for (const stueck of ganz.slice(3).split(/(?=\?(?:00|10|2\d|3[0-4]|6[0-3]))/)) {
    const schluessel = stueck.slice(1, 3);
    // Die Schlüssel steigen an. Ein „?20“ im Text des Zahlers ist sonst keiner.
    if (schluessel > letzter || letzter === "") teile.set(letzter = schluessel, stueck.slice(3));
    else teile.set(letzter, (teile.get(letzter) ?? "") + stueck);
  }
  const mit = (muster: RegExp): string[] => [...teile].flatMap(([k, t]) => (muster.test(k) ? [t] : []));
  const abschnitte = new Map<string, string[]>();
  let bezeichner = "";
  for (const t of mit(/^[26]/)) {
    const m = BEZEICHNER.exec(t);
    if (m) bezeichner = m[1] ?? "";
    abschnitte.set(bezeichner, [...(abschnitte.get(bezeichner) ?? []), t]);
  }
  const text = (b: string): string => fuege(abschnitte.get(b) ?? [], 27).replace(b === "" ? "" : `${b}+`, "").trim();
  const zweck = ["", "SVWZ", "EREF", "KREF"].map(text).filter((t) => t !== "" && t !== "NOTPROVIDED");
  return {
    name: fuege(mit(/^3[23]$/), 27), konto: mit(/^31$/).join("").replace(/\s/g, "").toUpperCase(),
    zweck: (zweck.length > 0 ? zweck : mit(/^00$/)).join(" "),
    entgelt: abschnitte.has("COAM") || /\/CHGS\//.test(ganz),
    rueckgabe: /^(REJECT|RETURN|REFUND|RUECKLASTSCHRIFT)/.test(text("SVWZ")),
  };
}

interface Zaehler { ohneBuchungstag: number; entgelte: number; zuLang: number }

function umsatz(f: Feld, mehr: string, melde: Melde, z: Zaehler): Umsatzangabe {
  const [erste = "", ...weitere] = f.text.split("\n");
  const m = /^(\d{6})(\d{4})?(RC|RD|C|D)([A-Z])?(\d{1,12}),(\d{0,2})[A-Z]([A-Z0-9]{3})(.*)$/.exec(erste);
  if (!m) throw melde("Der Umsatz ist nicht lesbar.");
  // Der Buchstabe nach Soll oder Haben ist der dritte der Währung, bei EUR also R.
  if (m[4] !== undefined && m[4] !== "R") throw melde("Der Betrag steht in einer anderen Währung als das Konto. Das wird nicht unterstützt.");
  const wertstellung = tag(m[1] ?? "", melde);
  const cent = alsCent(m[5], m[6]);
  // RC nimmt eine Gutschrift zurück, RD eine Belastung.
  const ausgang = m[3] === "D" || m[3] === "RC";
  if (m[2] === undefined) z.ohneBuchungstag++;
  const a = mehrzweck(mehr);
  if (a.entgelt || weitere.some((w) => w.includes("/CHGS/"))) z.entgelte++;
  const referenz = ((m[8] ?? "").split("//")[0] ?? "").trim();
  const text = [a.zweck, ...(referenz === "" || referenz === "NONREF" || a.zweck.includes(referenz) ? [] : [referenz])].join(" ");
  if (text.length > HOECHSTENS_ZWECK) z.zuLang++;
  return {
    buchungstag: m[2] === undefined ? wertstellung : buchungstag(m[2], wertstellung, melde),
    wertstellung, betragCent: ausgang && cent !== 0 ? -cent : cent,
    name: saeubere(a.name, 300), zweck: saeubere(text), gegenkonto: a.konto === "" ? null : saeubere(a.konto, 40),
    storno: m[3] === "RC" || m[3] === "RD",
    rueckgabe: m[7] === "RTI" || a.rueckgabe,
  };
}

function auszug(felder: readonly Feld[], quelle: string): Kontoauszug {
  const melde: Melde = (text) => new SteuernFehler(`${quelle}: ${text}`);
  if (felder.some((f) => NUR_MT942.has(f.name))) throw melde("Das ist MT942. Darin stehen nur Umsätze des laufenden Tages, keine vollständigen Auszüge. Bitte CAMT.053 oder MT940 herunterladen.");
  const mit = (...namen: string[]): Feld[] => felder.filter((f) => namen.includes(f.name));
  const eines = (was: string, ...namen: string[]): Feld => {
    const [erstes, zweites] = mit(...namen);
    if (!erstes) throw melde(`${was} fehlt.`);
    if (zweites) throw melde(`Zeile ${zweites.zeile}: ${was} steht zweimal in einem Auszug.`);
    return erstes;
  };
  const konto = (eines("Das Konto", "25", "25P").text.split("\n")[0] ?? "").replace(/\s/g, "").toUpperCase();
  if (konto === "") throw melde("Das Konto fehlt.");
  const [anfangsfeld, endfeld] = [eines("Der Anfangsstand", "60F", "60M"), eines("Der Endstand", "62F", "62M")];
  const [anfang, ende] = [stand(anfangsfeld, melde), stand(endfeld, melde)];
  const endtag = ende.tag;
  if (endtag === null) throw melde("Beim Endstand fehlt der Tag.");

  const z: Zaehler = { ohneBuchungstag: 0, entgelte: 0, zuLang: 0 };
  const umsaetze = mit("61").map((f): Umsatzangabe => {
    if (f.zeile < anfangsfeld.zeile || f.zeile > endfeld.zeile) throw melde(`Zeile ${f.zeile}: Ein Umsatz steht außerhalb von Anfangs- und Endstand.`);
    // Das Mehrzweckfeld gehört zum Umsatz direkt davor. Nach dem Endstand beschreibt es den ganzen Auszug.
    const naechstes = felder[felder.indexOf(f) + 1];
    return umsatz(f, naechstes?.name === "86" ? naechstes.text : "", (text) => melde(`Zeile ${f.zeile}: ${text}`), z);
  });

  const [nummer = "", blatt = "0"] = (mit("28C", "28")[0]?.text ?? "").trim().split("/");
  const tage = umsaetze.map((u) => u.buchungstag);
  const erster = tage.reduce((a, b) => (b < a ? b : a), endtag);
  const beginn = anfang.tag ?? erster;
  const unbekannt = [...new Set(felder.filter((f) => !BEKANNT.has(f.name)).map((f) => `:${f.name}:`))];
  const umsaetzeText = (n: number): string => `${n} ${n === 1 ? "Umsatz" : "Umsätzen"}`;
  const gezaehlt = /^\d{1,5}$/.test(nummer) && /^\d{1,5}$/.test(blatt) && Number(nummer) > 0;
  return {
    quelle, konto,
    // Nummer 0 heißt, die Bank zählt ihre Auszüge nicht.
    nummer: gezaehlt ? Number(nummer) * 100_000 + Number(blatt) : null, ...(gezaehlt ? { auszugsnummer: Number(nummer) } : {}),
    von: beginn < endtag ? beginn : endtag,
    bis: tage.reduce((a, b) => (b > a ? b : a), endtag),
    zeitraumBekannt: anfang.tag !== null,
    anfangCent: anfang.cent, endeCent: ende.cent, zwischenstand: ende.zwischen, umsaetze,
    hinweise: [
      ...(/^[A-Z]{2}\d{2}/.test(konto) ? [] : [`${quelle}: Das Konto steht dort als „${saeubere(konto, 40)}“ statt als IBAN. Nimm für dasselbe Konto keine zweite Datei mit IBAN dazu, das Programm hielte sie für ein anderes Konto und zählte Umsätze doppelt.`]),
      ...(z.ohneBuchungstag > 0 ? [`${quelle}: Bei ${umsaetzeText(z.ohneBuchungstag)} fehlt der Buchungstag. Verglichen wird mit der Wertstellung.`] : []),
      ...(z.entgelte > 0 ? [`${quelle}: Bei ${umsaetzeText(z.entgelte)} nennt die Bank ein Entgelt. Weicht der Betrag von der Buchung ab, kann es daran liegen.`] : []),
      ...(unbekannt.length > 0 ? [`${quelle}: Felder der Bank, die nicht zum Format gehören, sind nicht gelesen: ${unbekannt.slice(0, 10).join(", ")}.`] : []),
      ...zuLang(quelle, z.zuLang),
    ],
  };
}

export function leseMt940(bytes: Uint8Array, quelle: string): Kontoauszug[] {
  const auszuege = nachrichten(dekodiere(bytes), (text) => new SteuernFehler(`${quelle}: ${text}`)).map((n) => auszug(n, quelle));
  if (auszuege.length === 0) throw new SteuernFehler(`${quelle}: In der Datei steht kein Kontoauszug.`);
  // Der Anfangsstand trägt meist den Tag des vorigen Auszugs. Das zählt nur beim ersten, danach schließen die Stände an.
  const erster = auszuege.reduce((a, b) => (b.von < a.von ? b : a));
  if (erster.zeitraumBekannt && erster.von < erster.bis && !erster.umsaetze.some((u) => u.buchungstag === erster.von)) {
    return auszuege.map((a) => (a === erster ? { ...a, hinweise: [...a.hinweise, `${quelle}: Der Anfangsstand trägt den ${tagAlsText(a.von)}, das ist oft der Tag des vorigen Auszugs. Fehlt eine Buchung von diesem Tag auf dem Konto, prüfe den vorigen Auszug.`] } : a));
  }
  return auszuege;
}
