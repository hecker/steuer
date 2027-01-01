/** Prüft einzelne Schritte: Lösen sie die rückwirkende Steuer nach § 22 Abs. 2 UmwStG aus? */
import { type Tag, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, anteil } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import type { Anteilstausch, Antwort, Schritt } from "./format.ts";
import { type Einbringungsgewinn, type Gesperrt, einbringungsgewinn, gesperrt, gewinnAusEinlagen } from "./gewinn.ts";
import { verbleibend } from "./lesen.ts";
import { type Fundstelle, fundstelle } from "./quellen.ts";
import { type Sperrfrist, abgelaufeneJahre } from "./sperrfrist.ts";

export type Urteil = "schaedlich" | "unschaedlich" | "vorher-klaeren";

export interface Schrittpruefung {
  art: Schritt["art"];
  titel: string;
  am: Tag;
  geplant: boolean;
  urteil: Urteil;
  grund: string;
  folgen: string[];
  quellen: Fundstelle[];
  /** Nur bei „schaedlich“ und nur, wenn der Wert der Anteile bekannt ist */
  gewinn: Einbringungsgewinn | null;
  /** Obergrenze, wenn offen ist, ob oder wie viel Einbringungsgewinn II entsteht */
  hoechstens: Einbringungsgewinn | null;
  /** Nennbetrag der Anteile, für die dieser Schritt die Steuer auslöst. Danach sind sie nicht mehr gesperrt. */
  ausgeloestCent: Cent;
  /** Stichtag eines früheren Nachweises, der fehlt oder zu spät kam. Zählt er nicht, gelten die Anteile schon ab dann als verkauft und der Betrag hier entfällt. */
  entfaelltMitNachweis: Tag | null;
  /** Gehören der Holding danach noch alle eingebrachten Anteile, und ist der Gründer noch derselbe? Sonst passt die Vorlage für den Nachweis nicht. */
  aendertZuordnung: boolean;
}

type Stelle = readonly [quelle: string, stelle?: string];
interface Befund {
  titel: string;
  urteil: Urteil;
  grund: string;
  folgen?: string[];
  quellen: Stelle[];
  gewinn?: Einbringungsgewinn | null;
  hoechstens?: Einbringungsgewinn | null;
  aendertZuordnung?: boolean;
}

const ERLASS = (stelle: string): Stelle => ["erlass", stelle];
const GLEICHGESTELLT = (nr: string): Stelle => ["umwstg22", `Abs. 2 Satz 6 mit Abs. 1 Satz 6 Nr. ${nr}`];
const PFLICHT_GEHT_UEBER = "Der jährliche Nachweis bleibt Pflicht. Ihn schuldet jetzt der neue Inhaber für seinen Teil. Sagt es ihm schriftlich.";
const FRUEHERER_GRUENDER = "Verkauft die Holding später GmbH-Anteile oder fehlt ein Nachweis, trifft die Steuer aus der Einbringung trotzdem den ursprünglichen Gründer, nicht den Beschenkten. So hat der Bundesfinanzhof für den Einbringungsgewinn I entschieden, die Zurechnung in § 22 Abs. 6 gilt für beide. Regelt im Vertrag, wer die Steuer trägt und wer den Nachweis schickt.";
const ERBEN_ZAHLEN = "Verkauft die Holding später GmbH-Anteile oder fehlt ein Nachweis, zahlen die Erben des Gründers die Steuer aus der Einbringung. Das gilt auch, wenn die Anteile als Vermächtnis an jemand anderen gehen. So hat der Bundesfinanzhof für den Einbringungsgewinn I entschieden, die Zurechnung in § 22 Abs. 6 gilt für beide. Regelt das im Testament.";
const WANDELDARLEHEN = "Achtung bei Wandeldarlehen: Werden sie mit Abschlag in Anteile getauscht, zahlen die Neuen weniger als den vollen Wert. Dann vorher klären.";
const KEINE_RECHNUNG = "Die Rechnung fehlt, weil der Wert der Anteile am Tag der Einbringung fehlt oder nicht zu den anderen Angaben passt. Das Programm schätzt ihn nie.";
const alle = (antworten: readonly Antwort[], was: Antwort): boolean => antworten.every((a) => a === was);

/** Eingebrachte Anteile, für die noch keine Steuer ausgelöst ist */
interface Bestand {
  /** Hält die Holding selbst */
  direkt: Gesperrt;
  /** Weiter eingebracht oder abgegeben, ohne dass die Steuer sicher ausgelöst ist */
  weitergegeben: Gesperrt;
}

