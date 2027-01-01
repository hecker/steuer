import { type Tag, jahrVon, monatsende, monatVon, plusTage, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, summe } from "../gemeinsam/geld.ts";
import { type Quelle, ladeWissen } from "../gemeinsam/wissen.ts";
import { KRYPTO_NICHT_UNTERSTUETZT, type Kryptobewegung, type Kryptomethode, type Menge, type Zuflussquelle } from "./format.ts";
import { leseKrypto } from "./lesen.ts";
import { centAnteil, mengeAlsText, verteile } from "./menge.ts";

/** Gleichzeitig angeschaffter Teil eines Bestands. `kauf`: Nummer der Bewegung, mit der er dazukam, auch nach einer Umbuchung */
interface Teil { kauf: number; am: Tag; menge: Menge; kosten: Cent }

export type Abgangsart = "verkauf" | "tausch" | "zahlung" | "gebuehr";

export interface Kryptoabgang {
  art: Abgangsart;
  am: Tag;
  wallet: string;
  wert: string;
  menge: string;
  angeschafft: Tag;
  /** Erster Tag, an dem ein Verkauf dieses Teils nicht mehr steuerbar ist */
  steuerfreiAb: Tag;
  steuerbar: boolean;
  erloesCent: Cent;
  anschaffungskostenCent: Cent;
  werbungskostenCent: Cent;
  gewinnCent: Cent;
}

export interface Kryptozufluss { am: Tag; wallet: string; wert: string; menge: string; quelle: Zuflussquelle; marktwertCent: Cent }

export interface Kryptobestand {
  wallet: string;
  wert: string;
  menge: string;
  anschaffungskostenCent: Cent;
  teile: { angeschafft: Tag; menge: string; steuerfreiAb: Tag }[];
}

/** Ein Topf mit eigener Freigrenze. Verluste bleiben im Topf. */
export interface Kryptotopf {
  ausDateiCent: Cent;
  andereCent: Cent;
  gesamtCent: Cent;
  freigrenzeCent: Cent;
  zuVersteuernCent: Cent;
  /** Als positiver Betrag */
  verlustCent: Cent;
}

export interface Kryptoergebnis {
  art: "krypto";
  name: string;
  jahr: number;
  methode: Kryptomethode;
  abgaenge: Kryptoabgang[];
  /** Gewinne und Verluste nach Ablauf der Frist. Sie zählen nicht. */
  nichtSteuerbarCent: Cent;
  veraeusserungen: Kryptotopf;
  zufluesse: Kryptozufluss[];
  werbungskostenZufluesseCent: Cent;
  leistungen: Kryptotopf;
  bestand: Kryptobestand[];
  hinweise: string[];
  /** Muss vor der Abgabe geklärt sein */
  offen: string[];
  nichtUnterstuetzt: readonly string[];
  quellen: Quelle[];
}

/**
 * Steuerbar ist ein Verkauf, wenn seit dem Kauf nicht mehr als ein Jahr vergangen ist. Die Frist endet am Jahrestag (§ 188 BGB),
 * bei Kauf am 29. Februar am 28. Februar.
 */
export function steuerfreiAb(angeschafft: Tag, jahre: number): Tag {
  const jahrestag = tag(jahrVon(angeschafft) + jahre, monatVon(angeschafft), Number(angeschafft.slice(8)));
  const letzter = monatsende(angeschafft, 12 * jahre);
  return plusTage(jahrestag < letzter ? jahrestag : letzter, 1);
}

class Bestaende {
  private readonly teile = new Map<string, { wallet: string; wert: string; teile: Teil[] }>();
  private readonly methode: Kryptomethode;

  constructor(methode: Kryptomethode) {
    this.methode = methode;
  }

  zugang(wallet: string, wert: string, neu: Teil): void {
    const schluessel = JSON.stringify([wallet, wert]);
    const b = this.teile.get(schluessel) ?? { wallet, wert, teile: [] };
    const stelle = b.teile.findIndex((t) => t.am > neu.am);
    b.teile.splice(stelle < 0 ? b.teile.length : stelle, 0, { ...neu });
    this.teile.set(schluessel, b);
  }

