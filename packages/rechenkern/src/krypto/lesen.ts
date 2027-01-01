import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  KRYPTO_AUSSCHLUESSE, KRYPTO_FORMAT, KRYPTO_METHODEN, type Kryptoausschluss, type Kryptobewegung, type Kryptodatei, type Kryptojahr, type Menge, ZUFLUSSQUELLEN,
} from "./format.ts";
import { leseMenge } from "./menge.ts";

const ARTEN = ["kauf", "verkauf", "zahlung", "gebuehr", "tausch", "umbuchung", "zufluss"] as const;

function menge(l: HoldingLeser, feld: string): Menge {
  const wert = l.roh(feld);
  const m = typeof wert === "string" ? leseMenge(wert) : null;
  if (m === null) l.melde(`„${feld}“ muss eine Menge über 0 in Anführungszeichen sein, mit höchstens 18 Nachkommastellen, z. B. "0,25".`);
  return m ?? 1n;
}

function kryptowert(l: HoldingLeser, feld: string): string {
  const text = l.text(feld);
  if (text === "EUR") l.melde(`„${feld}“ ist Euro. Nimm „kauf“ oder „verkauf“.`);
  else if (text && !/^[A-Z0-9]{1,20}$/.test(text)) l.melde(`„${feld}“ ist das Kürzel des Kryptowerts in Großbuchstaben, z. B. "BTC".`);
  return text;
}

function leseBewegung(l: HoldingLeser): Kryptobewegung {
  const art = l.auswahl("art", ARTEN);
  const basis = { am: l.tag("am"), wallet: l.text("wallet"), wert: kryptowert(l, "wert"), menge: menge(l, "menge") };
  switch (art) {
    case "kauf": return { art, ...basis, kaufpreis: l.groesserNull("kaufpreis"), gebuehr: l.positiv("gebuehr") };
    case "verkauf": return { art, ...basis, erloes: l.positiv("erloes"), gebuehr: l.positiv("gebuehr") };
    case "zahlung": return { art, ...basis, entgelt: l.groesserNull("entgelt"), gebuehr: l.positiv("gebuehr") };
    case "gebuehr": return { art, ...basis, marktwert: l.positiv("marktwert") };
    case "zufluss": return { art, ...basis, quelle: l.auswahl("quelle", ZUFLUSSQUELLEN), marktwert: l.positiv("marktwert") };
    case "umbuchung": {
      const nach = l.text("nach");
      if (nach === basis.wallet) l.melde("„nach“ ist dieselbe Wallet.");
      return { art, ...basis, nach };
    }
    case "tausch": {
      const bekommenWert = kryptowert(l, "bekommenWert");
      if (bekommenWert === basis.wert) l.melde("„bekommenWert“ ist derselbe Kryptowert. Zwischen eigenen Wallets heißt es „umbuchung“.");
      if (!l.hat("marktwertBekommen")) l.melde("„marktwertBekommen“ fehlt. Lässt er sich nicht ermitteln, null eintragen.");
      return {
        art, ...basis, bekommenWert, bekommenMenge: menge(l, "bekommenMenge"), marktwertGegeben: l.groesserNull("marktwertGegeben"),
        marktwertBekommen: l.roh("marktwertBekommen") === null || !l.hat("marktwertBekommen") ? null : l.positiv("marktwertBekommen"),
        gebuehrVerkauf: l.positiv("gebuehrVerkauf"), gebuehrKauf: l.positiv("gebuehrKauf"),
      };
    }
  }
}

const leseJahr = (l: HoldingLeser): Kryptojahr => ({
  jahr: l.ganzeZahl("jahr", 2025, 2100), andereVeraeusserungen: l.betrag("andereVeraeusserungen"),
  andereLeistungen: l.betrag("andereLeistungen"), werbungskostenZufluesse: l.positiv("werbungskostenZufluesse"),
});

export function leseKrypto(inhalt: string, heute: Tag): Kryptodatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== KRYPTO_FORMAT) throw new SteuernFehler(`„format“ muss "${KRYPTO_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const name = l.text("name");
  const methode = l.auswahl("methode", KRYPTO_METHODEN);
  const aeltesteBestaetigt = l.hat("aeltesteBestaetigt");
  if (aeltesteBestaetigt) l.nur("aeltesteBestaetigt", true, "„aeltesteBestaetigt“ gibt es nur mit true. Sonst weglassen.");
  const jahre = l.liste("jahre", leseJahr);
  if (new Set(jahre.map((j) => j.jahr)).size < jahre.length) l.melde("In „jahre“ steht ein Jahr mehrfach.");
  const bewegungen = l.liste("bewegungen", leseBewegung);
  bewegungen.forEach((b, i) => {
    const vorher = bewegungen[i - 1];
    if (vorher && b.am < vorher.am) fehler.push(`bewegungen Nr. ${i + 1}: Der ${tagAlsText(b.am)} liegt vor der Bewegung davor. Bitte nach Zeit ordnen, auch innerhalb eines Tages.`);
    if (b.am > heute) fehler.push(`bewegungen Nr. ${i + 1}: Der ${tagAlsText(b.am)} liegt in der Zukunft.`);
  });
  const a = l.abschnitt("ausschluss");
  const gruende = (Object.keys(KRYPTO_AUSSCHLUESSE) as Kryptoausschluss[]).filter((frage) => a.antwort(frage)).map((frage) => `Nicht unterstützt: ${KRYPTO_AUSSCHLUESSE[frage]}`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length + gruende.length > 0) throw new SteuernFehler([...fehler, ...gruende]);
  return { name, methode, aeltesteBestaetigt, jahre, bewegungen };
}
