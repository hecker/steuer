import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { type IncomingMessage, type Server, type ServerResponse, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Tag } from "@steuern/rechenkern";
import type { Stand } from "@steuern/umgebung";
import { tabelle } from "./tabelle.ts";
import { liesBeleg } from "./beleg.ts";
import { fuehrtBuecher, standAus } from "./buecher.ts";
import { ladeBestand } from "./daten.ts";
import { leseFilter } from "./filter.ts";
import type { Html } from "./html.ts";
import { type Rahmen, anteilstausch, gewinn, grenzen, holding, kaputtseite, meldung, naheliegend, offenes, schenkung, startseite, uebersicht, umsatzsteuer } from "./seiten.ts";
import { depotseite } from "./seiten-depot.ts";
import { buecherseite, kontoseite } from "./seiten-buecher.ts";
import { belegseite, buchung, buchungen, herkunftsseite } from "./seiten-buchungen.ts";
import { elster } from "./seiten-elster.ts";
import { fristen, fristenblock, kalender } from "./seiten-fristen.ts";

const NUR_HIER = "127.0.0.1";

/** Kein Skript, nichts Fremdes, keine Einbettung. Die Seiten brauchen nur ihr eigenes Stylesheet, ihr Symbol und Bilder von Belegen. */
const csp = (formular: "'none'" | "'self'"): string => `default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action ${formular}; frame-ancestors 'none'`;

/** Für den Beleg selbst: Er darf nichts laden und nichts ausführen, und er gehört zu keiner Herkunft (sandbox). */
const BELEG_CSP = "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; sandbox";

const KOPFZEILEN: Readonly<Record<string, string>> = {
  "Content-Security-Policy": csp("'none'"),
  "Cache-Control": "no-store",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};

/** Auch ohne Anmeldung abrufbar, für die Seite „Bitte über das Terminal öffnen“ */
const FEST: Readonly<Record<string, { typ: string; inhalt: Buffer }>> = {
  "/stil.css": { typ: "text/css; charset=utf-8", inhalt: readFileSync(new URL("./stil.css", import.meta.url)) },
  "/zeichen.svg": { typ: "image/svg+xml", inhalt: readFileSync(new URL("./zeichen.svg", import.meta.url)) },
};

export interface Einstellungen {
  /** Echter Pfad aus `oeffneOrdner` */
  wurzel: string;
  heute: () => Tag;
  beispiel: boolean;
  /** Steht oben auf jeder Seite */
  hinweis?: string | null;
  stand: Stand;
  /** 0: ein freier Port */
  port: number;
}

export interface Laufend {
  server: Server;
  /** Adresse zum Anmelden im Browser, gilt bis zum Beenden */
  adresse: string;
  /** Wie `adresse`, aber nur einmal gültig. Für den automatischen Start, weil Befehlszeilen für andere Nutzer des Rechners sichtbar sind. */
  einmaladresse: string;
}

const gleich = (a: string, b: string): boolean => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};

interface Antwort {
  status: number;
  inhalt: Html | { typ: string; bytes: Buffer };
  kopf?: Record<string, string>;
}

