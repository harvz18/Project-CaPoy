import assert from 'node:assert/strict'
import test from 'node:test'
import { isValidProviderTaskDate } from '../../src/lib/provider-task-date.ts'

test('provider tasks accept real ISO calendar dates and reject invalid dates', () => {
  assert.equal(isValidProviderTaskDate('2028-02-29'), true)
  assert.equal(isValidProviderTaskDate('2027-02-29'), false)
  assert.equal(isValidProviderTaskDate('2026-13-01'), false)
  assert.equal(isValidProviderTaskDate('2026-12-00'), false)
  assert.equal(isValidProviderTaskDate('12/04/2026'), false)
  assert.equal(isValidProviderTaskDate('2026-12-04'), true)
})
