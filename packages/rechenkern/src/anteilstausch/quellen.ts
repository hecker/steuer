import type { Wissen } from "../gemeinsam/wissen.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";

export interface Fundstelle {
  text: string;
  url: string;
}

/** Fundstelle aus dem Steuerwissen, z. B. „§ 22 UmwStG, Abs. 6“ */
export function fundstelle(wissen: Wissen, quelle: string, stelle = ""): Fundstelle {
  const q = wissen.datei.quellen[quelle];
  if (!q) throw new SteuernFehler(`Interner Fehler: Quelle „${quelle}“ fehlt im Steuerwissen.`);
  return { text: stelle ? `${q.titel}, ${stelle}` : q.titel, url: q.url };
}
