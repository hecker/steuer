/** Liest alle JSON-Dateien eines Ordners, für die Übersicht über mehrere Akten. */
import { NUR_ORDNER } from "./freigabe.ts";
import { type Inhalt, Lesefehler, durchsuche, liesText, oeffneOrdner } from "./ordner.ts";
import { eingabepfad } from "./pfad.ts";

const MAX_DATEIEN = 2000;

export interface Sammlung {
  /** Nur Dateien, in denen eines unserer Formate vorkommt. Pfade ab dem Ordner, mit „/“ */
  dateien: { pfad: string; text: string }[];
  /** Was nicht gelesen wurde. Deshalb kann etwas fehlen. */
  luecken: string[];
}

/** `inhalt`: was `durchsuche` in `wurzel` gefunden hat. `unter`: nur dieser Unterordner, mit „/“ am Ende, oder "" */
export function sammle(wurzel: string, inhalt: Inhalt, unter = ""): Sammlung {
  const pfade = inhalt.dateien.filter((p) => p.startsWith(unter) && p.toLowerCase().endsWith(".json"));
  const luecken: string[] = [];
  if (!inhalt.vollstaendig || pfade.length > MAX_DATEIEN) luecken.push("Der Ordner ist zu groß oder zu tief verschachtelt. Nicht alles ist durchsucht. Nimm nur den Ordner mit deinen Steuern.");
  const gesperrt = inhalt.gesperrt.filter((p) => `${p}/`.startsWith(unter));
  if (gesperrt.length > 0) luecken.push(`Diese Ordner lassen sich nicht öffnen: ${gesperrt.join(", ")}.`);
  if (inhalt.links > 0) luecken.push(`Übergangene Verknüpfungen (symbolische Links): ${inhalt.links}. Gelesen wird nur, was wirklich im Ordner liegt.`);
  const dateien = pfade.slice(0, MAX_DATEIEN).flatMap((pfad) => {
    try {
      const { text } = liesText(wurzel, pfad);
      return text.includes('"steuern-') ? [{ pfad: pfad.slice(unter.length), text }] : [];
    } catch (fehler) {
      if (!(fehler instanceof Lesefehler)) throw fehler;
      luecken.push(`„${pfad.slice(unter.length)}“: ${fehler.message}`);
      return [];
    }
  });
  return { dateien, luecken };
}

/** Ordner aus der Befehlszeile. Über den MCP-Server gilt er ab dem freigegebenen Ordner und kann ihn nicht verlassen. */
export function sammleAusEingabe(ordner: string): Sammlung {
  const frei = process.env[NUR_ORDNER];
  if (frei === undefined) {
    let wurzel: string;
    try {
      wurzel = oeffneOrdner(eingabepfad(ordner));
    } catch {
      throw new Lesefehler("Das ist kein Ordner, oder er lässt sich nicht öffnen.");
    }
    return sammle(wurzel, durchsuche(wurzel));
  }
  const unter = ordner === "." ? "" : `${ordner.replace(/\/$/, "")}/`;
  const inhalt = durchsuche(frei);
  // Nur Ordner, die beim Durchsuchen vorkamen. Damit sind „..“, versteckte Ordner, Links und Pfade von außen ausgeschlossen.
  if (!inhalt.dateien.some((p) => p.startsWith(unter))) throw new Lesefehler("Diesen Ordner gibt es im freigegebenen Ordner nicht, oder er ist leer. Bitte den Pfad ab diesem Ordner angeben, „.“ für den ganzen.");
  return sammle(frei, inhalt, unter);
}
