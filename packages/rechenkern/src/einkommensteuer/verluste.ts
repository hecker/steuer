import { type Tag, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import type { HoldingLeser } from "../holding/lesen.ts";
import { hoechsterAbzug, verlustabzug } from "../verluste/verlustabzug.ts";
import type { EstEintragung } from "./eintragungen.ts";
import type { Einkommensteuerangaben } from "./format.ts";

export interface Verlustangabe {
  /** Laut Bescheid zum 31.12. des Vorjahres, je Person. Leer: keiner */
  vortrag: { name: string; festgestellt: Cent; /** null: Der Bescheid fehlt noch */ bescheidVom: Tag | null }[];
  /** Verlust eines späteren Jahres, der in diesem Jahr abgezogen wird */
  ruecktrag: { betrag: Cent; ausJahr: number } | null;
}

export interface EstVerlustperson {
  name: string;
  vortragJahresbeginnCent: Cent;
  bescheidVom: Tag | null;
  abgezogenCent: Cent;
  neuerVerlustCent: Cent;
  /** Vor einem Rücktrag des neuen Verlusts */
  vortragJahresendeCent: Cent;
}

export interface EstVerluste {
  /** So viel ergeben die Einkünfte dieses Jahres unter null, sonst 0 */
  neuerVerlustCent: Cent;
  vortragAbzugCent: Cent;
  ruecktragAbzugCent: Cent;
  ruecktragAusJahr: number | null;
  personen: EstVerlustperson[];
}

export function leseVerlustabzug(l: HoldingLeser, jahr: number): Verlustangabe {
  const v: Verlustangabe = {
    vortrag: l.liste("vortrag", (p) => {
      if (!p.hat("bescheidVom")) p.melde("„bescheidVom“ fehlt: Datum des Bescheids über den verbleibenden Verlustvortrag. Ist er noch nicht da, null eintragen.");
      const x = { name: p.text("name"), festgestellt: p.groesserNull("festgestellt"), bescheidVom: p.hat("bescheidVom") ? p.tagOderNull("bescheidVom") : null };
      if (x.bescheidVom !== null && x.bescheidVom < tag(jahr, 1, 1)) p.melde(`Der Bescheid vom ${tagAlsText(x.bescheidVom)} kann nicht den Verlust zum 31.12.${jahr - 1} feststellen. Nimm den neuesten Bescheid.`);
      return x;
    }),
    ruecktrag: null,
  };
  if (!l.hat("ruecktrag")) l.melde("„ruecktrag“ fehlt. Ohne Verlust aus einem späteren Jahr null eintragen.");
  else if (l.roh("ruecktrag") !== null) {
    const r = l.abschnitt("ruecktrag");
    const jahre = ladeWissen("verluste", jahr).wert("ruecktragJahre");
    v.ruecktrag = { betrag: r.groesserNull("betrag"), ausJahr: r.ganzeZahl("ausJahr", jahr + 1, jahr + jahre) };
    r.unbekannteFelder();
  }
  return v;
}

/** Teilt im Verhältnis der Gewichte. Der letzte Anteil nimmt den Rest, damit die Summe stimmt. */
export function verteile(cent: Cent, gewichte: readonly Cent[]): Cent[] {
  const alle = summe(gewichte);
  if (alle === 0) return gewichte.map(() => 0);
  const teile = gewichte.map((g) => anteil(cent, g, alle));
  const letzter = gewichte.findLastIndex((g) => g > 0);
  return teile.map((t, i) => (i === letzter ? cent - summe(teile.filter((_, n) => n !== i)) : t));
}

/**
 * Verlustabzug nach § 10d EStG. `gesamtbetrag` ist der Gesamtbetrag der Einkünfte, negativ in einem Verlustjahr, `jePerson` die Einkünfte je Person.
 * Bei Paaren teilen sich Abzug und neuer Verlust im Verhältnis der Verluste jeder Person (§ 62d Abs. 2 EStDV, H 10d EStH).
 */
export function rechneVerluste(a: Einkommensteuerangaben, gesamtbetrag: Cent, jePerson: readonly Cent[]): EstVerluste | null {
  const angabe = a.verlustabzug;
  if (angabe === null && gesamtbetrag >= 0) return null;
  const zusammen = a.veranlagung === "zusammen";
  const vortraege = a.personen.map((p) => angabe?.vortrag.find((v) => v.name === p.name) ?? null);
  const vortrag = summe(vortraege.map((v) => v?.festgestellt ?? 0));
  const ruecktrag = angabe?.ruecktrag ?? null;
  const ruecktragCent = ruecktrag?.betrag ?? 0;
  const hoechstens = ladeWissen("verluste", a.jahr).wert("ruecktragHoechst") * (zusammen ? 2 : 1);
  if (ruecktragCent > hoechstens) throw new SteuernFehler(`„ruecktrag“: Höchstens ${alsText(hoechstens)} eines Verlusts gehen in frühere Jahre zurück (§ 10d Abs. 1 EStG).`);
  if (ruecktragCent > Math.max(gesamtbetrag, 0)) throw new SteuernFehler(`„ruecktrag“: ${alsText(ruecktragCent)} sind mehr, als ${a.jahr} abgezogen werden kann. Der Gesamtbetrag der Einkünfte ist ${alsText(gesamtbetrag)}. Der Rest geht in das Jahr davor oder in spätere Jahre, der Befehl „verluste“ teilt ihn auf (§ 10d Abs. 1 EStG).`);
  if (ruecktragCent > 0 && vortrag > 0 && ruecktragCent + vortrag > hoechsterAbzug("einkommensteuer", gesamtbetrag, a.jahr, zusammen)) {
    throw new SteuernFehler(`Verlustvortrag und Verlustrücktrag haben ${a.jahr} zusammen nicht Platz. Welcher zuerst abgezogen wird, haben wir amtlich nicht belegt gefunden (§ 10d Abs. 1 und 2 EStG). Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.`);
  }
  const { abzug } = verlustabzug("einkommensteuer", gesamtbetrag, vortrag, a.jahr, zusammen);
  const neu = Math.max(0 - gesamtbetrag, 0);
  const abgezogen = verteile(abzug, vortraege.map((v) => v?.festgestellt ?? 0));
  const verluste = verteile(neu, jePerson.map((c) => Math.max(0 - c, 0)));
  return {
    neuerVerlustCent: neu, vortragAbzugCent: abzug, ruecktragAbzugCent: ruecktragCent, ruecktragAusJahr: ruecktrag?.ausJahr ?? null,
    personen: a.personen.map((p, i) => {
      const [beginn, ab, dazu] = [vortraege[i]?.festgestellt ?? 0, abgezogen[i] ?? 0, verluste[i] ?? 0];
      return { name: p.name, vortragJahresbeginnCent: beginn, bescheidVom: vortraege[i]?.bescheidVom ?? null, abgezogenCent: ab, neuerVerlustCent: dazu, vortragJahresendeCent: beginn - ab + dazu };
    }),
  };
}

export function verlustRechenweg(v: EstVerluste | null, jahr: number, zusammen: boolean): string[] {
  if (v === null) return [];
  const wer = (name: string): string => (zusammen ? `${name}: ` : "");
  const w = ladeWissen("verluste", jahr);
  return [
    ...(v.neuerVerlustCent > 0 ? [`Die Einkünfte ergeben zusammen einen Verlust von ${alsText(v.neuerVerlustCent)}. Altersentlastungsbetrag, Entlastungsbetrag für Alleinerziehende und Sonderausgaben erhöhen ihn nicht (R 10d Abs. 1 EStR).`] : []),
    ...(v.ruecktragAbzugCent > 0 ? [`Verlust aus ${v.ruecktragAusJahr}, zurückgetragen: ${alsText(v.ruecktragAbzugCent)} (§ 10d Abs. 1 EStG).`] : []),
    ...(v.vortragAbzugCent > 0 ? [`Verlust aus früheren Jahren: abgezogen ${alsText(v.vortragAbzugCent)}. Bis ${alsText(w.wert("vortragSockel") * (zusammen ? 2 : 1))} Gesamtbetrag der Einkünfte zählt er voll, darüber nur zu ${w.wert("vortragDarueber")} % (§ 10d Abs. 2 EStG).`] : []),
    ...v.personen.filter((p) => p.vortragJahresbeginnCent + p.vortragJahresendeCent > 0).map((p) => `${wer(p.name)}Verlustvortrag am 31.12.${jahr - 1} ${alsText(p.vortragJahresbeginnCent)}, abgezogen ${alsText(p.abgezogenCent)}, neu ${alsText(p.neuerVerlustCent)}, am 31.12.${jahr} ${alsText(p.vortragJahresendeCent)}${p.neuerVerlustCent > 0 ? " vor einem Rücktrag" : ""}.`),
  ];
}

export const verlustOffen = (v: EstVerluste | null, jahr: number): string[] => (v?.personen ?? [])
  .filter((p) => p.vortragJahresbeginnCent > 0 && p.bescheidVom === null)
  .map((p) => `${p.name}: Der Bescheid über den Verlustvortrag zum 31.12.${jahr - 1} fehlt noch. Abgezogen wird nur, was dort steht (R 10d Abs. 7 EStR).`);

export function verlustHinweise(v: EstVerluste | null, jahr: number): string[] {
  if (v === null) return [];
  return [
    ...(v.personen.some((p) => p.vortragJahresbeginnCent > 0) ? [`Am 31.12.${jahr - 1} war ein Verlustvortrag festgestellt. Dann ist eine Steuererklärung für ${jahr} Pflicht (§ 56 Satz 2 EStDV).`] : []),
    ...(v.neuerVerlustCent > 0 ? [`Der Verlust geht ohne Antrag zuerst in die Jahre ${jahr - 1} und ${jahr - 2} zurück. Du kannst darauf nur ganz verzichten, nicht auf einen Teil (§ 10d Abs. 1 Satz 6 EStG). Was jeder Weg bringt, rechnet der Befehl „verluste“.`] : []),
    ...(v.personen.some((p) => p.vortragJahresendeCent > 0) ? [`Das Finanzamt stellt den übrigen Verlust zum 31.12.${jahr} mit einem eigenen Bescheid fest. Nimm für ${jahr + 1} den Betrag von dort und vergleiche ihn mit dieser Rechnung.`] : []),
  ];
}

export function verlustEintragungen(v: EstVerluste | null, jahr: number): EstEintragung[] {
  const z = ladeWissen("verluste", jahr).datei.zeilen["vortrag"];
  return (v?.personen ?? []).flatMap((p, i) => (p.vortragJahresbeginnCent === 0 ? [] : [{
    formular: "Anlage Sonstiges", text: `Verbleibender Verlustvortrag zum 31.12.${jahr - 1} festgestellt${(v?.personen.length ?? 0) > 1 ? `, Person ${i === 0 ? "A" : "B"}` : ""}: 1 = Ja`, eingabe: "1",
    zeile: z?.zeile ?? null, kennzahl: z?.kennzahl ?? null,
  }]));
}

