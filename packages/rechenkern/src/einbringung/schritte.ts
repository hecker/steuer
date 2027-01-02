/** Was wann von wem zu tun ist, und wo es ohne Fachleute nicht geht */
import { type Fundstelle, fundstelle } from "../anteilstausch/quellen.ts";
import type { Nachweisfrist } from "../anteilstausch/sperrfrist.ts";
import { type Tag, frueherer, jahrVon, naechsterWerktag, plusMonate, tagAlsText } from "../gemeinsam/datum.ts";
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
  /** Wer es übersieht, zahlt oder haftet. Dann steht `text` auch in der kurzen Ausgabe. */
  wichtig?: true;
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
  const sacheinlage = e.weg === "sachgruendung" || e.weg === "sachkapitalerhoehung";
  const naechster = nachweise.find((n) => n.stand !== "erbracht" && n.stand !== "anerkannt");
  const anmeldung: Wechselschritt = {
    was: "Zum Handelsregister anmelden", wer: "Geschäftsführung über das Notariat", bis: ganz ? grenze : null,
    wann: ganz ? `geplant oder geschehen am ${tagAlsText(e.anmeldungAm ?? e.vertragAm)}` : sacheinlage ? "nach der Übergabe" : "nach dem Vertrag, sobald genug Geld eingezahlt ist",
    text: ganz ? "Die Schlussbilanz darf bei der Anmeldung höchstens acht Monate alt sein." : sacheinlage ? "Vorher muss der Betrieb endgültig der GmbH gehören." : "Der Betrieb selbst darf danach übergehen.",
    quellen: ganz ? [q("umwg17", "Abs. 2")] : [q("gmbhg7", sacheinlage ? "Abs. 3" : "Abs. 2"), ...(e.neueGmbh ? [] : [q("gmbhg56a")])],
  };
  const uebergabe: Wechselschritt = {
    was: "Betrieb übergeben", wer: "du und die GmbH", bis: ganz ? null : grenze, wann: `geplant oder geschehen am ${tagAlsText(e.uebergangAm)}`,
    text: `${ganz ? "Das Vermögen geht mit der Eintragung von selbst über. Verträge, die sich nicht übertragen lassen, trotzdem prüfen." : "Jedes Ding, jede Domain, jedes Recht und jeder Vertrag muss einzeln übergehen. Schreib eine Liste und halte den Tag schriftlich fest."} Bleibt etwas Wesentliches bei dir, ist der Buchwert für den ganzen Betrieb weg.`, wichtig: true,
    quellen: [q("umwstg20", "Abs. 6"), q("erlass", "Rn. 20.06 und 20.07"), ...(ganz ? [q("umwg131", "Abs. 1 Nr. 1")] : [])],
  };
  return [
    { was: "Betrieb bewerten lassen", wer: "Steuerberatung oder Gutachten", bis: null, wann: "vor dem Notartermin",
      text: `Gebraucht wird der Wert des ganzen Betriebs am ${tagAlsText(e.stichtag)}, mit Kunden und selbst Geschaffenem. Daran hängen die Steuer bei einem späteren Verkauf und der Nachweis, dass die Anteile gedeckt sind.`, quellen: [q("erlass", "Rn. 03.07 und 20.17"), q("gmbhg9")] },
    { was: "Verbindliche Auskunft beantragen, wenn etwas unklar ist", wer: "du und die GmbH gemeinsam, beim Finanzamt", bis: null, wann: "vor dem Notartermin, danach geht es nicht mehr",
      text: "Sinnvoll vor allem, wenn nicht sicher ist, ob etwas wesentlich ist oder zurückbleiben darf.", quellen: [q("stauskv1", "Abs. 2 Nr. 5")] },
    { was: d.gewinnermittlung === "euer" ? "Bilanz zum Stichtag und Übergang von der EÜR rechnen" : "Bilanz zum Stichtag aufstellen", wer: "Steuerberatung", bis: null, wann: `zum ${tagAlsText(e.stichtag)}`,
      text: "Diese Bilanz legt den Buchwert fest, den die GmbH übernimmt.", quellen: [q("r45", "Satz 2"), ...(ganz ? [q("umwg17", "Abs. 2")] : [])] },
    { was: "Vertrag beurkunden", wer: "Notariat", bis: ganz ? null : grenze, wann: `geplant oder geschehen am ${tagAlsText(e.vertragAm)}`, text: NOTAR[e.weg], wichtig: true,
      quellen: { sachgruendung: [q("gmbhg2"), q("gmbhg5", "Abs. 4")], sachkapitalerhoehung: [q("gmbhg55"), q("gmbhg56")], aufgeld: [q("erlass", "Rn. 01.44")], ausgliederung: [q("umwg125"), q("umwg152"), q("umwg157")] }[e.weg] },
    ...(sacheinlage ? [uebergabe, anmeldung] : [anmeldung, uebergabe]),
    { was: "Antrag auf den Buchwert stellen", wer: "GmbH, bei ihrem Finanzamt", bis: null, wann: "spätestens, wenn die GmbH ihre erste Steuerbilanz mit dem Betrieb abgibt",
      text: `Gemeint ist die Bilanz für das Wirtschaftsjahr, in dem der Stichtag liegt, beim Kalenderjahr die für ${jahrVon(e.stichtag)}. ${e.stichtag < e.uebergangAm ? "Im selben Schreiben den Rückbezug auf den Stichtag beantragen. " : ""}Der Antrag lässt sich nicht zurücknehmen. Ohne ihn gilt der volle Wert.${betraege.zumBuchwert ? ` Der Buchwert ist nach deinen Angaben ${alsText(betraege.buchwert)}.` : ""}`, wichtig: true, quellen: [q("umwstg20", "Abs. 2 Satz 3 und Abs. 5"), q("erlass", "Rn. 20.21 und 20.24")] },
    ...anmeldungen(d, e.neueGmbh ? frueherer(e.vertragAm, e.uebergangAm) : null, anzeige, wissen),
    { was: "Umsatzsteuer", wer: "du und die GmbH", bis: null, wann: `ab dem ${tagAlsText(e.uebergangAm)}`,
      text: "Geht der ganze Betrieb über, kommt keine Umsatzsteuer auf die Übertragung. Weist sie auch nicht im Vertrag aus, sonst schuldest du sie. Gib der GmbH die Angaben zu teuren Geräten der letzten Jahre, sie muss die Vorsteuer weiter beobachten. Rechnungen schreibt ab dann die GmbH mit eigener Nummer. Der Stichtag davor ändert daran nichts.", wichtig: true, quellen: [q("ustg1", "Abs. 1a"), q("ustae15"), q("ustg14c", "Abs. 1")] },
    { was: "Jedes Jahr nachweisen, wem die Anteile gehören", wer: "du, bei deinem Finanzamt", bis: naechster?.frist ?? null, wann: "sieben Jahre lang, bis zum 31. Mai", text: "Nur nötig, wenn die GmbH unter dem vollen Wert ansetzt. Der Nachweis muss bis dahin angekommen sein. Die Frist lässt sich nicht verlängern. Fehlt er, gelten die Anteile als verkauft. Alle Tage stehen unter „Sperrfrist“.", wichtig: true, quellen: [q("umwstg22", "Abs. 3"), q("erlass", "Rn. 22.28 bis 22.33")] },
  ];
}

