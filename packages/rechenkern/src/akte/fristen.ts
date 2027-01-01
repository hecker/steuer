/** Alle Fristen, die aus der Akte selbst folgen: Meldungen, Vorauszahlungen, Erklärungen, Abschluss, Offenlegung und eigene. */
import { type Tag, jahrVon, keinWerktag, landesfeiertage, monatsende, naechsterWerktag, plusMonate, tag, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { type Zeitraum, abgabefrist, zeitraeumeImJahr } from "../umsatzsteuer/zeitraum.ts";
import { type Akte, type Aktenjahr, type Jahrespunkt, PUNKTE, type Uebersichtsfrist, VORAUSZAHLUNGEN, type Vorauszahlungssteuer } from "./format.ts";

const FERTIG = ["abgegeben", "bescheid-da", "erledigt", "offengelegt"];

type Angaben = Pick<Uebersichtsfrist, "kennung" | "art" | "titel" | "grundlage"> & Partial<Pick<Uebersichtsfrist, "ab" | "erledigtAm" | "freiwillig" | "hinweise" | "datei">> & {
  gesetzlich: Tag;
  /** false: Ob sich der Tag am Wochenende verschiebt, ist nicht belegt oder nicht so geregelt. */
  verschiebt?: boolean;
  /** Schon verschobener Tag aus einer anderen Rechnung */
  faellig?: Tag;
};

export function frist(akte: Akte, heute: Tag, a: Angaben): Uebersichtsfrist {
  const verschiebt = a.verschiebt ?? true;
  const faellig = a.faellig ?? (verschiebt ? naechsterWerktag(a.gesetzlich) : a.gesetzlich);
  const erledigtAm = a.erledigtAm ?? null;
  const freiwillig = a.freiwillig ?? false;
  const landesfeiertag = verschiebt ? landesfeiertage(jahrVon(faellig)).get(faellig) : undefined;
  return {
    kennung: a.kennung, akte: akte.name, art: a.art, titel: a.titel, faellig, ab: a.ab ?? null, gesetzlich: a.gesetzlich,
    verschobenWegen: faellig === a.gesetzlich ? null : keinWerktag(a.gesetzlich),
    stand: erledigtAm !== null ? "erledigt" : faellig >= heute ? "offen" : freiwillig ? "verstrichen" : "ueberfaellig",
    erledigtAm, abgabe: null, zuSpaet: erledigtAm !== null && erledigtAm > faellig, freiwillig, tageNoch: tageZwischen(heute, faellig), grundlage: a.grundlage,
    hinweise: [...(a.hinweise ?? []), ...(landesfeiertag ? [`In einzelnen Ländern oder Orten ist an diesem Tag Feiertag (${landesfeiertag}). Dort kann die Frist einen Werktag später enden. Sicher ist der genannte Tag.`] : [])],
    datei: a.datei ?? akte.pfad,
  };
}

/** Zeiträume ab dem Beginn. Der erste zählt auch, wenn die Tätigkeit mitten darin begann. */
const zeitraeume = (jahr: number, rhythmus: Zeitraum["rhythmus"], seit: Tag | null): Zeitraum[] => zeitraeumeImJahr(jahr, rhythmus).filter((z) => seit === null || z.bis >= seit);

function meldungen(akte: Akte, j: Aktenjahr, heute: Tag): Uebersichtsfrist[] {
  const m = j.meldungen;
  if (m === null) return [];
  const umsatzsteuer = ladeWissen("umsatzsteuer", j.jahr);
  const eigene = ladeWissen("uebersicht", j.jahr);
  const neu = (a: Omit<Angaben, "art">): Uebersichtsfrist => frist(akte, heute, { ...a, art: "meldung" });
  const ergebnis: Uebersichtsfrist[] = [];
  if (m.voranmeldung !== "keine") {
    const alle = zeitraeume(j.jahr, m.voranmeldung, akte.seit);
    const erster = alle[0];
    if (m.voranmeldung === "monat" && m.dauerfristverlaengerung && erster) {
      const f = abgabefrist(erster.bis, false, umsatzsteuer);
      ergebnis.push(neu({ kennung: `sondervorauszahlung-${j.jahr}`, titel: `Sondervorauszahlung ${j.jahr} zur Umsatzsteuer anmelden und zahlen`, gesetzlich: f.gesetzlich, grundlage: "§ 48 UStDV, § 108 Abs. 3 AO" }));
    }
    for (const z of alle) {
      const f = abgabefrist(z.bis, m.dauerfristverlaengerung, umsatzsteuer);
      ergebnis.push(neu({ kennung: `voranmeldung-${z.schluessel}`, titel: `Umsatzsteuer-Voranmeldung ${z.bezeichnung} abgeben und zahlen`, ab: z.bis, gesetzlich: f.gesetzlich, grundlage: `§ 18 Abs. 1 UStG${m.dauerfristverlaengerung ? ", § 46 UStDV" : ""}, § 108 Abs. 3 AO` }));
    }
  }
  if (m.zusammenfassendeMeldung !== "keine") {
    const wissen = ladeWissen("zusammenfassende-meldung", j.jahr);
    for (const z of zeitraeume(j.jahr, m.zusammenfassendeMeldung, akte.seit)) {
      ergebnis.push(neu({
        kennung: `zusammenfassende-meldung-${z.schluessel}`, titel: `Zusammenfassende Meldung ${z.bezeichnung} abgeben`, ab: z.bis, gesetzlich: abgabefrist(z.bis, false, wissen).gesetzlich, grundlage: "§ 18a UStG, § 108 Abs. 3 AO",
        hinweise: ["Nur nötig, wenn es in diesem Zeitraum Umsätze mit Firmen in anderen EU-Ländern gab. Gab es keine, hak sie ab."],
      }));
    }
  }
  if (m.lohnsteuer !== "keine") {
    const perioden = m.lohnsteuer === "jahr" ? [{ schluessel: String(j.jahr), bezeichnung: String(j.jahr), bis: tag(j.jahr, 12, 31) }] : zeitraeume(j.jahr, m.lohnsteuer, akte.seit);
    for (const z of perioden) {
      const folgemonat = monatsende(z.bis, 1);
      ergebnis.push(neu({
        kennung: `lohnsteuer-${z.schluessel}`, titel: `Lohnsteuer-Anmeldung ${z.bezeichnung} abgeben und zahlen`, grundlage: "§ 41a Abs. 1 EStG, § 108 Abs. 3 AO", ab: z.bis,
        gesetzlich: tag(jahrVon(folgemonat), Number(folgemonat.slice(5, 7)), eigene.wert("lohnsteuerTag")),
      }));
    }
  }
  return ergebnis;
}

const VORAUSZAHLUNG: Readonly<Record<Vorauszahlungssteuer, { wert: "einkommensteuer" | "gewerbesteuer"; grundlage: string }>> = {
  einkommensteuer: { wert: "einkommensteuer", grundlage: "§ 37 Abs. 1 EStG, § 108 Abs. 1 AO, § 193 BGB" },
  koerperschaftsteuer: { wert: "einkommensteuer", grundlage: "§ 31 Abs. 1 KStG, § 37 Abs. 1 EStG, § 108 Abs. 1 AO, § 193 BGB" },
  gewerbesteuer: { wert: "gewerbesteuer", grundlage: "§ 19 Abs. 1 GewStG, § 108 Abs. 1 AO, § 193 BGB" },
};

function vorauszahlungen(akte: Akte, j: Aktenjahr, heute: Tag): Uebersichtsfrist[] {
  const wissen = ladeWissen("uebersicht", j.jahr);
  return j.vorauszahlungen.flatMap(({ steuer, quartale }) => quartale.map((q) => {
    const { wert, grundlage } = VORAUSZAHLUNG[steuer];
    // Die vier Tage liegen je drei Monate auseinander: März, Juni … oder Februar, Mai …
    const monat = wissen.wert(`${wert}VorauszahlungMonat`) + 3 * (q - 1);
    return frist(akte, heute, {
      kennung: `vorauszahlung-${steuer}-${j.jahr}-Q${q}`, art: "zahlung", titel: `Vorauszahlung ${VORAUSZAHLUNGEN[steuer]} ${q}. Quartal ${j.jahr}`,
      gesetzlich: tag(j.jahr, monat, wissen.wert(`${wert}VorauszahlungTag`)), grundlage,
      hinweise: [`Der Betrag steht im letzten Bescheid über Vorauszahlungen${steuer === "gewerbesteuer" ? " der Gemeinde" : ""}.`],
    });
  }));
}

/** Der Tag eines Bescheids sagt nicht, wann abgegeben wurde. Die Abgabe ist erledigt, ob rechtzeitig, bleibt offen. */
function jahrespunktfrist(akte: Akte, j: Aktenjahr, p: Jahrespunkt, heute: Tag): Uebersichtsfrist | null {
  const f = jahresfrist(akte, j, p, heute);
  if (f && p.ergebnis === "abgelehnt" && p.am) return { ...f, hinweise: [`Die Abgabe vom ${tagAlsText(p.am)} wurde abgelehnt und zählt nicht. Berichtige sie und gib sie neu ab.`, ...f.hinweise] };
  return f && p.stand === "bescheid-da" ? { ...f, erledigtAm: null, zuSpaet: false } : f;
}

/** Frist für einen Punkt des Jahres, vor der Verschiebung auf einen Werktag */
function jahresfrist(akte: Akte, j: Aktenjahr, p: Jahrespunkt, heute: Tag): Uebersichtsfrist | null {
  if (p.stand === "nicht-noetig") return null;
  const art = PUNKTE[akte.art][p.schluessel];
  if (!art) return null;
  const silvester = tag(j.jahr, 12, 31);
  const basis = { kennung: `${p.schluessel}-${j.jahr}`, ab: tag(j.jahr + 1, 1, 1), erledigtAm: FERTIG.includes(p.stand) && p.ergebnis !== "abgelehnt" ? p.am : null };
  if (art.frist !== "erklaerung") {
    const gesetzlich = monatsende(silvester, ladeWissen("jahresabschluss", j.jahr).wert(art.frist));
    const grund = keinWerktag(gesetzlich);
    return frist(akte, heute, {
      ...basis, gesetzlich, verschiebt: false, grundlage: art.grundlage,
      art: p.schluessel === "offenlegung" ? "offenlegung" : "abschluss", titel: p.schluessel === "offenlegung" ? `Abschluss ${j.jahr} beim Unternehmensregister einreichen` : p.schluessel === "abschluss" ? `Jahresabschluss ${j.jahr} aufstellen` : `Abschluss ${j.jahr} feststellen und über den Gewinn beschließen`,
      hinweise: grund ? [`Der ${tagAlsText(gesetzlich)} ist kein Werktag (${grund}). Ob sich die Frist verschiebt, ist nicht belegt. Mach es vorher.`] : [],
    });
  }
  const titel = `${art.bezeichnung} ${j.jahr} abgeben`;
  const freiwillig = p.schluessel === "einkommensteuer" && !j.einkommensteuerPflicht;
  if (p.bis !== null) {
    const grund = keinWerktag(p.bis);
    return frist(akte, heute, {
      ...basis, art: "erklaerung", titel, gesetzlich: p.bis, verschiebt: false, grundlage: "Frist vom Finanzamt, §§ 109, 149 AO",
      hinweise: ["Diesen Tag hat das Finanzamt gesetzt oder verlängert. Er stammt aus der Akte.", ...(grund ? [`Der Tag ist kein Werktag (${grund}). Das Programm verschiebt ihn nicht, weil das von der Art des Schreibens abhängt (§ 108 Abs. 3 und 5 AO).`] : [])],
    });
  }
  if (freiwillig) {
    return frist(akte, heute, {
      ...basis, art: "erklaerung", titel: `Freiwillige ${art.bezeichnung} ${j.jahr} abgeben`, freiwillig: true, verschiebt: false,
      gesetzlich: tag(j.jahr + ladeWissen("uebersicht", j.jahr).wert("freiwilligJahre"), 12, 31), grundlage: "§ 46 Abs. 2 Nr. 8 EStG, § 169 Abs. 2 AO",
      hinweise: ["Gilt nur, wenn keine Pflicht besteht. Sonst ist die Erklärung viel früher fällig."],
    });
  }
  const fristen = ladeWissen("fristen", j.jahr);
  const monate = j.steuerberatung ? fristen.wert("steuererklaerungMitBeratung") : fristen.wert("steuererklaerung");
  return frist(akte, heute, {
    ...basis, art: "erklaerung", titel, gesetzlich: monatsende(silvester, monate),
    grundlage: art.grundlage.replace("§ 149 AO", `§ 149 Abs. ${j.steuerberatung ? 3 : 2} AO, § 108 Abs. 3 AO`),
    hinweise: j.steuerberatung ? ["Gilt nur, wenn eine Steuerberatung diese Erklärung macht. Das Finanzamt kann sie früher verlangen (§ 149 Abs. 4 AO). Dann trag den Tag unter „bis“ ein."] : [],
  });
}

/** Was die Umsatzsteuererklärung über die Voranmeldungen hinaus ergibt, ist ohne Bescheid fällig. Nach einem Bescheid gilt sein Tag. */
function umsatzsteuerzahlung(akte: Akte, j: Aktenjahr, heute: Tag): Uebersichtsfrist[] {
  const p = j.punkte.find((x) => x.schluessel === "umsatzsteuer");
  if (p?.stand !== "abgegeben" || p.am === null || p.ergebnis === "abgelehnt") return [];
  return [frist(akte, heute, {
    kennung: `zahlung-umsatzsteuer-${j.jahr}`, art: "zahlung", titel: `Nachzahlung laut Umsatzsteuererklärung ${j.jahr} bezahlen`,
    gesetzlich: plusMonate(p.am, ladeWissen("uebersicht", j.jahr).wert("umsatzsteuerNachzahlungMonate")), grundlage: "§ 18 Abs. 4 UStG, § 108 Abs. 3 AO",
    hinweise: ["Fällig einen Monat nach der Abgabe, auch ohne Bescheid. Zu zahlen ist nur, was über die Voranmeldungen hinausgeht. Trag Betrag und Zahltag unter „abgaben“ ein, auch 0 € oder eine Erstattung."],
  })];
}

const eigene = (akte: Akte, heute: Tag): Uebersichtsfrist[] => akte.weitere.map((w, i) => {
  const grund = keinWerktag(w.bis);
  const gleiche = akte.weitere.slice(0, i).filter((x) => x.bis === w.bis).length;
  return frist(akte, heute, {
    kennung: `eigene-${w.bis}${gleiche === 0 ? "" : `-${gleiche + 1}`}`, art: "eigene", titel: w.was, gesetzlich: w.bis, verschiebt: false, erledigtAm: w.erledigtAm, grundlage: "selbst eingetragen",
    hinweise: grund ? [`Der Tag ist kein Werktag (${grund}). Das Programm verschiebt ihn nicht.`] : [],
  });
});

export const fristenAusAkte = (akte: Akte, heute: Tag): Uebersichtsfrist[] => [
  ...akte.jahre.flatMap((j) => [...meldungen(akte, j, heute), ...vorauszahlungen(akte, j, heute), ...umsatzsteuerzahlung(akte, j, heute), ...j.punkte.flatMap((p) => jahrespunktfrist(akte, j, p, heute) ?? [])]),
  ...eigene(akte, heute),
];
