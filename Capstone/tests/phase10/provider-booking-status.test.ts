import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

test('provider bookings show interactive status counts above the event list', () => {
  const bookings = read('src/screens/19-BookingRequest.tsx')

  assert.match(bookings, /\{ id: 'new', label: 'Pending' \}/)
  assert.match(bookings, /\{ id: 'confirmed', label: 'Ongoing' \}/)
  assert.match(bookings, /\{ id: 'completed', label: 'Completed' \}/)
  assert.match(bookings, /requestItems\.reduce<Record<BookingRequestStatus, number>>/)
  assert.match(bookings, /\[request\.status\]: counts\[request\.status\] \+ 1/)
  assert.match(bookings, /onPress=\{\(\) => handleStatusChange\(summary\.id\)\}/)
  assert.match(bookings, /accessibilityRole="tab"/)
  assert.ok(
    bookings.indexOf('statusSummaryRow') < bookings.indexOf('Event Bookings'),
    'status summaries should render above the event booking list',
  )
})

test('provider booking filters retain the backend-derived status contract', () => {
  const app = read('src/App.tsx')
  const bookings = read('src/screens/19-BookingRequest.tsx')
  const merchant = read('src/lib/merchant.ts')

  assert.match(bookings, /export type BookingRequestStatus = 'new' \| 'confirmed' \| 'completed' \| 'cancelled'/)
  assert.match(bookings, /request\.status === activeStatus/)
  assert.match(bookings, /handleStatusChange\('cancelled'\)/)
  assert.match(app, /onStatusChange=\{setMerchantRequestStatus\}/)
  assert.match(merchant, /if \(status === 'completed'\) return 'completed'/)
  assert.match(merchant, /if \(status === 'approved' \|\| status === 'paid' \|\| status === 'confirmed'\) return 'confirmed'/)
  assert.match(merchant, /return 'new'/)
})
