import { type Tag, jahrVon, monatVon, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil as anteilVon, prozent, summe } from "../gemeinsam/geld.ts";
import { ladeAbzugsgrenzen, ladeWissen } from "../gemeinsam/wissen.ts";
import { pruefeAbgang } from "./abgang.ts";
import type { Anlage, Ausgabe, Buchhaltung, Buchung, Firma } from "./format.ts";
import { alsKlaeren, pruefeMeldeangaben } from "../umsatzsteuer/meldeangaben.ts";
import { wechselhinweise } from "../umsatzsteuer/wechsel.ts";
import { pruefeArbeitszimmer } from "../arbeitszimmer/pruefung.ts";
import { pruefeBereich } from "./bereich.ts";
import { pruefeFahrzeuge } from "../fahrzeug/pruefung.ts";
import { abziehbareVorsteuer, abzugProzent, pruefeGemischt } from "./gemischt.ts";
import { kauftag, kleinBeimKauf, pruefeKaufstatus } from "./kaufstatus.ts";
import { frageNachSonderfaellen } from "./nachfragen.ts";
import { pruefeVorauszahlungen } from "./vorauszahlung.ts";

/** Kosten ohne abziehbare Vorsteuer. Nicht abziehbare Steuer auf der Rechnung gehört zu den Kosten (§ 9b EStG). */
export function kosten(firma: Firma, b: Ausgabe | Anlage, jahr: number): Cent {
  if (b.zahlbetrag !== null) return b.zahlbetrag;
  // Vom Arbeitszimmer zählt nur der Anteil nach Fläche und Tagen, auch beim Bruttobetrag.
  if (b.art === "ausgabe" && b.arbeitszimmer && b.vorsteuerAnteil) return anteilVon(b.netto + b.steuer, b.vorsteuerAnteil.zaehler, b.vorsteuerAnteil.nenner) - abziehbareVorsteuer(firma, b);
  const gesamt = b.netto + b.steuer - abziehbareVorsteuer(firma, b);
  if (b.art === "anlage" || !b.gemischteNutzung) return gesamt;
  const anteil = abzugProzent(b, jahr);
  if (anteil === 100) return gesamt;
  // Der private Teil fällt mit seiner Umsatzsteuer weg, die Steuer auf den betrieblichen Teil ist Vorsteuer.
  return prozent(abziehbareVorsteuer(firma, b) === 0 ? gesamt : b.netto, anteil);
}

function daten(b: Buchung): Tag[] {
  if ("rechnungsdatum" in b) {
    const verkauf = b.art === "anlage" && b.abgang?.art === "verkauf" ? b.abgang : null;
    const abgang = b.art === "anlage" && b.abgang ? [b.abgang.datum, verkauf?.rechnungsdatum, verkauf?.zahlungsdatum].filter((t) => typeof t === "string") : [];
    return [b.rechnungsdatum, b.leistungsdatum, ...(b.zahlungsdatum ? [b.zahlungsdatum] : []), ...abgang];
  }
  return "zahlungsdatum" in b ? [b.zahlungsdatum] : [];
}

/** Hinweise auf ein vertipptes Anschaffungsjahr. Sonst fiele die Abschreibung ohne Meldung weg. */
function pruefeAnschaffung(b: Anlage, jahr: number): string[] {
  const kauf = jahrVon(b.leistungsdatum);
  const hinweise: string[] = [];
  const andere = [b.rechnungsdatum, ...(b.zahlungsdatum ? [b.zahlungsdatum] : [])].map(jahrVon);
  if (andere.some((j) => Math.abs(j - kauf) > 1)) {
    hinweise.push(`Buchung „${b.id}“: Das Anschaffungsjahr ${kauf} („leistungsdatum“) liegt mehr als ein Jahr neben Rechnung oder Zahlung. Bitte prüfen.`);
  }
  const ende = b.abschreibung === "linear" ? kauf * 12 + monatVon(b.leistungsdatum) - 1 + (b.nutzungsdauerJahre ?? 0) * 12 : (kauf + 1) * 12;
  if (ende <= jahr * 12 && !b.abgang) {
    hinweise.push(`Buchung „${b.id}“: Angeschafft ${kauf} und vor ${jahr} schon voll abgeschrieben. ${jahr} zählt keine Abschreibung mehr. Stimmt das Anschaffungsjahr?`);
  }
  return hinweise;
}

