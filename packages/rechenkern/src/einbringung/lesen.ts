import { ANTWORTEN } from "../anteilstausch/format.ts";
import { leseNachweis, zeitangabe } from "../anteilstausch/lesen.ts";
import { nachweisfristen } from "../anteilstausch/sperrfrist.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, plusMonate, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsText, summe } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  type Betriebseinbringung, DINGARTEN, type Ding, EINBRINGUNGSWEGE, EINBRINGUNG_AUSSCHLUESSE, EINBRINGUNG_FORMAT, type EinbringungAusschluss, type Einbringungsdatei,
  type Einzeln, SCHULDARTEN, type Steuerangaben, UEBERTRAGUNGSWEGE, type Uebertragung,
} from "./format.ts";

const oderNull = <T>(l: HoldingLeser, feld: string, lies: (a: HoldingLeser) => T): T | null => {
  if (!l.hat(feld)) l.melde(`„${feld}“ fehlt. Gibt es das nicht, trag null ein.`);
  if (!l.hat(feld) || l.roh(feld) === null) return null;
  const a = l.abschnitt(feld);
  const wert = lies(a);
  a.unbekannteFelder();
  return wert;
};

function wertOderNull(l: HoldingLeser, feld: string): number | null {
  if (!l.hat(feld)) l.melde(`Das Feld „${feld}“ fehlt. Kennst du den Wert nicht, null eintragen. Das Programm schätzt ihn nie.`);
  return !l.hat(feld) || l.roh(feld) === null ? null : l.positiv(feld);
}

function leseDing(l: HoldingLeser): Ding {
  const ding = { name: l.text("name"), art: l.auswahl("art", DINGARTEN), buchwert: l.positiv("buchwert"), wert: wertOderNull(l, "wert"), wesentlich: l.auswahl("wesentlich", ANTWORTEN) };
  if (ding.art === "selbst-geschaffen" && ding.buchwert !== 0) l.melde("Selbst Geschaffenes ohne Körper hat keinen Buchwert (§ 5 Abs. 2 EStG). Trag bei „buchwert“ 0,00 ein. Gekaufte Software, Domains und Marken sind „anlage“.");
  if (ding.art === "geld" && ding.wert !== null && ding.wert !== ding.buchwert) l.melde("Bei Geld sind „buchwert“ und „wert“ gleich.");
  return ding;
}

function leseEinbringung(l: HoldingLeser): Betriebseinbringung {
  const weg = l.auswahl("weg", EINBRINGUNGSWEGE);
  const stichtag = l.tag("stichtag");
  const vertragAm = l.tag("vertragAm");
  const uebergangAm = l.tag("uebergangAm");
  const neueGmbh = weg === "sachgruendung" || (weg !== "sachkapitalerhoehung" && l.antwort("neueGmbh"));
  const e = {
    weg, stichtag, vertragAm, uebergangAm, anmeldungAm: weg === "ausgliederung" ? l.tag("anmeldungAm") : null,
    neueAnteile: l.groesserNull("neueAnteile"), bareinlage: weg === "aufgeld" ? l.groesserNull("bareinlage") : 0, neueGmbh, alteAnteile: neueGmbh ? 0 : l.groesserNull("alteAnteile"),
    wertBetrieb: wertOderNull(l, "wertBetrieb"), kosten: l.positiv("kosten"), sonstigeGegenleistung: l.positiv("sonstigeGegenleistung"),
    entnahmen: l.positiv("entnahmen"), einlagen: l.positiv("einlagen"), bleibt: l.liste("bleibt", (b) => b.text("name")),
    antragGestellt: zeitangabe(l, "antragGestellt"), schlussbilanzAbgegeben: zeitangabe(l, "schlussbilanzAbgegeben"), nachweise: l.liste("nachweise", leseNachweis),
  };
  if (weg === "aufgeld") l.nur("imSelbenSchritt", true, "Der Betrieb muss im selben Schritt wie die Bareinlage als Aufgeld zugesagt werden, also in der Gründung oder im Beschluss über die Kapitalerhöhung (Umwandlungssteuererlass Rn. 01.44). Sonst gibt es für den Betrieb keine neuen Anteile und keinen Buchwert. Lass das prüfen, bevor du unterschreibst.");
  if (weg === "ausgliederung") l.nur("imHandelsregister", true, "Ausgliedern darf nur, wer als Einzelkaufmann im Handelsregister steht (§ 152 UmwG). Lass dich dort zuerst eintragen oder nimm einen anderen Weg.");
  return e;
}

