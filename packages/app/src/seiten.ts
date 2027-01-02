import {
  type Anteil, type Buchung, type Cent, type EinnahmenAusgaben, type EuerPosition, type Firmenanteilergebnis, NIE_ENTHALTEN, type Nachsteuer, type Nachweisstand, type Position, type Posten, type Schaetzung, type Tag, type Urteil, type Verlauf, type Zeitraumstand,
  alsText, bisMonat, frageAb, schaetzungText, tagAlsText, tageZwischen, umfang,
} from "@steuern/rechenkern";
import { type Stand, fehlerhaftText, standText } from "@steuern/umgebung";
import { type Aufgabe, aufgaben } from "./aufgaben.ts";
import { fuehrtBuecher } from "./buecher.ts";
import type { Bestand, Betrieb, Datei, Frage, Holding, Kaputt, Schenkung, Tausch } from "./daten.ts";
import { tageVon } from "./filter.ts";
import { type Html, html } from "./html.ts";
import { weitergabe } from "./tabelle.ts";
import { ABGANG, STAND } from "./worte.ts";

export interface Rahmen {
  bestand: Bestand;
  beispiel: boolean;
  /** Steht oben auf jeder Seite */
  hinweis?: string | null;
  /** null nur vor der Anmeldung */
  stand: Stand | null;
}

/** So viele Einträge stehen auf einer Seite, danach führt ein Verweis weiter. */
const KURZ = 20;

type Bereich = "/datei" | "/umsatzsteuer" | "/gewinn" | "/offen" | "/buchungen" | "/buecher" | "/depot";

/** Immer relativ: Die Seiten liegen unter einem zufälligen Pfad, den nur der Server kennt. */
export function adresse(weg: string, werte: Record<string, string> = {}): string {
  const suche = new URLSearchParams(werte).toString();
  return `.${weg}${suche && `?${suche}`}`;
}

// ---------- Bausteine ----------

/** `feld` benennt die Zahl, damit Tests sie mit der Ausgabe der Befehle vergleichen können. */
export const geld = (cent: Cent, feld: string, text = alsText(cent)): Html => html`<data value="${cent}" data-feld="${feld}">${text}</data>`;
export const datum = (t: Tag): Html => html`<time datetime="${t}">${tagAlsText(t)}</time>`;
export const wochentag = (t: Tag): string => new Intl.DateTimeFormat("de-DE", { weekday: "long", timeZone: "UTC" }).format(new Date(`${t}T00:00:00Z`));

export function abstand(heute: Tag, bis: Tag): string {
  const tage = tageZwischen(heute, bis);
  if (tage === 0) return "heute";
  if (tage < 0) return tage === -1 ? "seit gestern vorbei" : `seit ${-tage} Tagen vorbei`;
  return tage === 1 ? "morgen" : `noch ${tage} Tage`;
}

function zahlung(cent: Cent, feld: string, erledigt = false): Html {
  if (cent === 0) return geld(0, feld);
  return html`${geld(cent, feld, alsText(Math.abs(cent)))} ${cent > 0 ? (erledigt ? "gezahlt" : "zahlen") : erledigt ? "erstattet" : "zurück"}`;
}

export const abschnitt = (titel: string, inhalt: Html, anker: string | null = null): Html => html`<section${anker && html` id="${anker}"`}><h2>${titel}</h2><div class="inhalt">${inhalt}</div></section>`;
export const punkte = (texte: readonly (string | Html)[]): Html => html`<ul class="punkte">${texte.map((t) => html`<li>${t}</li>`)}</ul>`;

/** Ein Wert zum Übernehmen, ganz ohne Skript: Ein Klick markiert ihn über das <span>, die Tabulatortaste über das <input>. */
export const kopierwert = (cent: Cent, feld: string, eingabe: string, name: string): Html =>
  html`<span class="wert"><span aria-hidden="true">${eingabe}</span><input readonly value="${eingabe}" size="${eingabe.length}" aria-label="${name}" data-cent="${cent}" data-feld="${feld}"></span>`;

/** Ein Satz, den der Mensch seinem Agenten schickt */
const auftrag = (text: string): Html => html`<div class="auftrag" data-fremd><p class="leise">Für deinen Agenten, ein Klick markiert den Text:</p><p class="kopieren">${text}</p></div>`;

/** Kürzt lange Listen und führt zum Rest. */
const gekuerzt = <T>(liste: readonly T[], zeige: (teil: readonly T[]) => Html, ziel: string): Html =>
  html`${zeige(liste.slice(0, KURZ))}${liste.length > KURZ && html`<p><a href="${ziel}">Alle ${liste.length} ansehen</a></p>`}`;

export const nichtEnthalten = (liste: readonly string[]): Html => abschnitt("Nicht enthalten", html`<p>Trifft etwas davon zu, stimmt dieses Ergebnis nicht:</p><div data-fremd>${punkte(liste)}</div>`);

const NICHT_ENTHALTEN = /^(.*nicht enthalten: )(.+)\.$/;

/** Hinweise nennen Buchungen mit ihrer Kennung: in „…“ oder als Liste am Ende. Hier steht stattdessen ihr Text und führt zu ihr. */
function hinweis(d: Betrieb, text: string): Html {
  const verweis = (id: string, sonst: string): Html | string => {
    const b = d.nachId.get(id);
    return b ? html`<a href="${buchungsadresse(d, id)}">${b.text}</a>` : sonst;
  };
  const liste = NICHT_ENTHALTEN.exec(text);
  if (liste) return html`${liste[1]}${(liste[2] ?? "").split(", ").map((id, i) => html`${i > 0 && ", "}${verweis(id, id)}`)}.`;
  // „Laptop“ (a01) oder nur „a01“
  return html`${text.split(/(„[^“]+“ \([^)]+\)|„[^“]+“)/).map((teil) => {
    const [, wort = "", kennung = null] = /^„([^“]+)“(?: \(([^)]+)\))?$/.exec(teil) ?? [];
    if (!wort) return teil;
    return kennung !== null && d.nachId.has(kennung) ? verweis(kennung, teil) : html`${verweis(wort, `„${wort}“`)}${kennung !== null && ` (${kennung})`}`;
  })}`;
}

/** Was Zeitraum oder Frist falsch machen kann, steht über den Zahlen. */
export const klaerung = (d: Betrieb, danach: Html | null = null): Html | null => (d.klaeren.length === 0 ? null
  : abschnitt("Bitte klären", html`<p class="warnung">Bis dahin können Zeitraum und Frist falsch sein.</p><div data-fremd>${punkte(d.klaeren.map((t) => hinweis(d, ohneVorsatz(t))))}</div>${danach}`, "angaben"));
const ohneVorsatz = (text: string): string => text.replace(/^Bitte klären: /, "");
export const ohneKlaeren = (d: Betrieb): Betrieb => ({ ...d, hinweise: d.hinweise.filter((t) => !d.klaeren.includes(t)) });

/** Wie bei den Befehlen: erst die Hinweise zur ganzen Datei, dann die zum Ergebnis. */
export function hinweise(d: Betrieb, zumErgebnis: readonly string[]): Html | null {
  const texte = [...new Set([...d.hinweise, ...zumErgebnis])];
  return texte.length === 0 ? null : abschnitt("Hinweise", html`<div data-fremd>${punkte(texte.map((t) => hinweis(d, t)))}</div>`, "hinweise");
}

export const belegadresse = (pfad: string, d: Datei | null = null): string => adresse("/beleg", d ? { pfad, datei: d.pfad } : { pfad });
export const buchungsadresse = (d: Betrieb, id: string): string => adresse("/buchung", { datei: d.pfad, id });
export const zeitraumadresse = (d: Betrieb, zeitraum: string): string => adresse("/umsatzsteuer", { datei: d.pfad, zeitraum });

export const elsteradresse = (d: Betrieb, zeitraum: string): string => adresse("/elster", { datei: d.pfad, zeitraum });

export function geruest(r: Rahmen, titel: string, datei: Datei | null, bereich: Bereich | null, inhalt: Html): Html {
  const buecher = datei !== null && fuehrtBuecher(datei);
  const wege: readonly (readonly [Bereich, string])[] = datei?.art === "betrieb"
    ? [["/datei", "Übersicht"], ["/umsatzsteuer", "Umsatzsteuer"], buecher ? ["/buecher", "Bücher"] : ["/gewinn", "Gewinn"], ["/offen", "Offen"], ["/buchungen", "Buchungen"]]
    : datei?.art === "holding" && datei.abschluss.depot ? [["/datei", "Übersicht"], ["/depot", "Depot"], ...(buecher ? [["/buecher", "Bücher"] as const] : [])]
    : buecher ? [["/datei", "Übersicht"], ["/buecher", "Bücher"]] : [];
  return html`<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${titel} · steuern</title>
<link rel="icon" href="./zeichen.svg" type="image/svg+xml">
<link rel="stylesheet" href="./stil.css">
</head>
<body>
<a class="sprung" href="#inhalt">Zum Inhalt</a>
<header class="kopf">
<a href="./">steuern</a>
${datei && wege.length > 0 && html`<nav aria-label="Bereiche">${wege.map(([weg, text]) =>
    html`<a href="${adresse(weg, { datei: datei.pfad })}"${weg === bereich && html` aria-current="page"`}>${text}</a>`)}</nav>`}
</header>
${r.stand?.fehlerhaft && html`<p class="band warnung" data-fremd><strong>Achtung:</strong> ${fehlerhaftText(r.stand.fehlerhaft)}</p>`}
${r.beispiel && html`<p class="band">Beispiel mit erfundenen Zahlen, gerechnet für den ${datum(r.bestand.heute)}.</p>`}
${r.hinweis && html`<p class="band">${r.hinweis}</p>`}
${datei && datei.art !== "kaputt" && datei.schaetzungen.length > 0 && html`<p class="band warnung"><strong>Vorläufig:</strong> In dieser Datei ${datei.schaetzungen.length === 1 ? "ist 1 Angabe" : `sind ${datei.schaetzungen.length} Angaben`} geschätzt. Zahlen daraus noch nicht abgeben. <a href="${datei.art === "betrieb" ? adresse("/offen", { datei: datei.pfad }) : ""}#schaetzungen">Was geschätzt ist</a></p>`}
<main id="inhalt" tabindex="-1">
${datei && html`<p class="ort">${r.bestand.dateien.length > 1 && html`<a href="./">Alle Dateien</a><span aria-hidden="true"> / </span>`}<span data-fremd>${dateiname(r.bestand.dateien, datei)}</span></p>`}
${inhalt}
</main>
<footer class="fuss">
<p>Die App zeigt nur an. Sie ändert keine Datei und sendet nichts. Das ist keine Steuerberatung.</p>
<p><a href="${adresse("/grenzen")}">Was nicht unterstützt ist</a></p>
${r.stand && html`<p>${standText(r.stand)}</p>`}
</footer>
</body>
</html>
`;
}

export const titelblock = (titel: string | Html, unter: Html | string | null = null): Html => html`<div class="titel"><h1>${titel}</h1>${unter && html`<p class="leise">${unter}</p>`}</div>`;

// ---------- Als Nächstes ----------

