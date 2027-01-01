/** Was als Nächstes zu tun ist, aus allen Dateien. */
import { type Cent, type Nachweisstand, type Tag, tagAlsText, tageZwischen } from "@steuern/rechenkern";
import type { Datei } from "./daten.ts";

export interface Aufgabe {
  datei: Datei;
  art: "voranmeldung" | "erklaerungen" | "abschluss" | "reparieren" | "klaeren" | "nachweis" | "anzeige" | "verstoss";
  /** klaeren: Angaben passen nicht zusammen, Fristen können falsch sein. vorbei: Frist verstrichen. pruefen: gebuchte Zahlung passt nicht. spaeter: Zeitraum läuft noch. */
  dringlichkeit: "reparieren" | "klaeren" | "vorbei" | "offen" | "spaeter" | "pruefen";
  titel: string;
  bis: Tag | null;
  zahlungCent: Cent | null;
  gebuchtCent: Cent | null;
  /** Schlüssel des Zeitraums, bei „voranmeldung“ in einer Buchungsdatei */
  zeitraum: string | null;
  /** Nur bei „nachweis“ */
  nachweisstand: Nachweisstand | null;
}

export interface Aufgaben {
  jetzt: Aufgabe[];
  /** Länger vorbei, oder es war nichts zu zahlen. Ob das erledigt ist, steht in keiner Datei, deshalb verdeckt es nicht die nächste Frist. */
  frueher: Aufgabe[];
}

/** So lange steht eine verstrichene Frist noch ganz oben. */
const FRISCH_TAGE = 31;
/** Was offen ist und was noch läuft, steht gemeinsam nach Datum. */
const RANG: Readonly<Record<Aufgabe["dringlichkeit"], number>> = { reparieren: 0, klaeren: 1, vorbei: 2, offen: 3, spaeter: 3, pruefen: 4 };

