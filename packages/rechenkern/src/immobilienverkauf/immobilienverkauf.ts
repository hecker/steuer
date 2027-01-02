import { auf, ab, einkunft } from "../einkommensteuer/runden.ts";
import { type Tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, anteil, summe } from "../gemeinsam/geld.ts";
import { type Formularzeile, type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { type Kryptotopf, steuerfreiAb, topf } from "../krypto/krypto.ts";
import { IMMOBILIENVERKAUF_NICHT_UNTERSTUETZT, type Objektteil, type Verkaufsobjekt } from "./format.ts";
import { leseImmobilienverkauf } from "./lesen.ts";
import { type Ausnahme, type Frist, type Zeitfenster, freiDurchNutzung, pruefeNutzung, zehnjahresfrist } from "./nutzung.ts";

export interface Teilergebnis {
  name: string;
  flaeche: number;
  /** null: steuerpflichtig */
  frei: Ausnahme | null;
}

export interface Verkaufsrechnung {
  vertragAm: Tag;
  /** Der Vertrag liegt nach dem heutigen Tag. */
  geplant: boolean;
  stand: "frist-vorbei" | "selbst-bewohnt" | "steuerpflichtig" | "teilweise";
  teile: Teilergebnis[];
  /** Steuerpflichtige Fläche und ganze Fläche */
  flaeche: { zaehler: number; nenner: number };
  /** Nur steuerpflichtiger Teil und Anteil der Person. Bei einem steuerfreien Verkauf 0. */
  preisCent: Cent;
  anschaffungskostenCent: Cent;
  abschreibungCent: Cent;
  werbungskostenCent: Cent;
  gewinnCent: Cent;
}

export interface Objektergebnis {
  objekt: string;
  anteil: { zaehler: number; nenner: number };
  /** Kauf oder Entnahme, ab dem die zehn Jahre laufen */
  fristbeginn: Tag;
  frist: Frist;
  /** Nur ohne Verkauf: ab wann und unter welchen Bedingungen der ganze Verkauf wegen eigener Nutzung frei wäre */
  freiDurchNutzung: Zeitfenster | null;
  verkauf: Verkaufsrechnung | null;
}

export interface Formularwert { objekt: string; zeile: number; kennzahl: string; text: string; wertCent: Cent }

export interface Immobilienverkaufsergebnis {
  art: "immobilienverkauf";
  name: string;
  jahr: number;
  objekte: Objektergebnis[];
  veraeusserungen: Kryptotopf;
  /** Leer, wenn die Zeilen des Jahres nicht belegt sind oder nichts steuerpflichtig ist */
  formular: Formularwert[];
  hinweise: string[];
  /** Kann niemand vor der Abgabe klären, hält deshalb nicht auf */
  offeneRechtsfragen: string[];
  nichtUnterstuetzt: readonly string[];
  quellen: Quelle[];
}

function rechneVerkauf(o: Verkaufsobjekt, frist: Frist, heute: Tag): Verkaufsrechnung | null {
  const v = o.verkauf;
  if (v === null) return null;
  const wo = `„${o.objekt}“`;
  const nenner = summe(o.teile.map((t) => t.flaeche)) || 1;
  const basis = { vertragAm: v.vertragAm, geplant: v.vertragAm > heute };
  const nichts = { preisCent: 0, anschaffungskostenCent: 0, abschreibungCent: 0, werbungskostenCent: 0, gewinnCent: 0 };

  if (v.vertragAm >= frist.sicherAb) return { ...basis, stand: "frist-vorbei", teile: [], flaeche: { zaehler: 0, nenner }, ...nichts };
  const amFristende = v.vertragAm >= frist.freiAb;
  const unsicher = new SteuernFehler(`${wo}: Die zehn Jahre enden am ${tagAlsText(frist.endet)}, einem Wochenende oder Feiertag. Ob sich das Ende dann auf den nächsten Werktag verschiebt, ist für diese Frist nicht amtlich belegt. Für einen Verkauf am ${tagAlsText(v.vertragAm)} rechnet das Programm deshalb nicht. Ab dem ${tagAlsText(frist.sicherAb)} sind die zehn Jahre in jedem Fall vorbei.`);
  if (amFristende && o.teile.length === 0) throw unsicher;
  if (o.art !== "grundstueck" && o.teile.length === 0) throw new SteuernFehler(`${wo}: Die zehn Jahre sind beim Verkauf noch nicht vorbei. Dann braucht das Programm in „teile“ die Flächen und wer wann dort gewohnt hat.`);

  const urteile = o.teile.map((t): { teil: Objektteil; frei: Ausnahme | null } => {
    const frei = pruefeNutzung(t.nutzung, v.vertragAm, v.uebergangAm, o.scheidung?.trennungAm ?? null);
    if (frei === "unklar") throw new SteuernFehler(`${wo}, „${t.name}“: Der Vertrag und die Übergabe liegen in verschiedenen Jahren. Ob der Verkauf wegen eigener Nutzung frei ist, hängt davon ab, welcher der beiden Tage zählt. Das ist nicht amtlich belegt. Bitte an eine Steuerberatung wenden.`);
    return { teil: t, frei };
  });
  const pflichtig = urteile.filter((u) => u.frei === null).map((u) => u.teil);
  const teile = urteile.map((u) => ({ name: u.teil.name, flaeche: u.teil.flaeche, frei: u.frei }));
  const zaehler = o.art === "grundstueck" ? 1 : summe(pflichtig.map((t) => t.flaeche));
  const flaeche = { zaehler, nenner };
  if (zaehler === 0) return { ...basis, stand: "selbst-bewohnt", teile, flaeche, ...nichts };
  if (amFristende) throw unsicher;

  // Grund und Boden und Gebäude nach der Fläche (BMF-Schreiben Rz. 32)
  const nachFlaeche = (cent: Cent): Cent => anteil(cent, zaehler * o.anteil.zaehler, nenner * o.anteil.nenner);
  const ganz = (cent: Cent): Cent => anteil(cent, o.anteil.zaehler, o.anteil.nenner);
  const namen = new Set(pflichtig.map((t) => t.name));
  const kosten = (gehoert: (teil: string | null) => boolean): Cent => summe(v.kosten.filter((k) => gehoert(k.teil)).map((k) => k.betrag));
  const preisCent = nachFlaeche(v.preis);
  const anschaffungskostenCent = nachFlaeche(summe([o.erwerb.preis, o.erwerb.nebenkosten, o.erwerb.baukosten]));
  const abschreibungCent = ganz(summe(pflichtig.map((t) => t.abschreibung)));
  const werbungskostenCent = summe([nachFlaeche(kosten((t) => t === null)), ganz(kosten((t) => t !== null && namen.has(t)))]);
  return {
    ...basis, stand: pflichtig.length === o.teile.length ? "steuerpflichtig" : "teilweise", teile, flaeche, preisCent, anschaffungskostenCent, abschreibungCent, werbungskostenCent,
    gewinnCent: summe([preisCent, -anschaffungskostenCent, abschreibungCent, -werbungskostenCent]),
  };
}

export function rechneObjekt(o: Verkaufsobjekt, jahre: number, heute: Tag): Objektergebnis {
  const frist = zehnjahresfrist(o.erwerb.vertragAm, jahre);
  return {
    objekt: o.objekt, anteil: o.anteil, fristbeginn: o.erwerb.vertragAm, frist,
    freiDurchNutzung: o.verkauf === null ? freiDurchNutzung(o.teile.map((t) => t.nutzung), heute, o.scheidung?.trennungAm ?? null) : null,
    verkauf: rechneVerkauf(o, frist, heute),
  };
}

const istPflichtig = (o: Objektergebnis): boolean => o.verkauf?.stand === "steuerpflichtig" || o.verkauf?.stand === "teilweise";

function formularwerte(pflichtig: readonly Objektergebnis[], wissen: Wissen): Formularwert[] {
  if (Object.keys(wissen.datei.zeilen).length === 0) return [];
  return pflichtig.flatMap(({ objekt, verkauf: v }, i) => {
    if (v === null) return [];
    const wert = (schluessel: string, wertCent: Cent): Formularwert => {
      const z: Formularzeile = wissen.zeile(schluessel);
      return { objekt, zeile: z.zeile, kennzahl: z.kennzahl, text: z.text, wertCent };
    };
    const gewinn = einkunft(v.gewinnCent);
    if (i > 0) return [wert("weitere", gewinn)];
    return [
      wert("preis", ab(v.preisCent)), wert("anschaffung", auf(v.anschaffungskostenCent)), wert("abschreibung", ab(v.abschreibungCent)),
      wert("werbungskosten", auf(v.werbungskostenCent)), wert("gewinn", gewinn), wert("zurechnung", gewinn),
    ];
  });
}

export function berechneImmobilienverkauf(inhalt: string, heute: Tag): Immobilienverkaufsergebnis {
  const d = leseImmobilienverkauf(inhalt, heute);
  const wissen = ladeWissen("immobilienverkauf", d.jahr);
  const objekte = d.objekte.map((o) => rechneObjekt(o, wissen.wert("frist"), heute));
  const pflichtig = objekte.filter(istPflichtig);
  const mitAngaben = d.objekte.map((angaben, i) => ({ angaben, pflichtig: pflichtig.includes(objekte[i] as Objektergebnis) }));

  // Geerbte Objekte zählen für den Grundstückshandel in der Regel nicht, geschenkte schon (Tz. 9).
  const gezaehlt = mitAngaben.filter((o) => o.pflichtig && o.angaben.unentgeltlich?.art !== "erbschaft").length;
  if (d.objekteInFuenfJahren < gezaehlt) throw new SteuernFehler(`„objekteInFuenfJahren“ ist ${d.objekteInFuenfJahren}, in der Datei stehen aber schon ${gezaehlt} Verkäufe, die mitzählen.`);

  const veraeusserungen = topf(summe(pflichtig.map((o) => o.verkauf?.gewinnCent ?? 0)), d.andereVeraeusserungen, wissen.wert("freigrenze"));
  const formular = formularwerte(pflichtig, wissen);
  const teilweise = objekte.some((o) => o.verkauf?.stand === "teilweise");
  const geteilt = pflichtig.some((o) => o.anteil.zaehler < o.anteil.nenner);
  const scheidung = objekte.some((o) => o.verkauf?.teile.some((t) => t.frei === "scheidung") || o.freiDurchNutzung?.bedingungen.includes("scheidung"));
  const schnell = mitAngaben.some(({ angaben: o, pflichtig: p }) => p && o.verkauf !== null && o.verkauf.vertragAm < steuerfreiAb(o.erwerb.vertragAm, 5));
  const geschenkt = mitAngaben.some((o) => o.pflichtig && o.angaben.unentgeltlich !== null);

  const hinweise = [
    "Für die zehn Jahre zählen die Tage der Kaufverträge beim Notar, nicht Übergabe, Zahlung oder Grundbuch. Der Tag des Kaufs zählt nicht mit.",
    ...(pflichtig.length > 0 ? [
      "Die Freigrenze ist kein Freibetrag. Wird sie erreicht, ist der ganze Gewinn zu versteuern. Sie gilt für alle privaten Verkäufe des Jahres zusammen, und für jede Person einzeln.",
      "Die Abschreibung erhöht den Gewinn. Nimm alles, was du bei Vermietung oder Arbeit schon abgezogen hast, auch Sonderabschreibungen und die erhöhte für ein Denkmal oder im Sanierungsgebiet. Ein Abzug nach § 10f EStG für die eigene Wohnung gehört nicht dazu (§ 23 Abs. 3 Satz 4 EStG).",
    ] : []),
    ...(veraeusserungen.verlustCent > 0 ? ["Der Verlust mindert nur Gewinne aus privaten Verkäufen, im selben Jahr, im Vorjahr oder in späteren Jahren. Gib ihn in der Steuererklärung an, damit das Finanzamt ihn feststellt."] : []),
    ...(teilweise ? ["Ein Teil ist frei, ein Teil nicht. Preis, Kaufkosten und Verkaufskosten sind nach der Fläche geteilt, auch für den Boden."] : []),
    ...(geteilt ? ["Die Beträge sind nur dein Anteil. Gebt ihr eine gemeinsame Steuererklärung ab, gehören in die Zeilen zum Preis, zu den Kosten und zum Gewinn die Summen von euch beiden, und bei der Zurechnung steht jeder mit seinem Anteil."] : []),
    ...(formular.length > 0 ? ["Im Formular stehen volle Euro, zu deinen Gunsten gerundet. Die Zeilen können deshalb um wenige Euro vom Gewinn abweichen. Für die Freigrenze rechnet das Programm mit Cent."] : []),
    ...(d.objekteInFuenfJahren > 1 || schnell ? [`Achtung, Gewerbe: Auch wer weniger als ${wissen.wert("objektgrenze") + 1} Objekte in fünf Jahren verkauft, kann damit ein Gewerbe haben, wenn schon beim Kauf oder Bau ein schneller Verkauf geplant war. Dann gelten andere Regeln, und Gewerbesteuer kommt dazu. Kommen später Verkäufe dazu, kann das auch diesen betreffen.`] : []),
    ...(objekte.some((o) => o.verkauf?.geplant) ? ["Mindestens ein Verkauf ist erst geplant. Ändert sich ein Tag oder Betrag, rechne neu."] : []),
    ...(objekte.some((o) => o.freiDurchNutzung !== null) ? ["„Frei durch eigene Nutzung“ gilt nur, solange die genannten Bedingungen bis zur Übergabe stimmen. Der Kaufvertrag darf nicht früher sein. Trag den geplanten Verkauf unter „verkauf“ ein, dann prüft das Programm genau diese Tage."] : []),
  ];
  const offeneRechtsfragen = [
    ...(scheidung ? ["Scheidung: Die Ausnahme steht seit Dezember 2026 im Gesetz und gilt für alle offenen Fälle (§ 23 Abs. 1 Satz 1 Nr. 1 Satz 4, § 52 Abs. 31 EStG). Wie das Finanzamt sie auslegt, ist noch nicht veröffentlicht."] : []),
    ...(geschenkt ? ["Geschenkt oder geerbt: Ob deine eigenen Kosten dafür, z. B. Notar und Grundbuch, den Gewinn mindern, ist nicht amtlich belegt. Trag sie nicht ein und frag nach."] : []),
    ...(pflichtig.length > 0 && formular.length === 0 ? [`Anlage SO ${d.jahr}: Die Zeilen sind nicht am amtlichen Vordruck geprüft. Such dort den Abschnitt „Private Veräußerungsgeschäfte“, Teil „Grundstücke“.`] : []),
    ...(pflichtig.length > 0 && veraeusserungen.zuVersteuernCent === 0 && veraeusserungen.gesamtCent >= 0 ? ["Unter der Freigrenze: Ob der Verkauf trotzdem in die Anlage SO gehört, ist nicht amtlich belegt. Frag im Zweifel dein Finanzamt."] : []),
  ];
  return { art: "immobilienverkauf", name: d.name, jahr: d.jahr, objekte, veraeusserungen, formular, hinweise, offeneRechtsfragen, nichtUnterstuetzt: IMMOBILIENVERKAUF_NICHT_UNTERSTUETZT, quellen: Object.values(wissen.datei.quellen) };
}