const LEER = (g: Gesperrt): Gesperrt => ({ nennbetrag: 0, reserven: g.reserven === null ? null : 0 });
const zusammen = (a: Gesperrt, b: Gesperrt): Gesperrt => ({ nennbetrag: a.nennbetrag + b.nennbetrag, reserven: a.reserven === null || b.reserven === null ? null : a.reserven + b.reserven });
const ohne = (a: Gesperrt, b: Gesperrt): Gesperrt => ({ nennbetrag: a.nennbetrag - b.nennbetrag, reserven: a.reserven === null || b.reserven === null ? null : a.reserven - b.reserven });

function befund(s: Schritt, t: Anteilstausch, bestand: Bestand, wissen: Wissen): Befund {
  const e = t.einbringung;
  const jahre = abgelaufeneJahre(e.uebergang, s.am, wissen);
  const { direkt } = bestand;
  const gesamt = zusammen(direkt, bestand.weitergegeben);
  /** Ohne Nennbetrag: für alle Anteile, auch die weitergegebenen */
  const gewinn = (nennbetrag?: Cent) => nennbetrag === undefined ? einbringungsgewinn(gesamt, gesamt.nennbetrag, jahre, wissen) : einbringungsgewinn(direkt, Math.min(nennbetrag, direkt.nennbetrag), jahre, wissen);
  const ausEinlagen = (cent: Cent) => gewinnAusEinlagen(direkt, cent, jahre, wissen);

  switch (s.art) {
    case "verkauf-gesellschaft": return {
      titel: "Die Holding verkauft Anteile an der GmbH", urteil: "schaedlich", gewinn: gewinn(s.nennbetrag), aendertZuordnung: true,
      grund: "Die Holding gibt eingebrachte Anteile in der Sperrfrist ab.",
      folgen: ["Dazu kommt der normale Verkaufsgewinn der Holding. Ihn rechnet dieser Befehl nicht."],
      quellen: [["umwstg22", "Abs. 2 Satz 1"], ERLASS("Rn. 22.12")],
    };
    case "verkauf-holding": return {
      titel: "Der Gründer verkauft Anteile an der Holding", aendertZuordnung: true, quellen: [["umwstg22", "Abs. 2 Satz 5"], ERLASS("Rn. 22.17")],
      ...(s.zumVollenWert === "ja"
        ? { urteil: "unschaedlich" as const, grund: "Der Verkauf zum vollen Wert deckt den Wertzuwachs schon auf. Der Einbringungsgewinn II fällt für die verkauften Anteile nicht zusätzlich an." }
        : { urteil: "vorher-klaeren" as const, grund: "Der Preis liegt unter dem Wert oder ist unklar. Dann ist der Wertzuwachs nicht ganz aufgedeckt, und ein Teil kann als Geschenk gelten." }),
      folgen: ["Steuerfrei ist der Verkauf nicht: Der Gründer versteuert seinen Gewinn als normalen Verkauf (§ 17 EStG)."],
    };
    case "schenkung-holding":
    case "erbfall": {
      const werZahlt = s.art === "erbfall" ? ERBEN_ZAHLEN : FRUEHERER_GRUENDER;
      const zurechnung: Stelle = ["bfhErbfall", "zu § 22 Abs. 1 UmwStG"];
      const titel = s.art === "erbfall" ? "Anteile an der Holding werden vererbt" : "Der Gründer verschenkt Anteile an der Holding";
      if (s.an === "person-inland") return {
        titel, urteil: "unschaedlich", aendertZuordnung: true, folgen: [werZahlt, PFLICHT_GEHT_UEBER, "Erbschaft- und Schenkungsteuer prüft das Programm nicht."],
        grund: "Wer die Anteile ohne Gegenleistung bekommt, tritt an die Stelle des Gründers. Die Sperrfrist läuft weiter.",
        quellen: [["umwstg22", "Abs. 6"], ERLASS("Rn. 22.28 und 22.41"), zurechnung],
      };
      return {
        titel, urteil: "vorher-klaeren", aendertZuordnung: true, folgen: [werZahlt, PFLICHT_GEHT_UEBER],
        grund: s.an === "person-ausland" ? "Gehen Anteile an jemanden im Ausland, kann das wie ein Verkauf besteuert werden."
          : s.an === "unklar" ? "Es kommt darauf an, wer die Anteile bekommt und wo die Person oder Gesellschaft sitzt."
            : "Für Anteile an der Holding, die an eine Gesellschaft oder Stiftung gehen, nennt das Gesetz beim Anteilstausch keine klare Folge.",
        quellen: [["umwstg22", "Abs. 2 Satz 5 und Abs. 6"], ERLASS("Rn. 22.41"), zurechnung, ...(s.an === "gesellschaft-oder-stiftung" ? [] : [["astg6", "Abs. 1"] as const])],
      };
    }
    case "schenkung-gesellschaft": return {
      titel: "Die Holding gibt Anteile an der GmbH ohne Gegenleistung ab", aendertZuordnung: true,
      ...(s.an === "kapitalgesellschaft"
        ? { urteil: "schaedlich" as const, gewinn: gewinn(s.nennbetrag), grund: "Die Abgabe ohne Gegenleistung an eine Kapitalgesellschaft steht einem Verkauf gleich.", quellen: [GLEICHGESTELLT("1"), ERLASS("Rn. 22.20")] }
        : {
          urteil: "vorher-klaeren" as const, hoechstens: gewinn(s.nennbetrag), quellen: [["umwstg22", "Abs. 6"], ERLASS("Rn. 22.41")] satisfies Stelle[],
          grund: "Geschenke einer GmbH an ihren Gesellschafter oder ihm nahe Menschen gelten meist als verdeckte Ausschüttung. Der Einbringungsgewinn II muss dann nicht entstehen, andere Steuern aber schon.",
        }),
    };
    case "weitereinbringung": {
      const titel = "Die Holding bringt Anteile an der GmbH in eine weitere Gesellschaft ein";
      const bedingungen = [s.zumBuchwert, s.gegenNeueAnteile, s.gegenleistungInGrenzen];
      const quellen: Stelle[] = [GLEICHGESTELLT("2, 4 und 5"), ERLASS("Rn. 22.22, 22.23, 22.25 und 22.26")];
      if (s.in === "personengesellschaft") return { titel, urteil: "schaedlich", gewinn: gewinn(s.nennbetrag), aendertZuordnung: true, quellen, grund: "Die Ausnahme gilt nur für die Einbringung in eine Kapitalgesellschaft oder Genossenschaft." };
      if (bedingungen.includes("nein")) return { titel, urteil: "schaedlich", gewinn: gewinn(s.nennbetrag), aendertZuordnung: true, quellen, grund: "Die Ausnahme verlangt den Buchwert, neue Anteile und höchstens die erlaubte Gegenleistung. Mindestens eines davon fehlt." };
      if (!alle(bedingungen, "ja")) return { titel, urteil: "vorher-klaeren", hoechstens: gewinn(s.nennbetrag), aendertZuordnung: true, quellen, grund: "Unschädlich nur mit Buchwert, neuen Anteilen und höchstens der erlaubten Gegenleistung. Das ist noch nicht alles klar." };
      return {
        titel, urteil: "unschaedlich", aendertZuordnung: true, quellen, grund: "Die Einbringung zum Buchwert gegen neue Anteile ist erlaubt, wenn der Gründer das nachweist.",
        folgen: [
          "Die alte Sperrfrist läuft weiter. Sie gilt jetzt auch für die neuen Anteile, die die Holding bekommt. Nachzuweisen ist beides.",
          "Verkauft später eine der Gesellschaften in der Kette, trifft die Steuer wieder den Gründer.",
        ],
      };
    }
    case "liquidation": return s.wer === "gesellschaft"
      ? { titel: "Die GmbH wird aufgelöst", urteil: "schaedlich", gewinn: gewinn(), aendertZuordnung: true, grund: "Auflösung und Abwicklung stehen einem Verkauf gleich. Es zählt der Tag, an dem das restliche Vermögen verteilt wird.", quellen: [GLEICHGESTELLT("3"), ERLASS("Rn. 22.24")] }
      : { titel: "Die Holding wird aufgelöst", urteil: "vorher-klaeren", hoechstens: gewinn(), aendertZuordnung: true, grund: "Dabei gehen die GmbH-Anteile an den Gründer oder werden verkauft. Ein Verkauf ist schädlich. Für die Verteilung an den Gründer haben wir keine eindeutige amtliche Aussage gefunden.", quellen: [["umwstg22", "Abs. 2 Satz 1 und Abs. 6"], ERLASS("Rn. 22.24 und 22.41")] };
    case "gewinnausschuettung": {
      const titel = "Die GmbH schüttet Gewinn an die Holding aus";
      const quellen: Stelle[] = [GLEICHGESTELLT("3"), ERLASS("Rn. 22.24"), ["kstg27", "Abs. 1 Satz 3"]];
      return s.ausEinlagekonto === "nein"
        ? { titel, urteil: "unschaedlich", quellen, grund: "Schädlich können nur Zahlungen aus dem steuerlichen Einlagekonto sein, nicht ausgeschütteter Gewinn.", folgen: ["Vor jeder Ausschüttung prüfen: Ist sie höher als der ausschüttbare Gewinn vom Ende des Vorjahres, kommt der Rest automatisch aus dem Einlagekonto."] }
        : { titel, urteil: "vorher-klaeren", hoechstens: ausEinlagen(direkt.reserven ?? 0), quellen, grund: s.ausEinlagekonto === "ja" ? "Ein Teil kommt aus dem Einlagekonto. Trag dafür den Schritt „einlagenrueckgewaehr“ mit Betrag und Buchwert ein." : "Es ist offen, ob Geld aus dem steuerlichen Einlagekonto fließt. Das zeigen der letzte Bescheid über das Einlagekonto und der ausschüttbare Gewinn." };
    }
    case "einlagenrueckgewaehr": {
      const titel = "Die GmbH zahlt Einlagen oder herabgesetztes Kapital an die Holding zurück";
      const quellen: Stelle[] = [GLEICHGESTELLT("3"), ERLASS("Rn. 22.24"), ["kstg27", "Abs. 1"]];
      const streit = "Diese Grenze steht nur im Erlass der Finanzverwaltung, nicht im Gesetz.";
      const eingebracht = verbleibend(t, s.am);
      const aufEingebrachte = anteil(s.betrag, eingebracht, s.nennbetragHolding);
      const nurTeil = eingebracht === s.nennbetragHolding ? [] : [`Auf die eingebrachten Anteile entfallen ${alsText(aufEingebrachte)} der Zahlung, nach dem Nennbetrag (${alsText(eingebracht)} von ${alsText(s.nennbetragHolding)}).`];
      const zuViel = aufEingebrachte - s.buchwertVorher;
      const hoechstens = ausEinlagen(aufEingebrachte);
      return zuViel > 0
        ? { titel, urteil: "schaedlich", gewinn: ausEinlagen(zuViel), hoechstens, quellen, grund: `Die Zahlung aus dem Einlagekonto ist um ${alsText(zuViel)} höher als der Buchwert der eingebrachten Anteile. Dieser Teil gilt als Einbringungsgewinn, höchstens aber der ganze.`, folgen: [...nurTeil, streit, "Spätere Zahlungen treffen auf einen kleineren Buchwert. Trag sie einzeln ein."] }
        : { titel, urteil: "vorher-klaeren", hoechstens, quellen, grund: `Nach dem Erlass ist das unschädlich, weil die Zahlung den Buchwert der eingebrachten Anteile (${alsText(s.buchwertVorher)}) nicht übersteigt. ${streit}`, folgen: [...nurTeil, "Der Buchwert sinkt um die Zahlung. Die nächste kann schädlich sein."] };
    }
    case "verschmelzung": {
      if (s.wie === "gesellschaft-auf-holding") return {
        titel: "Die GmbH wird auf die Holding verschmolzen", urteil: "schaedlich", gewinn: gewinn(), aendertZuordnung: true,
        grund: "Die eingebrachten Anteile gehen dabei unter. Das gilt als Verkauf, auch wenn niemand Geld bekommt. Eine Ausnahme aus Billigkeit schließt der Erlass aus.",
        quellen: [["bfhVerschmelzung", "zu § 22 Abs. 1 UmwStG"], ERLASS("Rn. 22.23, Beispiel 3")],
      };
      const eigene = s.wie === "andere-auf-gesellschaft" || s.wie === "andere-auf-holding";
      return {
        titel: { "gesellschaft-auf-andere": "Die GmbH wird auf eine andere Gesellschaft verschmolzen", "holding-auf-andere": "Die Holding wird auf eine andere Gesellschaft verschmolzen", "andere-auf-gesellschaft": "Eine andere Gesellschaft wird auf die GmbH verschmolzen", "andere-auf-holding": "Eine andere Gesellschaft wird auf die Holding verschmolzen", unklar: "Verschmelzung, Richtung noch offen" }[s.wie],
        urteil: "vorher-klaeren", hoechstens: eigene ? null : gewinn(), aendertZuordnung: true, quellen: eigene ? [["umwstg22", "Abs. 7"], ERLASS("Rn. 22.23 und 22.43")] : [ERLASS("Rn. 22.23"), ["bfhVerschmelzung", "zu § 22 Abs. 1 UmwStG"]],
        grund: eigene ? "Die Holding behält ihre Anteile, aber Wert kann auf andere Anteile übergehen. Dann gilt die Sperrfrist auch für diese."
          : "Verschmelzungen gelten grundsätzlich als Verkauf. Das Finanzamt kann auf gemeinsamen Antrag darauf verzichten, wenn enge Bedingungen erfüllt sind. Das muss vorher geklärt sein.",
      };
    }
    case "formwechsel": {
      const titel = `Die ${s.wer === "holding" ? "Holding" : "GmbH"} wechselt die Rechtsform`;
      return s.in === "personengesellschaft"
        ? { titel, urteil: "schaedlich", gewinn: gewinn(), aendertZuordnung: true, grund: "Der Wechsel in eine Personengesellschaft gilt als Verkauf der eingebrachten Anteile.", quellen: [...(s.wer === "gesellschaft" ? [["bfhFormwechsel"] as const] : []), ERLASS("Rn. 22.23")] }
        : { titel, urteil: "vorher-klaeren", hoechstens: gewinn(), grund: "Für den Wechsel in eine andere Kapitalgesellschaft, z. B. eine AG, haben wir keine eindeutige amtliche Aussage gefunden.", quellen: [ERLASS("Rn. 22.23")] };
    }
    case "spaltung": return {
      titel: s.wer === "gesellschaft" ? "Die GmbH wird aufgespalten oder spaltet einen Teil ab" : "Die Holding wird aufgespalten oder spaltet einen Teil ab",
      urteil: "vorher-klaeren", hoechstens: gewinn(), aendertZuordnung: true, quellen: [ERLASS("Rn. 22.23")],
      grund: "Auch Spaltungen gelten grundsätzlich als Verkauf. Das Finanzamt kann auf gemeinsamen Antrag darauf verzichten, wenn enge Bedingungen erfüllt sind. Trennen sich dabei Gesellschafter voneinander, geht das nicht.",
      folgen: ["Gibt die Holding GmbH-Anteile gegen neue Anteile an eine andere Gesellschaft weiter, z. B. bei einer Ausgliederung, trag „weitereinbringung“ ein."],
    };
    case "loeschung": return {
      titel: `Die ${s.wer === "gesellschaft" ? "GmbH" : "Holding"} wird wegen Vermögenslosigkeit gelöscht`,
      urteil: "vorher-klaeren", hoechstens: gewinn(), aendertZuordnung: true, quellen: [["gmbhg60", "Abs. 1 Nr. 7"], GLEICHGESTELLT("3"), ERLASS("Rn. 22.24")],
      grund: s.wer === "gesellschaft"
        ? "Die Löschung löst die GmbH auf. Auflösung und Abwicklung stehen einem Verkauf gleich. Ob das auch gilt, wenn nichts mehr zu verteilen ist, sagt keine amtliche Quelle, die wir gefunden haben."
        : "Wer GmbH-Anteile hält, ist nicht ohne Vermögen, solange sie etwas wert sind. Klär vor der Löschung, was mit den Anteilen passiert. Ihr Verkauf wäre schädlich.",
      folgen: ["Dass die Anteile heute nichts mehr wert sind, hilft nicht: Es zählt ihr Wert am Tag der Einbringung.", "Schick die Nachweise weiter, bis das geklärt ist."],
    };
    case "insolvenz": if (s.verfahren !== "eroeffnet") return {
      titel: `Insolvenz der ${s.wer === "gesellschaft" ? "GmbH" : "Holding"}, ${s.verfahren === "unklar" ? "Stand des Verfahrens offen" : "Eröffnung mangels Masse abgelehnt"}`,
      urteil: "vorher-klaeren", hoechstens: gewinn(), aendertZuordnung: true, quellen: [["gmbhg60", "Abs. 1 Nr. 5"], GLEICHGESTELLT("3"), ERLASS("Rn. 22.24")],
      grund: `${s.verfahren === "unklar" ? "Es kommt darauf an, ob das Gericht das Verfahren eröffnet. " : ""}Lehnt das Gericht das Verfahren mangels Masse ab, ist die Gesellschaft aufgelöst. Der Erlass nimmt nur das eröffnete Verfahren aus. Zur Ablehnung haben wir keine amtliche Aussage gefunden.`,
      folgen: ["Schick die Nachweise weiter, bis das geklärt ist."],
    };
      return s.wer === "gesellschaft"
      ? { titel: "Über die GmbH wird ein Insolvenzverfahren eröffnet", urteil: "unschaedlich", grund: "Das Verfahren selbst ist keine Abwicklung in diesem Sinn.", folgen: ["Die Nachweise bleiben Pflicht. Verkauft die Holding ihre Anteile, z. B. an einen Retter, ist das schädlich.", "Wird die GmbH danach abgewickelt oder gelöscht, ist das ein eigener Schritt. Prüf ihn mit „liquidation“ oder „loeschung“."], quellen: [ERLASS("Rn. 22.24")] }
      : { titel: "Über die Holding wird ein Insolvenzverfahren eröffnet", urteil: "vorher-klaeren", hoechstens: gewinn(), grund: "Verkauft der Insolvenzverwalter die GmbH-Anteile, ist das ein Verkauf durch die Holding. Die Steuer träfe den Gründer.", folgen: ["Die Nachweise bleiben Pflicht."], quellen: [["umwstg22", "Abs. 2 Satz 1"], ERLASS("Rn. 22.24")] };
    case "kapitalerhoehung": {
      const titel = "Die GmbH nimmt neue Investoren auf";
      if (s.holdingVerkauftRechteOderAnteile === "ja") return {
        titel, urteil: "schaedlich", aendertZuordnung: true, grund: "Die Holding verkauft dabei Anteile oder ihr Recht auf neue Anteile. Beides ist ein Verkauf.",
        folgen: ["Für verkaufte Anteile trag zusätzlich „verkauf-gesellschaft“ mit dem Nennbetrag ein, dann rechnet das Programm. Verkaufte Bezugsrechte rechnet es nicht."],
        quellen: [["umwstg22", "Abs. 2 Satz 1"], ERLASS("Rn. 22.45")],
      };
      if (s.holdingVerkauftRechteOderAnteile === "nein" && s.neueZahlenVollenWert === "ja") return {
        titel, urteil: "unschaedlich", grund: "Die GmbH gibt neue Anteile zum vollen Wert aus. Die Holding verkauft nichts, und es geht kein Wert auf andere über.",
        folgen: [WANDELDARLEHEN, "Sinkt die Holding dabei unter die Mehrheit, schadet das nicht: Sie braucht die Mehrheit nur direkt nach der Einbringung."],
        quellen: [["umwstg22", "Abs. 2 Satz 1 und Abs. 7"], ["umwstg21", "Abs. 1 Satz 2 Nr. 1"], ERLASS("Rn. 22.43")],
      };
      return { titel, urteil: "vorher-klaeren", folgen: [WANDELDARLEHEN], hoechstens: s.holdingVerkauftRechteOderAnteile === "unklar" ? gewinn() : null, grund: "Zahlen die Neuen weniger als den vollen Wert, geht Wert auf ihre Anteile über. Dann gilt die Sperrfrist auch für diese Anteile, und ihre Inhaber müssen ebenfalls nachweisen.", quellen: [["umwstg22", "Abs. 7"], ERLASS("Rn. 22.28 und 22.43 bis 22.45")] };
    }
    case "kapitalerhoehung-holding": {
      const titel = "Die Holding nimmt neue Investoren auf";
      const quellen: Stelle[] = [["umwstg22", "Abs. 2 Satz 1 und Abs. 7"], ERLASS("Rn. 22.43")];
      const wert = "Zahlen die Neuen weniger als den vollen Wert, geht Wert vom Gründer auf sie über. Dann kann die Sperrfrist auch für ihre Anteile gelten.";
      const verkauf = `${s.gruenderVerkauftRechteOderAnteile === "ja" ? "Der Gründer verkauft dabei Anteile oder sein Recht auf neue. Das" : "Es ist offen, ob der Gründer dabei Anteile oder sein Recht auf neue verkauft. Dann"} ist ${s.gruenderVerkauftRechteOderAnteile === "ja" ? "" : "das "}ein Verkauf von Holding-Anteilen. Trag dafür „verkauf-holding“ ein.`;
      return s.gruenderVerkauftRechteOderAnteile === "nein" && s.neueZahlenVollenWert === "ja"
        ? { titel, urteil: "unschaedlich", quellen, grund: "Die Holding gibt neue Anteile zum vollen Wert aus. Sie behält die GmbH-Anteile, und es geht kein Wert auf andere über.", folgen: [WANDELDARLEHEN] }
        : { titel, urteil: "vorher-klaeren", quellen, grund: [...(s.neueZahlenVollenWert === "ja" ? [] : [wert]), ...(s.gruenderVerkauftRechteOderAnteile === "nein" ? [] : [verkauf])].join(" "), folgen: [WANDELDARLEHEN] };
    }
    case "kapitalerhoehung-aus-ruecklagen": return {
      titel: "Die GmbH erhöht ihr Stammkapital aus eigenen Rücklagen", urteil: "unschaedlich", quellen: [ERLASS("Rn. 22.46")],
      grund: "Niemand zahlt etwas ein, und die Holding gibt nichts ab. Die neuen Anteile, die auf die eingebrachten entfallen, sind aber mitgesperrt.",
      folgen: ["Der Nachweis gilt auch für die neuen Anteile. Der Brief nennt sie als „darauf beruhende Anteile“.", "Danach passen die Nennbeträge dieser Datei nicht mehr zu einem Teilverkauf."],
    };
    case "darlehensverzicht": return {
      titel: `Jemand verzichtet auf ein Darlehen an die ${s.wer === "gesellschaft" ? "GmbH" : "Holding"}`, urteil: "vorher-klaeren", quellen: [["umwstg22", "Abs. 2 Satz 1 und Abs. 7"], ERLASS("Rn. 22.43")],
      grund: "Der Verzicht ist kein Verkauf der Anteile. § 22 UmwStG nennt ihn nicht, und eine ausdrückliche amtliche Aussage haben wir nicht gefunden. Sind noch andere beteiligt, kann Wert auf ihre Anteile übergehen.",
      folgen: ["Andere Steuern können sofort anfallen, z. B. wenn das Darlehen nicht mehr voll werthaltig ist. Das prüft das Programm nicht."],
    };
    case "verpfaendung": return {
      titel: `Anteile an der ${s.wer === "gesellschaft" ? "GmbH" : "Holding"} werden verpfändet`, urteil: "vorher-klaeren", hoechstens: s.wer === "gesellschaft" ? gewinn() : null, quellen: [["umwstg22", "Abs. 2 Satz 1"], ERLASS("Rn. 22.30")],
      grund: `Solange die Anteile wirtschaftlich beim Inhaber bleiben, ist ein Pfandrecht kein Verkauf. Eine ausdrückliche amtliche Aussage dazu haben wir nicht gefunden. ${s.wer === "gesellschaft" ? "Verwertet die Bank das Pfand, verkauft sie Anteile der Holding. Das wäre schädlich." : "Verwertet die Bank das Pfand, ist das ein Verkauf der Holding-Anteile durch den Gründer."}`,
      folgen: ["Lass im Pfandvertrag prüfen, wem Stimmrechte, Gewinne und Wertzuwachs zustehen."],
    };
    case "anderer-schritt": return {
      titel: s.text, urteil: "vorher-klaeren", hoechstens: gewinn(), aendertZuordnung: true, quellen: [["umwstg22", "Abs. 2 und 7"], ERLASS("Rn. 22.12 bis 22.46")],
      grund: "Diesen Schritt kennt das Programm nicht. Klär ihn mit einer Steuerberatung, bevor jemand unterschreibt.",
    };
    case "umzug": {
      if (s.wer === "holding") {
        const titel = "Die Holding zieht um";
        if (s.wohin === "inland") return { titel, urteil: "unschaedlich", grund: "Sitz und Leitung bleiben in Deutschland.", quellen: [["umwstg1", "Abs. 4 Satz 1 Nr. 1"]] };
        if (s.wohin === "drittstaat") return { titel, urteil: "schaedlich", gewinn: gewinn(), grund: "Sitz und Ort der Leitung müssen in der EU oder im EWR bleiben.", folgen: ["Dazu kann die Holding selbst ihre stillen Reserven versteuern müssen (§ 12 KStG)."], quellen: [["umwstg22", "Abs. 2 Satz 6 Halbsatz 2"], ["umwstg1", "Abs. 4 Satz 1 Nr. 1"], ERLASS("Rn. 22.27")] };
        return { titel, urteil: "vorher-klaeren", hoechstens: gewinn(), grund: "Innerhalb der EU und des EWR löst der Umzug die Sperrfrist nicht aus. Verliert Deutschland aber das Recht, die Anteile zu besteuern, gilt das bei der Holding als Verkauf.", quellen: [["umwstg22", "Abs. 2 Satz 6 Halbsatz 2"], ["kstg12", "Abs. 1"]] };
      }
      const titel = "Der Gründer zieht um";
      if (s.wohin === "inland") return { titel, urteil: "unschaedlich", grund: "Ein Umzug in Deutschland ändert an der Sperrfrist nichts.", folgen: ["Der Nachweis geht an das Finanzamt, das jetzt für den Gründer zuständig ist."], quellen: [ERLASS("Rn. 22.29")] };
      return {
        titel, urteil: "vorher-klaeren", hoechstens: s.wohin === "eu-ewr" ? null : gewinn(), grund: "Beim Wegzug kann Deutschland den Wertzuwachs der Holding-Anteile besteuern, als wären sie verkauft.",
        folgen: ["Was das kosten kann, rechnet der Befehl „wegzug“ mit deinem eigenen Wert, siehe docs/wegzugsdatei.md.", "Leitet der Gründer die Holding aus einem Land außerhalb von EU und EWR, kann der Ort der Leitung mit umziehen. Das ist schädlich.", "Der Nachweis geht weiter an das Finanzamt, das § 6 Abs. 5 AStG nennt."],
        quellen: [["astg6", "Abs. 1"], ["umwstg22", "Abs. 2 Satz 5"], ERLASS("Rn. 22.17, 22.27 und 22.29")],
      };
    }
  }
}

