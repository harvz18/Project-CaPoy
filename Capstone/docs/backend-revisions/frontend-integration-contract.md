# Frontend integration contract for backend revisions

This is the consumer contract for the currently local, not-yet-deployed December backend revisions. Frontends must feature-detect/deploy-coordinate these calls and show safe errors rather than assume they exist.

| Feature | Client call / source | Input | Success contract | Safety requirement |
|---|---|---|---|---|
| Verified receipt | `get_my_verified_payment_receipt(target_event_id)` via `src/lib/payment-receipt.ts` | Owned event UUID | Payment id, verification date, itemized service subtotal/platform fee/charge/paid/remaining totals. | Only show after successful RPC; never label direct provider settlement as PayMongo-verified. |
| Provider contract | Storage `provider-contracts/<auth.uid()>/…`, then `activate_my_provider_contract(path, filename)` via `src/lib/provider-contracts.ts` | PDF ≤10 MB, filename ≤255 | New active document metadata; prior active version becomes inactive. | Validate PDF header locally, but rely on RPC/Storage policy. Do not call it a signed contract. |
| Provider task | `create_my_provider_task(eventId,title,dueDate)` and `set_my_provider_task_completed(id,completed)` via `src/lib/provider-tasks.ts` | Existing provider-booked event; non-empty title; ISO date | Task UUID or success. | Do not permit client-provided provider/event ownership; backend derives it. |
| Review performance | `get_my_provider_review_performance()` via `src/lib/provider-review-performance.ts` | None | Counts, nullable average, eligible/submitted participant counts, positive/negative counts, latest 20 reviews. | Render missing denominator as em dash/unavailable; do not infer neutral percentage. |
| Coordinator package options | `get_coordinator_package_service_options()` and package save/status RPCs via `src/lib/coordinator.ts` | Coordinator session; service IDs | Provider/account/service statuses, availability, price fields. | Prevent publish on returned blockers; server remains authority. |
| Category creation | `admin_create_service_category(name, description)` via `src/lib/category-creation.ts` | Normalized name ≤80, description ≤500 | New category UUID. | Show permission/duplicate errors; never direct-insert categories from browser. |

## Existing workflow integration rules

- Treat server booking/event/payment statuses as authoritative. UI may explain, filter, and route; it must not mark a payment verified or a booking completed by local state alone.
- Preserve quote and payment snapshots. A present-day service/package price cannot rewrite history.
- Use Manila calendar-day handling for B04 and display the backend rejection message intact.
- Keep platform fee, provider initial allocation, verified amount paid, remaining direct settlement, and external refund state distinct in copy and arithmetic.
- All alert/reminder UI must be event-driven until B08/B09 scheduler policy and backend behavior are approved.
- Do not expose service-role keys, PayMongo secrets, webhook secrets, or unmasked payout information to Expo/Next clients.

## Release ordering

1. Apply and validate the backend migrations in staging.
2. Release compatible mobile/web clients that call the new RPCs behind safe fallback behavior.
3. Promote only after staging checks and migration-history parity are documented.
4. Enable product entry points after the production migration is verified; never use a client-side workaround that weakens RLS or Storage policies.
