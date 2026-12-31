import { type Tag, jahrVon, monatVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, prozent, summe } from "../gemeinsam/geld.ts";
import { ladeAbzugsgrenzen, ladeWissen } from "../gemeinsam/wissen.ts";
import { pruefeAbgang } from "./abgang.ts";
import type { Anlage, Ausgabe, Buchhaltung, Buchung, Firma } from "./format.ts";
import { alsKlaeren, pruefeMeldeangaben } from "../umsatzsteuer/meldeangaben.ts";
import { wechselhinweise } from "../umsatzsteuer/wechsel.ts";
import { abziehbareVorsteuer, abzugProzent, pruefeGemischt } from "./gemischt.ts";
import { kauftag, kleinBeimKauf, pruefeKaufstatus } from "./kaufstatus.ts";
import { frageNachSonderfaellen } from "./nachfragen.ts";
import { pruefeVorauszahlungen } from "./vorauszahlung.ts";

/** Kosten ohne abziehbare Vorsteuer. Nicht abziehbare Steuer auf der Rechnung gehört zu den Kosten (§ 9b EStG). */
export function kosten(firma: Firma, b: Ausgabe | Anlage, jahr: number): Cent {
  if (b.zahlbetrag !== null) return b.zahlbetrag;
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

/** Negative Teile ohne Rest: Nur mit denselben Tagen zählen beide sicher im selben Zeitraum. */
function pruefeNegativeTeile(buchungen: readonly Buchung[], fehler: string[]): void {
  const tage = (b: Ausgabe | Anlage): string => [b.rechnungsdatum, b.leistungsdatum, b.zahlungsdatum].join();
  const eingaenge = buchungen.filter((b) => b.art === "ausgabe" || b.art === "anlage");
  const rest = new Set(eingaenge.filter((b) => b.netto > 0).map(tage));
  for (const b of eingaenge) {
    if (b.art === "ausgabe" && b.negativerTeil && !rest.has(tage(b))) {
      fehler.push(`Buchung „${b.id}“: Zu welcher Rechnung gehört dieser negative Teil? Keine Ausgabe hat dieselben Tage. „rechnungsdatum“, „leistungsdatum“ und „zahlungsdatum“ müssen wie beim Rest der Rechnung sein. Ist es eine Gutschrift zu einer früheren Rechnung, gehört "korrektur": true in die Buchung.`);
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
  pruefeNegativeTeile(buchungen, fehler);
  if (fehler.length === 0) hinweise.push(...wechselhinweise(buchhaltung));
  pruefeGeschenke({ jahr, firma, buchungen }, fehler);
  pruefeGemischt({ jahr, firma, buchungen }, fehler, hinweise);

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