/** `gruendung`: Tag beim Notariat oder früherer Start einer neuen GmbH. null: Es gibt sie schon, oder der Tag steht nicht fest. */
function anmeldungen(d: Einbringungsdatei, gruendung: Tag | null, anzeige: Tag, wissen: Wissen): Wechselschritt[] {
  const q = (quelle: string, stelle = ""): Fundstelle => fundstelle(wissen, quelle, stelle);
  const vonSelbst = d.einbringung?.weg === "ausgliederung";
  const haftet = d.einbringung !== null && !vonSelbst;
  return [
    { was: "GmbH beim Finanzamt anmelden", wer: "GmbH", bis: gruendung && naechsterWerktag(plusMonate(gruendung, wissen.wert("anzeigeMonate"))),
      wann: gruendung ? "innerhalb eines Monats nach dem Termin beim Notariat" : "neue GmbH: innerhalb eines Monats nach dem Termin beim Notariat. Gibt es sie schon: wenn sie jetzt erst ein Geschäft beginnt, innerhalb eines Monats danach", text: "Mit dem Fragebogen zur steuerlichen Erfassung. Dort auch die USt-IdNr. beantragen. Den Fragebogen bereitet „pnpm steuern anmeldung“ vor.", quellen: [q("ao137", "Abs. 2"), q("ao138", "Abs. 1, 1b und 4")] },
    { was: "Gewerbe der GmbH anmelden und das alte abmelden", wer: "GmbH und du, bei der Gemeinde", bis: null, wann: "sofort, wenn die GmbH beginnt und dein Betrieb endet", text: "Die GmbH braucht eine eigene Anmeldung. Läuft der alte Betrieb noch weiter, meldest du ihn erst am Ende ab.", quellen: [q("gewo14", "Abs. 1")] },
    { was: "Ende des alten Betriebs beim Finanzamt anzeigen", wer: "du", bis: d.einzeln && !d.einbringung ? null : anzeige, wann: "innerhalb eines Monats nach dem Ende", text: "Für die Zeit bis dahin gibst du noch EÜR oder Bilanz, Umsatzsteuer und Gewerbesteuer ab.", quellen: [q("ao138", "Abs. 1 und 4")] },
    ...(d.beschaeftigte ? [{ was: "Beschäftigte informieren", wer: "du oder die GmbH", bis: null, wann: "vor dem Übergang, in Textform", text: "Geht der Betrieb oder ein Teil davon über, gehen die Arbeitsverträge mit. Jede Person kann innerhalb eines Monats nach der Information widersprechen. Lass den Text von einer Rechtsberatung prüfen.", wichtig: true as const, quellen: [q("bgb613a", "Abs. 1, 5 und 6")] }] : []),
    { was: "Verträge, Konten und Versicherungen umstellen", wer: "du, mit Zustimmung der anderen Seite", bis: null, wann: "vor dem Übergang",
      text: `Kunden, Vermieter, Bank, Anbieter von Software und Versicherungen einzeln fragen. ${vonSelbst ? "" : "Schulden übernimmt die GmbH nur wirksam, wenn die Gläubiger zustimmen. "}Führt die GmbH den Namen deiner eingetragenen Firma weiter, kann sie für alte Schulden haften.${haftet ? " Für Betriebssteuern wie Umsatzsteuer und Gewerbesteuer seit Beginn des Vorjahres kann sie auch sonst haften, mit dem übernommenen Vermögen." : ""}`, wichtig: true,
      quellen: [...(vonSelbst ? [] : [q("bgb415", "Abs. 1")]), q("hgb25", "Abs. 1"), ...(haftet ? [q("ao75", "Abs. 1")] : [])] },
  ];
}

