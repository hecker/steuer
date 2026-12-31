/** Buchungen: Liste mit Filter, einzelne Buchung mit ihrem Beleg, alle Buchungen hinter einer Zahl */
import { type Anteil, type Buchung, type Tag } from "@steuern/rechenkern";
import { type Beleg, liesBeleg } from "./beleg.ts";
import type { Betrieb, Belegfund, Datei } from "./daten.ts";
import { type Filter, NUR, betragVon, filtere, istGefiltert } from "./filter.ts";
import { type Html, html } from "./html.ts";
import { type Rahmen, abschnitt, adresse, belegadresse, buchungsadresse, datum, geld, geraetGrund, geruest, titelblock, wannUndBeleg, zeitraumadresse } from "./seiten.ts";
import { ABGANG, ART, STEUERFALL } from "./worte.ts";

const JE_BLATT = 100;
const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

// ---------- Blättern ----------

interface Blatt<T> {
  teil: readonly T[];
  nummer: number;
  blaetter: number;
}

function blaettere<T>(liste: readonly T[], wunsch: string | null): Blatt<T> {
  const blaetter = Math.max(1, Math.ceil(liste.length / JE_BLATT));
  const zahl = /^\d{1,6}$/.test(wunsch ?? "") ? Number(wunsch) : 1;
  const nummer = Math.min(Math.max(zahl, 1), blaetter);
  return { teil: liste.slice((nummer - 1) * JE_BLATT, nummer * JE_BLATT), nummer, blaetter };
}

const blaetterleiste = ({ nummer, blaetter }: Blatt<unknown>, ziel: (blatt: string) => string): Html | null => (blaetter === 1 ? null : html`<nav class="blaettern" aria-label="Seiten">
${nummer > 1 && html`<a href="${ziel(String(nummer - 1))}" rel="prev">Zurück</a>`}<span>Seite ${nummer} von ${blaetter}</span>${nummer < blaetter && html`<a href="${ziel(String(nummer + 1))}" rel="next">Weiter</a>`}</nav>`);

// ---------- Liste ----------

function auswahl(name: string, titel: string, wert: string, alle: string, gruppen: readonly (readonly [string | null, readonly (readonly [string, string])[]])[]): Html {
  const optionen = (liste: readonly (readonly [string, string])[]): Html => html`${liste.map(([w, text]) => html`<option value="${w}"${w === wert && html` selected`}>${text}</option>`)}`;
  return html`<label>${titel}<select name="${name}"><option value="">${alle}</option>${gruppen.map(([gruppe, liste]) => (gruppe === null ? optionen(liste) : html`<optgroup label="${gruppe}">${optionen(liste)}</optgroup>`))}</select></label>`;
}

function filterleiste(d: Betrieb, f: Filter): Html {
  const zwei = (n: number): string => String(n).padStart(2, "0");
  return html`<form class="filter" action="./buchungen" method="get" role="search">
<input type="hidden" name="datei" value="${d.pfad}">
<label class="suchfeld">Suche<input type="search" name="suche" value="${f.suche}" placeholder="Name, Betrag oder Beleg" maxlength="200"></label>
${auswahl("zeitraum", "Zeitraum", f.zeitraum, "Alle", [
    ["Quartal", [1, 2, 3, 4].map((q) => [`${d.jahr}-Q${q}`, `${q}. Quartal`] as const)],
    ["Monat", MONATE.map((m, i) => [`${d.jahr}-${zwei(i + 1)}`, m] as const)],
  ])}
${auswahl("art", "Art", f.art, "Alle", [[null, Object.entries(ART)]])}
${auswahl("nur", "Nur", f.nur, "Alles", [[null, Object.entries(NUR)]])}
<button type="submit">Anzeigen</button>
</form>`;
}

const tagVon = (b: Buchung): Tag => ("rechnungsdatum" in b ? b.rechnungsdatum : "zahlungsdatum" in b ? b.zahlungsdatum : "");

