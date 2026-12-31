import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseItems } from '../src/lib/paste.ts'

test('rows from a spreadsheet become items, under their section', () => {
  const rows = parseItems('Sr\tDescription\tUnit\tQty\tRate\tAmount\nCivil work\n1\tBrickwork 9 inch\tsq ft\t1,200\t₹ 85.50\t102600\n1.2\tPlaster\tsq ft\t2400\t32\t76800\n\nPainting\n3\tPutty and paint\tRs. 18\n4\tTwo coats\tsq ft\t900\t18')
  assert.deepEqual(rows, [
    { section: 'Civil work', description: 'Brickwork 9 inch', unit: 'sq ft', quantity: '1200', rate: '85.5' },
    { section: 'Civil work', description: 'Plaster', unit: 'sq ft', quantity: '2400', rate: '32' },
    { section: 'Painting', description: 'Two coats', unit: 'sq ft', quantity: '900', rate: '18' },
  ])
})

test('quantity before unit, no unit, and totals', () => {
  assert.deepEqual(parseItems('Doors\t12\tnos\t8500\nWindows\t4\t6000\nTotal\t126000'), [
    { section: '', description: 'Doors', unit: 'nos', quantity: '12', rate: '8500' },
    { section: '', description: 'Windows', unit: 'pcs', quantity: '4', rate: '6000' },
  ])
})
