/** Fristen aus Dateien, die im Ordner der Akte liegen: Anteilstausch, Schenkung oder Erbschaft und Steuerbescheid. Gerechnet wird mit denselben Funktionen wie bei den einzelnen Befehlen. */
import { type Schaetzung, trenneSchaetzungen } from "../abgabe/schaetzung.ts";
import { berechneAnteilstausch } from "../anteilstausch/anteilstausch.ts";
import type { Nachweisfrist } from "../anteilstausch/sperrfrist.ts";
import { type Bescheidvergleich, vergleicheBescheid } from "../bescheid/bescheid.ts";
import type { Bescheidsteuer } from "../bescheid/format.ts";
import { leseBescheid } from "../bescheid/lesen.ts";
import type { Buchhaltung } from "../buchungen/format.ts";
import { leseBuchhaltung } from "../buchungen/lesen.ts";
import { type Tag, naechsterWerktag, plusMonate, plusTage, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { berechneSchenkung } from "../schenkung/schenkung.ts";
import { type GebuchteZahlung, gebuchteZahlungen } from "./abgaben.ts";
import { type Akte, PUNKTE, type Uebersichtsfrist, pruefzahl } from "./format.ts";
import { frist } from "./fristen.ts";

export interface Ordnerdatei {
  /** Ab dem durchsuchten Ordner, mit „/“ */
  pfad: string;
  text: string;
}

/** Eine geschätzte Angabe und die Datei, in der sie steht */
export type Dateischaetzung = Schaetzung & { datei: string };

/** Nimmt „schaetzungen“ heraus und merkt sie sich. Die Leser der Formate kennen das Feld nicht. */
export function ohneSchaetzungen(datei: Ordnerdatei, geschaetzt: Dateischaetzung[]): Ordnerdatei {
  const { text, schaetzungen } = trenneSchaetzungen(datei.text);
  geschaetzt.push(...schaetzungen.map((s) => ({ ...s, datei: datei.pfad })));
  return { ...datei, text };
}

export interface Beitrag {
  /** Nur bei einer Buchungsdatei */
  zahlungen?: GebuchteZahlung[];
  fristen: Uebersichtsfrist[];
  /** Widersprüche und was fehlt. Die Übersicht kann deshalb falsch oder unvollständig sein. */
  klaeren: string[];
  /** Nur bei einem Bescheid */
  bescheid: Bescheidvergleich | null;
}

export type Beilagenart = "anteilstausch" | "schenkung" | "bescheid" | "buchungen";
export const beilagenart = (format: string): Beilagenart | null => (/^steuern-(anteilstausch|schenkung|bescheid|buchungen)\//.exec(format)?.[1] ?? null) as Beilagenart | null;

/** Unterscheidet zwei Vorgänge vom selben Tag, ohne Namen zu nennen */
const kurzzahl = (text: string): string => pruefzahl(text).slice(0, 6);

const SOFORT = "Hol dir jetzt Hilfe: Es droht eine rückwirkende Steuer.";

function ausNachweis(akte: Akte, n: Nachweisfrist, gesellschaft: string, pfad: string, heute: Tag): Uebersichtsfrist {
  const erledigt = n.stand === "erbracht" || n.stand === "anerkannt" || n.stand === "verspaetet";
  const hinweise = [
    ...(heute <= n.stichtag ? ["Erst nach dem Stichtag schicken, vorher zählt er nicht."] : []),
    ...(n.stand === "fehlt" ? [`Nach der Datei fehlt er. Schick ihn sofort. ${SOFORT}`] : []),
    ...(n.stand === "abgelehnt" ? [`Das Finanzamt hat ihn nicht anerkannt. ${SOFORT}`] : []),
    ...(n.stand === "zu-frueh" ? [`Er kam vor dem Ende des Stichtags und zählt nicht. Schick ihn noch einmal.${n.frist < heute ? ` ${SOFORT}` : ""}`] : []),
    ...(n.stand === "abgegeben" ? ["Die Holding hat keine gesperrten Anteile mehr. Frag das Finanzamt, ob es den Nachweis noch braucht."] : []),
    ...(n.nichtEindeutig ? ["Ob dieser letzte Nachweis noch verlangt wird, ist nicht eindeutig. Gib ihn vorsichtshalber ab."] : []),
  ];
  return frist(akte, heute, {
    kennung: `nachweis-${n.stichtag}-${kurzzahl(gesellschaft)}`, ab: plusTage(n.stichtag, 1), art: "nachweis", titel: `Nachweis zur Sperrfrist schicken, Stichtag ${tagAlsText(n.stichtag)}`, gesetzlich: n.gesetzlich, faellig: n.frist,
    erledigtAm: erledigt ? n.eingegangen : null, freiwillig: n.stand === "abgegeben", grundlage: "§ 22 Abs. 3 UmwStG, § 108 Abs. 3 AO", hinweise, datei: pfad,
  });
}

function ausTausch(akte: Akte, { pfad, text }: Ordnerdatei, heute: Tag): Beitrag {
  const e = berechneAnteilstausch(text, heute);
  if (e.sperrfrist === null || e.buchwert.ergebnis === "nicht-moeglich") return { fristen: [], bescheid: null, klaeren: [`„${pfad}“: Nach diesen Angaben war der Buchwert nicht möglich. Fristen für die Nachweise gibt es deshalb nicht. Hol dir Hilfe.`] };
  return {
    bescheid: null,
    fristen: e.nachweise.map((n) => ausNachweis(akte, n, e.gesellschaft, pfad, heute)),
    klaeren: e.nachweise.filter((n) => n.stand === "verspaetet").map((n) => `Der Nachweis zum Stichtag ${tagAlsText(n.stichtag)} kam zu spät. Ob das Finanzamt ihn berücksichtigt, ist offen. Lass es schriftlich klären.`),
  };
}

function ausSchenkung(akte: Akte, { pfad, text }: Ordnerdatei, heute: Tag): Beitrag {
  const e = berechneSchenkung(text, heute);
  if (!e.anzeige.noetig || e.anzeige.frist === null) return { fristen: [], klaeren: [], bescheid: null };
  const beschenkt = e.art === "schenkung" && akte.name === e.an && e.anzeige.beschenkter !== null;
  const ab = e.anzeige.beschenkter && beschenkt ? e.anzeige.beschenkter.frist : e.anzeige.frist;
  return {
    klaeren: [], bescheid: null,
    fristen: [frist(akte, heute, {
      kennung: `anzeige-${e.am}-${kurzzahl(`${e.von}\n${e.an}`)}`, ab: e.am, art: "anzeige", titel: `${e.art === "schenkung" ? `Schenkung vom ${tagAlsText(e.am)}${e.am > heute ? " (geplant)" : ""}` : `Erbschaft, Todestag ${tagAlsText(e.am)},`} beim Finanzamt anzeigen`,
      gesetzlich: ab, faellig: ab, grundlage: "§ 30 ErbStG, § 108 Abs. 3 AO", datei: pfad,
      hinweise: [
        "Drei Monate, nachdem du davon erfahren hast. Die Vorlage liefert „pnpm steuern schenkung … --schreiben“.",
        ...(e.anzeige.beschenkter && !beschenkt ? ["Schenker und Beschenkter haben verschiedene Fristen. Hier steht die frühere, die des Schenkers."] : []),
      ],
    })],
  };
}

/** Welcher Punkt der Akte gehört zu dieser Steuer im Bescheid? Der Soli hat keinen eigenen. */
const PUNKT_ZU: Readonly<Record<Bescheidsteuer, string | null>> = {
  einkommensteuer: "einkommensteuer", koerperschaftsteuer: "koerperschaftsteuer", umsatzsteuer: "umsatzsteuer", gewerbesteuermessbetrag: "gewerbesteuer", solidaritaetszuschlag: null,
};

function ausBescheid(akte: Akte, { pfad, text }: Ordnerdatei, heute: Tag): Beitrag {
  const e = vergleicheBescheid(leseBescheid(text), heute);
  const steuer = e.steuern[0];
  const ueber = e.steuern.filter((s) => s.steuer !== "solidaritaetszuschlag" || e.steuern.length === 1).map((s) => s.bezeichnung).join(", ");
  const vom = `Bescheid über ${ueber} ${e.jahr} vom ${tagAlsText(e.bescheiddatum)}`;
  const zahlungen = e.steuern.flatMap((s) => s.zahlungBis ?? []).sort();
  const jahr = akte.jahre.find((j) => j.jahr === e.jahr);
  const klaeren = e.steuern.flatMap((s) => {
    const schluessel = PUNKT_ZU[s.steuer];
    if (schluessel === null) return [];
    if (!PUNKTE[akte.art][schluessel]) return [`„${pfad}“ ist ein Bescheid über ${s.bezeichnung}. Das passt nicht zu dieser Akte. Liegt er im richtigen Ordner?`];
    const punkt = jahr?.punkte.find((p) => p.schluessel === schluessel);
    return punkt && punkt.stand !== "bescheid-da" ? [`${s.bezeichnung} ${e.jahr}: Ein Bescheid liegt im Ordner, in der Akte steht „${punkt.stand}“. Trag „bescheid-da“ mit dem ${tagAlsText(e.bescheiddatum)} ein.`] : [];
  });
  // „geprueft“ heißt: geprüft und bezahlt. Es gilt nur für genau diesen Bescheid.
  const punkte = e.steuern.flatMap((s) => PUNKT_ZU[s.steuer] ?? []).map((k) => jahr?.punkte.find((p) => p.schluessel === k));
  const geprueft = punkte.length > 0 && punkte.every((p) => p?.geprueft === true && p.am === e.bescheiddatum);
  const fertig = (f: Uebersichtsfrist): Uebersichtsfrist => (geprueft ? { ...f, stand: "erledigt" } : f);
  return {
    klaeren, bescheid: e,
    fristen: [
      frist(akte, heute, {
        kennung: `einspruch-${steuer?.steuer}-${e.jahr}-${e.bescheiddatum}`, art: "einspruch", titel: `Einspruch möglich gegen den ${vom}`, gesetzlich: e.einspruch.rechnerisch, faellig: e.einspruch.ende, freiwillig: true,
        grundlage: e.einspruch.grundlage === "monat" ? "§ 355 Abs. 1 AO, § 108 Abs. 3 AO" : "§ 356 Abs. 2 AO, § 108 Abs. 3 AO", datei: pfad,
        hinweise: ["Bis dahin den Bescheid prüfen. Ob sich ein Einspruch lohnt, sagt das Programm nicht.", ...(e.einspruch.grundlage === "jahr" ? ["Das Jahr gilt nur, wenn die Rechtsbehelfsbelehrung wirklich fehlt. Sonst ist es ein Monat."] : [])],
      }),
      ...(zahlungen[0] === undefined ? [] : [frist(akte, heute, {
        kennung: `nachzahlung-${steuer?.steuer}-${e.jahr}-${e.bescheiddatum}`, art: "zahlung", titel: `Nachzahlung laut ${vom}`, gesetzlich: zahlungen[0], faellig: zahlungen[0], grundlage: "§ 36 Abs. 4 EStG, § 18 Abs. 4 UStG", datei: pfad,
        hinweise: ["Nennt der Bescheid einen anderen Tag, gilt der aus dem Bescheid. Ein Einspruch verschiebt die Zahlung nicht.", ...(e.steuern.some((s) => s.steuer === "umsatzsteuer") ? ["Was du in der Umsatzsteuererklärung selbst erklärt hast, war schon einen Monat nach der Abgabe fällig."] : [])],
      })]),
    ].map(fertig),
  };
}

/** Rhythmus und Dauerfristverlängerung stehen auch in der Buchungsdatei. Weichen sie ab, ist eine der beiden Fristen falsch. */
function vergleicheBuchungen(akte: Akte, pfad: string, { jahr, firma }: Buchhaltung): string[] {
  if (akte.art === "person") return [`„${pfad}“ gehört zu einem Betrieb. Für ihn fehlt eine eigene Akte im eigenen Ordner. Seine Fristen fehlen hier.`];
  const m = akte.jahre.find((j) => j.jahr === jahr)?.meldungen;
  if (!m) return [];
  const dort = firma.voranmeldung === "befreit" ? "keine" : firma.voranmeldung;
  return [
    ...(dort !== m.voranmeldung ? [`Voranmeldungen ${jahr}: In der Akte steht „${m.voranmeldung}“, in „${pfad}“ „${firma.voranmeldung}“. Eines davon ist falsch. Welches, zeigt „pnpm steuern fristen“.`] : []),
    ...(dort !== "keine" && firma.dauerfristverlaengerung !== m.dauerfristverlaengerung ? [`Dauerfristverlängerung ${jahr}: In der Akte steht ${m.dauerfristverlaengerung}, in „${pfad}“ ${firma.dauerfristverlaengerung}. Eine der Fristen ist falsch.`] : []),
    ...(firma.dauerfristverlaengerungBis ? [`In „${pfad}“ endet die Dauerfristverlängerung mitten im Jahr. Das kann die Akte nicht abbilden. Die Fristen danach sind hier einen Monat zu spät.`] : []),
    ...(firma.ende ? [`In „${pfad}“ endet die Tätigkeit am ${tagAlsText(firma.ende)}. Beendete Betriebe unterstützt die Übersicht nicht.`] : []),
    ...(firma.gruendung !== null && akte.seit !== null && firma.gruendung !== akte.seit ? [`Beginn: In der Akte steht der ${tagAlsText(akte.seit)}, in „${pfad}“ der ${tagAlsText(firma.gruendung)}.`] : []),
    ...(firma.gruendung !== null && akte.seit === null && firma.gruendung >= "2025-01-01" ? [`Beginn: In „${pfad}“ steht der ${tagAlsText(firma.gruendung)}, in der Akte fehlt er unter „seit“.`] : []),
  ];
}

export function ausBeilage(akte: Akte, art: Beilagenart, roh: Ordnerdatei, heute: Tag, geschaetzt: Dateischaetzung[]): Beitrag {
  try {
    const datei = ohneSchaetzungen(roh, geschaetzt);
    if (art === "anteilstausch") return ausTausch(akte, datei, heute);
    if (art === "schenkung") return ausSchenkung(akte, datei, heute);
    if (art === "bescheid") return ausBescheid(akte, datei, heute);
    const { buchhaltung } = leseBuchhaltung(datei.text);
    return { fristen: [], klaeren: vergleicheBuchungen(akte, datei.pfad, buchhaltung), bescheid: null, zahlungen: akte.art === "person" ? [] : gebuchteZahlungen(buchhaltung, datei.pfad) };
  } catch (fehler) {
    if (!(fehler instanceof SteuernFehler)) throw fehler;
    const was = art === "buchungen" ? "Sie ist deshalb nicht mit der Akte verglichen" : "Ihre Fristen fehlen deshalb hier";
    return { fristen: [], bescheid: null, klaeren: [`„${roh.pfad}“ lässt sich nicht auswerten. ${was}: ${fehler.meldungen.join(" ")}`] };
  }
}

/** Ist ein Einspruch sicher vorbei, auch wenn der Bescheid keine Belehrung hatte und aus dem Ausland oder spät kam? Ein Jahr und zwei Monate reichen dafür. */
const einspruchSicherVorbei = (bescheid: Tag, heute: Tag): boolean => naechsterWerktag(plusMonate(bescheid, 14)) < heute;

/** „Bescheid da“ ohne Bescheiddatei: Die Einspruchsfrist läuft vielleicht noch, und niemand sieht sie. */
export function bescheideOhneDatei(akte: Akte, bescheide: readonly Bescheidvergleich[], heute: Tag): string[] {
  return akte.jahre.flatMap((j) => j.punkte.flatMap((p) => {
    if (p.stand !== "bescheid-da" || p.geprueft || p.am === null || einspruchSicherVorbei(p.am, heute)) return [];
    const da = bescheide.some((b) => b.jahr === j.jahr && b.bescheiddatum === p.am && b.steuern.some((s) => PUNKT_ZU[s.steuer] === p.schluessel));
    return da ? [] : [`${PUNKTE[akte.art][p.schluessel]?.bezeichnung} ${j.jahr}: Zum Bescheid vom ${tagAlsText(p.am)} fehlt die Bescheiddatei. Einspruchsfrist und Zahlung stehen deshalb nicht hier. Leg sie an, oder trag „geprueft“: true ein, wenn er schon geprüft und bezahlt ist.`];
  }));
}
