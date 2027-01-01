/**
 * Kurze Fragen zu den Fällen aus `umfang`. Welche Fälle es gibt, steht nur dort.
 * Ein Fall wird über den Anfang seines Satzes gefunden. Passt keine Frage zu ihm, fragt das Programm mit dem Satz aus `umfang`.
 * Ein neues Thema braucht hier also keinen Eintrag.
 */

/** Thema und Satzanfänge der Fälle, die ein Punkt abdeckt */
export type Deckt = Readonly<Record<string, readonly string[]>>;
/** Diese Punkte entscheiden auch über die Frist. */
export type Fristpunkt = "finanzamtNenntTag" | "landUndForst" | "taetigkeitBeendet";
export interface Punkt { text: string; deckt: Deckt; frist?: Fristpunkt }
export interface Block { id: string; titel: string; punkte: readonly Punkt[] }

const p = (text: string, deckt: Deckt, frist?: Fristpunkt): Punkt => ({ text, deckt, ...(frist ? { frist } : {}) });

/** Schritt 1: Was brauchst du? Themen, die hier fehlen, nennt die letzte Frage mit ihrem Titel. */
export const EINSTIEG: readonly { frage: string; themen: readonly string[] }[] = [
  { frage: "Bist du angestellt?", themen: ["anlage-n", "est"] },
  { frage: "Bist du selbstständig, allein und ohne GmbH oder UG?", themen: ["euer", "ustva", "ust-jahr", "est"] },
  { frage: "Hast du dafür ein Gewerbe angemeldet?", themen: ["gewerbesteuer"] },
  { frage: "Hast du eine GmbH oder UG, die etwas verkauft oder Leute beschäftigt?", themen: ["gmbh", "offenlegung", "ustva", "ust-jahr"] },
  { frage: "Hast du eine GmbH oder UG, die nur Anteile an anderen Firmen hält?", themen: ["holding", "offenlegung"] },
  { frage: "Vermietest du eine Wohnung oder ein Haus?", themen: ["anlage-v", "est"] },
  { frage: "Hattest du Zinsen, Dividenden oder Gewinne mit Aktien?", themen: ["anlage-kap", "est"] },
  { frage: "Hast du Kryptowerte verkauft oder damit Geld verdient?", themen: ["krypto", "est"] },
];

/** Jahreserklärungen: Mit Steuerberatung gibt es eine längere Frist (§ 149 Abs. 3 AO). */
export const JAHRESFRIST: readonly string[] = ["ust-jahr", "euer", "est", "gewerbesteuer", "holding", "gmbh", "anlage-v", "krypto", "anlage-n", "anlage-kap"];

/** Diese Themen liefern Zahlen. Geht dort etwas nicht, stimmt auch das Ergebnis hier nicht. */
export const BAUT_AUF: Readonly<Record<string, readonly string[]>> = {
  est: ["euer", "gewerbesteuer", "anlage-v", "krypto", "anlage-n", "anlage-kap"],
  gewerbesteuer: ["euer"],
  "ust-jahr": ["ustva"],
  offenlegung: ["holding", "gmbh"],
};

const UNGEPRUEFT = "Noch keine Steuerberatung hat diese Rechnung und ihre Beispiele gegengelesen.";
const ANNAHMEN = "Das Ergebnis hängt an deinen Annahmen. Es ist keine Empfehlung.";
/** Warum auch ohne Sonderfall Vorsicht nötig ist. Leer nur, wenn weder ein Steuerbetrag noch eine Erklärung herauskommt. Ohne Eintrag gilt: nicht gegengelesen. */
const VORSICHT: Readonly<Record<string, readonly string[]>> = {
  fristen: [], rechnung: [], konto: [],
  bescheid: [UNGEPRUEFT, "Vergleich den letzten Tag für den Einspruch mit dem Text im Bescheid."],
  aktienvergleich: [UNGEPRUEFT, ANNAHMEN], altersvorsorgedepot: [UNGEPRUEFT, ANNAHMEN],
};
export const vorsichtBei = (thema: string): readonly string[] => VORSICHT[thema] ?? [UNGEPRUEFT];

