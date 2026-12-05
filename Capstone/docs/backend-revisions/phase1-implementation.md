# Post-defense Phase 1 implementation

**Completed:** 2026-12-05 (Asia/Manila)
**Production project:** `MULTIVENT` (`vkjmyyrxxzznbrgxzfyn`)

## Delivered scope

- Preserved the existing server-controlled booking lifecycle and seven-Manila-calendar-day booking rule.
- Added `get_my_provider_booking_calendar(window_start, window_end)`, a provider-scoped calendar response grouped by local date. It exposes only that provider's non-closed booking requests and active scheduled services, for a maximum 94-day requested range.
- Extended provider tasks additively with a related booking, precise `due_at` timestamp, and `contact_follow_up` marker.
- Added `create_my_provider_task_v2(...)`, which derives the provider and eligible booking from the authenticated session. The previous date-only task RPC remains available for existing app versions.
- Updated the provider task form to collect and validate a Manila due time and contact-follow-up marker.
- Added `provider_reminder_deliveries`, a server-only RLS-protected idempotency record.
- Added `run_phase1_daily_provider_reminders()` and scheduled it once with pg_cron for 08:00 Asia/Manila (00:00 UTC). It notifies providers about pending requests, confirmed events occurring today or tomorrow, and incomplete tasks due today or earlier. Cancelled/rejected/expired bookings are excluded.

## Production verification

- Migration `20261205033751_phase1_booking_management_completion.sql` applied successfully.
- Production contains all new task columns and all three new functions.
- `provider_reminder_deliveries` has row-level security enabled and no client-table grant.
- `create_my_provider_task_v2` is executable by `authenticated`; the reminder runner is not executable by `authenticated`.
- Exactly one job named `multivent-phase1-daily-provider-reminders` is scheduled with `0 0 * * *`.
- Final `supabase db push --linked --dry-run` reported production is up to date.

## Validation

- `npm.cmd run lint`: pass.
- `npm.cmd run typecheck`: pass.
- `npm.cmd run test:phase10`: 187 pass, 12 known stale source-contract failures unrelated to this Phase 1 change.

## Remaining follow-up

Run a signed-in provider smoke test after the mobile build is released: create a task, verify calendar visibility, and confirm the following morning's scheduled reminder delivery in a non-critical account. B08 settlement reminders and B01 e-signatures remain out of Phase 1 scope.
