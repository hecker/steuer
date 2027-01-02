/**
 * Ein Geldfluss zwischen dir und deinen Firmen steht an mehreren Stellen: in den Akten, in den Büchern des Zahlers und des Empfängers.
 * Fehlt er auf einer Seite, fehlt dort oft auch die Steuer. Deshalb stehen hier je Paar und Art die Jahressummen nebeneinander.
 * Einzelne Zahlungen ordnet das Programm nicht zu. Was nicht aufgeht, ist offen, bis der Mensch den Unterschied auf den Cent erklärt.
 */
import { ANLAGE_N_FORMAT } from "../anlage-n/format.ts";
import { leseAnlageN } from "../anlage-n/lesen.ts";
import { FORMAT as BUCHUNGEN_FORMAT } from "../buchungen/format.ts";
import { leseBuchhaltung } from "../buchungen/lesen.ts";
import { type Tag, jahrVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { type Abschlussangaben, GMBH_FORMAT } from "../gmbh/format.ts";
import { leseAbschlussangaben } from "../gmbh/lesen.ts";
import { berechneHolding } from "../holding/abschluss.ts";
import { HOLDING_FORMAT, type Holding } from "../holding/format.ts";
import { leseHolding } from "../holding/lesen.ts";
import { VERMIETUNG_FORMAT } from "../vermietung/format.ts";
import { leseVermietung } from "../vermietung/lesen.ts";
import { VERMIETUNGEN_FORMAT } from "../vermietung/objekte-format.ts";
import { leseVermietungen } from "../vermietung/objekte-lesen.ts";
import type { Akte, Erklaerungsart, Erklaerungsort } from "./format.ts";
import { type Zahlung, gleich, kern } from "./geldfluss.ts";
import type { Sammler } from "./steuersumme.ts";
import { abweichungText, jahreswechselText } from "./zahlungen.ts";

type Seite = "einnahme" | "ausgabe";
/** Ein Betrag aus den Büchern, wie er auf dem Kontoauszug steht, mit dem Text, in dem die andere Seite stehen kann */
interface Posten { cent: Cent; text: string; seite: Seite }

/** Alle Dateien dieser Art. null: Eine davon bricht ab, das steht schon bei der Steuer selbst als offen da. */
function liesAlle<T>(s: Sammler, akte: Akte, format: string, lese: (text: string) => T): T[] | null {
  try {
    return s.dateien(akte, format).map((d) => lese(s.text(d)));
  } catch (f) {
    if (f instanceof SteuernFehler) return null;
    throw f;
  }
}
/** Die einzige Datei dieser Art. Auch zwei stehen schon als offen da. */
function lies<T>(s: Sammler, akte: Akte, format: string, lese: (text: string) => T): T | null {
  const alle = liesAlle(s, akte, format, lese);
  return alle?.length === 1 ? alle[0]! : null;
}
export const holdingVon = (s: Sammler, akte: Akte): Holding | null => lies(s, akte, HOLDING_FORMAT, leseHolding);
export const abschlussVon = (s: Sammler, akte: Akte): Abschlussangaben | null => lies(s, akte, GMBH_FORMAT, leseAbschlussangaben);

/** Was in den Büchern einer Akte mit Geld zu tun hat, ohne Löhne. null: keine lesbaren Bücher */
function posten(s: Sammler, akte: Akte): Posten[] | null {
  if (akte.art === "person") {
    const vermietungen = [liesAlle(s, akte, VERMIETUNG_FORMAT, (text) => [leseVermietung(text)]), liesAlle(s, akte, VERMIETUNGEN_FORMAT, (text) => leseVermietungen(text).objekte.map((o) => o.angaben))];
    const objekte = vermietungen.flatMap((v) => v ?? []).flat();
    return objekte.length === 0 || vermietungen.includes(null) ? null : objekte.flatMap((o) => o.einnahmen.map((e) => ({ cent: e.betrag, text: e.text, seite: "einnahme" })));
  }
  const holding = holdingVon(s, akte);
  if (holding) {
    return holding.vorgaenge.flatMap((v): Posten[] => {
      if (v.art === "kosten" || v.art === "offene-rechnung-bezahlt") return [{ cent: v.betrag, text: v.text, seite: "ausgabe" }];
      if (v.art !== "zinszahlung") return [];
      const d = holding.darlehen.find((x) => x.konto === v.darlehen || x.name === v.darlehen);
      return [{ cent: v.betrag, text: `${v.text} ${d?.name ?? ""}`, seite: d?.art === "vom-gesellschafter" ? "ausgabe" : "einnahme" }];
    });
  }
  const buch = lies(s, akte, BUCHUNGEN_FORMAT, (text) => leseBuchhaltung(text).buchhaltung);
  // In der EÜR zählt nur, was im Jahr floss. In der Bilanz zählt auch, was noch offen ist.
  const zaehlt = (am: Tag | null): boolean => akte.art === "gesellschaft" || (am !== null && jahrVon(am) === s.plan.jahr);
  return buch === null ? null : buch.buchungen.flatMap((b): Posten[] => {
    // Die Vermietung gehört zur Person, nicht zum Betrieb.
    if (b.bereich === "vermietung") return [];
    if (b.art === "einnahme") return zaehlt(b.zahlungsdatum) ? [{ cent: b.netto + b.steuer, text: b.text, seite: "einnahme" }] : [];
    if ((b.art !== "ausgabe" && b.art !== "anlage") || (b.art === "ausgabe" && b.kategorie === "personal")) return [];
    const verkauf = b.art === "anlage" && b.abgang?.art === "verkauf" ? b.abgang : null;
    return [
      // Eine Anlage aus einem früheren Jahr steht jedes Jahr wieder in der Datei.
      ...(zaehlt(b.zahlungsdatum) && (b.art === "ausgabe" || jahrVon(b.zahlungsdatum ?? b.rechnungsdatum) >= s.plan.jahr) ? [{ cent: b.zahlbetrag ?? b.netto + b.steuer, text: b.art === "ausgabe" ? `${b.text} ${b.empfaenger ?? ""}` : b.text, seite: "ausgabe" as const }] : []),
      ...(verkauf && zaehlt(verkauf.zahlungsdatum) ? [{ cent: verkauf.netto + verkauf.steuer + verkauf.nichtSteuerbar, text: b.text, seite: "einnahme" as const }] : []),
    ];
  });
}

/** Löhne des Jahres ohne Sozialabgaben, egal wann bezahlt. null: keine lesbaren Bücher */
function loehne(s: Sammler, akte: Akte): Cent | null {
  const [buch, abschluss] = [lies(s, akte, BUCHUNGEN_FORMAT, (text) => leseBuchhaltung(text).buchhaltung), abschlussVon(s, akte)];
  if (!buch || !abschluss) return null;
  return summe(buch.buchungen.flatMap((b) => (b.art === "ausgabe" && b.kategorie === "personal" && jahrVon(b.leistungsdatum) === s.plan.jahr ? [b.netto] : []))) - abschluss.sozialabgaben;
}

const worte = (text: string): string => ` ${kern(text).replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
/** Welche Akten nennt der Text? „Nord Holding GmbH“ nennt nicht auch „Nord“. */
function genannt(text: string, namen: readonly string[]): string[] {
  const alle = namen.filter((n) => worte(text).includes(worte(n)));
  return alle.filter((n) => !alle.some((m) => m !== n && worte(m).length > worte(n).length && worte(m).includes(worte(n))));
}

const WAS: Readonly<Record<Exclude<Erklaerungsart, "miete">, string>> = { rechnung: "Rechnungen, Mieten und gezahlte Zinsen", gehalt: "Gehalt", zinsen: "Zinsen für das Jahr", darlehen: "Darlehen", sonstiges: "Sonstiges" };
type Werte = Readonly<Partial<Record<Erklaerungsort, { cent: Cent | null; name: string }>>>;
const FIRMENSTEUERN = "Körperschaftsteuer, Soli und Gewerbesteuer";

export function pruefeGegenseiten(s: Sammler): void {
  const { person, bild, jahr, sammlung: { akten, uebersicht } } = s.plan;
  const ich = new Set([person.name, ...bild.betriebe.map((b) => b.akte)]);
  const akteVon = (name: string): Akte | undefined => akten.find((a) => a.name === name);
  const firma = (name: string): boolean => akteVon(name)?.art === "gesellschaft";
  const laufend = (name: string): boolean => bild.firmen.some((f) => f.akte === name && f.art === "laufend");
  const selbst = (z: { von: string; an: string }): boolean => ich.has(z.von) && ich.has(z.an);
  const offen = (akte: string, grund: string, steuer = firma(akte) ? FIRMENSTEUERN : akte === person.name ? "Einkommensteuer" : "Einkommensteuer und Gewerbesteuer"): void => {
    if (!s.offen.some((o) => o.akte === akte && o.grund === grund)) s.offen.push({ akte, gruppe: firma(akte) ? "firmen" : "person", steuer, grund });
  };
  const frage = (text: string): void => { s.vorlaeufig.add(text); };
  const { abweichungen, ueberJahreswechsel } = uebersicht.zahlungen;

  for (const a of abweichungen) {
    if ((a.was === "art" || a.was === "betrag") && !selbst(a) && [a.gezahlt, a.bekommen].some((x) => x !== null && jahrVon(x.am) === jahr)) offen(a.an, abweichungText(a), "Zahlung mit zwei Angaben");
  }
  for (const z of ueberJahreswechsel) if (!selbst(z) && [z.gezahlt, z.bekommen].some((x) => jahrVon(x.am) === jahr)) frage(`${jahreswechselText(z)} Steht sie auf jeder Seite im richtigen Jahr?`);

  /** Jede Seite mit ihrem eigenen Tag. Trägt eine Seite nichts ein, gilt der Tag der anderen. */
  const fluesse = (akte: string, seite: Seite): Zahlung[] => {
    const richtung = seite === "ausgabe" ? "an" : "von";
    const eigene = (akteVon(akte)?.zahlungen ?? []).filter((z) => z.richtung === richtung).map((z): Zahlung => ({ von: seite === "ausgabe" ? akte : z.partner, an: seite === "ausgabe" ? z.partner : akte, art: z.art, am: z.am, betragCent: z.betrag }));
    const andere = abweichungen.flatMap(({ von, an, was, gezahlt, bekommen }): Zahlung[] => {
      const dort = seite === "ausgabe" ? (von === akte && gezahlt === null ? bekommen : null) : (an === akte && bekommen === null ? gezahlt : null);
      return was === "fehlt" && dort ? [{ von, an, ...dort }] : [];
    });
    return [...eigene, ...andere].filter((z) => jahrVon(z.am) === jahr && !selbst(z));
  };
  const alle = akten.flatMap((a) => fluesse(a.name, "ausgabe"));

  const erklaerungen = bild.erklaerungen.filter((e) => e.jahr === jahr);
  const benutzt = new Set<(typeof erklaerungen)[number]>();
  /** Stellt die Jahressummen nebeneinander. Was der Mensch an einer Stelle erklärt, wird dort abgezogen. Danach muss es auf den Cent passen. */
  function vergleiche(von: string, an: string, art: keyof typeof WAS, werte: Werte, passt: (rest: (wo: Erklaerungsort) => Cent | null) => boolean, zusatz = ""): void {
    const dazu = erklaerungen.filter((e) => e.von === von && e.an === an && (e.art === "miete" ? "rechnung" : e.art) === art && (werte[e.wo]?.cent ?? null) !== null);
    const stellen = Object.values(werte).filter((w) => w.cent !== null);
    if (dazu.length === 0 && stellen.every((w) => w.cent === 0)) return;
    for (const e of dazu) {
      benutzt.add(e);
      // „6.636,00 € fehlen in deiner Anlage N“ liest sich leichter als ein Minus vor dem Brutto.
      const ort = e.wo === "akten" ? "in den Akten" : werte[e.wo]!.name.replace(/^(brutto|Löhne ohne Sozialabgaben) /, "");
      s.erklaert.push(`${von} an ${an}, ${WAS[art]}: ${e.betragCent < 0 ? `${alsText(-e.betragCent)} fehlen ${ort}` : `${alsText(e.betragCent)} ${werte[e.wo]!.name}`}. Grund: ${e.grund}`);
    }
    const rest = (wo: Erklaerungsort): Cent | null => {
      const cent = werte[wo]?.cent ?? null;
      return cent === null ? null : cent - summe(dazu.filter((e) => e.wo === wo).map((e) => e.betragCent));
    };
    if (passt(rest)) return;
    const text = `${WAS[art]} ${jahr} von ${von} an ${an}: ${stellen.map((w) => `${alsText(w.cent!)} ${w.name}`).join(", ")}. ${dazu.length > 0 ? "Auch mit deiner Erklärung geht das nicht auf." : "Das passt nicht zusammen."}${zusatz}`;
    // Welche Seite falsch ist, weiß das Programm nicht.
    for (const akte of [von, an]) offen(akte, text);
  }

  // 1. Was es so nicht gibt oder was niemand einordnen kann
  for (const { von, an, art, betragCent } of alle) {
    const was = `Von ${von} an ${an} flossen ${alsText(betragCent)}, eingetragen als „${art}“.`;
    if (art === "entnahme" || (art === "einlage" && !firma(an))) offen(an, `${was} Aus einer GmbH oder UG gibt es keine Entnahme. War es Gehalt, Ausschüttung oder Darlehen?`);
    else if (art === "gehalt" && firma(an)) offen(an, `${was} Eine Firma bekommt kein Gehalt. War es eine Rechnung?`);
    else if ((art === "gehalt" || art === "ausschuettung") && akteVon(an)?.art === "betrieb") offen(an, `${was} Das bekommst du selbst, nicht dein Betrieb. Trag es in deiner eigenen Akte ein.`);
    else if (art === "ausschuettung" && !firma(von)) offen(an, `${was} Ausschütten kann nur eine GmbH oder UG.`);
    else if (art === "ausschuettung" && laufend(an)) offen(an, `${was} Dividenden rechnet „gmbh“ nicht.`);
    else if (art === "rechnung" && an === person.name) offen(an, `${was} Zu welcher Tätigkeit gehört sie? Gehört sie zu einem Betrieb, trag sie in dessen Akte ein. Hast du nur Auslagen zurückbekommen, nimm „sonstiges“.`);
    else if (art === "einlage") {
      const [h, a] = [holdingVon(s, akteVon(an)!), abschlussVon(s, akteVon(an)!)];
      if ((h && !h.gruendung && !h.einlagen && !h.vorgaenge.some((v) => v.art === "einlage")) || (a && !a.gruendung && !a.einlagen)) offen(an, `${was} In der ${h ? "Holdingdatei" : "Abschlussdatei"} steht keine Einlage. Was stimmt?`);
    }
  }

  leistungen();
  darlehen();
  gehalt();
  for (const e of erklaerungen) if (!benutzt.has(e)) offen(akteVon(e.an) ? e.an : person.name, `Die Erklärung über ${alsText(e.betragCent)} („${e.grund}“) passt zu keinem Unterschied. Prüf „von“, „an“, „art“ und „wo“.`);

  /** 2. Rechnungen, Mieten und gezahlte Zinsen zusammen, denn in den Büchern ist die Art nicht sicher zu erkennen. Dazu alles, was niemand eingeordnet hat. */
  function leistungen(): void {
    const buecher = new Map(akten.map((a) => [a.name, a === person && !bild.einkuenfte.includes("vermietung") ? null : posten(s, a)]));
    const namen = akten.map((a) => a.name);
    const gebucht = (akte: string, seite: Seite, anderer: string): Cent | null => {
      const buch = buecher.get(akte) ?? null;
      // Was die Person privat bezahlt, steht in keiner Datei.
      if (buch === null || (akte === person.name && seite === "ausgabe")) return null;
      // Heißt die GmbH wie du („Kim Muster GmbH“), nennt ihr eigener Name in ihren Büchern nicht dich.
      const ohneSich = (text: string): string => (worte(akte).includes(worte(anderer)) ? worte(text).replaceAll(worte(akte), " ") : text);
      return summe(buch.filter((p) => p.seite === seite && genannt(ohneSich(p.text), namen.filter((n) => n !== akte)).includes(anderer)).map((p) => p.cent));
    };
    for (const von of namen) for (const an of namen) {
      if (von === an || selbst({ von, an })) continue;
      const geflossen = (akte: string, seite: Seite, ...arten: string[]): Cent => summe(fluesse(akte, seite).filter((z) => z.von === von && z.an === an && arten.includes(z.art)).map((z) => z.betragCent));
      const [ab, ein] = [geflossen(von, "ausgabe", "rechnung", "miete", "zinsen"), geflossen(an, "einnahme", "rechnung", "miete", "zinsen")];
      vergleiche(von, an, "rechnung", {
        akten: { cent: ab, name: ab === ein ? "laut Akten" : `laut Akte des Zahlers (beim Empfänger ${alsText(ein)})` }, zahler: { cent: gebucht(von, "ausgabe", an), name: `in den Büchern von ${von}` }, empfaenger: { cent: gebucht(an, "einnahme", von), name: an === person.name ? "in deiner Vermietungsdatei" : `in den Büchern von ${an}` },
      }, (rest) => [[rest("zahler"), rest("akten")!], [rest("empfaenger"), rest("akten")! - ab + ein]].every(([buch, akte]) => buch === null || buch === akte), " In den Büchern zählt nur, was die andere Seite im Text nennt.");
      vergleiche(von, an, "sonstiges", { akten: { cent: geflossen(von, "ausgabe", "sonstiges"), name: "laut Akten" } }, (rest) => rest("akten") === 0, " Wofür war das? War es Gehalt, Gewinn, Miete oder Zinsen, fehlt Steuer.");
    }
  }

  /** Zinsen aus Darlehen, die eine Holding gegeben hat, für das ganze Jahr */
  function zinsertrag(akte: Akte): Cent | null {
    const ergebnis = lies(s, akte, HOLDING_FORMAT, (text) => berechneHolding(leseHolding(text)));
    return ergebnis === null ? null : 0 - (ergebnis.saldenliste.find((k) => k.konto === "3200")?.saldoCent ?? 0);
  }

  /** 3. Darlehen: Gibt es eines, gehört es ins Gesamtbild. Daran hängt, ob nach Zinsen gefragt wird und ob „gmbh“ abbricht. */
  function darlehen(): void {
    const steht = (von: string, an: string): boolean => bild.darlehen.some((d) => d.von === von && d.an === an);
    const melde = (von: string, an: string, woher: string): void => offen(von, `${woher}, im Gesamtbild fehlt unter „darlehen“ der Eintrag von ${von} an ${an}. Gibt es dafür Zinsen?`, "Steuer auf Zinsen aus dem Darlehen");
    for (const z of alle) {
      const [von, an] = z.art === "darlehen" ? [z.von, z.an] : [z.an, z.von];
      if ((z.art === "darlehen" || z.art === "darlehen-rueckzahlung" || (z.art === "zinsen" && laufend(von))) && !steht(von, an)) melde(von, an, `In den Akten steht „${z.art}“`);
      if (z.art === "zinsen" && firma(von) && bild.darlehen.some((d) => d.von === von && d.an === an && !d.zinsen)) offen(von, `Von ${an} kamen Zinsen, im Gesamtbild steht das Darlehen ohne Zinsen. Was stimmt?`);
    }
    for (const { akte: name } of bild.firmen) {
      const akte = akteVon(name);
      if (!akte) continue;
      const [h, a] = [holdingVon(s, akte), abschlussVon(s, akte)];
      const [geliehen, verliehen] = [bild.darlehen.filter((d) => d.an === name), bild.darlehen.filter((d) => d.von === name)];
      if (h) {
        const art = (...arten: string[]) => h.darlehen.filter((d) => arten.includes(d.art));
        const [vom, an, andere] = [art("vom-gesellschafter"), art("an-gesellschafter"), art("darlehen", "wandeldarlehen", "safe")];
        const fremd = (d: { gesellschafter: string | null }): boolean => d.gesellschafter !== null && !gleich(d.gesellschafter, person.name);
        if (vom.some((d) => !fremd(d)) && !steht(person.name, name)) melde(person.name, name, "In der Holdingdatei steht ein Darlehen von dir");
        if (an.some((d) => !fremd(d)) && !steht(name, person.name)) melde(name, person.name, "In der Holdingdatei steht ein Darlehen an dich");
        for (const f of bild.firmen) if (f.akte !== name && !steht(name, f.akte) && andere.some((d) => genannt(d.name, bild.firmen.map((x) => x.akte)).includes(f.akte))) melde(name, f.akte, "In der Holdingdatei steht ein Darlehen");
        for (const d of [...geliehen, ...verliehen]) {
          const dort = d.an === name ? vom : d.an === person.name ? an : andere;
          if (dort.length === 0) offen(name, `Im Gesamtbild steht ein Darlehen von ${d.von} an ${d.an}, in der Holdingdatei nicht. Was stimmt?`);
          else if (d.zinsen !== dort.some((x) => x.zinssatz > 0)) offen(name, `Darlehen von ${d.von} an ${d.an}: im Gesamtbild ${d.zinsen ? "mit" : "ohne"} Zinsen, in der Holdingdatei ${d.zinsen ? "ohne" : "mit"}. Was stimmt?`);
        }
      }
      if (a) {
        const stand = (d: (typeof a.darlehen)[number]): Cent => Math.max(d.vorjahr, d.jahresende, summe((d.bewegungen ?? []).map((b) => Math.max(b.betrag, 0))));
        const vom = a.darlehen.filter((d) => d.art === "gesellschafter" && (stand(d) !== 0 || (d.zinsen ?? 0) !== 0));
        // Ein Darlehen von jemandem ohne eigene Akte ändert nichts an deiner Steuer. Sind zwei gleich hoch, zählt das mit dem Namen im Text.
        for (const e of erklaerungen.filter((x) => x.art === "darlehen" && x.an === name)) {
          const gleichHoch = vom.filter((d) => stand(d) === e.betragCent);
          const treffer = (d: (typeof vom)[number]): number => worte(e.von).trim().split(" ").filter((w) => worte(d.name).includes(` ${w} `)).length;
          const d = gleichHoch.sort((x, y) => treffer(y) - treffer(x))[0];
          if (!d) continue;
          vom.splice(vom.indexOf(d), 1);
          benutzt.add(e);
          s.erklaert.push(`${e.von} an ${name}, Darlehen „${d.name}“: ${alsText(e.betragCent)}. Grund: ${e.grund}`);
        }
        // Ein Wandeldarlehen kommt von jemandem, der noch kein Gesellschafter ist. Seine Zinsen stehen in der Abschlussdatei nicht getrennt.
        const wandel = a.darlehen.some((d) => d.art === "wandeldarlehen" && stand(d) !== 0);
        const zinsen = summe(vom.map((d) => d.zinsen ?? 0));
        const mitZinsen = geliehen.filter((d) => d.zinsen);
        if (vom.length > 0 && geliehen.length === 0) offen(name, `In der Abschlussdatei ${vom.length === 1 ? "steht ein Darlehen" : "stehen Darlehen"} von Gesellschaftern: ${vom.map((d) => `„${d.name}“, ${alsText(stand(d))}`).join("; ")}. Im Gesamtbild fehlt das unter „darlehen“. Wer hat es gegeben, und gibt es Zinsen?`);
        else if (geliehen.length > 0 && wandel) { if (mitZinsen.length > 0) offen(name, "In der Abschlussdatei steht ein Wandeldarlehen. Seine Zinsen kann das Programm nicht mit dem Geldgeber vergleichen. Prüf, ob beide Seiten denselben Betrag haben."); continue; }
        else if (geliehen.length > 0 && vom.length === 0) offen(name, `Im Gesamtbild steht ein Darlehen von ${geliehen.map((d) => d.von).join(" und ")}, in der Abschlussdatei keines von Gesellschaftern. Was stimmt?`);
        else if (zinsen > 0 && mitZinsen.length === 0) offen(name, `Die Abschlussdatei nennt ${alsText(zinsen)} Zinsen an Gesellschafter, im Gesamtbild steht das Darlehen ohne Zinsen. Was stimmt?`);
        else if (mitZinsen.length > 0 && zinsen === 0) offen(name, "Im Gesamtbild steht ein Darlehen mit Zinsen, in der Abschlussdatei fehlen die Zinsen an Gesellschafter. Was stimmt?");
        const geber = mitZinsen.length === 1 ? akteVon(mitZinsen[0]!.von) : undefined;
        if (geber && firma(geber.name)) vergleiche(name, geber.name, "zinsen", { zahler: { cent: zinsen, name: `in der Abschlussdatei von ${name}` }, empfaenger: { cent: zinsertrag(geber), name: `in der Holdingdatei von ${geber.name}` } }, (rest) => rest("empfaenger") === null || rest("zahler") === rest("empfaenger"));
      }
    }
  }

  /** 4. Gehalt: Löhne der Firma und brutto in der Anlage N müssen gleich sein. Netto laut Akten kann nur kleiner sein als brutto. */
  function gehalt(): void {
    const dateien = liesAlle(s, person, ANLAGE_N_FORMAT, leseAnlageN);
    const bescheinigt = (name: string): Cent => summe((dateien ?? []).filter((x) => gleich(x.name, person.name)).flatMap((x) => x.lohnsteuerbescheinigungen).filter((b) => gleich(b.arbeitgeber, name)).map((b) => b.bruttoarbeitslohn));
    // Fehlt die Datei trotz „lohn“, steht das schon bei der Einkommensteuer als offen da.
    const bekannt = dateien !== null && (dateien.length > 0 || !bild.einkuenfte.includes("lohn"));
    for (const b of bild.betriebe) if (bescheinigt(b.akte) > 0) offen(person.name, `In der Anlage N steht dein eigener Betrieb ${b.akte} als Arbeitgeber. Dir selbst kannst du kein Gehalt zahlen.`);
    for (const { akte: name, art } of bild.firmen) {
      const akte = akteVon(name);
      if (!akte) continue;
      if (art === "holding") {
        if (bescheinigt(name) > 0) offen(name, `In der Anlage N steht ${name} als Arbeitgeber. Mit Gehalt rechnet „holding“ nicht.`);
        continue;
      }
      const netto = summe(fluesse(person.name, "einnahme").filter((z) => z.art === "gehalt" && z.von === name).map((z) => z.betragCent));
      vergleiche(name, person.name, "gehalt", {
        akten: { cent: netto, name: "netto laut Akten" }, zahler: { cent: loehne(s, akte), name: `Löhne ohne Sozialabgaben in den Büchern von ${name}` }, empfaenger: { cent: bekannt ? bescheinigt(name) : null, name: "brutto in deiner Anlage N" },
      }, (rest) => {
        const [n, kosten, brutto] = [rest("akten")!, rest("zahler"), rest("empfaenger")];
        if (brutto === null) return true;
        return (kosten === null || kosten === brutto) && (brutto === 0 ? n === 0 : n > 0 && n <= brutto);
      }, " Zu erklären sind z. B. Löhne anderer Angestellter, ein pauschal versteuerter Minijob oder Gehalt für ein anderes Jahr.");
    }
  }
}
