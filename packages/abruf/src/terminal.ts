/** Liest eine Zeile, ohne sie zu zeigen. Ohne echtes Terminal gibt es null: Dann sitzt dort ein Programm und kein Mensch. */
export async function frageVerdeckt(text: string): Promise<string | null> {
  const { stdin, stderr } = process;
  if (!stdin.isTTY || !stderr.isTTY) return null;
  // Erst das Echo abschalten, dann fragen: Sonst stünde ein sofort eingefügter Schlüssel sichtbar im Terminal.
  stdin.setRawMode(true);
  stderr.write(text);
  stdin.setEncoding("utf8");
  stdin.resume();
  try {
    return await new Promise<string>((fertig) => {
      let zeile = "";
      const lies = (stueck: string): void => {
        for (const z of stueck) {
          if (z === "\u0003") { // Strg+C kommt im Rohmodus als Zeichen an.
            stdin.setRawMode(false);
            process.exit(130);
          }
          if (z === "\r" || z === "\n") {
            stdin.off("data", lies);
            fertig(zeile);
            return;
          }
          if (z === "\u007f" || z === "\b") zeile = zeile.slice(0, -1);
          else zeile += z;
        }
      };
      stdin.on("data", lies);
    });
  } finally {
    stdin.setRawMode(false);
    stdin.pause();
    stderr.write("\n");
  }
}
