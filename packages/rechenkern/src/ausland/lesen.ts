import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { AUSLAND_ARTEN, AUSLAND_AUSSCHLUESSE, AUSLAND_FORMAT, type Auslandsangaben, type Auslandseinkunft, BEHANDLUNGEN } from "./format.ts";
import { regelFuer, unbekannterStaat } from "./staaten.ts";

function leseEinkunft(l: HoldingLeser, jahr: number): Auslandseinkunft {
  const art = l.auswahl("art", AUSLAND_ARTEN);
  const e: Auslandseinkunft = { person: l.text("person"), art, staat: l.text("staat"), text: l.text(art === "vermietung" ? "objekt" : "text"), besteuert: l.antwort("besteuert"), gewinnCent: 0, steuerCent: 0, behandlung: null };
  const regel = regelFuer(e.staat, jahr);
  if (art === "freiberuflich") {
    e.gewinnCent = l.positiv("einnahmen") - l.positiv("kosten");
    l.nur("dortAusgeuebtOderVerwertet", true, "Nur wenn du die Arbeit in diesem Staat ausgeübt hast oder sie dort verwertet wird, sind es ausländische Einkünfte (§ 34d Nr. 3 EStG). Sonst lässt sich die Steuer nicht anrechnen. Nimm den Eintrag heraus und frag eine Steuerberatung, ob sie als Kosten zählt (§ 34c Abs. 3 EStG).");
  }
  if (regel === null) {
    if (e.staat !== "") l.melde(unbekannterStaat(e.staat, jahr));
    // Die übrigen Felder lassen sich ohne Regel nicht prüfen.
    for (const feld of ["steuer", "behandlung"]) l.hat(feld);
    return e;
  }
  if (!regel.arten.includes(art)) l.melde(`Für freiberufliche Arbeit mit „${e.staat}“ gibt es ein Abkommen. Was es dafür regelt, ist hier nicht geprüft. Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);
  if (regel.methode === "freistellung") {
    if (!e.besteuert) l.melde(`„besteuert“ ist false: Besteuert „${e.staat}“ die Miete nicht, kann die Befreiung in Deutschland entfallen (§ 50d Abs. 9 EStG). Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);
    if (l.hat("steuer") || l.hat("behandlung")) l.melde(`Die Miete aus „${e.staat}“ ist in Deutschland steuerfrei. Die Steuer dort wird weder angerechnet noch abgezogen. Lass „steuer“ und „behandlung“ weg.`);
    return e;
  }
  const s = l.abschnitt("steuer");
  const gezahlt = s.positiv("gezahlt");
  const erstattung = s.positiv("erstattungsanspruch");
  s.auswahl("art", regel.steuern);
  s.unbekannteFelder();
  if (erstattung > gezahlt) s.melde("„erstattungsanspruch“ ist höher als „gezahlt“.");
  e.steuerCent = gezahlt - erstattung;
  e.behandlung = l.auswahl("behandlung", BEHANDLUNGEN);
  if (!e.besteuert && gezahlt > 0) l.melde("„besteuert“ ist false, es wurde aber Steuer gezahlt. Bitte prüfen.");
  if (e.behandlung === "abzug" && art === "freiberuflich") l.melde("„abzug“ geht hier nur bei Vermietung. Bei freiberuflicher Arbeit müsste die Steuer schon als Ausgabe in der Buchungsdatei stehen. Das wird nicht unterstützt.");
  return e;
}

/** Liest und prüft die Auslandsdatei. Bei jedem Fehler wird abgebrochen. */
export function leseAusland(json: string): Auslandsangaben {
  const daten = leseJson(json);
  if (!istObjekt(daten) || daten["format"] !== AUSLAND_FORMAT) throw new SteuernFehler(`Auslandsdatei: Erwartet wird "format": "${AUSLAND_FORMAT}".`);
  const fehler: string[] = [];
  const kopf = new HoldingLeser(daten, "Auslandsdatei", fehler);
  kopf.roh("format");
  const jahr = kopf.ganzeZahl("jahr", 2000, 2100);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  ladeWissen("ausland", jahr); // Ein Jahr ohne Steuerregeln bricht hier ab.

  const ausschluss = kopf.abschnitt("ausschluss");
  for (const [feld, text] of Object.entries(AUSLAND_AUSSCHLUESSE)) if (ausschluss.antwort(feld)) ausschluss.melde(`„${feld}“: ${text} Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);
  ausschluss.unbekannteFelder();
  const einkuenfte = kopf.liste("einkuenfte", (l) => leseEinkunft(l, jahr));
  kopf.unbekannteFelder();

  const gewaehlt = new Map<string, string>();
  const gesehen = new Set<string>();
  for (const e of einkuenfte) {
    const schluessel = JSON.stringify([e.person, e.art, e.text]);
    if (gesehen.has(schluessel)) fehler.push(`einkuenfte: „${e.text}“ steht bei „${e.person}“ doppelt.`);
    gesehen.add(schluessel);
    if (e.behandlung === null) continue;
    const je = JSON.stringify([e.person, e.staat]);
    if ((gewaehlt.get(je) ?? e.behandlung) !== e.behandlung) fehler.push(`einkuenfte: ${e.person} muss für alle Einkünfte aus „${e.staat}“ dasselbe wählen, „anrechnung“ oder „abzug“ (R 34c Abs. 4 Satz 1 EStR).`);
    gewaehlt.set(je, e.behandlung);
  }
  if (einkuenfte.length === 0) fehler.push("„einkuenfte“ ist leer. Gibt es nichts aus dem Ausland, lass die Datei weg.");
  if (fehler.length > 0) throw new SteuernFehler([...new Set(fehler)]);
  return { jahr, einkuenfte };
}
