/** Voraussetzungen für den Buchwert beim Anteilstausch (§ 21 Abs. 1 Satz 2 UmwStG) */
import { type Tag, tagAlsText } from "../gemeinsam/datum.ts";
import { alsText } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT } from "../holding/format.ts";
import type { Einbringung } from "./format.ts";
import { hoechsteGegenleistung } from "./gewinn.ts";
import { type Fundstelle, fundstelle } from "./quellen.ts";

export interface Voraussetzung {
  punkt: string;
  stand: "erfuellt" | "zum-teil" | "nicht-erfuellt" | "offen";
  text: string;
  quelle: Fundstelle;
}

export interface Buchwert {
  /** offen: Mindestens eine Angabe fehlt. nur-zum-teil: Die Gegenleistung ist zu hoch, es gilt ein Zwischenwert mit Sperrfrist. */
  ergebnis: "moeglich" | "nur-zum-teil" | "nicht-moeglich" | "offen";
  voraussetzungen: Voraussetzung[];
}

function antrag(e: Einbringung, heute: Tag): Pick<Voraussetzung, "stand" | "text"> {
  const { antragGestellt: gestellt, schlussbilanzAbgegeben: bilanz } = e;
  const frist = "Die Holding stellt ihn bei ihrem Finanzamt, spätestens mit der ersten Steuerbilanz, in der die Anteile stehen. Danach geht es nicht mehr.";
  if (gestellt === "unklar" || (bilanz === "unklar" && gestellt === null)) return { stand: "offen", text: `Nicht bekannt, ob und wann der Antrag gestellt wurde. Such den Brief oder frag die Steuerberatung. ${frist}` };
  if (gestellt === null) {
    if (bilanz !== null) return { stand: "nicht-erfuellt", text: `Die erste Steuerbilanz mit den Anteilen wurde am ${tagAlsText(bilanz)} abgegeben, ein Antrag fehlt. Ein späterer Antrag zählt nicht.` };
    return { stand: "offen", text: `${e.uebergang > heute ? "Der Antrag folgt nach der Einbringung" : "Der Antrag ist noch nicht gestellt"}. ${frist} Schick ihn schriftlich und heb den Beleg auf.` };
  }
  if (bilanz === "unklar") return { stand: "offen", text: `Antrag vom ${tagAlsText(gestellt)}. Nicht bekannt, ob die erste Steuerbilanz mit den Anteilen früher abgegeben wurde.` };
  if (bilanz !== null && gestellt > bilanz) return { stand: "nicht-erfuellt", text: `Der Antrag vom ${tagAlsText(gestellt)} kam nach der ersten Steuerbilanz mit den Anteilen (${tagAlsText(bilanz)}). Er zählt nicht.` };
  return { stand: "erfuellt", text: `Antrag vom ${tagAlsText(gestellt)}, rechtzeitig. Er lässt sich nicht mehr ändern.` };
}

