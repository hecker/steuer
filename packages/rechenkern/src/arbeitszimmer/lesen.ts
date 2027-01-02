import { type Leser, istObjekt } from "../buchungen/lesen.ts";
import { type Tag } from "../gemeinsam/datum.ts";
import { MITMIETER, ZIMMER_ABZUG, ARBEITSZIMMER_AUSSCHLUESSE, ARBEITSZIMMER_KOSTEN_AUSSCHLUESSE, type Arbeitsraum, type Arbeitszimmer, type Gebaeude, NUR_ZIMMER, RAUMKOSTEN, type Raumkosten, type Zeitspanne } from "./format.ts";

const NUR_PAUSCHALE = "Für die Arbeit zu Hause gibt es dann die Tagespauschale: Art „homeoffice“ mit der Zahl der Tage.";

/** "14,50" in Hundertstel Quadratmeter */
function flaeche(l: Leser, feld: string): number | null {
  if (!l.hat(feld)) return null;
  const wert = l.roh(feld);
  const m = typeof wert === "string" ? /^(\d{1,4})(?:[.,](\d{1,2}))?$/.exec(wert) : null;
  const qm = m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : 0;
  if (qm <= 0) l.melde(`„${feld}“ ist die Fläche in Quadratmetern in Anführungszeichen, z. B. "14,50".`);
  return qm > 0 ? qm : null;
}

function pflicht(l: Leser, feld: string, frage: string): boolean {
  if (!l.hat(feld)) l.melde(`„${feld}“ fehlt. ${frage} Trag true für Ja oder false für Nein ein.`);
  return l.jaNein(feld, false);
}

export function leseZeitspanne(l: Leser, feld: string): Zeitspanne | null {
  const roh = l.roh(feld);
  if (roh === undefined || roh === null) return null;
  if (!istObjekt(roh)) {
    l.melde(`„${feld}“ braucht „von“ und „bis“, z. B. {"von": "2026-01-01", "bis": "2026-01-31"}.`);
    return null;
  }
  const z = l.unter(feld, roh);
  const spanne = { von: z.tag("von"), bis: z.tag("bis") };
  if (spanne.bis < spanne.von) z.melde("„bis“ liegt vor „von“.");
  z.unbekannteFelder();
  return spanne;
}

function leseGebaeude(l: Leser): Gebaeude | null {
  const roh = l.roh("gebaeude");
  if (roh === undefined || roh === null) return null;
  if (!istObjekt(roh)) {
    l.melde("„gebaeude“ braucht „kosten“, „fertigstellungsjahr“ und „uebergang“.");
    return null;
  }
  const g = l.unter("gebaeude", roh);
  const gebaeude = { kosten: g.positiv("kosten"), fertigstellungsjahr: g.ganzeZahl("fertigstellungsjahr", 1000, 2100), uebergang: g.tag("uebergang") };
  if (gebaeude.fertigstellungsjahr > Number(gebaeude.uebergang.slice(0, 4))) g.melde("„fertigstellungsjahr“ liegt nach „uebergang“.");
  g.unbekannteFelder();
  return gebaeude;
}

function leseRaum(l: Leser, id: string): Arbeitsraum {
  const text = l.text("text");
  const von = l.tag("von");
  if (!l.hat("bis")) l.melde("„bis“ fehlt. Arbeitest du dort weiter, trag null ein, sonst den letzten Tag.");
  const bis: Tag | null = (l.roh("bis") ?? null) === null ? null : l.tag("bis");
  if (bis !== null && bis < von) l.melde("„bis“ liegt vor „von“.");
  const wohnen = l.auswahl("wohnen", ["miete", "eigentum"]);
  const raum = { id, text, von, bis, wohnen, flaeche: flaeche(l, "flaeche"), wohnflaeche: flaeche(l, "wohnflaeche"), allein: l.hat("allein") ? l.jaNein("allein", false) : null, mitmieter: null, mieteZurHaelfte: null };
  if (raum.flaeche !== null && raum.wohnflaeche !== null && raum.flaeche >= raum.wohnflaeche) l.melde("„flaeche“ muss kleiner sein als „wohnflaeche“. „wohnflaeche“ ist die ganze Wohnung mit dem Arbeitszimmer.");
  if (wohnen === "miete") {
    const mitmieter = l.hat("mitmieter") ? l.auswahl("mitmieter", MITMIETER) : null;
    if (mitmieter !== null && raum.allein !== false) l.melde("„mitmieter“ gibt es nur mit „allein“: false.");
    const mieteZurHaelfte = mitmieter === "partner" ? pflicht(l, "mieteZurHaelfte", "Trägst du mindestens die Hälfte der Miete, selbst oder über ein gemeinsames Konto?") : null;
    return { ...raum, mitmieter, mieteZurHaelfte, wert: null, nieBetriebsvermoegen: null, gebaeude: null };
  }
  return { ...raum, wert: l.betragOderNull("wert"), nieBetriebsvermoegen: pflicht(l, "nieBetriebsvermoegen", "Stand das Zimmer noch nie im Anlageverzeichnis deines Betriebs, und hast du es auch nie als Betriebsvermögen behandelt?"), gebaeude: leseGebaeude(l) };
}

