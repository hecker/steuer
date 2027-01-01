/** Lange Listen auf mehrere Seiten verteilt */
import { type Html, html } from "./html.ts";

const JE_BLATT = 100;

export interface Blatt<T> {
  teil: readonly T[];
  nummer: number;
  blaetter: number;
}

export function blaettere<T>(liste: readonly T[], wunsch: string | null): Blatt<T> {
  const blaetter = Math.max(1, Math.ceil(liste.length / JE_BLATT));
  const zahl = /^\d{1,6}$/.test(wunsch ?? "") ? Number(wunsch) : 1;
  const nummer = Math.min(Math.max(zahl, 1), blaetter);
  return { teil: liste.slice((nummer - 1) * JE_BLATT, nummer * JE_BLATT), nummer, blaetter };
}

export const blaetterleiste = ({ nummer, blaetter }: Blatt<unknown>, ziel: (blatt: string) => string): Html | null => (blaetter === 1 ? null : html`<nav class="blaettern" aria-label="Seiten">
${nummer > 1 && html`<a href="${ziel(String(nummer - 1))}" rel="prev">Zurück</a>`}<span>Seite ${nummer} von ${blaetter}</span>${nummer < blaetter && html`<a href="${ziel(String(nummer + 1))}" rel="next">Weiter</a>`}</nav>`);
