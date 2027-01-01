import { type Tag, keinWerktag, monatsende, naechsterWerktag, tag } from "./datum.ts";
import { ladeWissen } from "./wissen.ts";

/** Abgabefrist einer Jahreserklärung zum Kalenderjahr. Für alle Befehle gerechnet, damit es nur eine Stelle gibt. */
export interface Abgabefrist {
  /** Monate nach dem Jahresende */
  monate: number;
  /** Ende der Frist, bevor Wochenende und Feiertag zählen */
  gesetzlich: Tag;
  /** Letzter Tag, verschoben auf den nächsten Werktag (§ 108 Abs. 3 AO) */
  bis: Tag;
  verschobenWegen: string | null;
}

/** Ohne Steuerberatung § 149 Abs. 2 AO, mit Steuerberatung § 149 Abs. 3 AO. */
export function jahresabgabefrist(jahr: number, mitBeratung: boolean): Abgabefrist {
  const monate = ladeWissen("fristen", jahr).wert(mitBeratung ? "steuererklaerungMitBeratung" : "steuererklaerung");
  const gesetzlich = monatsende(tag(jahr, 12, 31), monate);
  return { monate, gesetzlich, bis: naechsterWerktag(gesetzlich), verschobenWegen: keinWerktag(gesetzlich) };
}
