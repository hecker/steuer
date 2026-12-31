import {
  type Anteil, type Buchung, type Cent, type EuerPosition, NIE_ENTHALTEN, type Position, type Posten, type Tag, type Zeitraumstand,
  alsText, tagAlsText, tageZwischen, umfang,
} from "@steuern/rechenkern";
import { type Stand, fehlerhaftText, standText } from "@steuern/umgebung";
import { type Aufgabe, aufgaben } from "./aufgaben.ts";
import type { Bestand, Betrieb, Datei, Frage, Holding, Kaputt } from "./daten.ts";
import { type Html, html } from "./html.ts";
import { ART, STAND, STEUERFALL } from "./worte.ts";

export interface Rahmen {
  bestand: Bestand;
  beispiel: boolean;
  /** null nur vor der Anmeldung */
  stand: Stand | null;
}

type Bereich = "/datei" | "/umsatzsteuer" | "/gewinn" | "/offen" | "/buchungen";

/** Immer relativ: Die Seiten liegen unter einem zufälligen Pfad, den nur der Server kennt. */
export function adresse(weg: string, werte: Record<string, string> = {}): string {
  const suche = new URLSearchParams(werte).toString();
  return `.${weg}${suche && `?${suche}`}`;
}

// ---------- Bausteine ----------

/** `feld` benennt die Zahl, damit Tests sie mit der Ausgabe der Befehle vergleichen können. */
const geld = (cent: Cent, feld: string, text = alsText(cent)): Html => html`<data value="${cent}" data-feld="${feld}">${text}</data>`;
const datum = (t: Tag): Html => html`<time datetime="${t}">${tagAlsText(t)}</time>`;
const wochentag = (t: Tag): string => new Intl.DateTimeFormat("de-DE", { weekday: "long", timeZone: "UTC" }).format(new Date(`${t}T00:00:00Z`));

function abstand(heute: Tag, bis: Tag): string {
  const tage = tageZwischen(heute, bis);
  if (tage === 0) return "heute";
  if (tage < 0) return tage === -1 ? "seit gestern vorbei" : `seit ${-tage} Tagen vorbei`;
  return tage === 1 ? "morgen" : `noch ${tage} Tage`;
}

function zahlung(cent: Cent, feld: string, erledigt = false): Html {
  if (cent === 0) return geld(0, feld);
  return html`${geld(cent, feld, alsText(Math.abs(cent)))} ${cent > 0 ? (erledigt ? "gezahlt" : "zahlen") : erledigt ? "erstattet" : "zurück"}`;
}

const abschnitt = (titel: string, inhalt: Html, anker: string | null = null): Html => html`<section${anker && html` id="${anker}"`}><h2>${titel}</h2><div class="inhalt">${inhalt}</div></section>`;
const punkte = (texte: readonly (string | Html)[]): Html => html`<ul class="punkte">${texte.map((t) => html`<li>${t}</li>`)}</ul>`;

const nichtEnthalten = (liste: readonly string[]): Html => abschnitt("Nicht enthalten", html`<p>Trifft etwas davon zu, stimmt dieses Ergebnis nicht:</p><div data-fremd>${punkte(liste)}</div>`);

const NICHT_ENTHALTEN = /^(.*nicht enthalten: )(.+)\.$/;

/** Hinweise nennen Buchungen mit ihrer Kennung: in „…“ oder als Liste am Ende. Hier steht stattdessen ihr Text und führt zu ihr. */
function hinweis(d: Betrieb, text: string): Html {
  const verweis = (id: string, sonst: string): Html | string => {
    const b = d.buchhaltung.buchungen.find((x) => x.id === id);
    return b ? html`<a href="${buchungsadresse(d, id)}">${b.text}</a>` : sonst;
  };
  const liste = NICHT_ENTHALTEN.exec(text);
  if (liste) return html`${liste[1]}${(liste[2] ?? "").split(", ").map((id, i) => html`${i > 0 && ", "}${verweis(id, id)}`)}.`;
  // „Laptop“ (a01) oder nur „a01“
  return html`${text.split(/(„[^“]+“ \([^)]+\)|„[^“]+“)/).map((teil) => {
    const [, wort = "", kennung = null] = /^„([^“]+)“(?: \(([^)]+)\))?$/.exec(teil) ?? [];
    if (!wort) return teil;
    return kennung !== null && d.buchhaltung.buchungen.some((b) => b.id === kennung) ? verweis(kennung, teil) : html`${verweis(wort, `„${wort}“`)}${kennung !== null && ` (${kennung})`}`;
  })}`;
}

/** Wie bei den Befehlen: erst die Hinweise zur ganzen Datei, dann die zum Ergebnis. */
function hinweise(d: Betrieb, zumErgebnis: readonly string[]): Html | null {
  const texte = [...new Set([...d.hinweise, ...zumErgebnis])];
  return texte.length === 0 ? null : abschnitt("Hinweise", html`<div data-fremd>${punkte(texte.map((t) => hinweis(d, t)))}</div>`);
}

const buchungsadresse = (d: Betrieb, id: string): string => adresse("/buchung", { datei: d.pfad, id });
const zeitraumadresse = (d: Betrieb, zeitraum: string): string => adresse("/umsatzsteuer", { datei: d.pfad, zeitraum });