/** Hier zählen die Kosten in der EÜR nicht oder nur zum Teil. */
const BEGRENZT: ReadonlySet<string> = new Set(["bewirtung", "geschenke", "nichtAbziehbar"]);

/** Felder, die beim negativen Teil anders sind als bei `r`. Nur mit gleicher Behandlung stimmen Vorsteuer und Kosten. */
function unterschiede(firma: Firma, teil: Ausgabe, r: Ausgabe): string[] {
  const ohneSteuer = [teil, r].some((b) => b.steuerfall === "ohne-umsatzsteuer");
  return [
    ...(kleinBeimKauf(firma, teil) !== kleinBeimKauf(firma, r) ? ["„kaufAlsKleinunternehmer“"] : []),
    ...(!(kleinBeimKauf(firma, teil) && kleinBeimKauf(firma, r)) && !ohneSteuer && teil.vorsteuerabzug !== r.vorsteuerabzug ? ["„vorsteuerabzug“"] : []),
    ...(teil.kategorie !== r.kategorie && (BEGRENZT.has(teil.kategorie) || BEGRENZT.has(r.kategorie)) ? ["„kategorie“"] : []),
    ...(teil.gemischteNutzung?.betrieblichProzent !== r.gemischteNutzung?.betrieblichProzent ? ["„gemischteNutzung“"] : []),
    ...((teil.bereich ?? null) !== (r.bereich ?? null) ? ["„bereich“"] : []),
    ...((teil.privatauto ?? null) !== (r.privatauto ?? null) ? ["„privatauto“"] : []),
    ...((teil.privatauto || r.privatauto) && teil.fahrzeug !== r.fahrzeug ? ["„fahrzeug“"] : []),
    ...(JSON.stringify(teil.arbeitszimmer ?? null) !== JSON.stringify(r.arbeitszimmer ?? null) ? ["„arbeitszimmer“"] : []),
    ...(teil.wiederkehrend?.gehoertZuJahr !== r.wiederkehrend?.gehoertZuJahr || teil.wiederkehrend?.faelligkeit !== r.wiederkehrend?.faelligkeit ? ["„wiederkehrend“"] : []),
  ];
}

/** Ein negativer Teil und die Ausgaben, von denen er abgehen kann. `anders`: Felder, wegen denen andere Ausgaben der Rechnung ausscheiden. */
interface Zuordnung {
  teil: Ausgabe;
  rest: Ausgabe[];
  anders: string[];
}

const nenne = (l: readonly Buchung[]): string => l.map((b) => `„${b.id}“`).join(", ");
const GUTSCHRIFT = 'Ist es eine Gutschrift zu einer früheren Rechnung, gehört "korrektur": true in die Buchung.';

/** Sucht den Rest der Rechnung: dieselben Tage, dieselbe Behandlung. `beleg` entscheidet, wenn mehrere in Frage kommen. Ein Text ist die Frage, wenn es keinen gibt. */
function ordneZu(firma: Firma, teil: Ausgabe, eingaenge: readonly (Ausgabe | Anlage)[]): Zuordnung | string {
  const amTag = eingaenge.filter((r) => r.netto > 0 && r.rechnungsdatum === teil.rechnungsdatum && r.leistungsdatum === teil.leistungsdatum && r.zahlungsdatum === teil.zahlungsdatum);
  if (amTag.length === 0) {
    return `Zu welcher Rechnung gehört dieser negative Teil? Keine Ausgabe hat dieselben Tage. „rechnungsdatum“, „leistungsdatum“ und „zahlungsdatum“ müssen wie beim Rest der Rechnung sein. ${GUTSCHRIFT}`;
  }
  const mitBeleg = teil.beleg === null ? [] : amTag.filter((r) => r.beleg === teil.beleg);
  const sicher = mitBeleg.length > 0;
  const alle = sicher ? mitBeleg : teil.beleg === null ? amTag : amTag.filter((r) => r.beleg === null);
  if (alle.length === 0) {
    return `Zu welcher Rechnung gehört dieser negative Teil? Ausgaben mit denselben Tagen haben einen anderen „beleg“. Fehlt der Rest der Rechnung? Alle Teile einer Rechnung brauchen denselben „beleg“. ${GUTSCHRIFT}`;
  }
  const ausweg = sicher ? "" : " Gehören sie zu verschiedenen Rechnungen, trag bei allen Teilen einer Rechnung denselben „beleg“ ein.";
  const geraete = alle.filter((r) => r.art === "anlage");
  // Der Rabatt mindert die Anschaffungskosten (§ 255 Abs. 1 Satz 3 HGB) und damit die Abschreibung, nicht sofort die Kosten.
  if (geraete.length > 0) return `Ein negativer Teil zu einem Anlagegut (${nenne(geraete)}) wird nicht unterstützt. Ist es ein Rabatt auf das Gerät, zieh ihn dort vom Anschaffungspreis ab und lass diese Buchung weg.${ausweg}`;
  const ausgaben = alle.filter((r) => r.art === "ausgabe");
  const rest = ausgaben.filter((r) => unterschiede(firma, teil, r).length === 0);
  const anders = [...new Set(ausgaben.flatMap((r) => unterschiede(firma, teil, r)))];
  // Mit gleichem Beleg darf ein Teil der Rechnung anders sein. Sonst ist unklar, welche Ausgabe gemeint ist.
  if (rest.length === 0 || (!sicher && anders.length > 0)) return `${anders.join(" und ")} ist hier anders als beim Rest der Rechnung (${nenne(ausgaben)}). Was gilt? Trag bei beiden dasselbe ein.${ausweg}`;
  return { teil, rest, anders };
}

