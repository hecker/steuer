import { EINNAHME_FAELLE } from "../buchungen/format.ts";
import { type Tag, jahrVon, spaeterer, tag, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { type Cent, alsText, anteil } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import type { HoldingLeser } from "../holding/lesen.ts";
import {
  FERIENWOHNUNG_AUSSCHLUESSE, FEWO_UMSATZSTEUER, FEWO_ZUORDNUNGEN, type Ferienwohnung, GEWERBE_MERKMALE, GEWINNABSICHT, type GewerbeMerkmal, MERKMAL_ANTWORTEN, type Moebel, SELBSTNUTZUNG_ARTEN,
} from "./ferienwohnung-format.ts";
import type { Zuordnung } from "./format.ts";
import type { Zimmer } from "./zimmer-format.ts";

const BERATUNG = "Bitte an eine Steuerberatung wenden.";

/** Beim Zimmer: Zeit der Vermietung in diesem Jahr */
type Zeitraum = Pick<Zimmer, "von" | "bis">;

/** Mehr als der Regelsatz kann in einem Betrag nicht stecken. */
export function leseEnthalten(l: HoldingLeser, feld: string, einzeln: Cent): Cent {
  const vorher = l.fehler.length;
  const cent = l.positiv(feld);
  const satz = EINNAHME_FAELLE["regel-19"];
  const hoechstens = anteil(einzeln, satz, 100 + satz);
  if (l.fehler.length === vorher && cent > hoechstens + 1) l.melde(`„${feld}“ ist zu hoch: In ${alsText(einzeln)} stecken bei ${satz} % höchstens ${alsText(hoechstens)} Umsatzsteuer.`);
  return cent;
}

/** „gaeste“, „wohnung“ oder „haus“. Ohne eigene Nutzung und ohne selbst bewohnten Teil gehört alles zur Vermietung. */
export function leseFewoZuordnung(l: HoldingLeser, f: Pick<Ferienwohnung, "zeitanteil">, ganz: boolean): Zuordnung {
  const ganzJahr = f.zeitanteil.zaehler === f.zeitanteil.nenner;
  if (ganz && ganzJahr && !l.hat("zuordnung")) return "vermietet";
  const z: Zuordnung = FEWO_ZUORDNUNGEN[l.auswahl("zuordnung", Object.keys(FEWO_ZUORDNUNGEN) as (keyof typeof FEWO_ZUORDNUNGEN)[])];
  if (z === "gemeinsam") return ganz ? (ganzJahr ? "vermietet" : "wohnung") : z;
  return ganzJahr ? "vermietet" : z;
}

/** Beim Vermieten möblierter Zimmer sind Reinigung und Frühstück nur Nebenleistungen (H 15.7 (2) EStH, „Vermietung möblierter Zimmer“). */
const NEBENLEISTUNGEN: readonly GewerbeMerkmal[] = ["verpflegung", "service"];

/** Nennt die Nebenleistungen, die beim Zimmer erlaubt sind. */
function pruefeGewerbe(l: HoldingLeser, zimmer: boolean): GewerbeMerkmal[] {
  const vorher = l.fehler.length;
  const alle = (Object.keys(GEWERBE_MERKMALE) as GewerbeMerkmal[]).map((m) => [m, l.auswahl(m, MERKMAL_ANTWORTEN)] as const);
  l.unbekannteFelder();
  if (l.fehler.length > vorher) return [];
  const neben = zimmer ? NEBENLEISTUNGEN : [];
  const antworten = alle.filter(([m]) => !neben.includes(m));
  const [ja, unklar] = (["ja", "unklar"] as const).map((a) => antworten.filter(([, x]) => x === a).map(([m]) => `„${m}“: ${GEWERBE_MERKMALE[m]}`));
  const weiter = `Das Programm rechnet hier nur eine Vermietung. Auch der Befehl „euer“ hilft nicht, wenn dir die Wohnung gehört: Gebäude im Betriebsvermögen gehen dort nicht. ${BERATUNG}`;
  if (ja && ja.length > 0) l.melde(`Das spricht für ein Gewerbe statt einer Vermietung (§ 15 EStG, H 15.7 (2) EStH). ${ja.join(" ")} Dann gelten andere Regeln, z. B. Gewerbesteuer und Steuer auf den Gewinn beim Verkauf. ${weiter}`);
  else if (unklar && unklar.length > 0) l.melde(`Ob das eine Vermietung oder ein Gewerbe ist, ist unklar. Das Programm rät nicht. ${unklar.join(" ")} Entscheidend ist das Gesamtbild (H 15.7 (2) EStH). ${weiter}`);
  return alle.filter(([m, x]) => neben.includes(m) && x !== "nein").map(([m]) => m);
}

function leseAuslastung(l: HoldingLeser, jahr: number, vermietet: number, wissen: Wissen): Ferienwohnung["auslastung"] {
  const vorher = l.fehler.length;
  const hoechstens = wissen.wert("auslastungJahreHoechstens");
  const liste = l.liste("auslastung", (a) => {
    const e = { jahr: a.ganzeZahl("jahr", jahr - hoechstens + 1, jahr), vermietet: a.ganzeZahl("vermietet", 0, 366), ortsueblich: a.ganzeZahl("ortsueblich", 1, 366) };
    return e;
  }).sort((a, b) => a.jahr - b.jahr);
  if (l.fehler.length > vorher || liste.length === 0) return liste;
  if (liste.some((e, i) => e.jahr !== jahr - liste.length + 1 + i)) l.melde(`„auslastung“ braucht jedes Jahr genau einmal, ohne Lücke bis ${jahr}.`);
  else if (liste.at(-1)?.vermietet !== vermietet) l.melde(`„auslastung“ nennt für ${jahr} andere vermietete Tage als „nutzung“.`);
  return liste;
}

export function leseNutzung(l: HoldingLeser, jahr: number, uebergang: Tag, zeit: Zeitraum | null, wissen: Wissen): Pick<Ferienwohnung, "selbstnutzung" | "tage" | "vorbehalten" | "zeitanteil"> {
  const vorher = l.fehler.length;
  const selbstnutzung = l.auswahl("selbstnutzung", SELBSTNUTZUNG_ARTEN);
  const [vermietet, selbst, leer] = [l.ganzeZahl("vermietet", 0, 366), l.ganzeZahl("selbst", 0, 366), l.ganzeZahl("leer", 0, 366)];
  const beginn = zeit?.von ?? spaeterer(uebergang, tag(jahr, 1, 1));
  const gesamt = tageZwischen(beginn, zeit?.bis ?? tag(jahr, 12, 31)) + 1;
  const vorbehalten = selbstnutzung === "beschraenkt" ? l.ganzeZahl("vorbehalten", 1, 366) : null;
  l.unbekannteFelder();
  const ergebnis = { selbstnutzung, tage: { vermietet, selbst, leer, gesamt }, vorbehalten, zeitanteil: { zaehler: 1, nenner: 1 } };
  if (l.fehler.length > vorher) return ergebnis;
  if (vermietet + selbst + leer !== gesamt) l.melde(`„vermietet“, „selbst“ und „leer“ ergeben ${vermietet + selbst + leer} Tage. Es müssen ${gesamt} sein${zeit ? `, vom ${tagAlsText(zeit.von)} bis ${tagAlsText(zeit.bis)}` : beginn === uebergang && uebergang > tag(jahr, 1, 1) ? ", vom Übergang der Wohnung bis zum 31.12." : ", das ganze Jahr"}.`);
  switch (selbstnutzung) {
    case "keine":
      if (selbst > 0) l.melde("„selbstnutzung“ ist „keine“, unter „selbst“ stehen aber Tage. Auch kostenlose Aufenthalte von Angehörigen und Freunden sind eigene Nutzung.");
      break;
    case "beschraenkt":
      if (vorbehalten !== null && (selbst > vorbehalten || vermietet > gesamt - vorbehalten)) l.melde("„vorbehalten“ passt nicht: Du hast die Wohnung länger selbst genutzt, als du dir vorbehalten hast, oder in der vorbehaltenen Zeit auch vermietet. Dann war die eigene Nutzung nicht klar begrenzt. Konntest du die Wohnung immer nutzen, wenn sie frei war, gehört dort „jederzeit“ hin.");
      else ergebnis.zeitanteil = { zaehler: gesamt - (vorbehalten ?? 0), nenner: gesamt };
      break;
    case "jederzeit":
      if (vermietet + selbst === 0) l.melde("Es gab weder Gäste noch eigene Nutzung. Wie sich der Leerstand dann aufteilt, ist nicht geregelt. Bitte an eine Steuerberatung wenden.");
      else ergebnis.zeitanteil = { zaehler: vermietet, nenner: vermietet + selbst };
      break;
    case "unklar":
      ergebnis.zeitanteil = { zaehler: 100 * vermietet + wissen.wert("leerstandUnklar") * leer, nenner: 100 * gesamt };
  }
  if (l.fehler.length === vorher && ergebnis.zeitanteil.zaehler === 0) l.melde("Nach diesen Angaben gehört kein Tag zur Vermietung. Dann gibt es nichts zu rechnen.");
  return ergebnis;
}

export function leseMoebel(l: HoldingLeser, jahr: number, regel: boolean, zuordnung: (l: HoldingLeser) => Zuordnung, wissen: Wissen): Moebel {
  const vorher = l.fehler.length;
  const [text, angeschafft, netto] = [l.text("text"), l.tag("angeschafft"), l.groesserNull("netto")];
  const steuer = l.positiv("umsatzsteuer");
  const satz = EINNAHME_FAELLE["regel-19"];
  if (steuer > anteil(netto, satz, 100) + 1) l.melde(`„umsatzsteuer“ ist höher als ${satz} % von „netto“.`);
  const sofort = l.auswahl("abschreibung", ["sofort", "linear"] as const) === "sofort";
  const nutzungsdauerJahre = sofort ? null : l.ganzeZahl("nutzungsdauerJahre", 1, 50);
  const bisherAbgeschrieben = sofort ? 0 : l.positiv("bisherAbgeschrieben");
  const bezahlt = regel ? l.tag("bezahlt") : angeschafft;
  const kaufjahr = jahrVon(angeschafft);
  const kosten = regel ? netto : netto + steuer;
  if (l.fehler.length === vorher) {
    const grenze = wissen.wert("gwgGrenze");
    if (kaufjahr > jahr) l.melde(`„angeschafft“ liegt nach ${jahr}.`);
    if (sofort && kaufjahr !== jahr) l.melde(`Sofort abziehen geht nur im Jahr des Kaufs. Was ${kaufjahr} ganz abgezogen wurde, gehört nicht mehr in die Datei.`);
    if (sofort && netto > grenze) l.melde(`Sofort abziehen geht nur bis ${alsText(grenze)} netto je Gegenstand, der für sich nutzbar ist (§ 6 Abs. 2, § 9 Abs. 1 Satz 3 Nr. 7 EStG). Nimm „linear“.`);
    if (!sofort && kaufjahr === jahr && bisherAbgeschrieben !== 0) l.melde("Im Jahr des Kaufs muss „bisherAbgeschrieben“ \"0,00\" sein.");
    if (bisherAbgeschrieben > kosten) l.melde("„bisherAbgeschrieben“ ist höher als die Kosten.");
  }
  return { text, angeschafft, netto, kosten, nutzungsdauerJahre, bisherAbgeschrieben, vorsteuer: regel && jahrVon(bezahlt) === jahr ? steuer : 0, zuordnung: zuordnung(l) };
}

export function leseFerienwohnung(l: HoldingLeser, jahr: number, uebergang: Tag, ganz: boolean, gemeinsam: boolean, wissen: Wissen, zimmer: { zeit: Zeitraum; zuordnung: (l: HoldingLeser) => Zuordnung } | null = null): Ferienwohnung {
  const nebenleistungen = pruefeGewerbe(l.abschnitt("einordnung", "ferienwohnung, einordnung"), zimmer !== null);
  const a = l.abschnitt("ausschluss", "ferienwohnung, ausschluss");
  for (const [feld, text] of Object.entries(FERIENWOHNUNG_AUSSCHLUESSE)) if (a.antwort(feld)) a.melde(`„${feld}“: ${text} Das wird nicht unterstützt. ${BERATUNG}`);
  a.unbekannteFelder();
  const umsatzsteuer = l.auswahl("umsatzsteuer", FEWO_UMSATZSTEUER);
  const nutzung = leseNutzung(l.abschnitt("nutzung", "ferienwohnung, nutzung"), jahr, uebergang, zimmer?.zeit ?? null, wissen);
  const nurGaeste = nutzung.selbstnutzung === "keine";
  if (!nurGaeste && umsatzsteuer === "regelbesteuert") l.melde(`Eigene Nutzung zusammen mit normaler Umsatzsteuer wird nicht unterstützt: Die Vorsteuer ist dann zu teilen (§ 15 Abs. 1b UStG). ${BERATUNG}`);
  if (!nurGaeste && gemeinsam) l.melde(`Eigene Nutzung bei einer gemeinsamen Ferienwohnung mit eigener Feststellungserklärung wird nicht unterstützt: Sie kann bei jedem anders sein. ${BERATUNG}`);
  let auslastung: Ferienwohnung["auslastung"] = [];
  let nachweise: Ferienwohnung["nachweise"] = null;
  if (nurGaeste) {
    auslastung = leseAuslastung(l, jahr, nutzung.tage.vermietet, wissen);
    const n = l.abschnitt("nachweise", "ferienwohnung, nachweise");
    nachweise = { vermittlerSchliesstAus: n.antwort("vermittlerSchliesstAus"), inDerNaehe: n.antwort("inDerNaehe"), andereFerienwohnung: n.antwort("andereFerienwohnung") };
    n.unbekannteFelder();
  }
  const f: Ferienwohnung = {
    nebenleistungen, umsatzsteuer, ...nutzung, auslastung, nachweise, gewinnabsicht: l.hat("gewinnabsicht") ? l.auswahl("gewinnabsicht", GEWINNABSICHT) : null,
    moebel: l.liste("moebel", (m) => leseMoebel(m, jahr, umsatzsteuer === "regelbesteuert", zimmer?.zuordnung ?? ((x) => leseFewoZuordnung(x, nutzung, ganz)), wissen)), enthalten: { vereinnahmt: 0, vorsteuer: 0 },
  };
  l.unbekannteFelder();
  return f;
}
