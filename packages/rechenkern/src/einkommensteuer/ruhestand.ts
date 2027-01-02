import type { AnlageR } from "../anlage-r/anlage-r.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import { jahrVon } from "../gemeinsam/datum.ts";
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
    // Gekürzt wird nur wegen eines Jobs in diesem Jahr ohne Rentenversicherungspflicht (§ 10 Abs. 3 Satz 3 EStG, BMF zu Vorsorgeaufwendungen, Rz. 62 und 65 bis 68).
    // Pension und Betriebsrente selbst zählen nicht. Ein Arbeitnehmeranteil zeigt, dass der Job versichert war.
    const { arbeitnehmeranteil, gesetzlicheRente, versorgungswerk, basisrente } = p.altersvorsorge;
    if (!lohn.nurVersorgung && arbeitnehmeranteil === 0 && gesetzlicheRente + versorgungswerk + basisrente > 0) fehler.push(`${p.name}: Neben Pension oder Betriebsrente gibt es Lohn aus einem Job ohne eigenen Anteil zur Rentenversicherung und dazu selbst gezahlte Beiträge zur Altersvorsorge. Der Höchstbetrag dafür kann dann niedriger sein (§ 10 Abs. 3 Satz 3 EStG). Das wird nicht unterstützt. Steht bei Nr. 23 der Lohnsteuerbescheinigung ein Betrag, trag ihn als „arbeitnehmeranteil“ ein. Sonst bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.`);
  }
  // Beiträge zur Rentenversicherung sprechen für einen Job, auch wenn der Lohn ganz steuerfrei war und auf keiner Bescheinigung als Brutto steht.
  const job = lohn !== null && (!lohn.nurVersorgung || p.altersvorsorge.arbeitnehmeranteil + p.altersvorsorge.arbeitgeberanteil > 0);
  if (p.aktivrenteUnbeantwortet && job) fehler.push(`${p.name}: „aktivrente“ fehlt. Ab 2026 kann ein Teil des Lohns steuerfrei sein, wenn du nach der Regelaltersgrenze weiterarbeitest (§ 3 Nr. 21 EStG). War das so, trag true ein, sonst false. Die Lohnabrechnung zeigt es.`);
  if (rente === null) return;
  const { krankenCent: kranken, pflegeCent: pflege, erstattetCent: erstattet, zuschussCent: zuschuss } = rente.vorsorge;
  const k = p.krankenversicherung;
  if (k.art === "privat" && kranken + pflege + erstattet > 0) fehler.push(`${p.name}: Von der Rente gehen Beiträge zur gesetzlichen Kranken- oder Pflegeversicherung ab, „krankenversicherung“ steht aber auf „privat“. Ein Wechsel im Jahr wird nicht unterstützt. Bei einer gesetzlichen Versicherung gehört „gesetzlich“ hinein.`);
  if (k.art === "arbeitnehmer" && zuschuss > 0) fehler.push(`${p.name}: Die Rentenversicherung zahlt einen Zuschuss zur Krankenversicherung, obwohl der Arbeitgeber die Beiträge abführt. Zahlst du sie in Wirklichkeit selbst an die Kasse, trag „gesetzlich“ ein. Die Mischung wird nicht unterstützt. Dann bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.`);
  if (k.krankengeld && zuschuss > 0) fehler.push(`${p.name}: Krankengeld und ein Zuschuss der Rentenversicherung zusammen werden nicht unterstützt. Mit einer vollen Rente im ganzen Jahr gibt es keinen Anspruch auf Krankengeld, dann ist „krankengeld“ false. Kommen Beiträge aus einem Job vor der Rente dazu, bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.`);
  const eigene = auf(k.beitraege) - ab(k.erstattet) - ab(k.zuschuss);
  const eigenePflege = auf(p.pflegeversicherung.beitraege) - ab(p.pflegeversicherung.erstattet) - ab(p.pflegeversicherung.zuschuss);
  if (eigene + eigenePflege + rentenvorsorge(rente) < 0 || zuschuss > eigene + auf(kranken)) fehler.push(`${p.name}: Der Zuschuss zur Krankenversicherung (${alsText(zuschuss)}) oder die Erstattung ist höher als die Beiträge. Wer seine Krankenversicherung selbst zahlt, trägt die Beiträge in der Einkommensteuerdatei ein. Ein echter Überhang wird nicht unterstützt (§ 10 Abs. 4b EStG).`);
  const vomTraeger = rente.renten.some((r) => r.art === "gesetzlich") && kranken + zuschuss > 0;
  if (vomTraeger && !p.krankheitskostenAnspruch) fehler.push(`${p.name}: Die Rentenversicherung zahlt zur Krankenversicherung steuerfrei dazu. Dann ist „krankheitskostenAnspruch“ true (§ 10 Abs. 4 Satz 2 und § 3 Nr. 14 EStG).`);
}

