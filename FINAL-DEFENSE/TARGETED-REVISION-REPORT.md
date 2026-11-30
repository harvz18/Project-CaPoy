# Targeted System Fixes and Payment Workflow Revision

## Baseline

The repository was inspected on branch `tasklink` at `b3d08df`. Pre-existing
uncommitted QA artifacts and `tests/firestore.rules.test.cjs` changes were
preserved. The initial local test attempt was blocked by the sandbox's Node
worker-spawn restriction; the same suites were subsequently run successfully
with the permitted test-worker execution.

## Service-fee receipt upload

- The existing private Firestore-backed `paymentProofFiles` upload mechanism
  was retained; no public Storage path or reduced access control was added.
- Receipt uploads now retain a local image URI/name for an immediate preview,
  can be removed or replaced before submission, and continue to use the
  canonical private proof path for trusted submission.
- The outstanding-fee screen provides a post-submission **Accept Worker**
  action. It uses the same trusted assignment path as the original workflow.

## Individual identity review

- Existing per-document verification and rejection routes remain the source
  of truth and retain reviewer, timestamp, reason, and audit information.
- The portal's credential controls are now responsive card-like grid items,
  with a visible **Verify all eligible** action.
- Verify All is additive: it cannot overwrite verified review history or
  silently approve rejected/resubmission-required documents.

## Fixed five-kilometre discovery radius

- Discovery and Smart Match now use one fixed 5 km maximum regardless of a
  legacy `preferredRadiusKm` value.
- Radius selectors were removed from the worker service-area screen, maps show
  a fixed 5,000 m discovery circle, and UI copy states `Nearby tasks · Within
  5 km`.
- Task execution geofencing remains task-specific and unchanged.

## Pre-acceptance service-fee flow

1. The employer selects an applicant and taps Accept Worker.
2. A trusted pre-acceptance operation creates/retrieves a fee obligation bound
   to that applicant and agreed wage, without assigning the worker.
3. The employer uploads and submits the separate TASKLINK receipt.
4. `submitted_for_review` permits the existing trusted acceptance operation;
   `pending_payment`, rejected, or mismatched obligations do not.
5. Superadmin review remains independent. Only `verified` service fees count
   as revenue and final task completion remains gated by verification.

The implementation preserves the Cash PIN and direct employer-to-worker GCash
workflows. A rejected platform receipt after acceptance does not remove the
worker assignment, but the existing outstanding-fee and final-completion gates
remain active.

## Verification

Passed locally:

- `npm.cmd test` — 105 workflow, 5 preflight, and 42 Functions tests.
- `npm.cmd --prefix admin-api test` — 5 tests.
- `npm.cmd --prefix admin-portal run build` — production build.
- `node --check functions/index.js`
- `node --check admin-api/server.js`
- `git diff --check`

No production Firebase records were changed, no service was deployed, and no
real GCash payment was performed. Live device receipt selection, live
Superadmin review, and emulator security-rule testing remain release/QA steps.
