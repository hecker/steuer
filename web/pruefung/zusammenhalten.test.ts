import assert from 'node:assert/strict'
import { test } from 'node:test'
import { zusammenhalten } from '../src/lib/zusammenhalten.ts'

test('Zahl und Einheit bleiben zusammen', () => {
  assert.equal(zusammenhalten('<p>5 % von 1.800 Euro sind 90,00 €.</p>'), '<p>5\u00a0% von 1.800\u00a0Euro sind 90,00\u00a0€.</p>')
  assert.equal(zusammenhalten('<td>3 Mio. €</td><td>26 Millionen Euro</td>'), '<td>3\u00a0Mio.\u00a0€</td><td>26\u00a0Millionen\u00a0Euro</td>')
  assert.equal(zusammenhalten('<li>höchstens 20\n% <b>7 %</b></li>'), '<li>höchstens 20\u00a0% <b>7\u00a0%</b></li>')
})

test('Befehle, Attribute, Skripte und andere Wörter bleiben unverändert', () => {
  for (const html of ['<code>rechne 5 %</code>', '<meta content="25 % Steuer">', '<script type="application/ld+json">{"a":"5 %"}</script>', '<style>a{width:calc(5 % 2)}</style>', '<!-- 5 % -->', '<p>in 10 Europa</p>', '<p>Mehr %</p>'])
    assert.equal(zusammenhalten(html), html)
})
