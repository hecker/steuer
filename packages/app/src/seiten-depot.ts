/** Depot einer Holding: von jeder Summe zu Kauf, Verkauf und Ausschüttung, bis zu Beleg und Konto. Alle Zahlen kommen aus dem Rechenkern. */
import type { Cent, Depotabschluss, Depotrechnung, Depotschritt, Depotschrittart, Depotwirkung } from "@steuern/rechenkern";
import { blaettere, blaetterleiste } from "./blaettern.ts";
import { fuehrtBuecher } from "./buecher.ts";
import type { Holding } from "./daten.ts";
import { type Html, html } from "./html.ts";
import { type Rahmen, abschnitt, adresse, datum, geld, geruest, nichtEnthalten, schaetzungsblock, titelblock } from "./seiten.ts";
import { belegverweis } from "./seiten-buecher.ts";

type Summe = keyof Depotwirkung;
const BESTAND = ["anschaffungskosten", "handelsbilanz", "steuerbilanz", "ausgleichsposten"] as const satisfies readonly Summe[];
const ERGEBNIS = ["verkauf", "ertraege", "bewertung", "gebuehren", "quellensteuer"] as const satisfies readonly Summe[];
const KORREKTUREN = ["andereBewertung", "vorabpauschalen", "verrechneteVorabpauschalen", "steuerfreierAktiengewinn", "nichtAbziehbarerAktienverlust"] as const satisfies readonly Summe[];
const EINBEHALTEN = ["kapitalertragsteuer", "solidaritaetszuschlag", "auslandEinbehalten", "auslandAnrechenbar"] as const satisfies readonly Summe[];

const SUMMEN: Readonly<Record<Summe, readonly [name: string, erklaerung: string]>> = {
  anschaffungskosten: ["Anschaffungskosten", "Kaufpreis mit Gebühren. Ein Verkauf nimmt den durchschnittlichen Anteil heraus."],
  handelsbilanz: ["Buchwert", "So steht es in der Handelsbilanz: Anschaffungskosten, nach einer Abschreibung weniger."],
  steuerbilanz: ["Wert in der Steuerbilanz", "Kann vom Buchwert abweichen, weil für Abschreibungen andere Regeln gelten."],
  ausgleichsposten: ["Versteuerte Vorabpauschalen", "Schon versteuert, stehen nur in der Steuerbilanz und mindern später den Gewinn beim Verkauf."],
  verkauf: ["Verkäufe", "Erlös nach Gebühren minus Buchwert des verkauften Teils."],
  ertraege: ["Dividenden, Ausschüttungen und Zinsen", "Vor dem Abzug von Steuern. Beim Kauf gezahlte Stückzinsen stehen mit Minus."],
  bewertung: ["Abschreibung und Zuschreibung", "Anpassung an den Kurs am 31.12. in der Handelsbilanz."],
  gebuehren: ["Laufende Gebühren", "Gebühren beim Kauf gehören zu den Anschaffungskosten. Gebühren beim Verkauf mindern den Gewinn daraus."],
  quellensteuer: ["Ausländische Quellensteuer", "Was das Ausland einbehalten hat und nicht erstattet. Für die Steuer wird sie wieder hinzugerechnet."],
  ergebnis: ["Gewinn oder Verlust", "In der Handelsbilanz, vor den Steuern der Gesellschaft."],
  andereBewertung: ["Andere Werte in der Steuerbilanz", "Unterschied zwischen dem Ergebnis der Steuerbilanz und dem der Handelsbilanz."],
  vorabpauschalen: ["Vorabpauschalen der Fonds", "Werden versteuert, obwohl kein Geld geflossen ist."],
  verrechneteVorabpauschalen: ["Beim Verkauf verrechnete Vorabpauschalen", "Werden abgezogen, damit nichts doppelt versteuert wird."],
  steuerfreierAktiengewinn: ["Gewinn mit Aktien", "Wird abgezogen, 5 % davon zählen wieder dazu."],
  nichtAbziehbarerAktienverlust: ["Verlust mit Aktien", "Mindert die Steuer nicht und wird deshalb wieder hinzugerechnet."],
  fondsertrag: ["Ertrag der Fonds für die Teilfreistellung", "Vorabpauschalen, Ausschüttungen und steuerlicher Gewinn oder Verlust, nach Gebühren."],
  kapitalertragsteuer: ["Kapitalertragsteuer", "Hat die Bank einbehalten. Sie zählt auf die Körperschaftsteuer."],
  solidaritaetszuschlag: ["Soli", "Hat die Bank einbehalten. Er zählt auf den Soli der Gesellschaft."],
  auslandEinbehalten: ["Im Ausland einbehalten", "Ausländische Quellensteuer auf Dividenden, auch der Teil, den das Ausland erstattet."],
  auslandAnrechenbar: ["Davon höchstens anrechenbar", "So steht es in der Datei. Angerechnet wird höchstens die deutsche Steuer auf diese Einkünfte."],
};