function aufgabentext(a: Aufgabe): string {
  if (a.art === "klaeren" && a.datei.art === "betrieb") return a.datei.klaeren.map(ohneVorsatz).join(" ");
  if (a.art === "klaeren" && a.datei.art === "anteilstausch") return "Nach diesen Angaben war der Buchwert nicht möglich. Hol dir Hilfe. Was fehlt, steht unter „Voraussetzungen für den Buchwert“.";
  if (a.art === "nachweis") {
    if (a.nachweisstand === "verspaetet") return "Offen ist, ob das Finanzamt ihn berücksichtigt. Sonst droht eine rückwirkende Steuer. Hol dir jetzt Hilfe und lass es schriftlich klären.";
    if (a.nachweisstand === "abgelehnt") return "Er zählt nach dieser Datei nicht. Dann droht eine rückwirkende Steuer. Hol dir jetzt Hilfe.";
    if (a.nachweisstand === "zu-frueh" && a.dringlichkeit === "klaeren") return "Er kam vor dem Ende des Stichtags und zählt deshalb nicht. Dann droht eine rückwirkende Steuer. Schick ihn sofort noch einmal und hol dir Hilfe.";
    if (a.nachweisstand === "abgegeben") return "Die Holding hat keine gesperrten Anteile mehr. Frag das Finanzamt, was es noch braucht.";
    if (a.dringlichkeit === "klaeren") return "Nach dieser Datei fehlt er. Dann droht eine rückwirkende Steuer. Schick ihn sofort oder lass den Eingang eintragen.";
    return a.dringlichkeit === "spaeter" ? "Erst nach dem Stichtag schicken, an das Finanzamt des Gründers." : "Jetzt an das Finanzamt des Gründers schicken. Die Vorlage liefert der Befehl mit --schreiben.";
  }
  if (a.art === "verstoss") return a.dringlichkeit === "vorbei" ? "Ob du das angezeigt hast, sieht die App nicht. Falls nicht, hol es sofort nach. Ein verschwiegener Verstoß kann Steuerhinterziehung sein." : "Schriftlich an das Finanzamt für Erbschaft- und Schenkungsteuer, auch wenn keine Steuer entsteht.";
  if (a.art === "anzeige") {
    if (a.dringlichkeit === "spaeter") return "Erst wenn die Schenkung ausgeführt ist.";
    return a.dringlichkeit === "vorbei" ? "Ob du sie angezeigt hast, sieht die App nicht. Falls nicht, hol es bald nach." : "Formlos an das Finanzamt für Erbschaft- und Schenkungsteuer. Die Vorlage liefert der Befehl mit --schreiben.";
  }
  if (a.dringlichkeit === "pruefen" && a.zahlungCent === null) return "Eine Angabe fehlt. Was genau, steht auf der nächsten Seite.";
  if (a.dringlichkeit === "reparieren") return "So lange fehlen hier Zahlen. Was nicht stimmt, steht auf der nächsten Seite.";
  if (a.dringlichkeit === "pruefen") return "Die gebuchte Zahlung passt nicht zur Berechnung. Bitte kläre, woran es liegt.";
  if (a.dringlichkeit === "spaeter") return "Läuft noch, der Betrag ist vorläufig.";
  if (a.datei.art === "betrieb" && a.zeitraum && a.datei.zahlungAnderswo.has(a.zeitraum)) {
    return `Die Zahlung steht nur in „${a.datei.zahlungAnderswo.get(a.zeitraum)}“. Lass sie auch in diese Datei eintragen.`;
  }
  if (a.dringlichkeit === "vorbei") {
    if (a.zahlungCent === 0) return "Es war nichts zu zahlen. Ob du gemeldet hast, sieht die App nicht.";
    return a.art === "voranmeldung" && a.datei.art === "betrieb"
      ? "Es ist keine Zahlung gebucht. Ob du gemeldet hast, sieht die App nicht. Falls ja, lass die Zahlung als Buchung ergänzen."
      : "Ob das erledigt ist, sieht die App nicht.";
  }
  if (a.art === "voranmeldung") return "Zahlen prüfen, in „Mein ELSTER“ eintragen und dort selbst absenden.";
  if (a.art === "erklaerungen") return "Frist, wenn du sie ohne Steuerberatung machst.";
  return "Ob das schon erledigt ist, sieht die App nicht.";
}

function aufgabenziel(a: Aufgabe): string {
  if (a.art === "klaeren") return `${adresse("/offen", { datei: a.datei.pfad })}#angaben`;
  if (a.datei.art === "betrieb" && a.zeitraum) return zeitraumadresse(a.datei, a.zeitraum);
  if (a.datei.art === "betrieb" && a.datei.euer) return adresse("/gewinn", { datei: a.datei.pfad });
  return adresse("/datei", { datei: a.datei.pfad });
}

function aufgabenblock(dateien: readonly Datei[], heute: Tag, name: ((d: Datei) => string) | null): Html {
  const { jetzt, frueher } = aufgaben(dateien, heute);
  const [erste, ...danach] = jetzt;
  return html`${erste ? naechsterSchritt(erste, heute, name) : html`<p>Gerade steht nichts an.</p>`}
${danach.length > 0 && html`<h3 class="danach">Danach</h3>${aufgabenliste(danach, heute, name)}`}
${frueher.length > 0 && html`<details><summary>${frueher.length === 1 ? "1 frühere Frist" : `${frueher.length} frühere Fristen`}: Bitte prüfe, ob das erledigt ist</summary>${aufgabenliste(frueher, heute, name)}</details>`}
<p>Nicht alle Fristen stehen hier. <a href="${adresse("/grenzen")}#fristen">Was fehlt</a></p>`;
}

/** Der nächste Schritt mit den Wegen, die ihn erledigen */
function naechsterSchritt(a: Aufgabe, heute: Tag, name: ((d: Datei) => string) | null): Html {
  const d = a.datei;
  const z = d.art === "betrieb" ? d.voranmeldungen.find((x) => x.zeitraum.schluessel === a.zeitraum) : undefined;
  const wege: Html[] = [];
  if (d.art === "betrieb" && z?.voranmeldung && ["offen", "vorbei"].includes(a.dringlichkeit)) {
    const klaeren = vorDemAbsenden(d, z).anzahl;
    if (klaeren > 0) wege.push(html`<a href="${zeitraumadresse(d, z.zeitraum.schluessel)}#klaeren">${klaeren === 1 ? "1 Punkt" : `${klaeren} Punkte`} vorher klären</a>`);
    wege.push(html`<a href="${elsteradresse(d, z.zeitraum.schluessel)}">Werte für „Mein ELSTER“ öffnen</a>`);
  } else if (a.art === "klaeren") {
    wege.push(html`<a href="${aufgabenziel(a)}">Angaben klären</a>`);
  } else if (d.art === "betrieb" && a.art === "erklaerungen" && offeneListe(d).length > 0) {
    wege.push(html`<a href="${adresse("/offen", { datei: d.pfad })}">Offenes klären</a>`);
  }
  return html`<div class="schritt"><h3><a href="${aufgabenziel(a)}"><span data-fremd>${a.titel}</span></a></h3>
${name && d.art !== "kaputt" && html`<p class="leise" data-fremd>${name(d)}</p>`}
${a.zahlungCent !== null && html`<div class="betrag">${aufgabenbetrag(a)}</div>`}
${a.bis && a.dringlichkeit !== "pruefen" && html`<p>bis ${wochentag(a.bis)}, ${datum(a.bis)}, <span class="${a.dringlichkeit === "vorbei" && a.zahlungCent !== 0 && "warnung"}">${abstand(heute, a.bis)}</span></p>`}
<p class="leise" data-fremd>${aufgabentext(a)}</p>
${wege.length > 0 && html`<ol class="wege">${wege.map((w) => html`<li>${w}</li>`)}</ol>`}</div>`;
}

function aufgabenbetrag(a: Aufgabe): Html | null {
  if (a.zahlungCent === null) return null;
  const feld = a.zeitraum ? `ustva.${a.zeitraum}.vorauszahlungCent` : `holding.umsatzsteuer.${a.titel}`;
  if (a.dringlichkeit !== "pruefen" || a.gebuchtCent === null || !a.zeitraum) return html`<p>${zahlung(a.zahlungCent, feld)}</p>`;
  return html`<p>${abweichung(a.zahlungCent, a.gebuchtCent, a.zeitraum)}</p>`;
}

const abweichung = (berechnet: Cent, gebucht: Cent, zeitraum: string): Html =>
  html`berechnet ${geld(berechnet, `ustva.${zeitraum}.vorauszahlungCent`)}, gebucht ${geld(gebucht, `gebucht.${zeitraum}`)}`;

function aufgabenliste(liste: readonly Aufgabe[], heute: Tag, name: ((d: Datei) => string) | null): Html {
  return html`<ol class="aufgaben">${liste.map((a) => html`<li>
<div><h3><a href="${aufgabenziel(a)}"><span data-fremd>${a.titel}</span></a></h3>
${name && a.datei.art !== "kaputt" && html`<p class="leise" data-fremd>${name(a.datei)}</p>`}
<p class="leise" data-fremd>${aufgabentext(a)}</p></div>
<div class="wann">${a.bis && a.dringlichkeit !== "pruefen" && html`<p>bis ${datum(a.bis)}</p><p class="${a.dringlichkeit === "vorbei" && a.zahlungCent !== 0 ? "warnung" : "leise"}">${a.dringlichkeit !== "vorbei" && `${wochentag(a.bis)}, `}${abstand(heute, a.bis)}</p>`}
${aufgabenbetrag(a)}</div>
</li>`)}</ol>`;
}

const FEHLENDE_FRISTEN = [
  "Vorauszahlungen für Einkommensteuer, Körperschaftsteuer und Gewerbesteuer",
  "Sondervorauszahlung bei Dauerfristverlängerung, einmal im Jahr",
  "Zusammenfassende Meldung",
  "Lohnsteuer",
  "Jahresabschluss bei UG und GmbH ohne Holdingdatei, diese Fristen nennt „pnpm steuern gmbh“",
  "Fristen aus Bescheiden, die rechnet „pnpm steuern bescheid“",
  "Fristverlängerungen vom Finanzamt",
];

// ---------- Startseite ----------

function ersteSchritte({ wurzel, inhalt }: Bestand): Html {
  const n = inhalt.dateien.length;
  return html`<ol class="schritte">
<li><h3>Unterlagen hineinlegen</h3><p>Rechnungen, Quittungen und den Kontoauszug, am besten als PDF, in den Ordner <span data-fremd>${wurzel}</span>. ${n === 0 ? "Noch ist er leer." : n === 1 ? "Jetzt liegt dort 1 Datei." : `Jetzt liegen dort ${n} Dateien.`}</p></li>
<li><h3>Buchungsdatei anlegen lassen</h3><p>Starte deinen Agenten im Ordner <code>steuern</code> und schick ihm diesen Satz:</p>
${auftrag(`Bereite meine Umsatzsteuer-Voranmeldung vor. Meine Unterlagen liegen in „${wurzel}“. Frag mich, was fehlt, und leg die Buchungsdatei in diesem Ordner an.`)}
<p class="leise">Lieber von Hand? Das Format steht in <code>docs/buchungsdatei.md</code>.</p></li>
<li><h3>Diese Seite neu laden</h3><p>Dann stehen hier deine Zahlen und Fristen.</p></li>
</ol><p>Erst mal ausprobieren? <code>pnpm app --beispiel</code> zeigt eine erfundene Firma.</p>`;
}

function fragenliste(fragen: readonly Frage[]): Html {
  return html`<div data-fremd>${punkte(fragen.map((f) => f.text))}</div><p class="leise">Aus <span data-fremd>${[...new Set(fragen.map((f) => f.quelle))].join(", ")}</span></p>`;
}

const firmaJahr = (d: Datei): string => (d.art === "kaputt" ? d.pfad : d.art === "schenkung" ? `${d.firma}, ${tagAlsText(d.ergebnis.am)}` : `${d.firma}, ${d.art === "anteilstausch" ? "Anteilstausch " : ""}${d.jahr}`);

/** Gleiche Firma und gleiches Jahr, z. B. eine Kopie der Datei */
const doppelt = (alle: readonly Datei[], d: Datei): boolean => d.art !== "kaputt" && alle.some((x) => x !== d && x.art === d.art && firmaJahr(x) === firmaJahr(d));
const dateiname = (alle: readonly Datei[], d: Datei): string => (doppelt(alle, d) ? `${firmaJahr(d)} (${d.pfad})` : firmaJahr(d));

