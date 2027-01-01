# Vom Rechenkern zum lokalen Steuerprogramm

Konzept, Stand 01.01.2027. Gebaut sind eine erste Fassung von Schritt 1 (`pnpm app` zeigt den Steuerordner im Browser) und Schritt 3: die Voranmeldung für 2025 und 2026 (`ustva … --xml`) und die Zusammenfassende Meldung (`zm … --csv`). Alles andere ist geplant.

## Empfehlung

1. **Zuerst eine App ohne eigenen Versand.** Sie liest die Buchungsdatei, prüft, rechnet und zeigt, was in „Mein ELSTER“ einzutragen ist.
2. **Dann eine Datei zum Hochladen** für die Voranmeldung. Gebaut für 2025 und 2026. Die ELSTER-Hilfe nennt keine Hersteller-ID als Voraussetzung und übernimmt Kennzahl 09 nicht [3]. Ausprobiert ist das Hochladen noch nicht.
3. **Zuletzt der direkte Versand** mit der amtlichen Bibliothek ERiC. Die Registrierung dafür sofort beantragen, sie kostet nichts und kann dauern.

Technik: **Tauri**. Der Rechenkern läuft darin unverändert, und ERiC lässt sich gut anbinden.

## Was für ERiC nötig ist

ERiC („ELSTER Rich Client“) ist die C-Bibliothek der Steuerverwaltung. Sie prüft, verschlüsselt und sendet Steuerdaten.

| Frage | Antwort | Beleg |
| --- | --- | --- |
| Registrierung | Antrag im Entwicklerbereich, Prüfung durch das Bayerische Landesamt für Steuern, dann Zugang und Download | [1] |
| Hersteller-ID | wird im Entwicklerbereich beantragt. Ob sie schon für die lokale Prüfung nötig ist, bei der Registrierung klären. | [1] |
| Kosten | keine | [1] |
| Weitergabe | nur zusammen mit der eigenen Software als ein Produkt. Nicht einzeln, das Recht ist nicht übertragbar, keine weitere Unterlizenz. | [2], § 4 Abs. 1 und 3 |
| Pflichten | Datenschutzhinweise vor der Nutzung zeigen, vorgeschriebene Mindestversion nutzen, eigener Support, Hinweise zu Protokolldateien | [2], §§ 5, 7 und 15 |
| Name | „ELSTER“ darf nicht im Produktnamen stehen | [2], § 12 |
| Verstoß | Hersteller-ID kann gesperrt werden | [2], § 9 |

**So lesen wir den Vertrag, bestätigt ist es nicht:** Andere dürfen das fertige, von uns gebaute Programm mit unserer Hersteller-ID nutzen. Zum Senden braucht jeder das eigene Zertifikat. Wer selbst baut, kann unser Recht an ERiC nicht mitnehmen und beantragt eigenen Zugang.

**Unsicher:** Die gelesene Fassung des Lizenzvertrags trägt kein Datum. Der DigitalService des Bundes hat sie veröffentlicht, sie ist neuer als die Fassungen anderer Hersteller (Release 41 und Stand 2018). Ob sie heute gilt, zeigt erst der Entwicklerbereich. Vor dem Bau dort nachsehen und diese Punkte schriftlich klären:

- Darf ERiC mit einem Programm verteilt werden, dessen Quellcode einsehbar ist und das andere selbst bauen und ändern?
- Wessen Hersteller-ID gilt für selbst gebaute Versionen?

**Folgen für das Repo, egal wie die Antwort ausfällt:** ERiC und die Hersteller-ID kommen nicht hinein. Nur das fertige, von uns gebaute Programm enthält sie. Wer selbst baut, bekommt die App ohne Versand oder nutzt eigenen Zugang.

## Zwischenschritt: Datei hochladen

„Mein ELSTER“ kann eine XML-Datei für die Umsatzsteuer-Voranmeldung einlesen [3]. Der Mensch prüft sie dort und sendet selbst. Das spart Tippfehler und braucht kein Zertifikat in unserer App. Die genaue Beschreibung der Datei liegt im ERiC-Paket. Für 2025 und 2026 hat sie der DigitalService des Bundes veröffentlicht [5], für 2027 fehlt sie noch.

