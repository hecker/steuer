import { AKTE_ARTEN, type Uebersicht, type Uebersichtsfrist, abweichungText, alsText, jahreswechselText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

/** So weit reicht die Liste im Terminal. Alles Spätere steht in --json und im Kalender. */
const TAGE = 365;

const wann = (f: Uebersichtsfrist): string => (f.tageNoch === 0 ? "heute" : f.tageNoch === 1 ? "morgen" : f.tageNoch > 0 ? `noch ${f.tageNoch} Tage` : f.tageNoch === -1 ? "seit gestern vorbei" : `seit ${-f.tageNoch} Tagen vorbei`);
const fristzeilen = (fristen: readonly Uebersichtsfrist[]): string[] => tabelle(["Bis", "", "Wer", "Was", "Kennung"], fristen.map((f) => [tagAlsText(f.faellig), wann(f), f.akte, `${f.titel}${f.freiwillig ? " (keine Pflicht)" : ""}`, f.kennung]), []);

export function uebersichtText(u: Uebersicht): string {
  const nach = (stand: Uebersichtsfrist["stand"]): Uebersichtsfrist[] => u.fristen.filter((f) => f.stand === stand);
  const [ueberfaellig, offen] = [nach("ueberfaellig"), nach("offen")];
  const bald = offen.filter((f) => f.tageNoch <= TAGE);
  const gezeigt = [...ueberfaellig, ...bald];
  // Derselbe Hinweis gilt oft für viele Fristen. Er steht nur einmal da.
  const hinweise = new Map<string, string[]>();
  for (const f of gezeigt) for (const h of f.hinweise) hinweise.set(h, [...(hinweise.get(h) ?? []), f.kennung]);
  const mitAbgabe = u.fristen.filter((f) => f.abgabe !== null);
  const zuSpaet = u.fristen.filter((f) => f.zuSpaet);
  const { passend, abweichungen, ueberJahreswechsel } = u.zahlungen;
  return [
    `Alle Fristen, Stand ${tagAlsText(u.heute)}`,
    `Akten: ${u.akten.map((a) => `${a.name} (${AKTE_ARTEN[a.art]})`).join(", ")}`,
    ...liste("Bitte klären. Bis dahin kann hier eine Frist fehlen oder falsch sein:", u.klaeren.map((k) => `${k.akte === null ? "" : `${k.akte}: `}${k.text}`)),
    "", ...(ueberfaellig.length === 0 ? ["Überfällig: nach den Akten nichts."] : [`ÜBERFÄLLIG: ${ueberfaellig.length}`, ...fristzeilen(ueberfaellig)]),
    "", ...(bald.length === 0 ? ["In den nächsten zwölf Monaten ist nach den Akten nichts offen."] : ["Die nächsten zwölf Monate", ...fristzeilen(bald)]),
    ...(offen.length > bald.length ? ["", `Später: ${offen.length - bald.length} weitere. Sie stehen in --json und im Kalender.`] : []),
    ...liste("Vorschläge aus den Buchungen. Eingetragen ist nichts davon:", u.vorschlaege.map((v) => `${v.akte}: ${v.text}`)),
    ...(mitAbgabe.length === 0 ? [] : ["", "Abgegeben und bezahlt", ...tabelle(["Wer", "Kennung", "Abgegeben", "Ergebnis", "Transferticket", "Betrag", "Bezahlt"], mitAbgabe.map(({ akte, kennung, abgabe: a }) => [
      akte, kennung, a?.abgegebenAm ? tagAlsText(a.abgegebenAm) : "nein", a?.ergebnis ?? "", a?.transferticket ?? "", a && a.betragCent !== null ? alsText(a.betragCent) : "", a?.bezahltAm ? tagAlsText(a.bezahltAm) : a?.lastschrift ? "Lastschrift" : a && a.betragCent !== null && a.betragCent <= 0 ? "nichts zu zahlen" : "nein",
    ]), [5])]),
    ...u.akten.flatMap((a) => ["", `Stand je Jahr: ${a.name}`, ...tabelle(["Jahr", "Was", "Stand", "Am", "Frist"], u.staende.filter((s) => s.akte === a.name).flatMap((s) => s.punkte.map((p) => [
      String(s.jahr), p.bezeichnung, s.jahr >= Number(u.heute.slice(0, 4)) && p.stand === "fehlt" ? "Jahr läuft noch" : p.text, p.am ? tagAlsText(p.am) : "", p.faellig ? `${tagAlsText(p.faellig)}${p.zuSpaet ? ", zu spät" : ""}` : p.grund ?? "",
    ])), [])]),
    ...(passend + abweichungen.length === 0 ? [] : ["", `Zahlungen zwischen den Akten: ${passend} ${passend === 1 ? "passt" : "passen"} auf beiden Seiten, ${abweichungen.length} ${abweichungen.length === 1 ? "passt" : "passen"} nicht.`]),
    ...liste("Passt nicht zusammen:", abweichungen.map(abweichungText)),
    ...liste("Über den Jahreswechsel gezahlt. Jede Seite bucht im Jahr ihres Kontoauszugs, prüf beide Abschlüsse:", ueberJahreswechsel.map(jahreswechselText)),
    ...liste("Nach der Frist erledigt. Dafür kann ein Zuschlag kommen:", zuSpaet.map((f) => `${f.akte}: ${f.titel}, Frist ${tagAlsText(f.faellig)}, erledigt ${f.erledigtAm ? tagAlsText(f.erledigtAm) : ""}`)),
    ...liste("Hinweise:", [...u.hinweise, ...[...hinweise].map(([text, fuer]) => `${text} (${fuer.length > 3 ? `${fuer.slice(0, 2).join(", ")} und ${fuer.length - 2} weitere` : fuer.join(", ")})`)]),
    "", `Quellen: ${u.quellen.length} amtliche Fundstellen mit Link, in --json unter „quellen“.`,
    ...nichtUnterstuetzt(u.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
