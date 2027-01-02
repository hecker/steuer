import { type Buchhaltung, type Kategorie } from "../buchungen/format.ts";
import { summeWertabgaben } from "../buchungen/gemischt.ts";
import { kosten } from "../buchungen/zusammenhang.ts";
import { anlageAfa } from "../euer/afa.ts";
import { jahrDerZahlung } from "../euer/abfluss.ts";
import { jahrVon, monatVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, prozent } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import type { Betriebsfahrzeug, Betriebswege, Fahrzeug, Privatnutzung } from "./format.ts";
import { anlageVon, einsatz, grundwert, teiler, zaehleMonate } from "./monate.ts";
import { fahrzeugwertabgaben } from "./umsatzsteuer.ts";

export interface FahrzeugEintrag {
  id: string;
  text: string;
  zuordnung: Fahrzeug["zuordnung"];
  /** null bei einem privaten Auto */
  privatnutzung: Privatnutzung | null;
  /** 1: ganz, 2: Hälfte, 4: Viertel (Elektroautos und Hybride) */
  teiler: number;
  monate: number;
  /** Kosten des Jahres ohne abziehbare Vorsteuer, bei Elektroautos mit gekürzter Abschreibung */
  kostenCent: Cent;
  /** private Nutzung, zählt als Einnahme */
  privatCent: Cent;
  /** Wege zum Betrieb, mindern die Ausgaben */
  wegeCent: Cent;
  /** Entfernungspauschale, zählt als Ausgabe */
  pauschaleCent: Cent;
  /** Die Pauschalen waren höher als die echten Kosten und sind auf diese begrenzt. */
  gedeckelt: boolean;
  umsatzsteuerCent: Cent;
  rechenweg: string[];
  hinweise: string[];
}

const euro = (c: Cent): string => alsText(c);

/**
 * Entfernungspauschale, bei jedem Auto gleich (§ 4 Abs. 5 Satz 1 Nr. 6, § 9 Abs. 1 Satz 3 Nr. 4 EStG). Einmal je Tag.
 * Sie zählt auch dann ganz, wenn der 0,03-%-Wert kleiner ist (R 4.12 Abs. 1 Satz 2 EStR), z. B. bei Elektroautos.
 */
function entfernungspauschale(wege: Betriebswege | null, jahr: number, rechenweg: string[]): Cent {
  if (!wege) return 0;
  const w = ladeWissen("anlage-n", jahr);
  const [erste, weitere] = [w.wert("entfernungErste"), w.wert("entfernungWeitere")];
  const km = Math.min(wege.entfernung, w.wert("entfernungErsteKilometer"));
  const betrag = wege.tage * (km * erste + (wege.entfernung - km) * weitere);
  const strecke = erste === weitere || wege.entfernung === km ? `${wege.entfernung} km × ${euro(erste)}` : `(${km} km × ${euro(erste)} + ${wege.entfernung - km} km × ${euro(weitere)})`;
  rechenweg.push(`Entfernungspauschale: ${wege.tage} Tage × ${strecke} = ${euro(betrag)}`);
  return betrag;
}

interface Kosten { afa: Cent; leasing: Cent; laufend: Cent }

/** Kosten, die in diesem Jahr zählen. Ein Verlust beim Verkauf gehört nicht dazu. */
function kostenImJahr(b: Buchhaltung, f: Betriebsfahrzeug): Kosten {
  const euer = ladeWissen("euer", b.jahr);
  const k: Kosten = { afa: 0, leasing: 0, laufend: 0 };
  const a = anlageVon(b, f);
  if (a && jahrVon(a.leistungsdatum) <= b.jahr && !(a.abgang && jahrVon(a.abgang.datum) < b.jahr)) {
    k.afa = anlageAfa(a, kosten(b.firma, a, b.jahr), b.jahr, euer.wert("erinnerungswert"), a.abgang?.datum ?? null).afaCent;
  }
  const leasing: Kategorie = "kfzLeasing";
  for (const x of b.buchungen) {
    if (x.art !== "ausgabe" || x.fahrzeug !== f.id || x.zahlungsdatum === null) continue;
    if (jahrDerZahlung(x.id, x.zahlungsdatum, x.wiederkehrend, euer.wert("kurzeZeitTage")).jahr !== b.jahr) continue;
    k[x.kategorie === leasing ? "leasing" : "laufend"] += kosten(b.firma, x, b.jahr);
  }
  return k;
}