function geruest(r: Rahmen, titel: string, datei: Datei | null, bereich: Bereich | null, inhalt: Html): Html {
  const wege: readonly (readonly [Bereich, string])[] = [
    ["/datei", "Übersicht"], ["/umsatzsteuer", "Umsatzsteuer"], ["/gewinn", "Gewinn"], ["/offen", "Offen"], ["/buchungen", "Buchungen"],
  ];
  return html`<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titel} · steuern</title>
<link rel="icon" href="./zeichen.svg" type="image/svg+xml">
<link rel="stylesheet" href="./stil.css">
</head>
<body>
<a class="sprung" href="#inhalt">Zum Inhalt</a>
<header class="kopf">
<a href="./">steuern</a>
${datei?.art === "betrieb" && html`<nav aria-label="Bereiche">${wege.map(([weg, text]) =>
    html`<a href="${adresse(weg, { datei: datei.pfad })}"${weg === bereich && html` aria-current="page"`}>${text}</a>`)}</nav>`}
</header>
${r.stand?.fehlerhaft && html`<p class="band warnung" data-fremd><strong>Achtung:</strong> ${fehlerhaftText(r.stand.fehlerhaft)}</p>`}
${r.beispiel && html`<p class="band">Beispiel mit erfundenen Zahlen, gerechnet für den ${datum(r.bestand.heute)}.</p>`}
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

const titelblock = (titel: string | Html, unter: Html | string | null = null): Html => html`<div class="titel"><h1>${titel}</h1>${unter && html`<p class="leise">${unter}</p>`}</div>`;

// ---------- Als Nächstes ----------

function aufgabentext(a: Aufgabe): string {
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
  if (a.datei.art === "betrieb" && a.zeitraum) return zeitraumadresse(a.datei, a.zeitraum);
  if (a.datei.art === "betrieb" && a.datei.euer) return adresse("/gewinn", { datei: a.datei.pfad });
  return adresse("/datei", { datei: a.datei.pfad });
}

function aufgabenblock(dateien: readonly Datei[], heute: Tag, name: ((d: Datei) => string) | null): Html {
  const { jetzt, frueher } = aufgaben(dateien, heute);
  return html`${jetzt.length === 0 ? html`<p>Gerade steht nichts an.</p>` : aufgabenliste(jetzt, heute, name)}
${frueher.length > 0 && html`<details><summary>${frueher.length === 1 ? "1 frühere Frist" : `${frueher.length} frühere Fristen`}: Bitte prüfe, ob das erledigt ist</summary>${aufgabenliste(frueher, heute, name)}</details>`}
<p>Nicht alle Fristen stehen hier. <a href="${adresse("/grenzen")}#fristen">Was fehlt</a></p>`;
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
  "Jahresabschluss bei UG und GmbH ohne Holdingdatei",
  "Fristen aus Bescheiden",
  "Fristverlängerungen vom Finanzamt",
];

// ---------- Startseite ----------

const VERGLEICH = html`<p>Der Agent legt die Buchungsdatei an, z. B. <code>buchungen-2026.json</code>. Bitte ihn darum, oder schreib sie selbst nach der Anleitung in <code>docs/buchungsdatei.md</code>. Danach diese Seite neu laden.</p>`;

function fragenliste(fragen: readonly Frage[]): Html {
  return html`<div data-fremd>${punkte(fragen.map((f) => f.text))}</div><p class="leise">Aus <span data-fremd>${[...new Set(fragen.map((f) => f.quelle))].join(", ")}</span></p>`;
}

const firmaJahr = (d: Datei): string => (d.art === "kaputt" ? d.pfad : `${d.firma}, ${d.jahr}`);

/** Gleiche Firma und gleiches Jahr, z. B. eine Kopie der Datei */
const doppelt = (alle: readonly Datei[], d: Datei): boolean => d.art !== "kaputt" && alle.some((x) => x !== d && x.art === d.art && firmaJahr(x) === firmaJahr(d));
const dateiname = (alle: readonly Datei[], d: Datei): string => (doppelt(alle, d) ? `${firmaJahr(d)} (${d.pfad})` : firmaJahr(d));

function ordnerhinweise({ inhalt, andere, dateien, heute }: Bestand): Html | null {
  const mehrfach = dateien.filter((d) => doppelt(dateien, d));
  const jahr = Number(heute.slice(0, 4));
  const jahre = dateien.map((d) => (d.art === "kaputt" ? (d.jahrFehlt ?? jahr) : d.jahr));
  const texte = [
    ...(mehrfach.length === 0 ? [] : [`Für dieselbe Firma und dasselbe Jahr gibt es mehrere Dateien: ${mehrfach.map((d) => d.pfad).join(", ")}. Ist eine davon eine Kopie, nimm sie aus dem Ordner.`]),
    ...(jahre.length === 0 || jahre.some((j) => j >= jahr) ? [] : [`Für ${jahr} liegt noch keine Datei im Ordner. Fristen für ${jahr} fehlen deshalb.`]),
    ...(inhalt.vollstaendig ? [] : ["Der Ordner ist sehr groß oder tief verschachtelt. Die App hat nicht alles durchsucht. Wähle besser nur den Ordner mit deinen Steuern."]),
    ...(inhalt.gesperrt.length === 0 ? [] : [`Diese Ordner lassen sich nicht öffnen: ${inhalt.gesperrt.join(", ")}.`]),
    ...(inhalt.links === 0 ? [] : [`Übergangene Verknüpfungen (symbolische Links): ${inhalt.links}. Die App öffnet nur, was wirklich im Ordner liegt.`]),
    ...(andere.length === 0 ? [] : [`Diese JSON-Dateien haben ein anderes Format und werden nicht gezeigt: ${andere.join(", ")}.`]),
  ];
  return texte.length === 0 ? null : abschnitt("Zum Ordner", html`<div data-fremd>${punkte(texte)}</div>`);
}

export function startseite(r: Rahmen): Html {
  const { bestand } = r;
  if (bestand.dateien.length === 0) {
    return geruest(r, "Leerer Ordner", null, null, html`${titelblock("Hier ist noch keine Buchungsdatei", "Der Ordner ist geöffnet, aber ohne Buchungen gibt es keine Zahlen.")}
${abschnitt("So geht es weiter", VERGLEICH)}
${bestand.fragenOhneDatei.length > 0 && abschnitt("Offene Fragen", fragenliste(bestand.fragenOhneDatei))}
${ordnerhinweise(bestand)}`);
  }
  return geruest(r, "Als Nächstes", null, null, html`${titelblock("Als Nächstes", html`Stand ${datum(bestand.heute)}, aus allen Dateien im Ordner`)}
${abschnitt("Fristen", aufgabenblock(bestand.dateien, bestand.heute, (d) => (doppelt(bestand.dateien, d) || d.art === "kaputt" ? dateiname(bestand.dateien, d) : d.firma)))}
${abschnitt("Dateien", html`<ul class="zeilen">${bestand.dateien.map((d) => html`<li><a href="${adresse("/datei", { datei: d.pfad })}" data-fremd>${dateiname(bestand.dateien, d)}</a>
<span class="leise">${d.art === "kaputt" ? d.jahrFehlt !== null ? `${d.jahrFehlt} geht noch nicht` : html`<span class="warnung">nicht lesbar</span>` : d.art === "holding" ? "Jahresabschluss Holding" : "Umsatzsteuer und Gewinn"}</span></li>`)}</ul>`)}
${bestand.fragenOhneDatei.length > 0 && abschnitt("Offene Fragen", fragenliste(bestand.fragenOhneDatei))}
${ordnerhinweise(bestand)}`);
}

export function kaputtseite(r: Rahmen, d: Kaputt): Html {
  if (d.jahrFehlt !== null) {
    return geruest(r, "Jahr geht noch nicht", d, null, html`${titelblock(`${d.jahrFehlt} geht noch nicht`, "An der Datei muss deshalb nichts falsch sein. Bitte ändere das Jahr darin nicht.")}
${abschnitt("Warum", html`<div data-fremd>${punkte(d.fehler)}</div><p>Sobald es eine neue Fassung mit den Regeln für ${d.jahrFehlt} gibt, zeigt die App auch diese Datei.</p>`)}`);
  }
  return geruest(r, "Datei nicht lesbar", d, null, html`${titelblock("Diese Datei lässt sich nicht auswerten", "Deshalb gibt es hier keine Zahlen. Die App rechnet nie mit einem Teil der Datei.")}
${abschnitt("Was nicht stimmt", html`<div data-fremd>${punkte(d.fehler)}</div>`)}
${abschnitt("So geht es weiter", html`<p>Gib die Meldungen deinem Agenten und bitte ihn, die Datei zu berichtigen. Danach diese Seite neu laden.</p>`)}`);
}

// ---------- Übersicht eines Betriebs ----------

const vorlaeufig = (d: Betrieb, heute: Tag): boolean => heute <= `${d.jahr}-12-31`;
const ohneBeleg = (d: Betrieb): Buchung[] => d.buchhaltung.buchungen.filter((b) => d.belege.get(b.id) === "fehlt");
const belegWeg = (d: Betrieb): Buchung[] => d.buchhaltung.buchungen.filter((b) => ["nicht-gefunden", "unbekannt"].includes(d.belege.get(b.id) ?? ""));

const programmhinweise = (d: Betrieb): string[] => [...new Set([...d.hinweise, ...(d.euer?.hinweise ?? [])])];

export function uebersicht(r: Rahmen, d: Betrieb): Html {
  const { heute } = r.bestand;
  const zahl = (liste: readonly unknown[], eins: string, viele: string): string[] => (liste.length === 0 ? [] : [liste.length === 1 ? `1 ${eins}` : `${liste.length} ${viele}`]);
  const unbezahlt = new Set(d.offeneZahlungen.map((o) => o.id));
  // Was schon als Rechnung ohne Zahlung zählt, nicht noch einmal als Hinweis zählen
  const programm = programmhinweise(d).filter((t) => !NICHT_ENTHALTEN.exec(t)?.[2]?.split(", ").every((id) => unbezahlt.has(id)));
  const offen = [
    ...zahl(d.fragen, "offene Frage", "offene Fragen"),
    ...zahl(d.offeneZahlungen, "Rechnung ohne Zahlung", "Rechnungen ohne Zahlung"),
    ...zahl(ohneBeleg(d), "Buchung ohne Beleg", "Buchungen ohne Beleg"),
    ...zahl(belegWeg(d), "Beleg nicht im Ordner gefunden", "Belege nicht im Ordner gefunden"),
    ...zahl(programm, "Hinweis vom Programm", "Hinweise vom Programm"),
  ];
  return geruest(r, "Übersicht", d, "/datei", html`${titelblock("Übersicht", d.geaendert && html`Datei vom ${d.geaendert.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}, ${d.geaendert.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`)}
${abschnitt("Als Nächstes", aufgabenblock([d], heute, null))}
${abschnitt("Umsatzsteuer", d.voranmeldungen.length === 0
    ? html`<p>Laut Buchungsdatei ist die Firma von Voranmeldungen befreit. Die Jahreserklärung erstellt dieses Werkzeug nicht.</p>`
    : zeitraumliste(d))}
${abschnitt("Einnahmen, Ausgaben, Gewinn", d.euer
    ? html`${vorlaeufig(d, heute) && html`<p>Vorläufig, das Jahr läuft noch.</p>`}<dl class="summen">
<div><dt>Einnahmen</dt><dd>${geld(d.euer.summeEinnahmen.betragCent, "euer.summeEinnahmen")}</dd></div>
<div><dt>Ausgaben</dt><dd>${geld(d.euer.summeAusgaben.betragCent, "euer.summeAusgaben")}</dd></div>
<div class="ergebnis"><dt>${d.euer.gewinnCent >= 0 ? "Gewinn" : "Verlust"}</dt><dd>${geld(d.euer.gewinnCent, "euer.gewinnCent", alsText(Math.abs(d.euer.gewinnCent)))}</dd></div>
</dl><p><a href="${adresse("/gewinn", { datei: d.pfad })}">Alle Posten ansehen</a></p>`
    : html`<div data-fremd>${punkte(d.euerFehler)}</div>`)}
${abschnitt("Offen", offen.length === 0
    ? html`<p>In den Dateien ist nichts als offen erkennbar.</p>`
    : html`${punkte(offen)}<p><a href="${adresse("/offen", { datei: d.pfad })}">Alles Offene ansehen</a></p>`)}
${ordnerhinweise(r.bestand)}`);
}

function zeitraumliste(d: Betrieb): Html {
  return html`<table><thead><tr><th scope="col">Zeitraum</th><th scope="col" class="zahl">Betrag</th></tr></thead><tbody>${d.voranmeldungen.map((z) => html`<tr>
<th scope="row"><a href="${zeitraumadresse(d, z.zeitraum.schluessel)}">${z.zeitraum.bezeichnung}</a><span class="klein${(z.stand === "fehler" || z.stand === "frist-vorbei" || z.stand === "weicht-ab") && " warnung"}">${STAND[z.stand]}</span></th>
<td class="zahl">${z.voranmeldung && z.stand === "weicht-ab" && z.gebuchtCent !== null ? abweichung(z.voranmeldung.vorauszahlungCent, z.gebuchtCent, z.zeitraum.schluessel) : z.voranmeldung && z.stand !== "kommt" && (z.voranmeldung.abgabe.noetig || z.voranmeldung.vorauszahlungCent !== 0) ? zahlung(z.voranmeldung.vorauszahlungCent, `ustva.${z.zeitraum.schluessel}.vorauszahlungCent`, z.stand === "gebucht") : "–"}</td>
</tr>`)}</tbody></table>`;
}

// ---------- Umsatzsteuer ----------

/** Warum ein gemischt genutztes Gerät in einer Zeile steht, in der man keinen Kauf erwartet. `stelle` ist die Kennzahl der Voranmeldung oder der Schlüssel der EÜR-Zeile. */
function geraetGrund(b: Buchung | undefined, stelle: string): string | null {
  if (b?.art !== "anlage" || !b.gemischteNutzung) return null;
  const { einkommensteuer, umsatzsteuer: zuordnung } = b.gemischteNutzung;
  if (stelle === "81") return "Private Nutzung, zählt wie ein Umsatz";
  if (stelle === "vereinnahmteUmsatzsteuer" || (stelle === "entnahmen" && einkommensteuer === "privat")) return "Umsatzsteuer auf die private Nutzung";
  if (stelle === "entnahmen" && zuordnung === "ganz") return "Private Nutzung mit Umsatzsteuer";
  if (stelle === "nutzungsentnahme" || stelle === "entnahmen") return "Private Nutzung";
  if (stelle === "uebrige" || stelle === "einlagen") return "Betrieblicher Teil der Abschreibung";
  return null;
}

function herkunft(d: Betrieb, stelle: string, anteile: readonly Anteil[], summeCent: Cent, gemeldetCent: Cent, feld: string, abweichung: string): Html {
  return html`<table><thead><tr><th scope="col">Buchung</th><th scope="col" class="zahl">Beitrag</th></tr></thead>
<tbody>${anteile.map((a) => {
    const b = d.buchhaltung.buchungen.find((x) => x.id === a.id);
    return html`<tr><th scope="row"><a href="${buchungsadresse(d, a.id)}" data-fremd>${b?.text ?? a.id}</a>${b && html`<span class="klein">${geraetGrund(b, stelle) ?? wannUndBeleg(d, b)}</span>`}</th><td class="zahl">${geld(a.betragCent, `${feld}.anteil.${a.id}`)}</td></tr>`;
  })}</tbody>
<tfoot><tr><th scope="row">Zusammen${summeCent !== gemeldetCent && html`<span class="klein">${abweichung}</span>`}</th><td class="zahl">${geld(summeCent, `${feld}.summeAnteileCent`)}</td></tr></tfoot></table>`;
}

function wannUndBeleg(d: Betrieb, b: Buchung): Html {
  const tag = "zahlungsdatum" in b ? b.zahlungsdatum : null;
  const wann = "zahlungsdatum" in b ? (tag ? html`Bezahlt am ${datum(tag)}` : html`Noch nicht bezahlt`) : html`Angabe für das Jahr`;
  return html`${wann}${belegkurz(d, b)}`;
}

function belegkurz(d: Betrieb, b: Buchung): Html | null {
  const stand = d.belege.get(b.id);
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
${abschnitt("Voranmeldung", html`<p>Laut Buchungsdatei ist die Firma von Voranmeldungen befreit. Die Jahreserklärung erstellt dieses Werkzeug nicht.</p>`)}`);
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
${abschnitt(ergebnis > 0 ? "Zu zahlen" : ergebnis < 0 ? "Erstattung" : "Ergebnis", html`<p class="gross">${geld(ergebnis, `${feld}.vorauszahlungCent`, alsText(Math.abs(ergebnis)))}</p>
${v.abgabe.noetig
    ? html`<p>Meldung${ergebnis > 0 && " und Zahlung"} bis ${wochentag(v.frist.faellig)}, ${datum(v.frist.faellig)}${z.stand === "zu-tun" && html` (${abstand(heute, v.frist.faellig)})`}.
${v.frist.verschobenWegen && html`Der ${datum(v.frist.gesetzlich)} ist kein Werktag (${v.frist.verschobenWegen}).`}${v.frist.dauerfristverlaengerung && " Mit Dauerfristverlängerung."}</p>`
    : html`<p data-fremd>${v.abgabe.grund}</p>`}
${v.nullmeldung && v.abgabe.noetig && html`<p>Keine Umsätze und keine Vorsteuer: Eine Nullmeldung ist trotzdem abzugeben.</p>`}
${d.buchhaltung.firma.umsatzsteuer === "kleinunternehmer" && v.abgabe.noetig && html`<p>Auch Kleinunternehmer schulden die Steuer nach § 13b und müssen sie für diesen Zeitraum melden. Vorsteuer gibt es nicht.</p>`}
${z.gebuchtCent !== null && html`<p>Gebucht: ${z.gebuchtCent === 0 ? geld(0, `gebucht.${z.zeitraum.schluessel}`) : html`${geld(z.gebuchtCent, `gebucht.${z.zeitraum.schluessel}`, alsText(Math.abs(z.gebuchtCent)))} ${z.gebuchtCent > 0 ? "an das Finanzamt gezahlt" : "vom Finanzamt erstattet"}`}.
${z.stand === "weicht-ab" && html`<span class="warnung">Das passt nicht zur Berechnung.</span> Vielleicht kam später eine Buchung dazu. Bitte klären.`}</p>`}`)}
${abschnitt("Kennzahlen für ELSTER", html`<p class="leise">Tippe auf eine Zeile und du siehst, aus welchen Belegen die Zahl entsteht.</p>
<ul class="postenliste">${v.positionen.map((p) => kennzahlzeile(d, p, feld))}</ul>
<dl class="summen"><div><dt>Umsatzsteuer</dt><dd>${geld(v.umsatzsteuerCent, `${feld}.umsatzsteuerCent`)}</dd></div>
<div><dt>Abziehbare Vorsteuer</dt><dd>${geld(v.vorsteuerCent, `${feld}.vorsteuerCent`)}</dd></div></dl>
<p>Kennzahl 83 muss in „Mein ELSTER“ genau gleich sein. Wenn nicht, sende nichts ab und such erst den Unterschied.</p>`)}
${hinweise(d, v.hinweise)}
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

