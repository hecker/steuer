/** Abbruch mit einer oder mehreren verständlichen Meldungen. Es gibt dann kein Ergebnis. */
export class SteuernFehler extends Error {
  readonly meldungen: readonly string[];

  constructor(meldungen: string | readonly string[]) {
    const liste = typeof meldungen === "string" ? [meldungen] : meldungen;
    super(liste.join("\n"));
    this.name = "SteuernFehler";
    this.meldungen = liste;
  }
}
