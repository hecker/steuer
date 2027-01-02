/** Summen je Konto aus den Stapeln der Kanzlei, Vergleich mit ihrer Saldenliste und Endbestände. Unklare Buchungen zählen nie mit, sie werden einzeln genannt. */
import { type Tag, istTag, plusTage, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, leseBetrag, summe } from "../gemeinsam/geld.ts";
import { zielkonto } from "../vorjahr/abschluss.ts";
import type { Kanzleidateien, Kanzleistapel, Stapelzeile } from "./einlesen.ts";
import { type Datevzuordnung, type Steuerziel, istPersonenkonto, volleNummer } from "./zuordnung.ts";

/** Ein Betrag auf einer Seite eines Kontos. Eine Generalumkehr steht mit Minus auf der Seite der alten Buchung. */
export interface Teil { konto: string; seite: "soll" | "haben"; cent: Cent }

export interface Bewegung {
  datei: string;
  zeile: number;
  datum: Tag;
  beleg: string;
  text: string;
  abschluss: boolean;
  vortrag: boolean;
  teile: Teil[];
}

export interface UnklareBuchung {
  datei: string;
  zeile: number;
  /** So, wie es in der Datei steht */
  datum: string;
  betrag: string;
  konto: string;
  gegenkonto: string;
  schluessel: string;
  beleg: string;
  text: string;
  gruende: string[];
}

export interface Kontosumme { konto: string; name: string; anfangCent: Cent; sollCent: Cent; habenCent: Cent; /** Soll ist Plus, Haben ist Minus */ saldoCent: Cent }
export interface Saldenabweichung { konto: string; name: string; was: "Saldo" | "Anfangswert" | "Soll" | "Haben"; stapelCent: Cent; listeCent: Cent }

export interface Anfangswert {
  /** Konto bei der Kanzlei */
  konto: string;
  name: string;
  /** Konto in diesem Programm */
  ziel: string;
  seite: "aktiva" | "passiva";
  betragCent: Cent;
}

export interface Auswertung {
  bewegungen: Bewegung[];
  unklar: UnklareBuchung[];
  konten: Kontosumme[];
  /** null: keine Saldenliste angegeben */
  abweichungen: Saldenabweichung[] | null;
  anfangswerte: { konten: Anfangswert[]; /** Gewinn ist Plus */ ergebnisCent: Cent } | null;
  /** Warum es keine Anfangswerte gibt */
  anfangswerteFehlen: string[];
  hinweise: string[];
}

export const seitensaldo = (t: Teil): Cent => (t.seite === "soll" ? t.cent : -t.cent);

/** Felder, die Steuer oder Betrag verändern, ohne dass die öffentliche Beschreibung sagt, was dann auf welchem Konto steht */
const SONDERFELDER: readonly (readonly [readonly number[], string])[] = [
  [[13], "Skonto in derselben Buchung: Steuer und Skontokonto stehen nicht in der Datei"],
  [[41, 124], "Steuersatz eines anderen EU-Landes"],
  [[42], "abweichende Art der Versteuerung"],
  [[43, 44], "Sachverhalt nach § 13b UStG"],
  [[45, 46, 47], "Schlüssel 49 mit eigener Steuerfunktion"],
  [[96, 97, 98, 99, 100], "Anzahlung: DATEV bucht dabei mehr, als in der Zeile steht"],
];

const leer = (wert: string): boolean => wert === "" || /^0+(,0+)?$/.test(wert);

class Auswerter {
  readonly offeneKonten = new Set<string>();
  readonly offeneSchluessel = new Set<string>();
  private readonly z: Datevzuordnung;

  constructor(z: Datevzuordnung) {
    this.z = z;
  }

  private steuer(konto: string): string {
    if (istPersonenkonto(konto, this.z.sachkontenlaenge) || this.z.vortragskonten?.includes(konto)) return "nie";
    const art = this.z.konten.get(konto)?.steuer ?? null;
    if (art === null) this.offeneKonten.add(konto);
    return art ?? "andere";
  }

  /** Betrag in Euro. null: nicht eindeutig */
  private betrag(f: Stapelzeile["feld"], gruende: string[]): Cent {
    const fremd = !["", "EUR"].includes(f(3));
    if (fremd && f(6) !== "EUR") gruende.push(`Betrag in ${f(3)}, aber kein Gegenwert in Euro (Feld 5 und 6)`);
    else {
      const wert = f(fremd ? 5 : 1);
      const cent = /^\d{1,10},\d{2}$/.test(wert) ? leseBetrag(wert) : null;
      if (cent !== null && cent > 0) return cent;
      gruende.push(/^\d+$/.test(wert) ? `Betrag „${wert}“ ohne Nachkommastellen: Euro oder Cent?` : `Betrag „${wert}“ ist ungültig`);
    }
    return 0;
  }

