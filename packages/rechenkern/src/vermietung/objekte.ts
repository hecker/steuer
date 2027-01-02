import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { type AnlageV, VERMIETUNG_NICHT_UNTERSTUETZT, berechneAnlageV } from "./anlagev.ts";
import { fewoEintragungen } from "./ferienwohnung.ts";
import type { Vermietung } from "./format.ts";
import { EINNAHME_FELDER, type Objektdarlehen, VORJAHR_FELDER, type Vermietungen, type Vermietungsobjekt, type VorjahrFeld } from "./objekte-format.ts";
import { eintragshinweis } from "./zimmer.ts";

/** Ab dieser Abweichung nennt das Programm einen Wert auffällig. Eigene Schwelle, keine des Finanzamts. */
const AUFFAELLIG = { prozent: 20, cent: 200_00, abschreibungCent: 5_00 } as const;

export interface ObjektAnteil {
  name: string;
  /** z. B. "1/2" */
  anteil: string;
  /** Nach einer Kürzung wegen verbilligter Vermietung. Diese Zahl geht in die Einkommensteuer. */
  ueberschussCent: Cent;
  /** Anteil am Überschuss vor der Kürzung, ganze Euro. null, wenn die Zeile offen ist */
  eintragenEuro: number | null;
  zeile: number | null;
  kennzahl: string | null;
}

export interface Vorjahresvergleich {
  zeilen: { schluessel: VorjahrFeld | "ueberschuss"; text: string; vorjahrCent: Cent | null; jahrCent: Cent; auffaellig: boolean }[];
  hinweise: string[];
}

export interface AnlagenVObjekt extends Omit<AnlageV, "art" | "jahr" | "nichtUnterstuetzt"> {
  /** „lfd. Nr. der Anlage“. null: steuerfrei im Ausland oder Untervermietung, dann gibt es keine Anlage V */
  nummer: number | null;
  anteile: ObjektAnteil[];
  vorjahr: Vorjahresvergleich | null;
}

