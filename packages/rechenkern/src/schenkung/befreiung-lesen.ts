import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import type { HoldingLeser } from "../holding/lesen.ts";
import { GESCHENK_BEFREIUNGEN, type Gegenstaende, type GeschenkBefreiung, type Pflege, type Vermoegensstand, type Zugewinn } from "./befreiung-format.ts";
import { verbraucherpreisindex } from "./befreiung.ts";
import type { Erwerbsposten, Schenkungsdatei } from "./format.ts";

type Kopf = Pick<Schenkungsdatei, "art" | "am" | "verhaeltnis">;

/** Für ältere Ehen beginnt der Güterstand an diesem Tag (R E 5.1 Abs. 3 ErbStR). */
export const ERSTER_BEGINN: Tag = "1958-07-01";
const HOECHSTENS_STUNDEN = 200_000;
const MEHRFACH = "Ob es den Betrag dann noch einmal gibt, ist für uns nicht amtlich belegt. Das wird nicht unterstützt.";

export function lesePosition(l: HoldingLeser, art: Kopf["art"]): Erwerbsposten & { steuerfrei: GeschenkBefreiung | null } {
  const posten = { was: l.text("was"), betrag: l.groesserNull("betrag") };
  const steuerfrei = l.hat("steuerfrei") ? l.auswahl("steuerfrei", Object.keys(GESCHENK_BEFREIUNGEN) as GeschenkBefreiung[]) : null;
  if (steuerfrei && art !== "schenkung") l.melde("„steuerfrei“ gibt es nur bei Geschenken unter Lebenden, nicht im Erbfall.");
  return { ...posten, steuerfrei };
}

export function leseGegenstaende(l: HoldingLeser): Gegenstaende {
  const g = { hausrat: l.positiv("hausrat"), andere: l.positiv("andere") };
  if (g.hausrat + g.andere === 0) l.melde("Hausrat und andere Gegenstände sind beide 0,00. Dann den Abschnitt weglassen.");
  l.nur("nichtBefreites", false, "Geld, Wertpapiere, Münzen, Edelmetalle, Edelsteine, Perlen und Gegenstände eines Betriebs sind hier nicht steuerfrei (§ 13 Abs. 1 Nr. 1 ErbStG). Trag ihren Wert unter „positionen“ ein, Gegenstände eines Betriebs werden nicht unterstützt.");
  l.nur("frueherBefreit", false, `In den zehn Jahren davor blieben schon Gegenstände von derselben Person steuerfrei. ${MEHRFACH}`);
  l.unbekannteFelder();
  return g;
}

export function lesePflege(l: HoldingLeser): Pflege {
  if (l.hat("stunden") === l.hat("wert")) l.melde("Trag entweder „stunden“ oder „wert“ ein, nicht beides.");
  const leistung = l.hat("stunden") ? { stunden: l.ganzeZahl("stunden", 1, HOECHSTENS_STUNDEN) } : { wert: l.hat("wert") ? l.groesserNull("wert") : 0 };
  const erhalten = l.positiv("erhalten");
  l.nur("geleistet", true, "Steuerfrei ist etwas nur für Pflege, die es schon gab. Für erst später versprochene Pflege gibt es den Freibetrag noch nicht (R E 13.5 Abs. 4 ErbStR).");
  l.nur("vertrag", false, "Ein Vertrag über bezahlte Pflege geht vor: Der Lohn ist dann eine Schuld oder Gegenleistung, kein Freibetrag (R E 13.5 Abs. 2 und 3 ErbStR). Das wird nicht unterstützt.");
  l.nur("frueherBefreit", false, `Für die Pflege blieb schon einmal etwas von derselben Person steuerfrei. ${MEHRFACH}`);
  l.unbekannteFelder();
  return { leistung, erhalten };
}

export function leseStand(l: HoldingLeser, beginn: Tag, am: Tag): Vermoegensstand {
  const stand = {
    anfang: l.betrag("anfang"),
    dazu: l.liste("dazu", (d) => {
      const tag = d.tag("am");
      if (tag < beginn || tag > am) d.melde(`„am“ muss zwischen ${tagAlsText(beginn)} und ${tagAlsText(am)} liegen.`);
      return { am: tag, betrag: d.groesserNull("betrag") };
    }),
    ende: l.betrag("ende"),
  };
  l.unbekannteFelder();
  return stand;
}

