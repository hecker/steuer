/** Kontobewegungen und Rechnungen von Stripe. Beschreibung: https://docs.stripe.com/api (gelesen am 01.01.2027) */
import { type Cent, HOECHSTENS_UMSAETZE, SteuernFehler, type Tag, alsText, tagAlsText } from "@steuern/rechenkern";
import type { Monatsauszug, Zeile } from "./format.ts";
import { type Netz, type Objekt, type Zugang, anders, freitext, ganzeZahl, holeJson, liste, objekt, text } from "./verbindung.ts";
import { type Monat, berlinerTag } from "./zeit.ts";

const S = "Stripe";
/** Fest, damit sich die Antworten nicht ändern, wenn Stripe eine neue Version einführt. */
export const STRIPE_VERSION = "2026-12-16.endive";
const HOECHSTENS = 100_000;
const VERSUCHE = 3;

export const stripeZugang = (schluessel: string): Zugang => ({ anbieter: S, basis: "https://api.stripe.com/v1/", kopf: { Authorization: `Bearer ${schluessel}`, "Stripe-Version": STRIPE_VERSION } });

/** Andere Arten, z. B. Aufladung, Mindestguthaben, Plattform oder Kredit, brechen ab. */
const ARTEN: Readonly<Record<string, { name: string; summe: keyof Summen }>> = {
  charge: { name: "Zahlung", summe: "zahlungenCent" },
  payment: { name: "Zahlung", summe: "zahlungenCent" },
  refund: { name: "Erstattung", summe: "erstattungenCent" },
  payment_refund: { name: "Erstattung", summe: "erstattungenCent" },
  refund_failure: { name: "Erstattung fehlgeschlagen", summe: "erstattungenCent" },
  payment_failure_refund: { name: "Zahlung fehlgeschlagen", summe: "erstattungenCent" },
  payment_reversal: { name: "Zahlung zurückgebucht", summe: "erstattungenCent" },
  adjustment: { name: "Anpassung", summe: "anpassungenCent" },
  stripe_fee: { name: "Gebühr", summe: "gebuehrenCent" },
  stripe_fx_fee: { name: "Gebühr für Umrechnung", summe: "gebuehrenCent" },
  tax_fee: { name: "Steuer auf Gebühren", summe: "gebuehrenCent" },
  payout: { name: "Auszahlung", summe: "auszahlungenCent" },
  payout_cancel: { name: "Auszahlung abgebrochen", summe: "auszahlungenCent" },
  payout_failure: { name: "Auszahlung fehlgeschlagen", summe: "auszahlungenCent" },
};
/** Nur diese Abzüge sind Gebühren von Stripe. Einbehaltene Steuer oder Gebühren einer Plattform sind etwas anderes. */
const GEBUEHREN = new Set(["stripe_fee", "payment_method_passthrough_fee", "tax"]);

export interface Summen {
  zahlungenCent: Cent;
  erstattungenCent: Cent;
  anpassungenCent: Cent;
  gebuehrenCent: Cent;
  auszahlungenCent: Cent;
}

export interface StripeAuszug extends Monatsauszug {
  summen: Summen;
}

async function alleSeiten(netz: Netz, zugang: Zugang, pfad: string, suche: readonly (readonly [string, string])[] = []): Promise<Objekt[]> {
  const alle: Objekt[] = [];
  const gesehen = new Set<string>();
  for (let nach: string | null = null; ;) {
    const antwort = await holeJson(netz, zugang, pfad, [["limit", "100"], ...suche, ...(nach === null ? [] : [["starting_after", nach] as const])]);
    const seite = liste(S, antwort, "data");
    const weiter = antwort["has_more"];
    if (typeof weiter !== "boolean" || (weiter && seite.length === 0)) throw anders(S, "has_more");
    for (const o of seite) {
      nach = text(S, o, "id");
      if (gesehen.has(nach)) throw anders(S, "dieselbe Kennung zweimal");
      gesehen.add(nach);
      if (o["livemode"] === false) throw new SteuernFehler("Stripe liefert Testdaten. Nötig ist ein Schlüssel aus dem Live-Modus.");
      alle.push(o);
    }
    if (!weiter) return alle;
    if (alle.length >= HOECHSTENS) throw new SteuernFehler(`Stripe: Das sind mehr als ${HOECHSTENS} Einträge. So viele holt das Programm nicht. Lade die Berichte bei Stripe von Hand herunter.`);
  }
}

async function standJetzt(netz: Netz, zugang: Zugang): Promise<Cent> {
  const antwort = await holeJson(netz, zugang, "balance");
  if (antwort["livemode"] !== true) throw new SteuernFehler("Stripe liefert Testdaten. Nötig ist ein Schlüssel aus dem Live-Modus.");
  return ["available", "pending"].flatMap((feld) => liste(S, antwort, feld)).filter((b) => b["currency"] === "eur").reduce((s, b) => s + ganzeZahl(S, b, "amount"), 0);
}

