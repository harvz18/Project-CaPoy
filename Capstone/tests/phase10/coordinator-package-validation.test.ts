import assert from 'node:assert/strict'
import test from 'node:test'
import { coordinatorPackageBlockers, coordinatorServiceBlockers } from '../../src/lib/coordinator-package-validation.ts'

const option = {
  id: 'service', name: 'Photography', categoryName: 'Photo', providerName: 'Studio',
  providerStatus: 'verified', accountStatus: 'active', serviceStatus: 'active',
  isAvailable: true, basePrice: 12000, pricingUnit: 'event',
}

test('verified active providers with priced available services can be published', () => {
  assert.deepEqual(coordinatorServiceBlockers(option), [])
  assert.deepEqual(coordinatorPackageBlockers(['service'], [option]), [])
  assert.deepEqual(coordinatorServiceBlockers({ ...option, providerStatus: 'active' }), [])
})

test('publication blockers identify provider verification, account, availability, and pricing', () => {
  const broken = { ...option, providerStatus: 'pending', accountStatus: 'suspended', serviceStatus: 'inactive', isAvailable: false, basePrice: 0 }
  const blockers = coordinatorPackageBlockers(['service'], [broken])
  assert.equal(blockers.length, 5)
  assert.ok(blockers.every((item) => item.includes('Photography (Studio)')))
  assert.ok(blockers.some((item) => item.includes('verification: pending')))
  assert.ok(blockers.some((item) => item.includes('price is missing')))
  assert.equal(coordinatorPackageBlockers(['service'], [{ ...option, providerStatus: 'pending' }], false).length, 0)
})

test('missing services and an empty selection cannot be published', () => {
  assert.match(coordinatorPackageBlockers([], [option])[0], /at least one/)
  assert.match(coordinatorPackageBlockers(['missing'], [option])[0], /no longer available/)
})