const leseUebertragung = (l: HoldingLeser): Uebertragung => {
  const weg = l.auswahl("weg", UEBERTRAGUNGSWEGE);
  return { ding: l.text("ding"), weg, preis: weg === "verkauf" ? l.groesserNull("preis") : 0, inDreiJahren: weg === "ueberlassen" ? "nein" : l.auswahl("inDreiJahren", ANTWORTEN) };
};

function tagOderNull(l: HoldingLeser, feld: string): Tag | null {
  if (!l.hat(feld)) l.melde(`Das Feld „${feld}“ fehlt: der Tag beim Notariat, wenn die GmbH oder UG neu gegründet wird. Gibt es sie schon oder steht der Tag nicht fest: null eintragen.`);
  return !l.hat(feld) || l.roh(feld) === null ? null : l.tag(feld);
}

function einkommenOderNull(l: HoldingLeser): number | null {
  if (!l.hat("einkommen")) l.melde("Das Feld „einkommen“ fehlt: das zu versteuernde Einkommen in diesem Jahr ohne den Wechsel. Noch nicht bekannt: null eintragen.");
  return !l.hat("einkommen") || l.roh("einkommen") === null ? null : l.positiv("einkommen");
}

const leseEinzeln = (l: HoldingLeser): Einzeln => ({ am: l.tag("am"), gruendungAm: tagOderNull(l, "gruendungAm"), uebertragungen: l.liste("uebertragungen", leseUebertragung), gleicheKunden: l.auswahl("gleicheKunden", ANTWORTEN), einkommen: einkommenOderNull(l) });

const leseSteuer = (l: HoldingLeser): Steuerangaben => ({
  einkommen: l.positiv("einkommen"), zusammen: l.antwort("zusammen"), geburtstag: l.tag("geburtstag"), dauerndBerufsunfaehig: l.antwort("dauerndBerufsunfaehig"),
  freibetragGenutzt: l.antwort("freibetragGenutzt"), ermaessigterSatzGenutzt: l.antwort("ermaessigterSatzGenutzt"),
});

/** Was mit dem Betrieb übergeht */
export const mitgegeben = (d: Einbringungsdatei, e: Betriebseinbringung): Ding[] => d.dinge.filter((x) => !e.bleibt.includes(x.name));
export const buchwertDesBetriebs = (d: Einbringungsdatei, e: Betriebseinbringung): number => summe(mitgegeben(d, e).map((x) => x.buchwert)) - summe(d.schulden.map((s) => s.betrag));

const WESENTLICH_FEHLT = "ist wesentlich und soll bei dir bleiben. Dann geht nicht der ganze Betrieb über, und der Buchwert ist für alles ausgeschlossen (Umwandlungssteuererlass Rn. 20.06 und 20.07). Es der GmbH nur zu vermieten reicht nicht. Gib es mit, oder lass den Fall von einer Steuerberatung lösen.";

