/** Aus den Fristen der Akten wird eine Liste je Steuerpflichtigem: was, bis wann, mit welchem Skill, was fehlt und was das Programm nicht kann. */
import { jahresabgabefrist } from "../gemeinsam/erklaerungsfrist.ts";
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { umfang } from "../umfang.ts";
import { type Akte, EINKUNFTSARTEN, type Einkunftsart, type Firmenart, type Gesamtbildangaben, PUNKTE, type Uebersichtsfrist, VORAUSZAHLUNGEN, type Vorauszahlungssteuer, type Zahlungsart } from "./format.ts";
import type { Sammlung } from "./uebersicht.ts";

/** unbekannt: In keiner Akte steht, ob es erledigt ist. */
export type Lage = Uebersichtsfrist["stand"] | "unbekannt" | "nicht-noetig";

export interface Pflicht {
  /** Name der Akte, aus der die Pflicht kommt */
  akte: string;
  was: string;
  lage: Lage;
  stand: string;
  /** Nächster offener Tag. null: nichts abzugeben oder kein Tag bekannt */
  bis: Tag | null;
  /** Keine Pflicht, z. B. eine freiwillige Steuererklärung */
  freiwillig: boolean;
  grundlage: string;
  /** Kennungen aus `uebersicht`, zum Abhaken. Leer, wenn es dort keine Frist gibt */
  kennungen: string[];
  /** Ordner unter .agents/skills. null: Es gibt noch keinen, der Grund steht unter `gehtNicht` */
  skill: string | null;
  /** Befehl von `pnpm steuern`. null: Es gibt nichts zu rechnen */
  befehl: string | null;
  /** Dateien, die der Befehl braucht und die nicht im Ordner liegen */
  fehlt: string[];
  /** Was das Programm davon nicht kann */
  gehtNicht: string | null;
}

/** Alle Zahlungen des Jahres aus Sicht des Zahlers. Stehen sie in beiden Akten, kommen sie zweimal. */
export const zahlungenIn = ({ akten }: Sammlung, jahr: number): { von: string; an: string; art: Zahlungsart }[] =>
  akten.flatMap((a) => a.zahlungen.filter((z) => jahrVon(z.am) === jahr).map(({ art, richtung, partner }) => (richtung === "an" ? { von: a.name, an: partner, art } : { von: partner, an: a.name, art })));

/** Läuft in der Akte dieses Namens in diesem Jahr eine Umsatzsteuer? */
export const mitUmsatzsteuer = ({ sammlung: { akten }, jahr }: Lageplan, name: string): boolean => akten.some((a) => a.name === name && a.jahre.some((j) => j.jahr === jahr && j.punkte.some((p) => p.schluessel === "umsatzsteuer" && p.stand !== "nicht-noetig")));

/** Was eine Akte für die Einordnung bedeutet. null: Sie steht nicht im Gesamtbild. */
export type Rolle = "person" | "betrieb" | Firmenart | null;

export interface Lageplan {
  sammlung: Sammlung;
  jahr: number;
  /** Nur was es in diesem Jahr schon gab */
  bild: Gesamtbildangaben;
  /** Die Akte mit dem Gesamtbild */
  person: Akte;
  /** Holdings, in die in diesem Jahr Anteile eingebracht wurden */
  tauschImJahr: readonly string[];
}

interface Werkzeug { skill: string | null; befehl: string | null; dateien?: readonly string[]; gehtNicht?: string }

const DATEINAMEN: Readonly<Record<string, string>> = {
  "einkommensteuer": "Einkommensteuerdatei", "buchungen": "Buchungsdatei", "gewerbesteuer": "Gewerbesteuerdatei", "abschluss": "Abschlussdatei", "holding": "Holdingdatei", "offenlegung": "Offenlegungsdatei",
  "lohnsteuer": "Lohnsteuerdatei", "ausschuettung": "Ausschüttungsdatei", "anlage-n": "Datei für die Anlage N", "anlage-r": "Datei für die Anlage R", "anlage-kap": "Datei für die Anlage KAP", "vermietung": "Vermietungsdatei",
  "krypto": "Kryptodatei", "feststellung": "Feststellungsdatei",
};

