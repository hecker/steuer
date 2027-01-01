/** Abgeben und Bezahlen sind zwei Schritte. Erledigt ist eine Meldung erst, wenn beide getan sind. */
import type { Buchhaltung } from "../buchungen/format.ts";
import { tagAlsText } from "../gemeinsam/datum.ts";
import { alsText, summe } from "../gemeinsam/geld.ts";
import type { Abgabe, Akte, Uebersichtsfrist } from "./format.ts";

/** Meldungen, mit denen auch Geld fällig wird. Die Zusammenfassende Meldung gehört nicht dazu. */
export const MIT_ZAHLUNG = /^(voranmeldung|sondervorauszahlung|lohnsteuer|zahlung-umsatzsteuer)-/;

function trageEin(f: Uebersichtsfrist, a: Abgabe, zuFrueh: boolean): void {
  const abgegeben = a.abgegebenAm !== null && a.ergebnis !== "abgelehnt" && !zuFrueh;
  // Bei 0 € oder einer Erstattung ist nichts zu zahlen.
  const mitZahlung = MIT_ZAHLUNG.test(f.kennung) && (a.betrag === null || a.betrag > 0);
  const bezahlt = !mitZahlung || a.bezahltAm !== null || a.lastschrift;
  const { frist: _, betrag, ...rest } = a;
  f.abgabe = { ...rest, betragCent: betrag };
  if (abgegeben && bezahlt) {
    const am = [a.abgegebenAm, mitZahlung ? a.bezahltAm : null].flatMap((t) => t ?? []).sort().at(-1) ?? null;
    Object.assign(f, { stand: "erledigt", erledigtAm: am, zuSpaet: am !== null && am > f.faellig });
    return;
  }
  Object.assign(f, { stand: f.tageNoch >= 0 ? "offen" : "ueberfaellig", erledigtAm: null, zuSpaet: false });
  if (a.ergebnis === "abgelehnt" && a.abgegebenAm) f.hinweise.push(`Die Abgabe vom ${tagAlsText(a.abgegebenAm)} wurde abgelehnt und zählt nicht. Berichtige sie und gib sie neu ab.`);
  if (abgegeben && a.abgegebenAm) {
    f.titel = f.titel.replace(/ (abgeben|anmelden) und zahlen$/, " bezahlen");
    f.hinweise.push(`Abgegeben am ${tagAlsText(a.abgegebenAm)}, aber noch nicht bezahlt. ${betrag === null ? "Trag den Betrag ein. Bei 0 € oder einer Erstattung ist nichts zu zahlen." : `Offen: ${alsText(betrag)}.`}`);
    if (a.ergebnis === null) f.hinweise.push("Ob die Abgabe angenommen wurde, steht nicht in der Akte. Das zeigt das Übertragungsprotokoll.");
  } else if (a.bezahltAm !== null) {
    f.titel = f.titel.replace(/ und zahlen$/, "");
    f.hinweise.push(`Bezahlt am ${tagAlsText(a.bezahltAm)}, aber noch nicht abgegeben.`);
  }
}

/** Die Abgabe steht hier schon unter „stand“, unter „abgaben“ fehlt nur noch das Geld. */
function trageJahreszahlungEin(akte: Akte, a: Abgabe, f: Uebersichtsfrist | undefined): string[] {
  const p = akte.jahre.find((j) => a.frist === `zahlung-umsatzsteuer-${j.jahr}`)?.punkte.find((x) => x.schluessel === "umsatzsteuer");
  const doppelt = a.abgegebenAm !== null ? [`„${a.frist}“ unter „abgaben“ braucht kein „abgegebenAm“. Es zählt der Tag aus „stand“.`] : [];
  if (f && p) {
    trageEin(f, { ...a, abgegebenAm: p.am, transferticket: p.transferticket, ergebnis: p.ergebnis }, false);
    return doppelt;
  }
  if (p?.stand !== "bescheid-da") return [`„${a.frist}“ steht unter „abgaben“, aber die Umsatzsteuererklärung ist nach „stand“ nicht abgegeben. Bitte prüfen.`];
  const bezahlt = a.bezahltAm !== null || a.lastschrift || (a.betrag !== null && a.betrag <= 0);
  return bezahlt || p.geprueft ? doppelt : [...doppelt, `„${a.frist}“ ist nach „abgaben“ nicht bezahlt. Was du selbst erklärt hast, war einen Monat nach der Abgabe fällig, nicht erst mit dem Bescheid. Bitte prüfen.`];
}

