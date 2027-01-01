import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  AUSKUNFT_AUSSCHLUESSE, AUSKUNFT_FORMAT, AUSKUNFT_STEUERN, AUSKUNFT_TEXTE, type Antragsteller, type AuskunftAusschluss, type Auskunftsdatei, type Auskunftsteuer, type Auskunfttext, type Auswirkung, ROLLEN,
} from "./format.ts";

const STEUERN = Object.keys(AUSKUNFT_STEUERN) as Auskunftsteuer[];
const MAX_JAHRE = 30;

/** Liste von Absätzen. Leer heißt: fehlt noch. */
function absaetze(l: HoldingLeser, feld: string): string[] {
  const wert = l.roh(feld);
  if (!Array.isArray(wert) || wert.some((t) => typeof t !== "string" || t.trim() === "")) {
    l.melde(`„${feld}“ muss eine Liste mit Texten sein, ein Eintrag je Absatz. Fehlt der Text noch, [] schreiben.`);
    return [];
  }
  return wert.map((t: string) => t.trim());
}

function leseAntragsteller(l: HoldingLeser, einbringung: boolean): Antragsteller {
  const a: Antragsteller = { name: l.text("name"), art: l.auswahl("art", ["person", "gesellschaft"]), rolle: einbringung ? l.auswahl("rolle", ROLLEN) : null };
  if (!einbringung && l.hat("rolle")) l.melde("„rolle“ gibt es nur bei einer Einbringung.");
  return a;
}

function leseSteuerarten(l: HoldingLeser): Auskunftsteuer[] {
  const wert = l.roh("steuerarten");
  const arten = Array.isArray(wert) ? wert : [];
  if (arten.length === 0 || arten.some((s) => !(STEUERN as unknown[]).includes(s))) l.melde(`„steuerarten“ muss eine Liste sein. Möglich: ${STEUERN.join(", ")}. Soli und Kirchensteuer gehören nicht hinein. Für die Lohnsteuer gibt es die Anrufungsauskunft beim Betriebsstättenfinanzamt (§ 42e EStG), ohne Gebühr (AEAO zu § 89 AO, Nr. 4.1.3).`);
  if (new Set(arten).size !== arten.length) l.melde("In „steuerarten“ steht etwas doppelt.");
  return arten as Auskunftsteuer[];
}

function leseZeitraum(l: HoldingLeser, umsetzungAb: Tag): Auskunftsdatei["zeitraum"] {
  if (!l.hat("zeitraum")) l.melde("„zeitraum“ fehlt. Wirkt sich der Fall jedes Jahr aus, trag „von“ und „bis“ ein, sonst null.");
  if (l.roh("zeitraum") === null || !l.hat("zeitraum")) return null;
  const z = l.abschnitt("zeitraum");
  const von = z.ganzeZahl("von", jahrVon(umsetzungAb), 2100);
  const bis = z.ganzeZahl("bis", von, von + MAX_JAHRE - 1);
  z.unbekannteFelder();
  return { von, bis };
}

/** Jede Steuer und jedes Jahr genau einmal. Fehlt etwas, wäre der Durchschnitt und damit die Gebühr falsch. */
function pruefeVollstaendig(l: HoldingLeser, auswirkungen: readonly Auswirkung[], arten: readonly Auskunftsteuer[], zeitraum: Auskunftsdatei["zeitraum"]): void {
  const jahre: (number | null)[] = zeitraum ? Array.from({ length: zeitraum.bis - zeitraum.von + 1 }, (_, i) => zeitraum.von + i) : [null];
  for (const a of auswirkungen) {
    if (!arten.includes(a.steuer)) l.melde(`„${a.steuer}“ steht nicht in „steuerarten“.`);
    if (!jahre.includes(a.jahr)) l.melde(`${AUSKUNFT_STEUERN[a.steuer]} ${a.jahr}: Das Jahr liegt nicht im „zeitraum“.`);
  }
  for (const steuer of arten) for (const jahr of jahre) {
    const wo = `${AUSKUNFT_STEUERN[steuer]}${jahr === null ? "" : ` ${jahr}`}`;
    const anzahl = auswirkungen.filter((a) => a.steuer === steuer && a.jahr === jahr).length;
    if (anzahl === 0) l.melde(`${wo} fehlt in „auswirkungen“.${jahr === null ? " Ändert sich dort nichts, zweimal denselben Betrag eintragen." : ""}`);
    if (anzahl > 1) l.melde(`${wo} steht mehrmals in „auswirkungen“.`);
  }
}

