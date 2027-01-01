import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { ab, auf, einkunft } from "../einkommensteuer/runden.ts";
import { solidaritaetszuschlag, tariflicheEinkommensteuer } from "../einkommensteuer/tarif.ts";
import { abgerundet, gewerbesteuer, koerperschaftsteuer, verlustabzug } from "../holding/steuern.ts";
import type { EstAnnahmen, GewstAnnahmen, KstAnnahmen } from "./format.ts";

export interface Gewerbesteuerschaetzung { steuerCent: Cent; messbetragCent: Cent; rechenweg: string[] }

/** `gewinn` ist bei Gesellschaften schon um nicht abziehbare Kosten erhöht. */
export function schaetzeGewerbesteuer(gewinn: Cent, g: GewstAnnahmen, person: boolean, jahr: number): Gewerbesteuerschaetzung {
  const w = ladeWissen("gewerbesteuer", jahr);
  const verlust = verlustabzug("gewerbesteuer", einkunft(gewinn), g.verlustvortrag, jahr);
  const ertrag = abgerundet(Math.max(einkunft(gewinn) - verlust.abzug, 0), 100, w.wert("ertragAbrundung"));
  const freibetrag = person ? Math.min(ladeWissen("einkommensteuer", ladeWissen("vorauszahlungen", jahr).wert("tarifjahr")).wert("gewerbesteuerFreibetrag"), ertrag) : 0;
  const s = gewerbesteuer(ertrag - freibetrag, g.hebesatz, jahr);
  return {
    steuerCent: s.gewerbesteuer, messbetragCent: s.messbetrag,
    rechenweg: [`Gewerbesteuer: Gewinn${verlust.abzug > 0 ? ` minus alte Verluste ${alsText(verlust.abzug)}` : ""}, auf volle 100 € abgerundet ${alsText(ertrag)}${person ? `, minus Freibetrag ${alsText(freibetrag)}` : ""}. Messbetrag ${alsText(s.messbetrag)} × ${g.hebesatz} % = ${alsText(s.gewerbesteuer)} (§§ 11 und 16 GewStG).`],
  };
}

export interface Jahressteuer {
  /** Voraussichtliche Steuer nach Abzug der Lohnsteuer. Negativ: Erstattung */
  steuerCent: Cent;
  /** Grundlage für die Vorauszahlungen. Kleine Abzüge zählen dort nicht mit */
  fuerVorauszahlungCent: Cent;
  soliCent: Cent;
  rechenweg: string[];
}

