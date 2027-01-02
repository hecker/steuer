import { type Bescheidfrist, werktag } from "../bescheid/bescheid.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { EST_FORMAT } from "../einkommensteuer/format.ts";
import { anrechenbareGewerbesteuer, ermaessigungGewerbesteuer } from "../einkommensteuer/gewerbeanrechnung.ts";
import { leseEinkommensteuer } from "../einkommensteuer/lesen.ts";
import { solidaritaetszuschlag, tarifjahr, tariflicheEinkommensteuer, weitergeltenderTarif } from "../einkommensteuer/tarif.ts";
import { type Tag, plusMonate, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { GEWST_FORMAT } from "../gewerbesteuer/format.ts";
import { leseGewerbesteuerangaben } from "../gewerbesteuer/lesen.ts";
import { GMBH_FORMAT } from "../gmbh/format.ts";
import { leseAbschlussangaben } from "../gmbh/lesen.ts";
import { HOLDING_FORMAT } from "../holding/format.ts";
import { leseHolding } from "../holding/lesen.ts";
import { koerperschaftsteuer } from "../holding/steuern.ts";
import { FALSCHER_BESCHEID, verzichtAntrag } from "./bescheid.ts";
import { type Feststellungsbescheid, VERLUSTE_NICHT_UNTERSTUETZT, VERLUSTSTEUERN, type Verlustdatei, type Verlustjahr, type Vorjahresbescheid } from "./format.ts";
import { leseVerlustdatei } from "./lesen.ts";
import { type Verluststeuer, verlustabzug, verlustruecktrag } from "./verlustabzug.ts";

export interface Ruecktragsjahr {
  jahr: number;
  bescheidVom: Tag | null;
  abzugCent: Cent;
  zuVersteuernVorherCent: Cent;
  zuVersteuernNachherCent: Cent;
  steuerVorherCent: Cent;
  steuerNachherCent: Cent;
  /** Steuer und Soli zusammen */
  erstattungCent: Cent;
}

export interface Verlustweg {
  /** Kommt aus den Vorjahren zurück */
  erstattungCent: Cent;
  vortragJahresendeCent: Cent;
  /** Aus den Annahmen für spätere Jahre */
  spaeter: { jahr: number; abzugCent: Cent; ersparnisCent: Cent }[];
  summeCent: Cent;
  /** Nach dem letzten angenommenen Jahr noch übrig */
  uebrigCent: Cent;
}

export interface Ruecktragsrechnung {
  verlustjahr: number;
  steuer: "einkommensteuer" | "koerperschaftsteuer";
  verlustCent: Cent;
  vortragJahresbeginnCent: Cent;
  jahre: Ruecktragsjahr[];
  /** Wie die Erstattung zustande kommt. null: Es gibt keine */
  soKommtDasGeld: string | null;
  mitRuecktrag: Verlustweg;
  mitVerzicht: Verlustweg;
  /** offen: Beim Verzicht bleibt mehr Verlust für Jahre ohne Annahme */
  mehrBringt: "ruecktrag" | "verzicht" | "gleich" | "offen";
  gewerbesteuer: { verlustCent: Cent; vortragJahresbeginnCent: Cent; vortragJahresendeCent: Cent } | null;
  /** Bis dahin kann das Finanzamt die Vorjahre sicher noch ändern */
  aenderungBis: Bescheidfrist;
  zinsenAb: Tag;
}

export interface Verlustvergleich {
  steuer: Verluststeuer;
  person: string | null;
  zumEnde: number;
  bescheidVom: Tag | null;
  festgestelltCent: Cent | null;
  /** null: keine Erklärung für das Folgejahr angehängt */
  erklaertCent: Cent | null;
  ergebnis: "stimmt" | "fehlt" | "weicht-ab" | "ohne-bescheid" | "nicht-geprueft";
}

export interface Verluste {
  art: "verluste";
  name: string;
  warnungen: string[];
  ruecktrag: Ruecktragsrechnung | null;
  vergleich: Verlustvergleich[];
  rechenweg: string[];
  hinweise: string[];
  quellen: { titel: string; url: string }[];
  nichtUnterstuetzt: readonly string[];
}

/** Das Ende der Festsetzungsfrist für das Verlustjahr, wenn sie so früh wie möglich beginnt. Auch sie endet nur an einem Werktag (§ 108 Abs. 3 AO). */
export const fruehestesFristende = (verlustjahr: number, jahre: number): Bescheidfrist => werktag(tag(verlustjahr + jahre, 12, 31));

const ausVorjahren = (jahr: number): boolean => unterstuetzteJahre("vorjahressteuer").includes(jahr);

type Ermaessigungen = Pick<Vorjahresbescheid, "ermaessigungHaushalt" | "gewerbesteuer">;

/** Anrechnung der Gewerbesteuer. Der Verlust aus einem anderen Jahr ändert die Einkünfte und den Messbetrag nicht, nur die Steuer darauf (§ 35 Abs. 1 EStG). */
function gewerbeanrechnung(personen: Vorjahresbescheid["gewerbesteuer"], tariflich: Cent, w: Wissen): Cent {
  const positiv = (werte: readonly Cent[]): Cent => summe(werte.map((x) => Math.max(x, 0)));
  const mit = personen.filter((p) => p.gewerblich > 0);
  return mit.length === 0 ? 0 : ermaessigungGewerbesteuer(tariflich, positiv(mit.map((p) => p.gewerblich)), positiv(personen.flatMap((p) => [p.gewerblich, ...p.andere])), anrechenbareGewerbesteuer(mit.flatMap((p) => p.betriebe), w));
}

function steuerAuf(zuVersteuern: Cent, e: Ermaessigungen | null, jahr: number, person: boolean, zusammen: boolean): { steuer: Cent; soli: Cent } {
  const zvE = Math.max(zuVersteuern, 0);
  const alt = ausVorjahren(jahr);
  if (!person) {
    const k = koerperschaftsteuer(zvE, jahr, undefined, ladeWissen(alt ? "vorjahressteuer" : "koerperschaftsteuer", jahr));
    return { steuer: k.koerperschaftsteuer, soli: k.solidaritaetszuschlag };
  }
  const w: Wissen = alt ? ladeWissen("vorjahressteuer", jahr) : ladeWissen("einkommensteuer", tarifjahr(jahr));
  const tariflich = tariflicheEinkommensteuer(zvE, jahr, zusammen, w);
  // Zuerst § 35, dann § 35a EStG (R 2 Abs. 2 EStR).
  const steuer = Math.max(tariflich - gewerbeanrechnung(e?.gewerbesteuer ?? [], tariflich, w) - (e?.ermaessigungHaushalt ?? 0), 0);
  return { steuer, soli: solidaritaetszuschlag(steuer, jahr, zusammen, w) };
}

function rechneRuecktrag(r: Verlustjahr, person: boolean): Ruecktragsrechnung {
  const { verlustjahr, zusammen } = r;
  const steuer = person ? "einkommensteuer" as const : "koerperschaftsteuer" as const;
  const w = ladeWissen("verluste", verlustjahr);
  for (const v of r.vorjahre) {
    const s = steuerAuf(v.zuVersteuern, v, v.jahr, person, zusammen);
    if (s.steuer !== v.steuer || s.soli !== v.solidaritaetszuschlag) {
      throw new SteuernFehler(`${v.jahr}: Aus ${alsText(v.zuVersteuern)} zu versteuerndem Einkommen ergeben sich ${alsText(s.steuer)} ${VERLUSTSTEUERN[steuer]} und ${alsText(s.soli)} Soli, angegeben sind ${alsText(v.steuer)} und ${alsText(v.solidaritaetszuschlag)}. Prüf die Zahlen am Bescheid. Stimmen sie, steckt etwas darin, das hier nicht gerechnet wird, ${person ? `${v.gewerbesteuer.length > 0 ? "" : "z. B. angerechnete Gewerbesteuer, dann fehlt „gewerbesteuer“, oder "}Elterngeld, eine Abfindung oder ausländische Steuer. Für 2025 und 2026 kann der Befehl „est“ den Verlust mit „verlustabzug“ abziehen` : "z. B. angerechnete ausländische Steuer"}. Sonst bitte an eine Steuerberatung wenden.`);
    }
  }
  const frei = r.vorjahre.map((v) => Math.max(v.gesamtbetrag, 0) - v.abgezogeneVerluste);
  const { abzuege, rest } = verlustruecktrag(steuer, r.verlust, frei, verlustjahr, zusammen);
  const hoechstens = summe(verlustruecktrag(steuer, r.verlust, [Number.MAX_SAFE_INTEGER], verlustjahr, zusammen).abzuege);
  r.vorjahre.forEach((v, i) => {
    if (v.abgezogeneVerluste > 0 && summe(abzuege.slice(0, i + 1)) < hoechstens) {
      throw new SteuernFehler(`${v.jahr} ist schon ein anderer Verlust abgezogen, und der neue hat dort nicht ganz Platz. Welcher zuerst zählt, entscheidet, was ins Jahr davor und was in spätere Jahre geht. Das haben wir amtlich nicht belegt gefunden (§ 10d Abs. 1 und 2 EStG). Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);
    }
  });
  const jahre = r.vorjahre.map((v, i): Ruecktragsjahr => {
    const nachher = v.zuVersteuern - (abzuege[i] ?? 0);
    const s = steuerAuf(nachher, v, v.jahr, person, zusammen);
    return {
      jahr: v.jahr, bescheidVom: v.bescheidVom, abzugCent: abzuege[i] ?? 0, zuVersteuernVorherCent: v.zuVersteuern, zuVersteuernNachherCent: nachher,
      steuerVorherCent: v.steuer + v.solidaritaetszuschlag, steuerNachherCent: s.steuer + s.soli, erstattungCent: v.steuer + v.solidaritaetszuschlag - s.steuer - s.soli,
    };
  });
  const weg = (erstattungCent: Cent, vortragJahresendeCent: Cent): Verlustweg => {
    let vortrag = vortragJahresendeCent;
    const spaeter = r.erwartet.map((e) => {
      const { abzug, rest: uebrig } = verlustabzug(steuer, e.gesamtbetrag, vortrag, e.jahr, zusammen);
      vortrag = uebrig;
      const [ohne, mit] = [0, abzug].map((a) => steuerAuf(e.zuVersteuern - a, null, e.jahr, person, zusammen)) as [{ steuer: Cent; soli: Cent }, { steuer: Cent; soli: Cent }];
      return { jahr: e.jahr, abzugCent: abzug, ersparnisCent: ohne.steuer + ohne.soli - mit.steuer - mit.soli };
    });
    return { erstattungCent, vortragJahresendeCent, spaeter, summeCent: erstattungCent + summe(spaeter.map((s) => s.ersparnisCent)), uebrigCent: vortrag };
  };
  const mitRuecktrag = weg(summe(jahre.map((j) => j.erstattungCent)), r.vortragJahresbeginn + rest);
  const mitVerzicht = weg(0, r.vortragJahresbeginn + r.verlust);
  const geaendert = jahre.filter((j) => j.abzugCent > 0).map((j) => j.jahr);
  const unterschied = mitRuecktrag.summeCent - mitVerzicht.summeCent;
  return {
    verlustjahr, steuer, verlustCent: r.verlust, vortragJahresbeginnCent: r.vortragJahresbeginn, jahre,
    soKommtDasGeld: mitRuecktrag.erstattungCent > 0 ? `So kommt das Geld: ${person ? "Gib die Steuererklärung" : "Gebt die Körperschaftsteuererklärung"} für ${verlustjahr} mit dem Verlust ab. Ein Antrag auf den Rücktrag ist nicht nötig. Danach ändert das Finanzamt ${geaendert.length > 1 ? "die Bescheide" : "den Bescheid"} für ${geaendert.join(" und ")}.` : null,
    mitRuecktrag, mitVerzicht,
    mehrBringt: unterschied < 0 ? "verzicht" : mitVerzicht.uebrigCent > mitRuecktrag.uebrigCent ? "offen" : unterschied > 0 ? "ruecktrag" : "gleich",
    gewerbesteuer: r.gewerbe && { verlustCent: r.gewerbe.verlust, vortragJahresbeginnCent: r.gewerbe.vortragJahresbeginn, vortragJahresendeCent: r.gewerbe.vortragJahresbeginn + r.gewerbe.verlust },
    aenderungBis: fruehestesFristende(verlustjahr, w.wert("festsetzungsfrist")),
    zinsenAb: plusMonate(tag(verlustjahr + 1, 1, 1), w.wert("zinslauf")),
  };
}

interface Erklaert { steuer: Verluststeuer; person: string | null; jahr: number; cent: Cent }

/** Welcher Verlust aus dem Vorjahr in einer Erklärung oder einem Abschluss steht */
function erklaert(text: string): Erklaert[] {
  const daten = leseJson(text);
  const format = istObjekt(daten) ? daten["format"] : undefined;
  if (format === EST_FORMAT) {
    const a = leseEinkommensteuer(text);
    return a.personen.map((p) => ({ steuer: "einkommensteuer", person: p.name, jahr: a.jahr, cent: a.verlustabzug?.vortrag.find((v) => v.name === p.name)?.festgestellt ?? 0 }));
  }
  if (format === GEWST_FORMAT) {
    const g = leseGewerbesteuerangaben(text);
    return [{ steuer: "gewerbesteuer", person: null, jahr: g.jahr, cent: g.verlustvortrag }];
  }
  if (format === GMBH_FORMAT || format === HOLDING_FORMAT) {
    const a = format === GMBH_FORMAT ? leseAbschlussangaben(text) : leseHolding(text);
    return [
      { steuer: "koerperschaftsteuer", person: null, jahr: a.jahr, cent: a.vorjahr.verlustvortragKoerperschaftsteuer },
      { steuer: "gewerbesteuer", person: null, jahr: a.jahr, cent: a.vorjahr.verlustvortragGewerbesteuer },
    ];
  }
  throw new SteuernFehler(`Angehängte Datei: Das Format „${String(format)}“ passt nicht. Möglich sind Einkommensteuerdatei, Gewerbesteuerdatei, Abschlussdatei und Holdingdatei.`);
}

function vergleiche(festgestellt: readonly Feststellungsbescheid[], anlagen: readonly Erklaert[]): Verlustvergleich[] {
  const passt = (f: Feststellungsbescheid, e: Erklaert): boolean => f.steuer === e.steuer && f.person === e.person && f.zumEnde === e.jahr - 1;
  for (const [i, e] of anlagen.entries()) if (anlagen.slice(0, i).some((x) => x.steuer === e.steuer && x.person === e.person && x.jahr === e.jahr)) throw new SteuernFehler(`Zwei angehängte Dateien enthalten die ${VERLUSTSTEUERN[e.steuer]} für ${e.jahr}. Bitte nur eine anhängen.`);
  for (const f of festgestellt) {
    if (f.person !== null && anlagen.some((e) => e.steuer === f.steuer && e.jahr - 1 === f.zumEnde) && !anlagen.some((e) => passt(f, e))) throw new SteuernFehler(`„${f.person}“ steht nicht in der Einkommensteuerdatei für ${f.zumEnde + 1}. Die Namen müssen gleich geschrieben sein.`);
  }
  return [
    ...festgestellt.map((f): Verlustvergleich => {
      const e = anlagen.find((x) => passt(f, x));
      return {
        steuer: f.steuer, person: f.person, zumEnde: f.zumEnde, bescheidVom: f.bescheidVom, festgestelltCent: f.betrag, erklaertCent: e?.cent ?? null,
        ergebnis: !e ? "nicht-geprueft" : e.cent === f.betrag ? "stimmt" : e.cent === 0 ? "fehlt" : "weicht-ab",
      };
    }),
    ...anlagen.filter((e) => e.cent > 0 && !festgestellt.some((f) => passt(f, e))).map((e): Verlustvergleich => ({
      steuer: e.steuer, person: e.person, zumEnde: e.jahr - 1, bescheidVom: null, festgestelltCent: null, erklaertCent: e.cent, ergebnis: "ohne-bescheid",
    })),
  ];
}

const wofuer = (v: { steuer: Verluststeuer; person: string | null }): string => `${VERLUSTSTEUERN[v.steuer]}${v.person === null ? "" : `, ${v.person}`}`;

function vergleichswarnungen(vergleich: readonly Verlustvergleich[]): string[] {
  return vergleich.flatMap((v) => {
    const bescheid = `Der Bescheid${v.bescheidVom ? ` vom ${tagAlsText(v.bescheidVom)}` : ""} stellt zum 31.12.${v.zumEnde} einen Verlust von ${alsText(v.festgestelltCent ?? 0)} fest`;
    if (v.ergebnis === "fehlt") return [`${wofuer(v)}: ${bescheid}. In den Angaben für ${v.zumEnde + 1} fehlt er.`];
    if (v.ergebnis === "weicht-ab") return [`${wofuer(v)}: ${bescheid}, in den Angaben für ${v.zumEnde + 1} stehen ${alsText(v.erklaertCent ?? 0)}. Es zählt der Bescheid.`];
    if (v.ergebnis === "ohne-bescheid") return [`${wofuer(v)}: In den Angaben für ${v.zumEnde + 1} stehen ${alsText(v.erklaertCent ?? 0)} Verlust aus Vorjahren, unter „festgestellt“ steht dafür kein Bescheid.`];
    return [];
  });
}

/** Passt der Bescheid zum Ende des Verlustjahres zu einem der beiden Wege? */
function gegenBescheid(r: Ruecktragsrechnung, festgestellt: readonly Feststellungsbescheid[]): string[] {
  const zum = festgestellt.filter((f) => f.zumEnde === r.verlustjahr);
  const pruefe = (steuer: Verluststeuer, wege: readonly Cent[]): string[] => {
    const bescheide = zum.filter((f) => f.steuer === steuer);
    const cent = summe(bescheide.map((f) => f.betrag));
    return bescheide.length === 0 || wege.includes(cent) ? [] : [`${VERLUSTSTEUERN[steuer]}: Zum 31.12.${r.verlustjahr} sind ${alsText(cent)} festgestellt, gerechnet sind ${[...new Set(wege)].map(alsText).join(" mit Rücktrag oder ")}${new Set(wege).size > 1 ? " mit Verzicht" : ""}. Klär den Unterschied, solange die Einspruchsfrist läuft.`];
  };
  return [
    ...pruefe(r.steuer, [r.mitRuecktrag.vortragJahresendeCent, r.mitVerzicht.vortragJahresendeCent]),
    ...(r.gewerbesteuer ? pruefe("gewerbesteuer", [r.gewerbesteuer.vortragJahresendeCent]) : []),
  ];
}

function rechenweg(r: Ruecktragsrechnung, d: Verlustjahr): string[] {
  const name = VERLUSTSTEUERN[r.steuer];
  return [
    ...r.jahre.flatMap((j, i) => j.abzugCent === 0 ? [] : `${j.jahr}: ${alsText(d.vorjahre[i]?.gesamtbetrag ?? 0)} Gesamtbetrag der Einkünfte, davon schon abgezogene Verluste ${alsText(d.vorjahre[i]?.abgezogeneVerluste ?? 0)}. Vom neuen Verlust gehen ${alsText(j.abzugCent)} ab. Zu versteuern sind dann ${alsText(Math.max(j.zuVersteuernNachherCent, 0))} statt ${alsText(Math.max(j.zuVersteuernVorherCent, 0))}, ${name} und Soli ${alsText(j.steuerNachherCent)} statt ${alsText(j.steuerVorherCent)}.`),
    `Übrig mit Rücktrag: ${alsText(r.vortragJahresbeginnCent)} Vortrag vom Jahresbeginn und ${alsText(r.mitRuecktrag.vortragJahresendeCent - r.vortragJahresbeginnCent)} vom neuen Verlust.`,
  ];
}

function hinweise(r: Ruecktragsrechnung, d: Verlustjahr, person: boolean): string[] {
  const w = ladeWissen("verluste", r.verlustjahr);
  const mehrVortrag = r.mitVerzicht.uebrigCent - r.mitRuecktrag.uebrigCent;
  const mehrGeld = r.mitRuecktrag.summeCent - r.mitVerzicht.summeCent;
  const hoechst = (person ? w.wert("ruecktragHoechst") : ladeWissen("koerperschaftsteuer", r.verlustjahr).wert("verlustruecktragHoechst")) * (d.zusammen ? 2 : 1);
  const verschwendet = person && r.jahre.some((j, i) => j.abzugCent > 0 && steuerAuf(j.zuVersteuernNachherCent, d.vorjahre[i] ?? null, j.jahr, person, d.zusammen).steuer === 0);
  return [
    ...(r.mehrBringt === "offen" && mehrGeld > 0 ? [`Der Verzicht bringt erst mehr, wenn die ${alsText(mehrVortrag)} Verlust, die dann zusätzlich übrig bleiben, später mehr als ${alsText(mehrGeld)} Steuer sparen.`] : []),
    ...(verschwendet ? ["Der Verlust geht vor Sonderausgaben und Grundfreibetrag ab. Wo danach keine Steuer mehr anfällt, ist ein Teil ohne Wirkung verbraucht, und der Verzicht kann mehr bringen."] : []),
    `Verzichten kannst du nur ganz, für beide Jahre und den ganzen Verlust (§ 10d Abs. 1 Satz 6 EStG). ${person ? verzichtAntrag(r.verlustjahr) : "Der Antrag gehört in die Körperschaftsteuererklärung. Die Zeile ist hier nicht geprüft."}${person ? " Er ist möglich, bis der geänderte Bescheid für das frühere Jahr nicht mehr angefochten werden kann (R 10d Abs. 3 EStR)." : ""}`,
    `Geändert wird auch ein alter Bescheid, gegen den kein Einspruch mehr geht (§ 10d Abs. 1 Satz 4 und 5 EStG), sicher bis ${tagAlsText(r.aenderungBis.ende)}. Musst du für ${r.verlustjahr} eine Erklärung abgeben und tust das später als ${r.verlustjahr}, endet die Frist entsprechend später (§§ 169, 170 AO).`,
    `Zinsen auf die Erstattung gibt es erst ab dem ${tagAlsText(r.zinsenAb)} (§ 233a Abs. 2a AO). Das Programm rechnet sie nicht.`,
    ...(r.verlustCent > hoechst ? [`Zurück gehen höchstens ${alsText(hoechst)}. Das Programm nimmt den Betrag einmal für beide Vorjahre zusammen. Ausdrücklich steht das nicht im Gesetz, frag beim Finanzamt nach.`] : []),
    ...(r.gewerbesteuer ? [`Gewerbesteuer: Hier gibt es keinen Rücktrag. Der Verlust mindert nur spätere Gewinne (§ 10a GewStG).`] : []),
    ...r.jahre.filter((j) => j.bescheidVom === null && j.abzugCent > 0).map((j) => `Der Bescheid für ${j.jahr} fehlt noch. Die Erstattung ist vorläufig, bis er da ist.${person ? " Auch wer nur Lohn hat, muss dafür eine Erklärung abgeben (R 10d Abs. 4 EStR)." : ""}`),
    ...(person ? [] : [
      "Steuern der Gesellschaft samt Zinsen und Zuschlägen erhöhen den Verlust nicht, auch nicht für frühere Jahre (§ 10 Nr. 2 KStG, § 4 Abs. 5b EStG). „verlust“ muss der Wert nach dieser Hinzurechnung sein, im Jahresabschluss „Einkommen vor Verlustabzug“.",
      "Ab 2028 sinkt die Körperschaftsteuer jedes Jahr um einen Prozentpunkt auf 10 % ab 2032 (§ 23 Abs. 1 KStG). Ein vorgetragener Verlust spart dann weniger.",
      "Verkauft ihr Anteile, kommen neue Gesellschafter dazu oder löst ihr die Gesellschaft auf, kann der Verlust wegfallen. Rechne das vorher mit „beteiligungswechsel“, „firmenverkauf“ oder „liquidation“.",
    ]),
    ...(r.mitRuecktrag.spaeter.length > 0 ? ["Die Ersparnis in späteren Jahren beruht auf deinen Annahmen. Kommt es anders, kann der andere Weg besser sein.", ...(person ? [...new Set(d.erwartet.flatMap((e) => weitergeltenderTarif(e.jahr).hinweise))] : [])] : []),
  ];
}

/** Rücktrag und Vortrag eines Verlusts, dazu der Vergleich festgestellter Verluste mit den angehängten Erklärungen */
export function berechneVerluste(text: string, anlagen: readonly string[]): Verluste {
  const d: Verlustdatei = leseVerlustdatei(text);
  const person = d.art === "person";
  const ruecktrag = d.ruecktrag && rechneRuecktrag(d.ruecktrag, person);
  const vergleich = vergleiche(d.festgestellt, anlagen.flatMap(erklaert));
  const ungeprueft = vergleich.filter((v) => v.ergebnis === "nicht-geprueft");
  const wissen = ladeWissen("verluste", d.ruecktrag?.verlustjahr ?? Math.max(...unterstuetzteJahre("verluste")));
  const namen = person ? ["estg10d", "r10d", "estdv62d", "gewstg10a", "ao169", "ao108", "ao233a"] : ["estg10d", "kstg8", "kstg10", "gewstg10a", "ao169", "ao108", "ao233a"];
  return {
    art: "verluste", name: d.name,
    warnungen: [...vergleichswarnungen(vergleich), ...(ruecktrag ? gegenBescheid(ruecktrag, d.festgestellt) : [])],
    ruecktrag, vergleich,
    rechenweg: ruecktrag && d.ruecktrag ? rechenweg(ruecktrag, d.ruecktrag) : [],
    hinweise: [
      ...(ruecktrag && d.ruecktrag ? hinweise(ruecktrag, d.ruecktrag, person) : []),
      ...ungeprueft.map((v) => `${wofuer(v)}: Ob der Verlust zum 31.12.${v.zumEnde} in der Erklärung für ${v.zumEnde + 1} steht, ist nicht geprüft. Häng die Datei mit --anlage an.`),
      ...(d.festgestellt.length > 0 ? [`Abgezogen wird nur, was festgestellt ist. ${FALSCHER_BESCHEID}`] : []),
    ],
    quellen: namen.map((n) => wissen.datei.quellen[n]).filter((q): q is Quelle => q !== undefined).map(({ titel, url }) => ({ titel, url })),
    nichtUnterstuetzt: VERLUSTE_NICHT_UNTERSTUETZT,
  };
}
