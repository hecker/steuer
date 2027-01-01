# Holding

Für kleine Holdings: GmbH oder UG mit einer oder mehreren Privatpersonen als Gesellschafter, ohne Angestellte, mit Beteiligungen an Start-ups. Der Rechenkern bereitet dafür Jahresabschluss, Körperschaftsteuer und Gewerbesteuer vor:

```sh
pnpm steuern holding beispiel/holding-2026.json
```

Das Format der Datei steht in [docs/holdingdatei.md](../docs/holdingdatei.md). Noch hat keine Steuerberatung die Ergebnisse gegengelesen.

Dieser Ordner enthält die Grundlagen:

| Ordner oder Datei | Inhalt |
|---|---|
| [wissen/README.md](wissen/README.md) | Regeln und Fristen für 2025 und 2026 mit Quellen, dazu die strittigen Punkte |
| [packages/rechenkern/wissen](../packages/rechenkern/wissen/README.md) | Dieselben Zahlen als JSON, daraus liest der Rechenkern |
| [beispiel/README.md](beispiel/README.md) | Eine erfundene Holding, ein Jahr Schritt für Schritt gerechnet, mit Musterlösung für Tests |
| [BAUPLAN.md](BAUPLAN.md) | Was das Werkzeug können soll, wann es abbricht, was als Nächstes kommt |

Alle Namen und Zahlen im Beispiel sind erfunden. Das hier ist ein Werkzeug zum Selbermachen, keine Steuerberatung.
