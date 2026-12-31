import type { Buchhaltung, Rhythmus } from "../buchungen/format.ts";
import { type Tag, jahrVon, landesfeiertage, monatVon, tag, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { type Frist, type Zeitraum, abgabefrist, zeitraeumeImJahr } from "./zeitraum.ts";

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
}

const WORT: Readonly<Record<Rhythmus, string>> = { monat: "je Monat", quartal: "je Quartal", befreit: "gar nicht (befreit)" };

/** Beginn in diesem oder im letzten Jahr */
const istGruender = (beginn: Tag, jahr: number): boolean => jahrVon(beginn) >= jahr - 1;

/** Warnt in der Voranmeldung, wenn Gründer je Quartal rechnen, obwohl sie jeden Monat melden müssen. */
export function gruenderHinweis({ jahr, firma, umsatzsteuerangaben }: Buchhaltung): string[] {
  if (firma.umsatzsteuer === "kleinunternehmer" || firma.voranmeldung !== "quartal" || umsatzsteuerangaben?.nurSteuerfreieUmsaetze) return [];
  if (ladeWissen("umsatzsteuer", jahr).wert("gruenderMonatlich") !== 1) return [];
  if (firma.gruendung === null) return [`Hast du ${jahr - 1} oder ${jahr} angefangen? Dann meldest du ${jahr} meist jeden Monat, nicht je Quartal. Trag „gruendung“ ein und prüf es mit „pnpm steuern fristen“.`];
  if (!istGruender(firma.gruendung, jahr)) return [];
  return [`Beginn am ${tagAlsText(firma.gruendung)}: ${jahr} meldest du jeden Monat, nicht je Quartal (§ 18 Abs. 2 Satz 4 UStG). Ausnahme: Es fällt keine Umsatzsteuer an. Prüf es mit „pnpm steuern fristen“.`];
}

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

function entscheide(buchhaltung: Buchhaltung, wissen: Wissen): Entscheidung {
  const { jahr, firma, umsatzsteuerangaben: a } = buchhaltung;
  const grenze = wissen.wert("grenzeMonatlich");
  const fehlt = pruefeSonderfall(buchhaltung);
  const beginn = firma.gruendung;
  if (beginn === null) fehlt.push("firma: „gruendung“ fehlt. Wann hast du mit der Tätigkeit angefangen? Vorbereitungen für den Betrieb zählen mit.");
  const gruender = beginn !== null && istGruender(beginn, jahr);
  const imJahr = beginn !== null && jahrVon(beginn) === jahr;
  if (gruender && (a?.nurSteuerfreieUmsaetze ?? null) === null) {
    fehlt.push("umsatzsteuerangaben: „nurSteuerfreieUmsaetze“ fehlt. Machst du nur steuerfreie Umsätze ohne Vorsteuerabzug, z. B. Heilbehandlungen? Dann true, sonst false.");
  }
  const immerMonatlich = gruender && wissen.wert("gruenderMonatlich") === 1 && a?.nurSteuerfreieUmsaetze === false;
  const steuerfrei = a?.nurSteuerfreieUmsaetze === true;
  if (beginn !== null && !immerMonatlich) {
    if (imJahr && !steuerfrei && (a?.erwarteteSteuer ?? null) === null) fehlt.push(`umsatzsteuerangaben: „erwarteteSteuer“ fehlt. Wie viel Umsatzsteuer nach Abzug der Vorsteuer erwartest du vom Beginn bis Dezember ${jahr}?`);
    if (!imJahr && (a?.steuerVorjahr ?? null) === null) fehlt.push(`umsatzsteuerangaben: „steuerVorjahr“ fehlt. Wie hoch war die Umsatzsteuer für ${jahr - 1} nach Abzug der Vorsteuer? Bei einem Überschuss mit Minus.`);
  }
  if (beginn !== null && jahrVon(beginn) > jahr) fehlt.push(`firma: „gruendung“ liegt nach ${jahr}.`);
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
  if (imJahr) {
    steuer = a?.erwarteteSteuer ?? 0;
    was = `Die erwartete Umsatzsteuer für ${jahr}`;
  } else {
    steuer = a?.steuerVorjahr ?? 0;
    was = `Die Umsatzsteuer für ${jahr - 1}`;
    if (gruender) {
      const umgerechnet = jahressteuer(steuer, beginn, grenze);
      steuer = umgerechnet.betrag;
      was += ", auf ein ganzes Jahr umgerechnet,";
      rechenweg.push(umgerechnet.rechenweg);
    }
  }
  const monat = steuer > grenze;
  const ausnahme = gruender && steuerfrei ? "Du machst nur steuerfreie Umsätze ohne Vorsteuerabzug. Die Pflicht für Gründer, jeden Monat zu melden, gilt dann nicht (Umsatzsteuer-Anwendungserlass Abschnitt 18.7 Abs. 1 Satz 4). " : "";
  return {
    rhythmus: monat ? "monat" : "quartal", steuer, rechenweg,
    grund: `${ausnahme}${was} beträgt ${alsText(steuer)}. Das ist ${monat ? "mehr" : "nicht mehr"} als ${alsText(grenze)} (§ 18 Abs. 2 UStG).`,
  };
}