/** Ersetzt die gezahlte Sonderzahlung durch den Teil, der auf dieses Jahr entfällt (BFH VIII R 26/20). */
function verteileSonderzahlung(b: Buchhaltung, f: Betriebsfahrzeug, k: Kosten, rechenweg: string[], hinweise: string[]): Cent {
  const s = f.leasing?.sonderzahlung;
  if (!f.leasing || !s) return k.leasing;
  const nr = (t: string): number => jahrVon(t) * 12 + monatVon(t) - 1;
  const laufzeit = nr(f.leasing.ende) - nr(f.leasing.beginn) + 1;
  const imJahr = Math.max(0, Math.min(nr(f.leasing.ende), b.jahr * 12 + 11) - Math.max(nr(f.leasing.beginn), b.jahr * 12) + 1);
  const hier = jahrVon(s.bezahltAm) === b.jahr ? s.kosten : 0;
  if (hier > k.leasing) throw new SteuernFehler(`Fahrzeug „${f.id}“: Die Sonderzahlung von ${euro(s.kosten)} vom ${tagAlsText(s.bezahltAm)} fehlt bei den Buchungen mit „kfzLeasing“, oder sie steht dort mit einem kleineren Betrag. „kosten“ ist der Betrag ohne abziehbare Vorsteuer.`);
  const teil = anteil(s.kosten, imJahr, laufzeit);
  rechenweg.push(`Sonderzahlung für den Vergleich mit den Kosten: ${euro(s.kosten)} × ${imJahr} von ${laufzeit} Monaten = ${euro(teil)}`);
  hinweise.push(`„${f.id}“: Die Sonderzahlung zählt als Ausgabe, wenn sie bezahlt wird. Nur beim Vergleich mit den Pauschalen ist sie auf ${laufzeit} Monate verteilt (BFH VIII R 26/20). Ob nach Monaten oder Tagen, ist nicht geregelt.`);
  return k.leasing - hier + teil;
}

