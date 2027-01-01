import { NAME } from './adresse.ts'

export const config = {
  name: NAME,
  /** Leiten mit 301 auf die Adresse um. Eingerichtet in Cloudflare, nicht im Repo. */
  fruehere: ['steuern.dev', 'steuernselbst.de'],
  /** Blendet alle Verweise auf den Quellcode ein. Nur true, solange das Repo öffentlich ist. */
  githubSichtbar: true,
  githubUrl: 'https://github.com/hecker/steuern',
  kontakt: {
    name: 'Jan Hecker',
    /** Für Impressum und Datenschutz */
    vollerName: 'Jan Clemens Hecker',
    ustIdNr: 'DE466083144',
    strasse: 'Kalkarer Str. 47c',
    ort: '47574 Goch',
    email: `kontakt@${NAME}`,
  },
}