interface Bewegung {
  tag: Tag;
  zeitpunkt: number;
  nettoCent: Cent;
  roh: Objekt;
}

function leseBewegung(roh: Objekt): Bewegung {
  const zeitpunkt = ganzeZahl(S, roh, "created");
  const nettoCent = ganzeZahl(S, roh, "net");
  if (ganzeZahl(S, roh, "amount") - ganzeZahl(S, roh, "fee") !== nettoCent) throw anders(S, "amount, fee und net passen nicht zusammen");
  return { tag: berlinerTag(new Date(zeitpunkt * 1000)), zeitpunkt, nettoCent, roh };
}

/** Betrag und Gebühr werden zwei Zeilen: Die Gebühr mindert den Umsatz nicht. */
function alsZeilen({ tag, roh }: Bewegung, summen: Summen): Zeile[] {
  const typ = text(S, roh, "type");
  const art = ARTEN[typ];
  if (roh["currency"] !== "eur") throw new SteuernFehler(`Stripe: Am ${tagAlsText(tag)} gibt es eine Bewegung in einer anderen Währung als Euro. Ein Guthaben in Fremdwährung wird nicht unterstützt.`);
  if (!art || roh["balance_type"] !== "payments") throw new SteuernFehler(`Stripe: Am ${tagAlsText(tag)} gibt es eine Bewegung der Art „${/^[a-z_]{1,60}$/.test(typ) ? typ : "unbekannt"}“, die nicht unterstützt wird, z. B. eine Aufladung, ein Mindestguthaben, Stripe Climate, eine vorgestreckte Sofortauszahlung, eine Plattform (Connect), ein Kredit, eine Karte oder eine Rücklage. Es ist nichts gespeichert. Lade den Bericht bei Stripe von Hand herunter.`);
  const quelle = freitext(roh, "source") || text(S, roh, "id");
  const betrag = ganzeZahl(S, roh, "amount");
  const gebuehr = ganzeZahl(S, roh, "fee");
  const teile = liste(S, roh, "fee_details");
  if (teile.reduce((s, t) => s + ganzeZahl(S, t, "amount"), 0) !== gebuehr) throw anders(S, "fee_details");
  const fremd = teile.find((t) => ganzeZahl(S, t, "amount") !== 0 && (!GEBUEHREN.has(text(S, t, "type")) || t["currency"] !== "eur"));
  if (fremd) throw new SteuernFehler(`Stripe: Am ${tagAlsText(tag)} ist ein Abzug dabei, der keine Gebühr von Stripe ist, z. B. einbehaltene Steuer oder die Gebühr einer Plattform. Das wird nicht unterstützt.`);
  const steuer = teile.filter((t) => t["type"] === "tax").reduce((s, t) => s + ganzeZahl(S, t, "amount"), 0);
  summen[art.summe] += betrag;
  summen.gebuehrenCent -= gebuehr;
  const beschreibung = freitext(roh, "description");
  const zeile = (betragCent: Cent, name: string, zweck: string): Zeile[] => (betragCent === 0 ? [] : [{ tag, betragCent, name, zweck, gegenkonto: null, belege: [] }]);
  return [
    ...zeile(betrag, `Stripe ${art.name}`, [beschreibung, quelle].filter(Boolean).join(" / ")),
    ...zeile(gebuehr === 0 ? 0 : -gebuehr, "Stripe Gebühr", `Gebühr zu ${quelle}${steuer === 0 ? "" : `, darin Steuer ${alsText(steuer)}`}`),
  ];
}

/**
 * Geholt wird alles seit Beginn des Kontos, nicht nur der Zeitraum: Nur so lässt sich die Liste am Guthaben prüfen,
 * das Stripe jetzt nennt, und nur so steht der Anfangsstand fest. Gespeichert wird nur der Zeitraum.
 */
