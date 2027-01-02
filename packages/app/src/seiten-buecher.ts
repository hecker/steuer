/** Bücher einer GmbH, UG oder Holding: von jeder Zahl im Abschluss zu Konto, Buchung und Beleg */
import { basename } from "node:path";
import { type Abschlusszeile, type Buchung, type Buecher, type Cent, type Herkunft, type Journalzeile, type Kontoblatt, type Buchpruefstand, type Buchpruefung, type Umsatzsteuerposten, type Umsatzsteuerzeile, alsText, schaetzungText } from "@steuern/rechenkern";
import { blaettere, blaetterleiste } from "./blaettern.ts";
import { type Buchfuehrend, jahrVonDatei, ladeBuecher, monateBis, quelleVon, tagVon } from "./buecher.ts";
import { type Betrieb, ordnerVon } from "./daten.ts";
import { type Html, html } from "./html.ts";
import { MONATE, type Rahmen, abschnitt, adresse, belegadresse, buchungsadresse, datum, geld, geruest, nichtEnthalten, punkte, titelblock } from "./seiten.ts";
import { weitergabe } from "./tabelle.ts";

const ANSICHTEN = { uebersicht: "Übersicht", saldenliste: "Saldenliste", journal: "Journal", belege: "Belege", umsatzsteuer: "Umsatzsteuer" } as const;
type Ansicht = keyof typeof ANSICHTEN;
const PRUEFSTAND: Readonly<Record<Buchpruefstand, string>> = { passt: "Passt", "nur-summe": "Summe stimmt", "passt-nicht": "Passt nicht", offen: "Offen", "ohne-konto": "Ohne Konto" };

interface Ort {
  r: Rahmen;
  d: Buchfuehrend;
  /** „2026“ oder „2026-09“ */
  stand: string;
}

const ziel = ({ d, stand }: Ort, mehr: Record<string, string> = {}): string => adresse("/buecher", { datei: d.pfad, stand, ...mehr });
const kontoziel = ({ d, stand }: Ort, konto: string, mehr: Record<string, string> = {}): string => adresse("/konto", { datei: d.pfad, stand, konto, ...mehr });
const feld = ({ stand }: Ort, rest: string): string => `buecher.${stand}.${rest}`;
/** Haben mit Minus, damit sich jede Spalte nachrechnen lässt */
const SEITEN = "Soll steht ohne Zeichen, Haben mit Minus.";

const standwahl = (o: Ort): Html => html`<nav class="wahl" aria-label="Stand"><a href="${ziel({ ...o, stand: String(jahrVonDatei(o.d)) })}"${o.stand.length === 4 && html` aria-current="page"`}>Ganzes Jahr</a>${monateBis(o.d, o.r.bestand.heute).map((m) =>
  html`<a href="${ziel({ ...o, stand: m })}"${m === o.stand && html` aria-current="page"`}>${MONATE[Number(m.slice(5)) - 1]}</a>`)}</nav>`;

const ansichtwahl = (o: Ort, jetzt: Ansicht | null): Html => html`<nav class="wahl" aria-label="Ansicht">${(Object.entries(ANSICHTEN) as [Ansicht, string][]).map(([a, text]) =>
  html`<a href="${ziel(o, a === "uebersicht" ? {} : { zeige: a })}"${a === jetzt && html` aria-current="page"`}>${text}</a>`)}</nav>`;

function unterzeile({ r, stand }: Ort, b: Buecher): Html {
  const laeuft = r.bestand.heute <= b.stand;
  if (stand.length === 4) return html`Mit allen Abschlussbuchungen.${laeuft && " Vorläufig, das Jahr läuft noch."}`;
  return html`Gebucht bis ${datum(b.stand)}. Das ist keine Bilanz im Sinne des Gesetzes, denn die Abschlussbuchungen fehlen.${laeuft && " Vorläufig, der Monat läuft noch."}`;
}

