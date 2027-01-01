/** Der Fragebogen Feld für Feld, nach den Abschnitten der Hilfe von „Mein ELSTER“ und des Vordrucks für GmbH und UG. */
import { jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { alsText } from "../gemeinsam/geld.ts";
import type { Anmeldungsdatei } from "./format.ts";

export interface Anmeldungsfeld {
  abschnitt: string;
  feld: string;
  /** null: trägt der Mensch selbst ein */
  eintrag: string | null;
  erklaerung: string;
}

type Zeile = readonly [feld: string, eintrag: string | null, erklaerung: string];
const abschnitt = (name: string, zeilen: readonly Zeile[]): Anmeldungsfeld[] => zeilen.map(([feld, eintrag, erklaerung]) => ({ abschnitt: name, feld, eintrag, erklaerung }));

function person(d: Anmeldungsdatei): Anmeldungsfeld[] {
  const jahr = jahrVon(d.beginn);
  return [
    ...abschnitt("Steuernummer", [
      ["Steuernummer", "Neue Steuernummer beantragen", "Nur wenn du vom zuständigen Finanzamt noch keine hast. Zuständig ist das Finanzamt, in dessen Bezirk du arbeitest, nicht immer das deines Wohnorts."],
    ]),
    ...abschnitt("Angaben zur Person", [
      ["Name, Geburtsdatum, Anschrift", null, "Bei mehreren Wohnungen die Hauptwohnung."],
      ["Identifikationsnummer", null, "Die elfstellige Nummer, z. B. aus dem letzten Steuerbescheid."],
      ["Wirtschafts-Identifikationsnummer", null, "Freiwillig, und nur, wenn du schon eine hast."],
      ["Religion", null, "Gehörst du einer Kirche an, die Kirchensteuer erhebt, wähl sie aus. Sonst „nicht kirchensteuerpflichtig“."],
      ["Familienstand, Ehe- oder Lebenspartner", null, "Bei Verheirateten auch die Angaben zum Partner. Lebenspartner nur mit eingetragener Partnerschaft."],
    ]),
    ...abschnitt("Bank und Vertretung", [
      ["Bankverbindung", null, "Für Erstattungen. Ein Konto für alles oder getrennt für private und betriebliche Steuern. Für Lastschrift ist zusätzlich ein SEPA-Mandat nötig."],
      ["Steuerberatung, Empfangsvollmacht", null, "Leer lassen, wenn du alles selbst machst. Sonst braucht es eine Vollmacht."],
    ]),
    ...abschnitt("Tätigkeit", [
      ["Art der Tätigkeit", d.taetigkeit, "Kurz und genau. Danach ordnet das Finanzamt ein, ob es ein Gewerbe oder ein freier Beruf ist."],
      ["Bezeichnung des Betriebs", d.name, "Bei Einzelpersonen mit deinem Namen, z. B. „Frieda Schmidt – Übersetzungen“."],
      ["Anschrift des Betriebs, Ort der Geschäftsleitung", null, "Arbeitest du zu Hause, deine Wohnanschrift. Die Geschäftsleitung nur, wenn sie woanders ist."],
      ["Weitere Betriebsstätten", null, "Jeder feste Ort, z. B. Laden, Werkstatt oder Lager. Gibt es keine, nein."],
      ["Gründungsform", "Neugründung", "Übernahme und Umwandlung unterstützt dieses Programm nicht."],
      ["Gründungsdatum und Beginn der Tätigkeit", tagAlsText(d.beginn), "Vorbereitungen zählen mit, z. B. Räume mieten oder Ware kaufen. Der Tag kann vor der Gewerbeanmeldung liegen."],
    ]),
    ...abschnitt("Voraussichtliche Einkünfte", [
      [`Gewinn ${jahr}, vom Beginn bis 31.12.`, alsText(d.gewinn.jahr), `Gehört zu ${d.art === "freiberufler" ? "„selbständige Arbeit“" : "„Gewerbebetrieb“"}. Danach setzt das Finanzamt Vorauszahlungen fest. Ein Verlust steht mit Minus.`],
      [`Gewinn ${jahr + 1}`, alsText(d.gewinn.folgejahr), "Ganzes Jahr. Zu hoch geschätzt: Du zahlst zu viel voraus. Zu niedrig: Es kommt später eine Nachzahlung."],
      ["Andere Einkünfte, auch vom Partner", null, "Lohn, Vermietung, Kapital und Rente für beide Jahre, dazu Sonderausgaben und Steuerabzüge."],
    ]),
    ...abschnitt("Gewinnermittlung", [
      ["Art der Gewinnermittlung", d.gewinnermittlung === "euer" ? "Einnahmenüberschussrechnung" : "Betriebsvermögensvergleich (Bilanz)", d.gewinnermittlung === "euer" ? "Geht, solange du keine Bilanz machen musst." : "Dann geht auch die Eröffnungsbilanz elektronisch an das Finanzamt (§ 5b Abs. 1 Satz 4 EStG)."],
      ["Abweichendes Wirtschaftsjahr", "nein", "Das Wirtschaftsjahr ist das Kalenderjahr."],
    ]),
  ];
}

function gesellschaft(d: Anmeldungsdatei, g: NonNullable<Anmeldungsdatei["gesellschaft"]>): Anmeldungsfeld[] {
  const jahr = jahrVon(d.beginn);
  const jahre = (x: { jahr: number; folgejahr: number }): string => `${alsText(x.jahr)} für ${jahr}, ${alsText(x.folgejahr)} für ${jahr + 1}`;
  return [
    ...abschnitt("Steuernummer", [
      ["Steuernummer", "Neue Steuernummer beantragen", "Die Gesellschaft bekommt eine eigene. Zuständig ist das Finanzamt am Ort der Geschäftsleitung."],
    ]),
    ...abschnitt("Gesellschaft", [
      ["Firma", d.name, "Genau wie im Gesellschaftsvertrag, mit dem Zusatz GmbH oder UG (haftungsbeschränkt)."],
      ["Anschrift, Geschäftsleitung, Sitz", null, "Sitz ist der Ort aus dem Gesellschaftsvertrag. Geschäftsleitung ist, wo die Entscheidungen fallen."],
      ["Art der Tätigkeit", d.taetigkeit, "Was die Gesellschaft wirklich macht, nicht nur der lange Text aus dem Vertrag."],
      ["Betriebsstätten", null, "Jeder feste Ort, z. B. Büro, Laden oder Lager."],
      ["Gesetzlicher Vertreter", null, "Alle Geschäftsführer mit Anschrift."],
      ["Steuerberatung, Empfangsvollmacht", null, "Leer lassen, wenn es keine gibt. Sonst braucht es eine Vollmacht."],
      ["Bankverbindung", null, "Konto der Gesellschaft, nicht das private."],
      ["Gesellschaftsvertrag vom", tagAlsText(g.notartermin), "Tag beim Notar. Den Vertrag als PDF anhängen."],
      ["Eintragung ins Handelsregister: beantragt am", null, "Steht in der Anmeldung des Notars. Auch Amtsgericht und Notar eintragen."],
      ["Eintragung erfolgt am, Nummer", g.eintragung === null ? "noch leer lassen" : `${tagAlsText(g.eintragung)}, Nummer [selbst eintragen]`, g.eintragung === null ? "Warte nicht auf die Eintragung, die Frist läuft schon. Melde sie später nach." : "Den Auszug aus dem Handelsregister anhängen."],
      ["Rechtsform", d.art === "gmbh" ? "GmbH" : "Unternehmergesellschaft (haftungsbeschränkt)", ""],
      ["Beginn der Tätigkeit", tagAlsText(d.beginn), "Vorbereitungen nach dem Notartermin zählen mit."],
      ["Abweichendes Wirtschaftsjahr", "nein", "Das Geschäftsjahr endet am 31.12."],
      ["Stammkapital, davon eingezahlt", null, "Beide Beträge: das ganze Stammkapital laut Vertrag und was heute schon auf dem Konto der Gesellschaft ist."],
    ]),
    ...abschnitt("Gesellschafter", [
      ["Je Gesellschafter: Name, Anschrift, Geburts- oder Gründungsdatum, Beruf", null, "Hält jemand Anteile für einen anderen (Treuhand), den Vertrag anhängen."],
      ["Je Gesellschafter: Finanzamt, Steuernummer, Identifikationsnummer", null, "Die Nummern der Gesellschafter selbst, nicht die der Gesellschaft."],
      ["Je Gesellschafter: Beteiligung in € und Prozent", null, "Steht in der Gesellschafterliste vom Notar."],
    ]),
    ...abschnitt("Gründung", [
      ["Art der Gründung", "Bargründung", "Sachgründung und Einbringung unterstützt dieses Programm nicht."],
      ["Übernommene Vermögenswerte", "keine", "Gemeint sind Dinge, die die Gesellschaft rund um die Gründung von Gesellschaftern übernimmt. Trifft das doch zu, hier aufhören und „uebernahme“ prüfen."],
      ["Organschaft, Betriebsaufspaltung", "nein", "Nach deinen Antworten in „ausschluss“."],
    ]),
    ...abschnitt("Vorauszahlungen", [
      ["Jahresüberschuss", null, `Gewinn nach Steuern. Dein geschätzter Gewinn vor Steuern: ${jahre(d.gewinn)}. Davon gehen Körperschaftsteuer, Soli und Gewerbesteuer ab.`],
      ["Zu versteuerndes Einkommen und Gewerbeertrag", jahre(d.gewinn), "Dein geschätzter Gewinn vor Steuern. Genauer wird es nur, wenn du nicht abziehbare Kosten oder hohe Zinsen und Mieten hast. Danach setzt das Finanzamt Vorauszahlungen fest."],
      ["Steueranrechnungsbeträge", null, "Nur wenn einbehaltene Steuer anzurechnen ist, z. B. auf Dividenden. Sonst 0."],
    ]),
  ];
}

function lohn(d: Anmeldungsdatei, jahresbetrag: number, rhythmus: string): Anmeldungsfeld[] {
  const b = d.beschaeftigte;
  const art = d.gesellschaft ? "Auch ein angestellter Geschäftsführer zählt, selbst wenn ihm die Gesellschaft gehört." : "Du selbst zählst nicht.";
  if (!b) return abschnitt("Lohnsteuer", [["Zahl der Arbeitnehmer", "0", `${art} Den Abschnitt sonst leer lassen und dem Finanzamt melden, sobald jemand anfängt.`]]);
  return abschnitt("Lohnsteuer", [
    ["Zahl der Arbeitnehmer", `${b.anzahl}, davon Familie ${b.davonFamilie}, davon Minijobs ${b.davonMinijobs}`, art],
    ["Beginn der Lohnzahlungen", tagAlsText(b.beginn), ""],
    ["Voraussichtliche Lohnsteuer im Kalenderjahr, Anmeldungszeitraum", rhythmus === "keine" ? alsText(jahresbetrag) : `${alsText(jahresbetrag)}, ${rhythmus}`, rhythmus === "keine" ? "Nur Minijobs ohne Lohnsteuer an das Finanzamt." : `${alsText(b.lohnsteuerErsterMonat)} im ersten vollen Monat × 12 (§ 41a Abs. 2 Satz 4 EStG).`],
    ["Lohnsteuerliche Betriebsstätte", null, "Der Ort im Betrieb, an dem du den Lohn zusammenstellst. Nie das Büro der Steuerberatung."],
  ]);
}

interface Meldezeitraum {
  rhythmus: "monat" | "quartal" | "keine";
  /** Bei hohem Überschuss darf der Mensch selbst den Monat wählen (§ 18 Abs. 2a UStG) */
  monatWaehlbar: boolean;
}

function umsatzsteuer(d: Anmeldungsdatei, { rhythmus, monatWaehlbar }: Meldezeitraum, grenze: number): Anmeldungsfeld[] {
  const u = d.umsatzsteuer;
  const jahr = jahrVon(d.beginn);
  const klein = u.art === "kleinunternehmer";
  const regelung: Zeile = u.nurSteuerfreieUmsaetze && !klein
    ? ["Kleinunternehmer-Regelung", null, "Deine Umsätze sind schon aus einem anderen Grund steuerfrei. Ob du hier etwas ankreuzen sollst, ist nicht amtlich geklärt. Frag das Finanzamt."]
    : klein
      ? ["Kleinunternehmer-Regelung", "wird in Anspruch genommen", "Keine Umsatzsteuer auf deinen Rechnungen, keine Vorsteuer zurück."]
      : ["Kleinunternehmer-Regelung", "auf die Anwendung wird verzichtet", "Ohne Verzicht wären deine ersten Umsätze steuerfrei, und du bekämst dafür keine Vorsteuer zurück (§ 19 Abs. 3 UStG)."];
  return abschnitt("Umsatzsteuer", [
    ["Summe der Umsätze (geschätzt)", `${alsText(d.umsatz.jahr)} für ${jahr}, ${alsText(d.umsatz.folgejahr)} für ${jahr + 1}`, `Alle Umsätze ohne Umsatzsteuer, auch steuerfreie und solche im Ausland. ${jahr} nur vom Beginn bis 31.12.`],
    ["Geschäftsveräußerung im Ganzen", "nein", "Du hast keinen Betrieb übernommen."],
    regelung,
    ["Steuerfreie Umsätze", u.nurSteuerfreieUmsaetze ? "ja, nach § 4 Nr. [selbst eintragen]" : null, u.nurSteuerfreieUmsaetze ? "Z. B. Nr. 14 für Heilbehandlungen oder Nr. 21 für Unterricht. Prüf die Voraussetzungen im Gesetz." : "Gemeint sind Befreiungen nach § 4 UStG, nicht die für Kleinunternehmer. Hast du keine, nein."],
    ["Ermäßigter Steuersatz 7 %", null, "Ja, wenn ein Teil deiner Umsätze darunter fällt, z. B. Bücher oder Lebensmittel (§ 12 Abs. 2 UStG)."],
    ["Voraussichtliche Zahllast oder Überschuss", alsText(u.erwarteteSteuer), klein ? "Bei Kleinunternehmern meist 0. Nur Steuer für Rechnungen und Waren aus dem Ausland zählt." : "Umsatzsteuer auf deine Rechnungen minus Vorsteuer, vom Beginn bis 31.12. Ein Überschuss steht mit Minus."],
    monatWaehlbar
      ? ["Voranmeldungszeitraum", null, `Dein geschätzter Überschuss liegt über ${alsText(grenze)}. Du darfst statt des Quartals den Monat wählen. Dann meldest du öfter und bekommst den Überschuss früher.`]
      : ["Voranmeldungszeitraum", rhythmus === "keine" ? "leer lassen" : rhythmus === "monat" ? "Monat" : "Quartal", `Eine Wahl hast du nur bei einem Überschuss über ${alsText(grenze)}. Fragt das Formular nicht danach, trägst du nichts ein.`],
    ...(klein ? [] : [["Versteuerung", u.versteuerung === "ist" ? "nach vereinnahmten Entgelten (Ist)" : "nach vereinbarten Entgelten (Soll)", u.versteuerung === "ist" ? "Du zahlst die Steuer erst, wenn der Kunde gezahlt hat. Das ist ein Antrag: Er gilt erst, wenn das Finanzamt ihn genehmigt (§ 20 UStG)." : "Du zahlst die Steuer schon mit der Leistung, auch wenn der Kunde noch nicht gezahlt hat."] satisfies Zeile]),
    ["Umsatzsteuer-Identifikationsnummer", d.ustId.brauche ? "wird benötigt" : "nein", d.ustId.brauche ? "Dieses Kreuz ist schon der Antrag. Das Finanzamt leitet ihn weiter." : "Du brauchst sie, sobald du mit Firmen in anderen EU-Ländern Waren oder Leistungen kaufst oder verkaufst. Sie lässt sich später beantragen."],
    ["Bescheinigung für Bauleistungen oder Gebäudereinigung", null, "Nur für Bau und Gebäudereinigung (§ 13b Abs. 5 UStG). Sonst nein."],
    ["One-Stop-Shop", null, "Nur bei Verkäufen an Privatleute in anderen EU-Ländern. Sonst leer."],
  ]);
}

export const fragebogen = (d: Anmeldungsdatei, lohnsteuer: { jahresbetragCent: number; rhythmus: string } | null, meldung: Meldezeitraum, grenze: number): Anmeldungsfeld[] => [
  ...(d.gesellschaft ? gesellschaft(d, d.gesellschaft) : person(d)),
  ...lohn(d, lohnsteuer?.jahresbetragCent ?? 0, lohnsteuer?.rhythmus ?? ""),
  ...umsatzsteuer(d, meldung, grenze),
];
