import { werktag } from "../bescheid/bescheid.ts";
import { type Tag, tagAlsText } from "../gemeinsam/datum.ts";
import { alsText } from "../gemeinsam/geld.ts";
import type { SpaeteZahlung, VerspaeteteErklaerung, Verspaetungsdatei } from "./format.ts";
import type { Erklaerungsfolge, Saeumnis } from "./verspaetung.ts";

export const VORLAGEN = {
  einspruch: "Einspruch gegen den Steuerbescheid",
  aussetzung: "Antrag auf Aussetzung der Vollziehung",
  stundung: "Antrag auf Stundung",
  erlass: "Antrag auf Erlass von Säumniszuschlägen",
  fristverlaengerung: "Antrag auf Verlängerung der Abgabefrist",
} as const;
export type Vorlagenart = keyof typeof VORLAGEN;

export interface Vorlage {
  art: Vorlagenart;
  titel: string;
  /** Worum es geht, z. B. "Einkommensteuer 2024" */
  fuer: string;
  /** Bis dahin sollte der Brief ankommen. Nur beim Einspruch ist danach Schluss. null: kein fester Tag */
  bis: Tag | null;
  /** Was ein Erfolg kosten kann */
  hinweis: string | null;
  /** null: passt hier nicht, siehe grund */
  text: string | null;
  grund: string | null;
}

const ABSCHNITT = "\n\n";

function brief(an: string, betreff: string, absaetze: readonly string[]): string {
  return [
    "[Dein Name]\n[Deine Anschrift]", `An\n${an}\n[Anschrift]`, "[Ort], [Datum]",
    `${betreff}\nSteuernummer: [deine Steuernummer]`, "Guten Tag,", ...absaetze, "Bitte bestätigen Sie mir den Eingang.", "Mit freundlichen Grüßen\n\n[Unterschrift]\n[Dein Name]",
  ].join(ABSCHNITT);
}

const FINANZAMT = "das Finanzamt [Name]";

