# MULTIVENT post-defense backend audit

**Audit date:** 2026-12-05 (Asia/Manila)
**Scope:** Phase 0 only. This document records evidence and a safe plan; it does not authorize or apply database changes.

## Evidence and limitations

- Local repository: `Project-CaPoy`, branch `main`, commit `65da94e` (`Merge remote-tracking branch 'origin/main'`).
- Existing uncommitted work was preserved: `supabase/.temp/cli-latest`, `web/next-env.d.ts`, `Website/images/Wed.png`, two programmer-guide artifacts, and `web/AGENTS.md`.
- The requested source PDF, `MULTIVENT_Final_Revision_To_Do_List_Updated_Contracts (1).pdf`, is not present in the workspace. B01–B17 in the supplied V26 brief are the requirements used for this audit.
- Connected active Supabase project inspected read-only: `MULTIVENT` (`vkjmyyrxxzznbrgxzfyn`, PostgreSQL 17.6). A second `multivent` project is inactive and was not inspected or changed.
- Production migration history is in parity with `main`. On 2026-12-05, the ten previously pending `20261108`/`20261109` and `20261204000100`–`20261204000600` migrations were explicitly approved and applied to the active project. A post-apply `supabase db push --linked --dry-run` reported `upToDate: true`.

## Architecture summary

| Area | Evidence | Current role |
|---|---|---|
| Mobile client | `Capstone/src`, Expo/React Native 0.88, `@supabase/supabase-js` | Primary client/provider/coordinator workflows. |
| Staff web console | `Capstone/web`, Next.js | Administration, analytics, moderation, financial operations. |
| Static marketing site | `Capstone/Website` | Separate public website; not a backend authority. |
| Database | `Capstone/supabase/migrations`, legacy `Capstone/database` SQL | PostgreSQL schema, RPCs, triggers, RLS, ledger, booking policy. |
| Edge Functions | `Capstone/supabase/functions` | PayMongo checkout/webhook/reconciliation/refund test, sentiment analysis, review summary, reverse geocoding, staff-user creation. |
| Tests | `Capstone/tests/phase10` | Source-contract and pure-logic regression coverage. |

`profiles`, `roles`, `permissions`, `role_permissions`, and `user_roles` are the authority model. Provider ownership flows through `provider_profiles.user_id`; event ownership through `events.client_id`; booking ownership links client/event/provider/service. Production has RLS enabled on every listed public table. Sensitive workflows use `SECURITY DEFINER` RPCs with explicit identity checks and the later hardening migrations revoke anonymous access.

## Production schema snapshot

Read-only inspection found 44 profiles, 23 provider profiles, 175 services, 34 service packages, 324 events, 106 bookings, 75 payments, 195 financial transactions, 61 settlement records, 4 reviews, and 853 notifications. All listed public tables have RLS enabled.

Observed booking statuses: `requested` (9), `confirmed` (18), `completed` (11), `rejected` (5), `cancelled` (63). Observed event statuses: `planning` (13), `booking` (18), `payment_required` (5), `confirmed` (13), `completed` (21), `cancelled` (254). Observed payment statuses: `pending` (9), `paid` (14), `verified` (43), `cancelled` (9).

The deployed project has active PayMongo checkout, webhook, reconciliation, and test-refund functions; review-analysis and summarization functions are also active. The webhook is intentionally unauthenticated at the platform boundary and must rely on its own signature validation and server-only RPC. `paymongo-create-checkout` itself requires a bearer session and retains PayMongo secrets only inside the Edge Function.

## Existing workflow findings

### Booking and event lifecycle

The source and production RPC catalogue show a server-controlled lifecycle: client selection and idempotent request submission; provider `respond_to_provider_booking`; all-recipient acceptance gate; payment eligibility; verified settlement; provider completion through `mark_provider_booking_completed`; event completion after active services finish; cancellation/rescheduling/replacement paths. The live state distribution confirms historical, cancelled, active, and completed data exists.

The source contract allows statuses beyond the currently populated set in some contexts (`payment_required`, `paid`, `reschedule_proposed`, `expired`). The authoritative transition matrix must be captured from the deployed definitions and exercised in staging before changing lifecycle policy; no status constraint should be replaced merely because a status is absent from current data.

The seven-calendar-day lead rule is implemented in `20261107000300_minimum_advance_event_booking.sql`, client helper `src/lib/event-booking-lead-time.ts`, event/booking/payment triggers, and checkout preparation. It uses Manila calendar dates, not 168 hours.

### Payments and receivables

`src/lib/pricing.ts` and the Phase 5/V14/V16 migrations use a 5% platform markup, 30% provider initial allocation, and 35% client downpayment. The remaining 70% is a direct provider settlement rather than a fabricated MULTIVENT wallet balance. `payments`, `financial_transactions`, provider receivable/payout tables, settlement records, and external-payment confirmations keep the concepts separate.

PayMongo checkout starts with `prepare_my_paymongo_checkout_v16`, is created by `paymongo-create-checkout`, and becomes authoritative only through verified webhook/reconciliation RPCs. The system has 5 unverified checkout attempts older than 14 days. They are an operational review item, not audit-phase cleanup candidates.

### Reviews, recommendations, and sentiment

Completion-feedback flows already exist (`event_feedback`, `reviews`, `submit_event_service_feedback`, `submit_event_feedback_v2`, `mark_provider_booking_completed`). Production has four processed review analyses (three negative, one positive) and no duplicate `(booking_id, reviewer_id)` pairs. `analyze-review`, `analyze-feedback`, and `summarize-reviews` preserve the existing external sentiment/RAG integration boundary. The new local review-performance aggregation is not deployed.

Recommendation source order is intentionally retained by client helpers and the existing server recommendation RPCs. It is not yet proven to be the post-defense deterministic ranking specification required by B11.

### Contracts, tasks, packages, and categories

The local December revisions add private provider PDF version records, task records, verified client payment-receipt projection, review performance aggregation, coordinator-package verification gating, and admin category creation. Production lacks the contract-version and task tables, related RPCs, and the B14/B15 changes. The local contract revision is upload/versioning only: it does not implement client e-signature acceptance, countersignature, booking enforcement, or administrative review.

## Key risks

1. **Release verification:** production migration drift is resolved. Mobile/web behavior still needs a signed-in smoke test for the newly deployed RPCs because the local typecheck dependency block remains unresolved.
2. **Contract scope gap:** B01 asks for e-signatures; the current local migration supports only provider-owned PDFs and active-version replacement.
3. **Scheduled reminder gap:** no deployed cron/scheduler evidence was found for B08/B09. Existing notifications are event-triggered; do not describe them as daily or conditional scheduled reminders.
4. **Policy-sensitive finance:** changing the 14-day, 5%, 30/70, refund, or settlement rules can alter obligations. Those decisions remain blocked.
5. **Migration compatibility:** B05’s task table and B01 Storage bucket/policies need staged RLS, Data API grants, and client-call validation. No blanket table grants or RLS disablement are acceptable.
6. **Test drift:** lint passes, but typecheck is blocked by missing newly declared Expo modules; 12 source-contract tests are currently stale after UI work. See `progress.md`.

## Audit conclusion

The codebase has a substantial protected booking/payment foundation and the audited additive database release is now deployed. It is not ready to claim B01–B17 complete because e-signature and scheduled-reminder policy is unspecified and the baseline has unresolved dependency/test drift. Phase 1 implementation beyond this approved migration release remains conditional on the decisions and staging gates in `business-rule-decisions.md` and `database-migration-plan.md`.