interface Geprueft {
  pruefung: Schrittpruefung;
  danach: Bestand;
}

/** Was nimmt der Schritt aus dem Bestand? Unklares verschiebt nur, damit ein späterer sicherer Schritt den Wertzuwachs noch ganz erfasst. */
function nachSchritt(s: Schritt, b: Befund, { direkt, weitergegeben }: Bestand, jahre: number, wissen: Wissen): { danach: Bestand; ausgeloestCent: Cent } {
  const rechnet = b.gewinn !== undefined;
  if (rechnet && s.art === "einlagenrueckgewaehr") return { danach: { direkt: ohne(direkt, { nennbetrag: 0, reserven: b.gewinn?.vorAbbauCent ?? null }), weitergegeben }, ausgeloestCent: 0 };
  if ("nennbetrag" in s) {
    const nennbetrag = Math.min(s.nennbetrag, direkt.nennbetrag);
    const teil: Gesperrt = { nennbetrag, reserven: einbringungsgewinn(direkt, nennbetrag, jahre, wissen)?.vorAbbauCent ?? null };
    return { danach: { direkt: ohne(direkt, teil), weitergegeben: rechnet ? weitergegeben : zusammen(weitergegeben, teil) }, ausgeloestCent: rechnet ? nennbetrag : 0 };
  }
  return rechnet
    ? { danach: { direkt: LEER(direkt), weitergegeben: LEER(weitergegeben) }, ausgeloestCent: direkt.nennbetrag + weitergegeben.nennbetrag }
    : { danach: { direkt, weitergegeben }, ausgeloestCent: 0 };
}

