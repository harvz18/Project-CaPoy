# Additive database migration and recovery plan

## Current state

The ten migrations below were explicitly approved and applied directly to the active production project on 2026-12-05. A post-release dry run reports migration parity. This plan remains the recovery and future-release reference.

| Order | Migration | Purpose | Dependencies |
|---:|---|---|---|
| 1 | `20261108000100_photography_services_are_per_event.sql` | Converts existing Photography service pricing units to `event`. | **Data update:** review affected active/historical service records. |
| 2 | `20261109000200_unified_admin_feedback_directory.sql` | Staff feedback directory/detail RPCs. | Reviews, coordinator reviews, event feedback, permission helper. |
| 3 | `20261109000300_coordinator_review_sentiment_support.sql` | Adds coordinator review analysis fields and queues existing written reviews. | Coordinator reviews, sentiment-analysis deployment. |
| 4 | `20261109000400_event_organizer_category_analytics.sql` | Coordinator-aware Event Organizer analytics RPC. | Categories, coordinator profiles, events, reviews. |
| 5 | `20261204000100_verified_client_payment_receipt.sql` | Owner-scoped, reconciled verified-payment receipt projection. | V14/V16 payment and PayMongo attempt tables. |
| 6 | `20261204000200_provider_contract_versions.sql` | Private PDF bucket, active-version table, provider upload/activation RPC. | `profiles`, `provider_profiles`, Storage. |
| 7 | `20261204000300_provider_management_tasks.sql` | Provider-owned event follow-up tasks. | `provider_profiles`, `events`, `bookings`. |
| 8 | `20261204000400_provider_review_participation.sql` | Provider review/participation aggregation RPC. | `reviews`, `bookings`, `events`, `services`. |
| 9 | `20261204000500_coordinator_package_verification.sql` | Verified-provider publication gate and deactivation trigger. | Coordinator package RPCs/tables; provider verification statuses. |
| 10 | `20261204000600_admin_create_service_category.sql` | Permission-gated category creation RPC. | Roles, permissions, `has_permission`, audit logs, categories. |

## Pre-apply gates for future releases

1. Use the approved **staging** project only; never point QA at the active production project.
2. Restore clean dependencies with the lockfile, then clear the current typecheck dependency block.
3. Record a production backup/restore point and an immutable migration-history export.
4. Run read-only preflight queries: duplicate normalized category names, invalid provider verification values, active coordinator packages containing unverified providers, payment/attempt reconciliation mismatches, and Storage object paths that do not meet the contract prefix rule.
5. Confirm the B01/B06/B14/B15 business decisions relevant to the migration. B01 must not be advertised as electronic signing until a later approved migration implements it.
6. Run `supabase db push --linked --dry-run` against staging after confirming CLI version/help and project reference; inspect the generated plan before applying.

## Staging validation sequence

1. Apply migrations in the exact timestamp order above to a disposable/staging branch.
2. Inspect RLS, grants, policies, triggers, bucket privacy, and function execute privileges. Anonymous access must remain denied for the six new RPCs.
3. Exercise positive and negative identity cases for every new RPC; use separate client/provider/coordinator/admin sessions.
4. Validate existing booking, payment, review, coordinator-package, and admin operations with pre-existing records.
5. Run the Phase 10 suite, typecheck, lint, and relevant manual mobile/web checks.
6. Compare staging migration history, table metadata, function signatures, and Edge Function versions with the expected release record.

## Forward recovery and rollback posture

These migrations are additive and transactional. Do not rollback production by dropping tables, buckets, functions, policies, or historical rows. If a post-release defect appears:

- stop exposure in the client with a compatible feature flag or hide the affected entry point;
- add a narrow corrective forward migration after reproducing in staging;
- retain contract versions, task records, receipts, audit records, and package history;
- for B14, deactivate a problematic package rather than remove its historical items;
- document the incident and migration version in `progress.md`.

## Compatibility notes

- Existing clients must tolerate unavailable receipt/contract/task/review-performance responses until the app and database versions are released together.
- No migration changes existing primary keys, foreign keys, booking records, payment records, identities, or deletes data.
- The B14 migration changes future publication and can deactivate active packages with unverified providers. Count and review affected packages in staging first; production currently has zero such active packages according to the audit query.
- Storage access should be tested through the client SDK; a private bucket and row policy must not be relaxed to fix a client integration problem.
