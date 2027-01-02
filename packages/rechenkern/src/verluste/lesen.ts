import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsText, summe } from "../gemeinsam/geld.ts";
import { ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  type Feststellungsbescheid, type Gewerbeperson, VERLUSTE_AUSSCHLUESSE, VERLUSTE_AUSSCHLUESSE_GESELLSCHAFT, VERLUSTE_AUSSCHLUESSE_PERSON, VERLUSTE_FORMAT, VERLUSTSTEUERN, type Verlustdatei, type Verlustjahr, type Vorjahresbescheid,
} from "./format.ts";
import { hoechsterAbzug } from "./verlustabzug.ts";

const leseGewerbeperson = (l: HoldingLeser): Gewerbeperson => ({
  name: l.text("name"), gewerblich: l.betrag("gewerblich"), andere: l.liste("andere", (a) => a.betrag("einkuenfte")),
  betriebe: l.liste("betriebe", (b) => ({ messbetragCent: b.positiv("messbetrag"), zuZahlenCent: b.positiv("zuZahlen") })),
});

function leseFeststellung(l: HoldingLeser, gesellschaft: boolean): Feststellungsbescheid {
  const steuer = l.auswahl("steuer", gesellschaft ? ["koerperschaftsteuer", "gewerbesteuer"] as const : ["einkommensteuer", "gewerbesteuer"] as const);
  const f = {
    steuer, person: steuer === "einkommensteuer" ? l.text("person") : null,
    zumEnde: l.ganzeZahl("zumEnde", 2000, 2100), betrag: l.positiv("betrag"), bescheidVom: l.tag("bescheidVom"),
  };
  if (f.bescheidVom <= tag(f.zumEnde, 12, 31)) l.melde(`Der Bescheid vom ${tagAlsText(f.bescheidVom)} kann nicht den Verlust zum 31.12.${f.zumEnde} feststellen.`);
  return f;
}

function leseVorjahresbescheid(l: HoldingLeser, gesellschaft: boolean): Vorjahresbescheid {
  if (!l.hat("bescheidVom")) l.melde("„bescheidVom“ fehlt: Datum des Steuerbescheids. Ist er noch nicht da, null eintragen.");
  const v = {
    jahr: l.ganzeZahl("jahr", 2000, 2100), bescheidVom: l.hat("bescheidVom") ? l.tagOderNull("bescheidVom") : null,
    gesamtbetrag: l.betrag("gesamtbetrag"), abgezogeneVerluste: l.positiv("abgezogeneVerluste"), zuVersteuern: l.betrag("zuVersteuern"),
    steuer: l.positiv("steuer"), solidaritaetszuschlag: l.positiv("solidaritaetszuschlag"), ermaessigungHaushalt: gesellschaft ? 0 : l.positiv("ermaessigungHaushalt"),
    gewerbesteuer: !gesellschaft && l.hat("gewerbesteuer") ? l.liste("gewerbesteuer", leseGewerbeperson) : [],
  };
  const nach = v.gesamtbetrag - v.abgezogeneVerluste;
  if (v.bescheidVom !== null && v.bescheidVom <= tag(v.jahr, 12, 31)) l.melde(`Der Bescheid für ${v.jahr} kann nicht vom ${tagAlsText(v.bescheidVom)} sein.`);
  if (v.abgezogeneVerluste > Math.max(v.gesamtbetrag, 0)) l.melde("„abgezogeneVerluste“ ist höher als „gesamtbetrag“.");
  else if (gesellschaft ? v.zuVersteuern !== nach : v.zuVersteuern > nach) l.melde(`„zuVersteuern“ passt nicht: „gesamtbetrag“ minus „abgezogeneVerluste“ ergibt ${alsText(nach)}${gesellschaft ? "" : ", mehr kann es nicht sein"}.`);
  const einkuenfte = summe(v.gewerbesteuer.flatMap((p) => [p.gewerblich, ...p.andere]));
  if (v.gewerbesteuer.length > 0 && einkuenfte < v.gesamtbetrag) l.melde(`„gewerbesteuer“: Die Einkünfte ergeben zusammen ${alsText(einkuenfte)}, der Gesamtbetrag ist ${alsText(v.gesamtbetrag)}. Es fehlt eine Einkunftsart oder eine Person.`);
  return v;
}

