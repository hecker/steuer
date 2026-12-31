/** Anteilstausch nach § 21 UmwStG: Buchwert, Sperrfrist, Nachweise, geplante Schritte und das jährliche Schreiben */
import { type Tag, jahrVon, plusTage, tagAlsText } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import { ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { type Buchwert, TYPISCHE_FEHLER, pruefeBuchwert } from "./einbringung.ts";
import { TAUSCH_NICHT_UNTERSTUETZT } from "./format.ts";
import { type Einbringungsgewinn, einbringungsgewinn, stilleReserven } from "./gewinn.ts";
import { leseAnteilstausch } from "./lesen.ts";
import { type Schreiben, nachweisschreiben } from "./schreiben.ts";
import { type Schrittpruefung, pruefeSchritt } from "./schritte.ts";
import { type Nachweisfrist, type Sperrfrist, jahrestag, nachweisfristen, sperrfrist } from "./sperrfrist.ts";

/** Was droht, wenn die Holding in diesem Zeitjahr alle eingebrachten Anteile verkauft */
export interface Sperrjahr {
  nr: number;
  von: Tag;
  bis: Tag;
  /** So viele Siebtel sind noch zu versteuern */
  siebtel: number;
  gewinn: Einbringungsgewinn | null;
}

/** Folge des frühesten fehlenden Nachweises */
export interface Versaeumnis {
  nr: number;
  stichtag: Tag;
  frist: Tag;
  veraeussertAm: Tag;
  gewinn: Einbringungsgewinn | null;
  folgen: string[];
  nochMoeglich: string[];
}

export interface Wertangaben {
  gemeinerWertCent: Cent;
  kostenCent: Cent;
  anschaffungskostenCent: Cent;
  /** Einbringungsgewinn II vor dem Abbau */
  vorAbbauCent: Cent;
}

export interface Tauschergebnis {
  art: "anteilstausch";
  rechtsstand: number;
  heute: Tag;
  gruender: string;
  holding: string;
  gesellschaft: string;
  uebergang: Tag;
  nennbetragCent: Cent;
  buchwert: Buchwert;
  /** null, wenn der Buchwert nicht möglich ist. Dann gibt es auch keine Fristen. */
  sperrfrist: Sperrfrist | null;
  werte: Wertangaben | null;
  jahre: Sperrjahr[];
  nachweise: Nachweisfrist[];
  versaeumnis: Versaeumnis | null;
  /** Der nächste Nachweis, dessen Frist noch läuft oder erst kommt */
  naechste: Nachweisfrist | null;
  schritte: Schrittpruefung[];
  schreiben: Schreiben | null;
  hinweise: string[];
  offeneRechtsfragen: string[];
  typischeFehler: readonly string[];
  nichtUnterstuetzt: readonly string[];
}

const RECHTSFRAGEN = {
  freibetrag: "Ob beim Einbringungsgewinn II der Freibetrag nach § 17 Abs. 3 EStG gilt, sagt das Gesetz nicht ausdrücklich. Das Programm zieht keinen ab.",
  letzterNachweis: "Der letzte Nachweis wird erst im achten Kalenderjahr nach der Einbringung fällig. Das Gesetz spricht nur von sieben Jahren. Gib ihn vorsichtshalber ab.",
  fristende: "Ob sich die Sperrfrist verlängert, wenn ihr letzter Tag kein Werktag ist, ist nicht eindeutig. Plan ein paar Tage Puffer ein.",
  wiedereinsetzung: "Ob es bei einem unverschuldet verpassten Nachweis Wiedereinsetzung gibt (§ 110 AO), haben wir in keiner amtlichen Quelle und keinem Urteil gefunden.",
} as const;

export function berechneAnteilstausch(inhalt: string, heute: Tag): Tauschergebnis {
  const jahre = unterstuetzteJahre("anteilstausch");
  const rechtsstand = Math.min(Math.max(jahrVon(heute), Math.min(...jahre)), Math.max(...jahre));
  const wissen = ladeWissen("anteilstausch", rechtsstand);
  const t = leseAnteilstausch(inhalt, heute, wissen);
  const e = t.einbringung;
  const buchwert = pruefeBuchwert(e, heute, wissen);
  const hinweise: string[] = [];
  if (jahrVon(heute) !== rechtsstand) hinweise.push(`Gerechnet mit dem Recht von ${rechtsstand}. Für ${jahrVon(heute)} sind die Regeln hier noch nicht geprüft.`);

  const basis = {
    art: "anteilstausch" as const, rechtsstand, heute, gruender: t.gruender, holding: t.holding, gesellschaft: t.gesellschaft, uebergang: e.uebergang, nennbetragCent: e.nennbetrag,
    buchwert, typischeFehler: TYPISCHE_FEHLER, nichtUnterstuetzt: TAUSCH_NICHT_UNTERSTUETZT,
  };
  if (buchwert.ergebnis === "nicht-moeglich") {
    hinweise.push(e.uebergang > heute
      ? "So geht es nicht zum Buchwert. Unterschreib noch nichts und lass den Plan vorher prüfen."
      : "Nach diesen Angaben war der Buchwert nicht möglich. Dann ist der Tausch schon im Jahr der Einbringung zu versteuern, und eine Sperrfrist gibt es dafür nicht. Hol dir jetzt Hilfe, bevor du etwas an das Finanzamt schickst.");
    return { ...basis, sperrfrist: null, werte: null, jahre: [], nachweise: [], versaeumnis: null, naechste: null, schritte: [], schreiben: null, hinweise, offeneRechtsfragen: [] };
  }
  if (buchwert.ergebnis === "offen") hinweise.push("Ob der Buchwert gilt, ist noch offen. Fristen und Rechnung gehen davon aus, dass er gilt.");

  const dauer = wissen.wert("sperrfrist");
  const frist = sperrfrist(e.uebergang, heute, wissen);
  const vorAbbau = stilleReserven(e);
  const nachweise = nachweisfristen(e.uebergang, t.nachweise, heute, wissen);
  const schritte = [...t.schritte].sort((a, b) => (a.am < b.am ? -1 : a.am > b.am ? 1 : 0)).map((s) => pruefeSchritt(s, t, frist, heute, wissen));

  const fehlt = nachweise.find((n) => n.stand === "fehlt" || n.stand === "zu-frueh" && n.frist < heute);
  const versaeumnis: Versaeumnis | null = fehlt ? {
    nr: fehlt.nr, stichtag: fehlt.stichtag, frist: fehlt.frist, veraeussertAm: fehlt.sonstVeraeussertAm, gewinn: einbringungsgewinn(e, e.nennbetrag, fehlt.nr - 1, wissen),
    folgen: [
      `Die eingebrachten Anteile gelten als am ${tagAlsText(fehlt.sonstVeraeussertAm)} veräußert, auch wenn nichts verkauft wurde (§ 22 Abs. 3 Satz 2 UmwStG).`,
      `Der Einbringungsgewinn II ist rückwirkend für ${jahrVon(e.uebergang)} zu versteuern.`,
      "Zusätzlich wird der Gewinn aus diesem angenommenen Verkauf besteuert (Umwandlungssteuererlass Rn. 22.32). Ihn rechnet das Programm nicht.",
      "Nennst du keine brauchbaren Werte, schätzt das Finanzamt.",
    ],
    nochMoeglich: [
      "Den Nachweis sofort nachreichen, mit allen Belegen. Verlängern lässt sich die Frist nicht. Das Finanzamt kann ihn aber noch berücksichtigen, solange sich die betroffenen Bescheide ändern lassen, bei Einspruch und Klage längstens bis zum Ende des Klageverfahrens (Umwandlungssteuererlass Rn. 22.33).",
      `War die Verspätung unverschuldet, sofort klären, ob ein Antrag auf Wiedereinsetzung möglich ist (§ 110 AO). Die Frist dafür ist kurz: ${wissen.wert("wiedereinsetzungMonate")} Monat, nachdem das Hindernis weg ist, und höchstens ${wissen.wert("wiedereinsetzungJahre")} Jahr nach dem versäumten Tag.`,
      "Kommt ein geänderter Bescheid, die Frist für den Einspruch darin beachten und gleich Hilfe holen.",
    ],
  } : null;

  for (const n of nachweise) {
    if (n.stand === "verspaetet") hinweise.push(`Der Nachweis zum ${tagAlsText(n.stichtag)} kam nach der Frist (${tagAlsText(n.frist)}). Frag beim Finanzamt nach, ob es ihn berücksichtigt hat, und lass dir das schriftlich geben.`);
    if (n.stand === "zu-frueh") hinweise.push(`Der Nachweis zum ${tagAlsText(n.stichtag)} kam an, bevor dieser Tag vorbei war. Er kann den ganzen Tag nicht belegen. Schick ihn noch einmal.`);
    if (n.landesfeiertag && (n.stand === "kuenftig" || n.stand === "faellig")) hinweise.push(`Der ${tagAlsText(n.frist)} ist in manchen Bundesländern ein Feiertag (${n.landesfeiertag}). Halt trotzdem diesen Tag ein, dann bist du überall pünktlich.`);
  }
  const passiert = schritte.filter((s) => !s.geplant);
  if (passiert.some((s) => s.aendertZuordnung || s.urteil !== "unschaedlich")) hinweise.push("Ein eingetragener Schritt ist schon passiert. Die Nachweisfristen gehen davon aus, dass die Holding noch alle eingebrachten Anteile hat. Klär, was jetzt nachzuweisen ist.");
  if (schritte.length > 1) hinweise.push("Jeder Schritt ist einzeln geprüft. Hängen mehrere zusammen, z. B. zuerst einbringen und dann verkaufen, vorher klären.");
  if (vorAbbau === null) hinweise.push("Der Wert der Anteile am Tag der Einbringung fehlt. Deshalb gibt es keine Rechnung. Das Programm schätzt ihn nie.");

  const schreiben = nachweisschreiben(t, nachweise, schritte, heute);
  if (typeof schreiben === "string") hinweise.push(schreiben);

  return {
    ...basis, sperrfrist: frist,
    werte: vorAbbau === null || e.gemeinerWert === null ? null : { gemeinerWertCent: e.gemeinerWert, kostenCent: e.kosten, anschaffungskostenCent: e.anschaffungskosten, vorAbbauCent: vorAbbau },
    jahre: Array.from({ length: dauer }, (_, i) => ({
      nr: i + 1, von: plusTage(jahrestag(e.uebergang, i), 1), bis: jahrestag(e.uebergang, i + 1), siebtel: dauer - i, gewinn: einbringungsgewinn(e, e.nennbetrag, i, wissen),
    })),
    nachweise, versaeumnis, naechste: nachweise.find((n) => n.stand === "faellig" || n.stand === "kuenftig" || n.stand === "zu-frueh" && n.frist >= heute) ?? null,
    schritte, schreiben: typeof schreiben === "string" ? null : schreiben, hinweise,
    offeneRechtsfragen: [
      ...(vorAbbau === null ? [] : [RECHTSFRAGEN.freibetrag]),
      ...(nachweise.some((n) => n.nichtEindeutig) ? [RECHTSFRAGEN.letzterNachweis] : []),
      ...(plusTage(frist.ende, 1) === frist.sicherFreiAb ? [] : [RECHTSFRAGEN.fristende]),
      ...(versaeumnis ? [RECHTSFRAGEN.wiedereinsetzung] : []),
    ],
  };
}
