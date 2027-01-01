import { type Abgabepruefung, type Abgabepunkt, type Schaetzung, schaetzungText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt } from "./ausgabe.ts";

const TITEL: readonly [Abgabepunkt["art"], string][] = [
  ["zeitraum", "Zeitraum:"], ["schaetzung", "Geschätzt, der Beleg fehlt noch:"], ["frage", "Offene Fragen:"],
  ["klaeren", "Angaben, die nicht zusammenpassen:"], ["angabe", "Fehlt noch:"], ["konto", "Konto:"],
];
const gruppen = (punkte: readonly Abgabepunkt[]): string[] => TITEL.flatMap(([art, titel]) => liste(titel, punkte.filter((p) => p.art === art).map((p) => p.text)));

export function abgabeText(a: Abgabepruefung): string {
  const n = a.offen.length;
  return [
    `Prüfung vor der Abgabe: ${a.was}`, "",
    a.bereit ? "JA: In den geprüften Dateien ist nichts mehr offen." : `NEIN, noch nicht abgeben: ${n === 1 ? "1 Punkt ist" : `${n} Punkte sind`} offen.`,
    ...(a.bereit ? ["Das heißt nicht, dass alles stimmt. Vergleiche die Zahlen selbst, bevor du sendest."] : []),
    ...(a.frist ? [`Frist: ${a.frist.text}`] : []),
    ...gruppen(a.offen),
    ...(a.spaeter.length > 0 ? liste("Erst für spätere Zeiträume offen, hält diese Abgabe nicht auf:", a.spaeter.map((p) => p.text)) : []),
    ...liste("Geprüft:", [...a.geprueft, ...(a.ohneAuszug === null ? [] : [`Kein Kontoauszug geprüft. Grund: ${a.ohneAuszug}`])]),
    ...liste("Hinweise:", a.hinweise),
    // Nur wer eine Schätzung offen hat, braucht die Regeln dazu. Bei --json stehen sie immer.
    ...(a.offen.some((p) => p.art === "schaetzung") ? [
      ...liste("Was das Gesetz sagt:", a.regeln.map((r) => `${r.text} (${r.fundstelle})`)),
      ...liste("Nicht amtlich geklärt:", a.offeneRechtsfragen),
    ] : []),
    "", "Regeln und Quellen dazu stehen in docs/abgabe.md.",
    ...nichtUnterstuetzt(a.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}

/** Steht über jeder Ausgabe, in die eine Schätzung einging. `bis`: letzter Tag des Zeitraums, falls nur ein Teil des Jahres gezeigt wird. */
export function schaetzungswarnung(schaetzungen: readonly (Schaetzung & { datei: string })[], bis: string | null): { vorlaeufig: boolean; text: string } {
  const spaeter = (s: Schaetzung): boolean => bis !== null && s.ab !== null && s.ab > bis;
  const [jetzt, danach] = [schaetzungen.filter((s) => !spaeter(s)), schaetzungen.filter(spaeter)];
  const punkte = (l: typeof schaetzungen): string[] => l.map((s) => `- ${schaetzungText(s, s.datei)}`);
  return {
    vorlaeufig: jetzt.length > 0,
    text: [
      ...(jetzt.length > 0 ? [`VORLÄUFIG, NICHT ABGEBEN: ${jetzt.length === 1 ? "1 Angabe ist" : `${jetzt.length} Angaben sind`} geschätzt.`, ...punkte(jetzt), "Was noch fehlt, zeigt „pnpm steuern abgabe“.", ""] : []),
      ...(danach.length > 0 ? [`Geschätzt erst nach dem ${tagAlsText(bis ?? "")}, für diese Meldung ohne Folgen:`, ...punkte(danach), ""] : []),
    ].join("\n") + (schaetzungen.length > 0 ? "\n" : ""),
  };
}
