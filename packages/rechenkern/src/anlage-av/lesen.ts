import { vollendetZuBeginn } from "../altersvorsorgedepot/lesen.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { jahrVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsText } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  ANLAGE_AV_AUSSCHLUESSE, ANLAGE_AV_FORMAT, AV_BERECHTIGUNGEN, type AnlageAvAngaben, type AvPersonenangaben, KEINE_ZULAGE_HIER,
} from "./format.ts";

export type AvRecht = "alt" | "neu";

export const unmittelbar = (p: AvPersonenangaben): boolean => p.berechtigung !== "mittelbar" && p.berechtigung !== "keine";

/** Erstes Jahr des neuen Rechts. Vorher gibt es nur altes Recht. */
const neuesRechtAb = (w: Wissen): number => (w.datei.werte["neuesRechtAb"] ? w.wert("neuesRechtAb") : Number.POSITIVE_INFINITY);

/** Welches Recht eine Person durch eigene Verträge oder ihre Erklärung hat (§ 52 Abs. 50a Satz 1, 4 und 6 EStG) */
function eigenesRecht(p: AvPersonenangaben, w: Wissen): AvRecht {
  return p.erklaerungNeuesRecht || p.vertraege.some((v) => jahrVon(v.abgeschlossen) >= neuesRechtAb(w)) ? "neu" : "alt";
}

/** Ein mittelbar Berechtigter folgt dem neuen Recht des Partners (§ 52 Abs. 50a Satz 8 EStG). */
export function rechtVon(p: AvPersonenangaben, alle: readonly AvPersonenangaben[], w: Wissen): AvRecht {
  const partner = alle.find((x) => x !== p);
  return p.berechtigung === "mittelbar" && partner && eigenesRecht(partner, w) === "neu" ? "neu" : eigenesRecht(p, w);
}

function lesePerson(l: HoldingLeser, jahr: number, w: Wissen): AvPersonenangaben {
  const p: AvPersonenangaben = {
    name: l.text("name"), geburtstag: l.tag("geburtstag"), berechtigung: l.auswahl("berechtigung", AV_BERECHTIGUNGEN),
    vertraege: l.liste("vertraege", (v) => {
      const vertrag = { abgeschlossen: v.tag("abgeschlossen"), beitrag: v.positiv("beitrag") };
      if (jahrVon(vertrag.abgeschlossen) > jahr) v.melde(`Der Vertrag ist von ${jahrVon(vertrag.abgeschlossen)}, die Datei ist für ${jahr}.`);
      return vertrag;
    }),
    einnahmenVorjahr: null, bonusSchonErhalten: l.antwort("bonusSchonErhalten"), erklaerungNeuesRecht: l.antwort("erklaerungNeuesRecht"),
  };
  if (!l.hat("einnahmenVorjahr")) l.melde("„einnahmenVorjahr“ fehlt. Bei neuem Recht, „mittelbar“ und „keine“ gehört null hinein.");
  else if (l.roh("einnahmenVorjahr") !== null) {
    const e = l.abschnitt("einnahmenVorjahr");
    p.einnahmenVorjahr = { rentenversicherung: e.positiv("rentenversicherung"), besoldung: e.positiv("besoldung") };
    e.unbekannteFelder();
  }
  if (KEINE_ZULAGE_HIER.includes(p.name)) l.melde(`„${p.name}“ geht nicht als Name, das Wort hat bei den Kindern eine eigene Bedeutung.`);
  if (jahrVon(p.geburtstag) > jahr) l.melde(`„geburtstag“ liegt nach ${jahr}.`);
  if (p.erklaerungNeuesRecht && jahr < neuesRechtAb(w)) l.melde("„erklaerungNeuesRecht“ gibt es erst ab 2027. Für dieses Jahr gilt altes Recht.");
  if (p.erklaerungNeuesRecht && p.vertraege.length === 0) l.melde("„erklaerungNeuesRecht“ passt nicht: Ohne Vertrag gibt es nichts zu erklären.");
  if (p.berechtigung === "keine" && p.vertraege.length > 0) l.melde("Bei „keine“ gibt es weder Zulage noch Abzug. Lass „vertraege“ leer oder prüf die Berechtigung bei der Deutschen Rentenversicherung.");
  return p;
}

