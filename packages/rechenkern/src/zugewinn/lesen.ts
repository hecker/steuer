import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsEingabe, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT } from "../holding/format.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { leseObjekt } from "../immobilienverkauf/lesen.ts";
import { ERSTER_BEGINN, leseIndex, leseStand } from "../schenkung/befreiung-lesen.ts";
import {
  type Anteilszahlung, type Ausgleichszahlung, type Ehepartner, type Immobilienzahlung, type Vorausempfang, type Zugewinndatei, ZUGEWINN_ANTEILE_AUSSCHLUESSE, ZUGEWINN_AUSSCHLUESSE, ZUGEWINN_DANACH, ZUGEWINN_ENDEN,
  ZUGEWINN_FORMAT, ZUGEWINN_IMMOBILIE_AUSSCHLUESSE, ZUGEWINN_SACHE_AUSSCHLUESSE,
} from "./format.ts";

const ZAHLUNGSARTEN = ["geld", "immobilie", "gmbh-anteil"] as const;
const BERATUNG = "Bitte vor der Unterschrift an eine Steuerberatung und ein Notariat wenden.";

function pruefeAusschluesse(l: HoldingLeser, fragen: Readonly<Record<string, string>>): void {
  const a = l.abschnitt("ausschluss");
  for (const [frage, text] of Object.entries(fragen)) if (a.antwort(frage)) l.fehler.push(`Nicht unterstützt: ${text} ${BERATUNG}`);
  a.unbekannteFelder();
}

function leseEnde(l: HoldingLeser): Zugewinndatei["ende"] {
  const durch = l.auswahl("durch", ZUGEWINN_ENDEN);
  const e = { durch, stichtag: l.tag("stichtag"), beendetAm: l.tag("beendetAm"), danach: durch === "ehevertrag" ? l.auswahl("danach", ZUGEWINN_DANACH) : null };
  l.unbekannteFelder();
  if (durch === "ehevertrag" && e.stichtag !== e.beendetAm) l.melde("Bei einem Ehevertrag endet die Zugewinngemeinschaft am Tag der Unterschrift beim Notar. „stichtag“ und „beendetAm“ sind dann gleich. Soll sie an einem anderen Tag enden, wird das nicht unterstützt.");
  if (durch === "scheidung" && e.beendetAm <= e.stichtag) l.melde("„beendetAm“ ist der Tag, an dem die Scheidung rechtskräftig wird. Er liegt nach dem „stichtag“, an dem der Antrag zugestellt wurde.");
  return e;
}

function leseGeschenk(l: HoldingLeser, namen: readonly string[], beginn: Tag, stichtag: Tag): Vorausempfang {
  const g = { was: l.text("was"), von: l.text("von"), am: l.tag("am"), wert: l.groesserNull("wert"), nochDa: l.positiv("nochDa"), steuer: l.positiv("steuer") };
  if (!namen.includes(g.von)) l.melde(`„von“ muss ${namen.map((n) => `„${n}“`).join(" oder ")} sein.`);
  if (g.am < beginn || g.am > stichtag) l.melde("Das Geschenk liegt nicht zwischen Beginn und Ende der Zugewinngemeinschaft. Ein Geschenk vor der Ehe gehört zum Vermögen am Anfang.");
  if (g.nochDa > g.wert) l.melde("„nochDa“ ist höher als „wert“. Trag höchstens den Wert am Tag des Geschenks ein (H E 5.1 (5) ErbStH).");
  return g;
}

/** Eine Sache, die auf einen noch nicht entstandenen Anspruch angerechnet wird, rechnet das Programm nicht. */
function pruefeTage(l: HoldingLeser, vertragAm: Tag, uebergangAm: Tag, ende: Zugewinndatei["ende"]): void {
  if (uebergangAm < vertragAm) l.melde("„uebergangAm“ liegt vor „vertragAm“.");
  if (uebergangAm < ende.beendetAm || (ende.durch === "ehevertrag" && vertragAm < ende.beendetAm)) l.melde(`Nicht unterstützt: Die Übertragung liegt vor dem Ende der Zugewinngemeinschaft am ${tagAlsText(ende.beendetAm)}. Der Anspruch ist dann noch nicht entstanden. Das FG Niedersachsen hat eine solche Anrechnung bei einem Grundstück als Kauf behandelt (Urteil vom 16.03.2026, 9 K 170/24). Der BFH prüft das noch (Az. IX R 4/26). Außerdem kann es zuerst eine Schenkung sein. ${BERATUNG}`);
}

