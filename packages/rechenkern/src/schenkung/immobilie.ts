import { type Tag, jahrVon, plusMonate, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, prozent, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { type Berechtigter, type Flaeche, type Immobilie, type Nutzungsrecht, type Schenkungsdatei, WERT_LAUT } from "./format.ts";
import type { Firmenanteilergebnis } from "./firmenanteil.ts";
import type { Rechenschritt } from "./schenkung.ts";
import { nachJahren } from "./tarif.ts";

/** Ein Tag, den man sich merken muss */
export interface Termin { am: Tag; was: string }

export interface Immobilienergebnis {
  was: string;
  /** Wert des Anteils, vor Befreiung und Schulden */
  wertCent: Cent;
  /** Davon steuerfrei: Familienheim und Abschlag für vermietete Wohnungen */
  befreitCent: Cent;
  /** Schulden und Nutzungsrecht, voll und soweit sie die Steuer mindern */
  lastenCent: Cent;
  abziehbarCent: Cent;
  /** Was von der Immobilie zu versteuern bleibt */
  restCent: Cent;
  schritte: Rechenschritt[];
}

const ALTERSSTUFEN = 9;
const ART = { niessbrauch: "Nießbrauch", wohnrecht: "Wohnrecht" } as const;

const qm = (f: Flaeche): string => `${alsText(f).replace(/ €$/, "")} m²`;
export const tausendstel = (n: number): string => `${Math.floor(n / 1000)},${String(n % 1000).padStart(3, "0")}`;

/** Vollendete Lebensjahre. Der Geburtstag selbst zählt schon mit (§ 187 Abs. 2, § 188 Abs. 2 BGB). */
export function alter(geburtstag: Tag, am: Tag): number {
  const jahre = jahrVon(am) - jahrVon(geburtstag);
  return am < nachJahren(geburtstag, jahre) ? jahre - 1 : jahre;
}

/** Tausendstel aus der amtlichen Tabelle. Die letzte Zeile gilt für alle ab 100. */
export function vervielfaeltiger(b: Berechtigter, am: Tag): number {
  const reihe = ladeWissen("vervielfaeltiger", jahrVon(am)).datei.vervielfaeltiger?.[b.geschlecht];
  const wert = reihe?.[Math.min(alter(b.geburtstag, am), reihe.length - 1)];
  if (wert === undefined) throw new SteuernFehler("Interner Fehler: Vervielfältiger fehlt.");
  return wert;
}

/** Stirbt der Berechtigte bis zu diesem Tag, wird die Steuer neu gerechnet (§ 14 Abs. 2 BewG). */
export function fruehesEnde(b: Berechtigter, am: Tag, wissen: Wissen): Tag {
  let stufe = 1;
  while (stufe <= ALTERSSTUFEN && am > nachJahren(b.geburtstag, wissen.wert(`fruehesEndeAlter${stufe}`))) stufe++;
  return nachJahren(am, wissen.wert(`fruehesEndeJahre${stufe}`));
}

/** Was das Recht im Jahr wert ist, für die ganze Immobilie und höchstens die Grenze aus § 16 BewG */
function jahreswerte(n: Nutzungsrecht, i: Immobilie, wissen: Wissen): { netto: Cent; grenze: Cent; jahreswert: Cent } {
  const netto = n.ertrag - n.kosten;
  const gesamt = i.flaechen?.gesamt ?? 1;
  const teil = n.flaeche ?? gesamt;
  const grenze = anteil(anteil(i.wert, teil, gesamt), 10, wissen.wert("jahreswertTeiler"));
  if (teil !== gesamt && netto > grenze) {
    throw new SteuernFehler(`Nicht unterstützt: Das Nutzungsrecht an einem Teil von „${i.was}“ ist im Jahr ${alsText(netto)} wert, mehr als der Wert dieses Teils geteilt durch 18,6 (${alsText(grenze)}). Wie die Grenze aus § 16 BewG für einen Teil des Hauses gilt, ist für uns nicht amtlich belegt.`);
  }
  return { netto, grenze, jahreswert: Math.min(netto, grenze) };
}

export const jahreswertAnteil = (n: Nutzungsrecht, i: Immobilie, am: Tag): Cent => anteil(jahreswerte(n, i, ladeWissen("schenkung-immobilie", jahrVon(am))).jahreswert, i.anteil.zaehler, i.anteil.nenner);

/** Kapitalwert für den Anteil (§§ 14 bis 16 BewG) */
function kapitalwert(n: Nutzungsrecht, i: Immobilie, am: Tag, wissen: Wissen, schritte: Rechenschritt[]): Cent {
  const { netto, grenze, jahreswert } = jahreswerte(n, i, wissen);
  const alle = n.berechtigte.map((b) => ({ b, faktor: vervielfaeltiger(b, am) })).sort((x, y) => x.faktor - y.faktor);
  const gewaehlt = n.endet === "letzter-tod" ? alle.at(-1) : alle[0];
  if (!gewaehlt) throw new SteuernFehler("Interner Fehler: Berechtigter fehlt.");
  const wert = anteil(anteil(jahreswert, i.anteil.zaehler, i.anteil.nenner), gewaehlt.faktor, 1000);
  schritte.push(
    { text: `${ART[n.art]}: Ertrag im Jahr`, betragCent: n.ertrag },
    { text: "Kosten, die der Berechtigte trägt", betragCent: -n.kosten },
    ...(netto > grenze ? [{ text: "Höchstens der Wert der Immobilie geteilt durch 18,6 (§ 16 BewG)", betragCent: grenze }] : []),
    { text: `Wert des Rechts${i.anteil.zaehler === i.anteil.nenner ? "" : ` für deinen Anteil ${i.anteil.zaehler}/${i.anteil.nenner}`}, mal ${tausendstel(gewaehlt.faktor)} (${gewaehlt.b.geschlecht === "mann" ? "Mann" : "Frau"}, ${alter(gewaehlt.b.geburtstag, am)} Jahre)`, betragCent: wert },
  );
  return wert;
}

/** Soweit die Immobilie steuerfrei ist, mindern Schulden die Steuer nicht (§ 10 Abs. 6a Satz 1 ErbStG). */
export const gekuerzt = (last: Cent, e: Pick<Immobilienergebnis, "wertCent" | "befreitCent">): Cent => anteil(last, e.wertCent - e.befreitCent, e.wertCent);

export function rechneImmobilie(i: Immobilie, d: Pick<Schenkungsdatei, "am" | "verhaeltnis">, wissen: Wissen): Immobilienergebnis {
  const wertCent = anteil(i.wert, i.anteil.zaehler, i.anteil.nenner);
  const schritte: Rechenschritt[] = [{ text: `Wert laut ${WERT_LAUT[i.wertLaut]}`, betragCent: i.wert }];
  if (i.anteil.zaehler !== i.anteil.nenner) schritte.push({ text: `Davon dein Anteil ${i.anteil.zaehler}/${i.anteil.nenner}`, betragCent: wertCent });
  let befreitCent = 0;
  if (i.familienheim && i.flaechen) {
    const flaeche = d.verhaeltnis === "ehepartner" ? i.familienheim.flaeche : Math.min(i.familienheim.flaeche, wissen.wert("familienheimKindFlaeche"));
    const frei = anteil(wertCent, flaeche, i.flaechen.gesamt);
    befreitCent += frei;
    schritte.push({ text: `Familienheim, steuerfrei: ${qm(flaeche)} von ${qm(i.flaechen.gesamt)}`, betragCent: -frei });
  }
  if (i.flaechen && i.flaechen.vermietet > 0) {
    const satz = wissen.wert("vermietetAbschlag");
    const abschlag = prozent(anteil(wertCent, i.flaechen.vermietet, i.flaechen.gesamt), satz);
    befreitCent += abschlag;
    schritte.push({ text: `Abschlag ${satz} % für vermietete Wohnungen: ${qm(i.flaechen.vermietet)} von ${qm(i.flaechen.gesamt)}`, betragCent: -abschlag });
  }
  const lasten = [...i.schulden];
  if (i.nutzungsrecht?.imWertEnthalten) schritte.push({ text: `${ART[i.nutzungsrecht.art]}: schon im Wert enthalten, kein Abzug (§ 10 Abs. 6b ErbStG)`, betragCent: 0 });
  else if (i.nutzungsrecht) lasten.push({ was: ART[i.nutzungsrecht.art], betrag: kapitalwert(i.nutzungsrecht, i, d.am, wissen, schritte) });
  const lastenCent = summe(lasten.map((s) => s.betrag));
  if (lastenCent >= wertCent) throw new SteuernFehler(`Nicht unterstützt: Schulden und Nutzungsrecht bei „${i.was}“ sind zusammen ${alsText(lastenCent)}, so hoch wie der Wert (${alsText(wertCent)}) oder höher.`);
  const abziehbarCent = gekuerzt(lastenCent, { wertCent, befreitCent });
  if (lasten.length > 1) for (const s of lasten) schritte.push({ text: `Belastung: ${s.was}`, betragCent: s.betrag });
  if (lastenCent > 0) schritte.push({ text: befreitCent > 0 ? `Abzug für Schulden und Nutzungsrecht, von ${alsText(lastenCent)} nur der steuerpflichtige Teil` : "Abzug für Schulden und Nutzungsrecht", betragCent: -abziehbarCent });
  const restCent = wertCent - befreitCent - abziehbarCent;
  schritte.push({ text: "Bleibt von der Immobilie", betragCent: restCent });
  return { was: i.was, wertCent, befreitCent, lastenCent, abziehbarCent, restCent, schritte };
}

/**
 * Schulden ohne eigenen Gegenstand verteilen sich auf alles, was erworben wurde, nach dem Wert abzüglich der eigenen Schulden.
 * Der Teil, der auf Steuerfreies entfällt, zählt nicht (§ 10 Abs. 6a Satz 3, 5 und 7 ErbStG). Ergebnis ist dieser Teil.
 * Beim Firmenanteil geht es nur um das begünstigte Vermögen, gekürzt um dessen steuerfreien Teil (Satz 6 und 8).
 */
export function nichtAbziehbar(d: Pick<Schenkungsdatei, "positionen" | "abzuege">, immobilien: readonly Immobilienergebnis[], firma: Firmenanteilergebnis | null): Cent {
  const von = (art: string): Cent => summe(d.abzuege.filter((a) => a.art === art).map((a) => a.betrag));
  const allgemein = von("allgemein");
  const uebriges = summe(d.positionen.map((p) => p.betrag)) - von("position");
  if (uebriges < 0) throw new SteuernFehler("Nicht unterstützt: Die Abzüge mit „art“ „position“ sind höher als alle „positionen“ zusammen.");
  const gesamt = uebriges + summe(immobilien.map((i) => i.wertCent - i.lastenCent)) + (firma?.wertCent ?? 0);
  if (allgemein + von("kosten") > gesamt) throw new SteuernFehler("Nicht unterstützt: Die Schulden und Kosten sind höher als alles, was erworben wurde.");
  const ausFirma = firma?.beguenstigt ? anteil(anteil(allgemein, firma.beguenstigtCent, gesamt), firma.steuerfreiCent, firma.beguenstigtCent) : 0;
  return ausFirma + summe(immobilien.map((i) => anteil(anteil(allgemein, i.wertCent - i.lastenCent, gesamt), i.befreitCent, i.wertCent)));
}

/** Verwandte in gerader Linie, Stiefkinder und deren Ehepartner zahlen keine Grunderwerbsteuer (§ 3 Nr. 4 und 6 GrEStG). */
const OHNE_GRUNDERWERBSTEUER = new Set(["ehepartner", "kind", "enkel", "enkel-elternteil-verstorben", "urenkel", "eltern-grosseltern", "schwiegerkind"]);

export function immobilienhinweise(d: Schenkungsdatei, heute: Tag, steuerCent: Cent, ohneFamilienheimCent: Cent | null): { hinweise: string[]; termine: Termin[] } {
  const wissen = ladeWissen("schenkung-immobilie", jahrVon(d.am));
  const hinweise: string[] = [];
  const termine: Termin[] = [];
  const schenkung = d.art === "schenkung";
  if (d.immobilien.some((i) => i.wertLaut !== "bescheid")) {
    hinweise.push("Den Wert der Immobilie legt das Finanzamt in einem eigenen Bescheid fest. Erst damit steht die Steuer fest. Ein Gutachten oder ein Kaufpreis aus dem Jahr davor oder danach kann den Wert senken (§ 198 BewG).");
  }
  if (d.immobilien.some((i) => i.flaechen === null)) hinweise.push("Ohne Flächen gibt es keinen Abschlag für vermietete Wohnungen. Das passt nur bei einem unbebauten Grundstück.");
  for (const i of d.immobilien) {
    const f = i.familienheim;
    if (f && schenkung) hinweise.push(`${i.was}: Unter Eheleuten ist das Familienheim ohne Frist steuerfrei. Du musst danach nicht darin wohnen bleiben.`);
    if (f && !schenkung) {
      const jahre = wissen.wert("familienheimJahre");
      if (f.einzugAm === null) termine.push({ am: plusMonate(d.am, wissen.wert("familienheimEinzugMonate")), was: `${i.was}: bis dahin selbst einziehen. Gerechnet ist, als wärst du rechtzeitig eingezogen` });
      termine.push({ am: nachJahren(d.am, jahre), was: `${i.was}: bis dahin selbst hauptsächlich darin wohnen und Eigentümer bleiben, sonst entfällt die Befreiung ganz oder teilweise` });
      hinweise.push(`${i.was}: Ziehst du vor Ablauf von ${jahre} Jahren aus, vermietest, verkaufst oder verschenkst du, fällt die Befreiung rückwirkend weg, bei einem Teil der Wohnung entsprechend${ohneFamilienheimCent === null ? "" : `. Fällt sie ganz weg, wäre die Steuer ${alsText(ohneFamilienheimCent)}`}. Das musst du dem Finanzamt melden (§ 153 Abs. 2 AO). Ausnahme nur aus zwingenden Gründen, z. B. Pflege im Heim.`);
      if (f.pflege) hinweise.push(`${i.was}: Dass der Verstorbene aus zwingenden Gründen nicht mehr dort wohnte, musst du belegen, z. B. mit dem Pflegegrad.`);
    }
    if (i.schulden.length > 0) hinweise.push(`${i.was}: Eine Schuld gehört nur hierher, wenn sie für Kauf, Bau, Umbau oder Erhalt dieser Immobilie war oder die Gegenleistung für sie ist, und du sie sofort übernimmst. Eine Grundschuld allein reicht nicht.`);
    const n = i.nutzungsrecht;
    if (n && !n.imWertEnthalten) {
      const [einer] = n.berechtigte;
      if (einer && n.berechtigte.length === 1) termine.push({ am: fruehesEnde(einer, d.am, wissen), was: `${i.was}: Stirbt der Berechtigte bis dahin, wird der Wert des Rechts neu und niedriger gerechnet und die Steuer steigt (§ 14 Abs. 2 BewG)` });
      else hinweise.push(`${i.was}: Endet das Recht früh durch einen Tod, kann die Steuer nachträglich steigen (§ 14 Abs. 2 BewG). Bei zwei Berechtigten nennt das Programm dafür keinen Tag.`);
    }
    if (n && schenkung) hinweise.push(`${i.was}: Bekommt jemand anderes als der Schenker das Recht, ist das für diese Person ein eigener Erwerb mit eigener Steuer.`);
    if (i.gekauftAm !== null) {
      const ende = nachJahren(i.gekauftAm, wissen.wert("verkaufJahre"));
      if (ende >= d.am) {
        termine.push({ am: ende, was: `${i.was}: Ein Verkauf bis dahin kann Einkommensteuer auslösen. Es zählt der Kauf durch den Vorgänger (§ 23 Abs. 1 Satz 3 EStG). Für selbst bewohnte Immobilien gibt es Ausnahmen` });
        if (schenkung && i.schulden.length > 0) hinweise.push(`${i.was}: Übernimmst du Schulden oder zahlst du etwas dafür, gilt die Schenkung insoweit als Verkauf. Der Schenker kann dafür Einkommensteuer zahlen müssen (BFH, IX R 17/24). Klärt das vorher.`);
      }
    } else hinweise.push(`${i.was}: Verkaufst du, zählt für die zehn Jahre bei der Einkommensteuer der Kauf durch den Vorgänger (§ 23 Abs. 1 Satz 3 EStG). Sein Datum fehlt in der Datei.`);
    if (i.flaechen && i.flaechen.vermietet > 0) {
      hinweise.push(`${i.was}: Du führst die Abschreibung des Vorgängers weiter, aus seinen Kosten und nicht aus dem Wert hier (§ 11d EStDV).${i.schulden.length > 0 && schenkung ? " Für den Teil, den du mit Schulden oder Geld bezahlst, gelten eigene Regeln." : ""}${n?.art === "niessbrauch" ? " Solange der Nießbrauch läuft, versteuert meist der Berechtigte die Miete, und du kannst nichts abschreiben." : ""}`);
    }
    if (schenkung && (i.schulden.length > 0 || n) && !OHNE_GRUNDERWERBSTEUER.has(d.verhaeltnis)) hinweise.push(`${i.was}: Auf übernommene Schulden, Zahlungen und Nutzungsrechte kann Grunderwerbsteuer anfallen (§ 3 Nr. 2 GrEStG). Sie ist hier nicht gerechnet und mindert die Schenkungsteuer nicht.`);
  }
  if (steuerCent > 0 && d.immobilien.some((i) => i.flaechen !== null)) {
    hinweise.push(`Kannst du die Steuer auf ein Wohnhaus oder eine Wohnung nur zahlen, indem du sie verkaufst, muss das Finanzamt sie auf Antrag bis zu ${wissen.wert("stundungJahre")} Jahre stunden${schenkung ? "" : ", im Erbfall ohne Zinsen"} (§ 28 Abs. 3 ErbStG).`);
  }
  if (schenkung && d.am > heute) hinweise.push("Als Tag zählt, wann beim Notar alles für das Grundbuch erklärt ist, nicht die Eintragung (R E 9.1 ErbStR). Ändert sich das Jahr, ändert sich auch der Wert eines Nutzungsrechts.");
  return { hinweise, termine: termine.sort((a, b) => (a.am < b.am ? -1 : a.am > b.am ? 1 : 0)) };
}

/** Diese Quellen zeigt das Ergebnis nur, wenn der Fall vorkommt. Alle anderen gelten für jede Immobilie. */
const NUR_WENN: Readonly<Record<string, (d: Schenkungsdatei, i: Immobilie) => boolean>> = {
  erbstg10: (_, i) => i.schulden.length > 0 || i.nutzungsrecht !== null || i.familienheim !== null || (i.flaechen?.vermietet ?? 0) > 0,
  drucksache: (d) => d.abzuege.some((a) => a.art === "allgemein"),
  erbstg13: (_, i) => i.familienheim !== null,
  handbuch13: (_, i) => i.familienheim !== null,
  einzug: (d, i) => d.art === "erbfall" && i.familienheim !== null,
  erbstg13d: (_, i) => (i.flaechen?.vermietet ?? 0) > 0,
  handbuch13d: (_, i) => (i.flaechen?.vermietet ?? 0) > 0,
  estdv11d: (_, i) => (i.flaechen?.vermietet ?? 0) > 0,
  handbuch7: (d) => d.art === "schenkung",
  handbuch9: (d) => d.art === "schenkung",
  bgb311b: (d) => d.art === "schenkung",
  grestg3: (d, i) => d.art === "schenkung" && (i.schulden.length > 0 || i.nutzungsrecht !== null),
  teilentgelt: (d, i) => d.art === "schenkung" && i.schulden.length > 0,
  bewg14: (_, i) => i.nutzungsrecht !== null,
  bewg15: (_, i) => i.nutzungsrecht !== null,
  bewg16: (_, i) => i.nutzungsrecht !== null,
  niessbrauch: (_, i) => i.nutzungsrecht?.art === "niessbrauch",
};

export function immobilienquellen(d: Schenkungsdatei): Quelle[] {
  if (d.immobilien.length === 0) return [];
  const themen = ["schenkung-immobilie", ...(d.immobilien.some((i) => i.nutzungsrecht && !i.nutzungsrecht.imWertEnthalten) ? ["vervielfaeltiger"] : [])];
  return themen.flatMap((t) => Object.entries(ladeWissen(t, jahrVon(d.am)).datei.quellen))
    .filter(([id]) => !NUR_WENN[id] || d.immobilien.some((i) => NUR_WENN[id]?.(d, i))).map(([, q]) => q);
}

/** Zeilen für die Anzeige (§ 30 Abs. 4 Nr. 3 ErbStG) */
export function immobilieImBrief(i: Immobilie, e: Immobilienergebnis): string[] {
  const { zaehler, nenner } = i.anteil;
  return [
    `- ${i.was}${zaehler === nenner ? "" : `, Anteil ${zaehler}/${nenner}`}: ${alsText(e.wertCent)} (laut ${WERT_LAUT[i.wertLaut]})`,
    "  Anschrift und Grundbuchblatt: [eintragen]",
    ...i.schulden.map((s) => `  Dazu übernommen: ${s.was}, ${alsText(s.betrag)}`),
    ...(i.nutzungsrecht ? [`  Belastet mit: ${ART[i.nutzungsrecht.art]} auf Lebenszeit für [Name eintragen]${i.nutzungsrecht.berechtigte.map((b) => `, geboren am ${tagAlsText(b.geburtstag)}`).join("")}`] : []),
    ...(i.familienheim ? ["  Selbst bewohnt, Befreiung als Familienheim wird beantragt"] : []),
  ];
}
