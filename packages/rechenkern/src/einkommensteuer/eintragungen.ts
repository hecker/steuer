import type { AnlageR } from "../anlage-r/anlage-r.ts";
import type { FeststellungArt } from "../feststellung/format.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import { fahrtkosten, kindergeld } from "./abzuege.ts";
import type { Behinderung, Einkommensteuerangaben, EstPerson } from "./format.ts";
import { ab, auf } from "./runden.ts";

export interface EstEintragung {
  formular: string;
  text: string;
  /** So gehört es ins Feld: volle Euro, oder die Ziffer einer Auswahl */
  eingabe: string;
  /** null: offen, nicht am amtlichen Vordruck geprüft */
  zeile: number | null;
  kennzahl: string | null;
}

export interface Betriebswerte {
  freiberuf: boolean;
  gewinnCent: Cent;
  steuer: { messbetragCent: Cent; zuZahlenCent: Cent; geschaetzt: boolean } | null;
}

/** Anteil an einer GbR oder gemeinsamen Vermietung */
export interface Anteilseintrag extends Pick<Betriebswerte, "steuer"> {
  name: string;
  einkunftsart: FeststellungArt;
  paarZusammen: boolean;
  einkuenfteCent: Cent;
}

const MANTEL = "Hauptvordruck ESt 1 A";
const VORSORGE = "Anlage Vorsorgeaufwand";
const SONDER = "Anlage Sonderausgaben";
const BELASTUNG = "Anlage Außergewöhnliche Belastungen";
const HAUSHALT = "Anlage Haushaltsnahe Aufwendungen";
/** Felder, deren Zeile und Kennzahl im Wissen stehen, sobald sie am amtlichen Vordruck geprüft sind */
const FELDER = {
  lohnersatz: [MANTEL, "Elterngeld und anderer Lohnersatz, der nicht auf der Lohnsteuerbescheinigung steht"],
  freiberuf: ["Anlage S", "Gewinn aus freiberuflicher Tätigkeit"],
  gewerbe: ["Anlage G", "Gewinn als Einzelunternehmer"],
  messbetrag: ["Anlage G", "Gewerbesteuer-Messbetrag"],
  gewerbesteuer: ["Anlage G", "Tatsächlich zu zahlende Gewerbesteuer"],
  messbetrag2: ["Anlage G", "Gewerbesteuer-Messbetrag, 2. Betrieb oder Beteiligung"],
  gewerbesteuer2: ["Anlage G", "Tatsächlich zu zahlende Gewerbesteuer, 2. Betrieb oder Beteiligung"],
  anteilGewerbe: ["Anlage G", "Gewinn als Mitunternehmer, 1. Beteiligung"],
  anteilGewerbe2: ["Anlage G", "Gewinn als Mitunternehmer, 2. Beteiligung"],
  anteilFreiberuf: ["Anlage S", "Gewinn aus einer Gesellschaft laut Feststellung"],
  anteilVermietung: ["Anlage V-Sonstige", "Anteil an der 1. Grundstücksgemeinschaft"],
  anteilVermietung2: ["Anlage V-Sonstige", "Anteil an der 2. Grundstücksgemeinschaft"],
  guenstigerpruefung: ["Anlage KAP", "Antrag auf Günstigerprüfung: 1 = Ja"],
  rvArbeitnehmer: [VORSORGE, "Rentenversicherung, Anteil des Arbeitnehmers (Nr. 23)"],
  versorgungswerk: [VORSORGE, "Beiträge zum berufsständischen Versorgungswerk"],
  gesetzlicheRente: [VORSORGE, "Beiträge zur gesetzlichen Rentenversicherung"],
  basisrente: [VORSORGE, "Beiträge zur Basisrente (Rürup)"],
  rvArbeitgeber: [VORSORGE, "Rentenversicherung, Anteil des Arbeitgebers (Nr. 22)"],
  krankenArbeitnehmer: [VORSORGE, "Krankenversicherung des Arbeitnehmers (Nr. 25)"],
  krankenOhneKrankengeld: [VORSORGE, "Davon ohne Anspruch auf Krankengeld"],
  pflegeArbeitnehmer: [VORSORGE, "Pflegeversicherung des Arbeitnehmers (Nr. 26)"],
  erstattetArbeitnehmer: [VORSORGE, "Erstattete Beiträge zur Kranken- und Pflegeversicherung"],
  erstattetOhneKrankengeld: [VORSORGE, "Davon ohne Anspruch auf Krankengeld und Pflegeversicherung"],
  krankenGesetzlich: [VORSORGE, "Gesetzliche Krankenversicherung, selbst gezahlt"],
  krankenKrankengeld: [VORSORGE, "Davon mit Anspruch auf Krankengeld"],
  pflegeGesetzlich: [VORSORGE, "Soziale Pflegeversicherung"],
  erstattetGesetzlich: [VORSORGE, "Erstattete Beiträge zur Kranken- und Pflegeversicherung"],
  erstattetKrankengeld: [VORSORGE, "Davon Krankenversicherung mit Anspruch auf Krankengeld"],
  wahlleistungenGesetzlich: [VORSORGE, "Wahlleistungen und Zusatzversicherungen"],
  krankenPrivat: [VORSORGE, "Private Krankenversicherung, nur Basisschutz"],
  pflegePrivat: [VORSORGE, "Private Pflege-Pflichtversicherung"],
  erstattetPrivat: [VORSORGE, "Erstattete Beiträge zur Kranken- und Pflegeversicherung"],
  wahlleistungenPrivat: [VORSORGE, "Wahlleistungen und Zusatzversicherungen"],
  zuschussGesetzlich: [VORSORGE, "Zuschuss des Arbeitgebers zur gesetzlichen Krankenversicherung (Nr. 24 a)"],
  zuschussPrivat: [VORSORGE, "Zuschuss des Arbeitgebers zur privaten Krankenversicherung (Nr. 24 b)"],
  zuschussPflege: [VORSORGE, "Zuschuss des Arbeitgebers zur Pflegeversicherung (Nr. 24 c)"],
  zuschussRenteGesetzlich: [VORSORGE, "Zuschuss der Rentenversicherung zur gesetzlichen Krankenversicherung"],
  zuschussRentePrivat: [VORSORGE, "Zuschuss der Rentenversicherung zur privaten Krankenversicherung"],
  arbeitslosigkeitArbeitnehmer: [VORSORGE, "Arbeitslosenversicherung des Arbeitnehmers (Nr. 27)"],
  arbeitslosigkeit: [VORSORGE, "Versicherungen gegen Arbeitslosigkeit"],
  erwerbsunfaehigkeit: [VORSORGE, "Eigenständige Berufs- oder Erwerbsunfähigkeitsversicherung"],
  unfallHaftpflichtRisikoleben: [VORSORGE, "Unfall-, Haftpflicht- und Risikolebensversicherung"],
  krankheitskosten: [VORSORGE, "Anspruch auf steuerfreie Zuschüsse oder Beihilfen: 2 = Nein"],
  kirchensteuerGezahlt: [SONDER, "Gezahlte Kirchensteuer"],
  kirchensteuerErstattet: [SONDER, "Erstattete Kirchensteuer"],
  spenden: [SONDER, "Spenden und Mitgliedsbeiträge im Inland, laut Bestätigungen"],
  parteien: [SONDER, "Spenden und Mitgliedsbeiträge an politische Parteien, laut Bestätigungen"],
  waehlervereinigungen: [SONDER, "Spenden und Mitgliedsbeiträge an unabhängige Wählervereinigungen, laut Bestätigungen"],
  grad: [BELASTUNG, "Grad der Behinderung"],
  hilflos: [BELASTUNG, "Blind, ständig hilflos oder Pflegegrad 4 oder 5: 1 = Ja"],
  hinterbliebene: [BELASTUNG, "Pauschbetrag für Hinterbliebene: 1 = Ja"],
  pflegegrad: [BELASTUNG, "Pflegegrad der gepflegten Person"],
  pflegende: [BELASTUNG, "Anzahl der weiteren Pflegepersonen"],
  fahrtkosten: [BELASTUNG, "Fahrtkostenpauschale, Grad ab 80 oder ab 70 mit G: 1 = Ja"],
  fahrtkostenHoch: [BELASTUNG, "Fahrtkostenpauschale, aG, blind oder hilflos: 1 = Ja"],
  krankheit: [BELASTUNG, "Krankheitskosten"],
  krankheitErstattet: [BELASTUNG, "Krankheitskosten, erstattet"],
  pflege: [BELASTUNG, "Pflegekosten"],
  pflegeErstattet: [BELASTUNG, "Pflegekosten, erstattet"],
  behinderung: [BELASTUNG, "Kosten wegen einer Behinderung"],
  behinderungErstattet: [BELASTUNG, "Kosten wegen einer Behinderung, erstattet"],
  sonstige: [BELASTUNG, "Sonstige außergewöhnliche Belastungen"],
  sonstigeErstattet: [BELASTUNG, "Sonstige außergewöhnliche Belastungen, erstattet"],
  minijob: [HAUSHALT, "Minijob im Privathaushalt"],
  dienste: [HAUSHALT, "Haushaltsnahe Dienstleistungen"],
  handwerker: [HAUSHALT, "Handwerker, nur Arbeitskosten"],
  kindergeld: ["Anlage Kind", "Anspruch auf Kindergeld"],
  kindKranken: ["Anlage Kind", "Krankenversicherung des Kindes, nur Basisschutz"],
  kindPflege: ["Anlage Kind", "Pflegeversicherung des Kindes"],
  schulgeld: ["Anlage Kind", "Schulgeld"],
  kindGrad: ["Anlage Kind", "Übertragener Pauschbetrag, Grad der Behinderung"],
  kindHilflos: ["Anlage Kind", "Das Kind ist blind oder ständig hilflos: 1 = Ja"],
  kindFahrtkosten: ["Anlage Kind", "Fahrtkostenpauschale des Kindes: 1 = Ja"],
  kindFahrtkostenHoch: ["Anlage Kind", "Fahrtkostenpauschale des Kindes, aG, blind oder hilflos: 1 = Ja"],
  betreuung: ["Anlage Kind", "Kosten der Kinderbetreuung"],
} as const;
type Feld = keyof typeof FELDER;
/** Zeilen für die erste und zweite Beteiligung. Weitere stehen als offen da. */
const ANTEILE = { gewerblich: ["anteilGewerbe", "anteilGewerbe2"], freiberuflich: ["anteilFreiberuf"], vermietung: ["anteilVermietung", "anteilVermietung2"] } as const satisfies Record<FeststellungArt, readonly Feld[]>;

