#!/usr/bin/env node
/** Einstieg im npm-Paket: ein Befehl für alles. Im Repo sind es die Skripte in package.json. */
if (process.argv[2] === "app") {
  process.argv.splice(2, 1);
  await import("../../app/src/main.ts");
} else if (process.argv[2] === "mcp") {
  process.argv.splice(2, 1);
  await import("../../mcp/src/main.ts");
} else if (process.argv[2] === "abruf") {
  process.argv.splice(2, 1);
  await import("../../abruf/src/main.ts");
} else {
  await import("./main.ts");
}
export {};
