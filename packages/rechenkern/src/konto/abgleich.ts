/**
 * Vergleicht Kontoumsätze mit Buchungen. Jeder Umsatz und jede Buchung landet in genau einer Liste.
 * Vom Sicheren zum Unsicheren: Entscheidung des Menschen, Rechnungsnummer, gleicher Tag, wenige Tage Abstand, Summe mehrerer Buchungen.
 * Gibt es mehr als eine Möglichkeit, bleibt der Umsatz offen.
 * „Alles erklärt“ heißt: Jeder Umsatz und jede bezahlte Buchung im Zeitraum ist bestätigt, und kein Umsatz blieb ungeprüft.
 */
import type { Buchhaltung, Firma } from "../buchungen/format.ts";
import { type Tag, jahrVon, monatVon, plusTage, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { type Kontostand, kontoKurz, pruefeAuszuege } from "./auszuege.ts";
import { type ERKLAERUNGEN_BUCHUNG, KEINE_ANGABEN, type ERKLAERUNGEN_UMSATZ, type Kontoangaben, type Kontoauszug, type Umsatz } from "./format.ts";
import { type Gegenprobe, ibanForm, nahe, pruefeUmbuchungen, zielkonto } from "./umbuchungen.ts";
import { type Zahlung, eindeutigeNummern, enthalteneEntnahmen, gleicheNummer, gleicheReihe, nummernsuche, rechnungsnummern, zahlungen, ziffernVon } from "./zahlungen.ts";

export const KONTO_NICHT_UNTERSTUETZT: readonly string[] = [
  "Holdingdatei: Der Abgleich geht nur mit der Buchungsdatei",
  "Andere Formate als CAMT.053 (Version 02 und 08), MT940, CSV, Excel (XLSX) und die Auszugsdatei, z. B. MT942. ZIP vorher entpacken",
  "PDF direkt einlesen. Der Auszug muss vorher in eine Auszugsdatei übertragen werden, und das PDF muss Anfangs- und Endstand nennen. Falsche Tage und Namen und zwei Fehler, die sich aufheben, erkennt die Prüfung nicht",
  "Konten und Umsätze in anderer Währung als Euro",
  "Vorgemerkte Umsätze, sie zählen nicht",
  "Einzelbeträge in Sammelumsätzen und Entgelte, die CAMT.053 extra nennt. Verglichen wird der ganze Umsatz",
  "Mehrere CSV- oder mehrere Excel-Dateien mit verschiedenem Aufbau in einem Lauf",
  "Ob eine Buchung steuerlich richtig ist. Verglichen werden nur Betrag, Tag und Nummern im Text",
];

/** So weit dürfen Buchung und Kontoauszug auseinanderliegen, damit das Programm sie einander vorschlägt, auch bei gleicher Nummer. */
const TAGE_VORSCHLAG = 5;
/** Bis dahin nennt es die Buchung als Möglichkeit, der Umsatz bleibt offen. */
const TAGE_MOEGLICH = 31;
/** So weit darf der Betrag ohne Rechnungsnummer abweichen, damit beide zusammen gezeigt werden. */
const PROZENT_ABWEICHUNG = 5;
/** Mehr offene Buchungen an einem Tag ergeben zu viele zufällig passende Summen. */
const HOECHSTENS_JE_SUMME = 12;

export interface Gruppe {
  umsaetze: string[];
  buchungen: string[];
  umsaetzeCent: Cent;
  buchungenCent: Cent;
  grund: string;
}
export interface Zuordnung extends Gruppe {
  bestaetigt: boolean;
}
export interface OhneBuchung {
  umsaetze: string[];
  erklaerung: (typeof ERKLAERUNGEN_UMSATZ)[number] | "ohne-betrag";
  bestaetigt: boolean;
  grund: string;
}
export interface OhneKonto {
  buchungen: string[];
  erklaerung: (typeof ERKLAERUNGEN_BUCHUNG)[number];
}
export interface Datumsabweichung {
  umsatz: string;
  buchung: string;
  buchungstag: Tag;
  zahlungsdatum: Tag | null;
  /** positiv: Der Umsatz steht später auf dem Konto als in der Buchung */
  tage: number | null;
  /** null: gleiches Jahr und gleicher Voranmeldungszeitraum */
  folge: string | null;
  /** Der Mensch hat das Datum in der Buchung geprüft */
  geprueft: boolean;
}
export interface Einzelpunkt {
  id: string;
  hinweis: string | null;
}

export interface Kontoabgleich {
  art: "konto";
  jahr: number;
  firma: string;
  /** teilweise-geprueft: Nichts ist offen, aber es gibt Umsätze aus anderen Jahren oder keinen aus diesem */
  ergebnis: "alles-erklaert" | "teilweise-geprueft" | "bestaetigen" | "offen";
  /** true: Jeder Auszug geht rechnerisch auf und schließt an den nächsten an */
  vollstaendigkeitGeprueft: boolean;
  konten: Kontostand[];
  vergleich: {
    umsaetzeCent: Cent;
    buchungenCent: Cent;
    ohneBuchungCent: Cent;
    /** Teil des Unterschieds: nicht geprüfte Umsätze aus anderen Jahren */
    anderesJahrCent: Cent;
    /** Umsätze minus alles, was bezahlte Buchungen und Erklärungen dazu sagen */
    unterschiedCent: Cent;
    endstandLautAuszugCent: Cent | null;
    endstandLautBuchungenCent: Cent | null;
    stimmt: boolean;
  };
  zuordnungen: Zuordnung[];
  ohneBuchung: OhneBuchung[];
  ohneKonto: OhneKonto[];
  fehltInBuchungen: Einzelpunkt[];
  fehltAufKonto: Einzelpunkt[];
  betragWeichtAb: Gruppe[];
  unklar: Gruppe[];
  datumWeichtAb: Datumsabweichung[];
  /** Verdacht, dass dieselbe Zahlung zweimal gebucht ist */
  doppelt: Gruppe[];
  /** Umsätze ohne Buchung, die in ein anderes Jahr als die Buchungsdatei gehören */
  anderesJahr: string[];
  /** Buchungen, deren Zahlungstag kein Auszug abdeckt */
  ausserhalb: string[];
  /** Buchungen, die als unbezahlt eingetragen sind und zu keinem Umsatz passen */
  unbezahlt: string[];
  /** Vorschläge in der Form für „bestaetigt“ */
  vorschlaege: ({ umsaetze: string[]; buchungen: string[] } | { umsaetze: string[]; erklaerung: string })[];
  umsaetze: Umsatz[];
  buchungen: Zahlung[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

const TAGE = (n: number): string => (Math.abs(n) === 1 ? "1 Tag" : `${Math.abs(n)} Tage`);
const textVon = (u: Umsatz): string => JSON.stringify([u.konto, u.name, u.zweck, u.gegenkonto]);
const textZu = (z: Zahlung): string => JSON.stringify([z.art, z.text, z.beleg]);
const alleGleich = <T>(liste: readonly T[], schluessel: (x: T) => string): boolean => new Set(liste.map(schluessel)).size === 1;

function nach<T, K>(liste: Iterable<T>, schluessel: (x: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const x of liste) {
    const k = schluessel(x);
    const da = m.get(k);
    if (da) da.push(x);
    else m.set(k, [x]);
  }
  return m;
}

/** Umsätze und Buchungen, die über höchstens `fenster` Tage zusammenhängen. Nur Gruppen mit beiden Seiten. */
function haufen(us: readonly Umsatz[], zs: readonly Zahlung[], fenster: number): { us: Umsatz[]; zs: Zahlung[] }[] {
  const uTage = nach(us, (u) => u.buchungstag);
  const zTage = nach(zs.filter((z) => z.zahlungsdatum !== null), (z) => z.zahlungsdatum as Tag);
  const ergebnis: { us: Umsatz[]; zs: Zahlung[] }[] = [];
  for (const start of [...uTage.keys()].sort()) {
    if (!uTage.has(start)) continue;
    const h = { us: [] as Umsatz[], zs: [] as Zahlung[] };
    const offen: { tag: Tag; seite: "u" | "z" }[] = [{ tag: start, seite: "u" }];
    for (let k = offen.pop(); k; k = offen.pop()) {
      const eigene = k.seite === "u" ? uTage : zTage;
      const andere = k.seite === "u" ? zTage : uTage;
      const knoten = eigene.get(k.tag);
      if (!knoten) continue;
      eigene.delete(k.tag);
      if (k.seite === "u") h.us.push(...(knoten as Umsatz[]));
      else h.zs.push(...(knoten as Zahlung[]));
      for (let d = -fenster; d <= fenster; d++) {
        const t = plusTage(k.tag, d);
        if (andere.has(t)) offen.push({ tag: t, seite: k.seite === "u" ? "z" : "u" });
      }
    }
    if (h.zs.length > 0) ergebnis.push(h);
  }
  return ergebnis;
}

/** Alle Summen aus mindestens zwei Buchungen eines Tages. Bei mehreren Wegen zur selben Summe bleiben alle stehen. */
function summen(zs: readonly Zahlung[]): Map<Cent, Zahlung[][]> {
  const m = new Map<Cent, Zahlung[][]>();
  for (let maske = 3; maske < 2 ** zs.length; maske++) {
    if ((maske & (maske - 1)) === 0) continue;
    const auswahl = zs.filter((_, i) => maske & (1 << i));
    const s = summe(auswahl.map((z) => z.betragCent));
    m.set(s, [...(m.get(s) ?? []), auswahl]);
  }
  return m;
}

function zeitraumText(firma: Firma, t: Tag): string {
  if (firma.voranmeldung === "monat") return t.slice(0, 7);
  return firma.voranmeldung === "quartal" ? `${jahrVon(t)}-Q${Math.ceil(monatVon(t) / 3)}` : String(jahrVon(t));
}

function folge(firma: Firma, konto: Tag, buchung: Tag | null): string | null {
  if (buchung === null) return "In der Buchung steht noch keine Zahlung.";
  if (jahrVon(konto) !== jahrVon(buchung)) {
    return `Auf dem Konto ${jahrVon(konto)}, in der Buchung ${jahrVon(buchung)}. Das kann EÜR und Umsatzsteuer ändern. Es wurde nichts korrigiert.`;
  }
  return zeitraumText(firma, konto) === zeitraumText(firma, buchung) ? null : "Anderer Zeitraum für die Umsatzsteuer. Das kann die Voranmeldung ändern.";
}

function abweichungText(umsatz: Cent, buchung: Cent): string {
  if (umsatz === buchung) return "Die Summen sind gleich, die einzelnen Beträge aber nicht.";
  const unterschied = alsText(Math.abs(umsatz - buchung));
  if (buchung > 0) {
    return umsatz < buchung
      ? `Es kamen ${unterschied} weniger an. Möglich sind Gebühr, Skonto oder Teilzahlung. Eine einbehaltene Gebühr ist eine eigene Ausgabe, die Einnahme bleibt voll.`
      : `Es kamen ${unterschied} mehr an. Möglich sind eine weitere Rechnung, eine Doppelzahlung oder ein falscher Betrag in der Buchung.`;
  }
  return umsatz > buchung
    ? `Es gingen ${unterschied} weniger ab. Möglich sind Skonto, Teilzahlung oder ein falscher Betrag in der Buchung.`
    : `Es gingen ${unterschied} mehr ab. Möglich sind Gebühren, eine weitere Rechnung oder ein falscher Betrag in der Buchung.`;
}

export function gleicheKontoAb(b: Buchhaltung, auszuege: readonly Kontoauszug[], angaben: Kontoangaben = KEINE_ANGABEN): Kontoabgleich {
  const { konten, umsaetze, hinweise, zeitraeume } = pruefeAuszuege(auszuege);
  const vonDirGenannt = new Set(angaben.bestaetigt.flatMap((e) => e.buchungen));
  const enthalten = enthalteneEntnahmen(b).filter((x) => !vonDirGenannt.has(x.entnahme));
  const ohneZahlung = new Set(enthalten.map((x) => x.entnahme));
  const alleZahlungen = zahlungen(b).filter((z) => !ohneZahlung.has(z.id));
  const privatauto = new Set(b.buchungen.flatMap((x) => (x.art === "ausgabe" && x.privatauto ? [x.id] : [])));
  const freiU = new Map(umsaetze.map((u) => [u.id, u]));
  const freiZ = new Map(alleZahlungen.map((z) => [z.id, z]));
  const zuordnungen: Zuordnung[] = [];
  const ohneBuchung: OhneBuchung[] = [];
  const ohneKonto: OhneKonto[] = [];
  const betragWeichtAb: Gruppe[] = [];
  const unklar: Gruppe[] = [];

  const gruppe = (us: readonly Umsatz[], zs: readonly Zahlung[], grund: string): Gruppe => {
    for (const u of us) freiU.delete(u.id);
    for (const z of zs) freiZ.delete(z.id);
    return { umsaetze: us.map((u) => u.id), buchungen: zs.map((z) => z.id), umsaetzeCent: summe(us.map((u) => u.betragCent)), buchungenCent: summe(zs.map((z) => z.betragCent)), grund };
  };
  const schlageVor = (us: readonly Umsatz[], zs: readonly Zahlung[], grund: string): void => {
    zuordnungen.push({ ...gruppe(us, zs, grund), bestaetigt: false });
  };

  // 1. Was der Mensch entschieden hat
  const uNach = new Map(umsaetze.map((u) => [u.id, u]));
  const zNach = new Map(alleZahlungen.map((z) => [z.id, z]));
  const fehler: string[] = [];
  let uebergangen = 0;
  const umgebucht: Umsatz[][] = [];
  const datumGeprueft = new Set<string>();
  for (const e of angaben.bestaetigt) {
    const zs = e.buchungen.flatMap((id) => zNach.get(id) ?? []);
    const us = e.umsaetze.flatMap((id) => uNach.get(id) ?? []);
    for (const id of e.buchungen) if (!zNach.has(id)) fehler.push(privatauto.has(id) ? `Kontoangaben: „${id}“ sind Kosten deines privaten Autos. Nenn stattdessen die „privatentnahme“ dazu.` : `Kontoangaben: Die Buchung „${id}“ gibt es nicht, oder sie hat keine Zahlung.`);
    if (us.length < e.umsaetze.length) {
      uebergangen++;
      continue;
    }
    if (e.erklaerung === null) {
      const g = gruppe(us, zs, "Von dir bestätigt.");
      if (g.umsaetzeCent === g.buchungenCent) {
        zuordnungen.push({ ...g, bestaetigt: true });
        if (e.datumGeprueft) for (const id of g.umsaetze) datumGeprueft.add(id);
      }
      else betragWeichtAb.push({ ...g, grund: `Von dir bestätigt, die Beträge passen aber nicht. ${abweichungText(g.umsaetzeCent, g.buchungenCent)}` });
    } else if (e.umsaetze.length > 0) {
      const g = gruppe(us, [], "Von dir bestätigt.");
      if (e.erklaerung === "umbuchung") {
        umgebucht.push(us);
        continue;
      }
      if (e.erklaerung === "hebt-sich-auf" && (g.umsaetzeCent !== 0 || us.length < 2)) fehler.push(`Kontoangaben: „hebt-sich-auf“ braucht mindestens zwei Umsätze, die zusammen 0,00 € ergeben. ${us.map((u) => u.id).join(" und ")} ergeben ${alsText(g.umsaetzeCent)}.`);
      ohneBuchung.push({ umsaetze: g.umsaetze, erklaerung: e.erklaerung as OhneBuchung["erklaerung"], bestaetigt: true, grund: g.grund });
    } else ohneKonto.push({ buchungen: gruppe([], zs, "").buchungen, erklaerung: e.erklaerung as OhneKonto["erklaerung"] });
  }
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  if (uebergangen > 0) hinweise.push(`${uebergangen} ${uebergangen === 1 ? "Eintrag" : "Einträge"} unter „bestaetigt“ nennen Umsätze, die in diesen Auszügen nicht stehen. Sie zählen hier nicht.`);

  // 2. Umsätze, zu denen es keine Buchung geben muss
  for (const u of [...freiU.values()]) {
    if (u.betragCent === 0) ohneBuchung.push({ umsaetze: gruppe([u], [], "").umsaetze, erklaerung: "ohne-betrag", bestaetigt: true, grund: "0,00 €" });
  }
  const eigene = new Set([...angaben.geschaeftskonten, ...zeitraeume.keys()].map(ibanForm));
  const jeBetrag = nach(freiZ.values(), (z) => z.betragCent);
  const proben = pruefeUmbuchungen({
    eigene, bestaetigt: umgebucht, frei: [...freiU.values()], tage: TAGE_VORSCHLAG,
    zeitraeume: new Map([...zeitraeume].map(([konto, zeit]) => [ibanForm(konto), zeit])),
    buchungMoeglich: (u) => (jeBetrag.get(u.betragCent) ?? []).some((z) => z.zahlungsdatum !== null && nahe(z.zahlungsdatum, u.buchungstag, TAGE_VORSCHLAG)),
  });
  const ziel = (u: Umsatz): string => `Konto ${kontoKurz(zielkonto(u, eigene) ?? "")}`;
  const kein = (u: Umsatz): string => zielkonto(u, eigene) === null
    ? `In keinem anderen Auszug steht ein Gegenumsatz über ${alsText(0 - u.betragCent)}. Ging es um ein weiteres eigenes Konto, gib dessen Auszug an oder nenne es unter „geschaeftskonten“. Steht der Gegenumsatz an einem anderen Tag, bestätige beide Umsätze in einem Eintrag.`
    : `Im Auszug von ${ziel(u)} steht kein Gegenumsatz über ${alsText(0 - u.betragCent)}. Fehlt dort etwas, kam ein anderer Betrag an, oder ist es keine Umbuchung? Steht er an einem anderen Tag, bestätige beide Umsätze in einem Eintrag.`;
  let ohneGegenprobe = 0;
  for (const us of umgebucht) {
    const fehlt = us.find((u) => proben.get(u)?.stand === "fehlt" || proben.get(u)?.stand === "mehrdeutig");
    if (fehlt) unklar.push(gruppe(us, [], `Von dir als Umbuchung bestätigt. ${proben.get(fehlt)?.stand === "fehlt" ? kein(fehlt) : "Welcher Umsatz die Gegenbuchung ist, ist nicht eindeutig. Bestätige beide Umsätze in einem Eintrag."}`));
    else {
      ohneBuchung.push({ umsaetze: us.map((u) => u.id), erklaerung: "umbuchung", bestaetigt: true, grund: "Von dir bestätigt." });
      ohneGegenprobe += us.filter((u) => proben.get(u)?.stand === "nicht-pruefbar").length;
    }
  }
  if (ohneGegenprobe > 0) hinweise.push(`Bei ${ohneGegenprobe} von dir bestätigten Umbuchungen ist die Gegenbuchung nicht geprüft. Dafür fehlt der Auszug des anderen Kontos oder dessen Nummer.`);
  const vorschlagen = (u: Umsatz, p: Gegenprobe): void => {
    if (p.stand === "fehlt") unklar.push(gruppe([u], [], kein(u)));
    else if (p.stand === "mehrdeutig") unklar.push(gruppe([u], [], `Umbuchung auf ${ziel(u)}? Dort gibt es mehrere mögliche Gegenbuchungen, oder der Umsatz passt auch zu einer Buchung. Gehören zwei Umsätze zusammen, bestätige beide in einem Eintrag.`));
    else if (p.stand === "nicht-pruefbar") ohneBuchung.push({ umsaetze: gruppe([u], [], "").umsaetze, erklaerung: "umbuchung", bestaetigt: false, grund: `${ziel(u)} ist ein eigenes Geschäftskonto. Für diese Tage fehlt dessen Auszug, die Gegenbuchung ist nicht geprüft. Stimmt die Umbuchung?` });
    else {
      const beide = [u, p.gegen].filter((x) => freiU.has(x.id));
      ohneBuchung.push({ umsaetze: gruppe(beide, [], "").umsaetze, erklaerung: "umbuchung", bestaetigt: false, grund: `Der Gegenumsatz steht am ${tagAlsText(p.gegen.buchungstag)} auf Konto ${kontoKurz(p.gegen.konto)}.` });
    }
  };
  for (const [u, p] of proben) if (freiU.has(u.id)) vorschlagen(u, p);

  // 3. Gleiche Nummer im Verwendungszweck und passender Betrag
  const genanntUeber = (nummernVon: (z: Zahlung) => readonly string[]): Map<string, Zahlung[]> => {
    const suche = nummernsuche(alleZahlungen, nummernVon);
    return new Map(umsaetze.map((u) => [u.id, suche(`${u.zweck} ${u.name}`, u.betragCent)]));
  };
  const eindeutig = new Map(alleZahlungen.map((z) => [z.id, eindeutigeNummern(z)]));
  /** Ohne Treffer, die nur über deine eigene Belegnummer einer Ausgabe zustande kommen. Die kann zufällig der des Lieferanten gleichen. */
  const sicherGenannt = genanntUeber((z) => eindeutig.get(z.id) ?? []);
  const nurBeleg = genanntUeber((z) => z.rechnungsnummern.filter((n) => !eindeutig.get(z.id)?.includes(n)));
  const genannt = new Map(umsaetze.map((u) => [u.id, [...new Set([...(sicherGenannt.get(u.id) ?? []), ...(nurBeleg.get(u.id) ?? [])])]]));
  const freiGenannt = (u: Umsatz): Zahlung[] => (genannt.get(u.id) ?? []).filter((z) => freiZ.has(z.id));
  const nummernIn = new Map(umsaetze.map((u) => [u.id, rechnungsnummern([u.zweck])]));
  /** Umsatz und Buchung nennen verschiedene Nummern derselben Reihe, also zwei verschiedene Rechnungen. */
  const widerspricht = (u: Umsatz, z: Zahlung): boolean => !(genannt.get(u.id) ?? []).includes(z)
    && (nummernIn.get(u.id) ?? []).some((n) => (eindeutig.get(z.id) ?? []).some((m) => gleicheReihe(n, m)));
  const bekannt = nach(new Set(alleZahlungen.flatMap((z) => z.rechnungsnummern)), ziffernVon);
  const fremdeNummer = (u: Umsatz): string => {
    const n = (nummernIn.get(u.id) ?? []).find((x) => /^(re|rg|rn|rnr|inv)\d/.test(x) && !(bekannt.get(ziffernVon(x)) ?? []).some((y) => gleicheNummer(x, y)));
    return n && (genannt.get(u.id) ?? []).length === 0 ? ` Die Nummer „${n.toUpperCase()}“ aus dem Verwendungszweck steht aber in keiner Buchung. Bitte genau prüfen.` : "";
  };
  /** Kleinster Abstand in Tagen je Buchung, der größte davon. Unbezahlte Buchungen haben keinen Tag. */
  const abstandVon = (us: readonly Umsatz[], zs: readonly Zahlung[]): number => zs.reduce((max, z) => {
    const datum = z.zahlungsdatum;
    return datum === null ? max : Math.max(max, us.reduce((min, u) => Math.min(min, Math.abs(tageZwischen(datum, u.buchungstag))), Number.POSITIVE_INFINITY));
  }, 0);
  const passende = (): Map<string, { u: Umsatz; z: Zahlung }[]> => nach([...freiU.values()].flatMap((u) => {
    const passend = freiGenannt(u).filter((z) => z.betragCent === u.betragCent);
    return passend.length === 1 ? [{ u, z: passend[0] as Zahlung }] : [];
  }), (p) => p.z.id);
  /** Bei Ausgaben ist die Nummer im Beleg oft deine eigene. Gleicht sie der des Lieferanten, kann das Zufall sein. */
  const nurImBeleg = (us: readonly Umsatz[], zs: readonly Zahlung[]): string => (us.some((u) => zs.some((z) => genannt.get(u.id)?.includes(z) && !sicherGenannt.get(u.id)?.includes(z)))
    ? " Die Nummer steht in den Buchungen aber nur im Beleg oder in der Notiz, nicht im Text. Bitte genau prüfen." : "");
  const einzeln = passende();
  const ohneNummer = nach([...freiZ.values()].filter((z) => z.zahlungsdatum !== null && !einzeln.has(z.id)), (z) => `${z.betragCent}|${z.zahlungsdatum}`);
  for (const [paar, zweites] of einzeln.values()) {
    if (!paar || zweites) continue;
    const { u, z } = paar;
    const tage = abstandVon([u], [z]);
    // Eine Kunden- oder Vertragsnummer steht in vielen Zahlungen. Zu weit weg, oder eine andere Buchung passt auf den Tag: nicht eindeutig.
    if (tage > TAGE_VORSCHLAG || (z.zahlungsdatum !== u.buchungstag && ohneNummer.has(`${u.betragCent}|${u.buchungstag}`))) continue;
    schlageVor([u], [z], (z.zahlungsdatum === null ? "Betrag und Nummer stimmen überein, in der Buchung fehlt aber die Zahlung." : tage === 0 ? "Betrag, Nummer und Tag stimmen überein." : `Betrag und Nummer stimmen überein, der Tag weicht um ${TAGE(tage)} ab.`) + nurImBeleg([u], [z]));
  }
  /** Umsätze und Buchungen, die sich über Nummern verbinden */
  const nummernhaufen = (): { us: Umsatz[]; zs: Zahlung[] }[] => {
    const nachZ = new Map<string, Umsatz[]>();
    for (const u of freiU.values()) {
      for (const z of freiGenannt(u)) {
        const da = nachZ.get(z.id);
        if (da) da.push(u);
        else nachZ.set(z.id, [u]);
      }
    }
    const gesehen = new Set<string>();
    return [...freiU.values()].flatMap((start) => {
      if (gesehen.has(start.id) || freiGenannt(start).length === 0) return [];
      const us = new Set([start]);
      const zs = new Set<Zahlung>();
      for (const u of us) {
        gesehen.add(u.id);
        for (const z of freiGenannt(u)) {
          if (zs.has(z)) continue; // sonst bei vielen Umsätzen zur selben Nummer sehr langsam
          zs.add(z);
          for (const v of nachZ.get(z.id) ?? []) us.add(v);
        }
      }
      return [{ us: [...us], zs: [...zs] }];
    });
  };
  for (const { us, zs } of nummernhaufen()) {
    const ziel = summe(us.map((u) => u.betragCent));
    const passt = [zs.filter((z) => z.zahlungsdatum !== null), zs].find((l) => l.length > 0 && summe(l.map((z) => z.betragCent)) === ziel);
    if (!passt || (us.length > 1 && passt.length > 1) || (us.length === 1 && passt.length === 1)) continue;
    if (abstandVon(us, passt) > TAGE_VORSCHLAG) continue;
    const gemischt = us.some((u) => u.betragCent > 0) && us.some((u) => u.betragCent < 0);
    schlageVor(us, passt, (us.length === 1 ? `Der Umsatz nennt ${passt.length} Buchungen über ihre Nummer, ihre Summe stimmt.`
      : gemischt ? `${us.length} Zahlungen und Rückzahlungen nennen dieselbe Nummer und ergeben zusammen den Betrag.`
      : `${us.length} Teilzahlungen nennen dieselbe Nummer und ergeben zusammen den Betrag.`) + nurImBeleg(us, passt));
  }

  // 4. Gleicher Betrag: erst am selben Tag, dann mit wenigen Tagen Abstand
  const gleicherBetrag = (fenster: number, entscheide: (us: Umsatz[], zs: Zahlung[]) => void): void => {
    const zBetrag = nach(freiZ.values(), (z) => z.betragCent);
    for (const [betrag, us] of nach(freiU.values(), (u) => u.betragCent)) {
      for (const h of haufen(us, zBetrag.get(betrag) ?? [], fenster)) {
        // Eine frühere Gruppe kann Buchungen mitgenommen haben, die ein Umsatz ausdrücklich nennt.
        const zs = h.zs.filter((z) => freiZ.has(z.id));
        if (zs.length === h.zs.length) entscheide(h.us, zs);
        else if (zs.length > 0) unklar.push(gruppe(h.us, zs, "Der Betrag passt, eine der möglichen Buchungen gehört aber vielleicht zu einem anderen Umsatz."));
      }
    }
  };
  const paare = (us: Umsatz[], zs: Zahlung[]): void => {
    const [u, z] = [us[0] as Umsatz, zs[0] as Zahlung];
    const abstand = (a: Umsatz, c: Zahlung): number => tageZwischen(c.zahlungsdatum as Tag, a.buchungstag);
    const grund = (a: Umsatz, c: Zahlung): string => (abstand(a, c) === 0 ? "Betrag und Tag stimmen überein." : `Der Betrag stimmt, der Tag weicht um ${TAGE(abstand(a, c))} ab.`) + fremdeNummer(a);
    // Nennt der Umsatz ausdrücklich andere Rechnungen, passt der Betrag nur zufällig.
    const andere = us.filter((x) => !zs.some((y) => genannt.get(x.id)?.includes(y)) && ((sicherGenannt.get(x.id) ?? []).length > 0 || zs.some((y) => widerspricht(x, y))));
    if (andere.length > 0) {
      const weitere = andere.flatMap(freiGenannt).filter((y) => !zs.includes(y));
      unklar.push(gruppe(us, [...zs, ...new Set(weitere)], "Der Betrag passt, im Verwendungszweck steht aber eine andere Nummer als in der Buchung. Fehlt eine Buchung?"));
      return;
    }
    if (us.length === 1 && zs.length === 1) {
      schlageVor([u], [z], grund(u, z));
      return;
    }
    const einTag = alleGleich([...us.map((x) => x.buchungstag), ...zs.map((y) => y.zahlungsdatum as Tag)], String);
    const [uGleich, zGleich] = [alleGleich(us, textVon), alleGleich(zs, textZu)];
    const egal = us.length === zs.length ? uGleich || zGleich : einTag && (us.length > zs.length ? uGleich : zGleich);
    if (egal) {
      const [uSort, zSort] = [[...us].sort((x, y) => x.buchungstag.localeCompare(y.buchungstag)), [...zs].sort((x, y) => (x.zahlungsdatum as Tag).localeCompare(y.zahlungsdatum as Tag))];
      zSort.slice(0, uSort.length).forEach((y, i) => {
        const x = uSort[i];
        if (x) schlageVor([x], [y], `${grund(x, y)} Es gibt mehrere völlig gleiche, die Reihenfolge ändert nichts.`);
      });
      return;
    }
    const anzahl = `${us.length === 1 ? "1 Umsatz" : `${us.length} Umsätze`} und ${zs.length === 1 ? "1 Buchung" : `${zs.length} Buchungen`} mit demselben Betrag`;
    const fehlt = us.length > zs.length ? ` Mindestens ${us.length - zs.length} ohne Buchung.` : us.length < zs.length ? ` Mindestens ${zs.length - us.length} Buchung zu viel oder noch nicht auf dem Konto.` : "";
    unklar.push(gruppe(us, zs, `${anzahl}${einTag ? " am selben Tag" : " in wenigen Tagen"}. Was zusammengehört, ist nicht eindeutig.${fehlt}`));
  };
  gleicherBetrag(0, paare);
  gleicherBetrag(TAGE_VORSCHLAG, paare);

  // Gleiche Nummer und gleicher Betrag, aber weit auseinander: vielleicht eine andere Zahlung desselben Kunden oder Vertrags
  for (const { us, zs } of nummernhaufen()) {
    const passt = us.length === 1 ? zs.filter((z) => z.betragCent === us[0]?.betragCent) : [];
    const zusammen = passt.length > 0 ? passt : summe(us.map((u) => u.betragCent)) === summe(zs.map((z) => z.betragCent)) && (us.length === 1 || zs.length === 1) ? zs : [];
    if (zusammen.length > 0) unklar.push(gruppe(us, zusammen, `Betrag und Nummer passen, der Tag weicht aber um ${TAGE(abstandVon(us, zusammen))} ab. Vielleicht fehlt eine Buchung oder ein Umsatz.`));
  }

  // 5. Mehrere Buchungen in einem Umsatz, z. B. Sammelüberweisung oder Auszahlung abzüglich Gebühr
  const jeTag = nach([...freiZ.values()].filter((z) => z.zahlungsdatum !== null), (z) => z.zahlungsdatum as Tag);
  const tagessummen = new Map([...jeTag].filter(([, zs]) => zs.length >= 2 && zs.length <= HOECHSTENS_JE_SUMME).map(([t, zs]) => [t, summen(zs)]));
  if (freiU.size > 0 && [...jeTag.values()].some((zs) => zs.length > HOECHSTENS_JE_SUMME)) hinweise.push(`An manchen Tagen sind mehr als ${HOECHSTENS_JE_SUMME} Buchungen offen. Dort hat das Programm nicht nach Sammelzahlungen gesucht.`);
  const moeglich = [...freiU.values()].flatMap((u) => {
    const wege: Zahlung[][] = [];
    for (let d = -TAGE_VORSCHLAG; d <= TAGE_VORSCHLAG; d++) wege.push(...(tagessummen.get(plusTage(u.buchungstag, d))?.get(u.betragCent) ?? []));
    return wege.length > 0 ? [{ u, wege }] : [];
  });
  const beansprucht = nach(moeglich.flatMap(({ u, wege }) => [...new Set(wege.flat())].map((z) => ({ u, z }))), (p) => p.z.id);
  for (const { u, wege } of moeglich) {
    const beteiligt = [...new Set(wege.flat())];
    const nummernAndere = (sicherGenannt.get(u.id) ?? []).some((z) => !beteiligt.includes(z)) || beteiligt.some((z) => widerspricht(u, z));
    if (wege.length === 1 && !nummernAndere && beteiligt.every((z) => beansprucht.get(z.id)?.length === 1)) {
      schlageVor([u], beteiligt, `Nur die Summe von ${beteiligt.length} Buchungen vom ${tagAlsText(beteiligt[0]?.zahlungsdatum as Tag)} passt. Bitte genau prüfen.${fremdeNummer(u)}`);
    } else {
      const uebrig = beteiligt.filter((z) => freiZ.has(z.id));
      unklar.push(gruppe([u], uebrig, nummernAndere ? "Die Summe mehrerer Buchungen passt, im Verwendungszweck steht aber eine andere Nummer."
        : `Die Summe mehrerer Buchungen passt, es gibt aber mehr als eine Möglichkeit.${uebrig.length === 0 ? " Die Buchungen stehen schon bei einem anderen Umsatz in dieser Liste." : ""}`));
    }
  }

  // 6. Zusammengehörig, aber der Betrag weicht ab
  for (const { us, zs } of nummernhaufen()) {
    const datiert = zs.filter((z) => z.zahlungsdatum !== null);
    const g = gruppe(us, datiert.length > 0 ? datiert : zs, "");
    betragWeichtAb.push({ ...g, grund: `Die Nummer stimmt. ${abweichungText(g.umsaetzeCent, g.buchungenCent)}` });
  }
  const offeneTage = nach([...freiZ.values()].filter((z) => z.zahlungsdatum !== null), (z) => z.zahlungsdatum as Tag);
  const aehnlich = [...freiU.values()].flatMap((u) => {
    const paareZuU: { u: Umsatz; z: Zahlung }[] = [];
    for (let d = -TAGE_VORSCHLAG; d <= TAGE_VORSCHLAG; d++) {
      for (const z of offeneTage.get(plusTage(u.buchungstag, d)) ?? []) {
        const nah = Math.abs(u.betragCent - z.betragCent) * 100 <= Math.abs(z.betragCent) * PROZENT_ABWEICHUNG;
        if (nah && u.betragCent !== z.betragCent) paareZuU.push({ u, z });
      }
    }
    return paareZuU;
  });
  const [jeU, jeZ] = [nach(aehnlich, (p) => p.u.id), nach(aehnlich, (p) => p.z.id)];
  for (const { u, z } of aehnlich) {
    if (jeU.get(u.id)?.length !== 1 || jeZ.get(z.id)?.length !== 1) continue;
    betragWeichtAb.push(gruppe([u], [z], `Zeitlich passt nur diese Buchung. ${abweichungText(u.betragCent, z.betragCent)}`));
  }

  // 7. Nur noch Möglichkeiten, keine Vorschläge
  gleicherBetrag(TAGE_MOEGLICH, (us, zs) => unklar.push(gruppe(us, zs, "Der Betrag passt, die Tage liegen aber weit auseinander.")));
  const unbezahltNach = nach([...freiZ.values()].filter((z) => z.zahlungsdatum === null), (z) => z.betragCent);
  for (const [betrag, us] of nach(freiU.values(), (u) => u.betragCent)) {
    const zs = unbezahltNach.get(betrag);
    if (zs) unklar.push(gruppe(us, zs, "Der Betrag passt zu einer Buchung, die als noch nicht bezahlt eingetragen ist."));
  }

  // 8. Was übrig bleibt
  const abgedeckt = (t: Tag): boolean => konten.some((k) => k.von <= t && t <= k.bis);
  const ausserhalb: string[] = [];
  const unbezahlt: string[] = [];
  const fehltAufKonto: Einzelpunkt[] = [];
  const ende = konten.reduce((t, k) => (k.bis > t ? k.bis : t), "");
  for (const z of freiZ.values()) {
    if (z.zahlungsdatum === null) unbezahlt.push(z.id);
    else if (!abgedeckt(z.zahlungsdatum)) ausserhalb.push(z.id);
    else fehltAufKonto.push({ id: z.id, hinweis: tageZwischen(z.zahlungsdatum, ende) < TAGE_VORSCHLAG ? "Der Auszug endet kurz danach. Vielleicht steht die Zahlung erst im nächsten." : null });
  }
  const gegenstueck = nach(freiU.values(), (u) => u.betragCent);
  const gleiche = nach(umsaetze, (u) => `${u.betragCent}|${textVon(u)}`);
  const anderesJahr = [...freiU.values()].filter((u) => jahrVon(u.buchungstag) !== b.jahr).map((u) => u.id);
  const fehltInBuchungen = [...freiU.values()].filter((u) => jahrVon(u.buchungstag) === b.jahr).map((u): Einzelpunkt => {
    const gegen = gegenstueck.get(0 - u.betragCent) ?? [];
    if (gegen.length === 1 && gegenstueck.get(u.betragCent)?.length === 1) {
      return { id: u.id, hinweis: `Am ${tagAlsText(gegen[0]?.buchungstag as Tag)} gibt es denselben Betrag in der Gegenrichtung. Möglich sind Rückbuchung, Erstattung oder Umbuchung.` };
    }
    if (u.rueckgabe) return { id: u.id, hinweis: "Die Bank kennzeichnet den Umsatz als Rückgabe, z. B. einer Lastschrift." };
    if (u.storno) return { id: u.id, hinweis: "Die Bank kennzeichnet den Umsatz als Storno." };
    const wieder = (gleiche.get(`${u.betragCent}|${textVon(u)}`) ?? []).length > 1;
    return { id: u.id, hinweis: wieder ? "Denselben Umsatz gibt es auf dem Konto mehrfach. Jeder zählt, keiner wurde als doppelt entfernt." : null };
  });

  // 9. Verdacht auf doppelte Buchung: eine Buchung ohne eigenen Umsatz gleicht einer anderen
  const ohneUmsatz = new Set([...fehltAufKonto.map((p) => p.id), ...unklar.flatMap((g) => (g.buchungen.length > g.umsaetze.length ? g.buchungen : []))]);
  const doppelt: Gruppe[] = [];
  for (const zs of nach(alleZahlungen.filter((z) => z.zahlungsdatum !== null), (z) => `${z.art}|${z.betragCent}`).values()) {
    const erledigt = new Set<string>();
    for (const z of zs.filter((y) => ohneUmsatz.has(y.id))) {
      if (erledigt.has(z.id)) continue;
      const zwillinge = zs.filter((y) => y !== z && !erledigt.has(y.id) && ((z.beleg !== null && y.beleg === z.beleg)
        || (y.text.toLowerCase() === z.text.toLowerCase() && Math.abs(tageZwischen(y.zahlungsdatum as Tag, z.zahlungsdatum as Tag)) <= TAGE_VORSCHLAG)));
      if (zwillinge.length === 0) continue;
      const alle = [z, ...zwillinge];
      for (const y of alle) erledigt.add(y.id);
      const ids = new Set(alle.map((y) => y.id));
      const us = [...zuordnungen, ...unklar].filter((g) => g.buchungen.some((id) => ids.has(id))).flatMap((g) => g.umsaetze.flatMap((id) => uNach.get(id) ?? []));
      doppelt.push({ umsaetze: us.map((u) => u.id), buchungen: [...ids], umsaetzeCent: summe(us.map((u) => u.betragCent)), buchungenCent: summe(alle.map((y) => y.betragCent)), grund: "Gleicher Betrag und gleicher Beleg oder Text, aber weniger Umsätze als Buchungen. Vielleicht doppelt gebucht." });
    }
  }

  const datumWeichtAb = zuordnungen.flatMap((g) => g.umsaetze.flatMap((uId) => g.buchungen.flatMap((zId): Datumsabweichung[] => {
    const [u, z] = [uNach.get(uId) as Umsatz, zNach.get(zId) as Zahlung];
    if (z.zahlungsdatum === u.buchungstag) return [];
    const wirkung = folge(b.firma, u.buchungstag, z.zahlungsdatum);
    if (g.bestaetigt && wirkung === null) return [];
    const geprueft = z.zahlungsdatum !== null && datumGeprueft.has(uId);
    return [{ umsatz: uId, buchung: zId, buchungstag: u.buchungstag, zahlungsdatum: z.zahlungsdatum, tage: z.zahlungsdatum === null ? null : tageZwischen(z.zahlungsdatum, u.buchungstag), folge: wirkung, geprueft }];
  })));

  const centU = (ids: readonly string[]): Cent => summe(ids.map((id) => uNach.get(id)?.betragCent ?? 0));
  const zugeordnet = new Set(zuordnungen.flatMap((z) => z.buchungen));
  const bar = new Set(ohneKonto.flatMap((o) => o.buchungen));
  // Was als unbezahlt eingetragen ist, zählt in der EÜR nicht, also auch hier nicht.
  const erwartet = alleZahlungen.filter((z) => z.zahlungsdatum !== null && (zugeordnet.has(z.id) || (!bar.has(z.id) && abgedeckt(z.zahlungsdatum))));
  const umsaetzeCent = centU(umsaetze.map((u) => u.id));
  const buchungenCent = summe(erwartet.map((z) => z.betragCent));
  const ohneBuchungCent = centU(ohneBuchung.flatMap((o) => o.umsaetze));
  const anderesJahrCent = centU(anderesJahr);
  const unterschiedCent = umsaetzeCent - buchungenCent - ohneBuchungCent;
  const endeCent = konten.every((k) => k.endeCent !== null) ? summe(konten.map((k) => k.endeCent ?? 0)) : null;

  if (ohneBuchung.some((o) => o.erklaerung === "privat")) hinweise.push("Private Zahlungen vom Geschäftskonto gehören für die EÜR als „privatentnahme“ oder „privateinlage“ in die Buchungsdatei.");
  for (const x of enthalten) hinweise.push(`Die „privatentnahme“ „${x.entnahme}“ ist der private Teil von „${x.kauf}“. Sie steckt schon in dieser Zahlung, der Abgleich sucht dafür keinen eigenen Umsatz.`);
  if (privatauto.size > 0) hinweise.push(`Kosten deines privaten Autos sucht der Abgleich nicht auf dem Konto: ${[...privatauto].map((id) => `„${id}“`).join(", ")}. Hast du sie vom Geschäftskonto bezahlt, gehört der Betrag als „privatentnahme“ in die Buchungsdatei.`);
  if (konten.some((k) => !k.zeitraumBekannt)) hinweise.push("Der Zeitraum steht nicht in der Datei. Angenommen ist die Zeit vom ersten bis zum letzten Umsatz.");
  if (konten.some((k) => k.von > `${b.jahr}-01-01` || k.bis < `${b.jahr}-12-31`)) hinweise.push(`Die Auszüge decken nicht das ganze Jahr ${b.jahr} ab.`);
  if (umsaetze.every((u) => jahrVon(u.buchungstag) !== b.jahr) && umsaetze.length > 0) hinweise.push(`Kein Umsatz ist aus ${b.jahr}. Gehören Auszug und Buchungsdatei zusammen?`);

  const datumOffen = datumWeichtAb.some((d) => d.folge !== null && !d.geprueft && zuordnungen.some((g) => g.bestaetigt && g.umsaetze.includes(d.umsatz)));
  const etwasOffen = fehltInBuchungen.length + fehltAufKonto.length + betragWeichtAb.length + unklar.length > 0 || datumOffen;
  const alleGeprueft = anderesJahr.length === 0 && umsaetze.some((u) => jahrVon(u.buchungstag) === b.jahr);
  const zuBestaetigen = [...zuordnungen, ...ohneBuchung].some((z) => !z.bestaetigt);
  return {
    art: "konto",
    jahr: b.jahr,
    firma: b.firma.name,
    ergebnis: etwasOffen ? "offen" : zuBestaetigen ? "bestaetigen" : alleGeprueft ? "alles-erklaert" : "teilweise-geprueft",
    vollstaendigkeitGeprueft: konten.every((k) => k.vollstaendig),
    konten,
    vergleich: {
      umsaetzeCent, buchungenCent, ohneBuchungCent, anderesJahrCent, unterschiedCent,
      endstandLautAuszugCent: endeCent,
      endstandLautBuchungenCent: endeCent === null ? null : endeCent - unterschiedCent,
      stimmt: unterschiedCent === 0 && anderesJahr.length === 0,
    },
    zuordnungen, ohneBuchung, ohneKonto, fehltInBuchungen, fehltAufKonto, betragWeichtAb, unklar, datumWeichtAb, doppelt, anderesJahr, ausserhalb, unbezahlt,
    vorschlaege: [
      ...zuordnungen.filter((z) => !z.bestaetigt).map((z) => ({ umsaetze: z.umsaetze, buchungen: z.buchungen })),
      ...ohneBuchung.filter((o) => !o.bestaetigt).map((o) => ({ umsaetze: o.umsaetze, erklaerung: o.erklaerung })),
    ],
    umsaetze: umsaetze.map((u) => ({ ...u, konto: kontoKurz(u.konto), gegenkonto: u.gegenkonto === null ? null : kontoKurz(ibanForm(u.gegenkonto)) })),
    buchungen: alleZahlungen,
    hinweise,
    nichtUnterstuetzt: KONTO_NICHT_UNTERSTUETZT,
  };
}
