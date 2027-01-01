import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { verteilbar, verteilbarText } from "../gemeinsam/ausschuettbar.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsText, summe } from "../gemeinsam/geld.ts";
import { ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { pruefeStand } from "../holding/einlagen.ts";
import { ugRegelnGelten, ugRuecklage } from "../holding/steuern.ts";
import {
  AUSSCHUETTUNG_AUSSCHLUESSE, AUSSCHUETTUNG_FORMAT, type AusschuettungAusschluss, type Ausschuettungsdatei, type Empfaenger, KIRCHENABFRAGEN, KIRCHENSTEUERSAETZE, type Privatangaben,
} from "./format.ts";

const REGISTERNUMMER = /^HRB \d{1,7}( [A-Z]{1,3})?$/;

function lesePrivat(l: HoldingLeser, jahr: number): Privatangaben {
  if (!unterstuetzteJahre("einkommensteuer").includes(jahr)) l.melde(`Den Vergleich der privaten Steuer gibt es für ${jahr} noch nicht. Lass „privat“ weg, der Rest wird gerechnet.`);
  l.nur("andereKapitalertraege", false, "Mit anderen Kapitalerträgen geht der Vergleich nicht, denn die Günstigerprüfung gilt für alle zusammen. Lass „privat“ weg.");
  l.nur("besonderheiten", false, "Mit Kindern, Lohnersatz wie Elterngeld, besonderen Steuersätzen oder Steuerermäßigungen geht der Vergleich nicht. Lass „privat“ weg.");
  const p: Privatangaben = {
    zusammenveranlagung: l.antwort("zusammenveranlagung"),
    zuVersteuerndesEinkommen: l.positiv("zuVersteuerndesEinkommen"),
    freierPauschbetrag: l.positiv("freierPauschbetrag"),
    werbungskosten: l.positiv("werbungskosten"),
    taetigMitEinfluss: l.antwort("taetigMitEinfluss"),
  };
  const hoechstens = ladeWissen("ausschuettung", jahr).wert(p.zusammenveranlagung ? "pauschbetragZusammen" : "pauschbetrag");
  if (p.freierPauschbetrag > hoechstens) l.melde(`„freierPauschbetrag“ ist höchstens ${alsText(hoechstens)}.`);
  l.unbekannteFelder();
  return p;
}

function leseEmpfaenger(l: HoldingLeser, jahr: number): Empfaenger {
  const art = l.auswahl("art", ["privat", "gmbh"] as const);
  const e: Empfaenger = {
    name: l.text("name"), anschrift: l.text("anschrift"), vertretenDurch: l.textOderNull("vertretenDurch"), anteil: l.groesserNull("anteil"), art,
    kirchensteuer: "keine", kirchenabfrage: null, religionsgemeinschaft: null, privat: null,
  };
  if (e.anteil % 100 !== 0) l.melde("„anteil“ muss auf volle Euro lauten (§ 5 Abs. 2 GmbHG).");
  if (art === "gmbh") {
    if (e.vertretenDurch === null) l.melde("„vertretenDurch“ fehlt: Wer handelt für diese Firma?");
    for (const feld of ["kirchensteuer", "kirchenabfrage", "religionsgemeinschaft", "privat"]) if (l.hat(feld)) l.melde(`„${feld}“ gibt es nur bei „art“: „privat“.`);
    return e;
  }
  e.kirchensteuer = l.auswahl("kirchensteuer", KIRCHENSTEUERSAETZE);
  e.kirchenabfrage = l.auswahl("kirchenabfrage", KIRCHENABFRAGEN);
  e.religionsgemeinschaft = l.textOderNull("religionsgemeinschaft");
  if (e.kirchensteuer !== "keine" && e.kirchenabfrage !== "abgefragt") l.melde("Den Kirchensteuersatz nennt nur die Antwort des Bundeszentralamts für Steuern. Trag bis dahin „kirchensteuer“: „keine“ und „kirchenabfrage“: „offen“ ein.");
  if ((e.kirchensteuer !== "keine") !== (e.religionsgemeinschaft !== null)) l.melde("„religionsgemeinschaft“ gehört genau dann dazu, wenn Kirchensteuer abzuziehen ist. Der Name steht in der Antwort auf die Abfrage.");
  if (l.hat("privat")) {
    if (e.kirchensteuer !== "keine") l.melde("Mit Kirchensteuer geht der Vergleich der privaten Steuer nicht. Lass „privat“ weg.");
    e.privat = lesePrivat(l.abschnitt("privat"), jahr);
  }
  return e;
}

function pruefeTage(l: HoldingLeser, d: Ausschuettungsdatei, heute: Tag): void {
  const a = d.abschluss;
  if (a.festgestelltAm <= tag(a.jahr, 12, 31)) l.melde(`Der Abschluss ${a.jahr} kann nicht vor dem Ende des Jahres festgestellt sein. Vorabausschüttungen werden nicht unterstützt.`);
  if (a.festgestelltAm > heute) l.melde("„festgestelltAm“ liegt in der Zukunft. Zuerst stellen die Gesellschafter den Abschluss fest. Soll beides in einer Versammlung geschehen, schreibt „offenlegung --protokoll“ die Vorlage. Trag den Tag danach hier ein.");
  if (d.beschlossenAm < a.festgestelltAm) l.melde("„beschlossenAm“ liegt vor der Feststellung des Abschlusses. Das wird nicht unterstützt.");
  if (d.auszahlungAm < d.beschlossenAm) l.melde("„auszahlungAm“ liegt vor dem Beschluss. Das wird nicht unterstützt.");
  if (jahrVon(d.auszahlungAm) !== jahrVon(d.beschlossenAm)) {
    l.melde("Beschluss und Auszahlung liegen in verschiedenen Jahren. Wer die Gesellschaft beherrscht, muss die Ausschüttung in der Regel schon im Jahr des Beschlusses versteuern (H 20.2 EStH), die Bescheinigung nennt aber das Jahr der Auszahlung. Das wird nicht unterstützt. Ist noch nichts beschlossen, wählt beide Tage im selben Jahr.");
  }
  if (d.ausgezahltAm !== null && d.ausgezahltAm > heute) l.melde("„ausgezahltAm“ liegt in der Zukunft. Trag den Tag erst ein, wenn das Geld überwiesen ist, bis dahin null.");
  if (d.ausgezahltAm !== null && d.ausgezahltAm < d.auszahlungAm) l.melde(`Ausgezahlt wurde vor dem beschlossenen Tag, dem ${tagAlsText(d.auszahlungAm)}. Wann die Steuer dann fällig war, ist nicht eindeutig. Das wird nicht unterstützt.`);
  if (d.ausgezahltAm !== null && jahrVon(d.ausgezahltAm) !== jahrVon(d.auszahlungAm)) l.melde(`Ausgezahlt wurde erst nach dem Jahr des Beschlusses. Die Steuer war trotzdem am beschlossenen Tag fällig, dem ${tagAlsText(d.auszahlungAm)} (§ 44 Abs. 2 EStG). Der Rest wird nicht unterstützt.`);
}

function pruefeBetraege(l: HoldingLeser, d: Ausschuettungsdatei): void {
  const { abschluss: a, vorjahresende: v } = d;
  const jahr = jahrVon(d.auszahlungAm);
  const anteile = summe(d.gesellschafter.map((g) => g.anteil));
  if (d.gesellschafter.length === 0) l.melde("„gesellschafter“ ist leer. Trag alle ein.");
  else if (anteile !== d.stammkapital) l.melde(`Die Anteile der Gesellschafter ergeben ${alsText(anteile)}, das Stammkapital ist ${alsText(d.stammkapital)}. Trag alle mit ihrem Anteil ein.`);
  else if (d.gesellschafter.some((g) => (BigInt(d.betrag) * BigInt(g.anteil)) % BigInt(anteile) !== 0n)) l.melde("„betrag“ lässt sich nicht auf den Cent genau nach Anteilen verteilen. Bitte einen Betrag wählen, der aufgeht.");
  if (new Set(d.gesellschafter.map((g) => g.name)).size !== d.gesellschafter.length) l.melde("Zwei Gesellschafter haben denselben Namen. Mach sie unterscheidbar.");
  if (d.gesellschafter.length > 1 && d.gesellschafter.some((g) => g.kirchenabfrage === "kein-mitglied")) l.melde("„kein-mitglied“ gibt es nur bei einem einzigen Gesellschafter, der die Geschäfte selbst führt (Rn. 46 des Ländererlasses). Bei mehreren ist die Abfrage nötig.");

  if (ugRegelnGelten(d.rechtsform, d.stammkapital, jahr)) {
    const pflicht = ugRuecklage(a.jahresergebnis, Math.max(-a.vortrag, 0), jahr);
    if (a.gesetzlicheRuecklage < pflicht) l.melde(`Eine UG muss aus diesem Gewinn mindestens ${alsText(pflicht)} in die gesetzliche Rücklage legen (§ 5a Abs. 3 GmbHG), angegeben sind ${alsText(a.gesetzlicheRuecklage)}.`);
  } else if (a.gesetzlicheRuecklage !== 0) l.melde("„gesetzlicheRuecklage“ gibt es nur bei einer UG mit weniger als 25.000 € Stammkapital. Andere Rücklagen werden nicht unterstützt.");
  const stand = { ...a, schonAusgeschuettet: a.spaeterAusgeschuettet + d.fruehereAusschuettungen };
  if (d.betrag > verteilbar(stand)) l.melde(verteilbarText(stand));
  // § 5a Abs. 3 Satz 2 Nr. 2 GmbHG: Einen Verlust deckt zuerst der Gewinnvortrag, erst danach die gesetzliche Rücklage. Dieser Teil ist also nicht mehr frei.
  const nachVerlust = Math.max(verteilbar(stand) - a.spaetererVerlust, 0);
  if (a.spaetererVerlust > 0 && d.betrag > nachVerlust) l.melde(`Nach dem späteren Verlust von ${alsText(a.spaetererVerlust)} sind nur noch ${alsText(nachVerlust)} frei. Den Verlust muss zuerst der Gewinnvortrag decken, nicht die gesetzliche Rücklage der UG (§ 5a Abs. 3 GmbHG).`);

  for (const fehler of pruefeStand({ stammkapital: d.stammkapital, forderung: 0, nichtEingefordert: v.nichtEingefordert }, d.rechtsform, jahr, false)) l.melde(fehler);
  // In der Bilanz fehlt, was nicht eingefordert ist. Die Grenze unten zieht trotzdem das ganze Stammkapital ab, das ist die sichere Seite (§ 30 Abs. 1 GmbHG).
  const kapital = d.stammkapital - v.nichtEingefordert;
  if (a.jahr === jahr - 1 && v.eigenkapital < kapital + a.jahresergebnis + a.vortrag) {
    l.melde(`„eigenkapital“ passt nicht zum Abschluss: Stammkapital${v.nichtEingefordert > 0 ? " ohne den nicht eingeforderten Teil" : ""}, Vortrag und Jahresergebnis sind zusammen schon ${alsText(kapital + a.jahresergebnis + a.vortrag)}.`);
  }
  const mindestverlust = kapital + a.jahresergebnis + a.vortrag - a.spaeterAusgeschuettet - v.eigenkapital;
  if (a.jahr < jahr - 1 && ugRegelnGelten(d.rechtsform, d.stammkapital, jahr) && a.spaetererVerlust < mindestverlust) {
    l.melde(`„spaetererVerlust“ passt nicht zu „eigenkapital“: Seit dem Abschluss ${a.jahr} fehlen mindestens ${alsText(mindestverlust)}.`);
  }
  const frei = v.eigenkapital - d.stammkapital - a.gesetzlicheRuecklage - d.fruehereAusschuettungen;
  if (d.betrag > frei) l.melde(`Über dem Stammkapital und der gesetzlichen Rücklage aus diesem Abschluss lagen am 31.12.${jahr - 1} nur ${alsText(Math.max(frei, 0))}, frühere Ausschüttungen abgezogen. Mehr auszuzahlen kann das Stammkapital oder die Rücklage angreifen (§§ 5a und 30 GmbHG). Das wird nicht unterstützt.`);
}

export function leseAusschuettung(inhalt: string, heute: Tag): Ausschuettungsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== AUSSCHUETTUNG_FORMAT) throw new SteuernFehler(`„format“ muss "${AUSSCHUETTUNG_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Ausschüttungsdatei", fehler);
  l.roh("format");

  // Zuerst die Ausschlüsse: Wer hier schon scheitert, soll nicht erst Zahlen suchen.
  const x = l.abschnitt("ausschluss");
  for (const [feld, text] of Object.entries(AUSSCHUETTUNG_AUSSCHLUESSE) as [AusschuettungAusschluss, string][]) {
    if (x.antwort(feld)) x.melde(`Nicht unterstützt: ${text} Bitte fachlich klären lassen.`);
  }
  x.unbekannteFelder();

  const b = l.abschnitt("beschluss");
  const auszahlungAm = b.tag("auszahlungAm");
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const jahr = jahrVon(auszahlungAm);
  ladeWissen("ausschuettung", jahr);
  b.nur("alleAnwesend", true, "Sind nicht alle Gesellschafter anwesend oder vertreten, kommt es auf Form und Frist der Einladung an (§ 51 GmbHG). Das wird nicht unterstützt.");
  b.nur("besondereRegeln", false, "Regelt der Gesellschaftsvertrag Mehrheiten, Stimmen oder Gewinnverteilung anders als das Gesetz, passt die Vorlage nicht. Das wird nicht unterstützt.");
  const [a, v] = [l.abschnitt("abschluss"), l.abschnitt("vorjahresende")];
  if (!l.hat("ausgezahltAm")) l.melde("„ausgezahltAm“ fehlt. Ist das Geld noch nicht überwiesen, null eintragen.");
  const abschlussjahr = a.ganzeZahl("jahr", 2000, jahr - 1);
  const aelter = abschlussjahr < jahr - 1;
  if (aelter && !a.hat("spaeterAusgeschuettet")) a.melde(`„spaeterAusgeschuettet“ fehlt: Was wurde vom 01.01.${abschlussjahr + 1} bis zum 31.12.${jahr - 1} ausgeschüttet, vor Steuern? Der Abschluss ${abschlussjahr} zeigt dieses Geld noch im Vortrag. War es nichts, "0,00" eintragen.`);
  if (!aelter && a.hat("spaeterAusgeschuettet")) a.melde(`„spaeterAusgeschuettet“ gibt es nur, wenn der Abschluss älter ist als ${jahr - 1}. Was ${jahr} schon ausgeschüttet wurde, gehört unter „fruehereAusschuettungen“.`);
  const [rechtsform, stammkapital] = [l.auswahl("rechtsform", ["gmbh", "ug"] as const), l.groesserNull("stammkapital")];
  const mitVerlustfrage = aelter && ugRegelnGelten(rechtsform, stammkapital, jahr);
  if (mitVerlustfrage && !a.hat("spaetererVerlust")) a.melde(`„spaetererVerlust“ fehlt: Wie viel Verlust hat die UG vom 01.01.${abschlussjahr + 1} bis zum 31.12.${jahr - 1} gemacht? Bei mehreren Jahren alle Verlustjahre zusammen, ohne Minus. War es keiner, "0,00" eintragen.`);
  if (!mitVerlustfrage && a.hat("spaetererVerlust")) a.melde(`„spaetererVerlust“ gibt es nur bei einer UG mit weniger als 25.000 € Stammkapital, wenn der Abschluss älter ist als ${jahr - 1}.`);
  if (!v.hat("nichtEingefordert")) v.melde(`„nichtEingefordert“ fehlt: Welchen Teil des Stammkapitals hatten die Gesellschafter am 31.12.${jahr - 1} noch nicht eingefordert? War es keiner, "0,00" eintragen.`);
  const d: Ausschuettungsdatei = {
    firma: l.text("firma"), anschrift: l.text("anschrift"), sitz: l.text("sitz"), registergericht: l.text("registergericht"), registernummer: l.text("registernummer"),
    rechtsform, stammkapital,
    abschluss: { jahr: abschlussjahr, festgestelltAm: a.tag("festgestelltAm"), jahresergebnis: a.betrag("jahresergebnis"), vortrag: a.betrag("vortrag"), gesetzlicheRuecklage: a.positiv("gesetzlicheRuecklage"), spaeterAusgeschuettet: a.hat("spaeterAusgeschuettet") ? a.positiv("spaeterAusgeschuettet") : 0, spaetererVerlust: a.hat("spaetererVerlust") ? a.positiv("spaetererVerlust") : 0 },
    vorjahresende: { eigenkapital: v.positiv("eigenkapital"), nichtEingefordert: v.positiv("nichtEingefordert"), einlagekonto: v.positiv("einlagekonto") },
    fruehereAusschuettungen: l.positiv("fruehereAusschuettungen"),
    ort: b.text("ort"), beschlossenAm: b.tag("beschlossenAm"), auszahlungAm, betrag: b.groesserNull("betrag"),
    ausgezahltAm: l.roh("ausgezahltAm") === null || !l.hat("ausgezahltAm") ? null : l.tag("ausgezahltAm"),
    gesellschafter: l.liste("gesellschafter", (g) => leseEmpfaenger(g, jahr)),
  };
  for (const teil of [a, v, b, l]) teil.unbekannteFelder();
  if (!REGISTERNUMMER.test(d.registernummer)) l.melde("„registernummer“ hat die Form „HRB 12345“, mit Buchstaben dahinter nur, wenn sie im Handelsregister stehen.");
  // Erst wenn alle Felder lesbar sind, haben die Vergleiche einen Sinn.
  if (fehler.length === 0) {
    pruefeTage(l, d, heute);
    pruefeBetraege(l, d);
  }
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return d;
}
