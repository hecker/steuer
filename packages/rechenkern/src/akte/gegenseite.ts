/**
 * Ein Geldfluss zwischen dir und deinen Firmen steht an mehreren Stellen: in den Akten, in den Büchern des Zahlers und des Empfängers.
 * Fehlt er auf einer Seite, fehlt dort oft auch die Steuer. Hier wird jede Art Geldfluss in beide Richtungen verglichen.
 * Ein Widerspruch bleibt offen. Was erlaubt sein kann, z. B. Zahlung erst im Folgejahr, wird eine Frage.
 */
import { ANLAGE_N_FORMAT } from "../anlage-n/format.ts";
import { leseAnlageN } from "../anlage-n/lesen.ts";
import { FORMAT as BUCHUNGEN_FORMAT } from "../buchungen/format.ts";
import { leseBuchhaltung } from "../buchungen/lesen.ts";
import { type Tag, jahrVon, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { type Abschlussangaben, GMBH_FORMAT } from "../gmbh/format.ts";
import { leseAbschlussangaben } from "../gmbh/lesen.ts";
import { HOLDING_FORMAT, type Holding } from "../holding/format.ts";
import { leseHolding } from "../holding/lesen.ts";
import { VERMIETUNG_FORMAT, type Vermietung } from "../vermietung/format.ts";
import { leseVermietung } from "../vermietung/lesen.ts";
import { VERMIETUNGEN_FORMAT } from "../vermietung/objekte-format.ts";
import { leseVermietungen } from "../vermietung/objekte-lesen.ts";
import { type Akte, ZAHLUNGSARTEN, type Zahlungsart } from "./format.ts";
import { type Zahlung, gleich, kern } from "./geldfluss.ts";
import type { Sammler } from "./steuersumme.ts";
import { ZAHLUNG_TAGE, abweichungText, jahreswechselText } from "./zahlungen.ts";

type Seite = "einnahme" | "ausgabe";
/** Ein Betrag aus den Büchern, wie er auf dem Kontoauszug steht */
interface Posten { cent: Cent; am: Tag | null; text: string; kategorie: string; seite: Seite }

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

function posten(s: Sammler, akte: Akte): Posten[] | null {
  const holding = holdingVon(s, akte);
  if (holding) {
    return holding.vorgaenge.flatMap((v): Posten[] => {
      if (v.art === "kosten") return v.zahlungen.map((z) => ({ cent: z.betrag, am: z.datum, text: v.text, kategorie: v.kategorie, seite: "ausgabe" }));
      if (v.art === "offene-rechnung-bezahlt") return [{ cent: v.betrag, am: v.datum, text: v.text, kategorie: "", seite: "ausgabe" }];
      if (v.art !== "zinszahlung") return [];
      const d = holding.darlehen.find((x) => x.konto === v.darlehen || x.name === v.darlehen);
      return [{ cent: v.betrag, am: v.datum, text: `${v.text} ${d?.name ?? ""}`, kategorie: "zinsen", seite: d?.art === "vom-gesellschafter" ? "ausgabe" : "einnahme" }];
    });
  }
  const buch = lies(s, akte, BUCHUNGEN_FORMAT, (text) => leseBuchhaltung(text).buchhaltung);
  return buch === null ? null : buch.buchungen.flatMap((b): Posten[] => {
    if (b.art === "einnahme") return [{ cent: b.netto + b.steuer, am: b.zahlungsdatum, text: b.text, kategorie: "", seite: "einnahme" }];
    if (b.art !== "ausgabe" && b.art !== "anlage") return [];
    const verkauf = b.art === "anlage" && b.abgang?.art === "verkauf" ? b.abgang : null;
    return [
      { cent: b.zahlbetrag ?? b.netto + b.steuer, am: b.zahlungsdatum, text: b.art === "ausgabe" ? `${b.text} ${b.empfaenger ?? ""}` : b.text, kategorie: b.art === "ausgabe" ? b.kategorie : "anlage", seite: "ausgabe" },
      ...(verkauf ? [{ cent: verkauf.netto + verkauf.steuer + verkauf.nichtSteuerbar, am: verkauf.zahlungsdatum, text: b.text, kategorie: "", seite: "einnahme" as const }] : []),
    ];
  });
}

const worte = (text: string): string => ` ${kern(text).replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
const nennt = (p: Posten, name: string): boolean => worte(p.text).includes(worte(name));
const IN_BUECHERN: readonly Zahlungsart[] = ["rechnung", "miete", "zinsen"];
/** Nur darin steckt Geld, das die Person versteuern müsste. Erstattete Auslagen z. B. nicht. */
const AN_PERSON = /^(miete|mieteBeweglich|grundstueck|schuldzinsen.*|zinsen)$/;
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

  // 1. Was es so nicht gibt oder was niemand einordnen kann
  for (const { von, an, art, betragCent } of alle) {
    const was = `Von ${von} an ${an} flossen ${alsText(betragCent)}, eingetragen als „${art}“.`;
    if (art === "sonstiges") frage(`${was} Wofür war das? War es Gehalt, Gewinn, Miete oder Zinsen, fehlt Steuer.`);
    else if (art === "entnahme" || (art === "einlage" && !firma(an))) offen(an, `${was} Aus einer GmbH oder UG gibt es keine Entnahme. War es Gehalt, Ausschüttung oder Darlehen?`);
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

  rechnungen();
  darlehen();
  gehalt();
  miete();

  /** 2. Rechnungen, Mieten und Zinsen: Jede Zahlung muss bei beiden in den Büchern stehen, und was in den Büchern die andere Seite nennt, auch dort. */
  function rechnungen(): void {
    const rest = new Map<string, Posten[]>();
    const geklaert = new Set<string>();
    for (const akte of akten.filter((a) => a !== person)) {
      const buch = posten(s, akte);
      if (buch === null) continue;
      rest.set(akte.name, buch);
      const nimm = (p: Posten): void => { buch.splice(buch.indexOf(p), 1); };
      for (const seite of ["einnahme", "ausgabe"] as const) {
        const partner = (z: Zahlung): string => (seite === "einnahme" ? z.von : z.an);
        const ohne = fluesse(akte.name, seite).filter((z) => IN_BUECHERN.includes(z.art)).filter((z) => {
          const passend = buch.filter((p) => p.seite === seite && p.cent === z.betragCent && p.am !== null && Math.abs(tageZwischen(p.am, z.am)) <= ZAHLUNG_TAGE);
          const p = passend.find((x) => nennt(x, partner(z))) ?? passend[0];
          if (p) nimm(p);
          return p === undefined;
        });
        for (const name of new Set(ohne.map(partner))) {
          const offene = ohne.filter((z) => partner(z) === name);
          const betrag = summe(offene.map((z) => z.betragCent));
          const genannt = buch.filter((p) => p.seite === seite && p.am !== null && jahrVon(p.am) === jahr && nennt(p, name));
          geklaert.add(`${akte.name} ${name}`).add(`${name} ${akte.name}`);
          // Mehrere Rechnungen auf einmal bezahlt, oder eine in Raten
          if (summe(genannt.map((p) => p.cent)) === betrag) { genannt.forEach(nimm); continue; }
          const arten = [...new Set(offene.map((z) => ZAHLUNGSARTEN[z.art]))].join(", ");
          const text = `${seite === "einnahme" ? `Von ${name} kamen` : `An ${name} gingen`} ${jahr} ${alsText(betrag)} (${arten}).`;
          const vorjahr = firma(akte.name) ? abschlussVon(s, akte)?.vorjahr.salden.get(seite === "einnahme" ? "1200" : "2200") ?? 0 : 0;
          if (vorjahr >= betrag) frage(`${akte.name}: ${text} In den Buchungen ${jahr} steht das nicht. Gehört es zu einer offenen Rechnung aus dem Vorjahr?`);
          else offen(akte.name, `${text} In den Büchern steht keine passende ${seite === "einnahme" ? "Einnahme" : "Ausgabe"}. Fehlt sie? Steht sie dort mit anderen Beträgen oder Tagen, nenn „${kernname(name)}“ im Text der Buchungen.`);
        }
      }
    }
    // Umgekehrt: Die Bücher nennen eine eigene Akte, in den Akten steht aber keine Zahlung.
    for (const [name, buch] of rest) for (const p of buch) {
      const anderer = akten.find((a) => a.name !== name && !(ich.has(name) && ich.has(a.name)) && nennt(p, a.name))?.name;
      if (anderer === undefined || geklaert.has(`${name} ${anderer}`) || p.kategorie === "personal" || (anderer === person.name && !AN_PERSON.test(p.kategorie))) continue;
      const dort = rest.get(anderer);
      const gegen = dort?.find((x) => x.seite !== p.seite && x.cent === p.cent);
      if (gegen) { dort!.splice(dort!.indexOf(gegen), 1, { ...gegen, text: "" }); continue; }
      const text = `${name} bucht „${p.text.trim()}“, ${alsText(p.cent)}.`;
      if (p.am === null || jahrVon(p.am) !== jahr) frage(`${text} ${p.am === null ? "Bezahlt ist das noch nicht" : `Bezahlt wurde am ${tagAlsText(p.am)}`}. Bei ${anderer} steht es nicht. Zählt es dort erst in einem anderen Jahr?`);
      else offen(anderer, `${text} In den Akten steht dazu keine Zahlung, und bei ${anderer} nichts in gleicher Höhe. Fehlt sie dort?`);
    }
  }

  /** 3. Darlehen: Gibt es eines, gehört es ins Gesamtbild. Daran hängt, ob nach Zinsen gefragt wird und ob „gmbh“ abbricht. */
  function darlehen(): void {
    const steht = (von: string, an: string): boolean => bild.darlehen.some((d) => d.von === von && d.an === an);
    const melde = (von: string, an: string, woher: string): void => offen(von, `${woher}, im Gesamtbild fehlt unter „darlehen“ der Eintrag von ${von} an ${an}. Gibt es dafür Zinsen?`, "Steuer auf Zinsen aus dem Darlehen");
    for (const z of alle) {
      const [von, an] = z.art === "darlehen" ? [z.von, z.an] : [z.an, z.von];
      if ((z.art === "darlehen" || z.art === "darlehen-rueckzahlung" || z.art === "zinsen") && !steht(von, an)) melde(von, an, `In den Akten steht „${z.art}“`);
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
        for (const f of bild.firmen) if (f.akte !== name && !steht(name, f.akte) && andere.some((d) => worte(d.name).includes(worte(f.akte)))) melde(name, f.akte, "In der Holdingdatei steht ein Darlehen");
        for (const d of [...geliehen, ...verliehen]) {
          const dort = d.an === name ? vom : d.an === person.name ? an : andere;
          if (dort.length === 0) offen(name, `Im Gesamtbild steht ein Darlehen von ${d.von} an ${d.an}, in der Holdingdatei nicht. Was stimmt?`);
          else if (d.zinsen !== dort.some((x) => x.zinssatz > 0)) offen(name, `Darlehen von ${d.von} an ${d.an}: im Gesamtbild ${d.zinsen ? "mit" : "ohne"} Zinsen, in der Holdingdatei ${d.zinsen ? "ohne" : "mit"}. Was stimmt?`);
        }
      }
      if (a) {
        const vom = a.darlehen.filter((d) => d.art === "gesellschafter" && (d.vorjahr !== 0 || d.jahresende !== 0 || (d.bewegungen ?? []).length > 0 || (d.zinsen ?? 0) > 0));
        const zinsen = summe(vom.map((d) => d.zinsen ?? 0));
        const mitZinsen = geliehen.filter((d) => d.zinsen);
        if (vom.length > 0 && geliehen.length === 0) offen(name, "In der Abschlussdatei steht ein Darlehen von Gesellschaftern, im Gesamtbild fehlt es unter „darlehen“. Wer hat es gegeben, und gibt es Zinsen?");
        else if (geliehen.length > 0 && vom.length === 0) offen(name, `Im Gesamtbild steht ein Darlehen von ${geliehen.map((d) => d.von).join(" und ")}, in der Abschlussdatei keines von Gesellschaftern. Was stimmt?`);
        else if (zinsen > 0 && mitZinsen.length === 0) offen(name, `Die Abschlussdatei nennt ${alsText(zinsen)} Zinsen an Gesellschafter, im Gesamtbild steht das Darlehen ohne Zinsen. Was stimmt?`);
        else if (mitZinsen.length > 0 && zinsen === 0) offen(name, "Im Gesamtbild steht ein Darlehen mit Zinsen, in der Abschlussdatei fehlen die Zinsen an Gesellschafter. Was stimmt?");
        else for (const d of mitZinsen) if (firma(d.von)) frage(`${name} zieht ${alsText(zinsen)} Zinsen an Gesellschafter ab. Rechnet ${d.von} für ${jahr} mit denselben Zinsen?`);
      }
    }
  }

  /** 4. Gehalt: Akten, Anlage N und Personalkosten der Firma */
  function gehalt(): void {
    // Bei einem Paar liegen hier zwei.
    const n = liesAlle(s, person, ANLAGE_N_FORMAT, leseAnlageN) ?? [];
    const bescheinigt = (name: string): Cent => summe(n.filter((x) => gleich(x.name, person.name)).flatMap((x) => x.lohnsteuerbescheinigungen).filter((b) => gleich(b.arbeitgeber, name)).map((b) => b.bruttoarbeitslohn));
    for (const b of bild.betriebe) if (bescheinigt(b.akte) > 0) offen(person.name, `In der Anlage N steht dein eigener Betrieb ${b.akte} als Arbeitgeber. Dir selbst kannst du kein Gehalt zahlen.`);
    for (const { akte: name, art } of bild.firmen) {
      const netto = summe(alle.filter((z) => z.art === "gehalt" && z.von === name && z.an === person.name).map((z) => z.betragCent));
      const brutto = bescheinigt(name);
      // Ohne „lohn“ unter „einkuenfte“ und ohne Datei steht es schon bei der Einkommensteuer als offen da.
      if (n.length > 0 && bild.einkuenfte.includes("lohn") && netto > 0) {
        if (brutto === 0) offen(person.name, `${name} hat dir ${jahr} ${alsText(netto)} Gehalt gezahlt, in der Anlage N steht sie nicht als Arbeitgeber. Fehlt die Lohnsteuerbescheinigung, oder heißt die Firma dort anders?`);
        else if (netto > brutto) offen(person.name, `${name} hat dir ${jahr} ${alsText(netto)} Gehalt gezahlt, in der Anlage N stehen nur ${alsText(brutto)} brutto. Fehlt ein Teil, oder gehört er ins Vorjahr?`);
      }
      if (netto === 0 && brutto > 0) frage(`In der Anlage N stehen ${alsText(brutto)} Lohn von ${name}, in den Akten fehlt dein Gehalt. Floss es erst im Folgejahr?`);
      const akte = akteVon(name);
      if (!akte) continue;
      if (art === "holding") {
        if (brutto > 0) offen(name, `In der Anlage N steht ${name} als Arbeitgeber. Mit Gehalt rechnet „holding“ nicht.`);
        continue;
      }
      const [buch, abschluss] = [posten(s, akte), abschlussVon(s, akte)];
      if (!buch || !abschluss) continue;
      const personal = buch.filter((p) => p.kategorie === "personal");
      const kosten = summe(personal.map((p) => p.cent)) - abschluss.sozialabgaben;
      if (Math.max(netto, brutto) > 0 && kosten < Math.max(netto, 1)) offen(name, `Du bekommst Gehalt von ${name}: ${netto > 0 ? `${alsText(netto)} laut Akten` : `${alsText(brutto)} laut Anlage N`}. In den Buchungen ${kosten <= 0 ? "stehen keine Löhne" : `stehen nur ${alsText(kosten)} Löhne`}. Fehlen sie, oder gehört das Gehalt ins Vorjahr?`);
      else if (Math.max(netto, brutto) === 0 && kosten > 0) {
        if (personal.some((p) => nennt(p, person.name))) offen(person.name, `${name} bucht Gehalt für dich. In den Akten und in der Anlage N steht es nicht. Fehlt es dort?`);
        else frage(`${name} bucht ${alsText(kosten)} Löhne ohne Sozialabgaben. Ist darin Gehalt für dich? Dann fehlt es in den Akten und in der Anlage N, oder es floss erst im Folgejahr.`);
      } else if (brutto > 0 && kosten !== brutto) frage(`${name} bucht ${alsText(kosten)} Löhne ohne Sozialabgaben, in deiner Anlage N stehen ${alsText(brutto)} von ihr. Liegt das an anderen Angestellten, einem Firmenwagen oder Gehalt, das in einem anderen Jahr floss?`);
    }
  }

  /** 5. Miete, die deine Firma dir zahlt. Die Vermietungsdatei nennt keinen Mieter, deshalb zählt nur die Summe. */
  function miete(): void {
    const gezahlt = alle.filter((z) => z.art === "miete" && z.an === person.name);
    if (gezahlt.length === 0 || !bild.einkuenfte.includes("vermietung")) return;
    const objekte: Vermietung[] = [
      ...(liesAlle(s, person, VERMIETUNG_FORMAT, (text) => leseVermietung(text)) ?? []),
      ...(liesAlle(s, person, VERMIETUNGEN_FORMAT, leseVermietungen) ?? []).flatMap((v) => v.objekte.map((o) => o.angaben)),
    ];
    if (objekte.length === 0) return;
    const betrag = summe(gezahlt.map((z) => z.betragCent));
    const dort = summe(objekte.flatMap((o) => o.einnahmen.map((e) => e.betrag)));
    const text = `${[...new Set(gezahlt.map((z) => z.von))].join(" und ")} zahlte dir ${jahr} ${alsText(betrag)} Miete, in der Vermietungsdatei stehen`;
    if (dort < betrag) offen(person.name, `${text} nur ${alsText(dort)} Einnahmen. Fehlt etwas?`);
    else if (dort > betrag) frage(`${text} ${alsText(dort)} Einnahmen. Ist die Miete deiner Firma darin?`);
  }
}

const kernname = (name: string): string => name.replace(/\s*\([^)]*\)/g, "").trim();