/** Angaben, mit denen der ganze Betrieb nicht nach § 20 UmwStG übergehen kann */
function pruefeEinbringung(d: Einbringungsdatei, e: Betriebseinbringung, heute: Tag, wissen: Wissen): string[] {
  const fehler: string[] = [];
  const nenne = tagAlsText;
  if (d.rechtsform === "ug") fehler.push(`${wissen.datei.werte["ugOhneSachen"]?.text}. Dann trag "rechtsform": "gmbh" und "weg": "sachkapitalerhoehung" ein. Ob der Betrieb als Aufgeld in eine UG gehen kann, ist für uns nicht amtlich belegt. Für eine neue UG setz „einbringung“ auf null.`);
  for (const name of e.bleibt) {
    const ding = d.dinge.find((x) => x.name === name);
    if (!ding) fehler.push(`„bleibt“: „${name}“ steht nicht unter „dinge“.`);
    else if (ding.wesentlich === "ja") fehler.push(`„${name}“ ${WESENTLICH_FEHLT}`);
    else if (ding.art === "kunden" || ding.art === "forderung" || ding.art === "erstattung" || ding.art === "vorausbezahlt") fehler.push(`„${name}“ kann hier nicht bei dir bleiben. Kunden und offene Beträge, die zurückbleiben, rechnet das Programm nicht. Klär das mit einer Steuerberatung.`);
  }
  if (jahrVon(e.vertragAm) < wissen.wert("ersterVertrag")) fehler.push(`Verträge vor ${wissen.wert("ersterVertrag")} werden nicht unterstützt, damals galten andere Regeln.`);
  if (e.stichtag > e.uebergangAm) fehler.push(`Der Stichtag (${nenne(e.stichtag)}) liegt nach dem Übergang (${nenne(e.uebergangAm)}). Er kann höchstens derselbe Tag sein.`);
  if (e.weg !== "ausgliederung" && e.stichtag < e.uebergangAm && e.stichtag > e.vertragAm) fehler.push(`Der Stichtag (${nenne(e.stichtag)}) liegt nach dem Vertrag und vor dem Übergang. Zurückbeziehen lässt sich nur auf einen Tag vor dem Vertrag. Trag als Stichtag den Tag des Übergangs ein.`);
  const spaetestens = plusMonate(e.stichtag, wissen.wert("rueckwirkungMonate"));
  const grenze = `höchstens ${wissen.wert("rueckwirkungMonate")} Monate nach dem Stichtag ${nenne(e.stichtag)} liegen, also bis ${nenne(spaetestens)} (§ 20 Abs. 6 UmwStG). Nimm einen späteren Stichtag`;
  if (e.anmeldungAm !== null) {
    if (e.anmeldungAm < e.vertragAm) fehler.push("Die Anmeldung zum Handelsregister liegt vor dem Vertrag.");
    if (e.anmeldungAm > spaetestens) fehler.push(`Die Anmeldung zum Handelsregister (${nenne(e.anmeldungAm)}) muss ${grenze}.`);
  } else {
    if (e.vertragAm > spaetestens) fehler.push(`Der Vertrag (${nenne(e.vertragAm)}) muss ${grenze}.`);
    if (e.uebergangAm > spaetestens) fehler.push(`Der Übergang (${nenne(e.uebergangAm)}) muss ${grenze}.`);
  }
  if (e.stichtag === e.uebergangAm && e.entnahmen + e.einlagen > 0) fehler.push("„entnahmen“ und „einlagen“ gibt es nur zwischen Stichtag und Übergang. Bei dir ist das derselbe Tag.");
  for (const [name, t] of [["antragGestellt", e.antragGestellt], ["schlussbilanzAbgegeben", e.schlussbilanzAbgegeben]] as const) {
    if (t !== null && t !== "unklar" && t > heute) fehler.push(`„${name}“ liegt in der Zukunft (${nenne(t)}). Noch nicht geschehen: null eintragen.`);
  }
  const abgegeben = e.schlussbilanzAbgegeben;
  if (abgegeben !== null && abgegeben !== "unklar" && e.antragGestellt !== "unklar" && (e.antragGestellt === null || e.antragGestellt > abgegeben)) {
    fehler.push("Der Antrag auf den Buchwert kam nicht spätestens mit der ersten Steuerbilanz der GmbH (§ 20 Abs. 2 Satz 3 UmwStG). Dann gilt der volle Wert. Hol dir jetzt Hilfe, das Programm rechnet hier nicht weiter.");
  }
  const buchwert = buchwertDesBetriebs(d, e);
  const werte = mitgegeben(d, e).map((x) => x.wert ?? 0);
  const einzelwerte = summe(werte) - summe(d.schulden.map((s) => s.betrag));
  if (e.wertBetrieb !== null) {
    if (e.wertBetrieb < einzelwerte) fehler.push(`„wertBetrieb“ (${alsText(e.wertBetrieb)}) ist kleiner als die Einzelwerte minus Schulden (${alsText(einzelwerte)}). Das ist die Untergrenze (§ 11 Abs. 2 Satz 3 BewG). Klär die Bewertung.`);
    if (e.wertBetrieb < buchwert) fehler.push(`Der Betrieb ist weniger wert (${alsText(e.wertBetrieb)}) als sein Buchwert (${alsText(buchwert)}). Dann ist der Buchwert nicht möglich. Dieser Fall wird nicht unterstützt.`);
    if (e.wertBetrieb === 0) fehler.push("Ein Betrieb ohne Wert kann keine Einlage sein. Dieser Fall wird nicht unterstützt.");
    if (e.weg !== "aufgeld" && e.wertBetrieb - e.sonstigeGegenleistung < e.neueAnteile) fehler.push(`Der Betrieb bringt nach Abzug der Gegenleistung ${alsText(e.wertBetrieb - e.sonstigeGegenleistung)} ein, die neuen Anteile haben aber einen Nennbetrag von ${alsText(e.neueAnteile)}. Den Unterschied müsstest du in Geld einzahlen (§ 9 GmbHG). Senk den Nennbetrag oder klär das mit dem Notariat.`);
    if (e.sonstigeGegenleistung >= e.wertBetrieb) fehler.push("Die Gegenleistung ist mindestens so hoch wie der Wert des Betriebs. Das ist ein Verkauf und keine Einbringung gegen Anteile.");
  }
  const mindestens = wissen.wert("mindestkapital");
  if (e.neueAnteile + e.alteAnteile < mindestens) fehler.push(e.neueGmbh ? `Eine neue GmbH braucht mindestens ${alsText(mindestens)} Stammkapital (§ 5 Abs. 1 GmbHG).` : `Alte und neue Anteile ergeben zusammen weniger als ${alsText(mindestens)} Stammkapital. So wenig hat nur eine UG, und dort ist diese Einlage nicht möglich oder nicht belegt (§ 5a GmbHG).`);
  if (e.weg === "aufgeld" && e.bareinlage < e.neueAnteile) fehler.push("„bareinlage“ ist kleiner als der Nennbetrag der neuen Anteile. Beim Aufgeld bezahlst du sie ganz mit Geld.");
  const fristen = nachweisfristen(e.stichtag, [], heute, wissen);
  for (const n of e.nachweise) {
    const frist = fristen.find((f) => f.stichtag === n.stichtag)?.frist;
    if (!frist) fehler.push(`Nachweis zum ${nenne(n.stichtag)}: Diesen Stichtag gibt es nicht. Möglich sind ${fristen.map((f) => nenne(f.stichtag)).join(", ")}.`);
    if (e.nachweise.filter((x) => x.stichtag === n.stichtag).length > 1) fehler.push(`Nachweis zum ${nenne(n.stichtag)}: Der Stichtag steht mehrfach da.`);
    if (n.eingegangen > heute) fehler.push(`Nachweis zum ${nenne(n.stichtag)}: Der Eingang liegt in der Zukunft. Geplante Nachweise nicht eintragen.`);
  }
  return fehler;
}

