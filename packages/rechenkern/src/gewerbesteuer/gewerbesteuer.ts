import type { Buchhaltung } from "../buchungen/format.ts";
import { auf, ab, einkunft } from "../einkommensteuer/runden.ts";
import { type Euer, berechneEuer } from "../euer/euer.ts";
import { type Feststellung, berechneFeststellung } from "../feststellung/feststellung.ts";
import type { Feststellungsangaben } from "../feststellung/format.ts";
import { type Tag, jahrVon, tag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { type Quelle, ladeWissen } from "../gemeinsam/wissen.ts";
import type { Eintragung } from "../holding/ausfuellhilfe.ts";
import { abgerundet, gewerbesteuer, hinzurechnungFinanzierung, vomHundert } from "../holding/steuern.ts";
import { verlustabzug } from "../verluste/verlustabzug.ts";
import { fristSteuererklaerungen } from "../ueberblick/ueberblick.ts";
import { type Finanzierungskosten, GEWST_NICHT_UNTERSTUETZT, type Gewerbesteuerangaben } from "./format.ts";

export interface Finanzierungsposten {
  text: string;
  /** voller Betrag, in vollen Euro */
  betragCent: Cent;
  anteilProzent: number;
  zaehltCent: Cent;
}

export interface Gewerbesteuererklaerung {
  art: "gewerbesteuererklaerung";
  jahr: number;
  betrieb: string;
  gemeinde: string;
  hebesatz: number;
  /** Gewinn laut EÜR, mit Cent */
  gewinnEuerCent: Cent;
  /** Nur GbR: was zum Gewinn laut EÜR dazukommt (H 7.1 (3) GewStH) und abgeht (R 10a.3 Abs. 3 Satz 2 GewStR) */
  gbr: { verguetungenCent: Cent; eigeneKostenCent: Cent } | null;
  /** in vollen Euro, zu deinen Gunsten gerundet */
  gewinnCent: Cent;
  finanzierung: { posten: Finanzierungsposten[]; summeCent: Cent; freibetragCent: Cent };
  hinzurechnungCent: Cent;
  spendenCent: Cent;
  /** vor dem Abzug alter Verluste */
  gewerbeertragVorVerlustCent: Cent;
  verlustabzugCent: Cent;
  /** nach dem Abzug alter Verluste, auf volle 100 € abgerundet, mindestens 0 */
  gewerbeertragCent: Cent;
  freibetragCent: Cent;
  messbetragCent: Cent;
  gewerbesteuerCent: Cent;
  vorauszahlungenCent: Cent;
  /** Nachzahlung, negativ: Erstattung */
  abschlussCent: Cent;
  verlustvortragJahresendeCent: Cent;
  abgabe: { pflicht: boolean; gruende: string[]; frist: Tag };
  eintragungen: Omit<Eintragung, "schluessel">[];
  hinweise: string[];
  /** Teil der Hinweise: muss vor der Abgabe geklärt sein */
  offen: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

/** Miete und Zinsen für ein Arbeitszimmer stehen in einer eigenen Zeile, zählen aber wie andere (§ 8 Nr. 1 Buchst. a und e GewStG). */
const imArbeitszimmer = (euer: Euer, kategorien: readonly string[]): Cent => (kategorien.includes("miete") ? (euer.arbeitszimmer?.mieteCent ?? 0) : 0) + (kategorien.includes("schuldzinsenUebrige") ? (euer.arbeitszimmer?.zinsenCent ?? 0) : 0);
const stand = (euer: Euer, ...kategorien: string[]): Cent => summe(euer.ausgaben.filter((p) => kategorien.includes(p.schluessel)).map((p) => p.betragCent)) + imArbeitszimmer(euer, kategorien);

/** In diesen Kategorien können Lizenzen und Mieten stecken, ohne dass die Buchungsdatei es zeigt. */
const VERSTECKT = ["fremdleistungen", "grundstueck", "telekommunikation", "reise", "fortbildung", "edv", "werbung", "uebrige"];

const GEBUCHT = { schuldzinsen: ["schuldzinsenAnlage", "schuldzinsenUebrige"], mieteGeraete: ["mieteBeweglich"], mieteRaeume: ["miete"] } as const;
type Gebucht = keyof typeof GEBUCHT;

const weichtAb = (f: Finanzierungskosten, euer: Euer): boolean => (Object.keys(GEBUCHT) as Gebucht[]).some((feld) => f[feld] !== null && f[feld] !== stand(euer, ...GEBUCHT[feld]));

/** Nimmt die Beträge aus der Buchungsdatei, außer die Gewerbesteuerdatei nennt andere. Weniger als gebucht braucht einen Grund. */
function finanzierungskosten(f: Finanzierungskosten, euer: Euer, fehler: string[]): Record<Gebucht | "lizenzen", Cent> {
  const nimm = (feld: Gebucht): Cent => {
    const gebucht = stand(euer, ...GEBUCHT[feld]);
    const angegeben = f[feld];
    if (angegeben === null) {
      if (gebucht < 0) fehler.push(`„${feld}“: In der Buchungsdatei ist die Summe negativ (${alsText(gebucht)}). Trag den Betrag in der Gewerbesteuerdatei selbst ein.`);
      return gebucht;
    }
    if (angegeben < gebucht && f.begruendung === null) fehler.push(`„${feld}“: Du gibst ${alsText(angegeben)} an, gebucht sind ${alsText(gebucht)}. Stimmt das, schreib den Grund in „begruendung“, z. B. Nebenkosten laut Mietvertrag. Sonst null eintragen.`);
    return angegeben;
  };
  return {
    schuldzinsen: nimm("schuldzinsen"),
    mieteGeraete: nimm("mieteGeraete"),
    mieteRaeume: nimm("mieteRaeume"),
    lizenzen: f.lizenzen,
  };
}

/** Was eine GbR zusätzlich braucht. Ihr Gewinn kommt aus der Feststellung, mit Vergütungen und eigenen Kosten der Beteiligten. */
function pruefeGbr(a: Gewerbesteuerangaben, f: Feststellungsangaben | null, fehler: string[]): void {
  if (f === null) {
    fehler.push("Bei einer GbR zählen auch Vergütungen an die Beteiligten (H 7.1 (3) GewStH) und deren eigene Kosten (R 10a.3 Abs. 3 Satz 2 GewStR). Dafür fehlt die Feststellungsdatei. Häng sie mit --anlage an, das Format steht in docs/feststellungsdatei.md.");
    return;
  }
  if (f.art !== "gewerblich") fehler.push(`In der Feststellungsdatei ist „art“ „${f.art}“. Gewerbesteuer gibt es nur bei „gewerblich“.`);
  if (f.gewerbesteuer?.art === "hebesatz" && f.gewerbesteuer.hebesatz !== a.hebesatz) fehler.push(`Der Hebesatz ist ${a.hebesatz} %, in der Feststellungsdatei stehen ${f.gewerbesteuer.hebesatz} %. Bitte am Bescheid oder bei der Gemeinde prüfen.`);
  if (a.spenden.length > 0) fehler.push("Spenden einer GbR werden nicht unterstützt. Sie gehören auch in die Feststellungserklärung und werden dort auf die Beteiligten verteilt (§ 10b EStG). Bitte an eine Steuerberatung wenden.");
  if (a.verlustvortrag > 0 && a.gleicheBeteiligteSeitVerlust === null) fehler.push("„gleicheBeteiligteSeitVerlust“ fehlt: true, wenn der Verlust in dieser GbR entstand und seitdem dieselben Personen mit denselben Anteilen beteiligt sind, sonst false.");
  if (a.verlustvortrag > 0 && a.gleicheBeteiligteSeitVerlust === false) fehler.push("Seit dem Verlust haben sich Beteiligte oder Anteile geändert. Dann zählt der alte Verlust nur noch zum Teil und wird für jede Person einzeln gerechnet (§ 10a Satz 4 und 5 GewStG, R 10a.3 Abs. 3 GewStR). Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.");
}

function pruefe({ jahr, firma }: Buchhaltung, a: Gewerbesteuerangaben, f: Feststellungsangaben | null, fehler: string[]): void {
  if (firma.rechtsform === "freiberufler") fehler.push("In der Buchungsdatei steht „freiberufler“. Freie Berufe zahlen keine Gewerbesteuer. Ob du einen freien Beruf oder ein Gewerbe hast, entscheidet das Finanzamt, nicht dieses Programm (§ 15 Abs. 2, § 18 EStG).");
  if (firma.rechtsform === "ug" || firma.rechtsform === "gmbh") fehler.push("UG und GmbH haben keinen Freibetrag und brauchen eine Bilanz. Ihre Gewerbesteuer rechnen die Befehle „gmbh“ und „holding“.");
  if (firma.rechtsform === "gbr") pruefeGbr(a, f, fehler);
  else {
    if (f !== null) fehler.push("Eine Feststellungsdatei gehört nur zu einer GbR. Bitte ohne --anlage rechnen.");
    if (a.gleicheBeteiligteSeitVerlust !== null) fehler.push("„gleicheBeteiligteSeitVerlust“ gibt es nur bei einer GbR. Bitte weglassen.");
  }
  if (jahr !== a.jahr) fehler.push(`Die Buchungsdatei ist für ${jahr}, die Gewerbesteuerdatei für ${a.jahr}. Beide müssen dasselbe Jahr haben.`);
  if (firma.name !== a.betrieb) fehler.push(`Die Buchungsdatei gehört zu „${firma.name}“, die Gewerbesteuerdatei zu „${a.betrieb}“. Der Name muss genau gleich sein.`);
  if (firma.ende && jahrVon(firma.ende) <= jahr) fehler.push("Der Betrieb endete in diesem Jahr oder davor. Gewinne aus dem Ende des Betriebs zählen anders (R 7.1 Abs. 3 GewStR). Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.");
  if (firma.gruendung && jahrVon(firma.gruendung) >= jahr && a.verlustvortrag > 0) fehler.push("Der Betrieb begann erst in diesem Jahr. Ein Verlust aus Vorjahren kann dann nicht festgestellt sein. Bitte „verlustvortrag“ prüfen.");
}

/** Die Feststellungsdatei gibt ihre Werte an die Einkommensteuer weiter. Passen sie nicht zu dieser Rechnung, ist eine der beiden falsch. */
function pruefeWiderspruch(f: NonNullable<Feststellung["gewerbesteuer"]>, messbetrag: Cent, steuer: Cent): void {
  if (f.messbetragCent === messbetrag && f.zuZahlenCent === steuer) return;
  throw new SteuernFehler(`Gewerbesteuerdatei und Feststellungsdatei widersprechen sich. Nach der Gewerbesteuerdatei sind es ${alsText(messbetrag)} Messbetrag und ${alsText(steuer)} Gewerbesteuer, nach der Feststellungsdatei ${alsText(f.messbetragCent)} und ${alsText(f.zuZahlenCent)}. ${f.geschaetzt
    ? "Die Feststellungsdatei schätzt nur mit dem Hebesatz, ohne Hinzurechnungen und alte Verluste."
    : "Stehen dort Werte aus Bescheiden, vergleicht sie zuerst mit euren Angaben."} Prüft beide Dateien. Zum Rechnen tragt in der Feststellungsdatei bei „gewerbesteuer“ {"offen": true} ein. Danach gehören dort die Werte aus den Bescheiden hinein, vorher die aus dieser Rechnung.`);
}

/** Vom Gewinn laut EÜR bis zur Gewerbesteuer. Gerundet wird jede Angabe auf volle Euro zu Gunsten des Menschen, wie es die ELSTER-Hilfe erlaubt. */
export function berechneGewerbesteuererklaerung(buchhaltung: Buchhaltung, a: Gewerbesteuerangaben, angehaengt: Feststellungsangaben | null = null): Gewerbesteuererklaerung {
  const { jahr } = a;
  const fehler: string[] = [];
  pruefe(buchhaltung, a, angehaengt, fehler);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const w = ladeWissen("gewerbesteuererklaerung", jahr);
  const allgemein = ladeWissen("gewerbesteuer", jahr);
  const est = ladeWissen("einkommensteuer", jahr);

  const euer = berechneEuer(buchhaltung);
  const gbr = angehaengt && berechneFeststellung(angehaengt, { art: "betrieb", buchhaltung, euer, hinweise: [] });
  const gewinnGenau = gbr ? gbr.summeCent : euer.gewinnCent;
  const gewinn = einkunft(gewinnGenau);
  const kosten = finanzierungskosten(a.finanzierung, euer, fehler);

  // Eine Vergütung kommt beim Gewinn schon ganz dazu. Als Miete oder Zinsen zählte sie doppelt.
  const verguetet = new Set(angehaengt?.beteiligte.flatMap((b) => b.verguetungen));
  const doppelt = euer.ausgaben.filter((p) => Object.values(GEBUCHT).flat().some((k) => k === p.schluessel)).flatMap((p) => p.anteile.filter((x) => verguetet.has(x.id)).map((x) => x.id));
  if (doppelt.length > 0) fehler.push(`Als Miete, Leasing oder Zinsen gebucht, aber auch unter „verguetungen“: ${doppelt.map((id) => `„${id}“`).join(", ")}. „verguetungen“ ist nur für bezahlte Arbeit. Bitte prüfen.`);

  const posten: Finanzierungsposten[] = ([
    ["Zinsen für Schulden", kosten.schuldzinsen, 100],
    ["Miete und Leasing von Geräten", kosten.mieteGeraete, w.wert("mieteBeweglichAnteil")],
    ["Miete und Pacht für Räume", kosten.mieteRaeume, w.wert("mieteRaeumeAnteil")],
    ["Lizenzen und andere befristete Rechte", kosten.lizenzen, w.wert("lizenzenAnteil")],
  ] as const).filter(([, betrag]) => betrag > 0).map(([text, betrag, anteilProzent]) => ({ text, betragCent: ab(betrag), anteilProzent, zaehltCent: vomHundert(ab(betrag), anteilProzent) }));
  const finanzierungCent = summe(posten.map((p) => p.zaehltCent));
  const hinzurechnungCent = hinzurechnungFinanzierung(finanzierungCent, jahr);
  const freibetragFinanzierung = allgemein.wert("finanzierungFreibetrag");
  // Elektrische Fahrzeuge zählen nur halb (§ 8 Nr. 1 Buchst. d Satz 2 GewStG). Der volle Anteil ist die Obergrenze.
  const mietfahrzeuge = a.finanzierung.mietfahrzeuge + stand(euer, "kfzLeasing");
  const mitFahrzeugen = finanzierungCent + vomHundert(mietfahrzeuge, w.wert("mieteBeweglichAnteil"));
  if (mietfahrzeuge > 0 && mitFahrzeugen > freibetragFinanzierung) fehler.push(`„mietfahrzeuge“: Mit Miete und Leasing für Fahrzeuge (${alsText(mietfahrzeuge)}) können Zinsen, Mieten und Lizenzen über ${alsText(freibetragFinanzierung)} liegen. Dann kommt es auf jedes Fahrzeug an, denn elektrische zählen nur halb (§ 8 Nr. 1 Buchst. d GewStG). Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);

  const spendenCent = summe(a.spenden.map((s) => auf(s.betrag)));
  const spendenHoechstens = vomHundert(Math.max(gewinn, 0), w.wert("spendenHoechstens"));
  if (spendenCent > spendenHoechstens) fehler.push(`Die Spenden von ${alsText(spendenCent)} liegen über ${w.wert("spendenHoechstens")} % des Gewinns (${alsText(spendenHoechstens)}). Der Rest wird in spätere Jahre übertragen, oder es gilt eine andere Grenze nach Umsatz und Löhnen (§ 9 Nr. 5 GewStG). Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);
  if (fehler.length > 0) throw new SteuernFehler(fehler);

  const vorVerlust = gewinn + hinzurechnungCent - spendenCent;
  const verlust = verlustabzug("gewerbesteuer", vorVerlust, a.verlustvortrag, jahr);
  // Erst abrunden, dann der Freibetrag (§ 11 Abs. 1 Satz 3 GewStG).
  const ertrag = abgerundet(Math.max(vorVerlust - verlust.abzug, 0), 100, allgemein.wert("ertragAbrundung"));
  const freibetragCent = Math.min(est.wert("gewerbesteuerFreibetrag"), ertrag);
  const steuer = gewerbesteuer(ertrag - freibetragCent, a.hebesatz, jahr);

  if (gbr?.gewerbesteuer) pruefeWiderspruch(gbr.gewerbesteuer, steuer.messbetrag, steuer.gewerbesteuer);

  // Die Pflicht hängt am Betrag mit Cent, nicht am gerundeten.
  const genau = gewinnGenau + hinzurechnungCent - summe(a.spenden.map((s) => s.betrag));
  const grenze = w.wert("erklaerungspflichtUeber");
  const gruende = [
    ...(genau > grenze ? [`Der Gewerbeertrag liegt über ${alsText(grenze)} (§ 25 Abs. 1 Nr. 1 GewStDV).`] : []),
    ...(a.verlustvortrag > 0 ? ["Zum Ende des Vorjahres ist ein Gewerbeverlust festgestellt (§ 25 Abs. 1 Nr. 6 GewStDV)."] : []),
    ...(a.vomFinanzamtVerlangt ? ["Das Finanzamt verlangt die Erklärung (§ 25 Abs. 1 Nr. 7 GewStDV)."] : []),
  ];

  const gewinnzeile = allgemein.datei.zeilen["gewinn"];
  const eintrag = (was: string, betragCent: Cent, zeile: string | null = null): Omit<Eintragung, "schluessel"> => ({ vordruck: "GewSt 1 A", was, betragCent, zeile });
  const quellen = [...["gewstg7", "gewstg8", "gewstg9", "gewstg28", "gewstdv25", "gewsth"].flatMap((q) => w.datei.quellen[q] ?? []), ...["gewstg10a", "gewstg11", "gewstr14", "elsterGewst"].flatMap((q) => allgemein.datei.quellen[q] ?? []), ...(gbr ? ["gewstg5", "gewsth7", "gewstr10a"].flatMap((q) => w.datei.quellen[q] ?? []) : [])];

  return {
    art: "gewerbesteuererklaerung", jahr, betrieb: a.betrieb, gemeinde: a.gemeinde, hebesatz: a.hebesatz,
    gewinnEuerCent: euer.gewinnCent,
    gbr: gbr && { verguetungenCent: summe(gbr.beteiligte.map((b) => b.verguetungCent)), eigeneKostenCent: summe(gbr.beteiligte.map((b) => b.eigeneKostenCent)) },
    gewinnCent: gewinn,
    finanzierung: { posten, summeCent: finanzierungCent, freibetragCent: freibetragFinanzierung },
    hinzurechnungCent, spendenCent,
    gewerbeertragVorVerlustCent: vorVerlust,
    verlustabzugCent: verlust.abzug,
    gewerbeertragCent: ertrag, freibetragCent,
    messbetragCent: steuer.messbetrag, gewerbesteuerCent: steuer.gewerbesteuer,
    vorauszahlungenCent: a.vorauszahlungen, abschlussCent: steuer.gewerbesteuer - a.vorauszahlungen,
    verlustvortragJahresendeCent: verlust.rest,
    abgabe: { pflicht: gruende.length > 0, gruende, frist: fristSteuererklaerungen(jahr) },
    eintragungen: [
      eintrag("Gewinn aus Gewerbebetrieb", gewinn, gewinnzeile?.status === "belegt" ? String(gewinnzeile.zeile) : null),
      ...posten.map((p) => eintrag(`${p.text}, voller Betrag`, p.betragCent)),
      ...a.spenden.map((s) => eintrag(`Spende an ${s.an}`, auf(s.betrag))),
    ],
    hinweise: hinweise({ euer, a, gbr, verguetet, messbetrag: steuer.messbetrag, steuer: steuer.gewerbesteuer, mitFahrzeugen, mietfahrzeuge, freibetragFinanzierung, stufe: allgemein.wert("ertragAbrundung"), messbetragJeStufe: vomHundert(allgemein.wert("ertragAbrundung"), allgemein.wert("messzahl")), hinzurechnungCent, vorVerlust, abzug: verlust.abzug, rest: verlust.rest, pflicht: gruende.length > 0, buchhaltung }),
    offen: gbr?.nichtZugeordnet ?? [],
    quellen,
    nichtUnterstuetzt: GEWST_NICHT_UNTERSTUETZT,
  };
}

interface Lage {
  euer: Euer;
  a: Gewerbesteuerangaben;
  gbr: Feststellung | null;
  /** Buchungen, mit denen die GbR die Arbeit ihrer Beteiligten bezahlt hat */
  verguetet: ReadonlySet<string>;
  messbetrag: Cent;
  steuer: Cent;
  /** Finanzierungskosten, Mietfahrzeuge mit dem höchsten Anteil */
  mitFahrzeugen: Cent;
  /** kurz gemietete und geleaste Fahrzeuge zusammen */
  mietfahrzeuge: Cent;
  freibetragFinanzierung: Cent;
  /** Auf ein Vielfaches davon wird der Gewerbeertrag abgerundet */
  stufe: Cent;
  messbetragJeStufe: Cent;
  hinzurechnungCent: Cent;
  vorVerlust: Cent;
  abzug: Cent;
  rest: Cent;
  pflicht: boolean;
  buchhaltung: Buchhaltung;
}

function hinweise(x: Lage): string[] {
  const { euer, a, gbr } = x;
  const verguetung = (k: string): Cent => summe(euer.ausgaben.filter((p) => p.schluessel === k).flatMap((p) => p.anteile.filter((t) => x.verguetet.has(t.id)).map((t) => t.betragCent)));
  const versteckt = summe(VERSTECKT.map((k) => Math.max(stand(euer, k) - verguetung(k), 0))) + summe((gbr?.beteiligte ?? []).map((b) => b.eigeneKostenCent));
  const begonnen = x.buchhaltung.firma.gruendung;
  return [
    ...(gbr ? gbr.gewinnhinweise : euer.hinweise),
    ...(a.finanzierung.begruendung && weichtAb(a.finanzierung, euer) ? [`Bei den Finanzierungskosten weichst du von der Buchungsdatei ab. Dein Grund: ${a.finanzierung.begruendung}`] : []),
    // Obergrenze mit vollen Beträgen. Liegt auch sie im Freibetrag, kann nichts fehlen.
    ...(x.mitFahrzeugen + versteckt > x.freibetragFinanzierung && versteckt > 0 ? [`In anderen Kosten (${alsText(versteckt)}, z. B. Software, Werbung, Reisen, Fremdleistungen) können Mieten oder Lizenzen stecken. Zusammen mit den Finanzierungskosten können sie über ${alsText(x.freibetragFinanzierung)} liegen und die Steuer erhöhen. Prüf das und trag sie ein.`] : []),
    ...(x.mietfahrzeuge > 0 ? [`Miete und Leasing für Fahrzeuge (${alsText(x.mietfahrzeuge)}) ändert die Steuer nicht: Auch damit bleiben Zinsen, Mieten und Lizenzen im Freibetrag von ${alsText(x.freibetragFinanzierung)}. Der Betrag steht deshalb nicht in den Tabellen. Fragt „Mein ELSTER“ danach, trag ihn dort selbst ein.`] : []),
    // Auch knapp unter dem Freibetrag: Das Abrunden der vier Beträge nimmt zusammen weniger als 2 € weg.
    ...(x.mitFahrzeugen + 2_00 > x.freibetragFinanzierung ? [`Offen: Wie das Finanzamt bei der Hinzurechnung die Zwischenschritte rundet, ist nicht belegt. Das Programm rundet jeden Betrag auf volle Euro ab und rechnet dann mit Cent. Liegt der Gewerbeertrag dicht an vollen ${alsText(x.stufe)}, kann der Messbetrag um rund ${alsText(x.messbetragJeStufe)} abweichen, die Steuer um rund ${alsText(vomHundert(x.messbetragJeStufe, a.hebesatz))}.`] : []),
    ...(x.hinzurechnungCent > 0 ? ["Welche Mieten genau zählen, hängt vom Vertrag ab, z. B. bei Wartungskosten und Messeständen. Auch kurze Mieten zählen (H 8.1 (4) GewStH). Lass die Beträge bei dieser Höhe von einer Steuerberatung prüfen."] : []),
    ...(a.spenden.length > 0 ? ["Spenden zählen nur mit Bestätigung und nur, wenn sie vom Betrieb kamen. In der Buchungsdatei stehen sie als „privatentnahme“, nicht als Ausgabe. Spenden an Parteien zählen hier nicht (§ 9 Nr. 5 GewStG). Trag die Spende auch in der Einkommensteuerdatei ein, dort zählt sie zusätzlich (§ 10b EStG)."] : []),
    ...(x.vorVerlust < 0 ? ["Der Gewerbeertrag ist negativ. Damit der Verlust in späteren Jahren zählt, muss das Finanzamt ihn feststellen. Dafür ist die Erklärung nötig, auch wenn sie sonst keine Pflicht wäre (§ 10a GewStG)."] : []),
    ...(x.abzug > 0 ? ["Alte Verluste werden vor dem Freibetrag abgezogen, auch wenn der Freibetrag allein gereicht hätte. Das lässt sich nicht abwählen (R 10a.1 Abs. 3 GewStR)."] : []),
    ...(begonnen && jahrVon(begonnen) === a.jahr && begonnen > tag(a.jahr, 1, 1) ? ["Der Betrieb begann in diesem Jahr. Der Freibetrag gilt trotzdem in voller Höhe (R 11.1 GewStR)."] : []),
    ...(x.pflicht ? [] : ["Nach deinen Angaben ist die Erklärung keine Pflicht. Verlangt das Finanzamt sie doch, ist sie Pflicht, auch ohne Steuer."]),
    ...(a.vomFinanzamtVerlangt ? ["Nennt das Finanzamt in seinem Schreiben einen anderen Tag, gilt dieser."] : []),
    "Mit Cent rundest du jede Angabe auf volle Euro zu deinen Gunsten. Weicht der Bescheid leicht ab, kann das am Runden liegen.",
    "Das Finanzamt setzt den Messbetrag fest, die Gemeinde die Gewerbesteuer. Erst ihre Bescheide gelten.",
    ...(gbr ? [
      "Die Steuer schuldet die GbR, nicht ihr einzeln (§ 5 Abs. 1 Satz 3 GewStG). Auch der Freibetrag gilt einmal für die ganze GbR.",
      ...(x.vorVerlust < 0 || a.verlustvortrag > 0 ? ["Zu Verlusten einer GbR gibt es in „Mein ELSTER“ die Anlage EMU, die sie auf die Beteiligten verteilt. Sind Beteiligte und Anteile gleich geblieben, braucht ihr sie nicht (R 10a.3 Abs. 3 Satz 6 GewStR, Hilfe in „Mein ELSTER“)."] : []),
      `Die Gewerbesteuer ist keine Betriebsausgabe (§ 4 Abs. 5b EStG). Ein Teil zählt aber bei der Einkommensteuer der Beteiligten (§ 35 EStG). Sobald die Bescheide da sind, tragt Messbetrag und Gewerbesteuer in die Feststellungsdatei ein. Nach dieser Rechnung sind es ${alsText(x.messbetrag)} und ${alsText(x.steuer)}.`,
    ] : ["Die Gewerbesteuer ist keine Betriebsausgabe (§ 4 Abs. 5b EStG). Ein Teil zählt aber bei der Einkommensteuer: Häng diese Datei an den Befehl „est“ an."]),
  ];
}