export async function holeStripe(netz: Netz, zugang: Zugang, monate: readonly Monat[]): Promise<StripeAuszug[]> {
  let bewegungen: Bewegung[] = [];
  let stand = await standJetzt(netz, zugang);
  for (let versuch = 1; ; versuch++) {
    bewegungen = (await alleSeiten(netz, zugang, "balance_transactions")).map(leseBewegung);
    const danach = await standJetzt(netz, zugang);
    if (danach === stand) break;
    if (versuch === VERSUCHE) throw new SteuernFehler("Stripe: Das Guthaben ändert sich während des Abrufs. Es ist nichts gespeichert. Bitte zu einer ruhigeren Zeit noch einmal.");
    stand = danach;
  }
  const summeAller = bewegungen.filter((b) => b.roh["currency"] === "eur" && b.roh["balance_type"] === "payments").reduce((s, b) => s + b.nettoCent, 0);
  if (summeAller !== stand) {
    throw new SteuernFehler(`Stripe: Alle Bewegungen zusammen ergeben ${alsText(summeAller)}, das Guthaben ist aber ${alsText(stand)}. Unterschied ${alsText(stand - summeAller)}. Es ist nichts gespeichert. Lade den Bericht bei Stripe von Hand herunter.`);
  }
  bewegungen.sort((a, b) => a.zeitpunkt - b.zeitpunkt);
  const euroVor = (tag: Tag): Cent => bewegungen.filter((b) => b.tag < tag && b.roh["currency"] === "eur" && b.roh["balance_type"] === "payments").reduce((s, b) => s + b.nettoCent, 0);
  return monate.map((monat) => {
    const summen: Summen = { zahlungenCent: 0, erstattungenCent: 0, anpassungenCent: 0, gebuehrenCent: 0, auszahlungenCent: 0 };
    const zeilen = bewegungen.filter((b) => b.tag >= monat.von && b.tag <= monat.bis).flatMap((b) => alsZeilen(b, summen));
    if (zeilen.length > HOECHSTENS_UMSAETZE) throw new SteuernFehler(`Stripe: Im Monat ${monat.name} sind es mit den Gebühren ${zeilen.length} Zeilen. Der Abgleich nimmt höchstens ${HOECHSTENS_UMSAETZE}. Es ist nichts gespeichert.`);
    const anfangCent = euroVor(monat.von);
    return { herkunft: "stripe", konto: "Stripe", monat, anfangCent, endeCent: anfangCent + zeilen.reduce((s, z) => s + z.betragCent, 0), zeilen, summen };
  });
}

// ---------------------------------------------------------------- Rechnungen

const STATUS = { open: "offen", paid: "bezahlt", uncollectible: "uneinbringlich", void: "storniert" } as const;

export interface StripeRechnung {
  id: string;
  nummer: string;
  /** Datum auf der Rechnung */
  datum: Tag;
  /** An diesem Tag wurde aus dem Entwurf eine Rechnung. Danach richtet sich der Monat. */
  ausgestellt: Tag;
  status: (typeof STATUS)[keyof typeof STATUS];
  bezahltAm: Tag | null;
  kunde: string;
  waehrung: string;
  /** null bei Fremdwährung */
  bruttoCent: Cent | null;
  nettoCent: Cent | null;
  gutschriftenCent: Cent | null;
  link: string | null;
}

function leseRechnung(r: Objekt): StripeRechnung {
  const status = STATUS[text(S, r, "status") as keyof typeof STATUS];
  if (!status) throw anders(S, "status");
  const zeiten = objekt(S, r["status_transitions"], "status_transitions");
  const tag = (o: Objekt, feld: string): Tag => berlinerTag(new Date(ganzeZahl(S, o, feld) * 1000));
  const euro = r["currency"] === "eur";
  const ausgestellt = tag(zeiten, "finalized_at");
  return {
    id: text(S, r, "id"), nummer: text(S, r, "number"), ausgestellt, status,
    datum: r["effective_at"] == null ? ausgestellt : tag(r, "effective_at"),
    bezahltAm: status === "bezahlt" && zeiten["paid_at"] != null ? tag(zeiten, "paid_at") : null,
    kunde: freitext(r, "customer_name"),
    waehrung: text(S, r, "currency").toUpperCase(),
    bruttoCent: euro ? ganzeZahl(S, r, "total") : null,
    nettoCent: euro && r["total_excluding_tax"] != null ? ganzeZahl(S, r, "total_excluding_tax") : null,
    gutschriftenCent: euro ? ganzeZahl(S, r, "pre_payment_credit_notes_amount") + ganzeZahl(S, r, "post_payment_credit_notes_amount") : null,
    link: freitext(r, "invoice_pdf") || null,
  };
}

/** Alle Rechnungen, nicht nur die im Zeitraum angelegten: Ein Entwurf kann Monate später zur Rechnung werden, und danach lässt Stripe nicht suchen. */
export async function holeStripeRechnungen(netz: Netz, zugang: Zugang): Promise<{ rechnungen: StripeRechnung[]; entwuerfe: number }> {
  const alle = await alleSeiten(netz, zugang, "invoices");
  const fertig = alle.filter((r) => r["status"] !== "draft");
  // Ein gelöschter oder nie ausgestellter Entwurf kann storniert sein, ohne je eine Rechnung gewesen zu sein.
  const ausgestellt = fertig.filter((r) => !(r["status"] === "void" && objekt(S, r["status_transitions"], "status_transitions")["finalized_at"] == null));
  return { rechnungen: ausgestellt.map(leseRechnung).sort((a, b) => a.ausgestellt.localeCompare(b.ausgestellt) || a.nummer.localeCompare(b.nummer)), entwuerfe: alle.length - fertig.length };
}
