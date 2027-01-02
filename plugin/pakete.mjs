/** Im Plugin gibt es kein node_modules. Hier findet Node die eigenen Pakete „@steuern/…“ direkt in packages. */
import * as modul from "node:module";

// Ältere Node-Versionen kennen das nicht. Die Meldung dazu steht in start.mjs.
modul.registerHooks?.({
  resolve(name, umgebung, weiter) {
    const paket = /^@steuern\/([a-z]+)$/.exec(name)?.[1];
    return paket ? { url: new URL(`../packages/${paket}/src/index.ts`, import.meta.url).href, shortCircuit: true } : weiter(name, umgebung);
  },
});
