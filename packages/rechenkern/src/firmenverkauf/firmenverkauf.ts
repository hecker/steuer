/** Was bleibt vom Verkauf einer GmbH? Privat nach § 17 EStG, über die Holding nach § 8b KStG. */
import { solidaritaetszuschlag, tariflicheEinkommensteuer } from "../einkommensteuer/tarif.ts";
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { ausschuettung, gewerbesteuer, koerperschaftsteuer, verlustabzug, vomHundert } from "../holding/steuern.ts";
import { fristSteuererklaerungen } from "../ueberblick/ueberblick.ts";
import { type Holdingangaben, type Verkaeuferangaben, VERKAUF_NICHT_UNTERSTUETZT, type Verkaeufer, type Verkaufsangaben } from "./format.ts";
import { leseFirmenverkauf } from "./lesen.ts";
import { type Sperrfristpruefung, pruefeSperrfrist } from "./sperre.ts";

export interface Privatverkauf {
  steuerpflichtigerTeilCent: Cent;
  /** Teil des vollen Freibetrags für den verkauften Anteil */
  freibetragAnteilCent: Cent;
  /** Was nach dem Abschmelzen davon bleibt */
  freibetragCent: Cent;
  /** Kommt zum zu versteuernden Einkommen dazu */
  einkuenfteCent: Cent;
  tarifjahr: number;
  zusammen: boolean;
  zuVersteuernOhneCent: Cent;
  einkommensteuerCent: Cent;
  solidaritaetszuschlagCent: Cent;
}

export interface Holdingverkauf {
  name: string;
  hebesatz: number;
  nichtAbziehbarCent: Cent;
  koerperschaftsteuerCent: Cent;
  solidaritaetszuschlagCent: Cent;
  gewerbesteuerCent: Cent;
  /** Verluste, die der Verkauf aufbraucht und die später fehlen */
  verbrauchterVerlustKoerperschaftsteuerCent: Cent;
  verbrauchterVerlustGewerbesteuerCent: Cent;
  /** Nur ein Gedankenspiel: Die Holding schüttet den ganzen Gewinn nach Steuern an eine Person aus. null bei Verlust */
  ausschuettung: { betragCent: Cent; kapitalertragsteuerCent: Cent; solidaritaetszuschlagCent: Cent; auszahlungCent: Cent } | null;
}

export interface Firmenverkauf {
  art: "firmenverkauf";
  jahr: number;
  gesellschaft: string;
  verkaeufer: Verkaeufer;
  uebergang: Tag;
  geplant: boolean;
  nennbetragCent: Cent;
  stammkapitalCent: Cent;
  kaufpreisCent: Cent;
  verkaufskostenCent: Cent;
  anschaffungskostenCent: Cent;
  /** Negativ: Verlust, nur über die Holding */
  gewinnCent: Cent;
  privat: Privatverkauf | null;
  holding: Holdingverkauf | null;
  steuerCent: Cent;
  /** Kaufpreis ohne Kosten und ohne diese Steuer. Die Steuer des Gründers aus der Sperrfrist ist nicht abgezogen. */
  bleibtCent: Cent;
  sperrfrist: Sperrfristpruefung | null;
  frist: Tag;
  hinweise: string[];
  quellen: { titel: string; url: string }[];
  nichtUnterstuetzt: readonly string[];
}

/** Freibetrag nach § 17 Abs. 3 EStG, vom schon auf 60 % gekürzten Gewinn (R 17 Abs. 9 EStR) */
export function freibetrag(steuerpflichtig: Cent, nennbetrag: Cent, stammkapital: Cent, wissen: Wissen): { anteil: Cent; bleibt: Cent } {
  const voll = anteil(wissen.wert("freibetrag"), nennbetrag, stammkapital);
  const ueber = Math.max(0, steuerpflichtig - anteil(wissen.wert("freibetragGrenze"), nennbetrag, stammkapital));
  return { anteil: voll, bleibt: Math.min(steuerpflichtig, Math.max(0, voll - ueber)) };
}

function privat(v: Verkaufsangaben, p: Verkaeuferangaben, gewinn: Cent, jahr: number, wissen: Wissen): Privatverkauf {
  const steuerpflichtigerTeilCent = vomHundert(gewinn, wissen.wert("steuerpflichtigerTeil"));
  const f = freibetrag(steuerpflichtigerTeilCent, v.nennbetrag, v.stammkapital, wissen);
  const einkuenfteCent = steuerpflichtigerTeilCent - f.bleibt;
  const tarifjahr = Math.min(jahr, wissen.wert("tarifAb"));
  const est = (cent: Cent) => tariflicheEinkommensteuer(cent, tarifjahr, p.zusammen);
  const [ohne, mit] = [est(p.zuVersteuern), est(p.zuVersteuern + einkuenfteCent)];
  return {
    steuerpflichtigerTeilCent, freibetragAnteilCent: f.anteil, freibetragCent: f.bleibt, einkuenfteCent, tarifjahr, zusammen: p.zusammen, zuVersteuernOhneCent: p.zuVersteuern,
    einkommensteuerCent: mit - ohne,
    solidaritaetszuschlagCent: solidaritaetszuschlag(mit, tarifjahr, p.zusammen) - solidaritaetszuschlag(ohne, tarifjahr, p.zusammen),
  };
}