export function schritteEinzeln(d: Einbringungsdatei, e: Einzeln, wissen: Wissen): Wechselschritt[] {
  const q = (quelle: string, stelle = ""): Fundstelle => fundstelle(wissen, quelle, stelle);
  const anzeige = naechsterWerktag(plusMonate(e.am, wissen.wert("anzeigeMonate")));
  return [
    { was: "GmbH oder UG mit Geld gründen", wer: "Notariat", bis: null, wann: "zuerst, wenn es sie noch nicht gibt", text: "Der Gesellschaftsvertrag braucht das Notariat. Plan einen Kauf bei dir nicht schon bei der Gründung fest ein, ohne es dort zu sagen: Das kann eine verdeckte Sacheinlage sein. Frag danach.", wichtig: true, quellen: [q("gmbhg2")] },
    ...(e.uebertragungen.length > 0 ? [
      { was: "Jedes Ding bewerten", wer: "du, bei Kunden und Software mit Steuerberatung oder Gutachten", bis: null, wann: "vor dem Vertrag", text: "Preis und Wert müssen zusammenpassen, auch bei Software, Domains und Kunden.", quellen: [q("ksth8")] },
      { was: "Verträge mit der GmbH schriftlich schließen", wer: "du und die GmbH", bis: e.am, wann: "vor der Übergabe", text: "Was, zu welchem Preis, ab wann. Die Geschäftsführung braucht die Erlaubnis, mit sich selbst Verträge zu schließen (§ 181 BGB).", wichtig: true as const, quellen: [] },
      { was: "Umsatzsteuer", wer: "du", bis: null, wann: "in der Voranmeldung für den Monat oder das Quartal der Übergabe", text: "Verkäufe einzelner Dinge sind meist umsatzsteuerpflichtig, auch wenn kein oder wenig Geld fließt. Bist du Kleinunternehmer (du schreibst Rechnungen ohne Umsatzsteuer), sind sie steuerfrei. Geht doch der ganze Betrieb über, fällt auch keine an. Klär es vor der Rechnung, falsch ausgewiesene Umsatzsteuer schuldest du trotzdem.", wichtig: true as const, quellen: [q("ustg1", "Abs. 1a"), q("ustg3", "Abs. 1b"), q("ustg10", "Abs. 4 und 5"), q("ustg14c"), q("ustg19", "Abs. 1")] },
    ] : []),
    ...anmeldungen({ ...d, einbringung: null }, e.gruendungAm, anzeige, wissen),
    { was: "Alten Betrieb beenden", wer: "du", bis: null, wann: "wenn dort nichts mehr läuft", text: "Was übrig bleibt, wird verkauft oder privat. Den letzten Gewinn rechnet „pnpm steuern aufgabe“.", quellen: [] },
  ];
}

