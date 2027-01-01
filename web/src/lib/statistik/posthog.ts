/**
 * PostHog, geladen nur nach einem Ja. Alle Teile kommen aus dem Paket und damit vom eigenen Server in fester Version,
 * nachgeladen wird kein Skript.
 */
import 'posthog-js/dist/lazy-recorder'
import 'posthog-js/dist/web-vitals'
import 'posthog-js/dist/exception-autocapture'
import { AnalyticsExtensions, ErrorTrackingExtensions, SessionReplayExtensions } from 'posthog-js/dist/extension-bundles'
import posthog from 'posthog-js/dist/module.slim.no-external'
import { ADRESSE } from '../../adresse'
import { beobachten } from './ereignisse'
import { aufraeumen, erlaubt, PFAD, SCHLUESSEL, WEGE } from './wahl'

let laeuft = false

export function starten() {
  if (laeuft || !erlaubt()) return
  laeuft = true
  // Vor jeder Anfrage, auch für Ereignisse, die schon in der Warteschlange liegen
  const ziel = posthog as unknown as { _send_request(anfrage: unknown): void }
  const senden = ziel._send_request.bind(posthog)
  ziel._send_request = (anfrage) => (laeuft && erlaubt() ? senden(anfrage) : stoppen())
  posthog.init(SCHLUESSEL, {
    api_host: location.origin + PFAD,
    ui_host: 'https://eu.posthog.com',
    rewriteRequestPath: (url) => {
      const weg = WEGE[url.pathname.slice(PFAD.length)]
      if (weg) url.pathname = PFAD + weg
      return url
    },
    extensionClasses: { ...AnalyticsExtensions, ...SessionReplayExtensions, ...ErrorTrackingExtensions },
    disable_external_dependency_loading: true,
    advanced_disable_feature_flags: true,
    disable_surveys: true,
    // Kennung nur in diesem Browser, nie ein Personenprofil
    persistence: 'localStorage',
    cross_subdomain_cookie: false,
    person_profiles: 'never',
    respect_dnt: true,
    // Die Links zu den Agenten enthalten den ganzen Prompt. Dort zählen nur die eigenen Ereignisse, mit dem Namen des Agenten.
    autocapture: { capture_copied_text: false, css_selector_ignorelist: ['.auftrag', '.start'] },
    capture_pageview: true,
    capture_pageleave: true,
    capture_heatmaps: true,
    capture_exceptions: true,
    capture_performance: { web_vitals: true, web_vitals_attribution: false, network_timing: false },
    mask_personal_data_properties: true,
    enable_recording_console_log: false,
    session_recording: { maskAllInputs: true, recordHeaders: false, recordBody: false },
    // Gilt auch für andere offene Tabs: Ohne gültiges Ja geht kein Ereignis mehr raus.
    before_send: (ereignis) => (laeuft && erlaubt() ? ereignis : null),
  })
  // Den Standort würde PostHog aus der Adresse des Workers raten.
  posthog.register({ $geoip_disable: true, ...(location.origin !== ADRESSE && { test: true }) })
  beobachten((name, angaben) => laeuft && posthog.capture(name, angaben))

  // Abgelaufene Frist oder Rückkehr aus dem Seitenspeicher des Browsers
  const pruefen = () => laeuft && !erlaubt() && stoppen()
  addEventListener('storage', pruefen)
  addEventListener('pageshow', pruefen)
  document.addEventListener('visibilitychange', pruefen)
}

/** Stoppt sofort: Auch was schon in der Warteschlange liegt, wird nicht mehr gesendet. */
export function stoppen() {
  if (laeuft) {
    laeuft = false
    Object.assign(posthog, { _send_request: () => {}, _send_retriable_request: () => {} })
    posthog.stopSessionRecording()
    posthog.set_config({ disable_persistence: true, autocapture: false, capture_heatmaps: false, capture_exceptions: false, capture_pageleave: false })
  }
  aufraeumen()
}
