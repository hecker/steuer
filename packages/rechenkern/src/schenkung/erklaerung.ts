import { jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { type Quelle, ladeWissen } from "../gemeinsam/wissen.ts";
import type { HoldingLeser } from "../holding/lesen.ts";
import { GESCHENK_BEFREIUNGEN } from "./befreiung-format.ts";
import type { Abzug, Schenkungsdatei } from "./format.ts";
import { type Immobilienergebnis, jahreswertAnteil } from "./immobilie.ts";
import { versorgungsfreibetrag } from "./tarif.ts";

const THEMA = "schenkung-erklaerung";
const MONATE = 12;

/** Wie `an` erworben hat. Davon hängt ab, in welchen Vordruck die Werte gehören. */
export const ERWERB_ALS = {
  schenkung: "Schenkung unter Lebenden",
  alleinerbe: "einziger Erbe",
  miterbe: "einer von mehreren Erben",
  vermaechtnis: "Vermächtnis",
  vertrag: "Vertrag zugunsten Dritter, z. B. Lebensversicherung",
  pflichtteil: "geltend gemachter Pflichtteil",
  sonstiges: "anderer Erwerb, z. B. Schenkung auf den Todesfall",
} as const;
export type ErwerbAls = keyof typeof ERWERB_ALS;

/** Zeile im Vordruck für etwas unter `positionen` */
export const VERMOEGENSZEILEN = ["wertpapiere", "bankguthaben", "bausparen", "kapitalforderung", "zinsen", "forderung", "versicherung", "bargeld", "edelmetalle", "rechte", "steuererstattung", "vertrag", "vermaechtnis", "anderes"] as const;
export type Vermoegenszeile = (typeof VERMOEGENSZEILEN)[number];
/** Zeile im Vordruck für etwas unter `abzuege` */
export const ABZUGSZEILEN = ["nebenkosten", "steuerberatung", "schuld", "gegenleistung", "darlehen", "steuerschuld", "sonstige", "vermaechtnis", "pflichtteil"] as const;
export type Abzugszeile = (typeof ABZUGSZEILEN)[number];

export interface SchenkungEintrag {
  vordruck: string;
  /** null: Die Zeile ist offen, der Mensch muss sie selbst finden */
  zeile: number | null;
  was: string;
  /** Volle Euro. null, wenn das Programm den Betrag nicht kennt, dann sagt `eintrag`, was hingehört */
  wertCent: Cent | null;
  /** Was statt eines Betrags hineingehört, z. B. „ja“ oder „1/1“ */
  angabe: string | null;
  /** Was dabei zu beachten ist */
  eintrag: string | null;
}
export interface Ausfuellhilfe { eintraege: SchenkungEintrag[]; anlagen: string[]; hinweise: string[] }

/** Für Miterben. Auch ein Vorausvermächtnis steht im Mantelbogen und in der Anlage Erwerber. */
const VERMAECHTNISSE = "Alle Vermächtnisse aus dem Nachlass, auch die an Erben";

const istErbe = (e: ErwerbAls): boolean => e === "alleinerbe" || e === "miterbe";

export function leseErklaerung(l: HoldingLeser, art: Schenkungsdatei["art"]): ErwerbAls {
  const arten = Object.keys(ERWERB_ALS) as ErwerbAls[];
  const e = l.auswahl("erwerbAls", arten.filter((x) => (x === "schenkung") === (art === "schenkung")));
  l.unbekannteFelder();
  return e;
}

export function lesePositionszeile(l: HoldingLeser, e: ErwerbAls | null): Vermoegenszeile | null {
  if (e === null || (e !== "schenkung" && !istErbe(e))) return null;
  const nurErbe: readonly string[] = ["steuererstattung", "vertrag", "vermaechtnis"];
  return l.auswahl("formular", VERMOEGENSZEILEN.filter((z) => !nurErbe.includes(z) || (istErbe(e) && (z !== "vermaechtnis" || e === "miterbe"))));
}

export function leseAbzugszeile(l: HoldingLeser, e: ErwerbAls | null, art: Abzug["art"]): Abzugszeile | null {
  if (e === null) return null;
  const erlaubt: readonly Abzugszeile[] = istErbe(e) ? ["darlehen", "steuerschuld", "sonstige", "vermaechtnis", "pflichtteil"]
    : e !== "schenkung" ? ["schuld", "vermaechtnis"]
    : art === "kosten" ? ["nebenkosten", "steuerberatung"]
    : art === "position" ? ["schuld", "gegenleistung"]
    : ["nebenkosten", "steuerberatung", "schuld", "gegenleistung"];
  return l.auswahl("formular", erlaubt);
}

const gross = (s: string): string => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
/** Volle Euro, zugunsten des Steuerpflichtigen: Vermögen ab, Abzüge auf (Anleitungen zu beiden Erklärungen). */
const ab = (c: Cent): Cent => Math.floor(c / 100) * 100;
const auf = (c: Cent): Cent => Math.ceil(c / 100) * 100;

type Gruppe = "Vermietet" | "Familienheim" | "Einzeln";
/** null: Die Immobilie gehört zu mehreren Gruppen, und die Aufteilung ist Sache des Menschen. */
function gruppe(i: Schenkungsdatei["immobilien"][number]): Gruppe | null {
  const gesamt = i.flaechen?.gesamt ?? 0;
  const vermietet = i.flaechen?.vermietet ?? 0;
  if (!i.familienheim && vermietet === 0) return "Einzeln";
  if (!i.familienheim && vermietet === gesamt) return "Vermietet";
  return i.familienheim?.flaeche === gesamt && vermietet === 0 ? "Familienheim" : null;
}

/** Was in welche Zeile der amtlichen Erklärung gehört. null ohne den Abschnitt `erklaerung`. */
export function ausfuellhilfe(d: Schenkungsdatei, immobilien: readonly Immobilienergebnis[], imAusland: readonly Immobilienergebnis[], zugewinnCent: Cent): Ausfuellhilfe | null {
  const e = d.erklaerung;
  if (!e) return null;
  const wissen = ladeWissen(THEMA, jahrVon(d.am));
  const eintraege: SchenkungEintrag[] = [];
  const hinweise: string[] = [];
  const schenkung = e === "schenkung";
  const erbe = istErbe(e);
  const person = schenkung ? "sch" : "erw";
  const mantel = schenkung ? "sch" : "erb";
  const zeile = (schluessel: string, wertCent: Cent | null, eintrag: string | null = null, angabe: string | null = null): void => {
    const z = wissen.zeile(schluessel);
    eintraege.push({ vordruck: z.formular ?? "", zeile: z.zeile, was: z.text, wertCent, angabe, eintrag });
  };
  const nr = (schluessel: string): number | null => wissen.zeile(schluessel).zeile;
  const offen = (vordruck: string, was: string, wertCent: Cent | null, eintrag: string): void => { eintraege.push({ vordruck: wissen.zeile(vordruck).formular ?? "", zeile: null, was, wertCent, angabe: null, eintrag }); };
  /** Im Mantelbogen steht der ganze Nachlass. Ein Miterbe kennt aus der Datei nur seinen Teil. */
  const vermoegen = (schluessel: string, cent: Cent, eintrag: string | null = null): void => {
    if (cent > 0) zeile(`${mantel}${schluessel}`, e === "miterbe" ? null : cent, e === "miterbe" ? "Wert im ganzen Nachlass, nicht nur dein Teil" : eintrag);
  };

  zeile(`${person}Verwandtschaft`, null, `Genau, z. B. „Tochter“ oder „Sohn des Bruders“, nicht „Neffe“${d.verhaeltnis.startsWith("enkel") ? ". Dazu, ob das Kind, von dem du abstammst, noch lebt" : ""}`);
  if (schenkung) zeile("schSteuertraeger", null, d.steuerUebernahme ? "Oder Dritter, mit Name und Anschrift" : null, d.steuerUebernahme ? "Zuwender" : "Erwerber");

  const freibetragVersorgung = versorgungsfreibetrag(d, ladeWissen("schenkung", jahrVon(d.am)));
  if (!schenkung && freibetragVersorgung > 0) {
    zeile("erwVersorgung", null, null, d.versorgung ? "ja" : "nein");
    for (const r of d.versorgung?.renten ?? []) zeile("erwVersorgungsbetrag", ab(r.monatlich * MONATE + r.zusatzImJahr), `Jahresbetrag: ${r.was}${r.monate === null ? "" : ". Dazu, bis wann sie voraussichtlich läuft"}`);
    for (const x of d.versorgung?.einmalig ?? []) zeile("erwVersorgungsbetrag", ab(x.betrag), `Einmalbetrag: ${x.was}`);
  }
  if (zugewinnCent > 0) zeile("erwZugewinn", auf(zugewinnCent), "Berechnung beilegen");
  const auslandssteuer = summe((d.ausland?.steuern ?? []).map((s) => s.betrag));
  if (auslandssteuer > 0) zeile(`${person}Auslandssteuer`, auf(auslandssteuer), "Bescheid und Zahlungsbeleg beilegen");
  if (erbe) zeile("erwErbanteil", null, e === "alleinerbe" ? null : "Dein Anteil, z. B. 1/2", e === "alleinerbe" ? "1/1" : null);

  const inEuEwr = ladeWissen("schenkung-ausland", jahrVon(d.am)).datei.euEwr ?? [];
  const auslandswert = (dritt: boolean): Cent => summe((d.ausland?.vermoegen ?? []).flatMap((v, i) => (v.art === "immobilie" && inEuEwr.includes(v.staat) !== dritt ? [imAusland[i]?.wertCent ?? 0] : [])));
  const hausrat = d.gegenstaende?.hausrat ?? 0;
  const andere = d.gegenstaende?.andere ?? 0;

  if (!schenkung && !erbe) {
    const schluessel = { vermaechtnis: "erwVermaechtnis", vertrag: "erwVertrag", pflichtteil: "erwPflichtteil", sonstiges: "erwSonstigerErwerb" }[e as "vermaechtnis" | "vertrag" | "pflichtteil" | "sonstiges"];
    zeile(schluessel, ab(summe([...d.positionen.map((p) => p.betrag), hausrat, andere, ...immobilien.map((i) => i.wertCent), ...imAusland.map((i) => i.wertCent)])), e === "pflichtteil" ? "Dazu der Tag, an dem du ihn verlangt hast" : null);
    const schulden = summe([...d.immobilien.flatMap((i) => i.schulden.map((s) => s.betrag)), ...imAusland.map((i) => i.lastenCent), ...d.abzuege.filter((a) => a.formular === "schuld").map((a) => a.betrag)]);
    if (schulden > 0) zeile("erwSchulden", auf(schulden));
    const auflagen = summe(d.abzuege.filter((a) => a.formular === "vermaechtnis").map((a) => a.betrag));
    if (auflagen > 0) zeile("erwAuflage", auf(auflagen));
    if (d.erbfallkosten && d.erbfallkosten.nachgewiesen > 0) zeile("erwErbfallkosten", auf(d.erbfallkosten.nachgewiesen));
    if (hausrat > 0) zeile("erwHausrat", ab(hausrat));
    if (andere > 0) zeile("erwGegenstaende", ab(andere));
  } else {
    vermoegen("Grundstuecke", ab(summe(immobilien.map((i) => i.wertCent)) + auslandswert(false)), "Dazu die Anzahl der Grundstücke");
    vermoegen("GrundstueckeDritt", ab(auslandswert(true)), "Dazu die Lage");
    for (const z of VERMOEGENSZEILEN) {
      const betrag = ab(summe(d.positionen.filter((p) => p.formular === z).map((p) => p.betrag)));
      if (betrag === 0) continue;
      if (z === "anderes") offen(`${mantel}Rechte`, d.positionen.filter((p) => p.formular === z).map((p) => p.was).join(", "), e === "miterbe" ? null : betrag, "Passende Zeile selbst suchen oder ein eigenes Blatt beilegen");
      else if (z === "vertrag" || z === "vermaechtnis") {
        zeile(z === "vertrag" ? "erwVertrag" : "erwVermaechtnis", betrag);
        if (z === "vermaechtnis" && !d.abzuege.some((a) => a.formular === "vermaechtnis")) zeile("erbVermaechtnis", null, VERMAECHTNISSE);
        if (z === "vertrag") zeile("erbAusserhalbNachlass", betrag, "Dazu dein Name und die Art des Anspruchs. Auch, was andere so bekommen haben");
      } else vermoegen(gross(z), betrag);
    }
    vermoegen("Hausrat", ab(hausrat));
    vermoegen("Gegenstaende", ab(andere));
  }
  for (const [i, v] of (d.ausland?.vermoegen ?? []).entries()) if (v.art === "anderes" && (schenkung || erbe)) offen(`${mantel}Rechte`, v.was, e === "miterbe" ? null : ab(imAusland[i]?.wertCent ?? 0), "Zeile je nach Art suchen, z. B. Bankguthaben oder Wertpapiere");

  if (erbe) {
    const aus = (z: Abzugszeile): Cent => summe(d.abzuege.filter((a) => a.formular === z).map((a) => a.betrag));
    vermoegen("Darlehen", auf(aus("darlehen") + summe(d.immobilien.flatMap((i) => i.schulden.map((s) => s.betrag))) + summe(imAusland.map((i) => i.lastenCent))), `Mit den Schulden der Immobilien. Ist etwas davon kein Darlehen, gehört es in Zeile ${nr("erbSonstige")}`);
    vermoegen("Steuerschuld", auf(aus("steuerschuld")));
    vermoegen("Sonstige", auf(aus("sonstige")));
    if (e === "miterbe" && aus("vermaechtnis") > 0) zeile("erbVermaechtnis", null, VERMAECHTNISSE);
    else vermoegen("Vermaechtnis", auf(aus("vermaechtnis")));
    vermoegen("Pflichtteil", auf(aus("pflichtteil")));
    const pauschbetrag = alsText(ladeWissen("schenkung", jahrVon(d.am)).wert("erbfallkostenPauschale"));
    if (d.erbfallkosten && d.erbfallkosten.nachgewiesen > d.erbfallkosten.pauschale) zeile("erbErbfallkosten", null, `Kosten aller Erben zusammen, nur wenn sie über ${pauschbetrag} liegen. Grabpflege nur für ein Jahr`);
    hinweise.push(`Erbfallkosten: Der Vordruck nennt noch den alten Pauschbetrag. Es gelten ${pauschbetrag} (§ 10 Abs. 5 Nr. 3 ErbStG). Liegen alle Kosten zusammen nicht darüber, lass die Zeilen ab ${nr("erbErbfallkosten")} dafür leer. Das Finanzamt zieht den Pauschbetrag von selbst ab.`);
    zeile("erbSchenkungen", null, "Alle Geschenke des Verstorbenen mit Wert und Tag, auch an andere Personen");
  }
  if (schenkung) {
    for (const [z, schluessel] of [["nebenkosten", "schNebenkosten"], ["steuerberatung", "schSteuerberatung"]] as const) {
      const betrag = summe(d.abzuege.filter((a) => a.formular === z).map((a) => a.betrag));
      if (betrag > 0) zeile(schluessel, auf(betrag));
    }
  }

  zeile(`${person}Schenkungen`, null, d.fruehere.length > 0 ? null : "Nur, wenn es auch vor mehr als zehn Jahren keine gab", d.fruehere.length > 0 ? "ja" : "nein");
  for (const f of d.fruehere) zeile(`${person}Schenkung`, ab(f.wert), `Vom ${tagAlsText(f.am)}. Dazu die Art und das Finanzamt mit Steuernummer`);

  for (const p of d.positionen) if (p.steuerfrei) zeile(`${person}Antraege`, null, `${p.was}, ${alsText(p.betrag)}: ${GESCHENK_BEFREIUNGEN[p.steuerfrei]}`);
  if (d.pflege) zeile(`${person}Antraege`, null, "Freibetrag für Pflege nach § 13 Abs. 1 Nr. 9 ErbStG, mit Art, Dauer und Nachweisen");

  if (schenkung) gegenleistungen(d, immobilien, imAusland, zeile, offen);
  else for (const i of d.immobilien) if (i.nutzungsrecht && !i.nutzungsrecht.imWertEnthalten) offen(erbe ? "erbVermaechtnis" : "erwAuflage", `Nutzungsrecht an: ${i.was}`, null, "Hat der Verstorbene es angeordnet, gehört es zu den Vermächtnissen. Sonst beim Finanzamt fragen");

  if (!schenkung && d.steuerUebernahme) hinweise.push("Dass jemand anderes die Steuer zahlen soll, steht in keiner dieser Zeilen. Schreib es auf ein eigenes Blatt und leg das Testament dazu.");
  if (e === "miterbe") hinweise.push("Der Mantelbogen zeigt den ganzen Nachlass. Die Erben können ihn gemeinsam abgeben. Jeder Erbe braucht dazu eine eigene Anlage Erwerber.");
  if (!schenkung && !erbe) hinweise.push(`Den Mantelbogen mit dem ganzen Nachlass füllen in der Regel die Erben aus. Kommt dein Erwerb aus mehreren Gründen, z. B. Vermächtnis und Versicherung, gehört jeder Teil in seine eigene Zeile, ${nr("erwVermaechtnis")} bis ${nr("erwSonstigerErwerb")}. Das teilt das Programm nicht auf.`);
  if (erbe && d.immobilien.some((i) => i.schulden.length > 0)) hinweise.push(`Gehören Schulden zu einem bestimmten Gegenstand, fragt die Erbschaftsteuererklärung danach in Zeile ${nr("erbPflichtteil")}a.`);
  hinweise.push(
    "Trag nur volle Euro ein. Die Beträge hier sind schon zu deinen Gunsten gerundet. Freibeträge ziehst du nirgends selbst ab, das macht das Finanzamt.",
    "Namen, Anschriften, Nummern und alle Felder mit „nein“ füllst du selbst aus. Die Zeilen sind an den Vordrucken aus Bayern und Niedersachsen geprüft. Schickt dein Finanzamt einen anderen Vordruck, z. B. die vereinfachte Erklärung, zählen nur die Beträge.",
  );
  const reihe = [mantel, person, "geg"].map((p) => wissen.zeile({ sch: "schAntraege", erb: "erbVermaechtnis", erw: "erwAntraege", geg: "gegSchuld" }[p] ?? "").formular);
  const stelle = (x: SchenkungEintrag): number => reihe.indexOf(x.vordruck) * 1000 + (x.zeile ?? 999);
  return { eintraege: eintraege.sort((a, b) => stelle(a) - stelle(b)), anlagen: anlagen(d, imAusland), hinweise };
}

function gegenleistungen(d: Schenkungsdatei, immobilien: readonly Immobilienergebnis[], imAusland: readonly Immobilienergebnis[], zeile: (s: string, c: Cent | null, e?: string | null) => void, offen: (v: string, was: string, c: Cent | null, e: string) => void): void {
  const teile: { art: "Schuld" | "Leistung" | "Nutzung"; gruppe: Gruppe | "Gesamt" | null; was: string; cent: Cent }[] = [];
  const jahreswerte: string[] = [];
  for (const [n, i] of d.immobilien.entries()) {
    const schulden = summe(i.schulden.map((s) => s.betrag));
    if (schulden > 0) teile.push({ art: "Schuld", gruppe: gruppe(i), was: i.was, cent: schulden });
    if (i.nutzungsrecht && !i.nutzungsrecht.imWertEnthalten) {
      teile.push({ art: "Nutzung", gruppe: gruppe(i), was: i.was, cent: (immobilien[n]?.lastenCent ?? 0) - schulden });
      jahreswerte.push(`Jahreswert für ${i.was}: ${alsText(jahreswertAnteil(i.nutzungsrecht, i, d.am))}`);
      zeile("gegFlaechen", null, `${i.was}: beide Flächen in Quadratmetern`);
    }
  }
  for (const i of imAusland) if (i.lastenCent > 0) teile.push({ art: "Schuld", gruppe: i.befreitCent > 0 ? "Vermietet" : "Einzeln", was: i.was, cent: i.lastenCent });
  for (const a of d.abzuege) {
    if (a.formular === "schuld" || a.formular === "gegenleistung") teile.push({ art: a.formular === "schuld" ? "Schuld" : "Leistung", gruppe: a.art === "position" ? "Einzeln" : "Gesamt", was: a.was, cent: a.betrag });
  }
  for (const art of ["Schuld", "Leistung", "Nutzung"] as const) {
    const von = teile.filter((t) => t.art === art);
    if (von.length === 0) continue;
    zeile(`geg${art}`, auf(summe(von.map((t) => t.cent))), art === "Nutzung" ? jahreswerte.join(". ") : "Dazu Name und Anschrift des Gläubigers oder Berechtigten");
    for (const g of ["Vermietet", "Familienheim", "Einzeln", "Gesamt"] as const) {
      const betrag = summe(von.filter((t) => t.gruppe === g).map((t) => t.cent));
      if (betrag > 0) zeile(`geg${art}${g}`, auf(betrag));
    }
    for (const t of von.filter((x) => x.gruppe === null)) offen(`geg${art}`, `Davon für: ${t.was}`, auf(t.cent), "Auf Familienheim, vermieteten und übrigen Teil aufteilen. Das rechnet das Programm nicht");
  }
}

function anlagen(d: Schenkungsdatei, imAusland: readonly Immobilienergebnis[]): string[] {
  const schenkung = d.art === "schenkung";
  return [
    ...(schenkung ? [] : ["Anlage Erwerber, eine je Person"]),
    ...(schenkung && (d.immobilien.some((i) => i.schulden.length > 0 || (i.nutzungsrecht && !i.nutzungsrecht.imWertEnthalten)) || imAusland.some((i) => i.lastenCent > 0) || d.abzuege.some((a) => a.formular === "schuld" || a.formular === "gegenleistung")) ? ["Anlage Gegenleistungen und Auflagen"] : []),
    ...(d.immobilien.length > 0 ? ["Anlage Angaben zu Bedarfswerten. Ihre Zeilen nennt das Programm nicht"] : []),
    ...(d.immobilien.some((i) => i.familienheim) ? ["Anlage Steuerbefreiung Familienheim. Ihre Zeilen nennt das Programm nicht"] : []),
    ...(d.immobilien.some((i) => (i.flaechen?.vermietet ?? 0) > 0) || imAusland.some((i) => i.befreitCent > 0) ? ["Anlage Steuerbefreiung für zu Wohnzwecken vermietete Grundstücke. Ihre Zeilen nennt das Programm nicht"] : []),
  ];
}

export function erklaerungsquellen(d: Schenkungsdatei): Quelle[] {
  if (!d.erklaerung) return [];
  const passt = d.art === "schenkung" ? /Schenkung|Gegenleistungen/ : /Erbschaft|Erwerber/;
  return Object.entries(ladeWissen(THEMA, jahrVon(d.am)).datei.quellen).filter(([id]) => passt.test(id)).map(([, q]) => q);
}