function ueberHolding(h: Holdingangaben, gewinn: Cent, jahr: number): Holdingverkauf {
  const nichtAbziehbarCent = vomHundert(Math.max(gewinn, 0), ladeWissen("koerperschaftsteuer", jahr).wert("nichtAbziehbarVerkauf"));
  const kst = (dazu: Cent) => {
    const ergebnis = h.ergebnisKoerperschaftsteuer + dazu;
    const { abzug, rest } = verlustabzug("koerperschaftsteuer", ergebnis, h.verlustvortragKoerperschaftsteuer, jahr);
    return { ...koerperschaftsteuer(ergebnis - abzug, jahr), rest };
  };
  const gewst = (dazu: Cent) => {
    const ertrag = h.ergebnisGewerbesteuer + dazu;
    const { abzug, rest } = verlustabzug("gewerbesteuer", ertrag, h.verlustvortragGewerbesteuer, jahr);
    return { steuer: gewerbesteuer(ertrag - abzug, h.hebesatz, jahr).gewerbesteuer, rest };
  };
  const [k0, k1, g0, g1] = [kst(0), kst(nichtAbziehbarCent), gewst(0), gewst(nichtAbziehbarCent)];
  const steuern = {
    koerperschaftsteuerCent: k1.koerperschaftsteuer - k0.koerperschaftsteuer, solidaritaetszuschlagCent: k1.solidaritaetszuschlag - k0.solidaritaetszuschlag, gewerbesteuerCent: g1.steuer - g0.steuer,
  };
  const betragCent = gewinn - steuern.koerperschaftsteuerCent - steuern.solidaritaetszuschlagCent - steuern.gewerbesteuerCent;
  const a = gewinn > 0 ? ausschuettung(betragCent, betragCent, jahr) : null;
  return {
    name: h.name, hebesatz: h.hebesatz, nichtAbziehbarCent, ...steuern,
    verbrauchterVerlustKoerperschaftsteuerCent: k0.rest - k1.rest, verbrauchterVerlustGewerbesteuerCent: g0.rest - g1.rest,
    ausschuettung: a && { betragCent, kapitalertragsteuerCent: a.kapitalertragsteuer, solidaritaetszuschlagCent: a.solidaritaetszuschlag, auszahlungCent: a.auszahlung },
  };
}

function hinweisePrivat(p: Privatverkauf, v: Verkaufsangaben, jahr: number): string[] {
  return [
    "Gerechnet ist der Unterschied zwischen deiner Steuer mit und ohne Verkauf. Stimmt dein übriges Einkommen nicht, ändert sich auch dieser Betrag.",
    ...(p.tarifjahr === jahr ? [] : [`Gerechnet mit dem Steuertarif von ${p.tarifjahr}. Nach dem Gesetz vom Stand 01.01.2027 gilt er auch für ${jahr}. Ein neues Gesetz kann das noch ändern.`]),
    "Den ermäßigten Steuersatz für außerordentliche Einkünfte gibt es für diesen Gewinn nicht (§ 34 Abs. 2 EStG).",
    ...(v.nennbetrag < v.stammkapital ? ["Als Anschaffungskosten zählen nur die der verkauften Anteile. Zahlungen in die Kapitalrücklage verteilen sich gleichmäßig auf alle deine Anteile (§ 17 Abs. 2a Satz 5 EStG)."] : []),
    "Der Gewinn gehört in die Einkommensteuererklärung, in die Anlage G. Die Zeile haben wir nicht an einer amtlichen Quelle geprüft. Der Befehl „est“ rechnet den Verkauf nicht mit.",
  ];
}

