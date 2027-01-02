/** Vorlagen: Antrag der GmbH und jährlicher Nachweis. Der Mensch prüft, ergänzt und sendet selbst. */
import type { Nachweisfrist } from "../anteilstausch/sperrfrist.ts";
import { type Tag, plusTage, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import type { Betriebseinbringung, Einbringungsdatei } from "./format.ts";

export interface Einbringungsschreiben {
  /** Antrag der GmbH auf den Buchwert. null: schon gestellt, oder die Vorlage passt nicht */
  antrag: string | null;
  nachweis: { stichtag: Tag; fruehestens: Tag; spaetestens: Tag; brief: string; bestaetigung: string } | null;
  weg: string[];
}

export function antragsschreiben(d: Einbringungsdatei, e: Betriebseinbringung, buchwert: Cent): string {
  const zurueck = e.stichtag < e.uebergangAm;
  return `An das Finanzamt [Finanzamt der GmbH]
Steuernummer: [Steuernummer der GmbH]
Absender: ${d.gesellschaft}, [Anschrift]
Datum: [Datum]

Antrag nach § 20 Abs. 2 Satz 2${zurueck ? " und Abs. 5 und 6" : ""} UmwStG

Sehr geehrte Damen und Herren,

${d.person} hat das Einzelunternehmen „${d.betrieb}“ gegen neue Anteile in die ${d.gesellschaft} eingebracht (Vertrag vom ${tagAlsText(e.vertragAm)}, Übergang am ${tagAlsText(e.uebergangAm)}).

Wir beantragen, das übernommene Betriebsvermögen einheitlich mit dem Buchwert anzusetzen. Er beträgt ${alsText(buchwert)}.${zurueck ? `

Wir beantragen außerdem, Einkommen und Vermögen so zu ermitteln, als wäre das Betriebsvermögen mit Ablauf des ${tagAlsText(e.stichtag)} übergegangen (steuerlicher Übertragungsstichtag).` : ""}

Die Bilanz zum ${tagAlsText(e.stichtag)} und der Vertrag liegen bei.

Mit freundlichen Grüßen

[Unterschrift der Geschäftsführung]
${d.gesellschaft}
`;
}

export function nachweisbrief(d: Einbringungsdatei, e: Betriebseinbringung, n: Nachweisfrist): NonNullable<Einbringungsschreiben["nachweis"]> {
  const zum = tagAlsText(n.stichtag);
  const neue = `neue Anteile an der ${d.gesellschaft} im Nennbetrag von zusammen ${alsText(e.neueAnteile)}`;
  const alte = `Anteile im Nennbetrag von zusammen ${alsText(e.alteAnteile)}`;
  return {
    stichtag: n.stichtag, fruehestens: plusTage(n.stichtag, 1), spaetestens: n.frist,
    brief: `An das Finanzamt [Finanzamt deiner Einkommensteuer]
Steuernummer: [deine Steuernummer]
Absender: ${d.person}, [Anschrift]
Datum: [Datum]

Nachweis nach § 22 Abs. 3 UmwStG zum Stichtag ${zum}

Sehr geehrte Damen und Herren,

zum ${tagAlsText(e.stichtag)} habe ich mein Einzelunternehmen „${d.betrieb}“ gegen neue Anteile in die ${d.gesellschaft} eingebracht (Sacheinlage, § 20 UmwStG). Erhalten habe ich ${neue}.${e.alteAnteile > 0 ? ` Schon vorher hatte ich ${alte}. Soweit stille Reserven auf sie übergegangen sind, gilt dieser Nachweis auch für sie (§ 22 Abs. 7 UmwStG).` : ""}

Mit Ablauf des ${zum} waren diese und alle darauf beruhenden Anteile unverändert mir zuzurechnen.

Als Nachweis füge ich bei:
1. Bestätigung der ${d.gesellschaft} über meine Stellung als Gesellschafter oder Gesellschafterin
2. Gesellschafterliste, Stand ${zum}

Bitte bestätigen Sie mir den Eingang.

Mit freundlichen Grüßen

[Unterschrift, wenn du den Brief mit der Post schickst]
${d.person}
`,
    bestaetigung: `Bestätigung der ${d.gesellschaft}
Steuernummer der GmbH: [Steuernummer]

Zur Vorlage beim Finanzamt von ${d.person}, Nachweis nach § 22 Abs. 3 UmwStG zum ${zum}

Mit Ablauf des ${zum} war ${d.person} Gesellschafter oder Gesellschafterin der ${d.gesellschaft} mit ${e.alteAnteile > 0 ? `Anteilen im Nennbetrag von zusammen ${alsText(e.neueAnteile + e.alteAnteile)}. Davon stammen ${alsText(e.neueAnteile)} aus der Einbringung vom ${tagAlsText(e.stichtag)}, ${alsText(e.alteAnteile)} bestanden schon vorher` : `Anteilen im Nennbetrag von zusammen ${alsText(e.neueAnteile)}`}.

[Ort, Datum, Unterschrift der Geschäftsführung]
`,
  };
}

export const WEG: readonly string[] = [
  "Prüf jeden Text und ersetz alles in eckigen Klammern. Lösch, was nicht stimmt.",
  "Den Antrag schickt die GmbH mit ihrem eigenen Zugang an ihr Finanzamt. Lass ihn vorher prüfen, er lässt sich nicht zurücknehmen.",
  "Den Nachweis schickst du mit deinem eigenen Zugang an dein Finanzamt, in „Mein ELSTER“ z. B. als „Sonstige Nachricht an das Finanzamt“.",
  "Speichere die Bestätigung über den Versand und trag den Tag in die Datei ein. Es zählt, wann das Schreiben ankommt.",
];
