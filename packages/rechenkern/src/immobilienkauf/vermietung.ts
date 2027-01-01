import { tariflicheEinkommensteuer, solidaritaetszuschlag } from "../einkommensteuer/tarif.ts";
import { type Tag, jahrVon, monatVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsEingabe, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { jahresabschreibung, linearerSatz } from "../vermietung/anlagev.ts";
import { endeKaufnah } from "../vermietung/lesen.ts";
import type { Immobilienkauf, Vermietungsplan } from "./format.ts";
import type { Kreditplan } from "./kredit.ts";

export interface Mietjahr {
  jahr: number;
  mieteCent: Cent;
  zinsenCent: Cent;
  abschreibungCent: Cent;
  /** Nicht umgelegte Kosten, Reparaturen und im ersten Jahr die Kosten der Grundschuld */
  andereKostenCent: Cent;
  ueberschussCent: Cent;
  /** Plus: mehr Steuer, Minus: weniger Steuer. null ohne Angaben zum Einkommen */
  steuerCent: Cent | null;
}

export interface Zinszuordnung {
  /** Zinsen für den vermieteten Teil in der ganzen Zinsbindung, so wie in der Datei bezahlt wird */
  gerechnetCent: Cent;
  /** Dieselben Zinsen, nur nach Fläche verteilt */
  nachFlaecheCent: Cent;
  hoechsterKreditVermietetCent: Cent;
  /** Kredite für den vermieteten Teil, gemeinsame nach Fläche */
  zugeordneteKrediteCent: Cent;
}

export interface Vermietungsergebnis {
  anschaffungskosten: { gesamtCent: Cent; bodenCent: Cent; gebaeudeCent: Cent; davonNebenkostenCent: Cent };
  abschreibung: { methode: "linear" | "degressiv"; satzProzent: number };
  finanzierungskostenCent: Cent;
  jahre: Mietjahr[];
  tarifjahr: number | null;
  zuordnung: Zinszuordnung | null;
  /** Arbeiten bis zu diesem Tag zählen für die 15-%-Grenze */
  kaufnah: { bis: Tag; grenzeCent: Cent };
  /** Zum Einsetzen in die Vermietungsdatei. Beträge sind Texte wie dort */
  fuerVermietungsdatei: {
    jahr: number;
    wohnflaeche: { gesamt: string; vermietet: string } | null;
    gebaeude: Record<string, unknown>;
    ausgaben: Record<string, unknown>[];
  };
}

const flaecheText = (f: number): string => `${Math.floor(f / 100)},${String(f % 100).padStart(2, "0")}`;

/** Teil eines Kredits, dessen Zinsen zur Vermietung gehören */
const vermieteterTeil = (cent: Cent, plan: Pick<Kreditplan, "zweck">, { vermietet, gesamt }: Vermietungsplan["flaeche"]): Cent =>
  plan.zweck === "vermietet" ? cent : plan.zweck === "selbst" ? 0 : anteil(cent, vermietet, gesamt);

function steuerwirkung(s: NonNullable<Vermietungsplan["steuer"]>, ueberschuss: Cent, tarifjahr: number): Cent {
  const steuer = (zvE: Cent): Cent => {
    const est = tariflicheEinkommensteuer(Math.max(0, zvE), tarifjahr, s.zusammen);
    return est + solidaritaetszuschlag(est, tarifjahr, s.zusammen);
  };
  return steuer(s.zuVersteuerndesEinkommen + ueberschuss) - steuer(s.zuVersteuerndesEinkommen);
}

export function berechneVermietung(k: Immobilienkauf, v: Vermietungsplan, plaene: readonly Kreditplan[], nebenkosten: Cent, grundschuldkosten: Cent, w: Wissen, rechenweg: string[], hinweise: string[]): Vermietungsergebnis {
  const regeln = ladeWissen("vermietung", w.wert("afajahr"));
  const gesamt = k.kaufpreis.gesamt + k.kaufpreis.uebernommeneLeistungen + nebenkosten;
  const { boden, gebaeude } = v.aufteilung;
  const gebaeudeKosten = anteil(gesamt, gebaeude, boden + gebaeude);
  const bodenKosten = gesamt - gebaeudeKosten;
  rechenweg.push(`Anschaffungskosten: ${alsText(gesamt - nebenkosten)} Kauf + ${alsText(nebenkosten)} Nebenkosten = ${alsText(gesamt)}. Verteilt im Verhältnis Gebäude ${alsText(gebaeude)} zu Boden ${alsText(boden)}: Gebäude ${alsText(gebaeudeKosten)}, Boden ${alsText(bodenKosten)}.`);

  const gemischt = k.nutzung === "gemischt";
  const aufVermietet = (cent: Cent): Cent => anteil(cent, v.flaeche.vermietet, v.flaeche.gesamt);
  const degressiv = v.abschreibung === "degressiv";
  const satz = degressiv ? regeln.wert("afaDegressiv") : linearerSatz(regeln, v.fertigstellungsjahr);

  // Die Grundschuld sichert alle Kredite. Ihre Kosten folgen der Verwendung der Kredite.
  const kreditsumme = summe(plaene.map((p) => p.betragCent));
  const kreditVermietet = summe(plaene.map((p) => vermieteterTeil(p.betragCent, p, v.flaeche)));
  const finanzierungskosten = kreditsumme === 0 ? aufVermietet(grundschuldkosten) : anteil(grundschuldkosten, kreditVermietet, kreditsumme);

  const erstes = jahrVon(k.uebergang);
  // Nur so weit, wie für alle Kredite die Zinsen feststehen. Ein abbezahlter Kredit kostet nichts mehr.
  const feste = plaene.filter((p) => p.abbezahltAm === null).map((p) => p.letztesVollesJahr ?? erstes - 1);
  if (feste.some((jahr) => jahr < erstes)) hinweise.push(`Ein Kredit hat ${erstes} keine volle Zinsbindung bis Dezember. Im Ergebnis für ${erstes} fehlen die Zinsen danach.`);
  const letztes = Math.max(erstes, feste.length > 0 ? Math.min(...feste) : erstes + 9);
  const tarifjahr = v.steuer ? ladeWissen("vorauszahlungen", w.datei.jahr).wert("tarifjahr") : null;
  const jahre: Mietjahr[] = [];
  let rest = gebaeudeKosten;
  for (let jahr = erstes; jahr <= letztes; jahr++) {
    const monate = jahr === erstes ? 13 - monatVon(k.uebergang) : 12;
    const ganz = jahresabschreibung(degressiv ? rest : gebaeudeKosten, rest, satz, monate);
    rest -= ganz;
    const mietmonate = Math.max(0, Math.min(12, (jahr - jahrVon(v.mietbeginn)) * 12 + 13 - monatVon(v.mietbeginn)));
    const zinsen = summe(plaene.map((p) => vermieteterTeil(p.jahre.find((j) => j.jahr === jahr)?.zinsenCent ?? 0, p, v.flaeche)));
    const miete = v.mieteImMonat * mietmonate;
    const andere = anteil(v.nichtUmgelegtImJahr + v.reparaturenImJahr, monate, 12) + (jahr === erstes ? finanzierungskosten : 0);
    const abschreibung = aufVermietet(ganz);
    const ueberschuss = miete - zinsen - abschreibung - andere;
    jahre.push({ jahr, mieteCent: miete, zinsenCent: zinsen, abschreibungCent: abschreibung, andereKostenCent: andere, ueberschussCent: ueberschuss, steuerCent: v.steuer && tarifjahr !== null ? steuerwirkung(v.steuer, ueberschuss, tarifjahr) : null });
  }
  if (v.steuer && jahre.some((j) => v.steuer!.zuVersteuerndesEinkommen + j.ueberschussCent < 0)) hinweise.push("In mindestens einem Jahr ist der Verlust höher als dein Einkommen. Ein Verlustrücktrag oder Verlustvortrag ist nicht gerechnet.");
  rechenweg.push(`Abschreibung: ${String(satz).replace(".", ",")} % ${degressiv ? "vom Restwert" : "der Kosten"} des Gebäudes, im ersten Jahr ab ${tagAlsText(k.uebergang).slice(3)}.${gemischt ? ` Für den vermieteten Teil zählen ${flaecheText(v.flaeche.vermietet)} von ${flaecheText(v.flaeche.gesamt)} m².` : ""}`);

  const frueh = summe(plaene.flatMap((p) => p.jahre.filter((j) => j.jahr < erstes).map((j) => vermieteterTeil(j.zinsenCent, p, v.flaeche))));
  if (frueh > 0) hinweise.push(`Vor dem Jahr des Übergangs fallen schon ${alsText(frueh)} Zinsen an. Sie stehen nicht in der Tabelle je Jahr. Ob sie schon dort abziehbar sind, hängt davon ab, dass die Vermietung fest geplant war.`);

  const zinsenDerKredite = (nachFlaeche: boolean): Cent => summe(plaene.map((p) => (nachFlaeche ? aufVermietet(p.zinsenCent) : vermieteterTeil(p.zinsenCent, p, v.flaeche))));
  const zuordnung: Zinszuordnung | null = gemischt ? { gerechnetCent: zinsenDerKredite(false), nachFlaecheCent: zinsenDerKredite(true), hoechsterKreditVermietetCent: aufVermietet(gesamt), zugeordneteKrediteCent: kreditVermietet } : null;

  const grenze = anteil(aufVermietet(gebaeudeKosten), regeln.wert("kaufnahGrenze"), 100);
  const kaufnah = { bis: endeKaufnah(k.uebergang, regeln), grenzeCent: grenze };
  // Netto oder brutto steht nicht in der Datei. Der volle Betrag führt höchstens zu einem Abbruch zu viel, nie zu einem falschen Abzug.
  const geplant = v.reparaturenImJahr * regeln.wert("kaufnahJahre");
  if (geplant > grenze) throw new SteuernFehler(`Die geplanten Reparaturen sind in den ersten ${regeln.wert("kaufnahJahre")} Jahren zusammen ${alsText(geplant)} und damit über der Grenze von ${alsText(grenze)}. Dann sind sie meist nur über die Abschreibung abziehbar (§ 6 Abs. 1 Nr. 1a EStG). Das wird hier nicht unterstützt.`);
  hinweise.push(`Arbeiten an der vermieteten Wohnung bis ${tagAlsText(kaufnah.bis)}: Kosten sie zusammen netto mehr als ${alsText(grenze)} (${regeln.wert("kaufnahGrenze")} % des Gebäudes), sind sie nur über die Abschreibung abziehbar (§ 6 Abs. 1 Nr. 1a EStG). Dazu zählen auch Arbeiten, die nicht in der Datei stehen.`);

  const erstesJahr = jahre[0]!;
  const zuordnungFeld = gemischt ? { zuordnung: "vermietet" } : {};
  return {
    anschaffungskosten: { gesamtCent: gesamt, bodenCent: bodenKosten, gebaeudeCent: gebaeudeKosten, davonNebenkostenCent: nebenkosten },
    abschreibung: { methode: v.abschreibung, satzProzent: satz }, finanzierungskostenCent: finanzierungskosten, jahre, tarifjahr, zuordnung, kaufnah,
    fuerVermietungsdatei: {
      jahr: erstes,
      wohnflaeche: gemischt ? { gesamt: flaecheText(v.flaeche.gesamt), vermietet: flaecheText(v.flaeche.vermietet) } : null,
      gebaeude: {
        erwerb: "kauf", fertigstellungsjahr: v.fertigstellungsjahr, uebergang: k.uebergang, gebaeudekosten: alsEingabe(gebaeudeKosten), bodenkosten: alsEingabe(bodenKosten),
        abschreibung: v.abschreibung, ...(degressiv ? { baubeginnOderKaufvertrag: k.kaufvertrag } : {}), bisherAbgeschrieben: "0,00", nachtraeglicheKosten: [],
      },
      ausgaben: [
        ...(erstesJahr.zinsenCent > 0 ? [{ text: "Zinsen laut Plan, bitte mit der Bescheinigung der Bank vergleichen", art: "schuldzinsen", betrag: alsEingabe(erstesJahr.zinsenCent), datum: `${erstes}-12-31`, ...zuordnungFeld }] : []),
        ...(finanzierungskosten > 0 ? [{ text: "Notar und Grundbuch für die Grundschuld", art: "finanzierung", betrag: alsEingabe(finanzierungskosten), datum: k.uebergang, ...zuordnungFeld }] : []),
      ],
    },
  };
}
