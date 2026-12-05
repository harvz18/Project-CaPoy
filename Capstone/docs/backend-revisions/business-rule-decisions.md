# Business-rule decision register

These decisions are deliberately not silently resolved in code. “Implemented behavior” is descriptive, not approval to preserve or change it.

| Topic | Confirmed requirement / implemented behavior | Conflict or unresolved decision | Safe next step |
|---|---|---|---|
| 1. Seven-day eligibility | Client and production backend enforce seven Manila calendar days. | Does it apply identically to rescheduling, replacement bookings, coordinator-only packages, and existing historical events? | Approve scope and exception authority before lifecycle changes. |
| 2. Payment deadline | Existing V11 code refers to a secured 14-day payout/availability window; production also has five unverified attempts older than 14 days. | Is this a client checkout deadline, provider receivable release rule, reminder threshold, or all three? | Preserve current behavior; define each clock, start time, timezone, and consequence. |
| 3. Platform markup | Existing client and payment logic uses 5% of provider price. | Whether the rate is immutable per booking, configurable prospectively, tax-inclusive, and who may change it. | Keep historical snapshots; approve a versioned rate policy. |
| 4. 30% / 70% | Existing calculation: provider 30% initial allocation, platform 5%, client downpayment 35%; remaining provider 70% direct settlement. | Whether full PayMongo collection changes direct settlement or provider payout rules. | Do not alter calculations until finance owner approves the customer/provider contract wording. |
| 5. Gateway/platform fees | Existing data separates service subtotal, platform fee, client total, and PayMongo/settlement context. | Gateway charge bearer and whether it is displayed separately are not established by V26. | Maintain separation; approve display and accounting treatment. |
| 6. Cancellation/refunds | Existing V11/V14/V16 pathways protect holds, create refund obligations, and distinguish wallet credits/demo test refunds from external transfer completion. | Policy thresholds, partial refund rules, and manual override authority require a signed policy. | No automatic backfill or payout/refund rewrite; test approved policy on staging. |
| 7. Rescheduling | Existing client reschedule RPC performs availability/schedule checks. | Deadline, fee, provider-consent, and re-payment semantics are not specified. | Define eligible statuses/date window and preserve original booking snapshot. |
| 8. Missing active contracts | Local B01 has a provider PDF upload/version record only. | Whether old providers can retain bookings, are blocked from new services, or need grace period. | Adopt a rollout and grandfathering policy before contract enforcement. |
| 9. E-signature method | None implemented. | Typed name, checkbox, uploaded signed PDF, third-party signature, or qualified signature have different legal/evidentiary properties. | Product/legal owner selects method, evidence fields, retention, and consent text. |
| 10. Provider countersignature | None implemented. | Is provider signature enough; must client and/or MULTIVENT countersign? | Decide parties and ordering before B01 expands its schema. |
| 11. Administrative contract review | None implemented. | Whether review is required before publication, booking, or only escalation. | Define reviewers, SLA, rejection reason, and audit visibility. |
| 12. Receipt seal | Local B06 would expose reconciled verified checkout details. | “Seal” may mean visual brand, cryptographic verification, fiscal receipt, or staff approval. | Define meaning; never imply tax/legal certification without authority. |
| 13. Direct-payment verification authority | Existing provider external-payment confirmation is provider-supplied; verified PayMongo is server/webhook supplied. | Who may verify the final 70% direct settlement and what evidence is sufficient? | Keep labels distinct; approve role, evidence, dispute, and audit workflow. |
| 14. Settlement reminder recipients | Notification infrastructure exists, no scheduled rule. | Client only, provider, coordinator, staff, and escalation cadence are unspecified. | Approve recipient/preference/suppression matrix. |
| 15. Coordinator verification exceptions | Pending B14 blocks non-`active`/`verified` providers from active package publication. | Existing/historical packages and emergency/staff exceptions are not defined. | Preserve history; define exception owner and audit requirement. |
| 16. Participation denominator | Local B17 counts distinct clients with completed provider bookings and distinct such clients who reviewed. | Per provider, per booking, per service, timeframe, and cancelled/replacement treatment need approval. | Approve denominator; label metric clearly in UI. |
| 17. Neutral/unlabeled sentiment | Production analyzer and local B17 handle positive/negative processed comments. | Neutral/unlabeled/failed analysis should not be folded into positive/negative silently. | Display as excluded/unknown until a third-class policy is approved. |

## Decisions required before implementation

1. B01 signature, countersignature, review, enforcement, and historical-provider policy.
2. B08/B09 reminder schedule, timezone, consent/preferences, recipients, and duplicate suppression.
3. Financial deadline, direct-settlement verification, gateway-cost, cancellation/refund, and reschedule policies.
4. B11 ranking factors and tie-breakers.
5. B12 normalized-tag requirement and governance.
6. B14 exception handling and B17 denominator/sentiment definitions.

Until those decisions exist, independent additive work may proceed only where it cannot alter booking eligibility, financial obligation, historical records, or authorization.