/**
 * In Monaten mit voller Rente oder Pension gibt es kein Krankengeld, auch nicht aus einem Job daneben. Für Beiträge aus einem Job davor bleibt es
 * bei der Kürzung (BMF zu Vorsorgeaufwendungen, Rz. 103, 104, 106 und 108). Ob es eine volle Rente ist und aus welchen Monaten die Beiträge sind, steht in keiner Datei.
 */
export const krankengeldHinweise = (anlagen: readonly Personenanlagen[], jahr: number): string[] => anlagen.flatMap(({ person: p, rente, lohn }) => {
  const { krankengeld, beitraege, art } = p.krankenversicherung;
  const renten = rente?.renten.filter((r) => r.art !== "basisrente") ?? [];
  if (art === "privat" || beitraege === 0 || (renten.length === 0 && !lohn?.versorgung)) return [];
  const beginnt = renten.some((r) => jahrVon(r.beginn) === jahr) || lohn?.versorgungBeginntImJahr === true;
  const regel = "Für Beiträge aus Monaten mit voller Alters- oder Erwerbsminderungsrente oder Pension gehört false hinein, auch mit einem Job daneben. Für Beiträge aus einem Job vor dem Beginn bleibt es true.";
  if (beginnt && (krankengeld || (lohn !== null && !lohn.nurVersorgung))) return [`${p.name}: Prüf „krankengeld“, dort steht ${krankengeld}. ${regel} Hattest du ${jahr} beides, einen Job vor dem Beginn und einen daneben, kann das Programm die Beiträge nicht trennen. Dann ist das Ergebnis mit true und mit false ungenau. Bitte an eine Steuerberatung oder einen Lohnsteuerhilfeverein wenden.`];
  return krankengeld ? [`${p.name}: Prüf „krankengeld“, dort steht true. ${regel} true passt auch zu einer Teilrente mit Job oder zu einem Job neben einer Witwenrente oder Betriebsrente.`] : [];
});

/**
 * Wer nur wegen der Einkünfte eine Erklärung abgeben muss. Ohne Lohn zählt der Gesamtbetrag der Einkünfte (§ 56 EStDV), mit Lohn zählen
 * die Einkünfte daneben (§ 46 Abs. 2 Nr. 1 EStG). Beides ohne Kapitalerträge: In den Tarif kommen sie nur auf Antrag, vorher zählen sie nicht
 * (§ 2 Abs. 5b, § 32d Abs. 6 EStG).
 */
export function pflichtMitRente(anlagen: readonly Personenanlagen[], gesamtbetrag: Cent, neben: Cent, w: Wissen): string[] {
  if (anlagen.every((p) => p.rente === null)) return [];
  const mitLohn = anlagen.some((p) => p.lohn !== null);
  const grenze = mitLohn ? w.wert("pflichtGrenze") : w.wert("grundfreibetrag") * anlagen.length;
  const betrag = mitLohn ? neben : gesamtbetrag;
  const was = `${mitLohn ? "Die Einkünfte neben dem Lohn" : "Der Gesamtbetrag der Einkünfte"}${anlagen.some((p) => p.kapital !== null) ? " ohne Kapitalerträge" : ""}`;
  const stelle = mitLohn ? "§ 46 Abs. 2 Nr. 1 EStG" : "§ 56 EStDV";
  const verb = mitLohn ? "liegen" : "liegt";
  return [betrag > grenze
    ? `Die Erklärung ist Pflicht: ${was} ${verb} mit ${alsText(betrag)} über ${alsText(grenze)} (${stelle}).`
    : `${was} ${verb} mit ${alsText(betrag)} nicht über ${alsText(grenze)} (${stelle}). Allein daraus folgt keine Pflicht zur Erklärung. Fordert das Finanzamt dich auf oder gibt es einen anderen Grund, musst du sie trotzdem abgeben.`];
}