/** Woher eine Zeile kommt: die Buchung, die Angabe in der Datei oder die Rechnung des Programms, und der Beleg dazu */
function quelle({ r, d }: Ort, h: Herkunft): Html {
  if (h.art === "programm") return html`Vom Programm berechnet`;
  return html`${h.art === "buchung" ? "" : html`Angabe <span data-fremd>${h.id}</span>. `}${h.beleg === null ? html`<span class="warnung">Kein Beleg</span>` : belegverweis({ r, d }, h.beleg)}`;
}

/** Der Beleg als Verweis, wenn er im Ordner liegt, sonst sein Name */
export function belegverweis({ r, d }: Pick<Ort, "r" | "d">, name: string): Html {
  const fund = r.bestand.sucheBeleg(name, ordnerVon(d.pfad));
  return fund.pfade.length > 0 ? html`Beleg ${fund.pfade.slice(0, 5).map((p, i) => html`${i > 0 && ", "}<a href="${belegadresse(p, d)}" data-fremd>${p.slice(p.lastIndexOf("/") + 1)}</a>`)}`
    : html`Beleg <span data-fremd>${name}</span>${fund.stand === "nicht-gefunden" && html`, <span class="warnung">nicht im Ordner</span>`}`;
}

/** Der Text führt zur Buchung. Angaben aus der Abschlussdatei oder der Holdingdatei haben keine eigene Seite. */
function buchungstext({ d }: Ort, h: Herkunft, text: string): Html {
  return d.art === "betrieb" && h.art === "buchung" && d.nachId.has(h.id) ? html`<a href="${buchungsadresse(d, h.id)}" data-fremd>${text}</a>` : html`<span data-fremd>${text}</span>`;
}

// ---------- Übersicht ----------

function postenliste(o: Ort, zeilen: readonly Abschlusszeile[], davor: number, summe: readonly [string, Cent, Cent | null, string]): Html {
  const vorjahr = (cent: Cent | null, name: string, text: string | null = null): Html => html`<span class="klein">${davor}: ${cent === null ? text ?? "nicht bekannt" : geld(cent, feld(o, `${name}.vorjahrCent`))}</span>`;
  return html`<ul class="postenliste">${zeilen.map((z) => {
    const name = `zeile.${z.schluessel}`;
    const kopf = html`<span class="kz">${z.posten}</span><span>${z.text}${vorjahr(z.vorjahrCent, name, z.vorjahrText)}</span><span class="zahl">${geld(z.betragCent, feld(o, `${name}.betragCent`))}</span>`;
    if (z.konten.length === 0 && z.ausGuvCent === 0) return html`<li><div class="posten">${kopf}</div></li>`;
    return html`<li><details><summary class="posten">${kopf}</summary><table><thead class="nur-vorlesen"><tr><th scope="col">Konto</th><th scope="col">Betrag</th></tr></thead><tbody>${z.konten.map((k) =>
      html`<tr><th scope="row"><a href="${kontoziel(o, k.konto)}">${k.konto} <span data-fremd>${k.name}</span></a></th><td class="zahl">${geld(k.betragCent, feld(o, `${name}.konto.${k.konto}`))}</td></tr>`)}
${z.ausGuvCent !== 0 && html`<tr><th scope="row"><a href="#guv">Ergebnis aus Gewinn und Verlust</a></th><td class="zahl">${geld(z.ausGuvCent, feld(o, `${name}.ausGuvCent`))}</td></tr>`}</tbody></table></details></li>`;
  })}<li><div class="posten ergebnis"><span class="kz"></span><span>${summe[0]}${vorjahr(summe[2], summe[3])}</span><span class="zahl">${geld(summe[1], feld(o, summe[3]))}</span></div></li></ul>`;
}