const SCHRITT: Readonly<Record<Depotschrittart, string>> = {
  jahresanfang: "Zinsen aus dem Vorjahr", vorabpauschale: "Vorabpauschale", kauf: "Kauf", verkauf: "Verkauf", dividende: "Dividende", ausschuettung: "Ausschüttung",
  zinsen: "Zinsen", gebuehr: "Gebühr", "quellensteuer-erstattung": "Erstattung aus dem Ausland", jahresende: "Bewertung am Jahresende",
};
const ART: Readonly<Record<Depotrechnung["art"], string>> = { aktie: "Aktie", fonds: "Fonds", anleihe: "Anleihe", krypto: "Kryptowert" };
const ZUORDNUNG: Readonly<Record<Depotrechnung["zuordnung"], string>> = { anlage: "Anlagevermögen", umlauf: "Umlaufvermögen" };
/** Bei Anleihen ist die Menge meist der Nennwert, keine Stückzahl. */
const stueck = (w: Depotrechnung): string => (w.art === "anleihe" ? "Menge" : "Stück");
const mengentext = (w: Depotrechnung, text: string): Html => (w.art === "anleihe" ? html`Menge ${menge(text)}` : html`${menge(text)} Stück`);

interface Ort {
  r: Rahmen;
  d: Holding;
  depot: Depotabschluss;
}
/** Ein Wertpapier mit seiner Stelle in der Ausgabe des Befehls */
interface Stelle {
  w: Depotrechnung;
  nr: number;
}

const ziel = ({ d }: Ort, werte: Record<string, string> = {}): string => adresse("/depot", { datei: d.pfad, ...werte });
/** Mengen sind fertiger Text aus dem Rechenkern. */
const menge = (text: string): Html => html`<span data-fremd>${text}</span>`;
const zahl = (inhalt: Html): Html => html`<td class="zahl">${inhalt}</td>`;
const zurueck = (o: Ort, s: Stelle | null = null): Html => html`<nav class="wahl" aria-label="Zurück"><a href="${ziel(o)}">Zum Depot</a>${s && html`<a href="${ziel(o, { wertpapier: s.w.name })}" data-fremd>${s.w.name}</a>`}</nav>`;

/** Zeilen mit Verweis auf die Buchungen dahinter. Was 0 ist, fällt weg. */
function summenzeilen(o: Ort, namen: readonly Summe[], werte: Depotwirkung, feld: string, s: Stelle | null = null): Html[] {
  return namen.filter((n) => werte[n] !== 0).map((n) =>
    html`<tr><th scope="row"><a href="${ziel(o, { ...(s ? { wertpapier: s.w.name } : {}), summe: n })}">${SUMMEN[n][0]}</a></th>${zahl(geld(werte[n], `${feld}.${n}`))}</tr>`);
}

const seite = ({ r, d }: Ort, titel: string, kopf: Html, inhalt: Html): Html => geruest(r, titel, d, "/depot", html`${kopf}
${schaetzungsblock(d.schaetzungen)}
${inhalt}`);

// ---------- Alle Wertpapiere ----------