/** Alle Felder in der Reihenfolge der Personen. Die zweite Person hat im Wissen eigene Schlüssel mit „B“. */
export function eintragungen(a: Einkommensteuerangaben, betriebe: readonly (Betriebswerte | null)[], anteile: readonly (readonly Anteilseintrag[])[], guenstigerFuer: EstPerson | null, w: Wissen, renten: readonly (AnlageR["vorsorge"] | null)[]): EstEintragung[] {
  const ergebnis: EstEintragung[] = [];
  const zusammen = a.personen.length > 1;
  const zeile = (feld: Feld, eingabe: string, person: number | null = null, zusatz = "", kind = ""): void => {
    const [formular, text] = FELDER[feld];
    const z = w.datei.zeilen[person === 1 ? `${feld}B` : feld];
    const belegt = z?.status === "belegt" ? z : null;
    const wer = zusammen && person !== null ? `${a.personen[person]?.name}: ` : "";
    ergebnis.push({ formular: formular + kind, text: wer + text + zusatz, eingabe, zeile: belegt?.zeile ?? null, kennzahl: belegt?.kennzahl ?? null });
  };
  const offen = (formular: string, text: string, eingabe: string): void => {
    ergebnis.push({ formular, text, eingabe, zeile: null, kennzahl: null });
  };
  const betrag = (feld: Feld, cent: Cent, person: number | null = null, zusatz = "", kind = ""): void => {
    if (cent !== 0) zeile(feld, String(cent / 100), person, zusatz, kind);
  };
  const fahrt = (b: Behinderung, klein: Feld, gross: Feld, person: number | null, kind = ""): void => {
    const cent = fahrtkosten(b, w);
    if (cent > 0) zeile(cent === w.wert("fahrtkostenAussergewoehnlich") ? gross : klein, "1", person, "", kind);
  };

  a.personen.forEach((p, i) => betrag("lohnersatz", auf(p.lohnersatz), i));
  a.personen.forEach((p, i) => {
    const wer = zusammen ? `${p.name}: ` : "";
    const b = betriebe[i] ?? null;
    if (b) zeile(b.freiberuf ? "freiberuf" : "gewerbe", String(b.gewinnCent / 100), i);
    const nummer = { gewerblich: 0, freiberuflich: 0, vermietung: 0 };
    for (const x of anteile[i] ?? []) {
      const wert = String(x.einkuenfteCent / 100);
      if (x.paarZusammen) {
        offen("Anlage V", `${wer}Anteil am Überschuss von „${x.name}“, wenn das Finanzamt keine Feststellung verlangt`, wert);
        continue;
      }
      const feld = (ANTEILE[x.einkunftsart] as readonly Feld[])[nummer[x.einkunftsart]++];
      if (feld) zeile(feld, wert, i, `: ${x.name}`);
      else offen(FELDER[ANTEILE[x.einkunftsart][0]][0], `${wer}Weitere Beteiligung: ${x.name}`, wert);
    }
    const mitSteuer = [...(b ? [{ steuer: b.steuer, zusatz: "" }] : []), ...(anteile[i] ?? []).map((x) => ({ steuer: x.steuer, zusatz: `: ${x.name}` }))].filter((x) => x.steuer !== null && x.steuer.messbetragCent !== 0);
    mitSteuer.forEach(({ steuer, zusatz }, n) => {
      if (steuer === null) return;
      const woher = zusatz + (steuer.geschaetzt ? ", geschätzt: Wert aus dem Bescheid nehmen" : "");
      const [messbetragCent, zuZahlenCent] = [ab(steuer.messbetragCent), auf(steuer.zuZahlenCent)];
      if (n > 1) {
        offen("Anlage G", `${wer}Weiterer Gewerbesteuer-Messbetrag${woher}`, String(messbetragCent / 100));
        offen("Anlage G", `${wer}Weitere tatsächlich zu zahlende Gewerbesteuer${woher}`, String(zuZahlenCent / 100));
        return;
      }
      betrag(n === 0 ? "messbetrag" : "messbetrag2", messbetragCent, i, woher);
      betrag(n === 0 ? "gewerbesteuer" : "gewerbesteuer2", zuZahlenCent, i, woher);
    });
  });
  if (guenstigerFuer) zeile("guenstigerpruefung", "1", a.personen.indexOf(guenstigerFuer));

  a.personen.forEach((p, i) => {
    const { altersvorsorge: v, krankenversicherung: k, pflegeversicherung: pv } = p;
    betrag("rvArbeitnehmer", auf(v.arbeitnehmeranteil), i);
    for (const feld of ["versorgungswerk", "gesetzlicheRente", "basisrente"] as const) betrag(feld, auf(v[feld]), i);
    betrag("rvArbeitgeber", auf(v.arbeitgeberanteil), i);
    const erstattet = ab(k.erstattet) + ab(pv.erstattet);
    const r = renten[i] ?? { krankenCent: 0, pflegeCent: 0, erstattetCent: 0, zuschussCent: 0 };
    const selbst = k.art === "gesetzlich";
    if (k.art === "arbeitnehmer") {
      betrag("krankenArbeitnehmer", auf(k.beitraege), i);
      if (!k.krankengeld) betrag("krankenOhneKrankengeld", auf(k.beitraege), i);
      betrag("pflegeArbeitnehmer", auf(pv.beitraege), i);
      betrag("erstattetArbeitnehmer", erstattet, i);
      betrag("erstattetOhneKrankengeld", ab(pv.erstattet) + (k.krankengeld ? 0 : ab(k.erstattet)), i);
      betrag("wahlleistungenGesetzlich", auf(k.wahlleistungen), i);
    }
    // Auch Angestellte mit Rente: Was von der Rente abgeht, steht in den Feldern für Rentner.
    if (k.art !== "privat") {
      betrag("krankenGesetzlich", (selbst ? auf(k.beitraege) : 0) + auf(r.krankenCent), i);
      if (selbst && k.krankengeld) betrag("krankenKrankengeld", auf(k.beitraege), i);
      betrag("pflegeGesetzlich", (selbst ? auf(pv.beitraege) : 0) + auf(r.pflegeCent), i);
      betrag("erstattetGesetzlich", (selbst ? erstattet : 0) + ab(r.erstattetCent), i);
    }
    if (selbst) {
      if (k.krankengeld) betrag("erstattetKrankengeld", ab(k.erstattet), i);
      betrag("wahlleistungenGesetzlich", auf(k.wahlleistungen), i);
    } else if (k.art === "privat") {
      betrag("krankenPrivat", auf(k.beitraege), i);
      betrag("pflegePrivat", auf(pv.beitraege), i);
      betrag("erstattetPrivat", erstattet, i);
      betrag("wahlleistungenPrivat", auf(k.wahlleistungen), i);
    }
    betrag(k.art === "privat" ? "zuschussPrivat" : "zuschussGesetzlich", ab(k.zuschuss), i);
    betrag(k.art === "privat" ? "zuschussRentePrivat" : "zuschussRenteGesetzlich", ab(r.zuschussCent), i);
    betrag("zuschussPflege", ab(pv.zuschuss), i);
    if (p.anlagen.lohn) betrag("arbeitslosigkeitArbeitnehmer", auf(p.weitereVorsorge.arbeitslosigkeit), i);
    if (!p.krankheitskostenAnspruch) zeile("krankheitskosten", "2", i);
  });
  // Diese Felder gibt es im Formular nur einmal für beide.
  const gemeinsam = (wert: (p: EstPerson) => Cent): Cent => a.personen.reduce((s, p) => s + auf(wert(p)), 0);
  betrag("arbeitslosigkeit", gemeinsam((p) => (p.anlagen.lohn ? 0 : p.weitereVorsorge.arbeitslosigkeit)));
  betrag("erwerbsunfaehigkeit", gemeinsam((p) => p.weitereVorsorge.erwerbsunfaehigkeit));
  betrag("unfallHaftpflichtRisikoleben", gemeinsam((p) => p.weitereVorsorge.unfallHaftpflichtRisikoleben));

  betrag("kirchensteuerGezahlt", auf(a.kirchensteuer.gezahlt));
  betrag("kirchensteuerErstattet", ab(a.kirchensteuer.erstattet));
  betrag("spenden", auf(a.spenden));
  // Immer der volle Betrag, auch über den Höchstbeträgen (amtliche Hilfe zur Anlage Sonderausgaben)
  betrag("parteien", auf(a.parteispenden?.parteien ?? 0));
  betrag("waehlervereinigungen", auf(a.parteispenden?.waehlervereinigungen ?? 0));

  a.personen.forEach((p, i) => {
    if (p.behinderung && p.behinderung.grad > 0) zeile("grad", String(p.behinderung.grad), i);
    if (p.behinderung?.hilflosOderBlind) zeile("hilflos", "1", i);
    if (p.hinterbliebenenPauschbetrag) zeile("hinterbliebene", "1", i);
    if (p.behinderung) fahrt(p.behinderung, "fahrtkosten", "fahrtkostenHoch", i);
  });
  a.pflege.forEach((p, i) => {
    const formular = a.pflege.length > 1 ? ` (${i + 1}. gepflegte Person)` : "";
    if (p.hilflos) offen(BELASTUNG + formular, "Die gepflegte Person ist hilflos (Merkzeichen H): 1 = Ja", "1");
    else zeile("pflegegrad", String(p.pflegegrad), null, "", formular);
    if (p.pflegende > 1) zeile("pflegende", String(p.pflegende - 1), null, "", formular);
  });
  for (const b of a.belastungen) {
    betrag(b.art, auf(b.aufwendungen));
    betrag(`${b.art}Erstattet`, ab(b.erstattet));
  }
  for (const feld of ["minijob", "dienste", "handwerker"] as const) betrag(feld, auf(a.haushalt[feld]));

  for (const k of a.kinder) {
    const kind = `: ${k.name}`;
    betrag("kindergeld", ab(kindergeld(k, w)), null, "", kind);
    betrag("kindKranken", auf(k.krankenversicherung.kranken), null, "", kind);
    betrag("kindPflege", auf(k.krankenversicherung.pflege), null, "", kind);
    if (k.monateAlleinerziehend > 0) offen(`Anlage Kind${kind}`, "Alleinerziehende: Zeitraum, in dem das Kind bei dir wohnte und kein anderer Erwachsener", `${k.monateAlleinerziehend} Monate`);
    if (k.monateAuswaerts > 0) offen(`Anlage Kind${kind}`, "Ausbildung und auswärts untergebracht: Zeitraum", `${k.monateAuswaerts} Monate`);
    betrag("schulgeld", auf(k.schulgeld), null, "", kind);
    if (k.behinderung) {
      if (k.behinderung.grad > 0) zeile("kindGrad", String(k.behinderung.grad), null, "", kind);
      if (k.behinderung.hilflosOderBlind) zeile("kindHilflos", "1", null, "", kind);
      fahrt(k.behinderung, "kindFahrtkosten", "kindFahrtkostenHoch", null, kind);
    }
    betrag("betreuung", auf(k.betreuungskosten), null, "", kind);
  }
  return ergebnis;
}
