import assert from 'node:assert/strict'
import test from 'node:test'
import { validateProviderContractPdf } from '../../src/lib/provider-contract-pdf.ts'

test('provider contract upload accepts a PDF header and enforces the size and name limits', () => {
  const content = new TextEncoder().encode('%PDF-1.7\nexample').buffer
  assert.equal(validateProviderContractPdf('terms.pdf', content), true)
  assert.equal(validateProviderContractPdf('terms.PDF', content), true)
  assert.equal(validateProviderContractPdf('terms.txt', content), false)
  assert.equal(validateProviderContractPdf('terms.pdf', new TextEncoder().encode('not a PDF').buffer), false)
  assert.equal(validateProviderContractPdf('terms.pdf', new ArrayBuffer(10 * 1024 * 1024 + 1)), false)
})