  /** Nimmt die zuerst angeschafften Teile. Bei „durchschnitt“ kostet jede Einheit dasselbe, die Haltefrist bleibt nach FiFo. */
  abgang(b: Kryptobewegung, nr: number): Teil[] {
    const bestand = this.teile.get(JSON.stringify([b.wallet, b.wert]))?.teile ?? [];
    const vorhanden = bestand.reduce((s, t) => s + t.menge, 0n);
    if (vorhanden < b.menge) {
      throw new SteuernFehler(`bewegungen Nr. ${nr} (${b.art}, ${tagAlsText(b.am)}): In „${b.wallet}“ sind nur ${mengeAlsText(vorhanden)} ${b.wert}, gebraucht werden ${mengeAlsText(b.menge)}. Es fehlt ein Kauf, ein Zufluss oder eine Umbuchung. Das Programm rät keine Anschaffungskosten.`);
    }
    const vorher = summe(bestand.map((t) => t.kosten));
    const gesamt = this.methode === "durchschnitt" ? centAnteil(vorher, b.menge, vorhanden) : null;
    const weg: Teil[] = [];
    let rest = b.menge;
    while (rest > 0n) {
      const t = bestand[0] as Teil;
      const menge = t.menge < rest ? t.menge : rest;
      const kosten = centAnteil(t.kosten, menge, t.menge);
      weg.push({ kauf: t.kauf, am: t.am, menge, kosten });
      t.menge -= menge;
      t.kosten -= kosten;
      rest -= menge;
      if (t.menge === 0n) bestand.shift();
    }
    if (gesamt !== null) {
      // Der Durchschnitt gilt für die ganze Menge. Erst danach wird auf die Teile verteilt, sonst rundet jeder Teil für sich.
      verteile(gesamt, weg.map((t) => t.menge)).forEach((k, i) => { (weg[i] as Teil).kosten = k; });
      verteile(vorher - gesamt, bestand.map((t) => t.menge)).forEach((k, i) => { (bestand[i] as Teil).kosten = k; });
    }
    return weg;
  }

  /** Wie viele verschiedene Käufe oder Zuflüsse hier liegen */
  kaeufe(wallet: string, wert: string): number {
    return new Set(this.teile.get(JSON.stringify([wallet, wert]))?.teile.map((t) => t.kauf)).size;
  }

  liste(haltefrist: number): Kryptobestand[] {
    return [...this.teile.values()].filter((b) => b.teile.length > 0).map(({ wallet, wert, teile }) => ({
      wallet, wert, menge: mengeAlsText(teile.reduce((s, t) => s + t.menge, 0n)), anschaffungskostenCent: summe(teile.map((t) => t.kosten)),
      teile: teile.map((t) => ({ angeschafft: t.am, menge: mengeAlsText(t.menge), steuerfreiAb: steuerfreiAb(t.am, haltefrist) })),
    }));
  }
}

/** Freigrenze, kein Freibetrag: Ab der Grenze zählt der ganze Betrag. */
export function topf(ausDateiCent: Cent, andereCent: Cent, freigrenzeCent: Cent): Kryptotopf {
  const gesamtCent = summe([ausDateiCent, andereCent]);
  return { ausDateiCent, andereCent, gesamtCent, freigrenzeCent, zuVersteuernCent: gesamtCent >= freigrenzeCent ? gesamtCent : 0, verlustCent: gesamtCent < 0 ? -gesamtCent : 0 };
}

/** Erlös und Werbungskosten einer Veräußerung, sonst null */
function veraeusserung(b: Kryptobewegung): { art: Abgangsart; erloes: Cent; gebuehr: Cent } | null {
  switch (b.art) {
    case "verkauf": return { art: b.art, erloes: b.erloes, gebuehr: b.gebuehr };
    case "zahlung": return { art: b.art, erloes: b.entgelt, gebuehr: b.gebuehr };
    case "gebuehr": return { art: b.art, erloes: b.marktwert, gebuehr: 0 };
    // Rn. 58: Marktkurs der erlangten Kryptowerte, ersatzweise der hingegebenen
    case "tausch": return { art: b.art, erloes: b.marktwertBekommen ?? b.marktwertGegeben, gebuehr: b.gebuehrVerkauf };
    default: return null;
  }
}

