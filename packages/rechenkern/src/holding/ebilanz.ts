import { type Abweichung, type Positionen, schreibeEBilanz, schreibeEroeffnungsbilanz } from "../ebilanz/datei.ts";
import type { Tag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { type EBilanzwissen, ladeWissen } from "../gemeinsam/wissen.ts";
import type { Holdingabschluss } from "./abschluss.ts";
import { NICHT_EINGEFORDERT } from "./einlagen.ts";
import type { EBilanzangaben, Holding } from "./format.ts";
import { OHNE_GRUENDUNG, eroeffnungsbilanz, eroeffnungssalden } from "./gruendung.ts";
import { DARLEHENSVERLUST, type Konto, kontenplan } from "./konten.ts";

export const E_BILANZ_HINWEIS_HOLDING = "Bei mehreren Bankkonten verlangt das Finanzamt jedes einzeln, das Programm kennt bei der Holding nur eines.";

const FINANZANLAGEN = ["A.III.1", "A.III.3", "A.III.6"];

/** Schlüssel in der Zuordnung der Wissensdatei */
function zuordnung(h: Holding, konto: Konto, sollCent: Cent): string {
  if (/^10\d\d$/.test(konto.nummer)) return `beteiligung ${konto.posten}`;
  if (/^25\d\d$/.test(konto.nummer)) return `einlage ${konto.posten}`;
  if (konto.nummer === "4430") return sollCent > 0 ? "4430 Aufwand" : "4430 Ertrag";
  const darlehen = h.darlehen.find((d) => d.konto === konto.nummer);
  if (!darlehen) return konto.nummer;
  return darlehen.art === "an-gesellschafter" || darlehen.art === "vom-gesellschafter" ? `darlehen ${darlehen.art}` : "ausleihung";
}

/** Entwicklung der Finanzanlagen zu Anschaffungskosten (Anlagenspiegel, brutto) */
function bucheAnlagen(p: Positionen, h: Holding, a: Holdingabschluss, angaben: EBilanzangaben): void {
  const plan = kontenplan(h);
  const istAnlage = (nummer: string): boolean => FINANZANLAGEN.includes(plan.get(nummer)?.posten ?? "");
  const anfang = summe([...h.vorjahr.salden].filter(([nummer]) => istAnlage(nummer)).map(([, cent]) => cent));
  const frueher = new Map(angaben.fruehereAbschreibungen.map((x) => [x.beteiligung, x.betrag]));
  const abgeschrieben = summe([...frueher.values()]);
  if (anfang + abgeschrieben !== 0) p.addiere("grossCost.beginning", anfang + abgeschrieben);
  if (abgeschrieben !== 0) p.addiere("accDepr.beginning", abgeschrieben);
  for (const v of h.vorgaenge) {
    if (v.art !== "anteilsverkauf") continue;
    const betrag = frueher.get(v.beteiligung) ?? 0;
    if (betrag === 0) continue;
    if (v.verkaufteAnteile !== v.anteileVorher) throw new SteuernFehler(`E-Bilanz: „${v.beteiligung}“ wurde früher abgeschrieben und in diesem Jahr nur teilweise verkauft. Wie sich die Abschreibung verteilt, wird nicht unterstützt.`);
    p.addiere("gross.release", betrag);
    p.addiere("accDepr.release", betrag);
    frueher.delete(v.beteiligung);
  }
  for (const s of a.buchungen) {
    // Zwischen zwei Finanzanlagen, z. B. bei einer Wandlung, ändert sich die Summe nicht.
    if (istAnlage(s.soll) === istAnlage(s.haben)) continue;
    if (istAnlage(s.soll)) p.addiere("gross.addition", s.betragCent);
    else if (s.soll === "4200") p.addiere("accDepr.DeprPeriod.extraordinary", s.betragCent);
    // Abschreibung und Abgang am selben Tag
    else if ((DARLEHENSVERLUST as readonly string[]).includes(s.soll)) for (const position of ["accDepr.DeprPeriod.extraordinary", "accDepr.release", "gross.release"] as const) p.addiere(position, s.betragCent);
    // Eine gezahlte Einlage war schon beim Einfordern ein Zugang.
    else if (s.soll.startsWith("25")) p.addiere("gross.addition", -s.betragCent);
    else p.addiere("gross.release", s.betragCent);
  }
  const depot = a.depot?.anlagen;
  if (!depot) return;
  for (const [position, cent] of [
    ["grossCost.beginning", depot.kostenAnfangCent], ["accDepr.beginning", depot.abschreibungenAnfangCent], ["gross.addition", depot.zugangCent], ["gross.release", depot.abgangCent],
    ["accDepr.release", depot.abgangAbschreibungenCent], ["accDepr.DeprPeriod.extraordinary", depot.abschreibungCent], ["revaluation", depot.zuschreibungCent],
  ] as const) if (cent !== 0) p.addiere(position, cent);
}

/** Was im Depot in der Steuerbilanz anders ist, je Position der Taxonomie */
function depotabweichungen({ depot }: Holdingabschluss, w: EBilanzwissen): Abweichung[] {
  if (!depot) return [];
  const { bestand, erfolg, ausgleichsposten: a } = depot.ueberleitung;
  const stelle = (position: readonly string[] | undefined, was: string): string => position?.[0] ?? fehlt(was);
  const fehlt = (was: string): never => { throw new SteuernFehler(`E-Bilanz: Für ${was} fehlt die Position in der Überleitung.`); };
  const { andereBewertung, vorabpauschalen, verrechneteVorabpauschalen } = depot.korrekturen;
  const u = w.ueberleitung;
  return [
    ...bestand.map((b) => ({ position: stelle(w.konten[b.konto], `das Konto ${b.konto}`), vorjahreCent: b.vorjahreCent, jahrCent: b.jahrCent })),
    ...erfolg.map((e) => ({ position: stelle(w.konten[e.konto], `das Konto ${e.konto}`), vorjahreCent: 0, jahrCent: e.jahrCent })),
    { position: stelle(u.ausgleichsposten, "den Ausgleichsposten"), vorjahreCent: a.vorjahreCent, jahrCent: a.zugangCent - a.aufloesungCent },
    { position: stelle(u.aufloesung, "die Auflösung"), vorjahreCent: 0, jahrCent: a.aufloesungCent },
    { position: stelle(u.vorjahre, "die Vorjahre"), vorjahreCent: summe([...bestand.map((b) => b.vorjahreCent), a.vorjahreCent]), jahrCent: 0 },
    // Aus den steuerlichen Korrekturen, nicht aus den Konten: So fällt auf, wenn beides nicht zusammenpasst.
    { position: stelle(u.ergebnis, "das Ergebnis"), vorjahreCent: 0, jahrCent: summe([andereBewertung, vorabpauschalen, verrechneteVorabpauschalen]) },
  ];
}

const OHNE_ANGABEN = "Für die E-Bilanz fehlt der Abschnitt „ebilanz“ in der Holdingdatei: Steuernummer, Adresse, Geschäftstätigkeit, Beginn des Vorjahres (nicht im Gründungsjahr) und frühere Abschreibungen. Ein Beispiel steht in docs/holdingdatei.md.";

/** Eröffnungsbilanz der Holding. Sie braucht nur die Angaben zur Gründung, nicht den Abschluss. */
export function erstelleEroeffnungsbilanz(h: Holding, erstellt: Tag): string {
  const { gruendung: g, ebilanz: angaben } = h;
  if (!g) throw new SteuernFehler(OHNE_GRUENDUNG);
  if (!angaben) throw new SteuernFehler(OHNE_ANGABEN);
  const plan = kontenplan(h);
  return schreibeEroeffnungsbilanz({
    jahr: h.jahr, am: g.vertrag, name: h.gesellschaft.name, rechtsform: h.gesellschaft.rechtsform, angaben,
    salden: eroeffnungssalden(g, (konto) => plan.get(konto)?.name ?? konto), position: ({ konto }, w) => w.konten[konto], bilanzsummeCent: eroeffnungsbilanz(g).summeCent,
  }, erstellt);
}

/** E-Bilanz der kleinen Holding */
export function erstelleEBilanz(h: Holding, a: Holdingabschluss, erstellt: Tag): string {
  const angaben = h.ebilanz;
  if (!angaben) throw new SteuernFehler(OHNE_ANGABEN);
  if (a.steuerbilanz.abgrenzungHandelsbilanzCent !== a.steuerbilanz.abgrenzungSteuerbilanzCent || h.vorjahr.abgrenzungNurHandelsbilanz !== 0) {
    throw new SteuernFehler("E-Bilanz: Handelsbilanz und Steuer weichen bei der Abgrenzung voneinander ab. Dafür braucht die E-Bilanz eine Überleitungsrechnung (§ 60 Abs. 2 EStDV). Das wird nicht unterstützt.");
  }
  const wissen = ladeWissen("ebilanz", h.jahr).datei.ebilanz;
  if (!wissen) throw new SteuernFehler("Interner Fehler: Die Taxonomie fehlt.");
  const plan = kontenplan(h);
  const vonArt = (art: "einlage" | "ausschuettung"): Cent => summe(h.vorgaenge.flatMap((v) => (v.art === art ? [v.betrag] : [])));
  return schreibeEBilanz({
    jahr: h.jahr, name: h.gesellschaft.name, rechtsform: h.gesellschaft.rechtsform, angaben,
    salden: a.saldenliste,
    position: ({ konto: nummer, name, saldoCent }, w) => {
      const konto = plan.get(nummer);
      if (!konto) throw new SteuernFehler(`Interner Fehler: Konto ${nummer} fehlt im Kontenplan.`);
      const falscheSeite = (konto.art === "aktiv" && saldoCent < 0) || (konto.art === "passiv" && saldoCent > 0);
      if (falscheSeite && nummer !== "2020" && nummer !== "2040" && nummer !== NICHT_EINGEFORDERT) {
        throw new SteuernFehler(`E-Bilanz: Konto ${nummer} (${name}) steht mit ${alsText(Math.abs(saldoCent))} auf der falschen Seite der Bilanz. Das wird nicht unterstützt.`);
      }
      return w.konten[zuordnung(h, konto, saldoCent)];
    },
    anlagen: (p) => bucheAnlagen(p, h, a, angaben),
    jahresergebnisCent: a.jahresergebnisCent, einstellungRuecklageCent: a.einstellungRuecklageCent, bilanzsummeCent: a.bilanz.summeCent,
    vorjahr: h.vorjahr.salden, eroeffnung: h.gruendung && { am: h.gruendung.vertrag, eigenkapitalCent: eroeffnungsbilanz(h.gruendung).summeCent },
    // Im Gründungsjahr zählt, was nach der Eröffnungsbilanz eingefordert wurde.
    einlagenCent: vonArt("einlage") + (h.gruendung ? h.gruendung.eingefordert - h.gruendung.sofortFaellig : h.einlagen?.eingefordert ?? 0), ausschuettungenCent: vonArt("ausschuettung"),
    abweichungen: depotabweichungen(a, wissen),
  }, erstellt);
}
