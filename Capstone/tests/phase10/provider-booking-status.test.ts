import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

test('provider bookings show all request statuses in one date-focused calendar', () => {
  const bookings = read('src/screens/19-BookingRequest.tsx')

  assert.match(bookings, /statusLabels: Record<BookingRequestStatus, string>/)
  assert.match(bookings, /new: 'Pending'/)
  assert.match(bookings, /confirmed: 'Confirmed'/)
  assert.match(bookings, /completed: 'Completed'/)
  assert.match(bookings, /cancelled: 'Cancelled'/)
  assert.match(bookings, /\['new', 'confirmed', 'completed', 'cancelled'\] as BookingRequestStatus\[\]/)
  assert.match(bookings, /workspaceStatusFor\(status\)/)
  assert.match(bookings, /statusLabels\[request\.status\]\.toUpperCase\(\)/)
})

test('provider calendar retains the backend-derived status contract after acceptance', () => {
  const app = read('src/App.tsx')
  const bookings = read('src/screens/19-BookingRequest.tsx')
  const merchant = read('src/lib/merchant.ts')

  assert.match(bookings, /export type BookingRequestStatus = 'new' \| 'confirmed' \| 'completed' \| 'cancelled'/)
  assert.match(bookings, /dates\.set\(request\.eventDate/)
  assert.match(bookings, /statusPriority\(left\.status\) - statusPriority\(right\.status\)/)
  assert.match(app, /onStatusChange=\{setMerchantRequestStatus\}/)
  assert.match(merchant, /if \(status === 'completed'\) return 'completed'/)
  assert.match(merchant, /if \(status === 'approved' \|\| status === 'paid' \|\| status === 'confirmed'\) return 'confirmed'/)
  assert.match(merchant, /return 'new'/)
})
