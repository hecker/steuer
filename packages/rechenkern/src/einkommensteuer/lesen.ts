import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { EST_AUSSCHLUESSE, EST_FORMAT, type Einkommensteuerangaben, type Gewerbesteuerangabe, type Krankenversicherung } from "./format.ts";

/** Ein Abschnitt, in dem alle Felder gelesen sein müssen */
function abschnitt<T>(kopf: HoldingLeser, feld: string, lies: (l: HoldingLeser) => T): T {
  const l = kopf.abschnitt(feld);
  const ergebnis = lies(l);
  l.unbekannteFelder();
  return ergebnis;
}

const UEBERHANG = "Es wurde mehr erstattet als gezahlt. Dieser Überhang hat eigene Regeln (§ 10 Abs. 4b EStG) und wird nicht unterstützt. Bitte an eine Steuerberatung wenden.";

function leseKrankenversicherung(l: HoldingLeser): Krankenversicherung {
  const art = l.auswahl("art", ["gesetzlich", "privat"] as const);
  const k = { art, beitraege: l.positiv("beitraege"), erstattet: l.positiv("erstattet"), krankengeld: false, wahlleistungen: l.positiv("wahlleistungen") };
  if (art === "gesetzlich") k.krankengeld = l.antwort("krankengeld");
  else if (l.hat("krankengeld")) l.melde("„krankengeld“ gibt es nur bei „gesetzlich“. Privat zählt nur der Basisschutz aus der Bescheinigung, Krankentagegeld gehört zu „wahlleistungen“.");
  if (k.erstattet > k.beitraege) l.melde(UEBERHANG);
  return k;
}

function leseGewerbesteuer(l: HoldingLeser, mindestens: number): Gewerbesteuerangabe {
  if (!l.hat("hebesatz")) {
    const g = { art: "bescheid" as const, messbetrag: l.positiv("messbetrag"), zuZahlen: l.positiv("zuZahlen") };
    if (g.messbetrag === 0 && g.zuZahlen > 0) l.melde("„messbetrag“ ist 0,00, „zuZahlen“ nicht. Bitte beide Bescheide prüfen.");
    return g;
  }
  l.nur("hinzurechnungenOderKuerzungen", false, "Bei der Gewerbesteuer kommt etwas hinzu oder geht etwas ab, z. B. bei hohen Zinsen und Mieten, eigenen Grundstücken oder Spenden aus dem Betrieb. Dann lässt sie sich hier nicht schätzen. Trag „messbetrag“ und „zuZahlen“ aus den Bescheiden ein.");
  return { art: "hebesatz", hebesatz: l.ganzeZahl("hebesatz", mindestens, 2000) };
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
  if (!kopf.hat("gewerbesteuer")) kopf.melde("„gewerbesteuer“ fehlt. Bei Freiberuflern null eintragen.");

  const angaben: Einkommensteuerangaben = {
    jahr,
    kirchensteuerpflichtig: kopf.antwort("kirchensteuerpflichtig"),
    altersvorsorge: abschnitt(kopf, "altersvorsorge", (l) => ({ gesetzlicheRente: l.positiv("gesetzlicheRente"), versorgungswerk: l.positiv("versorgungswerk"), basisrente: l.positiv("basisrente") })),
    krankenversicherung: abschnitt(kopf, "krankenversicherung", leseKrankenversicherung),
    pflegeversicherung: abschnitt(kopf, "pflegeversicherung", (l) => {
      const p = { beitraege: l.positiv("beitraege"), erstattet: l.positiv("erstattet") };
      if (p.erstattet > p.beitraege) l.melde(UEBERHANG);
      return p;
    }),
    krankheitskostenAnspruch: kopf.antwort("krankheitskostenAnspruch"),
    weitereVorsorge: abschnitt(kopf, "weitereVorsorge", (l) => ({ arbeitslosigkeit: l.positiv("arbeitslosigkeit"), erwerbsunfaehigkeit: l.positiv("erwerbsunfaehigkeit"), unfallHaftpflichtRisikoleben: l.positiv("unfallHaftpflichtRisikoleben") })),
    spenden: kopf.positiv("spenden"),
    kirchensteuer: abschnitt(kopf, "kirchensteuer", (l) => {
      const k = { gezahlt: l.positiv("gezahlt"), erstattet: l.positiv("erstattet") };
      if (k.erstattet > k.gezahlt) l.melde(UEBERHANG);
      return k;
    }),
    gewerbesteuer: kopf.roh("gewerbesteuer") === null ? null : abschnitt(kopf, "gewerbesteuer", (l) => leseGewerbesteuer(l, mindesthebesatz)),
    vorauszahlungen: abschnitt(kopf, "vorauszahlungen", (l) => ({ einkommensteuer: l.positiv("einkommensteuer"), solidaritaetszuschlag: l.positiv("solidaritaetszuschlag") })),
  };
  kopf.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler([...new Set(fehler)]);
  return angaben;
}