export function gewinn(r: Rahmen, d: Betrieb): Html {
  const e = d.euer;
  if (!e) {
    return geruest(r, "Gewinn", d, "/gewinn", html`${titelblock(`Gewinn ${d.jahr}`, "Dafür gibt es kein Ergebnis.")}
${abschnitt("Warum", html`<div data-fremd>${punkte(d.euerFehler)}</div>`)}`);
  }
  const wort = e.gewinnCent >= 0 ? "Gewinn" : "Verlust";
  return geruest(r, wort, d, "/gewinn", html`${titelblock(`${wort} ${d.jahr}`, html`Einnahmenüberschussrechnung (EÜR)${vorlaeufig(d, r.bestand.heute) && ". Vorläufig, das Jahr läuft noch."}`)}
${abschnitt(wort, html`<p class="gross">${geld(e.gewinnCent, "euer.gewinnCent", alsText(Math.abs(e.gewinnCent)))}</p><p>Es zählt, was in diesem Jahr bezahlt wurde.${d.buchhaltung.firma.umsatzsteuer !== "kleinunternehmer" && " Die Umsatzsteuer ist dabei Einnahme und Ausgabe."}</p>`)}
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
${e.aveuer.length > 0 && abschnitt("Anlage AVEÜR", html`<details><summary>Zeilen für das Anlageverzeichnis in ELSTER</summary>${euerliste(d, e.aveuer)}</details>`)}
${hinweise(d, e.hinweise)}
${nichtEnthalten(e.nichtUnterstuetzt)}`);
}

