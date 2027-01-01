import { type Erklaerungsfolge, type Ordnungsgeldstand, type Saeumnis, SteuernFehler, type Verspaetung, type Vorlage, type Vorlagenart, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt } from "./ausgabe.ts";

function zuschlagText({ zuschlag: z }: Erklaerungsfolge): string {
  if (z.ergebnis === "keiner") return `Verspätungszuschlag: keiner. ${z.grund}`;
  const stand = z.laeuftWeiter ? ", Stand heute, es wird noch mehr" : "";
  const hoehe = z.bisCent === null ? `mindestens ${alsText(z.mindestensCent)}, wenn er festgesetzt wird` : z.ergebnis === "muss" ? alsText(z.bisCent) : `entweder 0,00 € oder ${alsText(z.bisCent)}`;
  return `Verspätungszuschlag: ${hoehe}${stand}. ${z.grund}`;
}

function erklaerungText(e: Erklaerungsfolge): string[] {
  const { zinsen: z } = e;
  return [
    "", `${e.bezeichnung} ${e.jahr}`, e.abgabe ? `- Abgabe bis ${tagAlsText(e.abgabe.ende)}` : "- Abgabe: nicht Pflicht", `- ${zuschlagText(e)}`,
    z ? `- Zinsen: ${z.hoechstens ? "höchstens " : ""}${alsText(z.betragCent)}${z.laeuftWeiter ? ", Stand heute, es kann noch mehr werden" : ""}` : `- ${e.zinsenGrund ?? ""}`,
    ...(e.einspruch ? [`- Einspruch: ${e.einspruch.vorbei ? "Frist endete am" : "möglich bis"} ${tagAlsText(e.einspruch.ende)}`] : []),
    ...(e.faelligAm ? [`- Nachzahlung fällig am ${tagAlsText(e.faelligAm)}`] : []),
    ...liste("So ist es gerechnet:", e.rechenweg), ...liste("Hinweise:", e.hinweise),
  ];
}

const zahlungText = (s: Saeumnis): string[] => [
  "", `${s.bezeichnung}, fällig am ${tagAlsText(s.faellig.ende)}`,
  `- Säumniszuschlag: ${alsText(s.betragCent)}${s.offen ? ", Stand heute" : ""}`,
  ...(s.naechsterMonatAb ? [`- Zahlst du nicht vorher: ab ${tagAlsText(s.naechsterMonatAb)} ${s.monate === 0 ? "entsteht der erste Zuschlag" : "kommt ein weiterer Monat dazu"}, ${alsText(s.jeMonatCent)}`] : []),
  ...liste("So ist es gerechnet:", s.rechenweg), ...liste("Hinweise:", s.hinweise),
];

function offenlegungText(o: Ordnungsgeldstand): string[] {
  const geld = o.stand === "rechtzeitig" || o.stand === "noch-zeit" || o.stand === "nachfrist-eingehalten" ? "keines"
    : o.stand === "ohne-androhung" ? "noch keines angedroht"
    : o.stand === "nachfrist-laeuft" ? `keines, wenn du die Nachfrist einhältst, sonst angedroht ${alsText(o.bisCent)}`
    : o.vonCent === o.bisCent ? alsText(o.bisCent) : `bis ${alsText(o.bisCent)}`;
  return [
    "", "Offenlegung des Jahresabschlusses", `- Frist: ${tagAlsText(o.frist)}`,
    ...(o.nachfrist ? [`- Nachfrist nach der Androhung: ${tagAlsText(o.nachfrist.ende)}`] : []), `- Ordnungsgeld: ${geld}`,
    ...(o.kostenCent > 0 ? [`- Kosten der Androhung: ${alsText(o.kostenCent)} je Person`] : []),
    ...liste("Dazu:", o.erklaerung),
  ];
}

export function verspaetungText(v: Verspaetung): string {
  const arten = [...new Set(v.vorlagen.filter((x) => x.text !== null).map((x) => x.art))];
  return [
    `Zu spät dran: ${v.name}, Stand ${tagAlsText(v.stand)}`,
    ...liste("Zu tun, feste Termine zuerst:", v.schritte.map((s) => `${s.bis ? `bis ${tagAlsText(s.bis)}` : "sofort"}: ${s.text}`)),
    ...v.erklaerungen.flatMap(erklaerungText), ...v.zahlungen.flatMap(zahlungText), ...(v.offenlegung ? offenlegungText(v.offenlegung) : []),
    ...(arten.length > 0 ? ["", `Passende Vorlagen, derselbe Befehl mit --vorlage und einem davon: ${arten.join(", ")}`] : []),
    ...liste("Allgemein:", v.hinweise),
    ...liste("Quellen:", v.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(v.nichtUnterstuetzt), ...SCHLUSS, "",
  ].join("\n");
}

/** Nur die Einspruchsfrist schließt den Brief danach aus. */
function termin({ art, bis }: Vorlage): string[] {
  if (bis === null) return [];
  const tag = tagAlsText(bis);
  if (art === "einspruch") return [`Ankommen muss der Brief spätestens am ${tag}.`];
  return [`Am besten kommt der Brief bis zum ${tag} an. ${art === "fristverlaengerung" ? "Danach geht es nur noch rückwirkend." : "Danach können Säumniszuschläge entstehen."}`];
}

export function vorlageText(v: Verspaetung, art: Vorlagenart): string {
  const alle = v.vorlagen.filter((x) => x.art === art);
  const passend = alle.filter((x) => x.text !== null);
  if (passend.length === 0) {
    throw new SteuernFehler(alle.length > 0 ? alle.map((x) => `${x.titel} passt nicht zu ${x.fuer}: ${x.grund ?? ""}`) : `Für „${art}“ fehlt die Grundlage in der Datei. Stundung und Erlass gehen von „zahlungen“ aus, die übrigen Vorlagen von „erklaerungen“.`);
  }
  const strich = "-".repeat(60);
  return [
    "Vorlage, nur verwenden, wenn jeder Satz stimmt. Die eckigen Klammern füllst du selbst aus.",
    "Über den Antrag entscheidet die Behörde. Diese Vorlage verspricht keinen Erfolg.",
    ...passend.flatMap((x) => ["", `${x.titel}, ${x.fuer}`, ...termin(x), ...(x.hinweis ? [x.hinweis] : []), strich, x.text ?? "", strich]),
    ...SCHLUSS, "",
  ].join("\n");
}
