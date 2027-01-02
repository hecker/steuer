import { istVermietung } from "../buchungen/bereich.ts";
import type { Anlage, Ausgabe, Buchhaltung } from "../buchungen/format.ts";
import { abziehbareVorsteuer } from "../buchungen/gemischt.ts";
import { jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import type { Betriebsfahrzeug, Fahrzeug, Firmenwagen } from "./format.ts";
import { betrieblich, hinweisTanken, pruefePrivatkosten } from "./privatauto.ts";
import { betriebsfahrzeuge, einsatz, einsatzIm, teiler, zaehleMonate } from "./monate.ts";
import { pruefeFirmenwagen } from "./ueberlassung.ts";

/** Nur für Autos. Diese Kosten brauchen immer ein Fahrzeug. */
const NUR_KFZ: ReadonlySet<string> = new Set(["kfzLeasing", "kfzSteuernVersicherung"]);
/** Kosten eines Autos, die sich einem Fahrzeug zuordnen lassen */
const KFZ_KOSTEN: ReadonlySet<string> = new Set([...NUR_KFZ, "fahrtkosten", "schuldzinsenAnlage"]);

export function pruefeFahrzeuge(b: Buchhaltung, fehler: string[], hinweise: string[]): void {
  const fahrzeuge = b.fahrzeuge ?? [];
  const { firma, buchungen, jahr } = b;
  const kosten = buchungen.filter((x): x is Ausgabe | Anlage => (x.art === "ausgabe" && (NUR_KFZ.has(x.kategorie) || !!x.fahrzeug || !!x.privatauto)) || (x.art === "anlage" && (x.gruppe === "kfz" || !!x.fahrzeug)));
  hinweise.push(...hinweisTanken(b));
  if (fahrzeuge.length === 0 && kosten.length === 0) return;

  if (firma.rechtsform === "gbr") {
    fehler.push("Autos werden bei einer GbR nicht unterstützt. Die private Nutzung betrifft einzelne Beteiligte. Bitte an eine Steuerberatung wenden.");
    return;
  }
  if (firma.rechtsform === "ug" || firma.rechtsform === "gmbh") {
    if (fahrzeuge.length > 0) pruefeKosten(b, kosten, fehler);
    pruefeFirmenwagen(b, kosten, fehler, hinweise);
    return;
  }
  pruefeKosten(b, kosten, fehler);
  const w = ladeWissen("fahrzeug", jahr);
  for (const f of fahrzeuge) {
    const melde = (text: string): void => void fehler.push(`Fahrzeug „${f.id}“: ${text}`);
    if (f.zuordnung === "ueberlassen") {
      melde("Ein Auto für eine angestellte Person („zuordnung“: „ueberlassen“) wird nur bei UG und GmbH unterstützt. Fährst du es selbst, ist es „betrieb“ oder „privat“.");
      continue;
    }
    pruefeKilometer(f, melde);
    const eigene = kosten.filter((x) => x.fahrzeug === f.id);
    if (f.zuordnung === "betrieb") pruefeBetriebsfahrzeug(b, f, eigene, melde, hinweise);
    else {
      const p = w.wert("pflichtAnteil");
      if (betrieblich(f.kilometer) * 100 > p * f.kilometer.gesamt) melde(`Es wird zu mehr als ${p} % für den Betrieb gefahren. Dann gehört es zum Betrieb („zuordnung“: „betrieb“) und darf nicht privat bleiben. War es bisher privat, ist das eine Einlage. Sie wird nicht unterstützt.`);
      pruefePrivatkosten(b, f, eigene, fehler, hinweise);
      hinweise.push(`„${f.id}“ bleibt privat. Betriebliche Fahrten gehören als Buchung „kilometer“ in die Datei, ohne die Wege zwischen Wohnung und Betrieb. Die rechnet das Programm aus „wege“.`);
    }
  }
  if (fehler.length > 0) return;
  // Die Umsatzsteuer hängt nicht an diesen Kilometern. Nur die EÜR bricht damit ab.
  const zuViel = zuVieleKilometer(b);
  if (zuViel) hinweise.push(`${zuViel} Die Umsatzsteuer ändert sich dadurch nicht, die EÜR bricht damit ab.`);

  const wahl = zaehleMonate(b);
  fehler.push(...wahl.fehler);
  hinweise.push(...wahl.hinweise);
  pruefeWegeZugleich(b, wahl.monate, fehler, hinweise);
  const ohne = buchungen.filter((x) => x.art === "ausgabe" && x.kategorie === "fahrtkosten" && !x.fahrzeug && !istVermietung(x));
  if (betriebsfahrzeuge(b).length > 0 && ohne.length > 0) hinweise.push(`Gehören diese Fahrtkosten zu einem Auto des Betriebs, z. B. Tanken, Strom oder Werkstatt? Dann trag dort „fahrzeug“ ein: ${ohne.map((x) => `„${x.id}“`).join(", ")}. Bei Bahn, Flug und Taxi ist nichts zu tun.`);
  if (betriebsfahrzeuge(b).length > 0 && buchungen.some((x) => x.art === "kilometer")) hinweise.push("Die Buchung „kilometer“ gilt nur für Fahrten mit einem privaten Auto. Beim Auto des Betriebs zählen die echten Kosten.");
}

function pruefeKosten(b: Buchhaltung, kosten: readonly (Ausgabe | Anlage)[], fehler: string[]): void {
  for (const x of kosten) {
    const melde = (text: string): void => void fehler.push(`Buchung „${x.id}“: ${text}`);
    if (!x.fahrzeug) {
      melde("„fahrzeug“ fehlt. Trag die „id“ des Autos aus dem Abschnitt „fahrzeuge“ ein.");
      continue;
    }
    if (!(b.fahrzeuge ?? []).some((f) => f.id === x.fahrzeug)) melde(`Das Fahrzeug „${x.fahrzeug}“ steht nicht im Abschnitt „fahrzeuge“.`);
    if (x.art === "ausgabe" && !KFZ_KOSTEN.has(x.kategorie)) melde(`„fahrzeug“ passt nicht zur Kategorie „${x.kategorie}“. Tanken, Strom, Reparatur und Parken sind „fahrtkosten“, dazu gibt es „kfzSteuernVersicherung“, „kfzLeasing“ und „schuldzinsenAnlage“.`);
    if (x.art === "anlage" && x.gruppe !== "kfz") melde("Ein Auto braucht „gruppe“: „kfz“.");
    if (x.gemischteNutzung) melde("Bei Autos gibt es kein „gemischteNutzung“. Die private Nutzung steht im Abschnitt „fahrzeuge“.");
    if (x.art === "anlage" && x.abschreibung !== "linear") melde("Bei Autos wird nur „linear“ unterstützt.");
    if (!["inland-19", "inland-7", "ohne-umsatzsteuer"].includes(x.steuerfall)) melde("Autos und Autokosten mit § 13b-Steuer oder aus dem EU-Ausland werden nicht unterstützt. Steht auf einer Tankrechnung aus dem Ausland nur ausländische Steuer, passt „ohne-umsatzsteuer“.");
  }
}

function pruefeKilometer(f: Exclude<Fahrzeug, Firmenwagen>, melde: (text: string) => void): void {
  const { kilometer: k, wege } = f;
  if (!k || !wege) return;
  const mindestens = 2 * wege.entfernung * wege.tage;
  const da = k.wege ?? betrieblich(k);
  if (da < mindestens) melde(`${wege.tage} Tage mit ${wege.entfernung} km hin und zurück sind ${mindestens} km. In „kilometer“ stehen dafür nur ${da} km. Bitte prüfen. Tage mit nur einer Strecke werden nicht unterstützt.`);
}

/** Die Buchungen „kilometer“ nennen kein Auto. Zusammen dürfen sie nicht mehr sein, als alle privaten Autos der Datei hergeben. */
export function zuVieleKilometer(b: Buchhaltung): string | null {
  const eigene = (b.fahrzeuge ?? []).filter((f) => f.zuordnung === "privat");
  if (eigene.length === 0) return null;
  const gebucht = b.buchungen.reduce((summe, x) => summe + (x.art === "kilometer" ? x.kilometer : 0), 0);
  const fahrten = eigene.reduce((summe, f) => summe + betrieblich(f.kilometer), 0);
  const wege = eigene.reduce((summe, f) => summe + (f.wege ? 2 * f.wege.entfernung * f.wege.tage : 0), 0);
  if (gebucht <= fahrten - wege) return null;
  return `Gebucht sind ${gebucht} „kilometer“, möglich sind höchstens ${fahrten - wege}: ${fahrten} km für den Betrieb laut „fahrzeuge“${wege > 0 ? `, minus ${wege} km Wege zwischen Wohnung und Betrieb. Für die Wege zählt schon die Entfernungspauschale` : ""}. Bitte beide Angaben prüfen. Einzeln aufgerundete Fahrten können zusammen zu viel sein. Fährst du noch mit einem anderen privaten Auto, trag es auch unter „fahrzeuge“ ein.`;
}

function pruefeBetriebsfahrzeug(b: Buchhaltung, f: Betriebsfahrzeug, eigene: readonly (Ausgabe | Anlage)[], melde: (text: string) => void, hinweise: string[]): void {
  const { jahr, firma } = b;
  const w = ladeWissen("fahrzeug", jahr);
  const falsch = eigene.filter((x) => x.art === "ausgabe" && x.privatauto);
  if (falsch.length > 0) melde(`„privatauto“ gibt es nur bei einem privaten Auto, dieses gehört zum Betrieb: ${falsch.map((x) => `„${x.id}“`).join(", ")}.`);
  const hinweis = (text: string): void => void hinweise.push(`„${f.id}“: ${text}`);
  const anlagen = eigene.filter((x): x is Anlage => x.art === "anlage");
  const leasingraten = eigene.filter((x) => x.art === "ausgabe" && x.kategorie === "kfzLeasing");
  if (f.listenpreis === 0) melde("„listenpreis“ muss größer als 0,00 sein.");
  if (f.leasing && anlagen.length > 0) melde("Es ist zugleich geleast und gekauft. Hast du es nach dem Leasing gekauft, leg dafür ein zweites Fahrzeug an.");
  if (!f.leasing && anlagen.length !== 1) melde(anlagen.length === 0 ? "Es fehlt der Kauf als „anlage“ mit „gruppe“: „kfz“ oder der Abschnitt „leasing“." : "Es gehören mehrere Anlagen dazu. Jedes Auto braucht ein eigenes Fahrzeug.");
  if (!f.leasing && leasingraten.length > 0) melde("Es hat Leasingraten, aber der Abschnitt „leasing“ fehlt.");
  const e = einsatz(b, f);
  if (!e) return;

  if (firma.gruendung && e.von < firma.gruendung) melde(`Es gehört seit dem ${tagAlsText(e.von)} dir, die Firma gibt es erst seit dem ${tagAlsText(firma.gruendung)}. Ein privates Auto in den Betrieb einlegen wird nicht unterstützt.`);
  if (firma.ende && jahrVon(firma.ende) === jahr && (e.bis === null || e.bis > firma.ende)) melde(`Die Tätigkeit endet am ${tagAlsText(firma.ende)}, das Auto gehört danach noch zum Betrieb. Trag den Verkauf oder die Entnahme als „abgang“ ein.`);
  const t = teiler(f, e.von, w);
  if (typeof t === "string") melde(t);

  pruefeUmsatzsteuer(b, f, eigene, melde);
  const a = anlagen[0];
  if (a && jahrVon(a.leistungsdatum) === jahr && (a.nutzungsdauerJahre ?? 0) !== w.wert("nutzungsdauerNeuwagen")) {
    hinweis(`Ein neues Auto wird über ${w.wert("nutzungsdauerNeuwagen")} Jahre abgeschrieben (AfA-Tabelle AV, Nr. 4.2.1). Eingetragen sind ${a.nutzungsdauerJahre}. Bei einem gebrauchten Auto zählt, wie lange es noch hält. Heb auf, wie du darauf gekommen bist.`);
  }

  if (!einsatzIm(e, jahr)) {
    if (f.wege) melde(`Es gehört ${jahr} an keinem Tag zum Betrieb. „wege“ muss dann null sein.`);
    return;
  }
  const k = f.kilometer;
  if (!k) {
    melde("„kilometer“ fehlt. Ohne sie lässt sich nicht prüfen, welche Regel gilt.");
    return;
  }
  const [pflicht, wahl] = [w.wert("pflichtAnteil"), w.wert("wahlAnteil")];
  const mehrAls = (p: number): boolean => betrieblich(k) * 100 > p * k.gesamt;
  if (betrieblich(k) * 100 < wahl * k.gesamt) melde(`Es wird zu weniger als ${wahl} % für den Betrieb gefahren. Dann bleibt ein Auto privat. War es früher mehr, wird das nicht unterstützt.`);
  else if (f.privatnutzung === "pauschal" && !mehrAls(pflicht)) melde(`Die 1-%-Regel gibt es nur bei mehr als ${pflicht} % Fahrten für den Betrieb. Hier sind es ${betrieblich(k)} von ${k.gesamt} km. Es bleibt „fahrtenbuch“ oder „anteil“.`);
  else if (f.privatnutzung === "anteil" && mehrAls(pflicht)) melde(`Ein geschätzter Anteil geht nur bis ${pflicht} % Fahrten für den Betrieb. Hier sind es ${betrieblich(k)} von ${k.gesamt} km. Ohne Fahrtenbuch gilt die 1-%-Regel („pauschal“).`);
  if (!mehrAls(pflicht) && jahrVon(e.von) === jahr) hinweis(`Bis ${pflicht} % Fahrten für den Betrieb ist die Zuordnung zum Betrieb freiwillig. Halte sie zeitnah schriftlich fest.`);
  hinweis(f.privatnutzung === "fahrtenbuch"
    ? "Das Fahrtenbuch muss lückenlos und zeitnah geführt sein. Erkennt das Finanzamt es nicht an, gilt die 1-%-Regel."
    : `Der Anteil der Fahrten für den Betrieb muss glaubhaft sein. Oft reichen Aufzeichnungen über etwa drei Monate mit Ziel, Anlass und Kilometern (BMF-Schreiben vom 18.11.2009, Rn. 4 bis 6).`);
  if (f.leasing?.sonderzahlung && (f.privatnutzung !== "pauschal" || f.umsatzsteuerWert === "kilometer")) melde("Eine Sonderzahlung beim Leasing wird nur mit der 1-%-Regel unterstützt, und bei der Umsatzsteuer nur mit „pauschal“ oder „keine“. Geht das bei dir nicht, bitte an eine Steuerberatung wenden.");
  if (k.privat === 0 && f.privatnutzung === "pauschal") hinweis("Auch ohne private Kilometer rechnet die 1-%-Regel eine private Nutzung. Wer nicht privat fährt, muss das belegen, am sichersten mit einem Fahrtenbuch.");
}

function pruefeUmsatzsteuer({ firma }: Buchhaltung, f: Betriebsfahrzeug, eigene: readonly (Ausgabe | Anlage)[], melde: (text: string) => void): void {
  const klein = firma.umsatzsteuer === "kleinunternehmer";
  if (klein && f.umsatzsteuer !== "keine") melde("Kleinunternehmer zahlen auf die private Nutzung keine Umsatzsteuer. Bitte „umsatzsteuer“: „keine“ eintragen.");
  if (klein) return;
  const mit = eigene.filter((x) => abziehbareVorsteuer(firma, x) !== 0);
  const a = eigene.find((x): x is Anlage => x.art === "anlage");
  if (f.umsatzsteuer === "keine") {
    if (mit.length > 0) melde(`Bei „umsatzsteuer“: „keine“ darf es keine Vorsteuer geben. Sie steht hier: ${mit.map((x) => `„${x.id}“`).join(", ")}. Gehört das Auto in der Umsatzsteuer zum Unternehmen, trag „ganz“ ein. Darfst du nie Vorsteuer abziehen, gehört „vorsteuerabzug“: false in die Buchungen. Nur teilweise Zuordnung wird nicht unterstützt.`);
    if (a?.abgang?.art === "verkauf" && a.abgang.steuerfall !== "steuerfrei-ohne-vorsteuer") melde("Der Verkauf kostet meist Umsatzsteuer, auch wenn es beim Kauf keine Vorsteuer gab. Bitte „umsatzsteuer“: „ganz“ eintragen. „keine“ passt nur zu „steuerfrei-ohne-vorsteuer“.");
    return;
  }
  if (f.umsatzsteuerWert !== "pauschal") return;
  if (f.privatnutzung !== "pauschal") melde("„umsatzsteuerWert“: „pauschal“ gibt es nur zusammen mit der 1-%-Regel. Bitte „kilometer“ eintragen (UStAE Abschnitt 15.23 Abs. 5).");
  const ohneVorsteuer = f.leasing ? eigene.filter((x) => x.art === "ausgabe" && x.kategorie === "kfzLeasing") : a ? [a] : [];
  if (ohneVorsteuer.length === 0 || ohneVorsteuer.some((x) => mit.includes(x))) return;
  if (f.leasing?.sonderzahlung) melde("Beim Leasing gab es keine Vorsteuer. Dann zählen für die Umsatzsteuer nur laufende Kosten mit Vorsteuer, nach Kilometern. Zusammen mit einer Sonderzahlung wird das nicht unterstützt. Bitte an eine Steuerberatung wenden.");
  else melde("Beim Kauf oder Leasing gab es keine Vorsteuer. Dann zählen für die Umsatzsteuer nur laufende Kosten mit Vorsteuer. Bitte „umsatzsteuerWert“: „kilometer“ eintragen (UStAE Abschnitt 15.23 Abs. 5 Nr. 4).");
}

function pruefeWegeZugleich(b: Buchhaltung, monate: ReadonlyMap<string, number[]>, fehler: string[], hinweise: string[]): void {
  const alle = betriebsfahrzeuge(b);
  const mitWegen = alle.filter((f) => f.wege);
  for (const [i, f] of mitWegen.entries()) {
    const eigene = monate.get(f.id) ?? [];
    for (const g of mitWegen.slice(i + 1)) {
      if (eigene.some((m) => (monate.get(g.id) ?? []).includes(m))) fehler.push(`fahrzeuge: „${f.id}“ und „${g.id}“ haben zur selben Zeit Wege zum Betrieb. Das wird nicht unterstützt. Ohne Nachweis zählen alle Wege zum Auto mit dem höchsten Listenpreis (BMF-Schreiben vom 18.11.2009, Rn. 12).`);
    }
    if (f.wege?.monate && f.wege.monate > eigene.length) fehler.push(`Fahrzeug „${f.id}“, „wege“: ${f.wege.monate} Monate sind mehr als die ${eigene.length}, die für dieses Auto zählen.`);
    const teurer = alle.filter((g) => g !== f && g.listenpreis > f.listenpreis && eigene.some((m) => (monate.get(g.id) ?? []).includes(m)));
    if (teurer.length > 0) hinweise.push(`„${f.id}“ fährt die Wege zum Betrieb, obwohl ${teurer.map((g) => `„${g.id}“`).join(", ")} einen höheren Listenpreis hat. Kannst du das nicht belegen, zählt das teurere Auto (BMF-Schreiben vom 18.11.2009, Rn. 12).`);
  }
}
