import type { Buchhaltung } from "../buchungen/format.ts";
import { type Tag, frueherer, jahrVon, naechsterWerktag, plusMonate, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { meldehinweise, pruefeMeldeangaben } from "../umsatzsteuer/meldeangaben.ts";
import { bestimmeVoranmeldungspflicht, feiertagshinweise } from "../umsatzsteuer/pflicht.ts";
import { schreiben } from "./brief.ts";
import { type Anmeldungsfeld, fragebogen } from "./felder.ts";
import { ANMELDUNG_NICHT_UNTERSTUETZT, type Anmeldungsdatei } from "./format.ts";
import { leseAnmeldung } from "./lesen.ts";

export interface Anmeldungsergebnis {
  art: "anmeldung";
  name: string;
  heute: Tag;
  /** Gehört vor alles andere. null: nichts Dringendes */
  warnung: string | null;
  /** letzter Tag für den Fragebogen, ab wann gezählt wird und warum */
  frist: { ab: Tag; bis: Tag; grund: string };
  felder: Anmeldungsfeld[];
  voranmeldung: { rhythmus: "monat" | "quartal" | "keine"; grund: string; ersteFrist: { zeitraum: string; bis: Tag } | null };
  /** keine: nur Minijobs ohne Lohnsteuer an das Finanzamt */
  lohnsteuer: { jahresbetragCent: Cent; rhythmus: "Monat" | "Quartal" | "Jahr" | "keine" } | null;
  /** Was für die Umsatzsteuer-Identifikationsnummer jetzt zu tun ist. Leer, wenn keine gebraucht wird. */
  ustId: string[];
  /** Vorlage für ein Schreiben. null: keins nötig */
  brief: string | null;
  hinweise: string[];
  offeneRechtsfragen: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

/** Die Regeln für Voranmeldungen stehen in `umsatzsteuer/pflicht.ts`. Hier wird dafür eine leere Buchhaltung gebaut. */
function voranmeldung(d: Anmeldungsdatei, ust: Wissen): Anmeldungsergebnis["voranmeldung"] & { monatWaehlbar: boolean; hinweise: string[] } {
  const u = d.umsatzsteuer;
  const buchhaltung: Buchhaltung = {
    jahr: jahrVon(d.beginn), buchungen: [],
    firma: {
      name: d.name, rechtsform: d.art, umsatzsteuer: u.versteuerung ?? "kleinunternehmer", voranmeldung: "quartal", dauerfristverlaengerung: false,
      sondervorauszahlung: null, gruendung: d.beginn, gesamtumsatzVorjahr: null, umsatzsteuerSeit: "immer",
    },
    umsatzsteuerangaben: { steuerVorjahr: null, erwarteteSteuer: u.erwarteteSteuer, nurSteuerfreieUmsaetze: u.nurSteuerfreieUmsaetze, sonderfall: "keiner", voranmeldungenVorjahr: null, sondervorauszahlungVorjahr: null },
  };
  const { rhythmus, grund, fristen, hinweise } = bestimmeVoranmeldungspflicht(buchhaltung);
  // Nicht übernehmen: Hinweise zur leeren Buchhaltung selbst. Feiertage nennt `berechneAnmeldung` nur für die Fristen, die hier zu sehen sind.
  const weg = [...meldehinweise(pruefeMeldeangaben(buchhaltung)), ...feiertagshinweise(fristen.flatMap((f) => [f.ohneDauerfrist, f.mitDauerfrist]))];
  const erste = fristen[0];
  return {
    rhythmus, grund: rhythmus === "keine" ? grundKleinunternehmer(d, ust) : grund,
    monatWaehlbar: rhythmus === "quartal" && u.erwarteteSteuer < -ust.wert("grenzeMonatlich"),
    ersteFrist: erste ? { zeitraum: erste.zeitraum.bezeichnung, bis: erste.ohneDauerfrist.faellig } : null,
    hinweise: hinweise.filter((h) => !weg.includes(h)),
  };
}

/** Kleinunternehmer melden nichts, solange sie es sind und im Ausland nichts einkaufen (UStAE Abschnitt 19.1 Abs. 7). */
function grundKleinunternehmer({ beginn, umsatz, umsatzsteuer: u }: Anmeldungsdatei, ust: Wissen): string {
  const grenze = ust.wert("kleinunternehmerVorjahr");
  return [
    "Kleinunternehmer geben keine laufenden Voranmeldungen ab (§ 19 Abs. 1 Satz 2 UStG).",
    ...(!u.nurSteuerfreieUmsaetze && umsatz.jahr > grenze ? [`Nach deiner Schätzung bist du das aber nur, bis du ${jahrVon(beginn)} über ${alsText(grenze)} kommst. Ab dann gibst du Voranmeldungen ab.`] : []),
    ...(u.erwarteteSteuer > 0 ? [`Du erwartest ${alsText(u.erwarteteSteuer)} Umsatzsteuer. Kommt sie aus Einkäufen im Ausland, gibst du für diese Zeiträume trotzdem Voranmeldungen ab (§ 18 Abs. 4a UStG).`] : []),
  ].join(" ");
}

/** Die Grenzen stehen im Wissen zur Lohnsteuer-Anmeldung. */
function lohnsteuer(d: Anmeldungsdatei, wissen: Wissen): Anmeldungsergebnis["lohnsteuer"] {
  if (!d.beschaeftigte) return null;
  const jahresbetragCent = d.beschaeftigte.lohnsteuerErsterMonat * 12;
  if (jahresbetragCent === 0 && d.beschaeftigte.davonMinijobs === d.beschaeftigte.anzahl) return { jahresbetragCent, rhythmus: "keine" };
  return { jahresbetragCent, rhythmus: jahresbetragCent <= wissen.wert("grenzeJahr") ? "Jahr" : jahresbetragCent <= wissen.wert("grenzeQuartal") ? "Quartal" : "Monat" };
}

function schritteUstId({ ustId: u }: Anmeldungsdatei): string[] {
  if (!u.brauche) return [];
  const post = "Die Nummer kommt nur per Post und kostet nichts. Am Telefon oder per E-Mail nennt das Bundeszentralamt sie nicht.";
  if (u.fragebogenAbgeschickt === null) return ["Kreuz im Fragebogen an, dass du eine Umsatzsteuer-Identifikationsnummer brauchst. Ein eigener Antrag ist dann nicht nötig.", post];
  if (!u.steuernummerErhalten) {
    return [
      "Noch keine Steuernummer: Dann kann auch das Bundeszentralamt keine Umsatzsteuer-Identifikationsnummer vergeben. Erst muss das Finanzamt dich erfassen und die Daten weitergeben. Das kann einige Wochen dauern.",
      "Frag beim Finanzamt nach dem Stand. Ein Anruf genügt oft, sonst nimm die Vorlage.", post,
    ];
  }
  if (u.antragBzst === null) {
    return [
      "Hattest du das Kreuz im Fragebogen gesetzt, warte zuerst auf die Post. Der Antrag ist dann schon gestellt.",
      "Sonst beantrage die Nummer selbst beim Bundeszentralamt für Steuern: online auf www.bzst.de unter „Vergabe der USt-IdNr.“ oder mit der Vorlage per Post. Online siehst du sofort, ob der Antrag durchgeht.",
      "Lehnt das Formular ab, hat das Finanzamt deine Daten noch nicht weitergegeben, oder Name, Anschrift und Steuernummer stimmen nicht genau überein. Das Bundeszentralamt kann daran nichts ändern. Frag dann dein Finanzamt.", post,
    ];
  }
  return ["Dein Antrag ist gestellt und die Nummer fehlt noch. Frag dein Finanzamt, ob es deine Daten an das Bundeszentralamt für Steuern gegeben hat. Nur das Finanzamt kann das nachholen oder Daten berichtigen. Dafür ist die Vorlage.", "Prüf auch, ob die Anschrift beim Finanzamt stimmt. Dorthin geht der Brief.", post];
}

function umsatzhinweise(d: Anmeldungsdatei, wissen: Wissen, ust: Wissen): string[] {
  const { art, nurSteuerfreieUmsaetze, versteuerung } = d.umsatzsteuer;
  const grenze = ust.wert("kleinunternehmerVorjahr");
  const jahr = jahrVon(d.beginn);
  const hinweise: string[] = [];
  const danach = "gehört Umsatzsteuer auf die Rechnung, und du gibst Voranmeldungen ab. Ob je Monat oder je Quartal, frag das Finanzamt";
  if (art === "kleinunternehmer" && !nurSteuerfreieUmsaetze) {
    hinweise.push(d.umsatz.jahr > grenze
      ? `Du schätzt für ${jahr} mehr als ${alsText(grenze)}. Die Kleinunternehmer-Regelung endet dann noch ${jahr}: Ab dem Umsatz, mit dem du die Grenze überschreitest, ${danach}. ${jahr + 1} bist du dann das ganze Jahr kein Kleinunternehmer, auch nicht bei den ersten Umsätzen. Im ersten Jahr wird nicht auf zwölf Monate umgerechnet.`
      : `Im ersten Jahr gilt die Grenze von ${alsText(grenze)} ohne Umrechnung auf zwölf Monate. Schreib deine Umsätze mit: Ab dem Umsatz, mit dem du sie überschreitest, ${danach}.`);
    if (d.umsatz.jahr <= grenze && d.umsatz.folgejahr > ust.wert("kleinunternehmerLaufend")) hinweise.push(`Für ${jahr + 1} schätzt du mehr als ${alsText(ust.wert("kleinunternehmerLaufend"))}. Ab dem Umsatz, mit dem du diese Grenze überschreitest, ${danach}. ${jahr + 2} bist du dann das ganze Jahr kein Kleinunternehmer.`);
  }
  if (art === "normal" && !nurSteuerfreieUmsaetze) hinweise.push(`Der Verzicht auf die Kleinunternehmer-Regelung bindet ${wissen.wert("verzichtJahre")} Kalenderjahre. Erklären kannst du ihn bis Ende Februar ${jahr + 2} (§ 19 Abs. 3 UStG). Liegt dein Umsatz ohnehin über der Grenze, ändert er nur die ersten Umsätze.`);
  if (versteuerung === "ist") hinweise.push(`Die Ist-Versteuerung ist ein Antrag. Warte auf die Zusage des Finanzamts, bis dahin gilt die Soll-Versteuerung.${freiOhneBilanz(d) ? "" : ` Im ersten Jahr zählt dein geschätzter Umsatz bis 31.12., danach der Umsatz des Vorjahres: höchstens ${alsText(ust.wert("grenzeIstVersteuerung"))}.`}`);
  return hinweise;
}

/** Für sie gibt es bei der Ist-Versteuerung keine Umsatzgrenze (§ 20 Satz 1 Nr. 3 UStG). */
const freiOhneBilanz = (d: Anmeldungsdatei): boolean => d.art === "freiberufler" && d.gewinnermittlung === "euer";

/** Füllt den Fragebogen zur steuerlichen Erfassung Feld für Feld vor, nennt Fristen und die Schritte zur USt-IdNr. */
export function berechneAnmeldung(inhalt: string, heute: Tag): Anmeldungsergebnis {
  const d = leseAnmeldung(inhalt);
  const jahr = jahrVon(d.beginn);
  const wissen = ladeWissen("anmeldung", jahr);
  const ust = ladeWissen("umsatzsteuer", jahr);
  const g = d.gesellschaft;
  const u = d.umsatzsteuer;
  const gewerbe = d.art !== "freiberufler";

  const istGrenze = ust.wert("grenzeIstVersteuerung");
  // Im ersten Jahr zählt der voraussichtliche Umsatz dieses Jahres. Die Umrechnung auf ein ganzes Jahr gibt es seit 2025 nicht mehr.
  if (u.versteuerung === "ist" && !freiOhneBilanz(d) && d.umsatz.jahr > istGrenze) {
    throw new SteuernFehler(`Du schätzt für ${jahr} ${alsText(d.umsatz.jahr)} Umsatz. Über ${alsText(istGrenze)} gibt es keine Ist-Versteuerung (§ 20 Satz 1 Nr. 1 UStG). Trag bei „versteuerung“ „soll“ ein oder prüf deine Schätzung. Sind Umsätze dabei, die zum Gesamtumsatz nicht zählen, frag das Finanzamt.`);
  }

  const ab = g ? frueherer(g.notartermin, d.beginn) : d.beginn;
  const bis = naechsterWerktag(plusMonate(ab, wissen.wert("fristMonate")));
  const abgeschickt = d.ustId.fragebogenAbgeschickt;
  for (const [feld, t] of [["fragebogenAbgeschickt", abgeschickt], ["antragBzst", d.ustId.antragBzst]] as const) {
    if (t !== null && t > heute) throw new SteuernFehler(`ustId: „${feld}“ liegt in der Zukunft. Ist das noch nicht passiert, schreib null.`);
  }
  const warnung = abgeschickt === null && bis < heute ? `ACHTUNG: Der Fragebogen war bis zum ${tagAlsText(bis)} fällig. Schick ihn gleich ab. Warte nicht auf eine Aufforderung.` : null;

  const pflicht = voranmeldung(d, ust);
  const lohnwissen = ladeWissen("lohnsteuer", jahr);
  const lohn = lohnsteuer(d, lohnwissen);
  const naechstes = unterstuetzteJahre("umsatzsteuer").includes(jahr + 1) ? ladeWissen("umsatzsteuer", jahr + 1) : null;
  const wechselZuMonat = pflicht.rhythmus === "quartal" && !u.nurSteuerfreieUmsaetze && ust.wert("gruenderMonatlich") === 0 && naechstes?.wert("gruenderMonatlich") === 1;
  const eintragungBis = g?.eintragung ? naechsterWerktag(plusMonate(g.eintragung, wissen.wert("fristMonate"))) : null;

  const hinweise = [
    "Abgeben geht nur elektronisch, kostenlos über „Mein ELSTER“. Dort heißt das Formular „Fragebogen zur steuerlichen Erfassung“. Für ein neues Benutzerkonto kommt ein Code per Post. Fang früh damit an.",
    ...(gewerbe ? ["Das Gewerbe meldest du zum Beginn bei der Gemeinde an (§ 14 Abs. 1 GewO). Das ersetzt den Fragebogen nicht."] : ["Freie Berufe brauchen keine Gewerbeanmeldung. Hält das Finanzamt deine Tätigkeit für ein Gewerbe, musst du sie nachholen."]),
    ...(g && g.eintragung === null ? [`Sobald die Gesellschaft im Handelsregister steht, melde das dem Finanzamt und der Gemeinde innerhalb von ${wissen.wert("fristMonate")} Monat (§ 137 AO). Die Gründung selbst zählt schon ab dem Notartermin.`] : []),
    ...(eintragungBis && g?.eintragung && abgeschickt !== null && abgeschickt < g.eintragung ? [`Die Eintragung kam nach dem Fragebogen. Melde sie dem Finanzamt und der Gemeinde bis zum ${tagAlsText(eintragungBis)} (§ 137 AO).`] : []),
    ...(g ? ["Zum Fragebogen gehören der Gesellschaftsvertrag und die Eröffnungsbilanz. Die Eröffnungsbilanz geht getrennt und elektronisch an das Finanzamt (§ 5b Abs. 1 EStG)."] : []),
    ...umsatzhinweise(d, wissen, ust),
    ...(wechselZuMonat ? [`Ab Januar ${jahr + 1} meldest du jeden Monat, egal wie hoch die Steuer ist (§ 18 Abs. 2 Satz 4 UStG).`] : []),
    ...pflicht.hinweise,
    ...feiertagshinweise([bis, eintragungBis, pflicht.ersteFrist?.bis ?? null].flatMap((t) => (t ? [{ faellig: t }] : []))).filter((h) => h.startsWith("In einigen")),
    ...(d.beschaeftigte ? ["Bei Minijobs mit 2 % Pauschsteuer geht diese an die Minijob-Zentrale, nicht an das Finanzamt. Sie zählt in „lohnsteuerErsterMonat“ nicht mit. Hast du nur solche Minijobs, fällt keine Lohnsteuer-Anmeldung an. Sag das dem Finanzamt."] : []),
    ...(d.art === "einzelunternehmen" && d.gewinnermittlung === "euer" && (Math.max(d.umsatz.jahr, d.umsatz.folgejahr) > wissen.wert("buchfuehrungUmsatz") || Math.max(d.gewinn.jahr, d.gewinn.folgejahr) > wissen.wert("buchfuehrungGewinn"))
      ? [`Über ${alsText(wissen.wert("buchfuehrungUmsatz"))} Umsatz oder ${alsText(wissen.wert("buchfuehrungGewinn"))} Gewinn kann dich das Finanzamt zur Bilanz auffordern. Sie ist dann ab dem Geschäftsjahr nach der Aufforderung Pflicht (§ 141 AO).`] : []),
    ...(d.art === "einzelunternehmen" ? ["Stehst du als Kaufmann im Handelsregister oder brauchst du nach Art und Größe einen kaufmännischen Betrieb, können andere Regeln für die Buchführung gelten."] : []),
    "Das Programm prüft nicht, ob deine Schätzungen stimmen. Ändert sich viel, sag es dem Finanzamt. Vorauszahlungen lassen sich anpassen.",
  ];

  // Nur die Quellen, die zu diesem Fall gehören
  const passt = (id: string): boolean => {
    if (id === "ao137" || id === "elsterGesellschaft") return g !== null;
    if (id === "elsterPerson") return g === null;
    if (id === "estg5b") return g !== null || d.gewinnermittlung === "bilanz";
    if (id === "ao141") return d.art === "einzelunternehmen" && d.gewinnermittlung === "euer";
    if (id === "gewo14") return gewerbe;
    if (id === "ustg27a" || id.startsWith("bzst")) return d.ustId.brauche;
    if (id === "ustg20") return u.versteuerung !== null;
    return true;
  };

  return {
    art: "anmeldung", name: d.name, heute, warnung,
    frist: { ab, bis, grund: `Ein Monat ab ${g && ab === g.notartermin ? "dem Notartermin" : "dem Beginn der Tätigkeit"} am ${tagAlsText(ab)} (${g ? "§§ 137, 138" : "§ 138 Abs. 1b und 4"} AO).` },
    felder: fragebogen(d, lohn, pflicht, ust.wert("grenzeMonatlich")),
    voranmeldung: { rhythmus: pflicht.rhythmus, grund: pflicht.grund, ersteFrist: pflicht.ersteFrist },
    lohnsteuer: lohn, ustId: schritteUstId(d), brief: schreiben(d), hinweise,
    offeneRechtsfragen: [
      "Reihenfolge und genaue Namen der Felder können in „Mein ELSTER“ abweichen. Dort gilt, was auf dem Bildschirm steht.",
      ...(d.ustId.brauche ? ["Wie lange die Umsatzsteuer-Identifikationsnummer dauert, nennt keine amtliche Stelle genau. Was für Geschäfte mit anderen EU-Ländern gilt, bevor sie da ist, prüft das Programm nicht. Frag vorher das Finanzamt."] : []),
      ...(d.beschaeftigte && d.beschaeftigte.beginn.slice(0, 7) !== d.beginn.slice(0, 7) ? ["Das Gesetz stellt auf den ersten vollen Monat nach der Eröffnung ab. Das Programm nimmt den ersten vollen Monat mit Lohn, weil dein Personal später anfängt. Ob das Finanzamt das auch so sieht, ist nicht belegt."] : []),
    ],
    quellen: [...Object.entries(wissen.datei.quellen).filter(([id]) => passt(id)).map(([, q]) => q), ...(lohn && lohnwissen.datei.quellen["estg41a"] ? [lohnwissen.datei.quellen["estg41a"]] : [])], nichtUnterstuetzt: ANMELDUNG_NICHT_UNTERSTUETZT,
  };
}
