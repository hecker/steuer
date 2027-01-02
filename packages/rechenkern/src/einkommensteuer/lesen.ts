import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { leseEigenheime } from "../denkmal/lesen.ts";
import { type Tag, jahrVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { BUNDESLAENDER, type Bundesland } from "../immobilienkauf/format.ts";
import {
  BELASTUNGEN, type Behinderung, EST_AUSSCHLUESSE, EST_FORMAT, type Einkommensteuerangaben, type EstKind, type EstPerson, GEHBEHINDERUNGEN, GRUENDE_AB_18, type Gewerbesteuerangabe, KRANKENVERSICHERUNGEN, type Krankenversicherung, PARTEISPENDEN_AUSSCHLUESSE, RELIGIONSGEMEINSCHAFTEN,
} from "./format.ts";
import { leseVerlustabzug } from "./verluste.ts";

/** Ein Abschnitt, in dem alle Felder gelesen sein müssen */
function abschnitt<T>(kopf: HoldingLeser, feld: string, lies: (l: HoldingLeser) => T): T {
  const l = kopf.abschnitt(feld);
  const ergebnis = lies(l);
  l.unbekannteFelder();
  return ergebnis;
}

/** Ein Abschnitt, der bewusst null sein darf */
function oderNull<T>(kopf: HoldingLeser, feld: string, lies: (l: HoldingLeser) => T): T | null {
  if (!kopf.hat(feld)) {
    kopf.melde(`„${feld}“ fehlt. Gibt es nichts, null eintragen.`);
    return null;
  }
  return kopf.roh(feld) === null ? null : abschnitt(kopf, feld, lies);
}

/** Eine Liste aus Namen */
function namen(l: HoldingLeser, feld: string, sonst: string): string[] {
  const liste = l.roh(feld);
  if (Array.isArray(liste) && liste.every((x): x is string => typeof x === "string" && x.trim() !== "")) return liste.map((x) => x.trim());
  l.melde(sonst);
  return [];
}

const UEBERHANG = "Es wurde mehr erstattet oder bezuschusst als gezahlt. Dieser Überhang hat eigene Regeln (§ 10 Abs. 4b EStG) und wird nicht unterstützt. Bitte an eine Steuerberatung wenden.";

function leseKrankenversicherung(l: HoldingLeser): Krankenversicherung {
  const art = l.auswahl("art", KRANKENVERSICHERUNGEN);
  const k = { art, beitraege: l.positiv("beitraege"), erstattet: l.positiv("erstattet"), zuschuss: l.positiv("zuschuss"), krankengeld: false, wahlleistungen: l.positiv("wahlleistungen") };
  if (art !== "privat") k.krankengeld = l.antwort("krankengeld");
  else if (l.hat("krankengeld")) l.melde("„krankengeld“ gibt es nicht bei „privat“. Privat zählt nur der Basisschutz aus der Bescheinigung, Krankentagegeld gehört zu „wahlleistungen“.");
  if (k.erstattet + k.zuschuss > k.beitraege) l.melde(UEBERHANG);
  return k;
}

function leseGewerbesteuer(l: HoldingLeser, mindestens: number): Gewerbesteuerangabe {
  if (l.hat("ausDatei")) {
    l.nur("ausDatei", true, "„ausDatei“ gibt es nur mit true. Sonst „messbetrag“ und „zuZahlen“ oder „hebesatz“ eintragen.");
    return { art: "datei" };
  }
  if (!l.hat("hebesatz")) {
    const g = { art: "bescheid" as const, messbetrag: l.positiv("messbetrag"), zuZahlen: l.positiv("zuZahlen") };
    if (g.messbetrag === 0 && g.zuZahlen > 0) l.melde("„messbetrag“ ist 0,00, „zuZahlen“ nicht. Bitte beide Bescheide prüfen.");
    return g;
  }
  l.nur("hinzurechnungenOderKuerzungen", false, "Bei der Gewerbesteuer kommt etwas hinzu oder geht etwas ab, z. B. bei hohen Zinsen und Mieten, eigenen Grundstücken oder Spenden aus dem Betrieb. Dann lässt sie sich hier nicht schätzen. Trag „messbetrag“ und „zuZahlen“ aus den Bescheiden ein oder häng eine Gewerbesteuerdatei an und schreib „ausDatei“: true.");
  return { art: "hebesatz", hebesatz: l.ganzeZahl("hebesatz", mindestens, 2000) };
}

function leseBehinderung(l: HoldingLeser): Behinderung {
  const b = { grad: l.ganzeZahl("grad", 0, 100), merkzeichen: l.auswahl("merkzeichen", GEHBEHINDERUNGEN), hilflosOderBlind: l.antwort("hilflosOderBlind") };
  if (b.grad % 10 !== 0) l.melde("„grad“ gibt es nur in Zehnern, z. B. 50.");
  if (b.grad < 20 && !b.hilflosOderBlind) l.melde("Einen Pauschbetrag gibt es erst ab einem Grad von 20. Sonst bei „behinderung“ null eintragen.");
  return b;
}

function lesePerson(l: HoldingLeser, jahr: number, mindesthebesatz: number): EstPerson {
  const p: EstPerson = {
    name: l.text("name"),
    geboren: l.hat("geboren") ? l.tag("geboren") : null,
    kirchensteuerpflichtig: l.antwort("kirchensteuerpflichtig"), aktivrenteUnbeantwortet: false,
    kirche: l.hat("kirche") && l.roh("kirche") !== null
      ? abschnitt(l, "kirche", (k) => ({ land: k.auswahl("land", Object.keys(BUNDESLAENDER) as Bundesland[]), gemeinschaft: k.auswahl("gemeinschaft", RELIGIONSGEMEINSCHAFTEN), badWimpfen: k.hat("badWimpfenKatholisch") && k.antwort("badWimpfenKatholisch"), ganzesJahr: k.hat("ganzesJahr") ? k.antwort("ganzesJahr") : null, beitraege: k.hat("beitraegeAndereGemeinschaft") ? k.antwort("beitraegeAndereGemeinschaft") : null }))
      : null,
    anlagen: abschnitt(l, "anlagen", (a) => {
      if (!a.hat("betrieb")) a.melde("„betrieb“ fehlt: der Name der Firma aus der Buchungsdatei, oder null.");
      const vermietung = namen(a, "vermietung", "„vermietung“ muss eine Liste mit „objekt“ aus jeder Vermietungsdatei sein. Ohne Vermietung [] schreiben.");
      const beteiligungen = a.hat("beteiligungen") ? namen(a, "beteiligungen", "„beteiligungen“ muss eine Liste mit „name“ aus jeder Feststellungsdatei sein. Ohne Beteiligung [] schreiben.") : [];
      if (new Set(beteiligungen).size !== beteiligungen.length) a.melde("„beteiligungen“: Ein Name steht mehrfach da.");
      return { betrieb: a.roh("betrieb") === null ? null : a.text("betrieb"), lohn: a.antwort("lohn"), kapital: a.antwort("kapital"), krypto: a.antwort("krypto"), immobilienverkauf: a.jaNein("immobilienverkauf", false), rente: a.jaNein("rente", false), vermietung, beteiligungen };
    }),
    lohnersatz: l.positiv("lohnersatz"),
    altersvorsorge: abschnitt(l, "altersvorsorge", (a) => ({
      arbeitnehmeranteil: a.positiv("arbeitnehmeranteil"), arbeitgeberanteil: a.positiv("arbeitgeberanteil"), gesetzlicheRente: a.positiv("gesetzlicheRente"), versorgungswerk: a.positiv("versorgungswerk"), basisrente: a.positiv("basisrente"),
    })),
    krankenversicherung: abschnitt(l, "krankenversicherung", leseKrankenversicherung),
    pflegeversicherung: abschnitt(l, "pflegeversicherung", (v) => {
      const pv = { beitraege: v.positiv("beitraege"), erstattet: v.positiv("erstattet"), zuschuss: v.positiv("zuschuss") };
      if (pv.erstattet + pv.zuschuss > pv.beitraege) v.melde(UEBERHANG);
      return pv;
    }),
    krankheitskostenAnspruch: l.antwort("krankheitskostenAnspruch"),
    weitereVorsorge: abschnitt(l, "weitereVorsorge", (v) => ({ arbeitslosigkeit: v.positiv("arbeitslosigkeit"), erwerbsunfaehigkeit: v.positiv("erwerbsunfaehigkeit"), unfallHaftpflichtRisikoleben: v.positiv("unfallHaftpflichtRisikoleben") })),
    behinderung: oderNull(l, "behinderung", leseBehinderung),
    hinterbliebenenPauschbetrag: l.antwort("hinterbliebenenPauschbetrag"),
    gewerbesteuer: oderNull(l, "gewerbesteuer", (g) => leseGewerbesteuer(g, mindesthebesatz)),
  };
  if (p.kirche && !p.kirchensteuerpflichtig) l.melde("„kirche“ ist ausgefüllt, „kirchensteuerpflichtig“ ist aber false. Was stimmt?");
  if (p.kirche?.badWimpfen && (p.kirche.land !== "BW" || p.kirche.gemeinschaft !== "katholisch")) l.melde("„badWimpfenKatholisch“ gilt nur für das Land BW und die Gemeinschaft „katholisch“.");
  if (p.geboren !== null && jahrVon(p.geboren) > jahr) l.melde(`„geboren“ liegt nach ${jahr}.`);
  if (p.anlagen.rente && p.geboren === null) l.melde("Mit einer Rente fehlt „geboren“, der Geburtstag. Davon hängt der Altersentlastungsbetrag ab (§ 24a EStG).");
  leseAktivrente(l, p, jahr);
  const { altersvorsorge: a, krankenversicherung: k } = p;
  if (!p.anlagen.lohn && a.arbeitnehmeranteil + a.arbeitgeberanteil > 0) l.melde("Anteile aus der Lohnsteuerbescheinigung sind eingetragen, aber „lohn“ ist false. Selbst gezahlte Beiträge gehören zu „gesetzlicheRente“.");
  if (!p.anlagen.lohn && k.art === "arbeitnehmer") l.melde("Krankenversicherung „arbeitnehmer“ passt nicht zu „lohn“: false. Wer selbst zahlt oder familienversichert ist, trägt „gesetzlich“ ein.");
  if (!p.krankheitskostenAnspruch && (k.art === "arbeitnehmer" || k.zuschuss + p.pflegeversicherung.zuschuss > 0)) l.melde("Dein Arbeitgeber zahlt steuerfrei mit. Dann ist „krankheitskostenAnspruch“ true (§ 10 Abs. 4 Satz 2 EStG).");
  return p;
}

/** Ab 2026 bleibt Lohn nach der Regelaltersgrenze zum Teil steuerfrei. Ob die Antwort nötig ist, zeigt erst die Datei zur Anlage N, siehe ruhestand.ts. */
function leseAktivrente(l: HoldingLeser, p: EstPerson, jahr: number): void {
  const grenze = ladeWissen("rente", jahr).datei.werte["aktivrenteAlter"]?.wert ?? null;
  const moeglich = grenze !== null && p.anlagen.lohn && p.geboren !== null && jahrVon(p.geboren) + grenze <= jahr;
  if (moeglich && !l.hat("aktivrente")) p.aktivrenteUnbeantwortet = true;
  else if (moeglich) l.nur("aktivrente", false, "„aktivrente“: Ein Teil des Lohns ist steuerfrei, weil du nach der Regelaltersgrenze weitergearbeitet hast (§ 3 Nr. 21 EStG). Das wird nicht unterstützt. Bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.");
  else if (l.hat("aktivrente")) l.nur("aktivrente", false, "„aktivrente“ passt nicht. Steuerfreier Lohn nach der Regelaltersgrenze setzt Lohn ab 2026 und einen passenden Geburtstag voraus.");
}

/** Spenden und Mitgliedsbeiträge nach § 34g EStG. Ob die Wählervereinigung die Bedingungen erfüllt, zeigt ihre Bestätigung. */
function leseParteispenden(l: HoldingLeser): { parteien: Cent; waehlervereinigungen: Cent } {
  const p = { parteien: l.positiv("parteien"), waehlervereinigungen: l.positiv("waehlervereinigungen") };
  l.nur("nachweise", true, "„nachweise“: Ohne Bestätigung oder Beleg zählt eine Zahlung an eine Partei oder Wählervereinigung nicht (§ 50 EStDV). Besorg den Nachweis, oder nimm den Betrag heraus.");
  for (const [feld, text] of Object.entries(PARTEISPENDEN_AUSSCHLUESSE)) l.nur(feld, false, `„${feld}“: ${text} Nimm diesen Betrag heraus und trag false ein.`);
  return p;
}

const geburtstag = (geboren: Tag, alter: number): string => `${jahrVon(geboren) + alter}${geboren.slice(4)}`;
/** Monate, zu deren Beginn das Kind jünger als `alter` ist, ab dem Monat der Geburt (§ 32 Abs. 3 EStG) */
function monateUnter(geboren: Tag, alter: number, jahr: number): number {
  return Array.from({ length: 12 }, (_, i) => `${jahr}-${String(i + 1).padStart(2, "0")}`).filter((m) => m >= geboren.slice(0, 7) && `${m}-01` < geburtstag(geboren, alter)).length;
}

function leseKind(l: HoldingLeser, jahr: number, zusammen: boolean): EstKind {
  const geboren = l.tag("geboren");
  const k: EstKind = {
    name: l.text("name"), geboren,
    monate: l.ganzeZahl("monate", 1, 12),
    grundAb18: l.roh("grundAb18") === null ? null : l.auswahl("grundAb18", GRUENDE_AB_18),
    freibetraege: l.auswahl("freibetraege", ["voll", "halb"] as const),
    monateAlleinerziehend: l.ganzeZahl("monateAlleinerziehend", 0, 12),
    betreuungskosten: l.positiv("betreuungskosten"),
    schulgeld: l.positiv("schulgeld"),
    monateAuswaerts: l.ganzeZahl("monateAuswaerts", 0, 12),
    krankenversicherung: abschnitt(l, "krankenversicherung", (v) => ({ kranken: v.positiv("kranken"), pflege: v.positiv("pflege") })),
    behinderung: oderNull(l, "behinderung", leseBehinderung),
  };
  if (jahrVon(geboren) > jahr) l.melde(`Das Kind ist erst nach ${jahr} geboren.`);
  const [unter18, unter21, unter25] = [18, 21, 25].map((a) => monateUnter(geboren, a, jahr)) as [number, number, number];
  const seitGeburt = jahrVon(geboren) === jahr ? 13 - Number(geboren.slice(5, 7)) : 12;
  const moeglich = { ausbildung: unter25, arbeitslos: unter21, behinderung: seitGeburt }[k.grundAb18 ?? "ausbildung"];
  if (k.monate > unter18 && k.grundAb18 === null && unter18 < seitGeburt) l.melde("Das Kind wurde 18. Für die Monate danach fehlt „grundAb18“, z. B. \"ausbildung\".");
  else if (k.monate > moeglich) l.melde(`„monate“ ist zu hoch. Nach Geburtstag und Grund zählen höchstens ${moeglich} Monate.`);
  if (zusammen && k.monateAlleinerziehend > 0) l.melde("Den Entlastungsbetrag für Alleinerziehende gibt es nicht bei einer gemeinsamen Erklärung. „monateAlleinerziehend“ ist dann 0.");
  if (k.monateAlleinerziehend > k.monate) l.melde("„monateAlleinerziehend“ ist höher als „monate“.");
  const ausbildung = k.grundAb18 === "ausbildung" ? k.monate : 0;
  if (k.monateAuswaerts > Math.min(ausbildung, 12 - unter18)) l.melde("„monateAuswaerts“ zählt nur Monate nach dem 18. Geburtstag, in denen das Kind in Ausbildung war und es Kindergeld gab.");
  const grenze = ladeWissen("einkommensteuer", jahr).wert("betreuungAlter");
  if (k.betreuungskosten > 0 && monateUnter(geboren, grenze, jahr) === 0) l.melde(`Betreuungskosten zählen nur, bis das Kind ${grenze} wird. Bei einer Behinderung gelten andere Regeln, die nicht unterstützt werden.`);
  return k;
}

/** Liest und prüft die Einkommensteuerdatei. Bei jedem Fehler wird abgebrochen. */
export function leseEinkommensteuer(json: string): Einkommensteuerangaben {
  const daten = leseJson(json);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Einkommensteuerdatei muss ein JSON-Objekt enthalten.");
  if (daten["format"] !== EST_FORMAT) throw new SteuernFehler(`Einkommensteuerdatei: Unbekanntes Format „${String(daten["format"])}“. Erwartet wird "format": "${EST_FORMAT}".`);
  const fehler: string[] = [];
  const kopf = new HoldingLeser(daten, "Einkommensteuerdatei", fehler);
  kopf.roh("format");
  const jahr = kopf.ganzeZahl("jahr", 2000, 2100);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  ladeWissen("einkommensteuer", jahr); // Ein Jahr ohne Steuerregeln bricht hier ab.
  const mindesthebesatz = ladeWissen("gewerbesteuer", jahr).wert("mindesthebesatz");

  abschnitt(kopf, "ausschluss", (l) => {
    for (const [feld, text] of Object.entries(EST_AUSSCHLUESSE)) {
      if (l.antwort(feld)) l.melde(`„${feld}“: ${text} Das wird nicht unterstützt. Bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.`);
    }
  });

  const veranlagung = kopf.auswahl("veranlagung", ["einzeln", "zusammen"] as const);
  const angaben: Einkommensteuerangaben = {
    jahr, veranlagung,
    personen: kopf.liste("personen", (l) => lesePerson(l, jahr, mindesthebesatz)),
    verschiedeneWohnungen: kopf.hat("verschiedeneWohnungen") ? namen(kopf, "verschiedeneWohnungen", "„verschiedeneWohnungen“ muss eine Liste mit Namen aus Vermietungs- und Feststellungsdatei sein.") : [],
    kinder: kopf.liste("kinder", (l) => leseKind(l, jahr, veranlagung === "zusammen")),
    spenden: kopf.positiv("spenden"),
    parteispenden: kopf.hat("parteispenden") && kopf.roh("parteispenden") !== null ? abschnitt(kopf, "parteispenden", leseParteispenden) : null,
    kirchensteuer: abschnitt(kopf, "kirchensteuer", (l) => {
      const k = { gezahlt: l.positiv("gezahlt"), erstattet: l.positiv("erstattet") };
      if (k.erstattet > k.gezahlt) l.melde(UEBERHANG);
      return k;
    }),
    belastungen: kopf.liste("belastungen", (l) => {
      const b = { art: l.auswahl("art", BELASTUNGEN), aufwendungen: l.positiv("aufwendungen"), erstattet: l.positiv("erstattet") };
      if (b.erstattet > b.aufwendungen) l.melde("Es wurde mehr erstattet als gezahlt. Dann gehört der Posten nicht hierher.");
      return b;
    }),
    pflege: kopf.liste("pflege", (l) => ({ pflegegrad: l.ganzeZahl("pflegegrad", 2, 5), hilflos: l.antwort("hilflos"), pflegende: l.ganzeZahl("pflegende", 1, 20) })),
    haushalt: abschnitt(kopf, "haushalt", (l) => ({ minijob: l.positiv("minijob"), dienste: l.positiv("dienste"), handwerker: l.positiv("handwerker") })),
    vorauszahlungen: abschnitt(kopf, "vorauszahlungen", (l) => ({ einkommensteuer: l.positiv("einkommensteuer"), solidaritaetszuschlag: l.positiv("solidaritaetszuschlag") })),
    denkmal: kopf.hat("denkmal") ? abschnitt(kopf, "denkmal", (l) => leseEigenheime(l, jahr, veranlagung === "zusammen")) : [],
    verlustabzug: kopf.hat("verlustabzug") && kopf.roh("verlustabzug") !== null ? abschnitt(kopf, "verlustabzug", (l) => leseVerlustabzug(l, jahr)) : null,
  };
  kopf.unbekannteFelder();
  const erwartet = veranlagung === "zusammen" ? 2 : 1;
  if (angaben.personen.length !== erwartet) kopf.melde(`Bei „${veranlagung}“ gehören genau ${erwartet === 1 ? "eine Person" : "zwei Personen"} in „personen“.`);
  for (const [was, namen] of [["Personen", angaben.personen.map((p) => p.name)], ["Kinder", angaben.kinder.map((k) => k.name)]] as const) {
    if (new Set(namen).size !== namen.length) kopf.melde(`Zwei ${was} haben denselben Namen. Die Namen müssen sich unterscheiden.`);
  }
  const mitVortrag = angaben.verlustabzug?.vortrag.map((v) => v.name) ?? [];
  for (const name of mitVortrag) if (!angaben.personen.some((p) => p.name === name)) kopf.melde(`verlustabzug: „${name}“ steht nicht unter „personen“.`);
  if (new Set(mitVortrag).size !== mitVortrag.length) kopf.melde("verlustabzug: Ein Name steht mehrfach da. Je Person zählt nur der Betrag aus dem neuesten Bescheid.");
  if (new Set(angaben.belastungen.map((b) => b.art)).size !== angaben.belastungen.length) kopf.melde("Jede „art“ unter „belastungen“ darf nur einmal vorkommen. Bitte zusammenzählen.");
  if (fehler.length > 0) throw new SteuernFehler([...new Set(fehler)]);
  return angaben;
}
