/** Alle Fristen aus allen Akten eines Ordners, mit dem Stand je Jahr. */
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Quelle, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { istGruender } from "../umsatzsteuer/meldeangaben.ts";
import { type Dateischaetzung, type Ordnerdatei, ausBeilage, beilagenart, bescheideOhneDatei, ohneSchaetzungen } from "./beilagen.ts";
import { MIT_ZAHLUNG, schlageZahlungenVor, trageAbgabenEin } from "./abgaben.ts";
import { AKTE_FORMAT, AKTE_NICHT_UNTERSTUETZT, type Akte, type Akteart, GESAMTBILD_KENNUNG, PUNKTE, PUNKT_STAENDE, type Punktstand, type Uebersichtsfrist } from "./format.ts";
import { fristenAusAkte } from "./fristen.ts";
import { leseAkte } from "./lesen.ts";
import { type Zahlungsabgleich, gleicheZahlungenAb } from "./zahlungen.ts";

export interface Jahresstand {
  akte: string;
  jahr: number;
  punkte: {
    schluessel: string;
    bezeichnung: string;
    stand: Punktstand;
    text: string;
    am: Tag | null;
    /** null bei „nicht-noetig“ */
    faellig: Tag | null;
    zuSpaet: boolean;
    grund: string | null;
  }[];
}

