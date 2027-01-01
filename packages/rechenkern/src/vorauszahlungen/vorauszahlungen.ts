import type { Buchhaltung } from "../buchungen/format.ts";
import { leseBuchhaltung } from "../buchungen/lesen.ts";
import { mitTarifquellen, weitergeltenderTarif } from "../einkommensteuer/tarif.ts";
import { type Tag, jahrVon, monatVon, monatsende, naechsterWerktag, plusTage, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe, volleEuro } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { voranmeldungsstaende } from "../ueberblick/ueberblick.ts";
import { feiertagshinweise } from "../umsatzsteuer/pflicht.ts";
import { abgabefrist, leseZeitraum, zeitraeumeImJahr } from "../umsatzsteuer/zeitraum.ts";
import { type Brief, schreibeBriefe } from "./briefe.ts";
import { type Festsetzung, VORAUS_NICHT_UNTERSTUETZT, type Vorauszahlungsdatei } from "./format.ts";
import { type Gewinnschaetzung, pruefeBuchhaltung, schaetzeGewinn } from "./gewinn.ts";
import { leseVorauszahlungen } from "./lesen.ts";
import { schaetzeEinkommensteuer, schaetzeGewerbesteuer, schaetzeKoerperschaftsteuer } from "./steuern.ts";

export type Vorauszahlungssteuer = "einkommensteuer" | "koerperschaftsteuer" | "solidaritaetszuschlag" | "gewerbesteuer";
const NAMEN: Readonly<Record<Vorauszahlungssteuer, string>> = {
  einkommensteuer: "Einkommensteuer", koerperschaftsteuer: "Körperschaftsteuer", solidaritaetszuschlag: "Solidaritätszuschlag", gewerbesteuer: "Gewerbesteuer",
};

export interface Steuervergleichszeile {
  steuer: Vorauszahlungssteuer;
  name: string;
  /** Voraussichtlich für das ganze Jahr, nach Abzug der Lohnsteuer. Negativ: Erstattung */
  erwartetCent: Cent;
  festgesetztCent: Cent;
  gezahltCent: Cent;
  /** Was nach allen Raten noch zu zahlen ist. Negativ: voraussichtliche Erstattung */
  restCent: Cent;
  lage: "zu-hoch" | "zu-niedrig" | "passt";
  /** Rate je Termin, die zur Schätzung passt. Nur bei zu hohen Vorauszahlungen, nie beim Soli: Er folgt der Steuer */
  passendeRateCent: Cent | null;
  /** Nächster Zahlungstag, null: keiner mehr in diesem Jahr */
  naechsterTermin: Tag | null;
}

export interface Zahlung {
  was: string;
  /** null: erst nach dem Steuerbescheid */
  faellig: Tag | null;
  betragCent: Cent;
  /** Der Zahlungstag liegt vor „stand“ und es ist noch etwas offen */
  ueberfaellig: boolean;
}

export interface Ruecklage {
  /** So viel jeden Monat, auf volle Euro aufgerundet */
  jeMonatCent: Cent;
  /** JJJJ-MM */
  von: string;
  bis: string;
  vorhandenCent: Cent;
  summeCent: Cent;
  /** Die Zahlung, die den Monatsbetrag bestimmt */
  grund: string | null;
}

