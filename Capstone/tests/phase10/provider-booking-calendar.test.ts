import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  getProviderBookingCalendarDays,
  parseProviderBookingDate,
  providerBookingDateKey,
  providerBookingMonthStart,
  providerBookingSelectedDateLabel,
} from '../../src/lib/provider-booking-calendar.ts'
import { isEventDateBookable, providerBookingToday } from '../../src/lib/event-booking-lead-time.ts'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

test('provider booking calendar ends at the final week of the visible month', () => {
  const days = getProviderBookingCalendarDays(
    new Date(2026, 11, 18),
    new Date(2026, 11, 4),
  )

  assert.equal(days.length, 35)
  assert.equal(days[0]?.key, '2026-11-29')
  assert.equal(days[2]?.key, '2026-12-01')
  assert.equal(days[2]?.inCurrentMonth, true)
  assert.equal(days[5]?.key, '2026-12-04')
  assert.equal(days[5]?.isToday, true)
  assert.equal(days[34]?.key, '2027-01-02')
  assert.equal(days[34]?.inCurrentMonth, false)
})

test('provider booking calendar validates backend date keys without timezone drift', () => {
  assert.equal(providerBookingDateKey(new Date(2026, 11, 4)), '2026-12-04')
  assert.equal(providerBookingDateKey(providerBookingMonthStart(new Date(2026, 11, 18))), '2026-12-01')
  assert.equal(providerBookingDateKey(parseProviderBookingDate('2026-12-04')!), '2026-12-04')
  assert.equal(parseProviderBookingDate('2026-02-29'), undefined)
  assert.equal(parseProviderBookingDate('December 4, 2026'), undefined)
  assert.match(providerBookingSelectedDateLabel('2026-12-04'), /Friday/)
})

test('booking window and today use Manila dates at the seven-day boundary', () => {
  const now = new Date('2026-11-07T16:30:00Z')
  assert.equal(providerBookingDateKey(providerBookingToday(now)), '2026-11-08')
  assert.equal(isEventDateBookable('2026-11-14', now), false)
  assert.equal(isEventDateBookable('2026-11-15', now), true)
  assert.equal(isEventDateBookable('2026-11-16', now), true)
  assert.equal(isEventDateBookable('2026-02-30', now), false)
})

test('booking requests use the shared calendar as the selected-date navigation', () => {
  const bookings = read('src/screens/19-BookingRequest.tsx')

  assert.match(bookings, /getProviderBookingCalendarDays\(calendarMonth, providerBookingToday\(\)\)/)
  assert.match(bookings, /requestsByDate\.get\(day\.key\) \?\? \[\]/)
  assert.match(bookings, /styles\.scheduleMarkerRow/)
  assert.match(bookings, /setSelectedDate\(day\.key\)/)
  assert.match(bookings, /workspaceStatusFor\(request\.status\)/)
  assert.match(bookings, /selectedDateRequests = \[\.\.\.\(requestsByDate\.get\(selectedDate\) \?\? \[\]\)\]/)
  assert.match(bookings, /onSelectRequest\?\.\(request\)/)
  assert.match(bookings, /No schedules on this day/)
  assert.match(bookings, /accepted event work will appear here/)
  assert.ok(
    bookings.indexOf('calendarCard') < bookings.indexOf('schedulePanel'),
    'the calendar should render before the selected-date booking list',
  )
})