/** Regeln, die vom Recht und vom Partner abhängen */
function pruefePerson(p: AvPersonenangaben, a: AnlageAvAngaben, w: Wissen, melde: (text: string) => void): void {
  const recht = rechtVon(p, a.personen, w);
  const partner = a.personen.find((x) => x !== p);
  const gezahlt = p.vertraege.reduce((s, v) => s + v.beitrag, 0);
  if (unmittelbar(p) && p.vertraege.length > 0) {
    if (recht === "alt" && (p.berechtigung === "selbststaendig" || p.berechtigung === "versorgungswerk")) {
      melde(`Selbständige und Mitglieder eines Versorgungswerks sind nach altem Recht nicht selbst gefördert. Erst ab 2027 und nur mit einem neuen Vertrag oder nach einer Erklärung an den Anbieter gehören sie dazu (§ 10a Abs. 1 Satz 5, § 52 Abs. 50a EStG). Ist der Partner gefördert, kommt „mittelbar“ in Frage.`);
    }
    if (recht === "neu" && (p.berechtigung === "selbststaendig" || p.berechtigung === "versorgungswerk") && vollendetZuBeginn(p.geburtstag, a.jahr + 1) >= ladeWissen("altersvorsorgedepot", a.jahr).wert("foerderungSelbststaendigeBis")) {
      melde("Selbständige und Mitglieder eines Versorgungswerks sind nur vor dem 67. Geburtstag gefördert (§ 10a Abs. 1 Satz 5 EStG). Was im Jahr dieses Geburtstags gilt, ist offen. Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.");
    }
  }
  const mitEinnahmen = unmittelbar(p) && recht === "alt" && p.vertraege.length > 0;
  if (mitEinnahmen && p.einnahmenVorjahr === null) melde(`„einnahmenVorjahr“ fehlt: die Einnahmen aus ${a.jahr - 1}. Davon hängt der nötige Beitrag ab.`);
  if (!mitEinnahmen && p.einnahmenVorjahr !== null) melde("„einnahmenVorjahr“ zählt nur bei eigener Förderung mit einem Vertrag nach altem Recht. Hier gehört null hinein.");
  if (recht === "neu") {
    if (p.vertraege.filter((v) => v.beitrag > 0).length > 2 || p.vertraege.filter((v) => jahrVon(v.abgeschlossen) >= neuesRechtAb(w)).length > 2) melde("Mehr als zwei Verträge nach neuem Recht werden nicht unterstützt. Ab dem dritten neuen Vertrag gibt es keine Förderung (§ 82 Abs. 5 EStG). Bitte an eine Steuerberatung wenden.");
  }
  if (p.berechtigung !== "mittelbar") return;
  const mindestens = w.wert(recht === "neu" ? "mittelbarMindestensNeu" : "mittelbarMindestens");
  if (!partner || !unmittelbar(partner)) return melde("„mittelbar“ geht nur, wenn genau der andere Partner selbst gefördert ist (§ 79 Satz 2 EStG).");
  if (partner.vertraege.length === 0) melde(`„mittelbar“ geht nur, wenn auch „${partner.name}“ einen eigenen geförderten Vertrag hat (BMF-Schreiben vom 05.10.2023, Rn. 27).`);
  if (p.vertraege.length !== 1) melde(p.vertraege.length === 0 ? "Ohne eigenen Vertrag gibt es keine mittelbare Förderung. Nimm „keine“." : "Bei „mittelbar“ gibt es die Zulage nur für einen Vertrag (§ 87 Abs. 2 EStG). Mehrere werden nicht unterstützt.");
  else if (gezahlt < mindestens) melde(`Wer nur mittelbar gefördert ist, muss im Jahr mindestens ${alsText(mindestens)} selbst einzahlen (§ 79 Satz 2 Nr. 4 EStG). Darunter gibt es keine Zulage. Dann gehört „keine“ und eine leere Vertragsliste hinein.`);
  if (recht === "neu" && eigenesRecht(partner, w) === "alt") melde(`„${p.name}“ bekommt hier keine Zulage: Für „${p.name}“ gilt neues Recht, für „${partner.name}“ noch altes (§ 90 Abs. 2 Satz 7 EStG). Anders ist es, wenn „${partner.name}“ dem Anbieter erklärt, dass neues Recht gelten soll. Dann gilt es für beide, und ein Weg zurück ist nicht vorgesehen (§ 52 Abs. 50a EStG). Ohne diese Erklärung wird der Fall nicht unterstützt. Bitte an die Zulagenstelle oder eine Steuerberatung wenden.`);
  const gezahltPartner = partner.vertraege.reduce((s, v) => s + v.beitrag, 0);
  if (recht === "neu" && gezahltPartner < ladeWissen("altersvorsorgedepot", a.jahr).wert("mindesteigenbeitrag")) melde(`„${partner.name}“ zahlt weniger als den Mindesteigenbeitrag von ${alsText(ladeWissen("altersvorsorgedepot", a.jahr).wert("mindesteigenbeitrag"))}. Was dann für den mittelbar Berechtigten gilt, ist offen. Das wird nicht unterstützt.`);
}

