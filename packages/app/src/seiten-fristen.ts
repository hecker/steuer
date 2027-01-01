/** Die Seite mit allen Fristen aus allen Akten im Ordner. Gerechnet wird im Rechenkern. */
import { AKTE_ARTEN, ICS_HINWEIS, SteuernFehler, type Uebersicht, type Uebersichtsfrist, abweichungText, alsText, berechneUebersicht, hatTermine, jahreswechselText, kalenderdatei, tagAlsText } from "@steuern/rechenkern";
import { sammle } from "@steuern/umgebung";
import { aufgaben } from "./aufgaben.ts";
import type { Bestand } from "./daten.ts";
import { type Html, html } from "./html.ts";
import { type Rahmen, abschnitt, abstand, adresse, datum, geruest, nichtEnthalten, punkte, titelblock, wochentag } from "./seiten.ts";

type Ergebnis = { u: Uebersicht; fehler: null } | { u: null; fehler: readonly string[] };

function rechne({ wurzel, inhalt, heute }: Bestand): Ergebnis {
  const { dateien, luecken } = sammle(wurzel, inhalt);
  try {
    return { u: berechneUebersicht(dateien, heute, luecken), fehler: null };
  } catch (fehler) {
    if (fehler instanceof SteuernFehler) return { u: null, fehler: fehler.meldungen };
    throw fehler;
  }
}

/** null: keine Akten, nichts offen, oder eine Akte ist nicht lesbar. Ein halber Kalender wäre falsch. */
export const kalender = (b: Bestand): string | null => {
  const { u } = b.akten.length === 0 ? { u: null } : rechne(b);
  return u && hatTermine(u.fristen) ? kalenderdatei(u.fristen, u.heute) : null;
};

const liste = (fristen: readonly Uebersichtsfrist[], heute: string): Html => html`<ol class="aufgaben">${fristen.map((f) => html`<li>
<div><h3 data-fremd>${f.titel}</h3><p class="leise" data-fremd>${f.akte}${f.freiwillig && ", keine Pflicht"}</p>
${f.hinweise.length > 0 && html`<p class="leise" data-fremd>${f.hinweise.join(" ")}</p>`}
<details><summary>Kennung und Grundlage</summary><p class="leise" data-fremd>${f.kennung}, ${f.grundlage}</p></details></div>
<div class="wann"><p>bis ${datum(f.faellig)}</p><p class="${f.stand === "ueberfaellig" ? "warnung" : "leise"}">${f.stand !== "ueberfaellig" && `${wochentag(f.faellig)}, `}${abstand(heute, f.faellig)}</p></div>
</li>`)}</ol>`;

function abgabetext({ akte, titel, abgabe: a }: Uebersichtsfrist): string {
  if (!a) return "";
  const nichts = a.betragCent !== null && a.betragCent <= 0;
  return [
    `${akte}, ${titel.replace(/ (?:abgeben|anmelden|bezahlen)(?: und zahlen)?$/, "")}: ${a.abgegebenAm ? `abgegeben am ${tagAlsText(a.abgegebenAm)}` : "nicht abgegeben"}`, ...(a.ergebnis ? [a.ergebnis] : []), ...(a.transferticket ? [`Transferticket ${a.transferticket}`] : []),
    ...(a.betragCent === null ? [] : [alsText(a.betragCent)]), a.bezahltAm ? `bezahlt am ${tagAlsText(a.bezahltAm)}` : a.lastschrift ? "Lastschrift" : nichts ? "nichts zu zahlen" : "nicht bezahlt",
  ].join(", ");
}

/** Ein Jahr, in dem noch nichts zu tun war, füllt sonst die Seite */
const zugeklappt = (ja: boolean, inhalt: Html): Html => (ja ? html`<details><summary>Jahr läuft noch</summary>${inhalt}</details>` : inhalt);