function wertpapierliste(o: Ort): Html {
  const { depot } = o;
  const werte = (zeilen: readonly (readonly [string, Html])[]): Html => html`<dl class="werte">${zeilen.map(([name, wert]) => html`<div><dt>${name}</dt><dd>${wert}</dd></div>`)}</dl>`;
  return html`<ul class="zeilen">${depot.wertpapiere.map((w, nr) => html`<li><h3><a href="${ziel(o, { wertpapier: w.name })}" data-fremd>${w.name}</a></h3><p class="leise">${ART[w.art]}, ${ZUORDNUNG[w.zuordnung]}${w.ende.menge === "0" && ", am 31.12. nichts mehr da"}</p>
${werte([
    [stueck(w), menge(w.ende.menge)],
    ["Anschaffungskosten", geld(w.ende.anschaffungskosten, `depot.wertpapiere.${nr}.ende.anschaffungskosten`)],
    ["Buchwert", geld(w.ende.handelsbilanz, `depot.wertpapiere.${nr}.ende.handelsbilanz`)],
    ["Gewinn oder Verlust", geld(w.summe.ergebnis, `depot.wertpapiere.${nr}.summe.ergebnis`)],
  ])}</li>`)}</ul>
<table><caption>Zusammen am 31.12.</caption><tbody>${BESTAND.filter((n) => depot.endbestand[n] !== 0).map((n) =>
    html`<tr><th scope="row"><a href="${ziel(o, { summe: n })}">${SUMMEN[n][0]}</a></th>${zahl(geld(depot.endbestand[n], `depot.endbestand.${n}`))}</tr>`)}</tbody></table>`;
}

function steuer(o: Ort): Html {
  const { korrekturen: k } = o.depot;
  const zusammen = o.d.abschluss.koerperschaftsteuer.korrekturDepot ?? 0;
  return html`<p>Das ändert sich vom Ergebnis der Handelsbilanz zum Einkommen, das die Gesellschaft versteuert.</p>
<table><tbody>${summenzeilen(o, KORREKTUREN, o.depot.summe, "depot.summe")}
${k.nichtAbziehbarAktiengewinn !== 0 && html`<tr><th scope="row"><a href="${ziel(o, { summe: "steuerfreierAktiengewinn" })}">5 % vom Gewinn mit Aktien</a></th>${zahl(geld(k.nichtAbziehbarAktiengewinn, "depot.korrekturen.nichtAbziehbarAktiengewinn"))}</tr>`}
${k.teilfreistellung !== 0 && html`<tr><th scope="row"><a href="${ziel(o, { summe: "teilfreistellung" })}">Teilfreistellung der Fonds</a></th>${zahl(geld(k.teilfreistellung, "depot.korrekturen.teilfreistellung"))}</tr>`}</tbody>
<tfoot><tr><th scope="row">Zusammen</th>${zahl(geld(zusammen, "holding.koerperschaftsteuer.korrekturDepot"))}</tr></tfoot></table>`;
}

function uebersicht(o: Ort): Html {
  const { depot, d, r } = o;
  const einbehalten = summenzeilen(o, EINBEHALTEN, depot.summe, "depot.summe");
  const grenzen = d.abschluss.nichtUnterstuetzt.filter((t) => t.startsWith("Depot:"));
  return seite(o, "Depot", titelblock(`Depot ${d.jahr}`, r.bestand.heute <= `${d.jahr}-12-31` ? "Vorläufig, das Jahr läuft noch." : "Ein Klick auf eine Summe zeigt die Buchungen dahinter."), html`
${abschnitt("Gewinn oder Verlust", html`<p class="gross">${geld(depot.summe.ergebnis, "depot.summe.ergebnis")}</p><p class="leise">${SUMMEN.ergebnis[1]}</p>
<table><tbody>${summenzeilen(o, ERGEBNIS, depot.summe, "depot.summe")}</tbody></table>`)}
${abschnitt("Wertpapiere", wertpapierliste(o))}
${abschnitt("Für die Steuer", steuer(o))}
${einbehalten.length > 0 && abschnitt("Einbehaltene Steuern", html`<table><tbody>${einbehalten}${depot.ausland.map((a, i) =>
    html`<tr><th scope="row">Angerechnet für <span data-fremd>${a.land}</span><span class="klein">Höchstens die deutsche Steuer auf diese Einkünfte</span></th>${zahl(geld(a.angerechnetCent, `depot.ausland.${i}.angerechnetCent`))}</tr>`)}</tbody></table>`)}
${nichtEnthalten(grenzen)}`);
}

// ---------- Ein Wertpapier ----------

