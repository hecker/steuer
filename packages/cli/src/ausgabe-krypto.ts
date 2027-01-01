import { type Kryptoabgang, type Kryptoergebnis, type Kryptotopf, type Kryptozufluss, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const ART: Record<Kryptoabgang["art"], string> = { verkauf: "Verkauf", tausch: "Tausch", zahlung: "Zahlung", gebuehr: "Gebühr" };
const QUELLE: Record<Kryptozufluss["quelle"], string> = { staking: "Staking", lending: "Lending", "airdrop-mit-leistung": "Airdrop" };
const METHODE = { fifo: "zuerst gekauft, zuerst verkauft (FiFo)", durchschnitt: "Durchschnittspreis, Haltefrist nach FiFo" } as const;

function topf(titel: string, ausDatei: string, t: Kryptotopf): string[] {
  const ergebnis = t.verlustCent > 0 ? `Nichts zu versteuern, Verlust ${alsText(t.verlustCent)}.`
    : t.zuVersteuernCent > 0 ? `Zu versteuern: ${alsText(t.zuVersteuernCent)}. Die Freigrenze von ${alsText(t.freigrenzeCent)} ist erreicht, deshalb zählt alles.`
    : `Steuerfrei: Der Betrag liegt unter der Freigrenze von ${alsText(t.freigrenzeCent)}.`;
  return ["", titel, ...tabelle(["", ""], [[ausDatei, alsText(t.ausDateiCent)], ["aus anderen Quellen, laut Angabe", alsText(t.andereCent)], ["zusammen", alsText(t.gesamtCent)]], [1]).slice(1), ergebnis];
}

export function kryptoText(k: Kryptoergebnis): string {
  return [
    `Krypto privat ${k.jahr}: ${k.name}`,
    `Reihenfolge je Wallet: ${METHODE[k.methode]}`,
    ...(k.abgaenge.length === 0 ? [] : ["", ...tabelle(
      ["Am", "Art", "Menge", "Gekauft", "Steuerfrei ab", "Erlös", "Kosten", "Gebühren", "Gewinn", ""],
      k.abgaenge.map((a) => [tagAlsText(a.am), ART[a.art], `${a.menge} ${a.wert}`, tagAlsText(a.angeschafft), tagAlsText(a.steuerfreiAb), alsText(a.erloesCent), alsText(a.anschaffungskostenCent), alsText(a.werbungskostenCent), alsText(a.gewinnCent), a.steuerbar ? "zählt" : "Frist vorbei"]),
      [2, 5, 6, 7, 8],
    )]),
    ...topf("Verkäufe und Tausch (§ 23 EStG)", "Gewinn innerhalb der Haltefrist", k.veraeusserungen),
    ...(k.abgaenge.some((a) => !a.steuerbar) ? [`Nach Ablauf der Haltefrist: ${alsText(k.nichtSteuerbarCent)}. Das zählt nicht, auch ein Verlust nicht.`] : []),
    ...(k.zufluesse.length === 0 ? [] : ["", ...tabelle(["Am", "Zufluss", "Menge", "Wert"], k.zufluesse.map((z) => [tagAlsText(z.am), QUELLE[z.quelle], `${z.menge} ${z.wert}`, alsText(z.marktwertCent)]), [2, 3])]),
    ...topf("Staking, Lending, Airdrops (§ 22 Nr. 3 EStG)", `Zuflüsse minus Werbungskosten von ${alsText(k.werbungskostenZufluesseCent)}`, k.leistungen),
    ...(k.bestand.length === 0 ? [] : ["", `Bestand nach den Bewegungen bis 31.12.${k.jahr}. Vergleich ihn mit deinen Wallets.`, ...tabelle(
      ["Wallet", "Menge", "Gekauft", "Steuerfrei ab"],
      k.bestand.flatMap((b) => b.teile.map((t) => [b.wallet, `${t.menge} ${b.wert}`, tagAlsText(t.angeschafft), tagAlsText(t.steuerfreiAb)])), [1],
    )]),
    ...liste("Offen:", k.offen),
    ...liste("Hinweise:", k.hinweise),
    ...liste("Quellen:", k.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(k.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
