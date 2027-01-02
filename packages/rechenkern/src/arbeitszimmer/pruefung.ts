import type { Buchhaltung, Homeoffice } from "../buchungen/format.ts";
import { abziehbareVorsteuer } from "../buchungen/gemischt.ts";
import { jahrVon, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { alsText } from "../gemeinsam/geld.ts";
import { ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { type Raumausgabe, dasJahr, gesperrteZeiten, istRaumausgabe, qm, schnitt, tageIn, zimmermonate, zuVieleTage } from "./anteil.ts";
import { type Arbeitsraum, type Arbeitszimmer, NACH_VERBRAUCH, NUR_ZIMMER } from "./format.ts";

const BERATUNG = "Bitte an eine Steuerberatung wenden.";
const nenne = (l: readonly { id: string }[]): string => l.map((x) => `„${x.id}“`).join(", ");

export function pruefeArbeitszimmer(b: Buchhaltung, fehler: string[], hinweise: string[]): void {
  const { firma, arbeitszimmer: zimmer } = b;
  const ausgaben = b.buchungen.filter((x) => x.art === "ausgabe" && x.kategorie === "arbeitszimmer");
  const mitRaum = b.buchungen.filter(istRaumausgabe);
  if (!zimmer && ausgaben.length > 0 && firma.rechtsform !== "vermieter") fehler.push(`Zu ${nenne(ausgaben)} fehlt der Abschnitt „arbeitszimmer“ am Anfang der Datei. Er beschreibt das Zimmer, die Flächen und die Zeit.`);
  if ((zimmer || ausgaben.length > 0) && firma.rechtsform === "vermieter") {
    fehler.push("Datei: Ein häusliches Arbeitszimmer gibt es bei „vermieter“ nicht. Für die Verwaltung einer vermieteten Wohnung rechnet das Programm es nicht, weder in der Umsatzsteuer noch in der Anlage V. Willst du nur die Umsatzsteuer der Wohnung rechnen, lass den Abschnitt und diese Buchungen weg. Sonst: " + BERATUNG);
    return;
  }
  if ((zimmer || ausgaben.length > 0) && ["gbr", "ug", "gmbh"].includes(firma.rechtsform)) {
    fehler.push(firma.rechtsform === "gbr" ? `Ein häusliches Arbeitszimmer gehört einzelnen Beteiligten, nicht der GbR. Es wird dort nicht unterstützt. ${BERATUNG}` : `Ein häusliches Arbeitszimmer gibt es nur bei Einzelunternehmen und Freiberuflern. Zahlt die Gesellschaft dir etwas für ein Zimmer, ist das Miete oder Lohn. ${BERATUNG}`);
    return;
  }
  pruefeTage(b, zimmer ?? null, fehler);
  if (!zimmer) return;
  const vorher = fehler.length;
  pruefeRaeume(b, zimmer, mitRaum, fehler);
  for (const x of mitRaum) pruefeAusgabe(b, zimmer, x, fehler, hinweise);
  if (fehler.length > vorher) return;
  if (firma.umsatzsteuer !== "kleinunternehmer" && mitRaum.some((x) => abziehbareVorsteuer(firma, x) !== 0)) hinweise.push("Arbeitszimmer: Die Vorsteuer hängt nicht daran, ob das Zimmer der Mittelpunkt ist oder welche Pauschale du wählst. Es zählt der Anteil, den du für den Betrieb nutzt (UStAE 15.6 Abs. 1). Das Programm rechnet sie nur für die eingetragene Zeit. Nutzt du das Zimmer davor oder danach auch für den Betrieb, fehlt dieser Teil.");
}

/** Hinweise, die nur den Gewinn betreffen. Sie stehen in der EÜR, nicht in der Voranmeldung. */
export function zimmerhinweise(b: Buchhaltung): string[] {
  const { jahr, arbeitszimmer: zimmer } = b;
  const hinweise = b.buchungen.some((x) => x.art === "homeoffice") ? [tagehinweis(b)] : [];
  if (!zimmer) return hinweise;
  const mitRaum = b.buchungen.filter(istRaumausgabe);
  const w = ladeWissen("euer", jahr);
  const privatAbziehbar = w.wert("grundstuecksteilKosten") === 1;
  const eigentumOffen = privatAbziehbar ? [] : zimmer.raeume.filter((r) => r.wohnen === "eigentum" && schnitt(dasJahr(jahr), r) !== null);
  const sicher = `Sicher ist die Tagespauschale: ${alsText(w.wert("homeofficeProTag"))} für jeden Tag, an dem du überwiegend zu Hause arbeitest, höchstens ${alsText(w.wert("homeofficeMax"))}. Sie geht nur, wenn du für dieselbe Zeit weder Kosten noch Jahrespauschale abziehst (BMF-Schreiben vom 15.08.2023, Rn. 39).`;
  hinweise.push("Arbeitszimmer: Es muss in der ganzen eingetragenen Zeit der Mittelpunkt deiner gesamten Arbeit sein, mit Anstellung und allen anderen Tätigkeiten. Es zählt, wo du das machst, was deine Arbeit im Kern ausmacht, nicht nur die Zahl der Stunden (BMF-Schreiben vom 15.08.2023, Rn. 12 bis 16).");
  if (zimmer.abzug === "kosten") {
    hinweise.push("Arbeitszimmer: Die Kosten zählen nur, wenn du sie das Jahr über einzeln und getrennt von den anderen Ausgaben aufzeichnest (§ 4 Abs. 7 EStG). Die Kategorie „arbeitszimmer“ trennt sie. Heb dazu Mietvertrag, Grundriss und Rechnungen auf.");
    hinweise.push("Arbeitszimmer: Das Programm teilt nach Fläche und nach Tagen. Wie ein angefangener Monat genau zu teilen ist, steht in keiner amtlichen Quelle.");
    const pauschale = zimmermonate(zimmer, jahr).size * w.wert("arbeitszimmerJeMonat");
    if (pauschale > 0) hinweise.push(eigentumOffen.length > 0
      ? `Arbeitszimmer: Ob statt der Kosten auch die Jahrespauschale ginge, hier ${alsText(pauschale)}, ist im eigenen Haus ab 2026 ungeklärt (§ 8 Satz 2 EStDV). ${sicher}`
      : `Arbeitszimmer: Statt der Kosten ginge auch die Jahrespauschale, hier ${alsText(pauschale)}. Die Wahl gilt für das ganze Jahr.`);
    for (const r of zimmer.raeume.filter((y) => y.mitmieter !== null && mitRaum.some((x) => x.arbeitszimmer.raum === y.id && x.arbeitszimmer.kosten === "miete"))) {
      hinweise.push(`„${r.id}“: Die Miete schuldet ihr zu zweit. Der Teil für das Zimmer zählt ganz, weil du es allein nutzt, aber höchstens ${w.wert("arbeitszimmerMieteZuZweit")} % der Miete (BMF-Schreiben vom 15.08.2023, Rn. 19; H 4.7 EStH).${r.mitmieter === "partner" ? " Bei unverheirateten Paaren hat der Bundesfinanzhof das noch nicht entschieden. Das Finanzgericht Düsseldorf sieht es so (3 K 2483/20 E), das Finanzamt wollte dort nur die Hälfte davon abziehen. Halte fest, was du zur Miete beiträgst." : ""}`);
    }
    if (mitRaum.length === 0) hinweise.push("Arbeitszimmer: „abzug“ ist „kosten“, es ist aber keine Ausgabe mit der Kategorie „arbeitszimmer“ gebucht.");
  } else if (mitRaum.length > 0) hinweise.push("Arbeitszimmer: Neben der Jahrespauschale zählen die gebuchten Kosten nicht als Ausgabe. Sie stehen nur in der Spalte „nicht abziehbar“. Nötig sind sie, wenn du daraus Vorsteuer abziehst.");
  if (zimmer.auchAndereTaetigkeit) hinweise.push("Arbeitszimmer: Du nutzt es auch für eine andere Tätigkeit. Das Programm zieht hier alles ab. Das darfst du wählen (BMF-Schreiben vom 15.08.2023, Rn. 18). Dann darf das Zimmer bei der anderen Tätigkeit nirgends mehr stehen, auch nicht in der Anlage N.");
  if (zimmer.raeume.some((r) => r.wohnen === "eigentum")) hinweise.push("Arbeitszimmer im eigenen Haus: Gehört es zum Betriebsvermögen, ist ein Gewinn beim Verkauf oder beim Auszug zu versteuern, auch nach mehr als zehn Jahren. Das Programm rechnet nur mit einem Zimmer, das privat bleibt. Das geht nur bis 30 m² oder bis 40.000 € Wert (§ 8 EStDV). Halte diese Wahl schriftlich fest.");
  for (const r of zimmer.raeume.filter((x) => x.wohnen === "eigentum")) {
    if (zimmer.abzug === "jahrespauschale" && eigentumOffen.includes(r)) hinweise.push(`„${r.id}“: Offen ist, ob die Jahrespauschale im eigenen Haus ab 2026 noch geht, wenn das Zimmer privat bleibt. § 8 Satz 2 EStDV verbietet dann den Abzug von Aufwendungen für das Zimmer. Ob das auch die Pauschale meint, sagt keine amtliche Quelle, die wir kennen. Das Programm zieht sie ab. Frag vorher das Finanzamt. ${sicher}`);
    if (zimmer.abzug === "kosten" && privatAbziehbar && r.gebaeude === null) hinweise.push(`„${r.id}“: Die Abschreibung des Gebäudes fehlt, der Gewinn ist dann zu hoch. Trag „gebaeude“ ein, damit sie zählt.`);
  }
  return hinweise;
}

function pruefeRaeume({ firma, jahr }: Buchhaltung, zimmer: Arbeitszimmer, mitRaum: readonly Raumausgabe[], fehler: string[]): void {
  const sortiert = [...zimmer.raeume].sort((a, c) => (a.von < c.von ? -1 : 1));
  sortiert.forEach((r, i) => {
    const naechster = sortiert[i + 1];
    if (naechster && (r.bis === null || naechster.von <= r.bis)) fehler.push(`Arbeitszimmer: „${r.id}“ und „${naechster.id}“ überschneiden sich. Zwei Räume zugleich werden nicht unterstützt. Nach einem Umzug braucht der erste Raum ein „bis“ vor dem „von“ des zweiten.`);
  });
  // Nach dem Auszug bleibt nur, was erst jetzt bezahlt wird, z. B. die Abrechnung der Nebenkosten
  const nachzahlung = zimmer.abzug === "kosten" && mitRaum.length > 0;
  if (!nachzahlung && sortiert.every((r) => schnitt(dasJahr(jahr), r) === null)) fehler.push(`Arbeitszimmer: Kein Raum gilt in ${jahr}. Arbeitest du dort noch, trag bei „bis“ null ein. Sonst lass den Abschnitt weg. Zahlst du erst jetzt etwas für die Zeit davor, z. B. die Abrechnung der Heizung, geht das mit „abzug“: "kosten" und einer Buchung dafür.`);
  for (const r of zimmer.raeume) {
    const melde = (text: string): void => void fehler.push(`Arbeitszimmer „${r.id}“: ${text}`);
    if (firma.gruendung && r.von < firma.gruendung) melde(`„von“ liegt vor dem Beginn der Tätigkeit am ${tagAlsText(firma.gruendung)}. Trag diesen Tag ein. Kosten der Vorbereitung werden nicht unterstützt.`);
    if (firma.ende && (r.bis === null || r.bis > firma.ende)) melde(`Die Tätigkeit endet am ${tagAlsText(firma.ende)}. Trag als „bis“ den letzten Tag ein, an dem du dort gearbeitet hast.`);
    if (r.wohnen === "eigentum") pruefeEigentum(r, zimmer, jahr, melde);
  }
}

function pruefeEigentum(r: Arbeitsraum, zimmer: Arbeitszimmer, jahr: number, melde: (text: string) => void): void {
  if (!r.nieBetriebsvermoegen) melde(`Das Zimmer gehörte schon zum Betriebsvermögen. Dann geht es um Abschreibung im Anlageverzeichnis und um den Gewinn, wenn es wieder privat wird. Das wird nicht unterstützt. ${BERATUNG}`);
  if (r.flaeche === null) melde("„flaeche“ fehlt. Im eigenen Haus hängt davon ab, ob das Zimmer privat bleiben darf.");
  if (!unterstuetzteJahre("euer").includes(jahr)) return;
  const w = ladeWissen("euer", jahr);
  const [groesse, wert] = [w.wert("grundstuecksteilFlaeche") * 100, w.wert("grundstuecksteilWert")];
  if (r.flaeche !== null && r.flaeche > groesse) {
    if (r.wert === null) melde(`Es ist mit ${qm(r.flaeche)} größer als ${qm(groesse)}. Dann kommt es auf den Wert an. Trag „wert“ ein: Was ist das Zimmer mit seinem Anteil am Grundstück wert?`);
    else if (r.wert > wert) melde(`Es ist größer als ${qm(groesse)} und mehr als ${alsText(wert)} wert. Dann gehört es zum Betriebsvermögen (§ 8 EStDV), mit Abschreibung und Steuer beim Verkauf. Das wird nicht unterstützt. ${BERATUNG}`);
  }
  const abzug = w.wert("grundstuecksteilKosten") === 1;
  if (zimmer.abzug === "jahrespauschale") {
    if (r.gebaeude) melde("Neben der Jahrespauschale gibt es keine Abschreibung. Lass „gebaeude“ weg.");
    return;
  }
  if (r.gebaeude === null) return;
  if (!abzug) melde("Ab 2026 zählt die Abschreibung nicht mehr, wenn das Zimmer privat bleibt (§ 8 Satz 2 EStDV). Lass „gebaeude“ weg.");
  if (r.allein === false) melde(`Das Haus gehört dir nicht allein. Dann zählt nur dein Anteil an der Abschreibung. Das wird nicht unterstützt. Lass „gebaeude“ weg oder wende dich an eine Steuerberatung.`);
  if (r.wohnflaeche === null) melde("Für die Abschreibung fehlt „wohnflaeche“.");
  if (jahrVon(r.gebaeude.uebergang) >= jahr) melde(`Kauf oder Bau in ${jahr} wird bei der Abschreibung nicht unterstützt. Lass „gebaeude“ weg oder wende dich an eine Steuerberatung.`);
}

function pruefeAusgabe({ firma, jahr }: Buchhaltung, zimmer: Arbeitszimmer, x: Raumausgabe, fehler: string[], hinweise: string[]): void {
  const melde = (text: string): void => void fehler.push(`Buchung „${x.id}“: ${text}`);
  const { kosten, zeitraum } = x.arbeitszimmer;
  const r = zimmer.raeume.find((y) => y.id === x.arbeitszimmer.raum);
  if (!r) {
    melde(`Der Raum „${x.arbeitszimmer.raum}“ steht nicht im Abschnitt „arbeitszimmer“.`);
    return;
  }
  if (!["inland-19", "inland-7", "ohne-umsatzsteuer"].includes(x.steuerfall)) melde("Kosten des Arbeitszimmers mit § 13b-Steuer oder aus dem EU-Ausland werden nicht unterstützt.");
  const nurZimmer = NUR_ZIMMER.has(kosten);
  if (!nurZimmer && (r.flaeche === null || r.wohnflaeche === null)) melde(`Zum Teilen fehlen bei „${r.id}“ „flaeche“ und „wohnflaeche“.`);
  const wann = zeitraum ?? { von: x.leistungsdatum, bis: x.leistungsdatum };
  const gemeinsam = schnitt(wann, r);
  if (gemeinsam === null) melde(`Die Kosten gehören nicht in die Zeit, in der „${r.id}“ der Mittelpunkt deiner Arbeit war. Dann sind sie nicht abziehbar. Lass die Buchung weg, bei Zahlung vom Geschäftskonto ist sie eine „privatentnahme“.`);
  else {
    if (zimmer.abzug === "kosten" && gemeinsam.von < tag(jahr, 1, 1) && !zimmer.vorjahrMitKosten) melde(`Ein Teil gehört zu ${jahrVon(gemeinsam.von)}. Er zählt nur, wenn du damals auch die tatsächlichen Kosten abgezogen hast. War es so, trag im Abschnitt „arbeitszimmer“ „vorjahrMitKosten“: true ein. Hattest du die Jahrespauschale, sind diese Kosten damit abgegolten.`);
    if (gemeinsam.bis > tag(jahr, 12, 31)) hinweise.push(`„${x.id}“ ist auch für ${jahr + 1} bezahlt. Das Programm zieht den Teil jetzt ab und geht davon aus, dass du das Zimmer weiter so nutzt.`);
  }
  if (kosten === "miete" && r.wohnen === "eigentum") melde("„miete“ passt nicht zur eigenen Wohnung.");
  if (kosten === "zinsen" && r.wohnen === "miete") melde("„zinsen“ gibt es nur bei der eigenen Wohnung, für den Kredit zu Kauf oder Bau.");
  if (kosten === "zinsen" && x.steuer !== 0) melde("Zinsen enthalten keine Umsatzsteuer.");
  if (!NACH_VERBRAUCH.has(kosten) && !nurZimmer) {
    if (r.allein === null) melde(`Bei „${r.id}“ fehlt „allein“: Trag true ein, wenn ${r.wohnen === "miete" ? "nur du im Mietvertrag stehst" : "die Wohnung dir allein gehört und du den Kredit allein schuldest"}, sonst false.`);
    if (r.allein === false) pruefeMitAnderen(r, x, abziehbareVorsteuer(firma, x) !== 0, melde);
  }
  // Neben der Jahrespauschale geht es nur um die Vorsteuer. § 8 EStDV betrifft allein den Gewinn.
  if (zimmer.abzug === "kosten" && r.wohnen === "eigentum" && !NACH_VERBRAUCH.has(kosten) && unterstuetzteJahre("euer").includes(jahr) && ladeWissen("euer", jahr).wert("grundstuecksteilKosten") !== 1) {
    melde(`„${kosten}“ ist ab 2026 nicht abziehbar, wenn das Zimmer im eigenen Haus privat bleibt (§ 8 Satz 2 EStDV). Möglich sind „energie“ und „reinigung“. ${BERATUNG}`);
  }
  if (kosten === "ausstattung" && unterstuetzteJahre("euer").includes(jahr)) {
    const grenze = ladeWissen("euer", jahr).wert("gwgGrenzeNetto");
    if (x.netto > grenze) melde(`Ausstattung über ${alsText(grenze)} netto muss über mehrere Jahre abgeschrieben werden. Das wird beim Arbeitszimmer nicht unterstützt. Schreibtisch, Stuhl, Regal und Computer sind Arbeitsmittel und gehören als „anlage“ in die Datei, nicht hierher.`);
    if (x.zahlungsdatum !== null && jahrVon(x.zahlungsdatum) !== jahrVon(x.leistungsdatum)) melde("Ausstattung, die in einem anderen Jahr gekauft als bezahlt wurde, wird nicht unterstützt.");
    if (x.netto > ladeWissen("euer", jahr).wert("gwgVerzeichnisAb")) hinweise.push(`„${x.id}“ gehört in das Verzeichnis der geringwertigen Wirtschaftsgüter. Schreib es dort von Hand dazu: Tag, Bezeichnung und Preis.`);
  }
  const vorsteuer = r.flaeche !== null && r.wohnflaeche !== null || nurZimmer ? abziehbareVorsteuer(firma, x) : 0;
  if (vorsteuer === 0) return;
  if (zimmer.auchAndereTaetigkeit) melde("Du nutzt das Zimmer auch für eine andere Tätigkeit. Vorsteuer gibt es nur für den Teil dieses Betriebs, und der wird nicht gerechnet. Bitte an eine Steuerberatung wenden.");
  const mindestens = ladeWissen("umsatzsteuer", jahr).wert("unternehmenMindestanteil");
  if (kosten === "reparatur" && r.flaeche !== null && r.wohnflaeche !== null && r.flaeche * 100 < mindestens * r.wohnflaeche) melde(`Das Zimmer ist kleiner als ${mindestens} % der Wohnung. Ob aus einer Reparatur am ganzen Haus dann Vorsteuer abziehbar ist, ist nicht sicher (§ 15 Abs. 1 Satz 2 UStG). Trag „vorsteuerabzug“: false ein.`);
}

/** Mietvertrag oder Haus gehört nicht dir allein: Es zählt nur, was du selbst schuldest und trägst (BMF-Schreiben vom 15.08.2023, Rn. 19). */
function pruefeMitAnderen(r: Arbeitsraum, x: Raumausgabe, mitVorsteuer: boolean, melde: (text: string) => void): void {
  const { kosten } = x.arbeitszimmer;
  const trotzdem = "Strom, Heizung, Wasser und Reinigung gehen trotzdem, die Jahrespauschale auch.";
  if (r.wohnen === "eigentum") melde(`Die Wohnung gehört dir nicht allein. „${kosten}“ zählt dann nur, soweit du es selbst schuldest (BMF-Schreiben vom 15.08.2023, Rn. 19). Diese Teilung wird nicht unterstützt. ${trotzdem}`);
  else if (kosten !== "miete") melde(`Im Mietvertrag steht noch jemand. „${kosten}“ wird dann nicht geteilt. Was ihr dem Vermieter zahlt, auch die Abrechnung der Nebenkosten, buchst du als „miete“. ${trotzdem}`);
  else if (r.mitmieter === null) melde(`Bei „${r.id}“ fehlt „mitmieter“: Trag "ehepartner" ein, wenn der Vertrag nur auf dich und deinen Ehepartner oder eingetragenen Lebenspartner läuft, "partner", wenn nur auf dich und die Person, mit der du unverheiratet zusammenlebst, sonst "andere".`);
  else if (r.mitmieter === "andere") melde(`Im Mietvertrag stehen andere Personen, z. B. eine Wohngemeinschaft, oder du stehst nicht darin. Wie viel Miete dann für dein Zimmer zählt, sagt keine amtliche Quelle, die wir kennen. Das wird nicht unterstützt. ${trotzdem}`);
  else if (r.mieteZurHaelfte === false) melde(`Du trägst weniger als die Hälfte der Miete. Ohne Ehe zählt nur, was du selbst getragen hast. Diese Teilung wird nicht unterstützt. ${trotzdem}`);
  else if (mitVorsteuer) melde("Den Mietvertrag habt ihr zu zweit. Wie viel Vorsteuer dann dir gehört, rechnet das Programm nicht. Trag „vorsteuerabzug“: false ein.");
}

/** Tagespauschale: Jeder Tag zählt einmal und nie neben dem Arbeitszimmer. */
function pruefeTage(b: Buchhaltung, zimmer: Arbeitszimmer | null, fehler: string[]): void {
  const { jahr } = b;
  const liste = b.buchungen.filter((x): x is Homeoffice => x.art === "homeoffice");
  if (liste.length === 0) return;
  const vorher = fehler.length;
  const gesperrt = zimmer ? gesperrteZeiten(zimmer, jahr) : [];
  for (const x of liste) {
    const melde = (text: string): void => void fehler.push(`Buchung „${x.id}“: ${text}`);
    const z = x.zeitraum ?? null;
    if (z === null) {
      if (gesperrt.length > 0) melde("Neben einem Arbeitszimmer braucht die Tagespauschale einen „zeitraum“ mit „von“ und „bis“. Sie zählt nur für Zeiten ohne Arbeitszimmer.");
      continue;
    }
    if (jahrVon(z.von) !== jahr || jahrVon(z.bis) !== jahr) melde(`„zeitraum“ muss in ${jahr} liegen.`);
    else if (x.tage > tageIn(z)) melde(`${x.tage} Tage passen nicht in den Zeitraum mit ${tageIn(z)} Tagen.`);
    const doppelt = gesperrt.map((g) => schnitt(z, g)).find((g) => g !== null);
    if (doppelt) melde(`Der Zeitraum überschneidet sich mit dem Arbeitszimmer (ab ${tagAlsText(doppelt.von)}). ${zimmer?.abzug === "jahrespauschale" ? "In jedem Monat, für den die Jahrespauschale zählt, auch in einem angefangenen," : "An diesen Tagen"} gibt es keine Tagespauschale (§ 4 Abs. 5 Satz 1 Nr. 6c Satz 3 EStG).`);
  }
  if (fehler.length > vorher) return;
  const zuViel = zuVieleTage(liste.map((x) => ({ tage: x.tage, zeitraum: x.zeitraum ?? null })), gesperrt, jahr);
  if (zuViel) fehler.push(`Homeoffice: Vom ${tagAlsText(zuViel.zeit.von)} bis ${tagAlsText(zuViel.zeit.bis)} sind zusammen ${zuViel.tage} Tage eingetragen, möglich sind nur ${zuViel.moeglich}. Jeder Tag zählt nur einmal.`);
}

/** Welche Tage zählen, hängt daran, ob es für die Arbeit einen anderen Platz gibt. */
function tagehinweis(b: Buchhaltung): string {
  const unterwegs = b.buchungen.some((x) => x.art === "kilometer" || (x.art === "ausgabe" && (x.kategorie === "fahrtkosten" || x.kategorie === "reise")));
  const wege = b.fahrzeuge?.some((f) => f.zuordnung !== "ueberlassen" && f.wege !== null) ?? false;
  const ohnePlatz = "Anders, wenn du für die Arbeit dauerhaft keinen anderen Platz hast, z. B. als freier Musiker oder freie Lehrerin: Dann zählt jeder Tag, an dem du auch zu Hause gearbeitet hast (BMF-Schreiben vom 15.08.2023, Rn. 31 und 36).";
  if (!unterwegs && !wege) return `Homeoffice: Ein Tag zählt, wenn du mehr als die Hälfte der Arbeitszeit zu Hause gearbeitet hast (BMF-Schreiben vom 15.08.2023, Rn. 27). ${ohnePlatz}`;
  return `Homeoffice: An Tagen mit Terminen bei Kunden oder Wegen zum Betrieb gelten eigene Regeln. Ein Tag mit Kundentermin zählt nur, wenn du mehr als die Hälfte der Arbeitszeit zu Hause gearbeitet hast, die Fahrt ist Arbeitszeit. Ein Tag, an dem du deine Räume außerhalb der Wohnung aufsuchst, zählt nicht. Beides steht im BMF-Schreiben vom 15.08.2023, Rn. 27. ${ohnePlatz}`;
}
