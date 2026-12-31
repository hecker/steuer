/** Vorlage für den jährlichen Nachweis (§ 22 Abs. 3 UmwStG). Der Mensch prüft, ergänzt und sendet selbst. */
import { type Tag, plusTage, tagAlsText } from "../gemeinsam/datum.ts";
import { alsText } from "../gemeinsam/geld.ts";
import type { Anteilstausch } from "./format.ts";
import type { Schrittpruefung } from "./schritte.ts";
import type { Nachweisfrist } from "./sperrfrist.ts";

export interface Schreiben {
  stichtage: Tag[];
  /** Mindestens eine Frist ist vorbei */
  ueberfaellig: boolean;
  /** Vorher ist der Stichtag noch nicht vorbei und lässt sich nicht bestätigen. */
  fruehestens: Tag;
  spaetestens: Tag;
  /** Brief des Gründers an sein Finanzamt */
  brief: string;
  /** Anlage: Bestätigung der Holding */
  bestaetigung: string;
  weg: string[];
}

export const WEG_ELSTER: readonly string[] = [
  "Prüf beide Texte, ersetz alles in eckigen Klammern und lass die Holding die Bestätigung unterschreiben.",
  "Speichere die Bestätigung und die Gesellschafterliste der GmbH als PDF. Sie muss den Stand am Stichtag zeigen. Gab es zwischen mehreren Stichtagen eine neue Liste, häng jede an.",
  "Melde dich in „Mein ELSTER“ mit deinem eigenen Zugang an, nicht mit dem der Holding. Öffne unter den Formularen „Anträge und Nachrichten“ und dort „Sonstige Nachricht an das Finanzamt“.",
  "Wähl das Finanzamt und die Steuernummer deiner Einkommensteuer. Füg den Brief ein und häng die PDFs an.",
  "Prüf alles und sende es selbst. Speichere danach die Bestätigung, die „Mein ELSTER“ anzeigt, und trag den Tag bei „nachweise“ ein.",
  "Geht das Anhängen nicht oder ist die Frist nah: Frag beim Finanzamt nach. Es zählt, wann der Nachweis dort ankommt.",
];

/** null, wenn nichts mehr nachzuweisen ist. Ein Text, wenn die Vorlage nicht passt. */
export function nachweisschreiben(t: Anteilstausch, fristen: readonly Nachweisfrist[], schritte: readonly Schrittpruefung[], zumBuchwert: boolean, heute: Tag): Schreiben | string | null {
  const erreicht = fristen.filter((f) => ["fehlt", "faellig", "zu-frueh"].includes(f.stand));
  const naechster = fristen.find((f) => f.stand === "kuenftig");
  const dafuer = erreicht.length > 0 ? erreicht : naechster ? [naechster] : [];
  const [erster] = dafuer;
  const letzter = dafuer.at(-1);
  if (!erster || !letzter) return null;
  const stoert = schritte.find((s) => s.am <= heute && (s.aendertZuordnung || s.urteil !== "unschaedlich"));
  if (stoert) return `Seit der Einbringung ist etwas passiert: ${stoert.titel}, ${tagAlsText(stoert.am)}. Die Vorlage bestätigt, dass alles beim Alten ist, und passt deshalb nicht. Klär mit dem Finanzamt oder einer Steuerberatung, was jetzt nachzuweisen ist.`;

  const e = t.einbringung;
  const tage = dafuer.map((f) => tagAlsText(f.stichtag));
  const zum = `${tage.length > 1 ? "zu den Stichtagen" : "zum Stichtag"} ${tage.join(", ")}`;
  const ablauf = `Mit Ablauf des ${tage.join(" und mit Ablauf des ")}`;
  const anteile = `Geschäftsanteile an der ${t.gesellschaft} im Nennbetrag von zusammen ${alsText(e.nennbetrag)}`;
  return {
    stichtage: dafuer.map((f) => f.stichtag),
    ueberfaellig: erster.frist < heute,
    fruehestens: plusTage(letzter.stichtag, 1),
    spaetestens: erster.frist,
    brief: `An das Finanzamt [Finanzamt deiner Einkommensteuer]
Steuernummer: [deine Steuernummer]
Absender: ${t.gruender}, [Anschrift]
Datum: [Datum]

Nachweis nach § 22 Abs. 3 UmwStG ${zum}

Sehr geehrte Damen und Herren,

am ${tagAlsText(e.uebergang)} habe ich ${anteile} ${e.neueAnteile === "ja" ? "gegen neue Anteile" : "[gegen neue Anteile, nur wenn das stimmt]"}${zumBuchwert ? " zum Buchwert" : ""} in die ${t.holding} eingebracht (${e.neueAnteile === "ja" ? "Anteilstausch, § 21 UmwStG" : "[Anteilstausch, § 21 UmwStG, nur wenn das stimmt]"}, Notarvertrag vom ${tagAlsText(e.vertrag)}).

${ablauf} waren diese Anteile und alle darauf beruhenden Anteile unverändert der ${t.holding} als wirtschaftlicher Eigentümerin zuzurechnen. Ich bin weiterhin an der ${t.holding} beteiligt.

Als Nachweis füge ich bei:
1. Bestätigung der ${t.holding}
2. Gesellschafterliste der ${t.gesellschaft}, Stand ${tage.join(", ")}

Bitte bestätigen Sie mir den Eingang.

Mit freundlichen Grüßen

[Unterschrift, wenn du den Brief mit der Post schickst]
${t.gruender}
`,
    bestaetigung: `Bestätigung der ${t.holding}
Steuernummer der Holding: [Steuernummer]

Zur Vorlage beim Finanzamt von ${t.gruender}, Nachweis nach § 22 Abs. 3 UmwStG ${zum}

${ablauf} waren die ${anteile}, die ${t.gruender} am ${tagAlsText(e.uebergang)} eingebracht hat, und alle darauf beruhenden Anteile der ${t.holding} als wirtschaftlicher Eigentümerin zuzurechnen. Die ${t.holding} war ${tage.length > 1 ? "an diesen Tagen" : "an diesem Tag"} Gesellschafterin der ${t.gesellschaft}. ${t.gruender} war Gesellschafter oder Gesellschafterin der ${t.holding}.

[Ort, Datum, Unterschrift der Geschäftsführung]
`,
    weg: [...WEG_ELSTER],
  };
}