/** Liegt im Ordner der Akte eine Datei mit diesem Format für dieses Jahr? Manche Formate nennen kein Jahr, dann zählt jede. */
function liegtDa({ sammlung, jahr }: Lageplan, akte: Akte, art: string): boolean {
  return sammlung.dateien.some((d) => {
    if (d.akte !== akte || !(art === "vermietung" ? /^steuern-vermietung(en)?\// : new RegExp(`^steuern-${art}/`)).test(d.format)) return false;
    try {
      const dort: unknown = (JSON.parse(d.text) as Record<string, unknown>)["jahr"];
      return dort === undefined || dort === jahr;
    } catch {
      return false;
    }
  });
}

/** Rechnet der Befehl dieses Steuerjahr? */
function jahrFehlt(befehl: string, jahr: number): string | null {
  const jahre = umfang().find((u) => u.id === befehl)?.jahre ?? [];
  return jahre.includes(jahr) ? null : `Der Befehl „${befehl}“ rechnet ${jahr} noch nicht, nur ${jahre.join(" und ")}.`;
}

const ABSCHLUSS = { holding: { skill: "jahresabschluss-holding", befehl: "holding", dateien: ["holding"] }, laufend: { skill: "jahresabschluss-gmbh", befehl: "gmbh", dateien: ["buchungen", "abschluss"] } } as const;

/** Gründe, aus denen `holding` oder `gmbh` bei dieser Gesellschaft sicher abbricht. Sie stehen dort unter den Ausschlussfragen. */
export function abschlussGehtNicht({ sammlung, jahr, bild, tauschImJahr }: Lageplan, akte: Akte, art: Firmenart): string | null {
  const gesellschaft = (name: string): boolean => sammlung.akten.some((a) => a.name === name && a.art === "gesellschaft");
  const gruende = art === "laufend" ? [
    ...(bild.beteiligungen.some((b) => b.von === akte.name) ? ["sie hält Anteile an einer anderen Firma"] : []),
    ...(bild.darlehen.some((d) => d.von === akte.name) ? ["sie hat Geld verliehen"] : []),
  ] : [
    ...(bild.beteiligungen.some((b) => b.an === akte.name && gesellschaft(b.von)) ? ["eine andere Gesellschaft hält Anteile an ihr"] : []),
    ...(akte.jahre.some((j) => j.jahr === jahr && j.meldungen?.lohnsteuer !== "keine") || zahlungenIn(sammlung, jahr).some((z) => z.von === akte.name && z.art === "gehalt") ? ["sie zahlt Lohn oder Gehalt"] : []),
    ...(tauschImJahr.includes(akte.name) ? [`${jahr} kamen Anteile durch einen Anteilstausch dazu`] : []),
    ...(bild.darlehen.some((d) => d.von === akte.name && !d.zinsen && !gesellschaft(d.an)) ? ["sie hat ihrem Gesellschafter zinslos Geld geliehen"] : []),
  ];
  return gruende.length === 0 ? null : `Der Befehl „${ABSCHLUSS[art].befehl}“ bricht bei dieser Firma ab: ${gruende.join(", ")}.`;
}

const ZWEI_DATEIEN = "Sie gilt für alle Betriebe zusammen. Das Programm rechnet sie aus einer einzigen Buchungsdatei und zählt mehrere Betriebe nicht zusammen.";

function werkzeug(plan: Lageplan, akte: Akte, rolle: Rolle, schluessel: string): Werkzeug {
  const { bild } = plan;
  const mehrereBetriebe = rolle === "betrieb" && bild.betriebe.length > 1;
  if (schluessel === "eigene") return { skill: null, befehl: null, gehtNicht: "Selbst eingetragen. Dafür gibt es keinen Skill." };
  if (schluessel === "einspruch" || schluessel === "nachzahlung") return { skill: "steuerbescheid", befehl: "bescheid" };
  if (schluessel === "anzeige") return { skill: "schenkung-erbschaft", befehl: "schenkung" };
  if (schluessel === "nachweis") return { skill: "anteilstausch", befehl: "anteilstausch" };
  if (schluessel.startsWith("vorauszahlung-")) return { skill: "vorauszahlungen", befehl: null };
  if (schluessel === "zahlung-umsatzsteuer") return { skill: "umsatzsteuer-jahreserklaerung", befehl: null };
  if (rolle === null) return { skill: null, befehl: null, gehtNicht: "Diese Akte steht nicht im Gesamtbild. Ohne Einordnung nennt das Programm keinen Skill." };
  if (schluessel === "einkommensteuer") {
    return { skill: "einkommensteuer", befehl: "est", dateien: ["einkommensteuer"], ...(bild.betriebe.length > 1 ? { gehtNicht: "Bei mehr als einem Betrieb bricht der Befehl „est“ ab. Nur die EÜR geht je Betrieb." } : {}) };
  }
  if (schluessel === "euer") return { skill: "euer", befehl: "euer", dateien: ["buchungen"] };
  if (schluessel === "lohnsteuer") return { skill: "lohn", befehl: "lohnsteuer", dateien: ["lohnsteuer"] };
  if (schluessel === "feststellung" || schluessel === "offenlegung") return { skill: "offenlegung", befehl: "offenlegung", dateien: schluessel === "offenlegung" ? ["offenlegung"] : [] };
  const umsatzsteuer = { umsatzsteuer: ["umsatzsteuer-jahreserklaerung", "ust-jahr"], voranmeldung: ["umsatzsteuer-voranmeldung", "ustva"], sondervorauszahlung: ["umsatzsteuer-voranmeldung", "sondervorauszahlung"], "zusammenfassende-meldung": ["umsatzsteuer-voranmeldung", "zm"] }[schluessel];
  if (umsatzsteuer) {
    const [skill, befehl] = umsatzsteuer as [string, string];
    if (rolle === "holding" && schluessel === "voranmeldung") return ABSCHLUSS.holding;
    if (rolle === "holding") return { skill: null, befehl: null, gehtNicht: "Aus der Holdingdatei rechnet das Programm nur die Voranmeldung. Hierfür gibt es noch keinen Skill." };
    return { skill, befehl, dateien: ["buchungen"], ...(mehrereBetriebe ? { gehtNicht: ZWEI_DATEIEN } : {}) };
  }
  if (rolle === "betrieb") return { skill: "gewerbesteuer", befehl: "gewerbesteuer", dateien: ["buchungen", "gewerbesteuer"], ...(mehrereBetriebe ? { gehtNicht: "Bei mehr als einem Betrieb bricht der Befehl „gewerbesteuer“ ab." } : {}) };
  if (rolle === "person") return { skill: null, befehl: null, gehtNicht: "Dafür gibt es noch keinen Skill." };
  const nein = abschlussGehtNicht(plan, akte, rolle);
  return { ...ABSCHLUSS[rolle], ...(nein ? { gehtNicht: nein } : {}) };
}

type Kopf = Pick<Pflicht, "was" | "lage" | "stand" | "bis" | "grundlage"> & Partial<Pick<Pflicht, "freiwillig" | "kennungen">>;
const FERTIG: readonly Lage[] = ["erledigt", "verstrichen", "nicht-noetig"];

function pflicht(plan: Lageplan, akte: Akte, w: Werkzeug, k: Kopf, ohneJahr = false): Pflicht {
  const gehtNicht = w.gehtNicht ?? (w.befehl === null || ohneJahr ? null : jahrFehlt(w.befehl, plan.jahr));
  const fehlt = gehtNicht !== null || FERTIG.includes(k.lage) ? [] : (w.dateien ?? []).filter((d) => !liegtDa(plan, akte, d)).map((d) => `${DATEINAMEN[d] ?? d} ${plan.jahr} im Ordner von ${akte.name}`);
  return { akte: akte.name, freiwillig: false, kennungen: [], ...k, skill: w.skill, befehl: w.befehl, fehlt, gehtNicht };
}

/** Diese Fristen hängen an einem Tag und nicht an einem Steuerjahr. Solange eine offen ist, steht sie immer da. */
const OHNE_JAHR = /^(eigene|anzeige|nachweis|einspruch|nachzahlung)-/;
export const steuerjahr = (kennung: string): number | null => (OHNE_JAHR.test(kennung) ? null : Number(/-(\d{4})(?:-|$)/.exec(kennung)?.[1] ?? Number.NaN));

/** Was sich im Jahr wiederholt, steht in einer Zeile. */
function reihe(kennung: string): string {
  const laufend = /^(voranmeldung|zusammenfassende-meldung|lohnsteuer|vorauszahlung-[a-z]+)-\d{4}/.exec(kennung)?.[1];
  return laufend ?? kennung.replace(/^nachweis-\d{4}-\d\d-\d\d/, "nachweis");
}
function reihentitel(schluessel: string, jahr: number): string {
  if (schluessel.startsWith("vorauszahlung-")) return `Vorauszahlungen ${VORAUSZAHLUNGEN[schluessel.slice(14) as Vorauszahlungssteuer]} ${jahr} zahlen`;
  return { voranmeldung: `Umsatzsteuer-Voranmeldungen ${jahr} abgeben und zahlen`, "zusammenfassende-meldung": `Zusammenfassende Meldungen ${jahr} abgeben`, lohnsteuer: `Lohnsteuer-Anmeldungen ${jahr} abgeben und zahlen` }[schluessel] ?? "Jährlicher Nachweis zur Sperrfrist";
}

const WORT: Readonly<Record<Uebersichtsfrist["stand"], string>> = { ueberfaellig: "überfällig", offen: "offen", erledigt: "erledigt", verstrichen: "vorbei" };

function ausFristen(plan: Lageplan, akte: Akte, rolle: Rolle): Pflicht[] {
  const { jahr, sammlung: { uebersicht } } = plan;
  const eigene = uebersicht.fristen.filter((f) => f.akte === akte.name);
  const stand = uebersicht.staende.find((s) => s.akte === akte.name && s.jahr === jahr);
  const gruppen = new Map<string, Uebersichtsfrist[]>();
  for (const f of eigene) if (steuerjahr(f.kennung) === jahr || steuerjahr(f.kennung) === null) gruppen.set(reihe(f.kennung), [...(gruppen.get(reihe(f.kennung)) ?? []), f]);
  return [...gruppen].flatMap(([schluessel, unsortiert]) => {
    const fristen = [...unsortiert].sort((a, b) => (a.faellig < b.faellig ? -1 : 1));
    const offene = fristen.filter((f) => f.stand === "ueberfaellig" || f.stand === "offen");
    const ohneJahr = OHNE_JAHR.test(fristen[0]!.kennung);
    if (ohneJahr && offene.length === 0) return [];
    const f = offene[0] ?? fristen.at(-1)!;
    const punkt = stand?.punkte.find((p) => `${p.schluessel}-${jahr}` === f.kennung);
    const ueberfaellig = fristen.filter((x) => x.stand === "ueberfaellig").length;
    const erledigt = fristen.filter((x) => x.stand === "erledigt").length;
    const text = fristen.length > 1 ? `${erledigt} von ${fristen.length} erledigt${ueberfaellig > 0 ? `, ${ueberfaellig} überfällig` : ""}`
      : punkt === undefined ? WORT[f.stand]
      : punkt.stand === "fehlt" && jahr >= jahrVon(uebersicht.heute) ? "Jahr läuft noch"
      : `${punkt.text}${punkt.am ? ` (${tagAlsText(punkt.am)})` : ""}${f.stand === "ueberfaellig" ? ", überfällig" : ""}${punkt.zuSpaet ? ", zu spät" : ""}`;
    const art = schluessel.replace(/-\d{4}.*$/, "").replace(/^nachweis-.*/, "nachweis").replace(/^(einspruch|nachzahlung)-.*/, "$1");
    const alle = rolle === "betrieb" && plan.bild.betriebe.length > 1 && /^(umsatzsteuer|voranmeldung|sondervorauszahlung|zusammenfassende-meldung)$/.test(art) ? ", für alle Betriebe zusammen" : "";
    return [pflicht(plan, akte, werkzeug(plan, akte, rolle, art), {
      was: `${fristen.length > 1 ? reihentitel(art, jahr) : f.titel}${alle}`, lage: f.stand, stand: text, bis: f.faellig, grundlage: f.grundlage, freiwillig: f.freiwillig, kennungen: fristen.map((x) => x.kennung),
    }, ohneJahr)];
  });
}

const nichtNoetig = (plan: Lageplan, akte: Akte): Pflicht[] => (akte.jahre.find((j) => j.jahr === plan.jahr)?.punkte ?? []).filter((p) => p.stand === "nicht-noetig").map((p) =>
  pflicht(plan, akte, { skill: null, befehl: null }, { was: `${PUNKTE[akte.art][p.schluessel]?.bezeichnung} ${plan.jahr}`, lage: "nicht-noetig", stand: p.grund ?? "", bis: null, grundlage: "laut Akte" }));

const EINKUNFT: Readonly<Record<Exclude<Einkunftsart, "gbr">, { anlage: string; zusatz?: string } & Werkzeug>> = {
  lohn: { anlage: "Anlage N", skill: "anlage-n", befehl: "anlage-n", dateien: ["anlage-n"] },
  rente: { anlage: "Anlage R", skill: "anlage-r", befehl: "anlage-r", dateien: ["anlage-r"] },
  vermietung: { anlage: "Anlage V", zusatz: ", bei Untervermietung Anlage V-Sonstige", skill: "anlage-v", befehl: "anlage-v", dateien: ["vermietung"] },
  kapital: { anlage: "Anlage KAP", skill: "anlage-kap", befehl: "anlage-kap", dateien: ["anlage-kap"] },
  krypto: { anlage: "Anlage SO", skill: "geldanlage", befehl: "krypto", dateien: ["krypto"] },
};

const KEIN_STAND = "steht in keiner Akte";

/** Eine Pflicht, die nur das Gesamtbild kennt. Erledigt ist sie, wenn ihre Kennung unter „erledigt“ steht, aber nicht vor `ab`. */
function mitHaken(akte: Akte, kennung: string, ab: Tag | null, offen = KEIN_STAND): Pick<Pflicht, "lage" | "stand" | "kennungen"> {
  const am = akte.erledigt.find((e) => e.frist === kennung && (ab === null || e.am >= ab))?.am;
  return { kennungen: [kennung], ...(am === undefined ? { lage: "unbekannt", stand: offen } : { lage: "erledigt", stand: `erledigt (${tagAlsText(am)})` }) };
}

/** Was die Fristen der Akten nicht kennen: die Anlagen zur Einkommensteuer, gesonderte Feststellungen und die GbR. */
function zurEinkommensteuer(plan: Lageplan, est: Pflicht | undefined): Pflicht[] {
  const { person, jahr, bild, sammlung: { akten } } = plan;
  const wie: Omit<Kopf, "was"> = est ? { lage: est.lage, stand: "mit der Einkommensteuer", bis: est.bis, grundlage: est.grundlage, freiwillig: est.freiwillig } : { lage: "unbekannt", stand: KEIN_STAND, bis: null, grundlage: "§ 149 AO" };
  const danach = `${jahr + 1}-01-01`;
  const anlagen = est?.lage === "nicht-noetig" ? [] : [
    ...bild.einkuenfte.map((e) => e === "gbr"
      ? pflicht(plan, person, { skill: "einkommensteuer", befehl: null }, { ...wie, was: `Anlage S, G oder V ${jahr} (dein Anteil an der GbR oder Gemeinschaft)` })
      // Hat die Bank schon Steuer abgezogen, ist die Anlage KAP oft freiwillig (§ 32d Abs. 3 und 4 EStG).
      : pflicht(plan, person, EINKUNFT[e], { ...wie, ...(e === "kapital" ? { stand: `${wie.stand}, Pflicht ohne Steuerabzug` } : {}), was: `${EINKUNFT[e].anlage} ${jahr} (${EINKUNFTSARTEN[e]}${EINKUNFT[e].zusatz ?? ""})` })),
    ...bild.betriebe.map((b) => pflicht(plan, person, { skill: "einkommensteuer", befehl: null }, { ...wie, was: `Anlage ${b.taetigkeit === "gewerbe" ? "G" : "S"} ${jahr} (Gewinn von ${b.akte})` })),
    ...bild.anderes.map((was) => pflicht(plan, person, { skill: null, befehl: null, gehtNicht: "Selbst beschrieben. Ob und wie das in die Steuererklärung gehört, weiß das Programm nicht, und einen Skill dafür kennt es nicht. Frag das Finanzamt oder eine Steuerberatung." }, { ...wie, was })),
  ];
  return [
    ...anlagen,
    ...bild.betriebe.filter((b) => !b.gleichesFinanzamt).flatMap((b) => akten.filter((a) => a.name === b.akte)).map((akte) => {
      const beratung = akte.jahre.some((j) => j.jahr === jahr && j.steuerberatung);
      return pflicht(plan, akte, { skill: null, befehl: null, gehtNicht: "Für die gesonderte Feststellung eines Betriebs gibt es noch keinen Skill. Frag das Finanzamt, in dessen Bezirk der Betrieb liegt." }, {
        ...mitHaken(akte, `gesonderte-feststellung-${jahr}`, danach), bis: jahresabgabefrist(jahr, beratung).bis,
        was: `Erklärung zur gesonderten Feststellung ${jahr}`, grundlage: `§ 180 Abs. 1 Satz 1 Nr. 2 Buchst. b, § 181 Abs. 2, § 149 Abs. ${beratung ? "3 Nr. 5" : "2"} AO`,
      });
    }),
    // Ob die GbR eine Steuerberatung hat, steht nirgends. Dann gilt der frühere Tag.
    ...(bild.einkuenfte.includes("gbr") ? [pflicht(plan, person, { skill: "feststellung", befehl: "feststellung", dateien: ["feststellung"] }, {
      ...mitHaken(person, `gbr-feststellung-${jahr}`, danach, `${KEIN_STAND}, mit Steuerberatung später`), bis: jahresabgabefrist(jahr, false).bis,
      was: `Feststellungserklärung ${jahr} der GbR oder Gemeinschaft`, grundlage: "§ 180 Abs. 1 Satz 1 Nr. 2 Buchst. a, § 181 Abs. 2, § 149 Abs. 2 und 3 AO",
    })] : []),
  ];
}

/** Zu jeder Ausschüttung gehört eine Anmeldung der Kapitalertragsteuer. Der Tag ist der auf dem Kontoauszug der Firma, zwei am selben Tag sind eine Anmeldung. */
function ausschuettungen(plan: Lageplan, akte: Akte): Pflicht[] {
  if (akte.art !== "gesellschaft") return [];
  const tage = new Map<Tag, string>();
  // Hat nur der Empfänger sie eingetragen, gilt vorläufig sein Tag.
  for (const { von, was, bekommen } of plan.sammlung.uebersicht.zahlungen.abweichungen) if (von === akte.name && was === "fehlt" && bekommen?.art === "ausschuettung") tage.set(bekommen.am, `${KEIN_STAND}, Tag laut Empfänger`);
  for (const z of akte.zahlungen) if (z.art === "ausschuettung" && z.richtung === "an") tage.set(z.am, KEIN_STAND);
  return [...tage].filter(([am]) => jahrVon(am) === plan.jahr).map(([am, offen]) =>
    pflicht(plan, akte, { skill: "gewinnausschuettung", befehl: "ausschuettung", dateien: ["ausschuettung"] }, {
      ...mitHaken(akte, `kapitalertragsteuer-${am}`, null, offen), was: `Kapitalertragsteuer zur Ausschüttung vom ${tagAlsText(am)} anmelden und zahlen`, bis: am, grundlage: "§ 44 Abs. 1 Satz 5 und Abs. 2, § 45a Abs. 1 EStG",
    }));
}

/** Ein Betrieb mit laufender Umsatzsteuer und daneben eine Vermietung: Die Fristen des Betriebs gelten für beides, und „ustva“ rechnet es aus einer Buchungsdatei. */
export function betriebMitVermietung(plan: Lageplan): string | null {
  const [betrieb, weiterer] = plan.bild.betriebe;
  return betrieb && !weiterer && plan.bild.einkuenfte.includes("vermietung") && mitUmsatzsteuer(plan, betrieb.akte) ? betrieb.akte : null;
}

/** Was es nach den Angaben geben kann, wofür aber keine Akte und damit keine Frist da ist */
export interface Ungeprueft { was: string; skills: string[] }
export const ungeprueft = (plan: Lageplan): Ungeprueft[] => {
  const { bild, jahr, sammlung: { akten } } = plan;
  return [
    ...(bild.einkuenfte.includes("gbr") ? [{ was: "GbR oder Gemeinschaft: EÜR, Umsatzsteuer, Gewerbesteuer und Lohnsteuer. Sie hat hier keine Akte", skills: ["euer", "umsatzsteuer-voranmeldung", "umsatzsteuer-jahreserklaerung", "gewerbesteuer", "lohn"] }] : []),
    ...(bild.einkuenfte.includes("vermietung") ? [{ was: betriebMitVermietung(plan) !== null ? "Vermietung zusammen mit anderen, auch mit dem Ehepartner: Umsatzsteuer. Die Gemeinschaft meldet sie für sich, nicht mit deinem Betrieb"
      : `Vermietung: Umsatzsteuer, z. B. bei Ferienwohnungen, Zimmern für Gäste oder Gewerberäumen${bild.betriebe.length > 0 ? ". Sie gehört in dieselbe Umsatzsteuer wie dein Betrieb" : ""}`, skills: ["ferienwohnung", "umsatzsteuer-voranmeldung"] }] : []),
    ...bild.betriebe.filter((b) => akten.some((a) => a.name === b.akte && a.jahre.some((j) => j.jahr === jahr && j.punkte.some((p) => p.schluessel === "euer" && p.stand === "nicht-noetig"))))
      .map((b) => ({ was: `${b.akte}: Bilanz und E-Bilanz, falls du sie statt einer EÜR machst`, skills: [] })),
  ];
};

const RANG: Readonly<Record<Lage, number>> = { ueberfaellig: 0, unbekannt: 1, offen: 1, erledigt: 2, verstrichen: 2, "nicht-noetig": 3 };

export function pflichtenVon(plan: Lageplan, akten: readonly { akte: Akte; rolle: Rolle }[]): Pflicht[] {
  const alle = akten.flatMap(({ akte, rolle }) => {
    const eigene = [...ausFristen(plan, akte, rolle), ...nichtNoetig(plan, akte), ...ausschuettungen(plan, akte)];
    return akte === plan.person ? [...eigene, ...zurEinkommensteuer(plan, eigene.find((p) => p.was.startsWith("Einkommensteuererklärung") || p.kennungen.includes(`einkommensteuer-${plan.jahr}`)))] : eigene;
  });
  // Sortiert wird stabil: Die Anlagen bleiben hinter der Erklärung, zu der sie gehören.
  return alle.sort((a, b) => RANG[a.lage] - RANG[b.lage] || ((a.bis ?? "9999") < (b.bis ?? "9999") ? -1 : (a.bis ?? "9999") > (b.bis ?? "9999") ? 1 : 0));
}