  private datum(f: Stapelzeile["feld"], s: Kanzleistapel, gruende: string[]): Tag {
    const m = /^(\d{1,2})(\d{2})$/.exec(f(10));
    const t = m ? `${s.jahr}-${m[2]}-${(m[1] ?? "").padStart(2, "0")}` : "";
    if (!istTag(t)) gruende.push(`Belegdatum „${f(10)}“ gibt es nicht`);
    else if (t < s.von || t > s.bis) gruende.push(`Belegdatum ${tagAlsText(t)} liegt außerhalb des Stapels (${tagAlsText(s.von)} bis ${tagAlsText(s.bis)})`);
    return t;
  }

  private konto(wert: string, name: string, gruende: string[]): string {
    const voll = /^\d{1,9}$/.test(wert) ? volleNummer(wert, this.z.sachkontenlaenge) : "";
    if (Number(voll) > 0 && voll.length <= this.z.sachkontenlaenge + 1) return voll;
    gruende.push(`${name} „${wert}“ ist keine gültige Nummer`);
    return "";
  }

  /** Wo Steuer im Betrag steckt und mit welchem Satz. null: nirgends */
  private steuerteil(f: Stapelzeile["feld"], konten: readonly [string, string], gruende: string[]): { konto: string; ziel: Steuerziel } | null {
    const arten = konten.map((k) => this.steuer(k));
    const schluessel = f(9);
    const s = schluessel === "" ? null : this.z.schluessel.get(schluessel);
    if (schluessel !== "" && (!s || s.art === null || s.generalumkehr === null)) {
      this.offeneSchluessel.add(schluessel);
      return null;
    }
    konten.forEach((k, i) => { if (arten[i] === "andere") gruende.push(`Konto ${k} hat eine Steuerfunktion, die hier nicht geht`); });
    if (s?.art === "andere") gruende.push(`Schlüssel ${schluessel} geht hier nicht`);
    if (gruende.length > 0 || s?.art === "aufhebung") return null;
    const automatik = konten.filter((_, i) => arten[i] === "automatik");
    if (s?.art === "steuer") {
      if (automatik.length > 0) gruende.push(`Schlüssel ${schluessel} auf dem Automatikkonto ${automatik[0]}: Welcher Satz gilt?`);
      const traeger = konten.filter((_, i) => arten[i] === "schluessel");
      const [konto] = traeger;
      if (automatik.length === 0 && traeger.length !== 1) gruende.push(traeger.length === 0 ? `Schlüssel ${schluessel}, aber keines der beiden Konten kann Steuer enthalten` : `Schlüssel ${schluessel}, und beide Konten können Steuer enthalten`);
      return gruende.length > 0 || !konto || !s.ziel ? null : { konto, ziel: s.ziel };
    }
    const [konto] = automatik;
    if (!konto) return null;
    const ziel = this.z.konten.get(konto)?.ziel;
    if (automatik.length > 1 || !ziel) gruende.push("Beide Konten rechnen die Steuer selbst heraus");
    return gruende.length > 0 || !ziel ? null : { konto, ziel };
  }

