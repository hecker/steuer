import { type Tag, monatsende, tag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import type { Holding, Zweck, Zweckangaben } from "./format.ts";

export interface Groesse {
  bilanzsummeCent: Cent;
  umsatzCent: Cent;
  arbeitnehmer: number;
}

export type Groessenklasse = "klein" | "kleinst" | "nicht-eindeutig";

export interface Weg {
  weg: "offenlegen" | "hinterlegen";
  gebuehrCent: Cent;
  folgen: string[];
}

export interface Offenlegung {
  ergebnis: "offenlegen" | "hinterlegen-moeglich" | "nicht-eindeutig";
  groessenklasse: Groessenklasse;
  gruende: string[];
  frist: Tag;
  anhang: "noetig" | "entbehrlich-mit-angaben-unter-der-bilanz" | "nicht-eindeutig";
  /** Bei „nicht-eindeutig“ stehen beide Wege mit ihren Folgen da, ohne Empfehlung. */
  wege: Weg[];
}

function haeltEin(g: Groesse, art: "klein" | "kleinst", jahr: number): boolean {
  const w = ladeWissen("jahresabschluss", jahr);
  const eingehalten = [
    g.bilanzsummeCent <= w.wert(`${art}Bilanzsumme`),
    g.umsatzCent <= w.wert(`${art}Umsatz`),
    g.arbeitnehmer <= w.wert(`${art}Arbeitnehmer`),
  ].filter(Boolean).length;
  return eingehalten >= w.wert("groessenMerkmale");
}

const ZWECK_TEXT: Record<Zweck, string> = {
  "nur-beteiligungen": "nur Beteiligungen",
  "mit-eingriff": "Beteiligungen mit Eingriff in deren Verwaltung",
  "auch-anderes": "auch andere Tätigkeiten",
  unklar: "unklar",
};

/** Reine Beteiligungsholding nach § 267a Abs. 3 Nr. 3 HGB? null, wenn sich das aus den Angaben nicht sicher ergibt. */
function reineHolding(z: Zweckangaben, gruende: string[]): boolean | null {
  const vorher = gruende.length;
  if (z.lautVertrag !== z.tatsaechlich) {
    gruende.push(`Widerspruch: Zweck laut Gesellschaftsvertrag „${ZWECK_TEXT[z.lautVertrag]}“, tatsächlich „${ZWECK_TEXT[z.tatsaechlich]}“. Was zählt, haben wir nicht abschließend geklärt.`);
  }
  if (z.imJahrGeaendert) gruende.push("Zweck oder Tätigkeit haben sich im Jahr geändert.");
  if (z.lautVertrag === "unklar" || z.tatsaechlich === "unklar") gruende.push("Zweck oder Tätigkeit sind unklar.");
  if (z.lautVertrag === "mit-eingriff" || z.tatsaechlich === "mit-eingriff") gruende.push("Ab wann Mitarbeit bei einer Beteiligung ein Eingriff in die Verwaltung ist, hängt vom Einzelfall ab.");
  if (gruende.length > vorher) return null;
  return z.lautVertrag === "nur-beteiligungen";
}

/** Offenlegen oder nur hinterlegen? `vorjahr` und `jahr` sind die beiden Stichtage nach § 267 Abs. 4 HGB. Bei einer Neugründung zählt nur der erste Stichtag, `vorjahr` ist dann derselbe mit dem Umsatz auf zwölf Monate hochgerechnet. */
export function pruefeOffenlegung(h: Pick<Holding, "jahr" | "zweck">, jahr: Groesse, vorjahr: Groesse, gruendungsjahr = false): Offenlegung {
  const w = ladeWissen("jahresabschluss", h.jahr);
  if (!haeltEin(jahr, "klein", h.jahr) || !haeltEin(vorjahr, "klein", h.jahr)) {
    throw new SteuernFehler("Die Gesellschaft überschreitet die Grenzen für kleine Gesellschaften (§ 267 HGB). Das wird nicht unterstützt.");
  }
  const gruende: string[] = [];
  const rein = reineHolding(h.zweck, gruende);
  const [kleinstJetzt, kleinstVorher] = [haeltEin(jahr, "kleinst", h.jahr), haeltEin(vorjahr, "kleinst", h.jahr)];
  const fristMonate = w.wert("offenlegung");
  const frist = monatsende(tag(h.jahr, 12, 31), fristMonate);

  const [gebuehrKlein, gebuehrKleinst] = [w.wert("gebuehrOffenlegungKlein"), w.wert("gebuehrOffenlegungKleinst")];
  const offenlegen: Weg = {
    weg: "offenlegen",
    gebuehrCent: gebuehrKlein,
    folgen: [
      "Bilanz und Anhang gehen an das Unternehmensregister und sind für alle öffentlich. Die GuV bleibt privat.",
      "Ein Anhang ist nötig.",
      "Dieser Weg geht auch, wenn Hinterlegen erlaubt wäre. Dann ist mehr öffentlich als nötig.",
    ],
  };
  const hinterlegen: Weg = {
    weg: "hinterlegen",
    gebuehrCent: gebuehrKleinst,
    folgen: [
      "Nur die Bilanz geht an das Unternehmensregister. Andere bekommen eine Kopie nur auf Antrag.",
      "Der Anhang kann entfallen, wenn Haftungsverhältnisse und Kredite an die Geschäftsführung unter der Bilanz stehen.",
      "Beim Einreichen muss die Gesellschaft mitteilen, dass sie die Grenzen für Kleinstgesellschaften einhält.",
      `War Hinterlegen nicht erlaubt, ist die Pflicht zur Offenlegung nicht erfüllt. Dann droht ein Ordnungsgeld von ${alsText(w.wert("ordnungsgeldMindest"))} bis ${alsText(w.wert("ordnungsgeldHoechst"))}, nach einer Androhung mit ${w.wert("ordnungsgeldNachfrist")} Wochen Nachfrist.`,
    ],
  };

  if (rein === true) {
    gruende.push("Zweck und Tätigkeit sind nur Beteiligungen. Eine solche Holding ist nie Kleinstgesellschaft, auch wenn sie sehr klein ist (§ 267a Abs. 3 Nr. 3 HGB).");
    offenlegen.folgen.pop();
    return { ergebnis: "offenlegen", groessenklasse: "klein", gruende, frist, anhang: "noetig", wege: [offenlegen] };
  }
  if (!kleinstJetzt && !kleinstVorher) {
    const klar = [gruendungsjahr ? "Die Grenzen für Kleinstgesellschaften sind am ersten Stichtag überschritten (§ 267 Abs. 4 Satz 2, § 267a Abs. 1 HGB)." : "Die Grenzen für Kleinstgesellschaften sind an beiden Stichtagen überschritten (§ 267a Abs. 1 HGB)."];
    offenlegen.folgen.pop();
    return { ergebnis: "offenlegen", groessenklasse: "klein", gruende: klar, frist, anhang: "noetig", wege: [offenlegen] };
  }
  if (kleinstJetzt !== kleinstVorher) {
    gruende.push(gruendungsjahr
      ? "Die Grenzen für Kleinstgesellschaften sind eingehalten, mit dem Umsatz auf zwölf Monate hochgerechnet aber nicht. Ob im kurzen ersten Jahr hochzurechnen ist, haben wir nicht belegt (§ 267 Abs. 1 Nr. 2 HGB)."
      : "Die Grenzen für Kleinstgesellschaften sind nur an einem der beiden Stichtage eingehalten. Dann zählt die Einordnung davor (§ 267 Abs. 4 HGB).");
  }
  if (rein === null || kleinstJetzt !== kleinstVorher) {
    offenlegen.folgen.push(`Ist die Gesellschaft doch eine Kleinstgesellschaft, kostet auch dieser Weg nur ${alsText(gebuehrKleinst)}, und der Anhang kann entfallen.`);
    return { ergebnis: "nicht-eindeutig", groessenklasse: "nicht-eindeutig", gruende, frist, anhang: "nicht-eindeutig", wege: [offenlegen, hinterlegen] };
  }
  // Gebühr und Anhang hängen an der Größe, nicht am Weg (Nr. 1420 KV JVKostG, § 264 Abs. 1 Satz 5, § 326 Abs. 2 HGB).
  const freiwillig: Weg = {
    weg: "offenlegen",
    gebuehrCent: gebuehrKleinst,
    folgen: [
      "Nur die Bilanz geht an das Unternehmensregister und ist für alle öffentlich. Die GuV bleibt privat.",
      "Der Anhang kann auch hier entfallen, wenn Haftungsverhältnisse und Kredite an die Geschäftsführung unter der Bilanz stehen.",
      "Dieser Weg ist freiwillig. Dann ist mehr öffentlich als nötig.",
    ],
  };
  gruende.push("Zweck und Tätigkeit gehen über Beteiligungen hinaus, und die Grenzen für Kleinstgesellschaften sind eingehalten." + (gruendungsjahr ? " Im Jahr der Gründung zählt nur der erste Stichtag (§ 267 Abs. 4 Satz 2 HGB)." : ""));
  return { ergebnis: "hinterlegen-moeglich", groessenklasse: "kleinst", gruende, frist, anhang: "entbehrlich-mit-angaben-unter-der-bilanz", wege: [hinterlegen, freiwillig] };
}