/** Sätze, die nur sagen, was das Programm nicht ausrechnet oder worauf man achten muss. Das Ergebnis stimmt trotzdem. Danach wird nicht gefragt. */
export const NUR_HINWEIS: Deckt = {
  fristen: ["Feiertage"],
  zm: ["Dienstleistungen, die im Land"],
  "ust-jahr": ["Verlängerte Abgabefrist"],
  est: ["Ob sich für Paare", "Höhe der Kirchensteuer", "Gewerbesteuer bei mehreren Gemeinden", "Mobilitätsprämie", "Zinsen, Verspätungszuschlag", "Neue Vorauszahlungen"],
  gewerbesteuer: ["Entscheiden, ob", "Hebesatz nachsehen", "Vorauszahlungen für das nächste Jahr", "Lizenzen, die in der Buchungsdatei"],
  holding: ["Steuern, Zinsen und Zuschläge", "Umsatzsteuer aus der Holdingdatei", "E-Bilanz-Datei"],
  gmbh: ["Steuern, Zinsen und Zuschläge", "Lohnabrechnung"],
  offenlegung: ["Hochladen", "XML- und XBRL", "Der vollständige Jahresabschluss", "Einspruch gegen ein Ordnungsgeld"],
  bescheid: ["Ob ein Einspruch", "Zinsen, Verspätungszuschlag", "Feiertage"],
  rechnung: ["Text und Bild", "Rechnungen in Fremdwährung", "Vollständige technische Prüfung"],
  konto: ["Vorgemerkte", "Einzelbeträge", "Mehrere CSV", "Ob eine Buchung"],
  anteilstausch: ["Bewertung der GmbH", "Deine persönliche Steuer", "Verträge, Beschlüsse"],
  "anlage-v": ["Umbauten", "Mehrere Objekte"],
  krypto: ["Verkäufe ab 2027", "Die Einkommensteuer selbst", "Zeilen der Anlage SO"],
  aktienvergleich: ["Teileinkünfteverfahren", "Verkäufe vor dem letzten Jahr", "Gebühren", "Besonderheiten der UG", "Andere Gründe"],
  altersvorsorgedepot: ["Vorabpauschale", "Abschlusskosten", "Kranken- und Pflegeversicherung", "Günstigerprüfung"],
  "anlage-n": ["Wie viel Einkommensteuer"],
  "anlage-kap": ["Günstigerprüfung", "Ob die ausländische Steuer", "Kryptowährungen"],
  schenkung: ["Ermittlung von Werten", "Wer was erbt", "Die amtliche Steuererklärung"],
  verspaetet: ["Ob das Finanzamt", "Verspätungszuschlag bei Voranmeldung", "Ob ein Einspruch", "Zinsen zu deinen Gunsten", "Zinsen zur Gewerbesteuer", "Erlass von Zinsen", "Kirchensteuer", "Feiertage"],
  auskunft: ["Ob das Finanzamt", "Ob deine Rechtsansicht", "Die Steuerbeträge", "Welches Finanzamt"],
};