function ordnerhinweise({ inhalt, akten, andere, dateien, heute, ungebucht }: Bestand): Html | null {
  const mehrfach = dateien.filter((d) => d.art !== "schenkung" && doppelt(dateien, d));
  const jahr = Number(heute.slice(0, 4));
  // Eine Sperrfrist läuft über Jahre, eine Schenkung ist einmalig. Ihre Datei sagt nichts darüber, ob die Buchungen für dieses Jahr da sind.
  const jahre = dateien.filter((d) => d.art !== "anteilstausch" && d.art !== "schenkung").map((d) => (d.art === "kaputt" ? (d.jahrFehlt ?? jahr) : d.jahr));
  const texte: (string | Html)[] = [
    ...(ungebucht.length === 0 || dateien.every((d) => d.art === "schenkung") ? [] : [html`Diese Dateien nennt keine Buchung. Vielleicht ist ein Beleg noch nicht gebucht: ${ungebucht.slice(0, 10).map((p, i) => html`${i > 0 && ", "}<a href="${belegadresse(p)}">${p}</a>`)}${ungebucht.length > 10 && ` und ${ungebucht.length - 10} weitere`}.`]),
    ...(mehrfach.length === 0 ? [] : [`Für dieselbe Firma und dasselbe Jahr gibt es mehrere Dateien: ${mehrfach.map((d) => d.pfad).join(", ")}. Ist eine davon eine Kopie, nimm sie aus dem Ordner.`]),
    ...(jahre.length === 0 || jahre.some((j) => j >= jahr) ? [] : [`Für ${jahr} liegt noch keine Datei im Ordner. Fristen für ${jahr} fehlen deshalb.`]),
    ...(inhalt.vollstaendig ? [] : ["Der Ordner ist sehr groß oder tief verschachtelt. Die App hat nicht alles durchsucht. Wähle besser nur den Ordner mit deinen Steuern."]),
    ...(inhalt.gesperrt.length === 0 ? [] : [`Diese Ordner lassen sich nicht öffnen: ${inhalt.gesperrt.join(", ")}.`]),
    ...(inhalt.links === 0 ? [] : [`Übergangene Verknüpfungen (symbolische Links): ${inhalt.links}. Die App öffnet nur, was wirklich im Ordner liegt.`]),
    ...(andere.length === 0 ? [] : [`Diese JSON-Dateien haben ein anderes Format und werden nicht gezeigt: ${andere.join(", ")}.${akten.length > 0 ? " Fristen aus einem Bescheid stehen trotzdem unter „Alle Fristen“." : ""}`]),
  ];
  return texte.length === 0 ? null : abschnitt("Zum Ordner", html`<div data-fremd>${punkte(texte)}</div>`);
}

/** `alleFristen`: der Abschnitt aus den Akten, falls es welche gibt */
export function startseite(r: Rahmen, alleFristen: { inhalt: Html; naechster: boolean } | null): Html {
  const { bestand } = r;
  if (bestand.dateien.length === 0 && alleFristen) {
    return geruest(r, "Alles auf einen Blick", null, null, html`${titelblock("Alles auf einen Blick", html`Stand ${datum(bestand.heute)}, aus den Akten im Ordner`)}
${alleFristen?.inhalt}
${bestand.fragenOhneDatei.length > 0 && abschnitt("Offene Fragen", fragenliste(bestand.fragenOhneDatei))}
${ordnerhinweise(bestand)}`);
  }
  if (bestand.dateien.length === 0) {
    return geruest(r, "Leerer Ordner", null, null, html`${titelblock("Hier ist noch keine Buchungsdatei", "Sie enthält alle Einnahmen und Ausgaben eines Jahres. Aus ihr kommen die Zahlen.")}
${abschnitt("So geht es weiter", ersteSchritte(bestand))}
${bestand.fragenOhneDatei.length > 0 && abschnitt("Offene Fragen", fragenliste(bestand.fragenOhneDatei))}
${ordnerhinweise(bestand)}`);
  }
  return geruest(r, "Alles auf einen Blick", null, null, html`${titelblock("Alles auf einen Blick", html`Stand ${datum(bestand.heute)}, aus allen Dateien im Ordner`)}
${alleFristen?.inhalt}
${abschnitt(alleFristen?.naechster ? "Aus den einzelnen Dateien" : "Nächster Schritt", aufgabenblock(bestand.dateien, bestand.heute, (d) => (doppelt(bestand.dateien, d) || d.art === "kaputt" ? dateiname(bestand.dateien, d) : d.firma)))}
${abschnitt("Dateien", html`<ul class="zeilen">${bestand.dateien.map((d) => html`<li><a href="${adresse("/datei", { datei: d.pfad })}" data-fremd>${dateiname(bestand.dateien, d)}</a>
<span class="leise">${d.art === "kaputt" ? d.jahrFehlt !== null ? `${d.jahrFehlt} geht noch nicht` : html`<span class="warnung">nicht lesbar</span>` : d.art === "holding" ? "Jahresabschluss Holding" : d.art === "anteilstausch" ? "Sperrfrist und Nachweise" : d.art === "schenkung" ? "Steuer und Frist für die Anzeige" : "Umsatzsteuer und Gewinn"}</span></li>`)}</ul>`)}
${bestand.fragenOhneDatei.length > 0 && abschnitt("Offene Fragen", fragenliste(bestand.fragenOhneDatei))}
${ordnerhinweise(bestand)}`);
}

export function kaputtseite(r: Rahmen, d: Kaputt): Html {
  if (d.jahrFehlt !== null) {
    return geruest(r, "Jahr geht noch nicht", d, null, html`${titelblock(`${d.jahrFehlt} geht noch nicht`, "An der Datei muss deshalb nichts falsch sein. Bitte ändere das Jahr darin nicht.")}
${abschnitt("Warum", html`<div data-fremd>${punkte(d.fehler)}</div><p>Sobald es eine neue Fassung mit den Regeln für ${d.jahrFehlt} gibt, zeigt die App auch diese Datei.</p>`)}`);
  }
  const meldungen = d.fehler.map((f, i) => (d.zeilen[i] ? `Zeile ${d.zeilen[i]}: ${f}` : f));
  return geruest(r, "Datei nicht lesbar", d, null, html`${titelblock("Diese Datei lässt sich nicht auswerten", "Deshalb gibt es hier keine Zahlen. Die App rechnet nie mit einem Teil der Datei.")}
${abschnitt("Was nicht stimmt", html`<div data-fremd>${punkte(meldungen.slice(0, 50))}</div>${meldungen.length > 50 && html`<p>Und ${meldungen.length - 50} weitere.</p>`}`)}
${abschnitt("So geht es weiter", html`${auftrag(`Bitte berichtige die Datei „${r.bestand.wurzel}/${d.pfad}“. Rate nicht, frag mich, wenn etwas unklar ist. Das Programm meldet: ${meldungen.slice(0, 10).join(" ")}`)}<p>Danach diese Seite neu laden.</p>`)}
${d.laufend && abschnitt("Zwischenstand", html`<p>Der Abschluss geht noch nicht. Den Stand zum Monatsende zeigt die App trotzdem. <a href="${adresse("/buecher", { datei: d.pfad })}">Bücher öffnen</a></p>`)}`);
}

// ---------- Übersicht eines Betriebs ----------

const vorlaeufig = (d: Betrieb, heute: Tag): boolean => heute <= `${d.jahr}-12-31`;
const ohneBeleg = (d: Betrieb): Buchung[] => d.buchhaltung.buchungen.filter((b) => d.belege.get(b.id)?.stand === "fehlt");
const belegWeg = (d: Betrieb): Buchung[] => d.buchhaltung.buchungen.filter((b) => ["nicht-gefunden", "unbekannt"].includes(d.belege.get(b.id)?.stand ?? ""));

/** Ohne das, was schon unter „Bitte klären“ steht */
const programmhinweise = (d: Betrieb): string[] => [...new Set([...d.hinweise, ...(d.euer?.hinweise ?? [])])].filter((t) => !d.klaeren.includes(t));

export function schaetzungsblock(schaetzungen: readonly Schaetzung[]): Html | false {
  return schaetzungen.length > 0 && abschnitt("Geschätzte Angaben", html`<p>Kommt der Beleg, ersetzt er die Schätzung. Dann fällt der Eintrag hier weg.</p><div data-fremd>${punkte(schaetzungen.map((s) => schaetzungText(s)))}</div>`, "schaetzungen");
}

/** Was sicher erst nach dem Zeitraum wichtig wird, hält ihn nicht auf. */
const bisEnde = <T>(liste: readonly T[], ab: (x: T) => Tag | null, bis: Tag): T[] => liste.filter((x) => (ab(x) ?? bis) <= bis);

/** Alles Offene mit dem Weg zur Stelle, an der es steht */
function offeneListe(d: Betrieb): Html[] {
  const unbezahlt = new Set(d.offeneZahlungen.map((o) => o.id));
  // Was schon als Rechnung ohne Zahlung zählt, nicht noch einmal als Hinweis zählen
  const programm = programmhinweise(d).filter((t) => !NICHT_ENTHALTEN.exec(t)?.[2]?.split(", ").every((id) => unbezahlt.has(id)));
  const zahl = (liste: readonly unknown[], anker: string, eins: string, viele: string): Html[] =>
    liste.length === 0 ? [] : [html`<a href="${adresse("/offen", { datei: d.pfad })}#${anker}">${liste.length === 1 ? `1 ${eins}` : `${liste.length} ${viele}`}</a>`];
  return [
    ...zahl(d.klaeren, "angaben", "Angabe zur Umsatzsteuer klären", "Angaben zur Umsatzsteuer klären"),
    ...zahl(d.schaetzungen, "schaetzungen", "geschätzte Angabe", "geschätzte Angaben"),
    ...zahl(d.fragen, "fragen", "offene Frage", "offene Fragen"),
    ...zahl(d.offeneZahlungen, "zahlungen", "Rechnung ohne Zahlung", "Rechnungen ohne Zahlung"),
    ...zahl(ohneBeleg(d), "ohne-beleg", "Buchung ohne Beleg", "Buchungen ohne Beleg"),
    ...zahl(belegWeg(d), "beleg-weg", "Beleg nicht im Ordner gefunden", "Belege nicht im Ordner gefunden"),
    ...zahl(d.ungebucht, "ungebucht", "Datei, die keine Buchung nennt", "Dateien, die keine Buchung nennt"),
    ...zahl(programm, "hinweise", "Hinweis vom Programm", "Hinweise vom Programm"),
  ];
}

/** Was in den Buchungen dieses Zeitraums noch fehlt. Fragen und Schätzungen zählen, wenn sie nicht sicher später liegen, unklare Angaben immer. */
export function vorDemAbsenden(d: Betrieb, z: Zeitraumstand): { anzahl: number; ohne: Buchung[]; weg: Buchung[]; unbezahlt: Buchung[]; fragen: Frage[]; geschaetzt: Schaetzung[] } {
  const ids = new Set(z.voranmeldung?.positionen.flatMap((p) => p.buchungen));
  const ohne = ohneBeleg(d).filter((b) => ids.has(b.id));
  const weg = belegWeg(d).filter((b) => ids.has(b.id));
  // Das Programm nennt, was ohne Zahlungstag fehlt. Hier zählt nur, was bis zum Ende des Zeitraums berechnet wurde.
  const fehlt = new Set(z.voranmeldung?.hinweise.flatMap((t) => NICHT_ENTHALTEN.exec(t)?.[2]?.split(", ") ?? []));
  const unbezahlt = d.offeneZahlungen.filter((o) => fehlt.has(o.id) && o.rechnungsdatum <= z.zeitraum.bis).flatMap((o) => d.nachId.get(o.id) ?? []);
  const fragen = bisEnde(d.fragen, (f) => frageAb(f.text), z.zeitraum.bis);
  const geschaetzt = bisEnde(d.schaetzungen, (s) => s.ab, z.zeitraum.bis);
  return { anzahl: ohne.length + weg.length + unbezahlt.length + fragen.length + geschaetzt.length + d.klaeren.length, ohne, weg, unbezahlt, fragen, geschaetzt };
}