const brutto = (l: readonly Ausgabe[]): Cent => summe(l.map((b) => b.netto + b.steuer));

/** Alle negativen Teile, die sich mit `z` einen Rest teilen, auch über andere Teile hinweg. */
function verbunden(z: Zuordnung, alle: readonly Zuordnung[]): Zuordnung[] {
  const gruppe = new Set([z]);
  const rest = new Set(z.rest);
  for (let vorher = 0; vorher !== gruppe.size;) {
    vorher = gruppe.size;
    for (const x of alle) {
      if (!gruppe.has(x) && x.rest.some((r) => rest.has(r))) {
        gruppe.add(x);
        for (const r of x.rest) rest.add(r);
      }
    }
  }
  return [...gruppe];
}

/** Ein negativer Teil braucht den Rest seiner Rechnung, und zusammen darf nichts Negatives herauskommen. */
function pruefeNegativeTeile(firma: Firma, buchungen: readonly Buchung[], fehler: string[], hinweise: string[]): void {
  const eingaenge = buchungen.filter((b) => b.art === "ausgabe" || b.art === "anlage");
  const zuordnungen: Zuordnung[] = [];
  for (const b of eingaenge) {
    if (b.art !== "ausgabe" || !b.negativerTeil) continue;
    const z = ordneZu(firma, b, eingaenge);
    if (typeof z === "string") fehler.push(`Buchung „${b.id}“: ${z}`);
    else zuordnungen.push(z);
  }
  for (const z of zuordnungen) {
    const ort = `Buchung „${z.teil.id}“`;
    const nurHier = zuordnungen.filter((x) => x.rest.every((r) => z.rest.includes(r)));
    const zuGross = [nurHier, verbunden(z, zuordnungen)].map((g) => ({ teile: g.map((x) => x.teil), rest: [...new Set(g.flatMap((x) => x.rest))] })).find((g) => -brutto(g.teile) > brutto(g.rest));
    if (zuGross) {
      const { teile, rest } = zuGross;
      fehler.push(`${ort}: ${teile.length > 1 ? `Die negativen Teile (${nenne(teile)}) sind zusammen` : "Der negative Teil ist"} mit ${alsText(-brutto(teile))} größer als der Rest der Rechnung (${nenne(rest)}) mit ${alsText(brutto(rest))}.${z.anders.length > 0 ? ` Andere Teile der Rechnung zählen nicht mit, weil dort ${z.anders.join(" und ")} anders ist. Stimmt das?` : ""} Fehlt ein Teil der Rechnung? ${GUTSCHRIFT}`);
    } else {
      hinweise.push(`${ort}: Negativer Teil. Er gehört zur Rechnung vom ${tagAlsText(z.teil.rechnungsdatum)} und zählt zusammen mit ${nenne(z.rest)}. Eine spätere Gutschrift braucht stattdessen "korrektur": true und den Tag der Änderung.`);
    }
  }
}

