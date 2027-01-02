import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  ABSCHLUSS_AUSSCHLUESSE, ANLAGEN, ANZAHLFELD, type Vorjahresanlage, BILANZPOSTEN, type Bilanzseite, type Bilanzzeile, EINZELWERTE, ERKLAERUNG_AUSSCHLUESSE, type Einzelwert, type Einzelwertname, type Erklaerungszeile,
  type Fundstelle, type Fundwert, GUV_ARTEN, VORJAHR_ARTEN, VORJAHR_FORMAT, type Vorjahresabschluss, type Vorjahreserklaerung, ZIELE,
} from "./format.ts";

/** Meldet am Ort des Wertes, nicht am Unterabschnitt: Sonst weiß niemand, welche Fundstelle gemeint ist. */
function fundstelle(l: HoldingLeser): Fundstelle {
  const q = l.roh("quelle");
  const { datei, seite, ...rest } = istObjekt(q) ? q : {};
  if (typeof datei === "string" && datei.trim() !== "" && Number.isInteger(seite) && Number(seite) >= 1 && Object.keys(rest).length === 0) return { datei: datei.trim(), seite: Number(seite) };
  l.melde("Die Fundstelle fehlt oder ist unvollständig. Jeder übernommene Wert braucht \"quelle\": {\"datei\": \"abschluss.pdf\", \"seite\": 3}.");
  return { datei: "", seite: 0 };
}

const fundwert = (l: HoldingLeser): Fundwert => ({ betrag: l.betrag("betrag"), quelle: fundstelle(l) });

function abschnittWert(l: HoldingLeser, feld: string): Fundwert {
  const a = l.abschnitt(feld);
  const ergebnis = fundwert(a);
  a.unbekannteFelder();
  return ergebnis;
}

function ausschluesse(kopf: HoldingLeser, fragen: Readonly<Record<string, string>>): void {
  const l = kopf.abschnitt("ausschluss");
  for (const [feld, text] of Object.entries(fragen)) if (l.antwort(feld)) l.melde(`${text} Das wird nicht unterstützt.`);
  l.unbekannteFelder();
}

function seite(bilanz: HoldingLeser, welche: Bilanzseite): { zeilen: Bilanzzeile[]; summe: Fundwert } {
  const zeilen = bilanz.liste(welche, (l): Bilanzzeile => ({
    posten: l.auswahl("posten", BILANZPOSTEN[welche]), text: l.text("text"), ...fundwert(l),
    konten: l.liste("konten", (k) => ({ konto: k.text("konto"), name: k.text("name"), ziel: k.text("ziel"), ...fundwert(k) })),
  }));
  if (zeilen.length === 0) bilanz.melde(`„${welche}“ ist leer.`);
  return { zeilen, summe: abschnittWert(bilanz, welche === "aktiva" ? "summeAktiva" : "summePassiva") };
}

/** null bleibt offen. Eine 0 ohne Fundstelle braucht einen Grund, alles andere die Fundstelle. */
function einzelwert(l: HoldingLeser, name: Einzelwertname): Einzelwert | null {
  if (!l.hat(name)) l.melde(`„${name}“ fehlt. Ist der Wert noch nicht bekannt, null eintragen.`);
  if (!l.hat(name) || l.roh(name) === null) return null;
  const a = l.abschnitt(name);
  const wert = name === "arbeitnehmer" ? a.ganzeZahl("anzahl", 0, 100_000) : a.positiv("betrag");
  const grund = a.hat("grund") ? a.text("grund") : null;
  if (grund !== null && a.hat("quelle")) a.melde("Bitte nur „quelle“ oder nur „grund“ angeben.");
  if (grund !== null && wert !== 0) a.melde("„grund“ gibt es nur bei 0. Ein anderer Wert braucht „quelle“ mit Datei und Seite.");
  const quelle = grund === null ? fundstelle(a) : null;
  a.unbekannteFelder();
  return { wert, quelle, grund };
}