/** `rechts`: der Betrag oder die Menge, um die es in der Liste geht */
function schrittzeile(o: Ort, { w }: Stelle, s: Depotschritt, nr: number, rechts: Html, mitName: boolean, zusatz: string | null = null): Html {
  return html`<tr><th scope="row"><a href="${ziel(o, { wertpapier: w.name, schritt: String(nr + 1) })}">${SCHRITT[s.art]}</a>${mitName && html`<span class="klein" data-fremd>${w.name}</span>`}<span class="klein">${datum(s.datum)}${s.menge !== null && html`, ${mengentext(w, s.menge)}`}${zusatz && !zusatz.startsWith(SCHRITT[s.art]) && `. ${zusatz}`}</span></th>${zahl(rechts)}</tr>`;
}

function wertpapier(o: Ort, s: Stelle, wunschblatt: string | null): Html {
  const { w, nr } = s;
  const feld = `depot.wertpapiere.${nr}`;
  const verweis = (summe: string): string => ziel(o, { wertpapier: w.name, summe });
  const anfang = (inhalt: Html | null): Html => html`<span class="klein">1. Januar: ${inhalt ?? "nichts"}</span>`;
  const bestand = BESTAND.filter((n) => n !== "ausgleichsposten" || w.art === "fonds");
  const blatt = blaettere(w.schritte.map((x, i) => ({ x, i })), wunschblatt);
  const t = w.teilfreistellung;
  const korrekturen = summenzeilen(o, KORREKTUREN, w.summe, `${feld}.summe`, s);
  return seite(o, w.name, html`${titelblock(html`<span data-fremd>${w.name}</span>`, `${ART[w.art]}, ${ZUORDNUNG[w.zuordnung]}`)}${zurueck(o)}`, html`
${abschnitt("Bestand am 31.12.", html`<table><tbody><tr><th scope="row"><a href="${verweis("menge")}">${stueck(w)}</a>${anfang(w.anfang && menge(w.anfang.menge))}</th>${zahl(menge(w.ende.menge))}</tr>
${bestand.map((n) => html`<tr><th scope="row"><a href="${verweis(n)}">${SUMMEN[n][0]}</a>${anfang(w.anfang && geld(w.anfang[n], `${feld}.anfang.${n}`))}</th>${zahl(geld(w.ende[n], `${feld}.ende.${n}`))}</tr>`)}
${w.kurswertCent !== null && html`<tr><th scope="row">Kurswert<span class="klein">Aus der Datei</span></th>${zahl(geld(w.kurswertCent, `${feld}.kurswertCent`))}</tr>`}</tbody></table>`)}
${abschnitt("Gewinn oder Verlust", html`<table><tbody>${summenzeilen(o, ERGEBNIS, w.summe, `${feld}.summe`, s)}</tbody>
<tfoot><tr><th scope="row"><a href="${verweis("ergebnis")}">Zusammen</a></th>${zahl(geld(w.summe.ergebnis, `${feld}.summe.ergebnis`))}</tr></tfoot></table><p class="leise">${SUMMEN.ergebnis[1]}</p>`)}
${(korrekturen.length > 0 || t) && abschnitt("Für die Steuer", html`<table><tbody>${korrekturen}
${t && html`<tr><th scope="row"><a href="${verweis("fondsertrag")}">Teilfreistellung</a><span class="klein">${t.satzProzent} % von ${geld(w.summe.fondsertrag, `${feld}.summe.fondsertrag`)}</span></th>${zahl(geld(t.betragCent, `${feld}.teilfreistellung.betragCent`))}</tr>`}</tbody></table>`)}
${w.summe.kapitalertragsteuer + w.summe.auslandEinbehalten > 0 && abschnitt("Einbehaltene Steuern", html`<table><tbody>${summenzeilen(o, EINBEHALTEN, w.summe, `${feld}.summe`, s)}</tbody></table>`)}
${abschnitt("Alle Buchungen", html`${w.schritte.length === 0 ? html`<p>Keine in diesem Jahr.</p>` : html`<table><tbody>${blatt.teil.map(({ x, i }) =>
    schrittzeile(o, s, x, i, geld(x.ergebnis.betragCent, `${feld}.schritte.${i}.ergebnis.betragCent`), false, x.ergebnis.text))}</tbody></table>`}
${blaetterleiste(blatt, (n) => ziel(o, { wertpapier: w.name, blatt: n }))}`, "buchungen")}`);
}

// ---------- Eine Summe ----------

