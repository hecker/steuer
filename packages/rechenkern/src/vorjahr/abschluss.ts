import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsEingabe, alsText, summe } from "../gemeinsam/geld.ts";
import { type Quelle, ladeWissen } from "../gemeinsam/wissen.ts";
import { GMBH_KONTEN, SALDENKONTEN } from "../gmbh/konten.ts";
import { kontenplan } from "../holding/konten.ts";
import { NICHT_EINGEFORDERT, NUR_NEGATIV, einlagenstand, pruefeStand } from "../holding/einlagen.ts";
import { ugRegelnGelten, ugRuecklage } from "../holding/steuern.ts";
import {
  type AltesKonto, type Bilanzseite, EINZELWERTE, type Einzelwertname, type Fundstelle, VORJAHR_ABSCHLUSS_NICHT_UNTERSTUETZT, type Vorjahresabschluss, type Ziel,
} from "./format.ts";

export interface Zielkonto { seite: Bilanzseite; /** Buchstabe und römische Zahl nach § 266 HGB */ posten: string; /** null: Name kommt aus dem alten Abschluss */ name: string | null }
export interface Pruefung { was: string; linksCent: Cent; rechtsCent: Cent }
export interface UebernommenesKonto { ziel: string; name: string; posten: string; betragCent: Cent; herkunft: { konto: string; name: string; betragCent: Cent; quelle: Fundstelle }[] }
export interface UebernommenerWert { feld: string; name: string; wert: string; quellen: Fundstelle[]; /** Nur bei 0 ohne Fundstelle */ grund: string | null }

