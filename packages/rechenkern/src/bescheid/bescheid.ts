import { type Tag, jahrVon, keinWerktag, landesfeiertage, naechsterWerktag, plusMonate, plusTage, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { BESCHEID_STEUERN, type Bescheidangaben, type Bescheidsteuer } from "./format.ts";

export const BESCHEID_NICHT_UNTERSTUETZT: readonly string[] = [
  "Ob ein Einspruch sinnvoll ist oder Erfolg hat",
  "Förmliche Zustellung, öffentliche Bekanntgabe, Übergabe im Finanzamt, Versand per Fax, E-Mail oder an eine Steuerberatung",
  "Bescheide, die an mehrere Personen gehen, z. B. bei Zusammenveranlagung",
  "Gewerbesteuerbescheid der Gemeinde und Kirchensteuer, dort gelten teils Regeln der Länder",
  "Selbst berechnete Steuer, die das Finanzamt ohne Bescheid annimmt, z. B. Voranmeldung und Umsatzsteuer-Jahreserklärung. Die Frist läuft dann ab dem Eingang",
  "Änderungen nach Ablauf der Frist, z. B. bei „Vorbehalt der Nachprüfung“, und Wiedereinsetzung bei verpasster Frist",
  "Zinsen, Verspätungszuschlag, Säumniszuschlag, Kirchensteuer und neue Vorauszahlungen im selben Bescheid",
  "Feiertage, die nur in einzelnen Ländern oder Orten gelten. Das Programm weist auf sie hin",
];

export interface Bescheidfrist {
  /** Letzter Tag */
  ende: Tag;
  /** vor der Verschiebung auf einen Werktag */
  rechnerisch: Tag;
  /** z. B. "Sonntag" */
  verschobenWegen: string | null;
}

export interface Steuervergleich {
  steuer: Bescheidsteuer;
  bezeichnung: string;
  erklaertCent: Cent;
  festgesetztCent: Cent;
  /** Positiv: Das Finanzamt setzt mehr fest als erklärt. */
  unterschiedCent: Cent;
  /** Positiv: Nachzahlung. Negativ: Erstattung. null beim Messbetrag */
  restCent: Cent | null;
  /** Gesetzlicher Zahlungstag, nur bei Nachzahlung */
  zahlungBis: Tag | null;
}

export interface Positionsvergleich {
  text: string;
  erklaertCent: Cent;
  festgesetztCent: Cent;
  unterschiedCent: Cent;
}

export interface Bescheidvergleich {
  art: "bescheid";
  name: string;
  jahr: number;
  bescheiddatum: Tag;
  /** Ab diesem Tag gilt der Bescheid als bekannt gegeben. */
  bekanntgabe: Bescheidfrist;
  einspruch: Bescheidfrist & { grundlage: "monat" | "jahr"; vorbei: boolean; tageNoch: number };
  steuern: Steuervergleich[];
  positionen: Positionsvergleich[];
  rechenweg: string[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

export function werktag(rechnerisch: Tag): Bescheidfrist {
  return { rechnerisch, ende: naechsterWerktag(rechnerisch), verschobenWegen: keinWerktag(rechnerisch) };
}

export const verschoben = (f: Bescheidfrist): string => (f.verschobenWegen === null ? "" : ` Das ist ein ${f.verschobenWegen === "Samstag" || f.verschobenWegen === "Sonntag" ? f.verschobenWegen : `Feiertag (${f.verschobenWegen})`}, also gilt der nächste Werktag: ${tagAlsText(f.ende)} (§ 108 Abs. 3 AO).`);

/** § 122 Abs. 2 und § 122a Abs. 4 AO. Auch dieser Tag verschiebt sich auf einen Werktag (Anwendungserlass zu § 108 AO). */
export function bekanntgabe({ zugangsweg: z, bescheiddatum }: Pick<Bescheidangaben, "zugangsweg" | "bescheiddatum">, w: Wissen, datum = "Datum des Bescheids"): { frist: Bescheidfrist; weg: string } {
  if (z.weg !== "elektronisch") {
    const ab = z.aufgabeZurPost ?? bescheiddatum;
    const inland = z.weg === "post-inland";
    const frist = werktag(inland ? plusTage(ab, w.wert("tageNachPost")) : plusMonate(ab, w.wert("monateNachPostAusland")));
    const woher = z.aufgabeZurPost === null ? datum : "Aufgabe zur Post";
    return { frist, weg: `${woher} ${tagAlsText(ab)}, ${inland ? `plus ${w.wert("tageNachPost")} Tage` : `plus ${w.wert("monateNachPostAusland")} Monat ins Ausland`}: ${tagAlsText(frist.rechnerisch)} (§ 122 Abs. 2 AO).` };
  }
  const [ab, tage, was] = "benachrichtigt" in z
    ? [z.benachrichtigt, w.wert("tageNachBenachrichtigung"), "Benachrichtigung abgeschickt"] as const
    : [z.bereitgestellt, w.wert("tageNachBereitstellung"), "Im Postfach bereitgestellt"] as const;
  const frist = werktag(plusTage(ab, tage));
  return { frist, weg: `${was} ${tagAlsText(ab)}, plus ${tage} Tage: ${tagAlsText(frist.rechnerisch)} (§ 122a Abs. 4 AO).` };
}

export function regionaleFeiertage(tage: readonly Tag[]): string[] {
  return [...new Set(tage)].flatMap((t) => {
    const name = landesfeiertage(jahrVon(t)).get(t);
    return name === undefined || keinWerktag(t) ? [] : [`Der ${tagAlsText(t)} ist in einzelnen Ländern oder Orten Feiertag (${name}). Dort kann alles Weitere einen Werktag später liegen. Sicher ist der genannte Tag.`];
  });
}

/** Vergleicht Erklärung und Bescheid und rechnet das Ende der Einspruchsfrist. Ob sich ein Einspruch lohnt, sagt es nicht. */
export function vergleicheBescheid(a: Bescheidangaben, heute: Tag): Bescheidvergleich {
  if (a.bescheiddatum > heute) throw new SteuernFehler(`Der Bescheid ist auf den ${tagAlsText(a.bescheiddatum)} datiert, das liegt in der Zukunft. Steht dieses Datum so im Bescheid, rechne ab diesem Tag neu. Sonst bitte berichtigen.`);
  const w = ladeWissen("bescheid", jahrVon(a.bescheiddatum));
  const { frist: bekannt, weg } = bekanntgabe(a, w);
  const monat = werktag(plusMonate(bekannt.ende, w.wert("einspruchMonate")));
  const jahr = werktag(plusMonate(bekannt.ende, 12 * w.wert("ohneBelehrungJahre")));
  const ende = a.rechtsbehelfsbelehrung ? monat : jahr;
  const tageNoch = tageZwischen(heute, ende.ende);

  const steuern = a.steuern.map((s): Steuervergleich => {
    const restCent = s.bezahlt === null ? null : s.festgesetzt - s.bezahlt;
    const monate = w.wert(s.steuer === "umsatzsteuer" ? "zahlungMonateUmsatzsteuer" : "zahlungMonateEinkommensteuer");
    return {
      steuer: s.steuer, bezeichnung: BESCHEID_STEUERN[s.steuer], erklaertCent: s.erklaert, festgesetztCent: s.festgesetzt, unterschiedCent: s.festgesetzt - s.erklaert,
      restCent, zahlungBis: restCent !== null && restCent > 0 ? naechsterWerktag(plusMonate(bekannt.ende, monate)) : null,
    };
  });
  const zahlungen = steuern.flatMap((s) => s.zahlungBis ?? []);

  const spaeter = a.angekommen !== null && a.angekommen > bekannt.ende ? a.angekommen : null;
  const spaeteresEnde = spaeter === null ? null : werktag(plusMonate(spaeter, a.rechtsbehelfsbelehrung ? w.wert("einspruchMonate") : 12 * w.wert("ohneBelehrungJahre"))).ende;
  const hinweise = [
    ...(tageNoch < 0 ? [`Die Einspruchsfrist ist nach dieser Rechnung vorbei. Gab es einen wichtigen Grund, frag sofort eine Steuerberatung oder das Finanzamt.`] : []),
    ...(!a.rechtsbehelfsbelehrung ? [`Ohne Rechtsbehelfsbelehrung gilt ein Jahr (§ 356 Abs. 2 AO). Sie steht meist am Ende des Bescheids. Ist sie doch da, endet die Frist schon am ${tagAlsText(monat.ende)}. Nur dieser Tag ist sicher.`] : []),
    ...("aufgabeZurPost" in a.zugangsweg && a.zugangsweg.aufgabeZurPost === null ? ["Der Poststempel ist nicht angegeben. Gerechnet ist ab dem Datum des Bescheids."] : []),
    ...(spaeter !== null && spaeteresEnde !== null ? [`Der Brief kam erst am ${tagAlsText(spaeter)} an. Dann kann die Frist bis ${tagAlsText(spaeteresEnde)} laufen (§ 122 Abs. 2 AO). Das kann strittig werden. Sicher ist nur der ${tagAlsText(ende.ende)}. Heb den Umschlag auf.`] : []),
    ...("bereitgestellt" in a.zugangsweg ? ["Die Frist läuft ab der Bereitstellung im Postfach, auch wenn du die E-Mail übersehen oder den Bescheid noch nicht geöffnet hast."] : []),
    ...("benachrichtigt" in a.zugangsweg ? ["Kam die E-Mail gar nicht oder erst nach mehr als vier Tagen, kann ein anderer Tag gelten (§ 122a Abs. 4 AO in der Fassung für 2025). Sicher ist der genannte Tag."] : []),
    ...regionaleFeiertage([bekannt.ende, ende.ende, ...zahlungen]),
    ...(zahlungen.length > 0 ? [
      "Steht im Bescheid ein anderer Zahlungstag, gilt der aus dem Bescheid. Vorauszahlungen, die schon fällig waren, sind sofort zu zahlen.",
      "Ein Einspruch verschiebt die Zahlung nicht (§ 361 Abs. 1 AO).",
    ] : []),
    ...a.steuern.flatMap((s, i) => {
      const rest = steuern[i]?.restCent ?? null;
      return s.restLautBescheid === null || rest === null || rest === s.restLautBescheid ? [] : [`${BESCHEID_STEUERN[s.steuer]}: Der Bescheid nennt ${alsText(s.restLautBescheid)}, aus „festgesetzt“ und „bezahlt“ ergeben sich ${alsText(rest)}. Bitte die Abrechnung im Bescheid prüfen: Vielleicht fehlt eine Zahlung, oder Zinsen, Zuschläge und Verrechnungen sind dabei.`];
    }),
  ];

  return {
    art: "bescheid", name: a.name, jahr: a.jahr, bescheiddatum: a.bescheiddatum,
    bekanntgabe: bekannt,
    einspruch: { ...ende, grundlage: a.rechtsbehelfsbelehrung ? "monat" : "jahr", vorbei: tageNoch < 0, tageNoch },
    steuern,
    positionen: a.positionen.map((p) => ({ text: p.text, erklaertCent: p.erklaert, festgesetztCent: p.festgesetzt, unterschiedCent: p.festgesetzt - p.erklaert })),
    rechenweg: [
      `${weg}${verschoben(bekannt)} Ab dann gilt der Bescheid als bekannt gegeben.`,
      `Einspruchsfrist: ${a.rechtsbehelfsbelehrung ? "ein Monat (§ 355 Abs. 1 AO)" : "ein Jahr (§ 356 Abs. 2 AO)"} nach der Bekanntgabe, bis ${tagAlsText(ende.rechnerisch)} (§ 108 Abs. 1 AO, § 188 BGB).${verschoben(ende)}`,
    ],
    hinweise, nichtUnterstuetzt: BESCHEID_NICHT_UNTERSTUETZT,
  };
}
