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
