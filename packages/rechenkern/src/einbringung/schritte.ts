/** Was wann von wem zu tun ist, und wo es ohne Fachleute nicht geht */
import { type Fundstelle, fundstelle } from "../anteilstausch/quellen.ts";
import type { Nachweisfrist } from "../anteilstausch/sperrfrist.ts";
import { type Tag, naechsterWerktag, plusMonate, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import type { Betriebseinbringung, Einbringungsdatei, Einbringungsweg, Einzeln } from "./format.ts";

export interface Wechselschritt {
  was: string;
  /** Wer es machen muss */
  wer: string;
  /** null: kein fester Tag, dann sagt `wann`, wann es dran ist */
  bis: Tag | null;
  wann: string;
  text: string;
  quellen: Fundstelle[];
}

const NOTAR: Record<Einbringungsweg, string> = {
  sachgruendung: "Die GmbH wird mit dem Betrieb gegründet. Im Vertrag müssen der Betrieb und der Nennbetrag der Anteile stehen. Dazu kommt ein Sachgründungsbericht mit den Ergebnissen der letzten zwei Jahre.",
  sachkapitalerhoehung: "Die GmbH gibt es schon. Sie erhöht ihr Stammkapital gegen den Betrieb. Beschluss und deine Übernahme der Anteile brauchen das Notariat.",
  aufgeld: "Die Anteile werden mit Geld bezahlt, und im selben Schritt verpflichtest du dich, den Betrieb als Aufgeld dazuzugeben. Steht das nicht im selben Vertrag oder Beschluss, ist der Buchwert weg.",
  ausgliederung: "Der Betrieb geht mit der Eintragung im Handelsregister als Ganzes über. Nötig ist ein Ausgliederungsplan oder ein Vertrag beim Notariat. Du haftest für alte Schulden noch fünf Jahre mit.",
};

export function schritteDerEinbringung(d: Einbringungsdatei, e: Betriebseinbringung, betraege: { buchwert: Cent; zumBuchwert: boolean }, nachweise: readonly Nachweisfrist[], wissen: Wissen): Wechselschritt[] {
  const q = (quelle: string, stelle = ""): Fundstelle => fundstelle(wissen, quelle, stelle);
  const grenze = plusMonate(e.stichtag, wissen.wert("rueckwirkungMonate"));
  const anzeige = naechsterWerktag(plusMonate(e.uebergangAm, wissen.wert("anzeigeMonate")));
  const ganz = e.weg === "ausgliederung";
  const naechster = nachweise.find((n) => n.stand !== "erbracht" && n.stand !== "anerkannt");
  return [
    { was: "Betrieb bewerten lassen", wer: "Steuerberatung oder Gutachten", bis: null, wann: "vor dem Notartermin",
      text: `Gebraucht wird der Wert des ganzen Betriebs am ${tagAlsText(e.stichtag)}, mit Kunden und selbst Geschaffenem. Daran hängen die Steuer bei einem späteren Verkauf und der Nachweis, dass die Anteile gedeckt sind.`, quellen: [q("erlass", "Rn. 03.07 und 20.17"), q("gmbhg9")] },
    { was: "Verbindliche Auskunft beantragen, wenn etwas unklar ist", wer: "du und die GmbH gemeinsam, beim Finanzamt", bis: null, wann: "vor dem Notartermin, danach geht es nicht mehr",
      text: "Sinnvoll vor allem, wenn nicht sicher ist, ob etwas wesentlich ist oder zurückbleiben darf. Das Finanzamt nimmt dafür meist eine Gebühr.", quellen: [q("stauskv1", "Abs. 2 Nr. 5")] },
    { was: d.gewinnermittlung === "euer" ? "Bilanz zum Stichtag und Übergang von der EÜR rechnen" : "Bilanz zum Stichtag aufstellen", wer: "Steuerberatung", bis: null, wann: `zum ${tagAlsText(e.stichtag)}`,
      text: "Diese Bilanz legt den Buchwert fest, den die GmbH übernimmt.", quellen: [q("r45", "Satz 2"), ...(ganz ? [q("umwg17", "Abs. 2")] : [])] },
    { was: "Vertrag beurkunden", wer: "Notariat", bis: ganz ? null : grenze, wann: `geplant oder geschehen am ${tagAlsText(e.vertragAm)}`, text: NOTAR[e.weg],
      quellen: { sachgruendung: [q("gmbhg2"), q("gmbhg5", "Abs. 4")], sachkapitalerhoehung: [q("gmbhg55"), q("gmbhg56")], aufgeld: [q("erlass", "Rn. 01.44")], ausgliederung: [q("umwg125"), q("umwg152"), q("umwg157")] }[e.weg] },
    { was: "Zum Handelsregister anmelden", wer: "Geschäftsführung über das Notariat", bis: ganz ? grenze : null, wann: ganz ? `geplant oder geschehen am ${tagAlsText(e.anmeldungAm ?? e.vertragAm)}` : "gleich nach dem Vertrag",
      text: ganz ? "Die Schlussbilanz darf bei der Anmeldung höchstens acht Monate alt sein." : "Sachen müssen vor der Anmeldung ganz an die GmbH übergeben sein. Als Aufgeld gilt das für die Bareinlage nicht, dort muss der nötige Teil des Geldes da sein.", quellen: [ganz ? q("umwg17", "Abs. 2") : q("gmbhg7", "Abs. 2 und 3")] },
    { was: "Betrieb übergeben", wer: "du und die GmbH", bis: ganz ? null : grenze, wann: `geplant oder geschehen am ${tagAlsText(e.uebergangAm)}`,
      text: ganz ? "Das Vermögen geht mit der Eintragung von selbst über. Verträge, die sich nicht übertragen lassen, trotzdem prüfen." : "Jedes Ding, jede Domain, jedes Recht und jeder Vertrag muss einzeln übergehen. Schreib eine Liste und halte den Tag schriftlich fest.", quellen: [q("umwstg20", "Abs. 6"), ...(ganz ? [q("umwg131", "Abs. 1 Nr. 1")] : [])] },
    { was: "Antrag auf den Buchwert stellen", wer: "GmbH, bei ihrem Finanzamt", bis: null, wann: "spätestens, wenn die GmbH ihre erste Steuerbilanz mit dem Betrieb abgibt",
      text: `${e.stichtag < e.uebergangAm ? "Im selben Schreiben den Rückbezug auf den Stichtag beantragen. " : ""}Der Antrag lässt sich nicht zurücknehmen. Ohne ihn gilt der volle Wert.${betraege.zumBuchwert ? ` Der Buchwert ist nach deinen Angaben ${alsText(betraege.buchwert)}.` : ""}`, quellen: [q("umwstg20", "Abs. 2 Satz 3 und Abs. 5"), q("erlass", "Rn. 20.21 und 20.24")] },
    ...anmeldungen(d, anzeige, wissen),
    { was: "Umsatzsteuer", wer: "du und die GmbH", bis: null, wann: `ab dem ${tagAlsText(e.uebergangAm)}`,
      text: "Geht der ganze Betrieb über, kommt keine Umsatzsteuer auf die Übertragung. Gib der GmbH die Angaben zu teuren Geräten der letzten Jahre, sie muss die Vorsteuer weiter beobachten. Rechnungen schreibt ab dann die GmbH mit eigener Nummer. Der Stichtag davor ändert daran nichts.", quellen: [q("ustg1", "Abs. 1a"), q("ustae15")] },
    { was: "Jedes Jahr nachweisen, wem die Anteile gehören", wer: "du, bei deinem Finanzamt", bis: naechster?.frist ?? null, wann: "sieben Jahre lang, bis zum 31. Mai", text: "Der Nachweis muss bis dahin angekommen sein. Die Frist lässt sich nicht verlängern. Fehlt er, gelten die Anteile als verkauft. Alle Tage stehen unten.", quellen: [q("umwstg22", "Abs. 3"), q("erlass", "Rn. 22.28 bis 22.33")] },
  ];
}

function anmeldungen(d: Einbringungsdatei, anzeige: Tag, wissen: Wissen): Wechselschritt[] {
  const q = (quelle: string, stelle = ""): Fundstelle => fundstelle(wissen, quelle, stelle);
  return [
    { was: "GmbH beim Finanzamt anmelden", wer: "GmbH", bis: anzeige, wann: "innerhalb eines Monats nach dem Start. Bei einer neuen GmbH früher, einen Monat nach der Gründung", text: "Mit dem Fragebogen zur steuerlichen Erfassung. Dort auch die USt-IdNr. beantragen. Den Fragebogen bereitet „pnpm steuern anmeldung“ vor.", quellen: [q("ao138", "Abs. 1, 1b und 4")] },
    { was: "Gewerbe der GmbH anmelden und das alte abmelden", wer: "GmbH und du, bei der Gemeinde", bis: null, wann: "sofort, wenn die GmbH beginnt und dein Betrieb endet", text: "Die GmbH braucht eine eigene Anmeldung. Läuft der alte Betrieb noch weiter, meldest du ihn erst am Ende ab.", quellen: [q("gewo14", "Abs. 1")] },
    { was: "Ende des alten Betriebs beim Finanzamt anzeigen", wer: "du", bis: d.einzeln && !d.einbringung ? null : anzeige, wann: "innerhalb eines Monats nach dem Ende", text: "Für die Zeit bis dahin gibst du noch EÜR oder Bilanz, Umsatzsteuer und Gewerbesteuer ab.", quellen: [q("ao138", "Abs. 1 und 4")] },
    ...(d.beschaeftigte ? [{ was: "Beschäftigte informieren", wer: "du oder die GmbH", bis: null, wann: "vor dem Übergang, in Textform", text: "Geht der Betrieb oder ein Teil davon über, gehen die Arbeitsverträge mit. Jede Person kann innerhalb eines Monats nach der Information widersprechen. Lass den Text von einer Rechtsberatung prüfen.", quellen: [q("bgb613a", "Abs. 1, 5 und 6")] }] : []),
    { was: "Verträge, Konten und Versicherungen umstellen", wer: "du, mit Zustimmung der anderen Seite", bis: null, wann: "vor dem Übergang", text: "Kunden, Vermieter, Bank, Anbieter von Software und Versicherungen einzeln fragen. Schulden übernimmt die GmbH nur wirksam, wenn die Gläubiger zustimmen. Führt die GmbH den Namen deiner eingetragenen Firma weiter, kann sie für alte Schulden haften.", quellen: [q("bgb415", "Abs. 1"), q("hgb25", "Abs. 1")] },
  ];
}

export function schritteEinzeln(d: Einbringungsdatei, e: Einzeln, wissen: Wissen): Wechselschritt[] {
  const q = (quelle: string, stelle = ""): Fundstelle => fundstelle(wissen, quelle, stelle);
  const anzeige = naechsterWerktag(plusMonate(e.am, wissen.wert("anzeigeMonate")));
  return [
    { was: "GmbH oder UG mit Geld gründen", wer: "Notariat", bis: null, wann: "zuerst, wenn es sie noch nicht gibt", text: "Der Gesellschaftsvertrag braucht das Notariat. Plan einen Kauf bei dir nicht schon bei der Gründung fest ein, ohne es dort zu sagen: Das kann eine verdeckte Sacheinlage sein. Frag danach.", quellen: [q("gmbhg2")] },
    ...(e.uebertragungen.length > 0 ? [
      { was: "Jedes Ding bewerten", wer: "du, bei Kunden und Software mit Steuerberatung oder Gutachten", bis: null, wann: "vor dem Vertrag", text: "Preis und Wert müssen zusammenpassen, auch bei Software, Domains und Kunden.", quellen: [q("ksth8")] },
      { was: "Verträge mit der GmbH schriftlich schließen", wer: "du und die GmbH", bis: e.am, wann: "vor der Übergabe", text: "Was, zu welchem Preis, ab wann. Die Geschäftsführung braucht die Erlaubnis, mit sich selbst Verträge zu schließen (§ 181 BGB).", quellen: [] },
      { was: "Umsatzsteuer", wer: "du", bis: null, wann: "in der Voranmeldung für den Monat oder das Quartal der Übergabe", text: "Verkäufe einzelner Dinge sind meist umsatzsteuerpflichtig, auch wenn kein oder wenig Geld fließt. Geht doch der ganze Betrieb über, gilt das nicht. Klär es vor der Rechnung, falsch ausgewiesene Umsatzsteuer schuldest du trotzdem.", quellen: [q("ustg1", "Abs. 1a"), q("ustg3", "Abs. 1b"), q("ustg10", "Abs. 4 und 5")] },
    ] : []),
    ...anmeldungen({ ...d, einbringung: null }, anzeige, wissen),
    { was: "Alten Betrieb beenden", wer: "du", bis: null, wann: "wenn dort nichts mehr läuft", text: "Was übrig bleibt, wird verkauft oder privat. Den letzten Gewinn rechnet „pnpm steuern aufgabe“.", quellen: [] },
  ];
}

/** Wo der Mensch nicht allein weiterkommt */
export function hilfeNoetig(d: Einbringungsdatei, holdingInSperrfrist: boolean): string[] {
  const unklar = d.dinge.filter((x) => x.wesentlich === "unklar").map((x) => x.name);
  const ohneWert = d.dinge.filter((x) => x.wert === null).map((x) => x.name);
  return [
    ...(d.einbringung ? [
      "Notariat: Ohne Beurkundung gibt es weder die neuen Anteile noch den Buchwert.",
      `Bewertung: ${d.einbringung.wertBetrieb === null ? "Der Wert des ganzen Betriebs fehlt noch. " : ""}Den Wert musst du belegen können. Nennst du keinen brauchbaren, schätzt das Finanzamt.`,
      "Steuerberatung: Bilanz zum Stichtag, Vertrag und Antrag sollten vor dem Notartermin geprüft sein. Danach lässt sich fast nichts mehr ändern.",
    ] : []),
    ...(unklar.length > 0 ? [`Verbindliche Auskunft: Ob ${unklar.join(", ")} wesentlich ist, ist offen. Irrst du dich und behältst es zurück, ist der Buchwert für den ganzen Betrieb weg.`] : []),
    ...(ohneWert.length > 0 ? [`Wert klären: Für ${ohneWert.join(", ")} fehlt der Wert. Das Programm schätzt ihn nicht.`] : []),
    ...(holdingInSperrfrist ? ["Steuerberatung und verbindliche Auskunft: Der zweite Schritt in die Holding liegt in der Sperrfrist des ersten. Lass beide Schritte zusammen prüfen, bevor du den ersten machst."] : []),
  ];
}
