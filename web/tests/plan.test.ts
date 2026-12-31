import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Paid } from '../src/lib/admin.ts'
import { coversUntil, gstInside, paymentsCsv } from '../src/lib/plan.ts'

test('paying early adds to the plan, paying late starts today', () => {
  assert.equal(coversUntil('2026-06-10', 'month', '2026-05-20'), '2026-07-10')
  assert.equal(coversUntil('2026-05-20', 'year', '2026-05-20'), '2027-05-20')
  assert.equal(coversUntil('2026-05-19', 'month', '2026-05-20'), '2026-06-19')
  assert.equal(coversUntil(null, 'quarter', '2026-05-20'), '2026-08-19')
})
test('ends of months', () => {
  assert.equal(coversUntil('2027-01-31', 'month', '2027-01-05'), '2027-02-28')
  assert.equal(coversUntil('2027-02-28', 'month', '2027-02-05'), '2027-03-31')
  assert.equal(coversUntil('2027-01-30', 'month', '2027-01-05'), '2027-02-28')
  assert.equal(coversUntil(null, 'month', '2027-01-01'), '2027-01-31')
  assert.equal(coversUntil('2026-12-31', 'half', '2026-12-31'), '2027-06-30')
  assert.equal(coversUntil('2028-02-29', 'year', '2028-02-01'), '2029-02-28')
})
test('gst inside an amount', () => {
  assert.equal(gstInside(1180000, 18), 180000)
  assert.equal(gstInside(100, 18), 15)
})
test('the file for the accountant', () => {
  const p = { paid_on: '2026-05-20', company: 'A, B "C"', gstin: null, purpose: 'plan', amount: 1180000, gst: 180000, method: 'upi', reference: '=1+1', covers_until: null, note: '-x', void_at: null, is_test: false, void_reason: null } as Paid
  assert.equal(paymentsCsv([p]).split('\r\n')[1], '2026-05-20,"A, B ""C""",,plan,11800.00,1800.00,10000.00,upi,\'=1+1,,\'-x,Counted,')
})
