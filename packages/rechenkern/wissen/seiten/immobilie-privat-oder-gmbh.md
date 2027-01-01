---
titel: Vermietete Immobilie privat oder in der GmbH: Welche Steuern fallen {{jahr}} an?
beschreibung: Miete, Verkauf, Gewerbesteuer und Grunderwerbsteuer einer vermieteten Wohnung, privat und in einer GmbH oder Holding, Stand {{jahr}}.
thema: immobilienvergleich
quellen: estg23 (Abs. 1 Satz 1 Nr. 1, Abs. 3), gewstg9 (Nr. 1), gewsth9 (Abs. 1 und 2), grestg1 (Abs. 2b, 3 und 3a), grestg3 (Nr. 2, 4 und 6), grestg11 (Abs. 1), gg105 (Abs. 2a), kstg8 (Abs. 3), ksth8 (H 8.5)
---
Eine GmbH kann auf die Miete weniger Steuern zahlen als eine Person mit hohem Einkommen. Dafür ist der Gewinn aus dem Verkauf in der GmbH immer zu versteuern, und das Geld kommt erst nach einer weiteren Steuer bei dir an. Was mehr bringt, hängt von Dauer, Kosten und deinem Steuersatz ab.

## Verkauf

- **Privat:** Liegen zwischen Kaufvertrag und Verkaufsvertrag mehr als {{haltefristJahre}} Jahre, ist der Gewinn steuerfrei. Vorher zahlst du deinen Steuersatz, auch auf die Abschreibung, die du abgezogen hast. Gewinne unter {{freigrenzeVerkauf}} im Jahr bleiben frei.
- **GmbH oder Holding:** Diese Frist gibt es nicht. Der Gewinn ist immer zu versteuern.

## Gewerbesteuer und erweiterte Kürzung

Privat fällt auf die Vermietung keine Gewerbesteuer an. Eine GmbH kann sie vermeiden, wenn sie das ganze Jahr nur eigene Immobilien und eigenes Kapital verwaltet und das beantragt. Das geht verloren, z. B. wenn:

- die Firma auch anderes tut, etwa bezahlte Arbeit für Tochterfirmen
- die Immobilie dem Betrieb eines Gesellschafters dient
- Einnahmen aus anderen Leistungen an Mieter über {{kuerzungMieterleistungen}} der Miete liegen, oder aus Strom über {{kuerzungStrom}}
- die Firma ihre letzte Immobilie mitten im Jahr verkauft. Dann ist die Kürzung für das ganze Jahr weg.

## Grunderwerbsteuer

Beim Kauf ist sie gleich hoch, ob du oder deine Firma kauft. Den Satz bestimmt das Bundesland, ohne eigenen Satz gelten {{grunderwerbsteuerBund}}. Wechselt die Immobilie später zwischen dir und deiner Firma, fällt sie meist noch einmal an.

Auch bei GmbH-Anteilen kann sie anfallen:

- Innerhalb von {{anteilsjahre}} Jahren gehen mindestens {{anteilsgrenze}} der Anteile auf neue Gesellschafter über.
- Jemand kommt auf mindestens {{anteilsvereinigung}} der Anteile, auch in Schritten. Dafür gibt es keine Frist.

## Selbst in der Wohnung wohnen

Gehört die Wohnung deiner Firma, musst du ihr eine angemessene Miete zahlen. Sie muss die Kosten decken und einen Gewinn bringen, auch wenn das mehr ist als ortsüblich. Was fehlt, versteuern die Firma und du als verdeckte Gewinnausschüttung.

## Selbst durchrechnen

Mit deinen Annahmen zu Kaufpreis, Kredit, Miete, Dauer und Steuersatz rechnet das `pnpm steuern immobilienvergleich <datei>`. Es ist eine Rechnung, keine Empfehlung.
