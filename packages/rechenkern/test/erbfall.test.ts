import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ERBFALL_AUSSCHLUESSE, type Erbfallergebnis, type Erbfallschritt, berechneErbfall, umfang } from "../src/index.ts";
import { bricht } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const HEUTE = "2027-01-01";
const ausschluss = Object.fromEntries(Object.keys(ERBFALL_AUSSCHLUESSE).map((k) => [k, false]));
const LEER: Felder = { immobilie: "keine", betrieb: "keiner", depot: false, gmbhAnteile: "keine", auslandsvermoegen: false, schuldenHoeher: false, unversteuert: "nein" };
const GRUND: Felder = {
  format: "steuern-erbfall/1", verstorben: "Otto Test (erfunden)", erbe: "Ida Test (erfunden)", todestag: "2026-11-13", kenntnis: "2026-11-13", berufung: "gesetz",
  testamentZuHause: false, letzterWohnsitz: "inland", erbeBeiFristbeginn: "inland", entscheidung: "offen", ehepartner: "keiner", miterben: false,
  nachlass: LEER, steuererklaerungen: [{ jahr: 2025, stand: "abgegeben" }, { jahr: 2026, stand: "abgegeben" }], ausschluss,
};
const rechne = (rest: Felder = {}, heute = HEUTE): Erbfallergebnis => berechneErbfall(JSON.stringify({ ...GRUND, ...rest }), heute);
const nachlass = (rest: Felder): Felder => ({ nachlass: { ...LEER, ...rest } });
const schritt = (e: Erbfallergebnis, id: string): Erbfallschritt => e.schritte.find((s) => s.id === id) ?? assert.fail(`${id} fehlt`);
const frist = (e: Erbfallergebnis, id: string): string | null => schritt(e, id).frist;
const ids = (e: Erbfallergebnis): string[] => e.schritte.map((s) => s.id);
/** Todesfall und Kenntnis am selben Tag, die zwei nötigen Jahre abgegeben */
const am = (tag: string, rest: Felder = {}): Felder => {
  const jahr = Number(tag.slice(0, 4));
  return { todestag: tag, kenntnis: tag, steuererklaerungen: [jahr - 1, jahr].map((j) => ({ jahr: j, stand: "abgegeben" })), ...rest };
};

test("Ausschlagen: sechs Wochen, Weihnachten und Wochenende", () => {
  // 13.11.2026 + 42 Tage = Freitag, 25.12.2026. 26.12. Feiertag und Samstag, 27.12. Sonntag, also Montag, 28.12.2026
  const e = rechne({}, "2026-12-01");
  assert.equal(frist(e, "ausschlagen"), "2026-12-28");
  assert.match(schritt(e, "ausschlagen").fristText ?? "", /6 Wochen ab 13\.11\.2026.*25\.12\.2026 ist kein Werktag.*§ 193 BGB/);
  assert.equal(frist(rechne(am("2026-10-12"), "2026-10-20"), "ausschlagen"), "2026-11-23"); // Montag + 42 = Montag
  // 12.02.2027 + 42 = Karfreitag, 26.03.2027. Ostermontag ist der 29.03., also Dienstag, 30.03.2027
  assert.equal(frist(rechne(am("2027-02-12"), "2027-02-20"), "ausschlagen"), "2027-03-30");
});

test("Ausschlagen: letzter Tag zählt noch, einen Tag später ist die Frist vorbei", () => {
  const letzter = rechne({}, "2026-12-28");
  assert.deepEqual([letzter.warnung, schritt(letzter, "ausschlagen").vorbei], [null, false]);
  const danach = rechne({}, "2026-12-29");
  assert.equal(schritt(danach, "ausschlagen").vorbei, true);
  assert.match(danach.warnung ?? "", /am 28\.12\.2026 zu Ende.*angenommen \(§ 1943 BGB\)/);
  assert.match(schritt(danach, "ausschlagen").tun, /Notariat oder Anwalt.*anfechten/);
});

