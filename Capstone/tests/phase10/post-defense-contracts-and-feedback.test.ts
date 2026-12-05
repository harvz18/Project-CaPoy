import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'

const root = resolve(import.meta.dirname, '../..')
const read = (path: string) => readFileSync(resolve(root, path), 'utf8')

test('provider calendar RPC is provider-scoped, bounded, and excludes closed bookings', () => {
  const migration = read('supabase/migrations/20261205033751_phase1_booking_management_completion.sql')

  assert.match(migration, /create or replace function public\.get_my_provider_booking_calendar\(\s*window_start date,\s*window_end date/i)
  assert.match(migration, /window_end > window_start \+ 93/i)
  assert.match(migration, /provider\.user_id = auth\.uid\(\)/i)
  assert.match(migration, /booking\.provider_id = provider_value/i)
  assert.match(migration, /booking\.status::text not in \('rejected', 'cancelled', 'expired'\)/i)
  assert.match(migration, /'timezone', 'Asia\/Manila'/i)
  assert.match(migration, /revoke all on function public\.get_my_provider_booking_calendar\(date, date\) from public, anon/i)
  assert.match(migration, /grant execute on function public\.get_my_provider_booking_calendar\(date, date\) to authenticated/i)
})

test('provider task reminders are owner-scoped and daily-idempotent', () => {
  const migration = read('supabase/migrations/20261205033751_phase1_booking_management_completion.sql')

  assert.match(migration, /create_my_provider_task_v2/i)
  assert.match(migration, /booking\.event_id = target_event_id[\s\S]*provider\.user_id = auth\.uid\(\)/i)
  assert.match(migration, /create table if not exists public\.provider_reminder_deliveries/i)
  assert.match(migration, /reminder_key text not null unique/i)
  assert.match(migration, /task\.completed_at is null[\s\S]*task\.due_date <= manila_today/i)
  assert.match(migration, /on conflict \(reminder_key\) do nothing/i)
  assert.match(migration, /grant execute on function public\.run_phase1_daily_provider_reminders\(\) to service_role/i)
  assert.match(migration, /'0 0 \* \* \*'/i)
})

test('provider selections reload authoritative values before the client proceeds', () => {
  const selectionGuard = read('src/lib/confirm-provider-selections.ts')
  const planning = read('src/lib/planning.ts')

  assert.match(selectionGuard, /await Promise\.all\(options\.pendingSaves\)/)
  assert.match(selectionGuard, /await options\.loadSnapshot\(\)/)
  assert.match(selectionGuard, /Some selected services could not be verified/i)
  assert.match(selectionGuard, /selected coordinator could not be verified/i)
  assert.match(planning, /save_my_event_service_selection/i)
  assert.match(planning, /save_my_catering_service_selection_v15/i)
  assert.match(planning, /save_my_venue_service_selection_v8/i)
})

test('provider-entered service facts and packages remain structured marketplace data', () => {
  const tags = read('src/lib/provider-tags.ts')
  const catalog = read('src/lib/catalog.ts')
  const browse = read('src/screens/06-CategoryBrowse.tsx')
  const details = read('src/components/CategorySpecificServiceDetails.tsx')

  assert.match(tags, /providerTagsFromFacts/)
  assert.match(tags, /never inferred claims/i)
  assert.match(details, /const TagField/)
  assert.match(catalog, /service_packages\(/i)
  assert.match(catalog, /service_package_items\(/i)
  assert.match(catalog, /tags: providerTagsFromFacts/i)
  assert.match(browse, /vendor\.tags\.some/)
})

test('booking-contract migration retains a booking-specific agreement and protects the signing boundary', () => {
  const migration = read('supabase/migrations/20261205035920_contract_signing_and_settlement_reminders.sql')

  assert.match(migration, /create table if not exists public\.booking_contract_agreements/i)
  assert.match(migration, /booking_id uuid not null unique/i)
  assert.match(migration, /contract_version_id uuid not null references public\.provider_contract_versions/i)
  assert.match(migration, /signature_representation text not null check \(signature_representation = 'typed_name'\)/i)
  assert.match(migration, /signature_certificate_path text not null unique/i)
  assert.match(migration, /alter table public\.booking_contract_agreements enable row level security/i)
  assert.match(migration, /revoke all on public\.booking_contract_agreements from public, anon, authenticated/i)
  assert.match(migration, /create or replace function public\.sign_my_booking_contract/i)
  assert.match(migration, /consent_accepted boolean/i)
  assert.match(migration, /assert_booking_contract_requirement_signed/i)
  assert.match(migration, /assert_my_event_provider_contracts_signed/i)
  assert.match(migration, /revoke all on function public\.sign_my_booking_contract\([^;]+ from public, anon/i)
  assert.match(migration, /grant execute on function public\.sign_my_booking_contract\([^;]+ to authenticated/i)
})

test('settlement reminders are Manila-scheduled, idempotent, and exclude closed or paid balances', () => {
  const migration = read('supabase/migrations/20261205035920_contract_signing_and_settlement_reminders.sql')

  assert.match(migration, /reminder_type in \('booking_request', 'event_schedule', 'provider_task', 'settlement_reminder'\)/i)
  assert.match(migration, /run_phase2_daily_settlement_reminders/i)
  assert.match(migration, /event\.event_date <= manila_today/i)
  assert.match(migration, /booking\.status::text = 'confirmed'/i)
  assert.match(migration, /coalesce\(balance\.remaining_balance, 0\) > 0/i)
  assert.match(migration, /on conflict \(reminder_key\) do nothing/i)
  assert.match(migration, /'10 0 \* \* \*'/i)
})

test('completion feedback invitation fires only on a new completed event state', () => {
  const migration = read('supabase/migrations/20261205041917_phase4_event_feedback_invitation.sql')

  assert.match(migration, /create or replace function public\.enqueue_client_event_feedback_invitation\(\)/i)
  assert.match(migration, /new\.status::text = 'completed' and old\.status::text is distinct from 'completed'/i)
  assert.match(migration, /not exists \(\s*select 1 from public\.event_feedback/i)
  assert.match(migration, /'event_feedback'/i)
  assert.match(migration, /after update of status on public\.events/i)
  assert.match(migration, /revoke all on function public\.enqueue_client_event_feedback_invitation\(\) from public, anon, authenticated/i)
})
