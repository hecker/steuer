import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT, type Prozent } from "../holding/format.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { LEITUNGEN, SITZE, WEGZUG_AUSSCHLUESSE, WEGZUG_FORMAT, type WegzugAusschluss, type Wegzuganteil, type Wegzugdatei, type Wegzugeinkommen, type Wohnzeit } from "./format.ts";

function leseWohnzeiten(l: HoldingLeser, umzug: Tag): Wohnzeit[] {
  const zeiten = l.liste("wohnzeiten", (z) => {
    const zeit = { von: z.tag("von"), bis: z.tag("bis") };
    if (zeit.von > zeit.bis) z.melde("„von“ liegt nach „bis“.");
    if (zeit.bis > umzug) z.melde(`„bis“ liegt nach dem Umzug am ${tagAlsText(umzug)}. Trag höchstens diesen Tag ein.`);
    return zeit;
  });
  return zeiten;
}

/** Das Feld muss dastehen. null heißt bewusst: unbekannt oder nicht geplant. */
function oderNull<T>(l: HoldingLeser, feld: string, lies: () => T): T | null {
  if (!l.hat(feld)) {
    l.melde(`„${feld}“ fehlt. Ist es unbekannt oder nicht geplant, null eintragen.`);
    return null;
  }
  return l.roh(feld) === null ? null : lies();
}

const HUNDERT_PROZENT = 100 * EIN_PROZENT;
/** So weit darf der höchste Anteil gerundet unter dem heutigen liegen, z. B. "33,33" bei einem Drittel */
const RUNDUNG = EIN_PROZENT / 100;

/** Entweder „nennbetrag“ und „stammkapital“ oder „anteil“ in Prozent */
function leseBruch(l: HoldingLeser): Pick<Wegzuganteil, "anteil" | "bruch" | "ausProzent"> {
  const mitNennbetrag = l.hat("nennbetrag") || l.hat("stammkapital");
  if (!mitNennbetrag) {
    const anteil = l.prozent("anteil", 100);
    if (anteil === 0) l.melde("„anteil“ muss größer als 0 sein.");
    return { anteil, bruch: { teil: anteil, ganzes: HUNDERT_PROZENT }, ausProzent: true };
  }
  if (l.hat("anteil")) {
    l.roh("anteil");
    l.melde("Trag entweder „nennbetrag“ und „stammkapital“ ein oder „anteil“, nicht beides.");
  }
  const [teil, ganzes] = [l.groesserNull("nennbetrag"), l.groesserNull("stammkapital")];
  if (teil > ganzes) l.melde("„nennbetrag“ ist höher als „stammkapital“.");
  const anteil: Prozent = ganzes > 0 ? Number(BigInt(teil) * BigInt(HUNDERT_PROZENT) / BigInt(ganzes)) : 0;
  return { anteil, bruch: { teil, ganzes }, ausProzent: false };
}

function leseAnteil(l: HoldingLeser, umzug: Tag, mindestens: number): Wegzuganteil {
  const a: Wegzuganteil = {
    gesellschaft: l.text("gesellschaft"), sitz: l.auswahl("sitz", SITZE), leitung: l.auswahl("leitung", LEITUNGEN),
    ...leseBruch(l), hoechsterAnteil: l.prozent("hoechsterAnteil", 100), ausEinbringung: l.antwort("ausEinbringung"),
    anschaffungskosten: l.positiv("anschaffungskosten"), wert: oderNull(l, "wert", () => l.positiv("wert")), wertGrundlage: oderNull(l, "wertGrundlage", () => l.text("wertGrundlage")),
    vorbesitzer: l.liste("vorbesitzer", (v) => ({ name: v.text("name"), wohnzeiten: leseWohnzeiten(v, umzug), rueckkehrregelGenutzt: v.antwort("rueckkehrregelGenutzt") })),
  };
  if (!a.ausProzent && a.hoechsterAnteil < a.anteil && a.anteil - a.hoechsterAnteil < RUNDUNG) a.hoechsterAnteil = a.anteil;
  if (a.hoechsterAnteil < a.anteil) l.melde("„hoechsterAnteil“ ist kleiner als „anteil“ am Tag des Umzugs, auch wenn er aus „nennbetrag“ kommt. Gemeint ist der höchste Anteil der letzten fünf Jahre, der heutige zählt mit.");
  if (a.wert !== null && a.wertGrundlage === null) l.melde("„wertGrundlage“ fehlt: Woher kommt der Wert, z. B. \"Gutachten vom 12.05.2026\"?");
  if (a.ausEinbringung && a.hoechsterAnteil < mindestens) l.melde("Nicht unterstützt: Anteile aus einer Einbringung ohne Steuer, die unter 1 % liegen. Auch sie können zählen (§ 17 Abs. 6 EStG). Bitte an eine Steuerberatung wenden.");
  return a;
}