export const BLOECKE: readonly Block[] = [
  { id: "ausland", titel: "Ausland", punkte: [
    p("Jemand von euch wohnte nicht das ganze Jahr oder nicht nur in Deutschland", { est: ["Jemand von euch"], "anlage-kap": ["Du hattest im Jahr deinen Wohnsitz"], krypto: ["Wohnsitz in den Jahren"], "anlage-n": ["Arbeit im Ausland"], "anlage-v": ["Die Wohnung liegt im Ausland"] }),
    p("Arbeit oder andere Einkünfte im Ausland. Ein Depot dort zählt nicht", { est: ["Jemand von euch", "Einkünfte aus dem Ausland"], "anlage-n": ["Arbeit im Ausland"] }),
    p("Die vermietete Wohnung liegt im Ausland", { "anlage-v": ["Die Wohnung liegt im Ausland"] }),
    p("Dein Betrieb hat seinen Sitz oder einen festen Ort im Ausland", { "ust-jahr": ["Organschaft, Anlage UN", "Trifft mindestens eins"], gewerbesteuer: ["Der Betrieb hat einen festen Ort im Ausland"] }),
    p("Beiträge an eine Versicherung im Ausland", { est: ["Beiträge an Versicherer"] }),
  ] },
  { id: "einkuenfte", titel: "Weitere Einkünfte", punkte: [
    p("Rente, Pension, Betriebsrente oder Geld aus Riester oder Basisrente", { est: ["Renten, Pensionen", "Du hast eine Rente"], "anlage-n": ["Betriebsrente"] }),
    p("Jemand von euch war schon vor dem 1. Januar des Jahres 64", { est: ["Renten, Pensionen", "Eine Person ist vor"] }),
    p("Abfindung, Entschädigung oder Lohn für mehrere Jahre", { est: ["Abfindungen", "Du willst eine Sonderregel"], "anlage-n": ["Abfindung"] }),
    p("Lohn ohne Abzug von Lohnsteuer. Ein Minijob zählt nicht", { "anlage-n": ["Lohn, von dem keine"] }),
    p("Grundstück, GmbH-Anteile oder anderes privat mit Gewinn oder Verlust verkauft. Krypto zählt nicht", { est: ["Private Verkäufe", "Du hast privat"], "anlage-v": ["Gewinn aus dem Verkauf"] }),
    p("Unterhalt bekommen oder andere Einkünfte, die in keine der Dateien gehören", { est: ["Du hast privat"] }),
    p("Beteiligung an einer GbR, KG oder anderen Personengesellschaft", { est: ["Private Verkäufe", "Eine Person hat zwei"], euer: ["Personengesellschaften"], gewerbesteuer: ["Personengesellschaften"] }),
    p("Land- und Forstwirtschaft", { est: ["Private Verkäufe", "Eine Person hat zwei"], ustva: ["Umsätze zu 0 %"], "ust-jahr": ["Trifft mindestens eins"], fristen: ["Land- und Forstwirte"], verspaetet: ["Du hast Einkünfte aus Land"] }, "landUndForst"),
    p("Zinsen, Dividenden oder Kursgewinne ohne Abzug deutscher Steuer, und du machst dafür keine Anlage KAP", { est: ["Du hattest Zinsen"] }),
    p("Das Jahr endet insgesamt mit Verlust, oder ein Verlust aus einem anderen Jahr soll zählen. Ein Verlustvortrag aus Kapital oder Krypto in der Datei zählt nicht", { est: ["Verluste aus anderen", "Es gibt einen Verlust"] }),
    p("Jemand hat dir Steuer abgezogen, die in keiner Datei steht, z. B. Bauabzugsteuer", { est: ["Von deinen Einnahmen"] }),
  ] },
  { id: "familie", titel: "Familie", punkte: [
    p("Dein Ehe- oder Lebenspartner ist in diesem oder im letzten Jahr gestorben", { est: ["Dein Ehe-"] }),
    p("Ihr lebt als Paar zusammen und wollt trotzdem zwei einzelne Erklärungen abgeben", { est: ["Ihr seid verheiratet"] }),
    p("Enkel, Pflegekinder oder Kinder, die im Ausland leben", { est: ["Kinder:", "Es geht um Enkel"] }),
    p("Ein Freibetrag für ein Kind wurde übertragen oder anders als je zur Hälfte geteilt", { est: ["Kinder:", "Es geht um Enkel"] }),
  ] },
  { id: "vorsorge", titel: "Beruf und Vorsorge", punkte: [
    p("Beamter, Richter, Soldat, Vorstand einer AG, beherrschender Geschäftsführer einer GmbH oder aus anderem Grund frei von der Rentenversicherung. Ein Minijob zählt nicht", { est: ["Beamte und andere", "Du bist Beamter"] }),
    p("Versichert über die Künstlersozialkasse", { est: ["Beamte und andere", "Du bist über die Künstler"] }),
    p("Beiträge zu Riester oder Altersvorsorgedepot, die du absetzen willst", { est: ["Beamte und andere", "Du zahlst in einen Riester"] }),
    p("Beiträge zu einer Lebens- oder Rentenversicherung aus der Zeit vor 2005", { est: ["Beiträge zu Kapital"] }),
    p("Kranken- oder Pflegeversicherung für spätere Jahre vorausgezahlt", { est: ["Du hast Beiträge zur Kranken"] }),
  ] },
  { id: "absetzen", titel: "Willst du das absetzen?", punkte: [
    p("Kosten der eigenen ersten Ausbildung oder des ersten Studiums", { est: ["Unterhalt an Angehörige", "Du willst Kosten"], "anlage-n": ["Kosten für die erste"] }),
    p("Unterhalt an Angehörige oder geschiedene Partner, oder Versorgungsleistungen", { est: ["Unterhalt an Angehörige", "Du willst Unterhalt", "Du willst Kosten"] }),
    p("Energetische Sanierung des eigenen Hauses", { est: ["Unterhalt an Angehörige", "Du willst eine energetische"] }),
    p("Spenden an Parteien, Wählervereinigungen oder Empfänger im Ausland", { est: ["Du hast an eine Partei"] }),
    p("Spenden in das Vermögen einer Stiftung, oder ein Spendenrest aus einem früheren Jahr", { est: ["Du hast an eine Partei"], gewerbesteuer: ["Es gibt Spenden"] }),
    p("Sonderregel für Gewinne, die im Betrieb bleiben (§ 34a EStG), oder für außerordentliche Einkünfte (§ 34 EStG)", { est: ["Abfindungen", "Du willst eine Sonderregel"] }),
  ] },
  { id: "betrieb", titel: "Dein Betrieb", punkte: [
    p("Zwei Betriebe oder zwei selbständige Tätigkeiten, auch freiberuflich und Gewerbe gemischt", { est: ["Eine Person hat zwei"], gewerbesteuer: ["Du hast mehrere Betriebe"] }),
    p("Betrieb oder Teil davon gekauft, verkauft, geerbt, geschenkt bekommen, abgegeben oder verpachtet", { est: ["Abfindungen", "Du hast den Betrieb"], euer: ["Personengesellschaften"], "ust-jahr": ["Hast du einen ganzen"], gewerbesteuer: ["Der Betrieb oder ein Teil davon wurde", "Du hast den Betrieb"] }),
    p("Betrieb im Lauf des Jahres beendet", { est: ["Abfindungen", "Du hast den Betrieb"], euer: ["Personengesellschaften"], gewerbesteuer: ["Der Betrieb oder ein Teil davon wurde"], sondervorauszahlung: ["Ende der Tätigkeit"], verspaetet: ["Die selbstständige"] }, "taetigkeitBeendet"),
    p("Betrieb für längere Zeit eingestellt, oder die Rechtsform hat gewechselt", { gewerbesteuer: ["Der Betrieb oder ein Teil davon wurde", "Du hast den Betrieb"] }),
    p("Bilanz statt EÜR, ein Wechsel dazwischen oder ein Wirtschaftsjahr, das nicht das Kalenderjahr ist", { euer: ["Personengesellschaften"], gewerbesteuer: ["Betriebe mit Bilanz"] }),
    p("Betriebsausgabenpauschale, oder steuerfreies Geld als Übungsleiter oder im Ehrenamt", { euer: ["Betriebsausgabenpauschalen"], "anlage-n": ["Steuerfreie Aufwands"] }),
  ] },
  { id: "unterwegs", titel: "Fahrzeug, Reisen und Arbeitszimmer", punkte: [
    p("Fahrzeug oder Fahrrad im Betrieb, gekauft, geleast oder auf Dauer gemietet", { euer: ["Betriebliche Fahrzeuge"], gewerbesteuer: ["Der Betrieb hat ein Fahrzeug"] }),
    p("Firmenfahrzeug privat genutzt", { ustva: ["Private Nutzung"], "ust-jahr": ["Hast du Waren"], euer: ["Betriebliche Fahrzeuge"] }),
    p("Arbeitszimmer mit echten Kosten oder Jahrespauschale", { euer: ["Häusliches"], "anlage-n": ["Häusliches"] }),
    p("Zweite Wohnung am Arbeitsort", { euer: ["Verpflegungspauschalen"], "anlage-n": ["Zweite Wohnung"] }),
    p("Im Betrieb: Verpflegungspauschalen auf Reisen oder Wege zur ersten Betriebsstätte", { euer: ["Verpflegungspauschalen"] }),
  ] },
  { id: "privat", titel: "Betrieb und privat gemischt", punkte: [
    p("Waren, Material oder Leistungen der Firma privat verbraucht, verschenkt oder behalten. Geräte, Warenmuster und kleine Geschenke an Kunden zählen nicht", { ustva: ["Entnahme von Waren"], "ust-jahr": ["Hast du Waren"], euer: ["Entnahme von Waren"] }),
    p("Software privat übernommen, für die du beim Kauf Vorsteuer abgezogen hast", { ustva: ["Entnahme von Software"], euer: ["Entnahme von Software"] }),
    p("Software oder andere Leistungen aus dem Ausland, für die du die Umsatzsteuer selbst schuldest, auch privat genutzt", { ustva: ["Gemischt genutzte"], "ust-jahr": ["Gemischt genutzte"], euer: ["Gemischt genutzte"] }),
    p("Private Sachen in den Betrieb übernommen", { euer: ["Privates Gut"] }),
    p("Unter Wert an Angehörige oder Gesellschafter verkauft", { ustva: ["Verkauf unter Wert"], euer: ["Verkauf von Anlage"] }),
  ] },
  { id: "anschaffungen", titel: "Anschaffungen und Kosten im Betrieb", punkte: [
    p("Gebäude oder Grundstück, das zum Betrieb gehört", { euer: ["Gebäude, Grundstücke"], "ust-jahr": ["Gebäude, für die"], gewerbesteuer: ["Ein eigenes Grundstück"] }),
    p("Kunst, Anteile oder anderes, das sich nicht abnutzt", { euer: ["Gebäude, Grundstücke"] }),
    p("Sonderabschreibung, Investitionsabzug, Sammelposten oder degressive Abschreibung", { euer: ["Sammelposten"] }),
    p("Gerät gegen Raten oder im Tausch verkauft, nachträglicher Rabatt, oder Ersatz nach Schaden oder Diebstahl", { euer: ["Verkauf von Anlage"] }),
    p("Nutzungsdauer geändert, oder etwas ist ungewöhnlich stark abgenutzt", { euer: ["Privates Gut"] }),
    p("Mehr als 2.050 € Schuldzinsen, ohne Kredite für Geräte und andere Anlagegüter", { euer: ["Übrige Schuldzinsen"] }),
    p("Miete oder Lizenz für mehr als fünf Jahre im Voraus gezahlt", { euer: ["Mieten und Lizenzen"] }),
  ] },
  { id: "umsatzsteuer", titel: "Besondere Umsatzsteuer", punkte: [
    p("Waren von außerhalb der EU eingeführt", { ustva: ["Einfuhrumsatzsteuer"], "ust-jahr": ["Hast du beim Zoll"] }),
    p("An Privatleute in anderen EU-Ländern verkauft, z. B. über OSS", { ustva: ["Verkauf an Privatkunden"], "ust-jahr": ["Trifft mindestens eins"] }),
    p("Neues Fahrzeug aus oder in ein anderes EU-Land, oder Ware über drei Firmen in drei EU-Ländern", { ustva: ["Verkauf an Privatkunden"], "ust-jahr": ["Trifft mindestens eins"], zm: ["Dreiecksgeschäfte", "Verkauf neuer"] }),
    p("Solaranlagen mit 0 % verkauft, Gebrauchtes mit Differenzbesteuerung oder eigene Reisen", { ustva: ["Umsätze zu 0 %"], "ust-jahr": ["Trifft mindestens eins"] }),
    p("Freiwillig Umsatzsteuer auf Steuerfreies berechnet, z. B. Vermietung, ein Grundstück mit eigener Steuerschuld gekauft oder ein Umsatzsteuerlager genutzt", { "ust-jahr": ["Trifft mindestens eins"] }),
    p("Auf einer eigenen Rechnung stand zu viel Umsatzsteuer oder welche, die nicht hingehört", { ustva: ["Berichtigung der Vorsteuer"], "ust-jahr": ["Stand auf einer"] }),
    p("Etwas aus den letzten fünf Jahren (Gebäude: zehn) anders genutzt als beim Kauf, z. B. erst für Umsätze mit Steuer, jetzt für steuerfreie", { ustva: ["Berichtigung der Vorsteuer"], "ust-jahr": ["Trifft einer von"] }),
    p("Wechsel zwischen Kleinunternehmer und normaler Steuer oder zwischen Ist und Soll, oder aus der Zeit davor ist noch etwas offen: Rechnung, Anzahlung oder Ware", { ustva: ["Berichtigung der Vorsteuer", "Wechsel der Besteuerung"], "ust-jahr": ["Umsätze vor dem Wechsel", "Berichtigung der Vorsteuer", "Trifft einer von", "Hat sich in"], euer: ["Berichtigung der Vorsteuer"], fristen: ["Wechsel vom Klein"] }),
    p("Kleinunternehmer mit Waren aus der EU, oder mit Geräten, für die du die Umsatzsteuer selbst schuldest", { ustva: ["Kleinunternehmer mit"], "ust-jahr": ["Kleinunternehmer mit"] }),
    p("Nur für einen Teil der Firma zählt die Zahlung des Kunden (Ist-Versteuerung)", { "ust-jahr": ["Ist-Versteuerung nur"] }),
    p("Deine Firma bildet mit anderen Firmen eine Organschaft", { ustva: ["Wechsel der Besteuerung"], "ust-jahr": ["Organschaft, Anlage UN"] }),
  ] },
  { id: "gewerbe", titel: "Dein Gewerbe", punkte: [
    p("Feste Orte in mehr als einer Gemeinde, auch durch Umzug oder eine Baustelle über sechs Monate", { gewerbesteuer: ["Der Betrieb hatte in diesem"] }),
    p("Anteile an anderen Firmen gehören zum Betrieb", { gewerbesteuer: ["Zum Betrieb gehören Anteile"] }),
    p("Jemand ist still beteiligt, oder der Betrieb zahlt eine Rente oder dauernde Last", { gewerbesteuer: ["Am Betrieb ist jemand"] }),
    p("Hausgewerbe für andere Firmen oder nur ein Reisegewerbe", { gewerbesteuer: ["Du arbeitest als", "Du hast nur ein Reise"] }),
    p("Der Betrieb kann ganz oder teilweise steuerfrei sein, z. B. kleine Solaranlage, Pflege oder Unterricht", { gewerbesteuer: ["Der Betrieb oder ein Teil davon kann"] }),
    p("Kosten aus der Zeit vor der Eröffnung", { gewerbesteuer: ["In der Buchungsdatei stehen Kosten"] }),
    p("Zinsen, Mieten oder Lizenzen aus einem früheren Jahr zurückbekommen", { gewerbesteuer: ["Du hast Zinsen, Mieten"] }),
    p("Spenden über 20 % des Gewinns, oder Mitgliedsbeiträge, die du abziehen willst", { gewerbesteuer: ["Mitgliedsbeiträge"] }),
    p("Kurz gemietete Fahrzeuge, und Zinsen, Mieten und Lizenzen liegen zusammen über 200.000 €", { gewerbesteuer: ["Kurz gemietete"] }),
  ] },
  { id: "arbeitsweg", titel: "Dein Arbeitsweg", punkte: [
    p("An manchen Tagen nur hin oder nur zurück gefahren", { "anlage-n": ["An manchen Tagen"] }),
    p("An einem Tag mehrere erste Arbeitsorte, ohne dazwischen nach Hause zu fahren", { "anlage-n": ["An einem Tag mehrere"] }),
    p("Mit Fähre, Flugzeug oder kostenlosem Sammeltransport", { "anlage-n": ["Arbeitsweg mit"] }),
    p("Zu einem Sammelpunkt oder in ein großes Einsatzgebiet", { "anlage-n": ["Wege zu einem"] }),
    p("Grad der Behinderung ab 70, oder ab 50 mit Merkzeichen „G“", { "anlage-n": ["Grad der Behinderung"] }),
    p("Firmenwagen, dessen Besteuerung du korrigieren willst, z. B. mit Fahrtenbuch", { "anlage-n": ["Korrektur der Firmenwagen"] }),
    p("Unfall auf dem Arbeitsweg oder Umzug für den Beruf", { "anlage-n": ["Umzug aus"] }),
  ] },
  { id: "arbeitskosten", titel: "Dienstreisen und Arbeitsmittel", punkte: [
    p("Dienstreise ins Ausland", { "anlage-n": ["Dienstreisen ins"] }),
    p("Länger als drei Monate am selben auswärtigen Ort", { "anlage-n": ["Länger als drei", "Übernachtungen ab"] }),
    p("Für gestellte Mahlzeiten selbst etwas gezahlt", { "anlage-n": ["Übernachtungen ab"] }),
    p("Als Berufskraftfahrer im Fahrzeug übernachtet", { "anlage-n": ["Umzug aus"] }),
    p("Die Homeoffice-Pauschale zählt auch bei einer anderen Tätigkeit", { "anlage-n": ["Die Homeoffice"] }),
    p("Arbeitsmittel, die vorher privat oder geschenkt waren", { "anlage-n": ["Arbeitsmittel, die"] }),
    p("Telefon und Internet mit höherem beruflichem Anteil als pauschal", { "anlage-n": ["Telefon und"] }),
  ] },
  { id: "kapital", titel: "Konten und Kapital", punkte: [
    p("Du bist in einer Kirche, die Kirchensteuer erhebt, oder die Bank hat welche einbehalten", { "anlage-kap": ["Du bist Mitglied einer Kirche"] }),
    p("Gemeinsame Erklärung, und beide haben Kapitalerträge oder ein gemeinsames Konto oder Depot", { "anlage-kap": ["Ihr gebt eine gemeinsame"] }),
    p("In den letzten fünf Jahren mindestens 1 % an einer der Firmen", { "anlage-kap": ["Du hattest in den letzten"] }),
    p("Zinsen oder Gewinnanteile von Angehörigen, der eigenen GmbH oder aus privaten Darlehen", { "anlage-kap": ["Zinsen oder Gewinnanteile"] }),
    p("Konto oder Depot gehört zu einem Betrieb oder einer Vermietung", { "anlage-kap": ["Konten oder Depots"] }),
    p("Geld auf einem verzinsten Fremdwährungskonto umgetauscht oder ausgegeben", { "anlage-kap": ["Geld auf einem"] }),
    p("Zinsen vom Finanzamt oder Erträge aus einer Lebensversicherung", { "anlage-kap": ["Zinsen vom Finanzamt"] }),
    p("Steuerbescheinigung mit einem Betrag zu Zeile 10, 11, 14 oder 15 der Anlage KAP oder einem Hinweis auf § 36a EStG oder die tarifliche Steuer", { "anlage-kap": ["Auf einer Steuerbescheinigung"] }),
    p("Kapitalerträge aus einer Beteiligung (Anlage KAP-BET)", { "anlage-kap": ["Anlage KAP-INV"] }),
    p("Ausländische Steuer aus einem Land ohne Steuerabkommen, oder fiktive Quellensteuer", { "anlage-kap": ["Ausländische Steuer aus"] }),
  ] },
  { id: "depot", titel: "Depot im Ausland", punkte: [
    p("Fonds oder ETFs", { "anlage-kap": ["Anlage KAP-INV", "Fonds oder ETFs"] }),
    p("Anleihen, Zertifikate, Optionen, ADRs oder anderes außer Aktien", { "anlage-kap": ["Anleihen, Zertifikate"] }),
    p("Aktiensplit, Abspaltung, Fusion, Umtausch, Bezugsrechte oder Dividende in Aktien", { "anlage-kap": ["Bei Aktien im"] }),
    p("Aktien geerbt, geschenkt, vom Arbeitgeber oder aus einem anderen Depot", { "anlage-kap": ["Aktien im ausländischen"] }),
    p("Dividende einer deutschen Firma", { "anlage-kap": ["Dividende einer"] }),
    p("Wertlos gewordene oder ausgebuchte Aktien", { "anlage-kap": ["Wertlos gewordene"] }),
  ] },
  { id: "wohnung", titel: "Die vermietete Wohnung", punkte: [
    p("Sie gehört mehreren Personen, auch Ehepaaren gemeinsam, oder einer Gesellschaft", { "anlage-v": ["Die Wohnung gehört mehreren"] }),
    p("Sie gehört zu einem Betrieb", { "anlage-v": ["Die Wohnung gehört zu"] }),
    p("Geerbt, geschenkt oder unter Wert gekauft", { "anlage-v": ["Die Wohnung wurde geerbt"] }),
    p("Nießbrauch, Wohnrecht, Erbbaurecht oder eine Rente als Teil des Kaufpreises", { "anlage-v": ["Es gibt Nießbrauch"] }),
    p("Vorher selbst bewohnt oder kostenlos überlassen", { "anlage-v": ["Die vermieteten Räume"] }),
    p("In diesem Jahr verkauft, verschenkt oder nicht mehr vermietet, oder die selbst genutzte Fläche hat sich geändert", { "anlage-v": ["Im Jahr wurde", "Gewinn aus dem Verkauf"] }),
    p("Erhöhte, degressive oder Sonderabschreibung, z. B. Denkmal, Sanierungsgebiet oder neue Mietwohnung", { "anlage-v": ["Für das Gebäude gibt", "Es gibt eine Sonder"] }),
    p("Abschreibung nach Gutachten über eine kürzere Nutzungsdauer, oder die Methode wurde gewechselt", { "anlage-v": ["Die Abschreibung richtet"] }),
    p("Möbel, Einbauküche, Geräte oder Gartenanlagen gekauft oder noch abzuschreiben", { "anlage-v": ["Möbel,"] }),
  ] },
  { id: "vermietung", titel: "Die Vermietung", punkte: [
    p("Ferienwohnung oder nur kurz vermietet", { "anlage-v": ["Die Wohnung wird als"] }),
    p("Nicht auf Dauer geplant, z. B. weil du bald verkaufen oder einziehen willst", { "anlage-v": ["Die Vermietung ist nicht"] }),
    p("Leerstand, ohne ernsthaft einen Mieter zu suchen", { "anlage-v": ["Die Wohnung stand"] }),
    p("Mit Umsatzsteuer vermietet, oder auch Laden, Büro oder Praxis", { "anlage-v": ["Die Vermietung ist umsatz", "Vermietet sind auch"] }),
    p("Nur einzelne Zimmer deiner eigenen Wohnung, oder du bist selbst nur Mieter", { "anlage-v": ["Vermietet sind nur"] }),
    p("Grundstück ohne Gebäude, Werbefläche oder Solaranlage", { "anlage-v": ["Grundstück ohne"] }),
    p("An Angehörige, aber nicht wie an Fremde vereinbart und gelebt", { "anlage-v": ["Mietvertrag mit"] }),
    p("Die Miete ist im Jahr unter oder über 50 % oder 66 % der üblichen Miete gerutscht", { "anlage-v": ["Miete, die im"] }),
    p("Zuschüsse, Geld von Versicherung, Verkäufer oder Handwerkern, Schadenersatz oder Miete für mehrere Jahre im Voraus", { "anlage-v": ["Es gab Zuschüsse", "Erstattete Kosten"] }),
    p("Büro, Arbeitszimmer oder Reisen mit Übernachtung für die Verwaltung, oder du bist fast täglich dort", { "anlage-v": ["Büro, Arbeitszimmer"] }),
  ] },
  { id: "firma", titel: "Deine GmbH oder UG", punkte: [
    p("Sie kann Rechnungen nicht bezahlen, ist vielleicht überschuldet, oder das droht in den nächsten 24 Monaten. Dann sofort rechtlich beraten lassen: Für einen Insolvenzantrag laufen kurze Fristen", { gmbh: ["Die Gesellschaft kann"], holding: ["Die Gesellschaft kann"] }),
    p("Gründungsjahr, Auflösung oder ein Geschäftsjahr, das nicht das volle Kalenderjahr ist", { gmbh: ["Gründungsjahr", "Die Gesellschaft ist auf", "Das Geschäftsjahr"], holding: ["Die Gesellschaft ist auf", "Das Geschäftsjahr"] }),
    p("Organschaft, Gewinnabführungsvertrag, Umwandlung, Verschmelzung, Spaltung, Einbringung oder Anteilstausch", { gmbh: ["Organschaft", "Umwandlung"], holding: ["Organschaft", "Umwandlung"] }),
    p("In fünf Jahren haben mehr als 50 % der Anteile gewechselt oder sind neu dazugekommen", { gmbh: ["In den letzten fünf"], holding: ["In den letzten fünf"] }),
    p("Das Stammkapital ist nicht voll eingezahlt", { gmbh: ["Das Stammkapital"], holding: ["Eigenes Stammkapital"] }),
    p("Firma, Gesellschafter, Geschäftsleitung, Beteiligung oder gezahlte Steuer im Ausland", { gmbh: ["Geschäftsleitung oder"], holding: ["Ausländische Beteiligung"] }),
    p("Betriebsstätten in mehreren Gemeinden", { gmbh: ["Betriebsstätten"], holding: ["Betriebsstätten"] }),
    p("Mittelgroß oder groß, oder Teil eines Konzernabschlusses", { gmbh: ["Mittelgroße", "Die Gesellschaft gehört zu"], holding: ["Die Holding muss einen"], offenlegung: ["Abschlüsse, die", "Die Gesellschaft wird in"] }),
    p("Geschäfte mit Gesellschaftern, die ein Fremder so nicht gemacht hätte, z. B. zu hohes Gehalt", { gmbh: ["Geschäfte mit"], holding: ["Geschäfte mit"] }),
    p("Handelsbilanz und Steuerbilanz haben verschiedene Werte", { gmbh: ["Handelsbilanz und", "Die Steuerbilanz"], holding: ["Die Steuerbilanz"] }),
    p("Verlust soll in ein früheres Jahr zurück, oder die Zinsen sind so hoch, dass die Zinsschranke greift", { gmbh: ["Verlustrücktrag"], holding: ["Zinsschranke"] }),
  ] },
  { id: "gmbh-besitz", titel: "Vermögen und Geld der GmbH", punkte: [
    p("Gewinn ausgeschüttet oder beschlossen, Einlage oder Kapitalerhöhung", { gmbh: ["Gründungsjahr", "In diesem Jahr wurde Gewinn", "Das Stammkapital"] }),
    p("Anteile an anderen Firmen, Wertpapiere, Kryptowerte oder vergebene Darlehen", { gmbh: ["Gründungsjahr", "Die Gesellschaft hält"] }),
    p("Grundstück, Gebäude oder Fahrzeug, auch Fahrräder und Leasing", { gmbh: ["Gründungsjahr", "Die Gesellschaft besitzt", "Die Gesellschaft hat Fahrzeuge"] }),
    p("Zinsen oder Kapitalerträge, von denen Steuer abgezogen wurde", { gmbh: ["Die Gesellschaft hat Zinsen"] }),
    p("Guthaben, Rechnungen oder Darlehen in fremder Währung am 31.12.", { gmbh: ["Angefangene Aufträge", "Am 31.12. gab es Guthaben"] }),
    p("Zuschüsse, Zulagen, auch für Forschung, oder Spenden", { gmbh: ["Angefangene Aufträge", "Verlustrücktrag", "Zuschüsse, Zulagen"] }),
    p("Zinsen, Mieten, Leasing und Lizenzen zusammen über 200.000 €", { gmbh: ["Gewerbesteuer, wenn"] }),
  ] },
  { id: "gmbh-abschluss", titel: "Der Jahresabschluss der GmbH", punkte: [
    p("Angefangene Aufträge, selbst hergestellte Waren oder selbst entwickelte Software als Vermögen", { gmbh: ["Angefangene Aufträge", "Am 31.12. gab es angefangene"] }),
    p("Ein Kunde zahlt vielleicht nicht oder endgültig nicht", { gmbh: ["Angefangene Aufträge", "Bei offenen"] }),
    p("Betriebsrenten, Abfindungen oder Beteiligungsprogramme für Mitarbeitende", { gmbh: ["Angefangene Aufträge", "Zusagen für"] }),
    p("Rückstellung für drohende Verluste, Schadenersatz oder mit mehr als zwölf Monaten Laufzeit", { gmbh: ["Rückstellungen"] }),
    p("Zahlung für die Zeit nach dem 31.12., die nicht unter „abgrenzungen“ steht", { gmbh: ["Eine Rechnung oder"] }),
    p("Besondere Abschreibung: außerplanmäßig, degressiv, Sammelposten, Sonderabschreibung, Investitionsabzug oder Computer und Software in einem Jahr", { gmbh: ["Außerplanmäßige", "Zuschüsse, Zulagen"] }),
  ] },
  { id: "holding", titel: "Was deine Holding macht", punkte: [
    p("Sie hat mehr als einen Gesellschafter", { holding: ["Dividenden an mehrere", "Die Holding hat mehr"] }),
    p("Sie hat Angestellte, zahlt ein Geschäftsführergehalt, verkauft Leistungen oder vermietet etwas", { holding: ["Die Holding hat Arbeit", "Die Holding verkauft"] }),
    p("Immobilien, Krypto, Fonds, Börsenaktien, Geräte oder Guthaben in fremder Währung", { holding: ["Immobilien,", "Zuschreibungen"] }),
    p("Anteil an einer Personengesellschaft, z. B. GbR oder GmbH & Co. KG", { holding: ["Beteiligung an einer"] }),
    p("Ausschüttung beschlossen, aber noch nicht gezahlt, vorab gezahlt oder an Gesellschafter mit Kirchensteuer", { holding: ["Beschlossene", "Dividenden an mehrere"] }),
    p("Darlehen ausgefallen, gefährdet, mit Zinseszins oder Rangrücktritt, oder auf Darlehen oder Zinsen verzichtet", { holding: ["Zinseszins", "Ein Darlehen"] }),
    p("Anteile gekauft und der Preis wird später fällig", { holding: ["Anteilskäufe"] }),
    p("Eine abgeschriebene Beteiligung ist wieder mehr wert", { holding: ["Zuschreibungen", "Eine früher"] }),
    p("Ware aus dem Ausland, oder ausländische Rechnung für Kauf oder Verkauf einer Beteiligung oder den Abschluss", { holding: ["Waren aus dem"] }),
    p("Miete, Leasing oder Lizenzen", { holding: ["Hinzurechnung"] }),
  ] },
  { id: "einbringung", titel: "Die Einbringung", punkte: [
    p("Die Anteile gehörten vorher zu einem Betrieb, oder ein Betrieb oder Teil davon wurde mit eingebracht", { anteilstausch: ["Die Anteile lagen", "Zusammen mit den", "Einbringung eines"] }),
    p("Gründer, Holding oder GmbH saß im Ausland, oder ein anderer Staat durfte den Gewinn aus den Anteilen besteuern", { anteilstausch: ["Gründer, Holding"] }),
    p("Die Holding hat die Anteile freiwillig mit mehr als dem Buchwert angesetzt", { anteilstausch: ["Die Holding hat die", "Ansatz über dem"] }),
  ] },
  { id: "frist", titel: "Abgabe", punkte: [
    p("Das Finanzamt hat dir für eine Erklärung einen eigenen Tag genannt", {}, "finanzamtNenntTag"),
  ] },
];