function pruefeEinzeln(d: Einbringungsdatei, e: Einzeln): string[] {
  const fehler: string[] = [];
  if (e.gruendungAm !== null && e.gruendungAm > e.am) fehler.push("„gruendungAm“ liegt nach „am“. Vor dem Termin beim Notariat gibt es keine GmbH, die etwas übernehmen kann.");
  for (const u of e.uebertragungen) {
    const ding = d.dinge.find((x) => x.name === u.ding);
    if (!ding) fehler.push(`„uebertragungen“: „${u.ding}“ steht nicht unter „dinge“.`);
    else if (!["anlage", "selbst-geschaffen", "kunden", "ware"].includes(ding.art)) fehler.push(`„${u.ding}“: Einzeln übertragen lassen sich hier nur Geräte, selbst Geschaffenes, Kunden und Ware. Geld, offene Rechnungen und andere Forderungen bleiben im alten Betrieb.`);
    else if (ding.wert !== null && u.preis > ding.wert) fehler.push(`„${u.ding}“: Der Preis (${alsText(u.preis)}) liegt über dem Wert (${alsText(ding.wert)}). Was die GmbH zu viel zahlt, ist eine verdeckte Gewinnausschüttung. Das wird nicht unterstützt.`);
    if (e.uebertragungen.filter((x) => x.ding === u.ding).length > 1) fehler.push(`„${u.ding}“ steht mehrfach unter „uebertragungen“.`);
  }
  return fehler;
}

