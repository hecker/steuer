import { type Pruefungsergebnis, SteuernFehler, PRUEFUNG_VORLAGEN, type Pruefungsvorlage, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const frist = (f: { ende: string; tageNoch: number; vorbei: boolean }): string => `bis ${tagAlsText(f.ende)}${f.vorbei ? ", ist vorbei" : f.tageNoch === 0 ? ", das ist heute" : `, noch ${f.tageNoch} ${f.tageNoch === 1 ? "Tag" : "Tage"}`}`;

export function pruefungText(p: Pruefungsergebnis): string {
  const { anfrage: a, aussenpruefung: u, berichtigung: b } = p;
  const da = (Object.keys(PRUEFUNG_VORLAGEN) as Pruefungsvorlage[]).filter((v) => p.vorlagen[v].text !== null);
  return [
    `Nachfragen und Prüfung: ${p.name}, Stand ${tagAlsText(p.heute)}`,
    ...(a ? [
      "", `NACHFRAGE: ${a.frist ? `Antwort ${frist(a.frist)}` : "keine Frist genannt"}`,
      ...liste("Noch ohne Antwort:", a.offeneFragen), ...liste("Rechenweg:", a.rechenweg), ...liste("Dazu:", a.hinweise),
    ] : []),
    ...(u ? [
      "", `AUSSENPRÜFUNG: Beginn ${tagAlsText(u.beginn)}`,
      `Einspruch gegen die Prüfungsanordnung: ${frist(u.einspruch)}`,
      ...(u.mitwirkung ? [
        `Mitwirkungsverlangen: ${u.mitwirkung.erfuelltAm ? `erfüllt am ${tagAlsText(u.mitwirkung.erfuelltAm)}, Frist war ${tagAlsText(u.mitwirkung.ende)}` : `erfüllen ${frist(u.mitwirkung)}`}`,
        `Mitwirkungsverzögerungsgeld bis jetzt: ${alsText(u.mitwirkung.verzoegerungsgeldCent)}, höchstens ${alsText(u.mitwirkung.hoechstensCent)}`,
      ] : []),
      ...liste("Rechenweg:", u.rechenweg), ...liste("Dazu:", u.hinweise),
    ] : []),
    ...(b ? [
      "", `BERICHTIGUNG: ${b.steuer} ${b.jahr}`, b.grund,
      `Normale Frist des Finanzamts für dieses Jahr: bis ${tagAlsText(b.festsetzungBis)}`,
      ...liste("Rechenweg:", b.rechenweg), ...liste("Dazu:", b.hinweise),
    ] : []),
    ...(p.aufbewahrung.length > 0 ? [
      "", "AUFBEWAHRUNG", "",
      ...tabelle(["Unterlage", "Art", "darf weg ab"], p.aufbewahrung.map((x) => [x.was, x.bezeichnung, x.entbehrlichAb === null ? "noch nicht, etwas ist offen" : `${tagAlsText(x.entbehrlichAb)}${x.darfWeg ? " (erreicht)" : ""}`]), []),
      ...p.aufbewahrung.flatMap((x) => liste(`${x.was}:`, x.rechenweg)),
    ] : []),
    ...(p.verfahrenOffen ? ["", "VERFAHRENSDOKUMENTATION", p.verfahrenOffen.length === 0 ? "Alle Fragen sind beantwortet." : "Die Vorlage hat noch Lücken.", ...liste("Noch offen:", p.verfahrenOffen)] : []),
    ...(da.length > 0 ? liste("Vorlagen, derselbe Befehl mit --vorlage:", da.map((v) => `${v}: ${PRUEFUNG_VORLAGEN[v]}`)) : []),
    ...liste("Hinweise:", p.hinweise),
    ...liste("Quellen:", p.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(p.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}

export function pruefungsvorlageText(p: Pruefungsergebnis, name: Pruefungsvorlage): string {
  const { text, grund } = p.vorlagen[name];
  if (text === null) throw new SteuernFehler(`${PRUEFUNG_VORLAGEN[name]}: Dafür gibt es hier keine Vorlage. ${grund}`);
  const strich = "-".repeat(60);
  return [
    "Vorlage, nur verwenden, wenn jeder Satz stimmt. Die eckigen Klammern füllst du selbst aus.",
    ...(name === "verfahrensdokumentation" ? ["Sie bleibt bei deinen Unterlagen. Das Finanzamt bekommt sie nur, wenn es danach fragt."] : []),
    ...(name === "anzeige" ? ["Hast du Zweifel, ob der Fehler ein Versehen war, sende nichts und hol dir zuerst fachliche Hilfe."] : []),
    "", strich, text, strich, ...SCHLUSS, "",
  ].join("\n");
}