// ---------- Offen ----------

function buchungsliste(d: Betrieb, liste: readonly { id: string; rechts: Html }[]): Html {
  return html`<ul class="zeilen paarweise">${liste.map(({ id, rechts }) => {
    const b = d.buchhaltung.buchungen.find((x) => x.id === id);
    return html`<li><a href="${buchungsadresse(d, id)}" data-fremd>${b?.text ?? id}</a><span>${rechts}</span></li>`;
  })}</ul>`;
}

export function offenes(r: Rahmen, d: Betrieb): Html {
  const eingang = d.offeneZahlungen.filter((o) => o.richtung === "eingang");
  const ausgang = d.offeneZahlungen.filter((o) => o.richtung === "ausgang");
  const zahlungen = (liste: typeof eingang): Html => buchungsliste(d, liste.map((o) => ({ id: o.id, rechts: html`${geld(o.betragCent, `offen.${o.id}`)}, Rechnung vom ${datum(o.rechnungsdatum)}` })));
  const kein = ohneBeleg(d);
  const weg = belegWeg(d);
  const programm = programmhinweise(d);
  const leer = d.fragen.length + d.offeneZahlungen.length + kein.length + weg.length + programm.length === 0;
  return geruest(r, "Offen", d, "/offen", html`${titelblock("Offen", "Offene Fragen und fehlende Belege können die Zahlen noch ändern.")}
${leer && abschnitt("Alles da", html`<p>In den Dateien ist nichts als offen erkennbar.</p>`)}
${d.fragen.length > 0 && abschnitt("Offene Fragen", html`${fragenliste(d.fragen)}<p class="leise">Beantworte sie deinem Agenten. Er trägt die Antwort ein.</p>`)}
${eingang.length > 0 && abschnitt("Du bekommst noch Geld", zahlungen(eingang))}
${ausgang.length > 0 && abschnitt("Du musst noch zahlen", zahlungen(ausgang))}
${kein.length > 0 && abschnitt("Kein Beleg genannt", buchungsliste(d, kein.map((b) => ({ id: b.id, rechts: wannUndBeleg(d, b) }))))}
${weg.length > 0 && abschnitt("Beleg nicht im Ordner gefunden", html`<p class="leise">Die Buchung nennt eine Datei, die hier nicht liegt.</p>${buchungsliste(d, weg.map((b) => ({ id: b.id, rechts: html`<span data-fremd>${b.beleg}</span>` })))}`)}
${hinweise(d, programm)}
${abschnitt("Was hier nicht auffällt", html`<p>Den Kontoauszug und den Inhalt der Belege liest die App nicht. Eine Zahlung ohne Buchung oder ein Beleg, den niemand gebucht hat, erscheint hier deshalb nicht. Das gleicht dein Agent mit dir ab.</p>`)}
${ordnerhinweise(r.bestand)}`);
}