test("Ausschlagen mit Testament: nicht vor der Bekanntgabe durch das Gericht", () => {
  const testament = (bekanntgabe: string | null, rest: Felder = {}): Erbfallergebnis => rechne({ berufung: "testament", bekanntgabe, ...rest });
  assert.equal(frist(testament("2026-12-18"), "ausschlagen"), "2027-01-29"); // 18.12. + 42 Tage
  // Weiß der Erbe erst später davon, zählt der spätere Tag: 21.12.2026 + 42 = 01.02.2027
  assert.equal(frist(testament("2026-12-18", { kenntnis: "2026-12-21" }), "ausschlagen"), "2027-02-01");
  const wartet = testament(null);
  assert.deepEqual([schritt(wartet, "ausschlagen").wann, frist(wartet, "ausschlagen")], ["wartet", null]);
  assert.equal(wartet.warnung, null);
});

test("Ausschlagen mit Auslandsbezug: sechs Monate, auch am kürzeren Monatsende", () => {
  // 13.11.2026 + 6 Monate = Donnerstag, 13.05.2027
  const himmelfahrt = "2027-05-06"; // Ostern 28.03.2027 + 39 Tage
  assert.equal(frist(rechne({ letzterWohnsitz: "nur-ausland" }), "ausschlagen"), "2027-05-13");
  assert.equal(frist(rechne({ erbeBeiFristbeginn: "ausland" }), "ausschlagen"), "2027-05-13");
  // 06.11.2026 + 6 Monate = Christi Himmelfahrt, also Freitag, 07.05.2027
  const e = rechne({ ...am("2026-11-06"), erbeBeiFristbeginn: "ausland" });
  assert.match(schritt(e, "ausschlagen").fristText ?? "", new RegExp(himmelfahrt.split("-").reverse().join("\\.")));
  assert.equal(frist(e, "ausschlagen"), "2027-05-07");
  // 31.08.2026 + 6 Monate: Den 31.02. gibt es nicht, also Sonntag, 28.02.2027, und damit Montag, 01.03.2027
  assert.equal(frist(rechne({ ...am("2026-08-31"), erbeBeiFristbeginn: "ausland" }), "ausschlagen"), "2027-03-01");
  // Nur im Urlaub: der frühere Tag, und die Frage bleibt offen
  const urlaub = rechne({ erbeBeiFristbeginn: "kurz-ausland" }, "2026-12-01");
  assert.equal(frist(urlaub, "ausschlagen"), "2026-12-28");
  assert.match(urlaub.offeneRechtsfragen.join(" "), /nur kurz im Ausland/);
});

test("Ausschlagen: unklarer Grund rechnet ab dem frühesten Tag, Landesfeiertag nur als Hinweis", () => {
  const unklar = rechne({ berufung: "unklar" }, "2026-12-01");
  assert.equal(frist(unklar, "ausschlagen"), "2026-12-28");
  assert.match(unklar.hinweise.join(" "), /noch unklar/);
  // 25.11.2026 + 42 Tage = Mittwoch, 06.01.2027, Heilige Drei Könige
  const koenige = rechne(am("2026-11-25"));
  assert.equal(frist(koenige, "ausschlagen"), "2027-01-06");
  assert.match(koenige.hinweise.join(" "), /06\.01\.2027 ist in einzelnen Ländern Feiertag/);
});