export function pruefeBuchwert(e: Einbringung, heute: Tag, wissen: Wissen): Buchwert {
  const mehrheit = wissen.wert("mehrheit");
  const grenze = hoechsteGegenleistung(e.anschaffungskosten, wissen);
  const voraussetzungen: Voraussetzung[] = [
    {
      punkt: "Neue Anteile", quelle: fundstelle(wissen, "umwstg21", "Abs. 1 Satz 1"),
      ...(e.neueAnteile === "ja" ? { stand: "erfuellt", text: "Die Holding gibt dafür neue Anteile aus." }
        : e.neueAnteile === "nein" ? { stand: "nicht-erfuellt", text: "Ohne neue Anteile an der Holding ist es kein Anteilstausch. Eine reine Einlage oder ein Verkauf wird sofort besteuert. Kamen die Anteile als Aufgeld zu einer Bargründung oder Kapitalerhöhung dazu, reicht das aber (Erlass Rn. E 20.09): Dann „ja“ eintragen." }
          : { stand: "offen", text: "Nicht bekannt, ob die Holding neue Anteile ausgegeben hat. Das steht im Notarvertrag." }),
    },
    {
      punkt: "Mehrheit der Stimmen", quelle: fundstelle(wissen, "umwstg21", "Abs. 1 Satz 2 Nr. 1"),
      ...(e.stimmrechteDanach === "unklar" ? { stand: "offen", text: `Nicht bekannt, ob die Holding danach mehr als ${mehrheit} % der Stimmen hat. Das zeigen Gesellschafterliste und Gesellschaftsvertrag.` }
        : e.stimmrechteDanach > mehrheit * EIN_PROZENT ? { stand: "erfuellt", text: `Die Holding hat danach mehr als ${mehrheit} % der Stimmen.` }
          : { stand: "nicht-erfuellt", text: `Die Holding hat danach nicht mehr als ${mehrheit} % der Stimmen. Es zählt, was sie selbst hält, genau ${mehrheit} % reichen nicht. Bringen mehrere Gründer in einem gemeinsamen Vorgang ein, zählen ihre Anteile zusammen.` }),
    },
    { punkt: "Antrag auf den Buchwert", quelle: fundstelle(wissen, "erlass", "Rn. 20.21, 20.24 und 21.12"), ...antrag(e, heute) },
    {
      punkt: "Gegenleistung neben den Anteilen", quelle: fundstelle(wissen, "umwstg21", "Abs. 1 Satz 2 Nr. 2"),
      ...(e.sonstigeGegenleistung <= grenze
        ? { stand: "erfuellt", text: e.sonstigeGegenleistung === 0 ? `Keine. Erlaubt wären höchstens ${alsText(grenze)}.` : `${alsText(e.sonstigeGegenleistung)}, erlaubt sind höchstens ${alsText(grenze)}.` }
        : { stand: "zum-teil", text: `${alsText(e.sonstigeGegenleistung)} sind mehr als die erlaubten ${alsText(grenze)}. Nur ein Teil geht zum Buchwert über. Ein Teil des Gewinns ist sofort zu versteuern, für den Rest gelten Sperrfrist und Nachweis.` }),
    },
    {
      punkt: "Wert der Anteile", quelle: fundstelle(wissen, "erlass", "Rn. 21.09"),
      ...(e.gemeinerWert === null ? { stand: "offen", text: "Der Wert am Tag des Übergangs fehlt. Halt ihn jetzt fest, später ist er schwer zu belegen. Das Programm schätzt ihn nie." }
        : e.gemeinerWert < e.anschaffungskosten ? { stand: "nicht-erfuellt", text: "Der Wert liegt unter den Anschaffungskosten. Dann ist der niedrigere Wert anzusetzen, nicht der Buchwert." }
          : { stand: "erfuellt", text: `${alsText(e.gemeinerWert)} nach deiner Angabe, nicht weniger als die Anschaffungskosten.` }),
    },
  ];
  // Ein fehlender Wert macht den Buchwert nicht fraglich, es fehlt nur die Rechnung.
  const entscheidend = voraussetzungen.filter((v) => !(v.punkt === "Wert der Anteile" && v.stand === "offen"));
  const ergebnis = entscheidend.some((v) => v.stand === "nicht-erfuellt") ? "nicht-moeglich" : entscheidend.some((v) => v.stand === "offen") ? "offen" : entscheidend.some((v) => v.stand === "zum-teil") ? "nur-zum-teil" : "moeglich";
  return { ergebnis, voraussetzungen };
}

export const TYPISCHE_FEHLER: readonly string[] = [
  "Anteile in die Holding einlegen, ohne dass sie neue Anteile ausgibt.",
  "Den Antrag auf den Buchwert vergessen oder erst nach der Steuerbilanz stellen. Der Buchwert in der Handelsbilanz ersetzt ihn nicht.",
  "Rückwirkend einbringen wollen. Beim Anteilstausch zählt nur der Tag des wirklichen Übergangs.",
  "Neben den Anteilen ein zu hohes Darlehen oder Geld vereinbaren. Ein Teil wird sofort besteuert, die Sperrfrist gilt trotzdem.",
  "Den Wert am Tag der Einbringung nicht festhalten.",
  "Den Nachweis bis 31. Mai vergessen. Er geht an das Finanzamt des Gründers, der Antrag auf den Buchwert an das der Holding.",
];