const teile = (u: Uebersicht): { ueberfaellig: Uebersichtsfrist[]; bald: Uebersichtsfrist[]; spaeter: Uebersichtsfrist[] } => {
  const offen = u.fristen.filter((f) => f.stand === "offen");
  return { ueberfaellig: u.fristen.filter((f) => f.stand === "ueberfaellig"), bald: offen.filter((f) => f.tageNoch <= 90), spaeter: offen.filter((f) => f.tageNoch > 90) };
};

/** Der Abschnitt auf der Startseite. null, wenn es keine Akten gibt. `naechster`: Hier steht die nächste Frist, früher als jede aus den einzelnen Dateien. */
export function fristenblock(b: Bestand): { inhalt: Html; naechster: boolean } | null {
  if (b.akten.length === 0) return null;
  const { u, fehler } = rechne(b);
  const ziel = adresse("/fristen");
  if (fehler) return { naechster: false, inhalt: abschnitt("Alle Fristen", html`<p class="warnung">Eine Akte lässt sich nicht auswerten. Deshalb fehlen hier die Fristen.</p><p><a href="${ziel}">Was nicht stimmt</a></p>`) };
  const { ueberfaellig } = teile(u);
  const erste = u.fristen.find((f) => f.stand === "offen");
  const ausDatei = aufgaben(b.dateien, b.heute).jetzt[0];
  const naechste = erste && (!ausDatei || (ausDatei.bis !== null && erste.faellig < ausDatei.bis)) ? erste : undefined;
  return { naechster: naechste !== undefined, inhalt: abschnitt("Alle Fristen", html`${ueberfaellig.length > 0 && html`<p class="warnung">${ueberfaellig.length === 1 ? "1 Frist ist" : `${ueberfaellig.length} Fristen sind`} überfällig.</p>`}
${naechste && html`<p>Als Nächstes bis ${datum(naechste.faellig)}: <span data-fremd>${naechste.titel} (${naechste.akte})</span></p>`}
${u.klaeren.length > 0 && html`<p class="warnung">${u.klaeren.length === 1 ? "1 Punkt ist" : `${u.klaeren.length} Punkte sind`} zu klären. Bis dahin kann eine Frist fehlen oder falsch sein.</p>`}
<p><a href="${ziel}">Alle Fristen ansehen</a></p>`) };
}