function leseAbschluss(l: HoldingLeser, jahr: number): Vorjahresabschluss {
  const firma = l.text("firma");
  const rechtsform = l.auswahl("rechtsform", ["gmbh", "ug"]);
  const fuer = l.auswahl("fuer", ZIELE);
  ausschluesse(l, ABSCHLUSS_AUSSCHLUESSE);
  const b = l.abschnitt("bilanz");
  const bilanz = { aktiva: seite(b, "aktiva"), passiva: seite(b, "passiva") };
  b.unbekannteFelder();
  const guv = l.liste("guv", (g) => ({ art: g.auswahl("art", GUV_ARTEN), text: g.text("text"), ...fundwert(g) }));
  const jahresergebnis = abschnittWert(l, "jahresergebnis");
  if (!l.hat("einstellungRuecklage")) l.melde("„einstellungRuecklage“ fehlt: was aus dem Ergebnis in die gesetzliche Rücklage der UG ging, oder null.");
  const einstellungRuecklage = !l.hat("einstellungRuecklage") || l.roh("einstellungRuecklage") === null ? null : abschnittWert(l, "einstellungRuecklage");
  if (einstellungRuecklage && einstellungRuecklage.betrag <= 0) l.melde("„einstellungRuecklage“ muss größer als 0,00 sein. Gab es keine, null eintragen.");
  const w = l.abschnitt("weitere");
  const abgegrenzt = bilanz.aktiva.zeilen.some((z) => z.konten.some((k) => k.ziel === "1600"));
  const namen = (Object.keys(EINZELWERTE) as Einzelwertname[]).filter((n) => n !== "abgrenzungNurHandelsbilanz" || (fuer === "holding" && abgegrenzt));
  const weitere = Object.fromEntries(namen.map((n) => [n, einzelwert(w, n)]));
  w.unbekannteFelder();
  return { art: "abschluss", jahr, firma, rechtsform, fuer, bilanz, guv, jahresergebnis, einstellungRuecklage, weitere };
}

/** Angaben zur Ferienwohnung in Tagen, Quadratmetern und mit Ja oder Nein */
const KEIN_BETRAG = /^(fewo[A-Z]|alsFerienwohnung$|ferienwohnungFlaeche$)/;

function leseErklaerung(l: HoldingLeser, jahr: number): Vorjahreserklaerung {
  const anlage = l.auswahl("anlage", Object.keys(ANLAGEN) as Vorjahresanlage[]);
  const name = l.text("name");
  ausschluesse(l, ERKLAERUNG_AUSSCHLUESSE);
  const { thema, name: titel } = ANLAGEN[anlage];
  const bekannt = Object.entries(ladeWissen(thema, jahr).datei.zeilen).filter(([schluessel, z]) => z.status === "belegt" && !KEIN_BETRAG.test(schluessel));
  if (bekannt.length === 0) throw new SteuernFehler(`${titel} ${jahr}: Die Zeilen sind nicht am Vordruck geprüft. Ohne sie lässt sich nichts sicher zuordnen. Es wird nichts verglichen.`);
  const gesehen = new Set<string>();
  const zeilen = l.liste("zeilen", (z): Erklaerungszeile | null => {
    const formular = z.textOderNull("formular") ?? titel;
    const nummer = z.ganzeZahl("zeile", 1, 999);
    const roh = z.roh("kennzahl");
    const kennzahl = typeof roh === "string" ? roh.trim() : null;
    if (kennzahl === null) z.melde("„kennzahl“ fehlt: die kleine Nummer vor dem Feld, in Anführungszeichen. Hat die Zeile keine, \"\" schreiben.");
    const quelle = fundstelle(z);
    const treffer = bekannt.find(([, w]) => (w.formular ?? titel) === formular && w.zeile === nummer && w.kennzahl === kennzahl);
    const anzahl = treffer !== undefined && anlage === "anlage-n" && ANZAHLFELD.test(treffer[0]);
    const wert = anzahl ? z.ganzeZahl("anzahl", 0, 1_000_000) : z.betrag("betrag");
    if (!treffer) {
      z.melde(`${formular} ${jahr}, Zeile ${nummer}, Kennzahl „${kennzahl ?? ""}“: Diese Zeile kennt das Programm nicht. Prüf Zeile und Kennzahl im Formular. Stimmen sie, wird der Fall nicht unterstützt.`);
      return null;
    }
    const [schluessel, { text }] = treffer;
    if (gesehen.has(schluessel)) z.melde(`Zeile ${nummer}, Kennzahl „${kennzahl ?? ""}“ steht doppelt.`);
    gesehen.add(schluessel);
    return { schluessel, formular, zeile: nummer, kennzahl: kennzahl ?? "", text, wert, anzahl, quelle };
  }).filter((z) => z !== null);
  return { art: "erklaerung", jahr, anlage, name, zeilen };
}

export function leseVorjahr(text: string): Vorjahresabschluss | Vorjahreserklaerung {
  const daten = leseJson(text);
  if (!istObjekt(daten) || daten["format"] !== VORJAHR_FORMAT) throw new SteuernFehler(`Das ist keine Vorjahrdatei. Erwartet wird "format": "${VORJAHR_FORMAT}", siehe docs/vorjahrdatei.md.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Vorjahrdatei", fehler);
  l.roh("format");
  const art = l.auswahl("art", VORJAHR_ARTEN);
  const jahr = l.ganzeZahl("jahr", 2000, 2100);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  ladeWissen("vorjahr", jahr + 1);
  const ergebnis = art === "abschluss" ? leseAbschluss(l, jahr) : leseErklaerung(l, jahr);
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return ergebnis;
}
