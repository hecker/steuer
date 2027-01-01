import { bekanntgabe, regionaleFeiertage, verschoben, werktag } from "../bescheid/bescheid.ts";
import { type Tag, jahrVon, plusMonate, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, prozent, summe } from "../gemeinsam/geld.ts";
import { type Quelle, type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { abgerundet } from "../holding/steuern.ts";
import { BUNDESLAENDER, IMMOBILIENKAUF_NICHT_UNTERSTUETZT, type Immobilienkauf, KAEUFER_VERHAELTNISSE, type Kaeufer, type Nutzung } from "./format.ts";
import { type Gebuehren, gebuehrText, grundbuchGrundschuld, grundbuchKauf, notarGrundschuld, notarKauf } from "./gebuehren.ts";
import { type Kreditplan, kreditplan } from "./kredit.ts";
import { eigenmittel, leseImmobilienkauf } from "./lesen.ts";
import { type Vermietungsergebnis, berechneVermietung } from "./vermietung.ts";

export interface SteuerJeKaeufer {
  name: string;
  bemessungCent: Cent;
  /** Fundstelle der Befreiung, null bei steuerpflichtigem Erwerb */
  frei: string | null;
  steuerCent: Cent;
}

export interface Immobilienkaufergebnis {
  art: "immobilienkauf";
  objekt: string;
  bundesland: string;
  nutzung: Nutzung;
  kaufvertrag: Tag;
  grunderwerbsteuer: { satzProzent: number; bemessungCent: Cent; kaeufer: SteuerJeKaeufer[]; summeCent: Cent; faellig: Tag | null };
  notar: Gebuehren;
  grundbuch: Gebuehren;
  grundschuld: { notar: Gebuehren; grundbuch: Gebuehren; summeCent: Cent } | null;
  maklerCent: Cent;
  weitereKostenCent: Cent;
  /** Grunderwerbsteuer, Notar, Grundbuch und Makler, ohne Kosten der Grundschuld */
  kaufnebenkostenCent: Cent;
  bedarfCent: Cent;
  finanzierung: { eigenmittelCent: Cent; krediteCent: Cent; /** Plus: Es fehlt Geld. Minus: Es ist mehr da als nötig */ luecke: Cent };
  kredite: Kreditplan[];
  vermietung: Vermietungsergebnis | null;
  selbstnutzung: {
    nichtAbsetzbar: string[];
    handwerker: { jahr: number; ermaessigungCent: Cent } | null;
    sanierung: { text: string; jahre: { jahr: number; ermaessigungCent: Cent }[]; summeCent: Cent } | null;
  } | null;
  rechenweg: string[];
  annahmen: string[];
  hinweise: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

/** Teilt einen Betrag nach Anteilen. Die letzte Person nimmt den Rest, damit die Summe stimmt. */
function verteile(betrag: Cent, kaeufer: readonly Kaeufer[]): Cent[] {
  let rest = betrag;
  return kaeufer.map((k, i) => {
    const teil = i === kaeufer.length - 1 ? rest : anteil(betrag, k.anteil.zaehler, k.anteil.nenner);
    rest -= teil;
    return teil;
  });
}

const mitKomma = (satz: number): string => String(satz).replace(".", ",");

function grunderwerbsteuer(k: Immobilienkauf, w: Wissen, rechenweg: string[], hinweise: string[]): Immobilienkaufergebnis["grunderwerbsteuer"] {
  const satz = w.wert(`grunderwerbsteuer${k.bundesland}`);
  const { gesamt, davonInventar, uebernommeneLeistungen } = k.kaufpreis;
  const bemessung = gesamt - davonInventar + uebernommeneLeistungen;
  const grenze = w.wert("freigrenze");
  const kaeufer = verteile(bemessung, k.kaeufer).map((teil, i): SteuerJeKaeufer => {
    const { name, verhaeltnis } = k.kaeufer[i]!;
    const frei = KAEUFER_VERHAELTNISSE[verhaeltnis].frei ?? (teil <= grenze ? "§ 3 Nr. 1 GrEStG" : null);
    return { name, bemessungCent: teil, frei, steuerCent: frei ? 0 : abgerundet(teil, satz, 100) };
  });
  const teile = `${davonInventar > 0 ? ` − ${alsText(davonInventar)} Inventar` : ""}${uebernommeneLeistungen > 0 ? ` + ${alsText(uebernommeneLeistungen)} übernommene Leistungen` : ""}`;
  rechenweg.push(`Grunderwerbsteuer: Bemessung ${alsText(gesamt)}${teile}${teile ? ` = ${alsText(bemessung)}` : ""}. ${kaeufer.map((p) => `${p.name}: ${p.frei ? `steuerfrei (${p.frei})` : `${mitKomma(satz)} % von ${alsText(p.bemessungCent)} = ${alsText(p.steuerCent)}`}`).join("; ")}. Jeder Anteil wird auf volle Euro abgerundet.`);
  const summeCent = summe(kaeufer.map((p) => p.steuerCent));

  let faellig: Tag | null = null;
  if (k.steuerbescheid !== null) {
    if (summeCent === 0) hinweise.push("Nach dieser Rechnung fällt keine Grunderwerbsteuer an, du hast aber einen Bescheid eingetragen. Bitte den Bescheid prüfen.");
    else {
      const { frist, weg } = bekanntgabe({ bescheiddatum: k.steuerbescheid, zugangsweg: { weg: "post-inland", aufgabeZurPost: null } }, ladeWissen("bescheid", jahrVon(k.steuerbescheid)));
      const ende = werktag(plusMonate(frist.ende, w.wert("faelligMonate")));
      faellig = ende.ende;
      rechenweg.push(`Zahlung der Grunderwerbsteuer: ${weg}${verschoben(frist)} Einen Monat danach, am ${tagAlsText(ende.rechnerisch)}, ist sie fällig (§ 15 GrEStG).${verschoben(ende)}`);
      hinweise.push(`Gerechnet ist mit einem Bescheid per Post im Inland. Nennt der Bescheid einen anderen Tag für die Zahlung, gilt der Bescheid.`, ...regionaleFeiertage([frist.ende, ende.ende]));
    }
  }
  if (davonInventar > 0) hinweise.push("Inventar wie Möbel oder eine frei stehende Küche zählt nicht für die Grunderwerbsteuer. Es muss wirklich so viel wert sein und am besten mit Preis im Kaufvertrag stehen. Was fest zum Gebäude gehört, etwa Heizung und Bad, ist kein Inventar. Das Finanzamt darf nachfragen.");
  if (k.art === "wohnung") hinweise.push("Der Anteil an der Erhaltungsrücklage senkt die Grunderwerbsteuer nicht, auch wenn er im Kaufvertrag steht.");
  if (k.kaeufer.some((p) => p.verhaeltnis === "geschwister")) hinweise.push("Ein Kauf unter Geschwistern ist nicht befreit. Ausnahmen gibt es nur in besonderen Fällen, z. B. bei der Teilung eines Nachlasses. Sie sind nicht gerechnet.");
  if (summeCent > 0) hinweise.push("Ohne Bescheinigung des Finanzamts trägt das Grundbuchamt dich nicht als Eigentümer ein. In der Regel kommt sie erst, wenn die Grunderwerbsteuer bezahlt ist.", `Wird der Kauf innerhalb von ${w.wert("rueckgaengigJahre")} Jahren rückgängig gemacht oder der Preis gesenkt, lässt sich die Steuer auf Antrag ändern. Dafür gelten Bedingungen (§ 16 GrEStG).`, "Zahlst du dem Verkäufer später mehr als im Vertrag, kommt Grunderwerbsteuer dazu. Das musst du dem Finanzamt selbst melden (§ 19 GrEStG).");
  return { satzProzent: satz, bemessungCent: bemessung, kaeufer, summeCent, faellig };
}

function rechneSelbstnutzung(k: Immobilienkauf, w: Wissen, rechenweg: string[], hinweise: string[]): Immobilienkaufergebnis["selbstnutzung"] {
  const s = k.selbstnutzung;
  if (!s) return null;
  let handwerker = null;
  if (s.handwerker) {
    const { jahr, arbeitskosten } = s.handwerker;
    const ermaessigungCent = Math.min(prozent(arbeitskosten, w.wert("handwerkerAnteil")), w.wert("handwerkerHoechstens"));
    handwerker = { jahr, ermaessigungCent };
    rechenweg.push(`Handwerker ${jahr}: ${w.wert("handwerkerAnteil")} % von ${alsText(arbeitskosten)} Arbeitskosten, höchstens ${alsText(w.wert("handwerkerHoechstens"))} im Jahr = ${alsText(ermaessigungCent)} weniger Steuer (§ 35a Abs. 3 EStG).`);
    hinweise.push("Bei Handwerkern zählen nur Arbeitslohn und Fahrt, kein Material. Die Grenze gilt für den ganzen Haushalt im Jahr, auch zusammen mit Arbeiten, die nicht in der Datei stehen. Ob Arbeiten vor dem Einzug schon zählen, ist hier offen.");
  }
  let sanierung = null;
  if (s.sanierung) {
    const { text, beginn, abschluss, kosten, herstellungBegonnen } = s.sanierung;
    const alt = plusMonate(herstellungBegonnen, 12 * w.wert("sanierungMindestalter"));
    if (beginn <= alt) throw new SteuernFehler(`Sanierung „${text}“: Das Gebäude muss bei Beginn der Arbeiten älter als ${w.wert("sanierungMindestalter")} Jahre sein. Das ist es erst nach dem ${tagAlsText(alt)} (§ 35c Abs. 1 Satz 2 EStG). Bitte weglassen.`);
    const jeJahr = Math.min(prozent(kosten, w.wert("sanierungAnteil")), w.wert("sanierungHoechstensJahr"));
    const jahre = Array.from({ length: w.wert("sanierungJahre") }, (_, i) => ({ jahr: jahrVon(abschluss) + i, ermaessigungCent: jeJahr }));
    sanierung = { text, jahre, summeCent: summe(jahre.map((j) => j.ermaessigungCent)) };
    rechenweg.push(`Energetische Sanierung „${text}“: ${w.wert("sanierungAnteil")} % von ${alsText(kosten)}, höchstens ${alsText(w.wert("sanierungHoechstensJahr"))} im Jahr = ${alsText(jeJahr)} weniger Steuer, ${jahre[0]!.jahr} bis ${jahre.at(-1)!.jahr} (§ 35c Abs. 1 EStG).`);
    hinweise.push("Energetische Sanierung: Gerechnet ist die Fassung ab 2027. Die Höchstgrenzen gelten für das Haus oder die Wohnung insgesamt, auch wenn sie mehreren gehören oder es noch andere Maßnahmen gibt. Zieht jemand gegen Miete ein oder ziehst du aus, fallen die Jahre weg.");
  }
  if (handwerker || sanierung) hinweise.push("Beides senkt nur die Steuer, die du zahlst. Ist sie niedriger als die Ermäßigung, verfällt der Rest.");
  const nichtAbsetzbar = [
    "Zinsen und Tilgung", "Kaufpreis, Grunderwerbsteuer, Notar, Grundbuch und Makler", "Abschreibung des Gebäudes", "Möbel, Geräte und Material der Handwerker",
  ].map((t) => (k.nutzung === "gemischt" ? `${t}, soweit es deine eigene Wohnung betrifft` : t));
  return { nichtAbsetzbar, handwerker, sanierung };
}

function hinweiseZumGeld(k: Immobilienkauf, hinweise: string[]): void {
  const mittel = k.kaeufer.map(eigenmittel);
  const gesamt = summe(mittel);
  if (k.kaeufer.length > 1) {
    const soll = verteile(gesamt, k.kaeufer);
    const mehr = k.kaeufer.flatMap((p, i) => (mittel[i]! - soll[i]! > 100 ? [`${p.name} zahlt ${alsText(mittel[i]! - soll[i]!)} mehr eigenes Geld, als zum Anteil ${p.anteil.zaehler}/${p.anteil.nenner} passt`] : []));
    if (mehr.length > 0) hinweise.push(`${mehr.join("; ")}. Das kann eine Schenkung an die anderen sein, wenn nichts anderes vereinbart ist. Freibetrag und Anzeige rechnet der Befehl „schenkung“, ein Darlehen untereinander „darlehen“. Auch wer welche Raten zahlt, spielt dafür eine Rolle.`);
    hinweise.push("Kauf zu zweit: Die Anteile im Grundbuch entscheiden, wem was gehört und wer welchen Teil von Kosten und Miete versteuert, nicht wer die Raten zahlt. Beide haften der Bank in der Regel für den ganzen Kredit.");
  }
  if (k.kaeufer.some((p) => p.geschenktesGeld > 0)) hinweise.push("Geschenktes Geld, z. B. von den Eltern: Der Schenkende und du müsst es dem Finanzamt innerhalb von drei Monaten anzeigen, auch unter dem Freibetrag (§ 30 ErbStG). Freibetrag und Steuer rechnet der Befehl „schenkung“.");
  if (k.kaeufer.some((p) => p.familiendarlehen > 0)) hinweise.push("Darlehen aus der Familie: Zins, Vertrag und Tilgungsplan rechnet der Befehl „darlehen“. Ein zu niedriger Zins kann eine Schenkung sein. Seine Raten und Zinsen stehen nicht in dieser Rechnung.");
  if (k.vermietung && k.kaeufer.length > 1) hinweise.push("Gehört die vermietete Wohnung mehreren, ist meist eine Feststellungserklärung nötig, siehe Befehl „feststellung“. Ehepaare mit gemeinsamer Erklärung nehmen die Vermietungsdatei für mehrere Objekte.");
}

/** Nur Quellen, die für diesen Kauf eine Rolle spielen. Dieselbe Seite steht nur einmal da. */
function quellenZumFall(k: Immobilienkauf, w: Wissen): Quelle[] {
  const nurWenn: Record<string, boolean> = {
    grestg15: k.steuerbescheid !== null, freigrenzeErlass: k.kaeufer.length > 1, faqBayern: k.art === "wohnung" || k.kaufpreis.davonInventar > 0, gnotkg53: k.grundschuld !== null,
    bgb489: k.kredite.length > 0, bgb502: k.kredite.length > 0, bgb656c: k.makler !== null, bgb656d: k.makler !== null, erbstg30: k.kaeufer.some((p) => p.geschenktesGeld > 0),
    estg6: k.vermietung !== null, estg6f: k.vermietung !== null, estg7: k.vermietung !== null, estg9: k.vermietung !== null, estg11: k.vermietung !== null, hgb255: k.vermietung !== null, bmfZinsen: k.nutzung === "gemischt",
    estg35a: !!k.selbstnutzung?.handwerker, estg35c: !!k.selbstnutzung?.sanierung, estg52: k.vermietung !== null || !!k.selbstnutzung?.sanierung, jstg2026: k.vermietung !== null || !!k.selbstnutzung?.sanierung,
    ...Object.fromEntries(Object.keys(BUNDESLAENDER).map((l) => [`land${l}`, l === k.bundesland])),
  };
  const passend = Object.entries(w.datei.quellen).filter(([name]) => nurWenn[name] ?? true).map(([, q]) => q);
  return passend.filter((q, i) => passend.findIndex((x) => x.url === q.url) === i);
}

export function berechneImmobilienkauf(inhalt: string): Immobilienkaufergebnis {
  const k = leseImmobilienkauf(inhalt);
  const jahr = jahrVon(k.kaufvertrag);
  const w = ladeWissen("immobilienkauf", jahr);
  const rechenweg: string[] = [];
  const hinweise: string[] = [];
  const steuer = grunderwerbsteuer(k, w, rechenweg, hinweise);
  const notar = notarKauf(k, jahr, w);
  const grundbuch = grundbuchKauf(k.kaufpreis.gesamt - k.kaufpreis.davonInventar + k.kaufpreis.uebernommeneLeistungen, w);
  rechenweg.push(`Notar für den Kauf: ${notar.zeilen.map(gebuehrText).join(", ")}.`, `Grundbuch für den Kauf: ${grundbuch.zeilen.map(gebuehrText).join(", ")}.`);
  let grundschuld: Immobilienkaufergebnis["grundschuld"] = null;
  if (k.grundschuld) {
    const [n, g] = [notarGrundschuld(k.grundschuld.betrag, jahr, w), grundbuchGrundschuld(k.grundschuld, w)];
    grundschuld = { notar: n, grundbuch: g, summeCent: n.summeCent + g.summeCent };
    rechenweg.push(`Grundschuld über ${alsText(k.grundschuld.betrag)}: ${[...n.zeilen, ...g.zeilen].map(gebuehrText).join(", ")}.`);
  }
  const maklerCent = k.makler?.betrag ?? 0;
  if (k.makler && k.art !== "mehrfamilienhaus") {
    const { betrag, verkaeuferZahlt } = k.makler;
    if (verkaeuferZahlt !== null && betrag > verkaeuferZahlt) hinweise.push(`Makler: Du zahlst ${alsText(betrag)}, der Verkäufer ${alsText(verkaeuferZahlt)}. Kaufst du als Verbraucher eine Wohnung oder ein Einfamilienhaus, musst du in der Regel höchstens so viel zahlen wie der Verkäufer. Hast nur du den Makler beauftragt, gilt das nicht (§§ 656c, 656d BGB).`);
    else if (verkaeuferZahlt === null) hinweise.push("Makler: Kaufst du als Verbraucher eine Wohnung oder ein Einfamilienhaus, musst du in der Regel höchstens so viel zahlen wie der Verkäufer (§§ 656c, 656d BGB). Frag nach, was er zahlt.");
  }
  const weitereKostenCent = summe(k.weitereKosten.map((x) => x.betrag));
  const kaufnebenkostenCent = steuer.summeCent + notar.summeCent + grundbuch.summeCent + maklerCent;
  const bedarfCent = k.kaufpreis.gesamt + k.kaufpreis.uebernommeneLeistungen + kaufnebenkostenCent + (grundschuld?.summeCent ?? 0) + weitereKostenCent;
  const eigen = summe(k.kaeufer.map(eigenmittel));
  const krediteCent = summe(k.kredite.map((x) => x.betrag));

  const kredite = k.kredite.map((x) => kreditplan(x, w));
  for (const p of kredite) {
    if (p.kuendbarZum) hinweise.push(`Kredit „${p.name}“: Die Zinsbindung läuft länger als ${w.wert("kuendigungJahre")} Jahre. Frühestens zum ${tagAlsText(p.kuendbarZum)} kannst du ihn mit ${w.wert("kuendigungMonate")} Monaten Frist ohne Entschädigung kündigen (§ 489 Abs. 1 Nr. 2 BGB). Eine neue Vereinbarung über Rückzahlung oder Zins lässt die zehn Jahre neu beginnen.`);
    if (p.restschuldCent > 0) hinweise.push(`Kredit „${p.name}“: Am Ende der Zinsbindung sind noch ${alsText(p.restschuldCent)} offen. Welcher Zins danach gilt, steht noch nicht fest. Alles nach dem ${tagAlsText(p.zinsbindungBis)} ist nicht gerechnet.`);
    if (p.sondertilgungCent > 0) hinweise.push(`Kredit „${p.name}“: Sondertilgungen ohne Entschädigung gibt es nur, soweit dein Kreditvertrag sie erlaubt.`);
  }

  let vermietung: Vermietungsergebnis | null = null;
  if (k.vermietung) {
    // Ein Kredit nur für die eigene Wohnung darf auch Privates bezahlen: Seine Zinsen zählen ohnehin nicht.
    const mitGemeinsam = k.kredite.some((x) => x.zweck === "gemeinsam");
    const fuerVermietung = summe(k.kredite.filter((x) => mitGemeinsam || x.zweck === "vermietet").map((x) => x.betrag));
    const kaufkosten = bedarfCent - weitereKostenCent;
    if (fuerVermietung > kaufkosten) throw new SteuernFehler(`Die Kredite sind mit ${alsText(fuerVermietung)} höher als die Kosten des Kaufs von ${alsText(kaufkosten)}, „weitereKosten“ nicht mitgezählt. Der Rest bezahlt also etwas anderes, z. B. Umzug, Möbel oder Auto. Zinsen dafür sind bei der Vermietung nicht abziehbar (§ 9 Abs. 1 Satz 3 Nr. 1 EStG). Kredite, die beides bezahlen, werden nicht unterstützt.`);
    if (weitereKostenCent > 0 && fuerVermietung > 0) hinweise.push("Weitere Kosten: Gerechnet ist, dass du sie nicht aus einem Kredit bezahlst, dessen Zinsen zur Vermietung zählen. Sonst sind diese Zinsen zu hoch angesetzt.");
    vermietung = berechneVermietung(k, k.vermietung, kredite, kaufnebenkostenCent, grundschuld?.summeCent ?? 0, w, rechenweg, hinweise);
    const neu = Number(k.kaufvertrag.replaceAll("-", "")) > w.wert("aufteilungNach");
    const { grundlage } = k.vermietung.aufteilung;
    if (jahrVon(k.uebergang) > w.wert("afajahr")) hinweise.push(`Der Befehl „anlage-v“ kennt das Jahr ${jahrVon(k.uebergang)} noch nicht. Bewahr die Werte für die Vermietungsdatei auf, bis es unterstützt ist.`);
    hinweise.push({
      kaufvertrag: neu ? "Aufteilung auf Boden und Gebäude aus dem Kaufvertrag: Sie gilt, wenn sie die echten Werte nicht grundsätzlich verfehlt und wirtschaftlich haltbar ist (§ 6f Abs. 1 EStG). Das prüft das Programm nicht." : "Aufteilung auf Boden und Gebäude aus dem Kaufvertrag: § 6f EStG gilt erst für Verträge nach dem 22.12.2026. Ob das Finanzamt deine Aufteilung annimmt, ist offen.",
      arbeitshilfe: "Aufteilung auf Boden und Gebäude nach der Arbeitshilfe des BMF. Steht im Kaufvertrag eine haltbare Aufteilung, geht sie vor.",
      gutachten: `Aufteilung auf Boden und Gebäude nach Gutachten.${neu ? " Es muss nach einer Besichtigung vor Ort von einer öffentlich bestellten oder zertifizierten Person für diesen Zweck erstellt sein (§ 6f Abs. 3 EStG)." : ""}`,
      annahme: "Die Aufteilung auf Boden und Gebäude ist nur deine Annahme für die Planung. Für die Steuererklärung brauchst du eine haltbare Aufteilung im Kaufvertrag, die Arbeitshilfe des BMF oder ein Gutachten. Übernimm die Werte vorher nicht in die Vermietungsdatei.",
    }[grundlage]);
    const z = vermietung.zuordnung;
    if (z) {
      if (kredite.some((p) => p.zweck === "vermietet") && z.zugeordneteKrediteCent > z.hoechsterKreditVermietetCent) {
        throw new SteuernFehler(`Dem vermieteten Teil sind ${alsText(z.zugeordneteKrediteCent)} Kredit zugeordnet${mitGemeinsam ? ", gemeinsame Kredite nach Fläche mitgezählt" : ""}. Seine Kosten betragen nur ${alsText(z.hoechsterKreditVermietetCent)}. Zinsen für mehr sind nicht abziehbar (BMF-Schreiben vom 16.04.2004). Das wird nicht unterstützt.`);
      }
      hinweise.push(
        "Haus teils selbst bewohnt, teils vermietet: Die Zinsen eines Kredits zählen nur dann ganz zur Vermietung, wenn du den Kaufpreis erkennbar auf beide Wohnungen aufteilst und den Teil für die vermietete Wohnung nachweisbar getrennt aus genau diesem Kredit bezahlst, z. B. mit eigener Überweisung. Fließt alles über ein Konto und in einer Summe an den Verkäufer, werden die Zinsen nach Fläche verteilt (BMF-Schreiben vom 16.04.2004).",
        "Die Zuordnung steht mit der Zahlung fest und lässt sich später nicht nachholen. Kläre den Ablauf vor dem Kaufvertrag mit Notar und Bank.",
      );
    }
  }
  const selbstnutzung = rechneSelbstnutzung(k, w, rechenweg, hinweise);
  hinweiseZumGeld(k, hinweise);
  if (k.bundesland === "TH" && k.nutzung !== "vermietet") hinweise.push("Thüringen hat beim ersten Kauf zum Selbstbewohnen einen Zuschuss zur Grunderwerbsteuer vorgesehen. Ob und wie er gerade gezahlt wird, ist offen. Er ist nicht gerechnet.");
  if (tageZwischen("2027-01-01", k.kaufvertrag) > 0) hinweise.push(`Steuersatz und Gebühren sind auf dem Stand vom 01.01.2027. Liegt der Kaufvertrag später, prüf vorher, ob ${BUNDESLAENDER[k.bundesland]} den Satz geändert hat.`);

  const annahmen = [
    "Gebühren von Notar und Grundbuch nach Gesetz, mit dem Kaufpreis als Wert und ohne die Sonderfälle unten. Die Rechnung kann abweichen, auch weil mehr oder weniger Tätigkeiten anfallen.",
    "Die Löschung alter Grundschulden zahlt der Verkäufer.",
    ...(kredite.length > 0 ? ["Zinsen werden taggenau nach der gewählten Zinsmethode gerechnet und je Kalenderjahr gerundet. Die Bank rundet vielleicht jede Rate, das macht wenige Cent aus.", "Raten am Monatsersten zählen zum Monat davor."] : []),
    ...(k.vermietung ? ["Miete und Kosten bleiben jedes Jahr gleich, ohne Leerstand und Mietausfall. Der Monat, in dem die Miete beginnt, zählt ganz. Umgelegte Nebenkosten gleichen sich aus.", "Kosten der Grundschuld werden im Jahr des Übergangs bezahlt. Sie sind sofort abziehbar, soweit die Kredite zur Vermietung gehören."] : []),
    ...(vermietung?.tarifjahr ? [`Steuer mit dem Tarif ${vermietung.tarifjahr} für alle Jahre, mit Soli und ohne Kirchensteuer. Das übrige Einkommen bleibt gleich.`] : []),
  ];
  return {
    art: "immobilienkauf", objekt: k.objekt, bundesland: BUNDESLAENDER[k.bundesland], nutzung: k.nutzung, kaufvertrag: k.kaufvertrag,
    grunderwerbsteuer: steuer, notar, grundbuch, grundschuld, maklerCent, weitereKostenCent, kaufnebenkostenCent, bedarfCent,
    finanzierung: { eigenmittelCent: eigen, krediteCent, luecke: bedarfCent - eigen - krediteCent },
    kredite, vermietung, selbstnutzung, rechenweg, annahmen, hinweise,
    quellen: quellenZumFall(k, w), nichtUnterstuetzt: IMMOBILIENKAUF_NICHT_UNTERSTUETZT,
  };
}
