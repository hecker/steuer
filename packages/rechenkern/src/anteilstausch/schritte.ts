/** Prüft einzelne Schritte: Lösen sie die rückwirkende Steuer nach § 22 Abs. 2 UmwStG aus? */
import { type Tag, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import type { Anteilstausch, Antwort, Schritt } from "./format.ts";
import { type Einbringungsgewinn, einbringungsgewinn, gewinnAusEinlagen } from "./gewinn.ts";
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
  aendertZuordnung?: boolean;
}

const ERLASS = (stelle: string): Stelle => ["erlass", stelle];
const GLEICHGESTELLT = (nr: string): Stelle => ["umwstg22", `Abs. 2 Satz 6 mit Abs. 1 Satz 6 Nr. ${nr}`];
const PFLICHT_GEHT_UEBER = "Der jährliche Nachweis bleibt Pflicht. Ihn schuldet jetzt der neue Inhaber für seinen Teil. Sagt es ihm schriftlich.";
const alle = (antworten: readonly Antwort[], was: Antwort): boolean => antworten.every((a) => a === was);

function befund(s: Schritt, t: Anteilstausch, wissen: Wissen): Befund {
  const e = t.einbringung;
  const jahre = abgelaufeneJahre(e.uebergang, s.am, wissen);
  const gewinn = (nennbetrag: Cent = e.nennbetrag) => einbringungsgewinn(e, nennbetrag, jahre, wissen);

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
      const titel = s.art === "erbfall" ? "Anteile an der Holding werden vererbt" : "Der Gründer verschenkt Anteile an der Holding";
      if (s.an === "person-inland") return {
        titel, urteil: "unschaedlich", aendertZuordnung: true, folgen: [PFLICHT_GEHT_UEBER, "Erbschaft- und Schenkungsteuer prüft das Programm nicht."],
        grund: "Wer die Anteile ohne Gegenleistung bekommt, tritt an die Stelle des Gründers. Die Sperrfrist läuft weiter.",
        quellen: [["umwstg22", "Abs. 6"], ERLASS("Rn. 22.28 und 22.41"), ...(s.art === "erbfall" ? [["bfhErbfall", "zu § 22 Abs. 1 UmwStG"] as const] : [])],
      };
      return {
        titel, urteil: "vorher-klaeren", aendertZuordnung: true, folgen: [PFLICHT_GEHT_UEBER],
        grund: s.an === "person-ausland" ? "Gehen Anteile an jemanden im Ausland, kann das wie ein Verkauf besteuert werden."
          : s.an === "unklar" ? "Es kommt darauf an, wer die Anteile bekommt und wo die Person oder Gesellschaft sitzt."
            : "Für Anteile an der Holding, die an eine Gesellschaft oder Stiftung gehen, nennt das Gesetz beim Anteilstausch keine klare Folge.",
        quellen: [["umwstg22", "Abs. 2 Satz 5 und Abs. 6"], ERLASS("Rn. 22.41"), ...(s.an === "gesellschaft-oder-stiftung" ? [] : [["astg6", "Abs. 1"] as const])],
      };
    }
    case "schenkung-gesellschaft": return {
      titel: "Die Holding gibt Anteile an der GmbH ohne Gegenleistung ab", aendertZuordnung: true,
      ...(s.an === "kapitalgesellschaft"
        ? { urteil: "schaedlich" as const, gewinn: gewinn(s.nennbetrag), grund: "Die Abgabe ohne Gegenleistung an eine Kapitalgesellschaft steht einem Verkauf gleich.", quellen: [GLEICHGESTELLT("1"), ERLASS("Rn. 22.20")] }
        : {
          urteil: "vorher-klaeren" as const, quellen: [["umwstg22", "Abs. 6"], ERLASS("Rn. 22.41")] satisfies Stelle[],
          grund: "Geschenke einer GmbH an ihren Gesellschafter oder ihm nahe Menschen gelten meist als verdeckte Ausschüttung. Der Einbringungsgewinn II muss dann nicht entstehen, andere Steuern aber schon.",
        }),
    };
    case "weitereinbringung": {
      const titel = "Die Holding bringt Anteile an der GmbH in eine weitere Gesellschaft ein";
      const bedingungen = [s.zumBuchwert, s.gegenNeueAnteile, s.gegenleistungInGrenzen];
      const quellen: Stelle[] = [GLEICHGESTELLT("2, 4 und 5"), ERLASS("Rn. 22.22, 22.23, 22.25 und 22.26")];
      if (s.in === "personengesellschaft") return { titel, urteil: "schaedlich", gewinn: gewinn(s.nennbetrag), aendertZuordnung: true, quellen, grund: "Die Ausnahme gilt nur für die Einbringung in eine Kapitalgesellschaft oder Genossenschaft." };
      if (bedingungen.includes("nein")) return { titel, urteil: "schaedlich", gewinn: gewinn(s.nennbetrag), aendertZuordnung: true, quellen, grund: "Die Ausnahme verlangt den Buchwert, neue Anteile und höchstens die erlaubte Gegenleistung. Mindestens eines davon fehlt." };
      if (!alle(bedingungen, "ja")) return { titel, urteil: "vorher-klaeren", aendertZuordnung: true, quellen, grund: "Unschädlich nur mit Buchwert, neuen Anteilen und höchstens der erlaubten Gegenleistung. Das ist noch nicht alles klar." };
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
      : { titel: "Die Holding wird aufgelöst", urteil: "vorher-klaeren", aendertZuordnung: true, grund: "Dabei gehen die GmbH-Anteile an den Gründer oder werden verkauft. Ein Verkauf ist schädlich. Für die Verteilung an den Gründer haben wir keine eindeutige amtliche Aussage gefunden.", quellen: [["umwstg22", "Abs. 2 Satz 1 und Abs. 6"], ERLASS("Rn. 22.24 und 22.41")] };
    case "gewinnausschuettung": {
      const titel = "Die GmbH schüttet Gewinn an die Holding aus";
      const quellen: Stelle[] = [GLEICHGESTELLT("3"), ERLASS("Rn. 22.24"), ["kstg27", "Abs. 1 Satz 3"]];
      return s.ausEinlagekonto === "nein"
        ? { titel, urteil: "unschaedlich", quellen, grund: "Schädlich können nur Zahlungen aus dem steuerlichen Einlagekonto sein, nicht ausgeschütteter Gewinn.", folgen: ["Vor jeder Ausschüttung prüfen: Ist sie höher als der ausschüttbare Gewinn vom Ende des Vorjahres, kommt der Rest automatisch aus dem Einlagekonto."] }
        : { titel, urteil: "vorher-klaeren", quellen, grund: s.ausEinlagekonto === "ja" ? "Ein Teil kommt aus dem Einlagekonto. Trag dafür den Schritt „einlagenrueckgewaehr“ mit Betrag und Buchwert ein." : "Es ist offen, ob Geld aus dem steuerlichen Einlagekonto fließt. Das zeigen der letzte Bescheid über das Einlagekonto und der ausschüttbare Gewinn." };
    }
    case "einlagenrueckgewaehr": {
      const titel = "Die GmbH zahlt Einlagen oder herabgesetztes Kapital an die Holding zurück";
      const quellen: Stelle[] = [GLEICHGESTELLT("3"), ERLASS("Rn. 22.24"), ["kstg27", "Abs. 1"]];
      const streit = "Diese Grenze steht nur im Erlass der Finanzverwaltung, nicht im Gesetz.";
      const zuViel = s.betrag - s.buchwertVorher;
      return zuViel > 0
        ? { titel, urteil: "schaedlich", gewinn: gewinnAusEinlagen(e, s.betrag, s.buchwertVorher, jahre, wissen), quellen, grund: `Die Zahlung ist um ${alsText(zuViel)} höher als der Buchwert der eingebrachten Anteile. Dieser Teil gilt als Einbringungsgewinn, höchstens aber der ganze.`, folgen: [streit, "Spätere Zahlungen treffen auf einen kleineren Buchwert. Trag sie einzeln ein."] }
        : { titel, urteil: "vorher-klaeren", quellen, grund: `Nach dem Erlass ist das unschädlich, weil die Zahlung den Buchwert der eingebrachten Anteile (${alsText(s.buchwertVorher)}) nicht übersteigt. ${streit}`, folgen: ["Der Buchwert sinkt um die Zahlung. Die nächste kann schädlich sein."] };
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
        urteil: "vorher-klaeren", aendertZuordnung: true, quellen: eigene ? [["umwstg22", "Abs. 7"], ERLASS("Rn. 22.23 und 22.43")] : [ERLASS("Rn. 22.23"), ["bfhVerschmelzung", "zu § 22 Abs. 1 UmwStG"]],
        grund: eigene ? "Die Holding behält ihre Anteile, aber Wert kann auf andere Anteile übergehen. Dann gilt die Sperrfrist auch für diese."
          : "Verschmelzungen gelten grundsätzlich als Verkauf. Das Finanzamt kann auf gemeinsamen Antrag darauf verzichten, wenn enge Bedingungen erfüllt sind. Das muss vorher geklärt sein.",
      };
    }
    case "formwechsel": {
      const titel = `Die ${s.wer === "holding" ? "Holding" : "GmbH"} wechselt die Rechtsform`;
      return s.in === "personengesellschaft"
        ? { titel, urteil: "schaedlich", gewinn: gewinn(), aendertZuordnung: true, grund: "Der Wechsel in eine Personengesellschaft gilt als Verkauf der eingebrachten Anteile.", quellen: [...(s.wer === "gesellschaft" ? [["bfhFormwechsel"] as const] : []), ERLASS("Rn. 22.23")] }
        : { titel, urteil: "vorher-klaeren", grund: "Für den Wechsel in eine andere Kapitalgesellschaft, z. B. eine AG, haben wir keine eindeutige amtliche Aussage gefunden.", quellen: [ERLASS("Rn. 22.23")] };
    }
    case "insolvenz": return s.wer === "gesellschaft"
      ? { titel: "Über die GmbH wird ein Insolvenzverfahren eröffnet", urteil: "unschaedlich", grund: "Das Verfahren selbst ist keine Abwicklung in diesem Sinn.", folgen: ["Die Nachweise bleiben Pflicht. Verkauft die Holding ihre Anteile, z. B. an einen Retter, ist das schädlich."], quellen: [ERLASS("Rn. 22.24")] }
      : { titel: "Über die Holding wird ein Insolvenzverfahren eröffnet", urteil: "vorher-klaeren", grund: "Verkauft der Insolvenzverwalter die GmbH-Anteile, ist das ein Verkauf durch die Holding. Die Steuer träfe den Gründer.", folgen: ["Die Nachweise bleiben Pflicht."], quellen: [["umwstg22", "Abs. 2 Satz 1"], ERLASS("Rn. 22.24")] };
    case "kapitalerhoehung": {
      const titel = "Die GmbH nimmt neue Investoren auf";
      if (s.holdingVerkauftRechteOderAnteile === "ja") return {
        titel, urteil: "schaedlich", aendertZuordnung: true, grund: "Die Holding verkauft dabei Anteile oder ihr Recht auf neue Anteile. Beides ist ein Verkauf.",
        folgen: ["Für verkaufte Anteile trag zusätzlich „verkauf-gesellschaft“ mit dem Nennbetrag ein, dann rechnet das Programm. Verkaufte Bezugsrechte rechnet es nicht."],
        quellen: [["umwstg22", "Abs. 2 Satz 1"], ERLASS("Rn. 22.45")],
      };
      if (s.holdingVerkauftRechteOderAnteile === "nein" && s.neueZahlenVollenWert === "ja") return {
        titel, urteil: "unschaedlich", grund: "Die GmbH gibt neue Anteile zum vollen Wert aus. Die Holding verkauft nichts, und es geht kein Wert auf andere über.",
        folgen: ["Sinkt die Holding dabei unter die Mehrheit, schadet das nicht: Sie braucht die Mehrheit nur direkt nach der Einbringung."],
        quellen: [["umwstg22", "Abs. 2 Satz 1 und Abs. 7"], ["umwstg21", "Abs. 1 Satz 2 Nr. 1"], ERLASS("Rn. 22.43")],
      };
      return { titel, urteil: "vorher-klaeren", grund: "Zahlen die Neuen weniger als den vollen Wert, geht Wert auf ihre Anteile über. Dann gilt die Sperrfrist auch für diese Anteile, und ihre Inhaber müssen ebenfalls nachweisen.", quellen: [["umwstg22", "Abs. 7"], ERLASS("Rn. 22.28 und 22.43 bis 22.45")] };
    }
    case "umzug": {
      if (s.wer === "holding") {
        const titel = "Die Holding zieht um";
        if (s.wohin === "inland") return { titel, urteil: "unschaedlich", grund: "Sitz und Leitung bleiben in Deutschland.", quellen: [["umwstg1", "Abs. 4 Satz 1 Nr. 1"]] };
        if (s.wohin === "drittstaat") return { titel, urteil: "schaedlich", gewinn: gewinn(), grund: "Sitz und Ort der Leitung müssen in der EU oder im EWR bleiben.", folgen: ["Dazu kann die Holding selbst ihre stillen Reserven versteuern müssen (§ 12 KStG)."], quellen: [["umwstg22", "Abs. 2 Satz 6 Halbsatz 2"], ["umwstg1", "Abs. 4 Satz 1 Nr. 1"], ERLASS("Rn. 22.27")] };
        return { titel, urteil: "vorher-klaeren", grund: "Innerhalb der EU und des EWR löst der Umzug die Sperrfrist nicht aus. Verliert Deutschland aber das Recht, die Anteile zu besteuern, gilt das bei der Holding als Verkauf.", quellen: [["umwstg22", "Abs. 2 Satz 6 Halbsatz 2"], ["kstg12", "Abs. 1"]] };
      }
      const titel = "Der Gründer zieht um";
      if (s.wohin === "inland") return { titel, urteil: "unschaedlich", grund: "Ein Umzug in Deutschland ändert an der Sperrfrist nichts.", folgen: ["Der Nachweis geht an das Finanzamt, das jetzt für den Gründer zuständig ist."], quellen: [ERLASS("Rn. 22.29")] };
      return {
        titel, urteil: "vorher-klaeren", grund: "Beim Wegzug kann Deutschland den Wertzuwachs der Holding-Anteile besteuern, als wären sie verkauft.",
        folgen: ["Leitet der Gründer die Holding aus einem Land außerhalb von EU und EWR, kann der Ort der Leitung mit umziehen. Das ist schädlich.", "Der Nachweis geht weiter an das Finanzamt, das § 6 Abs. 5 AStG nennt."],
        quellen: [["astg6", "Abs. 1"], ["umwstg22", "Abs. 2 Satz 5"], ERLASS("Rn. 22.17, 22.27 und 22.29")],
      };
    }
  }
}

