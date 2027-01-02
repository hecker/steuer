import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  ABZUEGE_MIT, BETRAG_IST, DATUMSFORMATE_IMPORT, DEPOTANGABEN_FORMAT, DEPOTIMPORT_QUELLEN, DEPOTIMPORT_ZIELE, type Depotangaben, type Depotimportziel, type Importwertpapier, KURSRICHTUNGEN, type Kurs, SPALTEN, type Spalte,
  STEUERSPALTEN, type Spaltenangaben, WERTPAPIERARTEN_IMPORT, ZEILENARTEN, ZEITZONEN, type Zeilenart,
} from "./format.ts";

const TRENNZEICHEN = { ";": ";", ",": ",", tab: "\t" } as const;
const PFLICHTSPALTEN: readonly Spalte[] = ["datum", "art", "betrag"];
const SITZE = ["inland", "ausland"] as const;
const KRYPTOKUERZEL = /^[A-Z0-9]{1,20}$/;

function waehrung(l: HoldingLeser, feld: string): string {
  const text = l.text(feld);
  if (text !== "" && !/^[A-Z]{3}$/.test(text)) l.melde(`„${feld}“ muss das Kürzel aus drei Buchstaben sein, z. B. EUR oder USD.`);
  return text;
}

function texte(l: HoldingLeser, feld: string): string[] {
  if (!l.hat(feld)) return [];
  const roh = l.roh(feld);
  if (Array.isArray(roh) && roh.every((t): t is string => typeof t === "string" && t.trim() !== "")) return roh.map((t) => t.trim());
  l.melde(`„${feld}“ muss eine Liste von Texten sein.`);
  return [];
}

function leseSpalten(l: HoldingLeser): Spaltenangaben {
  const s = l.abschnitt("spalten");
  const spalten: Partial<Record<Spalte, string>> = {};
  for (const name of SPALTEN) {
    const wert = PFLICHTSPALTEN.includes(name) ? s.text(name) : s.textOderNull(name);
    if (wert !== null && wert !== "") spalten[name] = wert;
  }
  s.unbekannteFelder();
  if (new Set(Object.values(spalten)).size < Object.keys(spalten).length) s.melde("Eine Spalte ist zweimal zugeordnet.");
  const einzeln = STEUERSPALTEN.filter((n) => n !== "steuern" && spalten[n] !== undefined);
  if (spalten.steuern !== undefined && einzeln.length > 0) s.melde("„steuern“ ist die Summe aller Steuern. Gibt es eigene Spalten je Steuer, nenn nur diese und nimm die Summe in „ignorieren“ auf.");
  if (spalten.gebuehrenWaehrung !== undefined && spalten.gebuehren === undefined) s.melde("„gebuehrenWaehrung“ gibt es nur mit „gebuehren“.");
  const mitAbzug = spalten.gebuehren !== undefined || STEUERSPALTEN.some((n) => spalten[n] !== undefined);

  const a = l.abschnitt("arten");
  const arten = new Map<string, Zeilenart>();
  const roh = l.roh("arten");
  for (const text of istObjekt(roh) ? Object.keys(roh) : []) arten.set(text, a.auswahl(text, ZEILENARTEN));
  if (arten.size === 0) l.melde("„arten“ sagt zu jedem Text in der Spalte „art“, was er bedeutet. Mindestens ein Eintrag ist nötig.");

  if (spalten.waehrung !== undefined && l.hat("waehrung")) l.melde("„waehrung“ nur angeben, wenn die Datei keine Spalte dafür hat.");
  if (!mitAbzug && l.hat("abzuegeMit")) l.melde("„abzuegeMit“ gibt es nur, wenn Gebühren oder Steuern zugeordnet sind.");
  if (spalten.wechselkurs === undefined && l.hat("kursrichtung")) l.melde("„kursrichtung“ gibt es nur mit der Spalte „wechselkurs“.");
  const ausgefuehrt = texte(l, "ausgefuehrt");
  if (spalten.status !== undefined && ausgefuehrt.length === 0) l.melde("„ausgefuehrt“ fehlt: die Liste der Texte in der Spalte „status“, die „ausgeführt“ heißen.");
  if (spalten.status === undefined && l.hat("ausgefuehrt")) l.melde("„ausgefuehrt“ gibt es nur mit der Spalte „status“.");
  return {
    datei: l.textOderNull("datei"),
    zeichensatz: l.auswahl("zeichensatz", ["utf-8", "windows-1252"]),
    trennzeichen: TRENNZEICHEN[l.auswahl("trennzeichen", Object.keys(TRENNZEICHEN) as (keyof typeof TRENNZEICHEN)[])],
    kopfzeile: l.ganzeZahl("kopfzeile", 1, 100),
    schlusszeilen: l.hat("schlusszeilen") ? l.ganzeZahl("schlusszeilen", 0, 20) : 0,
    datum: l.auswahl("datum", DATUMSFORMATE_IMPORT),
    dezimalzeichen: l.auswahl("dezimalzeichen", [",", "."]),
    betragIst: l.auswahl("betragIst", BETRAG_IST),
    abzuegeMit: mitAbzug ? l.auswahl("abzuegeMit", ABZUEGE_MIT) : null,
    kursrichtung: spalten.wechselkurs === undefined ? null : l.auswahl("kursrichtung", KURSRICHTUNGEN),
    waehrung: spalten.waehrung === undefined ? waehrung(l, "waehrung") : null,
    zeitzone: l.hat("zeitzone") ? l.auswahl("zeitzone", ZEITZONEN) : null,
    ausgefuehrt, spalten, arten,
    ignorieren: texte(l, "ignorieren"),
  };
}