/** Was als Nächstes dran ist, mit Tag. `schritte`: nur die des Wegs, um den es geht. Ob etwas ohne eigenes Feld schon erledigt ist, weiß das Programm nicht. */
export function naechsterSchritt(d: Einbringungsdatei, schritte: readonly Wechselschritt[], nachweise: readonly Nachweisfrist[], heute: Tag): string {
  const { einbringung: e, einzeln } = d;
  const frist = schritte.filter((s) => s.bis !== null && s.bis >= heute && !["Vertrag beurkunden", "Betrieb übergeben", "Zum Handelsregister anmelden"].includes(s.was)).sort((a, b) => ((a.bis ?? "") < (b.bis ?? "") ? -1 : 1))[0];
  const mitFrist = frist?.bis ? `${frist.was}, letzter Tag ${tagAlsText(frist.bis)}, falls noch nicht geschehen.` : null;
  // Liegt eine Frist vor dem geplanten Termin, kommt sie zuerst.
  const geplant = (am: Tag, text: string): string => (mitFrist && frist?.bis && frist.bis < am ? `${mitFrist} Danach: ${text}` : text);
  if (e) {
    if (e.vertragAm >= heute) return geplant(e.vertragAm, `Bewertung und Steuerberatung, vor dem Notartermin am ${tagAlsText(e.vertragAm)}.`);
    if (e.anmeldungAm !== null && e.anmeldungAm >= heute) return geplant(e.anmeldungAm, `Zum Handelsregister anmelden, geplant am ${tagAlsText(e.anmeldungAm)}.`);
    if (e.uebergangAm >= heute) return geplant(e.uebergangAm, `Betrieb übergeben, geplant am ${tagAlsText(e.uebergangAm)}.`);
    const fehlt = nachweise.find((n) => !["erbracht", "anerkannt"].includes(n.stand) && n.frist < heute);
    if (fehlt) return `Den Nachweis zum ${tagAlsText(fehlt.stichtag)} sofort nachholen, letzter Tag war der ${tagAlsText(fehlt.frist)}.`;
    const antrag = e.antragGestellt === null ? `Antrag auf den Buchwert, spätestens mit der Steuerbilanz der GmbH für ${jahrVon(e.stichtag)}.` : null;
    return [antrag, mitFrist].filter((x) => x !== null).join(" Außerdem: ") || "Keine Frist aus diesem Wechsel ist mehr offen.";
  }
  if (einzeln?.gruendungAm && einzeln.gruendungAm >= heute) return `GmbH oder UG gründen, Notartermin am ${tagAlsText(einzeln.gruendungAm)}.`;
  if (einzeln && einzeln.am >= heute) return geplant(einzeln.am, einzeln.uebertragungen.length > 0 ? `Bewertung und Verträge mit der GmbH, vor der Übergabe am ${tagAlsText(einzeln.am)}.` : `Start der GmbH am ${tagAlsText(einzeln.am)}.`);
  return mitFrist ?? "Den alten Betrieb beenden, wenn dort nichts mehr läuft.";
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
