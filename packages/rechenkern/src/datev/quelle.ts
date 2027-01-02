/** Macht aus dem Jahresabschluss oder der EÜR Buchungssätze mit je genau zwei Konten. Kontonummern der Kanzlei kennt dieser Teil nicht. */
import { AUSGABE_FAELLE, type Anlage, type Ausgabe, type Buchhaltung, type Buchung } from "../buchungen/format.ts";
import { istVermietung, nurBetrieb, vermietungshinweis } from "../buchungen/bereich.ts";
import { kosten } from "../buchungen/zusammenhang.ts";
import type { Buecher, Jahresdateien, Journalzeile } from "../buecher/format.ts";
import { type Euer, type EuerPosition, berechneEuer } from "../euer/euer.ts";
import { istRaumausgabe } from "../arbeitszimmer/anteil.ts";
import { type Tag, jahrVon, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, prozent, summe } from "../gemeinsam/geld.ts";
import { vorgaengeAusBuchungen } from "../umsatzsteuer/vorgaenge.ts";
import type { Fehlposten, SelbstGeschuldet, Stapelkonto, Stapelquelle, Stapelsatz } from "./format.ts";

const mitSummen = (namen: ReadonlyMap<string, string>, saetze: readonly Stapelsatz[]): Stapelkonto[] => [...namen].map(([konto, name]) => ({
  konto, name,
  sollCent: summe(saetze.filter((s) => s.soll === konto).map((s) => s.betragCent)),
  habenCent: summe(saetze.filter((s) => s.haben === konto).map((s) => s.betragCent)),
}));

/** Einkäufe, bei denen man die Umsatzsteuer selbst schuldet, mit Beträgen und Tag wie in der Voranmeldung */
function selbstGeschuldet(buchhaltung: Buchhaltung): SelbstGeschuldet[] {
  const { jahr, buchungen } = buchhaltung;
  const vorgaenge = vorgaengeAusBuchungen(buchhaltung);
  return buchungen.filter((b): b is Ausgabe | Anlage => (b.art === "ausgabe" || b.art === "anlage") && /^(13b|eu-erwerb)-/.test(b.steuerfall)).flatMap((b) => {
    const eigene = vorgaenge.filter((v) => v.id === b.id);
    const steuer = eigene.find((v) => ["47", "85", "89", "93"].includes(v.kennzahl));
    if (!steuer || ![steuer.datum, b.leistungsdatum, b.zahlungsdatum].some((t) => t !== null && jahrVon(t) === jahr)) return [];
    return [{
      id: b.id, text: b.text, datum: steuer.datum, steuerCent: prozent(b.netto, AUSGABE_FAELLE[b.steuerfall]),
      vorsteuerCent: summe(eigene.filter((v) => v.kennzahl === "67" || v.kennzahl === "61").map((v) => v.betrag)),
      vermietung: istVermietung(b),
    }];
  });
}

type Unterkonto = { teil: string; name: string };
const ZAHLUNG: Unterkonto = { teil: "zahlung", name: "Umsatzsteuer: Zahlungen und Erstattungen des Finanzamts" };
const UMBUCHUNG: Unterkonto = { teil: "umbuchung", name: "Umsatzsteuer: Umbuchung zwischen Schuld und Guthaben beim Finanzamt" };