function pruefungen(o: Ort, b: Buecher, auswahl: readonly Buchpruefung[] = b.pruefungen): Html {
  const rang: Readonly<Record<Buchpruefstand, number>> = { "passt-nicht": 0, offen: 1, "nur-summe": 2, passt: 3, "ohne-konto": 4 };
  const liste = [...auswahl].sort((x, y) => rang[x.stand] - rang[y.stand]);
  const bekannt = new Set(b.konten.map((k) => k.konto));
  const zeige = (teil: typeof liste): Html => html`<ul class="zeilen">${teil.map((p) => {
    const konten = p.konten.filter((k) => bekannt.has(k));
    return html`<li><h3><span class="${p.stand === "passt-nicht" && "warnung"}">${PRUEFSTAND[p.stand]}:</span> <span data-fremd>${p.was}</span></h3>
<p class="leise" data-fremd>${p.text}${p.unterschiedCent !== null && ` Unterschied ${alsText(p.unterschiedCent)}.`}</p>${konten.length > 0 && html`<p class="leise">${konten.length === 1 ? "Konto" : "Konten"} ${konten.map((k, i) => html`${i > 0 && ", "}<a href="${kontoziel(o, k)}">${k}</a>`)}</p>`}${(p.belege ?? []).map((name) => html`<p class="leise">${belegverweis(o, name)}</p>`)}</li>`;
  })}</ul>`;
  const wichtig = liste.filter((p) => rang[p.stand] < 3);
  const gut = liste.filter((p) => rang[p.stand] >= 3);
  const passt = gut.filter((p) => p.stand === "passt").length;
  return html`${wichtig.length > 0 && zeige(wichtig)}${gut.length > 0 && html`<details><summary>${passt === 1 ? "1 Prüfung passt" : `${passt} Prüfungen passen`}</summary>${zeige(gut)}</details>`}`;
}

const summenhinweis = (b: Buecher): Html | null => (b.umsatzsteuerHinweis === null ? null : html`<p class="leise">${b.umsatzsteuerHinweis}</p>`);

function uebersicht(o: Ort, b: Buecher): Html {
  const davor = b.jahr - 1;
  const ergebnis = b.zwischenstand ? "Vorläufiges Ergebnis" : b.ergebnisCent < 0 ? "Jahresfehlbetrag" : "Jahresüberschuss";
  const summe = ["Summe", b.summeCent, b.summeVorjahrCent, "summeCent"] as const;
  return html`${b.fehltNoch.length > 0 && abschnitt("Noch nicht enthalten", html`<div data-fremd>${punkte(b.fehltNoch)}</div>`)}
${abschnitt("Prüfungen", html`${summenhinweis(b)}${pruefungen(o, b)}`, "pruefungen")}
${abschnitt("Vermögen", html`<p class="leise">Kleiner darunter steht der Stand am 31.12.${davor}.</p>${postenliste(o, b.aktiva, davor, summe)}`)}
${abschnitt("Kapital und Schulden", postenliste(o, b.passiva, davor, summe))}
${abschnitt("Gewinn und Verlust", html`${b.zwischenstand && html`<p class="leise">Verglichen mit dem ganzen Jahr ${davor}.</p>`}${postenliste(o, b.guv, davor, [ergebnis, b.ergebnisCent, b.ergebnisVorjahrCent, "ergebnisCent"])}`, "guv")}
${b.hinweise.length > 0 && abschnitt("Hinweise", html`<div data-fremd>${punkte(b.hinweise)}</div>`)}
${nichtEnthalten(b.nichtUnterstuetzt)}`;
}

// ---------- Listen ----------