function leseWertpapier(l: HoldingLeser, ziel: Depotimportziel): Importwertpapier {
  const art = l.auswahl("art", WERTPAPIERARTEN_IMPORT);
  const name = l.text("name");
  if (ziel === "krypto" && art === "krypto" && name !== "" && !KRYPTOKUERZEL.test(name)) l.melde("„name“ ist bei Krypto das Kürzel in Großbuchstaben, so wie in der Kryptodatei, z. B. \"BTC\".");
  if (art !== "aktie" && l.hat("sitz")) l.melde("„sitz“ gibt es nur bei Aktien.");
  const mitSatz = art === "aktie" || (art === "fonds" && ziel === "anlage-kap");
  if (!mitSatz && l.hat("quellensteuerSatz")) l.melde("„quellensteuerSatz“ gibt es nur bei Aktien und, für die Anlage KAP, bei Fonds.");
  return {
    kennung: l.text("kennung"), name, art,
    sitz: art === "aktie" ? l.auswahl("sitz", SITZE) : null,
    quellensteuerSatz: mitSatz && l.hat("quellensteuerSatz") ? l.prozent("quellensteuerSatz", 100) : null,
  };
}

function leseKurs(l: HoldingLeser): Kurs {
  const kurs = l.text("kurs");
  if (kurs !== "" && (!/^\d{1,9}([.,]\d{1,6})?$/.test(kurs) || /^[0.,]+$/.test(kurs))) l.melde("„kurs“ sagt, wie viel fremdes Geld ein Euro kostet, höchstens sechs Nachkommastellen, z. B. \"1,0812\".");
  const w = waehrung(l, "waehrung");
  if (w === "EUR") l.melde("Für Euro braucht es keinen Kurs.");
  return { waehrung: w, datum: l.tag("datum"), kurs };
}

/** Kennungen und Texte vergleicht das Programm genau. Zwei gleiche Einträge wären nicht eindeutig. */
function pruefeDoppelte(fehler: string[], wo: string, namen: readonly string[]): void {
  for (const n of new Set(namen.filter((x, i) => x !== "" && namen.indexOf(x) !== i))) fehler.push(`${wo}: „${n}“ steht mehrfach da.`);
}