// ---------- Buchungen ----------

const betragVon = (b: Buchung): Cent | null => ("netto" in b ? b.netto : "betrag" in b ? b.betrag : null);

export function buchungen(r: Rahmen, d: Betrieb): Html {
  const tag = (b: Buchung): Tag => ("rechnungsdatum" in b ? b.rechnungsdatum : "zahlungsdatum" in b ? b.zahlungsdatum : "");
  const liste = [...d.buchhaltung.buchungen].sort((a, b) => (tag(a) < tag(b) ? 1 : tag(a) > tag(b) ? -1 : 0));
  return geruest(r, "Buchungen", d, "/buchungen", html`${titelblock("Buchungen", `${liste.length} Einträge, neueste zuerst. Rechnungen ohne Umsatzsteuer (netto).`)}
<section class="breit"><h2 class="nur-vorlesen">Alle Buchungen</h2>${liste.length === 0 ? html`<p>Noch keine Buchungen.</p>` : html`<table><thead><tr><th scope="col">Buchung</th><th scope="col" class="zahl">Betrag</th></tr></thead><tbody>${liste.map((b) => {
    const cent = betragVon(b);
    return html`<tr><th scope="row"><a href="${buchungsadresse(d, b.id)}" data-fremd>${b.text}</a><span class="klein">${ART[b.art]}. ${wannUndBeleg(d, b)}</span></th>
<td class="zahl">${cent !== null ? geld(cent, `buchung.${b.id}.betrag`) : b.art === "homeoffice" ? `${b.tage} Tage` : b.art === "kilometer" ? `${b.kilometer} km` : "–"}</td></tr>`;
  })}</tbody></table>`}</section>`);
}