function leseEinkommen(l: HoldingLeser): Wegzugeinkommen {
  const e = { zuVersteuern: l.positiv("zuVersteuern"), auslandNachUmzug: l.positiv("auslandNachUmzug"), splitting: l.antwort("splitting") };
  if (l.antwort("sonderfaelle")) l.melde("Nicht unterstützt: Verluste, Lohnersatz wie Elterngeld, eine Abfindung, ein Firmenverkauf oder Anteile des Partners, der mit umzieht. Die Steuer lässt sich dann nicht so einfach trennen. Trag bei „einkommen“ null ein, dann rechnet das Programm nur den Gewinn.");
  l.unbekannteFelder();
  return e;
}

export function leseWegzug(inhalt: string): Wegzugdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Wegzugsdatei muss ein JSON-Objekt sein.");
  if (daten["format"] !== WEGZUG_FORMAT) throw new SteuernFehler(`Wegzugsdatei: „format“ muss "${WEGZUG_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Wegzugsdatei", fehler);
  l.roh("format");
  const umzug = l.abschnitt("umzug");
  const letzterTag = umzug.tag("letzterTag");
  const land = umzug.text("land");
  umzug.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const mindestens = ladeWissen("wegzug", jahrVon(letzterTag)).wert("beteiligungProzent") * EIN_PROZENT; // bricht bei einem Jahr ohne Wissen ab

  const d: Wegzugdatei = {
    name: l.text("name"), letzterTag, land,
    wohnzeiten: leseWohnzeiten(l, letzterTag),
    rueckkehrregelGenutzt: l.antwort("rueckkehrregelGenutzt"),
    einkommen: oderNull(l, "einkommen", () => leseEinkommen(l.abschnitt("einkommen"))),
    anteile: l.liste("anteile", (a) => leseAnteil(a, letzterTag, mindestens)),
    rueckkehr: oderNull(l, "rueckkehr", () => l.tag("rueckkehr")),
    bescheid: oderNull(l, "bescheid", () => l.tag("bescheid")),
  };
  if (!d.wohnzeiten.some((z) => z.bis === letzterTag)) l.melde("„wohnzeiten“: Die letzte Zeit muss am Tag des Umzugs enden („letzterTag“).");
  if (d.anteile.length === 0) l.melde("„anteile“ ist leer. Ohne Anteile an einer Firma gibt es keine Wegzugsteuer nach § 6 AStG.");
  const namen = d.anteile.map((a) => a.gesellschaft.toLowerCase());
  if (new Set(namen).size < namen.length) l.melde("Jede Firma darf nur einmal in „anteile“ stehen. Fass deine Anteile an derselben Firma zusammen.");
  if (d.rueckkehr !== null && d.rueckkehr <= letzterTag) l.melde("„rueckkehr“ muss nach dem Umzug liegen.");
  if (d.bescheid !== null && jahrVon(d.bescheid) <= jahrVon(letzterTag)) l.melde("„bescheid“: Der Steuerbescheid kommt erst nach dem Ende des Umzugsjahres.");

  const a = l.abschnitt("ausschluss");
  for (const [frage, text] of Object.entries(WEGZUG_AUSSCHLUESSE) as [WegzugAusschluss, string][]) if (a.antwort(frage)) fehler.push(`Nicht unterstützt: ${text} Bitte an eine Steuerberatung wenden.`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return d;
}
