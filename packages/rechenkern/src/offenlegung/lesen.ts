import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { type Tag, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import {
  type Anhangsangaben, type Beschlussangaben, HAFTUNGSARTEN, type Haftungsart, OFFENLEGUNG_AUSSCHLUESSE, OFFENLEGUNG_FORMAT, type OffenlegungAusschluss, type Offenlegungsdatei, PERSONENGRUPPEN, WEGE, type Zweijahresbetrag,
} from "./format.ts";

const REGISTERNUMMER = /^HRB \d{1,7}( [A-Z]{1,3})?$/;

const zweiJahre = (l: HoldingLeser, feld: string): Zweijahresbetrag => {
  const a = l.abschnitt(feld);
  const betraege = { jahr: a.positiv("jahr"), vorjahr: a.positiv("vorjahr") };
  a.unbekannteFelder();
  return betraege;
};

/** Das Feld muss dastehen, null heißt: noch nicht geschehen. */
function tagOderOffen(l: HoldingLeser, feld: string): Tag | null {
  if (!l.hat(feld)) l.melde(`„${feld}“ fehlt. Ist es noch nicht geschehen, null eintragen.`);
  return l.roh(feld) === null || !l.hat(feld) ? null : l.tag(feld);
}

function texte(l: HoldingLeser, feld: string): string[] {
  const wert = l.roh(feld);
  if (Array.isArray(wert) && wert.every((t) => typeof t === "string" && t.trim() !== "")) return wert.map((t: string) => t.trim());
  l.melde(`„${feld}“ muss eine Liste mit Texten sein. Gibt es keine Einträge, [] schreiben.`);
  return [];
}

function leseAnhang(l: HoldingLeser): Anhangsangaben {
  const anhang: Anhangsangaben = {
    schuldenUeberFuenfJahre: l.positiv("schuldenUeberFuenfJahre"),
    gesicherteSchulden: l.liste("gesicherteSchulden", (s) => ({ betrag: s.groesserNull("betrag"), sicherheit: s.text("sicherheit") })),
    verpflichtungen: l.liste("verpflichtungen", (v) => ({ was: v.text("was"), betrag: v.groesserNull("betrag"), gegenueberVerbundenen: v.antwort("gegenueberVerbundenen"), altersversorgung: v.antwort("altersversorgung") })),
    weitere: texte(l, "weitere"),
  };
  l.unbekannteFelder();
  return anhang;
}

function leseBeschluss(l: HoldingLeser): Beschlussangaben {
  l.nur("alleAnwesend", true, "Sind nicht alle Gesellschafter anwesend oder vertreten, kommt es auf Form und Frist der Einladung an (§ 51 GmbHG). Das wird nicht unterstützt.");
  l.nur("besondereRegeln", false, "Regelt der Gesellschaftsvertrag Mehrheiten, Stimmen, Gewinnverteilung oder die Zuständigkeit anders als das Gesetz, passt die Vorlage nicht. Das wird nicht unterstützt.");
  const beschluss: Beschlussangaben = {
    ort: l.text("ort"),
    gesellschafter: l.liste("gesellschafter", (g) => ({ name: g.text("name"), vertretenDurch: g.textOderNull("vertretenDurch"), anteil: g.groesserNull("anteil") })),
    ausschuettung: l.positiv("ausschuettung"),
    fruehereAusschuettungen: l.positiv("fruehereAusschuettungen"),
    auszahlungAm: l.hat("auszahlungAm") ? l.tag("auszahlungAm") : null,
  };
  if (beschluss.ausschuettung > 0 && beschluss.auszahlungAm === null) l.melde("„auszahlungAm“ fehlt: der Tag, an dem die Ausschüttung ausgezahlt wird.");
  if (beschluss.ausschuettung === 0 && beschluss.auszahlungAm !== null) l.melde("„auszahlungAm“ gibt es nur mit einer Ausschüttung.");
  l.unbekannteFelder();
  return beschluss;
}

function pruefeTage(l: HoldingLeser, d: Offenlegungsdatei, heute: Tag): void {
  const stichtag = tag(d.jahr, 12, 31);
  for (const feld of ["unterzeichnetAm", "festgestelltAm", "uebermitteltAm"] as const) {
    const t = d[feld];
    if (t === null || t === "1900-01-01") continue;
    if (t <= stichtag) l.melde(`„${feld}“ liegt nicht nach dem ${tagAlsText(stichtag)}.`);
    if (t > heute) l.melde(`„${feld}“ liegt in der Zukunft. Trag den Tag erst ein, wenn es geschehen ist, bis dahin null.`);
  }
  if (d.uebermitteltAm !== null && (d.festgestelltAm === null || d.unterzeichnetAm === null)) {
    l.melde("Übermittelt wird erst der festgestellte und unterschriebene Abschluss (§ 325 Abs. 1 HGB). Trag „festgestelltAm“ und „unterzeichnetAm“ ein. Wurde er vorher hochgeladen, hält das die Frist nicht ein.");
  } else if (d.uebermitteltAm !== null && d.festgestelltAm !== null && d.uebermitteltAm < d.festgestelltAm) {
    l.melde("„uebermitteltAm“ liegt vor „festgestelltAm“. Ein Abschluss, der vor der Feststellung eingereicht wurde, hält die Frist nicht ein. Das wird nicht unterstützt.");
  }
  if (d.uebermitteltAm !== null && d.unterzeichnetAm !== null && d.uebermitteltAm < d.unterzeichnetAm) {
    l.melde("„uebermitteltAm“ liegt vor „unterzeichnetAm“. Übermittelt wird erst der unterschriebene Abschluss (§ 245 HGB). Das wird nicht unterstützt.");
  }
  const auszahlung = d.beschluss?.auszahlungAm;
  if (auszahlung && d.festgestelltAm && auszahlung < d.festgestelltAm) l.melde("„auszahlungAm“ liegt vor dem Beschluss. Vorabausschüttungen werden nicht unterstützt.");
}

export function leseOffenlegung(inhalt: string, heute: Tag): Offenlegungsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== OFFENLEGUNG_FORMAT) throw new SteuernFehler(`„format“ muss "${OFFENLEGUNG_FORMAT}" sein. Die Dateien des Abschlusses gehören hinter --anlage.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Offenlegungsdatei", fehler);
  l.roh("format");
  const jahr = l.ganzeZahl("jahr", 2000, 2100);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  ladeWissen("offenlegung", jahr);
  if (heute <= tag(jahr, 12, 31)) throw new SteuernFehler(`Das Jahr ${jahr} ist noch nicht vorbei. Offengelegt wird erst der festgestellte Abschluss.`);

  const d: Offenlegungsdatei = {
    jahr,
    weg: l.auswahl("weg", WEGE),
    firma: l.text("firma"),
    sitz: l.text("sitz"),
    registergericht: l.text("registergericht"),
    registernummer: l.text("registernummer"),
    geschaeftsfuehrung: texte(l, "geschaeftsfuehrung"),
    unterzeichnetAm: tagOderOffen(l, "unterzeichnetAm"),
    festgestelltAm: tagOderOffen(l, "festgestelltAm"),
    uebermitteltAm: tagOderOffen(l, "uebermitteltAm"),
    forderungenUeberEinJahr: zweiJahre(l, "forderungenUeberEinJahr"),
    schuldenUeberEinJahr: zweiJahre(l, "schuldenUeberEinJahr"),
    forderungenGegenGesellschafter: zweiJahre(l, "forderungenGegenGesellschafter"),
    schuldenGegenueberGesellschaftern: zweiJahre(l, "schuldenGegenueberGesellschaftern"),
    haftungen: l.liste("haftungen", (h) => {
      if (!h.hat("sicherheit")) h.melde("„sicherheit“ fehlt. Wurde keine gegeben, null eintragen.");
      return {
        art: h.auswahl("art", Object.keys(HAFTUNGSARTEN) as Haftungsart[]),
        betrag: h.groesserNull("betrag"),
        sicherheit: h.roh("sicherheit") === null || !h.hat("sicherheit") ? null : h.text("sicherheit"),
        gegenueberVerbundenen: h.antwort("gegenueberVerbundenen"),
        altersversorgung: h.antwort("altersversorgung"),
        fuerOrgane: h.antwort("fuerOrgane"),
      };
    }),
    kredite: l.liste("kredite", (k) => ({
      an: k.auswahl("an", Object.keys(PERSONENGRUPPEN) as (keyof typeof PERSONENGRUPPEN)[]),
      betrag: k.positiv("betrag"),
      zinssatz: k.text("zinssatz"),
      bedingungen: k.text("bedingungen"),
      zurueckgezahlt: k.positiv("zurueckgezahlt"),
      erlassen: k.positiv("erlassen"),
    })),
    anhang: l.hat("anhang") ? leseAnhang(l.abschnitt("anhang")) : null,
    beschluss: l.hat("beschluss") ? leseBeschluss(l.abschnitt("beschluss")) : null,
  };
  if (!REGISTERNUMMER.test(d.registernummer)) l.melde("„registernummer“ hat die Form „HRB 12345“, mit Buchstaben dahinter nur, wenn sie im Handelsregister stehen.");
  if (d.geschaeftsfuehrung.length === 0) l.melde("„geschaeftsfuehrung“ braucht die Namen aller Geschäftsführer. Alle unterschreiben den Abschluss (§ 245 HGB).");
  pruefeTage(l, d, heute);

  const a = l.abschnitt("ausschluss");
  for (const [feld, text] of Object.entries(OFFENLEGUNG_AUSSCHLUESSE) as [OffenlegungAusschluss, string][]) {
    if (a.antwort(feld)) a.melde(`Nicht unterstützt: ${text} Bitte fachlich klären lassen.`);
  }
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return d;
}