function klaerliste(d: Betrieb, z: Zeitraumstand): Html {
  const { anzahl, ohne, weg, unbezahlt, fragen, geschaetzt } = vorDemAbsenden(d, z);
  const konto = html`<p>Den Kontoauszug sieht die App nicht. Ob alles erklärt ist, prüft dein Agent mit <code>pnpm steuern abgabe</code>.</p>`;
  if (anzahl === 0) return html`<p>Zu diesem Zeitraum ist in den Dateien nichts als offen erkennbar.</p>${konto}`;
  const offen = adresse("/offen", { datei: d.pfad });
  const namen = (liste: readonly Buchung[], anker: string): Html => html`${liste.slice(0, 5).map((b, i) => html`${i > 0 && ", "}<a href="${buchungsadresse(d, b.id)}" data-fremd>${b.text}</a>`)}${liste.length > 5 && html` und <a href="${offen}#${anker}">${liste.length - 5} weitere</a>`}`;
  return html`${punkte([
    ...(geschaetzt.length === 0 ? [] : [html`<a href="${offen}#schaetzungen">${geschaetzt.length === 1 ? "1 geschätzte Angabe" : `${geschaetzt.length} geschätzte Angaben`}</a>, der Beleg fehlt noch`]),
    ...(d.klaeren.length === 0 ? [] : [html`<a href="#angaben">${d.klaeren.length === 1 ? "1 Angabe" : `${d.klaeren.length} Angaben`}</a> zu Zeitraum und Frist, siehe oben`]),
    ...(unbezahlt.length === 0 ? [] : [html`Ohne Zahlungstag und deshalb nicht enthalten: ${namen(unbezahlt, "zahlungen")}. Schon bezahlt? Dann ändert sich das Ergebnis.`]),
    ...(ohne.length === 0 ? [] : [html`Kein Beleg genannt: ${namen(ohne, "ohne-beleg")}`]),
    ...(weg.length === 0 ? [] : [html`Beleg nicht im Ordner: ${namen(weg, "beleg-weg")}`]),
    ...(fragen.length === 0 ? [] : [html`<a href="${offen}#fragen">${fragen.length === 1 ? "1 offene Frage" : `${fragen.length} offene Fragen`}</a>`]),
  ])}${konto}`;
}

