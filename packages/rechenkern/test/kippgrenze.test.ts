import assert from "node:assert/strict";
import { test } from "node:test";
import { kippabschnitte } from "../src/index.ts";

const B = { von: 0, bis: 1000, schritt: 1, abstand: 50 };

test("Kippgrenze: genau der erste Wert, ab dem ein anderer Weg vorn liegt", () => {
  assert.deepEqual(kippabschnitte(B, (x) => (x < 337 ? "a" : x < 800 ? "b" : "c")), [{ ab: 0, vorn: "a" }, { ab: 337, vorn: "b" }, { ab: 800, vorn: "c" }]);
  assert.deepEqual(kippabschnitte(B, () => "a"), [{ ab: 0, vorn: "a" }]);
  // Wechsel gleich nach dem Anfang und erst beim letzten Wert
  assert.deepEqual(kippabschnitte(B, (x) => (x < 1 ? "a" : x < 1000 ? "b" : "a")), [{ ab: 0, vorn: "a" }, { ab: 1, vorn: "b" }, { ab: 1000, vorn: "a" }]);
  // Zwei Wechsel im selben Abstand
  assert.deepEqual(kippabschnitte(B, (x) => (x < 110 ? "a" : x < 130 ? "b" : "c")), [{ ab: 0, vorn: "a" }, { ab: 110, vorn: "b" }, { ab: 130, vorn: "c" }]);
});

test("Kippgrenze: Springt es nah an der Grenze hin und her, zählt der letzte Wechsel", () => {
  assert.deepEqual(kippabschnitte(B, (x) => (x < 320 || x === 325 || x === 331 ? "a" : "b")), [{ ab: 0, vorn: "a" }, { ab: 332, vorn: "b" }]);
  // Auch über die Stelle hinweg, an der grob gesucht wird: bei 350 schon b, von 352 bis 405 noch einmal a
  assert.deepEqual(kippabschnitte(B, (x) => (x < 349 || (x >= 352 && x < 405) ? "a" : "b")), [{ ab: 0, vorn: "a" }, { ab: 405, vorn: "b" }]);
});

test("Kippgrenze: Ein Bereich, der nicht aufgeht, bricht ab", () => {
  for (const falsch of [{ schritt: 0 }, { abstand: 0 }, { schritt: 3 }, { bis: 0 }, { bis: 10.5 }]) assert.throws(() => kippabschnitte({ ...B, ...falsch }, () => "a"), /Kippgrenze/);
});