function rechneBetrieb(b: Buchhaltung, f: Betriebsfahrzeug, monate: number, w: Wissen, umsatzsteuerCent: Cent): FahrzeugEintrag {
  const rechenweg: string[] = [];
  const hinweise: string[] = [];
  const t = teiler(f, einsatz(b, f)?.von ?? "", w);
  if (typeof t === "string") throw new SteuernFehler(`Fahrzeug „${f.id}“: ${t}`);
  const k = kostenImJahr(b, f);
  const leasing = verteileSonderzahlung(b, f, k, rechenweg, hinweise);
  const afa = anteil(k.afa, 1, t);
  const gekuerzt = t === 1 ? "" : t === w.wert("viertelTeiler") ? "ein Viertel" : "die Hälfte";
  const nachKilometern = f.privatnutzung !== "pauschal";
  // Beim Fahrtenbuch zählen auch Leasingraten nur gekürzt (BMF-Schreiben vom 05.11.2021, Rn. 18). Zur Deckelung sagt es das nicht.
  const raten = nachKilometern ? anteil(leasing, 1, t) : leasing;
  const gesamt = Math.max(0, afa + raten + k.laufend);
  const leer = { id: f.id, text: f.text, zuordnung: f.zuordnung, privatnutzung: f.privatnutzung, teiler: t, monate, kostenCent: gesamt, umsatzsteuerCent, rechenweg, hinweise };
  if (monate === 0 && !nachKilometern) return { ...leer, privatCent: 0, wegeCent: 0, pauschaleCent: entfernungspauschale(f.wege, b.jahr, rechenweg), gedeckelt: false };
  if (!f.kilometer) return { ...leer, privatCent: 0, wegeCent: 0, pauschaleCent: 0, gedeckelt: false };

  const posten = [
    ...(k.afa === 0 ? [] : [`Abschreibung ${euro(afa)}${gekuerzt && ` (${gekuerzt} von ${euro(k.afa)})`}`]),
    ...(leasing === 0 ? [] : [`Leasing ${euro(raten)}${nachKilometern && gekuerzt ? ` (${gekuerzt} von ${euro(leasing)})` : ""}`]),
    `laufende Kosten und Zinsen ${euro(k.laufend)}`,
  ];
  rechenweg.push(`Kosten des Autos: ${posten.join(" + ")} = ${euro(gesamt)}`);

  if (nachKilometern) {
    const { gesamt: km, privat, wege } = f.kilometer;
    const privatCent = anteil(gesamt, privat, km);
    const wegeCent = anteil(gesamt, wege ?? 0, km);
    rechenweg.push(`Private Nutzung: ${euro(gesamt)} × ${privat} von ${km} km = ${euro(privatCent)}`);
    if (wege) rechenweg.push(`Wege zum Betrieb: ${euro(gesamt)} × ${wege} von ${km} km = ${euro(wegeCent)}`);
    if (wege && !f.wege) throw new SteuernFehler(`Fahrzeug „${f.id}“: In „kilometer“ stehen ${wege} km Wege zum Betrieb, aber „wege“ ist null. Dann fehlt die Entfernungspauschale.`);
    return { ...leer, privatCent, wegeCent, pauschaleCent: entfernungspauschale(f.wege, b.jahr, rechenweg), gedeckelt: false };
  }

  const grund = grundwert(f.listenpreis, t, w);
  const privatVoll = anteil(grund, w.wert("privatSatz") * monate, 100);
  const wegemonate = f.wege?.monate ?? monate;
  const wegeVoll = f.wege ? anteil(grund, w.wert("wegeSatz") * f.wege.entfernung * wegemonate, 10_000) : 0;
  rechenweg.push(`Listenpreis ${euro(f.listenpreis)}${gekuerzt && `, davon ${gekuerzt}`}, auf volle 100 € abgerundet: ${euro(grund)}`);
  rechenweg.push(`Private Nutzung: ${euro(grund)} × ${w.wert("privatSatz")} % × ${monate} Monate = ${euro(privatVoll)}`);
  if (f.wege) rechenweg.push(`Wege zum Betrieb: ${euro(grund)} × 0,0${w.wert("wegeSatz")} % × ${f.wege.entfernung} km × ${wegemonate} Monate = ${euro(wegeVoll)}`);
  const wegeCent = Math.min(wegeVoll, gesamt);
  const privatCent = Math.min(privatVoll, gesamt - wegeCent);
  const gedeckelt = wegeCent + privatCent < privatVoll + wegeVoll;
  if (gedeckelt) {
    rechenweg.push(`Zusammen ${euro(privatVoll + wegeVoll)}, mehr als die Kosten von ${euro(gesamt)}. Es zählen nur die Kosten: Wege ${euro(wegeCent)}, private Nutzung ${euro(privatCent)}`);
    hinweise.push(`„${f.id}“: Die 1-%-Regel ist höher als die echten Kosten und deshalb auf diese begrenzt. Das musst du mit Belegen nachweisen. Fehlen noch Kosten in der Datei, ist das Ergebnis falsch.`);
  }
  if (t > 1 && leasing !== 0) {
    const klein = Math.max(0, afa + anteil(leasing, 1, t) + k.laufend);
    if (klein < privatVoll + wegeVoll && klein < gesamt) hinweise.push(`„${f.id}“: Offen ist, ob die Leasingraten beim Vergleich mit den echten Kosten ganz oder nur zu ${t === 2 ? "1/2" : "1/4"} zählen. Das BMF-Schreiben vom 05.11.2021 (Rn. 13) nennt nur die Abschreibung. Gerechnet ist mit den ganzen Raten, das ist der höhere Gewinn. Mit gekürzten Raten wären höchstens ${euro(klein)} statt ${euro(wegeCent + privatCent)} anzusetzen. Frag das Finanzamt.`);
  }
  return { ...leer, privatCent, wegeCent, pauschaleCent: entfernungspauschale(f.wege, b.jahr, rechenweg), gedeckelt };
}

