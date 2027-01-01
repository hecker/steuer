import { type Anteilsergebnis, EIN_PROZENT, type Rate, type Wegzug, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";
import { rechnung } from "./ausgabe-holding.ts";

const betrag = (cent: number | null): string => (cent === null ? "offen" : alsText(cent));

function anteil(a: Anteilsergebnis): string[] {
  const kopf = `${a.gesellschaft}, ${String(a.anteil / EIN_PROZENT).replace(".", ",")} %`;
  if (!a.betroffen) return ["", `${kopf}: nicht betroffen`, a.grund];
  return [
    "", `${kopf}: betroffen`, a.grund,
    ...(a.wertCent === null ? ["Der Wert am Tag des Umzugs fehlt. Ohne ihn wird kein Gewinn gerechnet."] : [
      `Wert laut dir: ${a.wertGrundlage ?? "ohne Angabe"}`,
      ...tabelle(["Gewinn aus den Anteilen", ""], [
        ["Wert am Tag des Umzugs", alsText(a.wertCent)], ["Gezahlt dafür (Anschaffungskosten)", alsText(a.anschaffungskostenCent)], ["Gewinn", betrag(a.gewinnCent)],
        ["Davon steuerpflichtig (Teileinkünfteverfahren)", betrag(a.davonSteuerpflichtigCent)], ["Freibetrag", betrag(a.freibetragCent)], ["Zu versteuern", betrag(a.zuVersteuernCent)],
      ], [1]),
      `Ausschüttungen nach dem Umzug: ohne Nachteil bis zusammen ${betrag(a.ausschuettungsgrenzeCent)}`,
    ]),
  ];
}

function bemerkung(r: Rate): string {
  if (r.keinWerktag === null) return "";
  return r.nummer === 1 ? `verschoben, eigentlicher Tag: ${r.keinWerktag}` : `${r.keinWerktag}, zahl bis ${tagAlsText(r.sicherBis)}`;
}

export function wegzugText(w: Wegzug): string {
  const { steuer: s, rueckkehr: r } = w;
  return [
    `Umzug ins Ausland: ${w.name}`, `Letzter Tag in Deutschland: ${tagAlsText(w.letzterTag)}, neues Land: ${w.land}`, "",
    w.kurz, ...(w.steuerFehlt ? [w.steuerFehlt] : []),
    ...w.anteile.flatMap(anteil),
    ...(s ? rechnung(`Steuer ${w.jahr}${s.splitting ? ", Zusammenveranlagung" : ""}`, [
      ["Einkommen ohne die Anteile", s.einkommenOhneCent], ["Einkünfte nach dem Umzug, nur für den Steuersatz", s.auslandNachUmzugCent],
    ], [
      ["Einkommensteuer mit dem Gewinn", s.einkommensteuerMitCent], ["Einkommensteuer ohne den Gewinn", s.einkommensteuerOhneCent],
      ["Einkommensteuer auf die Anteile", s.einkommensteuerCent], ["Soli auf die Anteile", s.solidaritaetszuschlagCent], ["Zusammen", s.summeCent],
    ]) : []),
    "", `Einkommensteuererklärung ${w.jahr} abgeben bis ${tagAlsText(w.steuererklaerungBis)} (ohne Steuerberatung)`,
    ...liste("Wo es in der Erklärung steht:", w.eintragen),
    ...(w.raten.length > 0 ? ["", ...tabelle(["Rate", "Fällig", "Einkommensteuer", ""], w.raten.map((x) => [String(x.nummer), tagAlsText(x.faellig), betrag(x.betragCent), bemerkung(x)]), [0, 2])] : []),
    ...(r ? ["", `Rückkehr: Ziehst du bis ${tagAlsText(r.bis)} wieder nach Deutschland, kann die Steuer wegfallen. Auf Antrag kann das Finanzamt die Frist verlängern, höchstens bis ${tagAlsText(r.hoechstensBis)}. Darüber entscheidet es meist erst im letzten Jahr der Frist. Bis zur Rückkehr darfst du die Anteile nicht verkaufen, verschenken oder in einen Betrieb einlegen, und die Ausschüttungen dürfen zusammen nicht über ${r.ausschuettungProzent} % des Werts liegen. Sonst bleibt die Steuer ganz oder zum Teil bestehen.`] : []),
    ...liste("Was du tun musst:", w.pflichten),
    ...w.leitung.flatMap((l) => ["", `Geschäftsleitung ${l.gesellschaft}: ${l.urteil === "vorher-klaeren" ? "vorher klären" : "bleibt voraussichtlich"}`, l.text, ...l.folgen.map((f) => `- ${f}`)]),
    ...liste("Abkommen mit dem neuen Land, nur zum Nachschlagen:", w.abkommen),
    ...liste("Hinweise:", w.hinweise),
    ...liste("Offene Rechtsfragen:", w.offeneRechtsfragen),
    ...liste("Quellen:", w.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(w.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