function ausDatei(datei: Datei, heute: Tag): Aufgabe[] {
  const nachFrist = (bis: Tag): "vorbei" | "offen" => (tageZwischen(heute, bis) < 0 ? "vorbei" : "offen");
  const leer = { datei, bis: null, zahlungCent: null, gebuchtCent: null, zeitraum: null, nachweisstand: null };
  if (datei.art === "kaputt") {
    return datei.jahrFehlt !== null ? [] : [{ ...leer, art: "reparieren", dringlichkeit: "reparieren", titel: `Datei „${datei.pfad}“ in Ordnung bringen` }];
  }
  if (datei.art === "holding") {
    const { fristen, umsatzsteuer } = datei.abschluss;
    return [
      ...umsatzsteuer.voranmeldungen.map((v): Aufgabe => ({ ...leer, art: "voranmeldung", dringlichkeit: nachFrist(v.frist), titel: `Umsatzsteuer-Voranmeldung ${v.zeitraum}`, bis: v.frist, zahlungCent: v.zahlungCent })),
      ...fristen.map((f): Aufgabe => ({ ...leer, art: "abschluss", dringlichkeit: nachFrist(f.bis), titel: f.was, bis: f.bis })),
    ];
  }
  if (datei.art === "anteilstausch") {
    const { buchwert, versaeumnis, naechste } = datei.ergebnis;
    if (buchwert.ergebnis === "nicht-moeglich") return [{ ...leer, art: "klaeren", dringlichkeit: "klaeren", titel: "Anteilstausch: Buchwert klären" }];
    const nachweis = (tag: Tag): string => `Nachweis zur Sperrfrist, Stichtag ${tagAlsText(tag)}`;
    return [
      ...[...(versaeumnis?.faelle ?? []), ...(versaeumnis?.weitere ?? [])].map((f): Aufgabe => ({ ...leer, art: "nachweis", nachweisstand: f.stand, dringlichkeit: "klaeren", titel: `${nachweis(f.stichtag)} ${f.stand === "verspaetet" ? "kam zu spät" : f.stand === "abgelehnt" ? "nicht anerkannt" : f.stand === "zu-frueh" ? "kam zu früh" : "fehlt"}`, bis: f.frist })),
      ...(naechste ? [{ ...leer, art: "nachweis" as const, nachweisstand: naechste.stand, dringlichkeit: heute <= naechste.stichtag ? "spaeter" as const : "offen" as const, titel: `${nachweis(naechste.stichtag)}${naechste.stand === "abgegeben" ? ", klären, ob noch nötig" : ""}`, bis: naechste.frist }] : []),
    ];
  }
  if (datei.art === "schenkung") {
    const { am, anzeige: { noetig, frist, beschenkter }, nachsteuer } = datei.ergebnis;
    const verstoesse = (nachsteuer?.anzeigen ?? []).map((a): Aufgabe => ({ ...leer, art: "verstoss", dringlichkeit: nachFrist(a.bis), titel: `${a.was}: beim Finanzamt anzeigen`, bis: a.bis }));
    if (!noetig || frist === null) return verstoesse;
    const anzeige = (titel: string, bis: Tag): Aufgabe => ({ ...leer, art: "anzeige", dringlichkeit: am > heute ? "spaeter" : nachFrist(bis), titel, bis });
    return beschenkter
      ? [...verstoesse, anzeige("Schenkung anzeigen, Frist für den Schenker", frist), anzeige("Schenkung anzeigen, Frist für den Beschenkten", beschenkter.frist)]
      : [...verstoesse, anzeige(`${datei.ergebnis.art === "schenkung" ? "Schenkung" : "Erbschaft"} beim Finanzamt anzeigen`, frist)];
  }
  const meldungen = datei.voranmeldungen.flatMap(({ stand, voranmeldung, zeitraum, gebuchtCent }): Aufgabe[] => {
    const titel = `Umsatzsteuer ${zeitraum.bezeichnung}`;
    const basis = { ...leer, art: "voranmeldung" as const, titel, zeitraum: zeitraum.schluessel, gebuchtCent };
    if (!voranmeldung) return [{ ...basis, dringlichkeit: heute > zeitraum.bis ? "reparieren" : "pruefen", titel: `${titel} lässt sich nicht berechnen` }];
    const mit = (dringlichkeit: Aufgabe["dringlichkeit"]): Aufgabe[] => [{ ...basis, dringlichkeit, bis: voranmeldung.frist?.faellig ?? null, zahlungCent: voranmeldung.vorauszahlungCent }];
    switch (stand) {
      case "zu-tun": return mit("offen");
      case "frist-vorbei":
      case "ohne-zahlung": return mit("vorbei");
      case "weicht-ab": return mit("pruefen");
      case "laeuft": return voranmeldung.abgabe.noetig ? mit("spaeter") : [];
      default: return [];
    }
  });
  if (datei.klaeren.length > 0) meldungen.unshift({ ...leer, art: "klaeren", dringlichkeit: "klaeren", titel: `Umsatzsteuer ${datei.jahr}: Angaben klären` });
  if (datei.fristErklaerungen === null) return meldungen;
  return [...meldungen, { ...leer, art: "erklaerungen", dringlichkeit: nachFrist(datei.fristErklaerungen), titel: `Steuererklärungen für ${datei.jahr}`, bis: datei.fristErklaerungen }];
}

export function aufgaben(dateien: readonly Datei[], heute: Tag): Aufgaben {
  const alle = dateien.flatMap((d) => ausDatei(d, heute))
    .sort((a, b) => RANG[a.dringlichkeit] - RANG[b.dringlichkeit] || ((a.bis ?? "") < (b.bis ?? "") ? -1 : (a.bis ?? "") > (b.bis ?? "") ? 1 : 0));
  const frueher = (a: Aufgabe): boolean => a.dringlichkeit === "vorbei" && a.bis !== null && (a.zahlungCent === 0 || tageZwischen(a.bis, heute) > FRISCH_TAGE);
  return { jetzt: alle.filter((a) => !frueher(a)), frueher: alle.filter(frueher) };
}