/** Prüft Regeln, die mehrere Angaben zugleich betreffen. Bricht bei Fehlern ab. `klaeren` steht auch in den Hinweisen. */
export function pruefeZusammenhang(buchhaltung: Buchhaltung): { hinweise: string[]; klaeren: string[] } {
  const { jahr, firma, buchungen } = buchhaltung;
  const fehler: string[] = [];
  const hinweise: string[] = [];

  for (const b of buchungen) {
    const ort = `Buchung „${b.id}“`;
    const tage = daten(b);
    if (tage.some((t) => jahrVon(t) > jahr + 1)) fehler.push(`${ort}: Ein Datum liegt nach ${jahr + 1}. Bitte prüfen.`);
    if (b.art !== "anlage" && tage.some((t) => jahrVon(t) < jahr - 5)) fehler.push(`${ort}: Ein Datum liegt vor ${jahr - 5}. Bitte prüfen.`);
    const fuerDiesesJahr = b.art === "umsatzsteuer" && b.fuer.startsWith(`${jahr}-`);
    if (b.art !== "anlage" && !fuerDiesesJahr && tage.length > 0 && tage.every((t) => jahrVon(t) !== jahr)) {
      hinweise.push(`${ort}: Kein Datum liegt in ${jahr}. Gehört die Buchung in diese Datei?`);
    }
    if (b.art === "anlage") {
      hinweise.push(...pruefeAnschaffung(b, jahr), ...frageNachSonderfaellen(b));
      pruefeAbgang(firma, b, jahr, fehler, hinweise);
    }
    if ("korrektur" in b && b.korrektur) {
      hinweise.push(`${ort}: Korrektur. Das Leistungsdatum muss der Tag der Änderung sein, nicht der Tag der ursprünglichen Leistung.${b.rechnungBezahlt ? " Die Rechnung war schon bezahlt, deshalb zählt die Umsatzsteuer erst am Tag der Rückzahlung." : ""}`);
      if (b.rechnungBezahlt !== false && b.zahlungsdatum && b.zahlungsdatum < b.leistungsdatum) {
        hinweise.push(`${ort}: Bitte prüfen: Das Geld floss laut „zahlungsdatum“ zurück, bevor sich der Betrag geändert hat. Gemeint ist der Tag der Rückzahlung oder Verrechnung, nicht der Tag, an dem die Rechnung bezahlt wurde.`);
      }
    }
  }

  pruefeKaufstatus(firma, buchungen.filter((b) => b.art === "anlage"), jahr, fehler, hinweise);
  if (firma.umsatzsteuer === "kleinunternehmer") pruefeKleinunternehmer({ jahr, firma, buchungen }, fehler, hinweise);
  else {
    for (const b of buchungen) {
      if (b.art === "einnahme" && b.steuerfall === "kleinunternehmer") {
        fehler.push(`Buchung „${b.id}“: Der Steuerfall „kleinunternehmer“ passt nicht zur Firma. Ein Wechsel während des Jahres wird nicht unterstützt.`);
      }
    }
  }
  pruefeVorauszahlungen(firma, buchungen, jahr, fehler, hinweise);
  pruefeNegativeTeile(firma, buchungen, fehler, hinweise);
  if (fehler.length === 0) hinweise.push(...wechselhinweise(buchhaltung));
  pruefeGeschenke({ jahr, firma, buchungen }, fehler);
  pruefeGemischt({ jahr, firma, buchungen }, fehler, hinweise);
  pruefeFahrzeuge(buchhaltung, fehler, hinweise);
  pruefeArbeitszimmer(buchhaltung, fehler, hinweise);
  pruefeBereich(buchhaltung, fehler, hinweise);

  const melden = pruefeMeldeangaben(buchhaltung);
  fehler.push(...melden.fehler);

  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const klaeren = alsKlaeren([...melden.unentscheidbar, ...melden.klaeren]);
  return { hinweise: [...klaeren, ...hinweise, ...melden.hinweise], klaeren };
}