function saldenliste(o: Ort, b: Buecher): Html {
  const summe = (f: (k: Kontoblatt) => Cent): Cent => b.konten.reduce((s, k) => s + f(k), 0);
  const weg = (name: string, anfang: Cent, soll: Cent, haben: Cent): Html => html`<span class="klein"><span class="zusammen">Anfang ${geld(anfang, feld(o, `${name}.anfangCent`))},</span> <span class="zusammen">Soll ${geld(soll, feld(o, `${name}.sollCent`))},</span> <span class="zusammen">Haben ${geld(haben, feld(o, `${name}.habenCent`))}</span></span>`;
  return html`<section class="breit"><h2>Saldenliste</h2><p class="leise">Anfang und Ende: ${SEITEN}</p><table><thead><tr><th scope="col">Konto</th><th scope="col" class="zahl">Ende</th></tr></thead>
<tbody>${b.konten.map((k) => html`<tr><th scope="row"><a href="${kontoziel(o, k.konto)}">${k.konto} <span data-fremd>${k.name}</span></a>${weg(`konto.${k.konto}`, k.anfangCent, k.sollCent, k.habenCent)}</th><td class="zahl">${geld(k.endeCent, feld(o, `konto.${k.konto}.endeCent`))}</td></tr>`)}</tbody>
<tfoot><tr><th scope="row">Summe${weg("summe", summe((k) => k.anfangCent), summe((k) => k.sollCent), summe((k) => k.habenCent))}</th><td class="zahl">${geld(summe((k) => k.endeCent), feld(o, "summe.endeCent"))}</td></tr></tfoot></table></section>`;
}

const kontolink = (o: Ort, konto: string): Html => html`<a href="${kontoziel(o, konto)}">${konto}</a>`;

const journalzeile = (o: Ort, z: Journalzeile): Html => html`<tr><th scope="row">${buchungstext(o, z.herkunft, z.text)}<span class="klein">Nr. ${z.nr}, ${datum(z.datum)}. ${kontolink(o, z.soll)} an ${kontolink(o, z.haben)}${z.abschluss && ". Abschlussbuchung"}</span><span class="klein">${quelle(o, z.herkunft)}</span></th>
<td class="zahl">${geld(z.betragCent, feld(o, `journal.${z.nr}`))}</td></tr>`;

function journal(o: Ort, b: Buecher, wunschblatt: string | null): Html {
  const blatt = blaettere(b.journal, wunschblatt);
  return html`<section class="breit"><h2>Journal</h2><p class="leise">${b.journal.length} Buchungssätze nach Datum. „1500 an 1400“ heißt: Soll auf 1500, Haben auf 1400.</p>
<table><thead><tr><th scope="col">Buchungssatz</th><th scope="col" class="zahl">Betrag</th></tr></thead><tbody>${blatt.teil.map((z) => journalzeile(o, z))}</tbody></table>
${blaetterleiste(blatt, (n) => ziel(o, { zeige: "journal", blatt: n }))}</section>`;
}

function belege(o: Ort, b: Buecher, wunschblatt: string | null): Html {
  const liste = b.belege.filter((z) => z.stand !== "berechnet");
  const blatt = blaettere(liste, wunschblatt);
  const berechnet = b.belege.length - liste.length;
  return html`<section class="breit"><h2>Belege</h2><p class="leise">Die App prüft nicht, ob ein Beleg zur Buchung passt.${berechnet > 0 && ` Dazu kommen ${berechnet} Buchungssätze, die das Programm berechnet hat. Ihr Nachweis ist diese Rechnung.`}</p>
<table><thead><tr><th scope="col">Eintrag und Beleg</th></tr></thead><tbody>${blatt.teil.map((z) =>
    html`<tr><th scope="row">${buchungstext(o, z.herkunft, z.herkunft.text)}<span class="klein">${datum(z.datum)}, Nr. ${z.nummern.join(", ")} im Journal</span><span class="klein">${quelle(o, z.herkunft)}</span></th></tr>`)}</tbody></table>
${blaetterleiste(blatt, (n) => ziel(o, { zeige: "belege", blatt: n }))}</section>`;
}

// ---------- Umsatzsteuer ----------