export function schaetzeEinkommensteuer(gewinn: Cent, e: EstAnnahmen, gewst: Gewerbesteuerschaetzung | null, jahr: number): Jahressteuer {
  const wissen = ladeWissen("vorauszahlungen", jahr);
  const tarifjahr = wissen.wert("tarifjahr");
  const w = ladeWissen("einkommensteuer", tarifjahr);
  const zusammen = e.veranlagung === "zusammen";
  const betrieb = einkunft(gewinn);
  const weitere = e.weitereEinkuenfte.map((x) => einkunft(x.betrag));
  const einkuenfte = betrieb + summe(weitere);
  if (einkuenfte < 0) throw new SteuernFehler("Nach deinen Angaben endet das Jahr zusammen mit einem Verlust. Er kann in andere Jahre übertragen werden (§ 10d EStG). Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.");
  const positive = summe([betrieb, ...weitere].filter((x) => x > 0));

  const rechne = (abzuege: Cent): { zuVersteuern: Cent; tarif: Cent; ermaessigung: Cent; steuer: Cent } => {
    const zuVersteuern = ab(Math.max(einkuenfte - abzuege, 0));
    const tarif = tariflicheEinkommensteuer(zuVersteuern, tarifjahr, zusammen);
    // § 35 EStG: Vielfaches des Messbetrags, höchstens die Gewerbesteuer und der Teil der Steuer, der auf den Betrieb fällt.
    const ermaessigung = gewst === null || betrieb <= 0 ? 0
      : Math.min(auf(gewst.messbetragCent * w.wert("gewerbesteuerFaktor")), auf(gewst.steuerCent), auf(anteil(tarif, betrieb, positive)), tarif);
    return { zuVersteuern, tarif, ermaessigung, steuer: tarif - ermaessigung };
  };
  const abzuege = auf(e.abzuege);
  const voll = rechne(abzuege);
  const grenze = wissen.wert("kleineAbzuegeBis");
  const klein = e.davonSpendenUndAehnliches > 0 && e.davonSpendenUndAehnliches <= grenze;
  const fuerVorauszahlung = klein ? rechne(auf(e.abzuege - e.davonSpendenUndAehnliches)) : voll;
  const lohnsteuer = auf(e.lohnsteuer);
  const soli = solidaritaetszuschlag(voll.steuer, tarifjahr, zusammen);
  return {
    steuerCent: voll.steuer - lohnsteuer,
    fuerVorauszahlungCent: Math.max(fuerVorauszahlung.steuer - lohnsteuer, 0),
    soliCent: soli - e.soliVomLohn,
    rechenweg: [
      `Einkommensteuer: Gewinn ${alsText(betrieb)}${e.weitereEinkuenfte.map((x) => `, ${x.was} ${alsText(einkunft(x.betrag))}`).join("")}, minus Abzüge ${alsText(abzuege)}, zu versteuern ${alsText(voll.zuVersteuern)}. Steuer nach dem ${zusammen ? "Splittingtarif" : "Grundtarif"}: ${alsText(voll.tarif)} (§ 32a EStG).`,
      ...(voll.ermaessigung > 0 ? [`Davon ab: Anrechnung der Gewerbesteuer ${alsText(voll.ermaessigung)} (§ 35 EStG), bleiben ${alsText(voll.steuer)}.`] : []),
      ...(lohnsteuer > 0 ? [`Davon ab: Lohnsteuer ${alsText(lohnsteuer)}, bleiben ${alsText(voll.steuer - lohnsteuer)}.`] : []),
      `Solidaritätszuschlag: ${alsText(soli)}${e.soliVomLohn > 0 ? `, davon schon vom Lohn einbehalten ${alsText(e.soliVomLohn)}` : ""} (§§ 3 und 4 SolzG).`,
      ...(klein ? [`Spenden, Kirchensteuer und ähnliche Abzüge (${alsText(e.davonSpendenUndAehnliches)}) liegen nicht über ${alsText(grenze)}. Bei den Vorauszahlungen zählen sie deshalb nicht, dort ergibt sich ${alsText(fuerVorauszahlung.steuer - lohnsteuer)} (§ 37 Abs. 3 Satz 4 EStG).`] : []),
    ],
  };
}

export function schaetzeKoerperschaftsteuer(einkommen: Cent, k: KstAnnahmen, jahr: number): Jahressteuer {
  const verlust = verlustabzug("koerperschaftsteuer", einkommen, k.verlustvortrag, jahr);
  const zuVersteuern = Math.max(einkommen - verlust.abzug, 0);
  const s = koerperschaftsteuer(zuVersteuern, jahr);
  return {
    steuerCent: s.koerperschaftsteuer, fuerVorauszahlungCent: s.koerperschaftsteuer, soliCent: s.solidaritaetszuschlag,
    rechenweg: [`Körperschaftsteuer: Gewinn plus nicht abziehbare Kosten ${alsText(einkommen)}${verlust.abzug > 0 ? `, minus alte Verluste ${alsText(verlust.abzug)}` : ""}, davon ${ladeWissen("koerperschaftsteuer", jahr).wert("satz")} % = ${alsText(s.koerperschaftsteuer)}. Dazu Solidaritätszuschlag ${alsText(s.solidaritaetszuschlag)} (§ 23 KStG, § 4 SolzG).`],
  };
}