Für die Zeilen der Zusammenfassenden Meldung nimmt „Mein ELSTER“ eine CSV-Datei an, den Aufbau beschreibt die Hilfe [6]. Für die EÜR ist kein solcher Weg bekannt.

## App-Technik

| | Tauri | Electron | Lokaler Webserver |
| --- | --- | --- | --- |
| Rechenkern | läuft unverändert im Fenster | läuft unverändert | läuft unverändert |
| ERiC | über Rust | über ein eigenes Node-Modul, je Version zu bauen | wie Electron |
| Programm | nutzt den Browser des Systems, daher klein | bringt einen ganzen Browser mit | braucht installiertes Node |
| Sicherheit | Zugriff auf Dateien nur nach Freigabe | muss man selbst eng einstellen | offener Port auf dem Rechner |
| Nachteil | Rust nötig, Fenster je System leicht anders | groß, viele Updates | für Laien ungeeignet |

Tauri gewinnt, weil nur der kleine Teil um ERiC in Rust entsteht. Regeln, Prüfungen und Ergebnisse bleiben im Rechenkern. Auf welchen Systemen ERiC läuft, vor dem Bau in der amtlichen Beschreibung prüfen.

## Was heute läuft

`packages/app` ist ein kleiner Webserver nur für den eigenen Rechner. Er sieht bei jedem Aufruf im Ordner nach, lässt den Rechenkern rechnen und liefert fertige Seiten ohne Skripte. Das Ergebnis bleibt im Arbeitsspeicher, bis sich die Datei oder der Tag ändert. So bleiben auch 20.000 Buchungen schnell. Neue Abhängigkeiten gibt es keine.

**Warum noch keine Desktop-Hülle?** Wer die App heute nutzt, hat Node.js und das Repo schon wegen des Agenten. Eine Hülle bräuchte Rust, signierte Pakete für drei Systeme und Updates, und sie zeigt erst einen Vorteil, wenn die App Belege erfasst oder sendet. Die Seiten lassen sich später in Tauri übernehmen.

So ist der offene Port gesichert:

- Er hört nur auf 127.0.0.1 und nur auf Anfragen, deren Host, Origin und Herkunft stimmen. Eine fremde Webseite kommt so nicht an die Daten, auch nicht über einen umgebogenen Namen (DNS-Rebinding).
- Zutritt hat nur, wer die Adresse aus dem Terminal öffnet. So sehen auch andere Nutzer desselben Rechners nichts.
- Er liest nur im gewählten Ordner und folgt keinen symbolischen Links. Der Browser kann keinen Pfad vorgeben.
- Texte aus Dateien erscheinen immer als Text. Die Seiten dürfen weder Skripte ausführen noch etwas aus dem Netz laden.
- Ein Formular gibt es nur bei der Suche. Es darf nur an die App selbst gehen und ändert nichts.

### Belege ansehen

Ein Beleg kommt oft von Fremden, z. B. per E-Mail. Er wird deshalb behandelt wie eine unbekannte Datei:

| Datei | Was die App tut |
| --- | --- |
| Text (`txt`, `csv`, `md`, `xml`, `eml`) bis 1 MB | Der Inhalt steht als Text auf der Seite. Die Datei selbst wird nie ausgeliefert. |
| Bild (PNG, JPEG, GIF, WebP) bis 20 MB | Es zählt der Inhalt, nicht die Endung. HTML mit der Endung `.png` wird abgelehnt. |
| PDF bis 20 MB | Erst geprüft, dann im Betrachter des Browsers in einem neuen Tab |
| SVG, HTML und alles andere | Wird nicht gezeigt. Die App nennt den Grund und den Ort der Datei. |