function seite(einstellungen: Einstellungen, weg: string, suche: URLSearchParams): Antwort {
  const r: Rahmen = { bestand: ladeBestand(einstellungen.wurzel, einstellungen.heute()), beispiel: einstellungen.beispiel, hinweis: einstellungen.hinweis ?? null, stand: einstellungen.stand };
  const gut = (inhalt: Html): Antwort => ({ status: 200, inhalt });
  const fehlt = (text: string): Antwort => ({ status: 404, inhalt: meldung(r, "Nicht gefunden", text) });
  if (weg === "/grenzen") return gut(grenzen(r));
  if (weg === "/fristen") return gut(fristen(r));
  if (weg === "/fristen.ics") {
    const text = kalender(r.bestand);
    if (text === null) return fehlt("Es gibt keine Akten, oder eine davon lässt sich nicht auswerten.");
    return { status: 200, inhalt: { typ: "text/calendar; charset=utf-8", bytes: Buffer.from(text) }, kopf: { "Content-Disposition": 'attachment; filename="steuerfristen.ics"' } };
  }

  if (weg === "/beleg" || weg === "/belegdatei") {
    // Auch dieser Name wird nur verglichen. Geöffnet wird der Pfad, den die App selbst im Ordner gefunden hat.
    const pfad = r.bestand.inhalt.dateien.find((x) => x === suche.get("pfad"));
    if (pfad === undefined) return fehlt("Diese Datei liegt nicht im Ordner.");
    if (weg === "/beleg") return gut(belegseite(r, r.bestand.dateien.find((d) => d.pfad === suche.get("datei")) ?? null, pfad));
    const b = liesBeleg(einstellungen.wurzel, pfad);
    if (b.art !== "bild" && b.art !== "pdf") return fehlt("Diese Datei zeigt die App nicht direkt.");
    return { status: 200, inhalt: b, kopf: { "Content-Security-Policy": BELEG_CSP, "Content-Disposition": `inline; filename="beleg.${b.typ.split("/")[1]}"` } };
  }

  const einzige = r.bestand.dateien.length === 1 && r.bestand.fragenOhneDatei.length === 0 && r.bestand.akten.length === 0 ? r.bestand.dateien[0] : undefined;
  if (weg === "/" && !einzige) return gut(startseite(r, fristenblock(r.bestand)));
  // Der Name aus der Adresse wird nur verglichen, nie geöffnet.
  const d = weg === "/" ? einzige : r.bestand.dateien.find((x) => x.pfad === suche.get("datei"));
  if (!["/", "/datei", "/umsatzsteuer", "/gewinn", "/offen", "/buchungen", "/buchung", "/elster", "/herkunft", "/buecher", "/konto", "/depot", "/tabelle"].includes(weg)) return fehlt("Diese Seite gibt es nicht.");
  if (!d) return fehlt("Diese Datei liegt nicht mehr im Ordner.");
  if (weg === "/tabelle") {
    const t = tabelle(r, d, suche.get("art") ?? "", suche.get("teil") ?? "");
    if (!t) return fehlt("Diese Tabelle gibt es in der Datei nicht.");
    return { status: 200, inhalt: { typ: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", bytes: t.bytes }, kopf: { "Content-Disposition": `attachment; filename="${t.name}"` } };
  }
  if (weg === "/buecher" || weg === "/konto") {
    if (!fuehrtBuecher(d)) return fehlt("Bücher gibt es nur bei GmbH und UG, und erst nach dem Jahr der Gründung.");
    const stand = standAus(d, r.bestand.heute, suche.get("stand"));
    if (stand === undefined) return fehlt("Diesen Stand gibt es in der Datei nicht.");
    const inhalt = weg === "/buecher" ? buecherseite(r, d, stand, suche.get("zeige"), suche.get("blatt")) : kontoseite(r, d, stand, suche.get("konto") ?? "", suche.get("blatt"));
    return inhalt ? gut(inhalt) : fehlt(weg === "/buecher" ? "Diese Ansicht gibt es nicht." : "Dieses Konto hat bis zu diesem Tag weder einen Anfangswert noch Buchungen.");
  }
  if (d.art === "kaputt") return gut(kaputtseite(r, d));
  if (weg === "/depot") {
    const inhalt = d.art === "holding" ? depotseite(r, d, suche) : null;
    return inhalt ? gut(inhalt) : fehlt("Dieses Depot, Wertpapier oder diese Summe gibt es in der Datei nicht.");
  }
  if (d.art === "holding") return gut(holding(r, d));
  if (d.art === "anteilstausch") return gut(anteilstausch(r, d));
  if (d.art === "schenkung") return gut(schenkung(r, d));

  switch (weg) {
    case "/umsatzsteuer":
    case "/elster": {
      const zeitraum = suche.get("zeitraum");
      const z = zeitraum === null ? naheliegend(d.voranmeldungen) : d.voranmeldungen.find((x) => x.zeitraum.schluessel === zeitraum);
      return zeitraum !== null && !z ? fehlt("Diesen Zeitraum gibt es in der Datei nicht.") : gut(weg === "/elster" && z ? elster(r, d, z) : umsatzsteuer(r, d, z));
    }
    case "/gewinn": return gut(gewinn(r, d));
    case "/offen": return gut(offenes(r, d));
    // Nur hier gibt es ein Formular, die Suche. Es darf nur an die App selbst gehen.
    case "/buchungen": return { ...gut(buchungen(r, d, leseFilter(suche), suche.get("blatt"))), kopf: { "Content-Security-Policy": csp("'self'") } };
    case "/herkunft": {
      const inhalt = herkunftsseite(r, d, suche.get("stelle") ?? "", suche.get("blatt"));
      return inhalt ? gut(inhalt) : fehlt("Diese Zahl gibt es in der Datei nicht.");
    }
    case "/buchung": {
      const b = d.nachId.get(suche.get("id") ?? "");
      return b ? gut(buchung(r, d, b)) : fehlt("Diese Buchung steht nicht mehr in der Datei.");
    }
    default: return gut(uebersicht(r, d));
  }
}

export async function starteServer(einstellungen: Einstellungen): Promise<Laufend> {
  const schluessel = randomBytes(32).toString("base64url");
  const sitzung = randomBytes(32).toString("base64url");
  // Cookies gelten je Rechner, nicht je Port. Der zufällige Pfad hält es von anderen Programmen auf 127.0.0.1 fern.
  const pfad = `/${randomBytes(16).toString("base64url")}`;
  let einmal: string | null = randomBytes(32).toString("base64url");
  let host = "";

  const antworte = (res: ServerResponse, status: number, typ: string, inhalt: string | Buffer, mehr: Record<string, string> = {}): void => {
    res.writeHead(status, { ...KOPFZEILEN, "Content-Type": typ, "Content-Length": Buffer.byteLength(inhalt), ...mehr });
    res.end(res.req.method === "HEAD" ? undefined : inhalt);
  };
  const lehneAb = (res: ServerResponse, status: number, text: string): void => antworte(res, status, "text/plain; charset=utf-8", `${text}\n`);

  /** Schutz vor fremden Webseiten, auch wenn deren Name auf diesen Rechner zeigt (DNS-Rebinding). */
  const fremd = ({ headers }: IncomingMessage): boolean =>
    headers.host !== host
    || (headers.origin !== undefined && headers.origin !== `http://${host}`)
    || (headers["sec-fetch-site"] !== undefined && !["none", "same-origin"].includes(String(headers["sec-fetch-site"])));

  const bearbeite = (req: IncomingMessage, res: ServerResponse): void => {
    if (fremd(req)) return lehneAb(res, 403, "Diese Anfrage kommt nicht von der App. Kopiere die Adresse aus dem Terminal und füge sie selbst in den Browser ein.");
    if (req.method !== "GET" && req.method !== "HEAD") return antworte(res, 405, "text/plain; charset=utf-8", "Die App liest nur.\n", { Allow: "GET, HEAD" });
    if (!req.url?.startsWith("/")) return lehneAb(res, 400, "Diese Adresse versteht die App nicht.");
    const { pathname, searchParams } = new URL(`http://${host}${req.url}`);
    const weg = pathname.startsWith(`${pfad}/`) ? pathname.slice(pfad.length) : null;
    const fest = Object.hasOwn(FEST, weg ?? pathname) ? FEST[weg ?? pathname] : undefined;
    if (fest) return antworte(res, 200, fest.typ, fest.inhalt);

    const cookie = `steuern-${host.split(":")[1]}`;
    const versuch = searchParams.get("schluessel");
    if (versuch !== null) {
      const perEinmal = einmal !== null && gleich(versuch, einmal);
      if (perEinmal && req.method === "GET") einmal = null;
      if (perEinmal || gleich(versuch, schluessel)) {
        return antworte(res, 303, "text/plain; charset=utf-8", "", { Location: `${pfad}/`, "Set-Cookie": `${cookie}=${sitzung}; HttpOnly; SameSite=Strict; Path=${pfad}/` });
      }
    }
    const angemeldet = (req.headers.cookie ?? "").split(";").some((c) => gleich(c.trim(), `${cookie}=${sitzung}`));
    if (!angemeldet || weg === null) {
      return antworte(res, 403, "text/html; charset=utf-8", meldung(null, "Bitte über das Terminal öffnen", "Aus Sicherheitsgründen gilt nur die Adresse, die beim Start im Terminal steht. Nach einem Neustart ist es eine neue.").text);
    }
    const { status, inhalt, kopf } = seite(einstellungen, weg, searchParams);
    if ("bytes" in inhalt) antworte(res, status, inhalt.typ, inhalt.bytes, kopf);
    else antworte(res, status, "text/html; charset=utf-8", inhalt.text, kopf);
  };

  const server = createServer((req, res) => {
    try {
      bearbeite(req, res);
    } catch (fehler) {
      // Ins Terminal nur die Art des Fehlers, keine Inhalte aus Dateien.
      console.error(`Unerwarteter Fehler: ${fehler instanceof Error ? fehler.name : "unbekannt"}`);
      if (!res.headersSent) lehneAb(res, 500, "Unerwarteter Fehler. Es gibt kein Ergebnis.");
      else res.destroy();
    }
  });
  await new Promise<void>((gut, schlecht) => {
    server.once("error", schlecht);
    server.listen(einstellungen.port, NUR_HIER, gut);
  });
  host = `${NUR_HIER}:${(server.address() as AddressInfo).port}`;
  return { server, adresse: `http://${host}/?schluessel=${schluessel}`, einmaladresse: `http://${host}/?schluessel=${einmal}` };
}
