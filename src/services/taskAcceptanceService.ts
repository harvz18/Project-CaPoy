import { postTrustedApi } from "./trustedApi";

export type TaskerScheduleEligibility = {
  eligible: boolean;
  message: string;
};

export type AcceptanceFeePreparation = {
  ok: true;
  created: boolean;
  feeStatus: "not_due" | "pending_payment" | "submitted_for_review" | "verified" | "rejected" | "overdue";
  taskId: string;
  workerId: string;
};

/** The server is the source of truth because only it can safely inspect the
 * tasker's other confirmed assignments without exposing them to an employer. */
export function checkTaskerScheduleEligibility(taskId: string, workerId: string) {
  return postTrustedApi<TaskerScheduleEligibility>("/api/tasks/acceptance-eligibility", { taskId, workerId });
}

/** Creates/retrieves the candidate-bound fee obligation without assigning the
 * worker.  Acceptance is permitted only after the receipt is submitted. */
export function prepareTasklinkFeeForAcceptance(taskId: string, workerId: string) {
  return postTrustedApi<AcceptanceFeePreparation>("/api/tasks/prepare-acceptance-fee", { taskId, workerId });
}

export function acceptTaskerApplication(taskId: string, workerId: string) {
  return postTrustedApi<{ ok: true; status: "Accepted" }>("/api/tasks/accept-application", { taskId, workerId });
}

export type FeeSubmissionAcceptanceResult =
  | { ok: true; status: "Accepted"; paymentSubmitted: true; acceptancePending: false }
  | { ok: false; paymentSubmitted: true; acceptancePending: true; message: string };

/** Submits the selected receipt and continues the original acceptance intent.
 * A partial result means the receipt is already safely pending financial
 * review and only the assignment needs a retry. */
export function submitTasklinkFeeAndAcceptWorker(
  taskId: string,
  workerId: string,
  receiptPath: string,
  transactionReference: string
) {
  return postTrustedApi<FeeSubmissionAcceptanceResult>("/api/tasks/submit-fee-and-accept", {
    taskId,
    workerId,
    receiptPath,
    transactionReference: transactionReference.trim()
  });
}
