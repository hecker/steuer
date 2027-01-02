import { type Gesamtbild, type Pflicht, type Steuerpflichtiger, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

/** Derselbe Satz gilt oft für mehrere Zeilen. Er steht nur einmal da. */
function gebuendelt(pflichten: readonly Pflicht[], texte: (p: Pflicht) => readonly string[]): string[] {
  const nach = new Map<string, string[]>();
  for (const p of pflichten) for (const t of texte(p)) nach.set(t, [...(nach.get(t) ?? []), p.was]);
  return [...nach].map(([text, fuer]) => `${text} (${fuer.join("; ")})`);
}

/** Betrifft ein Satz mehrere Akten, steht er einmal mit allen Namen da. */
function klaeren(punkte: Gesamtbild["klaeren"]): string[] {
  const nach = new Map<string, string[]>();
  for (const { akte, text } of punkte) nach.set(text, [...(nach.get(text) ?? []), ...(akte === null ? [] : [akte])]);
  return [...nach].map(([text, akten]) => `${akten.length === 0 ? "" : `${akten.join(", ")}: `}${text}`);
}

const anleitung = (p: Pflicht): string => (p.skill === null ? "kein Skill, siehe unten" : p.skill);

function steuerpflichtiger(s: Steuerpflichtiger): string[] {
  const zuTun = s.pflichten.filter((p) => p.lage !== "nicht-noetig" && p.lage !== "erledigt" && p.lage !== "verstrichen");
  const fertig = s.pflichten.filter((p) => p.lage === "erledigt" || p.lage === "verstrichen");
  const unnoetig = s.pflichten.filter((p) => p.lage === "nicht-noetig");
  const betriebe = s.akten.slice(1);
  return [
    "", `${s.name.toUpperCase()}${betriebe.length > 0 ? ` mit ${betriebe.join(" und ")}` : ""}`, s.steuernummer, ...s.hinweise,
    ...(zuTun.length === 0 ? ["Zu tun: nach den Akten nichts."] : tabelle(["Bis", "Was", "Stand", "Skill"], zuTun.map((p) => [p.bis ? tagAlsText(p.bis) : "kein Tag bekannt", `${betriebe.includes(p.akte) ? `${p.akte}: ` : ""}${p.was}${p.freiwillig ? " (keine Pflicht)" : ""}`, p.stand, anleitung(p)]), [])),
    ...liste("Diese Dateien fehlen noch:", gebuendelt(zuTun, (p) => p.fehlt)),
    ...liste("Das kann das Programm hier nicht:", gebuendelt(zuTun, (p) => (p.gehtNicht === null ? [] : [p.gehtNicht]))),
    // Diese Zeilen kennt nur das Gesamtbild. Ihre Kennung steht sonst nirgends.
    ...liste("Schon erledigt? Dann trag die Kennung mit dem Tag in der Akte unter „erledigt“ ein:", zuTun.filter((p) => p.lage === "unbekannt" && p.kennungen.length > 0).map((p) => `${p.kennungen.join(", ")} (Akte von ${p.akte})`)),
    ...(fertig.length === 0 ? [] : ["", `Erledigt oder vorbei: ${fertig.map((p) => `${p.was}, ${p.stand}`).join("; ")}`]),
    ...(unnoetig.length === 0 ? [] : ["", `Nicht nötig laut Akte: ${unnoetig.map((p) => `${p.akte}: ${p.was}, ${p.stand}`).join("; ")}`]),
  ];
}

/** Anteile sind in millionstel Prozent gespeichert. */
const prozent = (anteil: number): string => `${String(anteil / 1_000_000).replace(".", ",")} %`;

export function gesamtbildText(g: Gesamtbild): string {
  return [
    `Gesamtbild ${g.jahr} für ${g.person}, Stand ${tagAlsText(g.heute)}`,
    ...liste("Wem gehört was:", g.beteiligungen.map((b) => `${b.von}: ${prozent(b.anteil)} an ${b.an}`)),
    ...liste("Darlehen:", g.darlehen.map((d) => `${d.von} an ${d.an}, ${d.zinsen ? "mit Zinsen" : "ohne Zinsen"}`)),
    ...liste("Bitte klären. Bis dahin kann hier etwas fehlen oder falsch sein:", klaeren(g.klaeren)),
    ...g.steuerpflichtige.flatMap(steuerpflichtiger),
    ...liste("Hier nicht geprüft. Trifft es zu, fehlen dafür Fristen:", g.ungeprueft.map((u) => `${u.was}${u.skills.length === 0 ? "" : `. Skills: ${u.skills.join(", ")}`}`)),
    ...liste("Wo sich zwei Dinge berühren. Das sind Hinweise, keine Prüfung:", g.beruehrungen.map((b) => `${b.text} [${b.grundlage}]${b.skill ? ` Skill: ${b.skill}` : ""}`)),
    "", "Ob etwas erledigt ist, steht nur in den Akten. Alle einzelnen Tage und den Kalender zeigt „pnpm steuern uebersicht“.",
    `Quellen: ${g.quellen.length} amtliche Fundstellen mit Link, in --json unter „quellen“.`,
    ...nichtUnterstuetzt(g.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
