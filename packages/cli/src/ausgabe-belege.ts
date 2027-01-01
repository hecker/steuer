import { alsText, tagAlsText } from "@steuern/rechenkern";
import { kurz, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";
import type { Ablageergebnis, Belegverbindung } from "./belege.ts";
import { saeubere } from "./konto/text.ts";

const MAX_ZEILEN = 50;
const gekuerzt = (zeilen: readonly string[]): string[] => (zeilen.length > MAX_ZEILEN ? [...zeilen.slice(0, MAX_ZEILEN), `… und ${zeilen.length - MAX_ZEILEN} weitere, alle mit --json`] : [...zeilen]);
/** Dateinamen stammen oft von Fremden. Steuerzeichen könnten die Anzeige verfälschen. */
const name = (text: string): string => saeubere(text, 300);
const anzahl = (n: number, eins: string, viele: string): string => `${n} ${n === 1 ? eins : viele}`;

export function ablageText(a: Ablageergebnis): string {
  const neu = a.neu.length;
  const kopf = a.aufgenommen
    ? neu === 0 ? "Nichts Neues aufgenommen." : `${anzahl(neu, "Beleg", "Belege")} aufgenommen.`
    : neu === 0 ? "Keine neuen Belege gefunden." : `${anzahl(neu, "neuer Beleg", "neue Belege")} gefunden. Noch nichts kopiert.`;
  return [
    kopf, `Eingang: ${name(a.eingang)}`, `Ablage:  ${name(a.ablage)}, ${anzahl(a.anzahl, "Beleg", "Belege")}`,
    ...liste(a.aufgenommen ? "Neu in der Ablage:" : "So würden sie heißen:", gekuerzt(a.neu.map((b) => `${name(b.datei)}, bisher ${name(b.quelle)}`))),
    ...liste("Schon vorhanden, gleicher Inhalt. Nicht noch einmal aufgenommen:", gekuerzt(a.schonDa.map((b) => `${name(b.quelle)} = ${name(b.datei)}`))),
    ...liste("Übergangen:", gekuerzt(a.uebergangen.map((u) => `${name(u.pfad)}: ${u.grund}`))),
    ...liste("Hinweise:", a.hinweise),
    ...(a.aufgenommen || neu === 0 ? [] : ["", "Stimmt das? Dann denselben Befehl noch einmal mit --aufnehmen."]),
    ...(a.aufgenommen && neu > 0 ? ["", "Trag bei jeder Buchung den neuen Namen unter „beleg“ ein. Was noch fehlt, zeigt „belege“."] : []),
    "", "Die Originale liegen unverändert im Eingang. Ob du sie behalten musst, steht in docs/belegablage.md.", "",
  ].join("\n");
}

const STAND = { bestaetigt: "", vorschlag: " (Vorschlag)", "betrag-weicht-ab": " (Betrag weicht ab)", erklaert: "", offen: "", "anderes-jahr": "" } as const;

export function belegeText(v: Belegverbindung): string {
  const uNach = new Map((v.umsaetze ?? []).map((u) => [u.id, u]));
  const bNach = new Map(v.buchungen.map((b) => [b.id, b]));
  const umsatz = (id: string): string => {
    const u = uNach.get(id);
    return u ? `${tagAlsText(u.tag)}, ${alsText(u.betragCent)}${STAND[u.stand]}` : id;
  };
  const buchung = (id: string): string => {
    const b = bNach.get(id);
    return b ? `${id} „${kurz(name(b.text))}“${b.beleg === null ? "" : `, eingetragen: ${name(b.beleg)}`}` : id;
  };
  const mitKonto = v.umsaetze !== null;
  const beleg = (k: string): string => {
    const pfad = v.belege.find((b) => b.kennung === k)?.pfade[0];
    return name(pfad === undefined || pfad === k ? k : `${k} (${pfad})`);
  };
  const zu = (id: string | null): string => (id === null ? "" : `${id}: `);
  const teile = [
    liste("Buchungen ohne Beleg:", gekuerzt(v.buchungenOhneBeleg.map(buchung))),
    liste("Belege ohne Buchung:", gekuerzt(v.belegeOhneBuchung.map(beleg))),
    liste("Umsätze auf dem Konto ohne Buchung und ohne Beleg:", gekuerzt(v.umsaetzeOhneBeides.map((id) => {
      const u = uNach.get(id);
      const text = u ? [u.name, u.zweck].filter(Boolean).join(", ") : "";
      return `${umsatz(id)}${text ? `, „${kurz(name(text))}“` : ""} [${id}]`;
    }))),
    liste("In der Buchung genannt, aber nicht gefunden:", gekuerzt(v.nichtGefunden.map((n) => `${zu(n.buchung)}${name(n.beleg)}${n.vielleicht.length > 0 ? `. In der Ablage heißt er vielleicht ${n.vielleicht.map(name).join(" oder ")}` : ""}`))),
    liste("Der Name passt auf mehrere verschiedene Dateien. Nicht verbunden, bitte mit Ordner angeben:", gekuerzt(v.mehrdeutig.map((m) => `${zu(m.buchung)}${name(m.beleg)} = ${m.pfade.map(name).join(" oder ")}`))),
    liste("Ein Beleg steht in mehreren Buchungen. Stimmt das, z. B. bei zwei Steuersätzen, oder ist etwas doppelt gebucht?", gekuerzt(v.mehrfach.map((m) => `${beleg(m.beleg)}: ${m.buchungen.join(", ")}`))),
  ];
  const luecke = teile.some((t) => t.length > 0) || v.ablageVeraendert.length + v.ablageFehlt.length > 0;
  const verbunden = v.buchungen.some((b) => b.belege.length + b.umsaetze.length > 0);
  const nichtsFehlt = !v.istBuchungsdatei ? (v.anzahlGenannt === 0 ? "Diese Datei nennt keine Belege." : "Jeder genannte Beleg ist da.") : mitKonto ? "Nichts fehlt." : "Zwischen Buchungen und Belegen fehlt nichts.";
  return [
    `Belege zu ${name(v.datei)}: ${v.istBuchungsdatei ? `${anzahl(v.buchungen.length, "Buchung", "Buchungen")}, ` : ""}${anzahl(v.belege.length, "Beleg", "Belege")}${mitKonto ? `, ${anzahl(v.umsaetze?.length ?? 0, "Umsatz", "Umsätze")} auf dem Konto` : ""}`,
    ...liste("ACHTUNG, nach dem Aufnehmen verändert. Hol diese Dateien aus einer Sicherung zurück:", v.ablageVeraendert.map(name)),
    ...liste("ACHTUNG, steht in der Belegliste, fehlt aber in der Ablage:", v.ablageFehlt.map(name)),
    ...teile.flat(),
    ...(v.allesGelesen ? [] : ["", "ACHTUNG: Ein Teil des Ordners wurde nicht gelesen, siehe Hinweise unten. Es kann mehr fehlen, als hier steht."]),
    ...(luecke || !v.allesGelesen ? [] : ["", nichtsFehlt]),
    ...(verbunden ? ["", "Von der Buchung zum Beleg:"] : []),
    ...(!verbunden ? [] : gekuerzt(tabelle(["Buchung", ...(mitKonto ? ["Konto"] : []), "Beleg"], v.buchungen.filter((b) => b.belege.length + b.umsaetze.length > 0).map((b) => [b.id, ...(mitKonto ? [b.umsaetze.map(umsatz).join("; ") || "–"] : []), b.belege.map(name).join("; ") || "–"]), []))),
    ...(v.belege.some((b) => b.buchungen.length > 0) ? ["", "Vom Beleg zur Buchung:"] : []),
    ...(v.belege.every((b) => b.buchungen.length === 0) ? [] : gekuerzt(tabelle(["Beleg", "Buchung", ...(mitKonto ? ["Konto"] : [])], v.belege.filter((b) => b.buchungen.length > 0).map((b) => [name(b.kennung), b.buchungen.join(", "), ...(mitKonto ? [b.umsaetze.map(umsatz).join("; ") || "–"] : [])]), []))),
    ...liste("Hinweise:", v.hinweise),
    ...nichtUnterstuetzt(v.nichtUnterstuetzt),
    "", "Verbunden ist, was in den Buchungen steht und im Kontoabgleich passt. Den Inhalt der Belege liest das Programm nicht. Es ändert nichts und sendet nichts.", "",
  ].join("\n");
}