export function leseDepotangaben(json: string): Depotangaben {
  const roh = leseJson(json);
  if (!istObjekt(roh)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt enthalten.");
  if (roh["format"] !== DEPOTANGABEN_FORMAT) throw new SteuernFehler(`Unbekanntes Format. Erwartet wird "format": "${DEPOTANGABEN_FORMAT}". Anleitung: docs/depotimport.md`);
  const fehler: string[] = [];
  const l = new HoldingLeser(roh, "Depotangaben", fehler);
  l.roh("format");
  const ziel = l.auswahl("ziel", DEPOTIMPORT_ZIELE);
  const quelle = l.auswahl("quelle", DEPOTIMPORT_QUELLEN);
  if (fehler.length > 0) throw new SteuernFehler(fehler);

  let jahr: number | null = null;
  if (ziel === "krypto") {
    if (l.hat("jahr")) l.melde("„jahr“ gibt es bei Krypto nicht. In die Kryptodatei gehören alle Käufe und Verkäufe seit dem ersten.");
  } else {
    jahr = l.ganzeZahl("jahr", 2000, 2100);
    ladeWissen(ziel === "holding" ? "wertpapiere" : "anlage-kap", jahr);
  }
  if (ziel === "bescheinigung" && quelle === "kraken-trades") l.melde("Kraken stellt keine deutsche Jahressteuerbescheinigung aus.");
  if (ziel === "anlage-kap" && quelle === "kraken-trades") l.melde("Kryptowerte gehören nicht in die Anlage KAP. Nimm \"ziel\": \"krypto\".");

  if (ziel === "anlage-kap") l.nur("deutscheSteuerEinbehalten", false, "Behält die Bank deutsche Steuer ein, gehören nicht die einzelnen Geschäfte in die Anlage KAP, sondern die Beträge der Jahressteuerbescheinigung. Nimm \"ziel\": \"bescheinigung\" für den Vergleich.");
  if (quelle === "kraken-trades") l.nur("gebuehrInEuroBezahlt", true, "Kraken zeigt die Gebühr immer in der Währung des Kurses, auch wenn sie in Krypto abgezogen wurde. Dann ist die gekaufte Menge kleiner als in der Datei. Das wird nicht unterstützt.");

  const mitWertpapieren = quelle !== "kraken-trades" && ziel !== "bescheinigung";
  const wertpapiere = mitWertpapieren ? l.liste("wertpapiere", (w) => leseWertpapier(w, ziel)) : [];
  pruefeDoppelte(fehler, "wertpapiere", wertpapiere.map((w) => w.kennung));
  pruefeDoppelte(fehler, "wertpapiere", wertpapiere.map((w) => w.name));

  const paarliste = quelle !== "kraken-trades" ? [] : l.liste("paare", (p) => {
    const wert = p.text("wert");
    if (wert !== "" && !KRYPTOKUERZEL.test(wert)) p.melde("„wert“ ist das Kürzel in Großbuchstaben, so wie in der Kryptodatei, z. B. \"BTC\".");
    return { paar: p.text("paar"), wert, gegen: p.text("gegen") };
  });
  pruefeDoppelte(fehler, "paare", paarliste.map((p) => p.paar));
  const paare = new Map(paarliste.map(({ paar, wert, gegen }) => [paar, { wert, gegen }]));

  const csvRoh = l.roh("csv");
  const csv = quelle !== "spalten" ? [] : Array.isArray(csvRoh) ? l.liste("csv", leseSpalten) : (() => {
    const c = l.abschnitt("csv");
    const a = leseSpalten(c);
    c.unbekannteFelder();
    return [a];
  })();
  if (quelle === "spalten" && csv.length === 0) l.melde("„csv“ beschreibt die Spalten der Datei und darf nicht leer sein.");
  if (csv.length > 1 && csv.some((c) => c.datei === null)) l.melde("Gibt es mehrere Einträge in „csv“, braucht jeder „datei“: den Namen der CSV-Datei.");
  pruefeDoppelte(fehler, "csv", csv.map((c) => c.datei ?? ""));

  const kurse = ziel === "anlage-kap" && l.hat("kurse") ? l.liste("kurse", leseKurs) : [];
  pruefeDoppelte(fehler, "kurse", kurse.map((k) => `${k.waehrung} am ${k.datum}`));

  let steuerbescheinigung: Depotangaben["steuerbescheinigung"] = null;
  if (ziel === "bescheinigung" || (ziel === "holding" && l.hat("steuerbescheinigung"))) {
    const b = l.abschnitt("steuerbescheinigung");
    steuerbescheinigung = {
      kapitalertragsteuer: b.positiv("kapitalertragsteuer"), solidaritaetszuschlag: b.positiv("solidaritaetszuschlag"),
      kirchensteuer: ziel === "bescheinigung" ? b.positiv("kirchensteuer") : 0, auslaendischeSteuer: ziel === "bescheinigung" ? b.positiv("auslaendischeSteuer") : 0,
    };
    b.unbekannteFelder();
  }

  const selbst = l.hat("selbst") ? l.liste("selbst", (z) => ({ datei: z.text("datei"), zeile: z.ganzeZahl("zeile", 1, 10_000_000), datum: z.tag("datum"), grund: z.text("grund") })) : [];
  pruefeDoppelte(fehler, "selbst", selbst.map((z) => `${z.datei}, Zeile ${z.zeile}`));

  const angaben: Depotangaben = {
    ziel, quelle, jahr, depot: l.text("depot"), wertpapiere, kurse,
    kursquelle: ziel === "anlage-kap" ? l.textOderNull("kursquelle") : null,
    csv, paare,
    ignorieren: quelle === "kraken-trades" ? texte(l, "ignorieren") : [],
    steuerbescheinigungVorhanden: ziel === "holding" && l.hat("steuerbescheinigungVorhanden") ? l.jaNein("steuerbescheinigungVorhanden", false) : null,
    steuerbescheinigung, selbst,
  };
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return angaben;
}
