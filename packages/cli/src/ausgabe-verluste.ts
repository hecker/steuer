import { type Ruecktragsrechnung, VERLUSTSTEUERN, type Verluste, type Verlustvergleich, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const URTEIL: Record<Ruecktragsrechnung["mehrBringt"], string> = {
  ruecktrag: "Mit deinen Annahmen bringt der Rücktrag mehr.",
  verzicht: "Mit deinen Annahmen bringt der VERZICHT mehr.",
  gleich: "Mit deinen Annahmen bringen beide Wege gleich viel.",
  offen: "OFFEN: Bisher bringt der Rücktrag mindestens so viel. Beim Verzicht bleibt aber mehr Verlust für spätere Jahre übrig, die nicht in der Datei stehen.",
};
const STAND: Record<Verlustvergleich["ergebnis"], string> = { stimmt: "stimmt", fehlt: "FEHLT", "weicht-ab": "WEICHT AB", "ohne-bescheid": "KEIN BESCHEID", "nicht-geprueft": "nicht geprüft" };

const einzug = (zeilen: readonly string[]): string[] => zeilen.map((z) => `  ${z}`);

function ruecktrag(r: Ruecktragsrechnung): string[] {
  const { mitRuecktrag: a, mitVerzicht: b } = r;
  const zeile = (text: string, x: number, y: number): string[] => [text, alsText(x), alsText(y)];
  return [
    "", `Aus dem Verlust ${r.verlustjahr} von ${alsText(r.verlustCent)} kommen ${alsText(a.erstattungCent)} zurück (${VERLUSTSTEUERN[r.steuer]} und Soli):`,
    ...einzug(tabelle(["Jahr", "Verlust abgezogen", "Steuer bisher", "Steuer danach", "Kommt zurück"], r.jahre.map((j) => [String(j.jahr), ...[j.abzugCent, j.steuerVorherCent, j.steuerNachherCent, j.erstattungCent].map(alsText)]), [1, 2, 3, 4])),
    ...(r.soKommtDasGeld === null ? [] : [r.soKommtDasGeld]),
    "", "Rücktrag oder Verzicht:",
    ...einzug(tabelle(["", "Rücktrag", "Verzicht"], [
      zeile("Kommt aus den Vorjahren zurück", a.erstattungCent, b.erstattungCent),
      zeile(`Verlustvortrag am 31.12.${r.verlustjahr}`, a.vortragJahresendeCent, b.vortragJahresendeCent),
      ...a.spaeter.map((s, i) => zeile(`Spart ${s.jahr} nach deiner Annahme`, s.ersparnisCent, b.spaeter[i]?.ersparnisCent ?? 0)),
      zeile("Zusammen", a.summeCent, b.summeCent),
      zeile("Danach noch übriger Verlust", a.uebrigCent, b.uebrigCent),
    ], [1, 2])),
    URTEIL[r.mehrBringt],
    ...(r.gewerbesteuer ? ["", `Gewerbesteuer: kein Rücktrag. Verlustvortrag am 31.12.${r.verlustjahr}: ${alsText(r.gewerbesteuer.vortragJahresbeginnCent)} + ${alsText(r.gewerbesteuer.verlustCent)} = ${alsText(r.gewerbesteuer.vortragJahresendeCent)}`] : []),
  ];
}

export function verlusteText(v: Verluste): string {
  return [
    `Verluste: ${v.name}`,
    ...v.warnungen.flatMap((w) => ["", `ACHTUNG: ${w}`]),
    ...(v.ruecktrag ? ruecktrag(v.ruecktrag) : []),
    ...(v.vergleich.length > 0 ? [
      "", "Verlust laut Bescheid und in der Erklärung des nächsten Jahres:",
      ...einzug(tabelle(["Zum", "Steuer", "Bescheid vom", "Laut Bescheid", "Erklärt", ""], v.vergleich.map((x) => [
        `31.12.${x.zumEnde}`, `${VERLUSTSTEUERN[x.steuer]}${x.person === null ? "" : `, ${x.person}`}`, x.bescheidVom ? tagAlsText(x.bescheidVom) : "fehlt",
        x.festgestelltCent === null ? "fehlt" : alsText(x.festgestelltCent), x.erklaertCent === null ? "offen" : alsText(x.erklaertCent), STAND[x.ergebnis],
      ]), [3, 4])),
    ] : []),
    ...liste("Rechenweg:", v.rechenweg),
    ...liste("Hinweise:", v.hinweise),
    ...liste("Quellen:", v.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(v.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