function leseImmobilie(l: HoldingLeser, betrag: Cent, ende: Zugewinndatei["ende"], heute: Tag): Immobilienzahlung {
  const vertragAm = l.tag("vertragAm");
  const uebergangAm = l.tag("uebergangAm");
  const objekteInFuenfJahren = l.ganzeZahl("objekteInFuenfJahren", 1, 1000);
  const kosten = l.roh("kosten");
  const roh = l.roh("objekt");
  const daten = istObjekt(roh) ? roh : {};
  const a = istObjekt(daten["anteil"]) ? daten["anteil"] : {};
  const [zaehler, nenner] = [a["zaehler"], a["nenner"]];
  if (daten["verkauf"] !== undefined) l.melde("„objekt“: „verkauf“ weglassen. Preis und Tage kommen aus „betrag“, „vertragAm“ und „uebergangAm“.");
  if (jahrVon(vertragAm) !== jahrVon(uebergangAm)) l.melde(`Nicht unterstützt: Vertrag und Übergang der Immobilie liegen in verschiedenen Jahren. In welchem Jahr der Gewinn dann zählt, ist nicht amtlich belegt. ${BERATUNG}`);
  // Die Immobilienverkaufsdatei rechnet mit dem Preis für das ganze Objekt, angerechnet wird nur der übertragene Anteil.
  const ganz = typeof zaehler === "number" && typeof nenner === "number" && Number.isInteger(zaehler) && Number.isInteger(nenner) && zaehler > 0 && nenner > 0 ? anteil(betrag, nenner, zaehler) : betrag;
  const o = new HoldingLeser({ ...daten, verkauf: { vertragAm, uebergangAm, gezahltAm: uebergangAm, preis: alsEingabe(ganz), kosten } }, "objekt", l.fehler);
  const objekt = leseObjekt(o, jahrVon(uebergangAm), heute);
  o.unbekannteFelder();
  pruefeTage(l, vertragAm, uebergangAm, ende);
  pruefeAusschluesse(l, { ...ZUGEWINN_SACHE_AUSSCHLUESSE, ...ZUGEWINN_IMMOBILIE_AUSSCHLUESSE });
  return { art: "immobilie", betrag, vertragAm, uebergangAm, objekteInFuenfJahren, objekt };
}

function leseAnteile(l: HoldingLeser, betrag: Cent, ende: Zugewinndatei["ende"]): Anteilszahlung {
  const z: Anteilszahlung = {
    art: "gmbh-anteil", betrag, gesellschaft: l.text("gesellschaft"), stammkapital: l.groesserNull("stammkapital"), nennbetrag: l.groesserNull("nennbetrag"), hoechsterAnteil: l.prozent("hoechsterAnteil", 100),
    anschaffungskosten: l.positiv("anschaffungskosten"), kosten: l.positiv("kosten"), vertragAm: l.tag("vertragAm"), uebergangAm: l.tag("uebergangAm"),
  };
  if (z.nennbetrag > z.stammkapital) l.melde("„nennbetrag“ ist höher als „stammkapital“.");
  // Ohne zu runden, mit einem Millionstel Prozent Spielraum für die Eingabe: nennbetrag / stammkapital > hoechsterAnteil
  if (BigInt(z.nennbetrag) * BigInt(100 * EIN_PROZENT) > BigInt(z.hoechsterAnteil + 1) * BigInt(z.stammkapital)) l.melde("„hoechsterAnteil“ ist kleiner als der übertragene Anteil. Gemeint ist der höchste Anteil an der GmbH in den letzten fünf Jahren, in Prozent.");
  pruefeTage(l, z.vertragAm, z.uebergangAm, ende);
  pruefeAusschluesse(l, { ...ZUGEWINN_SACHE_AUSSCHLUESSE, ...ZUGEWINN_ANTEILE_AUSSCHLUESSE });
  return z;
}

function leseZahlung(l: HoldingLeser, ende: Zugewinndatei["ende"], heute: Tag): Ausgleichszahlung {
  const art = l.auswahl("art", ZAHLUNGSARTEN);
  const betrag = l.groesserNull("betrag");
  return art === "immobilie" ? leseImmobilie(l, betrag, ende, heute) : art === "gmbh-anteil" ? leseAnteile(l, betrag, ende) : { art, betrag };
}

