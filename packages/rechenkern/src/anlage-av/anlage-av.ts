import { berechneZulage } from "../altersvorsorgedepot/altersvorsorgedepot.ts";
import { vollendetZuBeginn } from "../altersvorsorgedepot/lesen.ts";
import type { EstEintragung } from "../einkommensteuer/eintragungen.ts";
import { ab, auf } from "../einkommensteuer/runden.ts";
import { tarifjahr, tariflicheEinkommensteuer, weitergeltenderTarif } from "../einkommensteuer/tarif.ts";
import { type Tag, jahrVon, keinWerktag, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, anteil, summe, volleEuro } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { ANLAGE_AV_NICHT_ERKANNT, type AnlageAvAngaben, type AvBerechtigung, type AvPersonenangaben, KEINE_ZULAGE_HIER } from "./format.ts";
import { type AvRecht, rechtVon, unmittelbar } from "./lesen.ts";

export interface AvPerson {
  name: string;
  berechtigung: AvBerechtigung;
  /** null ohne Vertrag */
  recht: AvRecht | null;
  /** Eigene Beiträge zu allen Verträgen */
  beitragCent: Cent;
  /** Davon für die höchstens zwei Verträge mit Zulage */
  beitragMitZulageCent: Cent;
  /** Altes Recht: so viel eigener Beitrag ist für die volle Zulage nötig. Neues Recht: nur der Mindestbeitrag, darunter gibt es keine Zulage. null: mittelbar oder ohne Vertrag */
  mindesteigenbeitragCent: Cent | null;
  /** So viel fehlte dafür */
  fehltCent: Cent;
  grundzulageCent: Cent;
  /** Einmalig, zählt nicht für den Abzug */
  bonusCent: Cent;
  kinderzulagen: { kind: string; betragCent: Cent }[];
  /** Grund- und Kinderzulage, ohne Bonus */
  zulageCent: Cent;
  /** Teil der eigenen Beiträge, der als Sonderausgabe zählt. Danach wird der Steuervorteil zugeordnet. */
  gefoerdertCent: Cent;
}

export interface AvVergleich {
  guenstiger: "abzug" | "zulage";
  steuerOhneAbzugCent: Cent;
  steuerMitAbzugCent: Cent;
  ersparnisCent: Cent;
  /** Ersparnis über die Zulage hinaus, sonst 0 */
  zusaetzlichCent: Cent;
  /** null, wenn die Zuordnung offen ist oder es nichts zuzuordnen gibt */
  aufteilung: { name: string; betragCent: Cent }[] | null;
}

