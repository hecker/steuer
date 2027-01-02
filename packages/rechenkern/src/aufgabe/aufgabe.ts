import { entnahmesteuer, imBetrieb } from "../buchungen/abgang.ts";
import { hatVermietung } from "../buchungen/bereich.ts";
import type { AbgangArt, Anlage, Buchhaltung, Buchung } from "../buchungen/format.ts";
import { type Euer, berechneEuer } from "../euer/euer.ts";
import { jahrDerUmsatzsteuer } from "../euer/abfluss.ts";
import { type Tag, istTag, jahrVon, keinWerktag, monatsende, naechsterWerktag, plusMonate, plusTage, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, prozent, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { erklaerungsfrist } from "../umsatzsteuer/jahreserklaerung.ts";
import { vorgaengeAusBuchungen } from "../umsatzsteuer/vorgaenge.ts";
import { berechneVoranmeldung } from "../umsatzsteuer/voranmeldung.ts";
import { abgabefrist, istVerlaengert, zeitraeumeImJahr } from "../umsatzsteuer/zeitraum.ts";
import { schreibeAufgabe } from "./brief.ts";
import { AUFGABE_NICHT_UNTERSTUETZT, type Aufgabedatei } from "./format.ts";

/** Ein Gegenstand, der zum Gewinn aus der Aufgabe gehört */
export interface Aufgabeposten {
  id: string;
  text: string;
  art: AbgangArt;
  datum: Tag;
  /** Verkaufspreis ohne Umsatzsteuer oder gemeiner Wert (§ 16 Abs. 3 Satz 7 und 8 EStG) */
  wertCent: Cent;
  restbuchwertCent: Cent;
  gewinnCent: Cent;
  /** Umsatzsteuer auf den Verkauf oder darauf, dass du es behältst */
  umsatzsteuerCent: Cent;
}

export interface Freibetrag {
  /** offen: Der Geburtstag ist der Tag nach der Aufgabe. */
  moeglich: "ja" | "nein" | "offen";
  /** null, solange es offen ist */
  betragCent: Cent | null;
  grund: string;
}

export interface Aufgabeschritt {
  was: string;
  /** null: kein fester Tag */
  bis: Tag | null;
  text: string;
}

export interface Aufgabeergebnis {
  art: "aufgabe";
  jahr: number;
  firma: string;
  freiberuflich: boolean;
  aufgabe: Tag;
  /** Letzter Tag in der Umsatzsteuer. null: noch nicht bekannt */
  ende: Tag | null;
  /** Gewinn der EÜR und was davon zur Aufgabe gehört */
  euer: { gewinnCent: Cent; ausAufgabeCent: Cent; kostenCent: Cent; laufendCent: Cent };
  /** So gerechnet, als wärst du kurz vorher von der EÜR zur Bilanz gewechselt (R 4.5 Abs. 6 EStR) */
  uebergang: { offeneEinnahmenCent: Cent; offeneAusgabenCent: Cent; offeneUmsatzsteuerCent: Cent; gewinnCent: Cent; buchungen: string[] };
  laufenderGewinnCent: Cent;
  posten: Aufgabeposten[];
  kosten: { id: string; text: string; betragCent: Cent }[];
  aufgabegewinnCent: Cent;
  freibetrag: Freibetrag;
  schritte: Aufgabeschritt[];
  /** Mitteilung an das Finanzamt, mit eckigen Klammern zum Ausfüllen */
  brief: string;
  hinweise: string[];
  quellen: readonly { titel: string; url: string }[];
  nichtUnterstuetzt: readonly string[];
}

/** Quellen der Seite zum Wechsel in eine GmbH. Sie gehören nicht zu dieser Rechnung. */
const NUR_EINBRINGUNG: ReadonlySet<string> = new Set(["umwstg20", "umwstg22", "umwste", "ustg1"]);

const nach = (zahlung: Tag | null, jahr: number): boolean => zahlung === null || jahrVon(zahlung) > jahr;

/** Erster Tag, an dem das Lebensjahr vollendet ist. Es endet mit dem Tag vor dem Geburtstag (§ 108 Abs. 1 AO, § 187 Abs. 2, § 188 Abs. 2 BGB). */
export function geburtstagIm(geburtstag: Tag, alter: number): Tag {
  const t = `${jahrVon(geburtstag) + alter}${geburtstag.slice(4)}`;
  return istTag(t) ? t : tag(jahrVon(t), 3, 1);
}

/** Wie das Jahr aussähe, wenn bei der Aufgabe alle offenen Rechnungen bezahlt wären. `offen` nennt, was dafür geändert ist. */
function allesBezahlt(b: Buchhaltung, aufgabe: Tag): { kopie: Buchhaltung; offen: string[] } {
  const offen: string[] = [];
  const bezahlt = (id: string, zahlung: Tag | null): Tag | null => {
    if (!nach(zahlung, b.jahr)) return zahlung;
    offen.push(id);
    return aufgabe;
  };
  const buchungen = b.buchungen.map((x): Buchung => {
    if (x.art !== "einnahme" && x.art !== "ausgabe" && x.art !== "anlage") return x;
    const y = { ...x, zahlungsdatum: bezahlt(x.id, x.zahlungsdatum), rechnungsdatum: nach(x.rechnungsdatum, b.jahr) ? aufgabe : x.rechnungsdatum };
    return y.art === "anlage" && y.abgang?.art === "verkauf" ? { ...y, abgang: { ...y.abgang, zahlungsdatum: bezahlt(y.id, y.abgang.zahlungsdatum) } } : y;
  });
  // Ohne Sondervorauszahlung ist Kennzahl 83 die volle Steuer. Gezahlt zählt sie wie jede andere Zahlung.
  const firma = { ...b.firma, ende: null, sondervorauszahlung: 0, voranmeldung: b.firma.voranmeldung === "befreit" ? "quartal" as const : b.firma.voranmeldung };
  return { kopie: { ...b, firma, buchungen }, offen: [...new Set(offen)] };
}

/** Umsatzsteuer, die bei der Aufgabe noch zu zahlen ist. Negativ: Erstattung */
function offeneUmsatzsteuer(echt: Buchhaltung, kopie: Buchhaltung, vorjahre: Cent): Cent {
  const { jahr, firma } = echt;
  const tage = ladeWissen("euer", jahr).wert("kurzeZeitTage");
  const steuer = summe(zeitraeumeImJahr(jahr, kopie.firma.voranmeldung === "monat" ? "monat" : "quartal").map((z) => berechneVoranmeldung(kopie, z.schluessel).vorauszahlungCent));
  const zahlungen = summe(echt.buchungen.flatMap((b) => {
    if (b.art !== "umsatzsteuer") return [];
    const betrag = b.richtung === "gezahlt" ? b.betrag : -b.betrag;
    const fuer = Number(b.fuer.slice(0, 4));
    const gezahlt = jahrDerUmsatzsteuer(b, firma, tage).jahr;
    if (fuer === jahr) return gezahlt === jahr ? [betrag] : [];
    return fuer < jahr && gezahlt > jahr ? [-betrag] : [];
  }));
  return steuer - zahlungen + vorjahre;
}

const zahlungen = (x: Buchung): (Tag | null)[] =>
  x.art === "anlage" ? [x.zahlungsdatum, x.abgang?.art === "verkauf" ? x.abgang.zahlungsdatum : null] : x.art === "einnahme" || x.art === "ausgabe" ? [x.zahlungsdatum] : [];

/** Buchungen nach dem letzten Tag in der Umsatzsteuer. Dann wären letzte Voranmeldung und Frist der Jahreserklärung falsch. */
function nachEnde(b: Buchhaltung, ende: Tag): string[] {
  const ids = b.buchungen.flatMap((x) => {
    if (x.art !== "einnahme" && x.art !== "ausgabe" && x.art !== "anlage") return [];
    const tage = [x.rechnungsdatum, x.leistungsdatum, x.zahlungsdatum, ...(x.art === "anlage" && x.abgang ? [x.abgang.datum, x.abgang.art === "verkauf" ? x.abgang.zahlungsdatum : null] : [])];
    return tage.some((t) => t !== null && t > ende) ? [x.id] : [];
  });
  // Auch was die Umsatzsteuer aus einer Buchung erst später ableitet, z. B. nach einer Minderung.
  const spaeter = vorgaengeAusBuchungen(b).filter((v) => v.datum !== null && v.datum > monatsende(ende)).map((v) => v.id);
  return [...new Set([...ids, ...spaeter])];
}

/** Was nicht zusammenpasst oder eine eigene Regel hätte */
function pruefe(a: Aufgabedatei, b: Buchhaltung): string[] {
  const { jahr, firma } = b;
  const fehler: string[] = [];
  const wann = tagAlsText(a.aufgabe);
  if (firma.rechtsform === "ug" || firma.rechtsform === "gmbh") return ["Eine GmbH oder UG wird nicht aufgegeben, sondern aufgelöst. Dafür gibt es den Befehl „liquidation“."];
  if (firma.rechtsform === "gbr") return ["Das Ende einer GbR wird nicht unterstützt: Gewinn und Freibetrag gehören jedem Beteiligten einzeln. Bitte an eine Steuerberatung wenden."];
  if (a.jahr !== jahr) return [`Die Buchungsdatei gilt für ${jahr}, die Aufgabedatei für ${a.jahr}.`];
  if (hatVermietung(b) || b.buchungen.some((x) => x.art === "umsatzsteuer" && x.davonVermietung)) return ["In der Datei steht neben dem Betrieb eine private Vermietung. Sie läuft in der Umsatzsteuer weiter, wenn der Betrieb endet. Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden."];
  if (firma.ende && firma.ende < a.aufgabe) fehler.push(`„ende“ in der Buchungsdatei (${tagAlsText(firma.ende)}) liegt vor der Aufgabe am ${wann}. Es ist der Tag, an dem auch die letzte Rechnung bezahlt ist, nie ein früherer.`);
  if (b.fahrzeuge?.some((f) => f.zuordnung === "betrieb")) fehler.push("Zum Betrieb gehört ein Auto. Die Aufgabe mit Auto wird nicht unterstützt: Gewinn aus dem Auto, private Nutzung und Umsatzsteuer gehören teils zum laufenden Gewinn, teils zur Aufgabe. Bitte an eine Steuerberatung wenden.");
  if (b.arbeitszimmer?.raeume.some((r) => r.bis === null || r.bis > a.aufgabe)) fehler.push(`Das Arbeitszimmer gilt in der Buchungsdatei noch nach der Aufgabe am ${wann}. Trag bei dem Raum als „bis“ den letzten Tag ein, an dem du dort gearbeitet hast.`);
  const danach = firma.ende && firma.ende >= a.aufgabe ? nachEnde(b, firma.ende) : [];
  // Liegt eine Zahlung im nächsten Jahr, gehört „ende“ noch gar nicht in diese Datei.
  const imNaechstenJahr = b.buchungen.some((x) => danach.includes(x.id) && zahlungen(x).some((t) => t !== null && jahrVon(t) > jahr));
  if (firma.ende && danach.length > 0) fehler.push(`„ende“ in der Buchungsdatei ist der ${tagAlsText(firma.ende)}, aber diese Buchungen reichen darüber hinaus: ${danach.map((id) => `„${id}“`).join(", ")}. In der Umsatzsteuer endet die Tätigkeit erst mit der letzten Zahlung, nicht mit der Aufgabe. ${imNaechstenJahr ? `Mindestens eine Zahlung liegt erst nach ${jahr}. Nimm „ende“ deshalb aus der Datei für ${jahr} heraus.` : "Trag diesen Tag ein."} Sonst stimmen die letzten Fristen nicht.`);
  if (firma.gruendung && a.aufgabe < firma.gruendung) fehler.push("„aufgabe“ liegt vor „gruendung“.");

  const anlagen = b.buchungen.filter((x) => x.art === "anlage");
  const noetig = new Set<string>();
  const offen: string[] = [];
  for (const x of anlagen) {
    if (!imBetrieb(x) && x.gemischteNutzung?.umsatzsteuer === "keine") continue;
    if (!x.abgang) fehler.push(`„${x.text}“ (${x.id}) gehört noch zum Betrieb. Trag in der Buchungsdatei bei „abgang“ ein, was daraus wurde: verkauft, behalten („entnahme“), weggeworfen („verschrottung“) oder „verlust“. Behältst du es, gehört es ab dann dir privat.`);
    else if (x.abgang.datum > a.aufgabe) fehler.push(`„${x.text}“ (${x.id}) geht erst am ${tagAlsText(x.abgang.datum)} weg, nach der Aufgabe am ${wann}. Der Tag der Aufgabe ist der Tag, an dem das letzte Wichtige verkauft oder ins Private genommen ist.`);
    else if (jahrVon(x.abgang.datum) === jahr && imBetrieb(x)) noetig.add(x.id);
  }
  const genannt = new Map(a.gegenstaende.map((g) => [g.id, g]));
  for (const id of noetig) if (!genannt.has(id)) fehler.push(`„gegenstaende“: „${id}“ fehlt. Gehört der Abgang zur Aufgabe („aufgabe“) oder noch zum normalen Betrieb („laufend“)?`);
  for (const g of a.gegenstaende) {
    const x = anlagen.find((y) => y.id === g.id);
    if (!x || !noetig.has(g.id)) {
      fehler.push(`„gegenstaende“: „${g.id}“ ist in der Buchungsdatei keine Anlage des Betriebs, die ${jahr} abgegangen ist.`);
      continue;
    }
    const art = x.abgang?.art;
    const mitWert = g.zu === "aufgabe" && art === "entnahme";
    if (mitWert && g.gemeinerWert === null) fehler.push(`„gegenstaende“: Bei „${g.id}“ fehlt „gemeinerWert“. Für wie viel könntest du „${x.text}“ am ${tagAlsText(x.abgang?.datum ?? a.aufgabe)} gebraucht verkaufen, ohne Umsatzsteuer?`);
    if (!mitWert && g.gemeinerWert !== null) fehler.push(`„gegenstaende“: Bei „${g.id}“ gehört „gemeinerWert“ nicht hin. Er zählt nur, wenn du etwas wegen der Aufgabe behältst.`);
    if (g.zu === "aufgabe" && x.abgang?.art === "verlust" && x.abgang.beiPrivaterNutzung) fehler.push(`„${g.id}“ ging bei privater Nutzung verloren. Das gehört nicht zur Aufgabe. Trag „laufend“ ein.`);
    if (g.zu === "aufgabe" && x.abgang?.art === "verkauf" && x.abgang.zahlungsdatum !== null && jahrVon(x.abgang.zahlungsdatum) < jahr) offen.push(g.id);
  }
  if (offen.length > 0) fehler.push(`Schon vor ${jahr} bezahlt, aber erst bei der Aufgabe übergeben: ${offen.map((id) => `„${id}“`).join(", ")}. Der Preis steht dann schon in der EÜR des Vorjahres. Das wird nicht unterstützt.`);

  for (const id of a.kosten) {
    const x = b.buchungen.find((y) => y.id === id);
    if (x?.art !== "ausgabe") fehler.push(`„kosten“: „${id}“ ist in der Buchungsdatei keine Ausgabe.`);
  }
  for (const x of b.buchungen) {
    if (x.art !== "einnahme" && x.art !== "ausgabe" && x.art !== "anlage") continue;
    if (jahrVon(x.leistungsdatum) > jahr) fehler.push(`„${x.id}“ betrifft erst ${jahrVon(x.leistungsdatum)}. Einnahmen und Ausgaben nach dem Jahr der Aufgabe werden nicht unterstützt (§ 24 Nr. 2 EStG).`);
    else if (x.leistungsdatum > a.aufgabe && !a.kosten.includes(x.id)) fehler.push(`„${x.id}“ liegt am ${tagAlsText(x.leistungsdatum)} nach der Aufgabe am ${wann}. Fiel eine Ausgabe nur wegen der Aufgabe an, nenn sie unter „kosten“, auch Miete, die nur wegen der Kündigungsfrist weiterläuft. Lief der Betrieb noch, ist „aufgabe“ zu früh. Alles andere wird nicht unterstützt.`);
    if (x.wiederkehrend && x.wiederkehrend.gehoertZuJahr > jahr) fehler.push(`„${x.id}“ gehört zu ${x.wiederkehrend.gehoertZuJahr}, nach der Aufgabe. Im Voraus gezahlte Beträge werden nicht unterstützt.`);
  }
  return fehler;
}

/** 55 oder dauernd berufsunfähig: Das gilt für den Freibetrag und für den niedrigeren Satz nach § 34 Abs. 3 EStG. */
function persoenlich(a: Aufgabedatei, wissen: Wissen): "ja" | "nein" | "offen" {
  const ab = geburtstagIm(a.freibetrag.geburtstag, wissen.wert("freibetragAlter"));
  if (a.freibetrag.dauerndBerufsunfaehig || ab <= a.aufgabe) return "ja";
  // Das Lebensjahr endet dann genau mit dem Tag der Aufgabe.
  return ab === plusTage(a.aufgabe, 1) ? "offen" : "nein";
}

/** Was vom Freibetrag nach § 16 Abs. 4 EStG bei diesem Gewinn höchstens bleibt */
export const hoechsterFreibetrag = (gewinn: Cent, wissen: Wissen): Cent => Math.min(Math.max(0, gewinn), Math.max(0, wissen.wert("freibetrag") - Math.max(0, gewinn - wissen.wert("freibetragGrenze"))));

function pruefeFreibetrag(a: Aufgabedatei, gewinn: Cent, erster: Tag, wissen: Wissen): Freibetrag {
  const { geburtstag, dauerndBerufsunfaehig, schonGenutzt } = a.freibetrag;
  const alter = wissen.wert("freibetragAlter");
  const voll = hoechsterFreibetrag(gewinn, wissen);
  const nein = (grund: string): Freibetrag => ({ moeglich: "nein", betragCent: 0, grund });
  if (gewinn <= 0) return nein("Es gibt keinen Gewinn aus der Aufgabe.");
  if (schonGenutzt) return nein("Du hast ihn schon einmal genutzt. Es gibt ihn nur einmal im Leben.");
  const ab = geburtstagIm(geburtstag, alter);
  const person = persoenlich(a, wissen);
  if (person === "nein") return nein(`Du bist bei der Aufgabe noch nicht ${alter} und nicht dauernd berufsunfähig. Später im selben Jahr ${alter} zu werden, reicht nicht (BMF vom 20.12.2005, Abschnitt IV).`);
  if (voll === 0) return nein(`Der Gewinn ist zu hoch. Ab ${alsText(wissen.wert("freibetragGrenze") + wissen.wert("freibetrag"))} bleibt vom Freibetrag nichts übrig.`);
  if (person === "offen") return { moeglich: "offen", betragCent: null, grund: `Dein ${alter}. Geburtstag ist der Tag nach der Aufgabe. Ob das reicht, haben wir in keiner amtlichen Quelle gefunden. Frag das Finanzamt.` };
  return { moeglich: "ja", betragCent: voll, grund: dauerndBerufsunfaehig ? "Du bist dauernd berufsunfähig. Das Finanzamt will dafür einen Nachweis, z. B. vom Amtsarzt oder der Rentenversicherung." : ab > erster ? `Du wirst ${alter}, bevor die Auflösung endet. Das reicht (BMF vom 20.12.2005, Abschnitt IV).` : `Du bist ${alter} oder älter.` };
}

function bestimmeSchritte(a: Aufgabedatei, b: Buchhaltung, wissen: Wissen, offen: boolean): Aufgabeschritt[] {
  const { firma, jahr } = b;
  const ende = firma.ende ?? null;
  const klein = firma.umsatzsteuer === "kleinunternehmer";
  const frist = plusMonate(a.aufgabe, wissen.wert("fristMonate"));
  const schritte: Aufgabeschritt[] = [];
  if (firma.rechtsform === "einzelunternehmen") schritte.push({ was: "Gewerbe abmelden", bis: a.aufgabe, text: "Bei der Gemeinde, gleichzeitig mit dem Aufhören (§ 14 Abs. 1 GewO)." });
  schritte.push({ was: "Finanzamt Bescheid geben", bis: naechsterWerktag(frist), text: `Innerhalb eines Monats (§ 138 Abs. 1 und 4 AO)${keinWerktag(frist) ? `, verschoben wegen ${keinWerktag(frist)}` : ""}. Die Vorlage gibt es mit --schreiben. Die Abmeldung des Gewerbes allein reicht nicht sicher.` });
  if (a.hatPersonal) schritte.push({ was: "Lohn", bis: null, text: "Melde die Beschäftigten bei der Krankenkasse ab. Gib die letzte Lohnsteuer-Anmeldung ab und sag dem Finanzamt, dass keine mehr kommt (§ 41a Abs. 1 Satz 4 EStG)." });
  if (ende === null) {
    schritte.push({ was: "Umsatzsteuer beenden", bis: null, text: `In der Umsatzsteuer bist du Unternehmer, bis alles abgewickelt ist, auch die letzte Zahlung (UStAE Abschnitt 2.6 Abs. 6). ${klein || firma.voranmeldung === "befreit" ? "" : "Bis dahin laufen die Voranmeldungen weiter. "}Trag diesen Tag dann als „ende“ in die Buchungsdatei ein. Danach nennt dir dieser Befehl die letzten Fristen.` });
  } else {
    if (!klein && firma.voranmeldung !== "befreit" && jahrVon(ende) === jahr) {
      const z = zeitraeumeImJahr(jahr, firma.voranmeldung).find((x) => x.von <= ende && x.bis >= ende);
      if (z) schritte.push({ was: `Letzte Voranmeldung: ${z.bezeichnung}`, bis: abgabefrist(z.bis, istVerlaengert(firma, z.bis), ladeWissen("umsatzsteuer", jahr)).faellig, text: "Danach gibst du keine mehr ab, außer das Finanzamt fordert dazu auf." });
    }
    if (klein) schritte.push({ was: "Umsatzsteuererklärung", bis: null, text: "Als Kleinunternehmer nur, wenn das Finanzamt sie verlangt oder du Steuer nach § 13b UStG schuldest." });
    else schritte.push({ was: `Umsatzsteuererklärung ${jahr}`, bis: erklaerungsfrist(jahr, ende, ladeWissen("umsatzsteuerjahr", jahr)).faellig, text: ende < tag(jahr, 12, 31) ? "Endet die Tätigkeit im Jahr, bleibt dafür nur ein Monat (§ 18 Abs. 3 UStG). Der Befehl heißt „ust-jahr“." : "Der Befehl heißt „ust-jahr“." });
  }
  if (b.buchungen.some((x) => (x.art === "einnahme" && (x.steuerfall === "eu-leistung" || x.steuerfall === "eu-lieferung")) || (x.art === "anlage" && x.abgang?.art === "verkauf" && (x.abgang.steuerfall === "eu-leistung" || x.abgang.steuerfall === "eu-lieferung")))) {
    schritte.push({ was: "Zusammenfassende Meldung", bis: null, text: "Für die letzten Verkäufe an Firmen in der EU. Der Befehl „zm“ nennt die Frist." });
  }
  if (offen) schritte.push({ was: "Späte Zahlungen im Blick behalten", bis: null, text: firma.umsatzsteuer === "ist" ? "Zahlt ein Kunde erst später, gehört die Umsatzsteuer in die Voranmeldung für den Monat oder das Quartal der Zahlung. In der EÜR zählt das Geld nicht noch einmal, es steckt schon im Übergang." : "Was später gezahlt wird, zählt nicht noch einmal. Es steckt schon im Übergang." });
  schritte.push({ was: "Unterlagen aufheben", bis: null, text: `Auch nach dem Ende: Aufzeichnungen und Abschlüsse ${wissen.wert("aufbewahrungBuecher")} Jahre, Rechnungen und Belege ${wissen.wert("aufbewahrungBelege")} Jahre, Geschäftsbriefe ${wissen.wert("aufbewahrungBriefe")} Jahre, gezählt ab dem Ende des Jahres (§ 147 Abs. 3 und 4 AO).` });
  return schritte;
}

/** Letztes Jahr eines Einzelunternehmens oder einer freiberuflichen Tätigkeit: laufender Gewinn, Übergang und Gewinn aus der Aufgabe. */
export function berechneAufgabe(a: Aufgabedatei, b: Buchhaltung): Aufgabeergebnis {
  const fehler = pruefe(a, b);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const { jahr, firma } = b;
  const wissen = ladeWissen("aufgabe", jahr);
  const { kopie, offen } = allesBezahlt(b, a.aufgabe);
  if (offen.length > 0 && firma.ende) throw new SteuernFehler(`In der Buchungsdatei steht „ende“: ${tagAlsText(firma.ende)}, aber diese Rechnungen sind in ${jahr} nicht bezahlt: ${offen.map((id) => `„${id}“`).join(", ")}. In der Umsatzsteuer endet die Tätigkeit erst mit der letzten Zahlung. Nimm „ende“ heraus, bis alles bezahlt ist.`);

  const echt = berechneEuer(b);
  const voll = berechneEuer(kopie);
  const zurAufgabe = new Map(a.gegenstaende.filter((g) => g.zu === "aufgabe").map((g) => [g.id, g]));
  const kostenIds = new Set(a.kosten);
  const einnahmen = (e: Euer): Cent => e.summeEinnahmen.betragCent - summe(e.abgaenge.filter((x) => zurAufgabe.has(x.id)).map((x) => x.einnahmeCent));
  const restbuchwerte = (e: Euer): Cent => summe(e.abgaenge.filter((x) => zurAufgabe.has(x.id)).map((x) => x.restbuchwertCent));
  const kostenVon = (e: Euer, id: string): Cent => summe(e.ausgaben.filter((p) => p.schluessel !== "vorsteuer").flatMap((p) => p.anteile).filter((x) => x.id === id).map((x) => x.betragCent));
  const kostenIn = (e: Euer): Cent => summe([...kostenIds].map((id) => kostenVon(e, id)));
  const ausgaben = (e: Euer): Cent => e.summeAusgaben.betragCent - restbuchwerte(e) - kostenIn(e);

  const offeneEinnahmenCent = einnahmen(voll) - einnahmen(echt);
  const offeneAusgabenCent = ausgaben(voll) - ausgaben(echt);
  const offeneUmsatzsteuerCent = offeneUmsatzsteuer(b, kopie, a.umsatzsteuerVorjahreOffen);
  const uebergangCent = offeneEinnahmenCent - offeneAusgabenCent - offeneUmsatzsteuerCent;
  const laufendCent = einnahmen(echt) - ausgaben(echt);

  const posten = voll.abgaenge.filter((x) => zurAufgabe.has(x.id)).map((x): Aufgabeposten => {
    const wertCent = x.art === "entnahme" ? (zurAufgabe.get(x.id)?.gemeinerWert ?? 0) : x.einnahmeCent;
    return { id: x.id, text: x.text, art: x.art, datum: x.datum, wertCent, restbuchwertCent: x.restbuchwertCent, gewinnCent: wertCent - x.restbuchwertCent, umsatzsteuerCent: x.umsatzsteuerCent };
  });
  const kosten = b.buchungen.filter((x) => kostenIds.has(x.id)).map((x) => ({ id: x.id, text: x.text, betragCent: kostenVon(voll, x.id) }));
  const ohneWirkung = kosten.filter((k) => k.betragCent === 0);
  if (ohneWirkung.length > 0) throw new SteuernFehler(`„kosten“: ${ohneWirkung.map((k) => `„${k.id}“`).join(", ")} zählt in ${jahr} nicht als Ausgabe. Wurde es schon vorher bezahlt oder ist es nicht abziehbar, nimm es aus der Liste.`);
  const aufgabegewinnCent = summe(posten.map((p) => p.gewinnCent)) - summe(kosten.map((k) => k.betragCent));
  const tage = posten.map((p) => p.datum).sort();
  const erster = tage[0] ?? a.aufgabe;
  const letzter = tage.at(-1);

  const hinweise: string[] = [];
  const freiberuflich = firma.rechtsform === "freiberufler";
  hinweise.push(freiberuflich
    ? "Die EÜR in „euer“ enthält auch, was hier zur Aufgabe gehört, und rechnet den Übergang nicht mit. Trag nicht beides ungeprüft ein. Frag beim Finanzamt, in welche Zeilen Übergang und Aufgabegewinn gehören."
    : "Die EÜR in „euer“ enthält auch, was hier zur Aufgabe gehört, und rechnet den Übergang nicht mit. Trag nicht beides ungeprüft ein. Frag beim Finanzamt, in welche Zeilen Übergang und Aufgabegewinn gehören. Für die Gewerbesteuer zählt der laufende Gewinn mit dem Übergang, der Gewinn aus der Aufgabe nicht (R 7.1 Abs. 3 GewStR).");
  if (letzter && letzter !== a.aufgabe) hinweise.push(`Der letzte Gegenstand ging am ${tagAlsText(letzter)}, als Tag der Aufgabe steht ${tagAlsText(a.aufgabe)}. Beendet ist sie mit dem letzten wichtigen Gegenstand (H 16 (2) EStH). Bitte prüfen, der Tag zählt für Fristen und Freibetrag.`);
  const spaetLaufend = a.gegenstaende.filter((g) => g.zu === "laufend" && tage.length > 0 && (b.buchungen.find((x): x is Anlage => x.id === g.id && x.art === "anlage")?.abgang?.datum ?? "") >= erster);
  if (spaetLaufend.length > 0) hinweise.push(`Als „laufend“ eingetragen, obwohl die Auflösung schon begonnen hatte: ${spaetLaufend.map((g) => `„${g.id}“`).join(", ")}. Ging es nur wegen des Aufhörens weg, gehört es zu „aufgabe“.`);
  const entnahmen = posten.flatMap((p) => {
    const x = b.buchungen.find((y): y is Anlage => y.id === p.id && y.art === "anlage");
    const steuer = x ? entnahmesteuer(firma, x) : null;
    return p.art === "entnahme" && steuer && steuer.steuer > 0 ? [{ steuer: steuer.steuer, strittig: prozent(p.wertCent, steuer.satz) }] : [];
  });
  const strittig = summe(entnahmen.map((x) => x.strittig));
  if (entnahmen.length > 0) hinweise.push(`Auf behaltene Dinge fallen ${alsText(summe(entnahmen.map((x) => x.steuer)))} Umsatzsteuer an, berechnet vom heutigen Einkaufspreis (§ 3 Abs. 1b, § 10 Abs. 4 UStG). Sie gehört in die Voranmeldung für den Tag der Entnahme und mindert den Gewinn nicht (§ 12 Nr. 3 EStG).${strittig > 0 ? ` Offen ist, ob beim gemeinen Wert der Preis mit oder ohne Umsatzsteuer zählt. Gerechnet ist ohne. Zählt sie mit, ist der Gewinn aus der Aufgabe bis zu ${alsText(strittig)} höher. Frag das Finanzamt.` : ""}`);
  const spaeteKosten = b.buchungen.filter((x) => kostenIds.has(x.id) && x.art === "ausgabe" && x.leistungsdatum > a.aufgabe).map((x) => `„${x.id}“`);
  if (spaeteKosten.length > 0) hinweise.push(`Kosten nach dem Tag der Aufgabe: ${spaeteKosten.join(", ")}. Sie mindern hier den Gewinn aus der Aufgabe. Bei Kosten, die nur weiterlaufen, z. B. Miete bis zum Ende der Kündigungsfrist, haben wir nicht amtlich belegt, ob sie dorthin gehören oder nachträgliche Ausgaben sind (§ 24 Nr. 2 EStG). Abziehbar sind sie in beiden Fällen, aber Freibetrag und Steuersatz können anders ausfallen. Frag das Finanzamt.`);
  const freibetrag = pruefeFreibetrag(a, aufgabegewinnCent, erster, wissen);
  const person = persoenlich(a, wissen);
  if (aufgabegewinnCent > 0 && person !== "nein") {
    hinweise.push([
      ...(freibetrag.moeglich === "ja" ? ["Der Freibetrag kommt nur auf Antrag und nur einmal im Leben. Ob du ihn jetzt nutzt, entscheidest du."] : []),
      `Den niedrigeren Steuersatz für den Gewinn aus der Aufgabe gibt es nur auf Antrag und nur einmal im Leben (§ 34 Abs. 3 EStG).${person === "offen" ? " Ob du alt genug bist, ist hier genauso offen wie beim Freibetrag." : ""}`,
      "Ohne ihn kann die Fünftelregelung gelten (§ 34 Abs. 1 EStG). Beides rechnet das Programm nicht.",
    ].join(" "));
  } else if (aufgabegewinnCent > 0) hinweise.push("Für den Gewinn aus der Aufgabe kann die Fünftelregelung gelten (§ 34 Abs. 1 EStG). Das Programm rechnet sie nicht.");
  if (offen.length > 0) hinweise.push("Zahlt ein Kunde am Ende weniger oder gar nicht, ändert das den Gewinn im Jahr der Aufgabe nachträglich. Sag es dem Finanzamt dann.");
  if (firma.umsatzsteuer === "kleinunternehmer" && posten.some((p) => p.art === "entnahme")) hinweise.push("Als Kleinunternehmer zahlst du auf behaltene Dinge keine Umsatzsteuer.");

  return {
    art: "aufgabe", jahr, firma: firma.name, freiberuflich, aufgabe: a.aufgabe, ende: firma.ende ?? null,
    euer: { gewinnCent: echt.gewinnCent, ausAufgabeCent: echt.gewinnCent - laufendCent + kostenIn(echt), kostenCent: kostenIn(echt), laufendCent },
    uebergang: { offeneEinnahmenCent, offeneAusgabenCent, offeneUmsatzsteuerCent, gewinnCent: uebergangCent, buchungen: offen },
    laufenderGewinnCent: laufendCent + uebergangCent,
    posten, kosten, aufgabegewinnCent,
    freibetrag,
    brief: schreibeAufgabe({ freiberuflich, firma: firma.name, aufgabe: a.aufgabe, ende: firma.ende ?? null }),
    schritte: bestimmeSchritte(a, b, wissen, offen.length > 0),
    hinweise: [...new Set([...hinweise, ...echt.hinweise.filter((h) => !h.startsWith("Die Tätigkeit endet am") && !h.startsWith("Noch nicht bezahlt"))])],
    quellen: Object.entries(wissen.datei.quellen).filter(([id]) => !NUR_EINBRINGUNG.has(id)).map(([, q]) => q).map(({ titel, url }) => ({ titel, url })),
    nichtUnterstuetzt: AUFGABE_NICHT_UNTERSTUETZT,
  };
}
