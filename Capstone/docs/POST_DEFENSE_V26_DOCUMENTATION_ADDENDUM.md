# MULTIVENT Post Defense Documentation Addendum

## Scope and delimitation policy summary

The ordinary voluntary Client cancellation policy is calculated for the affected eligible paid booking amount: 30 or more calendar days before the event is 100 percent refundable; 15 to 29 calendar days is 50 percent refundable; fewer than 15 calendar days is ordinarily non-refundable. A Client may make one no-fee rescheduling request, subject to relevant provider availability and acceptance. The policy does not remove mandatory consumer remedies or remedies for provider nonperformance, force majeure, or other lawful exceptions. An unpaid direct post-event balance is not made immediately due merely because a Client cancels a service that will not be performed.

## Provider contracts and booking management

Each Service Provider owns and uploads its own PDF contract. MULTIVENT stores the private document, shows the active version to the Client for the relevant booking, records the Client's typed electronic signature and explicit consent, and retains a booking-specific certificate with the provider contract version. The Client and matching Service Provider can retrieve the retained agreement. MULTIVENT does not author provider terms, and this product record does not itself determine legal enforceability.

Providers use booking-calendar data, compact Pending/Ongoing/Completed work summaries, booking-linked tasks, optional supplier-contact follow-ups, and daily role-scoped reminders. Clients cannot alter provider tasks. A provider cannot confirm a contract-required booking, and a Client cannot start payment for it, until the Client has signed the active booking contract.

## Payments, receipts, and direct settlement

Verified gateway payments can generate one printable receipt with the payment reference, itemized amounts, paid amount, and remaining balance. The receipt must not present an outstanding direct provider balance as paid. The normal calculation preserves a 5 percent platform markup and a 30 percent provider downpayment allocation. Where the downpayment route is used, the remaining 70 percent is settled directly with the provider after the event and is not a verified gateway payment simply because it is reported by a participant.

Settlement reminders run only for confirmed, post-event bookings with an unresolved direct provider balance. They stop when the balance is recorded as settled or the booking becomes ineligible, and are deduplicated per recipient and Asia/Manila date.

## Deterministic recommendations

The system first filters candidate services to active services in active categories, owned by active or verified providers. Event-specific recommendations preserve the existing category-budget, compatible guest-count, and schedule/availability checks. Within otherwise equivalent eligible results, the order is deterministic: average rating descending, review count descending, booking count descending for public category signals, then price where event recommendations require a price tie-breaker, then stable service identifier. Unrated services use average rating zero and review count zero, so they appear after rated eligible services but still remain discoverable when eligible. The average rating is the arithmetic mean of stored numeric service-review ratings, rounded to two decimal places for the public decision signal. This is a rule-based order, not a machine-learning ranking model.

## Coordinator packages and review metrics

Coordinators can create and manage only their own packages. A package uses provider/service references already recorded by MULTIVENT, and publication/booking checks require included providers to meet the configured active or verified status. Historical booking snapshots remain separate from later package edits.

Provider review performance uses completed bookings belonging to the provider whose events are also completed. The participation denominator is the number of distinct eligible Clients; the participation numerator is the number of distinct eligible Clients who submitted a review for one of those bookings. Participation percentage is numerator divided by denominator, and is unavailable rather than fabricated when the denominator is zero. Positive and negative sentiment counts include only processed written reviews with the matching stored sentiment label. Neutral, unprocessed, empty-comment, and failed-analysis reviews are excluded from those two sentiment percentages. Star-rating average and textual sentiment are separate measures.

## Final-document controls still requiring panel or institution input

The revised user manual now documents the implemented contract, receipt/settlement, cancellation, coordinator-package, provider-calendar/task, and review-performance flows. Its screenshot callouts are intentionally retained until they can be captured with approved privacy-safe test accounts.

- The source checklist says to clarify which figures should be removed or revised; no confirmed removal list was supplied, so no manuscript figures were deleted or renumbered.
- The institution-prescribed citation style and final reference formatting requirements were not supplied, so citations were not reformatted speculatively.
- Privacy-safe authenticated screenshots require approved test accounts and a capture environment. The User Manual identifies the contract, calendar/task, and role-specific flows that must be captured before final manuscript submission.