/** Meldet die Firma je Monat oder je Quartal, warum, und bis wann? */
export function bestimmeVoranmeldungspflicht(buchhaltung: Buchhaltung): Voranmeldungspflicht {
  const { jahr, firma, umsatzsteuerangaben: a } = buchhaltung;
  const wissen = ladeWissen("umsatzsteuer", jahr);
  const kopf = { art: "voranmeldungspflicht", jahr, firma: firma.name } as const;
  if (firma.umsatzsteuer === "kleinunternehmer") {
    return {
      ...kopf, rhythmus: "keine", rechenweg: [], befreiungMoeglich: false, fristen: [],
      grund: "Kleinunternehmer geben keine laufenden Voranmeldungen ab (§ 19 Abs. 1 Satz 2 UStG). Das gilt auch im Jahr der Gründung und im Jahr danach.",
      hinweise: [`Ausnahme: Für Zeiträume, in denen du Steuer nach § 13b UStG (z. B. Software aus dem Ausland) oder für Waren aus dem EU-Ausland schuldest, meldest du doch (§ 18 Abs. 4a UStG). Meist je Quartal, je Monat nur, wenn diese Steuer im Vorjahr über ${alsText(wissen.wert("grenzeMonatlich"))} lag. Die Frist steht dann bei „ustva“.`],
    };
  }

  const { rhythmus, grund, rechenweg, steuer } = entscheide(buchhaltung, wissen);
  const beginn = firma.gruendung as Tag;
  const gruender = istGruender(beginn, jahr);
  const steuerfrei = a?.nurSteuerfreieUmsaetze === true;
  const befreiungMoeglich = steuer !== null && steuer <= wissen.wert("grenzeBefreiung") && (!gruender || steuerfrei);
  const fristen = zeitraeumeImJahr(jahr, rhythmus)
    .filter((z) => z.bis >= beginn)
    .map((zeitraum): Fristzeile => ({ zeitraum, ohneDauerfrist: abgabefrist(zeitraum.bis, false, wissen), mitDauerfrist: abgabefrist(zeitraum.bis, true, wissen) }));

  const hinweise: string[] = [];
  if (befreiungMoeglich) hinweise.push(`Bis ${alsText(wissen.wert("grenzeBefreiung"))} kann dich das Finanzamt von Voranmeldungen befreien. Ohne Bescheid oder Mitteilung meldest du weiter.`);
  if (firma.voranmeldung === "befreit" ? !befreiungMoeglich : firma.voranmeldung !== rhythmus) {
    hinweise.push(`In der Datei steht: Meldung ${WORT[firma.voranmeldung]}. Nach diesen Angaben meldest du ${WORT[rhythmus]}. ${firma.voranmeldung === "monat" ? "Monatlich ist richtig, wenn das Finanzamt es verlangt oder du es wirksam gewählt hast (§ 18 Abs. 2a UStG)." : "Bitte „voranmeldung“ ändern oder die Angaben prüfen."}`);
  }
  if (steuer !== null && steuer < -wissen.wert("grenzeMonatlich") && jahrVon(beginn) < jahr) {
    hinweise.push(`Der Überschuss für ${jahr - 1} liegt über ${alsText(wissen.wert("grenzeMonatlich"))}. Du darfst deshalb auch jeden Monat melden. Dafür muss die Voranmeldung für Januar bis zum 10.02.${jahr} da sein, die Wahl gilt das ganze Jahr (§ 18 Abs. 2a UStG). Diese Frist lässt sich nicht verlängern.`);
  }
  if (gruender && rhythmus === "monat" && jahrVon(beginn) < jahr && wissen.wert("gruenderMonatlich") === 1) {
    hinweise.push(`Warst du ${jahr - 1} noch Kleinunternehmer und bist es ${jahr} nicht mehr? Ob dann auch jeden Monat zu melden ist, haben wir amtlich nicht ausdrücklich gefunden. Bitte beim Finanzamt nachfragen.`);
  }
  const erste = fristen[0]?.ohneDauerfrist;
  if (firma.dauerfristverlaengerung && rhythmus === "monat" && erste) {
    hinweise.push(`Mit Dauerfristverlängerung und Meldung je Monat ist bis zum ${tagAlsText(erste.faellig)} eine Sondervorauszahlung anzumelden und zu zahlen (§ 48 Abs. 2 UStDV).${jahrVon(beginn) < jahr ? ` Das gilt auch, wenn du ${jahr - 1} je Quartal gemeldet hast und nie eine zahlen musstest.` : ""}${unterstuetzteJahre("sondervorauszahlung").includes(jahr) ? " Der Befehl „sondervorauszahlung“ rechnet sie aus." : ""}`);
  }
  hinweise.push(...feiertagshinweise(fristen.flatMap((f) => [f.ohneDauerfrist, f.mitDauerfrist])));
  return { ...kopf, rhythmus, grund, rechenweg, befreiungMoeglich, fristen, hinweise };
}

/** Das Bundesland ist nicht bekannt. Trifft ein Landesfeiertag eine Frist, endet sie dort später. */
export function feiertagshinweise(fristen: readonly Frist[]): string[] {
  const treffer = [...new Set(fristen.map((f) => f.faellig))].flatMap((t) => {
    const name = landesfeiertage(jahrVon(t)).get(t);
    return name ? [`${tagAlsText(t)} (${name})`] : [];
  });
  return [treffer.length > 0
    ? `In einigen Bundesländern ist an diesen Tagen Feiertag: ${treffer.join(", ")}. Dort endet die Frist erst am nächsten Werktag. Das ist oben nicht eingerechnet.`
    : "Wochenenden und bundesweite Feiertage sind eingerechnet. Die regelmäßigen Feiertage einzelner Bundesländer treffen keine dieser Fristen. Einmalige Feiertage kennt das Programm nicht."];
}