const BELEG: Readonly<Record<string, string>> = {
  gefunden: "liegt im Ordner", "nicht-gefunden": "nicht im Ordner gefunden", "nur-text": "kein Dateiname, bitte selbst nachsehen", unbekannt: "nicht geprüft, der Ordner wurde nicht ganz durchsucht",
};

export function buchung(r: Rahmen, d: Betrieb, b: Buchung): Html {
  const zeilen: (readonly [string, Html | string | null])[] = [
    ["Art", ART[b.art]],
    ["Steuerfall", "steuerfall" in b ? STEUERFALL[b.steuerfall] : null],
    ["Netto", "netto" in b ? geld(b.netto, `buchung.${b.id}.betrag`) : null],
    ["Umsatzsteuer", "steuer" in b && b.steuer !== 0 ? geld(b.steuer, `buchung.${b.id}.steuer`) : null],
    ["Abgebucht", "zahlbetrag" in b && b.zahlbetrag !== null ? geld(b.zahlbetrag, `buchung.${b.id}.zahlbetrag`) : null],
    ["Betrag", "betrag" in b ? html`${geld(b.betrag, `buchung.${b.id}.betrag`)}${b.art === "umsatzsteuer" && ` ${b.richtung} für ${b.fuer}`}` : null],
    ["Tage", b.art === "homeoffice" ? String(b.tage) : null],
    ["Kilometer", b.art === "kilometer" ? String(b.kilometer) : null],
    ["Nutzung", "gemischteNutzung" in b && b.gemischteNutzung ? `${b.gemischteNutzung.betrieblichProzent} % betrieblich, ${100 - b.gemischteNutzung.betrieblichProzent} % privat` : null],
    ["Vorsteuer", "vorsteuerabzug" in b && !b.vorsteuerabzug && b.steuerfall !== "ohne-umsatzsteuer" ? "wird nicht abgezogen" : null],
    ["Leistung", "leistungsdatum" in b ? datum(b.leistungsdatum) : null],
    ["Rechnung", "rechnungsdatum" in b ? datum(b.rechnungsdatum) : null],
    ["Zahlung", "zahlungsdatum" in b ? (b.zahlungsdatum ? datum(b.zahlungsdatum) : html`<span class="warnung">noch offen</span>`) : null],
    ["Beleg", d.belege.has(b.id) || b.beleg ? (b.beleg ? html`<span data-fremd>${b.beleg}</span><span class="klein">${BELEG[d.belege.get(b.id) ?? "nur-text"]}</span>` : html`<span class="warnung">nicht genannt</span>`) : null],
    ["Notiz", b.notiz ? html`<span data-fremd>${b.notiz}</span>` : null],
    ["Kennung in der Datei", html`<span data-fremd>${b.id}</span>`],
  ];
  const zusatz = (stelle: string): string => { const grund = geraetGrund(b, stelle); return grund ? `. ${grund}` : ""; };
  const ust = d.voranmeldungen.flatMap((z) => (z.voranmeldung?.positionen ?? []).flatMap((p) => p.anteile.filter((a) => a.id === b.id).map((a) => ({
    ziel: zeitraumadresse(d, z.zeitraum.schluessel), wo: `Voranmeldung ${z.zeitraum.bezeichnung}`, was: html`Kennzahl ${p.kennzahl}: ${p.text}${zusatz(p.kennzahl)}`, cent: a.betragCent, feld: `ustva.${z.zeitraum.schluessel}.${p.kennzahl}.anteil.${b.id}`,
  }))));
  const e = d.euer;
  const euer = (e ? [...e.einnahmen, ...e.ausgaben, ...e.nachrichtlich] : []).flatMap((p) => p.anteile.filter((a) => a.id === b.id).map((a) => ({
    ziel: adresse("/gewinn", { datei: d.pfad }), wo: `EÜR ${d.jahr}`, was: html`Zeile ${p.zeile}: ${p.text}${zusatz(p.schluessel)}${p.summeAnteileCent !== p.betragCent && html`. Es gilt ein Höchstbetrag: Insgesamt zählen nur ${geld(p.betragCent, `euer.${p.schluessel}`)}`}`, cent: a.betragCent, feld: `euer.${p.schluessel}.anteil.${b.id}`,
  })));
  const stellen = [...ust, ...euer];
  return geruest(r, "Buchung", d, null, html`${titelblock(html`<span data-fremd>${b.text}</span>`)}
${abschnitt("Angaben", html`<dl class="paare">${zeilen.filter(([, wert]) => wert !== null).map(([name, wert]) => html`<div><dt>${name}</dt><dd>${wert}</dd></div>`)}</dl>`)}
${abschnitt("Zählt hier mit", stellen.length === 0
    ? html`<p>In den Zahlen für ${d.jahr} kommt diese Buchung nicht vor.${"zahlungsdatum" in b && b.zahlungsdatum === null && " Sie ist noch nicht bezahlt."}${!d.euer && " Den Gewinn berechnet die App für diese Firma nicht."}</p>`
    : html`<table><thead><tr><th scope="col">Wo</th><th scope="col" class="zahl">Beitrag</th></tr></thead><tbody>${stellen.map((s) =>
      html`<tr><th scope="row"><a href="${s.ziel}">${s.wo}</a><span class="klein">${s.was}</span></th><td class="zahl">${geld(s.cent, s.feld)}</td></tr>`)}</tbody></table>`)}`);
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
  return geruest(r, "Holding", d, null, html`${titelblock(`Jahresabschluss ${d.jahr}`, heute <= `${d.jahr}-12-31` ? "Vorläufig, das Jahr läuft noch." : null)}
${abschnitt("Als Nächstes", aufgabenblock([d], heute, null))}
${d.fragen.length > 0 && abschnitt("Offene Fragen", fragenliste(d.fragen))}
${abschnitt(wort, html`<p class="gross">${geld(a.jahresergebnisCent, "holding.jahresergebnisCent", alsText(Math.abs(a.jahresergebnisCent)))}</p>
${a.annahmen.length > 0 && html`<p>Gerechnet mit diesen Annahmen:</p><div data-fremd>${punkte(a.annahmen.map((x) => `${x.thema}: ${x.text}`))}</div>`}`)}
${abschnitt("Steuern", html`<table><tbody>
${steuerzeile("Körperschaftsteuer", a.koerperschaftsteuer.koerperschaftsteuer, -a.koerperschaftsteuer.erstattungKoerperschaftsteuer, "holding.koerperschaftsteuer.koerperschaftsteuer", "holding.koerperschaftsteuer.-erstattungKoerperschaftsteuer")}
${steuerzeile("Solidaritätszuschlag", a.koerperschaftsteuer.solidaritaetszuschlag, -a.koerperschaftsteuer.erstattungSolidaritaetszuschlag, "holding.koerperschaftsteuer.solidaritaetszuschlag", "holding.koerperschaftsteuer.-erstattungSolidaritaetszuschlag")}
${steuerzeile("Gewerbesteuer", a.gewerbesteuer.gewerbesteuer, a.gewerbesteuer.nachzahlung, "holding.gewerbesteuer.gewerbesteuer", "holding.gewerbesteuer.nachzahlung")}
</tbody></table>`)}
${abschnitt("Bilanz", html`${postentabelle("Vermögen", a.bilanz.aktiva, "holding.aktiva", ["Summe", a.bilanz.summeCent, "holding.bilanz.summeCent"])}
${postentabelle("Kapital und Schulden", a.bilanz.passiva, "holding.passiva", ["Summe", a.bilanz.summeCent, "holding.bilanz.summeCent"])}`)}
${abschnitt("Gewinn und Verlust", postentabelle("Gewinn- und Verlustrechnung", a.guv, "holding.guv", [wort, a.jahresergebnisCent, "holding.jahresergebnisCent"]))}
${a.hinweise.length > 0 && abschnitt("Hinweise", html`<div data-fremd>${punkte(a.hinweise)}</div>`)}
${abschnitt("Noch nicht in der App", html`<p>Offenlegung, Anhang, Ausfüllhilfe, Rechenweg der Steuern und die Belege hinter den Zahlen zeigt die App bei Holdings noch nicht. Das vollständige Ergebnis liefert der Befehl <code>pnpm steuern holding</code>.</p>`)}
${nichtEnthalten(a.nichtUnterstuetzt)}`);
}