/** Unsere Bücher führen die Umsatzsteuer auf wenigen Konten. Eine Kanzlei trennt Steuer, Vorsteuer und Zahlungen. Woher der Satz kommt, sagt eindeutig, was er ist. */
function steuerkonto(konto: string, z: Journalzeile, d: Jahresdateien): Unterkonto | null {
  if (konto !== "2410" && (konto !== "1430" || d.art === "gmbh")) return null;
  const gegen = z.soll === konto ? z.haben : z.soll;
  const umbuchung = (gegen === "1430" || gegen === "2410") && z.herkunft.art === "programm" ? UMBUCHUNG : null;
  const unklar = (): never => { throw new SteuernFehler(`Interner Fehler: Die Buchung „${z.text}“ auf Konto ${konto} lässt sich für den Stapel nicht zuordnen.`); };
  if (d.art === "holding") {
    const v = z.herkunft.art === "vorgang" ? d.holding.vorgaenge[Number(z.herkunft.id) - 1] : undefined;
    if (v?.art === "steuerzahlung") return ZAHLUNG;
    if (v?.art !== "kosten") return umbuchung ?? unklar();
    if (konto === "2410") return { teil: "13b", name: "Umsatzsteuer nach § 13b UStG" };
    return gegen === "2410" ? { teil: "vorsteuer-13b", name: "Vorsteuer nach § 13b UStG" } : { teil: "vorsteuer", name: "Vorsteuer aus Rechnungen" };
  }
  if (z.herkunft.art === "programm") return umbuchung ?? (gegen === "6005" ? { teil: "firmenwagen", name: "Umsatzsteuer auf die private Nutzung von Firmenwagen" } : unklar());
  const b = z.herkunft.art === "buchung" ? d.buchhaltung.buchungen.find((x) => x.id === z.herkunft.id) : undefined;
  if (b?.art === "umsatzsteuer") return ZAHLUNG;
  const verkauf = b?.art === "einnahme" ? b.steuerfall : b?.art === "anlage" && gegen === "1330" && b.abgang?.art === "verkauf" ? b.abgang.steuerfall : null;
  const fall = verkauf ?? (b?.art === "ausgabe" || b?.art === "anlage" ? b.steuerfall : "");
  const satz = /^(?:regel|inland)-(19|7)$/.exec(fall)?.[1];
  if (satz) return verkauf === null ? { teil: `vorsteuer-${satz}`, name: `Vorsteuer, ${SATZ[satz]}` } : { teil: `umsatzsteuer-${satz}`, name: `Umsatzsteuer, ${SATZ[satz]}` };
  return /^(13b|eu-erwerb)-/.test(fall) ? { teil: "selbst-geschuldet", name: "Umsatzsteuer nach § 13b UStG und aus EU-Einkäufen, nicht abziehbarer Teil" } : unklar();
}

/** `d` sind die Dateien, aus denen `b` gerechnet ist. */
export function ausBuechern(b: Buecher, d: Jahresdateien): Stapelquelle {
  const teile = new Map<string, Map<string, string>>();
  const fein = (konto: string, z: Journalzeile): string => {
    const u = steuerkonto(konto, z, d);
    if (u === null) return konto;
    teile.set(konto, (teile.get(konto) ?? new Map()).set(`${konto}-${u.teil}`, u.name));
    return `${konto}-${u.teil}`;
  };
  const saetze = b.journal.map((z): Stapelsatz => ({
    datum: z.datum, soll: fein(z.soll, z), haben: fein(z.haben, z), betragCent: z.betragCent, text: z.text,
    id: z.herkunft.art === "programm" ? "" : z.herkunft.id, beleg: z.herkunft.beleg, abschluss: z.abschluss,
  }));
  return {
    art: b.gesellschaft, jahr: b.jahr, firma: b.firma, stand: b.stand, zwischenstand: b.zwischenstand, saetze,
    // Die Summen kommen aus den Kontoblättern, nicht aus diesen Sätzen. Sonst prüfte sich der Stapel selbst.
    konten: b.konten.flatMap(({ konto, name, sollCent, habenCent }) => {
      const unter = teile.get(konto);
      if (!unter) return [{ konto, name, sollCent, habenCent }];
      const liste = mitSummen(new Map([...unter].sort(([x], [y]) => x.localeCompare(y))), saetze);
      if (summe(liste.map((k) => k.sollCent)) !== sollCent || summe(liste.map((k) => k.habenCent)) !== habenCent) throw new SteuernFehler(`Interner Fehler: Die Teile von Konto ${konto} ergeben nicht die Saldenliste.`);
      return liste;
    }),
    fehlt: [],
    // Den nicht abziehbaren Teil bucht die GmbH als Kosten. Es fehlt, was sich als Steuer und Vorsteuer aufhebt. Die Holding bucht beides.
    selbstGeschuldet: d.art === "gmbh" ? selbstGeschuldet(d.buchhaltung).filter((s) => s.vorsteuerCent !== 0).map((s) => ({ ...s, steuerCent: s.vorsteuerCent })) : [],
    hinweise: b.hinweise,
    offen: b.pruefungen.filter((p) => p.stand === "passt-nicht").map((p) => `${p.was}: ${p.text}`),
  };
}