/** Ergänzt die Fristen und gibt zurück, was nicht passt. */
export function trageAbgabenEin(akte: Akte, fristen: readonly Uebersichtsfrist[]): string[] {
  return akte.abgaben.flatMap((a) => {
    const f = fristen.find((x) => x.kennung === a.frist);
    if (a.frist.startsWith("zahlung-umsatzsteuer-")) return trageJahreszahlungEin(akte, a, f);
    if (!f || f.art !== "meldung") return [`„${a.frist}“ unter „abgaben“ gehört zu keiner Meldung. Die Kennungen stehen in der Übersicht.`];
    const vorDemEnde = f.ab !== null && a.abgegebenAm !== null && a.abgegebenAm < f.ab;
    // § 41a EStG nennt nur den letzten Tag. Hat das Finanzamt eine frühe Lohnsteuer-Anmeldung angenommen, zählt sie.
    const zuFrueh = vorDemEnde && !(f.kennung.startsWith("lohnsteuer-") && a.ergebnis === "angenommen");
    if (vorDemEnde && !zuFrueh) f.hinweise.push("Abgegeben, bevor der Zeitraum vorbei war. Kam danach noch Lohn dazu, berichtige die Anmeldung.");
    trageEin(f, a, zuFrueh);
    return zuFrueh && a.abgegebenAm && f.ab ? [`„${a.frist}“ ist am ${tagAlsText(a.abgegebenAm)} abgegeben, geht aber erst ab ${tagAlsText(f.ab)}. Die Abgabe zählt deshalb nicht. Bitte prüfen.`] : [];
  });
}

/** Zahlungen an das Finanzamt aus einer Buchungsdatei, je Zeitraum zusammengezählt. Negativ: Erstattung */
export interface GebuchteZahlung {
  kennung: string;
  betragCent: number;
  am: string;
  datei: string;
}

export function gebuchteZahlungen({ buchungen }: Buchhaltung, datei: string): GebuchteZahlung[] {
  const nach = new Map<string, { cent: number; am: string }[]>();
  for (const b of buchungen) {
    if (b.art !== "umsatzsteuer") continue;
    const kennung = b.fuer.endsWith("-jahr") ? `zahlung-umsatzsteuer-${b.fuer.slice(0, 4)}` : b.fuer.endsWith("-sondervorauszahlung") ? `sondervorauszahlung-${b.fuer.slice(0, 4)}` : `voranmeldung-${b.fuer}`;
    nach.set(kennung, [...(nach.get(kennung) ?? []), { cent: b.richtung === "gezahlt" ? b.betrag : -b.betrag, am: b.zahlungsdatum }]);
  }
  return [...nach].map(([kennung, z]) => ({ kennung, betragCent: summe(z.map((x) => x.cent)), am: z.map((x) => x.am).sort().at(-1) ?? "", datei }));
}

/** Nur ein Vorschlag: Die Akte ändert der Mensch. Eine gebuchte Zahlung hakt nichts ab. */
export function schlageZahlungenVor(fristen: readonly Uebersichtsfrist[], zahlungen: readonly GebuchteZahlung[]): { vorschlaege: string[]; klaeren: string[] } {
  const [vorschlaege, klaeren]: [string[], string[]] = [[], []];
  for (const z of zahlungen) {
    const f = fristen.find((x) => x.kennung === z.kennung);
    if (!f || f.stand === "erledigt" || f.abgabe?.bezahltAm || f.abgabe?.lastschrift) continue;
    const gebucht = `In „${z.datei}“ ${z.betragCent < 0 ? "ist eine Erstattung" : "ist eine Zahlung"} von ${alsText(Math.abs(z.betragCent))} am ${tagAlsText(z.am)} für „${z.kennung}“ gebucht`;
    const betrag = f.abgabe?.betragCent ?? null;
    if (betrag !== null && betrag !== z.betragCent) klaeren.push(`${gebucht}. In der Akte steht ${alsText(betrag)}. Bitte prüfen, was stimmt.`);
    else vorschlaege.push(`${gebucht}. Stimmt das, trag es unter „abgaben“ ein${z.betragCent < 0 ? " (Betrag mit Minus)" : " („bezahltAm“)"}.`);
  }
  return { vorschlaege, klaeren };
}
