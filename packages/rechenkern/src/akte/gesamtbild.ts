/** Ein Jahr auf einen Blick: Person, Betriebe und Firmen mit allen Pflichten je Steuerpflichtigem und Hinweisen, wo sich zwei Dinge berühren, dazu die Steuern des Jahres aus den einzelnen Befehlen. Die Fristen kommen aus der Übersicht. */
import type { Dateischaetzung, Ordnerdatei } from "./beilagen.ts";
import { type Beruehrung, anteilstausche, beruehrungen } from "./beruehrung.ts";
import { type Akte, type Akteart, EINKUNFTSARTEN, GESAMTBILD_KENNUNG, GESAMTBILD_NICHT_UNTERSTUETZT, type Gesamtbildangaben, type Uebersichtsfrist, ZAHLUNGSARTEN } from "./format.ts";
import { type Lageplan, type Pflicht, type Rolle, type Ungeprueft, pflichtenVon, steuerjahr, ungeprueft, zahlungenIn } from "./pflichten.ts";
import { type Geldfluss, geldfluesse, gleich } from "./geldfluss.ts";
import { type Steuersumme, berechneSteuersumme } from "./steuersumme.ts";
import { type Uebersicht, sammleUebersicht } from "./uebersicht.ts";
import { abweichungText } from "./zahlungen.ts";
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
  /** Kann es nach den Angaben geben, hat hier aber keine Frist */
  ungeprueft: Ungeprueft[];
  beteiligungen: { von: string; an: string; anteil: Prozent }[];
  darlehen: Gesamtbildangaben["darlehen"];
  beruehrungen: Beruehrung[];
  /** Geld zwischen der Person, ihren Betrieben und Firmen in diesem Jahr */
  geldfluesse: Geldfluss[];
  /** Die Steuern des Jahres aus den einzelnen Befehlen, Person und Firmen getrennt */
  steuern: Steuersumme;
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

/** Was erst nach dem Jahr begann, hat in diesem Jahr keine Pflichten und berührt nichts. */
function bildImJahr(bild: Gesamtbildangaben, akten: readonly Akte[], jahr: number): Gesamtbildangaben {
  const spaeter = new Set(akten.filter((a) => a.seit !== null && jahrVon(a.seit) > jahr).map((a) => a.name));
  const da = (...namen: string[]): boolean => !namen.some((n) => spaeter.has(n));
  return {
    ...bild, betriebe: bild.betriebe.filter((b) => da(b.akte)), firmen: bild.firmen.filter((f) => da(f.akte)),
    beteiligungen: bild.beteiligungen.filter((b) => da(b.von, b.an)), darlehen: bild.darlehen.filter((d) => da(d.von, d.an)),
  };
}

const doppelte = (werte: readonly string[]): string[] => [...new Set(werte.filter((w, i) => werte.indexOf(w) !== i))];