export function leseAnlageAv(json: string): AnlageAvAngaben {
  const roh = leseJson(json);
  if (!istObjekt(roh)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt enthalten.");
  if (roh["format"] !== ANLAGE_AV_FORMAT) throw new SteuernFehler(`Unbekanntes Format. Erwartet wird "format": "${ANLAGE_AV_FORMAT}".`);
  const fehler: string[] = [];
  const kopf = new HoldingLeser(roh, "Anlage AV", fehler);
  kopf.roh("format");
  const jahr = kopf.roh("jahr");
  if (typeof jahr !== "number") throw new SteuernFehler("„jahr“ fehlt oder ist keine Zahl.");
  const w = ladeWissen("anlage-av", jahr);

  const ausschluss = kopf.abschnitt("ausschluss");
  for (const [feld, text] of Object.entries(ANLAGE_AV_AUSSCHLUESSE)) {
    if (ausschluss.antwort(feld)) ausschluss.melde(`„${feld}“: ${text} Das wird nicht unterstützt. Bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.`);
  }
  ausschluss.unbekannteFelder();

  if (!kopf.hat("zuVersteuerndesEinkommen")) kopf.melde("„zuVersteuerndesEinkommen“ fehlt. Ohne Vergleich gehört null hinein.");
  const angaben: AnlageAvAngaben = {
    jahr,
    veranlagung: kopf.auswahl("veranlagung", ["einzeln", "zusammen"] as const),
    zuVersteuerndesEinkommen: kopf.roh("zuVersteuerndesEinkommen") === null ? null : kopf.betragOderNull("zuVersteuerndesEinkommen"),
    personen: kopf.liste("personen", (l) => lesePerson(l, jahr, w)),
    kinder: kopf.liste("kinder", (l) => {
      const k = { name: l.text("name"), geboren: l.tag("geboren"), zulage: l.text("zulage") };
      if (jahrVon(k.geboren) > jahr) l.melde(`„geboren“ liegt nach ${jahr}.`);
      return k;
    }),
  };
  kopf.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);

  const { personen, kinder } = angaben;
  const soll = angaben.veranlagung === "zusammen" ? 2 : 1;
  if (personen.length !== soll) fehler.push(`Bei „veranlagung“ „${angaben.veranlagung}“ ${soll === 1 ? "gehört genau eine Person" : "gehören genau zwei Personen"} unter „personen“, auch wenn nur eine einen Vertrag hat.`);
  if (new Set(personen.map((p) => p.name)).size !== personen.length) fehler.push("personen: Beide haben denselben Namen. Bitte unterscheidbar machen.");
  if (new Set(kinder.map((k) => k.name)).size !== kinder.length) fehler.push("kinder: Ein Name steht mehrfach in der Liste. Jedes Kind zählt einmal.");
  if (fehler.length === 0) for (const p of personen) pruefePerson(p, angaben, w, (text) => fehler.push(`${p.name}: ${text}`));
  for (const k of kinder) {
    if (KEINE_ZULAGE_HIER.includes(k.zulage)) continue;
    const p = personen.find((x) => x.name === k.zulage);
    if (!p) fehler.push(`kinder, ${k.name}: „zulage“ muss der Name einer Person aus dieser Datei sein, „andere“ oder „keine“.`);
    else if (p.vertraege.length === 0) fehler.push(`kinder, ${k.name}: „${p.name}“ hat keinen Vertrag, für das Kind gibt es so keine Zulage. Nimm „keine“. Ein Paar kann gemeinsam beantragen, dass der andere Elternteil die Kinderzulage bekommt (§ 85 Abs. 2 EStG). Ist das geschehen, trag dessen Namen ein.`);
  }
  if (personen.every((p) => p.vertraege.length === 0)) fehler.push("Anlage AV: Es fehlt ein Vertrag. Ohne Vertrag brauchst du diese Datei nicht.");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return angaben;
}
