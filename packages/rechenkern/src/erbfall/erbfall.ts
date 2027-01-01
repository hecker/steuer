import { type Tag, jahrVon, keinWerktag, landesfeiertage, naechsterWerktag, plusMonate, plusTage, spaeterer, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Quelle, type Wissen, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { fristSteuererklaerungen } from "../ueberblick/ueberblick.ts";
import { ERBFALL_NICHT_UNTERSTUETZT, type Erbfalldatei, type Nachlass, type OffeneErklaerung } from "./format.ts";
import { leseErbfall } from "./lesen.ts";

/**
 * sofort: ohne schuldhaftes Zögern, das Gesetz nennt keinen Tag. frist: Tag steht fest.
 * wartet: Die Frist hat noch nicht begonnen. ohne-frist: sinnvoll, aber ohne Termin.
 */
export type Dringlichkeit = "sofort" | "frist" | "wartet" | "ohne-frist";

export interface Erbfallschritt {
  /** Kennung für „erledigt“ */
  id: string;
  titel: string;
  wann: Dringlichkeit;
  frist: Tag | null;
  /** Wie die Frist gerechnet ist */
  fristText: string | null;
  vorbei: boolean;
  tun: string;
  /** Titel der Quellen */
  grundlage: string[];
}

export interface Erbfallergebnis {
  verstorben: string;
  erbe: string;
  todestag: Tag;
  heute: Tag;
  /** Was nach den Angaben gilt, in einem Satz */
  lage: string;
  /** Steht ganz oben, wenn die Frist zum Ausschlagen vorbei ist */
  warnung: string | null;
  schritte: Erbfallschritt[];
  erledigt: { id: string; titel: string }[];
  hinweise: string[];
  offeneRechtsfragen: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

interface Frist { frist: Tag; fristText: string }
type Entwurf = Omit<Erbfallschritt, "vorbei" | "grundlage" | "frist" | "fristText"> & { quellen: string[]; ende?: Frist };

const RAT = "einem Notariat oder Anwalt";
const BERATUNG = "einer Steuerberatung";

/** Endet die Frist am Wochenende oder an einem bundesweiten Feiertag, gilt der nächste Werktag. */
function bisWerktag(rechnerisch: Tag, rechnung: string, norm: string): Frist {
  const grund = keinWerktag(rechnerisch);
  const frist = naechsterWerktag(rechnerisch);
  return { frist, fristText: `${rechnung}${grund === null ? "" : `. Der ${tagAlsText(rechnerisch)} ist kein Werktag (${grund}), also gilt der nächste (${norm})`}` };
}

const nurTag = (frist: Tag, rechnung: string): Frist => ({ frist, fristText: rechnung });

function erklaerungsfrist(jahr: number): Frist {
  return { frist: fristSteuererklaerungen(jahr), fristText: `${ladeWissen("fristen", jahr).wert("steuererklaerung")} Monate nach Ende ${jahr}, an einem Wochenende oder Feiertag der nächste Werktag` };
}

/** Beginn und Ende der Frist zum Ausschlagen (§§ 1944, 187 Abs. 1, 188 Abs. 2, 193 BGB). null: Sie läuft noch nicht. */
function ausschlagungsfrist(d: Erbfalldatei, w: Wissen): Frist | null {
  if (d.berufung === "testament" && d.bekanntgabe === null) return null;
  const beginn = d.bekanntgabe === null ? d.kenntnis : spaeterer(d.kenntnis, d.bekanntgabe);
  const ausland = d.letzterWohnsitz === "nur-ausland" || d.erbeBeiFristbeginn === "ausland";
  const [ende, dauer] = ausland
    ? [plusMonate(beginn, w.wert("ausschlagungMonateAusland")), `${w.wert("ausschlagungMonateAusland")} Monate wegen Ausland`] as const
    : [plusTage(beginn, 7 * w.wert("ausschlagungWochen")), `${w.wert("ausschlagungWochen")} Wochen`] as const;
  return bisWerktag(ende, `${dauer} ab ${tagAlsText(beginn)}`, "§ 193 BGB");
}

function ausschlagung(frist: Frist | null, heute: Tag): Entwurf {
  const wie = `Willst du das Erbe nicht, erklärst du das persönlich beim Nachlassgericht, auch bei dem an deinem Wohnort, oder über ein Notariat. Ein einfacher Brief oder eine E-Mail reicht nicht. Die Erklärung muss bis zum letzten Tag beim Gericht sein, hol dir also früh einen Termin. Willst du erben, musst du hierfür nichts tun.`;
  const vorsicht = ` Bis du entschieden hast: nichts aus dem Nachlass verkaufen oder verteilen und keinen Erbschein beantragen, ohne vorher ein Notariat oder einen Anwalt zu fragen. Das kann als Annahme zählen.`;
  const basis = { id: "ausschlagen", titel: "Entscheiden, ob du das Erbe ausschlägst", quellen: ["bgb1943", "bgb1944", "bgb1945", "famfg344", "bgb193"] };
  if (frist === null) return { ...basis, wann: "wartet", tun: `Die Frist beginnt erst, wenn das Nachlassgericht dir das Testament bekannt gibt. Heb den Umschlag mit dem Datum auf und trag den Tag dann hier ein. ${wie}${vorsicht}` };
  if (frist.frist < heute) return { ...basis, wann: "frist", ende: frist, quellen: [...basis.quellen, "bgb1954"], tun: `Nach diesen Angaben gilt das Erbe als angenommen. Wolltest du es nicht, sprich sofort mit ${RAT}. In wenigen Fällen lässt sich das noch anfechten, auch dafür läuft eine kurze Frist.` };
  return { ...basis, wann: "frist", ende: frist, tun: wie + vorsicht };
}

const ohneBrief = (n: Nachlass): boolean => n.immobilie !== "keine" || n.betrieb !== "keiner" || n.gmbhAnteile !== "keine";

function erbschaftAnzeigen(d: Erbfalldatei, n: Nachlass): Entwurf {
  const monate = ladeWissen("schenkung", jahrVon(d.todestag)).wert("anzeigeMonate");
  const ausnahme = d.bekanntgabe !== null && !ohneBrief(n) && !n.auslandsvermoegen;
  const inhalt = ohneBrief(n)
    ? "Ein Brief reicht. Hinein gehören Name, Steuer-ID, Beruf und Anschrift von euch beiden, Todestag und Sterbeort, was du erbst und was es wert ist, ob du durch Gesetz oder Testament erbst, wie ihr verwandt seid, und frühere Geschenke. Ist der Wert noch unklar, schreib das dazu. Die Steuer rechnet dieses Programm bei Immobilie, Betrieb oder GmbH-Anteilen nicht, lass dir dabei helfen."
    : "Steuer und Vorlage für den Brief: „pnpm steuern schenkung“.";
  return {
    id: "erbschaft-anzeigen", wann: "frist", quellen: ["erbstg30"],
    titel: ausnahme ? "Prüfen, ob du das Erbe beim Finanzamt anzeigen musst" : "Das Erbe beim Finanzamt anzeigen",
    ende: bisWerktag(plusMonate(d.kenntnis, monate), `${monate} Monate ab ${tagAlsText(d.kenntnis)}`, "§ 108 Abs. 3 AO"),
    tun: `${ausnahme ? "Ein Gericht hat das Testament eröffnet. Geht daraus klar hervor, wie ihr verwandt seid, musst du nichts anzeigen. Im Zweifel zeig es an, das kostet nichts. " : "Das gilt auch, wenn du wahrscheinlich keine Steuer zahlst. Jeder Erbe macht das für sich. "}${inhalt}`,
  };
}

const gemeinsam = (d: Erbfalldatei): string => (d.miterben ? "Ihr Erben seid dafür gemeinsam verantwortlich. Sprecht ab, wer sich kümmert. " : "Als Erbe bist du dafür verantwortlich. ");

function steuererklaerung(d: Erbfalldatei, e: OffeneErklaerung, w: Wissen): Entwurf {
  const { jahr } = e;
  const todesjahr = jahr === jahrVon(d.todestag);
  const basis = { id: `steuererklaerung-${jahr}`, quellen: ["ao45", "ao149", "estdv56", "estg46"] };
  const umfang = todesjahr ? `Sie geht vom 1. Januar bis zum Todestag. Was danach dazukommt, gehört in die Erklärung der Erben. ` : "";
  const ehe = todesjahr && d.ehepartner !== "keiner"
    ? `Waren beide verheiratet und nicht dauernd getrennt, ist für ${jahr} noch eine gemeinsame Erklärung möglich. ${d.ehepartner === "erbe" ? "Gibt es weitere Erben, müssen sie zustimmen. " : "Der Ehepartner und die Erben entscheiden das zusammen. "}`
    : "";
  const quellen = ehe === "" ? basis.quellen : [...basis.quellen, "esth26"];
  const titel = `Steuererklärung ${jahr} für ${d.verstorben} abgeben`;
  if (e.pflicht === "nein") {
    const jahre = w.wert("freiwilligJahre");
    return { ...basis, quellen: [...quellen, "ao169"], wann: "frist", titel: `Steuererklärung ${jahr} für ${d.verstorben}, freiwillig`, ende: nurTag(`${jahr + jahre}-12-31`, `${jahre} Jahre ab Ende ${jahr}`), tun: `Nur nötig, wenn ihr Geld vom Finanzamt zurückhaben wollt, z. B. zu viel Lohnsteuer. ${umfang}${ehe}`.trim() };
  }
  const unklar = e.pflicht === "unklar" ? "Ob sie Pflicht ist, steht noch nicht fest. Frag beim Finanzamt der verstorbenen Person nach, am besten mit der Steuernummer aus dem letzten Bescheid. " : "";
  if (!unterstuetzteJahre("fristen").includes(jahr)) {
    return { ...basis, quellen, wann: "sofort", titel, tun: `${unklar}${gemeinsam(d)}Die übliche Frist ist vorbei, das Programm rechnet sie für ${jahr} nicht. Ruf bald beim Finanzamt an und frag, bis wann ihr abgeben könnt.` };
  }
  return {
    ...basis, quellen, wann: "frist", titel,
    ende: erklaerungsfrist(jahr),
    tun: `${unklar}${gemeinsam(d)}${umfang}${ehe}Macht das eine Steuerberatung, ist meist länger Zeit. Fehlen noch Unterlagen, geht vor dem Termin auch ein Brief an das Finanzamt mit der Bitte um mehr Zeit.`,
  };
}

/** Gemeinsame Einkünfte aus Miete oder Betrieb: für das Todesjahr und jedes weitere beendete Jahr bis zur Teilung. */
function feststellungen(d: Erbfalldatei, heute: Tag, hinweise: string[]): Entwurf[] {
  const bis = Math.max(jahrVon(d.todestag), d.geteiltAm === null ? jahrVon(heute) - 1 : Math.min(jahrVon(d.geteiltAm), jahrVon(heute)));
  const jahre = Array.from({ length: bis - jahrVon(d.todestag) + 1 }, (_, i) => jahrVon(d.todestag) + i);
  const bekannt = jahre.filter((j) => unterstuetzteJahre("fristen").includes(j));
  if (bekannt.length < jahre.length) hinweise.push(`Für die gemeinsame Erklärung der Erben ab ${Math.max(...bekannt) + 1} rechnet das Programm noch keine Frist. Sie ist trotzdem nötig.`);
  return bekannt.map((jahr) => ({
    id: `feststellung-${jahr}`, titel: `Gemeinsame Erklärung der Erben für ${jahr} abgeben`, wann: "frist", quellen: ["ao180", "ao181", "ao149", "teilung"],
    ende: erklaerungsfrist(jahr),
    tun: "Solange euch Mietwohnung oder Betrieb zusammen gehören, erklärt ihr die Einkünfte daraus gemeinsam (Erklärung zur gesonderten und einheitlichen Feststellung), über ELSTER. Gibt einer sie ab, reicht das für alle. Das Finanzamt teilt das Ergebnis nach Erbteilen auf, und jeder übernimmt seinen Teil in die eigene Steuererklärung. Das gilt für jedes Jahr bis zur Teilung. In ganz einfachen Fällen kann das Finanzamt darauf verzichten, frag nach.",
  }));
}

/** Endet die Tätigkeit am Todestag, zählt der Monat ab dem Tag danach und schließt ihn ein, wie bei der Jahreserklärung. */
function umsatzsteuerEnde(todestag: Tag, w: Wissen): Frist {
  const jahr = jahrVon(todestag);
  if (todestag === tag(jahr, 12, 31)) return erklaerungsfrist(jahr);
  const monate = w.wert("umsatzsteuerMonate");
  const beginn = plusTage(todestag, 1);
  const spaeter = plusMonate(beginn, monate);
  const ende = spaeter.slice(8) < beginn.slice(8) ? spaeter : plusTage(spaeter, -1);
  return bisWerktag(ende, `${monate} Monat nach dem ${tagAlsText(todestag)}`, "§ 108 Abs. 3 AO");
}

function betrieb(d: Erbfalldatei, n: Nachlass, w: Wissen): Entwurf[] {
  if (n.betrieb === "keiner") return [];
  const gewerbe = n.betrieb === "gewerbe";
  const monat = w.wert("betriebAnzeigeMonate");
  const schritte: Entwurf[] = [{
    id: "betrieb-melden", titel: gewerbe ? "Den Betrieb bei Gemeinde und Finanzamt melden" : "Die Praxis oder das Büro beim Finanzamt melden", wann: "frist",
    quellen: gewerbe ? ["ao138", "gewo14", "estg6"] : ["ao138", "estg6"],
    ende: bisWerktag(plusMonate(d.todestag, monat), `${monat} Monat ab dem Todestag, vorsichtig gerechnet`, "§ 108 Abs. 3 AO"),
    tun: `${gewerbe ? "Führst du den Betrieb weiter, meldest du ihn auf dich an. Hört er auf, meldest du ihn ab." : "Sag, ob du weitermachst oder ob die Tätigkeit endet. Für manche Berufe brauchst du selbst die Zulassung."} Machst du weiter, kommt der Fragebogen zur steuerlichen Erfassung in ELSTER dazu. Den Betrieb übernimmst du steuerlich mit den bisherigen Werten. Bevor du verkaufst oder schließt, sprich mit ${BERATUNG}.`,
  }];
  if (!n.kleinunternehmer) schritte.push({
    id: "umsatzsteuer-verstorben", titel: `Umsatzsteuer-Jahreserklärung für ${d.verstorben} klären`, wann: "frist", quellen: ["ustg18", "ustae26"], ende: umsatzsteuerEnde(d.todestag, w),
    tun: "Die verstorbene Person war Unternehmer, du wirst das nicht automatisch. Ihre letzte Jahreserklärung kann deshalb schon bald fällig sein. Frag das Finanzamt, bis wann es sie haben will. Laufende Voranmeldungen gehen weiter.",
  });
  if (n.handelsgeschaeft) schritte.push({
    id: "handelsgeschaeft", titel: "Entscheiden, ob du das Geschäft weiterführst", wann: "frist", quellen: ["hgb27"],
    ende: nurTag(plusMonate(d.kenntnis, w.wert("handelsgeschaeftMonate")), `${w.wert("handelsgeschaeftMonate")} Monate ab ${tagAlsText(d.kenntnis)}, nicht auf einen Werktag verschoben`),
    tun: `Führst du ein kaufmännisches Geschäft länger weiter, kannst du für alte Schulden des Geschäfts mit deinem eigenen Geld haften. Sprich vor diesem Tag mit ${RAT}. Kannst du das Erbe noch ausschlagen, endet diese Frist nicht vor der zum Ausschlagen.`,
  });
  return schritte;
}

function immobilie(d: Erbfalldatei, n: Nachlass, w: Wissen): Entwurf[] {
  if (n.immobilie === "keine") return [];
  const jahre = w.wert("grundbuchJahre");
  return [
    {
      id: "grundbuch", titel: "Das Grundbuch ändern lassen", wann: "frist", quellen: ["gbo82", "gbo35", "gnotkg"],
      ende: nurTag(plusMonate(d.todestag, 12 * jahre), `${jahre} Jahre ab dem Todestag, danach kostet die Eintragung Gebühren`),
      tun: "Stell beim Grundbuchamt den Antrag, die Erben einzutragen. Bis zu diesem Tag ist die Eintragung selbst kostenlos. Als Nachweis brauchst du einen Erbschein oder ein Testament vom Notar mit der Niederschrift vom Gericht, dass es eröffnet wurde.",
    },
    ...(n.immobilie === "vermietet" ? [{
      id: "vermietung", titel: "Die Mieteinnahmen nach dem Todestag trennen", wann: "ohne-frist", quellen: ["estdv11d"],
      tun: "Miete bis zum Todestag gehört in die letzte Steuererklärung der verstorbenen Person, spätere in die der Erben. Die Abschreibung führst du mit den alten Werten weiter. Such dafür die alten Steuererklärungen und den Kaufvertrag heraus.",
    } satisfies Entwurf] : []),
  ];
}

function vermoegen(n: Nachlass): Entwurf[] {
  const schritte: Entwurf[] = [];
  if (n.depot) schritte.push({
    id: "depot", titel: "Der Bank sagen, dass das Depot geerbt ist", wann: "ohne-frist", quellen: ["estg43", "estg43a"],
    tun: "Sag das, bevor Aktien oder Fonds in ein anderes Depot gehen. Dann gilt der Übertrag nicht als Verkauf, und es wird keine Steuer abgezogen. Lass die alten Kaufdaten mitgeben, sie zählen später auch für dich. Bitte die Bank außerdem um die Steuerbescheinigung für das Todesjahr.",
  });
  if (n.gmbhAnteile !== "keine") schritte.push({
    id: "gesellschafterliste", titel: "Die Firma informieren und die Gesellschafterliste ändern lassen", wann: "sofort", quellen: ["gmbhg16", "gmbhg18", "gmbhg40", "estg17"],
    tun: `Gegenüber der GmbH oder UG zählst du erst als Gesellschafter, wenn du in der Liste beim Handelsregister stehst. Gib der Geschäftsführung den Nachweis, dass du erbst, sie reicht die neue Liste ein. Mehrere Erben stimmen nur gemeinsam ab. Lies im Gesellschaftsvertrag nach, was im Todesfall gilt, dort können kurze Fristen stehen. War die verstorbene Person allein in der Geschäftsführung, sprich sofort mit ${RAT}. Heb Kaufverträge auf: Beim späteren Verkauf zählt, was die verstorbene Person bezahlt hat.`,
  });
  if (n.gmbhAnteile === "eingebracht") schritte.push({
    id: "sperrfrist", titel: "Die Sperrfrist der eingebrachten Anteile weiterführen", wann: "ohne-frist", quellen: ["umwstg22"],
    tun: "Der jährliche Nachweis beim Finanzamt geht auf dich über. Die Termine rechnet „pnpm steuern anteilstausch“. Ein verpasster Nachweis kann viel Steuer kosten.",
  });
  return schritte;
}

function unversteuert(n: Nachlass): Entwurf[] {
  if (n.unversteuert === "nein") return [];
  const nie = n.unversteuert === "nie-erklaert";
  return [{
    id: "nacherklaeren", titel: "Unversteuertes Geld beim Finanzamt melden", wann: "sofort", quellen: nie ? ["ao45", "ao149", "ao371"] : ["ao153", "aeao153", "ao45", "ao371"],
    tun: `${nie
      ? "Hat die verstorbene Person für diese Einkünfte nie eine Steuererklärung abgegeben, musst du als Erbe das nachholen."
      : "Merkst du, dass eine Steuererklärung der verstorbenen Person falsch war, musst du das dem Finanzamt unverzüglich sagen. Die genauen Zahlen darfst du nachreichen."}${n.unversteuert === "unklar" ? " Hat sie nie eine abgegeben, musst du die Erklärung nachholen." : ""} Wusstest du nichts davon, musst du dir keine Vorwürfe machen. Die fehlende Steuer geht aber als Schuld auf dich über, und zu lange warten ist riskant. Geh noch diese Woche zu ${BERATUNG} oder einem Anwalt für Steuerrecht. Hast du schon früher davon gewusst oder eine gemeinsame Erklärung mit unterschrieben, sprich zuerst mit dem Anwalt und dann erst mit dem Finanzamt.`,
  }];
}

function allgemein(d: Erbfalldatei): Entwurf[] {
  return [
    ...(d.testamentZuHause ? [{
      id: "testament-abgeben", titel: "Das Testament beim Nachlassgericht abgeben", wann: "sofort", quellen: ["bgb2259"],
      tun: "Wer ein Testament findet, muss es unverzüglich beim Nachlassgericht abgeben, auch wenn es ungültig aussieht oder schon jeder den Inhalt kennt. Lass dir die Abgabe bestätigen und behalte eine Kopie.",
    } satisfies Entwurf] : []),
    ...(d.nachlass?.schuldenHoeher ? [{
      id: "schulden", titel: "Wegen der Schulden beraten lassen", wann: "sofort", quellen: ["bgb1943", "bgb1980"],
      tun: `Mit dem Erbe übernimmst du auch Schulden. ${d.entscheidung === "offen" ? "Solange die Frist läuft, kannst du noch ausschlagen. " : ""}Sind die Schulden höher als das Vermögen und bleibst du Erbe, musst du unverzüglich ein Nachlassinsolvenzverfahren beantragen, sonst haftest du für den Schaden. Sprich sofort mit ${RAT} und frag dort auch, welche Rechnungen du bis dahin bezahlen darfst.`,
    } satisfies Entwurf] : []),
  ];
}

const RANG: Record<Dringlichkeit, number> = { sofort: 0, frist: 1, wartet: 2, "ohne-frist": 3 };
/** Diese Schritte haben ein eigenes Feld in der Datei. */
const EIGENES_FELD = (id: string): boolean => id === "ausschlagen" || id.startsWith("steuererklaerung-");

function fertig(e: Entwurf, w: Wissen, heute: Tag): Erbfallschritt {
  const { quellen, ende, ...rest } = e;
  return { ...rest, frist: ende?.frist ?? null, fristText: ende?.fristText ?? null, vorbei: ende !== undefined && ende.frist < heute, grundlage: quellen.map((q) => quelle(w, q).titel) };
}

function quelle(w: Wissen, id: string): Quelle {
  const q = w.datei.quellen[id];
  if (!q) throw new Error(`Quelle ${id} fehlt im Wissen zum Erbfall.`);
  return q;
}

function offeneFragen(d: Erbfalldatei, n: Nachlass | null, w: Wissen): string[] {
  const offen = (name: string, gilt: boolean): string[] => (gilt ? [`${w.datei.werte[name]?.text ?? ""}.`] : []);
  return [
    ...offen("kurzerAufenthaltImAusland", d.erbeBeiFristbeginn === "kurz-ausland" && d.letzterWohnsitz === "inland"),
    ...offen("betriebAnzeigeErbfall", n !== null && n.betrieb !== "keiner"),
    ...offen("umsatzsteuerErbfall", n !== null && n.betrieb !== "keiner" && !n.kleinunternehmer),
    ...offen("handelsgeschaeftWochenende", n?.handelsgeschaeft === true),
    ...offen("feststellungKapital", d.miterben && n?.depot === true),
  ];
}

/** Liste der Schritte mit Fristen. Ob jemand annehmen oder ausschlagen soll und was im Testament steht, entscheidet das Programm nicht. */
export function berechneErbfall(inhalt: string, heute: Tag): Erbfallergebnis {
  const d = leseErbfall(inhalt, heute);
  const w = ladeWissen("erbfall", jahrVon(d.todestag));
  const n = d.nachlass;
  const hinweise: string[] = [];
  const frist = ausschlagungsfrist(d, w);
  const entwuerfe = allgemein(d);
  let lage: string;
  let warnung: string | null = null;

  if (n === null) {
    if (frist !== null && d.ausgeschlagenAm !== null && d.ausgeschlagenAm > frist.frist) {
      throw new SteuernFehler(`Das Ausschlagen am ${tagAlsText(d.ausgeschlagenAm)} war nach diesen Angaben zu spät. Die Frist endete am ${tagAlsText(frist.frist)} (${frist.fristText}). Dann könntest du doch Erbe sein (§ 1943 BGB). Bitte prüf die Daten und sprich sofort mit ${RAT}. Die Fristen beim Finanzamt laufen in der Zwischenzeit weiter.`);
    }
    lage = "Du hast das Erbe ausgeschlagen. Damit bist du nicht Erbe und musst für den Nachlass keine Steuererklärung und keine Anzeige abgeben.";
    hinweise.push(
      "An deine Stelle rückt, wer ohne dich geerbt hätte, oft deine eigenen Kinder (§ 1953 BGB). Auch sie müssen sich dann entscheiden, mit eigener Frist. Bei minderjährigen Kindern frag sofort beim Gericht nach.",
      "Bekommst du trotz des Ausschlagens etwas, z. B. eine Abfindung, einen Pflichtteil oder eine Lebensversicherung, kann dafür Erbschaftsteuer anfallen. Dann gilt auch die Anzeige beim Finanzamt.",
      ...(d.ehepartner === "erbe" ? [`Deine eigene Steuererklärung für ${jahrVon(d.todestag)} bleibt. Ob eine gemeinsame Erklärung mit deinem verstorbenen Ehepartner noch geht, entscheiden jetzt die anderen Erben mit dir.`] : []),
    );
  } else {
    lage = d.entscheidung === "angenommen" ? "Du hast das Erbe angenommen." : "Du hast noch nicht entschieden, ob du das Erbe annimmst. Die übrigen Fristen laufen trotzdem.";
    if (d.entscheidung === "offen") {
      entwuerfe.push(ausschlagung(frist, heute));
      if (frist !== null && frist.frist < heute) warnung = `Die Frist zum Ausschlagen war nach diesen Angaben am ${tagAlsText(frist.frist)} zu Ende. Das Erbe gilt damit als angenommen (§ 1943 BGB). Prüf bitte die Daten. Wolltest du nicht erben, sprich sofort mit ${RAT}.`;
      if (frist === null && d.testamentZuHause) hinweise.push("Die Frist zum Ausschlagen beginnt erst nach der Bekanntgabe durch das Gericht. Das ist kein Grund, das Testament zurückzuhalten.");
      if (frist !== null && landesfeiertage(jahrVon(frist.frist)).has(frist.frist)) hinweise.push(`Der ${tagAlsText(frist.frist)} ist in einzelnen Ländern Feiertag. Plane das Ausschlagen für einen Tag davor.`);
      if (d.berufung === "unklar") hinweise.push("Es ist noch unklar, ob du durch Gesetz oder durch ein Testament erbst. Das Programm rechnet die Frist zum Ausschlagen deshalb ab dem frühesten Tag. Frag beim Nachlassgericht, ob es ein Testament gibt.");
      if (d.berufung === "gesetz" && d.testamentZuHause) hinweise.push("Liegt ein Testament zu Hause, steht vielleicht jemand anderes als Erbe darin. Halte dich bis zur Klärung an die Frist, die hier steht.");
      hinweise.push(`Ob sich das Ausschlagen lohnt und was dir dann als Pflichtteil bleibt, klärst du mit ${RAT}. Rückgängig machen lässt es sich fast nie.`);
      if (warnung === null && (ohneBrief(n) || n.depot)) hinweise.push("Grundbuch, Depot, Firma oder Betrieb lass erst auf dich umschreiben, wenn du sicher erben willst. Läuft dafür vorher eine Frist ab, frag dort, wie du sie einhältst, ohne das Erbe anzunehmen.");
    }
    entwuerfe.push(
      ...unversteuert(n), erbschaftAnzeigen(d, n),
      ...d.erklaerungen.filter((e) => e.stand === "offen").map((e) => steuererklaerung(d, e, w)),
      ...(d.miterben && (n.immobilie === "vermietet" || n.betrieb !== "keiner") ? feststellungen(d, heute, hinweise) : []),
      ...betrieb(d, n, w), ...immobilie(d, n, w), ...vermoegen(n),
    );
    if (d.miterben) {
      const monate = w.wert("teilungMonate");
      hinweise.push(
        "Bis ihr geteilt habt, gehört euch alles gemeinsam, und ihr verwaltet es zusammen (§§ 2032 und 2038 BGB).",
        ...(d.geteiltAm === null ? [`Einigt ihr euch bis ${tagAlsText(plusMonate(d.todestag, monate))} verbindlich, wer was bekommt, behandelt das Finanzamt laufende Einkünfte in der Regel so, als hättet ihr gleich geteilt (${quelle(w, "teilung").titel}, Tz. 8). Das ist keine Pflicht. Zahlt einer dem anderen etwas dafür, sprecht vorher mit ${BERATUNG}.`] : []),
      );
    }
    if (d.ehepartner === "erbe") hinweise.push(`Für ${jahrVon(d.todestag) + 1} bekommst du meist noch den günstigen Tarif für Ehepaare, obwohl du allein bist (§ 32a Abs. 6 Nr. 1 EStG). Er gilt, wenn ihr beim Tod nicht dauernd getrennt wart und du nicht wieder geheiratet hast.`);
    if (d.letzterWohnsitz === "nur-ausland") hinweise.push("Der letzte Wohnsitz war im Ausland. Ob und welche deutschen Steuererklärungen dann nötig sind, prüft dieses Programm nicht. Auch der andere Staat kann Steuer und Fristen haben.");
    if (n.auslandsvermoegen) hinweise.push("Für Vermögen im Ausland kann auch dort Steuer anfallen, mit eigenen Fristen. Frag dort nach.");
  }

  const alle = entwuerfe.map((e) => fertig(e, w, heute));
  const unbekannt = d.erledigt.filter((id) => EIGENES_FELD(id) || !alle.some((s) => s.id === id));
  if (unbekannt.length > 0) {
    const moeglich = alle.map((s) => s.id).filter((id) => !EIGENES_FELD(id));
    throw new SteuernFehler(`„erledigt“: ${unbekannt.join(", ")} gibt es hier nicht. Möglich: ${moeglich.join(", ") || "nichts"}. Das Ausschlagen steht in „entscheidung“, abgegebene Steuererklärungen in „steuererklaerungen“.`);
  }
  const fertigeIds = new Set(d.erledigt);
  const benutzt = new Set(entwuerfe.flatMap((e) => e.quellen));
  return {
    verstorben: d.verstorben, erbe: d.erbe, todestag: d.todestag, heute, lage, warnung,
    schritte: alle.filter((s) => !fertigeIds.has(s.id)).sort((a, b) => RANG[a.wann] - RANG[b.wann] || (a.frist ?? "").localeCompare(b.frist ?? "")),
    erledigt: alle.filter((s) => fertigeIds.has(s.id)).map(({ id, titel }) => ({ id, titel })),
    hinweise, offeneRechtsfragen: offeneFragen(d, n, w),
    quellen: Object.entries(w.datei.quellen).filter(([id]) => benutzt.has(id)).map(([, q]) => q),
    nichtUnterstuetzt: ERBFALL_NICHT_UNTERSTUETZT,
  };
}
