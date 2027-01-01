import { type Tag, jahrVon, plusMonate, tagAlsText } from "../gemeinsam/datum.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import type { HoldingLeser } from "../holding/lesen.ts";
import { ABZUG_ARTEN, type Abzug, type AbzugArt, type Berechtigter, type Familienheim, type Flaeche, type Immobilie, type Nutzungsrecht, type Schenkungsdatei, type Verhaeltnis, WERT_LAUT, type WertLaut } from "./format.ts";

type Kopf = Pick<Schenkungsdatei, "art" | "am" | "verhaeltnis">;

/** § 13 Abs. 1 Nr. 4a bis 4c ErbStG */
const FAMILIENHEIM_FUER: Readonly<Record<Schenkungsdatei["art"], readonly Verhaeltnis[]>> = { schenkung: ["ehepartner"], erbfall: ["ehepartner", "kind", "enkel-elternteil-verstorben"] };

function leseAnteil(l: HoldingLeser): Immobilie["anteil"] {
  const wert = l.roh("anteil");
  const m = typeof wert === "string" ? /^([1-9]\d{0,5})\/([1-9]\d{0,5})$/.exec(wert) : null;
  const anteil = { zaehler: Number(m?.[1] ?? 1), nenner: Number(m?.[2] ?? 1) };
  if (!m || anteil.zaehler > anteil.nenner) l.melde("„anteil“ muss ein Bruch bis 1/1 in Anführungszeichen sein, z. B. \"1/2\". Für die ganze Immobilie \"1/1\".");
  return anteil;
}

function leseFamilienheim(l: HoldingLeser, kopf: Kopf, heute: Tag): Familienheim {
  const erbfall = kopf.art === "erbfall";
  const flaeche = l.groesserNull("flaeche");
  if (!FAMILIENHEIM_FUER[kopf.art].includes(kopf.verhaeltnis)) {
    l.melde(erbfall ? "Steuerfrei erben können ein Familienheim nur Ehepartner, Kinder und Enkel, deren Elternteil nicht mehr lebt (§ 13 Abs. 1 Nr. 4b und 4c ErbStG). Sonst null eintragen."
      : "Steuerfrei verschenken kann man ein Familienheim nur an den Ehe- oder Lebenspartner (§ 13 Abs. 1 Nr. 4a ErbStG). Sonst null eintragen.");
  }
  l.nur("lebensmittelpunkt", true, `Steuerfrei ist nur die Wohnung, in der ${erbfall ? "du hauptsächlich lebst oder nach dem Einzug leben wirst" : "ihr gemeinsam euren Lebensmittelpunkt habt"}, keine Ferien- oder Zweitwohnung (R E 13.3 Abs. 2${erbfall ? " und R E 13.4 Abs. 3 und 7" : ""} ErbStR). Sonst „familienheim“ auf null setzen.`);
  if (!erbfall) {
    l.unbekannteFelder();
    return { flaeche, einzugAm: null, pflege: false };
  }
  const gewohnt = l.auswahl("verstorbenerWohnteDort", ["bis-zuletzt", "zwingend-verhindert", "nein"]);
  if (gewohnt === "nein") l.melde("Der Verstorbene wohnte nicht bis zuletzt dort. Dann ist das Familienheim in der Regel nicht steuerfrei. Solche Fälle werden nicht unterstützt.");
  const einzugAm = l.tagOderNull("einzugAm");
  const spaetestens = plusMonate(kopf.am, ladeWissen("schenkung-immobilie", jahrVon(kopf.am)).wert("familienheimEinzugMonate"));
  if (einzugAm !== null && einzugAm > heute) l.melde("„einzugAm“ liegt in der Zukunft. Bist du noch nicht eingezogen, null eintragen.");
  else if ((einzugAm ?? heute) > spaetestens) {
    l.melde(`Der Einzug war nicht bis ${tagAlsText(spaetestens)}, also sechs Monate nach dem Tod. Dann musst du dem Finanzamt zeigen, warum es nicht früher ging (BFH, II R 37/16). Ob das reicht, entscheidet das Programm nicht. Konntest du aus zwingenden Gründen nicht einziehen, z. B. wegen Pflegebedürftigkeit oder weil das Kind minderjährig ist, kann die Befreiung trotzdem gelten (R E 13.4 Abs. 2 und 7 ErbStR). Beides wird nicht unterstützt, kläre es mit einer Steuerberatung.`);
  }
  l.unbekannteFelder();
  return { flaeche, einzugAm, pflege: gewohnt === "zwingend-verhindert" };
}

