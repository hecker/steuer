import type { AnlageR } from "../anlage-r/anlage-r.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import { alsText } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import type { Personenanlagen } from "./anlagen.ts";
import { ab, auf } from "./runden.ts";

/** Beiträge, die der Rententräger einbehält, abzüglich Erstattung und steuerfreiem Zuschuss. Ohne Krankengeld, deshalb ohne Kürzung (BMF zu Vorsorgeaufwendungen, Rz. 107 und 108). */
export const rentenvorsorge = (r: AnlageR | null): Cent => (r === null ? 0 : auf(r.vorsorge.krankenCent) + auf(r.vorsorge.pflegeCent) - ab(r.vorsorge.erstattetCent) - ab(r.vorsorge.zuschussCent));

/** Widersprüche zwischen Rente, Pension und den übrigen Angaben einer Person */
export function pruefeRuhestand({ person: p, rente, lohn }: Pick<Personenanlagen, "person" | "rente" | "lohn">, fehler: string[]): void {
  if (lohn?.versorgung) {
    if (p.geboren === null) fehler.push(`${p.name}: Mit Pension oder Betriebsrente fehlt „geboren“, der Geburtstag. Davon hängt der Altersentlastungsbetrag ab (§ 24a EStG).`);
    // Der Höchstbetrag kann dann gekürzt sein (§ 10 Abs. 3 Satz 3 EStG). Für Menschen im Ruhestand ist das nicht amtlich erklärt.
    if (Object.values(p.altersvorsorge).some((x) => x > 0)) fehler.push(`${p.name}: Pension oder Betriebsrente und eigene Beiträge zur Altersvorsorge im selben Jahr. Ob der Höchstbetrag dafür gekürzt wird, hängt vom Einzelfall ab (§ 10 Abs. 3 Satz 3 EStG). Das wird nicht unterstützt. Bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.`);
  }
  if (rente === null) return;
  const { krankenCent: kranken, pflegeCent: pflege, erstattetCent: erstattet, zuschussCent: zuschuss } = rente.vorsorge;
  const k = p.krankenversicherung;
  if (k.art === "privat" && kranken + pflege + erstattet > 0) fehler.push(`${p.name}: Von der Rente gehen Beiträge zur gesetzlichen Kranken- oder Pflegeversicherung ab, „krankenversicherung“ steht aber auf „privat“. Ein Wechsel im Jahr wird nicht unterstützt. Bei einer gesetzlichen Versicherung gehört „gesetzlich“ hinein.`);
  if (k.art === "arbeitnehmer" && zuschuss > 0) fehler.push(`${p.name}: Die Rentenversicherung zahlt einen Zuschuss zur Krankenversicherung, obwohl der Arbeitgeber die Beiträge abführt. Diese Mischung wird nicht unterstützt. Bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.`);
  if (k.krankengeld && zuschuss > 0) fehler.push(`${p.name}: Krankengeld und ein Zuschuss der Rentenversicherung zusammen werden nicht unterstützt. Mit einer vollen Rente gibt es keinen Anspruch auf Krankengeld, dann ist „krankengeld“ false.`);
  const eigene = auf(k.beitraege) - ab(k.erstattet) - ab(k.zuschuss);
  const eigenePflege = auf(p.pflegeversicherung.beitraege) - ab(p.pflegeversicherung.erstattet) - ab(p.pflegeversicherung.zuschuss);
  if (eigene + eigenePflege + rentenvorsorge(rente) < 0 || zuschuss > eigene + auf(kranken)) fehler.push(`${p.name}: Der Zuschuss zur Krankenversicherung (${alsText(zuschuss)}) oder die Erstattung ist höher als die Beiträge. Wer seine Krankenversicherung selbst zahlt, trägt die Beiträge in der Einkommensteuerdatei ein. Ein echter Überhang wird nicht unterstützt (§ 10 Abs. 4b EStG).`);
  const vomTraeger = rente.renten.some((r) => r.art === "gesetzlich") && kranken + zuschuss > 0;
  if (vomTraeger && !p.krankheitskostenAnspruch) fehler.push(`${p.name}: Die Rentenversicherung zahlt zur Krankenversicherung steuerfrei dazu. Dann ist „krankheitskostenAnspruch“ true (§ 10 Abs. 4 Satz 2 und § 3 Nr. 14 EStG).`);
}

/**
 * Wer nur wegen der Einkünfte eine Erklärung abgeben muss. Ohne Lohn zählt der Gesamtbetrag der Einkünfte (§ 56 EStDV), mit Lohn zählen
 * die Einkünfte daneben (§ 46 Abs. 2 Nr. 1 EStG).
 */
export function pflichtMitRente(anlagen: readonly Personenanlagen[], gesamtbetrag: Cent, neben: Cent, w: Wissen): string[] {
  if (anlagen.every((p) => p.rente === null)) return [];
  const mitLohn = anlagen.some((p) => p.lohn !== null);
  const grenze = mitLohn ? w.wert("pflichtGrenze") : w.wert("grundfreibetrag") * anlagen.length;
  const betrag = mitLohn ? neben : gesamtbetrag;
  const was = mitLohn ? "Die Einkünfte neben dem Lohn" : "Der Gesamtbetrag der Einkünfte";
  const stelle = mitLohn ? "§ 46 Abs. 2 Nr. 1 EStG" : "§ 56 EStDV";
  const verb = mitLohn ? "liegen" : "liegt";
  return [betrag > grenze
    ? `Die Erklärung ist Pflicht: ${was} ${verb} mit ${alsText(betrag)} über ${alsText(grenze)} (${stelle}).`
    : `${was} ${verb} mit ${alsText(betrag)} nicht über ${alsText(grenze)} (${stelle}). Allein daraus folgt keine Pflicht zur Erklärung. Fordert das Finanzamt dich auf oder gibt es einen anderen Grund, musst du sie trotzdem abgeben.`];
}
