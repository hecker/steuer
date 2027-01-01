/** Nachgebaute Antworten nach den öffentlichen Beschreibungen von Qonto und Stripe. Alle Zahlen, Namen und Schlüssel sind erfunden. */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Stand } from "@steuern/umgebung";
import { type Welt, starte } from "../src/befehl.ts";
import type { Schluesselbund } from "../src/schluesselbund.ts";

export const IBAN = "DE89370400440532013000";
export const QONTO_SCHLUESSEL = "firma-erfunden-1:geheim0erfunden0qonto";
export const STRIPE_SCHLUESSEL = "rk_live_geheim0erfunden0stripe";
export const PDF = new TextEncoder().encode("%PDF-1.7 erfunden");
const STAND: Stand = { version: "0.0.0", commit: "0000000", freigegeben: false, geaendert: false } as Stand;

export type Anfrage = { url: URL; kopf: Headers; art: string; weiterleitung: string };
export type Antwort = (url: URL) => Response | undefined;
export const json = (daten: unknown, status = 200, kopf: Record<string, string> = {}): Response => new Response(JSON.stringify(daten), { status, headers: { "Content-Type": "application/json", ...kopf } });

export function bundMit(inhalt: Record<string, string>): Schluesselbund & { inhalt: Map<string, string> } {
  const daten = new Map(Object.entries(inhalt));
  return { inhalt: daten, lies: (d) => daten.get(d) ?? null, schreibe: (d, s) => void daten.set(d, s), loesche: (d) => daten.delete(d) };
}

export function welt(antworten: readonly Antwort[], rest: Partial<Welt> = {}) {
  const anfragen: Anfrage[] = [];
  const pausen: number[] = [];
  const gemeldet: string[] = [];
  const bund = bundMit({ qonto: QONTO_SCHLUESSEL, stripe: STRIPE_SCHLUESSEL });
  const w: Welt = {
    hole: async (ziel, init) => {
      const url = new URL(String(ziel));
      anfragen.push({ url, kopf: new Headers(init?.headers), art: init?.method ?? "GET", weiterleitung: init?.redirect ?? "follow" });
      for (const antwort of antworten) {
        const a = antwort(url);
        if (a) return a;
      }
      return json({ errors: [{ code: "not_found" }] }, 404);
    },
    warte: async (ms) => void pausen.push(ms),
    jetzt: () => new Date("2026-07-10T10:00:00Z"),
    bund: () => bund,
    frage: async () => null,
    melde: (text) => void gemeldet.push(text),
    ...rest,
  };
  return { w, anfragen, pausen, gemeldet, bund, starte: (...args: string[]) => starte(args, w, STAND) };
}

export const ordner = (): string => mkdtempSync(join(tmpdir(), "steuern-abruf-"));

// ---------------------------------------------------------------- Qonto

export interface Q { am: string; cent: number; stand: number | null; id?: string; label?: string; reference?: string | null; belege?: string[]; rest?: Record<string, unknown> }

const nummer = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const belegId = (n: number): string => `11111111-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** Filtert, sortiert und blättert so, wie Qonto es beschreibt. */
export function qonto(umsaetze: readonly Q[], konto: Record<string, unknown> = {}): Antwort {
  const alle = umsaetze.map((u, i) => ({
    id: u.id ?? nummer(i + 1), transaction_id: `erfunden-${i}`, amount: Math.abs(u.cent) / 100, amount_cents: Math.abs(u.cent), side: u.cent < 0 ? "debit" : "credit",
    settled_balance_cents: u.stand, currency: "EUR", local_currency: "EUR", label: u.label ?? "Erfundene Firma", clean_counterparty_name: null, settled_at: u.am, status: "completed",
    note: null, reference: u.reference ?? null, operation_type: "income", attachment_ids: u.belege ?? [], ...u.rest,
  }));
  return (url) => {
    if (url.host === "belege.example") return new Response(PDF);
    if (url.host !== "thirdparty.qonto.com") return undefined;
    if (url.pathname === "/v2/organization") {
      return json({ organization: { slug: "erfunden", bank_accounts: [{ id: "konto-1", iban: IBAN, currency: "EUR", balance_cents: 0, status: "active", is_external_account: false, ...konto }] } });
    }
    const beleg = /^\/v2\/attachments\/(.+)$/.exec(url.pathname)?.[1];
    if (beleg) return json({ attachment: { id: beleg, file_name: "../../boese.pdf", file_content_type: "application/pdf", url: `https://belege.example/${beleg}?signatur=erfunden` } });
    if (url.pathname !== "/v2/transactions") return undefined;
    const p = url.searchParams;
    const [von, bis] = [Date.parse(p.get("settled_at_from") ?? "1970-01-01T00:00:00Z"), Date.parse(p.get("settled_at_to") ?? "2100-01-01T00:00:00Z")];
    const treffer = alle.filter((u) => Date.parse(u.settled_at) >= von && Date.parse(u.settled_at) <= bis).sort((a, b) => Date.parse(a.settled_at) - Date.parse(b.settled_at));
    if (p.get("sort_by") === "settled_at:desc") treffer.reverse();
    const [nr, je] = [Number(p.get("page")), Number(p.get("per_page"))];
    const seiten = Math.ceil(treffer.length / je);
    return json({ transactions: treffer.slice((nr - 1) * je, nr * je), meta: { current_page: nr, next_page: nr < seiten ? nr + 1 : null, prev_page: nr > 1 ? nr - 1 : null, total_pages: seiten, total_count: treffer.length, per_page: je } });
  };
}

