import assert from 'node:assert/strict'
import test from 'node:test'
import { confirmProviderSelections } from '../../src/lib/confirm-provider-selections.ts'

test('confirmation waits for pending saves before loading server prices and budget', async () => {
  let finishSave: (value: boolean) => void = () => undefined
  const pendingSave = new Promise<boolean>((resolve) => { finishSave = resolve })
  let loaded = false
  const result = confirmProviderSelections({
    coordinatorId: 'coordinator:1',
    expectedIds: [['catalog-id', 'service-id']],
    pendingSaves: [pendingSave],
    loadSnapshot: async () => {
      loaded = true
      return { assignedCoordinator: { id: 'coordinator:1' }, selectedServices: [{ id: 'service-id', price: 12500 }], budget: 50000 }
    },
  })
  await Promise.resolve()
  assert.equal(loaded, false)
  finishSave(true)
  const snapshot = await result
  assert.equal(snapshot.selectedServices[0]?.price, 12500)
  assert.equal(snapshot.budget, 50000)
})

test('confirmation refuses failed saves and missing server selections', async () => {
  let loaded = false
  const loadSnapshot = async () => {
    loaded = true
    return { selectedServices: [{ id: 'other' }] }
  }
  await assert.rejects(confirmProviderSelections({ expectedIds: [['service']], pendingSaves: [Promise.resolve(false)], loadSnapshot }), /could not be saved/)
  assert.equal(loaded, false)
  await assert.rejects(confirmProviderSelections({ expectedIds: [['service']], pendingSaves: [], loadSnapshot }), /could not be verified/)
  await assert.rejects(confirmProviderSelections({ coordinatorId: 'coordinator:1', expectedIds: [], pendingSaves: [], loadSnapshot }), /coordinator could not be verified/)
  await assert.rejects(confirmProviderSelections({ expectedIds: [], pendingSaves: [], loadSnapshot: async () => { throw new Error('Network unavailable') } }), /Network unavailable/)
})