function zeitraumtabelle(o: Ort, z: Umsatzsteuerzeile): Html {
  const betrag = (cent: Cent, name: string): Html => html`<td class="zahl">${geld(cent, feld(o, `umsatzsteuer.${z.zeitraum}.${name}`))}</td>`;
  const posten = (liste: readonly Umsatzsteuerposten[], name: string): Html[] => liste.map((p, i) =>
    html`<tr><th scope="row">${p.herkunft ? html`${buchungstext(o, p.herkunft, p.herkunft.text)}<span class="klein" data-fremd>${p.text}</span><span class="klein">${quelle(o, p.herkunft)}</span>` : html`<span data-fremd>${p.text}</span>`}</th>${betrag(p.betragCent, `${name}.${i}`)}</tr>`);
  const meldung = z.zeitraum.endsWith("-jahr") ? "Festgesetzt" : "Gemeldet";
  const davon = (was: "berechnetCent" | "gemeldetCent"): Html | null => {
    const [s, v] = [z.getrennt?.steuer[was] ?? null, z.getrennt?.vorsteuer[was] ?? null];
    return s === null || v === null ? null : html`<span class="klein"><span class="zusammen">Steuer ${geld(s, feld(o, `umsatzsteuer.${z.zeitraum}.steuer.${was}`))},</span> <span class="zusammen">Vorsteuer ${geld(v, feld(o, `umsatzsteuer.${z.zeitraum}.vorsteuer.${was}`))}</span></span>`;
  };
  return html`<table><thead class="nur-vorlesen"><tr><th scope="col">Was</th><th scope="col">Betrag</th></tr></thead><tbody>
<tr><th scope="row">Laut Konten</th>${betrag(z.kontoCent, "kontoCent")}</tr>${posten(z.erklaert, "erklaert")}
<tr><th scope="row">Nach den Buchungen zu melden${davon("berechnetCent")}</th>${z.berechnetCent === null ? html`<td class="zahl">offen</td>` : betrag(z.berechnetCent, "berechnetCent")}</tr>
<tr><th scope="row">${meldung}${davon("gemeldetCent")}</th>${z.gemeldetCent === null ? html`<td class="zahl">nicht in der Datei</td>` : betrag(z.gemeldetCent, "gemeldetCent")}</tr></tbody>
${z.ungeklaertCent !== 0 && html`<tfoot><tr><th scope="row" class="warnung">Ungeklärt</th>${betrag(z.ungeklaertCent, "ungeklaertCent")}</tr></tfoot>`}</table>
${z.moeglich.length > 0 && html`<table><caption>Mögliche Ursachen und ihre Wirkung auf die Meldung</caption><tbody>${posten(z.moeglich, "moeglich")}</tbody></table>`}`;
}

/** Was passt, ist zugeklappt. Alles andere steht offen da. */
function umsatzsteuer(o: Ort, b: Buecher): Html {
  const zeilen = new Set(b.umsatzsteuer.map((z) => z.bezeichnung));
  const rest = b.pruefungen.filter((p) => p.thema === "umsatzsteuer" && !zeilen.has(p.was));
  const konten = b.konten.filter((k) => ["1430", "2410"].includes(k.konto));
  return html`${abschnitt("Umsatzsteuer", html`<p class="leise">Plus heißt: an das Finanzamt zu zahlen. ${konten.length > 0 && html`Verglichen ${konten.length === 1 ? "wird Konto" : "werden die Konten"} ${konten.map((k, i) => html`${i > 0 && " und "}${kontolink(o, k.konto)}`)} ohne Zahlungen und Umbuchungen.`}</p>${summenhinweis(b)}
${b.umsatzsteuer.length === 0 && html`<p>Es gibt keinen Zeitraum zu vergleichen.</p>`}<ul class="postenliste">${b.umsatzsteuer.map((z) => html`<li><details${z.stand === "passt-nicht" && html` open`}><summary class="posten"><span class="kz"></span><span>${z.bezeichnung}</span><span class="${z.stand === "passt-nicht" && "warnung"}">${PRUEFSTAND[z.stand]}</span></summary>
${z.stand !== "passt" && html`<p class="leise" data-fremd>${z.text}</p>`}${zeitraumtabelle(o, z)}</details></li>`)}</ul>`)}
${rest.length > 0 && abschnitt("Zahlungen und Offenes", pruefungen(o, b, rest))}`;
}