function pruefeKleinunternehmer({ jahr, firma, buchungen }: Buchhaltung, fehler: string[], hinweise: string[]): void {
  const wissen = ladeWissen("umsatzsteuer", jahr);
  const grenzeVorjahr = wissen.wert("kleinunternehmerVorjahr");
  const imGruendungsjahr = firma.gruendung !== null && jahrVon(firma.gruendung) === jahr;

  if (firma.voranmeldung === "befreit") {
    fehler.push("firma: Für Kleinunternehmer bei „voranmeldung“ bitte „quartal“ eintragen (oder „monat“, wenn das Finanzamt es verlangt). Ob eine Meldung nötig ist, steht dann im Ergebnis.");
  }
  if (!imGruendungsjahr) {
    if (firma.gesamtumsatzVorjahr === null) {
      fehler.push("firma: Für Kleinunternehmer ist „gesamtumsatzVorjahr“ nötig, im Gründungsjahr stattdessen „gruendung“.");
    } else if (firma.gesamtumsatzVorjahr > grenzeVorjahr) {
      fehler.push(`firma: Der Gesamtumsatz des Vorjahres liegt über ${alsText(grenzeVorjahr)}. Die Kleinunternehmerregelung gilt ${jahr} nicht.`);
    }
  }

  for (const b of buchungen) {
    const ort = `Buchung „${b.id}“`;
    if (b.art === "einnahme" && b.steuerfall !== "kleinunternehmer" && b.steuerfall !== "kein-umsatz") {
      fehler.push(`${ort}: Der Steuerfall „${b.steuerfall}“ wird für Kleinunternehmer nicht unterstützt.`);
    }
    const frueher = (b.art === "ausgabe" || b.art === "anlage") && b.kaufAlsKleinunternehmer === null && (b.korrektur || jahrVon(kauftag(b)) < jahr) ? " Warst du beim Kauf noch keiner, trag „kaufAlsKleinunternehmer“: false ein." : "";
    const alsKlein = (b.art === "ausgabe" || b.art === "anlage") && kleinBeimKauf(firma, b);
    if (alsKlein && b.steuerfall.startsWith("eu-erwerb")) {
      fehler.push(`${ort}: Innergemeinschaftliche Erwerbe von Kleinunternehmern (Erwerbsschwelle) werden nicht unterstützt.${frueher}`);
    }
    if (alsKlein && b.art === "anlage" && b.steuerfall.startsWith("13b")) {
      fehler.push(`${ort}: Anlagegüter mit § 13b-Steuer werden für Kleinunternehmer nicht unterstützt.${frueher}`);
    }
  }

  const umsatz = summe(
    buchungen.flatMap((b) =>
      b.art === "einnahme" && b.steuerfall === "kleinunternehmer" && b.zahlungsdatum && jahrVon(b.zahlungsdatum) === jahr ? [b.netto] : [],
    ),
  );
  const grenze = imGruendungsjahr ? grenzeVorjahr : wissen.wert("kleinunternehmerLaufend");
  if (umsatz > grenze) {
    fehler.push(`Die Einnahmen ${jahr} von ${alsText(umsatz)} überschreiten die Kleinunternehmergrenze von ${alsText(grenze)}. Der Wechsel zur Regelbesteuerung wird nicht unterstützt.`);
  } else if (umsatz > grenzeVorjahr) {
    hinweise.push(`Die Einnahmen liegen über ${alsText(grenzeVorjahr)}. Ab ${jahr + 1} gilt die Kleinunternehmerregelung nicht mehr.`);
  }
}

function pruefeGeschenke({ jahr, firma, buchungen }: Buchhaltung, fehler: string[]): void {
  const grenze = ladeAbzugsgrenzen(jahr).wert("geschenkGrenze");
  const jeEmpfaenger = new Map<string, Cent>();
  for (const b of buchungen) {
    if (b.art !== "ausgabe" || b.kategorie !== "geschenke" || jahrVon(b.leistungsdatum) !== jahr) continue;
    const name = (b.empfaenger ?? "").toLowerCase();
    jeEmpfaenger.set(name, (jeEmpfaenger.get(name) ?? 0) + kosten(firma, b, jahr));
  }
  for (const [name, wert] of jeEmpfaenger) {
    if (wert > grenze) {
      fehler.push(`Geschenke an „${name}“ kosten ${jahr} zusammen ${alsText(wert)} und damit mehr als ${alsText(grenze)}. Nicht abziehbare Geschenke werden nicht unterstützt.`);
    }
  }
}
