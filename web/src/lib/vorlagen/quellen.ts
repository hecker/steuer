const gesetz = (pfad: string) => `https://www.gesetze-im-internet.de/${pfad}.html`
const bmf = 'https://www.bundesfinanzministerium.de/Content/DE'
const esth = 'https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-4'

/** Jede Quelle wurde am Tag STAND geöffnet und gelesen. */
export const quellen = {
  ustg3a: { text: '§ 3a UStG (Ort der Leistung)', url: gesetz('ustg_1980/__3a') },
  ustg14: { text: '§ 14 UStG (Ausstellung von Rechnungen)', url: gesetz('ustg_1980/__14') },
  ustg14a: { text: '§ 14a UStG (zusätzliche Pflichten in besonderen Fällen)', url: gesetz('ustg_1980/__14a') },
  ustg14b: { text: '§ 14b UStG (Aufbewahrung von Rechnungen)', url: gesetz('ustg_1980/__14b') },
  ustg14c: { text: '§ 14c UStG (unrichtiger oder unberechtigter Steuerausweis)', url: gesetz('ustg_1980/__14c') },
  ustg15: { text: '§ 15 UStG (Vorsteuerabzug)', url: gesetz('ustg_1980/__15') },
  ustg18a: { text: '§ 18a UStG (Zusammenfassende Meldung)', url: gesetz('ustg_1980/__18a') },
  ustg19: { text: '§ 19 UStG (Kleinunternehmer)', url: gesetz('ustg_1980/__19') },
  ustg27: { text: '§ 27 UStG (Übergangsregeln, Absatz 38 zur E-Rechnung)', url: gesetz('ustg_1980/__27') },
  ustdv31: { text: '§ 31 UStDV (Angaben in der Rechnung, Berichtigung)', url: gesetz('ustdv_1980/__31') },
  ustdv33: { text: '§ 33 UStDV (Rechnungen bis 250 €)', url: gesetz('ustdv_1980/__33') },
  ustdv34a: { text: '§ 34a UStDV (Rechnungen von Kleinunternehmern)', url: gesetz('ustdv_1980/__34a') },
  ustae: {
    text: 'Umsatzsteuer-Anwendungserlass, Stand 13. November 2026 (PDF)',
    url: `${bmf}/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/Umsatzsteuer-Anwendungserlass/Umsatzsteuer-Anwendungserlass-aktuell.pdf?__blob=publicationFile`,
  },
  bmfERechnung: {
    text: 'BMF-Schreiben zur E-Rechnung vom 15. Oktober 2026 (PDF)',
    url: `${bmf}/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/Umsatzsteuer-Anwendungserlass/2026-10-15-obligatorische-elektronische-rechnung.pdf?__blob=publicationFile`,
  },
  faqERechnung: { text: 'Bundesfinanzministerium: Fragen und Antworten zur E-Rechnung, Stand 30. November 2026', url: `${bmf}/FAQ/e-rechnung.html` },
  gmbhg5a: { text: '§ 5a GmbHG (Unternehmergesellschaft)', url: gesetz('gmbhg/__5a') },
  gmbhg29: { text: '§ 29 GmbHG (Ergebnisverwendung)', url: gesetz('gmbhg/__29') },
  gmbhg30: { text: '§ 30 GmbHG (Kapitalerhaltung)', url: gesetz('gmbhg/__30') },
  gmbhg35a: { text: '§ 35a GmbHG (Angaben auf Geschäftsbriefen)', url: gesetz('gmbhg/__35a') },
  gmbhg42a: { text: '§ 42a GmbHG (Frist für die Feststellung)', url: gesetz('gmbhg/__42a') },
  gmbhg46: { text: '§ 46 GmbHG (Aufgaben der Gesellschafter)', url: gesetz('gmbhg/__46') },
  gmbhg47: { text: '§ 47 GmbHG (Abstimmung)', url: gesetz('gmbhg/__47') },
  gmbhg48: { text: '§ 48 GmbHG (Gesellschafterversammlung, Niederschrift)', url: gesetz('gmbhg/__48') },
  gmbhg51: { text: '§ 51 GmbHG (Einberufung)', url: gesetz('gmbhg/__51') },
  hgb37a: { text: '§ 37a HGB (Geschäftsbriefe eingetragener Kaufleute)', url: gesetz('hgb/__37a') },
  hgb245: { text: '§ 245 HGB (Unterschrift unter dem Jahresabschluss)', url: gesetz('hgb/__245') },
  hgb268: { text: '§ 268 HGB (Absatz 8 zur Ausschüttungssperre)', url: gesetz('hgb/__268') },
  hgb325: { text: '§ 325 HGB (Offenlegung)', url: gesetz('hgb/__325') },
  estg4: { text: '§ 4 EStG (Betriebsausgaben, Absätze 5 und 7 zur Bewirtung)', url: gesetz('estg/__4') },
  estg43a: { text: '§ 43a EStG (Höhe der Kapitalertragsteuer)', url: gesetz('estg/__43a') },
  estg44: { text: '§ 44 EStG (Einbehalt der Kapitalertragsteuer)', url: gesetz('estg/__44') },
  bmfBewirtung: {
    text: 'BMF-Schreiben zu Bewirtungskosten vom 19. November 2025 (PDF)',
    url: `${bmf}/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-11-19-bewirtungskosten-als-betriebsausgaben.pdf?__blob=publicationFile&v=3`,
  },
  r410: { text: 'Einkommensteuer-Richtlinien, R 4.10 Abs. 8 und 9 (Nachweis der Bewirtung)', url: `${esth}/r-4-10-8-9.html` },
  h410: { text: 'Einkommensteuer-Hinweise, H 4.10 (5–9) (Anlass und Teilnehmer)', url: `${esth}/h-4-10-5-9.html` },
  r4105: { text: 'Einkommensteuer-Richtlinien, R 4.10 Abs. 5 (Aufmerksamkeiten wie Kaffee und Gebäck)', url: `${esth}/r-4-10-5.html` },
  r4106: { text: 'Einkommensteuer-Richtlinien, R 4.10 Abs. 6 und 7 (geschäftlicher Anlass, eigene Arbeitnehmer)', url: `${esth}/r-4-10-6-7.html` },
  r42: { text: 'Einkommensteuer-Richtlinien, R 4.2 Abs. 1 (Betriebsvermögen oder privat)', url: `${esth}/r-4-2-1.html` },
  r47: { text: 'Einkommensteuer-Richtlinien, R 4.7 (gemischte Kosten)', url: `${esth}/r-4-7.html` },
  lstr91: {
    text: 'Lohnsteuer-Richtlinien, R 9.1 Abs. 5 (Telefonkosten, nur für Arbeitnehmer)',
    url: 'https://lsth.bundesfinanzministerium.de/lsth/2026/A-Einkommensteuergesetz/II-Einkommen-2-24b/4-Ueberschuss-d-Einnahmen-ueber-die-Werbungsk-8-9a/Paragraf-9/r-9-1.html',
  },
  solzg4: { text: '§ 4 SolzG (Höhe des Solidaritätszuschlags)', url: gesetz('solzg_1995/__4') },
  ao145: { text: '§ 145 AO (Zweck der Aufzeichnungen)', url: gesetz('ao_1977/__145') },
  ao146: { text: '§ 146 AO (Ordnungsvorschriften für Aufzeichnungen)', url: gesetz('ao_1977/__146') },
  ao160: { text: '§ 160 AO (Empfänger benennen)', url: gesetz('ao_1977/__160') },
  gobd: {
    text: 'GoBD, Randziffern 61 bis 64 und 77 (Belege)',
    url: 'https://ao.bundesfinanzministerium.de/ao/2026/Anhaenge/BMF-Schreiben-und-gleichlautende-Laendererlasse/Anhang-33/inhalt.html',
  },
} as const

export type QuelleId = keyof typeof quellen