function pruefeSchritt(s: Schritt, t: Anteilstausch, bestand: Bestand, frist: Sperrfrist, heute: Tag, wissen: Wissen): Geprueft {
  const b = befund(s, t, bestand, wissen);
  const kopf = { art: s.art, titel: b.titel, am: s.am, geplant: s.am > heute, aendertZuordnung: b.aendertZuordnung ?? false, ausgeloestCent: 0, hoechstens: null, entfaelltMitNachweis: null };
  if (s.am <= frist.ende) {
    const { danach, ausgeloestCent } = nachSchritt(s, b, bestand, abgelaufeneJahre(t.einbringung.uebergang, s.am, wissen), wissen);
    const frueherVersteuert = (gesperrt(t.einbringung, wissen).reserven ?? 0) > 0 && b.gewinn?.vorAbbauCent === 0;
    const wert = [
      ...(b.gewinn === null ? [KEINE_RECHNUNG] : []),
      ...(b.gewinn !== undefined && (frueherVersteuert || bestand.direkt.nennbetrag + bestand.weitergegeben.nennbetrag === 0) ? ["Für den ganzen Wertzuwachs dieser Anteile wurde die Steuer schon durch einen früheren Schritt ausgelöst. Hier kommt keine dazu."] : []),
    ];
    return { danach, pruefung: { ...kopf, urteil: b.urteil, grund: b.grund, folgen: [...(b.folgen ?? []), ...wert], quellen: b.quellen.map(([q, stelle]) => fundstelle(wissen, q, stelle)), gewinn: b.gewinn ?? null, hoechstens: b.hoechstens ?? null, ausgeloestCent } };
  }
  const andere = "Andere Steuern, z. B. auf den Verkaufsgewinn oder beim Wegzug, prüft das Programm hier nicht.";
  if (s.am < frist.sicherFreiAb && b.urteil !== "unschaedlich") return { danach: bestand, pruefung: {
    ...kopf, urteil: "vorher-klaeren", gewinn: null, quellen: [fundstelle(wissen, "umwstg22", "Abs. 2 Satz 1"), fundstelle(wissen, "ao108", "Abs. 3")],
    grund: `Die Sperrfrist endet am ${tagAlsText(frist.ende)}, das ist kein Werktag. Ob sie sich auf den nächsten Werktag verlängert, ist nicht eindeutig.`, folgen: [`Sicher ist ein Tag ab dem ${tagAlsText(frist.sicherFreiAb)}.`],
  } };
  return { danach: bestand, pruefung: {
    ...kopf, urteil: "unschaedlich", gewinn: null, quellen: [fundstelle(wissen, "umwstg22", "Abs. 2 Satz 1"), fundstelle(wissen, "bgb188", "Abs. 2")],
    grund: `Die Sperrfrist ist am ${tagAlsText(frist.ende)} abgelaufen.`, folgen: ["Es zählt der Tag, an dem die Anteile wirtschaftlich übergehen. Gab es vorher schon einen Vertrag oder eine Option, vorher klären.", andere],
  } };
}