/** Widersprüche, mit denen jede Liste falsch wäre */
function pruefe(person: Akte, bild: Gesamtbildangaben, akten: readonly Akte[], jahr: number): void {
  const fehler: string[] = [];
  const melde = (text: string): void => { fehler.push(`„${person.pfad}“, gesamtbild: ${text}`); };
  const artVon = (name: string): Akteart | null => akten.find((a) => a.name === name)?.art ?? null;
  const fehlt = (name: string, wo: string): boolean => {
    if (artVon(name) !== null) return false;
    melde(`Für „${name}“ unter „${wo}“ gibt es keine Akte. Vorhanden: ${akten.map((a) => a.name).join(", ")}.${wo === "beteiligungen" ? " Ist es nur eine kleine Beteiligung und machst du die Steuern dieser Firma nicht, lass sie hier weg. Gehört sie dir selbst, kommen Dividenden daraus unter „einkuenfte“ als „kapital“." : ""}`);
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
  for (const e of bild.erklaerungen) {
    fehlt(e.an, "erklaerungen");
    if (e.art !== "darlehen") fehlt(e.von, "erklaerungen");
    // Auch ohne den Zusatz in Klammern
    else if (akten.some((a) => gleich(a.name, e.von))) melde(`„${e.von}“ hat eine Akte. Ein Darlehen von dort gehört unter „darlehen“, nicht unter „erklaerungen“.`);
  }
  const imJahr = (name: string) => akten.find((a) => a.name === name)?.jahre.find((j) => j.jahr === jahr);
  const betriebe = bildImJahr(bild, akten, jahr).betriebe.map((b) => b.akte);
  const mitUmsatzsteuer = betriebe.filter((name) => {
    const j = imJahr(name);
    return j !== undefined && (j.punkte.some((p) => p.schluessel === "umsatzsteuer" && p.stand !== "nicht-noetig") || j.meldungen?.voranmeldung !== "keine" || j.meldungen.zusammenfassendeMeldung !== "keine");
  });
  // null: vor 2025. Nur wenn die Umsatzsteuer beim ältesten Betrieb steht, sind alle Zeiträume da, und neue Betriebe machen daraus keine Gründung.
  const seit = (name: string): Tag => akten.find((a) => a.name === name)?.seit ?? "";
  const aeltester = betriebe.reduce((a, b) => (seit(b) < seit(a) ? b : a), betriebe[0] ?? "");
  const weg = `Trag sie in der Akte von „${aeltester}“ ein, dem Betrieb, der zuerst begann. In den anderen gehört dazu: „umsatzsteuer“ mit "stand": "nicht-noetig" und dem Grund "Steht in der Umsatzsteuer von ${aeltester}", dazu „voranmeldung“ und „zusammenfassendeMeldung“ auf "keine".`;
  if (mitUmsatzsteuer.length > 1) melde(`${mitUmsatzsteuer.map((n) => `„${n}“`).join(" und ")} haben ${jahr} jeweils eine eigene Umsatzsteuer. Eine Person hat aber nur ein Unternehmen und gibt eine Umsatzsteuererklärung und eine Voranmeldung für alle Betriebe ab (§ 2 Abs. 1 Satz 2 UStG). ${weg}`);
  else if (mitUmsatzsteuer[0] !== undefined && seit(mitUmsatzsteuer[0]) > seit(aeltester)) melde(`Die Umsatzsteuer ${jahr} steht bei „${mitUmsatzsteuer[0]}“, „${aeltester}“ begann aber früher. So fehlen Voranmeldungen, oder es gelten falsche Regeln für Gründer. ${weg}`);
  for (const b of bild.betriebe.filter((x) => x.taetigkeit === "freier-beruf")) {
    const j = imJahr(b.akte);
    if (j && (j.punkte.some((p) => p.schluessel === "gewerbesteuer" && p.stand !== "nicht-noetig") || j.vorauszahlungen.some((v) => v.quartale.length > 0))) melde(`„${b.akte}“ steht als freier Beruf da, in der Akte gibt es ${jahr} aber Gewerbesteuer. Ein freier Beruf zahlt keine. Eine der beiden Angaben ist falsch.`);
  }
  if (fehler.length > 0) throw new SteuernFehler([...new Set(fehler)]);
}

const ANLAGE = { gehalt: "Anlage N", miete: "Anlage V", zinsen: "Anlage KAP" } as const;

/** Lücken, mit denen die Liste unvollständig sein kann */
function luecken({ person, bild, sammlung, jahr }: Lageplan, angaben: Gesamtbildangaben, w: Wissen): Uebersicht["klaeren"] {
  const { akten, uebersicht } = sammlung;
  const eingeordnet = new Set([person.name, ...angaben.betriebe.map((b) => b.akte), ...angaben.firmen.map((f) => f.akte)]);
  const texte: Uebersicht["klaeren"] = [];
  const melde = (akte: string | null, text: string): void => { texte.push({ akte, text }); };
  const imJahr = (name: string) => akten.find((a) => a.name === name)?.jahre.find((j) => j.jahr === jahr);
  const punkt = (name: string, schluessel: string) => imJahr(name)?.punkte.find((p) => p.schluessel === schluessel);
  const gezahlt = zahlungenIn(sammlung, jahr);
  const ich = new Set([person.name, ...angaben.betriebe.map((b) => b.akte)]);
  const gesellschaft = (name: string): boolean => akten.some((a) => a.name === name && a.art === "gesellschaft");
  for (const a of akten) {
    if (!eingeordnet.has(a.name)) melde(a.name, `Diese Akte steht nicht im Gesamtbild von ${person.name}. Die Fristen stehen unten, aber ohne Skill und ohne Hinweise.${a.art === "person" ? "" : ` Gehört sie dazu, trag sie unter „${a.art === "betrieb" ? "betriebe" : "firmen"}“ ein.`}`);
    // Bis zum laufenden Jahr meldet das schon die Übersicht.
    if (jahr > jahrVon(uebersicht.heute) && !a.jahre.some((j) => j.jahr === jahr)) melde(a.name, `Für ${jahr} steht nichts unter „jahre“. Alle Pflichten für dieses Jahr fehlen hier.`);
    const andere = uebersicht.fristen.filter((f: Uebersichtsfrist) => {
      const j = steuerjahr(f.kennung);
      return f.akte === a.name && j !== null && j !== jahr && (f.stand === "ueberfaellig" || (f.stand === "offen" && j < jahr && !f.freiwillig));
    });
    if (andere.length > 0) melde(a.name, `Aus anderen Jahren ${andere.length === 1 ? "ist noch 1 Frist" : `sind noch ${andere.length} Fristen`} offen oder überfällig${andere.length === 1 ? "" : ", zuerst"}: ${andere[0]!.titel}, bis ${tagAlsText(andere[0]!.faellig)}. Alle zeigt „pnpm steuern uebersicht“.`);
    const angestellt = gezahlt.find((z) => z.von === a.name && z.art === "gehalt" && !(ich.has(z.von) && ich.has(z.an)))?.an;
    if (angestellt !== undefined && imJahr(a.name)?.meldungen?.lohnsteuer === "keine") melde(a.name, gesellschaft(a.name)
      ? `${jahr} floss Gehalt, unter „meldungen“ steht aber keine Lohnsteuer. Wer Lohn zahlt, meldet sie in der Regel an (§ 41a EStG). Trag bei „lohnsteuer“ ein, ob jeden Monat, jedes Quartal oder einmal im Jahr. Der Skill „lohn“ hilft.`
      : `${jahr} floss Gehalt an ${angestellt}, unter „meldungen“ steht aber keine Lohnsteuer. Ist das eine Anstellung? Der Skill „lohn“ hilft.`);
  }
  // Inhaber und Einzelbetrieb sind dieselbe Person. Mit sich selbst schließt niemand einen Vertrag.
  const selbst = new Map(gezahlt.flatMap((z) => ich.has(z.von) && ich.has(z.an) && (z.art in ANLAGE || z.art === "darlehen") ? [[`${z.art} ${z.von} ${z.an}`, z] as const] : []));
  for (const { von, an, art } of selbst.values()) {
    const ist = von === person.name ? "Einlage" : "Entnahme";
    melde(von, `${jahr} floss Geld an ${an}, eingetragen als „${art}“. Du und deine Betriebe seid dieselbe Person. Steuerlich ist das eine ${ist} (§ 4 Abs. 1 EStG)${art === "darlehen" ? " und kein Darlehen" : `: ${art === "gehalt" ? "keine Lohnsteuer, " : ""}keine ${ANLAGE[art as keyof typeof ANLAGE]}, keine Betriebsausgabe`}. Trag in beiden Akten „${ist.toLowerCase()}“ ein.`);
  }
  // Was die Person von einer Firma bekommt, gehört in ihre Steuererklärung, auch wenn es nur in der Akte der Firma steht.
  const fehlend = ([["gehalt", "lohn"], ["zinsen", "kapital"], ["miete", "vermietung"]] as const).filter(([, e]) => !bild.einkuenfte.includes(e)).flatMap(([art, einkunft]) => {
    const geliehen = art === "zinsen" ? bild.darlehen.filter((d) => d.von === person.name && d.zinsen).map((d) => d.an) : [];
    if (geliehen.length > 0) melde(person.name, `Du bekommst Zinsen für ein Darlehen an ${geliehen.join(" und ")}, unter „einkuenfte“ fehlt „kapital“. Die Zinsen gehören in die Anlage KAP, sie fehlt hier sonst (§ 32d Abs. 2 Nr. 1 Buchst. b und Abs. 3 EStG).`);
    else if (gezahlt.some((z) => z.art === art && z.an === person.name && !ich.has(z.von))) melde(person.name, `${jahr} kam ${ZAHLUNGSARTEN[art]} aus einer anderen Akte, unter „einkuenfte“ fehlt „${einkunft}“. Die ${ANLAGE[art]} fehlt hier sonst.`);
    else return [];
    return [einkunft];
  });
  for (const f of bild.firmen.filter((x) => !bild.beteiligungen.some((b) => b.an === x.akte))) melde(f.akte, "Wem gehört diese Firma? Unter „beteiligungen“ steht niemand. Hinweise zu Geschäften mit ihr können fehlen.");
  const neben = [...(bild.betriebe.length > 0 ? ["Gewinn aus einem Betrieb"] : []), ...[...bild.einkuenfte, ...fehlend].filter((e) => e !== "lohn").map((e) => EINKUNFTSARTEN[e]), ...bild.anderes];
  const erklaerung = punkt(person.name, "einkommensteuer")?.stand;
  if (neben.length > 0 && imJahr(person.name)?.einkommensteuerPflicht === false && erklaerung !== "abgegeben" && erklaerung !== "bescheid-da") melde(person.name, `In der Akte steht, dass die Einkommensteuererklärung ${jahr} keine Pflicht ist. Du hast aber auch: ${neben.join("; ")}. Neben Lohn ist sie Pflicht, wenn solche Einkünfte ohne Steuerabzug zusammen über ${alsText(w.wert("pflichtNebenLohnUeber"))} liegen, ohne Lohn in der Regel über dem Grundfreibetrag (§ 46 Abs. 2 Nr. 1 EStG, § 56 EStDV). Bitte prüfen, die Frist wäre dann viel früher.`);
  for (const b of bild.betriebe.filter((x) => x.taetigkeit === "gewerbe")) {
    const p = punkt(b.akte, "gewerbesteuer");
    if (p?.stand === "nicht-noetig" && /freiberuf|freier beruf/i.test(p.grund ?? "")) melde(b.akte, `Im Gesamtbild steht „gewerbe“, in der Akte ist die Gewerbesteuer aber nicht nötig mit dem Grund „${p.grund}“. Eines davon ist falsch.`);
  }
  // Bei mehreren Betrieben verweist jeder auf die Umsatzsteuer eines anderen. Sonst fehlt sie still.
  const ohne = bild.betriebe.map((b) => punkt(b.akte, "umsatzsteuer"));
  if (ohne.length > 1 && ohne.every((p) => p?.stand === "nicht-noetig") && !ohne.every((p) => /kleinunternehm|steuerfrei/i.test(p?.grund ?? ""))) melde(person.name, `Bei allen Betrieben steht ${jahr} „umsatzsteuer“ auf „nicht-noetig“. Dann gibt es gar keine. Stimmt das nur für einige, trag sie beim ältesten Betrieb ein. Bist du mit allen zusammen Kleinunternehmer, schreib das überall als Grund.`);
  // Der Grund nennt einen Betrieb, den es in diesem Jahr noch nicht gab.
  for (const b of bild.betriebe) {
    const p = punkt(b.akte, "umsatzsteuer");
    const spaeter = angaben.betriebe.find((x) => !bild.betriebe.includes(x) && p?.stand === "nicht-noetig" && p.grund?.includes(x.akte))?.akte;
    if (spaeter !== undefined) melde(b.akte, `Die Umsatzsteuer ${jahr} soll bei „${spaeter}“ stehen, der Betrieb begann aber erst danach. Für ${jahr} fehlt sie damit. Trag sie beim ältesten Betrieb ein.`);
  }
  for (const a of akten) for (const z of a.zahlungen) {
    if (z.art !== "darlehen" || z.richtung !== "an" || (ich.has(a.name) && ich.has(z.partner)) || angaben.darlehen.some((d) => d.von === a.name && d.an === z.partner)) continue;
    melde(a.name, `Am ${tagAlsText(z.am)} floss ein Darlehen an ${z.partner}. Im Gesamtbild fehlt es unter „darlehen“.`);
  }
  for (const a of uebersicht.zahlungen.abweichungen) if ([a.gezahlt, a.bekommen].some((s) => s !== null && jahrVon(s.am) === jahr)) melde(null, abweichungText(a));
  return texte;
}

/** Offene Fragen zu den Pflichten, die nur das Gesamtbild kennt: Haken ohne Pflicht und der Tag einer Ausschüttung */
function fragenZuPflichten(akten: readonly Akte[], pflichten: readonly Pflicht[], jahr: number): Uebersicht["klaeren"] {
  const erledigt = (akte: string, kennung: string): boolean => pflichten.some((p) => p.akte === akte && p.lage === "erledigt" && p.kennungen.includes(kennung));
  return [
    ...akten.flatMap((a) => a.erledigt.flatMap(({ frist }) => {
      const m = GESAMTBILD_KENNUNG.exec(frist);
      return m === null || Number(m[1] ?? m[2]) !== jahr || erledigt(a.name, frist) ? [] : [{ akte: a.name, text: `Der Haken bei „${frist}“ zählt nicht. Es gibt dazu keine Pflicht in dieser Akte, oder der Tag liegt vor dem Ende des Jahres.` }];
    })),
    ...pflichten.filter((p) => p.lage === "unbekannt" && p.kennungen.some((k) => k.startsWith("kapitalertragsteuer-"))).map((p) => ({
      akte: p.akte, text: `Nennt der Beschluss zur Ausschüttung den ${p.bis ? tagAlsText(p.bis) : "Zahltag"} als Tag der Auszahlung? Nennt er keinen Tag, war die Kapitalertragsteuer in der Regel schon am Tag nach dem Beschluss fällig (§ 44 Abs. 2 EStG).`,
    })),
  ];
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

  const plan: Lageplan = { sammlung, jahr, bild: bildImJahr(bild, akten, jahr), person, tauschImJahr: anteilstausche(sammlung).filter(({ e }) => jahrVon(e.uebergang) === jahr).map(({ e }) => e.holding) };
  const betriebe = bild.betriebe.flatMap((b) => akten.find((a) => a.name === b.akte) ?? []);
  const gruppe = (kopf: Akte, teile: readonly { akte: Akte; rolle: Rolle }[]): Steuerpflichtiger => ({
    name: kopf.name, art: kopf.art, akten: teile.map((t) => t.akte.name), steuernummer: nummer(kopf.art, teile.length - 1, kopf === person && plan.bild.betriebe.some((b) => !b.gleichesFinanzamt)),
    hinweise: teile.flatMap(({ akte }) => [
      ...(akte.seit !== null && jahrVon(akte.seit) > jahr ? [`${akte.name} begann erst am ${tagAlsText(akte.seit)}. Für ${jahr} gibt es nichts zu tun.`] : []),
      ...(akte.jahre.some((j) => j.jahr === jahr && j.steuerberatung) ? [`${akte.name}: Laut Akte macht eine Steuerberatung die Erklärungen.`] : []),
    ]),
    pflichten: pflichtenVon(plan, teile),
  });
  const firmen = bild.firmen.flatMap((f) => { const akte = akten.find((a) => a.name === f.akte); return akte ? [gruppe(akte, [{ akte, rolle: f.art }])] : []; });
  const eingeordnet = new Set<Akte>([person, ...betriebe, ...akten.filter((a) => bild.firmen.some((f) => f.akte === a.name))]);
  const quellen = new Map([...Object.values(wissen.datei.quellen), ...uebersicht.quellen].map((q) => [q.url, q]));
  const steuerpflichtige = [
    gruppe(person, [{ akte: person, rolle: "person" }, ...betriebe.map((akte) => ({ akte, rolle: "betrieb" as const }))]),
    ...firmen,
    ...akten.filter((a) => !eingeordnet.has(a)).map((akte) => gruppe(akte, [{ akte, rolle: null }])),
  ];
  return {
    art: "gesamtbild", heute, jahr, person: person.name,
    klaeren: [...uebersicht.klaeren, ...luecken(plan, bild, wissen), ...fragenZuPflichten(akten, steuerpflichtige.flatMap((s) => s.pflichten), jahr)],
    schaetzungen: uebersicht.schaetzungen,
    steuerpflichtige, ungeprueft: ungeprueft(plan),
    beteiligungen: plan.bild.beteiligungen, darlehen: plan.bild.darlehen, beruehrungen: beruehrungen(plan, wissen),
    geldfluesse: geldfluesse(plan), steuern: berechneSteuersumme(plan),
    quellen: [...quellen.values()], nichtUnterstuetzt: GESAMTBILD_NICHT_UNTERSTUETZT,
  };
}
