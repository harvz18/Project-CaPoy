import assert from 'node:assert/strict'
import test from 'node:test'
import { parseVerifiedReceipt, verifiedReceiptHtml } from '../../src/lib/verified-receipt.ts'

const receipt = {
  paymentId: 'pay_verified_123', verifiedAt: '2026-12-04T04:00:00Z', eventName: '<Our event>',
  currency: 'PHP', environment: 'test', paymentType: 'deposit',
  items: [{ id: 'payment-1', name: 'Venue & catering', serviceSubtotal: 10000, platformFee: 500, totalCharge: 10500, amountPaid: 3500, remainingBalance: 7000 }],
  serviceSubtotal: 10000, platformFee: 500, totalCharge: 10500, amountPaid: 3500, remainingBalance: 7000,
}

test('verified receipt keeps charges, amount paid, and outstanding balance separate', () => {
  const parsed = parseVerifiedReceipt(receipt)
  assert.ok(parsed)
  assert.equal(parsed.amountPaid, 3500)
  assert.equal(parsed.remainingBalance, 7000)
  const html = verifiedReceiptHtml(parsed)
  assert.match(html, /PAYMENT VERIFIED/)
  assert.match(html, /TEST PAYMENT/)
  assert.match(html, /pay_verified_123/)
  assert.match(html, /&lt;Our event&gt;/)
  assert.match(html, /Venue &amp; catering/)
  assert.match(html, /later payments or adjustments are not reflected/)
  assert.match(html, /3,500\.00/)
  assert.match(html, /7,000\.00/)
})

test('receipt rejects missing identifiers, inconsistent ledger values, and invalid totals', () => {
  assert.equal(parseVerifiedReceipt({ ...receipt, paymentId: '' }), undefined)
  assert.equal(parseVerifiedReceipt({ ...receipt, amountPaid: 10500 }), undefined)
  assert.equal(parseVerifiedReceipt({ ...receipt, items: [{ ...receipt.items[0], remainingBalance: 0 }] }), undefined)
  assert.equal(parseVerifiedReceipt({ ...receipt, serviceSubtotal: null }), undefined)
  assert.equal(parseVerifiedReceipt({ ...receipt, verifiedAt: 'invalid' }), undefined)
})

test('full payment has no outstanding balance when verified ledger records it as paid', () => {
  const parsed = parseVerifiedReceipt({ ...receipt, environment: 'live', paymentType: 'full', amountPaid: 10500, remainingBalance: 0, items: [{ ...receipt.items[0], amountPaid: 10500, remainingBalance: 0 }] })
  assert.ok(parsed)
  assert.equal(parsed.remainingBalance, 0)
  assert.doesNotMatch(verifiedReceiptHtml(parsed), /TEST PAYMENT/)
})