test("Ausgeschlagen: rechtzeitig bleibt nichts, zu spät bricht ab", () => {
  const aus = (ausgeschlagenAm: string, rest: Felder = {}): Erbfallergebnis => rechne({ entscheidung: "ausgeschlagen", ausgeschlagenAm, ...rest });
  assert.deepEqual(aus("2026-12-28").schritte, []);
  assert.match(aus("2026-12-28").hinweise.join(" "), /§ 1953 BGB/);
  bricht(() => aus("2026-12-29"), /zu spät.*28\.12\.2026[\s\S]*Notariat/);
  assert.deepEqual(aus("2026-12-29", { berufung: "testament", bekanntgabe: null }).schritte, []); // Die Frist lief noch nicht (§ 1946 BGB).
  assert.deepEqual(ids(aus("2026-12-01", { testamentZuHause: true })), ["testament-abgeben"]);
  const ohne = { ...GRUND, entscheidung: "ausgeschlagen", ausgeschlagenAm: "2026-12-01" } as Felder;
  delete ohne["nachlass"]; delete ohne["steuererklaerungen"];
  assert.deepEqual(berechneErbfall(JSON.stringify(ohne), HEUTE).schritte, []);
});

test("Anzeige beim Finanzamt: drei Monate, Ausnahme mit eröffnetem Testament und ihre Grenzen", () => {
  // 13.11.2026 + 3 Monate = Samstag, 13.02.2027, also Montag, 15.02.2027
  assert.equal(frist(rechne(), "erbschaft-anzeigen"), "2027-02-15");
  const titel = (rest: Felder, bekanntgabe: string | null = "2026-12-18"): string => schritt(rechne({ berufung: "testament", bekanntgabe, ...nachlass(rest) }), "erbschaft-anzeigen").titel;
  assert.match(titel({}), /^Prüfen, ob/);
  assert.match(titel({ depot: true }), /^Prüfen, ob/);
  assert.match(titel({}, null), /^Das Erbe beim Finanzamt anzeigen/);
  for (const rest of [{ immobilie: "nicht-vermietet" }, { betrieb: "freiberuflich", kleinunternehmer: true }, { gmbhAnteile: "ja" }, { auslandsvermoegen: true }]) {
    assert.match(titel(rest), /^Das Erbe beim Finanzamt anzeigen/, JSON.stringify(rest));
  }
  // Nur ohne Immobilie, Betrieb und GmbH-Anteile rechnet „schenkung“ weiter.
  assert.match(schritt(rechne(), "erbschaft-anzeigen").tun, /pnpm steuern schenkung/);
  assert.doesNotMatch(schritt(rechne(nachlass({ gmbhAnteile: "ja" })), "erbschaft-anzeigen").tun, /pnpm steuern schenkung/);
});

test("Letzte Steuererklärung: Pflicht, freiwillig, unklar und alte Jahre", () => {
  const e = rechne({ steuererklaerungen: [{ jahr: 2023, stand: "offen", pflicht: "ja" }, { jahr: 2024, stand: "offen", pflicht: "nein" }, { jahr: 2025, stand: "offen", pflicht: "unklar" }, { jahr: 2026, stand: "offen", pflicht: "ja" }], ehepartner: "erbe" });
  assert.equal(frist(e, "steuererklaerung-2026"), "2027-08-02"); // 31.07.2027 ist ein Samstag
  assert.deepEqual([frist(e, "steuererklaerung-2025"), schritt(e, "steuererklaerung-2025").vorbei], ["2026-07-31", true]); // Freitag
  assert.match(schritt(e, "steuererklaerung-2025").tun, /^Ob sie Pflicht ist, steht noch nicht fest/);
  assert.equal(frist(e, "steuererklaerung-2024"), "2028-12-31"); // vier Jahre ab Ende 2024, nicht verschoben
  assert.deepEqual([schritt(e, "steuererklaerung-2023").wann, frist(e, "steuererklaerung-2023")], ["sofort", null]);
  // Gemeinsam mit dem Ehepartner nur im Todesjahr
  assert.match(schritt(e, "steuererklaerung-2026").tun, /gemeinsame Erklärung möglich/);
  assert.doesNotMatch(schritt(e, "steuererklaerung-2025").tun, /gemeinsame Erklärung möglich/);
  assert.match(e.hinweise.join(" "), /Für 2027 .*§ 32a Abs\. 6/);
});

