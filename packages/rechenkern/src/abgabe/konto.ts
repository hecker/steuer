/** Was nach dem Kontoabgleich für einen Zeitraum noch offen ist. */
import type { Firma } from "../buchungen/format.ts";
import { type Tag, frueherer, spaeterer, tagAlsText } from "../gemeinsam/datum.ts";
import { alsText } from "../gemeinsam/geld.ts";
import type { Gruppe, Kontoabgleich } from "../konto/abgleich.ts";
import type { Kontostand } from "../konto/auszuege.ts";

export interface Kontobefund {
  offen: string[];
  spaeter: string[];
  hinweise: string[];
}

const kurz = (text: string): string => (text.length > 60 ? `${text.slice(0, 59)}…` : text);

/** Deckt der Auszug den Zeitraum ab? Ein Stand von 0,00 € am Rand kann heißen, dass es das Konto davor oder danach nicht gab. */
function luecken(k: Kontostand, von: Tag, bis: Tag, b: Kontobefund): void {
  if (!k.zeitraumBekannt) b.offen.push(`Konto ${k.konto}: Im Auszug steht nicht, für welche Zeit er gilt. Ob er ${tagAlsText(von)} bis ${tagAlsText(bis)} ganz abdeckt, ist nicht sicher.`);
  else {
    if (k.auszugVon > von) {
      if (k.anfangCent === 0) b.hinweise.push(`Konto ${k.konto}: Der Auszug beginnt erst am ${tagAlsText(k.auszugVon)} mit 0,00 €. Gab es das Konto vorher schon, fehlt ein Auszug.`);
      else b.offen.push(`Konto ${k.konto}: Der Auszug beginnt erst am ${tagAlsText(k.auszugVon)}. Es fehlt die Zeit ab ${tagAlsText(von)}.`);
    }
    if (k.bis < bis) {
      if (k.endeCent === 0) b.hinweise.push(`Konto ${k.konto}: Der Auszug endet schon am ${tagAlsText(k.bis)} mit 0,00 €. Gibt es das Konto noch, fehlt ein Auszug.`);
      else b.offen.push(`Konto ${k.konto}: Der Auszug endet schon am ${tagAlsText(k.bis)}. Es fehlt die Zeit bis ${tagAlsText(bis)}.`);
    }
  }
  if (!k.vollstaendig) b.offen.push(`Konto ${k.konto}: Ohne Anfangs- und Endstand lässt sich nicht prüfen, ob alle Umsätze da sind.`);
}

/** `ganzesJahr`: Dann zählt auch, was davor oder danach bezahlt ist. Es kann über die Zehn-Tage-Regel (§ 11 EStG) in dieses Jahr gehören. */
export function pruefeKontoFuerAbgabe(k: Kontoabgleich, firma: Firma, zeit: { von: Tag; bis: Tag }, ganzesJahr: boolean): Kontobefund {
  const b: Kontobefund = { offen: [], spaeter: [], hinweise: [] };
  const von = firma.gruendung === null ? zeit.von : spaeterer(zeit.von, firma.gruendung);
  const bis = firma.ende ? frueherer(zeit.bis, firma.ende) : zeit.bis;
  for (const konto of k.konten) if (von <= bis) luecken(konto, von, bis, b);

  const umsaetze = new Map(k.umsaetze.map((u) => [u.id, u]));
  const buchungen = new Map(k.buchungen.map((z) => [z.id, z]));
  const umsatz = (id: string): string => {
    const u = umsaetze.get(id);
    return u ? `${tagAlsText(u.buchungstag)}, ${alsText(u.betragCent)}, „${kurz([u.name, u.zweck].filter(Boolean).join(", "))}“` : id;
  };
  const buchung = (id: string): string => {
    const z = buchungen.get(id);
    return z ? `Buchung „${id}“ (${kurz(z.text)}, ${alsText(z.betragCent)})` : `Buchung „${id}“`;
  };
  /** Der früheste Tag zählt. Ohne Tag ist der Punkt immer offen. */
  const melde = (text: string, ids: { umsaetze?: readonly string[]; buchungen?: readonly string[] }): void => {
    const tage = [...(ids.umsaetze ?? []).map((id) => umsaetze.get(id)?.buchungstag), ...(ids.buchungen ?? []).map((id) => buchungen.get(id)?.zahlungsdatum)].filter((t) => typeof t === "string");
    (!ganzesJahr && tage.length > 0 && tage.every((t) => t > zeit.bis) ? b.spaeter : b.offen).push(text);
  };
  const beteiligte = (g: Pick<Gruppe, "umsaetze" | "buchungen">): string => [...g.umsaetze.map(umsatz), ...g.buchungen.map(buchung)].join("; ");

  for (const p of k.fehltInBuchungen) melde(`Umsatz ohne Buchung: ${umsatz(p.id)}`, { umsaetze: [p.id] });
  for (const p of k.fehltAufKonto) melde(`Nicht auf dem Konto: ${buchung(p.id)}`, { buchungen: [p.id] });
  for (const g of k.betragWeichtAb) melde(`Betrag weicht ab: ${beteiligte(g)}`, g);
  for (const g of k.unklar) melde(`Nicht eindeutig: ${beteiligte(g)}`, g);
  for (const g of k.doppelt) melde(`Vielleicht doppelt gebucht: ${beteiligte(g)}`, g);
  for (const g of k.zuordnungen) if (!g.bestaetigt) melde(`Vorschlag noch nicht bestätigt: ${beteiligte(g)}`, g);
  for (const o of k.ohneBuchung) if (!o.bestaetigt) melde(`Umbuchung noch nicht bestätigt: ${o.umsaetze.map(umsatz).join("; ")}`, o);
  for (const d of k.datumWeichtAb) {
    const bestaetigt = k.zuordnungen.some((g) => g.bestaetigt && g.umsaetze.includes(d.umsatz));
    if (d.folge !== null && !d.geprueft && bestaetigt) melde(`Datum weicht ab: ${buchung(d.buchung)}, auf dem Konto am ${tagAlsText(d.buchungstag)}. ${d.folge}`, { umsaetze: [d.umsatz], buchungen: [d.buchung] });
  }
  for (const id of k.ausserhalb) {
    const t = buchungen.get(id)?.zahlungsdatum ?? null;
    if (t !== null && (ganzesJahr || (t >= zeit.von && t <= zeit.bis))) b.offen.push(`Zahlungstag ${tagAlsText(t)} steht in keinem Auszug: ${buchung(id)}`);
  }
  if (k.anderesJahr.length > 0) b.hinweise.push(`${k.anderesJahr.length === 1 ? "1 Umsatz" : `${k.anderesJahr.length} Umsätze`} im Auszug aus einem anderen Jahr als ${k.jahr}: nicht geprüft.${ganzesJahr ? ` Regelmäßige Zahlungen kurz vor oder nach dem Jahreswechsel, auch die Umsatzsteuer, können zu ${k.jahr} gehören (§ 11 EStG). Fehlt so eine, buch sie.` : ""}`);
  b.hinweise.push("Geprüft sind nur die Konten, deren Auszug du angegeben hast. Gibt es weitere Geschäftskonten, auch PayPal oder Kreditkarte, gib sie dazu an.");
  return b;
}
