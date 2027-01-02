/** Ein Jahr auf einen Blick: Person, Betriebe und Firmen mit allen Pflichten je Steuerpflichtigem und Hinweisen, wo sich zwei Dinge berühren. Die Fristen kommen aus der Übersicht. */
import type { Dateischaetzung, Ordnerdatei } from "./beilagen.ts";
import { type Beruehrung, anteilstausche, beruehrungen } from "./beruehrung.ts";
import { AKTE_NICHT_UNTERSTUETZT, type Akte, type Akteart, GESAMTBILD_NICHT_UNTERSTUETZT, type Gesamtbildangaben, type Uebersichtsfrist, ZAHLUNGSARTEN } from "./format.ts";
import { type Lageplan, type Pflicht, type Rolle, pflichtenVon, steuerjahr } from "./pflichten.ts";
import { type Sammlung, type Uebersicht, sammleUebersicht } from "./uebersicht.ts";
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { alsText } from "../gemeinsam/geld.ts";
import { EIN_PROZENT, type Prozent } from "../holding/format.ts";

/** Wer gegenüber dem Finanzamt für sich steht: die Person mit allen Betrieben, und jede Gesellschaft für sich */
export interface Steuerpflichtiger {
  name: string;
  art: Akteart;
  /** Alle Akten dahinter, bei der Person auch ihre Betriebe */
  akten: string[];
  /** Ohne Nummer: Das Programm fragt nie danach. */
  steuernummer: string;
  hinweise: string[];
  /** Überfälliges zuerst, dann nach Tag */
  pflichten: Pflicht[];
}