export function leseArbeitszimmer(l: Leser, ids: Set<string>): Arbeitszimmer {
  const abzug = l.auswahl("abzug", ZIMMER_ABZUG);
  const roh = l.roh("ausschluss");
  const a = l.unter("ausschluss", istObjekt(roh) ? roh : {});
  const fragen = { ...ARBEITSZIMMER_AUSSCHLUESSE, ...(abzug === "kosten" ? ARBEITSZIMMER_KOSTEN_AUSSCHLUESSE : {}) };
  for (const [name, text] of Object.entries(fragen)) {
    if (!a.hat(name)) a.melde(`„${name}“ fehlt. Trag true für Ja oder false für Nein ein. ${text}.`);
    else if (a.jaNein(name, false)) a.melde(`„${name}“: ${text}. Das rechnet das Programm nicht als Arbeitszimmer. ${name === "auchPrivat" || name === "mittelpunktWoanders" ? NUR_PAUSCHALE : "Bitte an eine Steuerberatung wenden."}`);
  }
  a.unbekannteFelder();
  const raeume: Arbeitsraum[] = [];
  const liste = l.roh("raeume");
  if (!Array.isArray(liste) || liste.length === 0) l.melde("„raeume“ muss eine Liste mit mindestens einem Raum sein. Nach einem Umzug stehen dort zwei.");
  else liste.forEach((eintrag: unknown, i) => {
    if (!istObjekt(eintrag)) {
      l.melde(`Raum Nr. ${i + 1} ist kein Objekt.`);
      return;
    }
    const id = typeof eintrag["id"] === "string" ? eintrag["id"].trim() : "";
    const r = l.unter(id || `Raum Nr. ${i + 1}`, eintrag);
    r.text("id");
    if (id && ids.has(id)) r.melde("Diese „id“ gibt es mehrfach. Räume, Fahrzeuge und Buchungen brauchen verschiedene.");
    ids.add(id);
    raeume.push(leseRaum(r, id));
    r.unbekannteFelder();
  });
  const ergebnis = {
    abzug, raeume,
    vorjahrMitKosten: l.jaNein("vorjahrMitKosten", false),
    auchAndereTaetigkeit: pflicht(l, "auchAndereTaetigkeit", "Arbeitest du in dem Zimmer auch für etwas anderes als diesen Betrieb, z. B. für eine Anstellung, eine GbR oder die Vermietung?"),
  };
  l.unbekannteFelder();
  return ergebnis;
}

/** Angaben zu einer Ausgabe der Kategorie „arbeitszimmer“ */
export function leseRaumkosten(l: Leser, kategorie: string): Raumkosten | null {
  const roh = l.roh("arbeitszimmer");
  if (kategorie !== "arbeitszimmer") {
    if (roh !== undefined) l.melde("„arbeitszimmer“ gibt es nur bei der Kategorie „arbeitszimmer“.");
    return null;
  }
  if (!istObjekt(roh)) {
    l.melde("Zur Kategorie „arbeitszimmer“ gehört das Feld „arbeitszimmer“ mit „raum“, „kosten“ und „zeitraum“.");
    return null;
  }
  const r = l.unter("arbeitszimmer", roh);
  const kosten = r.auswahl("kosten", RAUMKOSTEN);
  const zeitraum = leseZeitspanne(r, "zeitraum");
  if (!NUR_ZIMMER.has(kosten) && (r.roh("zeitraum") ?? null) === null) r.melde("„zeitraum“ fehlt. Für welche Zeit wurde bezahlt? Bei einer Miete der Monat, bei einer Abrechnung das ganze abgerechnete Jahr.");
  if (NUR_ZIMMER.has(kosten) && zeitraum !== null) r.melde(`„zeitraum“ gibt es bei „${kosten}“ nicht. Es zählt das „leistungsdatum“.`);
  const ergebnis = { raum: r.text("raum"), kosten, zeitraum: NUR_ZIMMER.has(kosten) ? null : zeitraum };
  r.unbekannteFelder();
  return ergebnis;
}