// ---------- Seiten ----------

/** Aus welcher Abschlussdatei Anfangsbestand und Abschluss stammen. Nur ein Mensch kann sehen, ob sie zur Firma gehört. */
function herkunft({ r, d }: Ort): Html | null {
  const abschluss = quelleVon(r.bestand, d).pfade?.[1];
  if (abschluss === undefined || d.art !== "betrieb") return null;
  const ordner = `${basename(r.bestand.wurzel)}/${ordnerVon(abschluss)}`.slice(0, -1);
  return html`<p class="leise">Anfangsbestand und Abschluss stammen aus <strong data-fremd>${abschluss.slice(abschluss.lastIndexOf("/") + 1)}</strong> im Ordner <strong data-fremd>${ordner}</strong>. Die Datei nennt keine Firma. Prüf, ob sie zu <span data-fremd>${d.firma}</span> gehört.</p>`;
}

/** Alles, was über jeder Seite der Bücher steht. Ohne Ergebnis steht dort, warum. */
function rahmen(o: Ort, ansicht: Ansicht | null, titel: string, inhalt: (b: Buecher) => Html | null): Html | null {
  const { r, d, stand } = o;
  const { buecher: b, fehler, vorjahrFalsch, schaetzungen } = ladeBuecher(r.bestand, d, tagVon(stand));
  if (!b) {
    const fehlt = quelleVon(r.bestand, d).pfade === null;
    return geruest(r, "Bücher", d, "/buecher", html`${titelblock(`Bücher ${jahrVonDatei(d)}`, "Dafür gibt es kein Ergebnis.")}${!fehlt && standwahl(o)}${herkunft(o)}
${abschnitt("Warum", html`<div data-fremd>${punkte(fehler)}</div>${!fehlt && stand.length === 4 && html`<p>Ein Zwischenstand geht vielleicht trotzdem. Wähle dafür oben einen Monat.</p>`}`)}`);
  }
  const teil = inhalt(b);
  if (!teil) return null;
  const falsch = b.pruefungen.filter((p) => p.stand === "passt-nicht").length;
  return geruest(r, titel, d, "/buecher", html`${titelblock(titel, unterzeile(o, b))}
${standwahl(o)}${ansichtwahl(o, ansicht)}
${weitergabe(r, d, "buecher", stand)}
${herkunft(o)}
${falsch > 0 && html`<p class="warnung"><a href="${ziel(o)}#pruefungen">${falsch === 1 ? "Eine Prüfung passt" : `${falsch} Prüfungen passen`} nicht.</a> Bis das geklärt ist, verlass dich nicht auf diese Zahlen.</p>`}
${schaetzungen.length > 0 && abschnitt("Geschätzte Angaben", html`<p class="warnung">Vorläufig: Diese Zahlen beruhen auch auf Schätzungen.</p><div data-fremd>${punkte(schaetzungen.map((s) => `${s.pfad}: ${schaetzungText(s)}`))}</div>`, "schaetzungen")}
${vorjahrFalsch.length > 0 && abschnitt("Vorjahr passt nicht", html`<p class="warnung">Der Vergleich zeigt deshalb nur die Anfangswerte aus der Datei für ${b.jahr}.</p><div data-fremd>${punkte(vorjahrFalsch)}</div>`)}
${teil}`);
}

/** null: diese Ansicht gibt es nicht */
export function buecherseite(r: Rahmen, d: Buchfuehrend, stand: string, zeige: string | null, blatt: string | null): Html | null {
  const ansicht = zeige ?? "uebersicht";
  if (!Object.hasOwn(ANSICHTEN, ansicht)) return null;
  const o = { r, d, stand };
  return rahmen(o, ansicht as Ansicht, stand.length === 4 ? `Bücher ${stand}` : `Zwischenstand ${MONATE[Number(stand.slice(5)) - 1]} ${stand.slice(0, 4)}`, (b) =>
    ansicht === "saldenliste" ? saldenliste(o, b) : ansicht === "journal" ? journal(o, b, blatt) : ansicht === "belege" ? belege(o, b, blatt) : ansicht === "umsatzsteuer" ? umsatzsteuer(o, b) : uebersicht(o, b));
}

