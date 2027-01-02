import { leseJson } from "../buchungen/json.ts";
import { Leser, istObjekt } from "../buchungen/lesen.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { DATEV_FORMAT, type DatevAngaben, KONTENRAHMEN, type Stapelquelle, type Zielkonto } from "./format.ts";

const FRAG = "Diese Angabe kommt von der Kanzlei.";

/** null steht in der Vorlage für „noch offen“. */
const da = (l: Leser, feld: string): boolean => l.hat(feld) && l.roh(feld) !== null;

/** Liest die Angaben der Kanzlei. Bei jedem Fehler wird abgebrochen. */
export function leseDatevangaben(json: string, jahr: number): DatevAngaben {
  const daten = leseJson(json);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei mit den Angaben der Kanzlei muss ein JSON-Objekt enthalten.");
  if (daten["format"] !== DATEV_FORMAT) throw new SteuernFehler(`Angaben der Kanzlei: Unbekanntes Format „${String(daten["format"])}“. Erwartet wird "format": "${DATEV_FORMAT}".`);
  const wissen = ladeWissen("datev", jahr);
  const fehler: string[] = [];
  const l = new Leser(daten, "Angaben der Kanzlei", fehler);
  l.roh("format");
  const zahl = (feld: string, min: string, max: string): number => {
    if (da(l, feld)) return l.ganzeZahl(feld, wissen.wert(min), wissen.wert(max));
    l.melde(`„${feld}“ fehlt. ${FRAG}`);
    return 0;
  };
  const beraternummer = zahl("beraternummer", "beraterMin", "beraterMax");
  const mandantennummer = zahl("mandantennummer", "mandantMin", "mandantMax");
  const sachkontenlaenge = zahl("sachkontenlaenge", "laengeMin", "laengeMax");
  if (!da(l, "kontenrahmen")) l.melde(`Welcher Kontenrahmen gilt? ${FRAG}`);
  const kontenrahmen = l.auswahl("kontenrahmen", KONTENRAHMEN);
  const roh = l.hat("konten") ? l.roh("konten") : null;
  if (!istObjekt(roh)) l.melde("„konten“ muss in geschweiften Klammern stehen.");
  const konten = new Map<string, Zielkonto>();
  for (const [eigenes, eintrag] of Object.entries(istObjekt(roh) ? roh : {})) {
    if (!istObjekt(eintrag)) {
      l.melde(`Konto „${eigenes}“ muss in geschweiften Klammern stehen.`);
      continue;
    }
    const k = new Leser(eintrag, `Konto „${eigenes}“`, fehler);
    k.textOderNull("name");
    // Leer wie in der Vorlage: fehlt noch. Ob das Konto gebraucht wird, zeigt erst der Stapel.
    if (!da(k, "konto") && !da(k, "automatik")) {
      k.unbekannteFelder();
      continue;
    }
    const konto = k.text("konto");
    // Fehlt die Angabe, fragt erst der Stapel danach, und nur bei Konten, die er braucht.
    const automatik = da(k, "automatik") ? k.jaNein("automatik", false) : null;
    k.unbekannteFelder();
    if (sachkontenlaenge > 0 && (!/^\d+$/.test(konto) || konto.length !== sachkontenlaenge || Number(konto) === 0)) {
      k.melde(`„konto“ muss genau ${sachkontenlaenge} Ziffern haben, wie „sachkontenlaenge“ sagt, mit Nullen am Anfang oder Ende wie bei der Kanzlei. Konten für einzelne Kunden oder Lieferanten gehen hier nicht.`);
      continue;
    }
    konten.set(eigenes, { konto, automatik });
  }
  l.unbekannteFelder();
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  return { beraternummer, mandantennummer, kontenrahmen, sachkontenlaenge, konten };
}

/** Vorlage für die Kanzlei: alle benutzten Konten, ohne Vorschlag für ihre Nummern */
export function datevVorlage(q: Stapelquelle): string {
  const benutzt = new Set(q.saetze.flatMap((s) => [s.soll, s.haben]));
  const konten = Object.fromEntries(q.konten.filter((k) => benutzt.has(k.konto)).map((k) => [k.konto, { name: k.name, konto: null, automatik: null }]));
  return `${JSON.stringify({ format: DATEV_FORMAT, beraternummer: null, mandantennummer: null, kontenrahmen: null, sachkontenlaenge: null, konten }, null, 2)}\n`;
}