export function pruefeSchritt(s: Schritt, t: Anteilstausch, frist: Sperrfrist, heute: Tag, wissen: Wissen): Schrittpruefung {
  const b = befund(s, t, wissen);
  const kopf = { art: s.art, titel: b.titel, am: s.am, geplant: s.am > heute, aendertZuordnung: b.aendertZuordnung ?? false };
  if (s.am <= frist.ende) {
    const wert = b.urteil === "schaedlich" && b.gewinn === null ? ["Für die Rechnung fehlt der Wert der Anteile am Tag der Einbringung. Das Programm schätzt ihn nie."] : [];
    return { ...kopf, urteil: b.urteil, grund: b.grund, folgen: [...(b.folgen ?? []), ...wert], quellen: b.quellen.map(([q, stelle]) => fundstelle(wissen, q, stelle)), gewinn: b.gewinn ?? null };
  }
  const andere = "Andere Steuern, z. B. auf den Verkaufsgewinn oder beim Wegzug, prüft das Programm hier nicht.";
  if (s.am < frist.sicherFreiAb && b.urteil !== "unschaedlich") return {
    ...kopf, urteil: "vorher-klaeren", gewinn: null, quellen: [fundstelle(wissen, "umwstg22", "Abs. 2 Satz 1"), fundstelle(wissen, "ao108", "Abs. 3")],
    grund: `Die Sperrfrist endet am ${tagAlsText(frist.ende)}, das ist kein Werktag. Ob sie sich auf den nächsten Werktag verlängert, ist nicht eindeutig.`, folgen: [`Sicher ist ein Tag ab dem ${tagAlsText(frist.sicherFreiAb)}.`],
  };
  return {
    ...kopf, urteil: "unschaedlich", gewinn: null, quellen: [fundstelle(wissen, "umwstg22", "Abs. 2 Satz 1"), fundstelle(wissen, "bgb188", "Abs. 2")],
    grund: `Die Sperrfrist ist am ${tagAlsText(frist.ende)} abgelaufen.`, folgen: ["Es zählt der Tag, an dem die Anteile wirtschaftlich übergehen. Gab es vorher schon einen Vertrag oder eine Option, vorher klären.", andere],
  };
}
