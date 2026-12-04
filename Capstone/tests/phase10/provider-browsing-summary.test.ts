import assert from 'node:assert/strict'
import test from 'node:test'
import { providerTagsFromFacts } from '../../src/lib/provider-tags.ts'
import { providerCardSummary } from '../../src/lib/provider-card-summary.ts'

test('provider tags only include distinct relevant facts actually supplied', () => {
  assert.deepEqual(providerTagsFromFacts('Catering', [
    { label: 'Cuisine', value: 'Filipino, Japanese, Filipino' },
    { label: 'Menu', value: 'not a tag' },
    { label: 'Service options', value: 'Buffet' },
  ]), ['Catering', 'Filipino', 'Japanese', 'Buffet'])
})

test('compact package preview uses the saved name and inclusion', () => {
  assert.deepEqual(providerCardSummary({ tags: ['Photo', 'Video', 'Other'], packages: [{ name: 'Silver', inclusions: ['Two photographers', 'Album'] }] }), {
    tags: ['Photo', 'Video'], packageText: 'Silver · Two photographers',
  })
  assert.deepEqual(providerCardSummary({ tags: [], packages: [] }), { tags: [], packageText: '' })
})
