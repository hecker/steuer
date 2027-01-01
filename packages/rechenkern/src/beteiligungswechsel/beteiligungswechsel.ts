/** Anteile nach jedem Schritt und der Verlust nach § 8c und § 8d KStG */
import { jahrestag } from "../anteilstausch/sperrfrist.ts";
import { type Tag, jahrVon, keinWerktag, landesfeiertage, plusTage, spaeterer, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { type Beteiligungsdatei, FORTFUEHRUNG, type Fortfuehrung, type Verlustangaben, WECHSEL_NICHT_UNTERSTUETZT, type Wechselschritt } from "./format.ts";
import { leseBeteiligungen } from "./lesen.ts";

/** Anteil als Bruch, damit genau 50 % auch genau 50 % bleibt */
interface Bruch { z: bigint; n: bigint }
const NULL: Bruch = { z: 0n, n: 1n };
const bruch = (z: Cent, n: Cent): Bruch => ({ z: BigInt(z), n: BigInt(n) });
const plus = (a: Bruch, b: Bruch): Bruch => (a.n === b.n ? { z: a.z + b.z, n: a.n } : { z: a.z * b.n + b.z * a.n, n: a.n * b.n });
const minus = (a: Bruch, b: Bruch): Bruch => plus(a, { z: -b.z, n: b.n });
const nichtNegativ = (a: Bruch): Bruch => (a.z < 0n ? NULL : a);
const ueber = (a: Bruch, prozent: number): boolean => a.z * 100n > BigInt(prozent) * a.n;
/** Hundertstel Prozent, kaufmännisch gerundet. Nur zum Anzeigen. */
const hundertstel = (a: Bruch): number => Number((a.z * 20_000n + a.n) / (a.n * 2n));

export interface Anteilszeile {
  name: string;
  nennbetragCent: Cent;
  /** In hundertstel Prozent, gerundet: 3333 sind 33,33 % */
  anteilVorher: number;
  anteil: number;
}

/**
 * vorgeschichte: Was fünf Jahre davor war, steht nicht in der Datei. Der Schritt zählt nur für spätere mit.
 * offen: Über der Grenze nur, wenn Erwerber zusammengehören, und das ist unklar.
 */
export type Wechselurteil = "unschaedlich" | "schaedlich" | "offen" | "vorgeschichte";

export interface Wechselpruefung {
  art: Wechselschritt["art"];
  am: Tag;
  geplant: boolean;
  stammkapitalCent: Cent;
  anteile: Anteilszeile[];
  urteil: Wechselurteil;
  /** Der Erwerber oder Erwerberkreis mit dem größten Zuwachs in fünf Jahren */
  erwerber: string[];
  /** Zusammengezählt in fünf Jahren, in hundertstel Prozent */
  erworben: number;
  /** Ältester Tag, der noch mitzählt */
  fensterAb: Tag;
}

export interface Verlustrechnung {
  vortragCent: Cent;
  bisZumWechselCent: Cent;
  /** Bleibt, weil bis zum Wechsel Gewinn da war */
  durchGewinnErhaltenCent: Cent;
  /** Bleibt, soweit stille Reserven da sind */
  durchReservenErhaltenCent: Cent;
  verlorenLaufendCent: Cent;
  verlorenVortragCent: Cent;
  verlorenCent: Cent;
}

export interface Verlustpruefung {
  am: Tag;
  endeJahr: number;
  urteil: "schaedlich" | "offen";
  stilleReservenCent: Cent | null;
  koerperschaftsteuer: Verlustrechnung;
  gewerbesteuer: Verlustrechnung;
  fortfuehrung: {
    ergebnis: "moeglich" | "nicht-moeglich" | "nur-teil" | "offen";
    /** Zeitraum, in dem die Bedingungen gelten müssen */
    von: Tag;
    bis: Tag;
    punkte: { text: string; stelle: string; stand: "erfuellt" | "nicht-erfuellt" | "nur-teil" | "offen" }[];
  } | null;
}

export interface Beteiligungswechsel {
  art: "beteiligungswechsel";
  gesellschaft: string;
  heute: Tag;
  anfang: { am: Tag; stammkapitalCent: Cent; anteile: { name: string; nennbetragCent: Cent; anteil: number }[] };
  schritte: Wechselpruefung[];
  /** Nur wenn der Wechsel im Jahr nach den festgestellten Verlusten schädlich oder offen ist */
  verlust: Verlustpruefung | null;
  hinweise: string[];
  quellen: { titel: string; url: string }[];
  nichtUnterstuetzt: readonly string[];
}

/** Letzter Tag, falls sich ein Fristende verschiebt. Auch Feiertage einzelner Länder zählen, weil das Land nicht bekannt ist. */
export function spaetestesEnde(t: Tag): Tag {
  let ende = t;
  while (keinWerktag(ende) !== null || landesfeiertage(jahrVon(ende)).has(ende)) ende = plusTage(ende, 1);
  return ende;
}

/** Zuwachs oder Abgabe einer Person in einem Schritt */
interface Bewegung { nr: number; art: Wechselschritt["art"]; am: Tag; wer: string; netto: Bruch }

const summeVon = (b: readonly Bewegung[]): Bruch => b.reduce((a, x) => plus(a, x.netto), NULL);

/**
 * hoch: jeder Zuwachs jeder Person zählt voll.
 * niedrig: Was im Kreis weitergegeben oder wieder verkauft wurde, geht ab. Verwässerung durch andere macht einen Erwerb nicht ungeschehen.
 */
function erworben(kreis: readonly string[], alle: readonly Bewegung[]): { hoch: Bruch; niedrig: Bruch } {
  const eigene = alle.filter((b) => kreis.includes(b.wer));
  const verkaeufe = eigene.filter((b) => b.art === "verkauf");
  const erhoehungen = [...new Set(eigene.filter((b) => b.art === "kapitalerhoehung").map((b) => b.nr))].map((nr) => nichtNegativ(summeVon(eigene.filter((b) => b.nr === nr))));
  return {
    hoch: summeVon(eigene.filter((b) => b.netto.z > 0n)),
    niedrig: nichtNegativ(plus(summeVon(verkaeufe), erhoehungen.reduce(plus, NULL))),
  };
}

function pruefe(b: Beteiligungsdatei, heute: Tag, grenze: number, jahre: number): Wechselpruefung[] {
  let bestand: ReadonlyMap<string, Cent> = new Map(b.anfang.gesellschafter.map((g) => [g.name, g.nennbetrag]));
  const bewegungen: Bewegung[] = [];
  /** Nach einem schädlichen Erwerb zählt für diesen Kreis erst der nächste wieder (BMF-Schreiben Rn. 20). */
  const neuAb = new Map<string, number>();
  let letzterSchaedlicher = -1;
  const gruppe = (name: string): string[] => b.kreise.find((k) => k.includes(name)) ?? [name];
  const schluessel = (kreis: readonly string[]): string => JSON.stringify(kreis);

  return b.schritte.map((s, nr): Wechselpruefung => {
    const vorher = bestand;
    const neu = new Map(vorher);
    const dazu = (name: string, cent: Cent): void => { neu.set(name, (neu.get(name) ?? 0) + cent); };
    if (s.art === "verkauf") {
      dazu(s.von, -s.nennbetrag);
      dazu(s.an, s.nennbetrag);
    } else for (const n of s.neueAnteile) dazu(n.name, n.nennbetrag);
    bestand = neu;
    const [kapitalVorher, kapital] = [summe([...vorher.values()]), summe([...neu.values()])];
    const quoteVorher = (name: string): Bruch => bruch(vorher.get(name) ?? 0, kapitalVorher);
    const quote = (name: string): Bruch => bruch(neu.get(name) ?? 0, kapital);
    for (const wer of neu.keys()) {
      const netto = minus(quote(wer), quoteVorher(wer));
      if (netto.z !== 0n) bewegungen.push({ nr, art: s.art, am: s.am, wer, netto });
    }
    const erwerber = bewegungen.filter((x) => x.nr === nr && x.netto.z > 0n).map((x) => x.wer);

    // Der Jahrestag zählt noch mit, die Frist endet erst mit seinem Ablauf.
    const imFenster = (am: Tag): boolean => jahrestag(am, jahre) >= s.am;
    const vielleichtImFenster = (am: Tag): boolean => spaetestesEnde(jahrestag(am, jahre)) >= s.am;
    const zaehle = (kreis: readonly string[], abNr: number) => {
      const seit = bewegungen.filter((x) => x.nr >= abNr);
      const { hoch, niedrig } = erworben(kreis, seit.filter((x) => imFenster(x.am)));
      if (!ueber(hoch, grenze) && ueber(erworben(kreis, seit.filter((x) => vielleichtImFenster(x.am))).hoch, grenze)) {
        throw new SteuernFehler(`Schritt am ${tagAlsText(s.am)}: Die fünf Jahre seit einem früheren Erwerb enden an einem Wochenende oder Feiertag, vielleicht nur in manchen Bundesländern. Ob sich das Ende auf den nächsten Werktag verschiebt (§ 108 Abs. 3 AO), ist hier nicht eindeutig. Ein paar Tage später ist das Ergebnis sicher.`);
      }
      return { kreis: [...kreis], hoch, niedrig };
    };
    const kreise = [...new Map(erwerber.map((n) => [schluessel(gruppe(n)), gruppe(n)])).values()]
      .map((k) => zaehle(k, neuAb.get(schluessel(k)) ?? 0)).sort((x, y) => (minus(x.hoch, y.hoch).z > 0n ? -1 : 1));
    const schaedlich = kreise.filter((k) => ueber(k.hoch, grenze));
    for (const k of schaedlich) {
      if (ueber(k.niedrig, grenze)) continue;
      throw new SteuernFehler(`Schritt am ${tagAlsText(s.am)}: ${k.kreis.join(", ")} hat in fünf Jahren zusammen mehr als ${grenze} % erworben, aber auch Anteile abgegeben, oder Anteile blieben im selben Kreis. Ob dieselben Anteile doppelt zählen, ist nicht eindeutig (BMF-Schreiben vom 28.11.2017, Rn. 22 und 23). Bitte an eine Steuerberatung wenden.`);
    }
    const alleErwerber = [...new Set(bewegungen.filter((x) => x.netto.z > 0n && x.nr > letzterSchaedlicher && imFenster(x.am)).map((x) => x.wer))];
    const alle = b.weitereAbsprachen === "unklar" && erwerber.length > 0 && schaedlich.length === 0 ? zaehle(alleErwerber, letzterSchaedlicher + 1) : null;
    const offen = alle !== null && ueber(alle.hoch, grenze);

    const fuenfJahreVorher = jahrestag(s.am, -jahre);
    const fensterAb = imFenster(fuenfJahreVorher) ? fuenfJahreVorher : plusTage(fuenfJahreVorher, 1);
    const vollstaendig = b.anfang.am <= fensterAb || b.anfang.am === b.gruendung;
    for (const k of schaedlich) neuAb.set(schluessel(k.kreis), nr + 1);
    if (schaedlich.length > 0) letzterSchaedlicher = nr;
    const gezeigt = (offen ? alle : schaedlich[0] ?? kreise[0]) ?? { kreis: [], hoch: NULL };
    return {
      art: s.art, am: s.am, geplant: s.am > heute, stammkapitalCent: kapital, fensterAb,
      urteil: schaedlich.length > 0 ? "schaedlich" : offen ? "offen" : vollstaendig ? "unschaedlich" : "vorgeschichte",
      anteile: [...neu].filter(([name, n]) => n > 0 || (vorher.get(name) ?? 0) > 0).map(([name, nennbetragCent]) => ({ name, nennbetragCent, anteilVorher: hundertstel(quoteVorher(name)), anteil: hundertstel(quote(name)) })),
      erwerber: gezeigt.kreis, erworben: hundertstel(gezeigt.hoch),
    };
  });
}

/** Rn. 33, 34, 61 und 62: Gewinn und stille Reserven retten einen Teil. Reserven zuerst für den laufenden Verlust. */
export function verlustrechnung(vortrag: Cent, bisZumWechsel: Cent, reserven: Cent | null): Verlustrechnung {
  const durchGewinn = Math.min(vortrag, Math.max(bisZumWechsel, 0));
  const laufend = Math.max(-bisZumWechsel, 0);
  const rest = vortrag - durchGewinn;
  const fuerLaufend = Math.min(reserven ?? 0, laufend);
  const fuerVortrag = Math.min((reserven ?? 0) - fuerLaufend, rest);
  return {
    vortragCent: vortrag, bisZumWechselCent: bisZumWechsel, durchGewinnErhaltenCent: durchGewinn, durchReservenErhaltenCent: fuerLaufend + fuerVortrag,
    verlorenLaufendCent: laufend - fuerLaufend, verlorenVortragCent: rest - fuerVortrag, verlorenCent: laufend - fuerLaufend + rest - fuerVortrag,
  };
}

function pruefeFortfuehrung(f: Fortfuehrung, gruendung: Tag, jahr: number, jahre: number): NonNullable<Verlustpruefung["fortfuehrung"]> {
  const punkte = (Object.keys(FORTFUEHRUNG) as (keyof Fortfuehrung)[]).map((frage) => {
    const { gut, text, stelle } = FORTFUEHRUNG[frage];
    // Rn. 46 und 50 des BMF-Schreibens vom 18.03.2021: Nur diese Verluste fallen weg, der Antrag bleibt für den Rest möglich.
    const schlecht = frage === "verlusteVorPause" ? "nur-teil" as const : "nicht-erfuellt" as const;
    return { text, stelle, stand: f[frage] === "unklar" ? "offen" as const : f[frage] === gut ? "erfuellt" as const : schlecht };
  });
  return {
    ergebnis: punkte.some((p) => p.stand === "nicht-erfuellt") ? "nicht-moeglich" : punkte.some((p) => p.stand === "offen") ? "offen" : punkte.some((p) => p.stand === "nur-teil") ? "nur-teil" : "moeglich",
    von: spaeterer(gruendung, tag(jahr - jahre, 1, 1)), bis: tag(jahr, 12, 31), punkte,
  };
}

function pruefeVerlust(v: Verlustangaben, schritte: readonly Wechselpruefung[], gruendung: Tag): Verlustpruefung | null {
  const jahr = v.endeJahr + 1;
  const wissen = ladeWissen("beteiligungswechsel", jahr); // bricht bei einem Jahr ohne Wissen ab
  const s = schritte.find((x) => jahrVon(x.am) === jahr && x.urteil === "schaedlich") ?? schritte.find((x) => jahrVon(x.am) === jahr && x.urteil === "offen");
  if (!s) return null;
  for (const steuer of ["koerperschaftsteuer", "gewerbesteuer"] as const) {
    const sockel = ladeWissen(steuer, jahr).wert(steuer === "koerperschaftsteuer" ? "verlustvortragSockel" : "verlustSockel");
    if (s.am === tag(jahr, 12, 31) && v.bisZumWechsel[steuer] > sockel) throw new SteuernFehler(`Der Wechsel liegt am 31.12., und der Gewinn des Jahres ist höher als ${alsText(sockel)}. Dann gilt beim Abzug alter Verluste eine Grenze, die dieser Befehl nicht rechnet. Bitte an eine Steuerberatung wenden.`);
  }
  if (s.am === tag(jahr, 1, 1) && (v.bisZumWechsel.koerperschaftsteuer !== 0 || v.bisZumWechsel.gewerbesteuer !== 0)) throw new SteuernFehler("Der Wechsel liegt am 1. Januar. „bisZumWechsel“ muss dann \"0,00\" sein.");
  const stilleReservenCent = v.reserven && Math.max(0, v.reserven.wertAllerAnteile - v.reserven.eigenkapital);
  const rechne = (steuer: "koerperschaftsteuer" | "gewerbesteuer") => verlustrechnung(v.vortrag[steuer], v.bisZumWechsel[steuer], stilleReservenCent);
  return {
    am: s.am, endeJahr: v.endeJahr, urteil: s.urteil === "offen" ? "offen" : "schaedlich", stilleReservenCent,
    koerperschaftsteuer: rechne("koerperschaftsteuer"), gewerbesteuer: rechne("gewerbesteuer"),
    fortfuehrung: v.fortfuehrung && pruefeFortfuehrung(v.fortfuehrung, gruendung, jahr, wissen.wert("beobachtungJahre")),
  };
}

/** Grenzen, unter die ein Gesellschafter mit dem Schritt fällt */
function gefallen(s: Wechselpruefung, wissen: Wissen, jahr: number): string[] {
  const dividende = ladeWissen("koerperschaftsteuer", jahr).wert("streubesitzGrenze");
  const schachtel = ladeWissen("gewerbesteuer", jahr).wert("schachtelGrenze");
  const privat = wissen.wert("privatGrenze");
  return s.anteile.flatMap((a) => {
    const unterschritten = (g: number): boolean => a.anteilVorher >= g * 100 && a.anteil < g * 100;
    const ist = `fällt am ${tagAlsText(s.am)} auf ${prozentText(a.anteil)}`;
    if (a.nennbetragCent === 0) return [];
    return [
      ...(unterschritten(schachtel) ? [`${a.name} ${ist}. Ist das eine GmbH oder UG: Unter ${schachtel} % zu Jahresbeginn kostet eine Dividende Gewerbesteuer (§ 8 Nr. 5, § 9 Nr. 2a GewStG).`] : []),
      ...(unterschritten(dividende) ? [`${a.name} ${ist}. Ist das eine GmbH oder UG: Unter ${dividende} % zu Jahresbeginn ist eine Dividende voll zu versteuern (§ 8b Abs. 4 KStG).`] : []),
      ...(unterschritten(privat) ? [`${a.name} ${ist}. Bei einer Privatperson gilt für einen Verkauf noch fünf Jahre lang § 17 EStG, danach die Steuer auf Kapitalerträge.`] : []),
    ];
  });
}

/** 3333 → „33,33 %“ */
export const prozentText = (hundertstelProzent: number): string => `${Math.trunc(hundertstelProzent / 100)},${String(hundertstelProzent % 100).padStart(2, "0")} %`;

export function berechneBeteiligungswechsel(inhalt: string, heute: Tag): Beteiligungswechsel {
  const b = leseBeteiligungen(inhalt);
  const jahre = unterstuetzteJahre("beteiligungswechsel");
  const letzter = b.schritte.at(-1);
  if (!letzter) throw new SteuernFehler("Interner Fehler: kein Schritt.");
  const jahr = jahrVon(letzter.am);
  const wissen = ladeWissen("beteiligungswechsel", jahr); // Der letzte Schritt muss in einem belegten Jahr liegen.
  const grenze = wissen.wert("grenze");
  const schritte = pruefe(b, heute, grenze, wissen.wert("zeitraum"));
  const ohneVorgeschichte = schritte.findLast((s) => s.urteil === "vorgeschichte" && (s.am === letzter.am || jahrVon(s.am) === (b.verluste?.endeJahr ?? jahr - 1) + 1));
  if (ohneVorgeschichte) throw new SteuernFehler(`Für den Schritt am ${tagAlsText(ohneVorgeschichte.am)} fehlt die Vorgeschichte. Trag bei „anfang“ die Gesellschafter vom ${tagAlsText(ohneVorgeschichte.fensterAb)} oder früher ein, oder die vom Tag der Gründung, und alle Wechsel seitdem bei „schritte“.`);
  const verlust = b.verluste ? pruefeVerlust(b.verluste, schritte, b.gruendung) : null;
  const schaedliche = schritte.filter((s) => s.urteil === "schaedlich");
  const frueher = b.verluste ? schaedliche.filter((s) => jahrVon(s.am) <= (b.verluste?.endeJahr ?? 0)) : [];
  const gerechnet = verlust ? schritte.findIndex((s) => s.am === verlust.am && s.urteil === verlust.urteil) : -1;
  const vorherOffen = b.verluste ? schritte.filter((s, nr) => s.urteil === "offen" && (nr < gerechnet || jahrVon(s.am) <= (b.verluste?.endeJahr ?? 0))) : [];
  const spaeter = verlust ? schritte.filter((s, nr) => (s.urteil === "schaedlich" || s.urteil === "offen") && nr > gerechnet) : b.verluste ? schritte.filter((s) => (s.urteil === "schaedlich" || s.urteil === "offen") && jahrVon(s.am) > (b.verluste?.endeJahr ?? 0) + 1) : [];
  const kapital = summe(b.anfang.gesellschafter.map((g) => g.nennbetrag));
  const erhoehung = b.schritte.some((s) => s.art === "kapitalerhoehung");
  return {
    art: "beteiligungswechsel", gesellschaft: b.gesellschaft, heute,
    anfang: { am: b.anfang.am, stammkapitalCent: kapital, anteile: b.anfang.gesellschafter.map((g) => ({ name: g.name, nennbetragCent: g.nennbetrag, anteil: hundertstel(bruch(g.nennbetrag, kapital)) })) },
    schritte, verlust,
    hinweise: [
      `Es zählt, was ein Erwerber oder ein Kreis von Erwerbern in fünf Jahren zusammen bekommt. Genau ${grenze} % sind noch unschädlich (§ 8c Abs. 1 Satz 1 KStG).`,
      ...(erhoehung ? ["Eine Kapitalerhöhung wirkt erst mit der Eintragung im Handelsregister. Ist sie geplant, kann sich der Tag noch verschieben (BMF-Schreiben vom 28.11.2017, Rn. 14)."] : []),
      ...(b.kreise.length > 0 || b.weitereAbsprachen !== "nein" || schritte.some((s) => s.erwerber.length > 1) ? [] : ["Du hast angegeben, dass keine Erwerber zusammengehören. Stimmen sie sich ab, z. B. um die GmbH gemeinsam zu führen, zählen ihre Anteile zusammen. Eine Absprache nur über den Preis reicht dafür nicht (Rn. 28)."]),
      ...frueher.map((s) => `Schon der Wechsel am ${tagAlsText(s.am)} war schädlich. Prüf im Bescheid, ob der Verlustvortrag danach gekürzt wurde. Hier steht er so, wie du ihn angegeben hast.`),
      ...vorherOffen.map((s) => `Schon der Wechsel am ${tagAlsText(s.am)} kann schädlich sein, wenn die Erwerber zusammengehören. Dann fallen Verluste schon an diesem Tag weg, und die Rechnung hier stimmt nicht.`),
      ...spaeter.map((s) => `Auch der Wechsel am ${tagAlsText(s.am)} kann Verluste kosten. Er ist hier nicht gerechnet. Nimm dafür eine neue Datei mit den Verlusten von Ende ${jahrVon(s.am) - 1}.`),
      ...(b.verluste ? [] : schaedliche.length > 0 ? ["Mit einem Eintrag bei „verluste“ rechnet das Programm aus, was wegfällt."] : []),
      ...(verlust ? [
        "Gewinn und Verlust bis zum Wechsel brauchen einen Zwischenabschluss oder eine begründete Schätzung, z. B. nach Tagen (BMF-Schreiben vom 28.11.2017, Rn. 35).",
        ...(verlust.stilleReservenCent === null ? ["Der Wert der GmbH ist nicht angegeben. Ist sie mehr wert als ihr Eigenkapital in der Steuerbilanz, bleibt in dieser Höhe Verlust erhalten (§ 8c Abs. 1 Satz 5 und 6 KStG). Der Betrag oben kann dann kleiner sein."]
          : ["Als Wert der GmbH zählt in der Regel der Preis, hochgerechnet auf alle Anteile. Wert und Eigenkapital müssen vom selben Stand sein: beide vor oder beide nach der Einzahlung (§ 8c Abs. 1 Satz 6 KStG, BMF-Schreiben Rn. 50 und 57)."]),
        "Stille Reserven und der Antrag nach § 8d KStG gehen nicht zusammen. Man muss sich entscheiden (BMF-Schreiben vom 18.03.2021).",
      ] : []),
      ...schritte.filter((s) => jahre.includes(jahrVon(s.am))).flatMap((s) => gefallen(s, wissen, jahrVon(s.am))),
      ...(erhoehung ? ["Hält eine Holding eingebrachte Anteile, prüf die Kapitalerhöhung auch mit dem Befehl „anteilstausch“. Dort geht es um die Sperrfrist."] : []),
    ],
    quellen: Object.values(wissen.datei.quellen).map((q) => ({ titel: q.titel, url: q.url })),
    nichtUnterstuetzt: WECHSEL_NICHT_UNTERSTUETZT,
  };
}