export function fristen(r: Rahmen): Html {
  const { bestand } = r;
  if (bestand.akten.length === 0) return geruest(r, "Alle Fristen", null, null, html`${titelblock("Alle Fristen", "In diesem Ordner liegt noch keine Akte.")}
${abschnitt("So geht es", html`<p>Leg je Person und Firma einen Ordner mit einer Datei <code>akte.json</code> an. Das Format steht in <code>docs/aktendatei.md</code>, dein Agent kann dir helfen.</p>`)}`);
  const { u, fehler } = rechne(bestand);
  if (fehler) return geruest(r, "Alle Fristen", null, null, html`${titelblock("Eine Akte lässt sich nicht auswerten", "Deshalb gibt es hier keine Fristen. Eine halbe Liste wäre gefährlich.")}
${abschnitt("Was nicht stimmt", html`<div data-fremd>${punkte(fehler)}</div><p>Danach diese Seite neu laden.</p>`)}`);
  const { ueberfaellig, bald, spaeter } = teile(u);
  const mitAbgabe = u.fristen.filter((f) => f.abgabe !== null);
  const zuSpaet = u.fristen.filter((f) => f.zuSpaet);
  const { passend, abweichungen, ueberJahreswechsel } = u.zahlungen;
  const jetzt = Number(u.heute.slice(0, 4));
  return geruest(r, "Alle Fristen", null, null, html`${titelblock("Alle Fristen", html`Stand ${datum(u.heute)}, aus den Akten von <span data-fremd>${u.akten.map((a) => `${a.name} (${AKTE_ARTEN[a.art]})`).join(", ")}</span>`)}
${u.klaeren.length > 0 && abschnitt("Bitte klären", html`<p class="warnung">Bis dahin kann hier eine Frist fehlen oder falsch sein.</p><div data-fremd>${punkte(u.klaeren.map((k) => `${k.akte === null ? "" : `${k.akte}: `}${k.text}`))}</div>`)}
${abschnitt("Überfällig", ueberfaellig.length === 0 ? html`<p>Nach den Akten nichts.</p>` : liste(ueberfaellig, u.heute))}
${abschnitt("Die nächsten 90 Tage", bald.length === 0 ? html`<p>Nach den Akten nichts.</p>` : liste(bald, u.heute))}
${spaeter.length > 0 && abschnitt("Später", html`<details><summary>${spaeter.length === 1 ? "1 Frist" : `${spaeter.length} Fristen`}</summary>${liste(spaeter, u.heute)}</details>`)}
${u.vorschlaege.length > 0 && abschnitt("Vorschläge", html`<p>Diese Zahlungen sind gebucht, stehen aber noch nicht in der Akte. Eingetragen ist nichts davon:</p><div data-fremd>${punkte(u.vorschlaege.map((v) => `${v.akte}: ${v.text}`))}</div>`)}
${mitAbgabe.length > 0 && abschnitt("Abgegeben und bezahlt", html`<div data-fremd>${punkte(mitAbgabe.map(abgabetext))}</div>`)}
${abschnitt("Kalender", !hatTermine(u.fristen) ? html`<p>Nach den Akten ist nichts offen. Deshalb gibt es keine Kalenderdatei.</p>` : html`<p><a href="${adresse("/fristen.ics")}" download="steuerfristen.ics">Kalenderdatei laden</a></p><p class="leise">${ICS_HINWEIS} Die Datei ändert sich nicht von selbst. Lade sie neu, wenn sich etwas geändert hat.</p>`)}
${u.staende.map((s) => abschnitt(`${s.akte}, ${s.jahr}`, zugeklappt(s.jahr >= jetzt && s.punkte.every((p) => p.stand === "fehlt"), html`<table><thead><tr><th scope="col">Was</th><th scope="col">Stand</th></tr></thead><tbody>${s.punkte.map((p) => html`<tr><th scope="row">${p.bezeichnung}</th>
<td>${s.jahr >= jetzt && p.stand === "fehlt" ? "Jahr läuft noch" : p.text}${p.am && html`, ${datum(p.am)}`}${p.zuSpaet && html` <span class="warnung">zu spät</span>`}${p.grund && html` <span class="leise" data-fremd>${p.grund}</span>`}</td></tr>`)}</tbody></table>`)))}
${passend + abweichungen.length > 0 && abschnitt("Zahlungen zwischen den Akten", html`<p>${passend} ${passend === 1 ? "passt" : "passen"} auf beiden Seiten.</p>
${abweichungen.length > 0 && html`<p class="warnung">Das passt nicht zusammen:</p><div data-fremd>${punkte(abweichungen.map(abweichungText))}</div>`}
${ueberJahreswechsel.length > 0 && html`<p>Über den Jahreswechsel gezahlt. Jede Seite bucht im Jahr ihres Kontoauszugs, prüf beide Abschlüsse:</p><div data-fremd>${punkte(ueberJahreswechsel.map(jahreswechselText))}</div>`}`)}
${zuSpaet.length > 0 && abschnitt("Nach der Frist erledigt", html`<p>Dafür kann ein Zuschlag kommen:</p><div data-fremd>${punkte(zuSpaet.map((f) => html`${f.akte}: ${f.titel}, Frist ${datum(f.faellig)}, erledigt ${f.erledigtAm && datum(f.erledigtAm)}`))}</div>`)}
${abschnitt("Hinweise", punkte(u.hinweise))}
${nichtEnthalten(u.nichtUnterstuetzt)}`);
}
