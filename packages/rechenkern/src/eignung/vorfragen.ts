/**
 * Einfache Fragen vor den langen Listen aus `fragen.ts`. Erst ein Ja führt zu den Einzelheiten.
 * Jeder Teil nennt in Alltagssprache, was er abdeckt, dann die Satzanfänge der Punkte dahinter. Er muss mindestens so weit sein wie diese Punkte:
 * Wer nein sagt, hat damit alle verneint. Gezeigt wird ein Teil nur, wenn einer seiner Punkte zu den gewählten Themen gehört.
 * Ein Punkt ohne Teil wird direkt gefragt, auch einer, der allein hinter einer Vorfrage stünde. Vergessen kann man also keinen.
 */
export interface Vorfrage {
  id: string;
  frage: string;
  /** Nur, wenn eines dieser Themen gewählt ist */
  mit?: readonly string[];
  /** Nur, wenn keines dieser Themen gewählt ist */
  ohne?: readonly string[];
  teile: readonly (readonly [string, ...string[]])[];
}

const BETRIEB = ["euer", "ustva", "ust-jahr", "gewerbesteuer", "feststellung", "aufgabe", "gmbh", "holding"] as const;

const PRIVAT = ["est", "anlage-n", "anlage-r", "anlage-v", "anlage-av", "anlage-kap", "krypto", "immobilienverkauf", "euer", "gewerbesteuer", "feststellung", "aufgabe"] as const;

