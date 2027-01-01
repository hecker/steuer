/** Was nach einem Verstoß von der Steuerbefreiung für einen GmbH-Anteil bleibt (§ 13a Abs. 3 und 6, § 19a Abs. 5 ErbStG) */
import { type Tag, landesfeiertage, jahrVon, plusMonate, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import type { Firmenanteil } from "./firmenanteil-format.ts";
import { type Block, type Firmenanteilergebnis, type Schritt, abzugsbetrag, euroAuf, fristende } from "./firmenanteil.ts";

/** Ersetzt die Befreiung, mit der die Steuer zuerst gerechnet wurde */
export interface Korrektur {
  steuerfreiCent: Cent;
  /** Teil, auf den es noch die Entlastung nach § 19a ErbStG gibt */
  entlastetCent: Cent;
  /** Entlastung bleibt so hoch wie vor dem Verstoß */
  entlastungFest: boolean;
}

export interface Verstossfolge {
  /** Vom übertragenen Anteil ist nichts mehr da */
  ganzWeg: boolean;
  gruende: string[];
  anzeigen: { was: string; bis: Tag }[];
  /** Die erste führt zur ausführlichen Rechnung. Mehrere, wenn das Recht offen ist, die Steuer liegt dann dazwischen */
  korrekturen: Korrektur[];
  rechnung: Block[];
  offeneRechtsfragen: string[];
  hinweise: string[];
}

interface Verlust { am: Tag; was: string; nennbetrag: Cent }

/** Was vom geschenkten oder geerbten Anteil verkauft oder durch Auflösung verloren ist */
function verluste(f: Firmenanteil, ende: Tag, hinweise: string[]): Verlust[] {
  const v = f.verstoss;
  if (!v) return [];
  // Zuerst gelten die Anteile als verkauft, die der Empfänger schon vorher hatte (R E 13a.16 Abs. 1 Satz 3)
  let eigene = v.vorherGehalten;
  let uebrig = f.uebertragen;
  const liste: Verlust[] = [];
  // Mehrere Verkäufe am selben Tag sind ein Verstoß mit einer Frist
  const jeTag = new Map<Tag, Cent>();
  for (const x of v.verkaeufe) jeTag.set(x.am, (jeTag.get(x.am) ?? 0) + x.nennbetrag);
  for (const [am, nennbetrag] of jeTag) {
    const x = { am, nennbetrag };
    const davonEigene = Math.min(eigene, x.nennbetrag);
    eigene -= davonEigene;
    const betroffen = x.nennbetrag - davonEigene;
    if (davonEigene > 0) hinweise.push(`Verkauf vom ${tagAlsText(x.am)}: ${alsText(davonEigene)} Nennbetrag gelten als Anteile, die dir schon vorher gehörten. Davon geht das Finanzamt in der Regel aus (R E 13a.16 Abs. 1 Satz 3).`);
    if (betroffen === 0) continue;
    if (x.am > ende) { hinweise.push(`Der Verkauf vom ${tagAlsText(x.am)} liegt nach der Behaltensfrist und ist kein Verstoß.`); continue; }
    uebrig -= betroffen;
    liste.push({ am: x.am, was: `Verkauf vom ${tagAlsText(x.am)}`, nennbetrag: betroffen });
  }
  if (v.aufgeloestAm && uebrig > 0) {
    if (v.aufgeloestAm > ende) hinweise.push(`Die Auflösung am ${tagAlsText(v.aufgeloestAm)} liegt nach der Behaltensfrist und ist kein Verstoß.`);
    else liste.push({ am: v.aufgeloestAm, was: `Auflösung der Gesellschaft am ${tagAlsText(v.aufgeloestAm)}`, nennbetrag: uebrig });
  }
  return liste;
}

/** null: kein Verstoß, oder es steht noch keiner fest */
export function verstossfolge(f: Firmenanteil, e: Firmenanteilergebnis, heute: Tag, klasse: number, wissen: Wissen): Verstossfolge | null {
  const u = e.ueberwachung;
  if (!u || e.abschlag === null) {
    if (f.verstoss) e.hinweise.push("Der Anteil war nicht steuerfrei. Ein Verkauf oder eine Auflösung löst deshalb keine Nachsteuer aus.");
    return null;
  }
  const { stand } = f;
  const hinweise: string[] = [];
  const weg = verluste(f, u.ende, hinweise);
  e.hinweise.push(...hinweise.splice(0));
  const ganzWeg = summe(weg.map((x) => x.nennbetrag)) === f.uebertragen;
  const letzter = weg.at(-1)?.am ?? null;

  const zuVielCent = u.ausschuettung.zuVielCent ?? 0;
  const ausschuettungFest = stand !== null && zuVielCent > 0 && stand.ausschuettungenBis === u.ausschuettung.bis;
  if (weg.length > 0 && zuVielCent > 0 && (ausschuettungFest || ganzWeg)) throw new SteuernFehler("Nicht unterstützt: Der Anteil ist verkauft oder die Firma aufgelöst, und die Ausschüttungen liegen über der Grenze. Wie beides zusammen zählt, sagt keine amtliche Quelle. Bitte an eine Steuerberatung wenden. Für die Anzeige beim Finanzamt läuft nur ein Monat (§ 13a Abs. 7 ErbStG).");
  const zuVielAusgeschuettet = ausschuettungFest ? Math.min(e.beguenstigtCent, zuVielCent) : 0;
  if (weg.length > 0 && !ganzWeg && f.pool && e.poolNoetig) throw new SteuernFehler("Nicht unterstützt: Ein Teil des Anteils ist weg, und die Befreiung hing am Poolvertrag. Ob der Rest noch begünstigt ist, hängt vom Pool ab (R E 13a.17). Bitte an eine Steuerberatung wenden. Für die Anzeige beim Finanzamt läuft nur ein Monat (§ 13a Abs. 7 ErbStG).");

  const mindest = u.lohnsumme;
  if (ganzWeg && mindest && stand?.bis !== letzter) throw new SteuernFehler(`firmenanteil.stand: Der ganze Anteil ist weg. Dann zählt auch, wie viel Lohn bis dahin gezahlt war (R E 13a.19 Abs. 3). Trag bei „bis“ den ${tagAlsText(letzter as Tag)} ein und bei „lohnsumme“ die Löhne bis zu diesem Tag.`);
  const lohnFest = mindest !== null && stand !== null && (ganzWeg || stand.bis === u.ende);
  const lohnFehlt = lohnFest ? (mindest.fehltCent ?? 0) : 0;
  if (weg.length === 0 && zuVielAusgeschuettet === 0 && lohnFehlt === 0) return null;

  const gruende: string[] = [];
  const anzeigen: Verstossfolge["anzeigen"] = [];
  const offeneRechtsfragen: string[] = [];
  const schritte: Schritt[] = [{ text: "Begünstigter Teil des Anteils", betragCent: e.beguenstigtCent }];
  const satz = e.abschlag;
  const voll = (cent: Cent): Cent => Math.min(cent, euroAuf(cent, satz, 100));
  const monat = wissen.wert("anzeigeVerstossMonate");

  let verloren = 0;
  let zeitanteilig = 0;
  const jeVerlust: Schritt[] = [];
  let nennbetragWeg = 0;
  for (const x of weg) {
    // Aus der Summe gerechnet, damit beim Verkauf in Teilen kein Cent übrig bleibt
    nennbetragWeg += x.nennbetrag;
    const teil = anteil(e.beguenstigtCent, nennbetragWeg, f.uebertragen) - verloren;
    verloren += teil;
    const bleibt = u.zeitraeume.find((z) => x.am <= z.bis)?.bleibt ?? 0;
    const rest = Math.min(voll(teil), euroAuf(voll(teil), bleibt, u.jahre));
    zeitanteilig += rest;
    gruende.push(`${x.was}: ${alsText(x.nennbetrag)} Nennbetrag, im ${bleibt + 1}. Jahr. Vom Abschlag darauf bleiben ${bleibt} von ${u.jahre} Teilen`);
    schritte.push({ text: `${x.was}, betroffener Wert`, betragCent: -teil });
    jeVerlust.push({ text: `Abschlag auf den Teil vom ${tagAlsText(x.am)}, ${bleibt} von ${u.jahre} Teilen`, betragCent: rest });
    anzeigen.push({ was: x.was, bis: fristende(x.am, monat) });
  }

  interface Variante { zuViel: Cent; lohn: boolean }
  const rechneVariante = ({ zuViel, lohn }: Variante) => {
    const rest = e.beguenstigtCent - verloren - zuViel;
    const abschlagRest = voll(rest);
    // Der Abzugsbetrag richtet sich nach dem, was noch begünstigt ist, nicht nach den Löhnen (R E 13a.19 Abs. 1 und 2)
    const abzug = satz === wissen.wert("abschlagOption") ? 0 : abzugsbetrag(rest - abschlagRest, wissen);
    const nachVerstoss = abschlagRest + zeitanteilig;
    const ganz = voll(e.beguenstigtCent);
    const nachLohn = lohn && mindest ? Math.min(ganz, euroAuf(ganz, mindest.mindestensCent - lohnFehlt, mindest.mindestensCent)) : ganz;
    return { rest, abschlagRest, abzug, nachVerstoss, nachLohn, abschlag: Math.min(nachVerstoss, nachLohn) };
  };

  if (zuVielAusgeschuettet > 0) {
    gruende.push(`Ausschüttungen bis ${tagAlsText(u.ausschuettung.bis)}: ${alsText(zuVielCent)} über der Grenze. Dafür fallen Abschlag und Abzugsbetrag ganz weg, ohne Kürzung nach Jahren`);
    anzeigen.push({ was: "Zu hohe Ausschüttungen", bis: fristende(u.ausschuettung.bis, monat) });
    schritte.push({ text: "Zu viel ausgeschüttet", betragCent: -zuVielAusgeschuettet });
    hinweise.push("Ab wann bei zu hohen Ausschüttungen der Monat für die Anzeige läuft, sagt keine amtliche Quelle. Gerechnet ist ab dem Ende des letzten Wirtschaftsjahrs in der Frist. Warte nicht bis zum letzten Tag.");
  }
  if (lohnFehlt > 0 && mindest) {
    const prozent = anteil(lohnFehlt, 10_000, mindest.mindestensCent) / 100;
    gruende.push(`Löhne: ${alsText(lohnFehlt)} zu wenig, das sind ${String(prozent).replace(".", ",")} % der Mindestlohnsumme. Um so viel sinkt der Abschlag`);
    anzeigen.push({ was: "Zu niedrige Löhne", bis: mindest.anzeigeBis });
    if (ganzWeg) hinweise.push("Auch zu niedrige Löhne musst du anzeigen (§ 13a Abs. 7 Satz 1 ErbStG). Am einfachsten meldest du sie zusammen mit dem Verkauf oder der Auflösung.");
  }

  // Erste Variante: die höchste Nachsteuer. Nur sie steht ausführlich in der Ausgabe.
  const hoechste: Variante = { zuViel: zuVielAusgeschuettet, lohn: lohnFehlt > 0 };
  const h = rechneVariante(hoechste);
  const korrektur = (v: Variante, entlastungFest = false): Korrektur => {
    const r = rechneVariante(v);
    // Bei Löhnen und einem anderen Verstoß zählt für die Entlastung nur der andere (R E 19a.3 Abs. 1 Satz 3)
    const fuerEntlastung = weg.length > 0 || v.zuViel > 0 ? r.nachVerstoss - zeitanteilig : r.abschlag;
    return { steuerfreiCent: r.abschlag + r.abzug, entlastetCent: Math.max(0, r.rest - fuerEntlastung - r.abzug), entlastungFest };
  };
  const korrekturen = [korrektur(hoechste)];

  if (lohnFehlt > 0 && klasse !== 1 && !ganzWeg) {
    if (weg.length > 0 || zuVielAusgeschuettet > 0) throw new SteuernFehler("Nicht unterstützt: Zu wenig Lohn und zugleich ein anderer Verstoß, in Steuerklasse II oder III. Wie hoch die Entlastung nach § 19a ErbStG dann noch ist, lässt sich aus den amtlichen Quellen nicht sicher ableiten. Bitte an eine Steuerberatung wenden.");
    korrekturen.push(korrektur(hoechste, true));
    offeneRechtsfragen.push("Entlastung in Steuerklasse II und III: Sie bleibt so hoch wie bisher (R E 13a.9 Abs. 1 Satz 10), oder sie steigt, weil jetzt mehr zu versteuern ist (§ 19a Abs. 3 ErbStG, R E 19a.3 Abs. 1 Satz 5)");
  }
  if (ganzWeg && lohnFehlt > 0 && h.nachLohn < h.nachVerstoss) {
    korrekturen.push(korrektur({ ...hoechste, lohn: false }));
    offeneRechtsfragen.push("Löhne, die die Gesellschaft nach dem Verkauf oder der Auflösung noch zahlt: Zählen sie mit, ist die Nachsteuer niedriger. Das amtliche Beispiel zählt nur bis zum Verkauf. Dort ging es aber um einen Betrieb, nicht um einen GmbH-Anteil (H E 13a.19, Beispiel 2)");
  }
  if (zuVielAusgeschuettet > 0 && u.ausschuettung.offenCent > 0) {
    korrekturen.push(korrektur({ ...hoechste, zuViel: Math.min(e.beguenstigtCent, Math.max(0, zuVielCent - u.ausschuettung.offenCent)) }));
    offeneRechtsfragen.push(`Ausschüttungen aus dem nicht begünstigten Teil von ${alsText(u.ausschuettung.offenCent)}: Schaden sie nicht, ist die Nachsteuer niedriger. Für Entnahmen aus einem Betrieb ist das so (R E 13a.15 Abs. 1 Satz 7), für Ausschüttungen einer GmbH sagt es keine amtliche Quelle`);
  }

  schritte.push(
    { text: "Noch voll begünstigt", betragCent: h.rest },
    { text: `Abschlag darauf, ${satz} %`, betragCent: h.abschlagRest },
    ...jeVerlust,
    ...(lohnFehlt > 0 ? [
      { text: "Abschlag ohne Blick auf die Löhne", betragCent: h.nachVerstoss },
      { text: "Abschlag, gekürzt wegen der Löhne", betragCent: h.nachLohn },
      { text: "Es gilt der niedrigere Abschlag", betragCent: h.abschlag },
    ] : []),
    { text: "Abzugsbetrag", betragCent: h.abzug },
    { text: "Steuerfrei bleiben", betragCent: h.abschlag + h.abzug },
    { text: "Steuerfrei waren bisher", betragCent: e.steuerfreiCent },
  );

  // Nach dem Verkauf des ganzen Anteils sind Ausschüttungen nicht mehr Sache des Empfängers
  const ausschuettungenSoll = ganzWeg && letzter && letzter < u.ausschuettung.bis ? letzter : u.ausschuettung.bis;
  if (stand && stand.ausschuettungenBis < ausschuettungenSoll) hinweise.push(`Ausschüttungen sind nur bis ${tagAlsText(stand.ausschuettungenBis)} geprüft. Sie zählen aber bis ${tagAlsText(ausschuettungenSoll)}. Spätere Ausschüttungen fehlen in dieser Rechnung und können die Nachsteuer erhöhen.`);

  for (const a of anzeigen) {
    if (a.bis < heute) hinweise.unshift(`${a.was}: Die Frist für die Anzeige ist am ${tagAlsText(a.bis)} abgelaufen. Ist sie noch nicht beim Finanzamt, hol sie sofort nach. Ein verschwiegener Verstoß kann Steuerhinterziehung sein.`);
    const feiertag = landesfeiertage(jahrVon(a.bis)).get(a.bis);
    if (feiertag) hinweise.push(`Der ${tagAlsText(a.bis)} ist in manchen Bundesländern ein Feiertag (${feiertag}). Richte dich trotzdem nach diesem Tag.`);
  }
  const neuAnlegen = weg.filter((x) => x.was.startsWith("Verkauf")).map((x) => plusMonate(x.am, wissen.wert("neuAnlageMonate"))).filter((t, i, alle) => t >= heute && alle.indexOf(t) === i);
  if (neuAnlegen.length > 0) hinweise.push(`Legst du den Erlös bis ${neuAnlegen.map(tagAlsText).join(" und ")} wieder in begünstigtes Vermögen derselben Art an, kann die Nachsteuer entfallen (§ 13a Abs. 6 Satz 3 und 4 ErbStG). Sprich vorher mit einer Steuerberatung.`);
  if (weg.length > 0 && !stand) hinweise.push("Ohne „stand“ sind Löhne und Ausschüttungen nicht geprüft. Auch sie können zu einer Nachsteuer führen.");
  else if (!ganzWeg && weg.length > 0 && !(stand && stand.bis === u.ende)) hinweise.push("Für den Rest läuft die Behaltensfrist weiter. Auch zu wenig Lohn und zu hohe Ausschüttungen können die Steuer später noch erhöhen.");
  if (ganzWeg && e.abzugsbetragCent > 0) hinweise.push("Der Abzugsbetrag ist ganz weggefallen. Damit beginnt auch die Sperre von zehn Jahren nicht, er ist für die nächste Schenkung von Firmenvermögen wieder frei (R E 13a.19 Abs. 7).");
  hinweise.push(`Die Anzeige muss schriftlich sein. Sie gilt als Steuererklärung und ist auch nötig, wenn keine Steuer entsteht. Das Finanzamt kann den Bescheid noch bis zum Ende des ${wissen.wert("festsetzungJahre")}. Jahres ändern, nachdem es davon erfahren hat (§ 13a Abs. 7 ErbStG).`);
  return { ganzWeg, gruende, anzeigen, korrekturen, rechnung: [{ titel: "Steuerbefreiung nach dem Verstoß (§ 13a Abs. 3 und 6 ErbStG)", schritte }], offeneRechtsfragen, hinweise: [...new Set(hinweise)] };
}
