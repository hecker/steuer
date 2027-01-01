import { type Tag, jahrVon, plusMonate, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, prozent, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import type { HoldingLeser } from "../holding/lesen.ts";
import type { Erwerbsposten, Schenkungsdatei } from "./format.ts";
import { type Immobilienergebnis, gekuerzt } from "./immobilie.ts";
import type { Rechenschritt } from "./schenkung.ts";

/** Länderkürzel mit zwei Buchstaben (ISO 3166-1) */
export type Staat = string;

export interface Auslandsposten {
  was: string;
  staat: Staat;
  /** `anderes` zählt für die Anrechnung nur, wenn der Schenker oder Verstorbene nicht in Deutschland wohnte (§ 21 Abs. 2 ErbStG) */
  art: "immobilie" | "anderes";
  /** Was `an` davon bekommt, in Euro */
  wert: Cent;
  schulden: Erwerbsposten[];
  /** Ganz zu Wohnzwecken vermietet */
  vermietet: boolean;
}

/** Festgesetzt, bezahlt und nur für das, was unter `vermoegen` in diesem Staat steht */
export interface Auslandssteuer { staat: Staat; betrag: Cent; entstandenAm: Tag }

/** Vermögen in einem anderen Staat und die Steuer dort (§ 21 ErbStG) */
export interface Ausland {
  geberWohnte: "deutschland" | "ausland";
  vermoegen: Auslandsposten[];
  steuern: Auslandssteuer[];
}

export interface Anrechnung { staat: string; steuerCent: Cent; hoechstensCent: Cent; angerechnetCent: Cent }

const THEMA = "schenkung-ausland";
const NAMEN = new Intl.DisplayNames(["de"], { type: "region", fallback: "none" });
const USA = "US";
const SCHWEIZ = "CH";
const FRANKREICH = "FR";
/** Art. 5 Abs. 3, Art. 8 und 11 Abs. 2 Buchst. a des Abkommens, Nr. 4 des Protokolls */
const FRANKREICH_OFFEN = "Frankreich darf auch Möbel, Autos und Kunst besteuern, die auf Dauer dort sind, und Anteile an Gesellschaften, deren Vermögen mehr als zur Hälfte aus Immobilien dort besteht. Diese Steuer kann Deutschland anrechnen (Art. 5, 8 und 11 des Abkommens). Das Programm rechnet das nicht. Mach den Antrag beim Finanzamt.";
/** Eigene Gebiete der USA: Ob das Abkommen dort gilt, prüft das Programm nicht. */
const US_GEBIETE = ["PR", "VI", "GU", "AS", "MP", "UM"];

export const staatsname = (s: Staat): string => NAMEN.of(s) ?? s;
const auslandswissen = (am: Tag): Wissen => ladeWissen(THEMA, jahrVon(am));
const abkommen = (s: Staat, wissen: Wissen): Quelle | undefined => wissen.datei.quellen[`abkommen${s}`];

function leseStaat(l: HoldingLeser): Staat {
  const s = l.text("staat");
  // „ZZ“ steht für unbekannt, „EU“ und „UN“ sind keine Staaten.
  if (!/^[A-Z]{2}$/.test(s) || ["EU", "EZ", "UN", "ZZ", "XA", "XB"].includes(s) || NAMEN.of(s) === undefined) l.melde("„staat“ muss das Länderkürzel mit zwei Großbuchstaben sein, z. B. \"ES\" für Spanien oder \"CH\" für die Schweiz.");
  else if (s === "DE") l.melde("Was in Deutschland liegt, gehört unter „positionen“ oder „immobilien“.");
  else if (US_GEBIETE.includes(s)) l.melde(`${staatsname(s)} wird nicht unterstützt: Ob das Abkommen mit den USA dort gilt, ist hier nicht geprüft.`);
  return s;
}

function lesePosten(l: HoldingLeser, geberInland: boolean): Auslandsposten {
  const posten: Auslandsposten = {
    was: l.text("was"), staat: leseStaat(l), art: l.auswahl("art", ["immobilie", "anderes"]), wert: l.groesserNull("wert"),
    schulden: l.liste("schulden", (s) => ({ was: s.text("was"), betrag: s.groesserNull("betrag") })), vermietet: false,
  };
  if (posten.art === "anderes") {
    if (geberInland) {
      l.melde(posten.staat === FRANKREICH
        ? `Wohnte der Schenker oder Verstorbene in Deutschland, gehören hier nur Immobilien hin. Trag alles andere unter „positionen“ oder „gegenstaende“ ein. ${FRANKREICH_OFFEN}`
        : "Wohnte der Schenker oder Verstorbene in Deutschland, gehören hier nur Immobilien hin. Konten, Wertpapiere und Gegenstände im Ausland kommen unter „positionen“ oder „gegenstaende“. Steuer, die ein anderer Staat darauf erhebt, rechnet Deutschland in der Regel nicht an (§ 21 Abs. 2 Nr. 1 ErbStG, § 121 BewG). Bei Konten und Wertpapieren zieht es sie ohne Abkommen auch nicht ab (BFH, II R 10/12).");
    }
    return posten;
  }
  const vermietet = l.auswahl("vermietet", ["ganz", "teilweise", "nein"]);
  if (vermietet === "teilweise") l.melde("Ein Haus im Ausland, das nur zum Teil als Wohnung vermietet ist, wird nicht unterstützt.");
  posten.vermietet = vermietet === "ganz";
  l.nur("familienheim", false, "Ein Familienheim im Ausland wird nicht unterstützt. In der EU, Island, Liechtenstein und Norwegen kann es steuerfrei sein. Dann wird die Steuer von dort dafür nicht angerechnet (§ 13 Abs. 1 Nr. 4a bis 4c ErbStG, H E 21 Beispiel 3).");
  return posten;
}

function leseSteuer(l: HoldingLeser, heute: Tag): Auslandssteuer {
  const steuer = { staat: leseStaat(l), betrag: l.groesserNull("betrag"), entstandenAm: l.tag("entstandenAm") };
  if (steuer.entstandenAm > heute) l.melde("„entstandenAm“ liegt in der Zukunft. Angerechnet wird nur bezahlte Steuer. Lass den Eintrag bis dahin weg.");
  l.nur("erbschaftsteuer", true, "Angerechnet wird nur eine Steuer auf das Erbe oder Geschenk selbst. Nicht dazu gehören z. B. die kanadische Steuer auf Wertzuwachs und in Italien Hypothekarsteuer, Katastersteuer und Stempelsteuer (H E 21 ErbStH). Lass sie hier weg.");
  l.nur("endgueltig", true, "Angerechnet wird nur Steuer, die festgesetzt und bezahlt ist und die du nicht zurückbekommen oder senken kannst (§ 21 Abs. 1 ErbStG). Lass den Eintrag bis dahin weg.");
  l.nur("nurDafuer", true, "Der Betrag gilt auch für andere Personen oder für Sachen, die nicht unter „vermoegen“ in diesem Staat stehen. Trag nur den Teil ein, der auf dich und diese Sachen entfällt. Wie er aufzuteilen ist, rechnet das Programm nicht.");
  return steuer;
}

export function leseAusland(l: HoldingLeser, kopf: Pick<Schenkungsdatei, "art" | "am">, heute: Tag): Ausland {
  const erbfall = kopf.art === "erbfall";
  const geber = erbfall ? "Verstorbene" : "Schenker";
  const geberWohnte = l.auswahl("geberWohnte", ["deutschland", "ausland"]);
  l.nur("empfaengerInDeutschland", true, "Wohnt der Empfänger nicht in Deutschland, kann ein anderer Staat alles besteuern, oder Deutschland besteuert nur einen Teil. Das wird nicht unterstützt.");
  l.nur("weitererWohnsitz", false, `Der ${geber} oder der Empfänger hatte in den letzten zehn Jahren auch in einem anderen Staat eine Wohnung zum Leben oder ist umgezogen. Dann ist erst zu klären, welcher Staat was besteuern darf. Das wird nicht unterstützt.`);
  const a: Ausland = {
    geberWohnte,
    vermoegen: l.liste("vermoegen", (p) => lesePosten(p, geberWohnte === "deutschland")),
    steuern: l.hat("steuern") ? l.liste("steuern", (s) => leseSteuer(s, heute)) : [],
  };
  const staaten = new Set(a.vermoegen.map((v) => v.staat));
  const mitSteuer = a.steuern.map((s) => s.staat);
  if (a.vermoegen.length === 0) l.melde("„vermoegen“ ist leer. Dann den Abschnitt weglassen.");
  for (const s of new Set(mitSteuer)) {
    if (!staaten.has(s)) l.melde(`Unter „steuern“ steht ${staatsname(s)}, unter „vermoegen“ aber nichts von dort.`);
    if (mitSteuer.filter((x) => x === s).length > 1) l.melde(`${staatsname(s)} steht mehrmals unter „steuern“. Trag die Summe einmal ein.`);
  }
  if (geberWohnte === "ausland" && mitSteuer.length > 0 && staaten.size > 1) l.melde(`Der ${geber} wohnte im Ausland, und das Vermögen liegt in mehreren Staaten. Welche Steuer dann worauf angerechnet wird, teilt das Programm nicht auf.`);
  if (geberWohnte === "ausland" && a.vermoegen.some((v) => v.staat === "GR" && v.art === "anderes")) l.melde("Bewegliches Vermögen in Griechenland wird nicht unterstützt: Dafür gilt ein eigenes Abkommen von 1910, das keine Anrechnung nennt.");
  if (erbfall && geberWohnte === "ausland") l.nur("schweizerBuerger", false, "Der Verstorbene hatte die Schweizer Staatsangehörigkeit und wohnte im Ausland. Wohnte er in der Schweiz und ist auch der Erwerber Schweizer, darf Deutschland nicht das ganze Erbe besteuern (Art. 8 Abs. 2 des Abkommens mit der Schweiz). Das wird nicht unterstützt.");
  else if (erbfall && staaten.has(SCHWEIZ)) l.nur("schweizerBuerger", false, "Der Verstorbene hatte die Schweizer Staatsangehörigkeit. Eine Immobilie in der Schweiz ist dann in Deutschland steuerfrei und erhöht nur den Steuersatz (Art. 10 Abs. 1 Buchst. a des Abkommens). Das wird nicht unterstützt.");
  if (mitSteuer.includes(USA)) {
    if (!erbfall) l.melde("Schenkungsteuer der USA wird nicht unterstützt: Dort zahlt sie der Schenker. Ob sie beim Beschenkten angerechnet wird, ist für uns nicht amtlich belegt.");
    if (geberWohnte === "ausland") l.melde("Steuer der USA wird nur angerechnet, wenn der Verstorbene in Deutschland wohnte. Andere Fälle werden nicht unterstützt.");
    l.nur("usBuerger", false, "Der Verstorbene war Bürger der USA. Die USA besteuern dann sein ganzes Vermögen und rechnen selbst deutsche Steuer an (Art. 11 des Abkommens). Das wird nicht unterstützt.");
  }
  l.unbekannteFelder();
  return a;
}

/** Wert nach Abschlag und eigenen Schulden. Der Abschlag gilt außerhalb von EU und EWR nur für Staaten auf einer Liste des BMF, deshalb dort nicht. */
export function rechneAuslandsposten(p: Auslandsposten, am: Tag): Immobilienergebnis {
  const satz = ladeWissen("schenkung-immobilie", jahrVon(am)).wert("vermietetAbschlag");
  const befreitCent = p.vermietet && auslandswissen(am).datei.euEwr?.includes(p.staat) ? prozent(p.wert, satz) : 0;
  const lastenCent = summe(p.schulden.map((s) => s.betrag));
  if (lastenCent >= p.wert) throw new SteuernFehler(`Nicht unterstützt: Die Schulden bei „${p.was}“ sind zusammen ${alsText(lastenCent)}, so hoch wie der Wert (${alsText(p.wert)}) oder höher.`);
  const abziehbarCent = gekuerzt(lastenCent, { wertCent: p.wert, befreitCent });
  const restCent = p.wert - befreitCent - abziehbarCent;
  return {
    was: p.was, wertCent: p.wert, befreitCent, lastenCent, abziehbarCent, restCent,
    schritte: [
      { text: "Wert in Euro", betragCent: p.wert },
      ...(befreitCent > 0 ? [{ text: `Abschlag ${satz} % für vermietete Wohnungen`, betragCent: -befreitCent }] : []),
      ...(lastenCent > 0 ? [{ text: befreitCent > 0 ? `Abzug für Schulden, von ${alsText(lastenCent)} nur der steuerpflichtige Teil` : "Abzug für Schulden", betragCent: -abziehbarCent }] : []),
      { text: "Bleibt davon", betragCent: restCent },
    ],
  };
}

/**
 * Anrechnung je Staat (§ 21 Abs. 1 ErbStG, Rechenweg H E 21). `gesamtCent` ist alles, was nach Befreiungen und eigenen Schulden übrig ist.
 * Übrige Schulden, Erbfallkosten und Freibeträge teilt das Handbuch nicht auf. Sie ändern das Verhältnis nicht.
 */
export function rechneAnrechnung(a: Ausland, am: Tag, posten: readonly Immobilienergebnis[], gesamtCent: Cent, steuerCent: Cent, mitFrueheren: boolean): { anrechnungen: Anrechnung[]; schritte: Rechenschritt[]; hinweise: string[] } {
  const jahre = auslandswissen(am).wert("anrechnungJahre");
  const schritte: Rechenschritt[] = [{ text: "Deutsche Steuer vor der Anrechnung", betragCent: steuerCent }];
  const anrechnungen: Anrechnung[] = [];
  const hinweise: string[] = [];
  for (const s of a.steuern) {
    const staat = staatsname(s.staat);
    const [zuerst, danach] = s.entstandenAm < am ? [s.entstandenAm, am] : [am, s.entstandenAm];
    if (danach > plusMonate(zuerst, jahre * 12)) {
      hinweise.push(`${staat}: Zwischen der Steuer dort und der deutschen liegen mehr als ${jahre} Jahre. Sie wird deshalb nicht angerechnet (§ 21 Abs. 1 Satz 4 ErbStG).`);
      continue;
    }
    const dort = summe(a.vermoegen.flatMap((v, i) => (v.staat === s.staat ? [posten[i]?.restCent ?? 0] : [])));
    if (mitFrueheren && dort !== gesamtCent && steuerCent > 0) throw new SteuernFehler("Nicht unterstützt: Es gab frühere Erwerbe in den letzten zehn Jahren, und nur ein Teil des neuen Erwerbs liegt in dem Staat mit der Steuer. Wie der Höchstbetrag dann zu rechnen ist, ist für uns nicht amtlich belegt. Ohne „steuern“ rechnet das Programm eine Obergrenze.");
    // Zugunsten des Steuerpflichtigen auf volle Euro (H E 10.1, so auch H E 21 Beispiel 2)
    const hoechstensCent = Number((BigInt(steuerCent) * BigInt(dort) + BigInt(gesamtCent * 100 - 1)) / BigInt(gesamtCent * 100)) * 100;
    const angerechnetCent = Math.min(s.betrag, hoechstensCent, steuerCent);
    if (dort !== gesamtCent) schritte.push({ text: `${staat}: höchstens der Anteil, ${alsText(dort)} von ${alsText(gesamtCent)}`, betragCent: hoechstensCent });
    schritte.push({ text: `${staat}: Steuer dort`, betragCent: s.betrag }, { text: `${staat}: angerechnet`, betragCent: -angerechnetCent });
    anrechnungen.push({ staat, steuerCent: s.betrag, hoechstensCent, angerechnetCent });
  }
  return { anrechnungen, schritte, hinweise };
}

export function auslandshinweise(d: Schenkungsdatei, anrechnungen: readonly Anrechnung[], mitFrueheren: boolean, steuerCent: Cent): string[] {
  const a = d.ausland;
  if (!a) return [];
  const wissen = auslandswissen(d.am);
  const jahre = wissen.wert("anrechnungJahre");
  const mitSteuer = new Set(a.steuern.map((s) => s.staat));
  const stand = wissen.wert("abkommenStand");
  const spaeter = (s: Staat): string => (s === USA && d.art === "schenkung"
    ? "Ob Deutschland Schenkungsteuer der USA beim Beschenkten anrechnet, ist für uns nicht amtlich belegt. Fällt dort eine an, frag beim Finanzamt nach."
    : `Kommt sie noch, kann Deutschland sie auch später anrechnen, wenn sie innerhalb von ${jahre} Jahren entsteht (R E 21 Abs. 2 und 4 ErbStR). Rechne dann neu.`);
  const ohneAbschlag = steuerCent === 0 ? [] : a.vermoegen.filter((v) => v.vermietet && !wissen.datei.euEwr?.includes(v.staat));
  return [
    `Werte und Steuern im Ausland zählen in Euro, zum amtlichen Briefkurs vom ${tagAlsText(d.am)} (R E 21 Abs. 3 ErbStR).`,
    ...(a.vermoegen.some((v) => v.art === "immobilie") ? ["Bei einer Immobilie im Ausland zählt der Preis, den man beim Verkauf bekäme (§ 31 BewG). Das Finanzamt kann Nachweise verlangen."] : []),
    ...(anrechnungen.length > 0 ? ["Die Steuer aus dem Ausland wird nur auf Antrag angerechnet. Das Finanzamt braucht den Bescheid von dort und den Beleg über die Zahlung, oft mit beglaubigter Übersetzung (§ 21 Abs. 3 ErbStG)."] : []),
    ...(anrechnungen.some((x) => x.angerechnetCent < x.steuerCent) ? ["Was nicht angerechnet wird, erstattet Deutschland nicht (H E 21 ErbStH). Trag es auch nicht unter „abzuege“ ein."] : []),
    ...[...new Set(a.vermoegen.map((v) => v.staat))].filter((s) => !mitSteuer.has(s)).map((s) => `${staatsname(s)}: Hier ist keine Steuer eingetragen. Ob dort eine anfällt, prüft das Programm nicht. ${spaeter(s)}`),
    ...[...mitSteuer].filter((s) => abkommen(s, wissen) && !(s === SCHWEIZ && d.art === "schenkung") && s !== "GR").map((s) => `${staatsname(s)}: Es gilt ein Abkommen zur Erbschaftsteuer. Auch danach rechnet Deutschland die Steuer von dort an. Gelesen ist der Stand der Abkommen vom 01.01.${stand}${jahrVon(d.am) > stand ? `, der vom 01.01.${stand + 1} war noch nicht veröffentlicht. Prüf, ob sich etwas geändert hat` : ""}.${s === USA ? " Stell den Antrag innerhalb eines Jahres, nachdem die Steuer in den USA endgültig festgesetzt und bezahlt ist (Art. 11 Abs. 7)." : ""}`),
    ...(a.geberWohnte === "deutschland" && a.vermoegen.some((v) => v.staat === FRANKREICH) ? [FRANKREICH_OFFEN] : []),
    ...ohneAbschlag.map((v) => `${v.was}: Der Abschlag für vermietete Wohnungen gilt außerhalb von EU und EWR nur, wenn der Staat auf einer Liste des Bundesfinanzministeriums steht (§ 13d Abs. 3 Nr. 2 ErbStG). Das Programm zieht ihn nicht ab. Die Steuer ist deshalb eine Obergrenze.`),
    ...(a.geberWohnte === "ausland" && anrechnungen.length > 0 ? ["Angerechnet ist nur Steuer auf Vermögen in diesem anderen Staat. Besteuert er auch ein Konto in Deutschland, kann mehr anrechenbar sein (§ 21 Abs. 2 Nr. 2 ErbStG). Das rechnet das Programm nicht."] : []),
    ...(mitFrueheren && anrechnungen.length > 0 ? ["„steuer“ bei früheren Erwerben muss die deutsche Steuer vor einer Anrechnung sein (H E 21). Prüf das mit dem alten Bescheid."] : []),
  ];
}

/** Zeilen für die Anzeige */
export const auslandImBrief = (a: Ausland): string[] => a.vermoegen.flatMap((v) => [
  `- ${v.was}, ${staatsname(v.staat)}: ${alsText(v.wert)}`,
  ...(v.art === "immobilie" ? ["  Anschrift: [eintragen]"] : []),
  ...v.schulden.map((s) => `  Dazu übernommen: ${s.was}, ${alsText(s.betrag)}`),
]);

/** Diese Quellen zeigt das Ergebnis nur, wenn der Fall vorkommt. Abkommen stehen nur beim passenden Staat. */
const NUR_WENN: Readonly<Record<string, (a: Ausland) => boolean>> = {
  bewg31: (a) => a.vermoegen.some((v) => v.art === "immobilie"),
  bewg121: (a) => a.steuern.length > 0,
  erbstg13d: (a) => a.vermoegen.some((v) => v.vermietet),
  ewr: (a) => a.vermoegen.some((v) => v.vermietet),
};

export function auslandsquellen(d: Schenkungsdatei): Quelle[] {
  const a = d.ausland;
  if (!a) return [];
  return Object.entries(auslandswissen(d.am).datei.quellen)
    .filter(([id]) => (/^abkommen[A-Z]{2}$/.test(id) ? a.vermoegen.some((v) => id === `abkommen${v.staat}`) : (NUR_WENN[id]?.(a) ?? true))).map(([, q]) => q);
}
