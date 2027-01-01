/** Die Voranmeldung zum Danebenlegen: jeder Wert einzeln kopierbar, auf Papier lesbar */
import { alsText, type Zeitraumstand } from "@steuern/rechenkern";
import type { Betrieb } from "./daten.ts";
import { type Html, html } from "./html.ts";
import { type Rahmen, abschnitt, adresse, datum, geld, geruest, hinweise, klaerung, kopierwert, nichtEnthalten, ohneKlaeren, titelblock, umsatzsteuer, vorDemAbsenden, zeitraumadresse } from "./seiten.ts";

export function elster(r: Rahmen, d: Betrieb, z: Zeitraumstand): Html {
  const v = z.voranmeldung;
  if (!v) return umsatzsteuer(r, d, z); // nennt die Fehler
  const feld = `ustva.${z.zeitraum.schluessel}`;
  const eintragen = v.positionen.filter((p) => p.kennzahl !== "83");
  const ergebnis = v.positionen.find((p) => p.kennzahl === "83");
  const warnung = z.stand === "laeuft" || z.stand === "kommt" ? "Der Zeitraum ist noch nicht vorbei. Die Zahlen sind vorläufig, bitte noch nicht melden."
    : z.stand === "gebucht" ? "Für diesen Zeitraum ist schon eine Zahlung gebucht. Wahrscheinlich ist er gemeldet."
    : z.stand === "weicht-ab" ? "Die gebuchte Zahlung passt nicht zur Berechnung. Bitte zuerst klären."
    : null;
  const offen = v.abgabe.noetig && !["kommt", "laeuft", "gebucht"].includes(z.stand) ? vorDemAbsenden(d, z).anzahl : 0;
  return geruest(r, `Eintippen: Umsatzsteuer ${z.zeitraum.bezeichnung}`, d, "/umsatzsteuer", html`${titelblock(`Zum Eintippen: Umsatzsteuer ${z.zeitraum.bezeichnung}`, html`<a class="nicht-drucken" href="${zeitraumadresse(d, z.zeitraum.schluessel)}">Zurück zur Herkunft der Zahlen</a>`)}
${warnung && html`<p class="band warnung">${warnung}</p>`}
${offen > 0 && html`<p class="band warnung">Noch nicht absenden: ${offen === 1 ? "1 Punkt ist" : `${offen} Punkte sind`} offen. <a href="${zeitraumadresse(d, z.zeitraum.schluessel)}#klaeren">Was noch fehlt</a></p>`}
${!v.abgabe.noetig && html`<p class="band" data-fremd>${v.abgabe.grund}</p>`}
${klaerung(d)}
${abschnitt("1. Formular öffnen", html`<p>In „Mein ELSTER“ unter <b>Alle Formulare</b>, <b>Umsatzsteuer</b>, <b>Umsatzsteuer-Voranmeldung</b>. Das Jahr ist <b>${v.jahr}</b>, der Zeitraum <b>${z.zeitraum.bezeichnung}</b>.${v.frist && html` Frist: ${datum(v.frist.faellig)}.`}</p>`)}
${abschnitt("2. Werte eintragen", eintragen.length === 0
    ? html`<p>Es gibt keine Werte. ${v.abgabe.noetig && "Eine Nullmeldung ist trotzdem abzugeben. Folge der Prüfung im Formular."}</p>`
    : html`<p class="leise nicht-drucken">Klick auf einen Wert, dann kopieren. Mit der Tastatur: Tabulator, dann kopieren.</p>
<table class="eintippen"><thead><tr><th scope="col">Kennzahl</th><th scope="col">Wofür</th><th scope="col" class="zahl">Eintragen</th></tr></thead><tbody>${eintragen.map((p) => html`<tr><th scope="row" class="gross-kz">${p.kennzahl}</th>
<td>${p.text}<span class="klein">Zeile ${p.zeile}${p.steuerCent !== null && html`. Das Formular rechnet daraus ${geld(p.steuerCent, `${feld}.${p.kennzahl}.steuer`)}`}</span></td>
<td class="zahl">${kopierwert(p.betragCent, `${feld}.${p.kennzahl}`, p.eingabe, `Kennzahl ${p.kennzahl}`)}</td></tr>`)}</tbody></table>`)}
${ergebnis && abschnitt("3. Ergebnis vergleichen", html`<p>Kennzahl 83 muss im Formular genau so stehen. Wenn nicht, sende nichts ab und such erst den Unterschied.</p>
<p class="gross">${kopierwert(ergebnis.betragCent, `${feld}.83`, ergebnis.eingabe, "Kennzahl 83")}</p>
<p>${v.vorauszahlungCent > 0 ? html`Du zahlst ${geld(v.vorauszahlungCent, `${feld}.vorauszahlungCent`)}.` : v.vorauszahlungCent < 0 ? html`Du bekommst ${geld(v.vorauszahlungCent, `${feld}.vorauszahlungCent`, alsText(-v.vorauszahlungCent))} zurück.` : "Es ist nichts zu zahlen."}</p>`)}
${abschnitt("4. Danach", html`<p>Die Bestätigung aus „Mein ELSTER“ in deinem Ordner speichern. ${v.vorauszahlungCent === 0 ? "Eine Zahlung gibt es nicht. Ob du gemeldet hast, sieht die App deshalb nicht." : "Steht die Zahlung auf dem Kontoauszug, lass sie als Buchung ergänzen. Dann ist dieser Zeitraum hier erledigt."}</p>
<p class="nicht-drucken">Lieber auf Papier? Drucken mit Strg+P, am Mac mit Cmd+P. Zurück zum <a href="${adresse("/datei", { datei: d.pfad })}">nächsten Schritt</a>.</p>`)}
${hinweise(ohneKlaeren(d), v.hinweise)}
${nichtEnthalten(v.nichtUnterstuetzt)}`);
}
