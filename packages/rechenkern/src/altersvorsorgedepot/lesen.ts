import { entwicklung } from "../aktienvergleich/lesen.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import type { Tag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsText } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { ALTERSVORSORGE_AUSSCHLUESSE, ALTERSVORSORGE_FORMAT, type Altersausschluss, type Altersvorsorgedatei, FOERDERGRUPPEN } from "./format.ts";

/** Vollendete Lebensjahre zu Beginn des Jahres. Wer am 1. Januar Geburtstag hat, vollendet sein Jahr am 31. Dezember davor (§ 187 Abs. 2, § 188 Abs. 2 BGB). */
export function vollendetZuBeginn(geburtstag: Tag, jahr: number): number {
  return jahr - Number(geburtstag.slice(0, 4)) - (geburtstag.endsWith("-01-01") ? 0 : 1);
}

export function leseAltersvorsorge(inhalt: string): Altersvorsorgedatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== ALTERSVORSORGE_FORMAT) throw new SteuernFehler(`„format“ muss "${ALTERSVORSORGE_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const name = l.text("name");
  const startjahr = l.ganzeZahl("startjahr", 2000, 2100);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const w = ladeWissen("altersvorsorgedepot", startjahr);
  const d: Altersvorsorgedatei = {
    name, startjahr, geburtstag: l.tag("geburtstag"), foerdergruppe: l.auswahl("foerdergruppe", FOERDERGRUPPEN),
    auszahlungVon: l.ganzeZahl("auszahlungVon", startjahr + 1, 2150), auszahlungBis: l.ganzeZahl("auszahlungBis", startjahr + 1, 2150),
    beitrag: l.groesserNull("beitrag"), bonusSchonErhalten: l.antwort("bonusSchonErhalten"),
    kinder: l.liste("kinder", (k) => {
      const kind = { von: k.ganzeZahl("kindergeldVon", 2000, 2150), bis: k.ganzeZahl("kindergeldBis", 2000, 2150) };
      if (kind.bis < kind.von) k.melde("„kindergeldBis“ liegt vor „kindergeldVon“.");
      return kind;
    }),
    steuersatzHeute: l.prozent("steuersatzHeute", 45), steuersatzAuszahlung: l.prozent("steuersatzAuszahlung", 45),
    renditeAnsparen: entwicklung(l, "renditeAnsparen"), renditeAuszahlung: entwicklung(l, "renditeAuszahlung"),
    kostenVorsorgedepot: l.prozent("kostenVorsorgedepot", 5), kostenNormalesDepot: l.prozent("kostenNormalesDepot", 5),
    aktienfonds: l.antwort("aktienfonds"), freierPauschbetrag: l.positiv("freierPauschbetrag"),
  };
  const a = l.abschnitt("ausschluss");
  const gruende = (Object.keys(ALTERSVORSORGE_AUSSCHLUESSE) as Altersausschluss[]).filter((frage) => a.antwort(frage)).map((frage) => `Nicht unterstützt: ${ALTERSVORSORGE_AUSSCHLUESSE[frage]}`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length + gruende.length > 0) throw new SteuernFehler([...fehler, ...gruende]);

  const melde = (text: string): void => void fehler.push(text);
  if (d.beitrag > w.wert("foerderhoechstbetrag")) melde(`Nicht unterstützt: „beitrag“ über ${alsText(w.wert("foerderhoechstbetrag"))} im Jahr. Der Teil darüber ist nicht gefördert und wird bei der Auszahlung anders besteuert.`);
  if (d.beitrag % 100 !== 0) melde("„beitrag“ bitte in vollen Euro angeben. Wie Bruchteile eines Cents bei der Zulage gerundet werden, ist nicht belegt.");
  if (d.freierPauschbetrag > w.wert("sparerPauschbetrag")) melde(`„freierPauschbetrag“ darf höchstens ${alsText(w.wert("sparerPauschbetrag"))} sein.`);
  const alterStart = vollendetZuBeginn(d.geburtstag, d.auszahlungVon);
  if (alterStart < w.wert("auszahlungFruehestens") || alterStart >= w.wert("auszahlungSpaetestens")) {
    melde(`„auszahlungVon“: Die Auszahlung beginnt hier am 1. Januar. Dann musst du ${w.wert("auszahlungFruehestens")} sein und noch nicht ${w.wert("auszahlungSpaetestens")}.`);
  }
  const alterEnde = vollendetZuBeginn(d.geburtstag, d.auszahlungBis + 1);
  if (alterEnde < w.wert("auszahlungsplanMindestens") || alterEnde > 100) melde(`„auszahlungBis“: Der Auszahlungsplan muss mindestens bis zum ${w.wert("auszahlungsplanMindestens")}. Geburtstag laufen. Gerechnet wird höchstens bis 100.`);
  if (vollendetZuBeginn(d.geburtstag, startjahr) < 16) melde("Nicht unterstützt: Sparbeginn vor dem 16. Geburtstag.");
  const grenze = w.wert("foerderungSelbststaendigeBis");
  if ((d.foerdergruppe === "selbststaendig" || d.foerdergruppe === "versorgungswerk") && vollendetZuBeginn(d.geburtstag, d.auszahlungVon) >= grenze) {
    melde(`Nicht unterstützt: Für Selbständige und Mitglieder eines Versorgungswerks endet die Förderung mit dem ${grenze}. Geburtstag. Ob das Jahr dieses Geburtstags noch zählt, ist nicht geklärt. Die Auszahlung muss hier vorher beginnen.`);
  }
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return d;
}