  werte(s: Kanzleistapel, zeile: Stapelzeile): Bewegung | UnklareBuchung {
    const f = zeile.feld;
    const gruende: string[] = [];
    const betrag = this.betrag(f, gruende);
    const datum = this.datum(f, s, gruende);
    const [konto, gegenkonto] = [this.konto(f(7), "Konto", gruende), this.konto(f(8), "Gegenkonto", gruende)];
    if (!["S", "H"].includes(f(2))) gruende.push(`Kennzeichen „${f(2)}“ statt S oder H`);
    if (!["", "0", "1", "G"].includes(f(118))) gruende.push(`Generalumkehr „${f(118)}“ ist unbekannt`);
    for (const [nummern, grund] of SONDERFELDER) if (nummern.some((nr) => !leer(f(nr)))) gruende.push(grund);
    if (konto !== "" && konto === gegenkonto) gruende.push("Konto und Gegenkonto sind gleich");
    // Auch bei einer unklaren Zeile fehlen vielleicht Antworten der Kanzlei. Dann kommen alle Fragen auf einmal.
    const vorher = gruende.length;
    const teil = konto && gegenkonto ? this.steuerteil(f, [konto, gegenkonto], gruende) : null;
    const satz = leer(f(119)) ? null : /^\d{1,2},\d{2}$/.test(f(119)) ? Number(f(119).replace(",", "")) : Number.NaN;
    if (satz !== null && gruende.length === vorher && satz !== teil?.ziel.satz) gruende.push(`Steuersatz ${f(119)} % in Feld 119, nach der Zuordnung ${teil ? `${String(teil.ziel.satz / 100).replace(".", ",")} %` : "ohne Steuer"}`);
    const vortrag = [konto, gegenkonto].some((k) => this.z.vortragskonten?.includes(k));
    if (vortrag && teil) gruende.push("Anfangswert auf einem Konto, das Steuer herausrechnet");
    const kopf = { datei: s.datei, zeile: zeile.zeile, beleg: f(11), text: f(14) };
    if (gruende.length > 0) return { ...kopf, datum: f(10), betrag: `${f(1)}${f(3) === "" ? "" : ` ${f(3)}`} ${f(2)}`, konto: f(7), gegenkonto: f(8), schluessel: f(9), gruende };

    const umkehr = f(118) === "1" || f(118) === "G" || this.z.schluessel.get(f(9))?.generalumkehr === true;
    const imSoll = (f(2) === "S") !== umkehr;
    const cent = umkehr ? -betrag : betrag;
    const teile = ([[konto, imSoll], [gegenkonto, !imSoll]] as const).flatMap(([k, soll]): Teil[] => {
      const seite = soll ? "soll" : "haben";
      if (teil?.konto !== k) return [{ konto: k, seite, cent }];
      const steuer = anteil(cent, teil.ziel.satz, 10_000 + teil.ziel.satz);
      return [{ konto: k, seite, cent: cent - steuer }, ...(steuer === 0 ? [] : [{ konto: teil.ziel.steuerkonto, seite, cent: steuer } as const])];
    });
    return { ...kopf, datum, abschluss: s.abschluss, vortrag, teile };
  }
}

function summiere(bewegungen: readonly Bewegung[], name: (konto: string) => string): Kontosumme[] {
  const konten = new Map<string, Kontosumme>();
  for (const b of bewegungen) for (const t of b.teile) {
    const k = konten.get(t.konto) ?? { konto: t.konto, name: name(t.konto), anfangCent: 0, sollCent: 0, habenCent: 0, saldoCent: 0 };
    if (b.vortrag) k.anfangCent += seitensaldo(t);
    else k[t.seite === "soll" ? "sollCent" : "habenCent"] += t.cent;
    k.saldoCent += seitensaldo(t);
    konten.set(t.konto, k);
  }
  const liste = [...konten.values()].sort((a, b) => a.konto.localeCompare(b.konto));
  if (summe(liste.map((k) => k.saldoCent)) !== 0) throw new SteuernFehler("Interner Fehler: Soll und Haben sind nicht gleich.");
  return liste;
}

/** Zu welchem Sammelkonto ein Konto eines Kunden (erste Ziffer 1 bis 6) oder Lieferanten (7 bis 9) gehört */
export const sammelkonto = (konto: string, z: Datevzuordnung): string | null => (Number(konto[0]) <= 6 ? z.sammelkonten.debitoren : z.sammelkonten.kreditoren);

function vergleicheSalden(konten: readonly Kontosumme[], z: Datevzuordnung, liste: NonNullable<Datevzuordnung["saldenliste"]>, name: (konto: string) => string): Saldenabweichung[] {
  const nummern = new Set([...liste.konten.keys(), ...konten.map((k) => k.konto)]);
  return [...nummern].sort().flatMap((konto): Saldenabweichung[] => {
    const eintrag = liste.konten.get(konto);
    const person = istPersonenkonto(konto, z.sachkontenlaenge);
    // Die Liste nennt Kunden und Lieferanten oft nur zusammen auf dem Sammelkonto.
    if (!eintrag && person && liste.konten.has(sammelkonto(konto, z) ?? "")) return [];
    const eigene = konten.filter((k) => k.konto === konto || (!person && istPersonenkonto(k.konto, z.sachkontenlaenge) && sammelkonto(k.konto, z) === konto));
    const aus = (feld: "anfangCent" | "sollCent" | "habenCent" | "saldoCent"): Cent => summe(eigene.map((k) => k[feld]));
    const e = eintrag ?? { name: "", saldoCent: 0, anfangCent: null, sollCent: null, habenCent: null };
    return ([["Saldo", aus("saldoCent"), e.saldoCent], ["Anfangswert", aus("anfangCent"), e.anfangCent], ["Soll", aus("sollCent"), e.sollCent], ["Haben", aus("habenCent"), e.habenCent]] as const)
      .flatMap(([was, stapelCent, listeCent]) => (listeCent === null || listeCent === stapelCent ? [] : [{ konto, name: e.name || name(konto), was, stapelCent, listeCent }]));
  });
}