export function uebersicht(r: Rahmen, d: Betrieb): Html {
  const { heute } = r.bestand;
  const offen = offeneListe(d);
  const gesellschaft: boolean = fuehrtBuecher(d);
  return geruest(r, "Übersicht", d, "/datei", html`${titelblock("Übersicht", d.geaendert && html`Datei vom ${d.geaendert.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}, ${d.geaendert.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`)}
${abschnitt("Nächster Schritt", aufgabenblock([d], heute, null))}
${abschnitt("Umsatzsteuer", d.voranmeldungen.length === 0
    ? befreit(d)
    : zeitraumliste(d))}
${abschnitt("Einnahmen, Ausgaben, Gewinn", d.euer
    ? html`${vorlaeufig(d, heute) && html`<p>Vorläufig, das Jahr läuft noch.</p>`}<dl class="summen">
<div><dt>Einnahmen</dt><dd>${geld(d.euer.summeEinnahmen.betragCent, "euer.summeEinnahmen")}</dd></div>
<div><dt>Ausgaben</dt><dd>${geld(d.euer.summeAusgaben.betragCent, "euer.summeAusgaben")}</dd></div>
<div class="ergebnis"><dt>${d.euer.gewinnCent >= 0 ? "Gewinn" : "Verlust"}</dt><dd>${geld(d.euer.gewinnCent, "euer.gewinnCent", alsText(Math.abs(d.euer.gewinnCent)))}</dd></div>
</dl><p><a href="${adresse("/gewinn", { datei: d.pfad })}">Alle Posten ansehen</a></p>`
    : gesellschaft ? html`<p>Eine ${d.buchhaltung.firma.rechtsform === "ug" ? "UG" : "GmbH"} hat keine EÜR. <a href="${adresse("/buecher", { datei: d.pfad })}">Bücher öffnen</a>: Bilanz, Gewinn und Verlust, Konten und Belege.</p>`
    : html`<div data-fremd>${punkte(d.euerFehler)}</div>`)}
${abschnitt("Offen", offen.length === 0
    ? html`<p>In den Dateien ist nichts als offen erkennbar.</p>`
    : html`${punkte(offen)}<p><a href="${adresse("/offen", { datei: d.pfad })}">Alles Offene ansehen</a></p>`)}
${ordnerhinweise(r.bestand)}`);
}

const befreit = (d: Betrieb): Html => (d.klaeren.length > 0
  ? html`<p>In der Buchungsdatei steht, dass die Firma von Voranmeldungen befreit ist. <span class="warnung">Das passt nicht zu den anderen Angaben.</span> Deshalb fehlen hier Zeiträume und Fristen.</p>`
  : html`<p>Laut Buchungsdatei ist die Firma von Voranmeldungen befreit. Die Jahreserklärung rechnet für 2026 und 2027 der Befehl „pnpm steuern ust-jahr“.</p>`);

function zeitraumliste(d: Betrieb): Html {
  return html`<table><thead><tr><th scope="col">Zeitraum</th><th scope="col" class="zahl">Betrag</th></tr></thead><tbody>${d.voranmeldungen.map((z) => html`<tr>
<th scope="row"><a href="${zeitraumadresse(d, z.zeitraum.schluessel)}">${z.zeitraum.bezeichnung}</a><span class="klein${(z.stand === "fehler" || z.stand === "frist-vorbei" || z.stand === "weicht-ab") && " warnung"}">${STAND[z.stand]}</span></th>
<td class="zahl">${z.voranmeldung && z.stand === "weicht-ab" && z.gebuchtCent !== null ? abweichung(z.voranmeldung.vorauszahlungCent, z.gebuchtCent, z.zeitraum.schluessel) : z.voranmeldung && z.stand !== "kommt" && (z.voranmeldung.abgabe.noetig || z.voranmeldung.vorauszahlungCent !== 0) ? zahlung(z.voranmeldung.vorauszahlungCent, `ustva.${z.zeitraum.schluessel}.vorauszahlungCent`, z.stand === "gebucht") : "–"}</td>
</tr>`)}</tbody></table>`;
}

// ---------- Umsatzsteuer ----------

/** Stellen, zu denen Verkauf, Entnahme oder Verlust eines Anlageguts beitragen */
const AUS_ABGANG: ReadonlySet<string> = new Set(["anlagenabgang", "restbuchwerte", "vereinnahmteUmsatzsteuer", "nutzungsentnahme", "entnahmen", "81", "86", "41", "43", "48", "60", "21", "45"]);

/** Warum ein gemischt genutztes Gerät in einer Zeile steht, in der man keinen Kauf erwartet. `stelle` ist die Kennzahl der Voranmeldung oder der Schlüssel der EÜR-Zeile. */
export function geraetGrund(b: Buchung | undefined, stelle: string): string | null {
  if (b?.art === "anlage" && b.abgang && AUS_ABGANG.has(stelle)) {
    const weg = `am ${tagAlsText(b.abgang.datum)} ${ABGANG[b.abgang.art]}`;
    return b.gemischteNutzung && stelle !== "anlagenabgang" && stelle !== "restbuchwerte" ? `Private Nutzung, ${weg}` : `${weg[0]?.toUpperCase()}${weg.slice(1)}`;
  }
  if (b?.art !== "anlage" || !b.gemischteNutzung) return null;
  const { einkommensteuer, umsatzsteuer: zuordnung } = b.gemischteNutzung;
  if (stelle === "81") return "Private Nutzung, zählt wie ein Umsatz";
  if (stelle === "vereinnahmteUmsatzsteuer" || (stelle === "entnahmen" && einkommensteuer === "privat")) return "Umsatzsteuer auf die private Nutzung";
  if (stelle === "entnahmen" && zuordnung === "ganz") return "Private Nutzung mit Umsatzsteuer";
  if (stelle === "nutzungsentnahme" || stelle === "entnahmen") return "Private Nutzung";
  if (stelle === "uebrige" || stelle === "einlagen") return "Betrieblicher Teil der Abschreibung";
  return null;
}

/** Ein Beitrag aus einer Buchung oder aus dem Abschnitt „fahrzeuge“. Ein Auto hat keine eigene Seite. */
export function beitragstitel(d: Betrieb, id: string, stelle: string): Html {
  const auto = d.nachId.has(id) ? undefined : d.buchhaltung.fahrzeuge?.find((f) => f.id === id);
  if (auto) return html`<span data-fremd>${auto.text}</span><span class="klein">${AUTO_GRUND[stelle] ?? "Private Fahrten"}, gerechnet aus „fahrzeuge“</span>`;
  const raum = d.nachId.has(id) ? undefined : d.buchhaltung.arbeitszimmer?.raeume.find((r) => r.id === id);
  if (raum) return html`<span data-fremd>${raum.text}</span><span class="klein">${d.buchhaltung.arbeitszimmer?.abzug === "jahrespauschale" ? "Jahrespauschale" : "Abschreibung"}, gerechnet aus „arbeitszimmer“</span>`;
  const b = d.nachId.get(id);
  return html`<a href="${buchungsadresse(d, id)}" data-fremd>${b?.text ?? id}</a>${b && html`<span class="klein">${geraetGrund(b, stelle) ?? wannUndBeleg(d, b)}</span>`}`;
}

const AUTO_GRUND: Readonly<Record<string, string>> = {
  kfzWege: "Wege zum Betrieb", entfernungspauschale: "Entfernungspauschale", einlagen: "Entfernungspauschale", vereinnahmteUmsatzsteuer: "Umsatzsteuer auf private Fahrten", entnahmen: "Private Fahrten, mit Umsatzsteuer",
};

function herkunft(d: Betrieb, stelle: string, anteile: readonly Anteil[], summeCent: Cent, gemeldetCent: Cent, feld: string, abweichung: string): Html {
  return html`<table><thead><tr><th scope="col">Buchung</th><th scope="col" class="zahl">Beitrag</th></tr></thead>
<tbody>${anteile.slice(0, KURZ).map((a) => html`<tr><th scope="row">${beitragstitel(d, a.id, stelle)}</th><td class="zahl">${geld(a.betragCent, `${feld}.anteil.${a.id}`)}</td></tr>`)}${anteile.length > KURZ && html`<tr><th scope="row" colspan="2"><a href="${adresse("/herkunft", { datei: d.pfad, stelle: feld })}">Alle ${anteile.length} Buchungen ansehen</a></th></tr>`}</tbody>
<tfoot><tr><th scope="row">Zusammen${summeCent !== gemeldetCent && html`<span class="klein">${abweichung}</span>`}</th><td class="zahl">${geld(summeCent, `${feld}.summeAnteileCent`)}</td></tr></tfoot></table>`;
}

const wann = (b: Buchung): Html => (!("zahlungsdatum" in b) ? html`Angabe für das Jahr` : b.zahlungsdatum ? html`Bezahlt am ${datum(b.zahlungsdatum)}` : html`Noch nicht bezahlt`);

export const wannUndBeleg = (d: Betrieb, b: Buchung): Html => html`${wann(b)}${belegkurz(d, b)}`;

function belegkurz(d: Betrieb, b: Buchung): Html | null {
  const stand = d.belege.get(b.id)?.stand;
  if (!stand) return null;
  if (stand === "fehlt") return html`, <span class="warnung">kein Beleg genannt</span>`;
  return html`, Beleg <span data-fremd>${b.beleg}</span>${stand === "nicht-gefunden" && html` <span class="warnung">nicht im Ordner</span>`}`;
}

function kennzahlzeile(d: Betrieb, p: Position, feld: string): Html {
  const kopf = html`<span class="kz">${p.kennzahl}</span><span>${p.text}<span class="klein">Zeile ${p.zeile} im Formular${p.steuerCent !== null && html`, Steuer daraus ${geld(p.steuerCent, `${feld}.${p.kennzahl}.steuer`)}`}</span></span>
<span class="zahl">${geld(p.betragCent, `${feld}.${p.kennzahl}`, p.eingabe)}</span>`;
  if (p.anteile.length === 0) return html`<li><div class="posten">${kopf}</div></li>`;
  return html`<li><details><summary class="posten">${kopf}</summary>${herkunft(d, p.kennzahl, p.anteile, p.summeAnteileCent, p.betragCent, `${feld}.${p.kennzahl}`, "Im Formular stehen nur volle Euro.")}</details></li>`;
}

/** Der Zeitraum, der den Nutzer gerade am ehesten interessiert */
export function naheliegend(liste: readonly Zeitraumstand[]): Zeitraumstand | undefined {
  return liste.find((z) => z.stand === "zu-tun") ?? liste.find((z) => ["frist-vorbei", "weicht-ab"].includes(z.stand)) ?? liste.find((z) => z.stand === "laeuft") ?? liste.at(-1);
}

export function umsatzsteuer(r: Rahmen, d: Betrieb, z: Zeitraumstand | undefined): Html {
  if (!z) {
    return geruest(r, "Umsatzsteuer", d, "/umsatzsteuer", html`${titelblock("Umsatzsteuer")}
${klaerung(d)}
${abschnitt("Voranmeldung", befreit(d))}`);
  }
  const wahl = html`<nav class="wahl" aria-label="Zeitraum">${d.voranmeldungen.map((x) =>
    html`<a href="${zeitraumadresse(d, x.zeitraum.schluessel)}"${x === z && html` aria-current="page"`}>${x.zeitraum.bezeichnung.replace(` ${d.jahr}`, "")}</a>`)}</nav>`;
  const v = z.voranmeldung;
  const titel = `Umsatzsteuer ${z.zeitraum.bezeichnung}`;
  if (!v) {
    return geruest(r, titel, d, "/umsatzsteuer", html`${titelblock(titel, "Für diesen Zeitraum gibt es kein Ergebnis.")}${wahl}
${abschnitt("Was nicht stimmt", html`<div data-fremd>${punkte(z.fehler)}</div>`)}`);
  }
  const feld = `ustva.${z.zeitraum.schluessel}`;
  const ergebnis = v.vorauszahlungCent;
  const { heute } = r.bestand;
  return geruest(r, titel, d, "/umsatzsteuer", html`${titelblock(titel, html`${STAND[z.stand]}${z.stand === "laeuft" || z.stand === "kommt" ? ". Die Zahlen sind vorläufig." : null}`)}${wahl}
${weitergabe(r, d, "voranmeldung", z.zeitraum.schluessel)}
${klaerung(d)}
${abschnitt(ergebnis > 0 ? "Zu zahlen" : ergebnis < 0 ? "Erstattung" : "Ergebnis", html`<p class="gross">${geld(ergebnis, `${feld}.vorauszahlungCent`, alsText(Math.abs(ergebnis)))}</p>
${v.frist
    ? html`<p>Meldung${ergebnis > 0 && " und Zahlung"} bis ${wochentag(v.frist.faellig)}, ${datum(v.frist.faellig)}${z.stand === "zu-tun" && html` (${abstand(heute, v.frist.faellig)})`}.
${v.frist.verschobenWegen && html`Der ${datum(v.frist.gesetzlich)} ist kein Werktag (${v.frist.verschobenWegen}).`}${v.frist.dauerfristverlaengerung && " Mit Dauerfristverlängerung."}</p>`
    : html`<p data-fremd>${v.abgabe.grund}</p>`}
${v.nullmeldung && v.abgabe.noetig && html`<p>Keine Umsätze und keine Vorsteuer: Eine Nullmeldung ist trotzdem abzugeben.</p>`}
${d.buchhaltung.firma.umsatzsteuer === "kleinunternehmer" && v.abgabe.noetig && html`<p>Auch Kleinunternehmer schulden die Steuer nach § 13b und müssen sie für diesen Zeitraum melden. Vorsteuer gibt es nicht.</p>`}
${z.gebuchtCent !== null && html`<p>Gebucht: ${z.gebuchtCent === 0 ? geld(0, `gebucht.${z.zeitraum.schluessel}`) : html`${geld(z.gebuchtCent, `gebucht.${z.zeitraum.schluessel}`, alsText(Math.abs(z.gebuchtCent)))} ${z.gebuchtCent > 0 ? "an das Finanzamt gezahlt" : "vom Finanzamt erstattet"}`}.
${z.stand === "weicht-ab" && html`<span class="warnung">Das passt nicht zur Berechnung.</span> Vielleicht kam später eine Buchung dazu. Bitte klären.`}</p>`}`)}
${v.abgabe.noetig && !["kommt", "laeuft", "gebucht"].includes(z.stand) && abschnitt("Vor dem Absenden klären", klaerliste(d, z), "klaeren")}
${abschnitt("Kennzahlen für ELSTER", html`<p><a href="${elsteradresse(d, z.zeitraum.schluessel)}">Werte einzeln kopieren oder drucken</a></p>
<p class="leise">Tippe auf eine Zeile und du siehst, aus welchen Belegen die Zahl entsteht.</p>
<ul class="postenliste">${v.positionen.map((p) => kennzahlzeile(d, p, feld))}</ul>
<dl class="summen"><div><dt>Umsatzsteuer</dt><dd>${geld(v.umsatzsteuerCent, `${feld}.umsatzsteuerCent`)}</dd></div>
<div><dt>Abziehbare Vorsteuer</dt><dd>${geld(v.vorsteuerCent, `${feld}.vorsteuerCent`)}</dd></div></dl>
<p>Kennzahl 83 muss in „Mein ELSTER“ genau gleich sein. Wenn nicht, sende nichts ab und such erst den Unterschied.</p>`)}
${hinweise(ohneKlaeren(d), v.hinweise)}
${nichtEnthalten(v.nichtUnterstuetzt)}`);
}

// ---------- Gewinn ----------

function euerliste(d: Betrieb, positionen: readonly EuerPosition[], summe: EuerPosition | null = null): Html {
  return html`<ul class="postenliste">${positionen.map((p) => {
    const kopf = html`<span class="kz">${p.kennzahl}</span><span>${p.text}<span class="klein">Zeile ${p.zeile}</span></span><span class="zahl">${geld(p.betragCent, `euer.${p.schluessel}`)}</span>`;
    return p.anteile.length === 0 ? html`<li><div class="posten">${kopf}</div></li>`
      : html`<li><details><summary class="posten">${kopf}</summary>${herkunft(d, p.schluessel, p.anteile, p.summeAnteileCent, p.betragCent, `euer.${p.schluessel}`, "Es gilt ein Höchstbetrag.")}</details></li>`;
  })}${summe && html`<li><div class="posten ergebnis"><span class="kz">${summe.kennzahl}</span><span>${summe.text}<span class="klein">Zeile ${summe.zeile}</span></span><span class="zahl">${geld(summe.betragCent, `euer.${summe.schluessel}`)}</span></div></li>`}</ul>`;
}

export const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

/** Balken und Zahl in einer Zelle. Der Balken wiederholt nur die Zahl, deshalb ist er für Vorleseprogramme unsichtbar. */
const balken = (cent: Cent, hoechstens: Cent, feld: string): Html => html`<td class="zahl mit-balken"><div>${geld(cent, feld)}<svg class="balken" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect height="4" width="${hoechstens > 0 ? Math.round((Math.max(cent, 0) / hoechstens) * 1000) / 10 : 0}"/></svg></div></td>`;

function monatstabelle(d: Betrieb, { monate, ohneMonat }: Verlauf): Html {
  const hoechstens = Math.max(...monate.flatMap((m) => [m.einnahmenCent, m.ausgabenCent]));
  const letzter = monate.findLastIndex((m) => m.einnahmenCent !== 0 || m.ausgabenCent !== 0);
  const rest = ohneMonat.einnahmenCent !== 0 || ohneMonat.ausgabenCent !== 0;
  return html`<table class="verlauf"><thead><tr><th scope="col">Monat</th><th scope="col" class="zahl">Einnahmen</th><th scope="col" class="zahl">Ausgaben</th></tr></thead>
<tbody>${monate.slice(0, letzter + 1).map((m, i) => html`<tr><th scope="row">${MONATE[i]}</th>${balken(m.einnahmenCent, hoechstens, `verlauf.${i + 1}.einnahmenCent`)}${balken(m.ausgabenCent, hoechstens, `verlauf.${i + 1}.ausgabenCent`)}</tr>`)}
${rest && html`<tr><th scope="row">Ohne Monat<span class="klein">Abschreibung, Pauschalen und Zahlungen aus dem Nachbarjahr</span></th><td class="zahl">${geld(ohneMonat.einnahmenCent, "verlauf.ohneMonat.einnahmenCent")}</td><td class="zahl">${geld(ohneMonat.ausgabenCent, "verlauf.ohneMonat.ausgabenCent")}</td></tr>`}</tbody>
<tfoot><tr><th scope="row">Zusammen</th><td class="zahl">${geld(d.euer?.summeEinnahmen.betragCent ?? 0, "euer.summeEinnahmen")}</td><td class="zahl">${geld(d.euer?.summeAusgaben.betragCent ?? 0, "euer.summeAusgaben")}</td></tr></tfoot></table>`;
}

/** Nur gleiche Zeiträume: Läuft das Jahr noch, zählen auf beiden Seiten nur die Monate, die vorbei sind. */
function jahresvergleich(r: Rahmen, d: Betrieb): Html | null {
  const vorjahre = r.bestand.dateien.filter((x) => x.art === "betrieb" && x.firma === d.firma && x.jahr === d.jahr - 1);
  const [v] = vorjahre;
  if (vorjahre.length > 1) return abschnitt("Vergleich mit dem Vorjahr", html`<p>Für ${d.jahr - 1} gibt es mehrere Dateien dieser Firma. Welche gilt, weiß die App nicht.</p>`);
  if (vorjahre.length !== 1 || v?.art !== "betrieb" || !v.euer || !v.verlauf || !d.euer || !d.verlauf) return null;
  const { heute } = r.bestand;
  const zeile = (name: string, vorher: Cent, jetzt: Cent, feld: string, text = alsText): Html =>
    html`<tr><th scope="row">${name}</th><td class="zahl">${geld(vorher, `vorjahr.${feld}`, text(vorher))}</td><td class="zahl">${geld(jetzt, feld, text(jetzt))}</td></tr>`;
  const tabelle = (zeilen: Html): Html => html`<table><thead><tr><th scope="col"><span class="nur-vorlesen">Posten</span></th><th scope="col" class="zahl">${v.jahr}</th><th scope="col" class="zahl">${d.jahr}</th></tr></thead><tbody>${zeilen}</tbody></table>
<p><a href="${adresse("/gewinn", { datei: v.pfad })}">Zu ${v.jahr}</a></p>`;
  if (!vorlaeufig(d, heute)) {
    return abschnitt("Vergleich mit dem Vorjahr", tabelle(html`${zeile("Einnahmen", v.euer.summeEinnahmen.betragCent, d.euer.summeEinnahmen.betragCent, "euer.summeEinnahmen")}
${zeile("Ausgaben", v.euer.summeAusgaben.betragCent, d.euer.summeAusgaben.betragCent, "euer.summeAusgaben")}
${zeile("Gewinn", v.euer.gewinnCent, d.euer.gewinnCent, "euer.gewinnCent")}`));
  }
  const monat = heute < `${d.jahr}-01-01` ? 0 : Number(heute.slice(5, 7)) - 1;
  if (monat === 0) return null;
  const [vorher, jetzt]: [EinnahmenAusgaben, EinnahmenAusgaben] = [bisMonat(v.verlauf, monat), bisMonat(d.verlauf, monat)];
  return abschnitt("Vergleich mit dem Vorjahr", html`<p>${monat === 1 ? "Nur Januar" : `Januar bis ${MONATE[monat - 1]}`}, ohne Abschreibung und Pauschalen.</p>
${tabelle(html`${zeile("Einnahmen", vorher.einnahmenCent, jetzt.einnahmenCent, `bis.${monat}.einnahmenCent`)}
${zeile("Ausgaben", vorher.ausgabenCent, jetzt.ausgabenCent, `bis.${monat}.ausgabenCent`)}`)}`);
}

export function gewinn(r: Rahmen, d: Betrieb): Html {
  const e = d.euer;
  if (!e) {
    return geruest(r, "Gewinn", d, "/gewinn", html`${titelblock(`Gewinn ${d.jahr}`, "Dafür gibt es kein Ergebnis.")}
${abschnitt("Warum", html`<div data-fremd>${punkte(d.euerFehler)}</div>`)}`);
  }
  const wort = e.gewinnCent >= 0 ? "Gewinn" : "Verlust";
  return geruest(r, wort, d, "/gewinn", html`${titelblock(`${wort} ${d.jahr}`, html`Einnahmenüberschussrechnung (EÜR)${vorlaeufig(d, r.bestand.heute) && ". Vorläufig, das Jahr läuft noch."}`)}
${weitergabe(r, d, "euer")}
${abschnitt(wort, html`<p class="gross">${geld(e.gewinnCent, "euer.gewinnCent", alsText(Math.abs(e.gewinnCent)))}</p><p>Es zählt, was in diesem Jahr bezahlt wurde.${d.buchhaltung.firma.umsatzsteuer !== "kleinunternehmer" && " Die Umsatzsteuer ist dabei Einnahme und Ausgabe."}</p>`)}
${jahresvergleich(r, d)}
${d.verlauf && abschnitt("Monat für Monat", monatstabelle(d, d.verlauf), "monate")}
${abschnitt("Einnahmen", euerliste(d, e.einnahmen, e.summeEinnahmen))}
${abschnitt("Ausgaben", euerliste(d, e.ausgaben, e.summeAusgaben))}
${e.nachrichtlich.length > 0 && abschnitt("Weitere Angaben", html`<p class="leise">Sie stehen im Formular, ändern den Gewinn aber nicht.</p>${euerliste(d, e.nachrichtlich)}`)}
${e.anlageverzeichnis.length > 0 && abschnitt("Anschaffungen über mehrere Jahre", html`<ul class="zeilen">${e.anlageverzeichnis.map((a) => html`<li><a href="${buchungsadresse(d, a.id)}" data-fremd>${a.text}</a>
<dl class="paare"><div><dt>Gekauft</dt><dd>${datum(a.anschaffung)} für ${geld(a.anschaffungskostenCent, `anlage.${a.id}.anschaffungskostenCent`)}</dd></div>
<div><dt>Zählt ${d.jahr}</dt><dd>${geld(a.afaCent, `anlage.${a.id}.afaCent`)}</dd></div>
<div><dt>Restwert am Jahresende</dt><dd>${geld(a.buchwertEndeCent, `anlage.${a.id}.buchwertEndeCent`)}</dd></div></dl></li>`)}</ul>`)}
${e.gemischteGeraete.length > 0 && abschnitt("Auch privat genutzte Geräte", html`<ul class="zeilen">${e.gemischteGeraete.map((g) => html`<li><a href="${buchungsadresse(d, g.id)}" data-fremd>${g.text}</a>
<dl class="paare"><div><dt>Betrieblich</dt><dd>${g.betrieblichProzent} %, das Gerät gehört ${g.einkommensteuer === "betrieb" ? "zum Betrieb" : "dir privat"}</dd></div>
<div><dt>Kosten ${d.jahr}</dt><dd>${geld(g.aufwandCent, `gemischt.${g.id}.aufwandCent`)}</dd></div>
<div><dt>Davon privat</dt><dd>${geld(g.privatCent, `gemischt.${g.id}.privatCent`)}</dd></div>
<div><dt>Umsatzsteuer darauf</dt><dd>${geld(g.umsatzsteuerPrivatCent, `gemischt.${g.id}.umsatzsteuerPrivatCent`)}</dd></div></dl></li>`)}</ul>`)}
${e.fahrzeuge.length > 0 && abschnitt("Autos", html`<ul class="zeilen">${e.fahrzeuge.map((f) => html`<li><span data-fremd>${f.text}</span>
<dl class="paare"><div><dt>Private Fahrten</dt><dd>${geld(f.privatCent, `auto.${f.id}.privatCent`)}</dd></div>
<div><dt>Wege zum Betrieb</dt><dd>${geld(f.wegeCent, `auto.${f.id}.wegeCent`)}</dd></div>
<div><dt>Entfernungspauschale</dt><dd>${geld(f.pauschaleCent, `auto.${f.id}.pauschaleCent`)}</dd></div>
<div><dt>Umsatzsteuer darauf</dt><dd>${geld(f.umsatzsteuerCent, `auto.${f.id}.umsatzsteuerCent`)}</dd></div></dl>
${f.rechenweg.length > 0 && html`<details><summary>So ist gerechnet</summary><div data-fremd>${punkte(f.rechenweg)}</div></details>`}</li>`)}</ul>`)}
${e.arbeitszimmer && abschnitt("Häusliches Arbeitszimmer", html`<p>Abgezogen: ${geld(e.arbeitszimmer.abziehbarCent, "arbeitszimmer.abziehbarCent")}</p><details><summary>So ist gerechnet</summary><div data-fremd>${punkte(e.arbeitszimmer.rechenweg)}</div></details>`)}
${e.aveuer.length > 0 && abschnitt("Anlage AVEÜR", html`<details><summary>Zeilen für das Anlageverzeichnis in ELSTER</summary>${euerliste(d, e.aveuer)}</details>`)}
${hinweise(d, e.hinweise)}
${nichtEnthalten(e.nichtUnterstuetzt)}`);
}

// ---------- Offen ----------

function buchungsliste(d: Betrieb, liste: readonly { id: string; rechts: Html }[]): Html {
  return html`<ul class="zeilen paarweise">${liste.map(({ id, rechts }) => {
    const b = d.nachId.get(id);
    return html`<li><a href="${buchungsadresse(d, id)}" data-fremd>${b?.text ?? id}</a><span>${rechts}</span></li>`;
  })}</ul>`;
}

/** Buchungen, deren Text wörtlich in der Frage steht. Bei vielen gleichnamigen entscheidet das Datum, sonst nennt die App keine. */
function passendZurFrage(d: Betrieb, frage: string): Buchung[] {
  const klein = frage.toLowerCase();
  // Nur ganze Wörter: „Vermieter“ meint nicht die Buchung „Miete“.
  const nennt = (text: string): boolean => {
    for (let i = klein.indexOf(text); i >= 0; i = klein.indexOf(text, i + 1)) {
      if (!/[\p{L}\p{N}]$/u.test(klein.slice(0, i)) && !/^[\p{L}\p{N}]/u.test(klein.slice(i + text.length))) return true;
    }
    return false;
  };
  const treffer = d.buchhaltung.buchungen.filter((b) => b.text.length >= 5 && nennt(b.text.toLowerCase()));
  const amTag = treffer.filter((b) => tageVon(b).some((t) => frage.includes(t)));
  const liste = amTag.length > 0 ? amTag : treffer;
  return liste.length <= 3 ? liste : [];
}

export function offenes(r: Rahmen, d: Betrieb): Html {
  const zahlungen = [...d.offeneZahlungen].sort((a, b) => (a.richtung === b.richtung ? 0 : a.richtung === "eingang" ? -1 : 1));
  const kein = ohneBeleg(d);
  const weg = belegWeg(d);
  const programm = programmhinweise(d);
  const datei = `${r.bestand.wurzel}/${d.pfad}`;
  const filter = (nur: string): string => adresse("/buchungen", { datei: d.pfad, nur });
  const leer = d.fragen.length + d.schaetzungen.length + zahlungen.length + kein.length + weg.length + d.ungebucht.length + programm.length + d.klaeren.length === 0;
  return geruest(r, "Offen", d, "/offen", html`${titelblock("Offen", "Offene Fragen und fehlende Belege können die Zahlen noch ändern.")}
${klaerung(d, auftrag(`Klär mit mir die Angaben zur Umsatzsteuer in „${datei}“. Rate nicht, frag mich. Das Programm meldet: ${d.klaeren.map(ohneVorsatz).join(" ")}`))}
${leer && abschnitt("Alles da", html`<p>In den Dateien ist nichts als offen erkennbar.</p>`)}
${schaetzungsblock(d.schaetzungen)}
${d.fragen.length > 0 && abschnitt("Offene Fragen", html`<ul class="zeilen">${d.fragen.map((f) => { const dazu = passendZurFrage(d, f.text); return html`<li><p data-fremd>${f.text}</p>${dazu.length > 0 && html`<p class="leise">Vielleicht gemeint: ${dazu.map((b, i) => html`${i > 0 && ", "}<a href="${buchungsadresse(d, b.id)}" data-fremd>${b.text}</a>`)}</p>`}</li>`; })}</ul>
<p class="leise">Aus <span data-fremd>${[...new Set(d.fragen.map((f) => f.quelle))].join(", ")}</span></p>${auftrag(`Geh mit mir die offenen Punkte in „${d.fragen[0]?.quelle ?? ""}“ einzeln durch und trag meine Antworten in „${datei}“ ein.`)}`, "fragen")}
${zahlungen.length > 0 && abschnitt("Rechnungen ohne Zahlung", html`<p>Schon bezahlt? Dann fehlt nur der Tag vom Kontoauszug in der Buchung.</p>
${gekuerzt(zahlungen, (teil) => buchungsliste(d, teil.map((o) => ({ id: o.id, rechts: html`${geld(o.betragCent, `offen.${o.id}`)} ${o.richtung === "eingang" ? "bekommst du" : "zahlst du"}<span class="klein">Rechnung vom ${datum(o.rechnungsdatum)}</span>` }))), filter("offen"))}`, "zahlungen")}
${kein.length > 0 && abschnitt("Kein Beleg genannt", html`<p>Leg den Beleg in den Ordner. Dein Agent trägt den Dateinamen bei der Buchung ein.</p>
${gekuerzt(kein, (teil) => buchungsliste(d, teil.map((b) => ({ id: b.id, rechts: wann(b) }))), filter("ohne-beleg"))}`, "ohne-beleg")}
${weg.length > 0 && abschnitt("Beleg nicht im Ordner gefunden", html`<p>Die Buchung nennt eine Datei, die hier nicht liegt. Leg sie in den Ordner oder lass den Namen berichtigen.</p>
${gekuerzt(weg, (teil) => buchungsliste(d, teil.map((b) => ({ id: b.id, rechts: html`<span data-fremd>${b.beleg}</span>` }))), filter("beleg-weg"))}`, "beleg-weg")}
${d.ungebucht.length > 0 && abschnitt("Dateien, die keine Buchung nennt", html`<p>Vielleicht ein Beleg, der noch nicht gebucht ist. Kontoauszüge, Tabellen und Bestätigungen aus ELSTER zählt die App nicht mit.</p>
<ul class="zeilen">${d.ungebucht.slice(0, 100).map((p) => html`<li><a href="${belegadresse(p, d)}" data-fremd>${p}</a></li>`)}</ul>${d.ungebucht.length > 100 && html`<p>Und ${d.ungebucht.length - 100} weitere.</p>`}
${auftrag(`Im Ordner „${r.bestand.wurzel}“ liegen Dateien, die in „${datei}“ keine Buchung nennt: ${d.ungebucht.slice(0, 10).join(", ")}${d.ungebucht.length > 10 ? " und weitere" : ""}. Prüf mit mir, ob eine Buchung fehlt.`)}`, "ungebucht")}
${hinweise(ohneKlaeren(d), programm)}
${abschnitt("Was hier nicht auffällt", html`<p>Den Kontoauszug und den Inhalt der Belege wertet die App nicht aus. Eine Zahlung ohne Beleg und ohne Buchung erscheint hier deshalb nicht. Das gleicht dein Agent mit dir ab.</p>`)}
${ordnerhinweise(r.bestand)}`);
}

// ---------- Holding ----------

const postentabelle = (titel: string, liste: readonly Posten[], feld: string, summe: readonly [string, Cent, string]): Html =>
  html`<table><caption>${titel}</caption><tbody>${liste.filter((p) => p.betragCent !== 0).map((p) => html`<tr><th scope="row">${p.text}</th><td class="zahl">${geld(p.betragCent, `${feld}.${p.posten}`)}</td></tr>`)}</tbody>
<tfoot><tr><th scope="row">${summe[0]}</th><td class="zahl">${geld(summe[1], summe[2])}</td></tr></tfoot></table>`;

function steuerzeile(name: string, steuer: Cent, rest: Cent, feld: string, restfeld: string): Html {
  return html`<tr><th scope="row">${name}<span class="klein">${rest === 0 ? "Schon ausgeglichen" : html`${rest > 0 ? "Noch zu zahlen" : "Du bekommst zurück"}: ${geld(rest, restfeld, alsText(Math.abs(rest)))}`}</span></th><td class="zahl">${geld(steuer, feld)}</td></tr>`;
}

export function holding(r: Rahmen, d: Holding): Html {
  const a = d.abschluss;
  const { heute } = r.bestand;
  const wort = a.jahresergebnisCent >= 0 ? "Jahresüberschuss" : "Jahresfehlbetrag";
  return geruest(r, "Holding", d, "/datei", html`${titelblock(`Jahresabschluss ${d.jahr}`, heute <= `${d.jahr}-12-31` ? "Vorläufig, das Jahr läuft noch." : null)}
${weitergabe(r, d, "abschluss")}
${abschnitt("Nächster Schritt", aufgabenblock([d], heute, null))}
${schaetzungsblock(d.schaetzungen)}
${d.fragen.length > 0 && abschnitt("Offene Fragen", fragenliste(d.fragen))}
${abschnitt(wort, html`<p class="gross">${geld(a.jahresergebnisCent, "holding.jahresergebnisCent", alsText(Math.abs(a.jahresergebnisCent)))}</p>
${a.annahmen.length > 0 && html`<p>Gerechnet mit diesen Annahmen:</p><div data-fremd>${punkte(a.annahmen.map((x) => `${x.thema}: ${x.text}`))}</div>`}`)}
${fuehrtBuecher(d) && abschnitt("Bis zum Beleg", html`<p><a href="${adresse("/buecher", { datei: d.pfad })}">Bücher öffnen</a>: von jeder Zahl zu Konto, Buchung und Beleg, auch mitten im Jahr.</p>`)}
${abschnitt("Steuern", html`<table><tbody>
${steuerzeile("Körperschaftsteuer", a.koerperschaftsteuer.koerperschaftsteuer, -a.koerperschaftsteuer.erstattungKoerperschaftsteuer, "holding.koerperschaftsteuer.koerperschaftsteuer", "holding.koerperschaftsteuer.-erstattungKoerperschaftsteuer")}
${steuerzeile("Solidaritätszuschlag", a.koerperschaftsteuer.solidaritaetszuschlag, -a.koerperschaftsteuer.erstattungSolidaritaetszuschlag, "holding.koerperschaftsteuer.solidaritaetszuschlag", "holding.koerperschaftsteuer.-erstattungSolidaritaetszuschlag")}
${steuerzeile("Gewerbesteuer", a.gewerbesteuer.gewerbesteuer, a.gewerbesteuer.nachzahlung, "holding.gewerbesteuer.gewerbesteuer", "holding.gewerbesteuer.nachzahlung")}
</tbody></table>`)}
${a.depot && abschnitt("Depot", html`<p><a href="${adresse("/depot", { datei: d.pfad })}">Depot öffnen</a>: jedes Wertpapier, und von jeder Summe zu den einzelnen Buchungen.</p>
<table><tbody><tr><th scope="row">Ergebnis des Depots vor Steuern</th><td class="zahl">${geld(a.depot.summe.ergebnis, "depot.summe.ergebnis")}</td></tr>
<tr><th scope="row">Buchwert am 31.12.</th><td class="zahl">${geld(a.depot.endbestand.handelsbilanz, "depot.endbestand.handelsbilanz")}</td></tr></tbody></table>`)}
${abschnitt("Bilanz", html`${postentabelle("Vermögen", a.bilanz.aktiva, "holding.aktiva", ["Summe", a.bilanz.summeCent, "holding.bilanz.summeCent"])}
${postentabelle("Kapital und Schulden", a.bilanz.passiva, "holding.passiva", ["Summe", a.bilanz.summeCent, "holding.bilanz.summeCent"])}`)}
${abschnitt("Gewinn und Verlust", postentabelle("Gewinn- und Verlustrechnung", a.guv, "holding.guv", [wort, a.jahresergebnisCent, "holding.jahresergebnisCent"]))}
${a.hinweise.length > 0 && abschnitt("Hinweise", html`<div data-fremd>${punkte(a.hinweise)}</div>`)}
${abschnitt("Noch nicht in der App", html`<p>Offenlegung, Anhang, Ausfüllhilfe und Rechenweg der Steuern zeigt die App bei Holdings noch nicht. Das vollständige Ergebnis liefert der Befehl <code>pnpm steuern holding</code>.</p>`)}
${nichtEnthalten(a.nichtUnterstuetzt)}`);
}

// ---------- Anteilstausch ----------

const NACHWEISSTAND: Record<Nachweisstand, string> = {
  erbracht: "erbracht", verspaetet: "zu spät, bitte klären", anerkannt: "zu spät, aber anerkannt", abgelehnt: "zu spät, nicht anerkannt", abgegeben: "Anteile schon abgegeben, klären", "zu-frueh": "zu früh, noch einmal schicken", fehlt: "fehlt", faellig: "jetzt schicken", kuenftig: "kommt noch",
};
const URTEIL: Record<Urteil, string> = { schaedlich: "Schädlich", unschaedlich: "Unschädlich", "vorher-klaeren": "Vorher klären" };

const SPERRE = { "nicht-moeglich": "Buchwert nach diesen Angaben nicht möglich", "nur-zum-teil": "Buchwert nur zum Teil möglich", offen: null, moeglich: null } as const;

/** Ein Betrag, oder beide Enden, wenn offen ist, welcher gilt */
const vonBis = (von: Cent, bis: Cent, feldVon: string, feldBis: string): Html => (von === bis ? geld(bis, feldBis) : html`${geld(von, feldVon)} bis ${geld(bis, feldBis)}`);

export function anteilstausch(r: Rahmen, d: Tausch): Html {
  const t = d.ergebnis;
  const v = t.versaeumnis;
  const z = t.zwischenwert;
  const bis = t.sperrfrist && `Sperrfrist bis ${tagAlsText(t.sperrfrist.ende)}${t.sperrfrist.stand === "vorbei" ? ", vorbei" : ""}`;
  return geruest(r, "Anteilstausch", d, null, html`${titelblock("Anteile in der Holding", [SPERRE[t.buchwert.ergebnis], bis].filter(Boolean).join(". "))}
${abschnitt("Nächster Schritt", aufgabenblock([d], r.bestand.heute, null))}
${schaetzungsblock(d.schaetzungen)}
${d.fragen.length > 0 && abschnitt("Offene Fragen", fragenliste(d.fragen))}
${v && abschnitt(v.sicher ? v.weitere.length > 0 ? "Wenn die Nachweise wirklich fehlen" : "Wenn der Nachweis wirklich fehlt" : "Wenn der späte Nachweis nicht zählt", html`<div data-fremd>${punkte(v.folgen)}</div>${v.gewinn && v.steuerpflichtig && html`<p>Einbringungsgewinn II: ${vonBis(v.gewinn.von, v.gewinn.bis, "tausch.versaeumnis.gewinn.von", "tausch.versaeumnis.gewinn.bis")}, davon steuerpflichtig ${vonBis(v.steuerpflichtig.von, v.steuerpflichtig.bis, "tausch.versaeumnis.steuerpflichtig.von", "tausch.versaeumnis.steuerpflichtig.bis")}.</p>`}<h3>Das ist noch möglich</h3><div data-fremd>${punkte(v.nochMoeglich)}</div>`)}
${z && abschnitt("Sofort zu versteuern", html`<p>Die Gegenleistung ist um ${geld(z.uebersteigendCent, "tausch.zwischenwert.uebersteigendCent")} zu hoch. Die Holding setzt die Anteile deshalb mit ${geld(z.ansatzCent, "tausch.zwischenwert.ansatzCent")} an.</p>
<p>Gewinn für ${d.jahr}, Kosten abgezogen: ${geld(z.sofortNachKostenCent, "tausch.zwischenwert.sofortNachKostenCent")}, davon steuerpflichtig ${geld(z.sofortSteuerpflichtigNachKostenCent, "tausch.zwischenwert.sofortSteuerpflichtigNachKostenCent")}.</p>
${z.sofortVorKostenCent !== z.sofortNachKostenCent && html`<p>Entsteht später für alle Anteile ein Einbringungsgewinn II, zieht der die Kosten ab. Der sofortige Gewinn steigt dann rückwirkend auf ${geld(z.sofortVorKostenCent, "tausch.zwischenwert.sofortVorKostenCent")}, davon steuerpflichtig ${geld(z.sofortSteuerpflichtigVorKostenCent, "tausch.zwischenwert.sofortSteuerpflichtigVorKostenCent")}.</p>`}`)}
${t.nachweise.length > 0 && abschnitt("Nachweise", html`<table><thead><tr><th scope="col">Stichtag</th><th scope="col">Frist</th><th scope="col">Stand</th></tr></thead>
<tbody>${t.nachweise.map((n) => html`<tr><th scope="row">${datum(n.stichtag)}</th><td>${datum(n.frist)}</td><td>${n.stand === "fehlt" || n.stand === "verspaetet" || n.stand === "abgelehnt" ? html`<span class="warnung">${NACHWEISSTAND[n.stand]}</span>` : NACHWEISSTAND[n.stand]}</td></tr>`)}</tbody></table>`)}
${t.jahre.length > 0 && abschnitt("Wenn die Holding verkauft", html`<p>${t.werte ? "So viel vom Wertzuwachs versteuert der Gründer rückwirkend, wenn die Holding alle eingebrachten Anteile verkauft." : "Je vollem Jahr fällt ein Siebtel weg. Beträge fehlen, siehe Hinweise."}</p>
<table><thead><tr><th scope="col">Bis</th>${t.werte ? html`<th scope="col" class="zahl">Gewinn</th><th scope="col" class="zahl">Steuerpflichtig</th>` : html`<th scope="col">Zu versteuern</th>`}</tr></thead>
<tbody>${t.jahre.map((j) => html`<tr><th scope="row">${datum(j.bis)}</th>${j.gewinn ? html`<td class="zahl">${geld(j.gewinn.gewinnCent, `tausch.jahr.${j.nr}.gewinnCent`)}</td><td class="zahl">${geld(j.gewinn.steuerpflichtigCent, `tausch.jahr.${j.nr}.steuerpflichtigCent`)}</td>` : html`<td>${j.siebtel}/7</td>`}</tr>`)}</tbody></table>`)}
${t.schritte.length > 0 && abschnitt("Eingetragene Schritte", html`<ul class="zeilen">${t.schritte.map((s, i) => html`<li><h3 data-fremd>${s.titel}, ${datum(s.am)}</h3><p><strong>${URTEIL[s.urteil]}.</strong> <span data-fremd>${s.grund}</span></p>${s.folgen.length > 0 && html`<div data-fremd>${punkte(s.folgen)}</div>`}
${s.gewinn && html`<p>Einbringungsgewinn II: ${geld(s.gewinn.gewinnCent, `tausch.schritt.${i}.gewinnCent`)}, davon steuerpflichtig ${geld(s.gewinn.steuerpflichtigCent, `tausch.schritt.${i}.steuerpflichtigCent`)}.</p>`}${s.hoechstens && html`<p>Im ungünstigsten Fall: Einbringungsgewinn II bis ${geld(s.hoechstens.gewinnCent, `tausch.schritt.${i}.hoechstens.gewinnCent`)}, davon steuerpflichtig ${geld(s.hoechstens.steuerpflichtigCent, `tausch.schritt.${i}.hoechstens.steuerpflichtigCent`)}.</p>`}<p class="leise" data-fremd>${s.quellen.map((q) => q.text).join("; ")}</p></li>`)}</ul>${t.gesamt && html`<p>Alles bisher Passierte zusammen: Einbringungsgewinn II ${vonBis(t.gesamt.gewinn.von, t.gesamt.gewinn.bis, "tausch.gesamt.gewinn.von", "tausch.gesamt.gewinn.bis")}, davon steuerpflichtig ${vonBis(t.gesamt.steuerpflichtig.von, t.gesamt.steuerpflichtig.bis, "tausch.gesamt.steuerpflichtig.von", "tausch.gesamt.steuerpflichtig.bis")}. Unklare Schritte und verkaufte Bezugsrechte sind nicht enthalten.</p>`}`)}
${abschnitt("Voraussetzungen für den Buchwert", html`<div data-fremd>${punkte(t.buchwert.voraussetzungen.map((x) => `${x.punkt}: ${{ erfuellt: "ja", "zum-teil": "nur zum Teil", "nicht-erfuellt": "nein", offen: "offen" }[x.stand]}. ${x.text}`))}</div>`)}
${t.hinweise.length > 0 && abschnitt("Hinweise", html`<div data-fremd>${punkte(t.hinweise)}</div>`)}
${t.offeneRechtsfragen.length > 0 && abschnitt("Offene Rechtsfragen", html`<div data-fremd>${punkte(t.offeneRechtsfragen)}</div>`)}
${t.schreiben && abschnitt("Brief an das Finanzamt", html`<p>Die Vorlage liefert der Befehl <code>pnpm steuern anteilstausch</code> mit <code>--schreiben</code>.</p>`)}
${nichtEnthalten(t.nichtUnterstuetzt)}`);
}

// ---------- Schenkung und Erbschaft ----------

/** Wert des Anteils und was in den Jahren danach gilt. Dieselben Angaben wie im Befehl. */
function firmenanteil(f: Firmenanteilergebnis, ganzWeg: boolean): Html {
  const u = ganzWeg ? null : f.ueberwachung;
  return html`${abschnitt("Anteil an der Firma", html`<p><span data-fremd>${f.gesellschaft}</span>: Wert ${geld(f.wertCent, "schenkung.firma.wertCent")}, davon steuerfrei ${geld(f.steuerfreiCent, "schenkung.firma.steuerfreiCent")}.</p>
${f.grund && html`<p>Nicht begünstigt: <span data-fremd>${f.grund}</span></p>`}`)}
${u && abschnitt(`Danach ${u.jahre} Jahre aufpassen`, html`<p>Bis ${datum(u.ende)}. Prüf jedes Jahr nach dem Jahresabschluss:</p>
<ul class="punkte"><li>Anteil behalten, Stammkapital nicht zurückzahlen, keine wichtigen Teile des Betriebs verkaufen.</li>
<li>Ausschüttungen: höchstens ${geld(u.ausschuettung.freiCent, "schenkung.firma.freiCent")} mehr als Gewinne und Einlagen, gezählt bis ${datum(u.ausschuettung.bis)}.${u.ausschuettung.zuVielCent !== null && html` Bisher darüber: ${geld(u.ausschuettung.zuVielCent, "schenkung.firma.zuVielCent")}.`}${u.ausschuettung.offenCent > 0 && html` Offen: Ob der nicht begünstigte Teil von ${geld(u.ausschuettung.offenCent, "schenkung.firma.offenCent")} zusätzlich ausgeschüttet werden darf. Sicher ist nur die Grenze davor.`}</li>
<li>${u.lohnsumme ? html`Löhne: zusammen mindestens ${geld(u.lohnsumme.mindestensCent, "schenkung.firma.mindestensCent")} (${u.lohnsumme.prozent} % der Ausgangslohnsumme).${u.lohnsumme.bisherCent !== null && u.lohnsumme.fehltCent !== null && html` Bisher ${geld(u.lohnsumme.bisherCent, "schenkung.firma.bisherCent")}, es fehlen ${geld(u.lohnsumme.fehltCent, "schenkung.firma.fehltCent")}.`} Wird das verfehlt: Anzeige bis ${datum(u.lohnsumme.anzeigeBis)}.` : "Löhne: keine Mindestsumme nach deinen Angaben."}</li></ul>
<table><thead><tr><th scope="col">Verkauf des ganzen Anteils</th><th scope="col" class="zahl">Vom Abschlag bleiben</th></tr></thead>
<tbody>${u.zeitraeume.map((z) => html`<tr><th scope="row">${datum(z.von)} bis ${datum(z.bis)}</th><td class="zahl">${z.bleibt} von ${u.jahre} Teilen</td></tr>`)}</tbody></table>
<p>Der Abzugsbetrag fällt bei einem Verkauf des ganzen Anteils immer weg. Lass einen Verkauf oder eine Auflösung in die Datei eintragen, dann rechnet das Programm die Nachsteuer.</p>`)}`;
}

/** Steuer, die nach einem Verstoß dazukommt. Dieselben Angaben wie im Befehl. */
function nachsteuer(n: Nachsteuer): Html {
  return html`${abschnitt("Voraussichtliche Nachsteuer", html`<p class="gross">${n.mindestensCent !== null && html`${geld(n.mindestensCent, "schenkung.nachsteuer.mindestensCent")} bis `}${geld(n.nachsteuerCent, "schenkung.nachsteuer.nachsteuerCent")}</p>
<p>Die ganze Steuer nach dem Verstoß ist ${geld(n.neueSteuerCent, "schenkung.nachsteuer.neueSteuerCent")}.</p>
<div data-fremd>${punkte(n.gruende)}</div>
${n.offeneRechtsfragen.length > 0 && html`<h3>Warum zwei Beträge?</h3><p>Das ist rechtlich offen. Im Rechenweg steht die höhere Nachsteuer.</p><div data-fremd>${punkte(n.offeneRechtsfragen)}</div>`}
<h3>Schriftlich beim Finanzamt anzeigen</h3><ul class="punkte">${n.anzeigen.map((a) => html`<li>bis ${datum(a.bis)}: <span data-fremd>${a.was}</span></li>`)}</ul>
<h3>Zur Nachsteuer</h3><div data-fremd>${punkte(n.hinweise)}</div>`)}
${abschnitt("Rechenweg der Nachsteuer", html`${n.rechnung.map((t, i) => html`<table><caption><span data-fremd>${t.titel}</span></caption><tbody>${t.schritte.map((z, j) => html`<tr><th scope="row"><span data-fremd>${z.text}</span></th><td class="zahl">${geld(z.betragCent, `schenkung.nachsteuer.rechnung.${i}.${j}`)}</td></tr>`)}</tbody></table>`)}`)}`;
}

export function schenkung(r: Rahmen, d: Schenkung): Html {
  const s = d.ergebnis;
  const a = s.ausfuellhilfe;
  const wort = s.art === "schenkung" ? "Schenkung" : "Erbschaft";
  const { heute } = r.bestand;
  // Die Anzeige ist einmalig. Auch lange nach der Frist gehört sie offen auf diese Seite.
  const { jetzt, frueher } = aufgaben([d], heute);
  const [erste, ...danach] = [...jetzt, ...frueher];
  return geruest(r, wort, d, null, html`${titelblock(html`<span data-fremd>${wort} von ${s.von} an ${s.an}</span>`, html`${s.am > r.bestand.heute ? "Geplant für den " : ""}${datum(s.am)}`)}
${abschnitt("Nächster Schritt", html`${erste ? naechsterSchritt(erste, heute, null) : html`<p>Eine Anzeige beim Finanzamt ist nach deinen Angaben nicht nötig.</p>`}${danach.length > 0 && aufgabenliste(danach, heute, null)}<p>${s.nachsteuer && `${wort}: `}${s.anzeige.grund}</p>`)}
${schaetzungsblock(d.schaetzungen)}
${d.fragen.length > 0 && abschnitt("Offene Fragen", fragenliste(d.fragen))}
${s.nachsteuer && nachsteuer(s.nachsteuer)}
${abschnitt(`Voraussichtliche Steuer${s.nachsteuer ? " vor dem Verstoß" : ""}`, html`<p class="gross">${geld(s.steuerCent, "schenkung.steuerCent")}</p>
<p>Steuerklasse ${"I".repeat(s.steuerklasse)}, persönlicher Freibetrag ${geld(s.freibetragCent, "schenkung.freibetragCent")} (${s.verhaeltnis}).</p>`)}
${abschnitt("Rechenweg", html`${s.rechnung.map((t, i) => html`<table><caption><span data-fremd>${t.titel}</span></caption><tbody>${t.schritte.map((z, j) => html`<tr><th scope="row"><span data-fremd>${z.text}</span></th><td class="zahl">${geld(z.betragCent, `schenkung.rechnung.${i}.${j}`)}</td></tr>`)}</tbody></table>`)}`)}
${s.firmenanteil && firmenanteil(s.firmenanteil, s.nachsteuer?.ganzWeg ?? false)}
${s.termine.length > 0 && abschnitt("Diese Tage merken", html`<ul class="punkte">${s.termine.map((t) => html`<li>${datum(t.am)}: <span data-fremd>${t.was}</span></li>`)}</ul>`)}
${s.art === "schenkung" && abschnitt("Weitere Schenkungen", html`<p>Freibetrag für weitere Schenkungen derselben Person: noch ${geld(s.freibetragRestCent, "schenkung.freibetragRestCent")}.</p>
<ul class="punkte">${s.zaehltNichtMehr.map((z, i) => html`<li>${geld(z.wertCent, `schenkung.zaehlt.${i}`)} vom ${datum(z.am)} zählen ab ${datum(z.ab)} nicht mehr mit.</li>`)}</ul>`)}
${a && abschnitt("Zeilen in der Steuererklärung", html`<p>Nur nötig, wenn das Finanzamt sie verlangt. Ein Klick auf einen Wert markiert ihn.</p>
${[...new Set(a.eintraege.map((e) => e.vordruck))].map((v) => html`<table class="eintippen"><caption>${v}</caption><thead><tr><th scope="col">Zeile</th><th scope="col">Wofür</th><th scope="col" class="zahl">Eintragen</th></tr></thead><tbody>${a.eintraege.map((e, i) => e.vordruck === v && html`<tr><th scope="row" class="ganz">${e.zeile ?? "offen"}</th>
<td><span data-fremd>${e.was}</span>${e.eintrag && html`<span class="klein"><span data-fremd>${e.eintrag}</span></span>`}</td>
<td class="zahl">${e.wertCent === null ? e.angabe : kopierwert(e.wertCent, `schenkung.zeile.${i}`, String(e.wertCent / 100), e.was)}</td></tr>`)}</tbody></table>`)}
<h3>Anlagen dazu</h3>${a.anlagen.length > 0 ? punkte(a.anlagen) : html`<p>Keine.</p>`}<h3>Zum Ausfüllen</h3><div data-fremd>${punkte(a.hinweise)}</div>`)}
${abschnitt("Hinweise", html`<div data-fremd>${punkte(s.hinweise)}</div>`)}
${s.brief && abschnitt("Brief an das Finanzamt", html`<p>Die Vorlage liefert der Befehl <code>pnpm steuern schenkung</code> mit <code>--schreiben</code>.</p>`)}
${nichtEnthalten(s.nichtUnterstuetzt)}`);
}

// ---------- Grenzen und Fehler ----------

export function grenzen(r: Rahmen): Html {
  return geruest(r, "Was die App nicht kann", null, null, html`${titelblock("Was die App nicht kann", "Ein Werkzeug zum Selbermachen, keine Steuerberatung.")}
${abschnitt("Sie zeigt nur an", punkte([
    "Buchungen erfassen oder ändern: Das macht dein Agent oder du selbst in der Datei.",
    "An das Finanzamt senden: Das machst du in „Mein ELSTER“.",
    "Erkennen, ob eine Meldung abgeschickt ist: Sichtbar ist nur eine gebuchte Zahlung.",
    "Belege auswerten: Sie zeigt Text, Bilder und PDFs, vergleicht sie aber nicht mit der Buchung. PDFs mit Skripten oder Formularen zum Senden zeigt sie nicht.",
    "Den Kontoauszug Zeile für Zeile abgleichen. Bei GmbH und UG vergleicht sie nur den Kontostand, den die Datei nennt.",
    "Bücher festschreiben oder Änderungen protokollieren: Die Dateien lassen sich jederzeit ändern.",
  ]))}
${abschnitt("Fristen", html`<p>Ohne Akten zeigt die App diese Fristen nicht:</p>${punkte(FEHLENDE_FRISTEN)}<p>Mit einer Akte je Person und Firma stehen sie unter <a href="${adresse("/fristen")}">Alle Fristen</a>.</p><p>Sie prüft nicht, welche Steuererklärungen du brauchst. Feiertage, die nur in einzelnen Bundesländern gelten, berücksichtigt sie nicht. Unter „Alle Fristen“ weist sie auf sie hin.</p>`, "fristen")}
${umfang().map((u) => abschnitt(`Nicht unterstützt: ${u.titel}`, html`<div data-fremd>${punkte(u.nichtUnterstuetzt)}
${u.ausschluesse.length > 0 && html`<p>Danach fragt das Programm. Trifft etwas davon zu, bricht es ab:</p>${punkte(u.ausschluesse)}`}</div>`))}
${abschnitt("Gar nicht enthalten", punkte(NIE_ENTHALTEN))}
${abschnitt("Deine Daten", html`<p>Die App läuft nur auf diesem Rechner und ruft nichts aus dem Internet ab. Sie liest nur den Ordner, mit dem du sie gestartet hast. Nach Änderungen an einer Datei die Seite neu laden.</p>`)}`);
}

export function meldung(r: Rahmen | null, titel: string, text: string): Html {
  const leer: Rahmen = { beispiel: false, stand: null, bestand: { heute: "", dateien: [], abschlussdateien: [], sucheBeleg: () => ({ stand: "fehlt", pfade: [] }), wurzel: "", akten: [], andere: [], unlesbar: [], ohneFormat: [], fragenOhneDatei: [], ungebucht: [], inhalt: { dateien: [], versteckt: [], links: 0, vollstaendig: true, gesperrt: [] } } };
  return geruest(r ?? leer, titel, null, null, titelblock(titel, text));
}
