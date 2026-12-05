import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { normalizeWeddingThemeTags, venueMatchesWeddingThemes } from '../../src/lib/wedding-themes.ts'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

test('venue wedding-theme tags use only the client-facing canonical options', () => {
  assert.deepEqual(normalizeWeddingThemeTags([' beach ', 'GARDEN', 'Beach', 'Boho']), ['Beach', 'Garden'])
  assert.deepEqual(normalizeWeddingThemeTags(['Boho', '']), [])
})

test('venue decision support hides mismatched styles and supports either of two selected themes', () => {
  assert.equal(venueMatchesWeddingThemes(['Garden'], ['Beach']), false)
  assert.equal(venueMatchesWeddingThemes(['Beach'], ['Beach']), true)
  assert.equal(venueMatchesWeddingThemes(['Garden'], ['Beach', 'Garden']), true)
  assert.equal(venueMatchesWeddingThemes(['Garden'], []), true)
})

test('planning venue browse receives the event themes without affecting other marketplace categories', () => {
  const app = read('src/App.tsx')
  const browse = read('src/screens/06-CategoryBrowse.tsx')
  const migration = read('supabase/migrations/20261205050000_venue_wedding_theme_decision_support.sql')

  assert.match(app, /weddingThemes=\{eventDetails\.weddingThemes\}/)
  assert.match(browse, /vendor\.categoryId === 'venues'/)
  assert.match(browse, /venueMatchesWeddingThemes\(vendor\.weddingThemeTags, weddingThemes\)/)
  assert.match(migration, /'weddingThemeTags'/)
  assert.match(migration, /'Minimalist'.*'Rustic'.*'Garden'.*'Classic'.*'Modern'.*'Beach'.*'Glam'/s)
})