/** Decken die Stapel das ganze Wirtschaftsjahr ohne Lücke ab? */
function ganzesJahr(stapel: readonly Kanzleistapel[], jahr: number): boolean {
  let bis = plusTage(stapel[0]?.beginn ?? `${jahr}-01-01`, -1);
  for (const s of [...stapel].sort((a, b) => (a.von < b.von ? -1 : a.von > b.von ? 1 : 0))) if (s.von <= plusTage(bis, 1) && s.bis > bis) bis = s.bis;
  return bis === `${jahr}-12-31`;
}

/** Endbestände als Anfangswerte des neuen Jahres. Nur, wenn nichts offen ist und die Saldenliste Cent für Cent passt. */
function anfangswerte(a: Omit<Auswertung, "anfangswerte" | "anfangswerteFehlen">, stapel: readonly Kanzleistapel[], z: Datevzuordnung): Pick<Auswertung, "anfangswerte" | "anfangswerteFehlen"> {
  const fehlt: string[] = [];
  const { fuer } = z;
  if (fuer === "euer") return { anfangswerte: null, anfangswerteFehlen: ["Eine EÜR hat keine Bilanz und deshalb keine Anfangswerte. Geräte, Autos und offene Rechnungen trägst du einzeln in die Buchungsdatei ein."] };
  if (fuer === null) fehlt.push("„fuer“ ist offen: gmbh oder holding.");
  if (a.unklar.length > 0) fehlt.push(`${a.unklar.length} ${a.unklar.length === 1 ? "Buchung ist" : "Buchungen sind"} unklar.`);
  if (!ganzesJahr(stapel, z.jahr)) fehlt.push(`Die Stapel decken ${z.jahr} nicht ganz ab.`);
  if (a.abweichungen === null) fehlt.push("Die Saldenliste der Kanzlei fehlt. Ohne sie ist nicht sicher, dass alle Stapel da sind.");
  else if (a.abweichungen.length > 0) fehlt.push("Die Summen passen nicht zur Saldenliste.");
  const ohneEigenes = new Set<string>();
  const konten = new Map<string, Anfangswert>();
  for (const k of a.konten) {
    if (k.saldoCent === 0) continue;
    if (z.vortragskonten?.includes(k.konto)) {
      fehlt.push(`Die Anfangswerte heben sich auf Konto ${k.konto} nicht auf, es bleiben ${alsText(k.saldoCent)}.`);
      continue;
    }
    const konto = istPersonenkonto(k.konto, z.sachkontenlaenge) ? sammelkonto(k.konto, z) : k.konto;
    if (konto === null) {
      fehlt.push(`Zu ${k.konto} fehlt das Sammelkonto.`);
      continue;
    }
    const eigenes = z.konten.get(konto)?.eigenes ?? null;
    if (eigenes === null || eigenes.length === 0) {
      ohneEigenes.add(konto);
      continue;
    }
    // Der Stapel teilt manche eigenen Konten, z. B. 2410-zahlung.
    const nummern = [...new Set(eigenes.map((e) => e.replace(/-.*$/, "")))];
    if (nummern.every((n) => /^[3-9]\d{3}$/.test(n))) continue;
    if (fuer === null) continue;
    const ziele = nummern.map((n) => zielkonto(fuer, n));
    const [ziel] = ziele;
    if (!ziel || nummern.length > 1) {
      fehlt.push(`Zu Konto ${konto} braucht es genau ein Konto der Bilanz unter „eigenes“, dort steht ${nummern.join(", ")}.`);
      continue;
    }
    const e = konten.get(konto) ?? { konto, name: z.konten.get(konto)?.name ?? "", ziel: nummern[0] ?? "", seite: ziel.seite, betragCent: 0 };
    e.betragCent += ziel.seite === "aktiva" ? k.saldoCent : -k.saldoCent;
    konten.set(konto, e);
  }
  if (ohneEigenes.size > 0) fehlt.push(`„eigenes“ fehlt bei ${[...ohneEigenes].sort().join(", ")}.`);
  const liste = [...konten.values()];
  const anfangswerteFehlen = [...new Set(fehlt)];
  return anfangswerteFehlen.length > 0 ? { anfangswerte: null, anfangswerteFehlen } : { anfangswerte: { konten: liste, ergebnisCent: summe(liste.map((k) => (k.seite === "aktiva" ? k.betragCent : -k.betragCent))) }, anfangswerteFehlen: [] };
}

