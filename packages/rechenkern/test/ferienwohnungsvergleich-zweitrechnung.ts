/**
 * Zweite Rechnung für die Kippgrenze, ohne eine Zeile aus dem Rechenkern: eigene Sätze, Kommazahlen in Euro, keine Rundung auf Cent.
 * Sie führt kein Konto, sondern zieht vom Ertrag aller Jahre Zinsen und Steuern ab. Das geht, solange die Firma nie Geld nachgelegt bekommt.
 * Nur für: Kauf, eine Person, normale Umsatzsteuer, keine eigene Nutzung, kein Gewerbe, Auszahlung am Ende, Verkauf am Tag des Kaufs im Jahr.
 */
export interface Fall {
  jahre: number; gaeste: number; kaufpreis: number; nebenkosten: number; gebaeude: number; moebel: number; moebelJahre: number;
  kredit: number; rate: number; zinsPrivat: number; zinsFirma: number; kostenGaeste: number; kostenWohnung: number; grundsteuer: number;
  wachstum: number; wert: number; satz: number; hebesatz: number; firmaLaufend: number; firmaGruendung: number; kuerzung: boolean;
  /** so viele volle Jahre liegen zwischen den Verträgen, wenn nach einem Jahr verkauft wird */
  vollNachEinemJahr: number;
}

export function plusPrivatUndFirma(f: Fall): { privat: number; firma: number } {
  const anschaffung = f.kaufpreis * 1.05 + f.nebenkosten;
  const verkauf = f.kaufpreis * f.wert ** f.jahre;
  const abnutzung = f.moebel / f.moebelJahre;
  let [schuldPrivat, schuldFirma] = [f.kredit, f.kredit];
  let [privat, gewinnFirma, verlustKoerperschaft, verlustGewerbe] = [0, -f.firmaGruendung, 0, 0];
  for (let n = 0; n < f.jahre; n++) {
    const w = f.wachstum ** n;
    const roh = (f.gaeste / 1.07 - f.kostenGaeste - f.kostenWohnung) * w - (n < f.moebelJahre ? abnutzung : 0);
    const zinsP = schuldPrivat * f.zinsPrivat;
    schuldPrivat = Math.max(schuldPrivat - (f.kredit * (f.zinsPrivat + f.rate) - zinsP), 0);
    const zinsF = schuldFirma * f.zinsFirma;
    schuldFirma = Math.max(schuldFirma - (f.kredit * (f.zinsFirma + f.rate) - zinsF), 0);
    // privat: 2 % vom Gebäude, Steuer sofort, auch als Ersparnis
    privat += roh - zinsP - (roh - zinsP - anschaffung * f.gebaeude * 0.02) * f.satz;
    // Firma: 3 %, im letzten Jahr kommt der Verkauf dazu
    const abschreibung = anschaffung * f.gebaeude * 0.03;
    const vorSteuer = roh - zinsF - f.firmaLaufend * w;
    const einkommen = vorSteuer - abschreibung + (n === f.jahre - 1 ? verkauf - anschaffung + abschreibung * f.jahre : 0);
    const koerper = Math.max(einkommen - verlustKoerperschaft, 0);
    verlustKoerperschaft = Math.max(verlustKoerperschaft - einkommen, 0);
    const ertrag = einkommen - f.grundsteuer * w;
    let gewerbe = 0;
    if (!f.kuerzung || ertrag <= 0) {
      gewerbe = Math.max(ertrag - verlustGewerbe, 0);
      verlustGewerbe = Math.max(verlustGewerbe - ertrag, 0);
    }
    const jahr = 2027 + n;
    const kst = jahr < 2028 ? 0.15 : Math.max(0.15 - 0.01 * (jahr - 2027), 0.1);
    gewinnFirma += vorSteuer - koerper * kst * 1.055 - gewerbe * 0.035 * f.hebesatz;
  }
  const gewinnPrivat = verkauf - anschaffung + anschaffung * f.gebaeude * 0.02 * f.jahre;
  const inFrist = f.jahre - 1 + f.vollNachEinemJahr < 10;
  privat += verkauf - anschaffung - (inFrist && gewinnPrivat >= 1000 ? gewinnPrivat * f.satz : 0);
  gewinnFirma += verkauf - anschaffung;
  const aufAuszahlung = Math.min(0.25 * 1.055, 0.6 * f.satz);
  // Ein Verlust der Anteile zählt zu 60 % mit dem eigenen Satz (§ 17 Abs. 4, § 3c Abs. 2 EStG).
  return { privat, firma: gewinnFirma * (1 - (gewinnFirma > 0 ? aufAuszahlung : 0.6 * f.satz)) };
}

/** Alle Wechsel des Vorzeichens, Schritt für Schritt gesucht */
export function wechselBei(von: number, bis: number, schritt: number, abstand: (x: number) => number): number[] {
  const wechsel: number[] = [];
  for (let x = von + schritt; x <= bis; x += schritt) if (abstand(x - schritt) > 0 !== abstand(x) > 0) wechsel.push(x);
  return wechsel;
}