/** Alle Schritte, die zu einer Summe beitragen, bei Beständen dazu der Stand am 1. Januar */
function summenseite(o: Ort, summe: Summe, s: Stelle | null, wunschblatt: string | null): Html {
  const alle = s ? [s] : o.depot.wertpapiere.map((w, nr) => ({ w, nr }));
  const bestand = BESTAND.find((n) => n === summe);
  const zeilen = alle.flatMap((x) => [
    ...(bestand && x.w.anfang && x.w.anfang[bestand] !== 0 ? [() => html`<tr><th scope="row">Bestand am 1. Januar${!s && html`<span class="klein" data-fremd>${x.w.name}</span>`}</th>${zahl(geld(x.w.anfang?.[bestand] ?? 0, `depot.wertpapiere.${x.nr}.anfang.${bestand}`))}</tr>`] : []),
    ...x.w.schritte.flatMap((y, i) => (y.wirkung[summe] === 0 ? [] : [() => schrittzeile(o, x, y, i, geld(y.wirkung[summe], `depot.wertpapiere.${x.nr}.schritte.${i}.wirkung.${summe}`), !s)])),
  ]);
  const am = s ? `depot.wertpapiere.${s.nr}` : "depot";
  const ende = bestand ? geld((s ? s.w.ende : o.depot.endbestand)[bestand], `${am}.${s ? "ende" : "endbestand"}.${bestand}`) : geld((s ? s.w : o.depot).summe[summe], `${am}.summe.${summe}`);
  return liste(o, s, SUMMEN[summe][0], SUMMEN[summe][1], zeilen, bestand ? "Bestand am 31.12." : "Zusammen", ende, { summe }, wunschblatt);
}

function mengenseite(o: Ort, s: Stelle, wunschblatt: string | null): Html {
  const { w } = s;
  const zeilen = [
    ...(w.anfang ? [() => html`<tr><th scope="row">Bestand am 1. Januar</th>${zahl(menge(w.anfang?.menge ?? "0"))}</tr>`] : []),
    ...w.schritte.flatMap((x, i) => (x.menge === null ? [] : [() => schrittzeile(o, s, { ...x, menge: null }, i, menge(x.menge ?? ""), false)])),
  ];
  return liste(o, s, stueck(w), "Käufe zählen dazu, Verkäufe stehen mit Minus.", zeilen, "Bestand am 31.12.", menge(w.ende.menge), { summe: "menge" }, wunschblatt);
}

/** Die Teilfreistellung wird je Fonds gerundet. Deshalb führt sie zuerst zum Fonds und dort zu den Erträgen. */
function teilfreistellungsseite(o: Ort): Html {
  const zeilen = o.depot.wertpapiere.flatMap((w, nr) => {
    const t = w.teilfreistellung;
    return t === null ? [] : [() => html`<tr><th scope="row"><a href="${ziel(o, { wertpapier: w.name, summe: "fondsertrag" })}" data-fremd>${w.name}</a><span class="klein">${t.satzProzent} % von ${geld(w.summe.fondsertrag, `depot.wertpapiere.${nr}.summe.fondsertrag`)}</span></th>${zahl(geld(t.betragCent, `depot.wertpapiere.${nr}.teilfreistellung.betragCent`))}</tr>`];
  });
  return liste(o, null, "Teilfreistellung der Fonds", "Dieser Teil der Erträge bleibt steuerfrei. Bei einem Verlust zählt derselbe Teil nicht.", zeilen, "Zusammen", geld(o.depot.korrekturen.teilfreistellung, "depot.korrekturen.teilfreistellung"), { summe: "teilfreistellung" }, null);
}

function liste(o: Ort, s: Stelle | null, titel: string, erklaerung: string, zeilen: readonly (() => Html)[], fusszeile: string, ende: Html, werte: Record<string, string>, wunschblatt: string | null): Html {
  const blatt = blaettere(zeilen, wunschblatt);
  return seite(o, titel, html`${titelblock(titel, erklaerung)}${zurueck(o, s)}`, html`<section class="breit"><h2>${s ? html`<span data-fremd>${s.w.name}</span>` : "Alle Wertpapiere"}</h2>
<table><thead class="nur-vorlesen"><tr><th scope="col">Buchung</th><th scope="col">Beitrag</th></tr></thead><tbody>${blatt.teil.map((z) => z())}</tbody>
${blatt.nummer === blatt.blaetter && html`<tfoot><tr><th scope="row">${fusszeile}</th>${zahl(ende)}</tr></tfoot>`}</table>
${blaetterleiste(blatt, (n) => ziel(o, { ...(s ? { wertpapier: s.w.name } : {}), ...werte, blatt: n }))}</section>`);
}