/** Preisindex in Zehnteln, den das Wissen für `jahr` noch nicht hat. null nach einer Meldung. */
export function leseIndex(l: HoldingLeser, feld: string, jahr: number, was: string, wissensjahr = jahr): number | null {
  const roh = l.roh(feld);
  const m = typeof roh === "string" ? /^(\d{3}),(\d)$/.exec(roh) : null;
  const index = m ? Number(m[1]) * 10 + Number(m[2]) : null;
  const vorher = verbraucherpreisindex(jahr - 1, wissensjahr) ?? verbraucherpreisindex(jahr - 2, wissensjahr);
  if (index === null) l.melde(`„${feld}“ muss ${was} mit einer Nachkommastelle in Anführungszeichen sein, z. B. "123,4".`);
  if (verbraucherpreisindex(jahr, wissensjahr) !== null) l.melde(`„${feld}“ weglassen: Den Wert für ${jahr} kennt das Programm.`);
  // Ein anderes Basisjahr würde still falsch rechnen. Mehr als 15 % in höchstens zwei Jahren gab es nie.
  else if (index !== null && vorher !== null && Math.abs(index - vorher) * 100 > vorher * 15) l.melde(`„${feld}“ passt nicht zu den Jahren davor. Gebraucht wird der Verbraucherpreisindex mit 2020 = 100, nicht die Inflationsrate und kein anderes Basisjahr.`);
  return index;
}

export function leseZugewinn(l: HoldingLeser, kopf: Kopf): Zugewinn {
  if (kopf.art !== "erbfall" || kopf.verhaeltnis !== "ehepartner") l.melde("„zugewinn“ gibt es nur im Erbfall für den Ehe- oder Lebenspartner.");
  l.nur("zugewinngemeinschaft", true, "Diesen Abzug gibt es nur, wenn ihr bis zum Tod in der deutschen Zugewinngemeinschaft gelebt habt. Bei Gütertrennung, Gütergemeinschaft oder ausländischem Güterstand lass „zugewinn“ weg.");
  l.nur("erbeOderVermaechtnis", true, "Wer weder erbt noch ein Vermächtnis bekommt, auch nach einer Ausschlagung, hat einen echten Anspruch auf Ausgleich (§ 1371 Abs. 2 BGB). Das wird nicht unterstützt.");
  l.nur("geschenkeUntereinander", false, "Größere Geschenke zwischen euch können auf den Ausgleich angerechnet werden und ändern auch alte Schenkungsteuer (§ 1380 BGB, § 29 Abs. 1 Nr. 3 ErbStG). Das wird nicht unterstützt.");
  l.nur("vermoegenVermindert", false, "Große Geschenke an andere, Verschwendung oder Schritte zum Nachteil des anderen zählen zum Vermögen am Ende dazu (§ 1375 Abs. 2 BGB). Das wird nicht unterstützt.");
  const beginn = l.tag("beginn");
  if (beginn < ERSTER_BEGINN) l.melde("„beginn“ liegt vor dem 01.07.1958. Für Ehen von davor gilt der 01.07.1958 (R E 5.1 Abs. 3 ErbStR).");
  if (beginn > kopf.am) l.melde("„beginn“ liegt nach dem Todestag.");
  const z: Zugewinn = {
    beginn,
    verstorbener: leseStand(l.abschnitt("verstorbener"), beginn, kopf.am),
    ueberlebender: leseStand(l.abschnitt("ueberlebender"), beginn, kopf.am),
    vertraege: l.positiv("vertraege"),
    steuerwert: l.betrag("steuerwert"),
    indexTodesjahr: null,
  };
  const jahr = jahrVon(kopf.am);
  if (l.hat("indexTodesjahr")) z.indexTodesjahr = leseIndex(l, "indexTodesjahr", jahr, "der Jahresdurchschnitt");
  l.unbekannteFelder();
  return z;
}