export interface Schrittfolge {
  schritte: Schrittpruefung[];
  /** Was am Ende dieses Tages noch gesperrt ist. Nur was schon passiert ist, zählt. */
  nochGesperrt: (am: Tag) => Gesperrt;
}

/** Nach Datum. Was ein früherer Schritt schon versteuert hat, zählt bei späteren nicht noch einmal. */
export function pruefeSchritte(t: Anteilstausch, frist: Sperrfrist, heute: Tag, wissen: Wissen): Schrittfolge {
  const anfang = gesperrt(t.einbringung, wissen);
  let bestand: Bestand = { direkt: anfang, weitergegeben: LEER(anfang) };
  const geprueft = [...t.schritte].sort((a, b) => (a.am < b.am ? -1 : a.am > b.am ? 1 : 0)).map((s) => {
    const p = pruefeSchritt(s, t, bestand, frist, heute, wissen);
    bestand = p.danach;
    return p;
  });
  return {
    schritte: geprueft.map((p) => p.pruefung),
    nochGesperrt: (am) => {
      const letzter = geprueft.findLast((p) => !p.pruefung.geplant && p.pruefung.am <= am);
      return letzter ? zusammen(letzter.danach.direkt, letzter.danach.weitergegeben) : anfang;
    },
  };
}
