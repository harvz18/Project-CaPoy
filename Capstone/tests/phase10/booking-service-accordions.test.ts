import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

test('provider Event Booking services collapse to scannable status rows', () => {
  const app = read('src/App.tsx')
  const details = read('src/screens/19.1-BookingRequest.tsx')

  assert.match(details, /expandedServiceIds/)
  assert.match(details, /accessibilityState=\{\{ expanded: isExpanded \}\}/)
  assert.match(details, /onPress=\{\(\) => toggleServiceDetails\(service\.id\)\}/)
  assert.match(details, /\{\(service\.serviceCategory \|\| 'Booked service'\)\.toUpperCase\(\)\}/)
  assert.match(details, /style=\{styles\.serviceProviderName\}>\{providerName\}/)
  assert.match(details, /\{statusLabels\[service\.status\]\}/)
  assert.ok(
    details.indexOf('{isExpanded ? (') < details.indexOf('PACKAGE / SERVICE'),
    'package and fee details should only render inside the expanded service body',
  )
  assert.match(details, /BOOKING RECORD &amp; SCHEDULE/)
  assert.match(app, /providerName=\{userName\}/)
})

test('client booked services expose package and booking records only when expanded', () => {
  const bookings = read('src/screens/11-BookingScreen.tsx')
  const details = read('src/screens/11.1-BookingDetails.tsx')
  const merchant = read('src/lib/merchant.ts')

  assert.match(details, /expandedServiceIds/)
  assert.match(details, /toggleServiceDetails\(service\.bookingId\)/)
  assert.match(details, /\{service\.category\} · \{service\.providerName\}/)
  assert.match(details, /bookedServiceStatusLabel\(service\.status\)/)
  assert.match(details, /BOOKING AGREEMENT &amp; SCHEDULE/)
  assert.match(details, /SELECTED PACKAGE/)
  assert.match(bookings, /packageName\?: string/)
  assert.match(bookings, /requestedDate\?: string/)
  assert.match(merchant, /service_packages\(name, description, inclusions\)/)
  assert.match(merchant, /packageName: textFrom\(servicePackage\?\.name\)/)
})