export interface AnlageAv {
  art: "anlage-av";
  jahr: number;
  name: string;
  veranlagung: "einzeln" | "zusammen";
  personen: AvPerson[];
  /** Zulagen aller Personen ohne Bonus */
  zulageCent: Cent;
  bonusCent: Cent;
  /** Sonderausgaben, falls der Abzug besser ist: Beiträge und Zulagen bis zum Höchstbetrag */
  abzugCent: Cent;
  /** null ohne „zuVersteuerndesEinkommen“ */
  vergleich: AvVergleich | null;
  /** Letzter Tag für den Zulageantrag beim Anbieter, nach dem Wortlaut des Gesetzes */
  antragBis: Tag;
  ausfuellhilfe: EstEintragung[];
  rechenweg: string[];
  offen: string[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

/** Ohne Zuordnung auf die Personen: So rechnet auch die Einkommensteuer. */
type Zulagen = Pick<AvPerson, "grundzulageCent" | "bonusCent" | "kinderzulagen" | "mindesteigenbeitragCent">;

const beitraege = (p: AvPersonenangaben): Cent => summe(p.vertraege.map((v) => v.beitrag));
/** Ohne Wahl der Verträge zählen die mit den höchsten Beiträgen (§ 89 Abs. 1 Satz 3 EStG). */
const mitZulage = (p: AvPersonenangaben, w: Wissen): Cent => summe(p.vertraege.map((v) => v.beitrag).sort((x, y) => y - x).slice(0, w.wert("vertraegeMitZulage")));
const kinderVon = (a: AnlageAvAngaben, p: AvPersonenangaben) => a.kinder.filter((k) => k.zulage === p.name);
const bonusOffen = (a: AnlageAvAngaben, p: AvPersonenangaben, w: Wissen): boolean => unmittelbar(p) && !p.bonusSchonErhalten && vollendetZuBeginn(p.geburtstag, a.jahr) < w.wert("bonusAltersgrenze");

/** Beamte rechnet die Einkommensteuer nicht. Dann hilft nur „zuVersteuerndesEinkommen“. */
export const mitBesoldung = (a: { personen: readonly { berechtigung: AvBerechtigung }[] }): boolean => a.personen.some((p) => p.berechtigung === "besoldung");

/** Altes Recht: feste Zulagen, gekürzt im Verhältnis des eigenen Beitrags zum Mindesteigenbeitrag (§§ 84 bis 86 EStG bis 2026) */
function zulagenAlt(a: AnlageAvAngaben, p: AvPersonenangaben, mittelbarer: AvPersonenangaben | null, w: Wissen): { eigene: Zulagen; partner: Zulagen | null; weg: string[] } {
  const voll = (x: AvPersonenangaben): Zulagen => ({
    grundzulageCent: w.wert("grundzulage"), bonusCent: bonusOffen(a, x, w) ? w.wert("bonusUnter25") : 0, mindesteigenbeitragCent: null,
    kinderzulagen: kinderVon(a, x).map((k) => ({ kind: k.name, betragCent: w.wert(jahrVon(k.geboren) >= w.wert("kinderzulageHochAb") ? "kinderzulageAb2008" : "kinderzulageBis2007") })),
  });
  const gesamt = (z: Zulagen): Cent => z.grundzulageCent + z.bonusCent + summe(z.kinderzulagen.map((k) => k.betragCent));
  const [eigene, partner] = [voll(p), mittelbarer && voll(mittelbarer)];
  const e = p.einnahmenVorjahr ?? { rentenversicherung: 0, besoldung: 0 };
  // Volle Euro je Einnahme und noch einmal nach dem Prozentsatz (BMF-Schreiben Rn. 62 bis 69)
  const einnahmen = volleEuro(e.rentenversicherung) + volleEuro(e.besoldung);
  const vierProzent = volleEuro(anteil(einnahmen, w.wert("mindesteigenbeitragSatz"), 100));
  const abzuglich = gesamt(eigene) + (partner ? gesamt(partner) : 0);
  const mindest = Math.max(Math.min(vierProzent, w.wert("hoechstbetrag")) - abzuglich, w.wert("sockelbetrag"));
  const gezahlt = mitZulage(p, w);
  const weg = [`${p.name}: Nötiger eigener Beitrag: ${w.wert("mindesteigenbeitragSatz")} % der Einnahmen ${a.jahr - 1} von ${alsText(einnahmen)}, das sind ${alsText(vierProzent)}, höchstens ${alsText(w.wert("hoechstbetrag"))}, minus Zulagen ${alsText(abzuglich)}, mindestens ${alsText(w.wert("sockelbetrag"))}: ${alsText(mindest)} (§ 86 Abs. 1 EStG).`];
  if (gezahlt >= mindest) return { eigene: { ...eigene, mindesteigenbeitragCent: mindest }, partner, weg };
  const genau = 10 ** w.wert("kuerzungStellen");
  const faktor = anteil(gezahlt, genau, mindest);
  const gekuerzt = (z: Zulagen): Zulagen => ({
    ...z, grundzulageCent: anteil(z.grundzulageCent, faktor, genau), bonusCent: anteil(z.bonusCent, faktor, genau),
    kinderzulagen: z.kinderzulagen.map((k) => ({ ...k, betragCent: anteil(k.betragCent, faktor, genau) })),
  });
  const prozent = `${Math.trunc(faktor / (genau / 100))},${String(faktor % (genau / 100)).padStart(w.wert("kuerzungStellen") - 2, "0")}`;
  weg.push(`${p.name}: Gezahlt sind ${alsText(gezahlt)}. Jede Zulage wird deshalb auf ${prozent} % gekürzt${mittelbarer ? `, auch die von ${mittelbarer.name}` : ""} (§ 86 EStG, BMF-Schreiben Rn. 89).`);
  return { eigene: { ...gekuerzt(eigene), mindesteigenbeitragCent: mindest }, partner: partner && gekuerzt(partner), weg };
}

/** Neues Recht: Zulagen nach der Höhe des Beitrags (§§ 84 bis 86 EStG ab 2027). Die Stufen rechnet das Altersvorsorgedepot. */
function zulagenNeu(a: AnlageAvAngaben, p: AvPersonenangaben, mittelbarer: AvPersonenangaben | null, w: Wissen): { eigene: Zulagen; partner: Zulagen | null; weg: string[]; bruchteil: boolean } {
  const depot = ladeWissen("altersvorsorgedepot", a.jahr);
  const gezahlt = beitraege(p);
  const mitKind = a.kinder.some((k) => !KEINE_ZULAGE_HIER.includes(k.zulage));
  const jeKind = berechneZulage(gezahlt, 1, false, depot).kinderzulageCent;
  const z = berechneZulage(gezahlt, 0, bonusOffen(a, p, w), depot);
  const kinder = (x: AvPersonenangaben) => kinderVon(a, x).map((k) => ({ kind: k.name, betragCent: jeKind }));
  const erste = Math.min(gezahlt, depot.wert("ersteStufeBis"));
  const zweite = Math.min(gezahlt, depot.wert("foerderhoechstbetrag")) - erste;
  return {
    eigene: { grundzulageCent: z.grundzulageCent, bonusCent: z.bonusCent, kinderzulagen: kinder(p), mindesteigenbeitragCent: depot.wert("mindesteigenbeitrag") },
    partner: mittelbarer && { grundzulageCent: Math.min(z.grundzulageCent, w.wert("grundzulageMittelbarNeu")), bonusCent: 0, kinderzulagen: kinder(mittelbarer), mindesteigenbeitragCent: null },
    weg: [z.grundzulageCent === 0
      ? `${p.name}: Gezahlt sind ${alsText(gezahlt)}. Unter ${alsText(depot.wert("mindesteigenbeitrag"))} gibt es keine Zulage (§ 86 EStG).`
      : `${p.name}: Grundzulage ${depot.wert("ersteStufeSatz")} % von ${alsText(erste)} und ${depot.wert("zweiteStufeSatz")} % von ${alsText(zweite)}: ${alsText(z.grundzulageCent)} (§ 84 EStG).`,
      `${p.name}: Die volle Grundzulage gibt es ab ${alsText(depot.wert("foerderhoechstbetrag"))} eigenem Beitrag im Jahr${mitKind ? `, die volle Kinderzulage ab ${alsText(depot.wert("kinderzulageHoechstens"))}` : ""} (${mitKind ? "§§ 84 und 85" : "§ 84"} EStG).`,
      ...(mittelbarer ? [`${mittelbarer.name}: Die Zulagen richten sich nach den Beiträgen von ${p.name}, die Grundzulage ist höchstens ${alsText(w.wert("grundzulageMittelbarNeu"))} (§ 84 Satz 3 und 4, § 85 Abs. 1 Satz 2 EStG).`] : [])],
    bruchteil: erste * depot.wert("ersteStufeSatz") % 100 !== 0 || zweite * depot.wert("zweiteStufeSatz") % 100 !== 0,
  };
}

const summeZulagen = (z: Zulagen): Cent => z.grundzulageCent + summe(z.kinderzulagen.map((k) => k.betragCent));
const zwischen = (x: Cent, hoechstens: Cent): Cent => Math.max(0, Math.min(x, hoechstens));

/** Den Vorteil über die Zulage hinaus nach den geförderten Beiträgen zuordnen (§ 10a Abs. 4 EStG, BMF-Schreiben Rn. 118 bis 120) */
export function teileVorteilAuf(zusaetzlich: Cent, personen: readonly Pick<AvPerson, "name" | "gefoerdertCent">[]): { name: string; betragCent: Cent }[] | null {
  const dabei = personen.filter((p) => p.gefoerdertCent > 0);
  const [a, b] = dabei;
  if (zusaetzlich <= 0 || !a) return null;
  if (!b) return [{ name: a.name, betragCent: zusaetzlich }];
  const hundertstel = anteil(a.gefoerdertCent, 10_000, a.gefoerdertCent + b.gefoerdertCent);
  const erster = anteil(zusaetzlich, hundertstel, 10_000);
  return [{ name: a.name, betragCent: erster }, { name: b.name, betragCent: zusaetzlich - erster }];
}

function ausfuellhilfe(a: AnlageAvAngaben, w: Wissen): EstEintragung[] {
  const ergebnis: EstEintragung[] = [];
  const zusammen = a.personen.length > 1;
  const eintrag = (schluessel: string, formular: string, text: string, eingabe: string): void => {
    const z = w.datei.zeilen[schluessel];
    const belegt = z?.status === "belegt" ? z : null;
    ergebnis.push({ formular, text, eingabe, zeile: belegt?.zeile ?? null, kennzahl: belegt?.kennzahl ?? null });
  };
  a.personen.forEach((p, i) => {
    if (p.vertraege.length === 0) return;
    const [b, wer] = [i === 1 ? "B" : "", zusammen ? `${p.name}: ` : ""];
    if (p.berechtigung === "mittelbar") return eintrag(`mittelbar${b}`, "Anlage AV", `${wer}Mittelbar begünstigt: 2 = Ja`, "2");
    eintrag(`unmittelbar${b}`, "Anlage AV", `${wer}Unmittelbar begünstigt: 1 = Ja`, "1");
    const e = p.einnahmenVorjahr;
    if (e && ab(e.rentenversicherung) > 0) eintrag(`rentenversicherung${b}`, "Anlage AV", `${wer}Beitragspflichtige Einnahmen in der Rentenversicherung ${a.jahr - 1}`, String(ab(e.rentenversicherung) / 100));
    if (e && ab(e.besoldung) > 0) eintrag(`besoldung${b}`, "Anlage AV", `${wer}Besoldung und Amtsbezüge ${a.jahr - 1}`, String(ab(e.besoldung) / 100));
  });
  for (const k of a.kinder) {
    const stelle = a.personen.findIndex((p) => p.name === k.zulage);
    eintrag("kinderzulage", `Anlage Kind: ${k.name}`, "Anspruch auf Kinderzulage: 1 = Person A, 2 = Person B, 3 = andere Person, 4 = niemand", String(stelle >= 0 ? stelle + 1 : k.zulage === "andere" ? 3 : 4));
  }
  return ergebnis;
}

/** Zulagen und abziehbare Sonderausgaben. Ob der Abzug besser ist, hängt von der Steuer ab: hier nur mit „zuVersteuerndesEinkommen“, sonst in „est“. */
export function berechneAnlageAv(a: AnlageAvAngaben): AnlageAv {
  const { jahr } = a;
  const w = ladeWissen("anlage-av", jahr);
  const rechenweg: string[] = [];
  const offen: string[] = [];
  const hinweise: string[] = [];
  const mittelbarer = a.personen.find((p) => p.berechtigung === "mittelbar") ?? null;
  const personen = new Map<string, AvPerson>();
  let abzugCent = 0;
  let zuordnungOffen = false;

  for (const p of a.personen) {
    if (personen.has(p.name) || p.berechtigung === "mittelbar") continue;
    const beitragCent = beitraege(p);
    if (!unmittelbar(p) || p.vertraege.length === 0) {
      personen.set(p.name, { name: p.name, berechtigung: p.berechtigung, recht: null, beitragCent, beitragMitZulageCent: 0, mindesteigenbeitragCent: null, fehltCent: 0, grundzulageCent: 0, bonusCent: 0, kinderzulagen: [], zulageCent: 0, gefoerdertCent: 0 });
      continue;
    }
    const recht = rechtVon(p, a.personen, w);
    const neu = recht === "neu";
    const { eigene, partner, weg, bruchteil } = neu ? zulagenNeu(a, p, mittelbarer, w) : { ...zulagenAlt(a, p, mittelbarer, w), bruchteil: false };
    rechenweg.push(...weg);
    if (bruchteil) hinweise.push(`${p.name}: Die Grundzulage ergibt Bruchteile eines Cents. Wie sie zu runden sind, ist nicht geregelt. Das Programm rundet kaufmännisch.`);
    const [eigeneZulage, zulagePartner] = [summeZulagen(eigene), partner ? summeZulagen(partner) : 0];
    const zulage = eigeneZulage + zulagePartner;
    // Altes Recht: Die Zulage steckt im Höchstbetrag. Neues Recht: Sie kommt dazu (§ 10a Abs. 1 Satz 1 EStG).
    const grenze = neu ? ladeWissen("altersvorsorgedepot", jahr).wert("foerderhoechstbetrag") : w.wert("hoechstbetrag");
    const mehr = mittelbarer ? w.wert(neu ? "hoechstbetragMittelbarNeu" : "hoechstbetragMittelbar") : 0;
    const fuerBeitraege = Math.max(0, neu ? grenze : grenze - zulage);
    const gefoerdert = zwischen(beitragCent, fuerBeitraege);
    const beitragPartner = mittelbarer ? beitraege(mittelbarer) : 0;
    const gefoerdertPartner = zwischen(beitragPartner, fuerBeitraege - gefoerdert + mehr);
    const abzug = neu ? gefoerdert + gefoerdertPartner + zulage : Math.min(beitragCent + beitragPartner + zulage, grenze + mehr);
    if (!neu && zulage > grenze) zuordnungOffen = true;
    abzugCent += abzug;
    rechenweg.push(`${p.name}: Sonderausgaben, falls der Abzug besser ist: Beiträge ${alsText(beitragCent + beitragPartner)} und Zulagen ohne Bonus ${alsText(zulage)}, höchstens ${neu ? `${alsText(grenze + mehr)} Beiträge zuzüglich der Zulagen` : alsText(grenze + mehr)}: ${alsText(abzug)} (§ 10a EStG${mittelbarer ? ", mit den Beiträgen beider" : ""}).`);

    const person = (x: AvPersonenangaben, z: Zulagen, gefoerdertCent: Cent): AvPerson => {
      const beitragMitZulageCent = neu ? beitraege(x) : mitZulage(x, w);
      return {
        name: x.name, berechtigung: x.berechtigung, recht, beitragCent: beitraege(x), beitragMitZulageCent, mindesteigenbeitragCent: z.mindesteigenbeitragCent,
        fehltCent: Math.max(0, (z.mindesteigenbeitragCent ?? 0) - beitragMitZulageCent), grundzulageCent: z.grundzulageCent, bonusCent: z.bonusCent, kinderzulagen: z.kinderzulagen, zulageCent: summeZulagen(z), gefoerdertCent,
      };
    };
    personen.set(p.name, person(p, eigene, gefoerdert));
    if (mittelbarer && partner) personen.set(mittelbarer.name, person(mittelbarer, partner, gefoerdertPartner));
    if (!neu && p.vertraege.filter((v) => v.beitrag > 0).length > w.wert("vertraegeMitZulage")) hinweise.push(`${p.name}: Zulage gibt es nur für zwei Verträge. Gerechnet ist mit den beiden mit den höchsten Beiträgen. Abziehbar sind die Beiträge zu allen (BMF-Schreiben Rn. 122 und 126).`);
    if (neu && p.vertraege.some((v) => jahrVon(v.abgeschlossen) < w.wert("neuesRechtAb"))) {
      hinweise.push(`${p.name}: Auch für die alten Verträge gilt jetzt neues Recht. Ein Weg zurück ist nicht vorgesehen (§ 52 Abs. 50a EStG).`);
      if (!p.erklaerungNeuesRecht && p.vertraege.some((v) => jahrVon(v.abgeschlossen) === jahr)) offen.push(`${p.name}: Der neue Vertrag kam erst ${jahr} zu einem alten dazu. Ob das neue Recht dann für das ganze Jahr gilt oder erst ab dem Abschluss, ist nicht eindeutig geregelt. Gerechnet ist mit neuem Recht für das ganze Jahr. Frag vor der Abgabe beim Anbieter oder bei der Zulagenstelle nach.`);
    }
  }

  const liste = a.personen.flatMap((p) => personen.get(p.name) ?? []);
  const zulageCent = summe(liste.map((p) => p.zulageCent));
  const bonusCent = summe(liste.map((p) => p.bonusCent));
  let vergleich: AvVergleich | null = null;
  if (a.zuVersteuerndesEinkommen !== null) {
    const splitting = a.veranlagung === "zusammen";
    const steuer = (zvE: Cent): Cent => tariflicheEinkommensteuer(Math.max(zvE, 0), tarifjahr(jahr), splitting);
    const [ohne, mit] = [steuer(a.zuVersteuerndesEinkommen), steuer(a.zuVersteuerndesEinkommen - auf(abzugCent))];
    const ersparnisCent = ohne - mit;
    const zusaetzlichCent = Math.max(0, ersparnisCent - zulageCent);
    vergleich = { guenstiger: ersparnisCent > zulageCent ? "abzug" : "zulage", steuerOhneAbzugCent: ohne, steuerMitAbzugCent: mit, ersparnisCent, zusaetzlichCent, aufteilung: zuordnungOffen ? null : teileVorteilAuf(zusaetzlichCent, liste) };
    rechenweg.push(`Vergleich: Steuer ohne Abzug ${alsText(ohne)}, mit Abzug ${alsText(mit)}. Der Abzug spart ${alsText(ersparnisCent)}, die Zulage ohne Bonus beträgt ${alsText(zulageCent)} (§ 10a Abs. 2 EStG).`);
    hinweise.push("Der Vergleich nimmt nur den Tarif auf dein zu versteuerndes Einkommen, ohne Soli, Kirchensteuer, Lohnersatz, Ermäßigungen und Kinderfreibeträge. "
      + (mitBesoldung(a) ? "Genauer geht es hier nicht, der Befehl „est“ rechnet nicht für Beamte." : "Genau rechnet der Befehl „est“ für 2025 und 2026."), ...weitergeltenderTarif(jahr).hinweise);
  }

  const antragBis = `${jahr + w.wert("antragJahre")}-12-31` as Tag;
  const frei = keinWerktag(antragBis);
  hinweise.push(
    `Die Zulage kommt nicht von selbst. Der Antrag für ${jahr} muss bis ${tagAlsText(antragBis)} beim Anbieter sein (§ 89 Abs. 1 EStG)${frei ? `. Das ist ein ${frei}: Gib ihn vorher ab und verlass dich nicht auf eine längere Frist` : ""}. Hast du dem Anbieter eine Dauervollmacht gegeben, stellt er den Antrag jedes Jahr selbst.`,
    "Auch wenn der Abzug besser ist, brauchst du den Antrag. Das Finanzamt rechnet die Zulage so an, als hättest du sie bekommen (BMF-Schreiben vom 05.10.2023, Rn. 103 und 106).",
    "Die Beiträge meldet der Anbieter. Vergleich sie mit seiner Bescheinigung. Es zählen nur eigene Beiträge ohne Zulagen, bei Wohn-Riester nur die Tilgung.",
  );
  if (a.kinder.length > 0 && a.personen.length > 1) hinweise.push("Kinderzulage bei Mutter und Vater, die zusammenleben: Sie gehört der Mutter, außer beide beantragen sie für den Vater. Bei zwei Müttern oder zwei Vätern gehört sie dem, der das Kindergeld bekommt, oder auf gemeinsamen Antrag dem anderen (§ 85 Abs. 2 EStG). Der Antrag beim Anbieter und die Anlage Kind müssen gleich sein.");
  if (a.kinder.some((k) => !KEINE_ZULAGE_HIER.includes(k.zulage))) hinweise.push("Kinderzulage gibt es nur, wenn für das Kind in mindestens einem Monat des Jahres Kindergeld festgesetzt und gezahlt wurde.");
  if (bonusCent > 0) hinweise.push(`Der Bonus von ${alsText(w.wert("bonusUnter25"))} für junge Sparer kommt nur einmal im Leben und zählt beim Steuervergleich nicht mit (§ 84 Satz 2, § 10a Abs. 1 EStG).`);
  if (liste.some((p) => p.recht === "alt" && p.fehltCent > 0)) hinweise.push("Für ein abgelaufenes Jahr lässt sich ein fehlender Beitrag in der Regel nicht mehr nachholen. Es zählt, was im Jahr gezahlt wurde.");
  if (a.personen.some((p) => p.vertraege.length > 0 && p.einnahmenVorjahr !== null && ab(p.einnahmenVorjahr.rentenversicherung) + ab(p.einnahmenVorjahr.besoldung) === 0)) hinweise.push(`Ohne Einnahmen im Vorjahr: Ob im Vordruck eine 0 einzutragen ist, haben wir amtlich nicht belegt. Die Ausfüllhilfe lässt das Feld weg.`);
  if (zuordnungOffen) hinweise.push("Die Zulagen sind höher als der Höchstbetrag für den Abzug. Wie der Steuervorteil dann auf die Personen verteilt wird, ist offen.");
  const mitVordruck = jahr <= 2026;
  if (!mitVordruck) offen.push(`Den Vordruck Anlage AV für ${jahr} gibt es noch nicht. Was dort einzutragen ist, steht deshalb nicht da.`);

  return {
    art: "anlage-av", jahr, name: a.personen.map((p) => p.name).join(" und "), veranlagung: a.veranlagung, personen: liste, zulageCent, bonusCent, abzugCent, vergleich, antragBis,
    ausfuellhilfe: mitVordruck ? ausfuellhilfe(a, w) : [], rechenweg, offen, hinweise, nichtUnterstuetzt: ANLAGE_AV_NICHT_ERKANNT,
  };
}
