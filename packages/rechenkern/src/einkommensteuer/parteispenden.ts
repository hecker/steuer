import { type Cent, alsText, prozent } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import type { Einkommensteuerangaben } from "./format.ts";
import { auf } from "./runden.ts";

/** Spenden und Beiträge an Parteien und Wählervereinigungen, in vollen Euro. Bei einer gemeinsamen Erklärung für beide zusammen. */
export interface EstParteispenden {
  parteienCent: Cent;
  waehlervereinigungenCent: Cent;
  /** Ermäßigung nach § 34g EStG, wenn die Steuer dafür reicht. Parteien und Wählervereinigungen haben je einen eigenen Höchstbetrag. */
  ermaessigungParteienCent: Cent;
  ermaessigungWaehlervereinigungenCent: Cent;
  /** Sonderausgabe nach § 10b Abs. 2 EStG, nur für Parteien und nur, was über die Ermäßigung hinausgeht */
  sonderausgabenCent: Cent;
  /** Bringt nichts mehr und geht auch nicht in andere Jahre über */
  ohneWirkungCent: Cent;
}

/**
 * Zuerst die Ermäßigung, dann der Abzug. Ein Wahlrecht gibt es nicht (§ 10b Abs. 2 Satz 2 EStG).
 * `ganzAlsAbzug` ist die Gegenprobe für den Fall, dass die Steuer für die Ermäßigung nicht reicht: Dann ist offen, für welchen Teil sie „gewährt“ ist.
 */
export function parteispenden(a: Einkommensteuerangaben, w: Wissen, ganzAlsAbzug = false): EstParteispenden | null {
  if (a.parteispenden === null) return null;
  const personen = a.personen.length;
  const parteienCent = auf(a.parteispenden.parteien);
  const waehlervereinigungenCent = auf(a.parteispenden.waehlervereinigungen);
  const satz = w.wert("parteienErmaessigungAnteil");
  const hoechstens = w.wert("parteienErmaessigungHoechstens") * personen;
  const ermaessigung = (cent: Cent): Cent => Math.min(auf(prozent(cent, satz)), hoechstens);
  // Ausgaben, die der Höchstbetrag der Ermäßigung abdeckt
  const abgedeckt = hoechstens * 100 / satz;
  const ueber = (cent: Cent): Cent => Math.max(0, cent - abgedeckt);
  const sonderausgabenCent = Math.min(ganzAlsAbzug ? parteienCent : ueber(parteienCent), w.wert("parteienAbzugHoechstens") * personen);
  return {
    parteienCent, waehlervereinigungenCent,
    ermaessigungParteienCent: ermaessigung(parteienCent), ermaessigungWaehlervereinigungenCent: ermaessigung(waehlervereinigungenCent),
    sonderausgabenCent, ohneWirkungCent: Math.max(0, ueber(parteienCent) - sonderausgabenCent) + ueber(waehlervereinigungenCent),
  };
}

export const ermaessigungParteispenden = (p: EstParteispenden | null): Cent => (p ? p.ermaessigungParteienCent + p.ermaessigungWaehlervereinigungenCent : 0);

export function parteispendenRechenweg(p: EstParteispenden | null, gewaehrt: Cent, w: Wissen): string[] {
  if (p === null) return [];
  const satz = w.wert("parteienErmaessigungAnteil");
  const teile = ([["Parteien", p.parteienCent, p.ermaessigungParteienCent], ["Wählervereinigungen", p.waehlervereinigungenCent, p.ermaessigungWaehlervereinigungenCent]] as const).filter(([, c]) => c > 0);
  if (teile.length === 0) return [];
  return [
    `Spenden und Beiträge an ${teile.map(([t, c, e]) => `${t} ${alsText(c)}: ${satz} % bis zum Höchstbetrag ergeben ${alsText(e)}`).join(". An ")}. Von der Steuer gehen ${alsText(gewaehrt)} ab (§ 34g EStG).`,
    ...(p.sonderausgabenCent > 0 ? [`Parteispenden über diesem Höchstbetrag zählen als Sonderausgaben: ${alsText(p.sonderausgabenCent)} (§ 10b Abs. 2 EStG).`] : []),
  ];
}

export function parteispendenHinweise(p: EstParteispenden | null, gewaehrt: Cent, mitBetrieb: boolean): string[] {
  if (p === null || p.parteienCent + p.waehlervereinigungenCent === 0) return [];
  const soll = ermaessigungParteispenden(p);
  return [
    `Nachweis: Heb die Bestätigungen auf, bis ein Jahr nach dem Bescheid vorbei ist, und schick sie nur, wenn das Finanzamt danach fragt (§ 50 Abs. 8 EStDV).${p.waehlervereinigungenCent > 0 ? " Für eine Wählervereinigung brauchst du immer ihre Bestätigung, auch bei kleinen Beträgen." : ""}`,
    ...(p.ohneWirkungCent > 0 ? [`${alsText(p.ohneWirkungCent)} deiner Spenden und Beiträge an Parteien oder Wählervereinigungen liegen über den Höchstbeträgen. Sie senken die Steuer nicht und gehen auch nicht in andere Jahre über.`] : []),
    ...(gewaehrt < soll ? [`Die Steuer ist zu niedrig für die ganze Ermäßigung für Parteispenden und Wählervereinigungen. ${alsText(soll - gewaehrt)} verfallen.`] : []),
    ...(mitBetrieb ? ["Spenden und Beiträge an Parteien sind keine Betriebsausgaben (§ 4 Abs. 6 EStG). In der Buchungsdatei dürfen sie nicht als Ausgabe stehen. Das prüft das Programm nicht."] : []),
  ];
}