export interface Vorjahresuebernahme {
  art: "vorjahr-abschluss";
  vonJahr: number;
  nachJahr: number;
  firma: string;
  fuer: Ziel;
  pruefungen: Pruefung[];
  konten: UebernommenesKonto[];
  werte: UebernommenerWert[];
  /** Abschnitt „vorjahr“ für die Datei des neuen Jahres. Was offen ist, fehlt darin. */
  vorjahr: Record<string, unknown>;
  offen: string[];
  hinweise: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

const grob = (posten: string): string => posten.replace(/\.\d+$/, "");

/** Nummernkreise der Holding, deren Konten erst mit Beteiligungen und Darlehen entstehen */
const HOLDING_BEREICHE: readonly (readonly [RegExp, Bilanzseite, string])[] = [
  [/^10[1-9]\d$/, "aktiva", "A.III"], [/^11[1-9]\d$/, "aktiva", "A.III"], [/^130\d$/, "aktiva", "B.II"], [/^230\d$/, "passiva", "C"], [/^25[1-9]\d$/, "passiva", "C"],
];

export function zielkonto(fuer: Ziel, nummer: string): Zielkonto | null {
  const fest = fuer === "gmbh" ? (SALDENKONTEN.has(nummer) ? GMBH_KONTEN.get(nummer) : undefined) : kontenplan({ beteiligungen: [], darlehen: [], vorgaenge: [], depot: { wertpapiere: [], bewegungen: [] } }).get(nummer);
  if (fest && nummer !== "2040" && (fest.art === "aktiv" || fest.art === "passiv")) return { seite: fest.art === "aktiv" ? "aktiva" : "passiva", posten: grob(fest.posten), name: fest.name };
  const bereich = fuer === "holding" ? HOLDING_BEREICHE.find(([muster]) => muster.test(nummer)) : undefined;
  return bereich ? { seite: bereich[1], posten: bereich[2], name: null } : null;
}

/** Ein verkürzter Posten wie „A“ umfasst auch „A.IV“ (§ 266 Abs. 1 HGB). */
const passt = (gedruckt: string, ziel: string): boolean => ziel === gedruckt || ziel.startsWith(`${gedruckt}.`);

const LISTE = { gmbh: "docs/abschlussdatei.md", holding: "docs/holdingdatei.md" } as const;
const DATEI = { gmbh: "Abschlussdatei", holding: "Holdingdatei" } as const;

function pruefeKonten(v: Vorjahresabschluss, fehler: string[]): Map<string, AltesKonto[]> {
  const nachZiel = new Map<string, AltesKonto[]>();
  for (const seite of ["aktiva", "passiva"] as const) for (const zeile of v.bilanz[seite].zeilen) {
    for (const k of zeile.konten) {
      const ziel = zielkonto(v.fuer, k.ziel);
      const wo = `Konto ${k.konto} „${k.name}“`;
      if (!ziel) fehler.push(`${wo}: Das Zielkonto ${k.ziel} gibt es nicht. Die Liste steht in ${LISTE[v.fuer]}. Passt keines, wird der Fall nicht unterstützt.`);
      else if (ziel.seite !== seite) fehler.push(`${wo}: Es steht bei ${seite === "aktiva" ? "Aktiva" : "Passiva"}, das Zielkonto ${k.ziel} gehört auf die andere Seite.`);
      else if (!passt(zeile.posten, ziel.posten)) fehler.push(`${wo}: Es steht im Posten ${zeile.posten} „${zeile.text}“, das Zielkonto ${k.ziel} gehört zu ${ziel.posten}.`);
      nachZiel.set(k.ziel, [...(nachZiel.get(k.ziel) ?? []), k]);
    }
    if (zeile.konten.length === 0 && zeile.betrag !== 0) fehler.push(`„${zeile.text}“: Die Konten fehlen. Sie stehen im Kontennachweis oder in der Summen- und Saldenliste.`);
  }
  for (const [ziel, konten] of nachZiel) {
    const saldo = summe(konten.map((k) => k.betrag));
    if (saldo < 0 && ziel !== "2020" && ziel !== "2030" && ziel !== NICHT_EINGEFORDERT) fehler.push(`Konto ${ziel}: Der Saldo wäre ${alsText(saldo)}. Negativ sind nur Verluste auf 2020 und 2030 und nicht eingefordertes Stammkapital auf 2005.`);
    if (saldo > 0 && ziel === NICHT_EINGEFORDERT) fehler.push(NUR_NEGATIV);
  }
  return nachZiel;
}

/** Diese Salden prüft `gmbh` gegen die einzelnen Einträge der Buchungsdatei. Anlagegüter stehen in einer eigenen Zeile. */
const EINZELN_BUCHEN = ["1110", "1200", "1310", "1320", "1330", "2200", "2210", "2420", "2430"] as const;

function offeneListen(v: Vorjahresabschluss, hat: (...ziele: string[]) => boolean, gibtBereich: (muster: RegExp) => boolean): string[] {
  const n = v.jahr + 1;
  const einzeln = EINZELN_BUCHEN.filter((k) => hat(k));
  const kapital = [
    "„stammkapitalLautVertrag“: das ganze Stammkapital aus Gesellschaftsvertrag oder Handelsregister. Nicht von Konto 2000 abschreiben.",
    ...(hat("1350", NICHT_EINGEFORDERT) ? [`„einlagen“: Was haben die Gesellschafter ${n} vom offenen Stammkapital eingefordert und gezahlt? Der Abschnitt steht neben „vorjahr“.`] : []),
  ];
  if (v.fuer === "gmbh") {
    return [
      ...kapital,
      ...(hat("1600", "2600") ? ["„abgegrenzt“: je Rechnung auf 1600 und 2600 Text, Art, Betrag, Beginn und Ende des Zeitraums."] : ["„abgegrenzt“: Auf 1600 und 2600 steht nichts. Trag [] ein."]),
      ...(hat("1400", "1410", "1420", "2100", "2120", "2130") ? ["„steuernErledigt“: Sind alle Bescheide für frühere Jahre da und bezahlt?"] : []),
      ...(hat("2110") ? ["„rueckstellungen“: je Rückstellung auf 2110 ein Eintrag. Die Beträge unter „vorjahr“ ergeben zusammen den Saldo."] : []),
      ...(hat("1300", "2300", "2320", "2350") ? ["„darlehen“: je Darlehen und Kaution auf 1300, 2300, 2320 und 2350 ein Eintrag."] : []),
      ...(hat("1010", "1015", "1020", "1030") ? [`Anlagegüter: jedes mit Restwert in die Buchungsdatei ${n}, mit „buchwertVorjahr“ aus dem Anlagenverzeichnis.`] : []),
      ...(einzeln.length > 0 ? [`Offene Rechnungen, Anzahlungen, Guthaben und Löhne vom 31.12.${v.jahr} (${einzeln.join(", ")}): einzeln in die Buchungsdatei ${n}.`] : []),
    ];
  }
  return [
    ...kapital,
    "„feststellung“: Tag des Beschlusses über den Vorjahresabschluss, oder null.",
    ...(gibtBereich(/^10/) ? ["„beteiligungen“: je Konto 1010 bis 1099 ein Eintrag mit Anteil in Prozent."] : []),
    ...(hat("1700", "1710", "1720", "1730", "1740") ? ["„depot“: je Wertpapier ein Eintrag mit Menge, Anschaffungskosten und den Werten aus Handelsbilanz und Steuerbilanz."] : []),
    ...(gibtBereich(/^(11|130|230)/) ? ["„darlehen“: je Darlehen ein Eintrag mit Zins und offenen Zinsen vom Jahresbeginn."] : []),
  ];
}

/** Überträgt einen fremden Abschluss in den Abschnitt „vorjahr“. Was nicht aufgeht, bricht ab. */
export function uebernehmeAbschluss(v: Vorjahresabschluss): Vorjahresuebernahme {
  const nachJahr = v.jahr + 1;
  const wissen = ladeWissen("vorjahr", nachJahr);
  const erlaubt = wissen.wert("bilanzidentitaet");
  const fehler: string[] = [];
  const pruefungen: Pruefung[] = [];
  const pruefe = (was: string, linksCent: Cent, rechtsCent: Cent, sonst: string): void => {
    pruefungen.push({ was, linksCent, rechtsCent });
    const unterschied = Math.abs(linksCent - rechtsCent);
    if (unterschied > erlaubt) fehler.push(`${was}: ${alsText(linksCent)} gegen ${alsText(rechtsCent)}, Unterschied ${alsText(unterschied)}. ${sonst}`);
  };

  const { aktiva, passiva } = v.bilanz;
  const posten = (seite: Bilanzseite): Cent => summe(v.bilanz[seite].zeilen.map((z) => z.betrag));
  for (const seite of ["aktiva", "passiva"] as const) for (const z of v.bilanz[seite].zeilen) {
    if (z.konten.length > 0) pruefe(`Konten in „${z.text}“ und Posten`, summe(z.konten.map((k) => k.betrag)), z.betrag, "Es fehlt ein Konto, oder ein Betrag ist falsch übertragen.");
  }
  pruefe("Posten der Aktiva und gedruckte Summe", posten("aktiva"), aktiva.summe.betrag, "Es fehlt ein Posten, oder ein Betrag ist falsch übertragen.");
  pruefe("Posten der Passiva und gedruckte Summe", posten("passiva"), passiva.summe.betrag, "Es fehlt ein Posten, oder ein Betrag ist falsch übertragen.");
  pruefe("Summe Aktiva und Summe Passiva", aktiva.summe.betrag, passiva.summe.betrag, "Eine Bilanz hat auf beiden Seiten dieselbe Summe.");
  const nachZiel = pruefeKonten(v, fehler);
  const saldo = (ziel: string): Cent => summe((nachZiel.get(ziel) ?? []).map((k) => k.betrag));

  const arten = new Set(v.guv.map((g) => g.art));
  if (v.guv.length === 0) fehler.push("„guv“ ist leer. Ohne Gewinn- und Verlustrechnung lässt sich das Jahresergebnis nicht prüfen.");
  if (arten.has("umsatz") && arten.has("rohergebnis")) fehler.push("„guv“: „umsatz“ und „rohergebnis“ schließen sich aus. Im Rohergebnis steckt der Umsatz schon (§ 276 HGB).");
  pruefe("Erträge minus Aufwendungen und gedrucktes Jahresergebnis", summe(v.guv.map((g) => (g.art === "aufwand" ? -g.betrag : g.betrag))), v.jahresergebnis.betrag, "Aufwendungen trägst du ohne Minus ein. Zwischensummen gehören nicht in die Liste.");
  const einstellung = v.einstellungRuecklage?.betrag ?? 0;
  pruefe(`Jahresergebnis${einstellung > 0 ? " ohne Einstellung in die Rücklage" : ""} und Konto 2030`, v.jahresergebnis.betrag - einstellung, saldo("2030"), "Auf 2030 gehört das Ergebnis dieses einen Jahres, auf 2020 alles aus früheren Jahren. Gab es eine Ausschüttung im selben Jahr, wird der Fall nicht unterstützt.");

  const stammkapital = saldo("2000");
  const mindestens = ladeWissen("jahresabschluss", nachJahr).wert("mindeststammkapital");
  if (stammkapital <= 0) fehler.push("Konto 2000 (Stammkapital) fehlt.");
  else if (v.rechtsform === "gmbh" && stammkapital < mindestens) fehler.push(`Das Stammkapital beträgt ${alsText(stammkapital)}. Eine GmbH hat mindestens ${alsText(mindestens)} (§ 5 Abs. 1 GmbHG). Auf 2000 gehört der Betrag laut Vertrag. Was davon noch offen ist, steht auf 1350 oder mit Minus auf 2005.`);
  else fehler.push(...pruefeStand(einlagenstand(saldo), v.rechtsform, nachJahr, false));
  const eigenkapital = summe(["2000", NICHT_EINGEFORDERT, "2010", "2015", "2020", "2030"].map(saldo));
  if (eigenkapital < 0) fehler.push(`Das Eigenkapital ist negativ (${alsText(eigenkapital)}). Eine überschuldete Gesellschaft wird nicht unterstützt. Lass dich sofort rechtlich beraten.`);
  if (einstellung > saldo("2015")) fehler.push("„einstellungRuecklage“ ist höher als Konto 2015. Die Rücklage muss darin enthalten sein.");
  if (einstellung > 0 && v.rechtsform === "gmbh") fehler.push("„einstellungRuecklage“ gibt es nur bei einer UG.");
  const verbraucht = v.weitere.abgrenzungNurHandelsbilanz?.wert ?? 0;
  if (verbraucht > saldo("1600")) fehler.push("„abgrenzungNurHandelsbilanz“ ist höher als Konto 1600.");
  if (fehler.length > 0) throw new SteuernFehler(fehler);

  const hinweise: string[] = [];
  if (ugRegelnGelten(v.rechtsform, stammkapital, nachJahr)) {
    const noetig = ugRuecklage(v.jahresergebnis.betrag, Math.max(-saldo("2020"), 0), nachJahr);
    if (einstellung < noetig) hinweise.push(`UG: Aus dem Ergebnis ${v.jahr} gehören ${alsText(noetig)} in die gesetzliche Rücklage (§ 5a Abs. 3 GmbHG), eingestellt sind ${alsText(einstellung)}. Klär das, bevor du weiterrechnest. Das Programm ändert den alten Abschluss nicht.`);
  }
  const ohneVortrag = (["verlustvortragKoerperschaftsteuer", "verlustvortragGewerbesteuer"] as const).filter((n) => v.weitere[n]?.wert === 0 && v.weitere[n].grund !== null);
  if (v.jahresergebnis.betrag < 0 && ohneVortrag.length > 0) {
    hinweise.push(`${v.jahr} gab es einen Verlust von ${alsText(-v.jahresergebnis.betrag)}, bei ${ohneVortrag.map((n) => `„${n}“`).join(" und ")} steht aber 0. Stimmt die 0? Sieh im Bescheid zum 31.12.${v.jahr} nach. Ein vergessener Verlust kann Steuern kosten.`);
  }
  hinweise.push("Geh die Tabelle mit alten und neuen Konten selbst durch. Ein falsches Konto im richtigen Posten fällt keiner Prüfung auf.");

  const konten = [...nachZiel].filter(([ziel]) => saldo(ziel) !== 0).sort(([a], [b]) => a.localeCompare(b)).map(([ziel, alte]): UebernommenesKonto => {
    const z = zielkonto(v.fuer, ziel);
    return { ziel, name: z?.name ?? alte.map((k) => k.name).join(", "), posten: z?.posten ?? "", betragCent: saldo(ziel), herkunft: alte.map((k) => ({ konto: k.konto, name: k.name, betragCent: k.betrag, quelle: k.quelle })) };
  });

  const offen: string[] = [];
  const werte: UebernommenerWert[] = [];
  const vorjahr: Record<string, unknown> = { salden: Object.fromEntries(konten.map((k) => [k.ziel, alsEingabe(k.betragCent)])) };
  for (const name of Object.keys(EINZELWERTE) as Einzelwertname[]) {
    const w = v.weitere[name];
    if (w === undefined) continue;
    if (w === null) offen.push(`„${name}“: ${EINZELWERTE[name]}${/^(verlust|einlage)/.test(name) ? ", laut Bescheid über die Feststellung zum 31.12." + v.jahr : ""}.`);
    else {
      vorjahr[name] = name === "arbeitnehmer" ? w.wert : alsEingabe(w.wert);
      werte.push({ feld: name, name: EINZELWERTE[name], wert: name === "arbeitnehmer" ? String(w.wert) : alsText(w.wert), quellen: w.quelle ? [w.quelle] : [], grund: w.grund });
    }
  }
  if (arten.has("rohergebnis")) offen.push("„umsatz“: Der Abschluss zeigt nur ein Rohergebnis (§ 276 HGB). Den Umsatz nennt die Kontenliste oder deine alte Steuerberatung.");
  else if (v.fuer === "gmbh" && !arten.has("umsatz")) offen.push(`„umsatz“: In „guv“ steht keine Zeile mit „umsatz“. Steckt er in einer Zeile mit „ertrag“, ändere dort „art“. Gab es ${v.jahr} keinen, trag eine Zeile „umsatz“ mit 0,00 ein.`);
  else {
    const zeilen = v.guv.filter((g) => g.art === "umsatz");
    const umsatz = summe(zeilen.map((g) => g.betrag));
    if (umsatz < 0) throw new SteuernFehler(`Der Umsatz ist negativ (${alsText(umsatz)}). Bitte die Zeilen mit „umsatz“ prüfen.`);
    vorjahr["umsatz"] = alsEingabe(umsatz);
    werte.push({ feld: "umsatz", name: "Umsatz", wert: alsText(umsatz), quellen: zeilen.map((g) => g.quelle), grund: zeilen.length === 0 ? "In der Gewinn- und Verlustrechnung steht kein Umsatz" : null });
  }
  offen.push(...offeneListen(v, (...ziele) => ziele.some((z) => saldo(z) !== 0), (muster) => konten.some((k) => muster.test(k.ziel))));
  hinweise.push(`Der Abschnitt „vorjahr“ gehört in die ${DATEI[v.fuer]} ${nachJahr}. Was unter „Noch offen“ steht, ergänzt du dort. Nichts davon auf 0 setzen, nur weil es fehlt.`);

  return {
    art: "vorjahr-abschluss", vonJahr: v.jahr, nachJahr, firma: v.firma, fuer: v.fuer, pruefungen, konten, werte, vorjahr, offen, hinweise,
    quellen: Object.entries(wissen.datei.quellen).filter(([id]) => id !== "ao88" && id !== "estdv82b").map(([, q]) => q), nichtUnterstuetzt: VORJAHR_ABSCHLUSS_NICHT_UNTERSTUETZT,
  };
}