export function leseEinbringungsdatei(inhalt: string, heute: Tag, wissen: Wissen): Einbringungsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== EINBRINGUNG_FORMAT) throw new SteuernFehler(`„format“ muss "${EINBRINGUNG_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const d: Einbringungsdatei = {
    person: l.text("person"), betrieb: l.text("betrieb"), gesellschaft: l.text("gesellschaft"), rechtsform: l.auswahl("rechtsform", ["gmbh", "ug"]),
    gewinnermittlung: l.auswahl("gewinnermittlung", ["euer", "bilanz"]), beschaeftigte: l.antwort("beschaeftigte"),
    dinge: l.liste("dinge", leseDing),
    schulden: l.liste("schulden", (s) => ({ name: s.text("name"), art: s.auswahl("art", SCHULDARTEN), betrag: s.groesserNull("betrag") })),
    einbringung: oderNull(l, "einbringung", leseEinbringung), einzeln: oderNull(l, "einzeln", leseEinzeln), steuer: oderNull(l, "steuer", leseSteuer),
    holding: oderNull(l, "holding", (h) => ({ name: h.text("name"), am: h.hat("am") && h.roh("am") === null ? null : h.tag("am") })),
  };
  const a = l.abschnitt("ausschluss");
  const gruende: string[] = [];
  for (const frage of Object.keys(EINBRINGUNG_AUSSCHLUESSE) as EinbringungAusschluss[]) if (a.antwort(frage)) gruende.push(`Nicht unterstützt: ${EINBRINGUNG_AUSSCHLUESSE[frage]}`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length + gruende.length > 0) throw new SteuernFehler([...new Set(fehler), ...gruende]);

  const unstimmig: string[] = [];
  if (!d.einbringung && !d.einzeln) unstimmig.push("Füll „einbringung“ oder „einzeln“ aus, oder beides zum Vergleich.");
  if (d.dinge.length === 0) unstimmig.push("Unter „dinge“ steht nichts. Trag alles ein, was zum Betrieb gehört, auch selbst gebaute Software, Domains und Kunden.");
  if (new Set(d.dinge.map((x) => x.name)).size < d.dinge.length) unstimmig.push("Unter „dinge“ steht ein Name zweimal. Jeder braucht einen eigenen.");
  if (d.einbringung) unstimmig.push(...pruefeEinbringung(d, d.einbringung, heute, wissen));
  if (d.einzeln) unstimmig.push(...pruefeEinzeln(d, d.einzeln));
  if (d.steuer && d.steuer.geburtstag > heute) unstimmig.push("„geburtstag“ liegt in der Zukunft.");
  if (d.holding && !d.einbringung) unstimmig.push("„holding“ gibt es nur zusammen mit „einbringung“. Anteile an einer GmbH ohne Sperrfrist prüft der Befehl „anteilstausch“.");
  if (d.holding?.am && d.einbringung && d.holding.am < d.einbringung.uebergangAm) unstimmig.push("Die Anteile können erst in die Holding, wenn der Betrieb in der GmbH ist.");
  if (unstimmig.length > 0) throw new SteuernFehler([...new Set(unstimmig)]);
  return d;
}
