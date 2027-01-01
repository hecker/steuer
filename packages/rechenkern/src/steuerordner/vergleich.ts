import { istObjekt } from "../buchungen/lesen.ts";

export interface Aenderung {
  /** z. B. "buchungen, a07, netto" */
  wo: string;
  /** null: gab es vorher nicht */
  vorher: string | null;
  /** null: gibt es nicht mehr */
  nachher: string | null;
}

const alsWert = (w: unknown): string | null => (w === undefined ? null : typeof w === "string" ? w : JSON.stringify(w));

/** Listen mit eindeutiger `id` werden danach verglichen, sonst nach der Stelle. Eine neue Reihenfolge allein ist keine Änderung. */
function nachId(liste: readonly unknown[]): Map<string, unknown> | null {
  const paare = liste.map((e) => (istObjekt(e) && typeof e["id"] === "string" ? [e["id"], e] as const : null));
  const karte = new Map(paare.filter((p) => p !== null));
  return karte.size === liste.length ? karte : null;
}

/** Unterschiede zwischen zwei Ständen derselben JSON-Datei */
export function vergleicheStaende(alt: unknown, neu: unknown, wo: readonly string[] = []): Aenderung[] {
  let a: Map<string, unknown> | null = null;
  let b: Map<string, unknown> | null = null;
  if (Array.isArray(alt) && Array.isArray(neu)) {
    [a, b] = [nachId(alt), nachId(neu)];
    if (!a || !b) [a, b] = [alt, neu].map((l: unknown[]) => new Map(l.map((e, i) => [`Nr. ${i + 1}`, e]))) as [Map<string, unknown>, Map<string, unknown>];
  } else if (istObjekt(alt) && istObjekt(neu)) [a, b] = [new Map(Object.entries(alt)), new Map(Object.entries(neu))];
  if (a && b) {
    const [vor, nach] = [a, b];
    return [...new Set([...vor.keys(), ...nach.keys()])].flatMap((k) => vergleicheStaende(vor.get(k), nach.get(k), [...wo, k]));
  }
  return alsWert(alt) === alsWert(neu) && typeof alt === typeof neu ? [] : [{ wo: wo.join(", ") || "Datei", vorher: alsWert(alt), nachher: alsWert(neu) }];
}
