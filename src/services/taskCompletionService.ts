import { postTrustedApi } from "./trustedApi";

/**
 * Completion changes the task and releases the assigned worker together. The
 * trusted API owns that compound transition so tasks accepted before the
 * worker became actively busy can still finish safely.
 */
export async function confirmTaskFinished(taskId: string) {
  await postTrustedApi("/api/tasks/finish", { taskId });
}