/** Bei jedem Punkt zählt die erste passende Vorfrage. */
export const VORFRAGEN: readonly Vorfrage[] = [
  { id: "ausland", frage: "Hatte jemand von euch etwas mit dem Ausland zu tun?", teile: [
    ["dort gewohnt oder eine Wohnung gehabt", "Jemand von euch wohnte"],
    ["dort gearbeitet, auch für einen deutschen Arbeitgeber. Kurze Dienstreisen mit normal versteuertem Lohn zählen nicht", "Arbeit, Lohn oder Rente"],
    ["Lohn, Rente, Honorar, Miete oder anderes Geld von dort, auch dort gezahlte Steuer oder ein alter Verlust. Ein Depot zählt hier nicht", "Arbeit, Lohn oder Rente", "Einkünfte aus Frankreich", "Verlust von außerhalb", "Einkünfte aus dem Ausland"],
    ["Betrieb, Büro, Haus, Stiftung oder Versicherung dort, oder an einer Firma dort beteiligt. Aktien unter 1 % zählen nicht", "Dein Betrieb hat seinen Sitz", "An einer Firma im Ausland", "Immobilie im Ausland", "Beiträge an eine Versicherung im Ausland"],
    ["Staatsbürger der USA oder Green Card", "Jemand ist Staatsbürger der USA"],
  ] },
  // Ohne Anlage KAP stehen die Punkte zu Paaren in der Kirche bei der Familie.
  { id: "kirche", frage: "Ist bei euch wegen der Kirche etwas davon so?", mit: ["anlage-kap"], teile: [
    ["nur einer von euch ist in einer Kirche, oder für euch gelten verschiedene Kirchensteuersätze", "Nur einer von euch ist in einer Kirche", "Ihr seid beide in einer Kirche"],
    ["jemand von euch ist in diesem Jahr ein- oder ausgetreten oder in ein anderes Bundesland gezogen", "Im Jahr in eine Kirche", "Ihr seid beide in einer Kirche"],
    ["in keiner Kirche, aber die Bank hat Kirchensteuer abgezogen", "Die Bank hat Kirchensteuer"],
  ] },
  { id: "kapital", frage: "Trifft bei euren Zinsen, Aktien oder Fonds etwas davon zu?", mit: ["anlage-kap"], teile: [
    ["ihr macht eine gemeinsame Erklärung, und beide haben Kapitalerträge oder ihr habt ein gemeinsames Konto oder Depot", "Gemeinsame Erklärung, und beide"],
    ["in den letzten fünf Jahren mindestens 1 % an einer Firma", "In den letzten fünf Jahren mindestens 1 %"],
    ["Geld von Angehörigen, der eigenen GmbH, einem privaten Darlehen, einer Beteiligung, einer Lebensversicherung oder Zinsen vom Finanzamt", "Zinsen oder Gewinnanteile von", "Kapitalerträge aus einer Beteiligung", "Zinsen vom Finanzamt"],
    ["Konto für einen Betrieb oder eine Vermietung, oder ein verzinstes Konto in fremder Währung", "Konto oder Depot gehört zu", "Geld auf einem verzinsten"],
    ["auf einer Steuerbescheinigung steht etwas zu Zeile 10, 11, 14 oder 15, zu § 36a EStG oder zur tariflichen Steuer", "Steuerbescheinigung mit"],
    ["Steuer aus einem Land ohne Steuerabkommen, oder fiktive Quellensteuer", "Ausländische Steuer aus einem Land"],
    ["Zinsen, Dividenden oder Kursgewinne ohne Abzug deutscher Steuer, die in keiner Anlage KAP stehen sollen", "Zinsen, Dividenden oder Kursgewinne ohne"],
  ] },
  { id: "auslandsdepot", frage: "Habt ihr ein Depot im Ausland?", mit: ["anlage-kap"], teile: [
    ["Depot bei einer Bank oder einem Broker, der die deutsche Steuer nicht selbst abzieht", "Fonds oder ETFs, die geerbt", "Ein Fonds wurde aufgelöst", "Spezialfonds, geschlossener", "Für einen Fonds eine", "Anleihen, Zertifikate, Optionen, ADRs", "Aktiensplit, Abspaltung, Fusion, Umtausch", "Aktien geerbt", "Dividende einer deutschen", "Wertlos gewordene"],
  ] },
  // Ohne private Themen geht es hier nur um die Frist der Firma.
  { id: "firma-frist", frage: "Trifft auf die Firma etwas davon zu?", ohne: PRIVAT, teile: [
    ["Land- und Forstwirtschaft", "Land- und Forstwirtschaft"],
    ["sie hat ihren Betrieb in diesem Jahr beendet", "Betrieb im Lauf"],
  ] },
  { id: "einkuenfte", frage: "Gab es noch anderes Geld oder einen Verlust?", teile: [
    ["Abfindung, Entschädigung oder Geld für mehrere Jahre auf einmal", "Abfindung, Entschädigung"],
    ["Lohn ohne Lohnsteuerbescheinigung. Ein pauschal versteuerter Minijob zählt nicht", "Lohn, der in keiner"],
    ["privat etwas mit Gewinn oder Verlust verkauft, z. B. GmbH-Anteile. Krypto und Immobilien zählen nicht", "GmbH-Anteile oder anderes privat"],
    ["Unterhalt oder andere Einnahmen, für die du kein Thema gewählt hast", "Unterhalt bekommen"],
    ["Geld aus Land- und Forstwirtschaft, GbR, KG, Erbengemeinschaft, geschlossenem Fonds oder einer anderen Gemeinschaft", "KG, OHG, Partnerschaft, Erbengemeinschaft", "Land- und Forstwirtschaft"],
    ["Zinsen, Dividenden oder Kursgewinne, von denen keine deutsche Steuer abging oder die ihr selbst angeben wollt", "Zinsen, Dividenden oder Kursgewinne ohne"],
    ["mehr Kirchensteuer, Kranken- oder Pflegeversicherung zurückbekommen als gezahlt. Zuschüsse zählen mit", "Mehr Kirchensteuer, Kranken-"],
    ["das ganze Jahr endet mit Verlust, oder ein Verlust aus einem anderen Jahr soll zählen", "Das Jahr endet insgesamt"],
    ["jemand hat dir Steuer abgezogen, zu der du hier kein Thema gewählt hast, z. B. Bauabzugsteuer", "Jemand hat dir Steuer"],
  ] },
  { id: "familie", frage: "Gab es in der Familie etwas davon?", teile: [
    ["Ehe- oder Lebenspartner in diesem oder im letzten Jahr gestorben", "Dein Ehe- oder Lebenspartner ist"],
    ["verheiratet, aber ihr wollt zwei einzelne Erklärungen", "Ihr seid verheiratet oder verpartnert, habt"],
    ["Enkel, Pflegekinder oder Kinder, die nicht das ganze Jahr in Deutschland lebten", "Enkel, Pflegekinder"],
    ["Freibetrag für ein Kind übertragen oder ungleich geteilt", "Ein Freibetrag für ein Kind"],
    ["ihr macht eine Anlage KAP, und nur einer von euch ist in einer Kirche, oder beide mit verschiedenen Kirchensteuersätzen oder nicht das ganze Jahr", "Nur einer von euch ist in einer Kirche", "Ihr seid beide in einer Kirche"],
  ] },
  { id: "rente", frage: "Ist bei der Rente oder Pension etwas davon so?", mit: ["anlage-r"], teile: [
    ["Geld aus einer privaten oder betrieblichen Vorsorge, z. B. Riester, VBL, Pensionskasse, Direktversicherung oder private Berufsunfähigkeitsrente", "Rente aus einer privaten"],
    ["Nachzahlung, Abfindung, Sterbegeld, Auszahlung auf einmal, oder du musstest Rente zurückzahlen", "Nachzahlung für mehrere"],
    ["Rente bei einer Scheidung geteilt, Witwenrente nach einer neuen Ehe, mehrere Renten nacheinander oder eine Bescheinigung zur Öffnungsklausel", "Rente nach einer Scheidung"],
    ["Pension oder Betriebsrente, deren Freibetrag neu berechnet wurde oder mehrere Werte hat", "Pension oder Betriebsrente mit"],
    ["jemand von euch hatte im selben Jahr auch Lohn aus einem Job. Ein pauschal versteuerter Minijob zählt nicht", "Gesetzlich krankenversichert", "Ab 2026: Ein Teil"],
    ["ihr wollt den Geburtstag nicht angeben", "Jemand von euch war schon"],
  ] },
  { id: "beruf", frage: "Trifft auf jemanden von euch etwas davon zu?", teile: [
    ["Beamter, Richter, Soldat, Vorstand, Geschäftsführer der eigenen Firma oder aus anderem Grund Lohn ohne Rentenversicherung. Minijob und Ruhestand zählen nicht", "Im Dienst als Beamter"],
    ["versichert über die Künstlersozialkasse", "Versichert über die Künstler"],
    ["Rente, Pension, Betriebsrente, Sterbegeld oder Geld aus Riester oder einer Versicherung bekommen oder zurückgezahlt", "Rente aus einer privaten", "Nachzahlung für mehrere", "Pension oder Betriebsrente mit", "Gesetzlich krankenversichert"],
    ["am 1. Januar des Jahres schon 64", "Jemand von euch war schon", "Ab 2026: Ein Teil"],
  ] },
  { id: "bezahlt", frage: "Habt ihr für etwas davon Geld bezahlt?", teile: [
    ["Riester oder Altersvorsorgedepot, und du machst dafür keine Anlage AV", "Jemand von euch zahlt in Riester"],
    ["Lebens- oder Rentenversicherung von vor 2005, oder Kranken- und Pflegeversicherung für spätere Jahre", "Beiträge zu einer Lebens-", "Kranken- oder Pflegeversicherung für"],
    ["die eigene erste Ausbildung oder das erste Studium, ohne Arbeitsvertrag dafür", "Kosten der eigenen ersten"],
    ["Unterhalt oder Versorgungsleistungen, z. B. an Angehörige oder geschiedene Partner", "Unterhalt an Angehörige"],
    ["Spenden ins Ausland oder in das Vermögen einer Stiftung, Spenden über 20 % eurer Einkünfte, oder Spenden von früher sind übrig", "Spenden an Empfänger im Ausland", "Spenden in das Vermögen", "Mehr als 20 % eurer"],
  ] },
  { id: "eigenes-haus", frage: "Wollt ihr Kosten für ein Haus oder eine Wohnung absetzen, in der ihr selbst wohnt oder gewohnt habt? Normale Handwerker zählen nicht.", teile: [
    ["energetische Sanierung", "Energetische Sanierung"],
    ["Denkmal oder Haus im Sanierungsgebiet", "Eigenes Denkmal"],
  ] },
  { id: "nebenbei", frage: "Hatte jemand von euch nebenbei etwas davon?", ohne: BETRIEB, teile: [
    ["selbstständig oder ein Betrieb, auch verkauft, geerbt, verpachtet oder beendet", "Zwei Betriebe", "Betrieb oder Teil davon", "Betrieb im Lauf", "Betrieb für längere", "Bilanz statt", "Gewinne, die im Betrieb"],
    ["Geld als Übungsleiter oder im Ehrenamt", "Betriebsausgabenpauschale, oder"],
  ] },
  { id: "betrieb", frage: "Trifft etwas davon auf deinen Betrieb oder deine Firma zu?", teile: [
    ["zwei Betriebe oder Tätigkeiten, auch freier Beruf und Gewerbe gemischt", "Zwei Betriebe"],
    ["Betrieb oder Teil davon gekauft, verkauft, geerbt, geschenkt, verpachtet, beendet oder lange geschlossen, oder Rechtsform gewechselt", "Betrieb oder Teil davon", "Betrieb im Lauf", "Betrieb für längere"],
    ["Bilanz statt EÜR, ein Wechsel dazwischen, oder das Wirtschaftsjahr ist nicht das Kalenderjahr", "Bilanz statt"],
    ["Pauschale statt echter Betriebsausgaben, oder Geld als Übungsleiter oder im Ehrenamt", "Betriebsausgabenpauschale, oder"],
    ["Gewinne, die im Betrieb bleiben, ermäßigt versteuern (§ 34a EStG)", "Gewinne, die im Betrieb"],
  ] },
  { id: "arbeitsweg", frage: "War dein Arbeitsweg anders als hin und zurück zu einem festen Ort, oder gab es etwas davon?", teile: [
    ["an manchen Tagen nur hin oder nur zurück, oder mehrere feste Arbeitsorte an einem Tag", "An manchen Tagen", "An einem Tag mehrere"],
    ["Fähre, Flugzeug, Sammeltransport, Sammelpunkt oder großes Einsatzgebiet", "Mit Fähre", "Zu einem Sammelpunkt"],
    ["Grad der Behinderung ab 50", "Grad der Behinderung"],
    ["Firmenwagen, dessen Steuer du ändern willst", "Firmenwagen, dessen"],
    ["Unfall auf dem Weg oder Umzug für den Beruf", "Unfall auf dem"],
  ] },
  { id: "arbeitskosten", frage: "Willst du für deinen Beruf etwas davon absetzen?", mit: ["anlage-n"], teile: [
    ["Dienstreisen ins Ausland, über drei Monate am selben Ort, mit Schlafen im Fahrzeug oder mit Essen vom Arbeitgeber, für das du selbst etwas gezahlt hast", "Dienstreise ins Ausland", "Länger als drei Monate", "Für gestellte Mahlzeiten", "Als Berufskraftfahrer"],
    ["Arbeitszimmer (die Tagespauschale für Homeoffice zählt nicht) oder zweite Wohnung am Arbeitsort", "Arbeitszimmer bei", "Zweite Wohnung"],
    ["dieselben Tage im Homeoffice auch bei einer anderen Tätigkeit", "Dieselben Tage im Homeoffice"],
    ["Arbeitsmittel, die vorher privat oder geschenkt waren", "Arbeitsmittel, die"],
    ["mehr für Telefon und Internet als die Pauschale", "Telefon und Internet"],
  ] },
  { id: "fahrzeug", frage: "Hat oder nutzt dein Betrieb ein Fahrzeug, oder fährst du dafür mit deinem eigenen?", teile: [
    ["Auto, Lastwagen, Motorrad, Fahrrad oder Anhänger, auch privat, geleast oder gemietet, auch als Firmenwagen", "Auto in einer GbR", "Auto der UG oder GmbH, mit", "Lastwagen, Werkstattwagen", "Elektroauto oder Hybrid", "Privates Auto in den Betrieb", "Privates Auto: Du", "Privates Auto mit Vorsteuer", "Auto kurz gemietet", "Auto degressiv", "Auto mit Sonderzahlung", "1-%-Regel beim Auto"],
  ] },
  { id: "firmenwagen", frage: "Trifft auf einen Firmenwagen der UG oder GmbH etwas davon zu?", mit: ["firmenwagen"], teile: [
    ["keine Vereinbarung, mehrere Personen, Angehörige, Minijob, Ausland, Zuzahlung, Fahrtenbuch, Fahrer, zweite Wohnung, nur einzelne Tage oder Elektroauto", "Auto der UG oder GmbH ohne", "Ein Firmenwagen für Angehörige", "Mehrere Personen fahren den Firmenwagen", "Die Person zahlt etwas", "Firmenwagen mit Fahrtenbuch", "Firmenwagen nur an", "Elektro oder Hybrid als"],
  ] },
  { id: "wege", frage: "Gab es im Betrieb etwas davon, oder willst du es absetzen?", teile: [
    ["Wege zum Betrieb, zwischen mehreren Betrieben oder für andere Einkünfte", "Fahrten zu mehreren"],
    ["eigenes Arbeitszimmer (Homeoffice ohne eigenes Zimmer zählt nicht) oder zweite Wohnung am Arbeitsort", "Arbeitszimmer im Betrieb", "Zweite Wohnung"],
    ["Verpflegungspauschalen auf Reisen", "Im Betrieb: Verpflegung"],
  ] },
  { id: "privat", frage: "Hast du Betrieb und Privates gemischt?", teile: [
    ["Waren, Leistungen oder Software der Firma privat genutzt, verschenkt oder behalten", "Waren, Material oder Leistungen", "Software privat übernommen", "Software oder andere Leistungen"],
    ["private Sachen in den Betrieb übernommen", "Private Sachen"],
    ["unter Wert an Angehörige oder Gesellschafter verkauft", "Unter Wert"],
  ] },
  { id: "kaeufe", frage: "Gab es im Betrieb etwas davon?", teile: [
    ["Gebäude, Grundstück, Kunst, Anteile oder anderes, das sich nicht abnutzt", "Gebäude oder Grundstück, das", "Kunst, Anteile"],
    ["besondere Abschreibung: Sonderabschreibung, Investitionsabzug, Sammelposten oder degressiv", "Sonderabschreibung, Investitionsabzug"],
    ["Gerät in Raten verkauft oder getauscht, nachträglicher Rabatt, Schaden oder Diebstahl", "Gerät gegen Raten"],
    ["Nutzungsdauer geändert, oder etwas ist ungewöhnlich stark abgenutzt", "Nutzungsdauer geändert"],
    ["mehr als 2.050 € Schuldzinsen, oder Miete oder Lizenz für über fünf Jahre im Voraus", "Mehr als 2.050 €", "Miete oder Lizenz für mehr"],
  ] },
  { id: "umsatz", frage: "Hast du etwas davon gekauft oder verkauft?", teile: [
    ["Waren von außerhalb der EU", "Waren von außerhalb"],
    ["an Privatleute in anderen EU-Ländern, ein neues Fahrzeug in der EU oder Ware über drei Firmen", "An Privatleute in anderen", "Neues Fahrzeug aus"],
    ["Solaranlagen mit 0 %, Gebrauchtes mit Differenzbesteuerung oder eigene Reisen", "Solaranlagen mit"],
    ["etwas Steuerfreies freiwillig mit Umsatzsteuer, ein Grundstück, für das du die Umsatzsteuer schuldest, oder Ware in einem Umsatzsteuerlager", "Freiwillig Umsatzsteuer"],
    ["als Kleinunternehmer Waren aus der EU oder Geräte, für die du die Umsatzsteuer selbst schuldest", "Kleinunternehmer mit Waren"],
  ] },
  { id: "steuerwechsel", frage: "Hat sich bei der Umsatzsteuer etwas geändert, oder stimmt etwas davon?", teile: [
    ["Wechsel zum oder vom Kleinunternehmer oder zwischen Ist und Soll, oder von davor ist noch eine Rechnung, Anzahlung oder Ware übrig", "Wechsel zwischen Kleinunternehmer"],
    ["zu viel oder falsche Umsatzsteuer auf einer eigenen Rechnung", "Auf einer eigenen Rechnung"],
    ["etwas wird anders genutzt als beim Kauf, z. B. jetzt für steuerfreie Umsätze", "Etwas aus den letzten fünf"],
    ["nur ein Teil der Firma zahlt die Steuer erst, wenn der Kunde zahlt (Ist)", "Nur für einen Teil der Firma"],
    ["Organschaft mit anderen Firmen", "Deine Firma bildet"],
  ] },
  { id: "gewerbe", frage: "Trifft etwas davon auf dein Gewerbe zu?", teile: [
    ["Räume oder lange Baustellen in mehreren Gemeinden, oder ein Umzug", "Feste Orte in mehr"],
    ["Anteile an Firmen, jemand ist still beteiligt, oder der Betrieb zahlt eine Rente oder dauernde Last", "Anteile an anderen Firmen gehören zum", "Jemand ist still"],
    ["Hausgewerbe, nur Reisegewerbe, oder vielleicht steuerfrei, z. B. Solaranlage, Pflege oder Unterricht", "Hausgewerbe für", "Der Betrieb kann ganz"],
    ["Kosten aus der Zeit vor der Eröffnung", "Kosten aus der Zeit vor der Eröffnung"],
    ["Zinsen, Mieten oder Lizenzen zurückbekommen, oder sie liegen zusammen über 200.000 €", "Zinsen, Mieten oder Lizenzen aus", "Kurz gemietete"],
    ["Spenden über 20 % des Gewinns, Mitgliedsbeiträge, oder eine GbR mit Spenden oder alten Verlusten", "Spenden über 20 %", "GbR mit Spenden"],
  ] },
  { id: "wohnung", frage: "Ist bei dem Haus oder der Wohnung, die du vermietest, etwas davon so?", teile: [
    ["sie gehört auch anderen, einer GbR, einer anderen Gesellschaft oder einem Betrieb", "Sie gehört auch", "Sie gehört zu"],
    ["geerbt, geschenkt oder unter Wert gekauft", "Geerbt, geschenkt"],
    ["Nießbrauch, Wohnrecht, Erbbaurecht oder eine Rente als Teil des Preises", "Nießbrauch, Wohnrecht"],
    ["vorher selbst bewohnt oder kostenlos überlassen", "Vorher selbst"],
    ["in diesem Jahr verkauft, verschenkt oder nicht mehr vermietet, oder du nutzt mehr oder weniger davon selbst", "In diesem Jahr verkauft"],
    ["Denkmal oder Haus im Sanierungsgebiet", "Denkmal oder Haus im"],
    ["besondere Abschreibung: für neue Mietwohnungen, degressiv von vor 2006, nach Gutachten oder Methode gewechselt", "Sonderabschreibung für neue", "Abschreibung nach Gutachten"],
    ["Möbel, Einbauküche, Geräte oder Garten", "Möbel, Einbauküche"],
  ] },
  { id: "vermietung", frage: "Ist an der Vermietung etwas davon so?", teile: [
    ["Ferienwohnung, nur kurz, einzelne Zimmer bei dir, oder du bist selbst Mieter", "Ferienwohnung oder nur", "Nur einzelne Zimmer"],
    ["Laden, Büro, Praxis, Grundstück, Werbefläche, Solaranlage oder mit Umsatzsteuer", "Mit Umsatzsteuer vermietet", "Grundstück ohne"],
    ["leer ohne ernste Suche nach Mietern, oder du willst bald verkaufen oder einziehen", "Leerstand, ohne", "Nicht auf Dauer"],
    ["an Angehörige, oder die Miete lag ganz oder zeitweise unter zwei Dritteln der üblichen Miete", "An Angehörige, aber", "Die Miete lag"],
    ["Zuschuss, Geld von Versicherung, Verkäufer oder Handwerkern, Schadenersatz oder Miete für Jahre im Voraus", "Zuschüsse, Geld von"],
    ["eigenes Büro oder Übernachtungen für die Verwaltung, oder du bist fast täglich dort", "Büro, Arbeitszimmer oder Reisen"],
  ] },
  { id: "paar-und-kredit", frage: "Ist beim Eigentum oder beim Kredit etwas davon so?", mit: ["anlage-v"], teile: [
    ["ihr seid ein Paar, und die Wohnung gehört euch beiden oder hat zwischen euch gewechselt", "Ihr vermietet als Paar", "Das Finanzamt verlangt für ein", "Einer hat beim Kauf", "Ein Objekt oder ein Anteil"],
    ["nicht jeder, dem die Wohnung gehört, hat den Kredit selbst mit aufgenommen", "Den Kredit für ein Objekt"],
    ["ein Kredit bezahlt mehreres, z. B. zwei Wohnungen oder auch Privates", "Ein Kredit bezahlt mehreres", "Ein Kredit für mehreres"],
  ] },
  { id: "firma-aufbau", frage: "Ist an der GmbH oder UG etwas davon so?", mit: ["gmbh", "holding"], teile: [
    ["in diesem Jahr gegründet", "Gründung in diesem Jahr", "Im Gründungsjahr eine"],
    ["das Geschäftsjahr ist nicht das Kalenderjahr. Ein kurzes Jahr durch die Gründung zählt nicht", "Das Geschäftsjahr ist nicht"],
    ["aufgelöst, umgewandelt, verschmolzen, aufgespalten, Anteile oder Betrieb eingebracht oder getauscht, Organschaft oder Gewinnabführungsvertrag", "Die Firma ist aufgelöst", "Organschaft, Gewinnabführungsvertrag"],
    ["in fünf Jahren hat mehr als die Hälfte der Anteile gewechselt oder kam neu dazu", "In fünf Jahren haben mehr als 50 % der Anteile gewechselt oder"],
    ["Firma, Gesellschafter, Geschäftsleitung, Beteiligung oder gezahlte Steuer im Ausland. Ein Depot der Holding zählt nicht", "Firma, Gesellschafter, Geschäftsleitung"],
    ["Räume in mehreren Gemeinden, oder ein Umzug", "Betriebsstätten in mehreren"],
    ["nicht mehr klein, prüfungspflichtig, im Konzernabschluss, an der Börse, Bank oder Versicherung", "Mittelgroß oder groß"],
    ["ein Gesellschafter ist selbst eine Firma, oder die Firma hält eigene Anteile", "Ein Gesellschafter ist selbst eine Firma", "Die Firma hält eigene"],
  ] },
  { id: "firma-gesellschafter", frage: "Gab es zwischen Firma und Gesellschaftern etwas davon?", mit: ["gmbh", "holding"], teile: [
    ["ein Geschäft, das ein Fremder so nicht gemacht hätte, z. B. zu hohes Gehalt", "Geschäfte mit Gesellschaftern"],
    ["Stammkapital erhöht, aus einer Erhöhung noch offen, oder freiwillig Geld eingelegt", "Stammkapital erhöht"],
    ["Gewinn ausgeschüttet: vorab, aus Rücklagen, in Sachen, gestundet, in Raten, über den Jahreswechsel, oder Stammkapital war noch nicht ganz eingefordert", "Gewinn ausgeschüttet, obwohl", "Gewinn vorab", "Die Ausschüttung wird gestundet"],
    ["Gesellschafter bekommen oder zahlen nicht genau nach ihrem Anteil", "Gesellschafter bekommen oder zahlen"],
    ["Gewinn freiwillig in Rücklagen gelegt", "Die Gesellschafter legen"],
  ] },
  { id: "abschluss", frage: "Ist am Abschluss etwas davon so?", mit: ["gmbh", "holding"], teile: [
    ["Handelsbilanz und Steuerbilanz haben verschiedene Werte", "Handelsbilanz und Steuerbilanz"],
    ["ein Verlust soll in ein früheres Jahr zurück, oder die Firma zahlt mindestens 3 Mio. € Zinsen mehr, als sie bekommt", "Ein Verlust soll in", "Zinsschranke"],
    ["andere Zahlen, Bewertung oder Gliederung als im Programm oder im Vorjahr, oder er zeigt kein richtiges Bild", "Er hat andere Zahlen", "Das Vorjahr wurde mit", "Der Abschluss zeigt"],
    ["schon eingereicht, oder durch eine Wirtschaftsprüfung geprüft oder zu prüfen", "Für das Jahr ist schon", "Eine Wirtschaftsprüfung"],
    ["Derivate, Sicherungsgeschäfte, verrechnete Posten, latente Steuern oder gekaufter Firmenwert", "Derivate, Sicherungsgeschäfte"],
    ["UG mit gesetzlicher Rücklage vom Vorjahr, aber in diesem Jahr kommt nichts dazu", "UG mit gesetzlicher"],
    ["Beschluss ohne Versammlung oder nicht mit allen, oder besondere Regeln im Gesellschaftsvertrag", "Beschluss ohne Versammlung"],
  ] },
  { id: "firma-vermoegen", frage: "Hat die GmbH etwas davon?", mit: ["gmbh"], teile: [
    ["Anteile an Firmen, Wertpapiere, Krypto oder vergebene Darlehen", "Anteile an anderen Firmen, Wertpapiere"],
    ["Grundstück, Gebäude oder Fahrzeug, auch Fahrrad oder geleast, außer einem Auto, das jemand laut Arbeitsvertrag privat fahren darf", "Grundstück, Gebäude oder Fahrzeug"],
    ["Zinsen oder Erträge, von denen Steuer abging", "Zinsen oder Kapitalerträge, von"],
    ["am 31.12. Guthaben, Rechnungen oder Darlehen in fremder Währung", "Guthaben, Rechnungen oder Darlehen in"],
    ["Zuschüsse, Zulagen oder Spenden", "Zuschüsse, Zulagen"],
    ["Zinsen, Mieten, Leasing und Lizenzen zusammen über 200.000 €", "Zinsen, Mieten, Leasing"],
  ] },
  { id: "firma-posten", frage: "Gab es in der GmbH etwas davon?", mit: ["gmbh"], teile: [
    ["angefangene Aufträge, selbst hergestellte Waren oder eigene Software", "Angefangene Aufträge"],
    ["ein Kunde zahlt vielleicht oder sicher nicht", "Ein Kunde zahlt"],
    ["Betriebsrenten, Abfindungen oder Beteiligungen für Mitarbeitende", "Betriebsrenten, Abfindungen"],
    ["Rückstellung für Verluste, Schadenersatz oder für mehr als ein Jahr", "Rückstellung für"],
    ["Zahlung für die Zeit nach dem 31.12., die nicht unter „abgrenzungen“ steht", "Zahlung für die Zeit nach"],
    ["Investitionsabzug, andere Abschreibung als gleichmäßig über die Nutzungsdauer, oder Computer in einem Jahr abgeschrieben", "Besondere Abschreibung"],
  ] },
  { id: "holding-mehr", frage: "Macht die Holding mehr, als Anteile, Darlehen und ein Depot zu halten?", mit: ["holding"], teile: [
    ["Angestellte, Gehalt für die Geschäftsführung, verkaufte Leistungen oder Vermietung", "Sie hat Angestellte"],
    ["Miete, Leasing oder Lizenzen", "Miete, Leasing oder Lizenzen"],
    ["Immobilien, Edelmetalle, Geräte oder Guthaben in fremder Währung", "Immobilien, Edelmetalle"],
    ["Anteil an einer GbR, KG oder anderen Personengesellschaft", "Anteil an einer Personengesellschaft"],
    ["Ware oder Rechnung aus dem Ausland", "Ware aus dem Ausland"],
  ] },
  { id: "holding-werte", frage: "Ist bei Beteiligungen oder Darlehen der Holding etwas davon passiert?", mit: ["holding"], teile: [
    ["Darlehen ausgefallen oder gefährdet, mit Zinseszins oder Rangrücktritt, oder auf Geld verzichtet", "Darlehen ausgefallen"],
    ["Anteile gekauft, aber der Preis wird später fällig", "Anteile gekauft und"],
    ["eine abgeschriebene Beteiligung ist wieder mehr wert", "Eine abgeschriebene"],
  ] },
  { id: "holding-depot", frage: "Hat die Holding ein Depot?", mit: ["holding"], teile: [
    ["Aktien, Fonds, Anleihen oder Krypto, auch wenn im Jahr alles verkauft wurde", "Sie ist Bank oder", "Ihr gehören 10 %", "Kredit auf das Depot", "Optionen, Futures", "Aktiensplit, Bezugsrechte", "REITs, Spezialfonds", "Beteiligung an einer niedrig", "Anleihen ohne laufende", "Krypto: Staking", "Kauf oder Verkauf mit dem", "Wertpapiere eingelegt", "Kauf oder Verkauf zum Jahresende"],
  ] },
];