export function leseZugewinnausgleich(inhalt: string, heute: Tag): Zugewinndatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Zugewinndatei muss ein JSON-Objekt sein.");
  if (daten["format"] !== ZUGEWINN_FORMAT) throw new SteuernFehler(`Zugewinndatei: „format“ muss "${ZUGEWINN_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Zugewinndatei", fehler);
  l.roh("format");
  const beginn = l.tag("beginn");
  const ende = leseEnde(l.abschnitt("ende"));
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const jahr = jahrVon(ende.beendetAm);
  ladeWissen("zugewinn", jahr); // bricht bei einem Jahr ohne Wissen ab
  if (beginn < ERSTER_BEGINN) l.melde(`„beginn“: Bei älteren Ehen begann die Zugewinngemeinschaft am ${tagAlsText(ERSTER_BEGINN)}. Trag diesen Tag und das Vermögen an diesem Tag ein.`);
  if (beginn >= ende.stichtag) l.melde("„beginn“ muss vor dem „stichtag“ liegen.");

  const personen = l.liste("personen", (p): Ehepartner => {
    const name = p.text("name");
    return { name, ...leseStand(p, beginn, ende.stichtag) };
  });
  const namen = personen.map((p) => p.name);
  if (personen.length !== 2 || namen[0] === namen[1]) l.melde("„personen“ braucht genau zwei Ehepartner mit verschiedenen Namen.");
  const geschenke = l.liste("geschenke", (g) => leseGeschenk(g, namen, beginn, ende.stichtag));
  if (new Set(geschenke.map((g) => g.von)).size > 1) l.melde(`Nicht unterstützt: Es gibt Geschenke in beide Richtungen. Wie sie zusammen angerechnet werden, ist nicht amtlich belegt. ${BERATUNG}`);
  if (!l.hat("vereinbart")) l.melde("„vereinbart“ fehlt: der Betrag im Vertrag oder Entwurf. Gibt es noch keinen, null eintragen.");
  const vereinbart = l.roh("vereinbart") === null || !l.hat("vereinbart") ? null : l.positiv("vereinbart");
  const zahlungen = l.liste("zahlungen", (z) => leseZahlung(z, ende, heute));
  if (!l.hat("stundung")) l.melde("„stundung“ fehlt: \"verzinst\", \"zinslos\" oder null, wenn nichts später gezahlt wird oder das noch offen ist.");
  const stundung = l.roh("stundung") === null || !l.hat("stundung") ? null : l.auswahl("stundung", ["verzinst", "zinslos"] as const);
  const preisindexEnde = l.hat("preisindexEnde") ? leseIndex(l, "preisindexEnde", jahrVon(ende.stichtag), "der Verbraucherpreisindex", jahr) : null;

  const grenze = ladeWissen("immobilienverkauf", jahr).wert("objektgrenze");
  const immobilien = zahlungen.filter((z) => z.art === "immobilie");
  for (const z of immobilien) {
    if (z.objekteInFuenfJahren > grenze) l.melde(`Nicht unterstützt: ${z.objekteInFuenfJahren} Objekte in fünf Jahren. Mehr als ${grenze} gelten in der Regel als gewerblicher Grundstückshandel (BMF-Schreiben vom 26.03.2004, Tz. 5). ${BERATUNG}`);
    if (z.objekteInFuenfJahren < immobilien.length) l.melde(`„objekteInFuenfJahren“ ist ${z.objekteInFuenfJahren}, in der Datei stehen aber schon ${immobilien.length}. Sie zählen mit.`);
  }
  if (zahlungen.filter((z) => z.art === "gmbh-anteil").length > 1) l.melde("Nicht unterstützt: mehrere Übertragungen von GmbH-Anteilen.");
  pruefeAusschluesse(l, ZUGEWINN_AUSSCHLUESSE);
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler([...new Set(fehler)]);
  return { beginn, ende, preisindexEnde, personen: personen as [Ehepartner, Ehepartner], geschenke, vereinbart, zahlungen, stundung };
}

/** Zahlungen dürfen den Betrag nicht übersteigen. Sachen gehen nur, wenn genau der gesetzliche Anspruch bezahlt wird. */
export function pruefeZahlungen(d: Zugewinndatei, forderung: Cent): void {
  const gesamt = d.vereinbart ?? forderung;
  const gezahlt = summe(d.zahlungen.map((z) => z.betrag));
  const sachen = d.zahlungen.some((z) => z.art !== "geld");
  if (sachen && gesamt !== forderung) throw new SteuernFehler(`Nicht unterstützt: Ihr habt ${alsText(gesamt)} vereinbart, nach dem Gesetz sind es ${alsText(forderung)}, und bezahlt wird auch mit einer Immobilie oder Anteilen. Dann ist ein Teil davon vielleicht geschenkt oder ein Verzicht, und der Preis für die Einkommensteuer ist unklar. ${BERATUNG}`);
  if (gezahlt > gesamt) throw new SteuernFehler(`Die „zahlungen“ sind mit ${alsText(gezahlt)} höher als der Ausgleich von ${alsText(gesamt)}. Was darüber liegt, kann eine Schenkung sein. Soll mehr gezahlt werden, trag den Betrag bei „vereinbart“ ein.`);
  if (d.stundung !== null && gezahlt === gesamt) throw new SteuernFehler("„stundung“ ist angegeben, aber es bleibt nichts offen. Trag null ein oder lass bei „zahlungen“ weg, was erst später gezahlt wird.");
}