- **Auswahl:** Der Browser nennt einen Namen, geöffnet wird nur ein gleicher Pfad aus der eigenen Suche im Ordner. Links und versteckte Dateien stehen nicht darin. Beim Öffnen wird noch einmal geprüft, ob ein Link dazwischenliegt.
- **Kopfzeilen:** Bild und PDF kommen mit eigener, engerer Content Security Policy (`default-src 'none'; sandbox`), festem Typ und `nosniff`.
- **Skripte in PDFs:** Die Betrachter von Chromium und Firefox führen sie trotz dieser Kopfzeilen aus, das ist ausprobiert. Deshalb liest die App vorher selbst den Aufbau des PDFs, auch die gepackten Teile, und sucht nach Skripten, Startbefehlen und Formularen zum Senden. Passt etwas nicht genau ins Muster oder ist das PDF verschlüsselt, zeigt sie es nicht. Auch Adressen, die sich beim Öffnen von selbst aufrufen könnten, sind ein Grund zur Ablehnung.
- **Was bleibt:** Die Prüfung ist eine Hürde, keine Garantie. Links in einem PDF gehen, aber erst nach einem Klick. Eine Sicherheitslücke im Betrachter selbst oder im Bilddecoder des Browsers kann die App nicht verhindern. Hier hilft ein aktueller Browser.

## Reihenfolge

| Schritt | Ergebnis | Fertig, wenn |
| --- | --- | --- |
| 0. Registrierung | Zugang, Lizenztext, Hersteller-ID beantragt | die offenen Fragen beantwortet sind |
| 1. App zum Ansehen | Datei öffnen, Fehler zeigen, UStVA und EÜR anzeigen | App und CLI für alle Beispiele gleiche Zahlen liefern |
| 2. Erfassen | Buchungen anlegen, Belege zuordnen, alles lokal | die Beispielfirma ohne Texteditor entsteht |
| 3. XML-Datei | Voranmeldung zum Hochladen | „Mein ELSTER“ die Beispieldatei ohne Fehler einliest |
| 4. ERiC, nur prüfen | amtliche Prüfung vor dem Senden | alle Beispiele die Prüfung bestehen |
| 5. ERiC, senden | Versand nach Bestätigung durch den Menschen | Testfälle ankommen und Protokolle gespeichert sind |

Schritt 5 nur, wenn Support und regelmäßige Updates gesichert sind. ERiC-Versionen laufen ab, dann geht der Versand nicht mehr.

Die App bleibt ohne Konto und ohne Server. Das Zertifikat bleibt auf dem Rechner, das Passwort wird nicht gespeichert. Ein KI-Agent ist nur ein möglicher Helfer beim Erfassen, rechnen und senden geht ohne KI.

## Quellen

1. ELSTER, Informationen für Entwickler: <https://www.elster.de/eportal/infoseite/entwickler>
2. ERiC-Lizenzvertrag: [Fassung beim DigitalService des Bundes](https://github.com/digitalservicebund/d-box-morphological-box-public/blob/main/sources/ELSTER/Dev%20Dokumentation/lizenz.pdf), danach sind die Paragrafen genannt. Ältere Fassungen anderer Hersteller: [Release 41, englisch](https://help.scopevisio.com/en/articles/467538-licence-agreement-eric-release-41), [Stand 19.04.2018](https://rechtlogisch.de/wp-content/uploads/2018/04/Lizenzvertrag-Stand-20180419.pdf)
3. ELSTER-Hilfe zum Hochladen der Voranmeldung: <https://www.elster.de/elsterweb/helpGlobal?themaGlobal=ustva_upload>
4. Tauri, Programme und Dateien mitliefern: <https://v2.tauri.app/develop/sidecar/>
5. ERiC-Dokumentation zur Voranmeldung, veröffentlicht vom DigitalService des Bundes: <https://github.com/digitalservicebund/d-box-morphological-box-public/tree/main/sources/ELSTER/Dev%20Dokumentation/Datenarten/ElsterAnmeldung/UStVA>
6. ELSTER-Hilfe zum Import der Zusammenfassenden Meldung: <https://www.elster.de/eportal/helpGlobal?themaGlobal=zmdo_import_eop>