test("Erbengemeinschaft: gemeinsame Erklärung für das Todesjahr und jedes beendete Jahr bis zur Teilung", () => {
  const e = (rest: Felder, heute = HEUTE, n: Felder = { immobilie: "vermietet" }): string[] => ids(rechne({ miterben: true, geteiltAm: null, ...nachlass(n), ...rest }, heute)).filter((id) => id.startsWith("feststellung"));
  assert.deepEqual(e({}), ["feststellung-2026"]);
  assert.deepEqual(e({}, "2027-12-31"), ["feststellung-2026"]);
  assert.deepEqual(e({}, "2028-01-01"), ["feststellung-2026", "feststellung-2027"]);
  assert.deepEqual(e({ geteiltAm: "2026-12-20", entscheidung: "angenommen" }, "2028-01-01"), ["feststellung-2026"]);
  assert.deepEqual(e({}, HEUTE, { betrieb: "gewerbe", handelsgeschaeft: false, kleinunternehmer: true }), ["feststellung-2026"]);
  assert.deepEqual(e({}, HEUTE, { immobilie: "nicht-vermietet", depot: true }), []);
  const lang = rechne({ miterben: true, geteiltAm: null, ...nachlass({ immobilie: "vermietet" }) }, "2029-02-01");
  assert.deepEqual([frist(lang, "feststellung-2026"), frist(lang, "feststellung-2027")], ["2027-08-02", "2028-07-31"]);
  assert.match(lang.hinweise.join(" "), /ab 2028 rechnet das Programm noch keine Frist/);
  // Sechs Monate ab 13.11.2026
  assert.match(lang.hinweise.join(" "), /bis 13\.05\.2027 verbindlich/);
});

test("Geerbter Betrieb: Meldung, Umsatzsteuer und Handelsgeschäft", () => {
  const gewerbe = nachlass({ betrieb: "gewerbe", handelsgeschaeft: true, kleinunternehmer: false });
  // 13.11. + 1 Monat = Sonntag, 13.12.2026, also Montag. Handelsgeschäft: Samstag, 13.02.2027, nicht verschoben
  const e = rechne(gewerbe);
  assert.deepEqual(["betrieb-melden", "umsatzsteuer-verstorben", "handelsgeschaeft"].map((id) => frist(e, id)), ["2026-12-14", "2026-12-14", "2027-02-13"]);
  assert.equal(e.offeneRechtsfragen.length, 3);
  const ust = (tag: string, heute: string): string | null => frist(rechne({ ...am(tag), ...gewerbe }, heute), "umsatzsteuer-verstorben");
  assert.equal(ust("2027-02-28", "2027-03-01"), "2027-03-31"); // Der Monat läuft vom 01.03. bis 31.03.
  assert.equal(ust("2026-01-30", HEUTE), "2026-03-02"); // ab 31.01., Ende Samstag, 28.02., also Montag
  assert.equal(ust("2026-12-30", HEUTE), "2027-02-01"); // ab 31.12. bis 30.01.2027, Samstag, also Montag
  assert.equal(ust("2026-12-31", HEUTE), "2027-08-02"); // ganzes Jahr, also sieben Monate
  const frei = ids(rechne(nachlass({ betrieb: "freiberuflich", kleinunternehmer: true })));
  assert.ok(frei.includes("betrieb-melden") && !frei.includes("umsatzsteuer-verstorben") && !frei.includes("handelsgeschaeft"));
});

test("Immobilie, Depot, Anteile, Schulden und unversteuertes Geld", () => {
  const e = rechne({ testamentZuHause: true, ...nachlass({ immobilie: "vermietet", depot: true, gmbhAnteile: "eingebracht", schuldenHoeher: true, unversteuert: "falsch-erklaert" }) });
  assert.equal(frist(e, "grundbuch"), "2028-11-13");
  assert.deepEqual(ids(e).slice(0, 4).sort(), ["gesellschafterliste", "nacherklaeren", "schulden", "testament-abgeben"]);
  assert.ok(ids(e).includes("depot") && ids(e).includes("sperrfrist") && ids(e).includes("vermietung"));
  assert.match(schritt(e, "nacherklaeren").tun, /unverzüglich[\s\S]*Anwalt/);
  assert.ok(schritt(e, "nacherklaeren").grundlage.includes("§ 153 AO"));
  // Ohne abgegebene Erklärung gibt es nichts zu berichtigen, sie ist nachzuholen.
  const nie = schritt(rechne(nachlass({ unversteuert: "nie-erklaert" })), "nacherklaeren");
  assert.ok(!nie.grundlage.includes("§ 153 AO") && nie.grundlage.includes("§ 149 AO"));
});