export interface AnlagenV {
  art: "anlagen-v";
  jahr: number;
  objekte: AnlagenVObjekt[];
  darlehen: { text: string; zahlungenCent: Cent; teile: { objekt: string; betragCent: Cent }[]; nichtAbziehbarCent: Cent; rechenweg: string }[];
  /** Ohne steuerfreie Objekte im Ausland */
  summe: {
    einnahmenCent: Cent;
    werbungskostenCent: Cent;
    kuerzungCent: Cent;
    ueberschussCent: Cent;
    /** Summe je Person für die Einkommensteuer */
    personen: { name: string; ueberschussCent: Cent }[];
  };
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

/** Teilt einen Betrag nach Gewichten. Die Teile ergeben zusammen genau den Betrag. */
function teile(cent: Cent, gewichte: readonly number[]): Cent[] {
  const gesamt = summe(gewichte);
  let bis = 0;
  let vergeben = 0;
  return gewichte.map((g) => {
    bis += g;
    const teil = anteil(cent, bis, gesamt) - vergeben;
    vergeben += teil;
    return teil;
  });
}

/** Zinsen folgen der tatsächlichen Verwendung des Geldes, nicht der Grundschuld (§ 9 Abs. 1 Satz 3 Nr. 1 EStG, H 21.2 EStH). */
function teileDarlehen(d: Objektdarlehen, objekte: ReadonlyMap<string, Vermietung>): AnlagenV["darlehen"][number] {
  const gewichte = [...d.verwendung.map((w) => w.betrag), d.andereZwecke];
  const jeObjekt = new Map<string, Cent>();
  let privat = 0;
  for (const art of ["schuldzinsen", "finanzierung"] as const) {
    const betraege = teile(summe(d.zahlungen.filter((z) => z.art === art).map((z) => z.betrag)), gewichte);
    d.verwendung.forEach((w, i) => {
      const betrag = betraege[i] ?? 0;
      objekte.get(w.objekt)?.ausgaben.push({ text: d.text, art, betrag, zuordnung: w.zuordnung });
      jeObjekt.set(w.objekt, (jeObjekt.get(w.objekt) ?? 0) + betrag);
    });
    privat += betraege.at(-1) ?? 0;
  }
  const zahlungenCent = summe(d.zahlungen.map((z) => z.betrag));
  const aufgeteilt = [...jeObjekt].map(([objekt, betragCent]) => ({ objekt, betragCent }));
  const verwendet = (objekt: string): Cent => summe(d.verwendung.filter((w) => w.objekt === objekt).map((w) => w.betrag));
  return {
    text: d.text, zahlungenCent, teile: aufgeteilt, nichtAbziehbarCent: privat,
    rechenweg: `${d.text}: ${alsText(zahlungenCent)} nach der Verwendung von ${alsText(summe(gewichte))}. ${aufgeteilt.map((t) => `„${t.objekt}“ ${alsText(verwendet(t.objekt))}, also ${alsText(t.betragCent)}`).join(". ")}.${d.andereZwecke > 0 ? ` Andere Zwecke ${alsText(d.andereZwecke)}, also ${alsText(privat)}. Das zählt hier nicht.` : ""}`,
  };
}

const gruppe = (schluessel: string): string => {
  if (/^erhaltungV(erteilt|or\d)$/.test(schluessel)) return "erhaltungVerteilt";
  if (schluessel === "erhaltungDirekt" || schluessel === "erhaltungAnteilig") return "erhaltungSofort";
  return schluessel.replace(/Angehoerige$/, "");
};

function vergleiche(a: AnlageV, v: NonNullable<Vermietungsobjekt["vorjahr"]>): Vorjahresvergleich {
  const felder = Object.keys(VORJAHR_FELDER) as VorjahrFeld[];
  const ergebnis = summe(felder.map((f) => (EINNAHME_FELDER.includes(f) ? 1 : -1) * (v.werte[f] ?? 0)));
  const vollstaendig = ergebnis === v.ueberschuss;
  const hinweise: string[] = [];
  const zeile = (schluessel: VorjahrFeld | "ueberschuss", text: string, vorjahrCent: Cent | null, jahrCent: Cent) => {
    const diff = vorjahrCent === null ? 0 : Math.abs(jahrCent - vorjahrCent);
    const fest = schluessel === "abschreibung" && a.abschreibung.methode === "linear";
    const auffaellig = fest ? diff > AUFFAELLIG.abschreibungCent : diff >= AUFFAELLIG.cent && diff * 100 >= Math.abs(vorjahrCent ?? 0) * AUFFAELLIG.prozent;
    if (auffaellig) hinweise.push(`${text}: ${alsText(vorjahrCent ?? 0)} im Jahr ${a.jahr - 1}, jetzt ${alsText(jahrCent)}.${fest ? " Linear ist sie sonst jedes Jahr gleich. Gründe sind z. B. ein Kauf im Lauf des Vorjahres, spätere Baukosten oder eine andere vermietete Fläche." : ""}`);
    return { schluessel, text, vorjahrCent, jahrCent, auffaellig };
  };
  const jetzt = (f: VorjahrFeld): Cent => summe(a.positionen.filter((p) => gruppe(p.schluessel) === f).map((p) => p.betragCent));
  const zeilen = felder.map((f) => zeile(f, VORJAHR_FELDER[f], v.werte[f] ?? (vollstaendig ? 0 : null), jetzt(f))).filter((z) => z.jahrCent !== 0 || (z.vorjahrCent ?? 0) !== 0);
  zeilen.push(zeile("ueberschuss", "Überschuss vor einer Kürzung", v.ueberschuss, a.einnahmenCent - a.werbungskostenCent));
  if (!vollstaendig) hinweise.push(`Die Werte aus ${a.jahr - 1} gehen nicht auf: Einnahmen minus Kosten ergeben ${alsText(ergebnis)}, als Überschuss stehen dort ${alsText(v.ueberschuss)}. Es fehlt eine Zeile, oder eine Zahl ist falsch abgeschrieben. Nicht genannte Zeilen sind nicht verglichen.`);
  return { zeilen, hinweise };
}

function rechneObjekt(o: Vermietungsobjekt, personA: string | undefined, paar: boolean): AnlagenVObjekt {
  const { art: _art, jahr, nichtUnterstuetzt: _nicht, ...a } = berechneAnlageV(o.angaben, paar);
  const wissen = ladeWissen("vermietung", jahr);
  const unter = a.zimmer?.untervermietung ?? null;
  const euro = unter ? unter.eintragenEuro : a.positionen.find((p) => p.schluessel === "ueberschuss")?.eintragenEuro ?? null;
  const gewichte = o.eigentuemer.map((e) => e.zaehler * (o.eigentuemer.find((x) => x !== e)?.nenner ?? 1));
  const [cent, ganze] = [teile(a.ueberschussCent, gewichte), euro === null ? null : teile(euro, gewichte)];
  const anteile = o.eigentuemer.map((e, i) => {
    const z = ganze && wissen.zeile(`${unter ? "untervermietung" : "zurechnung"}${e.name === personA ? "A" : "B"}`);
    return { name: e.name, anteil: `${e.zaehler}/${e.nenner}`, ueberschussCent: cent[i] ?? 0, eintragenEuro: ganze?.[i] ?? null, zeile: z?.zeile ?? null, kennzahl: z?.kennzahl ?? null };
  });
  const hinweise = unter ? a.hinweise.map((h) => (h === eintragshinweis(unter) ? eintragshinweis(unter, anteile) : h)) : a.hinweise;
  return {
    nummer: null, ...a, anteile, hinweise,
    vorjahr: o.vorjahr && vergleiche({ art: "anlage-v", jahr, nichtUnterstuetzt: [], ...a }, o.vorjahr),
  };
}

/** Je Objekt eine Anlage V, dazu die Summe je Person für die Einkommensteuer */
export function berechneAnlagenV(v: Vermietungen): AnlagenV {
  const objekte = v.objekte.map((o) => ({ ...o, angaben: { ...o.angaben, ausgaben: [...o.angaben.ausgaben] } }));
  const darlehen = v.darlehen.map((d) => teileDarlehen(d, new Map(objekte.map((o) => [o.angaben.objekt, o.angaben]))));
  const fehler: string[] = [];
  const gerechnet = objekte.flatMap((o) => {
    try {
      return [rechneObjekt(o, v.personen[0], v.personen.length > 1)];
    } catch (e) {
      if (!(e instanceof SteuernFehler)) throw e;
      fehler.push(...e.meldungen.map((m) => `„${o.angaben.objekt}“: ${m}`));
      return [];
    }
  });
  if (fehler.length > 0) throw new SteuernFehler(fehler);

  // Was für jedes Objekt gilt, steht nur einmal da.
  const fuerAlle = gerechnet.length > 1 ? (gerechnet[0]?.hinweise ?? []).filter((h) => gerechnet.every((o) => o.hinweise.includes(h))) : [];
  for (const o of gerechnet) o.hinweise = o.hinweise.filter((h) => !fuerAlle.includes(h));
  const zaehlt = gerechnet.filter((o) => o.ausland === null || o.ausland.folge === "steuerpflichtig");
  // Untervermietung steht in der Anlage V-Sonstige, nicht in einer Anlage V.
  const mitAnlage = zaehlt.filter((o) => !o.zimmer?.untervermietung);
  mitAnlage.forEach((o, i) => { o.nummer = i + 1; });
  // Auf einer Anlage V-FeWo stehen mehrere Wohnungen untereinander, jede nennt ihre Anlage V.
  const angaben = new Map(objekte.map((o) => [o.angaben.objekt, o.angaben]));
  mitAnlage.filter((o) => o.ferienwohnung).forEach((o, platz) => {
    const v = angaben.get(o.objekt);
    if (o.ferienwohnung && v?.ferienwohnung) o.ferienwohnung = { ...o.ferienwohnung, eintragungen: fewoEintragungen(v, v.ferienwohnung, o.nummer ?? 0, platz) };
  });
  const auf = (wert: (o: AnlagenVObjekt) => Cent): Cent => summe(zaehlt.map(wert));
  return {
    art: "anlagen-v", jahr: v.jahr, objekte: gerechnet, darlehen,
    summe: {
      einnahmenCent: auf((o) => o.einnahmenCent), werbungskostenCent: auf((o) => o.werbungskostenCent), kuerzungCent: auf((o) => o.kuerzungCent), ueberschussCent: auf((o) => o.ueberschussCent),
      personen: v.personen.map((name) => ({ name, ueberschussCent: auf((o) => o.anteile.find((a) => a.name === name)?.ueberschussCent ?? 0) })),
    },
    hinweise: [
      ...v.hinweise,
      ...fuerAlle,
      ...(zaehlt.length < gerechnet.length ? ["Steuerfreie Objekte im Ausland bekommen keine Anlage V und fehlen in der Summe."] : []),
      ...(mitAnlage.length > 1 ? ["Jedes Objekt bekommt eine eigene Anlage V. Die Summe ist für die Einkommensteuer, ein Feld dafür kennen wir in der Anlage V nicht."] : []),
      ...(gerechnet.some((o) => o.anteile.length > 1 && !o.zimmer?.untervermietung) ? ["Gemeinsames Eigentum: Ihr füllt je Objekt nur eine Anlage V aus. Eine eigene Erklärung für die Gemeinschaft entfällt in der Regel, wenn ihr zusammen veranlagt werdet, die Einkünfte einfach zu ermitteln sind und die Aufteilung feststeht (AEAO zu § 180 AO, Nr. 4). Verlangt das Finanzamt sie trotzdem, sprich mit einer Steuerberatung."] : []),
      ...(gerechnet.some((o) => o.anteile.length > 1 && o.zimmer?.untervermietung) ? ["Gemeinsame Untervermietung: Steht ihr beide im Mietvertrag und vermietet zusammen, gehört das Ergebnis jedem zur Hälfte, wenn ihr nichts anderes vereinbart habt (§ 742 BGB). Jeder trägt seinen Teil bei sich in die Anlage V-Sonstige ein. Eine eigene Erklärung für die Gemeinschaft entfällt in der Regel wie bei gemeinsamem Eigentum (AEAO zu § 180 AO, Nr. 4)."] : []),
      ...(darlehen.length > 0 ? ["Aufgeteilte Darlehen: Heb auf, was zeigt, wofür das Geld ausgegeben wurde, z. B. Kontoauszüge und Rechnungen. Auf welchem Grundstück die Grundschuld liegt, zählt nicht (H 21.2 EStH). Das Programm bleibt jedes Jahr beim Verhältnis der Verwendung, auch wenn das Darlehen kleiner wird."] : []),
    ],
    nichtUnterstuetzt: VERMIETUNG_NICHT_UNTERSTUETZT,
  };
}