export interface Gesamtbild {
  art: "gesamtbild";
  heute: Tag;
  jahr: number;
  person: string;
  klaeren: Uebersicht["klaeren"];
  schaetzungen: Dateischaetzung[];
  steuerpflichtige: Steuerpflichtiger[];
  beteiligungen: { von: string; an: string; anteil: Prozent }[];
  darlehen: Gesamtbildangaben["darlehen"];
  beruehrungen: Beruehrung[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

const doppelte = (werte: readonly string[]): string[] => [...new Set(werte.filter((w, i) => werte.indexOf(w) !== i))];

/** Widersprüche, mit denen jede Liste falsch wäre */
function pruefe(person: Akte, bild: Gesamtbildangaben, akten: readonly Akte[], jahr: number): void {
  const fehler: string[] = [];
  const melde = (text: string): void => { fehler.push(`„${person.pfad}“, gesamtbild: ${text}`); };
  const artVon = (name: string): Akteart | null => akten.find((a) => a.name === name)?.art ?? null;
  const fehlt = (name: string, wo: string): boolean => {
    if (artVon(name) !== null) return false;
    melde(`Für „${name}“ unter „${wo}“ gibt es keine Akte. Vorhanden: ${akten.map((a) => a.name).join(", ")}.`);
    return true;
  };
  for (const [wo, art, was, namen] of [["betriebe", "betrieb", "ein Betrieb", bild.betriebe.map((b) => b.akte)], ["firmen", "gesellschaft", "eine GmbH oder UG", bild.firmen.map((f) => f.akte)]] as const) {
    for (const n of namen) if (!fehlt(n, wo) && artVon(n) !== art) melde(`„${n}“ steht unter „${wo}“, ist laut Akte aber nicht ${was}.`);
    for (const n of doppelte(namen)) melde(`„${n}“ steht doppelt unter „${wo}“.`);
  }
  for (const { von, an } of bild.beteiligungen) {
    if (fehlt(von, "beteiligungen") || fehlt(an, "beteiligungen")) continue;
    if (artVon(an) !== "gesellschaft") melde(`„${an}“ ist keine GmbH oder UG. Anteile gibt es nur an Gesellschaften.`);
    if (artVon(von) === "betrieb") melde(`„${von}“ ist ein Betrieb. Anteile, die zum Betriebsvermögen eines Einzelunternehmens gehören, gehen hier nicht. Gehören sie dir privat, trag deinen Namen ein.`);
  }
  for (const p of doppelte(bild.beteiligungen.map((b) => `${b.von} an ${b.an}`))) melde(`Die Beteiligung von ${p} steht doppelt da.`);
  for (const an of new Set(bild.beteiligungen.map((b) => b.an))) {
    if (bild.beteiligungen.filter((b) => b.an === an).reduce((s, b) => s + b.anteil, 0) > 100 * EIN_PROZENT) melde(`Die Anteile an „${an}“ ergeben zusammen mehr als 100 %.`);
  }
  for (const { akte } of bild.firmen) {
    const weg = [akte], gesehen = new Set<string>();
    for (let von = weg.pop(); von !== undefined; von = weg.pop()) for (const b of bild.beteiligungen) if (b.von === von && !gesehen.has(b.an)) { gesehen.add(b.an); weg.push(b.an); }
    if (gesehen.has(akte)) melde(`„${akte}“ ist über andere Firmen an sich selbst beteiligt. Das geht hier nicht.`);
  }
  const ich = [person.name, ...bild.betriebe.map((b) => b.akte)];
  for (const { von, an } of bild.darlehen) {
    if (fehlt(von, "darlehen") || fehlt(an, "darlehen")) continue;
    if (ich.includes(von) && ich.includes(an)) melde(`Darlehen von „${von}“ an „${an}“: Du und deine Betriebe seid dieselbe Person. Geld dazwischen ist eine Einlage oder Entnahme, kein Darlehen.`);
    else if (von === an) melde(`Ein Darlehen von „${von}“ an sich selbst gibt es nicht.`);
  }
  const imJahr = (name: string) => akten.find((a) => a.name === name)?.jahre.find((j) => j.jahr === jahr);
  const mitUmsatzsteuer = bild.betriebe.map((b) => b.akte).filter((name) => {
    const j = imJahr(name);
    return j !== undefined && (j.punkte.some((p) => p.schluessel === "umsatzsteuer" && p.stand !== "nicht-noetig") || j.meldungen?.voranmeldung !== "keine" || j.meldungen.zusammenfassendeMeldung !== "keine");
  });
  if (mitUmsatzsteuer.length > 1) melde(`${mitUmsatzsteuer.map((n) => `„${n}“`).join(" und ")} haben ${jahr} jeweils eine eigene Umsatzsteuer. Eine Person hat aber nur ein Unternehmen und gibt eine Umsatzsteuererklärung und eine Voranmeldung für alle Betriebe ab (§ 2 Abs. 1 Satz 2 UStG). Lass die Umsatzsteuer in einer Akte stehen. In den anderen gehört dazu: „umsatzsteuer“ mit "stand": "nicht-noetig" und dem Grund "Steht in der Umsatzsteuer von …", dazu „voranmeldung“ und „zusammenfassendeMeldung“ auf "keine".`);
  for (const b of bild.betriebe.filter((x) => x.taetigkeit === "freier-beruf")) {
    const j = imJahr(b.akte);
    if (j && (j.punkte.some((p) => p.schluessel === "gewerbesteuer" && p.stand !== "nicht-noetig") || j.vorauszahlungen.some((v) => v.quartale.length > 0))) melde(`„${b.akte}“ steht als freier Beruf da, in der Akte gibt es ${jahr} aber Gewerbesteuer. Ein freier Beruf zahlt keine. Eine der beiden Angaben ist falsch.`);
  }
  if (fehler.length > 0) throw new SteuernFehler([...new Set(fehler)]);
}

/** Lücken, mit denen die Liste unvollständig sein kann */
function luecken(person: Akte, bild: Gesamtbildangaben, { akten, uebersicht }: Sammlung, jahr: number, w: Wissen): Uebersicht["klaeren"] {
  const eingeordnet = new Set([person.name, ...bild.betriebe.map((b) => b.akte), ...bild.firmen.map((f) => f.akte)]);
  const texte: Uebersicht["klaeren"] = [];
  const melde = (akte: string, text: string): void => { texte.push({ akte, text }); };
  for (const a of akten) {
    if (!eingeordnet.has(a.name)) melde(a.name, `Diese Akte steht nicht im Gesamtbild von ${person.name}. Die Fristen stehen unten, aber ohne Skill und ohne Hinweise.${a.art === "person" ? "" : ` Gehört sie dazu, trag sie unter „${a.art === "betrieb" ? "betriebe" : "firmen"}“ ein.`}`);
    // Bis zum laufenden Jahr meldet das schon die Übersicht.
    if (jahr > jahrVon(uebersicht.heute) && !a.jahre.some((j) => j.jahr === jahr)) melde(a.name, `Für ${jahr} steht nichts unter „jahre“. Alle Pflichten für dieses Jahr fehlen hier.`);
    const andere = uebersicht.fristen.filter((f: Uebersichtsfrist) => f.akte === a.name && f.stand === "ueberfaellig" && ![null, jahr].includes(steuerjahr(f.kennung)));
    if (andere.length > 0) melde(a.name, `Aus anderen Jahren ${andere.length === 1 ? "ist 1 Frist" : `sind ${andere.length} Fristen`} überfällig, z. B. ${andere[0]!.titel}, Frist ${tagAlsText(andere[0]!.faellig)}. Alle zeigt „pnpm steuern uebersicht“.`);
  }
  const wem = bild.firmen.filter((f) => !bild.beteiligungen.some((b) => b.an === f.akte));
  for (const f of wem) melde(f.akte, "Wem gehört diese Firma? Unter „beteiligungen“ steht niemand. Hinweise zu Geschäften mit ihr können fehlen.");
  const eigenes = person.jahre.find((j) => j.jahr === jahr);
  if (bild.betriebe.length > 0 && eigenes && !eigenes.einkommensteuerPflicht) melde(person.name, `In der Akte steht, dass die Einkommensteuererklärung ${jahr} keine Pflicht ist. Mit einem Betrieb ist sie das meistens doch: neben Lohn schon, wenn die Einkünfte ohne Lohnsteuerabzug über ${alsText(w.wert("pflichtNebenLohnUeber"))} liegen (§ 46 Abs. 2 Nr. 1 EStG, § 56 EStDV). Bitte prüfen, die Frist wäre dann viel früher.`);
  for (const b of bild.betriebe.filter((x) => x.taetigkeit === "gewerbe")) {
    const p = akten.find((a) => a.name === b.akte)?.jahre.find((j) => j.jahr === jahr)?.punkte.find((x) => x.schluessel === "gewerbesteuer");
    if (p?.stand === "nicht-noetig" && /freiberuf|freier beruf/i.test(p.grund ?? "")) melde(b.akte, `Im Gesamtbild steht „gewerbe“, in der Akte ist die Gewerbesteuer aber nicht nötig mit dem Grund „${p.grund}“. Eines davon ist falsch.`);
  }
  for (const [art, einkunft] of [["gehalt", "lohn"], ["zinsen", "kapital"], ["miete", "vermietung"]] as const) {
    if (!bild.einkuenfte.includes(einkunft) && person.zahlungen.some((z) => z.art === art && z.richtung === "von" && jahrVon(z.am) === jahr)) melde(person.name, `${jahr} kam ${ZAHLUNGSARTEN[art]} aus einer eigenen Akte, unter „einkuenfte“ fehlt „${einkunft}“.`);
  }
  for (const a of akten) for (const z of a.zahlungen) {
    if (z.art !== "darlehen" || z.richtung !== "an" || bild.darlehen.some((d) => d.von === a.name && d.an === z.partner)) continue;
    melde(a.name, `Am ${tagAlsText(z.am)} floss ein Darlehen an ${z.partner}. Im Gesamtbild fehlt es unter „darlehen“.`);
  }
  return texte;
}

const nummer = (art: Akteart, betriebe: number, fremdesAmt: boolean): string => art === "gesellschaft"
  ? "Die Gesellschaft hat ihre eigene Steuernummer. Sie steht auf ihrem letzten Bescheid."
  : `Die Steuernummer steht auf dem letzten Bescheid.${betriebe > 0 ? " Für Umsatzsteuer und Gewerbesteuer kann eine andere gelten als für die Einkommensteuer." : ""}${fremdesAmt ? " Liegt ein Betrieb bei einem anderen Finanzamt, hast du dort eine weitere." : ""}`;

/** `dateien`, `heute` und `luecken` wie bei `berechneUebersicht` */
export function berechneGesamtbild(dateien: readonly Ordnerdatei[], heute: Tag, jahr: number, nichtGelesen: readonly string[] = []): Gesamtbild {
  const wissen = ladeWissen("gesamtbild", jahr);
  const sammlung = sammleUebersicht(dateien, heute, nichtGelesen);
  const { akten, uebersicht } = sammlung;
  const mitBild = akten.filter((a) => a.gesamtbild !== null);
  const person = mitBild[0];
  const bild = person?.gesamtbild;
  if (!person || !bild) throw new SteuernFehler("In keiner Akte steht „gesamtbild“. Trag in der Akte der Person ein, was es gibt: Einkünfte, Betriebe, Firmen, Anteile und Darlehen. Das Format steht in docs/aktendatei.md.");
  if (mitBild.length > 1) throw new SteuernFehler(`„gesamtbild“ steht in mehreren Akten: ${mitBild.map((a) => `„${a.pfad}“`).join(", ")}. Es geht nur für eine Person. Leg für die andere einen eigenen Ordner mit ihren Akten an.`);
  pruefe(person, bild, akten, jahr);

  const plan: Lageplan = { sammlung, jahr, bild, person, tauschImJahr: anteilstausche(sammlung).filter(({ e }) => jahrVon(e.uebergang) === jahr).map(({ e }) => e.holding) };
  const betriebe = bild.betriebe.flatMap((b) => akten.find((a) => a.name === b.akte) ?? []);
  const gruppe = (kopf: Akte, teile: readonly { akte: Akte; rolle: Rolle }[]): Steuerpflichtiger => ({
    name: kopf.name, art: kopf.art, akten: teile.map((t) => t.akte.name), steuernummer: nummer(kopf.art, teile.length - 1, kopf === person && bild.betriebe.some((b) => !b.gleichesFinanzamt)),
    hinweise: teile.flatMap(({ akte }) => [
      ...(akte.seit !== null && jahrVon(akte.seit) > jahr ? [`${akte.name} begann erst am ${tagAlsText(akte.seit)}. Für ${jahr} gibt es nichts zu tun.`] : []),
      ...(akte.jahre.some((j) => j.jahr === jahr && j.steuerberatung) ? [`${akte.name}: Laut Akte macht eine Steuerberatung die Erklärungen.`] : []),
    ]),
    pflichten: pflichtenVon(plan, teile),
  });
  const firmen = bild.firmen.flatMap((f) => { const akte = akten.find((a) => a.name === f.akte); return akte ? [gruppe(akte, [{ akte, rolle: f.art }])] : []; });
  const eingeordnet = new Set<Akte>([person, ...betriebe, ...akten.filter((a) => bild.firmen.some((f) => f.akte === a.name))]);
  const quellen = new Map([...Object.values(wissen.datei.quellen), ...uebersicht.quellen].map((q) => [q.url, q]));
  return {
    art: "gesamtbild", heute, jahr, person: person.name,
    klaeren: [...uebersicht.klaeren, ...luecken(person, bild, sammlung, jahr, wissen)],
    schaetzungen: uebersicht.schaetzungen,
    steuerpflichtige: [
      gruppe(person, [{ akte: person, rolle: "person" }, ...betriebe.map((akte) => ({ akte, rolle: "betrieb" as const }))]),
      ...firmen,
      ...akten.filter((a) => !eingeordnet.has(a)).map((akte) => gruppe(akte, [{ akte, rolle: null }])),
    ],
    beteiligungen: bild.beteiligungen, darlehen: bild.darlehen, beruehrungen: beruehrungen(plan, wissen),
    quellen: [...quellen.values()], nichtUnterstuetzt: [...GESAMTBILD_NICHT_UNTERSTUETZT, ...AKTE_NICHT_UNTERSTUETZT],
  };
}