export function buchungen(r: Rahmen, d: Betrieb, f: Filter, wunschblatt: string | null): Html {
  const alle = d.buchhaltung.buchungen.length;
  const liste = filtere(d, f).sort((a, b) => (tagVon(a) < tagVon(b) ? 1 : tagVon(a) > tagVon(b) ? -1 : 0));
  const blatt = blaettere(liste, wunschblatt);
  const gesetzt = Object.fromEntries(Object.entries(f).filter(([, w]) => w !== "")) as Record<string, string>;
  const anzahl = istGefiltert(f) ? html`${liste.length} von ${alle} Einträgen. <a href="${adresse("/buchungen", { datei: d.pfad })}">Alle zeigen</a>` : `${alle} Einträge`;
  return geruest(r, "Buchungen", d, "/buchungen", html`${titelblock("Buchungen", "Neueste zuerst. Rechnungen ohne Umsatzsteuer (netto).")}
${filterleiste(d, f)}
<section class="breit"><h2 class="nur-vorlesen">Ergebnis</h2><p class="leise">${anzahl}${f.zeitraum !== "" && ". Es zählt der Tag der Rechnung oder der Zahlung."}</p>
${alle === 0 ? html`<p>Noch keine Buchungen.</p>` : liste.length === 0 ? html`<p>Dazu gibt es keine Buchung.</p>` : html`<table><thead><tr><th scope="col">Buchung</th><th scope="col" class="zahl">Betrag</th></tr></thead><tbody>${blatt.teil.map((b) => {
    const cent = betragVon(b);
    return html`<tr><th scope="row"><a href="${buchungsadresse(d, b.id)}" data-fremd>${b.text}</a><span class="klein">${ART[b.art]}. ${wannUndBeleg(d, b)}</span></th>
<td class="zahl">${cent !== null ? geld(cent, `buchung.${b.id}.betrag`) : b.art === "homeoffice" ? `${b.tage} Tage` : b.art === "kilometer" ? `${b.kilometer} km` : "–"}</td></tr>`;
  })}</tbody></table>`}
${blaetterleiste(blatt, (n) => adresse("/buchungen", { datei: d.pfad, ...gesetzt, blatt: n }))}</section>`);
}

// ---------- Alle Buchungen hinter einer Zahl ----------

/** `stelle` ist z. B. "ustva.2026-Q1.81" oder "euer.miete". null: gibt es nicht. */
export function herkunftsseite(r: Rahmen, d: Betrieb, stelle: string, wunschblatt: string | null): Html | null {
  const [bereich, a = "", kennzahl] = stelle.split(".");
  let titel: string, zurueck: string, anteile: readonly Anteil[], summe: number, abweichung: string | null;
  if (bereich === "ustva") {
    const z = d.voranmeldungen.find((x) => x.zeitraum.schluessel === a);
    const p = z?.voranmeldung?.positionen.find((x) => x.kennzahl === kennzahl);
    if (!z || !p) return null;
    [titel, zurueck, anteile, summe] = [`Kennzahl ${p.kennzahl}, ${z.zeitraum.bezeichnung}`, zeitraumadresse(d, a), p.anteile, p.summeAnteileCent];
    abweichung = p.summeAnteileCent === p.betragCent ? null : "Im Formular stehen nur volle Euro.";
  } else {
    const e = d.euer;
    const p = e && [...e.einnahmen, ...e.ausgaben, ...e.nachrichtlich, ...e.aveuer].find((x) => x.schluessel === a);
    if (bereich !== "euer" || !p) return null;
    [titel, zurueck, anteile, summe] = [`${p.text}, ${d.jahr}`, adresse("/gewinn", { datei: d.pfad }), p.anteile, p.summeAnteileCent];
    abweichung = p.summeAnteileCent === p.betragCent ? null : "Es gilt ein Höchstbetrag.";
  }
  const blatt = blaettere(anteile, wunschblatt);
  return geruest(r, titel, d, bereich === "ustva" ? "/umsatzsteuer" : "/gewinn", html`${titelblock(titel, html`${anteile.length} Buchungen. <a href="${zurueck}">Zurück</a>`)}
<section class="breit"><h2 class="nur-vorlesen">Buchungen</h2><table><thead><tr><th scope="col">Buchung</th><th scope="col" class="zahl">Beitrag</th></tr></thead><tbody>${blatt.teil.map((x) => {
    const b = d.nachId.get(x.id);
    return html`<tr><th scope="row"><a href="${buchungsadresse(d, x.id)}" data-fremd>${b?.text ?? x.id}</a>${b && html`<span class="klein">${geraetGrund(b, bereich === "ustva" ? (kennzahl ?? "") : a) ?? wannUndBeleg(d, b)}</span>`}</th><td class="zahl">${geld(x.betragCent, `${stelle}.anteil.${x.id}`)}</td></tr>`;
  })}</tbody><tfoot><tr><th scope="row">Zusammen, alle Seiten${abweichung && html`<span class="klein">${abweichung}</span>`}</th><td class="zahl">${geld(summe, `${stelle}.summeAnteileCent`)}</td></tr></tfoot></table>
${blaetterleiste(blatt, (n) => adresse("/herkunft", { datei: d.pfad, stelle, blatt: n }))}</section>`);
}

// ---------- Einzelne Buchung ----------

const BELEG: Readonly<Record<Belegfund["stand"], string | null>> = {
  gefunden: null, fehlt: null, "nicht-gefunden": "Diese Datei liegt nicht im Ordner.", "nur-text": "Das ist kein Dateiname. Bitte selbst nachsehen.", unbekannt: "Nicht geprüft, denn der Ordner wurde nicht ganz durchsucht.",
};

