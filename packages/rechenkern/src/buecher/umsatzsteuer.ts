import type { Buchung, Buchhaltung, Firma, GemeldeteVoranmeldung } from "../buchungen/format.ts";
import { firmenwagen, ueberlassungsmonate } from "../fahrzeug/ueberlassung.ts";
import { type Tag, jahrVon, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, prozent, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import type { Holding } from "../holding/format.ts";
import type { Herkunft } from "../holding/konten.ts";
import { alsFirma, umsatzsteuerfall } from "../holding/umsatzsteuer.ts";
import { type Periodenvergleich, alsVoranmeldung, berechneJahreserklaerung, vergleiche } from "../umsatzsteuer/jahreserklaerung.ts";
import { STEUER_AUF_GRUNDLAGE, berechneVoranmeldung } from "../umsatzsteuer/voranmeldung.ts";
import { type Vorgang, vorgaengeAusBuchungen } from "../umsatzsteuer/vorgaenge.ts";
import { type Zeitraum, abgabefrist, istVerlaengert, leseZeitraum, monateIm, zeitraeumeImJahr } from "../umsatzsteuer/zeitraum.ts";
import type { Jahresdateien, Journalzeile, Kontoblatt, Buchpruefung, Umsatzsteuerposten, Umsatzsteuerzeile } from "./format.ts";

/** Beide Gesellschaften nutzen dieselben Nummern. Umbuchungen zwischen den beiden heben sich hier auf. */
const KONTEN = ["1430", "2410"];
/** Unterschied zum Vorjahr bei der Holding, kein Teil einer Meldung dieses Jahres */
const UNTERSCHIED_VORJAHR = "4160";
/** So weit darf die Steuer auf einer Rechnung vom Prozentsatz abweichen, wie beim Lesen der Datei */
const RUNDUNG_CENT = 2;
const EIGENE_STEUER = new Set(["47", "85"]);
const VORSTEUER = new Set(["66", "61", "67"]);
/** Trennt Kauf und Verkauf einer Anlage. Kommt in keiner id vor, die aus einer Datei gelesen wird. */
const KAUF_KENNZAHLEN = new Set([...VORSTEUER, ...EIGENE_STEUER, "46", "84", "89", "93"]);
const KAUF = "\u0000kauf";
const NUR_SUMME = "Bei „Summe stimmt“ ist nur die Summe geprüft, nicht Steuer und Vorsteuer einzeln. Zwei Fehler können sich aufheben.";

interface Eintrag {
  herkunft: Herkunft;
  /** Frühester Tag, an dem die Steuer auf das Konto kommt */
  gebucht: Tag;
  korrektur: boolean;
}

interface Zahlung {
  fuer: string;
  betrag: Cent;
  herkunft: Herkunft;
}

/** Was der Abgleich braucht, gleich für GmbH und Holding */
interface Quelle {
  jahr: number;
  firma: Firma;
  vorgaenge: readonly Vorgang[];
  eintraege: ReadonlyMap<string, Eintrag>;
  zahlungen: readonly Zahlung[];
  gemeldet: readonly GemeldeteVoranmeldung[] | null;
  festgesetzt: Cent | null;
  sondervorauszahlung: Cent;
  /** Wo die gemeldeten Beträge in der Datei stehen */
  feld: string;
  /** Bricht ab, wenn die Angaben für diesen Zeitraum nicht reichen. */
  pruefe: (z: Zeitraum) => void;
  jahressteuer: () => Cent;
  offen: string[];
}

const ausBuchung = (b: Buchung): Herkunft => ({ art: "buchung", id: b.id, text: b.text, beleg: b.beleg });
const frueher = (a: Tag, b: Tag | null): Tag => (b !== null && b < a ? b : a);

/** Ein Firmenwagen hat je Monat einen eigenen Umsatz, aber nur eine „id“. Jeder Monat zählt für sich. */
const monatsschluessel = (id: string, datum: Tag): string => `${id}\u0000${datum}`;

function ausGmbh(b: Buchhaltung): Quelle {
  const { firma, jahr, umsatzsteuerjahr: a } = b;
  const autos = new Set(firmenwagen(b).map((f) => f.id));
  // Kauf in einem früheren Jahr, Verkauf in diesem: Nur der Verkauf steht dieses Jahr auf dem Konto, die Vorsteuer kann trotzdem erst jetzt zählen.
  const frueherGekauft = new Set(b.buchungen.flatMap((x) => (x.art === "anlage" && x.abgang && jahrVon(x.leistungsdatum) < jahr ? [x.id] : [])));
  return {
    jahr, firma, feld: "„umsatzsteuerjahr“",
    vorgaenge: vorgaengeAusBuchungen(b).map((v) => (autos.has(v.id) && v.datum !== null ? { ...v, id: monatsschluessel(v.id, v.datum) } : frueherGekauft.has(v.id) && KAUF_KENNZAHLEN.has(v.kennzahl) ? { ...v, id: v.id + KAUF } : v)),
    eintraege: new Map([...ueberlassungsmonate(b).map((m): [string, Eintrag] => [monatsschluessel(m.fahrzeug, m.datum), { herkunft: { art: "programm", id: m.fahrzeug, text: `${m.text}, private Nutzung ${m.datum.slice(5, 7)}/${jahr}`, beleg: null }, gebucht: m.datum, korrektur: false }]), ...b.buchungen.flatMap((x): [string, Eintrag][] => {
      if (x.art !== "einnahme" && x.art !== "ausgabe" && x.art !== "anlage") return [];
      const eintrag = { herkunft: ausBuchung(x), gebucht: frueher(x.leistungsdatum, x.zahlungsdatum), korrektur: x.korrektur };
      return x.art === "anlage" && x.abgang && frueherGekauft.has(x.id) ? [[x.id, { ...eintrag, gebucht: x.abgang.datum }], [x.id + KAUF, eintrag]] : [[x.id, eintrag]];
    })]),
    zahlungen: b.buchungen.flatMap((x) => (x.art === "umsatzsteuer" ? [{ fuer: x.fuer, betrag: x.richtung === "gezahlt" ? x.betrag : -x.betrag, herkunft: ausBuchung(x) }] : [])),
    gemeldet: a?.voranmeldungen ?? null, festgesetzt: a?.festgesetzt ?? null,
    sondervorauszahlung: firma.dauerfristverlaengerung && firma.voranmeldung === "monat" ? firma.sondervorauszahlung ?? 0 : 0,
    pruefe: (z) => { if (z.rhythmus === firma.voranmeldung) berechneVoranmeldung(b, z.schluessel); },
    jahressteuer: () => berechneJahreserklaerung(b).jahressteuerCent,
    offen: [],
  };
}

function ausHolding(h: Holding): Quelle {
  const firma = alsFirma(h);
  const faelle = h.vorgaenge.flatMap((v, i) => {
    if (v.art !== "kosten") return [];
    const herkunft: Herkunft = { art: "vorgang", id: String(i + 1), text: v.text, beleg: v.beleg };
    return [{ v, herkunft, fall: umsatzsteuerfall(h, v) }];
  });
  const vorgaenge = faelle.flatMap(({ herkunft, fall }) => fall.vorgaenge.map((x) => ({ ...x, id: herkunft.id })));
  const ganzesJahr = (): Cent => summe(vorgaenge.filter((v) => v.datum !== null && jahrVon(v.datum) === h.jahr).map((v) => steuerAus(v, h.jahr)));
  return {
    jahr: h.jahr, firma, vorgaenge, feld: "„umsatzsteuer“",
    eintraege: new Map(faelle.map(({ v, herkunft }) => [herkunft.id, { herkunft, gebucht: v.zahlungen.reduce((t, z) => frueher(t, z.datum), v.datum), korrektur: false }])),
    zahlungen: h.vorgaenge.flatMap((v, i) => (v.art === "steuerzahlung" && v.steuer === "umsatzsteuer" ? [{ fuer: `${v.fuerJahr}-gesamt`, betrag: v.betrag, herkunft: { art: "vorgang" as const, id: String(i + 1), text: v.text, beleg: v.beleg } }] : [])),
    gemeldet: h.umsatzsteuer.voranmeldungen ?? null, festgesetzt: h.umsatzsteuer.festgesetzt ?? null, sondervorauszahlung: 0,
    pruefe: () => {}, jahressteuer: ganzesJahr,
    offen: faelle.flatMap(({ fall, herkunft }) => (fall.ausland?.ergebnis === "offen" ? [`„${herkunft.text}“: ${fall.ausland.grund} Es können ${alsText(fall.ausland.moeglicheSteuerCent)} Umsatzsteuer dazukommen.`] : [])),
  };
}

/** Steuer aus einem Vorgang, ohne das Abrunden der Meldung auf volle Euro. Vorsteuer mit Minus. */
function steuerAus(v: Vorgang, jahr: number): Cent {
  const satz = STEUER_AUF_GRUNDLAGE[v.kennzahl];
  if (satz) return prozent(v.betrag, ladeWissen("umsatzsteuer", jahr).wert(satz));
  return EIGENE_STEUER.has(v.kennzahl) ? v.betrag : VORSTEUER.has(v.kennzahl) ? 0 - v.betrag : 0;
}

const hebtSichSelbstAuf = (v: readonly Vorgang[]): boolean => v.some((x) => EIGENE_STEUER.has(x.kennzahl) || x.kennzahl === "89" || x.kennzahl === "93") && v.some((x) => VORSTEUER.has(x.kennzahl));

/** Steuer und Vorsteuer je für sich, gerundet wie in der Meldung */
function seiten(firma: Firma, z: Zeitraum, vorgaenge: readonly Vorgang[]): { steuer: Cent; vorsteuer: Cent } {
  const nur = (vorsteuer: boolean): Cent => alsVoranmeldung(firma, z, vorgaenge.filter((v) => VORSTEUER.has(v.kennzahl) === vorsteuer)).vorauszahlungCent;
  return { steuer: nur(false), vorsteuer: 0 - nur(true) };
}

/** Hat jemand zwei benachbarte Ziffern vertauscht? */
function zahlendreher(a: Cent, b: Cent): boolean {
  const [x, y] = [String(Math.abs(a)), String(Math.abs(b))];
  if (a === b || a < 0 !== b < 0 || x.length !== y.length) return false;
  return [...x].some((_, i) => i > 0 && x.slice(0, i - 1) + x[i] + x[i - 1] + x.slice(i + 1) === y);
}

const name = (h: Herkunft): string => `„${h.art === "buchung" ? h.id : h.text}“`;
const mitBelegen = (posten: readonly Umsatzsteuerposten[]): string[] => [...new Set(posten.flatMap((p) => p.herkunft?.beleg ?? []))];
/** Lange Listen stehen vollständig in der Zeile des Zeitraums. */
function kurzliste(teile: readonly string[], hoechstens = 3): string {
  const mehr = teile.length - hoechstens;
  return mehr > 0 ? `${teile.slice(0, hoechstens).join("; ")} und ${mehr} weitere` : teile.join("; ");
}

/** Warum die Meldung einen anderen Tag nimmt als das Konto */
function regel(vorgaenge: readonly Vorgang[], e: Eintrag, firma: Firma): string {
  if (e.korrektur) return "Gutschrift oder Nachlass: Es zählt der Tag der Änderung oder der Rückzahlung (§ 17 Abs. 1 UStG)";
  const hat = (...kz: string[]): boolean => vorgaenge.some((v) => kz.includes(v.kennzahl));
  if (hat("81", "86")) {
    return firma.umsatzsteuer === "ist" ? "Ist-Versteuerung: Es zählt der Zahlungseingang (§ 13 Abs. 1 Nr. 1 Buchst. b UStG)" : "Anzahlung: Es zählt der Zahlungseingang (§ 13 Abs. 1 Nr. 1 Buchst. a Satz 4 UStG)";
  }
  if (hat("66")) return "Vorsteuer: Es zählen Rechnung und Leistung, bei einer Anzahlung Rechnung und Zahlung (§ 15 Abs. 1 Satz 1 Nr. 1 UStG)";
  return "Steuer, die du selbst schuldest: Es zählen Leistung, Rechnung und Anzahlung (§ 13 Abs. 1 Nr. 6, § 13b Abs. 1, 2 und 4 UStG)";
}

export interface Umsatzsteuerabgleich {
  zeilen: Umsatzsteuerzeile[];
  pruefungen: Buchpruefung[];
  /** Was „nur-summe“ bei den Zeiträumen heißt. null: kommt nicht vor */
  hinweis: string | null;
}

/**
 * Stellt jede Meldung gegen die Konten 1430 und 2410. Konten, Buchungen und Meldung sind drei getrennte Zahlen:
 * Was Konten und Buchungen trennt, hat je Buchung einen benannten Grund. Was die Meldung trennt, bleibt ungeklärt stehen.
 */
export function gleicheUmsatzsteuerAb(d: Jahresdateien, journal: readonly Journalzeile[], blaetter: readonly Kontoblatt[], stand: Tag, zwischenstand: boolean): Umsatzsteuerabgleich {
  const q = d.art === "gmbh" ? ausGmbh(d.buchhaltung) : ausHolding(d.holding);
  const { jahr, firma } = q;
  const neujahr = tag(jahr, 1, 1);
  const silvester = tag(jahr, 12, 31);
  const pruefung = (was: string, art: Buchpruefung["stand"], text: string, unterschiedCent: Cent | null = null, belege: string[] = []): Buchpruefung =>
    ({ thema: "umsatzsteuer", was, stand: art, text, unterschiedCent, konten: blaetter.filter((b) => KONTEN.includes(b.konto)).map((b) => b.konto), ...(belege.length > 0 && { belege }) });

  // ---------- Konten: jede Bewegung ist Steuer, Zahlung oder Umbuchung ----------
  const zahlungsquellen = new Set(q.zahlungen.map((z) => z.herkunft.id));
  const aufKonto: { id: string; datum: Tag; cent: Cent; herkunft: Herkunft }[] = [];
  const gezahltJeQuelle = new Map<string, Cent>();
  let ausgebucht = 0;
  for (const z of journal) {
    const cent = (KONTEN.includes(z.haben) ? z.betragCent : 0) - (KONTEN.includes(z.soll) ? z.betragCent : 0);
    if (cent === 0) continue;
    if ([z.soll, z.haben].includes(UNTERSCHIED_VORJAHR) && zahlungsquellen.has(z.herkunft.id)) ausgebucht += cent;
    else if (zahlungsquellen.has(z.herkunft.id)) gezahltJeQuelle.set(z.herkunft.id, (gezahltJeQuelle.get(z.herkunft.id) ?? 0) - cent);
    else aufKonto.push({ id: z.herkunft.art === "programm" && z.herkunft.id !== "" ? monatsschluessel(z.herkunft.id, z.datum) : z.herkunft.id, datum: z.datum, cent, herkunft: z.herkunft });
  }
  const zahlungen = q.zahlungen.flatMap((z) => (gezahltJeQuelle.has(z.herkunft.id) ? [{ ...z, betrag: gezahltJeQuelle.get(z.herkunft.id) ?? 0 }] : []));

  // ---------- Zeiträume ----------
  const gemeldet = new Map((q.gemeldet ?? []).map((v) => [v.zeitraum, v]));
  const da = new Set([...gemeldet.keys()].flatMap((z) => monateIm(leseZeitraum(z))));
  const uebrig = firma.voranmeldung === "befreit" ? [] : zeitraeumeImJahr(jahr, firma.voranmeldung).flatMap((z) => {
    const frei = monateIm(z).filter((m) => !da.has(m));
    return frei.length === monateIm(z).length ? [z] : frei.map((m) => leseZeitraum(tag(jahr, m, 1).slice(0, 7)));
  });
  const alle = [...[...gemeldet.keys()].map(leseZeitraum), ...uebrig].sort((a, b) => (a.von < b.von ? -1 : 1));
  const zeitraumAm = (t: Tag): string => (t < neujahr ? `vor ${jahr}` : t > silvester ? `nach ${jahr}` : alle.find((z) => t >= z.von && t <= z.bis)?.bezeichnung ?? String(jahr));
  const orte = (tage: readonly Tag[]): string => [...new Set([...tage].sort().map(zeitraumAm))].join(" und ");

  // ---------- Gründe je Buchung ----------
  const jeBuchung = new Map<string, { konto: typeof aufKonto; meldung: readonly Vorgang[] }>();
  for (const id of new Set([...aufKonto.map((k) => k.id), ...q.vorgaenge.map((v) => v.id)])) {
    jeBuchung.set(id, { konto: aufKonto.filter((k) => k.id === id), meldung: q.vorgaenge.filter((v) => v.id === id && steuerAus(v, jahr) !== 0) });
  }
  const kontosumme = (k: readonly { cent: Cent }[]): Cent => summe(k.map((x) => x.cent));
  const steuersumme = (v: readonly Vorgang[]): Cent => summe(v.map((x) => steuerAus(x, jahr)));
  const nichtVorher = (v: Vorgang): boolean => v.datum === null || v.datum >= neujahr;

  /** Nur die Teile einer Buchung, die in diesem Zeitraum wirklich auseinanderliegen, z. B. beim Kauf und Verkauf einer Anlage nur der Kauf */
  function verschoben(konto: typeof aufKonto, meldung: readonly Vorgang[], drin: (t: Tag | null) => boolean): { konto: typeof aufKonto; meldung: readonly Vorgang[] } {
    const frei = [...konto];
    const paare = meldung.flatMap((v) => {
      const passend = frei.filter((k) => Math.abs(k.cent - steuerAus(v, jahr)) <= RUNDUNG_CENT);
      const k = passend.find((x) => drin(x.datum) === drin(v.datum)) ?? passend[0];
      if (!k) return [];
      frei.splice(frei.indexOf(k), 1);
      return [{ v, k }];
    });
    const anders = paare.filter(({ v, k }) => drin(v.datum) !== drin(k.datum));
    return paare.length < meldung.length || frei.length > 0 || anders.length === 0 ? { konto, meldung } : { konto: anders.map((x) => x.k), meldung: anders.map((x) => x.v) };
  }

  /** Der Grund, aus dem Konto und Meldung verschiedene Zeiträume nehmen. null: keiner, die Buchung bleibt ungeklärt */
  function grund(id: string, drin: (t: Tag | null) => boolean): string | null {
    const { konto, meldung } = jeBuchung.get(id) ?? { konto: [], meldung: [] };
    const e = q.eintraege.get(id);
    if (!e) return null;
    const spielraum = RUNDUNG_CENT * Math.max(1, meldung.length, konto.length);
    const gleich = (v: readonly Vorgang[]): boolean => Math.abs(kontosumme(konto) - steuersumme(v)) <= spielraum;
    const aktuell = meldung.filter(nichtVorher);
    if (konto.length > 0) {
      const passend = gleich(aktuell) ? aktuell : gleich(meldung) ? meldung : null;
      if (!passend || passend.length === 0) return null;
      const teil = verschoben(konto, passend, drin);
      const tage = teil.meldung.flatMap((v) => v.datum ?? []);
      return `${regel(teil.meldung, e, firma)}. Auf dem Konto: ${orte(teil.konto.map((k) => k.datum))}. In der Meldung: ${tage.length > 0 ? orte(tage) : "erst mit der Zahlung"}`;
    }
    const kopf = regel(aktuell.length > 0 ? aktuell : meldung, e, firma);
    if (hebtSichSelbstAuf(meldung) && gleich(meldung)) return `Steuer, die du selbst schuldest, und die Vorsteuer daraus: Auf dem Konto heben sie sich auf, sie gehören aber in verschiedene Meldungen: ${orte(meldung.flatMap((v) => v.datum ?? []))} (§ 13b, § 15 Abs. 1 Satz 1 Nr. 3 und 4 UStG)`;
    if (e.gebucht < neujahr) return `${kopf}. Auf dem Konto steht die Steuer schon seit dem Vorjahr`;
    if (e.gebucht > stand) return `${kopf}. Auf dem Konto steht die Steuer bis ${tagAlsText(stand)} noch nicht`;
    return null;
  }

  /** Alles, was zwischen Konten und berechneter Meldung liegt */
  function ueberleite(von: Tag, bis: Tag, berechnetCent: Cent): { kontoCent: Cent; erklaert: Umsatzsteuerposten[]; fraglich: Umsatzsteuerposten[] } {
    const drin = (t: Tag | null): boolean => t !== null && t >= von && t <= bis;
    const erklaert: Umsatzsteuerposten[] = [];
    const fraglich: Umsatzsteuerposten[] = [];
    let kontoCent = 0;
    let gerundet = 0;
    let genau = 0;
    for (const [id, { konto, meldung }] of jeBuchung) {
      const [k, m] = [konto.filter((x) => drin(x.datum)), meldung.filter((v) => drin(v.datum))];
      const [kc, mc] = [kontosumme(k), steuersumme(m)];
      kontoCent += kc;
      genau += mc;
      const betragCent = mc - kc;
      if (betragCent === 0) continue;
      if (k.length > 0 && m.length > 0 && Math.abs(betragCent) <= RUNDUNG_CENT * Math.max(k.length, m.length)) {
        gerundet += betragCent;
        continue;
      }
      const text = grund(id, drin);
      const herkunft = q.eintraege.get(id)?.herkunft ?? konto[0]?.herkunft ?? null;
      if (text !== null) erklaert.push({ text, betragCent, herkunft });
      else fraglich.push({ text: "Die Steuer steht auf dem Konto anders als in der Buchung", betragCent, herkunft });
    }
    const runden = berechnetCent - genau + gerundet;
    if (runden !== 0) erklaert.push({ text: "Runden: Die Meldung rechnet mit vollen Euro, auf den Konten steht die Steuer laut Rechnung", betragCent: runden, herkunft: null });
    return { kontoCent, erklaert, fraglich };
  }

  // ---------- Kandidaten für das Ungeklärte ----------
  /** Gibt es dieselbe Buchung noch einmal? Dann kann auch die Datei falsch sein und nicht die Meldung. */
  const inhalt = (id: string): string => (jeBuchung.get(id)?.meldung ?? []).map((v) => `${v.kennzahl}:${v.betrag}`).sort().join();
  const wieOft = new Map<string, number>();
  for (const id of jeBuchung.keys()) wieOft.set(inhalt(id), (wieOft.get(inhalt(id)) ?? 0) + 1);
  const fehlte = (id: string, wo = "in der Meldung"): string => `Fehlte sie ${wo}${(wieOft.get(inhalt(id)) ?? 0) > 1 && q.eintraege.get(id)?.herkunft.art !== "programm" ? ", oder ist sie doppelt gebucht" : ""}?`;
  const DOPPELT = "Doppelt gemeldet, oder fehlt in der Datei eine zweite Buchung mit diesem Betrag?";
  const posten = (id: string, text: string, betragCent: Cent): Umsatzsteuerposten => ({ text, betragCent, herkunft: q.eintraege.get(id)?.herkunft ?? null });
  const aufzaehlung = (liste: readonly Umsatzsteuerposten[]): string => kurzliste(liste.map((g) => `${g.herkunft ? name(g.herkunft) : ""}. ${g.text}`));
  const paartext = (paare: readonly (readonly string[])[]): string[] => (paare.length === 0 ? [] : [`Genau aufheben würden sich ${kurzliste(paare.map((ids) => ids.map((id) => { const h = q.eintraege.get(id)?.herkunft; return h ? name(h) : ""; }).join(" und ")))}. Standen sie in der Meldung?`]);

  /** Mit Kennzahlen lässt sich genauer suchen: nur unter den Buchungen, die zu einer falschen Kennzahl gehören */
  function sucheInKennzahlen(v: Periodenvergleich): { text: string; moeglich: Umsatzsteuerposten[] } | null {
    const je = new Map<string, { cent: Cent; fehlt: string[]; doppelt: string[]; sonst: string[] }>();
    for (const k of v.kennzahlen ?? []) {
      if (k.berechnetCent === null) continue;
      const fehlbetrag = k.berechnetCent - k.gemeldetCent;
      // Grundlagen stehen in vollen Euro in der Meldung, Steuer und Vorsteuer in Cent.
      const ungenau = EIGENE_STEUER.has(k.kennzahl) || VORSTEUER.has(k.kennzahl) ? 0 : 99;
      for (const id of k.buchungen) {
        const eigene = q.vorgaenge.filter((x) => x.id === id && x.kennzahl === k.kennzahl && x.datum !== null && x.datum >= v.zeitraum.von && x.datum <= v.zeitraum.bis);
        const betrag = summe(eigene.map((x) => x.betrag));
        const e = je.get(id) ?? { cent: 0, fehlt: [], doppelt: [], sonst: [] };
        e.cent += steuersumme(eigene);
        (Math.abs(betrag - fehlbetrag) <= ungenau ? e.fehlt : Math.abs(betrag + fehlbetrag) <= ungenau ? e.doppelt : e.sonst).push(k.kennzahl);
        je.set(id, e);
      }
    }
    const alle = [...je].map(([id, e]) => ({ id, ...e }));
    const genau = alle.filter((e) => e.fehlt.length + e.doppelt.length > 0);
    const moeglich = (genau.length > 0 ? genau : alle).sort((a, b) => Math.abs(b.cent) - Math.abs(a.cent)).map((e) =>
      posten(e.id, e.fehlt.length > 0 ? fehlte(e.id, `in Kennzahl ${e.fehlt.join(", ")}`) : e.doppelt.length > 0 ? DOPPELT : `Gehört zu Kennzahl ${e.sonst.join(", ")}`, e.cent));
    if (moeglich.length === 0) return null;
    return { moeglich, text: `${genau.length > 0 ? "Genau so viel macht aus" : "Keine einzelne Buchung erklärt das. Fehlt eine in der Datei, oder ist ein Betrag falsch? Möglich"}: ${aufzaehlung(moeglich)}` };
  }

  function suche(z: Zeitraum, v: Periodenvergleich & { ohneAbzugCent: Cent }): { text: string; moeglich: Umsatzsteuerposten[] } {
    const zuViel = -v.abweichungCent;
    const eigene = q.vorgaenge.filter((x) => x.datum !== null && x.datum >= z.von && x.datum <= z.bis);
    const kennungen = new Set(eigene.map((x) => x.id));
    const fremde = [...jeBuchung].flatMap(([id, { meldung }]) => {
      // Die Rechnung ist teuer, deshalb erst grob vergleichen. Mehr als einen Euro macht das Runden nicht aus.
      if (kennungen.has(id) || Math.abs(steuersumme(meldung) - zuViel) > 100) return [];
      const dazu = q.vorgaenge.filter((x) => x.id === id).map(({ kennzahl, betrag }): Vorgang => ({ id, kennzahl, betrag, datum: z.von }));
      const wirkung = alsVoranmeldung(firma, z, [...eigene, ...dazu]).vorauszahlungCent - v.ohneAbzugCent;
      const tage = meldung.flatMap((x) => x.datum ?? []);
      return wirkung === zuViel ? [posten(id, `Gehört laut Buchung ${tage.length > 0 ? `in: ${orte(tage)}` : "erst mit der Zahlung in eine Meldung"}. Hier mitgemeldet?`, wirkung)] : [];
    });
    const genau = [
      ...v.passend.map((id) => posten(id, fehlte(id), v.abweichungCent)),
      ...v.buchungen.filter((b) => b.wirkungCent === zuViel).map((b) => posten(b.id, DOPPELT, b.wirkungCent)),
      ...fremde,
    ];
    if (genau.length > 0) return { moeglich: genau, text: `Genau so viel macht aus: ${aufzaehlung(genau)}` };
    if (q.sondervorauszahlung > 0 && Math.abs(zuViel) === q.sondervorauszahlung) return { moeglich: [], text: "Das ist genau die Sondervorauszahlung. Ist sie im richtigen Zeitraum abgezogen (Kennzahl 39)?" };
    const dreher = v.gemeldetCent !== null && zahlendreher(v.gemeldetCent, v.berechnetCent) ? "Zwei Ziffern vertauscht, dann würde es passen: Ist das ein Zahlendreher? " : "";
    const moeglich = v.buchungen.filter((b) => b.wirkungCent !== 0).sort((a, b) => Math.abs(b.wirkungCent) - Math.abs(a.wirkungCent)).map((b) => posten(b.id, "Gehört zu diesem Zeitraum", b.wirkungCent));
    return { moeglich, text: dreher + (moeglich.length === 0 ? "Zu diesem Zeitraum gibt es keine Buchung mit Umsatzsteuer. Fehlt eine?" : `Keine einzelne Buchung erklärt das. Fehlt eine in der Datei, oder ist ein Betrag falsch? Zu diesem Zeitraum gehören: ${kurzliste(moeglich.map((m) => (m.herkunft ? name(m.herkunft) : "")), 5)}.`) };
  }

  function voranmeldung(z: Zeitraum): Umsatzsteuerzeile {
    const meldung = gemeldet.get(z.schluessel) ?? null;
    const kopf = { zeitraum: z.schluessel, bezeichnung: `Voranmeldung ${z.bezeichnung}`, gemeldetCent: meldung?.betrag ?? null };
    let v: ReturnType<typeof vergleiche>;
    try {
      q.pruefe(z);
      v = vergleiche(firma, z, meldung, q.sondervorauszahlung, q.vorgaenge);
    } catch (fehler) {
      if (!(fehler instanceof SteuernFehler)) throw fehler;
      const kontoCent = kontosumme(aufKonto.filter((k) => k.datum >= z.von && k.datum <= z.bis));
      return { ...kopf, stand: "offen", kontoCent, erklaert: [], berechnetCent: null, getrennt: null, ungeklaertCent: 0, moeglich: [], text: `Nicht geprüft: ${fehler.meldungen.join(" ")}` };
    }
    const { kontoCent, erklaert, fraglich } = ueberleite(z.von, z.bis, v.ohneAbzugCent);
    const abzug = v.berechnetCent - v.ohneAbzugCent;
    if (abzug !== 0) erklaert.push({ text: "Abzug der Sondervorauszahlung (Kennzahl 39)", betragCent: abzug, herkunft: null });
    const gefunden = kopf.gemeldetCent === null ? null : ((v.kennzahlen ?? []).length > 0 ? sucheInKennzahlen(v) : null) ?? (v.abweichungCent !== 0 ? suche(z, v) : null);
    const soll = seiten(firma, z, q.vorgaenge.filter((x) => x.datum !== null && x.datum >= z.von && x.datum <= z.bis));
    const ist = meldung?.kennzahlen && v.kennzahlen?.every((k) => k.berechnetCent !== null)
      ? seiten(firma, z, Object.entries(meldung.kennzahlen).filter(([kz]) => kz !== "39").map(([kennzahl, betrag]) => ({ id: kennzahl, kennzahl, betrag, datum: z.von }))) : null;
    return fertig(kopf, { kontoCent, erklaert, fraglich }, v.berechnetCent, {
      gefunden, kennzahlen: kennzahltexte(v), getrennt: seitenpaar(soll, ist),
      ungeprueft: v.kennzahlen === null ? paartext(v.hebtSichAuf) : null,
    });
  }

  type Seiten = ReturnType<typeof seiten>;
  const seitenpaar = (soll: Seiten, ist: Seiten | null): Umsatzsteuerzeile["getrennt"] =>
    ({ steuer: { berechnetCent: soll.steuer, gemeldetCent: ist?.steuer ?? null }, vorsteuer: { berechnetCent: soll.vorsteuer, gemeldetCent: ist?.vorsteuer ?? null } });

  function kennzahltexte(v: Periodenvergleich): string[] {
    const anders = (v.kennzahlen ?? []).map((k) => `Kennzahl ${k.kennzahl}: gemeldet ${alsText(k.gemeldetCent)}, ${k.berechnetCent === null ? "das Programm rechnet sie nicht" : `nach den Buchungen ${alsText(k.berechnetCent)}`}`);
    const summeFalsch = v.kennzahlenErgebenCent !== null && v.kennzahlenErgebenCent !== v.gemeldetCent ? [`Die eingetragenen Kennzahlen ergeben ${alsText(v.kennzahlenErgebenCent)}, gemeldet sind ${alsText(v.gemeldetCent ?? 0)}`] : [];
    return [...anders, ...summeFalsch];
  }

  function fertig(
    kopf: Pick<Umsatzsteuerzeile, "zeitraum" | "bezeichnung" | "gemeldetCent">, { kontoCent, erklaert, fraglich }: ReturnType<typeof ueberleite>, berechnetCent: Cent,
    { gefunden, kennzahlen, getrennt, ungeprueft }: {
      gefunden: { text: string; moeglich: Umsatzsteuerposten[] } | null; kennzahlen: string[]; getrennt: Umsatzsteuerzeile["getrennt"];
      /** Was es zu diesem Zeitraum zu sagen gibt, wenn nur die Summe der Meldung bekannt ist. null: auch die Kennzahlen sind verglichen */
      ungeprueft: string[] | null;
    },
  ): Umsatzsteuerzeile {
    const erklaertCent = summe(erklaert.map((e) => e.betragCent));
    const ungeklaertCent = (kopf.gemeldetCent ?? berechnetCent) - kontoCent - erklaertCent;
    // Auch zwischen Konto und Buchungen können sich zwei Fehler aufheben, deshalb zählt jede einzelne Buchung.
    const gut = ungeklaertCent === 0 && kennzahlen.length === 0 && fraglich.length === 0;
    const istJahr = kopf.zeitraum.endsWith("-jahr");
    const art: Umsatzsteuerzeile["stand"] = !gut ? "passt-nicht" : kopf.gemeldetCent === null ? "offen" : ungeprueft ? "nur-summe" : "passt";
    const gruende = erklaert.map((e) => `${alsText(e.betragCent)} ${e.herkunft ? `${name(e.herkunft)}, ` : ""}${e.text}`);
    const meldung = kopf.gemeldetCent !== null ? `${istJahr ? "Festgesetzt" : "Gemeldet"} ${alsText(kopf.gemeldetCent)}` : `Nach den Buchungen ${istJahr ? "ergibt die Jahreserklärung" : "zu melden"} ${alsText(berechnetCent)}`;
    return {
      ...kopf, stand: art, kontoCent, erklaert, berechnetCent, getrennt, ungeklaertCent, moeglich: [...fraglich, ...(gefunden?.moeglich ?? [])],
      text: [
        `${meldung}, laut Konten ${alsText(kontoCent)}.`,
        ...(gruende.length > 0 ? [`Erklärt sind ${alsText(erklaertCent)}: ${kurzliste(gruende)}.`] : []),
        ...(ungeklaertCent !== 0 ? [`Ungeklärt bleiben ${alsText(ungeklaertCent)}.`] : []),
        ...(fraglich.length > 0 ? [`Auf dem Konto steht eine andere Steuer als in der Buchung: ${kurzliste(fraglich.map((f) => (f.herkunft ? name(f.herkunft) : "")))}.`] : []),
        ...(gefunden ? [gefunden.text] : []),
        ...(kennzahlen.length > 0 ? [`${ungeklaertCent === 0 ? "Die Summe stimmt, einzelne Kennzahlen aber nicht. " : ""}${kennzahlen.join(". ")}.`] : []),
        ...(art === "nur-summe" ? ungeprueft ?? [] : []),
        ...(art === "passt" ? ["Auch jede Kennzahl stimmt. Nur Fehler, die sich in derselben Kennzahl aufheben, wären nicht zu sehen."] : []),
        ...(istJahr && kopf.gemeldetCent === null ? ["Eine schon abgegebene Jahreserklärung ist damit nicht verglichen: Der Betrag für das ganze Jahr („festgesetzt“) steht nicht in der Datei. Ohne Bescheid zählt der aus der abgegebenen Erklärung, bei einer Erstattung erst nach Zustimmung des Finanzamts (§ 168 AO)."] : []),
        ...(art === "offen" && !istJahr ? [`Was gemeldet ist, steht nicht in der Datei.`] : []),
      ].join(" "),
    };
  }

  function ganzesJahr(): Umsatzsteuerzeile {
    const kopf = { zeitraum: `${jahr}-jahr`, bezeichnung: `Jahreserklärung ${jahr}`, gemeldetCent: q.festgesetzt };
    const kontoCent = kontosumme(aufKonto);
    let berechnetCent: Cent;
    try {
      berechnetCent = q.jahressteuer();
    } catch (fehler) {
      if (!(fehler instanceof SteuernFehler)) throw fehler;
      return { ...kopf, stand: "offen", kontoCent, erklaert: [], berechnetCent: null, getrennt: null, ungeklaertCent: 0, moeglich: [], text: `Nicht geprüft: Die Jahreserklärung lässt sich noch nicht rechnen. ${fehler.meldungen.length > 1 ? `Es fehlen ${fehler.meldungen.length} Angaben. „pnpm steuern ust-jahr“ nennt sie.` : fehler.meldungen[0]}` };
    }
    const teile = ueberleite(neujahr, silvester, berechnetCent);
    const abweichung = q.festgesetzt === null ? 0 : q.festgesetzt - berechnetCent;
    const genau = abweichung === 0 ? [] : [...jeBuchung].flatMap(([id, { meldung }]): Umsatzsteuerposten[] => {
      const wirkung = steuersumme(meldung.filter((v) => v.datum !== null && jahrVon(v.datum) === jahr));
      return wirkung !== 0 && Math.abs(wirkung + abweichung) <= RUNDUNG_CENT ? [posten(id, fehlte(id, "in der Jahreserklärung"), wirkung)]
        : wirkung !== 0 && Math.abs(wirkung - abweichung) <= RUNDUNG_CENT ? [posten(id, DOPPELT, wirkung)] : [];
    });
    const gefunden = abweichung === 0 ? null : {
      moeglich: genau, text: genau.length > 0 ? `So viel macht aus: ${aufzaehlung(genau)}` : "Keine einzelne Buchung erklärt das. Fehlt eine in der Datei, oder ist ein Betrag falsch? Die Zeiträume einzeln zeigen, wo der Unterschied entsteht.",
    };
    const imJahr = q.vorgaenge.filter((v) => v.datum !== null && jahrVon(v.datum) === jahr);
    // Das Jahr rundet wie ein einziger Zeitraum.
    const z = leseZeitraum(`${jahr}-Q4`);
    const soll = seiten(firma, z, imJahr.map((v) => ({ ...v, datum: z.von })));
    return fertig(kopf, teile, berechnetCent, {
      gefunden, kennzahlen: [], getrennt: soll.steuer - soll.vorsteuer === berechnetCent ? seitenpaar(soll, null) : null,
      ungeprueft: [...paartext(gegenstuecke(imJahr)), "Vergleich Steuer und Vorsteuer selbst mit dem Bescheid oder der abgegebenen Erklärung."],
    });
  }

  /** Buchungen mit genau gleich viel Steuer und umgekehrtem Zeichen */
  function gegenstuecke(vorgaenge: readonly Vorgang[]): string[][] {
    const cent = new Map<string, Cent>();
    for (const v of vorgaenge) cent.set(v.id, (cent.get(v.id) ?? 0) + steuerAus(v, jahr));
    const frei = new Map<Cent, string[]>();
    return [...cent].flatMap(([id, c]) => {
      if (c === 0) return [];
      const anderes = frei.get(-c)?.shift();
      if (anderes !== undefined) return [[anderes, id]];
      frei.set(c, [...(frei.get(c) ?? []), id]);
      return [];
    });
  }

  // ---------- Zahlungen ----------
  const gezahlt = (fuer: (z: Zahlung) => boolean): { treffer: Zahlung[]; cent: Cent } => {
    const treffer = zahlungen.filter(fuer);
    return { treffer, cent: summe(treffer.map((z) => z.betrag)) };
  };
  const bewegung = (cent: Cent): string => `${alsText(Math.abs(cent))} ${cent < 0 ? "Erstattung" : "Zahlung"}`;
  function pruefeZahlung(was: string, soll: Cent, schluessel: string, faellig: Tag | null): Buchpruefung[] {
    const { treffer, cent } = gezahlt((z) => z.fuer === schluessel);
    if (soll === cent) return treffer.length === 0 ? [] : [pruefung(was, "passt", `${bewegung(soll)}, gemeldet und gebucht.`)];
    if (treffer.length === 0) {
      const spaeter = faellig !== null && faellig > stand;
      return [pruefung(was, "offen", `Gemeldet: ${bewegung(soll)}. Bis ${tagAlsText(stand)} ist dafür nichts gebucht. ${spaeter ? `${soll > 0 ? `Fällig ist sie am ${tagAlsText(faellig)}` : "Die Erstattung kommt erst danach"}. Der Betrag steht noch auf dem Konto.` : `Steht die ${soll < 0 ? "Erstattung" : "Zahlung"} noch aus, oder fehlt die Buchung?`}`)];
    }
    const art = (soll || cent) < 0 ? "Erstattung" : "Zahlung";
    const zuViel = soll === 0 || (soll < 0 === cent < 0 && Math.abs(cent) > Math.abs(soll));
    return [pruefung(was, "passt-nicht", `Gemeldet: ${bewegung(soll)}. Gebucht: ${bewegung(cent)} (${kurzliste(treffer.map((z) => name(z.herkunft)))}). ${zuViel ? `Ist eine ${art} doppelt gebucht` : `Fehlt eine ${art}`}, oder gehört eine zu einem anderen Zeitraum?`, soll - cent, [...new Set(treffer.flatMap((z) => z.herkunft.beleg ?? []))])];
  }

  /** Was am Jahresanfang auf den Konten stand, muss gezahlt sein oder in eine Meldung dieses Jahres gehören. */
  function pruefeVorjahr(): Buchpruefung[] {
    const anfang = 0 - summe(blaetter.filter((b) => KONTEN.includes(b.konto)).map((b) => b.anfangCent));
    const { treffer, cent } = gezahlt((z) => Number(z.fuer.slice(0, 4)) < jahr);
    const spaeter = [...jeBuchung].flatMap(([id, { konto, meldung }]) => (konto.length === 0 && (q.eintraege.get(id)?.gebucht ?? silvester) < neujahr ? [steuersumme(meldung.filter(nichtVorher))] : []));
    const noch = summe(spaeter);
    // Schon im Vorjahr zu melden, aber erst dieses Jahr auf dem Konto, z. B. § 13b mit Rechnung im Dezember und Leistung im Januar
    const vorab = summe([...jeBuchung].flatMap(([id, { meldung }]) => ((q.eintraege.get(id)?.gebucht ?? neujahr) >= neujahr ? [steuersumme(meldung.filter((v) => !nichtVorher(v)))] : [])));
    if (anfang === 0 && treffer.length === 0 && noch === 0 && vorab === 0) return [];
    const rest = anfang + vorab - cent - noch + ausgebucht;
    const was = `Umsatzsteuer aus der Zeit vor ${jahr}`;
    const text = [
      `Am Jahresanfang auf den Konten ${alsText(anfang)}, dafür gebuchte Zahlungen ${alsText(cent)}.`,
      ...(vorab !== 0 ? [`Schon für ${jahr - 1} zu melden, aber erst ${jahr} gebucht sind ${alsText(vorab)}.`] : []),
      ...(noch !== 0 ? [`Erst ab ${jahr} zu melden sind davon ${alsText(noch)}.`] : []), ...(ausgebucht !== 0 ? [`Als Unterschied zum Vorjahr ausgebucht sind ${alsText(ausgebucht)}.`] : []),
    ].join(" ");
    if (rest === 0) return [pruefung(was, "nur-summe", `${text} Das ist nur als Summe verglichen, denn die Datei nennt die Meldungen von damals nicht.`)];
    return [pruefung(was, "offen", `${text} Es bleiben ${alsText(rest)}. Steht noch eine Zahlung oder Erstattung aus, fehlt eine Buchung, oder stimmt der Anfangswert nicht?${Math.abs(rest) < 100 ? " Wenige Cent können vom Runden in früheren Meldungen kommen." : ""}`, null, [...new Set(treffer.flatMap((z) => z.herkunft.beleg ?? []))])];
  }

  // ---------- Ergebnis ----------
  const immer = firma.umsatzsteuer !== "kleinunternehmer";
  const fertigeZeitraeume = alle.filter((z) => z.bis <= stand);
  const voranmeldungen = fertigeZeitraeume.map(voranmeldung)
    // Kleinunternehmer und reine Beteiligungsholdings melden nur, wenn sie selbst Steuer schulden.
    .filter((z) => immer || z.kontoCent !== 0 || z.berechnetCent !== 0 || gemeldet.has(z.zeitraum));
  const zeilen = [...voranmeldungen, ...(zwischenstand ? [] : [ganzesJahr()].filter((z) => immer || voranmeldungen.length > 0 || z.kontoCent !== 0 || z.berechnetCent !== 0 || z.gemeldetCent !== null))];
  const vorjahr = pruefeVorjahr();
  const pruefungen: Buchpruefung[] = [...vorjahr];
  const nichtsGenannt = q.gemeldet === null;
  for (const z of zeilen) {
    if (nichtsGenannt && z.stand === "offen" && z.berechnetCent !== null) continue;
    pruefungen.push(pruefung(z.bezeichnung, z.stand, z.text, z.stand === "passt-nicht" && z.ungeklaertCent !== 0 ? z.ungeklaertCent : null, z.stand === "passt-nicht" ? mitBelegen(z.moeglich) : []));
  }
  if (nichtsGenannt && voranmeldungen.length > 0) pruefungen.push(pruefung("Umsatzsteuer-Voranmeldungen", "offen", `Nicht geprüft: Die Datei nennt nicht, was gemeldet ist. Trag die Beträge unter ${q.feld} in „voranmeldungen“ ein. Was Konten und Buchungen je Zeitraum ergeben, steht unter „Umsatzsteuer“.`));
  for (const z of fertigeZeitraeume) {
    const betrag = gemeldet.get(z.schluessel)?.betrag ?? null;
    if (betrag !== null && d.art === "gmbh") pruefungen.push(...pruefeZahlung(`Zahlung Umsatzsteuer ${z.bezeichnung}`, betrag, z.schluessel, abgabefrist(z.bis, istVerlaengert(firma, z.bis), ladeWissen("umsatzsteuer", jahr)).faellig));
  }
  const vorauszahlung = `${jahr}-sondervorauszahlung`;
  if (q.sondervorauszahlung > 0) pruefungen.push(...pruefeZahlung(`Zahlung Sondervorauszahlung ${jahr}`, q.sondervorauszahlung, vorauszahlung, null));
  if (d.art === "holding") {
    // Die Holdingdatei nennt zu einer Zahlung nur das Jahr.
    const genannt = (q.gemeldet ?? []).filter((v) => fertigeZeitraeume.some((z) => z.schluessel === v.zeitraum));
    if (genannt.length > 0) pruefungen.push(...pruefeZahlung(`Zahlungen Umsatzsteuer ${jahr}`, summe(genannt.map((v) => v.betrag ?? 0)), `${jahr}-gesamt`, null).map((p) => (p.stand === "passt" ? { ...p, stand: "nur-summe" as const, text: `${p.text} Das ist nur als Summe für das Jahr verglichen.` } : p.stand === "passt-nicht" ? { ...p, stand: "offen" as const, unterschiedCent: null, text: `${p.text} Offen sind ${alsText(p.unterschiedCent ?? 0)}. Die letzte Meldung ist oft erst im neuen Jahr bezahlt.` } : p)));
  } else {
    const bekannt = new Set([...(nichtsGenannt ? alle : alle.filter((z) => gemeldet.has(z.schluessel))).map((z) => z.schluessel), ...(q.sondervorauszahlung > 0 ? [vorauszahlung] : [])]);
    const { treffer, cent } = gezahlt((z) => Number(z.fuer.slice(0, 4)) >= jahr && !bekannt.has(z.fuer));
    if (treffer.length > 0) pruefungen.push(pruefung("Zahlungen ohne Meldung", "offen", `${alsText(cent)} sind für Zeiträume gebucht, zu denen die Datei keine Meldung nennt: ${kurzliste(treffer.map((z) => `${name(z.herkunft)} für ${z.fuer}`))}. Stimmt „fuer“, oder fehlt die Meldung?`, null, [...new Set(treffer.flatMap((z) => z.herkunft.beleg ?? []))]));
  }
  pruefungen.push(...q.offen.map((text) => pruefung("Umsatzsteuer auf eine Rechnung aus dem Ausland", "offen", text)));
  if (pruefungen.length === 0) pruefungen.push(pruefung("Umsatzsteuer", "passt", zwischenstand && immer ? "Bis zu diesem Tag ist noch kein Zeitraum für eine Voranmeldung zu Ende." : "Auf den Konten steht keine, und nach den Buchungen ist keine zu melden."));
  // Steht einmal über allen Zeiträumen statt unter jedem.
  const nurSumme = zeilen.filter((z) => z.stand === "nur-summe");
  const hinweis = nurSumme.length === 0 ? null : `${NUR_SUMME}${nurSumme.some((z) => !z.zeitraum.endsWith("-jahr")) ? " Für die volle Prüfung trag die „kennzahlen“ der Voranmeldung ein." : ""}`;
  return { zeilen, pruefungen, hinweis };
}
