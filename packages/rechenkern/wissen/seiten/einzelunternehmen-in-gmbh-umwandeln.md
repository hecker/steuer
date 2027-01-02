---
titel: Vom Einzelunternehmen in die GmbH: Was passiert steuerlich {{jahr}}?
beschreibung: Zwei Wege vom Einzelunternehmen in eine GmbH oder UG, wann stille Reserven versteuert werden und was sieben Jahre lang gilt.
thema: aufgabe
quellen: umwstg20 (Abs. 1 bis 6), umwstg22 (Abs. 1 und 3), umwste (Rn. 01.44 und 20.06), r45 (Satz 2), ustg1 (Abs. 1a), estg16 (Abs. 3)
---
Ein Einzelunternehmen wird nicht von selbst zur GmbH. Die GmbH ist eine neue Firma. Dein Betrieb muss hinein, und davon hängt ab, ob du sofort Steuern zahlst.

Die Wege rechnet der Befehl `pnpm steuern einbringung`, mit Steuer, Fristen und Schritten. Lass dich trotzdem beraten, **bevor** du zum Notar gehst. Danach lässt sich vieles nicht mehr ändern.

## Worum es geht

Deine Kundschaft, dein Name und alte Geräte sind oft mehr wert, als in den Büchern steht. Diesen Unterschied nennt man stille Reserven. Geht der Betrieb in die GmbH, will das Finanzamt ihn grundsätzlich versteuern.

## Weg 1: Den Betrieb gegen neue Anteile einbringen

Du gibst den ganzen Betrieb in die GmbH und bekommst dafür neue Anteile. Das geht auch, wenn du die Anteile mit Geld bezahlst und den Betrieb im selben Vertrag als Aufgeld zusagst. Dann darf die GmbH auf Antrag die alten Buchwerte weiterführen, und du zahlst erst einmal keine Steuer auf die stillen Reserven. Dafür gilt unter anderem:

- **Der ganze Betrieb** muss übergehen, auch alles Wichtige, das du lieber privat behalten würdest. Behältst du davon etwas zurück oder überlässt es der GmbH nur zur Nutzung, gilt diese Regel für den ganzen Betrieb nicht.
- **Der Antrag** muss beim Finanzamt der GmbH sein, spätestens wenn sie dort zum ersten Mal ihre steuerliche Schlussbilanz abgibt. Ohne Antrag zählt der volle Wert. Nur dann kommen der Freibetrag ab 55 und der niedrigere Steuersatz für eine Betriebsaufgabe infrage.
- **Die Schulden** dürfen nicht höher sein als das Vermögen.
- **Geld oder ein Darlehen neben den Anteilen** ist nur begrenzt möglich: bis {{einbringungGegenleistungAnteil}} des Buchwerts oder bis {{einbringungGegenleistungBetrag}}, aber nie mehr als der Buchwert.
- **Der Stichtag** darf höchstens {{einbringungRueckwirkungMonate}} Monate zurückliegen.

Danach läuft eine Frist von {{einbringungSperrfristJahre}} Jahren. Verkaufst du die neuen Anteile vorher, versteuerst du den Gewinn von damals nachträglich. Mit jedem vollen Jahr sinkt er um ein Siebtel. Auch andere Schritte können das auslösen, z. B. die GmbH aufzulösen. Jedes Jahr bis zum 31. Mai musst du dem Finanzamt nachweisen, wem die Anteile gehören. **Ohne diesen Nachweis gelten sie als verkauft.** Dann versteuerst du den Gewinn von damals nachträglich, obwohl du nichts verkauft hast.

## Weg 2: GmbH mit Geld gründen, dann den Betrieb übertragen

Viele gründen erst eine GmbH mit Geld und verkaufen oder überlassen ihr dann Geräte und Kunden. Das ist kein Einbringen gegen neue Anteile. Der Antrag auf Buchwerte ist dann nicht möglich, und die stillen Reserven können sofort steuerpflichtig sein. Das gilt auch für Kunden, die du der GmbH ohne Rechnung überlässt.

## Übergang von der EÜR

Machst du eine EÜR, rechnet das Finanzamt beim Einbringen so, als hättest du vorher zur Bilanz gewechselt. Offene Rechnungen an Kunden zählen dann schon als Gewinn, obwohl das Geld noch fehlt.

## Umsatzsteuer

Geht ein ganzer Betrieb auf einen anderen Unternehmer über, auch auf die eigene GmbH, fällt dafür keine Umsatzsteuer an. Überträgst du nur einzelne Dinge, gilt das meist nicht.

## Was sonst noch zu tun ist

- Die GmbH ist eine eigene Firma. Sie meldet sich selbst beim Finanzamt und bei der Gemeinde an und bekommt eigene Nummern.
- Dein Einzelunternehmen meldest du ab, sobald dort nichts mehr läuft.
- Verträge, Konten und Versicherungen gehen nicht von selbst über.

Hörst du ganz auf, ohne GmbH, rechnet der Befehl `pnpm steuern aufgabe` das letzte Jahr.