test("Reihenfolge und erledigte Schritte", () => {
  const rest = nachlass({ immobilie: "nicht-vermietet", depot: true, schuldenHoeher: true });
  assert.deepEqual(ids(rechne({ entscheidung: "angenommen", ...rest })), ["schulden", "erbschaft-anzeigen", "grundbuch", "depot"]);
  const e = rechne({ entscheidung: "angenommen", ...rest, erledigt: ["depot", "schulden"] });
  assert.deepEqual([ids(e), e.erledigt.map((s) => s.id)], [["erbschaft-anzeigen", "grundbuch"], ["schulden", "depot"]]);
  bricht(() => rechne({ erledigt: ["betrieb-melden"] }), /gibt es hier nicht. Möglich: erbschaft-anzeigen/);
  bricht(() => rechne({ erledigt: ["ausschlagen"] }), /„entscheidung“/);
});

test("Jeder Ausschluss bricht ab und erinnert an die Fristen", () => {
  for (const [frage, [text]] of Object.entries(ERBFALL_AUSSCHLUESSE)) {
    bricht(() => rechne({ ausschluss: { ...ausschluss, [frage]: true } }), /Die Fristen laufen trotzdem/);
    assert.ok(umfang().find((u) => u.titel.startsWith("Erbfall"))?.ausschluesse.includes(text), frage);
  }
  const { keinErbe: _, ...ohne } = ausschluss;
  bricht(() => rechne({ ausschluss: ohne }), /keinErbe/);
});

test("Falsche und widersprüchliche Angaben", () => {
  bricht(() => rechne(am("2024-12-30")), /2024 wird nicht unterstützt/);
  bricht(() => rechne({ kenntnis: "2026-11-12" }), /vor dem Todestag/);
  bricht(() => rechne({ kenntnis: "2027-01-02" }), /Zukunft/);
  bricht(() => rechne({ bekanntgabe: "2026-12-01" }), /nur bei „testament“/);
  bricht(() => rechne({ berufung: "testament" }), /„bekanntgabe“ fehlt/);
  bricht(() => rechne({ berufung: "testament", bekanntgabe: "2026-12-01", testamentZuHause: true }), /passen nicht zusammen/);
  bricht(() => rechne({ steuererklaerungen: [{ jahr: 2026, stand: "abgegeben" }] }), /fehlt 2025/);
  bricht(() => rechne({ miterben: true, geteiltAm: "2026-12-01" }), /schon verteilt/);
  bricht(() => rechne({ geteiltAm: null }), /nur mit Miterben/);
  bricht(() => rechne(nachlass({ handelsgeschaeft: true })), /nur bei einem Gewerbe/);
  bricht(() => rechne({ unbekannt: 1 }), /„unbekannt“ gibt es hier nicht/);
});

test("Beispiel: Ergebnis wie in beispiel/README.md", () => {
  const e = berechneErbfall(readFileSync(new URL("../../../beispiel/erbfall-2026.json", import.meta.url), "utf8"), HEUTE);
  assert.deepEqual(e.schritte.filter((s) => s.frist !== null).map((s) => [s.id, s.frist]), [
    ["ausschlagen", "2027-01-29"], ["erbschaft-anzeigen", "2027-03-01"], ["steuererklaerung-2026", "2027-08-02"], ["feststellung-2026", "2027-08-02"], ["grundbuch", "2028-11-28"],
  ]);
});
