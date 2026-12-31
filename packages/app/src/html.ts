/** HTML mit automatischem Schutz: Alles, was eingesetzt wird, ist Text, außer es stammt selbst aus `html`. */
export class Html {
  readonly text: string;

  constructor(text: string) {
    this.text = text;
  }
}

type Einsatz = Html | string | number | null | undefined | false | readonly Einsatz[];

const ERSATZ: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** Steuerzeichen und Zeichen, die die Leserichtung umdrehen. Damit ließe sich ein Betrag anders aussehen lassen. */
const UNSICHTBAR = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

export const alsHtmlText = (text: string): string => text.replace(UNSICHTBAR, "\ufffd").replace(/[&<>"']/g, (z) => ERSATZ[z] ?? "");

function einsetzen(wert: Einsatz): string {
  if (wert === null || wert === undefined || wert === false) return "";
  if (wert instanceof Html) return wert.text;
  if (Array.isArray(wert)) return wert.map(einsetzen).join("");
  return alsHtmlText(String(wert));
}

export function html(teile: TemplateStringsArray, ...werte: readonly Einsatz[]): Html {
  return new Html(teile.reduce((bisher, teil, i) => bisher + einsetzen(werte[i - 1]) + teil));
}
