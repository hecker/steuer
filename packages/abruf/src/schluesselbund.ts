/**
 * Zugangsdaten liegen im Schlüsselbund des Systems. Gesprochen wird mit ihm über die Programme des Systems.
 * Der Schlüssel geht dabei nur über die Standardeingabe: In den Angaben eines Befehls könnten ihn andere Programme sehen.
 */
import { spawnSync } from "node:child_process";
import { SteuernFehler } from "@steuern/rechenkern";

export interface Schluesselbund {
  lies: (dienst: string) => string | null;
  schreibe: (dienst: string, schluessel: string) => void;
  /** false: Es war keiner da */
  loesche: (dienst: string) => boolean;
}

export interface Lauf {
  /** null: Das Programm gibt es nicht */
  code: number | null;
  ausgabe: string;
}
export type Rufe = (programm: string, args: readonly string[], eingabe: string) => Lauf;

const rufeWirklich: Rufe = (programm, args, eingabe) => {
  const { status, stdout, error } = spawnSync(programm, args, { input: eingabe, encoding: "utf8", windowsHide: true, timeout: 120_000 });
  return { code: error ? null : status, ausgabe: stdout ?? "" };
};

const KONTO = "steuern";
/** Der alte Name der Website bleibt: Unter einem neuen wären gespeicherte Schlüssel nicht mehr zu finden. */
const name = (dienst: string): string => `steuern.dev ${dienst}`;
/** Nur Zeichen, die in keinem der Programme eine Bedeutung haben. */
export const ERLAUBTER_SCHLUESSEL = /^[A-Za-z0-9._:-]{8,400}$/;

/** Windows hat kein Programm, das einen Eintrag vorlesen kann. Deshalb ruft PowerShell die Anmeldeinformationsverwaltung direkt auf. */
const WINDOWS = `$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Bund {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  struct Eintrag { public uint Flags; public uint Type; public string TargetName; public string Comment; public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten; public uint Size; public IntPtr Blob; public uint Persist; public uint AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName; }
  [DllImport("advapi32.dll", EntryPoint="CredWriteW", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool CredWrite(ref Eintrag e, uint flags);
  [DllImport("advapi32.dll", EntryPoint="CredReadW", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool CredRead(string ziel, uint art, uint flags, out IntPtr zeiger);
  [DllImport("advapi32.dll", EntryPoint="CredDeleteW", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool CredDelete(string ziel, uint art, uint flags);
  [DllImport("advapi32.dll")] static extern void CredFree(IntPtr zeiger);
  static int Fehler() { return Marshal.GetLastWin32Error() == 1168 ? 44 : 1; }
  public static int Schreibe(string ziel, string wert) {
    IntPtr blob = Marshal.StringToCoTaskMemUni(wert);
    try {
      Eintrag e = new Eintrag();
      e.Type = 1; e.TargetName = ziel; e.Blob = blob; e.Size = (uint)(wert.Length * 2); e.Persist = 2; e.UserName = "${KONTO}";
      return CredWrite(ref e, 0) ? 0 : 1;
    } finally { Marshal.ZeroFreeCoTaskMemUnicode(blob); }
  }
  public static int Lies(string ziel) {
    IntPtr zeiger;
    if (!CredRead(ziel, 1, 0, out zeiger)) return Fehler();
    try {
      Eintrag e = (Eintrag)Marshal.PtrToStructure(zeiger, typeof(Eintrag));
      Console.Out.Write(Marshal.PtrToStringUni(e.Blob, (int)(e.Size / 2)));
      return 0;
    } finally { CredFree(zeiger); }
  }
  public static int Loesche(string ziel) { return CredDelete(ziel, 1, 0) ? 0 : Fehler(); }
}
'@
`;
const windows = (befehl: string): string[] => ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(`${WINDOWS}exit ${befehl}`, "utf16le").toString("base64")];

const SYSTEME: Partial<Record<NodeJS.Platform, {
  programm: string;
  lies: (n: string) => string[];
  schreibe: (n: string, schluessel: string) => { args: string[]; eingabe: string };
  loesche: (n: string) => string[];
  /** Mit diesem Ende sagt das Programm: Den Eintrag gibt es nicht. */
  fehlt: (lauf: Lauf) => boolean;
  hilfe: string;
}>> = {
  darwin: {
    programm: "/usr/bin/security",
    lies: (n) => ["find-generic-password", "-a", KONTO, "-s", n, "-w"],
    schreibe: (n, schluessel) => ({ args: ["-i"], eingabe: `add-generic-password -U -a ${KONTO} -s "${n}" -w ${schluessel}\n` }),
    loesche: (n) => ["delete-generic-password", "-a", KONTO, "-s", n],
    fehlt: ({ code }) => code === 44,
    hilfe: "Ist der Schlüsselbund gesperrt? Öffne die App „Schlüsselbundverwaltung“ und entsperre ihn.",
  },
  linux: {
    programm: "secret-tool",
    lies: (n) => ["lookup", "service", n, "account", KONTO],
    schreibe: (n, schluessel) => ({ args: ["store", `--label=${n}`, "service", n, "account", KONTO], eingabe: schluessel }),
    loesche: (n) => ["clear", "service", n, "account", KONTO],
    fehlt: ({ code, ausgabe }) => code === 1 && ausgabe === "",
    hilfe: "Nötig sind das Programm secret-tool (Paket libsecret-tools oder libsecret) und ein entsperrter Schlüsselbund, z. B. von GNOME oder KDE.",
  },
  win32: {
    programm: "powershell.exe",
    lies: (n) => windows(`[Bund]::Lies('${n}')`),
    schreibe: (n, schluessel) => ({ args: windows(`[Bund]::Schreibe('${n}', [Console]::In.ReadLine())`), eingabe: `${schluessel}\n` }),
    loesche: (n) => windows(`[Bund]::Loesche('${n}')`),
    fehlt: ({ code }) => code === 44,
    hilfe: "Nötig sind Windows PowerShell und die Anmeldeinformationsverwaltung.",
  },
};

export function schluesselbund(plattform: NodeJS.Platform = process.platform, rufe: Rufe = rufeWirklich): Schluesselbund {
  const system = SYSTEME[plattform];
  if (!system) throw new SteuernFehler("Auf diesem System kennt das Programm keinen Schlüsselbund. Es geht mit macOS, Windows und Linux.");
  const fehler = (): SteuernFehler => new SteuernFehler(`Der Schlüsselbund lässt sich nicht öffnen. ${system.hilfe}`);
  const lies = (dienst: string): string | null => {
    const lauf = rufe(system.programm, system.lies(name(dienst)), "");
    if (lauf.code === 0) return lauf.ausgabe.replace(/\r?\n$/, "") || null;
    if (lauf.code !== null && system.fehlt(lauf)) return null;
    throw fehler();
  };
  return {
    lies,
    schreibe: (dienst, schluessel) => {
      if (!ERLAUBTER_SCHLUESSEL.test(schluessel)) throw new SteuernFehler("Der Schlüssel enthält Zeichen, die dort nicht vorkommen, oder ist zu kurz oder zu lang. Es ist nichts gespeichert.");
      const { args, eingabe } = system.schreibe(name(dienst), schluessel);
      if (rufe(system.programm, args, eingabe).code !== 0 || lies(dienst) !== schluessel) throw fehler();
    },
    loesche: (dienst) => {
      if (lies(dienst) === null) return false;
      if (rufe(system.programm, system.loesche(name(dienst)), "").code !== 0 || lies(dienst) !== null) throw fehler();
      return true;
    },
  };
}