export interface Uebersicht {
  art: "uebersicht";
  heute: Tag;
  akten: { name: string; art: Akteart; datei: string }[];
  /** Widersprüche und Lücken. Solange hier etwas steht, kann eine Frist fehlen oder falsch sein. */
  klaeren: { akte: string | null; text: string }[];
  /** Geschätzte Angaben aus den gelesenen Dateien */
  schaetzungen: Dateischaetzung[];
  /** Gebuchte Zahlungen, die zu einer offenen Meldung passen. Eingetragen ist davon nichts. */
  vorschlaege: { akte: string; text: string }[];
  /** Überfälliges zuerst, dann nach Tag. Erledigtes und Verstrichenes am Ende. */
  fristen: Uebersichtsfrist[];
  staende: Jahresstand[];
  zahlungen: Zahlungsabgleich;
  hinweise: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

/** Die Übersicht und was für sie gelesen wurde. `gesamtbild` baut darauf auf. */
export interface Sammlung {
  uebersicht: Uebersicht;
  akten: Akte[];
  /** Alle Dateien mit Format und der nächsten Akte auf dem Weg nach oben */
  dateien: (Ordnerdatei & { format: string; akte: Akte | null })[];
}

const ordnerVon = (pfad: string): string => pfad.slice(0, pfad.lastIndexOf("/") + 1);

/** null: kein JSON-Objekt mit unserem Format. Kaputte Dateien, in denen es vorkommt, gehen nicht still verloren. */
function formatVon(text: string): string | null {
  try {
    const daten: unknown = JSON.parse(text);
    const format = typeof daten === "object" && daten !== null ? (daten as Record<string, unknown>)["format"] : undefined;
    return typeof format === "string" ? format : null;
  } catch {
    return /"(steuern-(?:akte|anteilstausch|schenkung|bescheid|buchungen|verspaetet|ausschuettung)\/\d+)"/.exec(text)?.[1] ?? null;
  }
}

function leseAkten(dateien: readonly Ordnerdatei[], heute: Tag, geschaetzt: Dateischaetzung[]): Akte[] {
  const fehler: string[] = [];
  const akten = dateien.flatMap((datei) => {
    const { pfad } = datei;
    try {
      return [leseAkte(pfad, ohneSchaetzungen(datei, geschaetzt).text, heute)];
    } catch (f) {
      if (!(f instanceof SteuernFehler)) throw f;
      fehler.push(...f.meldungen.map((m) => `„${pfad}“: ${m}`));
      return [];
    }
  });
  for (const [i, a] of akten.entries()) {
    const davor = akten.slice(0, i);
    const gleich = davor.find((b) => b.name === a.name);
    if (gleich) fehler.push(`„${gleich.pfad}“ und „${a.pfad}“ haben denselben Namen „${a.name}“. Jede Person und Firma braucht genau eine Akte mit eigenem Namen.`);
    const nachbar = davor.find((b) => ordnerVon(b.pfad) === ordnerVon(a.pfad));
    if (nachbar) fehler.push(`„${nachbar.pfad}“ und „${a.pfad}“ liegen im selben Ordner. Jede Person und Firma braucht einen eigenen.`);
  }
  // Fehlt eine Akte nur, weil sie kaputt ist, wäre die Meldung über den Partner irreführend.
  if (fehler.length === 0) {
    for (const a of akten) for (const z of a.zahlungen) if (!akten.some((b) => b.name === z.partner)) fehler.push(`„${a.pfad}“: Für den Partner „${z.partner}“ unter „zahlungen“ gibt es keine Akte. Vorhanden: ${akten.map((b) => b.name).join(", ")}. Hier stehen nur Zahlungen zwischen eigenen Akten.`);
  }
  if (fehler.length > 0) throw new SteuernFehler([...new Set(fehler)]);
  return akten;
}

/** Jahre, die in der Akte stehen müssten, damit die Übersicht bis heute vollständig ist */
function fehlendeJahre(akte: Akte, heute: Tag): string[] {
  const jahre = unterstuetzteJahre("uebersicht");
  const jetzt = jahrVon(heute);
  const ab = akte.seit === null ? Math.min(...jahre) : jahrVon(akte.seit);
  const fehlend = jahre.filter((j) => j >= ab && j <= jetzt && !akte.jahre.some((x) => x.jahr === j));
  return [
    ...fehlend.map((j) => `Für ${j} steht nichts unter „jahre“. Alle Fristen für dieses Jahr fehlen hier.`),
    ...(jetzt > Math.max(...jahre) ? [`Für ${jetzt} kennt dieses Programm noch keine Fristen. Hol dir eine neue Version.`] : []),
  ];
}

function jahresstaende(akte: Akte, fristen: readonly Uebersichtsfrist[]): Jahresstand[] {
  return akte.jahre.map(({ jahr, punkte }) => ({
    akte: akte.name, jahr,
    punkte: punkte.map((p) => {
      const f = fristen.find((x) => x.kennung === `${p.schluessel}-${jahr}`);
      return { schluessel: p.schluessel, bezeichnung: PUNKTE[akte.art][p.schluessel]?.bezeichnung ?? p.schluessel, stand: p.stand, text: p.ergebnis === "abgelehnt" ? "abgelehnt, zählt nicht" : PUNKT_STAENDE[p.stand], am: p.am, faellig: f?.faellig ?? null, zuSpaet: f?.zuSpaet ?? false, grund: p.grund };
    }),
  }));
}

/** „allesErledigtBis“ gilt nur für das, was laufend kommt. Erklärungen, Bescheide, Nachweise und Anzeigen sind dafür zu wichtig. */
function hakeBisDahinAb({ allesErledigtBis: bis }: Akte, fristen: readonly Uebersichtsfrist[]): void {
  if (bis !== null) for (const f of fristen) if (/^(voranmeldung|sondervorauszahlung|zusammenfassende-meldung|lohnsteuer|vorauszahlung)-/.test(f.kennung) && f.faellig <= bis) f.stand = "erledigt";
}

/** Hakt ab, was unter „erledigt“ steht. Was dort nicht hingehört, kommt zurück, damit kein Haken still verloren geht. */
function hakeAb(akte: Akte, fristen: Uebersichtsfrist[], mitGesamtbild: boolean): string[] {
  const eigenerStand = new Set(akte.jahre.flatMap((j) => j.punkte.map((p) => `${p.schluessel}-${j.jahr}`)));
  return akte.erledigt.flatMap(({ frist: kennung, am }) => {
    if (eigenerStand.has(kennung)) return [`„${kennung}“ steht unter „erledigt“. Trag dafür den Stand unter „jahre“ ein.`];
    if (kennung.startsWith("nachweis-")) return [`„${kennung}“ steht unter „erledigt“. Trag den Eingang in die Anteilstauschdatei ein, sie prüft ihn.`];
    if (kennung.startsWith("eigene-")) return [`„${kennung}“ steht unter „erledigt“. Trag dafür „erledigtAm“ unter „weitere“ ein.`];
    if (MIT_ZAHLUNG.test(kennung)) return [`„${kennung}“ steht unter „erledigt“. Trag Abgabe und Zahlung getrennt unter „abgaben“ ein. Der Haken zählt nicht.`];
    // Ob es diese Pflicht gibt, prüft das Gesamtbild.
    if (mitGesamtbild && GESAMTBILD_KENNUNG.test(kennung)) return [];
    const treffer = fristen.filter((f) => f.kennung === kennung);
    const zuFrueh = treffer.find((f) => f.ab !== null && am < f.ab);
    if (zuFrueh?.ab) return [`„${kennung}“ ist am ${tagAlsText(am)} abgehakt, geht aber erst ab ${tagAlsText(zuFrueh.ab)}. Der Haken zählt deshalb nicht. Bitte prüfen.`];
    for (const f of treffer) Object.assign(f, { stand: "erledigt", erledigtAm: am, zuSpaet: am > f.faellig });
    return treffer.length > 0 ? [] : [`„${kennung}“ unter „erledigt“ gehört zu keiner Frist. Die Kennungen stehen in der Übersicht.`];
  });
}

const RANG: Readonly<Record<Uebersichtsfrist["stand"], number>> = { ueberfaellig: 0, offen: 1, verstrichen: 2, erledigt: 2 };

/** `dateien`: alle JSON-Dateien des Ordners, der alle Akten enthält. Andere Formate bleiben unbeachtet. `luecken`: was sich nicht lesen ließ. */
export const berechneUebersicht = (dateien: readonly Ordnerdatei[], heute: Tag, luecken: readonly string[] = []): Uebersicht => sammleUebersicht(dateien, heute, luecken).uebersicht;

export function sammleUebersicht(dateien: readonly Ordnerdatei[], heute: Tag, luecken: readonly string[]): Sammlung {
  const mitFormat = dateien.flatMap((d) => {
    const format = formatVon(d.text);
    return format === null ? [] : [{ ...d, format }];
  }).sort((a, b) => (a.pfad < b.pfad ? -1 : 1));
  const schaetzungen: Dateischaetzung[] = [];
  const akten = leseAkten(mitFormat.filter((d) => d.format.startsWith(AKTE_FORMAT.replace(/\d+$/, ""))), heute, schaetzungen);
  if (akten.length === 0) throw new SteuernFehler(`In diesem Ordner liegt keine Akte. Leg je Person und Firma einen Ordner mit einer Datei „akte.json“ an. Das Format steht in docs/aktendatei.md.`);

  const klaeren: Uebersicht["klaeren"] = luecken.map((text) => ({ akte: null, text }));
  // Zuständig ist die nächste Akte auf dem Weg nach oben.
  const zugeordnet = mitFormat.map((d) => ({ ...d, akte: akten.filter((a) => d.pfad.startsWith(ordnerVon(a.pfad))).sort((a, b) => ordnerVon(b.pfad).length - ordnerVon(a.pfad).length)[0] ?? null }));
  const beilagen = new Map<Akte, { art: NonNullable<ReturnType<typeof beilagenart>>; datei: Ordnerdatei }[]>();
  for (const { akte, ...datei } of zugeordnet) {
    if (datei.format.startsWith("steuern-verspaetet/")) klaeren.push({ akte: null, text: `„${datei.pfad}“ nennt verpasste Fristen. Die Übersicht wertet sie nicht aus: Einspruch, Zahlung und Antworten aus dieser Datei fehlen hier. „pnpm steuern verspaetet“ zeigt sie. Trag sie unter „weitere“ ein.` });
    const art = beilagenart(datei.format);
    if (art === null) continue;
    if (akte) beilagen.set(akte, [...(beilagen.get(akte) ?? []), { art, datei }]);
    else klaeren.push({ akte: null, text: `„${datei.pfad}“ liegt in keinem Ordner mit einer Akte. Ihre Fristen fehlen hier.` });
  }

  const fristen: Uebersichtsfrist[] = [];
  const staende: Jahresstand[] = [];
  const vorschlaege: Uebersicht["vorschlaege"] = [];
  for (const akte of akten) {
    const beitraege = (beilagen.get(akte) ?? []).map(({ art, datei }) => ausBeilage(akte, art, datei, heute, schaetzungen));
    const eigene = [...fristenAusAkte(akte, heute), ...beitraege.flatMap((b) => b.fristen)];
    const doppelt = [...new Set(eigene.map((f) => f.kennung).filter((k, i, alle) => alle.indexOf(k) !== i))];
    hakeBisDahinAb(akte, eigene);
    const ausAbgaben = trageAbgabenEin(akte, eigene);
    const ausHaken = hakeAb(akte, eigene, akten.some((a) => a.gesamtbild !== null));
    const gebucht = schlageZahlungenVor(eigene, beitraege.flatMap((b) => b.zahlungen ?? []));
    vorschlaege.push(...gebucht.vorschlaege.map((text) => ({ akte: akte.name, text })));
    const texte = [
      ...fehlendeJahre(akte, heute),
      ...gruenderOhneMonat(akte),
      ...beitraege.flatMap((b) => b.klaeren),
      ...bescheideOhneDatei(akte, beitraege.flatMap((b) => b.bescheid ?? []), heute),
      ...doppelt.map((k) => `Zwei Dateien ergeben dieselbe Frist „${k}“: ${eigene.filter((f) => f.kennung === k).map((f) => `„${f.datei}“`).join(" und ")}. Ist eine davon eine Kopie, nimm sie aus dem Ordner. Hake sie nicht unter „erledigt“ ab, das gälte für beide.`),
      ...ausAbgaben, ...ausHaken, ...gebucht.klaeren,
      ...offenlegungOhneBeschluss(akte),
    ];
    klaeren.push(...texte.map((text) => ({ akte: akte.name, text })));
    fristen.push(...eigene);
    staende.push(...jahresstaende(akte, eigene));
  }
  for (const pfad of new Set(schaetzungen.map((s) => s.datei))) klaeren.push({ akte: null, text: `In „${pfad}“ ist etwas geschätzt. Was daraus folgt, ist vorläufig.` });
  fristen.sort((a, b) => RANG[a.stand] - RANG[b.stand] || (a.faellig < b.faellig ? -1 : a.faellig > b.faellig ? 1 : 0));

  const uebersicht: Uebersicht = {
    art: "uebersicht", heute, akten: akten.map((a) => ({ name: a.name, art: a.art, datei: a.pfad })), klaeren, schaetzungen, vorschlaege, fristen, staende, zahlungen: gleicheZahlungenAb(akten),
    hinweise: [
      "Ob etwas erledigt ist, steht nur in der Akte. Das Programm sieht nicht, was beim Finanzamt angekommen ist.",
      "Ein Zahltag ist erst eingehalten, wenn das Geld beim Finanzamt oder der Gemeinde ist. Überweise ein paar Tage vorher.",
      ...akten.flatMap(ausschuettungen),
    ],
    quellen: Object.values(ladeWissen("uebersicht", Math.max(...unterstuetzteJahre("uebersicht"))).datei.quellen),
    nichtUnterstuetzt: AKTE_NICHT_UNTERSTUETZT,
  };
  return { uebersicht, akten, dateien: zugeordnet };
}

/** Ab 2027 melden Gründer im ersten und zweiten Jahr jeden Monat. Steht etwas anderes in der Akte, kämen alle Fristen zu spät oder gar nicht. */
function gruenderOhneMonat({ seit, jahre }: Akte): string[] {
  if (seit === null) return [];
  return jahre.flatMap(({ jahr, meldungen: m, punkte }) => {
    if (m === null || m.voranmeldung === "monat" || m.nurSteuerfreieUmsaetze || !istGruender(seit, jahr) || ladeWissen("umsatzsteuer", jahr).wert("gruenderMonatlich") !== 1) return [];
    // Wer keine Umsatzsteuererklärung abgibt, z. B. als Kleinunternehmer oder reine Holding, gibt auch keine Voranmeldungen ab.
    if (m.voranmeldung === "keine" && punkte.some((p) => p.schluessel === "umsatzsteuer" && p.stand === "nicht-noetig")) return [];
    return [`Voranmeldungen ${jahr}: In der Akte steht „${m.voranmeldung}“. Wer ${jahr - 1} oder ${jahr} begonnen hat, meldet ${jahr} aber jeden Monat (§ 18 Abs. 2 Satz 4 UStG). Dann fehlen hier Fristen. Ausnahme: nur steuerfreie Umsätze ohne Vorsteuerabzug, auch als Kleinunternehmer. Trifft das zu, trag unter „meldungen“ „nurSteuerfreieUmsaetze“: true ein.`];
  });
}

/** Die Kapitalertragsteuer zu einer Ausschüttung rechnet das Programm nicht aus. Dass sie fällig wird, sagt es. */
const ausschuettungen = (akte: Akte): string[] => akte.art !== "gesellschaft" ? [] : akte.zahlungen.filter((z) => z.art === "ausschuettung" && z.richtung === "an")
  .map((z) => `${akte.name}: Zur Gewinnausschüttung vom ${tagAlsText(z.am)} gehört eine Kapitalertragsteuer-Anmeldung. Sie ist an dem Tag fällig, an dem das Geld dem Gesellschafter zufließt (§ 44 Abs. 1 Satz 5, § 45a Abs. 1 EStG). Diese Frist steht nicht in der Liste.`);

function offenlegungOhneBeschluss(akte: Akte): string[] {
  return akte.jahre.flatMap(({ jahr, punkte }) => {
    const stand = (s: string): Punktstand | undefined => punkte.find((p) => p.schluessel === s)?.stand;
    return stand("offenlegung") === "offengelegt" && stand("feststellung") !== "erledigt" ? [`Abschluss ${jahr}: Er ist offengelegt, aber noch nicht festgestellt. Offengelegt wird der festgestellte Abschluss (§ 325 Abs. 1 HGB). Bitte prüfen.`] : [];
  });
}