const GELD = "geld";
const SATZ: Readonly<Record<string, string>> = { "19": "19 %", "7": "7 %" };
const FAELLE: Readonly<Record<string, string>> = {
  "steuerfrei-mit-vorsteuer": "steuerfrei mit Vorsteuerabzug", "steuerfrei-ohne-vorsteuer": "steuerfrei ohne Vorsteuerabzug", "eu-lieferung": "Lieferungen in die EU",
  "eu-leistung": "Leistungen an Firmen in der EU", ausland: "im Ausland steuerbar", "13b-kunde-schuldet": "der Kunde schuldet die Umsatzsteuer", "kein-umsatz": "kein Umsatz",
};

/** Umsatzsteuer und Erlöse getrennt nach Satz oder Fall, weil eine Kanzlei dafür verschiedene Konten hat. */
function unterkonto(p: EuerPosition, b: Buchung): { konto: string; name: string } {
  const fall = b.art === "anlage" && p.schluessel !== "vorsteuer" ? b.abgang?.art === "verkauf" ? b.abgang.steuerfall : "" : "steuerfall" in b ? b.steuerfall : "";
  if (p.schluessel === "einnahmenSteuerfrei") return { konto: `${p.schluessel}-${fall}`, name: `${p.text}: ${FAELLE[fall] ?? fall}` };
  if (!["einnahmenSteuerpflichtig", "vereinnahmteUmsatzsteuer", "vorsteuer"].includes(p.schluessel)) return { konto: p.schluessel, name: p.text };
  const satz = /-(19|7)$/.exec(fall)?.[1];
  if (!satz) throw new SteuernFehler(`Interner Fehler: Der Steuersatz von Buchung „${b.id}“ ist für den Stapel nicht bekannt.`);
  return { konto: `${p.schluessel}-${satz}`, name: `${p.text}, ${SATZ[satz]}` };
}

const ANLAGENAME: Readonly<Record<Anlage["gruppe"], string>> = { kfz: "Anlagen: Autos", buero: "Anlagen: Büroeinrichtung", andere: "Anlagen: andere bewegliche Güter", immateriell: "Anlagen: Software und andere immaterielle Güter" };

/** Der Tag, an dem für diese Zeile Geld geflossen ist, oder der Grund, warum es keine Zahlung ist */
function zahltag(p: EuerPosition, b: Buchung | undefined, jahr: number): { datum: Tag } | { grund: string } {
  // Ohne Buchung kommen nur Werte aus den Abschnitten „fahrzeuge“ und „arbeitszimmer“.
  if (!b && p.schluessel === "arbeitszimmer") return { grund: "Jahrespauschale oder Abschreibung, keine Zahlung" };
  if (!b) return { grund: "Auto: private Nutzung und Wege zum Betrieb sind keine Zahlung" };
  if (b.art === "homeoffice" || b.art === "kilometer") return { grund: "Pauschale, keine Zahlung" };
  let datum: Tag | null;
  if (b.art === "anlage") {
    const verkauf = b.abgang?.art === "verkauf" && !b.gemischteNutzung ? b.abgang.zahlungsdatum : null;
    if (p.schluessel === "vorsteuer" || (p.schluessel === "gwg" && !b.gemischteNutzung)) datum = b.zahlungsdatum;
    else if (p.schluessel === "anlagenabgang" || p.schluessel === "vereinnahmteUmsatzsteuer") datum = verkauf;
    else return { grund: "Abschreibung, Restbuchwert oder private Nutzung, keine Zahlung" };
  } else datum = b.zahlungsdatum;
  if (datum === null) return { grund: "Keine Zahlung in diesem Jahr" };
  // Das Belegdatum im Stapel hat kein Jahr, und am falschen Tag gebucht stimmte die Bank nicht.
  return jahrVon(datum) === jahr ? { datum } : { grund: `Gezahlt am ${tagAlsText(datum)}, zählt aber zu ${jahr}` };
}