/** Private Nutzung, Wege zum Betrieb und Umsatzsteuer je Auto. Nur für Jahre mit EÜR. */
export function berechneFahrzeuge(b: Buchhaltung): FahrzeugEintrag[] {
  const alle = b.fahrzeuge ?? [];
  if (alle.length === 0) return [];
  const w = ladeWissen("fahrzeug", b.jahr);
  const monate = zaehleMonate(b).monate;
  const steuer = fahrzeugwertabgaben(b);
  const satz = ladeWissen("umsatzsteuer", b.jahr).wert("steuersatzRegel");
  // Ein Firmenwagen gehört nicht in die EÜR, er kommt nur bei UG und GmbH vor.
  return alle.filter((f) => f.zuordnung !== "ueberlassen").map((f) => {
    if (f.zuordnung === "privat") {
      const rechenweg: string[] = [];
      return { id: f.id, text: f.text, zuordnung: f.zuordnung, privatnutzung: null, teiler: 1, monate: 0, kostenCent: 0, privatCent: 0, wegeCent: 0, pauschaleCent: entfernungspauschale(f.wege, b.jahr, rechenweg), gedeckelt: false, umsatzsteuerCent: 0, rechenweg, hinweise: [] };
    }
    const grundlage = summeWertabgaben(steuer.filter((x) => x.id === f.id));
    const eintrag = rechneBetrieb(b, f, (monate.get(f.id) ?? []).length, w, prozent(grundlage, satz));
    if (f.umsatzsteuer === "ganz") {
      eintrag.rechenweg.push(f.umsatzsteuerWert === "pauschal"
        ? `Umsatzsteuer auf die private Nutzung: voller Listenpreis, abgerundet ${euro(grundwert(f.listenpreis, 1, w))} × ${w.wert("privatSatz")} % × ${eintrag.monate} Monate, minus ${w.wert("umsatzsteuerAbschlag")} % = ${euro(grundlage)}, davon ${satz} % = ${euro(eintrag.umsatzsteuerCent)}`
        : `Umsatzsteuer auf die private Nutzung: privater Anteil an den Kosten mit Vorsteuer, der Kaufpreis verteilt, ${euro(grundlage)}, davon ${satz} % = ${euro(eintrag.umsatzsteuerCent)}`);
    }
    return eintrag;
  });
}

/**
 * Greift die Deckelung, darf die Umsatzsteuer nicht mehr vom 1-%-Wert ausgehen (UStAE Abschnitt 15.23 Abs. 5 Satz 4 Nr. 3).
 * EÜR und Jahreserklärung brechen dann ab.
 */
export function deckelungGegenUmsatzsteuer(b: Buchhaltung, eintraege: readonly FahrzeugEintrag[]): string[] {
  return eintraege.flatMap((e) => {
    const f = (b.fahrzeuge ?? []).find((x) => x.id === e.id);
    if (!e.gedeckelt || f?.zuordnung !== "betrieb" || f.umsatzsteuerWert !== "pauschal") return [];
    const anfang = `Fahrzeug „${e.id}“: Die 1-%-Regel ist höher als die echten Kosten von ${euro(e.kostenCent)}. Stehen alle Kosten des Jahres in der Datei?`;
    // „kilometer“ geht mit Sonderzahlung nicht, siehe pruefung.ts
    if (f.leasing?.sonderzahlung) return [`${anfang} Fehlen welche, trag sie nach und rechne neu. Sind es alle, wird dieser Fall nicht unterstützt: Die Umsatzsteuer darf dann nicht mehr nach der 1-%-Regel gerechnet werden, und nach Kilometern geht es hier mit einer Sonderzahlung beim Leasing nicht. Bitte an eine Steuerberatung wenden (UStAE Abschnitt 15.23 Abs. 5).`];
    return [`${anfang} Dann zählen nur die Kosten, und die Umsatzsteuer darf nicht mehr nach der 1-%-Regel gerechnet werden. Trag „umsatzsteuerWert“: „kilometer“ ein und prüf die Voranmeldungen. Ohne Fahrtenbuch brauchst du Aufzeichnungen zu den Kilometern, sonst schätzt das Finanzamt mindestens 50 % privat (UStAE Abschnitt 15.23 Abs. 5).`];
  });
}