function leseNutzungsrecht(l: HoldingLeser, kopf: Kopf, gesamt: Flaeche | null): Nutzungsrecht {
  const art = l.auswahl("art", ["niessbrauch", "wohnrecht"]);
  const ertrag = l.groesserNull("jahresertrag");
  const kosten = l.positiv("jahreskosten");
  if (kosten >= ertrag && ertrag > 0) l.melde("„jahreskosten“ sind so hoch wie „jahresertrag“ oder höher. Dann hat das Recht keinen Wert. Das wird nicht unterstützt.");
  l.nur("lebenslang", true, "Das Recht gilt nicht auf Lebenszeit. Befristete Rechte werden nicht unterstützt.");
  l.nur("zahltSchuldzinsen", false, "Der Berechtigte zahlt weiter Zinsen für einen Kredit der Immobilie. Wie das den Wert des Rechts ändert, ist für uns nicht amtlich belegt. Das wird nicht unterstützt.");
  const flaeche = l.hat("flaeche") ? l.groesserNull("flaeche") : gesamt;
  if (l.hat("flaeche") && (gesamt === null || (flaeche ?? 0) > gesamt)) l.melde("„flaeche“ ist größer als die Fläche der Immobilie.");
  const berechtigte = l.liste("berechtigte", (b): Berechtigter => {
    const geburtstag = b.tag("geburtstag");
    if (geburtstag > kopf.am) b.melde(`„geburtstag“ liegt nach dem ${tagAlsText(kopf.am)}.`);
    return { geburtstag, geschlecht: b.auswahl("geschlecht", ["mann", "frau"]) };
  });
  if (berechtigte.length < 1 || berechtigte.length > 2) l.melde("„berechtigte“ braucht eine oder zwei Personen. Mehr werden nicht unterstützt.");
  const endet = berechtigte.length === 2 ? l.auswahl("endet", ["erster-tod", "letzter-tod"]) : null;
  const imWertEnthalten = l.antwort("imWertEnthalten");
  l.unbekannteFelder();
  return { art, ertrag, kosten, flaeche, berechtigte, endet, imWertEnthalten };
}

export function leseImmobilie(l: HoldingLeser, kopf: Kopf, heute: Tag): Immobilie {
  const was = l.text("was");
  const wert = l.groesserNull("wert");
  const wertLaut = l.auswahl("wertLaut", Object.keys(WERT_LAUT) as WertLaut[]);
  const anteil = leseAnteil(l);
  let flaechen: Immobilie["flaechen"] = null;
  if (l.roh("flaechen") !== null) {
    const f = l.abschnitt("flaechen");
    flaechen = { gesamt: f.groesserNull("gesamt"), vermietet: f.positiv("vermietet") };
    f.unbekannteFelder();
  }
  const familienheim = l.hat("familienheim") && l.roh("familienheim") === null ? null : leseFamilienheim(l.abschnitt("familienheim"), kopf, heute);
  const nutzungsrecht = l.hat("nutzungsrecht") && l.roh("nutzungsrecht") === null ? null : leseNutzungsrecht(l.abschnitt("nutzungsrecht"), kopf, flaechen?.gesamt ?? null);
  const immobilie: Immobilie = {
    was, wert, wertLaut, anteil, flaechen, familienheim, nutzungsrecht,
    schulden: l.liste("schulden", (s) => ({ was: s.text("was"), betrag: s.groesserNull("betrag") })),
    gekauftAm: l.tagOderNull("gekauftAm"),
  };
  if (familienheim && !flaechen) l.melde("Für ein Familienheim braucht das Programm „flaechen“.");
  if (flaechen && (familienheim?.flaeche ?? 0) + flaechen.vermietet > flaechen.gesamt) l.melde("Familienheim und vermietete Fläche sind zusammen größer als die ganze Fläche.");
  if (familienheim && nutzungsrecht) l.melde("Ein Familienheim, an dem jemand ein Nutzungsrecht hat, wird nicht unterstützt.");
  if (nutzungsrecht && flaechen && nutzungsrecht.flaeche !== flaechen.gesamt && flaechen.vermietet > 0) l.melde("Ein Nutzungsrecht nur an einem Teil eines vermieteten Hauses wird nicht unterstützt: Wie viel davon auf den vermieteten Teil entfällt, ist für uns nicht amtlich belegt.");
  else if (nutzungsrecht?.art === "wohnrecht" && (flaechen?.vermietet ?? 0) > 0) l.melde("Ein Wohnrecht am ganzen Haus und vermietete Wohnungen passen nicht zusammen: Wer umsonst dort wohnt, ist kein Mieter. Bitte prüfen.");
  if (immobilie.gekauftAm !== null && immobilie.gekauftAm > kopf.am) l.melde("„gekauftAm“ liegt nach „am“. Gemeint ist der Kaufvertrag des Schenkers oder Verstorbenen.");
  l.nur("weitergabe", false, "Die Immobilie geht wegen Testament, Vertrag oder Teilung des Erbes ganz oder teilweise an jemand anderen, oder du bekommst dadurch mehr davon. Das ändert die Befreiung und wird nicht unterstützt.");
  return immobilie;
}

/** Ohne Immobilie und Firmenanteil wird kein Abzug gekürzt, dann braucht es die Art nicht. */
export function leseAbzug(l: HoldingLeser, mitArt: boolean): Omit<Abzug, "formular"> {
  const posten = { was: l.text("was"), betrag: l.groesserNull("betrag") };
  return { ...posten, art: mitArt || l.hat("art") ? l.auswahl("art", Object.keys(ABZUG_ARTEN) as AbzugArt[]) : "allgemein" };
}