/** Was zur Vermietung gehört, fehlt im Stapel. Die Zahlungen an das Finanzamt fehlen nur mit ihrem Teil. */
function ohneVermietung({ jahr, buchungen }: Buchhaltung): string[] {
  const eigene = buchungen.filter(istVermietung).map((b) => b.id);
  const steuer = buchungen.flatMap((b) => (b.art === "umsatzsteuer" && b.davonVermietung && jahrVon(b.zahlungsdatum) === jahr ? [`${b.id} (${alsText(b.davonVermietung)})`] : []));
  const zeile = [...(eigene.length > 0 ? [`Vermietung, nicht im Stapel des Betriebs: ${eigene.join(", ")}.`] : []), ...(steuer.length > 0 ? [`Von diesen Zahlungen der Umsatzsteuer fehlt der Teil der Vermietung: ${steuer.join(", ")}.`] : [])];
  return zeile.length > 0 ? [zeile.join(" ")] : [];
}

export function ausEuer(alles: Buchhaltung, ergebnis: Euer = berechneEuer(alles)): Stapelquelle {
  // Wie in der EÜR. Nur die selbst geschuldete Steuer nennt auch die Wohnung, denn die Voranmeldung gilt für beides.
  const buchhaltung = nurBetrieb(alles);
  const { jahr, firma, buchungen } = buchhaltung;
  const nach = new Map(buchungen.map((b) => [b.id, b]));
  const namen = new Map([[GELD, "Geldkonto, Bank und Kasse zusammen"]]);
  const saetze: Stapelsatz[] = [];
  const fehlt = new Map<string, Fehlposten>();
  const fehle = (name: string, betragCent: Cent, grund: string, id: string): void => {
    const schluessel = `${name}\n${grund}`;
    const posten = fehlt.get(schluessel) ?? { name, betragCent: 0, grund, ids: [] };
    posten.betragCent += betragCent;
    if (!posten.ids.includes(id)) posten.ids.push(id);
    fehlt.set(schluessel, posten);
  };
  /** Plus heißt: Geld kommt herein. */
  const buche = (b: Buchung, datum: Tag, konto: string, name: string, geldCent: Cent): void => {
    namen.set(konto, name);
    const [soll, haben] = geldCent > 0 ? [GELD, konto] : [konto, GELD];
    saetze.push({ datum, soll, haben, betragCent: Math.abs(geldCent), text: b.text, id: b.id, beleg: b.beleg, abschluss: false });
  };

  const entnahmenEinlagen = ergebnis.nachrichtlich.filter((p) => p.schluessel !== "davonNichtSteuerbar");
  for (const p of [...ergebnis.einnahmen, ...ergebnis.ausgaben, ...entnahmenEinlagen]) {
    const herein = ergebnis.einnahmen.includes(p) || p.schluessel === "einlagen";
    let gebucht = 0;
    for (const { id, betragCent } of p.anteile) {
      const b = nach.get(id);
      const z = zahltag(p, b, jahr);
      if ("grund" in z || !b) {
        fehle(p.text, betragCent, "grund" in z ? z.grund : "", id);
        continue;
      }
      const { konto, name } = unterkonto(p, b);
      buche(b, z.datum, konto, name, herein ? betragCent : -betragCent);
      gebucht += betragCent;
    }
    const posten = [...fehlt.values()].filter((f) => f.name === p.text);
    // Eine Höchstgrenze im Jahr gibt es nur bei Pauschalen, und die stehen nie im Stapel.
    const begrenzt = p.betragCent - p.summeAnteileCent;
    if (begrenzt !== 0 && posten[0]) posten[0].betragCent += begrenzt;
    if (gebucht + summe(posten.map((f) => f.betragCent)) !== p.betragCent) throw new SteuernFehler(`Interner Fehler: Der Stapel passt bei „${p.text}“ nicht zur EÜR.`);
  }

  const anlagenOhne: string[] = [];
  for (const b of buchungen) {
    if (b.art !== "anlage" || b.zahlungsdatum === null || jahrVon(b.zahlungsdatum) !== jahr) continue;
    if (b.abschreibung === "gwg" && jahrVon(b.leistungsdatum) === jahr && !b.gemischteNutzung) continue;
    if (b.gemischteNutzung?.einkommensteuer === "privat") continue;
    if (jahrVon(b.leistungsdatum) !== jahr || b.abschreibung === "gwg") anlagenOhne.push(b.id);
    else buche(b, b.zahlungsdatum, `anlagen-${b.gruppe}`, ANLAGENAME[b.gruppe], -kosten(firma, b, jahr));
  }
  pruefeZahlungen(buchhaltung, saetze);

  const gebucht = new Set(saetze.map((s) => s.id));
  const ohne = buchungen.filter((b) => "zahlungsdatum" in b && b.zahlungsdatum !== null && jahrVon(b.zahlungsdatum) === jahr && !gebucht.has(b.id) && !anlagenOhne.includes(b.id)).map((b) => b.id);
  const nurTeil = buchungen.filter((b) => istRaumausgabe(b) && gebucht.has(b.id) && b.vorsteuerAnteil?.zaehler !== b.vorsteuerAnteil?.nenner).map((b) => b.id);
  saetze.sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
  return {
    art: "euer", jahr, firma: ergebnis.firma, stand: tag(jahr, 12, 31), zwischenstand: false, konten: mitSummen(namen, saetze), saetze, fehlt: [...fehlt.values()].filter((f) => f.betragCent !== 0),
    selbstGeschuldet: selbstGeschuldet(alles),
    hinweise: [
      "Im Stapel stehen nur Zahlungen, die in der EÜR zählen. Zusammen mit „Nicht im Stapel“ ergibt jede Zeile den Betrag der EÜR. Der Stand der Bank lässt sich daraus nicht ablesen.",
      ...ohneVermietung(alles),
      ...(ohne.length > 0 ? [`${jahr} bezahlt, aber nicht im Stapel, weil es in dieser EÜR nicht zählt: ${ohne.join(", ")}.`] : []),
      ...(nurTeil.length > 0 ? [`Nur der Teil für das Arbeitszimmer steht im Stapel, bezahlt wurde mehr: ${nurTeil.join(", ")}.`] : []),
      ...(anlagenOhne.length > 0 ? [`Kaufpreis nicht im Stapel, die Kanzlei muss ihn buchen: ${anlagenOhne.join(", ")}. Kauf und Zahlung liegen in verschiedenen Jahren, oder das Gerät wird auch privat genutzt.`] : []),
      ...ergebnis.hinweise.filter((h) => !vermietungshinweis(alles).includes(h)),
    ],
    offen: [],
  };
}