// ---------- Eine Buchung ----------

function schrittseite(o: Ort, s: Stelle, x: Depotschritt, i: number): Html {
  const { w, nr } = s;
  const { r, d } = o;
  const feld = `depot.wertpapiere.${nr}.schritte.${i}`;
  const konto = (k: string): Html => (fuehrtBuecher(d) ? html`<a href="${adresse("/konto", { datei: d.pfad, stand: String(d.jahr), konto: k })}">${k}</a>` : html`${k}`);
  const wirkung = (Object.keys(SUMMEN) as Summe[]).filter((n) => n !== "ergebnis" && x.wirkung[n] !== 0);
  const betrag = (cent: Cent, name: string): Html => zahl(geld(cent, `${feld}.${name}`));
  return seite(o, SCHRITT[x.art], html`${titelblock(SCHRITT[x.art], html`${datum(x.datum)}${x.menge !== null && html`, ${mengentext(w, x.menge)}`}`)}${zurueck(o, s)}`, html`
${abschnitt("Rechnung", html`<table><tbody>${x.rechenweg.map((z, n) => html`<tr><th scope="row">${z.text}</th>${betrag(z.betragCent, `rechenweg.${n}.betragCent`)}</tr>`)}</tbody>
<tfoot><tr><th scope="row">${x.ergebnis.text}</th>${betrag(x.ergebnis.betragCent, "ergebnis.betragCent")}</tr></tfoot></table>`)}
${abschnitt("Beleg", html`<p>${x.herkunft.art === "programm" ? "Vom Programm berechnet" : x.herkunft.beleg === null ? html`<span class="warnung">Kein Beleg</span>` : belegverweis({ r, d }, x.herkunft.beleg)}</p>${x.herkunft.art !== "programm" && html`<p class="leise">In der Datei: <span data-fremd>${x.herkunft.id}</span></p>`}`)}
${wirkung.length > 0 && abschnitt("Zählt zu", html`<table><tbody>${wirkung.map((n) => html`<tr><th scope="row"><a href="${ziel(o, { wertpapier: w.name, summe: n })}">${SUMMEN[n][0]}</a></th>${betrag(x.wirkung[n], `wirkung.${n}`)}</tr>`)}</tbody></table>`)}
${x.buchungen.length > 0 && abschnitt("Konten", html`<p class="leise">Soll steht vor „an“, Haben dahinter.</p><table><tbody>${x.buchungen.map((b, n) =>
    html`<tr><th scope="row">${konto(b.soll)} an ${konto(b.haben)}<span class="klein" data-fremd>${b.text}</span></th>${betrag(b.betragCent, `buchungen.${n}.betragCent`)}</tr>`)}</tbody></table>`)}`);
}

/** null: Depot, Wertpapier, Summe oder Buchung gibt es nicht */
export function depotseite(r: Rahmen, d: Holding, suche: URLSearchParams): Html | null {
  const { depot } = d.abschluss;
  if (!depot) return null;
  const o = { r, d, depot };
  const [name, summe, schritt, blatt] = [suche.get("wertpapier"), suche.get("summe"), suche.get("schritt"), suche.get("blatt")];
  const nr = depot.wertpapiere.findIndex((w) => w.name === name);
  const w = depot.wertpapiere[nr];
  if (name !== null && !w) return null;
  const s = w ? { w, nr } : null;
  if (summe !== null) {
    if (summe === "menge") return s && mengenseite(o, s, blatt);
    if (summe === "teilfreistellung") return s ? null : teilfreistellungsseite(o);
    return Object.hasOwn(SUMMEN, summe) ? summenseite(o, summe as Summe, s, blatt) : null;
  }
  if (schritt !== null) {
    const i = /^\d{1,6}$/.test(schritt) ? Number(schritt) - 1 : -1;
    const x = s?.w.schritte[i];
    return s && x ? schrittseite(o, s, x, i) : null;
  }
  return s ? wertpapier(o, s, blatt) : uebersicht(o);
}