function leseVerlustjahr(l: HoldingLeser, gesellschaft: boolean): Verlustjahr {
  const verlustjahr = l.ganzeZahl("verlustjahr", 2000, 2100);
  const r: Verlustjahr = {
    verlustjahr,
    zusammen: !gesellschaft && l.auswahl("veranlagung", ["einzeln", "zusammen"] as const) === "zusammen",
    verlust: l.groesserNull("verlust"), vortragJahresbeginn: l.positiv("vortragJahresbeginn"),
    gewerbe: null,
    vorjahre: l.liste("vorjahre", (v) => leseVorjahresbescheid(v, gesellschaft)).sort((a, b) => b.jahr - a.jahr),
    erwartet: l.liste("erwartet", (e) => {
      const x = { jahr: e.ganzeZahl("jahr", 2000, 2100), gesamtbetrag: e.positiv("gesamtbetrag"), zuVersteuern: e.positiv("zuVersteuern") };
      if (gesellschaft ? x.zuVersteuern !== x.gesamtbetrag : x.zuVersteuern > x.gesamtbetrag) e.melde(gesellschaft ? "„zuVersteuern“ und „gesamtbetrag“ sind bei einer Gesellschaft ohne Verlustabzug gleich." : "„zuVersteuern“ ist höher als „gesamtbetrag“.");
      return x;
    }).sort((a, b) => a.jahr - b.jahr),
  };
  if (!l.hat("gewerbe")) l.melde("„gewerbe“ fehlt: Verlust bei der Gewerbesteuer. Gibt es keinen, null eintragen.");
  else if (l.roh("gewerbe") !== null) {
    const g = l.abschnitt("gewerbe");
    r.gewerbe = { verlust: g.positiv("verlust"), vortragJahresbeginn: g.positiv("vortragJahresbeginn") };
    g.unbekannteFelder();
  }
  const a = l.abschnitt("ausschluss");
  for (const [feld, text] of Object.entries({ ...VERLUSTE_AUSSCHLUESSE, ...(gesellschaft ? VERLUSTE_AUSSCHLUESSE_GESELLSCHAFT : VERLUSTE_AUSSCHLUESSE_PERSON) })) {
    if (a.antwort(feld)) a.melde(`„${feld}“: ${text} Hier wird das nicht unterstützt. Im Zweifel bitte an eine Steuerberatung wenden.`);
  }
  a.unbekannteFelder();
  l.unbekannteFelder();
  return r;
}

function pruefeJahre(r: Verlustjahr, d: Verlustdatei): string[] {
  const w = ladeWissen("verluste", r.verlustjahr); // Ein Jahr ohne Regeln bricht hier ab.
  const soll = Array.from({ length: w.wert("ruecktragJahre") }, (_, i) => r.verlustjahr - 1 - i);
  const letztes = Math.max(...unterstuetzteJahre("verluste"));
  const erwartet = r.erwartet.map((e) => e.jahr);
  const davor = d.festgestellt.filter((f) => f.zumEnde === r.verlustjahr - 1);
  const gesellschaft = d.art === "gesellschaft";
  const vorjahr = r.vorjahre[0];
  // Die Grenzen des Verlustjahres gelten auch im Jahr davor: 70 % seit 2024 (§ 52 Abs. 18c EStG). Ein Euro Spielraum für Rundungen.
  const moeglich = vorjahr ? hoechsterAbzug(gesellschaft ? "koerperschaftsteuer" : "einkommensteuer", vorjahr.gesamtbetrag, r.verlustjahr, r.zusammen) : 0;
  const personen = r.zusammen ? 2 : 1;
  const mitGewerbe = r.vorjahre.filter((v) => v.gewerbesteuer.length > 0);
  const vergleich = (steuer: Feststellungsbescheid["steuer"], angegeben: number): string[] => {
    const bescheide = davor.filter((f) => f.steuer === steuer);
    const festgestellt = summe(bescheide.map((f) => f.betrag));
    return bescheide.length === 0 || festgestellt === angegeben ? [] : [`„vortragJahresbeginn“ (${alsText(angegeben)}) passt nicht zum Bescheid zum 31.12.${r.verlustjahr - 1} (${alsText(festgestellt)}). Es zählt der Bescheid.`];
  };
  return [
    ...(r.vorjahre.map((v) => v.jahr).join() === soll.join() ? [] : [`„vorjahre“ braucht genau die Jahre ${soll.join(" und ")}. Gab es dich als Steuerzahler oder die Gesellschaft in einem Jahr noch nicht, trag überall "0,00" ein.`]),
    ...(erwartet.every((j, i) => j === r.verlustjahr + 1 + i) ? [] : [`„erwartet“ muss mit ${r.verlustjahr + 1} beginnen und darf kein Jahr auslassen.`]),
    ...(erwartet.some((j) => j > letztes) ? [`„erwartet“ geht nur bis ${letztes}. Für spätere Jahre kennt das Programm die Regeln nicht.`] : []),
    ...vergleich(gesellschaft ? "koerperschaftsteuer" : "einkommensteuer", r.vortragJahresbeginn),
    ...(vorjahr && r.vortragJahresbeginn > 0 && moeglich - vorjahr.abgezogeneVerluste >= 100 ? [`„vortragJahresbeginn“ (${alsText(r.vortragJahresbeginn)}) passt nicht zu ${vorjahr.jahr}: Dort sind ${alsText(vorjahr.abgezogeneVerluste)} Verlust abgezogen, möglich waren ${alsText(moeglich)}. Vorher bleibt nichts für später übrig (§ 10d Abs. 2 EStG). Entweder fehlt im Bescheid für ${vorjahr.jahr} ein Verlust, oder eine Zahl stimmt nicht.`] : []),
    ...mitGewerbe.filter((v) => v.gewerbesteuer.length !== personen).map((v) => `${v.jahr}, „gewerbesteuer“: Hier ${personen === 1 ? "gehört genau eine Person" : "gehören beide Personen"} hinein${personen === 1 ? "" : ", auch die ohne Betrieb"}.`),
    ...(mitGewerbe.length > 0 && erwartet.length > 0 ? ["„erwartet“ geht nicht zusammen mit angerechneter Gewerbesteuer: Später spart der Verlust auch Gewerbesteuer, und die Anrechnung sinkt mit. Das rechnet das Programm nicht. Trag [] ein."] : []),
    ...(r.gewerbe ? vergleich("gewerbesteuer", r.gewerbe.vortragJahresbeginn) : []),
  ];
}

