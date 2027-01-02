import { type Tag, jahrVon, monatVon, spaeterer, tag, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { DENKMAL_NICHT_UNTERSTUETZT, MIETDENKMAL_HINWEISE, type Mietdenkmaljahr, erhoehteAbschreibung, mietdenkmalRechenweg } from "../denkmal/rechnen.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { regelFuer, steuerfolge, type Steuerfolge } from "../ausland/staaten.ts";
import { FERIENWOHNUNG_NICHT_UNTERSTUETZT, type FerienwohnungErgebnis, fewoEintragungen, fewoHinweise, pruefeGewinnabsicht, schreibeMoebelAb, zeitanteilErgebnis, zeitanteilText } from "./ferienwohnung.ts";
import type { Kaufnah, Vermietung, Zuordnung } from "./format.ts";
import { endeKaufnah } from "./lesen.ts";
import { type Anteile, ZIMMER_NICHT_UNTERSTUETZT, type ZimmerErgebnis, kostenAnteile, pruefeZimmerverlust, zimmerErgebnis, zimmerHinweise, zimmerText } from "./zimmer.ts";

export const VERMIETUNG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Umbauten und Arbeiten, die die Wohnung vergrößern oder deutlich besser machen als vorher. Sie gehören unter „nachtraeglicheKosten“, das Programm erkennt sie nicht selbst. Ausnahme in den ersten drei Jahren nach dem Kauf: Bis zur 15-%-Grenze sind Verbesserungen meist normale Reparaturen",
  "Zinsen für die Wohnung des einen Ehepartners aus einem Darlehen, das nur der andere aufgenommen hat. Danach fragt das Programm nur in der Datei für mehrere Objekte mit zwei Personen, sonst steht nur ein Hinweis im Ergebnis",
  "Darlehen, von denen ein Teil gezielt für eines der bezahlten Objekte getilgt wurde, und Umschuldungen mit zusätzlichem Geld",
  "Miete von 50 bis unter 66 % der ortsüblichen Miete, Miete, die im Lauf des Jahres über eine dieser Grenzen rutscht, und Miete unter 50 % bei einer von mehreren Wohnungen in einer Datei",
  "Mietvertrag mit Angehörigen, der nicht so vereinbart und gelebt wird wie unter Fremden",
  "Erstattete Kosten, Schadenersatz und Mietvorauszahlungen für mehrere Jahre",
  "Grundstück ohne Gebäude, Werbeflächen und Solaranlagen",
  "Büro, Arbeitszimmer und Reisen mit Übernachtung für die Verwaltung. Ist die Wohnung deine erste Tätigkeitsstätte, weil du fast täglich dort bist, gelten auch für Fahrten andere Regeln",
  "Gewinn aus dem Verkauf der Wohnung innerhalb von zehn Jahren",
  DENKMAL_NICHT_UNTERSTUETZT.vermietung,
  ...FERIENWOHNUNG_NICHT_UNTERSTUETZT,
  ...ZIMMER_NICHT_UNTERSTUETZT,
];

export interface VermietungPosition {
  schluessel: string;
  text: string;
  betragCent: Cent;
  /** Ganze Euro, zu deinen Gunsten gerundet. null, wenn Zeile oder Rundung nicht amtlich geprüft sind */
  eintragenEuro: number | null;
  /** null: offen */
  zeile: number | null;
  /** null, wenn offen oder wenn die Zeile keine Kennzahl hat */
  kennzahl: string | null;
}