// ---------------------------------------------------------------- Stripe

export interface B { am: string; typ: string; cent: number; gebuehr?: number; rest?: Record<string, unknown> }
export interface R { nr: string; ausgestellt: string | null; brutto: number; netto?: number | null; rest?: Record<string, unknown> }
const sekunden = (am: string): number => Date.parse(am) / 1000;

/** Neueste zuerst, `je` Einträge je Seite, auch wenn mehr verlangt sind: So blättert der Test. */
export function stripe(bewegungen: readonly B[], rechnungen: readonly R[] = [], { guthaben, je = 100 }: { guthaben?: number; je?: number } = {}): Antwort {
  const bt = bewegungen.map((b, i) => {
    const fee = b.gebuehr ?? 0;
    return {
      id: `txn_${i + 1}`, object: "balance_transaction", amount: b.cent, fee, net: b.cent - fee, currency: "eur", created: sekunden(b.am), available_on: sekunden(b.am), type: b.typ, balance_type: "payments",
      description: null, source: `${b.typ.slice(0, 2)}_${i + 1}`, status: "available", fee_details: fee === 0 ? [] : [{ amount: fee, currency: "eur", type: "stripe_fee", description: "Stripe processing fees", application: null }], ...b.rest,
    };
  }).reverse();
  const inv = rechnungen.map((r, i) => ({
    id: `in_${i + 1}`, object: "invoice", livemode: true, number: r.ausgestellt ? r.nr : null, status: r.ausgestellt ? "paid" : "draft", currency: "eur", created: 1, effective_at: null, customer_name: "Erfundene Kundin",
    status_transitions: { finalized_at: r.ausgestellt && sekunden(r.ausgestellt), paid_at: r.ausgestellt && sekunden(r.ausgestellt), voided_at: null, marked_uncollectible_at: null },
    total: r.brutto, total_excluding_tax: r.netto ?? null, pre_payment_credit_notes_amount: 0, post_payment_credit_notes_amount: 0, invoice_pdf: r.ausgestellt ? `https://pay.stripe.example/${i + 1}/pdf` : null, ...r.rest,
  })).reverse();
  const stand = guthaben ?? bt.reduce((s, b) => s + b.net, 0);
  return (url) => {
    if (url.host === "pay.stripe.example") return new Response(null, { status: 302, headers: { Location: "https://belege.example/rechnung" } });
    if (url.host === "belege.example") return new Response(PDF);
    if (url.host !== "api.stripe.com") return undefined;
    if (url.pathname === "/v1/balance") return json({ object: "balance", livemode: true, available: [{ amount: stand - 100, currency: "eur" }, { amount: 777, currency: "usd" }], pending: [{ amount: 100, currency: "eur" }] });
    const alle: { id: string }[] | undefined = { "/v1/balance_transactions": bt, "/v1/invoices": inv }[url.pathname];
    if (!alle) return undefined;
    const nach = url.searchParams.get("starting_after");
    const ab = nach === null ? 0 : alle.findIndex((x) => x.id === nach) + 1;
    return json({ object: "list", url: url.pathname, has_more: ab + je < alle.length, data: alle.slice(ab, ab + je) });
  };
}
