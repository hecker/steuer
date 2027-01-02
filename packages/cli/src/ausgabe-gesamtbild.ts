import { type Gesamtbild, type Pflicht, type Steuerpflichtiger, type Steuersumme, type Teilsumme, ZAHLUNGSARTEN, alsText, tagAlsText } from "@steuern/rechenkern";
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

/** Ein Widerspruch betrifft beide Seiten. Er steht einmal mit beiden Namen da. */
function offenePunkte(offen: Steuersumme["offen"]): string[] {
  const nach = new Map<string, string[]>();
  for (const o of offen) nach.set(o.grund, [...(nach.get(o.grund) ?? []), `${o.akte}, ${o.steuer}`]);
  return [...nach].map(([grund, wer]) => `${wer.join("; ")}: ${grund}`);
}

/** Jeder Betrag kommt aus seinem eigenen Befehl. Solange etwas offen ist, heißt nichts „Summe“. */
function steuern(s: Steuersumme, jahr: number, person: string): string[] {
  const summe = (name: string, t: Teilsumme): string[] => [name, t.summeCent === null ? "bisher" : "Summe", alsText(t.bisherCent)];
  return [
    "", `STEUERN ${jahr}, zusammengezählt aus den einzelnen Befehlen`,
    ...(s.zeilen.length === 0 ? ["Noch keine gerechnet."] : tabelle(["Wer", "Steuer", "Betrag"], [
      ...s.zeilen.map((z) => [z.akte, z.steuer, alsText(z.betragCent)]), summe(`${person} zusammen`, s.person), ...(s.zeilen.some((z) => z.gruppe === "firmen") || s.offen.some((o) => o.gruppe === "firmen") ? [summe("Firmen zusammen", s.firmen), summe("Alles zusammen", s.gesamt)] : []),
    ], [2])),
    ...(s.zeilen.length > 0 && s.grenze !== null ? [s.grenze] : []),
    ...liste("Noch offen, deshalb gibt es keine Summe:", offenePunkte(s.offen)),
    ...(s.offen.some((o) => /passt nicht zusammen|geht das nicht auf/.test(o.grund)) ? ["", "Passt etwas nicht zusammen: Trag nach, was fehlt, oder nenn die andere Seite im Text der Buchungen. Ist der Unterschied richtig, erklär ihn mit Betrag und Grund unter „erklaerungen“, siehe docs/aktendatei.md."] : []),
    ...liste("Von dir erklärt. Den Grund prüft das Programm nicht:", s.erklaert),
    ...(s.zeilen.length === 0 ? [] : [
      ...liste("Vorläufig:", s.vorlaeufig),
      ...liste("Gut zu wissen:", [...s.hinweise, "Das ist die Steuer des ganzen Jahres, nicht was du noch zahlen musst. Lohnsteuer, Vorauszahlungen und einbehaltene Steuer sind darauf schon gezahlt.", "Umsatzsteuer, Lohnsteuer für Angestellte und Steuern wie die Grunderwerbsteuer stehen nicht darin."]),
    ]),
  ];
}

const geldfluesse = (g: Gesamtbild): string[] => (g.geldfluesse.length === 0 ? [] : [
  "", `Geld zwischen dir, deinen Betrieben und Firmen ${g.jahr}, Beträge wie auf dem Kontoauszug:`,
  ...tabelle(["Von", "An", "Was", "Betrag", "Für die Steuer"], g.geldfluesse.map((f) => [f.von, f.an, `${ZAHLUNGSARTEN[f.art]}${f.anzahl > 1 ? ` (${f.anzahl} Mal)` : ""}`, alsText(f.summeCent), f.folge]), [3]),
]);

/** Anteile sind in millionstel Prozent gespeichert. */
const prozent = (anteil: number): string => `${String(anteil / 1_000_000).replace(".", ",")} %`;

export function gesamtbildText(g: Gesamtbild): string {
  return [
    `Gesamtbild ${g.jahr} für ${g.person}, Stand ${tagAlsText(g.heute)}`,
    ...liste("Wem gehört was:", g.beteiligungen.map((b) => `${b.von}: ${prozent(b.anteil)} an ${b.an}`)),
    ...liste("Darlehen:", g.darlehen.map((d) => `${d.von} an ${d.an}, ${d.zinsen ? "mit Zinsen" : "ohne Zinsen"}`)),
    ...liste("Bitte klären. Bis dahin kann hier etwas fehlen oder falsch sein:", klaeren(g.klaeren)),
    ...g.steuerpflichtige.flatMap(steuerpflichtiger),
    ...geldfluesse(g),
    ...steuern(g.steuern, g.jahr, g.person),
    ...liste("Hier nicht geprüft. Trifft es zu, fehlen dafür Fristen:", g.ungeprueft.map((u) => `${u.was}${u.skills.length === 0 ? "" : `. Skills: ${u.skills.join(", ")}`}`)),
    ...liste("Wo sich zwei Dinge berühren. Das sind Hinweise, keine Prüfung:", g.beruehrungen.map((b) => `${b.text} [${b.grundlage}]${b.skill ? ` Skill: ${b.skill}` : ""}`)),
    "", "Ob etwas erledigt ist, steht nur in den Akten. Alle einzelnen Tage und den Kalender zeigt „pnpm steuern uebersicht“.",
    `Quellen: ${g.quellen.length} amtliche Fundstellen mit Link, in --json unter „quellen“.`,
    ...nichtUnterstuetzt(g.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