export interface AnlageV {
  art: "anlage-v";
  jahr: number;
  objekt: string;
  /** null: Deutschland */
  ausland: { staat: string; folge: Steuerfolge } | null;
  einnahmenCent: Cent;
  /** Vor einer Kürzung wegen verbilligter Vermietung */
  werbungskostenCent: Cent;
  kuerzungCent: Cent;
  /** Einkünfte aus dieser Wohnung, negativ bei Verlust. Diese Zahl geht in die Einkommensteuer. */
  ueberschussCent: Cent;
  positionen: VermietungPosition[];
  abschreibung: { methode: "linear" | "degressiv"; satzProzent: number; monate: number; bemessungCent: Cent; gebaeudeCent: Cent; abziehbarCent: Cent; restwertEndeCent: Cent };
  /** Erhöhte Abschreibung je Maßnahme, nur für den vermieteten Teil (§§ 7h, 7i EStG) */
  denkmal: Mietdenkmaljahr[];
  /** null: keine Ferienwohnung */
  ferienwohnung: FerienwohnungErgebnis | null;
  /** null: kein einzelnes Zimmer in der eigenen Wohnung */
  zimmer: ZimmerErgebnis | null;
  /** Verteilte Reparaturen, auch aus Vorjahren: was danach noch bleibt (§ 82b EStDV) */
  verteilung: { ausJahr: number; betragCent: Cent; jahre: number; diesesJahrCent: Cent; restCent: Cent; letztesJahr: number }[];
  /** null nach eigenem Bau oder wenn die drei Jahre vor diesem Jahr endeten */
  kaufnah: { bis: Tag; grenzeCent: Cent; bisherCent: Cent } | null;
  mieten: { name: string; prozent: string }[];
  rechenweg: string[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

const TEILER = 1000; // ein Zehntel Prozent, damit 2,5 % eine ganze Zahl ist
const zehntel = (satz: number): number => Math.round(satz * 10);
const alsSatz = (satz: number): string => String(satz).replace(".", ",");
/** Zwei Nachkommastellen, abgeschnitten, damit 65,999 nicht wie 66 aussieht */
const alsProzent = (zaehler: number, nenner: number): string => {
  const hundertstel = Number((BigInt(zaehler) * 10_000n) / BigInt(nenner));
  return `${Math.trunc(hundertstel / 100)},${String(hundertstel % 100).padStart(2, "0")}`;
};

export function linearerSatz(wissen: Wissen, fertig: number): number {
  return wissen.wert(fertig >= 2023 ? "afaAb2023" : fertig >= 1925 ? "afa1925Bis2022" : "afaVor1925");
}

/** Abschreibung für `monate` Monate eines Jahres, nie mehr als der Restwert. Degressiv ist `bemessung` der Restwert. */
export const jahresabschreibung = (bemessung: Cent, rest: Cent, satz: number, monate: number): Cent => Math.min(anteil(bemessung, zehntel(satz) * monate, TEILER * 12), rest);

function schreibeAb(v: Vermietung, wissen: Wissen, aufVermietet: (cent: Cent, z: Zuordnung) => Cent, rechenweg: string[], hinweise: string[]): AnlageV["abschreibung"] {
  const g = v.gebaeude;
  const kaufjahr = jahrVon(g.uebergang);
  const monate = kaufjahr === v.jahr ? 13 - monatVon(g.uebergang) : 12;
  const kosten = g.gebaeudekosten + summe(g.nachtraeglich.map((n) => n.betrag));
  const rest = kosten - g.bisherAbgeschrieben;
  if (rest < 0) throw new SteuernFehler("„bisherAbgeschrieben“ ist höher als die Kosten des Gebäudes.");
  const degressiv = g.abschreibung === "degressiv";
  const satz = degressiv ? wissen.wert("afaDegressiv") : linearerSatz(wissen, g.fertigstellungsjahr);
  const bemessung = degressiv ? rest : kosten;
  const ganz = jahresabschreibung(bemessung, rest, satz, monate);
  // Ein Zimmer zählt nur für die Zeit der Vermietung (R 7.4 Abs. 2 und 8 EStR). Der Rest des Jahres ist verbraucht, aber nicht abziehbar.
  const z = v.zimmer;
  const [dauer, moeglich] = z ? [tageZwischen(z.von, z.bis) + 1, tageZwischen(spaeterer(g.uebergang, tag(v.jahr, 1, 1)), tag(v.jahr, 12, 31)) + 1] : [1, 1];
  const gebaeude = anteil(ganz, dauer, moeglich);
  const abziehbar = aufVermietet(gebaeude, "gemeinsam");
  const teil = monate < 12 ? `, ${monate} von 12 Monaten` : "";
  rechenweg.push(`Abschreibung: ${alsSatz(satz)} % von ${alsText(bemessung)}${degressiv ? " Restwert" : ""}${teil} = ${alsText(ganz)}${ganz === rest ? ", mehr ist nicht übrig" : ""}${dauer < moeglich ? `, für ${dauer} von ${moeglich} Tagen ${alsText(gebaeude)}` : ""}${abziehbar === gebaeude ? "" : `, davon für den vermieteten Teil ${alsText(abziehbar)}`}. Der Boden zählt nicht.`);

  // Ohne spätere Kosten lässt sich prüfen, ob die Abschreibung der Vorjahre stimmen kann. Ein Euro je Jahr geht als Rundung durch.
  if (kaufjahr < v.jahr && g.nachtraeglich.every((n) => n.jahr === v.jahr)) {
    let erwartet = 0;
    for (let jahr = kaufjahr; jahr < v.jahr; jahr++) {
      const m = jahr === kaufjahr ? 13 - monatVon(g.uebergang) : 12;
      const offen = g.gebaeudekosten - erwartet;
      erwartet += jahresabschreibung(degressiv ? offen : g.gebaeudekosten, offen, satz, m);
    }
    if (Math.abs(erwartet - g.bisherAbgeschrieben) > 100 * (v.jahr - kaufjahr)) hinweise.push(`„bisherAbgeschrieben“ ist ${alsText(g.bisherAbgeschrieben)}. Nach den Angaben zum Gebäude wären es ${alsText(erwartet)}. Bitte mit den letzten Steuerbescheiden vergleichen.`);
  }
  return { methode: g.abschreibung, satzProzent: satz, monate, bemessungCent: bemessung, gebaeudeCent: gebaeude, abziehbarCent: abziehbar, restwertEndeCent: rest - ganz };
}

/** Kosten Arbeiten in den drei Jahren nach dem Kauf mehr als 15 % des Gebäudes, sind sie kein Erhaltungsaufwand (§ 6 Abs. 1 Nr. 1a EStG). */
function pruefeKaufnah(v: Vermietung, wissen: Wissen, aufVermietet: (cent: Cent, z: Zuordnung) => Cent, hinweise: string[]): AnlageV["kaufnah"] {
  const g = v.gebaeude;
  if (g.erwerb !== "kauf") return null;
  const bis = endeKaufnah(g.uebergang, wissen);
  const satz = wissen.wert("kaufnahGrenze");
  const imZeitraum = (k: Kaufnah): boolean => k.leistung <= bis;
  const verschoben = g.nachtraeglich.flatMap((n) => (n.kaufnah && n.arbeiten ? [n.arbeiten] : []));
  const spaet = verschoben.find((k) => !imZeitraum(k));
  if (spaet) throw new SteuernFehler(`nachtraeglicheKosten „${spaet.text}“: Die Arbeiten liegen nach dem ${tagAlsText(bis)}, also nicht mehr in den drei Jahren nach dem Kauf. „kaufnah“ passt nicht.`);
  const sofort = [...v.erhaltung.filter((e) => e.art === "instandsetzung"), ...v.weitereArbeiten].filter(imZeitraum);
  // Auch eine wesentliche Verbesserung zählt zur Grenze, obwohl sie schon für sich über die Abschreibung läuft (BMF vom 26.01.2026, Rn. 55).
  const verbessert = g.nachtraeglich.flatMap((n) => (!n.kaufnah && n.arbeiten && imZeitraum(n.arbeiten) ? [n.arbeiten] : []));
  // Auch begünstigte Arbeiten am Denkmal zählen (Rn. 66). Sie gehören nur zum vermieteten Teil.
  const denkmal = v.denkmal.flatMap((m): Kaufnah[] => (m.kaufnahNetto === null ? [] : [{ text: m.text, leistung: m.beginn, netto: m.kaufnahNetto, zuordnung: "vermietet" }]));
  // Ihr „netto“ gilt schon nur für den vermieteten Teil.
  const frueher = v.erhaltungFrueher.filter((e) => e.netto > 0);
  const netto = (liste: readonly Kaufnah[]): Cent => summe(liste.map((k) => aufVermietet(k.netto, k.zuordnung)));
  // Beim Bauträger gehört auch der begünstigte Teil des Kaufpreises zu den Anschaffungskosten.
  const gebaeude = aufVermietet(g.gebaeudekosten, "gemeinsam") + summe(v.denkmal.filter((m) => m.kostenart === "kauf").map((m) => m.kosten - summe(m.zuschuesse.map((z) => z.betrag))));
  const grenze = anteil(gebaeude, satz, 100);
  const bisher = netto([...sofort, ...verschoben, ...verbessert, ...denkmal]) + summe(frueher.map((e) => e.netto));
  const darueber = bisher * 100 > gebaeude * satz;
  if (darueber && sofort.length + frueher.length > 0) {
    throw new SteuernFehler([
      `Die Arbeiten in den drei Jahren nach dem Kauf (bis ${tagAlsText(bis)}) kosten netto ${alsText(bisher)}. Das sind mehr als ${satz} % des Gebäudes (${alsText(grenze)}). Sie sind nicht sofort abziehbar, sondern nur über die Abschreibung (§ 6 Abs. 1 Nr. 1a EStG).`,
      `Betroffen: ${[...sofort.map((k) => `„${k.text}“`), ...frueher.map((e) => `verteilte Reparaturen aus ${e.jahr}`)].join(", ")}. Trag sie unter „nachtraeglicheKosten“ mit „kaufnah“: true ein, jede im Jahr der Arbeiten.`,
      "Wurden davon schon Kosten in früheren Jahren abgezogen, müssen diese Steuerbescheide geändert werden. Sprich mit dem Finanzamt oder einer Steuerberatung.",
    ]);
  }
  if (!darueber && verschoben.length > 0) {
    throw new SteuernFehler(`Die Arbeiten in den drei Jahren nach dem Kauf kosten netto ${alsText(bisher)} und damit nicht mehr als ${satz} % des Gebäudes (${alsText(grenze)}). Dann ist „kaufnah“ falsch, und Reparaturen gehören unter „erhaltung“. Fehlen noch Arbeiten, trag sie unter „weitereArbeiten“ ein.`);
  }
  if (!darueber && verbessert.length > 0) hinweise.push(`${verbessert.map((k) => `„${k.text}“`).join(", ")}: Das läuft hier über die Abschreibung. Liegen alle Arbeiten in den drei Jahren nach dem Kauf nicht über ${satz} % des Gebäudes, prüft das Finanzamt aber in der Regel nicht, ob die Wohnung besser wurde. Dann gehören sie meist unter „erhaltung“. Ausnahmen sind eine Sanierung in Raten und ein Haus mit mehreren Wohnungen, von denen nur einzelne besser werden (BMF-Schreiben vom 26.01.2026, Rn. 77).`);
  if (!darueber && denkmal.length > 0) hinweise.push(`${denkmal.map((k) => `„${k.text}“`).join(", ")}: Alle Arbeiten in den drei Jahren nach dem Kauf liegen nicht über ${satz} % des Gebäudes. Das Finanzamt kann sie dann als Reparaturen behandeln. Dafür gibt es keine erhöhte Abschreibung, aber du kannst sie sofort abziehen oder auf 2 bis 5 Jahre verteilen (§§ 11a und 11b EStG, BMF-Schreiben vom 26.01.2026, Rn. 77). Kläre das vor der Abgabe.`);
  if (jahrVon(bis) < v.jahr) return null;
  if (!darueber) hinweise.push(`Bis ${tagAlsText(bis)} zählen alle Arbeiten an der Wohnung für die ${satz}-%-Grenze: netto ${alsText(bisher)} von ${alsText(grenze)}. Mitgezählt ist nur, was in der Datei steht, auch aus früheren Jahren. Wird sie überschritten, ändern sich auch frühere Jahre, und Reparaturen sind nur noch über die Abschreibung abziehbar.`);
  return { bis, grenzeCent: grenze, bisherCent: bisher };
}

/** Anteil der Kosten, der bei verbilligter Vermietung zählt. null: alles zählt. */
function pruefeMieten(v: Vermietung, wissen: Wissen): { zaehler: number; nenner: number } | null {
  const [unter, voll] = [wissen.wert("mieteAufteilungUnter"), wissen.wert("mieteVollAb")];
  const mindestens = (w: Vermietung["wohnungen"][number], satz: number): boolean => w.vereinbart * 100 >= w.ortsueblich * satz;
  const billig = v.wohnungen.filter((w) => !mindestens(w, voll));
  const [erste] = billig;
  if (!erste) return null;
  const mitte = billig.filter((w) => mindestens(w, unter));
  if (mitte.length > 0) {
    throw new SteuernFehler(mitte.map((w) => `wohnungen „${w.name}“: Die Miete beträgt ${alsProzent(w.vereinbart, w.ortsueblich)} % der ortsüblichen Miete. Zwischen ${unter} und ${voll} % hängt der Abzug von einer Prognose über viele Jahre ab. Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`));
  }
  if (v.wohnungen.length > 1) throw new SteuernFehler(`wohnungen „${erste.name}“: Die Miete liegt unter ${unter} % der ortsüblichen Miete. Bei mehreren Wohnungen in einer Datei wird das nicht unterstützt, weil die Kosten je Wohnung zu kürzen sind.`);
  return { zaehler: erste.vereinbart, nenner: erste.ortsueblich };
}

function auslandHinweise({ staat, folge }: NonNullable<AnlageV["ausland"]>, verlustAusserhalbEu: boolean): string[] {
  const verlust = "Das Objekt macht Verlust und liegt außerhalb der EU und des EWR. Solche Verluste zählen nur gegen Mieten aus demselben Staat (§ 2a EStG). Bleibt dort insgesamt ein Verlust, bricht die Einkommensteuer mit „est“ ab. Frag dann eine Steuerberatung.";
  return [
    ...(verlustAusserhalbEu ? [verlust] : []),
    verlustAusserhalbEu && folge === "progression" ? `Das Objekt liegt in „${staat}“. Die Miete ist in Deutschland steuerfrei und gehört nur in die Anlage AUS, nicht in die Anlage V.` : {
      steuerpflichtig: `Das Objekt liegt in „${staat}“. Die Miete ist in Deutschland steuerpflichtig und gehört in die Anlage V und in die Anlage AUS. Steuer, die du dort auf die Miete gezahlt hast, gehört in die Auslandsdatei, nicht zu den Ausgaben hier.`,
      progression: `Das Objekt liegt in „${staat}“. Die Miete ist in Deutschland steuerfrei, erhöht aber deinen Steuersatz (§ 32b EStG). Sie gehört nur in die Anlage AUS.`,
      ohneWirkung: `Das Objekt liegt in „${staat}“. Die Miete ist in Deutschland steuerfrei und ändert auch den Steuersatz nicht (§ 32b Abs. 1 Satz 2 Nr. 3 EStG). Auch ein Verlust zählt nicht.`,
    }[folge],
    "Alle Beträge müssen in Euro in der Datei stehen. Das Programm rechnet keine Währungen um.",
    "Die Einkünfte richten sich nach deutschem Recht, auch die Abschreibung. Die Werte aus der ausländischen Steuererklärung passen deshalb meist nicht.",
  ];
}

/** Überschuss aus der Vermietung einer Wohnung oder eines Hauses, Zeile für Zeile wie in der Anlage V. `kreditnehmerGefragt`: Die Datei hat schon ausgeschlossen, dass ein Kredit auf jemand anderen läuft. */
export function berechneAnlageV(v: Vermietung, kreditnehmerGefragt = false): AnlageV {
  const wissen = ladeWissen("vermietung", v.jahr);
  const { gesamt, vermietet } = v.flaeche;
  // Nur bei einer Ferienwohnung mit eigener Nutzung ist die Zeit kleiner als das Ganze.
  const f = v.ferienwohnung;
  const zeit = f?.zeitanteil ?? { zaehler: 1, nenner: 1 };
  const teil = (a: Anteile) => (cent: Cent, z: Zuordnung): Cent => anteil(cent, a[z].zaehler, a[z].nenner);
  const anteile = kostenAnteile(v, zeit);
  const aufVermietet = teil(anteile);
  const nachFlaeche = teil(kostenAnteile(v, { zaehler: 1, nenner: 1 }));
  const gemietet = v.zimmer?.wohnung === "gemietet";
  const rechenweg: string[] = [];
  const hinweise = [...v.hinweise];
  if (v.zimmer) rechenweg.push(...zimmerText(v, v.zimmer, anteile));
  else if (vermietet < gesamt) rechenweg.push(`Vermietet sind ${alsProzent(vermietet, gesamt)} % der Wohnfläche. Kosten für das ganze Haus zählen nur zu diesem Teil.`);

  if (f) rechenweg.push(zeitanteilText(f, v.zimmer !== null));

  const verhaeltnis = pruefeMieten(v, wissen);
  // Die 15-%-Grenze vergleicht ganze Kosten. Der Teil für die eigene Nutzung kürzt beide Seiten gleich.
  const kaufnah = pruefeKaufnah(v, wissen, nachFlaeche, hinweise);
  const abschreibung = gemietet ? { methode: "linear" as const, satzProzent: 0, monate: 0, bemessungCent: 0, gebaeudeCent: 0, abziehbarCent: 0, restwertEndeCent: 0 } : schreibeAb(v, wissen, aufVermietet, rechenweg, hinweise);

  const gegenstaende = f?.moebel ?? v.zimmer?.moebel ?? [];
  const moebel = schreibeMoebelAb({ moebel: gegenstaende }, v.jahr, aufVermietet, rechenweg, hinweise);
  const moebelSumme = (sofort: boolean): Cent => summe(moebel.filter((_, i) => (gegenstaende[i]?.nutzungsdauerJahre === null) === sofort).map((m) => m.abziehbarCent));
  const kleinunternehmer = f?.umsatzsteuer === "kleinunternehmer";

  const denkmal = v.denkmal.map((m) => {
    const d = erhoehteAbschreibung(m, v.jahr, hinweise);
    rechenweg.push(mietdenkmalRechenweg(m, d));
    return d;
  });
  if (denkmal.length > 0) hinweise.push(...MIETDENKMAL_HINWEISE);

  const regel = v.staat === null ? null : regelFuer(v.staat, v.jahr);
  const ausland = v.staat === null || regel === null ? null : { staat: v.staat, folge: steuerfolge(regel) };
  const frei = ausland !== null && ausland.folge !== "steuerpflichtig";

  const belegt = (schluessel: string) => {
    // Steuerfreie Miete und Untervermietung gehören nicht in die Anlage V.
    if (frei || gemietet) return null;
    const z = wissen.datei.zeilen[schluessel];
    return z?.status === "belegt" ? z : null;
  };
  const position = (schluessel: string, text: string, betragCent: Cent, euro: number): VermietungPosition => {
    const z = belegt(schluessel);
    return { schluessel, text, betragCent, eintragenEuro: z ? euro : null, zeile: z?.zeile ?? null, kennzahl: z?.kennzahl || null };
  };
  const abgerundet = (cent: Cent): number => Math.floor(cent / 100) || 0;
  const aufgerundet = (cent: Cent): number => Math.ceil(cent / 100) || 0;

  const angehoerige = v.wohnungen.some((w) => w.angehoerige);
  const ein = (art: string): Cent => summe(v.einnahmen.filter((e) => e.art === art).map((e) => e.betrag));
  const einnahmen = [
    angehoerige ? ["mieteAngehoerige", "Miete von Angehörigen, ohne Nebenkosten", ein("miete")] as const : ["miete", "Miete ohne Nebenkosten", ein("miete")] as const,
    [angehoerige ? "nebenkostenAngehoerige" : "nebenkosten", "Laufende Nebenkosten vom Mieter", ein("nebenkosten")] as const,
    [angehoerige ? "abrechnungAngehoerige" : "abrechnung", "Nachzahlung oder Erstattung aus der Nebenkostenabrechnung", ein("nebenkosten-abrechnung")] as const,
    ["nachzahlung", "Mieten für frühere Jahre, verrechnete Kaution", ein("miete-frueherer-jahre")] as const,
    ["garage", "Garage oder Stellplatz", ein("garage")] as const,
    ["umsatzsteuer", "Umsatzsteuer, die Gäste bezahlt haben", f?.enthalten.vereinnahmt ?? 0] as const,
    ["umsatzsteuerErstattet", "Umsatzsteuer, die das Finanzamt erstattet hat", ein("umsatzsteuer-erstattet")] as const,
  ].filter(([, , cent]) => cent !== 0).map(([s, t, cent]) => position(s, t, cent, abgerundet(cent)));

  const kosten = (art: string): Cent => summe(v.ausgaben.filter((a) => a.art === art).map((a) => aufVermietet(a.betrag, a.zuordnung)));
  const kilometer = summe(v.fahrten.map((f) => f.kilometer));
  const fahrtkosten = summe(v.fahrten.map((f) => aufVermietet(f.kilometer * wissen.wert("kilometerCent"), f.zuordnung)));
  if (kilometer > 0) rechenweg.push(`Fahrten: ${kilometer} km × ${alsText(wissen.wert("kilometerCent"))} = ${alsText(kilometer * wissen.wert("kilometerCent"))}${fahrtkosten === kilometer * wissen.wert("kilometerCent") ? "" : `, davon abziehbar ${alsText(fahrtkosten)}`}.`);

  const sofort = (z: Zuordnung): Cent => summe(v.erhaltung.filter((e) => e.verteilenAufJahre === 1 && e.zuordnung === z).map((e) => aufVermietet(e.betrag, z)));
  const neuVerteilt = v.erhaltung.filter((e) => e.verteilenAufJahre > 1);
  const gesamtVerteilt = summe(neuVerteilt.map((e) => aufVermietet(e.betrag, e.zuordnung)));
  const jahre = neuVerteilt[0]?.verteilenAufJahre ?? 1;
  const verteilt = anteil(gesamtVerteilt, 1, jahre);
  if (gesamtVerteilt > 0) {
    rechenweg.push(`Reparaturen verteilt: ${alsText(gesamtVerteilt)} auf ${jahre} Jahre, ${v.jahr} zählen ${alsText(verteilt)}. Den Rest trägst du bis ${v.jahr + jahre - 1} jedes Jahr unter „erhaltungFrueher“ ein.`);
    hinweise.push("Verteilen darfst du nur größere Reparaturen, und nur, wenn das Gebäude zu mehr als der Hälfte Wohnzwecken dient. Ab welchem Betrag eine Reparatur größer ist, steht nicht im Gesetz (§ 82b EStDV).");
    const z = belegt("erhaltungGesamt");
    if (z) hinweise.push(`In Zeile ${z.zeile} der Anlage V gehört der ganze Betrag der verteilten Reparaturen: ${aufgerundet(gesamtVerteilt)} €.`);
  }
  const verteilung: AnlageV["verteilung"] = gesamtVerteilt > 0 ? [{ ausJahr: v.jahr, betragCent: gesamtVerteilt, jahre, diesesJahrCent: verteilt, restCent: gesamtVerteilt - verteilt, letztesJahr: v.jahr + jahre - 1 }] : [];
  // Das letzte Jahr nimmt den Rest, damit genau der ganze Betrag abgezogen wird.
  const frueher = v.erhaltungFrueher.map((e) => {
    const rate = anteil(e.betrag, 1, e.jahre);
    const cent = e.jahr + e.jahre - 1 === v.jahr ? e.betrag - rate * (e.jahre - 1) : rate;
    verteilung.push({ ausJahr: e.jahr, betragCent: e.betrag, jahre: e.jahre, diesesJahrCent: cent, restCent: Math.max(0, e.betrag - rate * (v.jahr - e.jahr) - cent), letztesJahr: e.jahr + e.jahre - 1 });
    return [`erhaltungVor${v.jahr - e.jahr}`, `Verteilte Reparaturen aus ${e.jahr}`, cent] as const;
  }).sort(([a], [b]) => (a < b ? 1 : -1));

  const sonstigeMit = [
    ...(fahrtkosten > 0 ? ["Fahrten"] : []),
    ...(moebelSumme(true) > 0 ? ["sofort abgezogenen Möbeln"] : []),
    ...(f?.moebel.some((m) => m.vorsteuer > 0) ? ["Vorsteuer aus Möbeln"] : []),
    ...(kleinunternehmer && kosten("umsatzsteuer-gezahlt") > 0 ? ["Umsatzsteuer nach § 13b UStG"] : []),
  ];
  const sonstigeText = sonstigeMit.length > 0 ? `Sonstige Kosten mit ${sonstigeMit.join(", ")}` : "Sonstige Kosten";
  const werbungskosten = [
    ["abschreibung", `Abschreibung des Gebäudes, ${abschreibung.methode}`, abschreibung.abziehbarCent] as const,
    ["erhoeht", "Erhöhte Abschreibung, Denkmal oder Sanierungsgebiet", summe(denkmal.map((d) => d.betragCent))] as const,
    ["moebel", "Abschreibung der Möbel und Geräte", moebelSumme(false)] as const,
    ["schuldzinsen", "Schuldzinsen, ohne Tilgung", kosten("schuldzinsen")] as const,
    ["geldbeschaffung", "Kosten der Finanzierung", kosten("finanzierung")] as const,
    ["erhaltungDirekt", "Reparaturen, sofort abgezogen", sofort("vermietet")] as const,
    ["erhaltungAnteilig", f || v.zimmer ? "Reparaturen, anteilig nach Fläche und Nutzung" : "Reparaturen am ganzen Haus, nach Fläche", sofort("gemeinsam") + sofort("wohnung") + sofort("gemeinschaft")] as const,
    ["erhaltungVerteilt", `Verteilte Reparaturen aus ${v.jahr}`, verteilt] as const,
    ...frueher,
    ["wohnungsmiete", "Miete und Nebenkosten, die du für die Wohnung zahlst", kosten("wohnungsmiete")] as const,
    ["umgelegt", "Umgelegte Kosten", kosten("umgelegt")] as const,
    ["nichtUmgelegt", "Nicht umgelegte Kosten", kosten("nicht-umgelegt")] as const,
    ["umsatzsteuerGezahlt", "Umsatzsteuer, an das Finanzamt gezahlt", kleinunternehmer ? 0 : kosten("umsatzsteuer-gezahlt")] as const,
    ["sonstige", sonstigeText, kosten("sonstige") + fahrtkosten + moebelSumme(true) + summe(f?.moebel.map((m) => m.vorsteuer) ?? []) + (kleinunternehmer ? kosten("umsatzsteuer-gezahlt") : 0)] as const,
  ].filter(([, , cent]) => cent !== 0).map(([s, t, cent]) => position(s, t, cent, aufgerundet(cent)));

  const euro = (liste: readonly VermietungPosition[]): number => liste.reduce((s, p) => s + (p.eintragenEuro ?? 0), 0);
  const einnahmenCent = summe(einnahmen.map((p) => p.betragCent));
  const werbungskostenCent = summe(werbungskosten.map((p) => p.betragCent));
  const kuerzungCent = verhaeltnis ? werbungskostenCent - anteil(werbungskostenCent, verhaeltnis.zaehler, verhaeltnis.nenner) : 0;
  const positionen = [
    ...einnahmen,
    position("summeEinnahmen", "Summe der Einnahmen", einnahmenCent, euro(einnahmen)),
    ...werbungskosten,
    position("summeWerbungskosten", "Summe der Werbungskosten", werbungskostenCent, euro(werbungskosten)),
    position("ueberschuss", verhaeltnis ? "Überschuss vor der Kürzung" : "Überschuss", einnahmenCent - werbungskostenCent, euro(einnahmen) - euro(werbungskosten)),
  ];
  if (verhaeltnis) {
    const { zaehler, nenner } = verhaeltnis;
    const prozent = alsProzent(nenner - zaehler, nenner);
    rechenweg.push(`Verbilligte Vermietung: Die Miete beträgt ${alsProzent(zaehler, nenner)} % der ortsüblichen Miete. Die Kosten zählen nur zu diesem Teil, die Miete ganz (§ 21 Abs. 2 EStG). Kürzung: ${alsText(kuerzungCent)}.`);
    const z = belegt("kuerzung");
    positionen.push({ schluessel: "kuerzung", text: `Kürzung der Werbungskosten um ${prozent} %`, betragCent: -kuerzungCent, eintragenEuro: null, zeile: z?.zeile ?? null, kennzahl: z?.kennzahl ?? null });
    hinweise.push(`Die Kosten trägst du in der Anlage V ungekürzt ein. ${z ? `In Zeile ${z.zeile} gehört der Prozentsatz der Kürzung, nicht der Betrag: ${prozent} %. Ob das Feld Nachkommastellen nimmt, ist nicht geprüft.` : "Die Kürzung ist gesondert anzugeben."}`);
  }

  if (!kreditnehmerGefragt && kosten("schuldzinsen") + kosten("finanzierung") > 0) hinweise.push("Kredit: Das Programm zieht die Zinsen ab, ohne zu wissen, wer den Kredit aufgenommen hat. Läuft er nur auf jemand anderen als den Eigentümer, z. B. auf den Ehepartner, sind die Zinsen oft nicht abziehbar (H 21.2 EStH). Frag dann vor der Abgabe eine Steuerberatung.");
  if (v.eigentumswohnung) hinweise.push("Eigentumswohnung: Was vom Hausgeld in die Erhaltungsrücklage geht, ist noch nicht abziehbar. Es zählt erst, wenn die Verwaltung das Geld für Reparaturen ausgibt (BFH vom 14.01.2025, IX R 19/24). Dein Anteil steht in der Jahresabrechnung und gehört unter „erhaltung“.");
  if (ein("miete") === 0) hinweise.push("Es gibt keine Miete. Kosten sind bei Leerstand nur abziehbar, wenn du ernsthaft vermieten willst. Heb Anzeigen und Nachrichten an Bewerber auf.");
  else if (ein("nebenkosten") === 0 && !f && !v.zimmer) hinweise.push("Es gibt keine Nebenkosten vom Mieter. Sind sie im Mietvertrag nicht getrennt vereinbart, gibt es dafür in der Anlage V ein eigenes Feld.");
  if (angehoerige) hinweise.push("Vermietung an Angehörige: Das Finanzamt erkennt sie nur an, wenn Vertrag und Zahlungen so sind wie unter Fremden (H 21.4 EStH).");
  if (v.gebaeude.bodenkosten === 0 && !gemietet) hinweise.push("„bodenkosten“ ist 0. Zu fast jeder Wohnung gehört ein Anteil am Boden, und er ist nicht abschreibbar. Bitte prüfen.");
  const ueberschussCent = einnahmenCent - werbungskostenCent + kuerzungCent;
  const zimmer = v.zimmer && zimmerErgebnis(v.zimmer, anteile, einnahmenCent, ueberschussCent, wissen);
  if (v.zimmer && zimmer) {
    pruefeZimmerverlust(v.zimmer, zimmer, einnahmenCent, ueberschussCent, f?.gewinnabsicht === "positiv");
    hinweise.push(...zimmerHinweise(v.zimmer, zimmer, f !== null, einnahmenCent));
  }
  if (f) {
    pruefeGewinnabsicht(f, ueberschussCent, wissen, hinweise);
    hinweise.push(...fewoHinweise(f, { gezahlt: kosten("umsatzsteuer-gezahlt") > 0 }));
  }
  if (ausland) hinweise.push(...auslandHinweise(ausland, regel?.eu === false && ueberschussCent < 0));
  if (frei) hinweise.push("Diese Rechnung zeigt nur den Überschuss nach deutschem Recht. Trag keine Zeile davon in die Anlage V ein.");
  else if (gemietet) { /* Zeile und Kennzahl stehen schon in den Hinweisen zum Zimmer. */ }
  else if (belegt("miete") === null) hinweise.push(`Die Zeilen der Anlage V ${v.jahr} sind noch offen: Den amtlichen Vordruck haben wir nicht geprüft.`);
  else hinweise.push("In die Anlage V gehören ganze Euro, gerundet zu deinen Gunsten. Die Summen dort können deshalb um wenige Euro vom genauen Ergebnis abweichen.");

  return {
    art: "anlage-v", jahr: v.jahr, objekt: v.objekt, ausland, einnahmenCent, werbungskostenCent, kuerzungCent,
    ueberschussCent, positionen, abschreibung, denkmal, ferienwohnung: f && { tage: f.tage, zeitanteil: zeitanteilErgebnis(f), moebel, eintragungen: gemietet ? [] : fewoEintragungen(v, f, 1, 0) }, zimmer, verteilung: verteilung.sort((x, y) => x.ausJahr - y.ausJahr), kaufnah,
    mieten: v.wohnungen.map((w) => ({ name: w.name, prozent: alsProzent(w.vereinbart, w.ortsueblich) })),
    rechenweg, hinweise, nichtUnterstuetzt: VERMIETUNG_NICHT_UNTERSTUETZT,
  };
}
