import { type Cent, alsText, prozent, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import type { Immobilienkauf } from "./format.ts";

const STUFEN = [1, 2, 3, 4, 5, 6, 7] as const;

/** So weit reicht die Tabelle im Wissen. */
export const hoechsterWert = (w: Wissen): Cent => w.wert("gebuehr7Bis");

/** Volle Gebühr nach Tabelle B (§ 34 GNotKG) */
export function gebuehrB(wert: Cent, w: Wissen): Cent {
  let unten = w.wert("gebuehrGrundBis");
  let gebuehr = w.wert("gebuehrGrund");
  for (const s of STUFEN) {
    if (wert <= unten) break;
    const bis = w.wert(`gebuehr${s}Bis`);
    gebuehr += Math.ceil((Math.min(wert, bis) - unten) / w.wert(`gebuehr${s}Schritt`)) * w.wert(`gebuehr${s}Mehr`);
    unten = bis;
  }
  return gebuehr;
}

export interface Gebuehrenzeile { text: string; nummer: string; wertCent: Cent | null; betragCent: Cent }
export interface Gebuehren { zeilen: Gebuehrenzeile[]; summeCent: Cent }

/** Sätze der Gebühren haben höchstens eine Nachkommastelle, volle Gebühren sind ganze Euro: Das geht ohne Rundung auf. */
const mal = (gebuehr: Cent, satz: number): Cent => Math.round(gebuehr * satz);
const fertig = (zeilen: Gebuehrenzeile[]): Gebuehren => ({ zeilen, summeCent: summe(zeilen.map((z) => z.betragCent)) });

function mitAuslagen(zeilen: Gebuehrenzeile[], weitere: Cent, jahr: number, w: Wissen): Gebuehren {
  const post = Math.min(prozent(summe(zeilen.map((z) => z.betragCent)), w.wert("postProzent")), w.wert("postHoechstens"));
  zeilen.push({ text: "Pauschale für Post und Telefon", nummer: "32005", wertCent: null, betragCent: post });
  if (weitere > 0) zeilen.push({ text: "Weitere Auslagen, eigene Angabe", nummer: "", wertCent: null, betragCent: weitere });
  const netto = summe(zeilen.map((z) => z.betragCent));
  const satz = ladeWissen("umsatzsteuer", jahr).wert("steuersatzRegel");
  zeilen.push({ text: `Umsatzsteuer ${satz} %`, nummer: "32014", wertCent: null, betragCent: prozent(netto, satz) });
  return fertig(zeilen);
}

export function notarKauf(k: Immobilienkauf, jahr: number, w: Wissen): Gebuehren {
  const wert = k.kaufpreis.gesamt + k.kaufpreis.uebernommeneLeistungen;
  const voll = gebuehrB(wert, w);
  const zeilen: Gebuehrenzeile[] = [{ text: "Kaufvertrag beurkunden", nummer: "21100", wertCent: wert, betragCent: Math.max(mal(voll, w.wert("kaufvertragSatz")), w.wert("kaufvertragMindestens")) }];
  const { vollzug, betreuung, weitereAuslagen } = k.notar;
  if (vollzug !== "keiner") {
    const gebuehr = mal(voll, w.wert("vollzugSatz"));
    zeilen.push(vollzug === "voll"
      ? { text: "Vollzug", nummer: "22110", wertCent: wert, betragCent: gebuehr }
      : { text: "Vollzug, eine Anfrage bei Behörden", nummer: "22112", wertCent: wert, betragCent: Math.min(gebuehr, w.wert("vollzugBehoerde")) });
  }
  if (betreuung) zeilen.push({ text: "Betreuung", nummer: "22200", wertCent: wert, betragCent: mal(voll, w.wert("betreuungSatz")) });
  zeilen.push({
    text: "Daten für das Grundbuchamt", nummer: vollzug === "keiner" ? "22114" : "22115", wertCent: wert,
    betragCent: Math.min(mal(voll, w.wert(vollzug === "keiner" ? "datenSatz" : "datenSatzMitVollzug")), w.wert("datenHoechstens")),
  });
  return mitAuslagen(zeilen, weitereAuslagen, jahr, w);
}

export function notarGrundschuld(betrag: Cent, jahr: number, w: Wissen): Gebuehren {
  const voll = gebuehrB(betrag, w);
  return mitAuslagen([
    { text: "Grundschuld beurkunden", nummer: "21200", wertCent: betrag, betragCent: Math.max(mal(voll, w.wert("grundschuldSatz")), w.wert("grundschuldMindestens")) },
    { text: "Daten für das Grundbuchamt", nummer: "22114", wertCent: betrag, betragCent: Math.min(mal(voll, w.wert("datenSatz")), w.wert("datenHoechstens")) },
  ], 0, jahr, w);
}

export function grundbuchKauf(grundstueck: Cent, w: Wissen): Gebuehren {
  const voll = gebuehrB(grundstueck, w);
  return fertig([
    { text: "Neuer Eigentümer", nummer: "14110", wertCent: grundstueck, betragCent: mal(voll, w.wert("grundbuchEigentum")) },
    { text: "Vormerkung", nummer: "14150", wertCent: grundstueck, betragCent: mal(voll, w.wert("grundbuchVormerkung")) },
    { text: "Löschung der Vormerkung", nummer: "14152", wertCent: null, betragCent: w.wert("grundbuchVormerkungLoeschen") },
  ]);
}

export function grundbuchGrundschuld(g: NonNullable<Immobilienkauf["grundschuld"]>, w: Wissen): Gebuehren {
  return fertig([{
    text: g.brief ? "Grundschuld mit Brief" : "Grundschuld ohne Brief", nummer: g.brief ? "14120" : "14121", wertCent: g.betrag,
    betragCent: mal(gebuehrB(g.betrag, w), w.wert(g.brief ? "grundbuchBriefgrundschuld" : "grundbuchGrundschuld")),
  }]);
}

export const gebuehrText = (z: Gebuehrenzeile): string => `${z.text}${z.nummer ? ` (Nr. ${z.nummer})` : ""}: ${alsText(z.betragCent)}`;
