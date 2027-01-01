/** Termine vom Beschluss bis zur Löschung und die drei Wege nebeneinander */
import { type Fundstelle, fundstelle } from "../anteilstausch/quellen.ts";
import { jahrestag } from "../anteilstausch/sperrfrist.ts";
import { type Tag, jahrVon, keinWerktag, landesfeiertage, monatsende, naechsterWerktag, plusMonate, plusTage, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import type { Liquidation } from "./format.ts";
import { rechtsjahr } from "./steuern.ts";

export interface Termin { am: Tag; text: string; quelle: Fundstelle }

export interface Sperrjahr {
  ende: Tag;
  /** Ab hier darf verteilt werden */
  fruehestens: Tag;
  /** Warum das Ende auf keinen Werktag fällt, sonst null */
  keinWerktag: string | null;
  sicherAb: Tag;
}

export function sperrjahr(aufruf: Tag, wissen: Wissen): Sperrjahr {
  const ende = jahrestag(aufruf, wissen.wert("sperrjahr"));
  const landesfeiertag = landesfeiertage(jahrVon(ende)).get(ende) ?? null;
  // Ein Feiertag nur in einzelnen Ländern zählt hier als freier Tag: Der sichere Tag liegt dann eher zu spät als zu früh.
  const werktag = naechsterWerktag(landesfeiertag ? plusTage(ende, 1) : ende);
  return { ende, fruehestens: plusTage(ende, 1), keinWerktag: keinWerktag(ende) ?? landesfeiertag, sicherAb: plusTage(werktag, 1) };
}

/** Stichtage der Abschlüsse zwischen Eröffnungs- und Schlussbilanz */
export function stichtage(d: Liquidation): Tag[] {
  const ergebnis: Tag[] = [];
  for (let n = 0; ; n++) {
    const t = d.abschluesse === "kalenderjahr" ? tag(jahrVon(d.aufloesung) + n, 12, 31) : plusTage(jahrestag(d.aufloesung, n + 1), -1);
    if (t >= d.verteilung) return ergebnis;
    ergebnis.push(t);
  }
}

/** Ende der Frist in Monaten ab einem Stichtag. Nach einem Monatsende endet auch sie am Monatsende. */
const nachMonaten = (stichtag: Tag, monate: number): Tag => (stichtag === monatsende(stichtag) ? monatsende(stichtag, monate) : plusMonate(stichtag, monate));

export function termine(d: Liquidation, s: Sperrjahr, wissen: Wissen): Termin[] {
  const q = (quelle: string, stelle = ""): Fundstelle => fundstelle(wissen, quelle, stelle);
  const abschluss = ladeWissen("jahresabschluss", rechtsjahr(jahrVon(d.aufloesung)));
  const fristen = (name: string, stichtag: Tag, stelle: string): Termin[] => [
    { am: nachMonaten(stichtag, abschluss.wert("aufstellungKlein")), text: `${name}: spätestens aufstellen`, quelle: q("hgb264", "Abs. 1 Satz 4") },
    { am: nachMonaten(stichtag, abschluss.wert("offenlegung")), text: `${name}: spätestens offenlegen oder hinterlegen`, quelle: q("hgb325", stelle) },
  ];
  const ohneReihenfolge: Termin[] = [
    { am: d.beschluss, text: `Gesellschafter beschließen die Auflösung, mit mindestens ${wissen.wert("mehrheit")} % der abgegebenen Stimmen, wenn der Gesellschaftsvertrag nichts anderes sagt. Ohne andere Wahl werden die Geschäftsführer Liquidatoren`, quelle: q("gmbhg60", "Abs. 1 Nr. 2, dazu § 66 Abs. 1") },
    { am: d.aufloesung, text: "Die Liquidation beginnt. Auflösung und Liquidatoren über einen Notar beim Handelsregister anmelden. Die Firma trägt ab jetzt einen Zusatz wie „i. L.“", quelle: q("gmbhg65", "Abs. 1, dazu § 67 Abs. 1 und § 68 Abs. 2") },
    // Die Frist beginnt mit dem Tag der Auflösung und endet deshalb wie nach einem Abschluss am Tag davor.
    ...fristen("Eröffnungsbilanz mit Bericht", plusTage(d.aufloesung, -1), "Abs. 1a, über § 71 Abs. 2 Satz 2 GmbHG"),
    { am: d.glaeubigeraufruf, text: "Auflösung im Bundesanzeiger bekannt machen und die Gläubiger aufrufen. Nennt der Gesellschaftsvertrag weitere Blätter, auch dort. Damit beginnt das Sperrjahr", quelle: q("gmbhg65", "Abs. 2, dazu § 12") },
    ...stichtage(d).flatMap((t) => fristen(`Jahresabschluss zum ${tagAlsText(t)}`, t, "Abs. 1a")),
    { am: s.ende, text: "Das Sperrjahr endet mit Ablauf dieses Tages", quelle: q("gmbhg73", "Abs. 1") },
    { am: s.fruehestens, text: `Frühester Tag für die Verteilung, wenn alle Schulden bezahlt sind${s.keinWerktag ? `. Sicherer ab ${tagAlsText(s.sicherAb)}` : ""}`, quelle: q("gmbhg73", "Abs. 1") },
    { am: d.verteilung, text: "Schlussbilanz aufstellen, verteilen, Kapitalertragsteuer am selben Tag an das Finanzamt zahlen. Danach Schlussrechnung und Anmeldung des Endes beim Handelsregister über einen Notar. Das Gericht löscht die GmbH", quelle: q("gmbhg74", "Abs. 1, dazu § 44 Abs. 1 Satz 5 EStG") },
    { am: jahrestag(d.verteilung, wissen.wert("buecher")), text: "Bis mindestens zu diesem Tag die Bücher aufbewahren. Die Frist beginnt erst mit dem Ende der Liquidation", quelle: q("gmbhg74", "Abs. 2") },
  ];
  return ohneReihenfolge.map((t, i) => ({ t, i })).sort((a, b) => (a.t.am < b.t.am ? -1 : a.t.am > b.t.am ? 1 : a.i - b.i)).map(({ t }) => t);
}

export interface Weg { titel: string; folgen: string[]; quellen: Fundstelle[] }

/** Nur Folgen, keine Empfehlung */
export function wege(d: Liquidation, wissen: Wissen): Weg[] {
  const q = (quelle: string, stelle = ""): Fundstelle => fundstelle(wissen, quelle, stelle);
  const allein = d.gesellschafter.length === 1 ? d.gesellschafter[0] : undefined;
  const aufMensch = [
    "Auf einen Menschen: Die offenen Rücklagen gelten als ausgeschüttet und werden wie eine Ausschüttung besteuert. Werte können auf Antrag zum Buchwert übergehen, wenn sie Betriebsvermögen bleiben und die übrigen Bedingungen erfüllt sind",
  ];
  const aufGmbh = [
    "Auf eine GmbH: Die Werte können auf Antrag zum Buchwert übergehen. Ein Gewinn aus der Übernahme ist zu 95 % steuerfrei, ein Verlust zählt nicht",
  ];
  return [
    {
      titel: "Liquidation", folgen: [
        "Verteilt wird frühestens ein Jahr nach dem Gläubigeraufruf. Danach wird die GmbH gelöscht",
        "Die GmbH versteuert alle stillen Reserven, also auch Wertsteigerungen, die noch nicht in den Büchern stehen",
        "Was über Stammkapital und Einlagekonto hinausgeht, gilt beim Gesellschafter als Kapitalertrag. Der Rest ist Rückzahlung",
        "Nicht genutzte Verlustvorträge gehen mit der GmbH unter",
      ], quellen: [q("gmbhg73", "Abs. 1"), q("kstg11"), q("estg20", "Abs. 1 Nr. 2"), q("estg17", "Abs. 4")],
    },
    {
      titel: "Verschmelzung auf den Gesellschafter", folgen: [
        allein ? `Möglich, weil ${allein.name} alle Anteile hält` : "So einfach nur möglich, wenn einer alle Anteile hält. Das ist hier nicht so",
        "Kein Sperrjahr: Vermögen und Schulden gehen mit der Eintragung im Register ganz auf den Gesellschafter über. Er haftet dann selbst",
        "Gläubiger können sechs Monate lang Sicherheit verlangen, wenn ihre Forderung gefährdet ist",
        "Der Vertrag muss zum Notar, und die Bilanz dafür darf bei der Anmeldung höchstens acht Monate alt sein",
        ...(!allein ? [...aufMensch, ...aufGmbh] : allein.art === "mensch" ? aufMensch : aufGmbh),
        "Verlustvorträge der GmbH gehen nicht über",
      ], quellen: [q("umwg120", "Abs. 1"), q("umwg13", "Abs. 3"), q("umwg17", "Abs. 2"), q("umwg22", "Abs. 1"), q("umwstg3"), q("umwstg4", "Abs. 2"), q("umwstg7"), q("umwstg11"), q("umwstg12", "Abs. 2 und 3")],
    },
    {
      titel: "Verkauf der Anteile", folgen: [
        "Die GmbH besteht weiter, mit Vermögen, Schulden und Verträgen. Ein Sperrjahr gibt es nicht",
        "Verkauft ein Mensch ab 1 % Anteil, zählen 60 % des Gewinns mit dem persönlichen Steuersatz. Verkauft eine GmbH, ist der Gewinn zu 95 % steuerfrei",
        "Die Abtretung muss zum Notar",
        "Gehen mehr als 50 % an einen Erwerber, fallen Verlustvorträge der GmbH grundsätzlich weg",
      ], quellen: [q("gmbhg15", "Abs. 3"), q("estg17", "Abs. 1 und 2"), q("estg3", "Nr. 40 Satz 1 Buchst. c"), q("kstg8b", "Abs. 2 und 3"), q("kstg8c", "Abs. 1")],
    },
  ];
}