export interface Vorauszahlungsergebnis {
  art: "vorauszahlungen";
  jahr: number;
  betrieb: string;
  stand: Tag;
  gewinn: Gewinnschaetzung;
  steuern: Steuervergleichszeile[];
  zahlungen: Zahlung[];
  ruecklage: Ruecklage;
  /** So lange können Finanzamt und Gemeinde noch anpassen */
  anpassungBis: Tag;
  kirchensteuerFehlt: boolean;
  /** Zur Größenordnung: 9 % der Einkommensteuer vor Anrechnung der Gewerbesteuer. null: keine Kirchensteuer */
  kirchensteuerBeispielCent: Cent | null;
  briefe: Brief[];
  rechenweg: string[];
  hinweise: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

/** Zahlungstage im Jahr, auf den nächsten Werktag verschoben (§ 108 Abs. 3 AO) */
export function vorauszahlungstermine(steuer: Vorauszahlungssteuer, jahr: number): Tag[] {
  const w = ladeWissen("vorauszahlungen", jahr);
  const art = steuer === "gewerbesteuer" ? "gewerbesteuer" : "einkommensteuer";
  return [0, 1, 2, 3].map((i) => naechsterWerktag(tag(jahr, w.wert(`${art}ErsterMonat`) + 3 * i, w.wert(`${art}Tag`))));
}

const monatszahl = (t: Tag): number => jahrVon(t) * 12 + monatVon(t);

/**
 * Gleicher Betrag je Monat, der jede Zahlung rechtzeitig deckt. Zurückgelegt wird am Anfang jedes Monats, zum ersten Mal im Monat von `stand`.
 * Alles, was erst nach dem Jahr fällig ist, soll am Jahresende da sein.
 */
export function berechneRuecklage(zahlungen: readonly Zahlung[], vorhandenCent: Cent, stand: Tag, jahr: number): Ruecklage {
  const letzter = Math.max(monatszahl(stand), jahr * 12 + 12);
  const ziel = (z: Zahlung): number => (z.ueberfaellig ? monatszahl(stand) : z.faellig === null ? letzter : Math.min(monatszahl(z.faellig), letzter));
  let bisher = 0;
  let jeMonatCent = 0;
  let grund: string | null = null;
  for (const z of [...zahlungen].sort((a, b) => ziel(a) - ziel(b))) {
    bisher += z.betragCent;
    const fehlt = Math.max(bisher - vorhandenCent, 0);
    const jeMonat = volleEuro(Math.ceil(fehlt / (ziel(z) - monatszahl(stand) + 1)) + 99);
    if (jeMonat > jeMonatCent) [jeMonatCent, grund] = [jeMonat, `${z.was}${z.faellig ? `, fällig am ${tagAlsText(z.faellig)}` : ""}`];
  }
  const ende = Math.max(monatszahl(stand), ...zahlungen.map(ziel));
  const alsMonat = (n: number): string => `${Math.floor((n - 1) / 12)}-${String(((n - 1) % 12) + 1).padStart(2, "0")}`;
  return { jeMonatCent, von: alsMonat(monatszahl(stand)), bis: alsMonat(ende), vorhandenCent, summeCent: bisher, grund };
}

/** Was von den Raten noch offen ist. Gezahltes deckt zuerst die frühesten Termine. */
function offeneRaten(name: string, termine: readonly Tag[], { raten, gezahlt }: Festsetzung, stand: Tag): Zahlung[] {
  let guthaben = gezahlt;
  return raten.flatMap((rate, i): Zahlung[] => {
    const gedeckt = Math.min(rate, guthaben);
    guthaben -= gedeckt;
    const faellig = termine[i] ?? null;
    return rate - gedeckt > 0 ? [{ was: `${name}, ${i + 1}. Rate`, faellig, betragCent: rate - gedeckt, ueberfaellig: faellig !== null && faellig < stand }] : [];
  });
}

/** Rate je Termin in vollen Euro. Unter dem Mindestbetrag wird nichts festgesetzt (§ 37 Abs. 5 EStG, § 19 Abs. 5 GewStG). */
export function passendeRate(steuer: Vorauszahlungssteuer, jahressteuer: Cent, jahr: number): Cent {
  const rate = volleEuro(Math.floor(Math.max(jahressteuer, 0) / 4));
  if (steuer === "gewerbesteuer") return rate < ladeWissen("gewerbesteuer", jahr).wert("vorauszahlungMindestTermin") ? 0 : rate;
  // § 37 Abs. 5 EStG gilt für beide Steuern (§ 31 Abs. 1 KStG), die Werte stehen bei der Körperschaftsteuer.
  const w = ladeWissen("koerperschaftsteuer", jahr);
  return jahressteuer < w.wert("vorauszahlungMindestJahr") || rate < w.wert("vorauszahlungMindestTermin") ? 0 : rate;
}

/** So genau ist keine Schätzung: Bis zu diesem Unterschied im Jahr gilt „passt“. Eigene Grenze, keine Steuerregel. Der Monatsbetrag rechnet trotzdem genau. */
const KLEINER_UNTERSCHIED: Cent = 100_00;

/** Nur zur Größenordnung. Der Satz hängt vom Land und der Kirche ab. */
const KIRCHENSTEUER_BEISPIEL_PROZENT = 9;

function umsatzsteuerzahlungen(a: Vorauszahlungsdatei, buchhaltung: Buchhaltung | null, hinweise: string[]): Zahlung[] {
  const u = a.umsatzsteuer;
  if (buchhaltung !== null) {
    const { firma } = buchhaltung;
    if (u === null && firma.voranmeldung !== "befreit") throw new SteuernFehler(`„umsatzsteuer“ ist null. Laut Buchungsdatei gibst du aber Voranmeldungen ab („${firma.voranmeldung}“).`);
    if (u !== null && (firma.voranmeldung !== u.voranmeldung || firma.dauerfristverlaengerung !== u.dauerfristverlaengerung)) throw new SteuernFehler("„umsatzsteuer“: „voranmeldung“ oder „dauerfristverlaengerung“ steht in der Buchungsdatei anders.");
    if (u !== null && firma.dauerfristverlaengerungBis) throw new SteuernFehler("In der Buchungsdatei endet die Dauerfristverlängerung im Jahr. Das wird hier nicht unterstützt.");
  }
  if (u === null) return [];
  const w = ladeWissen("umsatzsteuer", a.jahr);
  const gebuchtBis = buchhaltung === null ? null : a.gewinn.bis;
  const erwartet = new Map(u.erwartet.map((e) => [e.zeitraum, e.betrag]));
  const staende = buchhaltung === null || gebuchtBis === null ? [] : voranmeldungsstaende(buchhaltung, a.stand).filter((s) => s.zeitraum.bis <= gebuchtBis);
  const ausBuchungen = staende.flatMap((s): Zahlung[] => {
    const { schluessel, bezeichnung, bis } = s.zeitraum;
    if (erwartet.has(schluessel)) throw new SteuernFehler(`„umsatzsteuer“, „erwartet“: ${schluessel} ist schon gebucht. Der Betrag kommt aus der Buchungsdatei, bitte hier entfernen.`);
    if (s.voranmeldung === null) throw new SteuernFehler([`Die Umsatzsteuer für ${bezeichnung} lässt sich nicht rechnen:`, ...s.fehler]);
    const offen = s.voranmeldung.vorauszahlungCent - (s.gebuchtCent ?? 0);
    if (s.stand === "weicht-ab") hinweise.push(`Umsatzsteuer ${bezeichnung}: Gerechnet sind ${alsText(s.voranmeldung.vorauszahlungCent)}, gebucht ist eine Zahlung von ${alsText(s.gebuchtCent ?? 0)}. Bitte klären. Hier zählt nur, was noch fehlt.`);
    const faellig = (s.voranmeldung.frist ?? abgabefrist(bis, u.dauerfristverlaengerung, w)).faellig;
    return s.stand !== "nicht-noetig" && offen > 0 ? [{ was: `Umsatzsteuer ${bezeichnung}`, faellig, betragCent: offen, ueberfaellig: faellig < a.stand }] : [];
  });

  // Am Jahresanfang ist die Umsatzsteuer für das Ende des Vorjahres noch offen.
  const fehltVorjahr = a.beginn !== null ? [] : zeitraeumeImJahr(a.jahr - 1, u.voranmeldung)
    .filter((z) => abgabefrist(z.bis, u.dauerfristverlaengerung, w).faellig >= a.stand && !u.erwartet.some((e) => leseZeitraum(e.zeitraum).von <= z.bis && leseZeitraum(e.zeitraum).bis >= z.bis));
  if (fehltVorjahr.length > 0) throw new SteuernFehler(`„umsatzsteuer“, „erwartet“: Es fehlen ${fehltVorjahr.map((z) => z.schluessel).join(", ")} aus dem Vorjahr, denn der Zahlungstag ist noch nicht vorbei. Ist schon bezahlt oder nichts zu zahlen, "0,00" eintragen. Hast du ${a.jahr - 1} in einem anderen Rhythmus gemeldet, nimm die Zeiträume von dort und trag alle ein, die noch offen sind.`);

  const zukunft = zeitraeumeImJahr(a.jahr, u.voranmeldung).filter((z) => (gebuchtBis === null || z.bis > gebuchtBis) && (a.beginn === null || z.bis >= a.beginn));
  const faelligAm = (bis: Tag): Tag => abgabefrist(bis, u.dauerfristverlaengerung, w).faellig;
  const fehlt = zukunft.filter((z) => faelligAm(z.bis) >= a.stand && !erwartet.has(z.schluessel));
  if (fehlt.length > 0) throw new SteuernFehler(`„umsatzsteuer“, „erwartet“: Es fehlen ${fehlt.map((z) => z.schluessel).join(", ")}. Wie viel Umsatzsteuer nach Abzug der Vorsteuer erwartest du? Rechnest du mit nichts, "0,00" eintragen.`);
  if (zukunft.some((z) => faelligAm(z.bis) < a.stand && !erwartet.has(z.schluessel))) hinweise.push("Umsatzsteuer aus Zeiträumen, deren Zahlungstag vorbei ist und die nicht in der Datei stehen, gilt hier als bezahlt.");
  if (u.voranmeldung === "monat" && u.dauerfristverlaengerung) hinweise.push("Mit Dauerfristverlängerung und Meldung je Monat ist eine Sondervorauszahlung nötig, im Regelfall bis 10. Februar. Sie ist hier nicht enthalten. Den Betrag zeigt der Befehl „sondervorauszahlung“. Ist sie noch offen, trag sie unter „weitereZahlungen“ ein.");
  return [...ausBuchungen, ...u.erwartet.flatMap((e): Zahlung[] => {
    const z = leseZeitraum(e.zeitraum);
    const faellig = faelligAm(z.bis);
    return e.betrag > 0 ? [{ was: `Umsatzsteuer ${z.bezeichnung}, deine Annahme`, faellig, betragCent: e.betrag, ueberfaellig: faellig < a.stand }] : [];
  })];
}

/** Schätzt die Steuern des Jahres, vergleicht sie mit den festgesetzten Vorauszahlungen und nennt den Monatsbetrag zum Zurücklegen. */
export function berechneVorauszahlungen(inhalt: string, buchungen: string | null, heute: Tag): Vorauszahlungsergebnis {
  const a = leseVorauszahlungen(inhalt);
  const { jahr, stand } = a;
  const w = ladeWissen("vorauszahlungen", jahr);
  const gelesen = buchungen === null ? null : leseBuchhaltung(buchungen);
  const buchhaltung = gelesen?.buchhaltung ?? null;
  if (buchhaltung !== null) pruefeBuchhaltung(a, buchhaltung);
  const gewinn = schaetzeGewinn(a, buchhaltung);
  const hinweise: string[] = [];
  const rechenweg = [...gewinn.rechenweg];

  const { einkommensteuer: est, koerperschaftsteuer: kst } = a;
  const einkommen = gewinn.gewinnCent + (kst?.nichtAbziehbareKosten ?? 0);
  const gewst = a.gewerbesteuer && schaetzeGewerbesteuer(einkommen, a.gewerbesteuer, a.art === "person", jahr);
  if (gewst) rechenweg.push(...gewst.rechenweg);
  const haupt = est ? schaetzeEinkommensteuer(gewinn.gewinnCent, est, gewst, jahr) : kst ? schaetzeKoerperschaftsteuer(einkommen, kst, jahr) : null;
  const annahmen = est ?? kst;
  if (haupt === null || annahmen === null) throw new SteuernFehler("Interner Fehler: Es fehlt die Einkommensteuer oder die Körperschaftsteuer.");
  rechenweg.push(...haupt.rechenweg);

  const zahlungen: Zahlung[] = [];
  const zeile = (steuer: Vorauszahlungssteuer, erwartetCent: Cent, fuerVorauszahlung: Cent | null, f: Festsetzung): Steuervergleichszeile => {
    const termine = vorauszahlungstermine(steuer, jahr);
    const festgesetztCent = summe(f.raten);
    const rate = fuerVorauszahlung === null ? null : passendeRate(steuer, fuerVorauszahlung, jahr);
    zahlungen.push(...offeneRaten(NAMEN[steuer], termine, f, stand));
    const restCent = erwartetCent - Math.max(festgesetztCent, f.gezahlt);
    if (restCent > 0) zahlungen.push({ was: `${NAMEN[steuer]}, Nachzahlung nach dem Bescheid`, faellig: null, betragCent: restCent, ueberfaellig: false });
    const ziel = rate === null ? erwartetCent : 4 * rate;
    // Zu hoch heißt: höher als die Raten, die das Finanzamt nach dieser Schätzung festsetzen würde.
    const lage = festgesetztCent - ziel > KLEINER_UNTERSCHIED && festgesetztCent > erwartetCent ? "zu-hoch" : restCent > KLEINER_UNTERSCHIED ? "zu-niedrig" : "passt";
    return {
      steuer, name: NAMEN[steuer], erwartetCent, festgesetztCent, gezahltCent: f.gezahlt, restCent, lage,
      passendeRateCent: lage === "zu-hoch" ? rate : null, naechsterTermin: termine.find((t) => t >= stand) ?? null,
    };
  };
  const steuern: Steuervergleichszeile[] = [
    zeile(est ? "einkommensteuer" : "koerperschaftsteuer", haupt.steuerCent, haupt.fuerVorauszahlungCent, annahmen.festgesetzt),
    zeile("solidaritaetszuschlag", haupt.soliCent, null, annahmen.soliFestgesetzt),
    ...(a.gewerbesteuer && gewst ? [zeile("gewerbesteuer", gewst.steuerCent, gewst.steuerCent, a.gewerbesteuer.festgesetzt)] : []),
  ];
  zahlungen.push(...umsatzsteuerzahlungen(a, buchhaltung, hinweise));
  zahlungen.push(...a.weitereZahlungen.map((z) => ({ was: z.was, faellig: z.faellig, betragCent: z.betrag, ueberfaellig: false })));
  zahlungen.sort((x, y) => (x.faellig ?? "9999").localeCompare(y.faellig ?? "9999"));

  const kirchensteuerBeispielCent = est?.kirchensteuerpflichtig && haupt.vorAnrechnungCent !== null ? anteil(haupt.vorAnrechnungCent, KIRCHENSTEUER_BEISPIEL_PROZENT, 100) : null;
  const anpassungBis = monatsende(`${jahr}-12-31`, w.wert("anpassungMonate"));
  const briefe = schreibeBriefe({ a, steuern, gewinn, messbetragCent: gewst?.messbetragCent ?? null });
  return {
    art: "vorauszahlungen", jahr, betrieb: a.betrieb, stand, gewinn, steuern, zahlungen,
    ruecklage: berechneRuecklage(zahlungen, a.ruecklage, stand, jahr),
    anpassungBis, kirchensteuerFehlt: est?.kirchensteuerpflichtig ?? false, kirchensteuerBeispielCent, briefe, rechenweg,
    hinweise: [...alleHinweise({ a, steuern, zahlungen, gewinn: einkommen, heute, anpassungBis, vorAnrechnungCent: haupt.vorAnrechnungCent, kirchensteuerBeispielCent }), ...hinweise, ...gewinn.hinweise, ...(gelesen?.hinweise ?? [])],
    quellen: est ? mitTarifquellen(quellen(a, w, briefe.length > 0), jahr) : quellen(a, w, briefe.length > 0),
    nichtUnterstuetzt: VORAUS_NICHT_UNTERSTUETZT,
  };
}

const quellen = (a: Vorauszahlungsdatei, w: Wissen, antrag: boolean): Quelle[] => [
  "estg37", "esth37", ...(a.art === "person" ? ["estg32a"] : ["kstg31"]), "solzg3", ...(a.gewerbesteuer ? [...(a.art === "person" ? ["estg35"] : []), "gewstg11", "gewstg19", "gewstr19"] : []), ...(a.einkommensteuer?.kirchensteuerpflichtig ? ["estg51a"] : []), ...(antrag ? ["elster"] : []), "ao108",
].flatMap((q) => w.datei.quellen[q] ?? []);

const ALT_NACH_TAGEN = 31;

interface Lage { a: Vorauszahlungsdatei; steuern: Steuervergleichszeile[]; zahlungen: Zahlung[]; gewinn: Cent; heute: Tag; anpassungBis: Tag; vorAnrechnungCent: Cent | null; kirchensteuerBeispielCent: Cent | null }

function alleHinweise({ a, steuern, zahlungen, gewinn, heute, anpassungBis, vorAnrechnungCent, kirchensteuerBeispielCent }: Lage): string[] {
  const zuHoch = steuern.some((s) => s.passendeRateCent !== null);
  const zuHochHaupt = steuern.some((s) => s.steuer !== "gewerbesteuer" && s.passendeRateCent !== null);
  const zuNiedrig = steuern.filter((s) => s.lage === "zu-niedrig");
  const erstattung = steuern.filter((s) => s.restCent < -KLEINER_UNTERSCHIED);
  const ueberfaellig = zahlungen.filter((z) => z.ueberfaellig);
  return [
    "Das ist eine Schätzung aus deinen Annahmen. Die Steuer setzen Finanzamt und Gemeinde fest.",
    ...(a.einkommensteuer ? weitergeltenderTarif(a.jahr).hinweise : []),
    ...(heute < a.stand ? [`„stand“ (${tagAlsText(a.stand)}) liegt in der Zukunft. Bitte prüfen.`] : []),
    ...(heute > plusTage(a.stand, ALT_NACH_TAGEN) ? [`Deine Angaben sind vom ${tagAlsText(a.stand)}. Seitdem ist mehr als ein Monat vergangen. Aktualisiere die Datei und rechne neu.`] : []),
    ...(heute > anpassungBis ? [`Seit dem ${tagAlsText(anpassungBis)} lassen sich die Vorauszahlungen für ${a.jahr} nicht mehr anpassen.`] : []),
    ...(a.einkommensteuer?.kirchensteuerpflichtig ? ["Du zahlst Kirchensteuer. Dieses Programm berechnet sie nicht, sie fehlt in allen Beträgen, auch im Monatsbetrag. Leg dafür extra Geld zurück.", ...(kirchensteuerBeispielCent === null ? [] : [`Zur Größenordnung: Die Kirchensteuer rechnet von der Einkommensteuer vor Anrechnung der Gewerbesteuer (§ 51a Abs. 2 Satz 3 EStG), hier ${alsText(vorAnrechnungCent ?? 0)}. Bei ${KIRCHENSTEUER_BEISPIEL_PROZENT} % wären das ${alsText(kirchensteuerBeispielCent)} im Jahr. Dein Satz steht im letzten Bescheid. Vom Lohn einbehaltene Kirchensteuer geht davon ab. Mit Kindern ist es weniger, bei Ehepaaren kann es anders sein.`])] : []),
    ...(ueberfaellig.length > 0 ? [`Schon fällig und laut deinen Angaben nicht ganz bezahlt: ${ueberfaellig.map((z) => `${z.was} (${alsText(z.betragCent)})`).join(", ")}. Für jeden angefangenen Monat kann ein Säumniszuschlag dazukommen (§ 240 AO).`] : []),
    ...(zuHoch ? [
      ...(steuern.some((s) => s.gezahltCent < s.festgesetztCent) ? ["Bis ein neuer Bescheid da ist, gelten die alten Beträge. Zahl sie weiter pünktlich. Der Monatsbetrag rechnet deshalb mit ihnen."] : []),
      "Die Einkommensteuer und Körperschaftsteuer verteilt das Finanzamt auf gleich große Raten, auch wenn dein Gewinn im Jahr schwankt (H 37 EStH).",
      "Offen: Wie das Finanzamt die Raten rundet, steht nicht im Gesetz. Das Programm rundet auf volle Euro ab.",
      ...(steuern.some((s) => s.steuer === "gewerbesteuer" && s.passendeRateCent !== null) ? ["Ob die Gemeinde auch schon bezahlte Raten senkt, entscheidet sie selbst (R 19.2 Abs. 1 GewStR). Setzt das Finanzamt einen neuen Messbetrag fest, ist sie daran gebunden (§ 19 Abs. 3 GewStG)."] : []),
      "Stimmt die Schätzung nicht, kommt mit dem Steuerbescheid eine Nachzahlung. Begründe den Antrag nur mit Zahlen, die du belegen kannst.",
    ] : []),
    ...(!zuHochHaupt && steuern.some((s) => s.steuer === "solidaritaetszuschlag" && s.lage === "zu-hoch") ? ["Nur der Solidaritätszuschlag ist nach dieser Schätzung zu hoch. Er folgt der Steuer, zu der er gehört. Eine Vorlage gibt es dafür nicht. Frag das Finanzamt, warum er so festgesetzt ist."] : []),
    ...(a.weitereZahlungen.length === 0 ? ["Steuern aus früheren Jahren, z. B. eine Nachzahlung oder Umsatzsteuer aus der Jahreserklärung, sind nur enthalten, wenn du sie unter „weitereZahlungen“ einträgst. Dort steht bei dir nichts."] : []),
    ...(zuNiedrig.length > 0 ? [`Die Vorauszahlungen reichen voraussichtlich nicht: ${zuNiedrig.map((s) => `${s.name} ${alsText(s.restCent)}`).join(", ")}. Der Rest ist im Monatsbetrag enthalten. Das Finanzamt kann die Vorauszahlungen auch selbst erhöhen, dann wird ein Teil früher fällig.`] : []),
    ...(erstattung.length > 0 ? [`Voraussichtlich zu viel gezahlt wird bei: ${erstattung.map((s) => `${s.name} ${alsText(-s.restCent)}`).join(", ")}. Dieses Geld ist im Monatsbetrag nicht abgezogen, denn es kommt erst nach einem neuen Bescheid zurück.`] : []),
    ...(gewinn < 0 ? ["Du erwartest einen Verlust. Er kann auch die Steuer anderer Jahre senken (§ 10d EStG, § 10a GewStG). Das rechnet das Programm hier nicht."] : []),
    ...(a.stand > `${a.jahr}-12-31` ? [`Das Jahr ${a.jahr} ist vorbei. Statt des Antrags kannst du auch gleich die Steuererklärung abgeben.`] : []),
    ...feiertagshinweise(zahlungen.flatMap((z) => (z.faellig === null || a.weitereZahlungen.some((x) => x.was === z.was) ? [] : [{ faellig: z.faellig }]))),
  ];
}