function ausErklaerung(e: VerspaeteteErklaerung, f: Erklaerungsfolge, zahlungen: readonly SpaeteZahlung[], heute: Tag, zins: string): Vorlage[] {
  const fuer = `${f.bezeichnung} ${f.jahr}`;
  const b = e.bescheid;
  const passt = (art: Vorlagenart, bis: Tag | null, text: string, hinweis: string | null = null): Vorlage => ({ art, titel: VORLAGEN[art], fuer, bis, hinweis, text, grund: null });
  const nicht = (art: Vorlagenart, grund: string): Vorlage => ({ art, titel: VORLAGEN[art], fuer, bis: null, hinweis: null, text: null, grund });
  const vom = b ? `${fuer} vom ${tagAlsText(b.bescheiddatum)}` : "";

  const einspruch = (): Vorlage => {
    if (!b || !f.einspruch) return nicht("einspruch", "Es gibt noch keinen Bescheid.");
    if (b.einspruchAm !== null) return nicht("einspruch", "Ein Einspruch ist schon eingegangen.");
    if (f.einspruch.vorbei) return nicht("einspruch", `Die Frist endete am ${tagAlsText(f.einspruch.ende)}. Ein normaler Einspruch hilft dann nicht mehr. Frag sofort eine Steuerberatung oder das Finanzamt.`);
    return passt("einspruch", f.einspruch.ende, brief(FINANZAMT, `Einspruch gegen den Bescheid über ${vom}`, [
      "gegen diesen Bescheid lege ich Einspruch ein.",
      ...(b.geschaetzt ? ["Sie haben die Besteuerungsgrundlagen geschätzt. Die Schätzung stimmt nicht mit meinen tatsächlichen Verhältnissen überein."] : []),
      ...(b.geschaetzt ? [e.eingegangenAm === null ? "[Nur einen Satz stehen lassen: Die Steuererklärung habe ich am [Datum] abgegeben. / Die Steuererklärung reiche ich bis zum [Datum] nach.]" : `Die Steuererklärung ist am ${tagAlsText(e.eingegangenAm)} bei Ihnen eingegangen. Bitte setzen Sie die Steuer danach fest.`] : ["Begründung: [Was im Bescheid falsch ist und was stattdessen richtig wäre]"]),
      ...(f.zuschlag.ergebnis === "keiner" ? [] : ["[Nur wenn du auch gegen einen Verspätungszuschlag im selben Bescheid vorgehen willst: Der Einspruch richtet sich auch gegen den Verspätungszuschlag, weil ...]"]),
    ]));
  };

  const aussetzung = (): Vorlage => {
    if (!b || !f.einspruch) return nicht("aussetzung", "Es gibt noch keinen Bescheid.");
    if (e.steuer === "gewerbesteuermessbetrag") return nicht("aussetzung", "Aus dem Messbetrag ist nichts an das Finanzamt zu zahlen. Für den Bescheid der Gemeinde gibt es hier keine Vorlage.");
    const rechtzeitig = b.einspruchAm !== null && b.einspruchAm <= f.einspruch.ende;
    if (!rechtzeitig && (b.einspruchAm !== null || f.einspruch.vorbei)) return nicht("aussetzung", "Sie setzt einen rechtzeitigen Einspruch voraus. Der fehlt.");
    if (f.faelligAm === null) return nicht("aussetzung", "Nach deinen Angaben ist nichts nachzuzahlen.");
    return passt("aussetzung", f.faelligAm >= heute ? f.faelligAm : null, brief(FINANZAMT, `Antrag auf Aussetzung der Vollziehung, Bescheid über ${vom}`, [
      b.einspruchAm === null ? "gegen diesen Bescheid lege ich mit gesondertem Schreiben vom [Datum] Einspruch ein." : `gegen diesen Bescheid habe ich Einspruch eingelegt. Er ist am ${tagAlsText(b.einspruchAm)} bei Ihnen eingegangen.`,
      "Ich beantrage, die Vollziehung in Höhe von [streitiger Betrag] € auszusetzen, bis über den Einspruch entschieden ist (§ 361 Abs. 2 AO).",
      "Ich habe ernstliche Zweifel, dass der Bescheid rechtmäßig ist: [Was falsch ist, mit Zahlen und Belegen. Bei einer Schätzung: welche Steuer sich aus deiner Erklärung ergibt]",
    ]), `Bleibt der Einspruch ohne Erfolg, kostet die Aussetzung ${zins} Zinsen für jeden vollen Monat (§ 237, § 238 Abs. 1 AO).`);
  };

  const fristverlaengerung = (): Vorlage => {
    if (e.eingegangenAm !== null) return nicht("fristverlaengerung", "Die Erklärung ist schon abgegeben.");
    if (b) return nicht("fristverlaengerung", "Es gibt schon einen Bescheid. Jetzt zählen Einspruch und die fehlende Erklärung.");
    if (f.abgabe === null) return nicht("fristverlaengerung", "Ohne Pflicht zur Abgabe gibt es keine Frist, die verlängert werden muss.");
    const vorbei = heute > f.abgabe.ende;
    const streng = e.fristart === "steuerberatung" || e.fristart === "angeordnet";
    return passt("fristverlaengerung", vorbei ? null : f.abgabe.ende, brief(FINANZAMT, `Antrag auf Fristverlängerung, Steuererklärung ${fuer}`, [
      `die Frist für diese Erklärung ${vorbei ? "endete" : "endet"} am ${tagAlsText(f.abgabe.ende)}. Ich beantrage, sie ${vorbei ? "rückwirkend " : ""}bis zum [Datum] zu verlängern (§ 109 ${streng ? "Abs. 2" : "Abs. 1"} AO).`,
      streng ? "Ich konnte die Frist ohne mein Verschulden nicht einhalten: [Grund, von wann bis wann, mit Nachweis]" : "Grund: [Warum du mehr Zeit brauchst, z. B. Krankheit oder fehlende Unterlagen, mit Nachweis]",
    ]));
  };
  // Stundung und Erlass rechnen mit „zahlungen“. Eine fällige Nachzahlung, die dort fehlt, soll trotzdem auffallen.
  const fehlt = f.faelligAm !== null && !zahlungen.some((z) => z.steuer === e.steuer && werktag(z.faelligAm).ende === f.faelligAm);
  return [einspruch(), aussetzung(), fristverlaengerung(), ...(fehlt ? [nicht("stundung", `Trag die Nachzahlung zuerst unter „zahlungen“ ein, fällig am ${tagAlsText(f.faelligAm ?? heute)}. Dann gibt es den Brief.`)] : [])];
}