// ---------- Grenzen und Fehler ----------

export function grenzen(r: Rahmen): Html {
  return geruest(r, "Was die App nicht kann", null, null, html`${titelblock("Was die App nicht kann", "Ein Werkzeug zum Selbermachen, keine Steuerberatung.")}
${abschnitt("Sie zeigt nur an", punkte([
    "Buchungen erfassen oder ändern: Das macht dein Agent oder du selbst in der Datei.",
    "An das Finanzamt senden: Das machst du in „Mein ELSTER“.",
    "Erkennen, ob eine Meldung abgeschickt ist: Sichtbar ist nur eine gebuchte Zahlung.",
    "Belege öffnen oder lesen: Sie prüft nur, ob eine Datei mit dem genannten Namen im Ordner liegt.",
    "Den Kontoauszug abgleichen.",
  ]))}
${abschnitt("Fristen", html`<p>Diese Fristen zeigt die App nicht:</p>${punkte(FEHLENDE_FRISTEN)}<p>Sie prüft nicht, welche Steuererklärungen du brauchst. Feiertage, die nur in einzelnen Bundesländern gelten, berücksichtigt sie nicht.</p>`, "fristen")}
${umfang().map((u) => abschnitt(`Nicht unterstützt: ${u.titel}`, html`<div data-fremd>${punkte(u.nichtUnterstuetzt)}
${u.ausschluesse.length > 0 && html`<p>Danach fragt das Programm. Trifft etwas davon zu, bricht es ab:</p>${punkte(u.ausschluesse)}`}</div>`))}
${abschnitt("Gar nicht enthalten", punkte(NIE_ENTHALTEN))}
${abschnitt("Deine Daten", html`<p>Die App läuft nur auf diesem Rechner und ruft nichts aus dem Internet ab. Sie liest nur den Ordner, mit dem du sie gestartet hast. Nach Änderungen an einer Datei die Seite neu laden.</p>`)}`);
}

export function meldung(r: Rahmen | null, titel: string, text: string): Html {
  const leer: Rahmen = { beispiel: false, stand: null, bestand: { heute: "", dateien: [], andere: [], fragenOhneDatei: [], inhalt: { dateien: [], links: 0, vollstaendig: true, gesperrt: [] } } };
  return geruest(r ?? leer, titel, null, null, titelblock(titel, text));
}
