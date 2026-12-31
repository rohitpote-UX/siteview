import assert from 'node:assert/strict'
import { test } from 'node:test'
import { understand } from '../src/lib/understand.ts'

const list = (...n: string[]) => n.map((name, i) => ({ id: i + 1, name }))
const known = {
  materials: list('Cement OPC 53', 'Steel TMT 12mm', 'River sand', '20mm aggregate', 'Red bricks', 'Floor tiles 2x2', 'PVC conduit 25mm', 'Exterior paint'),
  parties: list('Koyna Cement Agency', 'Shree Steel Traders', 'Krishna Sand Suppliers', 'Balaji Electricals', 'Patil RCC Works'),
  projects: list('Krishna Heights', 'Deshpande Villa'),
}
const cases: [string, object | null][] = [
  ['20 bags cement', { action: 'material', start: { material_id: 1, quantity: 20 } }],
  ['Cement OPC 53 need 40', { action: 'material', start: { material_id: 1, quantity: 40 } }],
  ['सिमेंट ५० पोती पाहिजे', { action: 'material', start: { material_id: 1, quantity: 50 } }],
  ['500 kg 12mm steel', { action: 'material', start: { material_id: 2, quantity: 500 } }],
  ['3 brass 20mm khadi', { action: 'material', start: { material_id: 4, quantity: 3 } }],
  ['दो हजार ईंट', null],
  ['2000 ईंट चाहिए', { action: 'material', start: { material_id: 5, quantity: 2000 } }],
  ['40 boxes floor tiles 2x2', { action: 'material', start: { material_id: 6, quantity: 40 } }],
  ['5 mason 8 helper', { action: 'attendance', start: { heads: { Mason: 5, Helper: 8 } } }],
  ['mason 5, helper 8', { action: 'attendance', start: { heads: { Mason: 5, Helper: 8 } } }],
  ['५ गवंडी ८ मजूर', { action: 'attendance', start: { heads: { Mason: 5, Helper: 8 } } }],
  ['४ मिस्त्री और १० मज़दूर', { action: 'attendance', start: { heads: { Mason: 4, Helper: 10 } } }],
  ['paid 5000 to Balaji cash', { action: 'bill', start: { amount: 500000, party_id: 4, paid: 'cash' } }],
  ['Balaji bill 1,25,000', { action: 'bill', start: { amount: 12500000, party_id: 4, paid: undefined } }],
  ['diesel 2.5k rs', { action: 'bill', start: { amount: 250000, category: 'Fuel' } }],
  ['JCB rent 1.2 lakh', { action: 'bill', start: { amount: 12000000, category: 'Machinery' } }],
  ['डिझेल २००० रुपये दिले', { action: 'bill', start: { amount: 200000, category: 'Fuel', paid: 'upi' } }],
  ['20 bags cement bill 8000', { action: 'bill', start: { amount: 800000 } }],
  ['water leaking from bathroom', { action: 'issue', start: { text: 'water leaking from bathroom' } }],
  ['भिंतीला तडा गेला आहे', { action: 'issue', start: { text: 'भिंतीला तडा गेला आहे' } }],
  ['East wall plaster finished', null],
  ['hello', null],
  ['', null],
]
for (const [said, want] of cases) test(said || '(empty)', () => {
  const got = understand(said, known)
  if (want) assert.partialDeepStrictEqual(got, want); else assert.equal(got, null)
})
test('finds the site by name, and does not choose between two people', () => {
  assert.equal(understand('Deshpande 20 bags cement', known)?.projectId, 2)
  assert.equal(understand('paid 100 to Patil and Balaji', known)?.start.party_id, undefined)
})
