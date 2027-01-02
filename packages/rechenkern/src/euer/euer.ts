import { entnahmesteuer, imBetrieb, verkaufspreis } from "../buchungen/abgang.ts";
import { abziehbareVorsteuer, abzugProzent, summeWertabgaben, wertabgaben } from "../buchungen/gemischt.ts";
import { fehlenderKaufstatus } from "../buchungen/kaufstatus.ts";
import { hatVermietung, nurBetrieb, vermietungshinweis } from "../buchungen/bereich.ts";
import { kosten } from "../buchungen/zusammenhang.ts";
import type { AbgangArt, Anlage, AnlageGruppe, Ausgabe, Buchhaltung, Einnahme } from "../buchungen/format.ts";
import { type Tag, jahrVon, monatsende, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsEingabe, alsText, prozent, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { inKurzerZeit, jahrDerUmsatzsteuer, jahrDerZahlung } from "./abfluss.ts";
import type { Anteil } from "../umsatzsteuer/voranmeldung.ts";
import { type Raumausgabe, istRaumausgabe } from "../arbeitszimmer/anteil.ts";
import { type Arbeitszimmereintrag, berechneArbeitszimmer } from "../arbeitszimmer/arbeitszimmer.ts";
import { ARBEITSZIMMER_NICHT_UNTERSTUETZT } from "../arbeitszimmer/format.ts";
import { zimmerhinweise } from "../arbeitszimmer/pruefung.ts";
import { type FahrzeugEintrag, berechneFahrzeuge, deckelungGegenUmsatzsteuer } from "../fahrzeug/fahrzeug.ts";
import { FAHRZEUG_NICHT_UNTERSTUETZT } from "../fahrzeug/format.ts";
import { euerHinweise } from "../fahrzeug/privatauto.ts";
import { zuVieleKilometer } from "../fahrzeug/pruefung.ts";
import { type AfaJahr, afaregel, anlageAfa, erinnerungswertHinweis } from "./afa.ts";

export interface EuerPosition {
  schluessel: string;
  formular: string;
  kennzahl: string;
  zeile: number;
  text: string;
  betragCent: Cent;
  eingabe: string;
  buchungen: string[];
  /** Beitrag je Buchung. Die Summe steht vor einer Begrenzung, z. B. der Tagespauschale. */
  anteile: Anteil[];
  summeAnteileCent: Cent;
}

export interface Anlagegut extends AfaJahr {
  id: string;
  text: string;
  gruppe: AnlageGruppe;
  anschaffung: Tag;
  anschaffungskostenCent: Cent;
}

export interface GwgEintrag {
  id: string;
  text: string;
  anschaffung: Tag;
  anschaffungskostenCent: Cent;
}

/** Verkauf, Entnahme, Verschrottung oder Verlust, soweit das Jahr betroffen ist */
export interface AbgangEintrag {
  id: string;
  text: string;
  art: AbgangArt;
  datum: Tag;
  /** Abschreibung des Jahres bis zum Abgang */
  afaCent: Cent;
  restbuchwertCent: Cent;
  /** Erlös ohne Umsatzsteuer, Teilwert oder Nutzungsentnahme, soweit in diesem Jahr Einnahme */
  einnahmeCent: Cent;
  umsatzsteuerCent: Cent;
}

/** Gerät mit betrieblicher und privater Nutzung */
export interface GemischtEintrag {
  id: string;
  text: string;
  betrieblichProzent: number;
  einkommensteuer: "betrieb" | "privat";
  /** Abschreibung oder Sofortabzug des Jahres, vor der Teilung */
  aufwandCent: Cent;
  privatCent: Cent;
  /** Umsatzsteuer auf die Privatnutzung */
  umsatzsteuerPrivatCent: Cent;
}

export interface Euer {
  art: "euer";
  jahr: number;
  firma: string;
  einnahmen: EuerPosition[];
  ausgaben: EuerPosition[];
  /** Angaben, die den Gewinn nicht ändern: nicht abziehbare Teile, Entnahmen, Einlagen, „davon“-Zeilen */
  nachrichtlich: EuerPosition[];
  summeEinnahmen: EuerPosition;
  summeAusgaben: EuerPosition;
  gewinnCent: Cent;
  /** Zeilen, die „Mein ELSTER“ mit dem Gewinn füllt */
  ergebnis: EuerPosition[];
  anlageverzeichnis: Anlagegut[];
  abgaenge: AbgangEintrag[];
  aveuer: EuerPosition[];
  gwgVerzeichnis: GwgEintrag[];
  gemischteGeraete: GemischtEintrag[];
  fahrzeuge: FahrzeugEintrag[];
  arbeitszimmer: Arbeitszimmereintrag | null;
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

export const NICHT_UNTERSTUETZT: readonly string[] = [
  ...FAHRZEUG_NICHT_UNTERSTUETZT,
  "Entnahme von Waren oder Leistungen für private Zwecke (Geräte und andere Anlagegüter gehen)",
  "Gemischt genutzte Leistungen mit § 13b-Steuer, z. B. Software aus dem Ausland, die auch privat genutzt wird",
  ...ARBEITSZIMMER_NICHT_UNTERSTUETZT,
  "Verpflegungspauschalen",
  "Verkauf von Anlagegütern gegen Raten oder im Tausch, nachträglicher Preisnachlass, Rücklage nach Schaden oder Diebstahl (R 6.6 EStR), Verkauf unter Wert an Angehörige",
  "Entnahme von Software, aus deren Kauf Vorsteuer abziehbar war",
  "Berichtigung der Vorsteuer beim Verkauf oder nach einem Wechsel zwischen Kleinunternehmer und normaler Besteuerung (§ 15a UStG)",
  "Privates Gut in den Betrieb einlegen, Nutzungsdauer nachträglich ändern, außergewöhnliche Abnutzung",
  "Sammelposten, degressive AfA, Sonderabschreibung und Investitionsabzugsbetrag (§ 7g EStG)",
  "Gebäude, Grundstücke und andere nicht abnutzbare Güter",
  "Betriebsausgabenpauschalen, steuerfreie Nebentätigkeiten (Übungsleiter, Ehrenamt)",
  "Übrige Schuldzinsen über 2.050 € (Anlage SZ)",
  "Mieten und Lizenzen, die für mehr als fünf Jahre im Voraus gezahlt werden",
  "Kosten und Geräte, die nur einzelnen Beteiligten einer GbR gehören. Eigene Kosten rechnet der Befehl „feststellung“",
  "KG, OHG und andere Personengesellschaften außer der GbR, abweichendes Wirtschaftsjahr, Wechsel der Gewinnermittlung, Verkauf des ganzen Betriebs. Für das Aufgeben gibt es den Befehl „aufgabe“, aber nicht für eine GbR",
];

/** Was in einer GbR nur einzelne betrifft, darf den gemeinsamen Gewinn nicht ändern. */
function pruefeGbr(buchungen: Buchhaltung["buchungen"]): void {
  const dort = "Das betrifft nur eine Person und gehört nicht in die Buchungsdatei der GbR.";
  const fehler = buchungen.flatMap((b) => {
    if (b.art === "homeoffice" || b.art === "kilometer") return [`Buchung „${b.id}“: ${dort} Trag es in der Feststellungsdatei bei der Person ein, unter „${b.art === "homeoffice" ? "homeofficeTage" : "kilometer"}“.`];
    if ((b.art === "ausgabe" || b.art === "anlage") && b.gemischteNutzung) return [`Buchung „${b.id}“: ${dort} Private Nutzung durch Beteiligte einer GbR wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`];
    if (b.art === "anlage" && (b.abgang?.art === "entnahme" || (b.abgang?.art === "verlust" && b.abgang.beiPrivaterNutzung))) return [`Buchung „${b.id}“: Dass Beteiligte ein Gerät der GbR privat übernehmen oder nutzen, wird nicht unterstützt. Der Gewinn daraus kann einer Person allein gehören. Bitte an eine Steuerberatung wenden.`];
    return [];
  });
  if (fehler.length > 0) throw new SteuernFehler(fehler);
}

/** Kategorien, bei denen Zahlungen um den Jahreswechsel oft unter die 10-Tage-Regel fallen. */
const OFT_WIEDERKEHREND = new Set(["miete", "arbeitszimmer", "telekommunikation", "beitraege", "mieteBeweglich", "kfzLeasing", "kfzSteuernVersicherung", "schuldzinsenAnlage", "schuldzinsenUebrige", "personal"]);

/** Zeilen, die zur Summe der Einnahmen zählen */
export const EUER_EINNAHMEN: ReadonlySet<string> = new Set(["einnahmenKleinunternehmer", "einnahmenSteuerpflichtig", "einnahmenSteuerfrei", "anlagenabgang", "vereinnahmteUmsatzsteuer", "erstatteteUmsatzsteuer", "privatKfz", "nutzungsentnahme"]);
/** Zeilen, die den Gewinn nicht ändern */
export const EUER_NACHRICHTLICH: ReadonlySet<string> = new Set(["davonNichtSteuerbar", "bewirtungNichtAbziehbar", "arbeitszimmerNichtAbziehbar", "nichtAbziehbar", "entnahmen", "einlagen"]);

export function berechneEuer(alles: Buchhaltung): Euer {
  const buchhaltung = nurBetrieb(alles);
  const { jahr, firma, buchungen } = buchhaltung;
  if (firma.rechtsform === "ug" || firma.rechtsform === "gmbh") {
    throw new SteuernFehler("UG und GmbH müssen Bücher führen und eine Bilanz aufstellen. Eine EÜR ist für sie nicht möglich. Dafür gibt es den Befehl „gmbh“, für kleine Holdings den Befehl „holding“.");
  }
  if (firma.rechtsform === "vermieter") throw new SteuernFehler("In der Buchungsdatei steht „vermieter“. Eine private Vermietung hat keine EÜR und keinen Betrieb. Den Überschuss rechnet der Befehl „anlage-v“ aus einer Vermietungsdatei, diese Datei ist nur für die Umsatzsteuer.");
  const gbr = firma.rechtsform === "gbr";
  if (gbr) pruefeGbr(buchungen);
  const wissen = ladeWissen("euer", jahr);
  const fehlt = fehlenderKaufstatus({ jahr, firma, buchungen });
  if (fehlt.length > 0) throw new SteuernFehler(fehlt);
  const zuViel = zuVieleKilometer(buchhaltung);
  if (zuViel) throw new SteuernFehler(zuViel);
  const tage = wissen.wert("kurzeZeitTage");
  const kleinunternehmer = firma.umsatzsteuer === "kleinunternehmer";
  const hinweise: string[] = [];
  const offen: string[] = [];

  const konten = new Map<string, { betrag: Cent; ids: Map<string, Cent> }>();
  const buche = (schluessel: string, betrag: Cent, id: string): void => {
    if (betrag === 0) return;
    const konto = konten.get(schluessel) ?? { betrag: 0, ids: new Map<string, Cent>() };
    konto.betrag += betrag;
    konto.ids.set(id, (konto.ids.get(id) ?? 0) + betrag);
    konten.set(schluessel, konto);
  };
  const stand = (schluessel: string): Cent => konten.get(schluessel)?.betrag ?? 0;

  const inDiesemJahr = (b: Einnahme | Ausgabe | Anlage): boolean => {
    if (b.zahlungsdatum === null) {
      if (b.art === "anlage") hinweise.push(`„${b.id}“ ist noch nicht bezahlt. Die Abschreibung zählt schon, die Vorsteuer erst bei Zahlung.`);
      else offen.push(b.id);
      return false;
    }
    const z = jahrDerZahlung(b.id, b.zahlungsdatum, b.wiederkehrend, tage);
    if (z.hinweis) hinweise.push(z.hinweis);
    const wechsel = b.zahlungsdatum.slice(5, 7) === "12" ? jahrVon(b.zahlungsdatum) : jahrVon(b.zahlungsdatum) - 1;
    if (b.art === "ausgabe" && !b.wiederkehrend && OFT_WIEDERKEHREND.has(b.kategorie) && inKurzerZeit(b.zahlungsdatum, wechsel, tage)) {
      hinweise.push(`„${b.id}“ wurde um den Jahreswechsel gezahlt. Ist es eine regelmäßig wiederkehrende Zahlung für das andere Jahr, bitte „wiederkehrend“ ergänzen.`);
    }
    return z.jahr === jahr;
  };

  const anlageverzeichnis: Anlagegut[] = [];
  const gwgVerzeichnis: GwgEintrag[] = [];
  const gemischteGeraete: GemischtEintrag[] = [];
  const abgaenge: AbgangEintrag[] = [];
  let privateKosten = 0;
  /** bezahlte Kosten privater Autos. Die Kilometersätze ersetzen sie (§ 9 Abs. 1 Satz 3 Nr. 4a Satz 2 EStG). */
  const privatauto: Ausgabe[] = [];
  const raumkosten: { buchung: Raumausgabe; kostenCent: Cent }[] = [];

  /** Teilt den Aufwand eines gemischt genutzten Geräts (R 4.7 Abs. 1 EStR) und erfasst die Steuer auf die Privatnutzung. */
  const teile = (b: Anlage, aufwandCent: Cent): void => {
    const g = b.gemischteNutzung;
    if (!g) return;
    const betrieblich = prozent(aufwandCent, g.betrieblichProzent);
    const mindestanteil = wissen.wert("gemischteKostenMindestanteil");
    const umsatzsteuerPrivatCent = prozent(summeWertabgaben(wertabgaben(firma, b, jahr)), ladeWissen("umsatzsteuer", jahr).wert("steuersatzRegel"));
    buche("vereinnahmteUmsatzsteuer", umsatzsteuerPrivatCent, b.id);
    if (g.einkommensteuer === "betrieb") {
      buche("nutzungsentnahme", aufwandCent - betrieblich, b.id);
      buche("entnahmen", aufwandCent - betrieblich + umsatzsteuerPrivatCent, b.id);
    } else {
      // Die Umsatzsteuer auf die Privatnutzung ist auch dann eine Entnahme, wenn es keine Abschreibung mehr gibt.
      buche("entnahmen", umsatzsteuerPrivatCent, b.id);
      if (aufwandCent !== 0 && g.betrieblichProzent < mindestanteil) {
        hinweise.push(`„${b.id}“ wird zu weniger als ${mindestanteil} % betrieblich genutzt. Das Programm zieht nichts ab. Das ist amtlich nicht eindeutig: R 4.7 Abs. 1 EStR nennt für private Geräte keine Mindestgrenze, das BMF-Schreiben vom 06.07.2010 (Rn. 11) schon. Frag im Zweifel das Finanzamt.`);
      } else if (betrieblich !== 0) {
        buche("uebrige", betrieblich, b.id);
        buche("einlagen", betrieblich, b.id);
        hinweise.push(`„${b.id}“: Der betriebliche Teil der Abschreibung steht bei den übrigen Betriebsausgaben, weil die Anleitung keine eigene Zeile nennt.`);
      }
    }
    gemischteGeraete.push({ id: b.id, text: b.text, betrieblichProzent: g.betrieblichProzent, einkommensteuer: g.einkommensteuer, aufwandCent, privatCent: aufwandCent - betrieblich, umsatzsteuerPrivatCent });
  };

  /**
   * Einnahmen und Umsatzsteuer aus dem Abgang. Der Erlös zählt bei Zahlung (H 4.5 (2) EStH), alles andere am Tag des Abgangs.
   * Bei Geräten, die in der Einkommensteuer privat sind, zählt nur die Umsatzsteuer.
   */
  const ausAbgang = (b: Anlage, afaCent: Cent, restbuchwertCent: Cent): void => {
    const a = b.abgang;
    if (!a) return;
    const imJahr = jahrVon(a.datum) === jahr;
    let einnahmeCent = 0;
    let umsatzsteuerCent = 0;
    if (a.art === "verkauf" && a.zahlungsdatum !== null && jahrVon(a.zahlungsdatum) === jahr) {
      umsatzsteuerCent = a.steuer;
      if (imBetrieb(b)) einnahmeCent = a.netto + a.nichtSteuerbar;
      else {
        const rest = verkaufspreis(a) - a.steuer;
        hinweise.push(`„${b.id}“ gehört in der Einkommensteuer dir privat. Der Verkaufspreis ist keine Betriebseinnahme. ${a.steuer === 0 ? "" : `Die Umsatzsteuer von ${alsText(a.steuer)} zählt trotzdem als Einnahme und beim Zahlen an das Finanzamt als Ausgabe. `}Ging das Geld auf das Geschäftskonto, gehören ${alsText(rest)} als „privateinlage“ in die Datei.${a.steuer === 0 ? "" : ` Ging es auf dein Privatkonto, gehören ${alsText(a.steuer)} als „privatentnahme“ in die Datei.`}`);
      }
    }
    if (a.art === "entnahme" && imJahr) {
      umsatzsteuerCent = entnahmesteuer(firma, b)?.steuer ?? 0;
      einnahmeCent = imBetrieb(b) ? (a.teilwert ?? 0) : 0;
      buche("entnahmen", einnahmeCent + umsatzsteuerCent, b.id);
    }
    if (a.art === "verlust" && a.beiPrivaterNutzung && imJahr && restbuchwertCent !== 0) {
      buche("nutzungsentnahme", restbuchwertCent, b.id);
      buche("entnahmen", restbuchwertCent, b.id);
      hinweise.push(`„${b.id}“: Der Restbuchwert von ${alsText(restbuchwertCent)} steht als Ausgabe und zugleich als Entnahme bei den Einnahmen, weil das Gut bei privater Nutzung verloren ging. Der Gewinn sinkt dadurch nicht (R 4.7 Abs. 1 EStR).`);
      einnahmeCent = restbuchwertCent;
    }
    if (a.art === "verkauf" || a.art === "entnahme") buche("anlagenabgang", einnahmeCent, b.id);
    buche("vereinnahmteUmsatzsteuer", umsatzsteuerCent, b.id);
    if (kleinunternehmer && a.art === "verkauf" && einnahmeCent !== 0) {
      hinweise.push(`„${b.id}“: Der Verkaufspreis steht nur in Zeile ${wissen.zeile("anlagenabgang").zeile}. Zeile ${wissen.zeile("davonNichtSteuerbar").zeile} nennt solche Verkäufe auch, ist aber ein Teil von Zeile ${wissen.zeile("einnahmenKleinunternehmer").zeile}, und dort gehören sie nicht hin. Das ist amtlich nicht eindeutig. Der Gewinn bleibt gleich.`);
    }
    if (imJahr || einnahmeCent !== 0 || umsatzsteuerCent !== 0) {
      abgaenge.push({ id: b.id, text: b.text, art: a.art, datum: a.datum, afaCent, restbuchwertCent, einnahmeCent, umsatzsteuerCent });
    }
  };

  /** Hinweise auf offene Rechtsfragen, nur wenn sie das Ergebnis berühren. `ohneMonat` ist die Abschreibung ohne den Monat des Abgangs. */
  const offeneFragen = (b: Anlage, datum: Tag, afa: AfaJahr, ohneMonat: Cent): void => {
    const monat = afa.afaCent - ohneMonat;
    if (monat !== 0 && datum !== monatsende(datum)) {
      const wirkung = !b.gemischteNutzung && !(b.abgang?.art === "verlust" && b.abgang.beiPrivaterNutzung) ? "Der Gewinn bleibt gleich." : "Das kann den Gewinn ändern.";
      hinweise.push(`„${b.id}“: Der angefangene Monat des Abgangs (${tagAlsText(datum)}) zählt bei der Abschreibung voll. Amtlich ist das nicht ausdrücklich geregelt (R 7.4 Abs. 8 EStR). Ohne ihn wären es ${alsText(monat)} weniger Abschreibung${imBetrieb(b) ? " und ebenso viel mehr Restbuchwert" : ""}. ${wirkung}`);
    }
    if (b.gemischteNutzung && afa.abgangCent !== 0 && imBetrieb(b) && (b.abgang?.art === "verschrottung" || (b.abgang?.art === "verlust" && !b.abgang.beiPrivaterNutzung))) {
      const strittig = afa.abgangCent - prozent(afa.abgangCent, b.gemischteNutzung.betrieblichProzent);
      hinweise.push(`„${b.id}“: Der Restbuchwert von ${alsText(afa.abgangCent)} ist ganz abgezogen, obwohl du das Gerät auch privat genutzt hast. Für Verkauf und Entnahme ist das so entschieden (H 4.3 und H 4.7 EStH), für die Verschrottung wurde keine ausdrückliche Aussage gefunden. Strittig ist der private Anteil: ${alsText(strittig)} (${100 - b.gemischteNutzung.betrieblichProzent} %). Frag im Zweifel das Finanzamt.`);
    }
  };

  const erinnerungswerte: string[] = [];
  for (const b of buchungen) {
    switch (b.art) {
      case "einnahme": {
        if (!inDiesemJahr(b)) break;
        if (kleinunternehmer) {
          buche("einnahmenKleinunternehmer", b.netto, b.id);
          if (b.steuerfall === "kein-umsatz") buche("davonNichtSteuerbar", b.netto, b.id);
        } else if (b.steuerfall === "regel-19" || b.steuerfall === "regel-7") {
          buche("einnahmenSteuerpflichtig", b.netto, b.id);
          buche("vereinnahmteUmsatzsteuer", b.steuer, b.id);
        } else buche("einnahmenSteuerfrei", b.netto, b.id);
        break;
      }
      case "ausgabe": {
        if (b.privatauto) {
          if (b.zahlungsdatum !== null && jahrVon(b.zahlungsdatum) === jahr) privatauto.push(b);
          break;
        }
        if (!inDiesemJahr(b)) break;
        const betrag = kosten(firma, b, jahr);
        const vorsteuer = abziehbareVorsteuer(firma, b);
        buche("vorsteuer", vorsteuer, b.id);
        if (abzugProzent(b, jahr) < 100) privateKosten += b.netto + b.steuer - betrag - vorsteuer;
        if (istRaumausgabe(b)) raumkosten.push({ buchung: b, kostenCent: betrag });
        else if (b.kategorie === "bewirtung") {
          const abziehbar = prozent(betrag, wissen.wert("bewirtungAbziehbar"));
          buche("bewirtung", abziehbar, b.id);
          buche("bewirtungNichtAbziehbar", betrag - abziehbar, b.id);
        } else buche(b.kategorie, betrag, b.id);
        break;
      }
      case "anlage": {
        // Die Steuer folgt der Zahlung, die Abschreibung der Anschaffung (§ 4 Abs. 3 Satz 3, § 9b EStG).
        const vorsteuer = abziehbareVorsteuer(firma, b);
        if (vorsteuer !== 0 && inDiesemJahr(b)) buche("vorsteuer", vorsteuer, b.id);
        if (jahrVon(b.leistungsdatum) > jahr) {
          hinweise.push(`„${b.id}“ wird erst ${jahrVon(b.leistungsdatum)} angeschafft. Die Abschreibung beginnt dann.`);
          ausAbgang(b, 0, 0);
          break;
        }
        const wert = kosten(firma, b, jahr);
        if (b.gemischteNutzung?.einkommensteuer === "privat" && inDiesemJahr(b)) {
          hinweise.push(`„${b.id}“ gehört in der Einkommensteuer dir privat. Hast du es vom Geschäftskonto bezahlt, gehören ${alsText(wert)} als „privatentnahme“ in die Datei: der Rechnungsbetrag ohne die abziehbare Vorsteuer.`);
        }
        if (b.abgang && jahrVon(b.abgang.datum) < jahr) {
          ausAbgang(b, 0, 0);
          break;
        }
        if (b.abschreibung === "gwg") {
          const grenze = wissen.wert("gwgGrenzeNetto");
          if (b.netto > grenze) throw new SteuernFehler(`Buchung „${b.id}“: ${alsText(b.netto)} netto liegt über der GWG-Grenze von ${alsText(grenze)}. Bitte über die Nutzungsdauer abschreiben.`);
          teile(b, jahrVon(b.leistungsdatum) === jahr ? wert : 0);
          ausAbgang(b, jahrVon(b.leistungsdatum) === jahr ? wert : 0, 0);
          if (jahrVon(b.leistungsdatum) !== jahr) break;
          buche("gwg", wert, b.id);
          if (b.netto > wissen.wert("gwgVerzeichnisAb")) {
            gwgVerzeichnis.push({ id: b.id, text: b.text, anschaffung: b.leistungsdatum, anschaffungskostenCent: wert });
          }
          break;
        }
        const abgang = b.abgang?.datum ?? null;
        const erinnerungswert = wissen.wert("erinnerungswert");
        const regel = afaregel(b, erinnerungswert);
        const afa = anlageAfa(b, wert, jahr, erinnerungswert, abgang);
        teile(b, afa.afaCent);
        ausAbgang(b, afa.afaCent, imBetrieb(b) ? afa.abgangCent : 0);
        if (abgang !== null && jahrVon(abgang) === jahr && regel === "linear") {
          const imErstenMonat = abgang.slice(0, 7) === b.leistungsdatum.slice(0, 7) || abgang.slice(5, 7) === "01";
          offeneFragen(b, abgang, afa, imErstenMonat ? 0 : anlageAfa(b, wert, jahr, erinnerungswert, monatsende(abgang, -1)).afaCent);
        }
        if (b.gemischteNutzung?.einkommensteuer === "privat") break;
        anlageverzeichnis.push({ id: b.id, text: b.text, gruppe: b.gruppe, anschaffung: b.leistungsdatum, anschaffungskostenCent: wert, ...afa });
        if (jahrVon(b.leistungsdatum) < jahr) buche(`${b.gruppe}Anschaffungskosten`, wert, b.id);
        if (regel === "erinnerungswert" && afa.buchwertEndeCent > 0) erinnerungswerte.push(`„${b.id}“`);
        buche(`${b.gruppe}BuchwertAnfang`, afa.buchwertAnfangCent, b.id);
        buche(`${b.gruppe}Zugaenge`, afa.zugangCent, b.id);
        buche(`${b.gruppe}Afa`, afa.afaCent, b.id);
        buche(`${b.gruppe}Abgaenge`, afa.abgangCent, b.id);
        buche(`${b.gruppe}BuchwertEnde`, afa.buchwertEndeCent, b.id);
        buche("restbuchwerte", afa.abgangCent, b.id);
        if (b.gruppe === "immateriell") buche("afaImmateriell", afa.afaCent, b.id);
        else {
          buche("afaBeweglich", afa.afaCent, b.id);
          buche("summeAfaBeweglich", afa.afaCent, b.id);
        }
        break;
      }
      case "umsatzsteuer": {
        const z = jahrDerUmsatzsteuer(b, firma, tage);
        if (z.hinweis) hinweise.push(z.hinweis);
        if (z.jahr === jahr) buche((b.richtung === "gezahlt") === b.betrag > 0 ? "gezahlteUmsatzsteuer" : "erstatteteUmsatzsteuer", Math.abs(b.betrag), b.id);
        break;
      }
      case "privatentnahme":
        if (jahrVon(b.zahlungsdatum) === jahr) buche("entnahmen", b.betrag, b.id);
        break;
      case "privateinlage":
        if (jahrVon(b.zahlungsdatum) === jahr) buche("einlagen", b.betrag, b.id);
        break;
      case "homeoffice":
        buche("homeoffice", b.tage * wissen.wert("homeofficeProTag"), b.id);
        break;
      case "kilometer": {
        const betrag = b.kilometer * wissen.wert("kilometerPauschale");
        buche("kilometer", betrag, b.id);
        buche("einlagen", betrag, b.id);
        break;
      }
    }
  }

  const fahrzeuge = berechneFahrzeuge(buchhaltung);
  const gesperrt = deckelungGegenUmsatzsteuer(buchhaltung, fahrzeuge);
  if (gesperrt.length > 0) throw new SteuernFehler(gesperrt);
  for (const f of fahrzeuge) {
    buche("privatKfz", f.privatCent, f.id);
    // Die Zeile wird im Formular abgezogen, deshalb zählt sie in der Summe der Ausgaben negativ.
    buche("kfzWege", -f.wegeCent, f.id);
    buche("entfernungspauschale", f.pauschaleCent, f.id);
    if (f.zuordnung === "privat") buche("einlagen", f.pauschaleCent, f.id);
    buche("vereinnahmteUmsatzsteuer", f.umsatzsteuerCent, f.id);
    buche("entnahmen", f.privatCent + f.umsatzsteuerCent, f.id);
    hinweise.push(...f.hinweise);
  }
  if (fahrzeuge.some((f) => f.wegeCent !== 0)) hinweise.push(`Zeile ${wissen.zeile("kfzWege").zeile} (Wege zum Betrieb) zieht das Formular von den Ausgaben ab. Hier steht sie deshalb mit Minus, in „Mein ELSTER“ trägst du den Betrag ohne Minus ein.`);
  const imVerzeichnis = anlageverzeichnis.filter((a) => a.gruppe === "kfz").map((a) => buchungen.find((b) => b.id === a.id));
  if (imVerzeichnis.length > 0) {
    const elektrisch = buchhaltung.fahrzeuge?.some((f) => f.zuordnung === "betrieb" && f.antrieb !== "verbrenner" && imVerzeichnis.some((b) => b?.art === "anlage" && b.fahrzeug === f.id));
    hinweise.push(`Anlage AVEÜR, Zeile ${wissen.zeile("kfzElektro").zeile}: Trag „${elektrisch ? "1" : "2"}“ ein, ${elektrisch ? "ein" : "kein"} gekauftes Elektro- oder Hybridfahrzeug ist im Verzeichnis.`);
  }

  const arbeitszimmer = berechneArbeitszimmer(buchhaltung, raumkosten, wissen);
  hinweise.push(...zimmerhinweise(buchhaltung));
  if (arbeitszimmer) {
    for (const a of arbeitszimmer.anteile) buche("arbeitszimmer", a.betragCent, a.id);
    if (arbeitszimmer.abzug === "jahrespauschale") for (const k of raumkosten) buche("arbeitszimmerNichtAbziehbar", k.kostenCent, k.buchung.id);
    if (arbeitszimmer.privatCent !== 0) hinweise.push(`Arbeitszimmer: ${alsText(arbeitszimmer.privatCent)} der gebuchten Kosten gehören zum privaten Teil der Wohnung und sind nicht abgezogen. Was davon vom Geschäftskonto bezahlt wurde, gehört als „privatentnahme“ in die Datei. Was du vom Privatkonto für das Zimmer bezahlt hast, gehört als „privateinlage“ hinein.`);
  }
  if (erinnerungswerte.length > 0) hinweise.push(erinnerungswertHinweis(erinnerungswerte));
  const homeoffice = konten.get("homeoffice");
  if (homeoffice && homeoffice.betrag > wissen.wert("homeofficeMax")) {
    homeoffice.betrag = wissen.wert("homeofficeMax");
    hinweise.push(`Die Tagespauschale ist auf ${alsText(homeoffice.betrag)} im Jahr begrenzt.`);
  }
  const zinsgrenze = wissen.wert("schuldzinsenFrei");
  if (stand("schuldzinsenUebrige") > zinsgrenze) {
    throw new SteuernFehler(`Die übrigen Schuldzinsen liegen über ${alsText(zinsgrenze)}. Dann ist die Anlage SZ nötig, sie wird nicht unterstützt.`);
  }

  const position = (schluessel: string, betragCent: Cent, ids: ReadonlyMap<string, Cent>): EuerPosition => {
    const z = wissen.zeile(schluessel);
    const anteile = [...ids].map(([id, cent]) => ({ id, betragCent: cent }));
    return { schluessel, formular: z.formular ?? "", kennzahl: z.kennzahl, zeile: z.zeile, text: z.text, betragCent, eingabe: alsEingabe(schluessel === "kfzWege" ? -betragCent : betragCent), buchungen: [...ids.keys()], anteile, summeAnteileCent: summe([...ids.values()]) };
  };
  const alle = [...konten].map(([s, k]) => position(s, k.betrag, k.ids)).sort((a, b) => a.zeile - b.zeile);
  const aveuer = alle.filter((p) => p.formular === "Anlage AVEÜR");
  const euer = alle.filter((p) => p.formular !== "Anlage AVEÜR");
  const einnahmen = euer.filter((p) => EUER_EINNAHMEN.has(p.schluessel));
  const nachrichtlich = euer.filter((p) => EUER_NACHRICHTLICH.has(p.schluessel));
  const ausgaben = euer.filter((p) => !EUER_EINNAHMEN.has(p.schluessel) && !EUER_NACHRICHTLICH.has(p.schluessel));

  const summeE = summe(einnahmen.map((p) => p.betragCent));
  const summeA = summe(ausgaben.map((p) => p.betragCent));
  const gewinnCent = summeE - summeA;

  if (firma.ende && jahrVon(firma.ende) === jahr) hinweise.push(`Die Tätigkeit endet am ${tagAlsText(firma.ende)}. Gewinn oder Verlust aus der Aufgabe oder dem Verkauf des Betriebs steht hier nicht, auch nicht für Geräte, die du behältst.${gbr ? " Bei einer GbR rechnet das Programm ihn nicht." : " Für das Einstellen gibt es den Befehl „aufgabe“."}`);
  if (offen.length > 0) hinweise.push(`Noch nicht bezahlt und deshalb nicht enthalten: ${[...new Set(offen)].join(", ")}.`);
  if (gwgVerzeichnis.length > 0) hinweise.push(`GWG über ${alsText(wissen.wert("gwgVerzeichnisAb"))} netto gehören in ein Verzeichnis. Die Liste steht im Ergebnis, bitte aufbewahren.`);
  if (stand("nichtAbziehbar") !== 0) hinweise.push("Die Zeile für nicht abziehbare Ausgaben (z. B. Gewerbesteuer) wird ausgefüllt, mindert den Gewinn aber nicht.");
  if (privateKosten !== 0) hinweise.push(`Der private Teil der gemischten laufenden Kosten beträgt ${alsText(privateKosten)} und ist nicht abgezogen. Was davon vom Geschäftskonto bezahlt wurde, gehört als „privatentnahme“ in die Datei, falls es dort noch fehlt.`);
  hinweise.push(...euerHinweise(firma, privatauto));
  if (gemischteGeraete.length > 0) hinweise.push("Begründe den betrieblichen Anteil gemischt genutzter Geräte und hebe das auf, z. B. eine Aufzeichnung über typische Wochen.");
  if (stand("entnahmen") === 0 && stand("einlagen") === 0) hinweise.push(`Es sind keine Entnahmen und Einlagen gebucht. ${gbr ? "Auch eine GbR muss" : "Einzelunternehmen müssen"} sie in der Anlage EÜR angeben.`);
  hinweise.push(...vermietungshinweis(alles));
  if (hatVermietung(alles)) hinweise.push("Die Vermietung zählt hier nicht mit. Ging Geld der Gäste auf dein Geschäftskonto, ist es für den Betrieb eine Einlage. Hat das Geschäftskonto Kosten oder Umsatzsteuer der Vermietung bezahlt, ist es eine Entnahme. Beides steht hier nicht automatisch, es ändert den Gewinn nicht.");
  if (gbr) hinweise.push("Der Gewinn gehört den Beteiligten. Wie viel jedem zusteht und was in die Feststellungserklärung kommt, rechnet der Befehl „feststellung“.");

  return {
    art: "euer",
    jahr,
    firma: firma.name,
    einnahmen,
    ausgaben,
    nachrichtlich,
    summeEinnahmen: position("summeEinnahmen", summeE, new Map()),
    summeAusgaben: position("summeAusgaben", summeA, new Map()),
    gewinnCent,
    ergebnis: ["korrigierterGewinn", "gewinnVorZinsen", "gewinn", ...(gbr ? ["gewinnGesellschaft"] : [])].map((s) => position(s, gewinnCent, new Map())),
    anlageverzeichnis,
    abgaenge,
    aveuer,
    gwgVerzeichnis,
    gemischteGeraete,
    fahrzeuge,
    arbeitszimmer,
    hinweise: [...new Set(hinweise)],
    nichtUnterstuetzt: NICHT_UNTERSTUETZT,
  };
}