export function leseAuskunft(inhalt: string): Auskunftsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Auskunftsdatei muss ein JSON-Objekt enthalten.");
  if (daten["format"] !== AUSKUNFT_FORMAT) throw new SteuernFehler(`Auskunftsdatei: „format“ muss "${AUSKUNFT_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Auskunftsdatei", fehler);
  l.roh("format");

  // Zuerst: Geht es überhaupt? Sonst sind alle anderen Meldungen unwichtig.
  const a = l.abschnitt("ausschluss");
  const gruende = (Object.entries(AUSKUNFT_AUSSCHLUESSE) as [AuskunftAusschluss, readonly [string, string]][]).flatMap(([frage, [text, grund]]) => (a.antwort(frage) ? [`${text} ${grund}`] : []));
  a.unbekannteFelder();
  if (gruende.length > 0) throw new SteuernFehler([...gruende, ...fehler]);

  const eingang = l.tag("eingang");
  const umsetzungAb = l.tag("umsetzungAb");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  ladeWissen("auskunft", jahrVon(eingang)); // Ein Jahr ohne Regeln bricht hier ab.
  if (umsetzungAb <= eingang) l.melde(`„umsetzungAb“ (${tagAlsText(umsetzungAb)}) liegt nicht nach „eingang“ (${tagAlsText(eingang)}). Das Finanzamt muss entschieden haben, bevor du den Schritt machst (AEAO zu § 89 AO, Nr. 3.5.2).`);

  const einbringung = l.antwort("einbringung");
  const antragsteller = l.liste("antragsteller", (x) => leseAntragsteller(x, einbringung));
  if (!einbringung && antragsteller.length !== 1) l.melde("„antragsteller“ muss genau einen Eintrag haben. Gemeinsame Anträge gibt es hier nur bei einer Einbringung.");
  const uebernehmend = antragsteller.filter((x) => x.rolle === "uebernehmend");
  if (einbringung && (uebernehmend.length !== 1 || antragsteller.length < 2)) l.melde("Bei einer Einbringung stellen alle Beteiligten den Antrag gemeinsam (§ 1 Abs. 2 Nr. 5 StAuskV): genau eine „uebernehmend“ und mindestens eine „einbringend“.");
  if (uebernehmend.some((x) => x.art !== "gesellschaft")) l.melde("Die übernehmende Seite muss eine „gesellschaft“ sein.");
  if (!einbringung && l.hat("empfangsbevollmaechtigt")) l.melde("„empfangsbevollmaechtigt“ gibt es nur bei einer Einbringung.");

  const steuerarten = leseSteuerarten(l);
  // Gewerbesteuer zählt mit, wenn sie nicht ausdrücklich ausgenommen ist (AEAO zu § 89 AO, Nr. 4.2.2).
  const gewerbesteuer = l.auswahl("gewerbesteuer", ["betroffen", "ausgenommen", "nicht-betroffen"]);
  if (fehler.length === 0 && (gewerbesteuer === "betroffen") !== steuerarten.includes("gewerbesteuer")) {
    l.melde("„gewerbesteuer“ und „steuerarten“ passen nicht zusammen. Bei „betroffen“ gehört die Gewerbesteuer in die Liste und zählt für die Gebühr mit, sonst nicht.");
  }
  const zeitraum = leseZeitraum(l, umsetzungAb);

  const g = l.abschnitt("gegenstandswert");
  const art = g.auswahl("art", ["steuerunterschied", "nicht-bestimmbar"]);
  const erlaeuterung = absaetze(g, "erlaeuterung");
  let gegenstandswert: Auskunftsdatei["gegenstandswert"] = { art: "nicht-bestimmbar" };
  if (art === "steuerunterschied") {
    const auswirkungen = g.liste("auswirkungen", (x): Auswirkung => {
      if (!zeitraum && x.hat("jahr")) x.melde("„jahr“ gibt es nur mit „zeitraum“.");
      return { steuer: x.auswahl("steuer", STEUERN), jahr: zeitraum ? x.ganzeZahl("jahr", 2026, 2200) : null, eigeneAnsicht: x.positiv("eigeneAnsicht"), gegenansicht: x.positiv("gegenansicht") };
    });
    if (fehler.length === 0) pruefeVollstaendig(g, auswirkungen, steuerarten, zeitraum);
    gegenstandswert = { art, auswirkungen };
  }
  g.unbekannteFelder();

  const datei: Auskunftsdatei = {
    antragsteller, einbringung, empfangsbevollmaechtigt: einbringung ? l.textOderNull("empfangsbevollmaechtigt") : null,
    vorhaben: l.text("vorhaben"), eingang, umsetzungAb, steuerarten, gewerbesteuer, zeitraum,
    texte: Object.fromEntries((Object.keys(AUSKUNFT_TEXTE) as Auskunfttext[]).map((feld) => [feld, absaetze(l, feld)])) as Record<Auskunfttext, string[]>,
    gegenstandswert, erlaeuterung,
  };
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return datei;
}