function hinweiseHolding(h: Holdingverkauf, gewinn: Cent, sperre: Sperrfristpruefung | null): string[] {
  return [
    ...(gewinn < 0 ? ["Der Verlust aus dem Verkauf mindert die Steuer der Holding nicht (§ 8b Abs. 3 Satz 3 KStG)."] : []),
    "Das Geld gehört der Holding, nicht dir. Zahlt sie es dir aus, kommt deine eigene Steuer dazu.",
    ...(h.ausschuettung ? ["Die Ausschüttung ist nur ein Rechenbeispiel, mit 25 % Kapitalertragsteuer und Soli, ohne Kirchensteuer und Sparer-Pauschbetrag. Was die Holding wirklich ausschütten darf, zeigt erst ihr Jahresabschluss. Eine UG mit weniger als 25.000 € Stammkapital muss ein Viertel ihres Gewinns zurücklegen (§ 5a Abs. 3 GmbHG)."] : []),
    ...(h.verbrauchterVerlustKoerperschaftsteuerCent > 0 || h.verbrauchterVerlustGewerbesteuerCent > 0 ? ["Der Verkauf braucht Verluste der Holding auf. Sie fehlen dann in späteren Jahren."] : []),
    sperre
      ? "Der Jahresabschluss mit dem Befehl „holding“ rechnet den Verkauf eingebrachter Anteile nicht. Dafür brauchst du eine Steuerberatung."
      : "Nach dem Jahr gehört der Verkauf in den Jahresabschluss der Holding, siehe den Befehl „holding“.",
  ];
}

export function berechneFirmenverkauf(inhalt: string, anteilstauschdatei: string | null, heute: Tag): Firmenverkauf {
  const v = leseFirmenverkauf(inhalt);
  const jahr = jahrVon(v.uebergang);
  const wissen = ladeWissen("firmenverkauf", jahr);
  const mitSperre = v.verkaeufer === "holding" && v.holding.eingebracht === "ja";
  if (mitSperre && anteilstauschdatei === null) throw new SteuernFehler("Die Holding hat die Anteile aus einer Einbringung. Häng die Anteilstauschdatei an: --anlage <anteilstauschdatei>. Nur so wird die Sperrfrist geprüft. Format: docs/anteilstauschdatei.md.");
  if (!mitSperre && anteilstauschdatei !== null) throw new SteuernFehler("Die Anteilstauschdatei passt nur zu einem Verkauf durch die Holding mit „eingebracht“: \"ja\".");

  const gewinnCent = v.kaufpreis - v.verkaufskosten - v.anschaffungskosten;
  if (v.verkaeufer === "privat" && gewinnCent < 0) throw new SteuernFehler(`Der private Verkauf bringt einen Verlust von ${alsText(-gewinnCent)}. Ob er zählt, hängt davon ab, wann und wie du die Anteile bekommen hast (§ 17 Abs. 2 Satz 6 EStG). Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);
  const p = v.verkaeufer === "privat" ? privat(v, v.privat, gewinnCent, jahr, wissen) : null;
  const h = v.verkaeufer === "holding" ? ueberHolding(v.holding, gewinnCent, jahr) : null;
  const sperrfrist = v.verkaeufer === "holding" && anteilstauschdatei !== null ? pruefeSperrfrist(anteilstauschdatei, v, v.holding, heute, wissen) : null;
  const steuerCent = p ? p.einkommensteuerCent + p.solidaritaetszuschlagCent : h ? h.koerperschaftsteuerCent + h.solidaritaetszuschlagCent + h.gewerbesteuerCent : 0;
  const quelle = (name: string): { titel: string; url: string } => {
    const q = wissen.datei.quellen[name];
    if (!q) throw new SteuernFehler(`Interner Fehler: Quelle „${name}“ fehlt.`);
    return { titel: q.titel, url: q.url };
  };
  return {
    art: "firmenverkauf", jahr, gesellschaft: v.gesellschaft, verkaeufer: v.verkaeufer, uebergang: v.uebergang, geplant: v.uebergang > heute,
    nennbetragCent: v.nennbetrag, stammkapitalCent: v.stammkapital, kaufpreisCent: v.kaufpreis, verkaufskostenCent: v.verkaufskosten, anschaffungskostenCent: v.anschaffungskosten,
    gewinnCent, privat: p, holding: h, steuerCent, bleibtCent: v.kaufpreis - v.verkaufskosten - steuerCent, sperrfrist, frist: fristSteuererklaerungen(jahr),
    hinweise: [
      `Die Steuer gehört in das Jahr ${jahr}, weil die Anteile am ${tagAlsText(v.uebergang)} übergehen. Wann das Geld kommt, spielt keine Rolle.`,
      ...(p ? hinweisePrivat(p, v, jahr) : []),
      ...(h ? hinweiseHolding(h, gewinnCent, sperrfrist) : []),
      ...(2 * v.nennbetrag > v.stammkapital ? ["Mehr als die Hälfte der GmbH wechselt den Besitzer. Hat sie noch Verluste aus Vorjahren, können sie wegfallen. Das prüft der Befehl „beteiligungswechsel“."] : []),
    ],
    quellen: (p ? ["estg17", "estg3", "estg3c", "estg32a", "estg34", "esth17"] : ["kstg8b", "ksth8b", "gewstg7", ...(sperrfrist ? ["umwstg22"] : [])]).map(quelle),
    nichtUnterstuetzt: VERKAUF_NICHT_UNTERSTUETZT[v.verkaeufer],
  };
}
