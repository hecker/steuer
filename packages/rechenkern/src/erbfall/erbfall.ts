import { type Tag, jahrVon, keinWerktag, landesfeiertage, monatsende, naechsterWerktag, plusMonate, plusTage, spaeterer, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { alsText } from "../gemeinsam/geld.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Quelle, type Wissen, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { fristSteuererklaerungen } from "../ueberblick/ueberblick.ts";
import { ERBFALL_NICHT_UNTERSTUETZT, type Erbfalldatei } from "./format.ts";
import { leseErbfall } from "./lesen.ts";

/** `sofort`: kein fester Tag, aber ohne Zögern. `ohne-termin`: eilt nicht. `klaeren`: Ob etwas zu tun ist, steht nicht fest, mit Tag für den Zweifelsfall. */
export type Dringlichkeit = "sofort" | "termin" | "vorbei" | "ohne-termin" | "klaeren";

export interface Aufgabe {
  id: string;
  was: string;
  dringlichkeit: Dringlichkeit;
  frist: Tag | null;
  /** So ist der Tag gerechnet */
  rechenweg: string | null;
  /** Was zu tun ist, je Satz ein Eintrag */
  tun: string[];
  grundlage: string;
}

export interface Nacherklaerungsjahr {
  jahr: number;
  /** Ohne Abgabe ist nichts zu berichtigen, die Erklärung selbst fehlt */
  art: "berichtigen" | "nachholen";
  /** Jahr, an dessen Ende die Festsetzungsfrist zu laufen beginnt, im Zweifel das spätere */
  beginn: number;
  /** Bis zum Ende dieses Jahres ist mindestens mit einer Nachforderung zu rechnen, je nachdem, was passiert ist */
  ende: { normal: number; leichtfertig: number; hinterzogen: number };
}

export interface Erbfallergebnis {
  verstorben: string;
  erbe: string;
  todestag: Tag;
  heute: Tag;
  aufgaben: Aufgabe[];
  /** Was laut Datei schon erledigt ist */
  erledigt: string[];
  nacherklaerung: Nacherklaerungsjahr[];
  hinweise: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

interface Lage { d: Erbfalldatei; w: Wissen; heute: Tag; hinweise: string[] }
type Entwurf = Omit<Aufgabe, "dringlichkeit" | "frist" | "rechenweg"> & { ohneTag?: "sofort" | "ohne-termin" | "klaeren"; frist?: Tag; rechenweg?: string };

function aufgabe({ heute, hinweise }: Lage, { ohneTag, frist, rechenweg, ...rest }: Entwurf): Aufgabe {
  const feiertag = frist ? landesfeiertage(jahrVon(frist)).get(frist) : undefined;
  if (frist && feiertag) hinweise.push(`Der ${tagAlsText(frist)} ist in manchen Bundesländern ein Feiertag (${feiertag}). Richte dich trotzdem nach diesem Tag.`);
  return { ...rest, frist: frist ?? null, rechenweg: rechenweg ?? null, dringlichkeit: frist && ohneTag !== "klaeren" ? (frist < heute ? "vorbei" : "termin") : (ohneTag ?? "sofort") };
}

/** Am Wochenende oder Feiertag endet die Frist am nächsten Werktag (§ 193 BGB, § 108 Abs. 3 AO). */
function amWerktag(ende: Tag, rechnung: string, paragraf: string): { frist: Tag; rechenweg: string } {
  const frist = naechsterWerktag(ende);
  return { frist, rechenweg: `${rechnung}${frist === ende ? "" : `. Der ${tagAlsText(ende)} ist kein Werktag (${keinWerktag(ende)}), deshalb verschoben (${paragraf})`}` };
}

const nachMonaten = (ab: Tag, monate: number): { frist: Tag; rechenweg: string } =>
  amWerktag(plusMonate(ab, monate), `${monate} ${monate === 1 ? "Monat" : "Monate"} ab ${tagAlsText(ab)}`, "§ 108 Abs. 3 AO");

/** Ohne Bekanntgabe durch das Gericht läuft bei einem Testament noch keine Frist. Gerechnet wird dann der frühere, sichere Tag. */
function ausschlagungsfrist({ d, w }: Lage): { ab: Tag; frist: Tag; rechenweg: string; ohneVerschiebung: Tag } {
  const ab = spaeterer(d.bekanntSeit, d.testament?.bekanntgabe ?? d.bekanntSeit);
  const lang = d.letzterWohnsitzNurAusland || d.aufenthaltBeiFristbeginn === "ausland-wohnsitz";
  const dauer = lang ? w.wert("ausschlagungMonateAusland") : w.wert("ausschlagungWochen");
  const ende = lang ? plusMonate(ab, dauer) : plusTage(ab, dauer * 7);
  return { ab, ...amWerktag(ende, `${dauer} ${lang ? "Monate" : "Wochen"} ab ${tagAlsText(ab)}`, "§ 193 BGB"), ohneVerschiebung: ende };
}

/** Hat rechtzeitig ausgeschlagen, wer das angibt? Vor der Bekanntgabe eines Testaments läuft die Frist noch nicht. */
function zuSpaetAusgeschlagen(lage: Lage): boolean {
  const { d } = lage;
  if (d.ausschlagungEingang === null) return false;
  return d.testament?.bekanntgabe !== null && d.ausschlagungEingang > ausschlagungsfrist(lage).frist;
}

function erbeEntscheiden(lage: Lage): Aufgabe[] {
  const { d, hinweise, heute } = lage;
  const liste: Aufgabe[] = [];
  if (!d.testament) {
    liste.push(aufgabe(lage, {
      id: "testament-abgeben", was: "Testament gefunden? Beim Nachlassgericht abgeben",
      tun: ["Wer ein Testament zu Hause hat, muss es abgeben, auch wenn es ungültig scheint. Gibt es keines, ist hier nichts zu tun.", "Taucht eines auf, ändert sich vielleicht, wer erbt. Ruf diese Liste dann neu ab."],
      grundlage: "§ 2259 Abs. 1 BGB",
    }));
  }
  if (d.ueberschuldet !== "nein") {
    const sicher = d.ueberschuldet === "ja";
    liste.push(aufgabe(lage, {
      id: "schulden", was: sicher ? "Mehr Schulden als Vermögen: sofort rechtlichen Rat holen" : "Herausfinden, ob es mehr Schulden als Vermögen gibt",
      tun: [
        ...(sicher ? ["Ruf heute noch eine Anwaltskanzlei an. Bezahl bis dahin keine Rechnungen aus dem Nachlass."] : ["Sieh Kontoauszüge, Kredite, Mahnungen und Steuerbescheide durch. Frag bei Banken nach."]),
        "Wer erbt und weiß, dass das Geld nicht reicht, muss sofort beim Gericht eine Nachlassinsolvenz beantragen. Wer das versäumt, haftet für den Schaden.",
        ...(d.annahme === "offen" ? ["Noch kannst du das Erbe ausschlagen. Besprich beides in demselben Termin."] : []),
      ],
      grundlage: "§ 1980 BGB",
    }));
  }
  if (d.annahme === "angenommen") return liste;
  if (d.ausschlagungEingang) {
    const { frist, rechenweg } = ausschlagungsfrist(lage);
    liste.push(aufgabe(lage, {
      id: "ausschlagung", was: "Deine Ausschlagung kam wahrscheinlich zu spät", frist, rechenweg,
      tun: [`Sie kam am ${tagAlsText(d.ausschlagungEingang)} beim Gericht an. Nach Ablauf der Frist gilt das Erbe als angenommen, auch mit allen Schulden.`, "Geh sofort zu einer Anwaltskanzlei. Vielleicht lief die Frist anders, oder du kannst die Annahme anfechten. Auch dafür gilt eine kurze Frist.", "Bis das geklärt ist, gelten die übrigen Aufgaben auch für dich."],
      grundlage: "§§ 1943, 1944 und 1954 BGB",
    }));
    return liste;
  }
  const { ab, frist, rechenweg } = ausschlagungsfrist(lage);
  const nochNicht = d.testament !== null && d.testament.bekanntgabe === null;
  liste.push(aufgabe(lage, {
    id: "ausschlagung", was: "Entscheiden, ob du das Erbe annimmst", frist,
    rechenweg: nochNicht ? `${rechenweg}. Das ist der sichere Tag: Bei einem Testament beginnt die Frist erst, wenn das Nachlassgericht es dir bekannt gibt` : rechenweg,
    tun: frist < heute ? [
      nochNicht ? "Der sichere Tag ist vorbei. Die Frist läuft bei einem Testament aber erst ab der Bekanntgabe durch das Gericht. Frag heute noch beim Nachlassgericht nach." : "Die Frist ist vorbei. Ohne Ausschlagung gilt das Erbe als angenommen. Willst du es nicht, frag sofort eine Anwaltskanzlei.",
    ] : [
      ...(d.aufenthaltBeiFristbeginn === "ausland-wohnsitz" && !d.letzterWohnsitzNurAusland ? [`Die sechs Monate gelten nur, weil du am ${tagAlsText(ab)} im Ausland warst. Warst du an diesem Tag in Deutschland, auch nur zu Besuch, hast du nur sechs Wochen. Ändere dann die Datei.`] : []),
      "Wer erben will, muss hier nichts tun. Nach der Frist gilt das Erbe als angenommen, auch mit allen Schulden.",
      "Wer nicht erben will, erklärt das persönlich beim Nachlassgericht oder lässt die Unterschrift beglaubigen, z. B. im Notariat. Ein einfacher Brief oder eine E-Mail reicht nicht.",
      "Die Erklärung muss bis zu diesem Tag beim Gericht ankommen. Mach früh einen Termin. Auch das Nachlassgericht an deinem Wohnort nimmt sie an.",
      "Verkauf, verteil und schreib bis dahin nichts um, und beantrage keinen Erbschein. Das kann als Annahme gelten.",
    ],
    grundlage: "§§ 1943 bis 1945 BGB, § 344 Abs. 7 FamFG",
  }));
  hinweise.push("Schlägst du aus, geht das Erbe an andere, oft an deine Kinder. Für sie läuft eine eigene Frist.");
  hinweise.push("Die übrigen Aufgaben gelten, wenn du erbst. Liegt ein Termin beim Finanzamt vor deiner Entscheidung, bitte dort um mehr Zeit.");
  if (d.aufenthaltBeiFristbeginn === "ausland-reise" && !d.letzterWohnsitzNurAusland) hinweise.push("Du warst nur auf Reisen im Ausland, als die Frist begann. Ein Tagesausflug verlängert sie nicht (BGH, IV ZB 20/18). Bei längeren Reisen ist das nicht sicher. Gerechnet sind deshalb die kürzeren sechs Wochen.");
  if (d.letzterWohnsitzNurAusland) hinweise.push("Die sechs Monate gelten nur, wenn wirklich deutsches Erbrecht gilt, z. B. weil das im Testament steht. Lass das sofort in einem Notariat prüfen.");
  return liste;
}

function anzeigeErbschaft(lage: Lage): Aufgabe {
  const { d } = lage;
  const n = d.nachlass;
  const besonders = [...(n.immobilie ? ["eine Immobilie"] : []), ...(n.betrieb ? ["ein Betrieb"] : []), ...(n.firmenanteile ? ["Firmenanteile"] : []), ...(n.ausland ? ["Vermögen im Ausland"] : [])];
  const tag3 = nachMonaten(d.bekanntSeit, ladeWissen("schenkung", jahrVon(d.todestag)).wert("anzeigeMonate"));
  const schreiben = d.testament?.eroeffnetUndVerhaeltnisKlar !== true || besonders.length > 0;
  if (!schreiben) {
    return aufgabe(lage, {
      id: "anzeige-erbschaft", was: "Erbe beim Finanzamt anzeigen: nach deinen Angaben nicht nötig", ohneTag: "klaeren", ...tag3,
      tun: ["Das Testament ist in Deutschland eröffnet und nennt euer Verhältnis klar. Dann erfährt das Finanzamt davon.", "Bist du nicht sicher, zeig das Erbe bis zu diesem Tag trotzdem an."],
      grundlage: "§ 30 Abs. 3 Satz 1 ErbStG",
    });
  }
  return aufgabe(lage, {
    id: "anzeige-erbschaft", was: "Erbe beim Finanzamt anzeigen", ...tag3,
    tun: [
      "Ein Brief an das Finanzamt für Erbschaftsteuer reicht, auch wenn am Ende keine Steuer anfällt. Jeder Erbe zeigt sein Erbe an.",
      ...(d.testament?.eroeffnetUndVerhaeltnisKlar ? [`Ein eröffnetes Testament reicht hier nicht, weil ${besonders.join(" und ")} dazugehört.`] : []),
      "In den Brief gehören: Name, Beruf, Anschrift und Steuer-ID von euch beiden, Todestag und Sterbeort, was du erbst und was es wert ist, warum du erbst, euer Verhältnis und frühere Geschenke.",
      n.immobilie || n.betrieb || n.firmenanteile ? "Einen fertigen Brief schreibt das Programm hier nicht, weil es den Wert von Immobilien, Betrieben und Firmenanteilen nicht ermittelt." : "Eine Vorlage für den Brief und die Steuer liefert der Befehl „schenkung“.",
      "Eine Steuererklärung kommt nur dazu, wenn das Finanzamt sie verlangt. Dann hast du mindestens einen Monat Zeit.",
    ],
    grundlage: "§§ 30, 31 ErbStG",
  });
}

/** Mit Steuerberatung bis Ende Februar des zweiten Jahres (§ 149 Abs. 3 AO), sonst bis Ende Juli. */
function erklaerungsfrist({ d, w }: Lage, jahr: number): { frist: Tag; rechenweg: string } {
  if (!d.steuerberatung) return { frist: fristSteuererklaerungen(jahr), rechenweg: `7 Monate nach Ende ${jahr}${zusatz(monatsende(tag(jahr, 12, 31), 7))}` };
  const ende = monatsende(tag(jahr, 12, 31), w.wert("beratungMonate"));
  return { frist: naechsterWerktag(ende), rechenweg: `Ende Februar ${jahr + 2}, weil eine Steuerberatung die Erklärung macht${zusatz(ende)}` };
}
const zusatz = (ende: Tag): string => (keinWerktag(ende) ? `. Der ${tagAlsText(ende)} ist ein ${keinWerktag(ende)}, deshalb verschoben (§ 108 Abs. 3 AO)` : "");

function einkommensteuer(lage: Lage): Aufgabe[] {
  const { d, w, hinweise } = lage;
  const todesjahr = jahrVon(d.todestag);
  const belegt = unterstuetzteJahre("fristen");
  const erklaerung = (jahr: number): Aufgabe => {
    const letzte = jahr === todesjahr;
    const allgemein = {
      id: `einkommensteuer-${jahr}`, was: letzte ? `Letzte Einkommensteuererklärung für ${d.verstorben}, ${jahr}` : `Einkommensteuererklärung für ${d.verstorben}, ${jahr}`,
      grundlage: "§§ 45, 149, 169, 170 AO",
    };
    const freiwillig = `War nie eine Erklärung Pflicht, z. B. nur mit Lohn, ist sie freiwillig und bis zum 31.12.${jahr + w.wert("festsetzungJahre")} möglich. Oft gibt es Geld zurück. Es gehört zum Nachlass.`;
    if (!belegt.includes(jahr)) return aufgabe(lage, { ...allgemein, tun: ["Den Termin für dieses Jahr kennt das Programm nicht. Er ist wahrscheinlich vorbei. Ruf beim Finanzamt an und frag nach einem neuen Termin.", freiwillig] });
    return aufgabe(lage, {
      ...allgemein, ...erklaerungsfrist(lage, jahr),
      tun: [
        ...(letzte ? [`Sie reicht vom 1. Januar bis zum Todestag, mit Lohn, Rente, Miete und allem anderen bis dahin. Was danach kommt, gehört in die Erklärung der Erben.`] : []),
        ...(!letzte && jahr === todesjahr - 1 && d.vorjahr === "unklar" ? ["Sieh nach, ob es dafür schon einen Bescheid gibt, oder frag beim Finanzamt. Ist sie abgegeben, ist hier nichts zu tun."] : []),
        "Die Erben geben sie ab, wenn sie Pflicht ist. Bist du unsicher, frag beim Finanzamt.", freiwillig,
        ...(!letzte && d.umsatzsteuer !== "nein" ? ["Prüf auch, ob für dieses Jahr die Umsatzsteuererklärung fehlt. Dafür gilt derselbe Tag."] : []),
      ],
    });
  };
  if (d.verheiratet) {
    hinweise.push(`Ehe- oder Lebenspartner: Für ${todesjahr} ist noch eine gemeinsame Erklärung möglich, zusammen mit den Erben. Im Jahr ${todesjahr + 1} gilt für die verwitwete Person meist noch der günstigere Splittingtarif (§ 26, § 32a Abs. 6 EStG).`);
    hinweise.push("Die Frist für die gemeinsame Erklärung richtet sich auch nach deinen eigenen Einkünften, wenn du der Ehe- oder Lebenspartner bist.");
  }
  hinweise.push("Verlangt das Finanzamt noch Vorauszahlungen für die verstorbene Person, bitte es schriftlich, sie anzupassen (§ 37 Abs. 3 EStG).");
  hinweise.push("Verluste, die die verstorbene Person nicht verrechnet hat, gehen nicht auf die Erben über. In einer gemeinsamen Erklärung mit dem Ehepartner für das Todesjahr zählen sie noch (R 10d Abs. 9 EStR).");
  hinweise.push("Wird eine Frist für eine Steuererklärung knapp, bitte das Finanzamt vorher schriftlich um mehr Zeit (§ 109 AO). Ein Todesfall ist ein guter Grund, ein Anspruch besteht nicht.");
  if (d.steuerberatung) hinweise.push("Das Finanzamt kann die Erklärung auch früher verlangen. Dann gilt sein Schreiben (§ 149 Abs. 4 AO).");
  return [...d.offeneJahre, ...(d.vorjahr === "erledigt" ? [] : [todesjahr - 1]), todesjahr].map(erklaerung);
}

function gemeinschaft(lage: Lage): Aufgabe[] {
  const { d, w, heute, hinweise } = lage;
  if (d.erben === 1) return [];
  const n = d.nachlass;
  const einkuenfte = [...(n.vermietung ? ["Miete"] : []), ...(n.betrieb ? ["Gewinn aus dem Betrieb"] : [])];
  const kapital = n.depot || n.ausland || n.firmenanteile;
  const stichtag = plusMonate(d.todestag, w.wert("aufteilungMonate"));
  const liste: Aufgabe[] = [];
  const rueckwirkend = d.aufteilung !== null && d.aufteilung.rueckwirkend && d.aufteilung.am <= stichtag;
  const offen = !d.aufteilung && (einkuenfte.length > 0 || kapital);
  if (offen && stichtag < heute) hinweise.push("Die sechs Monate für eine rückwirkende Aufteilung sind vorbei. Bis ihr aufteilt, zählen die Einnahmen in der Regel bei allen Erben (BMF-Schreiben vom 14.03.2006, Tz. 8).");
  if (offen && stichtag >= heute) {
    liste.push(aufgabe(lage, {
      id: "aufteilung", was: "Nachlass aufteilen, damit Einnahmen von Anfang an nur einem gehören", frist: stichtag,
      rechenweg: `${w.wert("aufteilungMonate")} Monate ab Todestag`,
      tun: [
        "Das ist keine Pflicht. Das Finanzamt erkennt eine Aufteilung rückwirkend in der Regel nur bis zu diesem Tag an.",
        "Dafür braucht es eine verbindliche Vereinbarung ab dem Todestag, die ihr auch so umsetzt. Für Immobilien und GmbH-Anteile ist das Notariat nötig.",
      ],
      grundlage: "BMF-Schreiben vom 14.03.2006, Tz. 8 und 9",
    }));
  }
  if (kapital) {
    liste.push(aufgabe(lage, {
      id: "gemeinsame-kapitalertraege", was: "Gemeinsame Zinsen und Dividenden klären", ohneTag: "klaeren",
      tun: ["Frag das Finanzamt, ob ihr dafür eine gemeinsame Erklärung braucht. Bei kleinen, klaren Beträgen kann es darauf verzichten.", "Erträge aus dem Ausland ohne deutschen Steuerabzug muss jeder Erbe angeben."],
      grundlage: "§ 180 Abs. 1 Satz 1 Nr. 2 Buchst. a und Abs. 3 Satz 1 Nr. 2 AO",
    }));
  }
  if (einkuenfte.length === 0) return liste;
  if (rueckwirkend) {
    liste.push(aufgabe(lage, {
      id: "gemeinsame-erklaerung", was: "Gemeinsame Erklärung der Erben: wahrscheinlich nicht nötig", ohneTag: "klaeren",
      tun: ["Ihr habt innerhalb von sechs Monaten rückwirkend aufgeteilt. In der Regel versteuert dann jeder nur, was er übernommen hat.", "Schick dem Finanzamt die Vereinbarung und lass es dir bestätigen."],
      grundlage: "BMF-Schreiben vom 14.03.2006, Tz. 8 und 9",
    }));
    return liste;
  }
  const letztes = jahrVon(d.aufteilung?.am ?? heute);
  const bis = Math.min(letztes, Math.max(...unterstuetzteJahre("fristen")));
  if (letztes > bis) hinweise.push(`Auch für die Jahre ${bis + 1} bis ${letztes} braucht ihr eine gemeinsame Erklärung. Die Termine dafür kennt das Programm noch nicht.`);
  for (let jahr = jahrVon(d.todestag); jahr <= bis; jahr++) {
    liste.push(aufgabe(lage, {
      id: `gemeinsame-erklaerung-${jahr}`, was: `Gemeinsame Erklärung der Erben für ${jahr}`, ...erklaerungsfrist(lage, jahr),
      tun: [
        `Nach dem Todestag zählen diese Einnahmen bei allen Erben zusammen: ${einkuenfte.join(" und ")}. Dafür gibt es eine eigene Erklärung, die „gesonderte und einheitliche Feststellung“, elektronisch über „Mein ELSTER“.`,
        "Einer gibt sie für alle ab, mit dem Anteil von jedem. Danach trägt jeder seinen Anteil in die eigene Einkommensteuererklärung ein.",
        ...(d.aufteilung ? [] : ["Das gilt für jedes Jahr, bis der Nachlass aufgeteilt ist."]),
      ],
      grundlage: "§ 180 Abs. 1 Satz 1 Nr. 2 Buchst. a, § 181 AO",
    }));
  }
  return liste;
}

/**
 * Ein Monat nach dem Zeitraum, der mit dem Todestag endet (§ 18 Abs. 3 Satz 2 UStG). Er beginnt am Tag danach, deshalb
 * endet er nach einem Monatsletzten wieder am Monatsletzten (§ 187 Abs. 2, § 188 Abs. 2 BGB). Am 31.12. ist das Jahr voll,
 * dann gilt die übliche Frist, auch mit Steuerberatung (§ 149 Abs. 5 AO).
 */
function umsatzsteuerfrist({ d, w }: Lage): { frist: Tag; rechenweg: string } {
  const jahr = jahrVon(d.todestag);
  if (d.todestag === tag(jahr, 12, 31)) return { frist: fristSteuererklaerungen(jahr), rechenweg: `7 Monate nach Ende ${jahr}${zusatz(monatsende(d.todestag, 7))}` };
  const monate = w.wert("umsatzsteuerMonate");
  const ende = d.todestag === monatsende(d.todestag, 0) ? monatsende(d.todestag, monate) : plusMonate(d.todestag, monate);
  return amWerktag(ende, `${monate} Monat nach dem Todestag`, "§ 108 Abs. 3 AO");
}

/** Hängt nicht am Betrieb: Auch wer vermietet oder Strom verkauft, ist Unternehmer (§ 2 Abs. 1 UStG). */
function umsatzsteuer(lage: Lage): Aufgabe[] {
  const { d, hinweise } = lage;
  const n = d.nachlass;
  if (d.umsatzsteuer === "nein") {
    if (n.betrieb) hinweise.push("Du hast angegeben, dass keine Umsatzsteuererklärung nötig war, z. B. wegen der Kleinunternehmerregelung. Verlangt das Finanzamt trotzdem eine, gilt dessen Frist (§ 18 Abs. 3, § 19 Abs. 1 UStG).");
    if (n.vermietung) hinweise.push("Auch beim Vermieten kann Umsatzsteuer anfallen, z. B. bei einem Laden, einem Büro, einer Ferienwohnung oder einem Stellplatz. Sieh in den alten Steuerbescheiden nach. Dann gilt eine Frist von nur einem Monat ab dem Todestag.");
    return [];
  }
  const unklar = d.umsatzsteuer === "unklar";
  const vollesJahr = d.todestag.endsWith("-12-31");
  return [aufgabe(lage, {
    id: "umsatzsteuer", was: unklar ? `Klären, ob für ${d.verstorben} eine Umsatzsteuererklärung nötig ist` : `Letzte Umsatzsteuererklärung für ${d.verstorben}`, ...umsatzsteuerfrist(lage),
    tun: [
      ...(unklar ? ["Sieh nach alten Umsatzsteuerbescheiden oder Voranmeldungen, oder frag beim Finanzamt. War keine Erklärung nötig, ist hier nichts zu tun."] : []),
      ...(vollesJahr ? ["Am 31. Dezember ist das Jahr voll. Deshalb gilt die übliche Frist, aber ohne mehr Zeit für die Steuerberatung. Begann die Tätigkeit erst in diesem Jahr, gilt nur ein Monat. Frag dann gleich beim Finanzamt."] : [
        "Mit dem Tod endet das Umsatzsteuerjahr. Deshalb rechnet das Programm vorsichtig mit einem Monat statt der üblichen Frist, auch mit Steuerberatung.",
        "Das ist aus dem Gesetz hergeleitet. Eine amtliche Stelle, die den Todesfall ausdrücklich nennt, kennen wir nicht. Halte dich an diesen Tag oder frag das Finanzamt.",
      ]),
      "Ist das nicht zu schaffen, bitte das Finanzamt gleich schriftlich um mehr Zeit.",
      "Offene Voranmeldungen bis zum Todestag gehören auch dazu. Sie sind in der Regel am 10. Tag nach ihrem Zeitraum fällig.",
    ],
    grundlage: "§ 2 Abs. 1, § 16 Abs. 3, § 18 Abs. 1 und 3 UStG, § 149 AO, Abschnitt 2.6 Abs. 5 UStAE",
  })];
}

function betrieb(lage: Lage): Aufgabe[] {
  const { d, w, hinweise } = lage;
  const b = d.nachlass.betrieb;
  if (!b) return [];
  const gewerbe = b.art === "gewerbe";
  const liste: Aufgabe[] = [];
  const meldung = (id: string, was: string, ab: Tag, weiter: boolean): Aufgabe => aufgabe(lage, {
    id, was, ...nachMonaten(ab, w.wert("betriebsmeldungMonate")),
    tun: [
      gewerbe ? "Ein Gewerbe meldest du beim Gewerbeamt der Gemeinde. Das gibt die Meldung an das Finanzamt weiter." : "Eine freiberufliche Tätigkeit meldest du beim Finanzamt.",
      ...(weiter ? ["Dazu kommt der Fragebogen zur steuerlichen Erfassung in „Mein ELSTER“. Die Erben bekommen in der Regel eine eigene Steuernummer und entscheiden selbst über die Umsatzsteuer."] : []),
      ...(weiter && !gewerbe ? ["Hat auch nur ein Erbe nicht die nötige Ausbildung für den freien Beruf, gilt der Betrieb ab dann als Gewerbe. Frag vorher eine Steuerberatung."] : []),
    ],
    grundlage: `§ 138 Abs. 1${weiter ? ", 1b" : ""} und 4 AO${weiter ? ", AEAO zu § 138" : ""}`,
  });
  if (b.fortgefuehrtSeit) liste.push(meldung("betrieb-weiter", "Melden, dass ihr den Betrieb weiterführt", b.fortgefuehrtSeit, true));
  if (b.geschlossenAm) liste.push(meldung("betrieb-zu", "Melden, dass der Betrieb geschlossen ist", b.geschlossenAm, false));
  if (!b.fortgefuehrtSeit && !b.geschlossenAm) {
    liste.push(aufgabe(lage, {
      id: "betrieb-entscheiden", was: "Entscheiden, wie es mit dem Betrieb weitergeht", ohneTag: "ohne-termin",
      tun: ["Ob ihr ihn weiterführt oder schließt: Beides müsst ihr innerhalb eines Monats melden.", "Sprich vorher mit einer Steuerberatung. Schließen oder verkaufen kann Steuer auslösen, weiterführen zu den bisherigen Werten in der Regel nicht."],
      grundlage: "§ 138 Abs. 1 und 4 AO",
    }));
  }
  if (gewerbe && !b.geschlossenAm) {
    const monate = w.wert("haftungMonate");
    const ende = plusMonate(d.bekanntSeit, monate);
    // Solange noch ausgeschlagen werden kann, endet auch diese Frist nicht (§ 27 Abs. 2 Satz 3 HGB).
    const ausschlagung = d.annahme === "offen" ? ausschlagungsfrist(lage).ohneVerschiebung : ende;
    liste.push(aufgabe(lage, {
      id: "betrieb-haftung", was: "Alte Schulden des Betriebs prüfen", frist: spaeterer(ende, ausschlagung),
      rechenweg: ausschlagung > ende ? "Ende der Frist zur Ausschlagung, weil sie später liegt" : `${monate} Monate ab ${tagAlsText(d.bekanntSeit)}`,
      tun: ["Wichtig bei Kaufleuten, also eingetragenen und größeren Betrieben: Wer unter dem alten Namen weitermacht, haftet für alte Schulden auch mit eigenem Geld.", `Das lässt sich vermeiden, wenn der Betrieb bis zu diesem Tag eingestellt ist. Hol dir dazu ${d.annahme === "offen" ? "vor jeder Entscheidung" : "früh"} rechtlichen Rat.`],
      grundlage: "§ 27 HGB",
    }));
  }
  const jahr = jahrVon(d.todestag);
  liste.push(aufgabe(lage, {
    id: "betrieb-gewinn", was: `Gewinn des Betriebs bis zum Todestag, ${jahr}`, ...erklaerungsfrist(lage, jahr),
    tun: [
      "Schließ die Zahlen am Todestag ab: Bis dahin zählt der Gewinn für die verstorbene Person, danach für die Erben. Die Gewinnermittlung gehört zur letzten Einkommensteuererklärung.",
      ...(gewerbe ? [`Lag der Gewerbeertrag über ${alsText(w.wert("gewerbesteuerGrenze"))}, kommt eine Gewerbesteuererklärung dazu. Dasselbe gilt, wenn das Finanzamt für das Jahr davor einen Gewerbeverlust festgestellt hat. Führt ihr den Betrieb weiter, gilt er für die Gewerbesteuer als neu gegründet.`] : []),
    ],
    grundlage: gewerbe ? "§ 149 AO, § 2 Abs. 5 GewStG, § 25 GewStDV" : "§ 149 AO",
  }));
  hinweise.push("Für einen geerbten Betrieb kann die Erbschaftsteuer viel niedriger sein, aber nur unter Bedingungen, die Jahre gelten (§ 13a ErbStG). Lass das vor einem Verkauf oder einer Schließung prüfen.");
  return liste;
}

/** Das Grundbuch darf man auch später ändern lassen, dann kostet es aber. Der Tag wird nicht verschoben. */
function immobilie(lage: Lage): Aufgabe[] {
  const { d, w, heute, hinweise } = lage;
  if (!d.nachlass.immobilie) return [];
  if (d.nachlass.vermietung) hinweise.push("Miete, die bis zum Todestag einging, gehört in der Regel in die letzte Erklärung der verstorbenen Person, spätere zu den Erben. Die Abschreibung führen die Erben mit denselben Werten weiter, der Kaufpreis beginnt nicht neu (§ 11d Abs. 1 EStDV).");
  const ende = plusMonate(d.todestag, w.wert("grundbuchJahre") * 12);
  const vorbei = ende < heute;
  return [aufgabe(lage, {
    id: "grundbuch", was: "Die Erben ins Grundbuch eintragen lassen",
    ...(vorbei ? { ohneTag: "ohne-termin" as const } : { frist: ende, rechenweg: `${w.wert("grundbuchJahre")} Jahre ab Todestag` }),
    tun: [
      vorbei ? "Die zwei Jahre ohne Gebühr sind vorbei. Die Eintragung kostet jetzt etwas, nötig ist sie trotzdem." : "Kommt der Antrag bis zu diesem Tag beim Grundbuchamt an, kostet die Eintragung keine Gebühr. Das gilt auch, wenn ihr den Nachlass vorher aufteilt.",
      "Das Amt braucht einen Nachweis, dass ihr erbt: einen Erbschein oder ein Testament vom Notar mit dem Protokoll der Eröffnung.",
    ],
    grundlage: "Nr. 14110 Anmerkung Abs. 1 der Anlage 1 zum GNotKG, §§ 35 und 82 GBO",
  })];
}

function depotUndAnteile(lage: Lage): Aufgabe[] {
  const { d, hinweise } = lage;
  const liste: Aufgabe[] = [];
  if (d.nachlass.depot) {
    liste.push(aufgabe(lage, {
      id: "depot", was: "Bank über den Tod informieren", ohneTag: "ohne-termin",
      tun: [
        "Der Freistellungsauftrag endet mit dem Tod. Die Erben stellen eigene.",
        "Bitte die Bank um die Steuerbescheinigung und um die Verlustbescheinigung. Beides brauchst du für die letzte Einkommensteuererklärung.",
        "Sag beim Umbuchen der Wertpapiere, dass du sie geerbt hast. Sonst kann die Bank den Übertrag wie einen Verkauf behandeln.",
        "Prüf danach, ob Kauftag und Kaufpreis der verstorbenen Person übernommen sind. Damit wird dein Gewinn bei einem späteren Verkauf gerechnet.",
      ],
      grundlage: "§ 20 Abs. 4 Satz 6, § 43 Abs. 1 Satz 4 und 5 EStG, BMF-Schreiben vom 14.05.2025, Rn. 223 und 260",
    }));
    if (d.verheiratet) hinweise.push("Ein gemeinsamer Freistellungsauftrag gilt für Konten, die nur dem überlebenden Ehe- oder Lebenspartner gehören, noch bis zum Ende des Todesjahres (BMF-Schreiben vom 14.05.2025, Rn. 278).");
  }
  if (d.nachlass.firmenanteile) {
    liste.push(aufgabe(lage, {
      id: "firmenanteile", was: "GmbH oder UG über den Tod informieren",
      tun: [
        "Die Geschäftsführung muss sofort eine neue Liste der Gesellschafter beim Handelsregister einreichen. Dafür braucht sie einen Nachweis, dass du erbst. Erst danach kannst du in der Firma abstimmen.",
        "Lies den Gesellschaftsvertrag. Manche Verträge regeln, dass Erben die Anteile abgeben müssen, oft mit eigenen Fristen.",
        "War die verstorbene Person die einzige Geschäftsführung, frag sofort ein Notariat oder eine Anwaltskanzlei.",
        "Hat sie die Anteile an eine eigene Holding übertragen, kann jedes Jahr bis zum 31. Mai ein Nachweis fällig sein. Das prüft der Befehl „anteilstausch“.",
      ],
      grundlage: "§§ 16, 40 GmbHG",
    }));
    hinweise.push("Verkaufst du geerbte GmbH-Anteile später, zählt der Kaufpreis der verstorbenen Person, nicht der Wert am Todestag (§ 17 Abs. 2 Satz 5 EStG).");
  }
  return liste;
}

function nacherklaerung(lage: Lage): { aufgaben: Aufgabe[]; jahre: Nacherklaerungsjahr[] } {
  const { d, w, hinweise } = lage;
  const u = d.unversteuert;
  if (!u) return { aufgaben: [], jahre: [] };
  const jahre = u.jahre.map(({ jahr, abgegebenIn }): Nacherklaerungsjahr => {
    const spaetestens = jahr + w.wert("anlaufJahre");
    // Im Zweifel der spätere Beginn, damit kein Jahr zu früh als erledigt gilt.
    const beginn = u.ausserhalbEuEfta ? jahr + w.wert("anlaufAuslandJahre") : Math.min(abgegebenIn ?? spaetestens, spaetestens);
    return {
      jahr, art: abgegebenIn === null ? "nachholen" : "berichtigen", beginn,
      ende: { normal: beginn + w.wert("festsetzungJahre"), leichtfertig: beginn + w.wert("festsetzungLeichtfertigJahre"), hinterzogen: beginn + w.wert("festsetzungHinterzogenJahre") },
    };
  });
  const nachholen = jahre.filter((j) => j.art === "nachholen").map((j) => j.jahr);
  const berichtigen = jahre.filter((j) => j.art === "berichtigen").map((j) => j.jahr);
  hinweise.push("Ob eine Steuerhinterziehung vorlag, entscheidest nicht du. Lass auch bei Jahren, die vorbei scheinen, eine Steuerberatung prüfen: Die Frist kann länger laufen (§ 171 AO).");
  hinweise.push("Das gefundene Geld gehört auch in die Anzeige des Erbes. Die Steuerschulden der verstorbenen Person mindern den Nachlass.");
  return {
    jahre,
    aufgaben: [aufgabe(lage, {
      id: "nacherklaerung", was: `Fehlende Einnahmen von ${d.verstorben} beim Finanzamt melden`,
      tun: [
        "Sprich zuerst mit einer Steuerberatung, am besten in den nächsten Tagen. Aufschieben ist riskant: Wer als Erbe davon weiß und nichts sagt, kann sich selbst strafbar machen.",
        ...(berichtigen.length > 0 ? [`Falsche Erklärungen für ${berichtigen.join(", ")}: Melde dem Finanzamt zuerst den Fehler. Genaue Zahlen und Unterlagen kannst du nachreichen, wenn du Zeit dafür brauchst.`] : []),
        ...(nachholen.length > 0 ? [`Nie abgegebene Erklärungen für ${nachholen.join(", ")}: Waren sie Pflicht, geben die Erben sie nach.`] : []),
      ],
      grundlage: "§ 153 Abs. 1, §§ 45 und 149 AO, AEAO zu § 153 Nr. 4 und 5",
    })],
  };
}

/** Termine in dieser Zeit stehen vor Aufgaben ohne festen Tag. So lang wie die kurze Frist zur Ausschlagung. */
const BALD_TAGE = 42;

/** Oben steht, was sich nicht verlängern lässt oder keinen Aufschub verträgt: Ausschlagung, dann fehlende Einnahmen. */
function rang(a: Aufgabe, heute: Tag): number {
  const spaeter = a.dringlichkeit === "termin" && a.frist !== null && a.frist > plusTage(heute, BALD_TAGE);
  if (spaeter) return 5;
  if (a.id === "ausschlagung") return 0;
  if (a.id === "nacherklaerung" || a.id === "schulden") return 1;
  return { termin: 2, vorbei: 3, sofort: 4, "ohne-termin": 4.5, klaeren: 6 }[a.dringlichkeit];
}

/** Was nach einem Todesfall steuerlich zu tun ist, mit Fristen. Beträge rechnet diese Funktion nicht. */
export function berechneErbfall(inhalt: string, heute: Tag): Erbfallergebnis {
  const d = leseErbfall(inhalt, heute);
  const lage: Lage = { d, w: ladeWissen("erbfall", jahrVon(d.todestag)), heute, hinweise: [] };
  if (d.annahme === "ausgeschlagen" && !zuSpaetAusgeschlagen(lage)) {
    throw new SteuernFehler("Nach deinen Angaben kam die Ausschlagung rechtzeitig an. Dann giltst du nicht als Erbe (§ 1953 Abs. 1 BGB), und die Liste gilt nicht für dich. Hast du für die Ausschlagung etwas bekommen oder bekommst du einen Pflichtteil oder ein Vermächtnis, frag eine Steuerberatung. Das Erbe geht an andere, oft an deine Kinder. Für sie läuft jetzt eine eigene Frist.");
  }
  const nach = nacherklaerung(lage);
  const alle = [...erbeEntscheiden(lage), ...nach.aufgaben, anzeigeErbschaft(lage), ...umsatzsteuer(lage), ...betrieb(lage), ...depotUndAnteile(lage), ...immobilie(lage), ...einkommensteuer(lage), ...gemeinschaft(lage)];
  const aufgaben = alle.filter((a) => !d.erledigt.includes(a.id));
  if (aufgaben.some((a) => a.dringlichkeit === "vorbei")) lage.hinweise.unshift("Mindestens ein Tag ist schon vorbei. Ist das erledigt, ist alles gut. Sonst hol es bald nach oder ruf beim Finanzamt an. Bei der Ausschlagung hilft nur eine Anwaltskanzlei.");
  return {
    verstorben: d.verstorben, erbe: d.erbe, todestag: d.todestag, heute,
    aufgaben: aufgaben.sort((a, b) => rang(a, heute) - rang(b, heute) || (a.frist ?? "").localeCompare(b.frist ?? "")),
    erledigt: alle.filter((a) => d.erledigt.includes(a.id)).map((a) => a.was),
    nacherklaerung: nach.jahre,
    hinweise: [...new Set(lage.hinweise)],
    quellen: Object.values(lage.w.datei.quellen), nichtUnterstuetzt: ERBFALL_NICHT_UNTERSTUETZT,
  };
}
