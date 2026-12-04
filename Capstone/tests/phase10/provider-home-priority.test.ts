import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

test('provider home prioritizes actionable schedules and daily operations', () => {
  const app = read('src/App.tsx')
  const home = read('src/screens/16-MerchantHome.tsx')

  assert.match(home, /Schedule &amp; actions/)
  assert.doesNotMatch(home, /Earnings Overview|earningsCard|onOpenEarnings/)
  assert.match(home, /prioritizeScheduleItems\(scheduleItems\)\.slice\(0, 5\)/)
  assert.match(home, /priority: isPast \? 0 : item\.kind === 'action' \|\| item\.urgent \? 1 : isToday \? 2 : 3/)
  assert.match(home, /minHeight: 58/)
  assert.match(home, /Urgent first, then the soonest event/)

  assert.match(app, /request\.status === 'new' \|\| request\.status === 'confirmed'/)
  assert.match(app, /kind: request\.status === 'new' \? 'action' as const : 'event' as const/)
  assert.match(app, /time: request\.requestedTime \|\| 'Time to be confirmed'/)
})

test('provider profile owns the earnings entry and retains detailed finance navigation', () => {
  const app = read('src/App.tsx')
  const profile = read('src/screens/22-MerchantProfile.tsx')

  assert.match(profile, /label="Earnings Overview"/)
  assert.match(profile, /subtitle="View earnings, transactions, and payout records"/)
  assert.match(profile, /action="payouts"/)
  assert.match(app, /if \(action === 'payouts'\) setScreen\('providerPayouts'\)/)
  assert.match(app, /case 'providerPayouts':/)
  assert.match(app, /transactions=\{merchantPayoutDashboard\.transactions\}/)
  assert.doesNotMatch(app, /fetchMerchantEarningsOverview|merchantHomeEarnings/)
})