/** null: Das Konto hat weder Anfangssaldo noch Buchungen. */
export function kontoseite(r: Rahmen, d: Buchfuehrend, stand: string, konto: string, wunschblatt: string | null): Html | null {
  const o = { r, d, stand };
  return rahmen(o, null, `Konto ${konto}`, (b) => {
    const k = b.konten.find((x) => x.konto === konto);
    if (!k) return null;
    const f = (rest: string): string => feld(o, `konto.${konto}.${rest}`);
    const blatt = blaettere(k.zeilen, wunschblatt);
    return html`<section class="breit"><h2><span data-fremd>${k.name}</span></h2><p class="leise">${SEITEN} Der Saldo zählt von oben nach unten mit.</p>
<table class="kontoblatt"><thead><tr><th scope="col">Buchung</th><th scope="col" class="zahl">Betrag</th><th scope="col" class="zahl">Saldo</th></tr></thead><tbody>
${blatt.nummer === 1 && html`<tr><th scope="row">Anfang<span class="klein">${datum(`${b.jahr}-01-01`)}</span></th><td class="zahl"></td><td class="zahl">${geld(k.anfangCent, f("anfangCent"))}</td></tr>`}
${blatt.teil.map((z) => html`<tr><th scope="row">${buchungstext(o, z.herkunft, z.text)}<span class="klein">${datum(z.datum)}, Nr. ${z.nr}, Gegenkonto ${kontolink(o, z.gegenkonto)}</span><span class="klein">${quelle(o, z.herkunft)}</span></th>
<td class="zahl">${geld(z.sollCent - z.habenCent, f(`${z.nr}.betragCent`))}</td><td class="zahl">${geld(z.saldoCent, f(`${z.nr}.saldoCent`))}</td></tr>`)}</tbody>
${blatt.nummer === blatt.blaetter && html`<tfoot><tr><th scope="row">Ende<span class="klein">${datum(b.stand)}. Soll ${geld(k.sollCent, f("sollCent"))}, Haben ${geld(k.habenCent, f("habenCent"))}</span></th><td class="zahl"></td><td class="zahl">${geld(k.endeCent, f("endeCent"))}</td></tr></tfoot>`}</table>
${blaetterleiste(blatt, (n) => kontoziel(o, konto, { blatt: n }))}</section>`;
  });
}

/** Auf der Seite einer Buchung: die Buchungssätze, die aus ihr entstanden sind */
export function buchungssaetze(r: Rahmen, d: Betrieb, b: Buchung, stand: string): Html {
  const o = { r, d, stand };
  const { buecher, fehler } = ladeBuecher(r.bestand, d, tagVon(stand));
  if (!buecher) return html`<div data-fremd>${punkte(fehler)}</div>`;
  const saetze = buecher.journal.filter((z) => z.herkunft.art === "buchung" && z.herkunft.id === b.id);
  const wann = buecher.zwischenstand ? html`bis ${datum(buecher.stand)}` : html`für ${buecher.jahr}`;
  if (saetze.length === 0) return html`<p>In den Büchern ${wann} kommt diese Buchung nicht vor.</p>`;
  return html`<p class="leise">In den Büchern ${wann}. Soll steht vor „an“, Haben dahinter.</p><table><thead><tr><th scope="col">Konten</th><th scope="col" class="zahl">Betrag</th></tr></thead><tbody>${saetze.map((z) =>
    html`<tr><th scope="row">${kontolink(o, z.soll)} an ${kontolink(o, z.haben)}<span class="klein">${datum(z.datum)}, Nr. ${z.nr} im Journal</span></th><td class="zahl">${geld(z.betragCent, feld(o, `journal.${z.nr}`))}</td></tr>`)}</tbody></table>`;
}