/** Liest und prüft die Verlustdatei. Bei jedem Fehler wird abgebrochen. */
export function leseVerlustdatei(json: string): Verlustdatei {
  const daten = leseJson(json);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Verlustdatei muss ein JSON-Objekt enthalten.");
  if (daten["format"] !== VERLUSTE_FORMAT) throw new SteuernFehler(`Verlustdatei: Unbekanntes Format „${String(daten["format"])}“. Erwartet wird "format": "${VERLUSTE_FORMAT}".`);
  const fehler: string[] = [];
  const kopf = new HoldingLeser(daten, "Verlustdatei", fehler);
  kopf.roh("format");
  const art = kopf.auswahl("art", ["person", "gesellschaft"] as const);
  const gesellschaft = art === "gesellschaft";
  const d: Verlustdatei = { name: kopf.text("name"), art, festgestellt: kopf.liste("festgestellt", (l) => leseFeststellung(l, gesellschaft)), ruecktrag: null };
  if (!kopf.hat("ruecktrag")) kopf.melde("„ruecktrag“ fehlt. Geht es nur um den Vergleich mit der Erklärung, null eintragen.");
  else if (kopf.roh("ruecktrag") !== null) d.ruecktrag = leseVerlustjahr(kopf.abschnitt("ruecktrag"), gesellschaft);
  kopf.unbekannteFelder();
  for (const [i, f] of d.festgestellt.entries()) {
    if (!d.festgestellt.slice(0, i).some((x) => x.steuer === f.steuer && x.person === f.person && x.zumEnde === f.zumEnde)) continue;
    const zwei = !gesellschaft && f.steuer === "gewerbesteuer" ? " Gehören sie zu zwei Betrieben, leg für jeden eine eigene Verlustdatei an: Jeder Betrieb hat seinen eigenen Verlust (§ 10a GewStG)." : "";
    kopf.melde(`„festgestellt“: Zwei Bescheide zur ${VERLUSTSTEUERN[f.steuer]} zum 31.12.${f.zumEnde}${f.person === null ? "" : ` für ${f.person}`}. Wurde einer geändert, zählt nur der neueste.${zwei}`);
  }
  if (d.festgestellt.length === 0 && d.ruecktrag === null && fehler.length === 0) kopf.melde("„festgestellt“ ist leer und „ruecktrag“ null. Dann gibt es nichts zu rechnen.");
  if (fehler.length === 0 && d.ruecktrag) fehler.push(...pruefeJahre(d.ruecktrag, d).map((f) => `Verlustdatei: ${f}`));
  if (fehler.length > 0) throw new SteuernFehler([...new Set(fehler)]);
  return d;
}
