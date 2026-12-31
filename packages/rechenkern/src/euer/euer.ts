import { abziehbareVorsteuer, abzugProzent, summeWertabgaben, wertabgaben } from "../buchungen/gemischt.ts";
import { kosten } from "../buchungen/zusammenhang.ts";
import type { Anlage, AnlageGruppe, Ausgabe, Buchhaltung, Einnahme } from "../buchungen/format.ts";
import { type Tag, jahrVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsEingabe, alsText, prozent, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { inKurzerZeit, jahrDerUmsatzsteuer, jahrDerZahlung } from "./abfluss.ts";
import type { Anteil } from "../umsatzsteuer/voranmeldung.ts";
import { type AfaJahr, digitaleAfa, lineareAfa } from "./afa.ts";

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
  aveuer: EuerPosition[];
  gwgVerzeichnis: GwgEintrag[];
  gemischteGeraete: GemischtEintrag[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

export const NICHT_UNTERSTUETZT: readonly string[] = [
  "Betriebliche Fahrzeuge, auch Fahrräder: Kauf, Leasing, laufende Kosten, private Nutzung (1-%-Regelung, Fahrtenbuch)",
  "Entnahme von Waren oder Leistungen für private Zwecke (die private Nutzung von Geräten geht)",
  "Gemischt genutzte Leistungen mit § 13b-Steuer, z. B. Software aus dem Ausland, die auch privat genutzt wird",
  "Häusliches Arbeitszimmer (tatsächliche Kosten oder Jahrespauschale)",
  "Verpflegungspauschalen, doppelte Haushaltsführung, Wege zur ersten Betriebsstätte",
  "Verkauf, Entnahme oder Verschrottung von Anlagegütern",
  "Sammelposten, degressive AfA, Sonderabschreibung und Investitionsabzugsbetrag (§ 7g EStG)",
  "Gebäude, Grundstücke und andere nicht abnutzbare Güter",
  "Betriebsausgabenpauschalen, steuerfreie Nebentätigkeiten (Übungsleiter, Ehrenamt)",
  "Übrige Schuldzinsen über 2.050 € (Anlage SZ)",
  "Mieten und Lizenzen, die für mehr als fünf Jahre im Voraus gezahlt werden",
  "Personengesellschaften, abweichendes Wirtschaftsjahr, Wechsel der Gewinnermittlung, Betriebsaufgabe",
];

/** Kategorien, bei denen Zahlungen um den Jahreswechsel oft unter die 10-Tage-Regel fallen. */
const OFT_WIEDERKEHREND = new Set(["miete", "telekommunikation", "beitraege", "mieteBeweglich", "schuldzinsenAnlage", "schuldzinsenUebrige", "personal"]);

export function berechneEuer({ jahr, firma, buchungen }: Buchhaltung): Euer {
  if (firma.rechtsform === "ug" || firma.rechtsform === "gmbh") {
    throw new SteuernFehler("UG und GmbH müssen Bücher führen und eine Bilanz aufstellen. Eine EÜR ist für sie nicht möglich. Für kleine Holdings gibt es den Befehl „holding“, andere Bilanzen werden nicht unterstützt.");
  }
  const wissen = ladeWissen("euer", jahr);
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
  let privateKosten = 0;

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
        if (!inDiesemJahr(b)) break;
        const betrag = kosten(firma, b, jahr);
        const vorsteuer = abziehbareVorsteuer(firma, b);
        buche("vorsteuer", vorsteuer, b.id);
        if (abzugProzent(b, jahr) < 100) privateKosten += b.netto + b.steuer - betrag - vorsteuer;
        if (b.kategorie === "bewirtung") {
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
          break;
        }
        const wert = kosten(firma, b, jahr);
        if (b.gemischteNutzung?.einkommensteuer === "privat" && inDiesemJahr(b)) {
          hinweise.push(`„${b.id}“ gehört in der Einkommensteuer dir privat. Hast du es vom Geschäftskonto bezahlt, gehören ${alsText(wert)} als „privatentnahme“ in die Datei: der Rechnungsbetrag ohne die abziehbare Vorsteuer.`);
        }
        if (b.abschreibung === "gwg") {
          const grenze = wissen.wert("gwgGrenzeNetto");
          if (b.netto > grenze) throw new SteuernFehler(`Buchung „${b.id}“: ${alsText(b.netto)} netto liegt über der GWG-Grenze von ${alsText(grenze)}. Bitte über die Nutzungsdauer abschreiben.`);
          teile(b, jahrVon(b.leistungsdatum) === jahr ? wert : 0);
          if (jahrVon(b.leistungsdatum) !== jahr) break;
          buche("gwg", wert, b.id);
          if (b.netto > wissen.wert("gwgVerzeichnisAb")) {
            gwgVerzeichnis.push({ id: b.id, text: b.text, anschaffung: b.leistungsdatum, anschaffungskostenCent: wert });
          }
          break;
        }
        const afa = b.abschreibung === "digital-1-jahr"
          ? digitaleAfa(wert, b.leistungsdatum, jahr)
          : lineareAfa(wert, b.leistungsdatum, b.nutzungsdauerJahre ?? 0, jahr, b.buchwertVorjahr, b.id);
        teile(b, afa.afaCent);
        if (b.gemischteNutzung?.einkommensteuer === "privat") break;
        anlageverzeichnis.push({ id: b.id, text: b.text, gruppe: b.gruppe, anschaffung: b.leistungsdatum, anschaffungskostenCent: wert, ...afa });
        if (jahrVon(b.leistungsdatum) < jahr) buche(`${b.gruppe}Anschaffungskosten`, wert, b.id);
        buche(`${b.gruppe}BuchwertAnfang`, afa.buchwertAnfangCent, b.id);
        buche(`${b.gruppe}Zugaenge`, afa.zugangCent, b.id);
        buche(`${b.gruppe}Afa`, afa.afaCent, b.id);
        buche(`${b.gruppe}BuchwertEnde`, afa.buchwertEndeCent, b.id);
        if (b.gruppe === "immateriell") buche("afaImmateriell", afa.afaCent, b.id);
        else {
          buche("afaBeweglich", afa.afaCent, b.id);
          buche("summeAfaBeweglich", afa.afaCent, b.id);
        }
        break;
      }
      case "umsatzsteuer": {
        const z = jahrDerUmsatzsteuer(b, firma.dauerfristverlaengerung, tage);
        if (z.hinweis) hinweise.push(z.hinweis);
        if (z.jahr === jahr) buche(b.richtung === "gezahlt" ? "gezahlteUmsatzsteuer" : "erstatteteUmsatzsteuer", b.betrag, b.id);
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
    return { schluessel, formular: z.formular ?? "", kennzahl: z.kennzahl, zeile: z.zeile, text: z.text, betragCent, eingabe: alsEingabe(betragCent), buchungen: [...ids.keys()], anteile, summeAnteileCent: summe([...ids.values()]) };
  };
  const einnahmenSchluessel = new Set(["einnahmenKleinunternehmer", "einnahmenSteuerpflichtig", "einnahmenSteuerfrei", "vereinnahmteUmsatzsteuer", "erstatteteUmsatzsteuer", "nutzungsentnahme"]);
  const nachrichtlichSchluessel = new Set(["davonNichtSteuerbar", "bewirtungNichtAbziehbar", "nichtAbziehbar", "entnahmen", "einlagen"]);
  const alle = [...konten].map(([s, k]) => position(s, k.betrag, k.ids)).sort((a, b) => a.zeile - b.zeile);
  const aveuer = alle.filter((p) => p.formular === "Anlage AVEÜR");
  const euer = alle.filter((p) => p.formular !== "Anlage AVEÜR");
  const einnahmen = euer.filter((p) => einnahmenSchluessel.has(p.schluessel));
  const nachrichtlich = euer.filter((p) => nachrichtlichSchluessel.has(p.schluessel));
  const ausgaben = euer.filter((p) => !einnahmenSchluessel.has(p.schluessel) && !nachrichtlichSchluessel.has(p.schluessel));

  const summeE = summe(einnahmen.map((p) => p.betragCent));
  const summeA = summe(ausgaben.map((p) => p.betragCent));
  const gewinnCent = summeE - summeA;

  if (offen.length > 0) hinweise.push(`Noch nicht bezahlt und deshalb nicht enthalten: ${[...new Set(offen)].join(", ")}.`);
  if (gwgVerzeichnis.length > 0) hinweise.push(`GWG über ${alsText(wissen.wert("gwgVerzeichnisAb"))} netto gehören in ein Verzeichnis. Die Liste steht im Ergebnis, bitte aufbewahren.`);
  if (stand("nichtAbziehbar") !== 0) hinweise.push("Die Zeile für nicht abziehbare Ausgaben (z. B. Gewerbesteuer) wird ausgefüllt, mindert den Gewinn aber nicht.");
  if (privateKosten !== 0) hinweise.push(`Der private Teil der gemischten laufenden Kosten beträgt ${alsText(privateKosten)} und ist nicht abgezogen. Was davon vom Geschäftskonto bezahlt wurde, gehört als „privatentnahme“ in die Datei, falls es dort noch fehlt.`);
  if (gemischteGeraete.length > 0) hinweise.push("Begründe den betrieblichen Anteil gemischt genutzter Geräte und hebe das auf, z. B. eine Aufzeichnung über typische Wochen.");
  if (stand("entnahmen") === 0 && stand("einlagen") === 0) hinweise.push("Es sind keine Entnahmen und Einlagen gebucht. Einzelunternehmen müssen sie in der Anlage EÜR angeben.");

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
    ergebnis: ["korrigierterGewinn", "gewinnVorZinsen", "gewinn"].map((s) => position(s, gewinnCent, new Map())),
    anlageverzeichnis,
    aveuer,
    gwgVerzeichnis,
    gemischteGeraete,
    hinweise: [...new Set(hinweise)],
    nichtUnterstuetzt: NICHT_UNTERSTUETZT,
  };
}
