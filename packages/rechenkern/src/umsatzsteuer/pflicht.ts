import type { Buchhaltung } from "../buchungen/format.ts";
import { type Tag, jahrVon, landesfeiertage, monatVon, tag, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { istGruender, meldehinweise, pruefeMeldeangaben } from "./meldeangaben.ts";
import { type Frist, type Zeitraum, abgabefrist, leseZeitraum, zeitraeumeImJahr } from "./zeitraum.ts";

export interface Fristzeile {
  zeitraum: Zeitraum;
  ohneDauerfrist: Frist;
  mitDauerfrist: Frist;
}

export interface Voranmeldungspflicht {
  art: "voranmeldungspflicht";
  jahr: number;
  firma: string;
  /** keine: nur Zeiträume mit Steuer nach § 18 Abs. 4a UStG werden gemeldet */
  rhythmus: "monat" | "quartal" | "keine";
  grund: string;
  rechenweg: string[];
  /** true: Das Finanzamt kann von Voranmeldungen befreien. Von allein gilt das nicht. */
  befreiungMoeglich: boolean;
  fristen: Fristzeile[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

/** Fälle, für die der Meldezeitraum nicht bestimmt wird. Nur Sonderfälle aus der Datei erkennt das Programm selbst. */
export const FRISTEN_NICHT_UNTERSTUETZT: readonly string[] = [
  "Vorratsgesellschaft, gekaufter Firmenmantel, Umwandlung, Organschaft (steht es unter „sonderfall“, bricht das Programm ab)",
  "Land- und Forstwirte mit Durchschnittssätzen (§ 24 UStG)",
  "Wechsel vom Kleinunternehmer oder von § 24 UStG zur normalen Besteuerung",
  "Meldungen, die das Finanzamt abweichend verlangt oder erlässt",
  "Feiertage, die nur in einzelnen Bundesländern gelten (sie stehen in den Hinweisen)",
];

/** Für Vorratsgesellschaft, Firmenmantel, Umwandlung und Organschaft gelten eigene Regeln, sie werden nicht gerechnet. */
export function pruefeSonderfall({ firma, umsatzsteuerangaben: a }: Buchhaltung): string[] {
  if (a?.sonderfall && a.sonderfall !== "keiner") {
    throw new SteuernFehler(`Der Sonderfall „${a.sonderfall}“ wird nicht unterstützt. Dafür gelten eigene Regeln (§ 18 Abs. 2 Satz 5 UStG, Umsatzsteuer-Anwendungserlass Abschnitt 18.7). Bitte mit Finanzamt oder Steuerberatung klären.`);
  }
  if ((firma.rechtsform !== "ug" && firma.rechtsform !== "gmbh") || a?.sonderfall) return [];
  return ["umsatzsteuerangaben: „sonderfall“ fehlt. Wurde die Gesellschaft auf Vorrat gegründet („vorratsgesellschaft“), als ruhende Hülle gekauft („firmenmantel“), umgewandelt („umwandlung“), oder gehört sie steuerlich zu einer anderen Firma („organschaft“)? Sonst „keiner“."];
}

interface Entscheidung {
  rhythmus: "monat" | "quartal";
  grund: string;
  rechenweg: string[];
  /** maßgebende Steuer, null wenn sie keine Rolle spielt */
  steuer: Cent | null;
}

/** Steuer eines Teiljahres auf zwölf Monate umgerechnet. Bricht ab, wenn es auf die Art der Umrechnung ankommt. */
function jahressteuer(steuer: Cent, beginn: Tag, grenze: Cent): { betrag: Cent; rechenweg: string } {
  const monate = 13 - monatVon(beginn);
  const betrag = anteil(steuer, 12, monate);
  const jahr = jahrVon(beginn);
  const tage = (von: Tag): number => tageZwischen(von, tag(jahr + 1, 1, 1));
  const nachTagen = anteil(steuer, tage(tag(jahr, 1, 1)), tage(beginn));
  if (betrag > grenze !== nachTagen > grenze) {
    throw new SteuernFehler(`Die Umrechnung auf ein ganzes Jahr ergibt nach Monaten ${alsText(betrag)}, nach Tagen ${alsText(nachTagen)}. Dazwischen liegt die Grenze von ${alsText(grenze)}. Welche Rechnung gilt, steht nicht im Gesetz. Bitte beim Finanzamt nachfragen.`);
  }
  return { betrag, rechenweg: `${alsText(steuer)} ÷ ${monate} Monate × 12 = ${alsText(betrag)} im Jahr. Angefangene Monate zählen voll.` };
}

function entscheide(buchhaltung: Buchhaltung, wissen: Wissen, unklar: readonly string[]): Entscheidung {
  const { jahr, firma, umsatzsteuerangaben: a } = buchhaltung;
  const grenze = wissen.wert("grenzeMonatlich");
  const fehlt = [...pruefeSonderfall(buchhaltung), ...unklar];
  const beginn = firma.gruendung;
  if (beginn === null) fehlt.push("firma: „gruendung“ fehlt. Wann hast du mit der Tätigkeit angefangen? Vorbereitungen für den Betrieb zählen mit.");
  const gruender = beginn !== null && istGruender(beginn, jahr);
  const imJahr = beginn !== null && jahrVon(beginn) === jahr;
  if (gruender && (a?.nurSteuerfreieUmsaetze ?? null) === null) {
    fehlt.push("umsatzsteuerangaben: „nurSteuerfreieUmsaetze“ fehlt. Machst du nur steuerfreie Umsätze ohne Vorsteuerabzug, z. B. Heilbehandlungen? Dann true, sonst false.");
  }
  const gruenderMonatlich = wissen.wert("gruenderMonatlich") === 1;
  const immerMonatlich = gruender && gruenderMonatlich && a?.nurSteuerfreieUmsaetze === false;
  const steuerfrei = a?.nurSteuerfreieUmsaetze === true;
  if (beginn !== null && !immerMonatlich) {
    if (imJahr && !gruenderMonatlich && !steuerfrei && (a?.erwarteteSteuer ?? null) === null) fehlt.push(`umsatzsteuerangaben: „erwarteteSteuer“ fehlt. Wie viel Umsatzsteuer nach Abzug der Vorsteuer erwartest du vom Beginn bis Dezember ${jahr}?`);
    if (!imJahr && (a?.steuerVorjahr ?? null) === null) fehlt.push(`umsatzsteuerangaben: „steuerVorjahr“ fehlt. Wie hoch war die Umsatzsteuer für ${jahr - 1} nach Abzug der Vorsteuer? Bei einem Überschuss mit Minus.`);
  }
  if (fehlt.length > 0 || beginn === null) throw new SteuernFehler(fehlt);

  if (immerMonatlich) {
    return {
      rhythmus: "monat", steuer: null, rechenweg: [],
      grund: `Du hast am ${tagAlsText(beginn)} angefangen. Im Jahr des Beginns und im Jahr danach meldest du jeden Monat, egal wie hoch die Steuer ist (§ 18 Abs. 2 Satz 4 UStG).`,
    };
  }

  let steuer: Cent;
  let was: string;
  const rechenweg: string[] = [];
  // Erwartete Steuer und Umrechnung auf ein Jahr gibt es nur 2021 bis 2026 (§ 18 Abs. 2 Satz 6 UStG). Danach zählt nur die Steuer des Vorjahres.
  if (imJahr && gruenderMonatlich) {
    steuer = 0;
    was = `Du hast erst ${jahr} angefangen, die Umsatzsteuer für ${jahr - 1}`;
  } else if (imJahr) {
    steuer = a?.erwarteteSteuer ?? 0;
    was = `Die erwartete Umsatzsteuer für ${jahr}`;
  } else {
    steuer = a?.steuerVorjahr ?? 0;
    was = `Die Umsatzsteuer für ${jahr - 1}`;
    if (gruender && !gruenderMonatlich) {
      const umgerechnet = jahressteuer(steuer, beginn, grenze);
      steuer = umgerechnet.betrag;
      was += ", auf ein ganzes Jahr umgerechnet,";
      rechenweg.push(umgerechnet.rechenweg);
    }
  }
  const monat = steuer > grenze;
  const ausnahme = gruender && steuerfrei && !(gruenderMonatlich && monat) ? "Du machst nur steuerfreie Umsätze ohne Vorsteuerabzug. Die Pflicht für Gründer, jeden Monat zu melden, gilt dann nicht (Umsatzsteuer-Anwendungserlass Abschnitt 18.7 Abs. 1 Satz 4). " : "";
  return {
    rhythmus: monat ? "monat" : "quartal", steuer, rechenweg,
    grund: `${ausnahme}${was} beträgt ${alsText(steuer)}. Das ist ${monat ? "mehr" : "nicht mehr"} als ${alsText(grenze)} (§ 18 Abs. 2 UStG).`,
  };
}

/** Meldet die Firma je Monat oder je Quartal, warum, und bis wann? */
export function bestimmeVoranmeldungspflicht(buchhaltung: Buchhaltung): Voranmeldungspflicht {
  const { jahr, firma, umsatzsteuerangaben: a } = buchhaltung;
  const wissen = ladeWissen("umsatzsteuer", jahr);
  const kopf = { art: "voranmeldungspflicht", jahr, firma: firma.name, nichtUnterstuetzt: FRISTEN_NICHT_UNTERSTUETZT } as const;
  const pruefung = pruefeMeldeangaben(buchhaltung);
  if (firma.umsatzsteuer === "kleinunternehmer") {
    if (a?.sonderfall === "organschaft") pruefeSonderfall(buchhaltung);
    return {
      ...kopf, rhythmus: "keine", rechenweg: [], befreiungMoeglich: false, fristen: [],
      grund: "Kleinunternehmer geben keine laufenden Voranmeldungen ab (§ 19 Abs. 1 Satz 2 UStG). Das gilt auch im Jahr der Gründung und im Jahr danach.",
      hinweise: [...meldehinweise(pruefung), `Ausnahme: Für Zeiträume, in denen du Steuer nach § 13b UStG (z. B. Software aus dem Ausland) oder für Waren aus dem EU-Ausland schuldest, meldest du doch (§ 18 Abs. 4a UStG). Meist je Quartal, je Monat nur, wenn diese Steuer im Vorjahr über ${alsText(wissen.wert("grenzeMonatlich"))} lag. Die Frist steht dann bei „ustva“.`],
    };
  }

  const { rhythmus, grund, rechenweg, steuer } = entscheide(buchhaltung, wissen, [...pruefung.fehler, ...pruefung.unentscheidbar]);
  const beginn = firma.gruendung as Tag;
  const gruender = istGruender(beginn, jahr);
  const steuerfrei = a?.nurSteuerfreieUmsaetze === true;
  const befreiungMoeglich = steuer !== null && steuer <= wissen.wert("grenzeBefreiung") && (!gruender || (steuerfrei && steuer === 0));
  const fristen = zeitraeumeImJahr(jahr, rhythmus)
    .filter((z) => z.bis >= beginn && (!firma.ende || z.von <= firma.ende))
    .map((zeitraum): Fristzeile => ({ zeitraum, ohneDauerfrist: abgabefrist(zeitraum.bis, false, wissen), mitDauerfrist: abgabefrist(zeitraum.bis, true, wissen) }));

  const hinweise = meldehinweise(pruefung);
  if (befreiungMoeglich) hinweise.push(`Bis ${alsText(wissen.wert("grenzeBefreiung"))} kann dich das Finanzamt von Voranmeldungen befreien. Ohne Bescheid oder Mitteilung meldest du weiter.`);
  if (steuer !== null && steuer < -wissen.wert("grenzeMonatlich")) {
    const wahl = "Die Wahl gilt das ganze Jahr. Die Frist dafür lässt sich nicht verlängern. Eine Dauerfristverlängerung für die Abgabe bleibt möglich (Umsatzsteuer-Anwendungserlass Abschnitt 18.2 Abs. 1 Satz 8).";
    const grenze = alsText(wissen.wert("grenzeMonatlich"));
    hinweise.push(jahrVon(beginn) < jahr
      ? `Der Überschuss für ${jahr - 1} liegt${rechenweg.length > 0 ? ", auf ein ganzes Jahr umgerechnet," : ""} über ${grenze}. Du darfst deshalb auch jeden Monat melden. Dafür muss die Voranmeldung für Januar bis zum 10.02.${jahr} da sein (§ 18 Abs. 2a UStG). ${wahl}`
      : `Der erwartete Überschuss für ${jahr} liegt über ${grenze}. Du darfst deshalb auch jeden Monat melden (§ 18 Abs. 2a UStG, Umsatzsteuer-Anwendungserlass Abschnitt 18.7 Abs. 5 Satz 7). Das Gesetz nennt dafür nur den 10.02.${jahr} mit der Voranmeldung für Januar. Welcher Tag bei späterem Beginn gilt, ist offen: Bitte vorher beim Finanzamt nachfragen. ${wahl}`);
  }
  if (gruender && rhythmus === "monat" && jahrVon(beginn) < jahr && wissen.wert("gruenderMonatlich") === 1) {
    hinweise.push(`Warst du ${jahr - 1} noch Kleinunternehmer und bist es ${jahr} nicht mehr? Ob dann auch jeden Monat zu melden ist, haben wir amtlich nicht ausdrücklich gefunden. Bitte beim Finanzamt nachfragen.`);
  }
  const erste = fristen[0]?.ohneDauerfrist;
  if (firma.dauerfristverlaengerung && rhythmus === "monat" && erste) {
    hinweise.push(`Mit Dauerfristverlängerung und Meldung je Monat ist bis zum ${tagAlsText(erste.faellig)} eine Sondervorauszahlung anzumelden und zu zahlen (§ 48 Abs. 2 UStDV).${jahrVon(beginn) < jahr ? ` Das gilt auch, wenn du ${jahr - 1} je Quartal gemeldet hast und nie eine zahlen musstest.` : ""}${unterstuetzteJahre("sondervorauszahlung").includes(jahr) ? " Der Befehl „sondervorauszahlung“ rechnet sie aus." : ""}`);
  }
  if (firma.dauerfristverlaengerungBis) hinweise.push(`Deine Dauerfristverlängerung gilt nur bis ${leseZeitraum(firma.dauerfristverlaengerungBis).bezeichnung}. Danach zählt die Frist ohne Verlängerung. Die Sondervorauszahlung wird im letzten Monat mit Verlängerung abgezogen (§ 48 Abs. 4 UStDV).`);
  hinweise.push(...feiertagshinweise(fristen.flatMap((f) => [f.ohneDauerfrist, f.mitDauerfrist])));
  return { ...kopf, rhythmus, grund, rechenweg, befreiungMoeglich, fristen, hinweise };
}

/** Das Bundesland ist nicht bekannt. Trifft ein Landesfeiertag eine Frist, endet sie dort später. */
export function feiertagshinweise(fristen: readonly Pick<Frist, "faellig">[]): string[] {
  const treffer = [...new Set(fristen.map((f) => f.faellig))].flatMap((t) => {
    const name = landesfeiertage(jahrVon(t)).get(t);
    return name ? [`${tagAlsText(t)} (${name})`] : [];
  });
  return [treffer.length > 0
    ? `In einigen Bundesländern ist an diesen Tagen Feiertag: ${treffer.join(", ")}. Dort endet die Frist erst am nächsten Werktag. Das ist oben nicht eingerechnet.`
    : "Wochenenden und bundesweite Feiertage sind eingerechnet. Die regelmäßigen Feiertage einzelner Bundesländer treffen keine dieser Fristen. Einmalige Feiertage kennt das Programm nicht."];
}
