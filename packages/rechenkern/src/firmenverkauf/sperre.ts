/** Verkauft die Holding eingebrachte Anteile in der Sperrfrist, zahlt der Gründer rückwirkend (§ 22 Abs. 2 UmwStG). Gerechnet wird in „anteilstausch“. */
import { type Tauschergebnis, berechneAnteilstausch } from "../anteilstausch/anteilstausch.ts";
import { ANTEILSTAUSCH_FORMAT } from "../anteilstausch/format.ts";
import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { weitergeltenderTarif } from "../einkommensteuer/tarif.ts";
import { type Tag, jahrVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, leseBetrag } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import { abgerundet, vomHundert } from "../holding/steuern.ts";
import type { Holdingangaben, Verkaufsangaben } from "./format.ts";

export interface Sperrfristpruefung {
  gruender: string;
  eingebrachtAm: Tag;
  /** Letzter Tag der Sperrfrist */
  ende: Tag;
  verletzt: boolean;
  /** Ab hier sicher frei */
  sicherFreiAb: Tag;
  abgelaufeneJahre: number;
  einbringungsgewinnCent: Cent;
  steuerpflichtigCent: Cent;
  /** Jahr, für das der Gründer nachzahlt */
  jahr: number;
  /** Rechenbeispiel mit dem höchsten Steuersatz, ohne Zinsen und Kirchensteuer. Nicht die echte Steuer. */
  beispielsteuerCent: Cent;
  hinweise: string[];
}

const DATEI = "Anteilstauschdatei";
const VORHER = "Klär zuerst mit „pnpm steuern anteilstausch“, was offen ist.";

/** Der Verkauf kommt als Schritt in die Datei. Spätere Schritte ändern an ihm nichts und bleiben weg. */
function mitVerkauf(inhalt: string, v: Verkaufsangaben, h: Holdingangaben): string {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten) || daten["format"] !== ANTEILSTAUSCH_FORMAT) throw new SteuernFehler(`--anlage muss die ${DATEI} sein („format“: "${ANTEILSTAUSCH_FORMAT}"). Sie steht in docs/anteilstauschdatei.md.`);
  for (const [feld, hier] of [["gesellschaft", v.gesellschaft], ["holding", h.name]] as const) {
    if (daten[feld] !== hier) throw new SteuernFehler(`Die ${DATEI} gehört zu „${String(daten[feld])}“, die Verkaufsdatei zu „${hier}“. Beide Namen müssen gleich sein.`);
  }
  const alle: unknown[] = Array.isArray(daten["schritte"]) ? daten["schritte"] : [];
  const spaeter = (s: unknown): boolean => istObjekt(s) && typeof s["am"] === "string" && s["am"] > v.uebergang;
  const derVerkauf = (s: unknown): boolean => istObjekt(s) && s["art"] === "verkauf-gesellschaft" && s["am"] === v.uebergang;
  const schonDa = alle.filter(derVerkauf);
  if (schonDa.length > 1 || schonDa.some((s) => istObjekt(s) && (typeof s["nennbetrag"] !== "string" || leseBetrag(s["nennbetrag"]) !== h.davonEingebracht))) {
    throw new SteuernFehler(`In der ${DATEI} steht für den ${tagAlsText(v.uebergang)} schon ein Verkauf mit einem anderen Nennbetrag als „davonEingebracht“. Bitte klären, was stimmt.`);
  }
  const nennbetrag = `${Math.trunc(h.davonEingebracht / 100)},${String(h.davonEingebracht % 100).padStart(2, "0")}`;
  return JSON.stringify({ ...daten, schritte: [...alle.filter((s) => !spaeter(s) && !derVerkauf(s)), { art: "verkauf-gesellschaft", am: v.uebergang, nennbetrag }] });
}

/** Was die Rechnung unsicher macht. Dann gibt es keine. */
function pruefe(t: Tauschergebnis): void {
  const gruende = [
    ...(t.buchwert.ergebnis === "nicht-moeglich" || t.buchwert.ergebnis === "nur-zum-teil" ? ["Die Einbringung war nach den Angaben nicht oder nur zum Teil zum Buchwert möglich."] : []),
    ...(t.versaeumnis ? ["Ein jährlicher Nachweis fehlt oder kam zu spät. Dann können die Anteile schon früher als verkauft gelten."] : []),
  ];
  if (gruende.length > 0) throw new SteuernFehler([...gruende, `${VORHER} Der Verkauf wird bis dahin nicht gerechnet.`].map((g) => `${DATEI}: ${g}`));
}

export function pruefeSperrfrist(inhalt: string, v: Verkaufsangaben, h: Holdingangaben, heute: Tag, wissen: Wissen): Sperrfristpruefung {
  const t = berechneAnteilstausch(mitVerkauf(inhalt, v, h), heute);
  pruefe(t);
  const schritt = t.schritte.find((s) => s.art === "verkauf-gesellschaft" && s.am === v.uebergang);
  if (!schritt || !t.sperrfrist || schritt.urteil === "vorher-klaeren") throw new SteuernFehler(`${DATEI}: Ob der Verkauf die Sperrfrist verletzt, ist nicht eindeutig. ${schritt ? `${schritt.grund} ` : ""}${VORHER}`);
  const verletzt = schritt.urteil === "schaedlich";
  if (verletzt && !schritt.gewinn) throw new SteuernFehler(`${DATEI}: Der Verkauf verletzt die Sperrfrist, aber „gemeinerWert“ fehlt oder passt nicht. Ohne den Wert am Tag der Einbringung fehlt die Steuer des Gründers, und das Ergebnis wäre zu gut.`);
  const steuerpflichtigCent = schritt.gewinn?.steuerpflichtigCent ?? 0;
  const steuer = vomHundert(steuerpflichtigCent, wissen.wert("hoechststeuersatz"));
  return {
    gruender: t.gruender, eingebrachtAm: t.uebergang, ende: t.sperrfrist.ende, verletzt, sicherFreiAb: t.sperrfrist.sicherFreiAb,
    abgelaufeneJahre: schritt.gewinn?.abgelaufeneJahre ?? 0, einbringungsgewinnCent: schritt.gewinn?.gewinnCent ?? 0, steuerpflichtigCent, jahr: jahrVon(t.uebergang),
    beispielsteuerCent: steuer + abgerundet(steuer, wissen.wert("soliSatz"), 1),
    hinweise: [
      ...(t.buchwert.ergebnis === "offen" ? ["Ob die Einbringung zum Buchwert gilt, ist nach der Anteilstauschdatei noch offen. Die Rechnung geht davon aus."] : []),
      ...(verletzt ? schritt.folgen.filter((f) => !f.startsWith("Dazu kommt der normale Verkaufsgewinn")) : schritt.folgen),
      ...(verletzt ? [
        ...weitergeltenderTarif(jahrVon(t.uebergang)).hinweise,
        "Hat der Gründer die Steuer bezahlt und das Finanzamt das bescheinigt, kann die Holding ihre Anschaffungskosten auf Antrag erhöhen (§ 22 Abs. 5, § 23 Abs. 2 Satz 3 UmwStG). Ihre eigene Steuer auf den Verkauf sinkt dann. Das rechnet das Programm nicht.",
        ...(t.nennbetragCent === h.davonEingebracht ? [] : ["Für alle anderen eingebrachten Anteile läuft die Sperrfrist weiter, und der jährliche Nachweis bleibt Pflicht."]),
      ] : []),
    ],
  };
}