/** Kein offener Punkt: Daran kann niemand vor der Abgabe etwas ändern. */
export const anlageSoHinweis = (jahr: number): string => `Anlage SO ${jahr}: Die Zeilen sind nicht am amtlichen Vordruck geprüft. Such dort die Abschnitte „Leistungen“ und „Private Veräußerungsgeschäfte“, Teil „Kryptowerte“.`;

const REFORM = "Haltefrist: Das Bundesfinanzministerium will sie für Kryptowerte abschaffen, die nach dem 31.12.2026 angeschafft werden oder zufließen. Stand 01.01.2027 ist das ein Entwurf vom 30.09.2026, kein Gesetz. Für ältere Bestände soll laut Entwurf das bisherige Recht bleiben. Die Tage „steuerfrei ab“ gelten nach heutigem Recht.";

export function berechneKrypto(inhalt: string, jahr: number, heute: Tag): Kryptoergebnis {
  if (jahr >= 2027) {
    throw new SteuernFehler(`Krypto: Für ${jahr} wird nichts berechnet. Für Kryptowerte ab 2027 ist ein neues Gesetz geplant, aber nach Stand 01.01.2027 nicht beschlossen. Welches Recht gilt, ist offen.`);
  }
  const wissen = ladeWissen("krypto", jahr);
  const haltefrist = wissen.wert("haltefrist");
  const datei = leseKrypto(inhalt, heute);
  const angaben = datei.jahre.find((j) => j.jahr === jahr);
  if (!angaben) throw new SteuernFehler(`In „jahre“ fehlt ${jahr}. Die Freigrenzen zählen für alle privaten Verkäufe und Leistungen zusammen, deshalb braucht das Programm diese Angaben.`);

  const bestaende = new Bestaende(datei.methode);
  const abgaenge: Kryptoabgang[] = [];
  const zufluesse: Kryptozufluss[] = [];
  const geteilt: string[] = [];
  const spaeter = datei.bewegungen.filter((b) => jahrVon(b.am) > jahr).length;

  datei.bewegungen.forEach((b, i) => {
    if (jahrVon(b.am) > jahr) return;
    const nr = i + 1;
    if (b.art === "kauf") return bestaende.zugang(b.wallet, b.wert, { kauf: nr, am: b.am, menge: b.menge, kosten: b.kaufpreis + b.gebuehr });
    if (b.art === "zufluss") {
      bestaende.zugang(b.wallet, b.wert, { kauf: nr, am: b.am, menge: b.menge, kosten: b.marktwert });
      if (jahrVon(b.am) === jahr) zufluesse.push({ am: b.am, wallet: b.wallet, wert: b.wert, menge: mengeAlsText(b.menge), quelle: b.quelle, marktwertCent: b.marktwert });
      return;
    }
    const vorher = bestaende.kaeufe(b.wallet, b.wert);
    const teile = bestaende.abgang(b, nr);
    if (b.art === "umbuchung") {
      // Bei nur einem Kauf ist klar, was mitgeht. Erst bei mehreren kommt es auf die Reihenfolge an.
      if (vorher > 1 && bestaende.kaeufe(b.wallet, b.wert) > 0) geteilt.push(`${tagAlsText(b.am)}, ${mengeAlsText(b.menge)} ${b.wert} von „${b.wallet}“ nach „${b.nach}“`);
      for (const t of teile) bestaende.zugang(b.nach, b.wert, t);
      return;
    }
    const v = veraeusserung(b);
    if (!v) return;
    if (b.art === "tausch") bestaende.zugang(b.wallet, b.bekommenWert, { kauf: nr, am: b.am, menge: b.bekommenMenge, kosten: b.marktwertGegeben + b.gebuehrKauf });
    if (jahrVon(b.am) !== jahr) return;
    const mengen = teile.map((t) => t.menge);
    const erloese = verteile(v.erloes, mengen);
    const gebuehren = verteile(v.gebuehr, mengen);
    teile.forEach((t, k) => {
      const ab = steuerfreiAb(t.am, haltefrist);
      const [erloes, gebuehr] = [erloese[k] ?? 0, gebuehren[k] ?? 0];
      abgaenge.push({
        art: v.art, am: b.am, wallet: b.wallet, wert: b.wert, menge: mengeAlsText(t.menge), angeschafft: t.am, steuerfreiAb: ab, steuerbar: b.am < ab,
        erloesCent: erloes, anschaffungskostenCent: t.kosten, werbungskostenCent: gebuehr, gewinnCent: erloes - t.kosten - gebuehr,
      });
    });
  });

  // Eine Antwort gilt für die ganze Datei: Wer jede Umbuchung einzeln entscheidet, könnte sich je Umbuchung das günstigere Ergebnis aussuchen.
  const umbuchung = geteilt.length === 0 ? [] : [`Nur ein Teil ging in eine andere Wallet: ${geteilt.join("; ")}. Dort lagen mehrere Käufe. Welche davon mitgehen, regelt das BMF-Schreiben nicht. Das Programm nimmt die ältesten: In der neuen Wallet liegt danach, was du zuerst gekauft hast, in der alten bleibt das später Gekaufte. ${datei.aeltesteBestaetigt ? "Das hast du bestätigt." : "Davon hängen Gewinn und Haltefrist ab. Willst du so rechnen, trag oben in der Datei einmal \"aeltesteBestaetigt\": true ein, es gilt für alle Umbuchungen. Im Zweifel frag vorher dein Finanzamt."}`];
  const gewinne = (steuerbar: boolean): Cent => summe(abgaenge.filter((a) => a.steuerbar === steuerbar).map((a) => a.gewinnCent));
  const veraeusserungen = topf(gewinne(true), angaben.andereVeraeusserungen, wissen.wert("freigrenzeVeraeusserungen"));
  const leistungen = topf(summe(zufluesse.map((z) => z.marktwertCent)) - angaben.werbungskostenZufluesse, angaben.andereLeistungen, wissen.wert("freigrenzeLeistungen"));
  const hinweise = [
    "Die Freigrenzen sind keine Freibeträge. Wird eine erreicht, ist der ganze Betrag zu versteuern.",
    ...(veraeusserungen.verlustCent > 0 ? ["Der Verlust aus Verkäufen mindert nur Gewinne aus privaten Veräußerungsgeschäften, im Vorjahr oder in späteren Jahren. Gib ihn in der Steuererklärung an, damit das Finanzamt ihn feststellt."] : []),
    ...(leistungen.verlustCent > 0 ? ["Der Verlust aus Leistungen mindert nur Einkünfte aus Leistungen, im Vorjahr oder in späteren Jahren. Mit Gewinnen aus Verkäufen wird er nicht verrechnet."] : []),
    ...(spaeter > 0 ? [`Nicht gerechnet sind Bewegungen nach ${jahr}: ${spaeter}.`] : []),
    "Marktwerte prüft das Programm nicht. Du darfst einen Tageskurs nehmen, wenn du das immer gleich machst. Heb die Kursquelle auf.",
    REFORM,
    ...(datei.aeltesteBestaetigt ? umbuchung : []),
    anlageSoHinweis(jahr),
  ];
  return {
    art: "krypto", name: datei.name, jahr, methode: datei.methode, abgaenge, nichtSteuerbarCent: gewinne(false), veraeusserungen, zufluesse,
    werbungskostenZufluesseCent: angaben.werbungskostenZufluesse, leistungen, bestand: bestaende.liste(haltefrist), hinweise, offen: datei.aeltesteBestaetigt ? [] : umbuchung,
    nichtUnterstuetzt: KRYPTO_NICHT_UNTERSTUETZT, quellen: Object.values(wissen.datei.quellen),
  };
}
