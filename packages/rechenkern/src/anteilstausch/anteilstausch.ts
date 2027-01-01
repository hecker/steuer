/** Anteilstausch nach § 21 UmwStG: Buchwert, Sperrfrist, Nachweise, geplante Schritte und das jährliche Schreiben */
import { AUSKUNFT_VORHER } from "../auskunft/format.ts";
import { type Tag, jahrVon, plusTage, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, prozent, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { type Buchwert, TYPISCHE_FEHLER, pruefeBuchwert } from "./einbringung.ts";
import { TAUSCH_NICHT_UNTERSTUETZT } from "./format.ts";
import { type Einbringungsgewinn, type Gesperrt, type Zwischenwert, einbringungsgewinn, gesperrt, hoechsteGegenleistung, zwischenwert } from "./gewinn.ts";
import { leseAnteilstausch } from "./lesen.ts";
import { type Schreiben, nachweisschreiben } from "./schreiben.ts";
import { type Schrittpruefung, pruefeSchritte } from "./schritte.ts";
import { type Nachweisfrist, type Nachweisstand, type Sperrfrist, jahrestag, nachweisfristen, sperrfrist } from "./sperrfrist.ts";

/** Was droht, wenn die Holding in diesem Zeitjahr alle eingebrachten Anteile verkauft */
export interface Sperrjahr {
  nr: number;
  von: Tag;
  bis: Tag;
  /** So viele Siebtel sind noch zu versteuern */
  siebtel: number;
  gewinn: Einbringungsgewinn | null;
}

/** Ein Nachweis, der fehlt oder zu spät kam, und was gilt, wenn das Finanzamt ihn nicht berücksichtigt */
export interface Nachweisfall {
  nr: number;
  stichtag: Tag;
  frist: Tag;
  stand: Nachweisstand;
  eingegangen: Tag | null;
  veraeussertAm: Tag;
  /** Was frühere Schritte schon versteuert haben, ist nicht mehr enthalten */
  gewinn: Einbringungsgewinn | null;
}

export interface Spanne {
  von: Cent;
  bis: Cent;
}

export interface Versaeumnis {
  /** false: Alle Nachweise kamen an, aber mindestens einer zu spät. Vielleicht passiert nichts. */
  sicher: boolean;
  /** Frühester zuerst: jeder verspätete bis zum ersten, der sicher nicht zählt. Nur einer davon löst die Steuer aus. */
  faelle: Nachweisfall[];
  /** Spätere Nachweise, die auch fehlen oder nicht zählen. Sie werden wichtig, wenn das Finanzamt den ersten noch anerkennt. */
  weitere: Nachweisfall[];
  /** Einbringungsgewinn II, je nachdem, welcher Fall gilt. null, wenn der Wert fehlt. */
  gewinn: Spanne | null;
  steuerpflichtig: Spanne | null;
  folgen: string[];
  nochMoeglich: string[];
}

export interface Wertangaben {
  gemeinerWertCent: Cent;
  kostenCent: Cent;
  anschaffungskostenCent: Cent;
  /** Wert, mit dem die Holding die Anteile ansetzt: Buchwert oder Zwischenwert */
  ansatzCent: Cent;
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
  /** Nur bei zu hoher Gegenleistung und bekanntem Wert */
  zwischenwert: Zwischenwert | null;
  /** null, wenn der Buchwert auch nicht zum Teil möglich ist. Dann rechnet das Programm keine Fristen. */
  sperrfrist: Sperrfrist | null;
  werte: Wertangaben | null;
  jahre: Sperrjahr[];
  nachweise: Nachweisfrist[];
  versaeumnis: Versaeumnis | null;
  /** Der nächste Nachweis, dessen Frist noch läuft oder erst kommt */
  naechste: Nachweisfrist | null;
  schritte: Schrittpruefung[];
  /** Was aus schon passierten, sicher schädlichen Schritten und aus Nachweisen zusammenkommt. Nur wenn Schritte und Nachweise zusammentreffen oder mehrere Schritte Steuer auslösen. */
  gesamt: { gewinn: Spanne; steuerpflichtig: Spanne } | null;
  schreiben: Schreiben | null;
  hinweise: string[];
  offeneRechtsfragen: string[];
  typischeFehler: readonly string[];
  nichtUnterstuetzt: readonly string[];
}

const RECHTSFRAGEN = {
  freibetrag: "Ob beim Einbringungsgewinn II der Freibetrag nach § 17 Abs. 3 EStG gilt, sagt das Gesetz nicht ausdrücklich. Beim Tausch selbst gibt es ihn nur, wenn die Holding den vollen Wert ansetzt (§ 21 Abs. 3 Satz 1 UmwStG). Das Programm zieht keinen ab.",
  letzterNachweis: "Der letzte Nachweis wird erst im achten Kalenderjahr nach der Einbringung fällig. Das Gesetz spricht nur von sieben Jahren. Gib ihn vorsichtshalber ab.",
  fristende: "Ob sich die Sperrfrist verlängert, wenn ihr letzter Tag kein Werktag ist, ist nicht eindeutig. Plan ein paar Tage Puffer ein.",
  wiedereinsetzung: "Ob es bei einem unverschuldet verpassten Nachweis Wiedereinsetzung gibt (§ 110 AO), haben wir in keiner amtlichen Quelle und keinem Urteil gefunden.",
  angenommenerVerkauf: "Wer den Gewinn aus dem angenommenen Verkauf versteuert, Holding oder Gründer, sagt der Erlass nicht ausdrücklich. Klär das mit einer Steuerberatung.",
} as const;

/** Welche Nachweise zählen nicht oder vielleicht nicht, und was folgt daraus? */
function pruefeVersaeumnis(nachweise: readonly Nachweisfrist[], nochGesperrt: (am: Tag) => Gesperrt, g: Gesperrt, jahr: number, heute: Tag, wissen: Wissen): Versaeumnis | null {
  const sicherNicht = (n: Nachweisfrist) => n.stand === "fehlt" || n.stand === "abgelehnt" || (n.stand === "zu-frueh" && n.frist < heute);
  const erster = nachweise.findIndex(sicherNicht);
  const sicher = erster >= 0;
  const fall = (n: Nachweisfrist): Nachweisfall => {
    const rest = nochGesperrt(n.stichtag);
    return { nr: n.nr, stichtag: n.stichtag, frist: n.frist, stand: n.stand, eingegangen: n.eingegangen, veraeussertAm: n.sonstVeraeussertAm, gewinn: einbringungsgewinn(rest, rest.nennbetrag, n.nr - 1, wissen) };
  };
  const faelle = nachweise.filter((n, i) => i === erster || (n.stand === "verspaetet" && (!sicher || i < erster))).map(fall);
  const weitere = sicher ? nachweise.slice(erster + 1).filter((n) => sicherNicht(n) || n.stand === "verspaetet").map(fall) : [];
  const nachzureichen = [...faelle, ...weitere].filter((f) => f.stand === "fehlt" || f.stand === "zu-frueh");
  const [frueheste] = faelle;
  if (!frueheste) return null;
  const spanne = (feld: "gewinnCent" | "steuerpflichtigCent"): Spanne | null => {
    const betraege = faelle.flatMap((f) => (f.gewinn ? [f.gewinn[feld]] : []));
    return betraege.length === 0 ? null : { von: sicher ? Math.min(...betraege) : 0, bis: Math.max(...betraege) };
  };
  const verspaetet = faelle.some((f) => f.stand === "verspaetet");
  return {
    sicher, faelle, weitere, gewinn: spanne("gewinnCent"), steuerpflichtig: spanne("steuerpflichtigCent"),
    folgen: [
      ...(faelle.length === 1
        ? [`Die eingebrachten Anteile gelten als am ${tagAlsText(frueheste.veraeussertAm)} veräußert, auch wenn nichts verkauft wurde (§ 22 Abs. 3 Satz 2 UmwStG)${sicher ? "" : ", wenn das Finanzamt den späten Nachweis nicht berücksichtigt"}.`]
        : [
          "Die eingebrachten Anteile gelten als veräußert, auch wenn nichts verkauft wurde (§ 22 Abs. 3 Satz 2 UmwStG). Es zählt der früheste Nachweis, der nicht anerkannt wird.",
          ...faelle.map((f) => `${f.stand === "verspaetet" ? `Zählt der späte Nachweis zum ${tagAlsText(f.stichtag)} nicht` : `Zählen alle späten Nachweise, bleibt der fehlende zum ${tagAlsText(f.stichtag)}. Dann`}${f.stand === "verspaetet" ? "," : ""} ist der Verkaufstag der ${tagAlsText(f.veraeussertAm)}${f.gewinn ? ` und der Einbringungsgewinn II ${alsText(f.gewinn.gewinnCent)}` : ""}.`),
        ]),
      ...(weitere.length > 0 ? [`Auch für ${weitere.map((f) => tagAlsText(f.stichtag)).join(", ")} zählt ein Nachweis nicht oder vielleicht nicht. Erkennt das Finanzamt die früheren noch an, gilt dasselbe für den nächsten, der nicht anerkannt wird.`] : []),
      `Der Einbringungsgewinn II ist rückwirkend für ${jahr} zu versteuern.`,
      "Zusätzlich wird der Gewinn aus diesem angenommenen Verkauf besteuert (Umwandlungssteuererlass Rn. 22.32). Ihn rechnet das Programm nicht.",
      "Nennst du keine brauchbaren Werte, schätzt das Finanzamt.",
      ...(faelle.some((f) => nochGesperrt(f.stichtag).nennbetrag < g.nennbetrag || (nochGesperrt(f.stichtag).reserven ?? 0) < (g.reserven ?? 0)) ? ["Was ein früherer Schritt schon versteuert hat, ist hier nicht mehr enthalten."] : []),
    ],
    nochMoeglich: [
      ...(nachzureichen.length > 1 ? [`Alle fehlenden Nachweise sofort nachreichen, mit allen Belegen: ${nachzureichen.map((f) => tagAlsText(f.stichtag)).join(", ")}.`]
        : nachzureichen.length === 1 ? ["Den Nachweis sofort nachreichen, mit allen Belegen."] : []),
      "Verlängern lässt sich die Frist nicht. Das Finanzamt kann einen späten Nachweis aber noch berücksichtigen, solange sich die betroffenen Bescheide ändern lassen, bei Einspruch und Klage längstens bis zum Ende des Klageverfahrens (Umwandlungssteuererlass Rn. 22.33). Sicher ist das nicht.",
      ...(verspaetet ? ["Hol dir jetzt Hilfe und lass schriftlich klären, ob das Finanzamt den späten Nachweis berücksichtigt. Trag die Antwort bei „vomFinanzamtBeruecksichtigt“ ein."] : []),
      `War die Verspätung unverschuldet, sofort klären, ob ein Antrag auf Wiedereinsetzung möglich ist (§ 110 AO). Die Frist dafür ist kurz: ${wissen.wert("wiedereinsetzungMonate")} Monat, nachdem das Hindernis weg ist, und höchstens ${wissen.wert("wiedereinsetzungJahre")} Jahr nach dem versäumten Tag.`,
      "Kommt ein geänderter Bescheid, die Frist für den Einspruch darin beachten und gleich Hilfe holen.",
    ],
  };
}

const NIEDRIGER = "Der Gründer hat vorher Holding-Anteile verkauft. Soweit damit der Wertzuwachs schon aufgedeckt ist, fällt kein Einbringungsgewinn II an (§ 22 Abs. 2 Satz 5 UmwStG, Umwandlungssteuererlass Rn. 22.17). Der Betrag kann niedriger sein. Das rechnet das Programm nicht.";

/** Alle Beträge, die sicher aus schon passierten Schritten kommen, je möglicher Entscheidung über die Nachweise zusammengezählt */
function zusammengezaehlt(passiert: readonly Schrittpruefung[], v: Versaeumnis | null, wissen: Wissen): Tauschergebnis["gesamt"] {
  const mitGewinn = passiert.filter((s) => s.gewinn);
  const faelle = v?.faelle ?? [];
  if (mitGewinn.length === 0 || mitGewinn.length + faelle.length < 2 || faelle.some((f) => !f.gewinn)) return null;
  const bis = (am?: Tag): Cent => summe(mitGewinn.flatMap((s) => (s.gewinn && (am === undefined || s.am <= am) ? [s.gewinn.gewinnCent] : [])));
  const moeglich = [...faelle.map((f) => bis(f.stichtag) + (f.gewinn?.gewinnCent ?? 0)), ...(v?.sicher ? [] : [bis()])];
  const gewinn = { von: Math.min(...moeglich), bis: Math.max(...moeglich) };
  const pflichtig = (cent: Cent) => prozent(cent, wissen.wert("steuerpflichtigerTeil"));
  return { gewinn, steuerpflichtig: { von: pflichtig(gewinn.von), bis: pflichtig(gewinn.bis) } };
}

/** Was ein Schritt allein nicht wissen kann: frühere Nachweise und frühere Verkäufe des Gründers */
function mitZusammenhang(s: Schrittpruefung, faelle: readonly Nachweisfall[], verkaufVor: (am: Tag) => boolean): Schrittpruefung {
  const betrag = s.gewinn ?? s.hoechstens;
  if (betrag ? betrag.gewinnCent === 0 : s.urteil !== "schaedlich") return s;
  const nachweis = faelle.find((f) => f.stichtag < s.am);
  return {
    ...s, entfaelltMitNachweis: nachweis?.stichtag ?? null,
    folgen: [
      ...s.folgen,
      ...(nachweis ? [`Zählt der Nachweis zum ${tagAlsText(nachweis.stichtag)} nicht, gelten die Anteile schon ab dem ${tagAlsText(nachweis.veraeussertAm)} als verkauft. Dann kommt aus diesem Schritt kein Einbringungsgewinn II dazu. Es gilt nur einer der Beträge.`] : []),
      ...(verkaufVor(s.am) ? [NIEDRIGER] : []),
    ],
  };
}

export function berechneAnteilstausch(inhalt: string, heute: Tag): Tauschergebnis {
  const jahre = unterstuetzteJahre("anteilstausch");
  const rechtsstand = Math.min(Math.max(jahrVon(heute), Math.min(...jahre)), Math.max(...jahre));
  const wissen = ladeWissen("anteilstausch", rechtsstand);
  const t = leseAnteilstausch(inhalt, heute, wissen);
  const e = t.einbringung;
  const buchwert = pruefeBuchwert(e, heute, wissen);
  const hinweise: string[] = [];
  if (e.uebergang > heute && buchwert.ergebnis === "offen") hinweise.push(`Die Einbringung ist noch geplant. ${AUSKUNFT_VORHER} Gründer und Holding stellen den Antrag gemeinsam (§ 1 Abs. 2 Nr. 5 StAuskV).`);
  if (jahrVon(heute) !== rechtsstand) hinweise.push(`Gerechnet mit dem Recht von ${rechtsstand}. Für ${jahrVon(heute)} sind die Regeln hier noch nicht geprüft.`);

  const basis = {
    art: "anteilstausch" as const, rechtsstand, heute, gruender: t.gruender, holding: t.holding, gesellschaft: t.gesellschaft, uebergang: e.uebergang, nennbetragCent: e.nennbetrag,
    buchwert, typischeFehler: TYPISCHE_FEHLER, nichtUnterstuetzt: TAUSCH_NICHT_UNTERSTUETZT,
  };
  if (buchwert.ergebnis === "nicht-moeglich") {
    hinweise.push(e.uebergang > heute
      ? "So geht es nicht zum Buchwert. Unterschreib noch nichts und lass den Plan vorher prüfen."
      : "Nach diesen Angaben war der Buchwert nicht möglich. Dann ist der Tausch schon im Jahr der Einbringung zu versteuern. Hol dir jetzt Hilfe.");
    if (e.uebergang <= heute) {
      const naechste = nachweisfristen(e.uebergang, t.nachweise, heute, wissen).find((n) => n.frist >= heute && n.stand !== "erbracht");
      hinweise.push(`Hat die Holding trotzdem den Buchwert angesetzt, schick die jährlichen Nachweise vorsichtshalber weiter, bis das geklärt ist.${naechste ? ` Nächster Stichtag ist der ${tagAlsText(naechste.stichtag)}, ankommen muss der Nachweis bis ${tagAlsText(naechste.frist)}.` : ""}`);
    }
    return { ...basis, zwischenwert: null, sperrfrist: null, werte: null, jahre: [], nachweise: [], versaeumnis: null, naechste: null, schritte: [], gesamt: null, schreiben: null, hinweise, offeneRechtsfragen: [] };
  }
  if (buchwert.ergebnis === "offen") hinweise.push("Ob der Buchwert gilt, ist noch offen. Fristen und Rechnung gehen davon aus, dass alles Offene erfüllt ist.");

  const dauer = wissen.wert("sperrfrist");
  const frist = sperrfrist(e.uebergang, heute, wissen);
  const g = gesperrt(e, wissen);
  const zw = zwischenwert(e, wissen);
  const { schritte: einzeln, nochGesperrt } = pruefeSchritte(t, frist, heute, wissen);
  const nachweise = nachweisfristen(e.uebergang, t.nachweise, heute, wissen).map((n): Nachweisfrist => (n.stand !== "erbracht" && nochGesperrt(n.stichtag).nennbetrag === 0 ? { ...n, stand: "abgegeben" } : n));
  const ohneVerkauf = pruefeVersaeumnis(nachweise, nochGesperrt, g, jahrVon(e.uebergang), heute, wissen);
  const verkaufVor = (am: Tag, nurPassiert = false) => t.schritte.some((s) => s.art === "verkauf-holding" && s.zumVollenWert !== "nein" && s.am < am && (!nurPassiert || s.am <= heute));
  const versaeumnis = ohneVerkauf?.faelle.some((f) => verkaufVor(f.veraeussertAm, true)) ? { ...ohneVerkauf, folgen: [...ohneVerkauf.folgen, NIEDRIGER] } : ohneVerkauf;
  const schritte = einzeln.map((s) => mitZusammenhang(s, versaeumnis?.faelle ?? [], verkaufVor));
  const passiert = schritte.filter((s) => !s.geplant);

  if (e.sonstigeGegenleistung > hoechsteGegenleistung(e.anschaffungskosten, wissen)) {
    hinweise.push("Die Gegenleistung ist zu hoch. Der Wert, mit dem die Holding die Anteile ansetzt, liegt deshalb zwischen Buchwert und vollem Wert. Einen Teil versteuert der Gründer sofort, für den Rest gelten Sperrfrist und Nachweis.");
    if (zw) hinweise.push("Einen Freibetrag gibt es für den sofort steuerpflichtigen Teil nicht (§ 21 Abs. 3 Satz 1 UmwStG). Die Kosten der Einbringung mindern ihn. Entsteht später ein Einbringungsgewinn II, werden sie dort abgezogen. Dann steigt der sofortige Gewinn nachträglich um die dort abgezogenen Kosten (Umwandlungssteuererlass Rn. 22.09 und 22.14). Zieh sie nicht zweimal ab. Lass Ansatz und Steuererklärung prüfen.");
    else if (e.gemeinerWert !== null) hinweise.push("Die Gegenleistung ist mindestens so hoch wie der Wert der Anteile. Das passt nicht zu einem Tausch gegen neue Anteile, deshalb gibt es keine Rechnung. Klär das. Die Fristen stehen hier vorsichtshalber.");
  }
  for (const n of nachweise) {
    if (n.stand === "anerkannt") hinweise.push(`Der Nachweis zum ${tagAlsText(n.stichtag)} kam nach der Frist, das Finanzamt hat ihn nach deinen Angaben berücksichtigt. Heb die schriftliche Antwort auf.`);
    if (n.stand === "zu-frueh") hinweise.push(`Der Nachweis zum ${tagAlsText(n.stichtag)} kam an, bevor dieser Tag vorbei war. Er kann den ganzen Tag nicht belegen. Schick ihn noch einmal.`);
    if (n.landesfeiertag && (n.stand === "kuenftig" || n.stand === "faellig")) hinweise.push(`Der ${tagAlsText(n.frist)} ist in manchen Bundesländern ein Feiertag (${n.landesfeiertag}). Halt trotzdem diesen Tag ein, dann bist du überall pünktlich.`);
  }
  if (passiert.some((s) => s.aendertZuordnung || s.urteil !== "unschaedlich")) hinweise.push("Ein eingetragener Schritt ist schon passiert. Klär, was jetzt nachzuweisen ist. Sind Anteile weg, will das Finanzamt wissen, an wen und wie sie übertragen wurden (Umwandlungssteuererlass Rn. 22.30).");
  if (schritte.length > 1) hinweise.push("Die Schritte sind nach Datum geprüft, als kämen alle so. Hängen mehrere zusammen, z. B. zuerst einbringen und dann verkaufen, vorher klären.");
  if (schritte.some((s) => s.geplant && s.urteil === "vorher-klaeren")) hinweise.push(`Bei „vorher klären“: ${AUSKUNFT_VORHER} Frag dabei auch, ob Gründer und Holding den Antrag gemeinsam stellen müssen.`);
  if (versaeumnis || schritte.some((s) => s.urteil === "schaedlich" && s.gewinn)) hinweise.push("Ein Einbringungsgewinn II erhöht nachträglich die Anschaffungskosten des Gründers für seine Holding-Anteile (§ 22 Abs. 2 Satz 4 UmwStG). Ist die Steuer bezahlt und vom Finanzamt bescheinigt, kann auf Antrag auch die Holding ihre GmbH-Anteile höher ansetzen (§ 22 Abs. 5 und § 23 Abs. 2 Satz 3 UmwStG). Das mindert spätere Gewinne. Das Programm rechnet es nicht.");
  const mehrere = schritte.filter((s) => s.gewinn || s.hoechstens).length + (versaeumnis?.faelle.length ?? 0) > 1;
  if (mehrere && g.reserven !== null) hinweise.push(`Zähl die Beträge der Schritte und Nachweise nicht einfach zusammen. Alle Einbringungsgewinne II ergeben zusammen höchstens den ganzen Wertzuwachs bis zur Einbringung, hier ${alsText(g.reserven)}. So legen wir § 22 Abs. 2 Satz 1 und 3 UmwStG aus.`);
  if (e.gemeinerWert === null) hinweise.push("Der Wert der Anteile am Tag der Einbringung fehlt. Deshalb gibt es keine Rechnung. Das Programm schätzt ihn nie.");

  const schreiben = nachweisschreiben(t, nachweise, schritte, buchwert.ergebnis === "moeglich", heute);
  if (typeof schreiben === "string") hinweise.push(schreiben);

  return {
    ...basis, zwischenwert: zw, sperrfrist: frist,
    werte: g.reserven === null || e.gemeinerWert === null ? null : { gemeinerWertCent: e.gemeinerWert, kostenCent: e.kosten, anschaffungskostenCent: e.anschaffungskosten, ansatzCent: zw?.ansatzCent ?? e.anschaffungskosten, vorAbbauCent: g.reserven },
    jahre: Array.from({ length: dauer }, (_, i) => ({
      nr: i + 1, von: plusTage(jahrestag(e.uebergang, i), 1), bis: jahrestag(e.uebergang, i + 1), siebtel: dauer - i, gewinn: einbringungsgewinn(g, e.nennbetrag, i, wissen),
    })),
    nachweise, versaeumnis, naechste: nachweise.find((n) => n.stand === "faellig" || n.stand === "kuenftig" || (n.stand === "zu-frueh" || n.stand === "abgegeben") && n.frist >= heute) ?? null,
    schritte, gesamt: zusammengezaehlt(passiert, versaeumnis, wissen), schreiben: typeof schreiben === "string" ? null : schreiben, hinweise,
    offeneRechtsfragen: [
      ...(g.reserven === null ? [] : [RECHTSFRAGEN.freibetrag]),
      ...(nachweise.some((n) => n.nichtEindeutig) ? [RECHTSFRAGEN.letzterNachweis] : []),
      ...(plusTage(frist.ende, 1) === frist.sicherFreiAb ? [] : [RECHTSFRAGEN.fristende]),
      ...(versaeumnis ? [RECHTSFRAGEN.wiedereinsetzung, RECHTSFRAGEN.angenommenerVerkauf] : []),
    ],
  };
}
