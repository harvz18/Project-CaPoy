import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  isEventDateBookable,
  minimumEventBookingDate,
} from '../../src/lib/event-booking-lead-time.ts'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

test('event booking lead time uses seven Manila calendar days, not a 168-hour countdown', () => {
  // 00:30 on November 8 in Manila, despite still being November 7 in UTC.
  const manilaToday = new Date('2026-11-07T16:30:00.000Z')
  const minimum = minimumEventBookingDate(manilaToday)

  assert.equal(minimum.getFullYear(), 2026)
  assert.equal(minimum.getMonth(), 10)
  assert.equal(minimum.getDate(), 15)
  assert.equal(isEventDateBookable('2026-11-08', manilaToday), false)
  assert.equal(isEventDateBookable('2026-11-14', manilaToday), false)
  assert.equal(isEventDateBookable('2026-11-15', manilaToday), true)
  assert.equal(isEventDateBookable('2026-11-16', manilaToday), true)
})

test('the empty client booking-calendar date can start a prefilled, validated event draft', () => {
  const bookingCalendar = read('src/screens/11-BookingScreen.tsx')
  const app = read('src/App.tsx')

  assert.match(bookingCalendar, /const canCreateEventForSelectedDate = selectedBookings\.length === 0 && isEventDateBookable\(selectedDateKey\)/)
  assert.match(bookingCalendar, /Create event for this date/)
  assert.match(bookingCalendar, /onCreateEventForDate\?\.\(selectedDateKey\)/)
  assert.match(app, /const startNewClientEvent = \(preselectedDate\?: string\)/)
  assert.match(app, /if \(preselectedDate && !isEventDateBookable\(preselectedDate\)\)/)
  assert.match(app, /const initialEventDetails = \{ \.\.\.DEFAULT_EVENT, date: preselectedDate \?\? '' \}/)
  assert.match(app, /onCreateEventForDate=\{\(date\) => \{ void startNewClientEvent\(date\) \}\}/)
})