/** Zu jeder Art steht im Ergebnis ein Text oder der Grund, warum sie nicht passt. */
export function erstelleVorlagen(d: Verspaetungsdatei, folgen: readonly Erklaerungsfolge[], saeumnisse: readonly Saeumnis[], heute: Tag, zins: string): Vorlage[] {
  const ausZahlungen = d.zahlungen.flatMap((z, i): Vorlage[] => {
    const s = saeumnisse[i];
    if (!s) return [];
    const an = z.steuer === "gewerbesteuer" ? "die Gemeinde [Name, Steueramt]" : FINANZAMT;
    const fuer = `${s.bezeichnung}, fällig am ${tagAlsText(s.faellig.ende)}`;
    const vorlage = (art: Vorlagenart, bis: Tag | null, text: string | null, grund: string | null, hinweis: string | null = null): Vorlage => ({ art, titel: VORLAGEN[art], fuer, bis, hinweis, text, grund });
    return [
      !s.offen ? vorlage("stundung", null, null, "Die Steuer ist schon gezahlt.")
        : z.steuer === "lohnsteuer" ? vorlage("stundung", null, null, "Einbehaltene Lohnsteuer kann nicht gestundet werden (§ 222 Satz 3 und 4 AO).")
        : vorlage("stundung", heute <= s.faellig.ende ? s.faellig.ende : null, brief(an, `Antrag auf Stundung, ${fuer}`, [
          `ich beantrage, ${alsText(z.betrag)} zu stunden (§ 222 AO).`,
          "Die Zahlung auf einmal wäre für mich eine erhebliche Härte: [Warum du jetzt nicht zahlen kannst, mit Einnahmen, Ausgaben, Kontostand und Nachweisen]",
          "Ich kann so zahlen: [Betrag] € im Monat, zum ersten Mal am [Datum]. Die Steuer ist dadurch nicht gefährdet, weil [Grund, z. B. festes Einkommen].",
          "[Nur wenn möglich: Als Sicherheit biete ich an: ...]",
        ]), null, `Eine Stundung kostet in der Regel ${zins} Zinsen für jeden vollen Monat (§ 234, § 238 Abs. 1 AO).`),
      s.betragCent === 0 ? vorlage("erlass", null, null, "Nach dieser Rechnung ist kein Säumniszuschlag entstanden.")
        : vorlage("erlass", null, brief(an, `Antrag auf Erlass von Säumniszuschlägen, ${fuer}`, [
          `zu dieser Steuer sind nach meiner Rechnung Säumniszuschläge von ${alsText(s.betragCent)} entstanden${s.offen ? `, Stand ${tagAlsText(heute)}` : ""}. Ich beantrage, sie zu erlassen (§ 227 AO).`,
          z.gezahltAm === null ? "[Wann du die Steuer zahlst]" : `Die Steuer ist am ${tagAlsText(z.gezahltAm)} bei Ihnen eingegangen.`,
          "Die Zuschläge wären in meinem Fall unbillig: [Was passiert ist, z. B. plötzliche Krankheit oder ein Versehen nach sonst immer pünktlicher Zahlung, mit Nachweis]",
        ]), null),
    ];
  });
  return [...d.erklaerungen.flatMap((e, i) => { const f = folgen[i]; return f ? ausErklaerung(e, f, d.zahlungen, heute, zins) : []; }), ...ausZahlungen];
}