/** Zweiter Weg: Alle Teile einer Zahlung zusammen müssen den Betrag der Rechnung ergeben. */
function pruefeZahlungen({ buchungen, jahr }: Buchhaltung, saetze: readonly Stapelsatz[]): void {
  for (const b of buchungen) {
    if (b.art !== "einnahme" && b.art !== "ausgabe" && b.art !== "anlage") continue;
    if ((b.art !== "einnahme" && b.gemischteNutzung) || (b.art === "anlage" && (b.abgang !== null || jahrVon(b.leistungsdatum) !== jahr))) continue;
    const eigene = saetze.filter((s) => s.id === b.id);
    if (eigene.length === 0) continue;
    const geflossen = summe(eigene.map((s) => (s.soll === GELD ? s.betragCent : -s.betragCent)));
    const raum = istRaumausgabe(b) ? b.vorsteuerAnteil : null;
    const brutto = raum ? anteil(b.netto + b.steuer, raum.zaehler, raum.nenner) : b.netto + b.steuer;
    const laut = (b.art === "einnahme" ? 1 : -1) * ((b.art === "einnahme" ? null : b.zahlbetrag) ?? brutto);
    if (geflossen !== laut) throw new SteuernFehler(`Interner Fehler: Buchung „${b.id}“ hat im Stapel ${alsText(geflossen)}, laut Datei sind es ${alsText(laut)}.`);
  }
}