const rohadresse = (pfad: string): string => adresse("/belegdatei", { pfad });

/** Text und Bild direkt, ein PDF im Betrachter des Browsers. Was nicht geht, mit Grund und Ort. */
function ansicht(wurzel: string, pfad: string, b: Beleg): Html {
  if (b.art === "text") return html`<div data-fremd><pre class="belegtext" tabindex="0" role="region" aria-label="Text des Belegs">${b.text}</pre></div>`;
  if (b.art === "bild") return html`<a href="${rohadresse(pfad)}" target="_blank" rel="noopener"><img class="belegbild" src="${rohadresse(pfad)}" alt="Beleg ${pfad}, öffnet groß in neuem Tab"></a>`;
  if (b.art === "pdf") return html`<p><a href="${rohadresse(pfad)}" target="_blank" rel="noopener">PDF in neuem Tab ansehen</a></p>`;
  return html`<p>${b.grund}</p><p class="leise">Du kannst die Datei selbst öffnen, wenn du ihr vertraust. Sie liegt hier: <span data-fremd>${wurzel}/${pfad}</span></p>`;
}

const belegblock = (wurzel: string, pfad: string): Html => html`<p class="leise" data-fremd>${pfad}</p>${ansicht(wurzel, pfad, liesBeleg(wurzel, pfad))}`;

/** `d`: die Datei, von der man kommt. Dann führt die Leiste oben zurück. */
export function belegseite(r: Rahmen, d: Datei | null, pfad: string): Html {
  const name = pfad.slice(pfad.lastIndexOf("/") + 1);
  return geruest(r, "Beleg", d, null, html`${titelblock(html`<span data-fremd>${name}</span>`)}${abschnitt("Beleg", belegblock(r.bestand.wurzel, pfad))}`);
}

function belegabschnitt(r: Rahmen, d: Betrieb, b: Buchung): Html | null {
  const fund = d.belege.get(b.id);
  if (!fund && !b.beleg) return null;
  if (!b.beleg || !fund) return abschnitt("Beleg", html`<p><span class="warnung">Kein Beleg genannt.</span> Leg ihn in den Ordner. Dein Agent trägt den Dateinamen bei dieser Buchung ein.</p>`);
  const hinweis = BELEG[fund.stand];
  const genannt = fund.pfade.length === 1 && fund.stand === "gefunden" ? null : html`<p>Genannt ist <span data-fremd>${b.beleg}</span>. ${hinweis && html`<span class="${fund.stand === "nicht-gefunden" && "warnung"}">${hinweis}</span>`}</p>`;
  return abschnitt("Beleg", html`${genannt}${fund.pfade.length === 1 ? belegblock(r.bestand.wurzel, fund.pfade[0] ?? "")
    : fund.pfade.length > 1 && html`<ul class="zeilen">${fund.pfade.slice(0, 20).map((p) => html`<li><a href="${belegadresse(p, d)}" data-fremd>${p}</a></li>`)}</ul>`}`);
}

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
    ["Vorsteuer", "kaufAlsKleinunternehmer" in b && b.kaufAlsKleinunternehmer ? "nicht abgezogen, beim Kauf Kleinunternehmer" : "vorsteuerabzug" in b && !b.vorsteuerabzug && b.steuerfall !== "ohne-umsatzsteuer" ? "wird nicht abgezogen" : null],
    ["Leistung", "leistungsdatum" in b ? datum(b.leistungsdatum) : null],
    ["Rechnung", "rechnungsdatum" in b ? datum(b.rechnungsdatum) : null],
    ["Zahlung", "zahlungsdatum" in b ? (b.zahlungsdatum ? datum(b.zahlungsdatum) : html`<span class="warnung">noch offen</span>`) : null],
    ["Abgang", b.art === "anlage" && b.abgang ? html`am ${datum(b.abgang.datum)} ${ABGANG[b.abgang.art]}${b.abgang.art === "verkauf" && b.abgang.zahlungsdatum === null && html`, <span class="warnung">noch nicht bezahlt</span>`}` : null],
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
${belegabschnitt(r, d, b)}
${abschnitt("Zählt hier mit", stellen.length === 0
    ? html`<p>In den Zahlen für ${d.jahr} kommt diese Buchung nicht vor.${"zahlungsdatum" in b && b.zahlungsdatum === null && " Sie ist noch nicht bezahlt."}${!d.euer && " Den Gewinn berechnet die App für diese Firma nicht."}</p>`
    : html`<table><thead><tr><th scope="col">Wo</th><th scope="col" class="zahl">Beitrag</th></tr></thead><tbody>${stellen.map((s) =>
      html`<tr><th scope="row"><a href="${s.ziel}">${s.wo}</a><span class="klein">${s.was}</span></th><td class="zahl">${geld(s.cent, s.feld)}</td></tr>`)}</tbody></table>`)}`);
}