export function werteStapelAus({ stapel, namen }: Kanzleidateien, z: Datevzuordnung): Auswertung {
  const [erster] = stapel;
  if (erster && (erster.jahr !== z.jahr || erster.sachkontenlaenge !== z.sachkontenlaenge)) throw new SteuernFehler(`Die Zuordnung gilt für ${z.jahr} mit ${z.sachkontenlaenge} Ziffern je Konto, der Stapel für ${erster.jahr} mit ${erster.sachkontenlaenge}. Für ein neues Jahr kopierst du die Datei und änderst „jahr“.`);
  const beginn = erster?.beginn ?? "";
  if (beginn !== (z.wirtschaftsjahrAb ?? `${z.jahr}-01-01`)) {
    throw new SteuernFehler(z.wirtschaftsjahrAb !== null ? `In der Zuordnung beginnt das Wirtschaftsjahr am ${tagAlsText(z.wirtschaftsjahrAb)}, im Stapel am ${tagAlsText(beginn)}. Frag die Kanzlei, was stimmt.`
      : `Das Wirtschaftsjahr beginnt im Stapel am ${tagAlsText(beginn)}. Ist das das Jahr der Gründung, und endet es am 31.12.${z.jahr}? Dann trag in die Zuordnung "wirtschaftsjahrAb": "${beginn}" ein. Ein Wirtschaftsjahr, das nicht am 31. Dezember endet, geht hier nicht.`);
  }
  const a = new Auswerter(z);
  const alle = stapel.flatMap((s) => s.zeilen.map((zeile) => a.werte(s, zeile)));
  const offen = [
    ...(z.vortragskonten === null ? ["„vortragskonten“: Auf welche Konten bucht die Kanzlei Anfangswerte? Kommen im Stapel keine vor, trag [] ein."] : []),
    ...(a.offeneKonten.size > 0 ? [`„steuer“ bei ${[...a.offeneKonten].sort().join(", ")}: Rechnet das Konto die Umsatzsteuer selbst aus dem Betrag heraus („automatik“), nur mit Steuerschlüssel („schluessel“) oder nie („nie“)?`] : []),
    ...(a.offeneSchluessel.size > 0 ? [`„schluessel“ ${[...a.offeneSchluessel].sort().join(", ")}: Was macht der Schlüssel, mit welchem Satz, auf welches Steuerkonto, und ist er eine Generalumkehr?`] : []),
  ];
  if (offen.length > 0) throw new SteuernFehler(["Frag die Kanzlei und trag die Antworten in die Zuordnung ein. Eine falsche Angabe ändert die Summen, deshalb nimmt das Programm nichts an.", ...offen]);

  const bewegungen = alle.filter((x): x is Bewegung => "teile" in x);
  const unklar = alle.filter((x): x is UnklareBuchung => "gruende" in x);
  const name = (konto: string): string => z.konten.get(konto)?.name || namen.get(String(Number(konto))) || "";
  const konten = summiere(bewegungen, name);
  const ende = stapel.reduce((t, s) => (s.bis > t ? s.bis : t), "");
  if (z.saldenliste && z.saldenliste.bis !== ende) throw new SteuernFehler(`Die Saldenliste gilt bis ${tagAlsText(z.saldenliste.bis)}, die Stapel bis ${tagAlsText(ende)}. Vergleichen geht nur mit demselben Ende.`);
  const abweichungen = z.saldenliste ? vergleicheSalden(konten, z, z.saldenliste, name) : null;
  const mitSteuer = bewegungen.some((b) => b.teile.length > 2);
  const ohneAnfang = z.wirtschaftsjahrAb === null && !bewegungen.some((b) => b.vortrag);
  const ergebnis = {
    bewegungen, unklar, konten, abweichungen,
    hinweise: [
      ...(mitSteuer ? ["Steuer aus Automatikkonten und Schlüsseln ist je Buchung auf den Cent gerundet. Wie DATEV rundet, steht nicht in der öffentlichen Beschreibung. Einzelne Cent Unterschied zur Saldenliste können daher kommen."] : []),
      ...(ohneAnfang ? ["Im Stapel stehen keine Anfangswerte vom 1. Januar. Die Salden zeigen dann nur, was im Zeitraum dazukam."] : []),
    ],
  };
  return { ...ergebnis, ...anfangswerte(ergebnis, stapel, z) };
}
