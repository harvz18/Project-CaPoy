import {
  collection,
  deleteField,
  doc,
  increment,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Transaction
} from "firebase/firestore";
import { Timestamp } from "firebase/firestore";
import {
  assertCanApply,
  assertCanRejectApplicant,
  assertCanWithdraw,
  assertTaskTransition,
  TaskActor
} from "../domain/taskWorkflow";
import { DurationUnit, Payment, PaymentMethod, PaymentStatus, PricingMode, ScheduleMode, Task, TaskHistoryEvent, TaskMatch, TaskStatus, TaskTerms, UserProfile } from "../types";
import { normalizePhilippineMobileNumber } from "../domain/gcashPayment";
import { isPaymentProofPathForTask } from "../utils/paymentProof";
import { canEditTaskTerms, getChangedTaskTermKeys, getTaskTerms, hasPendingTaskChange, makeTaskChangeRequest, summarizeTaskTermChanges } from "../domain/taskTerms";
import { assertCanCancelTask, assertValidCancellationReason, isCancellationActorRole } from "../domain/cancellation";
import { auth, db } from "./firebase";
import { getApplicationDeadline } from "../domain/taskExpiry";
import { isTaskPastApplicationDeadline } from "../domain/taskExpiry";

function requireDb() {
  if (!db) throw new Error("Firebase is not configured. Please check the EXPO_PUBLIC_FIREBASE_* values.");
  return db;
}

function requireAuthActor(actor: TaskActor) {
  if (!auth?.currentUser || auth.currentUser.uid !== actor.id) {
    throw new Error("Your authentication session does not match this action.");
  }
}

function withoutUndefined<T extends object>(value: T) {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as Partial<T>;
}

export type TaskInput = {
  draftId?: string;
  clientId: string;
  title: string;
  description: string;
  category: string;
  location: string;
  locationAddress?: string;
  latitude?: number;
  longitude?: number;
  geofenceRadius?: number;
  locationCapturedAt?: string;
  locationAccuracyMeters?: number;
  locationSource?: Task["locationSource"];
  requiredCapability?: string;
  requiredCapabilities?: string[];
  wage: string;
  estimatedDuration: string;
  durationValue: number;
  durationUnit: DurationUnit;
  scheduleStart?: string;
  scheduleEnd?: string;
  scheduleMode?: ScheduleMode;
  scheduleDate?: string;
  pricingMode: PricingMode;
  perks: string[];
  paymentMethod: PaymentMethod;
};

export function subscribeToTasksForUser(
  user: UserProfile,
  onChange: (tasks: Task[]) => void,
  onError: (error: Error) => void
) {
  if (!db) {
    onChange([]);
    return () => undefined;
  }
  const taskQueries = user.role === "client"
    ? [query(collection(db, "tasks"), where("clientId", "==", user.id))]
    : [
        query(collection(db, "tasks"), where("status", "in", ["Finding Workers", "Applied"])),
        query(collection(db, "tasks"), where("applicantIds", "array-contains", user.id)),
        query(collection(db, "tasks"), where("workerId", "==", user.id))
      ];
  const buckets = taskQueries.map(() => [] as Task[]);
  const emit = () => {
    const uniqueTasks = new Map<string, Task>();
    buckets.flat().forEach((task) => uniqueTasks.set(task.id, task));
    const visibleTasks = [...uniqueTasks.values()].map((task) =>
      user.role === "client" && (task.status === "Finding Workers" || task.status === "Applied") && isTaskPastApplicationDeadline(task)
        ? { ...task, status: "Expired" as const }
        : task
    );
    onChange(visibleTasks.sort(
      (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
    ));
  };
  const unsubscribers = taskQueries.map((taskQuery, index) => onSnapshot(
    taskQuery,
    (snapshot) => {
      buckets[index] = snapshot.docs.map((taskDoc) => ({ id: taskDoc.id, ...taskDoc.data() }) as Task);
      emit();
    },
    onError
  ));
  return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}

export function subscribeToTaskMatchesForUser(
  user: UserProfile,
  onChange: (matches: TaskMatch[]) => void,
  onError: (error: Error) => void
) {
  if (!db) {
    onChange([]);
    return () => undefined;
  }
  const field = user.role === "client" ? "clientId" : "workerId";
  return onSnapshot(
    query(collection(db, "taskMatches"), where(field, "==", user.id)),
    (snapshot) => onChange(snapshot.docs.map(
      (matchDoc) => ({ id: matchDoc.id, ...matchDoc.data() }) as TaskMatch
    )),
    onError
  );
}

export function subscribeToPayment(
  taskId: string,
  onChange: (payment: Payment | undefined) => void,
  onError: (error: Error) => void
) {
  if (!db) {
    onChange(undefined);
    return () => undefined;
  }
  return onSnapshot(doc(db, "payments", taskId), (snapshot) => {
    onChange(snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() } as Payment) : undefined);
  }, onError);
}

export async function createTaskInFirestore(input: TaskInput) {
  const firestore = requireDb();
  requireAuthActor({ id: input.clientId, role: "client" });
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.parse(now) + 7 * 24 * 60 * 60 * 1000).toISOString();
  const applicationDeadline = getApplicationDeadline({
    expiresAt,
    scheduleMode: input.scheduleMode ?? "fixed",
    scheduleStart: input.scheduleStart,
    scheduleDate: input.scheduleDate
  });
  const taskRef = doc(collection(firestore, "tasks"));
  const task = withoutUndefined({
    clientId: input.clientId,
    applicantIds: [],
    title: input.title,
    description: input.description,
    category: input.category,
    location: input.location,
    locationAddress: input.locationAddress ?? input.location,
    latitude: input.latitude,
    longitude: input.longitude,
    geofenceRadius: input.geofenceRadius ?? 500,
    locationCapturedAt: input.locationCapturedAt,
    locationAccuracyMeters: input.locationAccuracyMeters,
    locationSource: input.locationSource,
    requiredCapability: input.requiredCapability ?? input.requiredCapabilities?.[0] ?? input.category,
    requiredCapabilities: input.requiredCapabilities,
    wage: input.wage,
    estimatedDuration: input.estimatedDuration,
    durationValue: input.durationValue,
    durationUnit: input.durationUnit,
    scheduleMode: input.scheduleMode ?? "fixed",
    scheduleDate: input.scheduleMode === "anytime" ? input.scheduleDate : undefined,
    scheduleStart: input.scheduleMode === "anytime" ? undefined : input.scheduleStart,
    scheduleEnd: input.scheduleMode === "anytime" ? undefined : input.scheduleEnd,
    pricingMode: input.pricingMode,
    perks: input.perks,
    status: "Finding Workers" as const,
    paymentMethod: input.paymentMethod,
    paymentStatus: "Pending" as const,
    expiresAt,
    applicationDeadlineAt: Timestamp.fromMillis(applicationDeadline ?? Date.parse(expiresAt)),
    createdAt: now,
    updatedAt: now
  }) as Omit<Task, "id">;
  const batch = writeBatch(firestore);
  batch.set(taskRef, task);
  batch.set(doc(firestore, "payments", taskRef.id), {
    id: taskRef.id,
    taskId: taskRef.id,
    clientId: input.clientId,
    paymentMethod: input.paymentMethod,
    paymentStatus: "Pending",
    createdAt: now,
    updatedAt: now
  });
  if (input.draftId) {
    batch.delete(doc(firestore, "taskDrafts", input.draftId));
  }
  await batch.commit();
  return { id: taskRef.id, ...task } as Task;
}

/**
 * Updates an unassigned task immediately. Once a worker has been accepted the
 * same edit becomes a terms-change request; the live task is not changed until
 * that worker accepts it. This keeps an agreed task from changing silently.
 */
export async function updateTaskTermsInFirestore(taskId: string, terms: TaskTerms, actor: UserProfile) {
  const firestore = requireDb();
  requireAuthActor({ id: actor.id, role: actor.role });
  const taskRef = doc(firestore, "tasks", taskId);
  const now = new Date().toISOString();

  await runTransaction(firestore, async (transaction) => {
    const taskSnapshot = await transaction.get(taskRef);
    if (!taskSnapshot.exists()) throw new Error("Task not found.");
    const task = { id: taskSnapshot.id, ...taskSnapshot.data() } as Task;
    if (actor.role !== "client" || !canEditTaskTerms(task, actor.id)) {
      throw new Error("Posted task details cannot be edited. Cancel the task if it can no longer proceed.");
    }
    if (hasPendingTaskChange(task)) {
      throw new Error("Wait for the assigned worker to respond to the pending change request.");
    }

    const previousTerms = getTaskTerms(task);
    const changedFields = getChangedTaskTermKeys(previousTerms, terms);
    if (!changedFields.length) throw new Error("No task details were changed.");
    const changedSummary = summarizeTaskTermChanges(changedFields);

    if (task.workerId) {
      if (task.status !== "Accepted") {
        throw new Error("Changes to an assigned task can only be proposed before work starts.");
      }
      const changeRequest = makeTaskChangeRequest(task, terms, actor.id, now);
      transaction.update(taskRef, { changeRequest, updatedAt: now });
      setWorkflowNotification(transaction, {
        id: `${taskId}_terms-change_${changeRequest.version}_${task.workerId}`,
        userId: task.workerId,
        taskId,
        createdBy: actor.id,
        notificationType: "Task changes need your review",
        message: `${task.title} has proposed changes to ${changedSummary}. Review the task before starting work.`,
        createdAt: now
      });
      return;
    }

    transaction.update(taskRef, { ...toTaskTermsUpdate(terms), updatedAt: now });
    (task.applicantIds ?? []).forEach((workerId) => {
      setWorkflowNotification(transaction, {
        id: `${taskId}_task-update_${now}_${workerId}`,
        userId: workerId,
        taskId,
        createdBy: actor.id,
        notificationType: "Task updated",
        message: `${task.title} was updated: ${changedSummary}. Review the latest details.`,
        createdAt: now
      });
    });
  });
}

export async function respondToTaskChangeRequestInFirestore(
  taskId: string,
  accept: boolean,
  actor: UserProfile
) {
  const firestore = requireDb();
  requireAuthActor({ id: actor.id, role: actor.role });
  const taskRef = doc(firestore, "tasks", taskId);
  const now = new Date().toISOString();

  await runTransaction(firestore, async (transaction) => {
    const taskSnapshot = await transaction.get(taskRef);
    if (!taskSnapshot.exists()) throw new Error("Task not found.");
    const task = { id: taskSnapshot.id, ...taskSnapshot.data() } as Task;
    const changeRequest = task.changeRequest;
    if (actor.role !== "worker" || task.workerId !== actor.id || !changeRequest || changeRequest.status !== "Pending") {
      throw new Error("There is no pending task change request for you to review.");
    }

    const nextRequest = { ...changeRequest, status: accept ? "Accepted" as const : "Rejected" as const, decidedAt: now };
    const updates: Record<string, unknown> = { changeRequest: nextRequest, updatedAt: now };
    if (accept) Object.assign(updates, toTaskTermsUpdate(changeRequest.proposedTerms));
    transaction.update(taskRef, updates);
    setWorkflowNotification(transaction, {
      id: `${taskId}_terms-change-${accept ? "accepted" : "rejected"}_${changeRequest.version}_${task.clientId}`,
      userId: task.clientId,
      taskId,
      createdBy: actor.id,
      notificationType: accept ? "Task changes accepted" : "Task changes declined",
      message: accept
        ? `${actor.fullName} accepted the proposed changes to ${task.title}.`
        : `${actor.fullName} declined the proposed changes to ${task.title}.`,
      createdAt: now
    });
  });
}

function toTaskTermsUpdate(terms: TaskTerms): Record<string, unknown> {
  return {
    ...withoutUndefined(terms),
    scheduleDate: terms.scheduleMode === "anytime" ? terms.scheduleDate : deleteField(),
    scheduleStart: terms.scheduleMode === "anytime" ? deleteField() : terms.scheduleStart,
    scheduleEnd: terms.scheduleMode === "anytime" ? deleteField() : terms.scheduleEnd
  };
}

export async function applyToTask(taskId: string, worker: UserProfile, proposedAmount?: string) {
  const firestore = requireDb();
  const actor: TaskActor = { id: worker.id, role: worker.role, capabilities: worker.capabilities, skills: worker.skills };
  requireAuthActor(actor);
  const taskRef = doc(firestore, "tasks", taskId);
  const matchRef = doc(firestore, "taskMatches", `${taskId}_${worker.id}`);
  const now = new Date().toISOString();
  let applicationNotification: WorkflowNotification | undefined;
  await runTransaction(firestore, async (transaction) => {
    const taskSnapshot = await transaction.get(taskRef);
    if (!taskSnapshot.exists()) throw new Error("Task not found.");
    const task = { id: taskSnapshot.id, ...taskSnapshot.data() } as Task;
    const normalizedBid = proposedAmount?.trim();
    assertCanApply(task, actor, normalizedBid);
    transaction.set(matchRef, {
      id: matchRef.id, taskId, workerId: worker.id, clientId: task.clientId,
      acceptanceStatus: "Applied", ...(normalizedBid ? { proposedAmount: normalizedBid } : {}),
      createdAt: now, updatedAt: now
    });
    transaction.update(taskRef, {
      status: "Applied",
      applicantIds: [...(task.applicantIds ?? []), worker.id],
      lastApplicationWorkerId: worker.id,
      lastApplicationMatchId: matchRef.id,
      lastApplicationAction: "Applied",
      updatedAt: now
    });
    applicationNotification = {
      id: `${taskId}_application_${worker.id}`,
      userId: task.clientId,
      taskId,
      createdBy: worker.id,
      notificationType: "Worker application",
      message: task.pricingMode === "bidding"
        ? `${worker.fullName} offered ₱${normalizedBid} for ${task.title}.`
        : `${worker.fullName} applied to ${task.title}.`,
      createdAt: now
    };
  });

  // A notification is useful but must never roll back a valid application.
  if (applicationNotification) {
    const { id, ...notification } = applicationNotification;
    await setDoc(doc(firestore, "notifications", id), { ...notification, readStatus: false }).catch(() => undefined);
  }
  await setDoc(doc(firestore, "notifications", `${taskId}_application_confirmation_${worker.id}`), {
    userId: worker.id,
    taskId,
    createdBy: worker.id,
    notificationType: "Application submitted",
    message: proposedAmount ? `Your offer of ₱${proposedAmount.trim()} was submitted.` : "Your application was submitted successfully.",
    readStatus: false,
    createdAt: now
  }).catch(() => undefined);
}

export async function withdrawTaskApplication(taskId: string, worker: UserProfile) {
  const firestore = requireDb();
  const actor: TaskActor = { id: worker.id, role: worker.role };
  requireAuthActor(actor);
  const taskRef = doc(firestore, "tasks", taskId);
  const matchRef = doc(firestore, "taskMatches", `${taskId}_${worker.id}`);
  const now = new Date().toISOString();
  await runTransaction(firestore, async (transaction) => {
    const [taskSnapshot, matchSnapshot] = await Promise.all([transaction.get(taskRef), transaction.get(matchRef)]);
    if (!taskSnapshot.exists() || !matchSnapshot.exists()) throw new Error("Application not found.");
    const task = { id: taskSnapshot.id, ...taskSnapshot.data() } as Task;
    const match = matchSnapshot.data() as TaskMatch;
    assertCanWithdraw(task, actor, match.acceptanceStatus);
    const applicantIds = (task.applicantIds ?? []).filter((id) => id !== worker.id);
    transaction.update(matchRef, { acceptanceStatus: "Withdrawn", withdrawnAt: now, updatedAt: now });
    transaction.update(taskRef, {
      applicantIds,
      status: applicantIds.length ? "Applied" : "Finding Workers",
      lastApplicationWorkerId: worker.id,
      lastApplicationMatchId: matchRef.id,
      lastApplicationAction: "Withdrawn",
      updatedAt: now
    });
    setWorkflowNotification(transaction, {
      id: `${taskId}_withdrawn_${worker.id}`, userId: task.clientId, taskId, createdBy: worker.id,
      notificationType: "Application withdrawn",
      message: `${worker.fullName} withdrew their application for ${task.title}.`, createdAt: now
    });
  });
}

export async function rejectTaskApplication(taskId: string, workerId: string, client: UserProfile) {
  const firestore = requireDb();
  const actor: TaskActor = { id: client.id, role: client.role };
  requireAuthActor(actor);
  const taskRef = doc(firestore, "tasks", taskId);
  const matchRef = doc(firestore, "taskMatches", `${taskId}_${workerId}`);
  const now = new Date().toISOString();
  await runTransaction(firestore, async (transaction) => {
    const [taskSnapshot, matchSnapshot] = await Promise.all([transaction.get(taskRef), transaction.get(matchRef)]);
    if (!taskSnapshot.exists() || !matchSnapshot.exists()) throw new Error("Application not found.");
    const task = { id: taskSnapshot.id, ...taskSnapshot.data() } as Task;
    const match = matchSnapshot.data() as TaskMatch;
    assertCanRejectApplicant(task, actor, workerId, match.acceptanceStatus);
    const applicantIds = (task.applicantIds ?? []).filter((id) => id !== workerId);
    transaction.update(matchRef, { acceptanceStatus: "Rejected", rejectedAt: now, updatedAt: now });
    transaction.update(taskRef, {
      applicantIds,
      status: applicantIds.length ? "Applied" : "Finding Workers",
      lastApplicationWorkerId: workerId,
      lastApplicationMatchId: matchRef.id,
      lastApplicationAction: "Rejected",
      updatedAt: now
    });
    setWorkflowNotification(transaction, {
      id: `${taskId}_rejected_${workerId}`, userId: workerId, taskId, createdBy: client.id,
      notificationType: "Application update", message: `Your application for ${task.title} was not selected.`, createdAt: now
    });
  });
}

export async function updateTaskStatusInFirestore(
  taskId: string,
  status: TaskStatus,
  actor: UserProfile,
  workerId?: string
) {
  const firestore = requireDb();
  const taskActor: TaskActor = { id: actor.id, role: actor.role };
  requireAuthActor(taskActor);
  const taskRef = doc(firestore, "tasks", taskId);
  const now = new Date().toISOString();
  await runTransaction(firestore, async (transaction) => {
    const taskSnapshot = await transaction.get(taskRef);
    if (!taskSnapshot.exists()) throw new Error("Task not found.");
    const task = { id: taskSnapshot.id, ...taskSnapshot.data() } as Task;
    assertTaskTransition(task, status, taskActor, workerId);
    if (status === "Accepted") {
      await acceptApplicantInTransaction(transaction, task, workerId as string, actor, now);
      return;
    }
    if (status === "Cancelled") throw new Error("Use the cancellation flow so a reason and history record are saved.");
    if (status === "Finished") {
      await finishTaskInTransaction(transaction, task, actor, now);
      return;
    }
    if (status === "Disputed" && ["Accepted", "In Progress", "Pending Approval"].includes(task.status)) {
      releaseTaskerForDispute(transaction, task, now);
    }
    const updates: Record<string, unknown> = { status, updatedAt: now };
    if (status === "In Progress") updates.startedAt = now;
    if (status === "Pending Approval") updates.workerFinishedAt = now;
    if (status === "Archived") updates.archivedAt = now;
    if (status === "Disputed") updates.disputedAt = now;
    transaction.update(taskRef, updates);
    const recipientId = actor.id === task.clientId ? task.workerId : task.clientId;
    if (recipientId) {
      const notificationType = status === "Pending Approval"
        ? "Completion approval"
        : status === "Disputed" ? "Task disputed" : "Task status updated";
      const message = status === "Pending Approval"
        ? `${task.title} is waiting for completion approval.`
        : `${task.title} is now ${status}.`;
      setWorkflowNotification(transaction, {
        id: `${taskId}_${status.toLowerCase().replace(/\s+/g, "-")}_${recipientId}`,
        userId: recipientId, taskId, createdBy: actor.id, notificationType, message, createdAt: now
      });
    }
  });
}

export async function cancelTaskInFirestore(taskId: string, reasonInput: string, actor: UserProfile) {
  const firestore = requireDb();
  requireAuthActor({ id: actor.id, role: actor.role });
  if (!isCancellationActorRole(actor.role)) throw new Error("Only a task participant can cancel this task.");
  const reason = assertValidCancellationReason(reasonInput);
  const taskRef = doc(firestore, "tasks", taskId);
  const now = new Date().toISOString();
  const cancelledTask = await runTransaction(firestore, async (transaction) => {
    const taskSnapshot = await transaction.get(taskRef);
    if (!taskSnapshot.exists()) throw new Error("Task not found.");
    const task = { id: taskSnapshot.id, ...taskSnapshot.data() } as Task;
    const eligibility = assertCanCancelTask(task, actor);
    cancelTaskInTransaction(transaction, task, actor, now, reason, eligibility.stage);
    return task;
  });
  await finishCancellationCleanup(cancelledTask, actor, now, reason);
}

export async function reconcileDisputedTaskerAvailability(worker: UserProfile, taskId: string) {
  if (worker.role !== "worker" || worker.activeTaskId !== taskId) return;
  const firestore = requireDb();
  requireAuthActor({ id: worker.id, role: worker.role });
  const now = new Date().toISOString();
  const batch = writeBatch(firestore);
  batch.update(doc(firestore, "users", worker.id), {
    availabilityStatus: "Available", availability: "Available", activeTaskId: deleteField(), updatedAt: now
  });
  batch.set(doc(firestore, "workerProfiles", worker.id), {
    userId: worker.id, availabilityStatus: "Available", availability: "Available", updatedAt: now
  }, { merge: true });
  batch.update(doc(firestore, "publicProfiles", worker.id), {
    availabilityStatus: "Available", availability: "Available", updatedAt: now
  });
  await batch.commit();
}

function releaseTaskerForDispute(transaction: Transaction, task: Task, now: string) {
  const firestore = requireDb();
  const workerId = task.workerId as string;
  transaction.update(doc(firestore, "users", workerId), {
    availabilityStatus: "Available", availability: "Available", activeTaskId: deleteField(), updatedAt: now
  });
  transaction.update(doc(firestore, "workerProfiles", workerId), {
    availabilityStatus: "Available", availability: "Available", updatedAt: now
  });
  transaction.update(doc(firestore, "publicProfiles", workerId), {
    availabilityStatus: "Available", availability: "Available", updatedAt: now
  });
}

async function acceptApplicantInTransaction(
  transaction: Transaction,
  task: Task,
  workerId: string,
  client: UserProfile,
  now: string
) {
  const firestore = requireDb();
  const taskRef = doc(firestore, "tasks", task.id);
  const paymentRef = doc(firestore, "payments", task.id);
  const selectedMatchRef = doc(firestore, "taskMatches", `${task.id}_${workerId}`);
  const workerUserRef = doc(firestore, "users", workerId);
  const workerProfileRef = doc(firestore, "workerProfiles", workerId);
  const publicProfileRef = doc(firestore, "publicProfiles", workerId);
  const matchRefs = (task.applicantIds ?? [])
    .filter((id) => id !== workerId)
    .map((id) => doc(firestore, "taskMatches", `${task.id}_${id}`));
  // Employers may read an applicant's public profile and task match, but private
  // users/workerProfiles reads are intentionally denied by Firestore rules. The
  // atomic updates below are still checked against those private records by the
  // rules, so no private data needs to be exposed to accept an applicant.
  const [selectedMatchSnapshot, publicProfileSnapshot, ...matchSnapshots] =
    await Promise.all([
      transaction.get(selectedMatchRef),
      transaction.get(publicProfileRef),
      ...matchRefs.map((matchRef) => transaction.get(matchRef))
    ]);
  if (!selectedMatchSnapshot.exists() || selectedMatchSnapshot.data().acceptanceStatus !== "Applied" ||
      !publicProfileSnapshot.exists()) {
    throw new Error("The selected application or worker profile is unavailable.");
  }
  const publicWorkerData = publicProfileSnapshot.data() as UserProfile;
  if ((publicWorkerData.availabilityStatus ?? publicWorkerData.availability ?? "Available").toLowerCase() !== "available") {
    throw new Error("This worker already has a confirmed assignment. Finish or cancel it before accepting another task.");
  }
  const match = selectedMatchSnapshot.data() as TaskMatch;
  const agreedAmount = (task.pricingMode === "bidding" ? match.proposedAmount : task.wage)?.trim();
  if (!agreedAmount || !Number.isFinite(Number(agreedAmount)) || Number(agreedAmount) <= 0) {
    throw new Error("The selected application does not have a valid agreed amount.");
  }
  transaction.update(taskRef, {
    status: "Accepted",
    workerId,
    applicantIds: [workerId],
    selectedMatchId: selectedMatchRef.id,
    agreedAmount,
    acceptedAt: now,
    updatedAt: now
  });
  transaction.update(paymentRef, { workerId, agreedAmount, updatedAt: now });
  transaction.update(selectedMatchRef, { acceptanceStatus: "Accepted", hiredAt: now, updatedAt: now });
  transaction.update(workerUserRef, {
    availabilityStatus: "Busy", availability: "Busy", activeTaskId: task.id, updatedAt: now
  });
  transaction.update(workerProfileRef, { availabilityStatus: "Busy", availability: "Busy", updatedAt: now });
  transaction.update(publicProfileRef, { availabilityStatus: "Busy", availability: "Busy", updatedAt: now });
  setWorkflowNotification(transaction, {
    id: `${task.id}_accepted_${workerId}`, userId: workerId, taskId: task.id, createdBy: client.id,
    notificationType: "Application accepted", message: `Your application for ${task.title} was accepted.`, createdAt: now
  });
  matchSnapshots.forEach((matchSnapshot) => {
    if (!matchSnapshot.exists()) return;
    const candidate = matchSnapshot.data() as TaskMatch;
    if (candidate.workerId === workerId || candidate.acceptanceStatus !== "Applied") return;
    transaction.update(matchSnapshot.ref, { acceptanceStatus: "Rejected", rejectedAt: now, updatedAt: now });
    setWorkflowNotification(transaction, {
      id: `${task.id}_rejected_${candidate.workerId}`, userId: candidate.workerId, taskId: task.id, createdBy: client.id,
      notificationType: "Application update", message: `Another worker was selected for ${task.title}.`, createdAt: now
    });
  });
}

function cancelTaskInTransaction(
  transaction: Transaction,
  task: Task,
  actor: UserProfile,
  now: string,
  reason: string,
  stage: "open" | "pre-check-in"
) {
  const firestore = requireDb();
  const taskRef = doc(firestore, "tasks", task.id);
  transaction.update(taskRef, {
    status: "Cancelled",
    cancelledAt: now,
    cancelledBy: actor.id,
    cancelledByRole: actor.role,
    cancellationReason: reason,
    cancellationStage: stage,
    paymentStatusAtCancellation: task.paymentStatus ?? "Pending",
    updatedAt: now
  });
  const historyEvent: TaskHistoryEvent = {
    id: "cancellation",
    type: "Task cancelled",
    taskId: task.id,
    actorId: actor.id,
    actorRole: actor.role as "client" | "worker",
    reason,
    stage,
    paymentStatusAtEvent: task.paymentStatus ?? "Pending",
    createdAt: now
  };
  const { id: historyId, ...historyData } = historyEvent;
  transaction.set(doc(firestore, "tasks", task.id, "history", historyId), historyData);
}

async function finishCancellationCleanup(task: Task, actor: UserProfile, now: string, reason: string) {
  const firestore = requireDb();
  for (const workerId of task.applicantIds ?? []) {
    await updateDoc(doc(firestore, "taskMatches", `${task.id}_${workerId}`), {
      acceptanceStatus: "Cancelled", cancelledAt: now, updatedAt: now
    });
  }
  if (task.workerId) {
    const recipientId = actor.id === task.workerId ? task.clientId : task.workerId;
    await createWorkflowNotification({
      id: `${task.id}_cancelled_${recipientId}`,
      userId: recipientId,
      taskId: task.id,
      createdBy: actor.id,
      notificationType: "Task cancelled",
      message: `${task.title} was cancelled by the ${actor.role === "worker" ? "worker" : "employer"}. Reason: ${reason}`,
      createdAt: now
    });
  } else {
    for (const workerId of task.applicantIds ?? []) {
      await createWorkflowNotification({
        id: `${task.id}_cancelled_${workerId}`,
        userId: workerId,
        taskId: task.id,
        createdBy: actor.id,
        notificationType: "Task cancelled",
        message: `${task.title} was cancelled by the employer. Reason: ${reason}`,
        createdAt: now
      });
    }
  }
  if (task.workerId) {
    await updateDoc(doc(firestore, "workerProfiles", task.workerId), {
      availabilityStatus: "Available", availability: "Available", updatedAt: now
    });
    await updateDoc(doc(firestore, "publicProfiles", task.workerId), {
      availabilityStatus: "Available", availability: "Available", updatedAt: now
    });
    await updateDoc(doc(firestore, "users", task.workerId), {
      availabilityStatus: "Available", availability: "Available", activeTaskId: deleteField(), updatedAt: now
    });
  }
}

async function finishTaskInTransaction(transaction: Transaction, task: Task, client: UserProfile, now: string) {
  const firestore = requireDb();
  const workerId = task.workerId as string;
  const userRef = doc(firestore, "users", workerId);
  const workerProfileRef = doc(firestore, "workerProfiles", workerId);
  const publicProfileRef = doc(firestore, "publicProfiles", workerId);
  // Employers cannot read a tasker's private users/workerProfiles documents.
  // Atomic increments let Firestore rules validate the old and new values
  // without exposing either private document to the employer.
  transaction.update(doc(firestore, "tasks", task.id), { status: "Finished", finishedAt: now, updatedAt: now });
  transaction.update(userRef, {
    availabilityStatus: "Available", availability: "Available", activeTaskId: deleteField(),
    completedTasks: increment(1), updatedAt: now
  });
  transaction.update(workerProfileRef, {
    availabilityStatus: "Available", availability: "Available", completedTasks: increment(1), updatedAt: now
  });
  transaction.update(publicProfileRef, {
    availabilityStatus: "Available", availability: "Available", completedTasks: increment(1), updatedAt: now
  });
  setWorkflowNotification(transaction, {
    id: `${task.id}_finished_${workerId}`, userId: workerId, taskId: task.id, createdBy: client.id,
    notificationType: "Task completed", message: `${task.title} was confirmed as finished.`, createdAt: now
  });
}

export type GcashReceivingDetails = {
  mobileNumber: string;
  qrPath?: string;
  removeQr?: boolean;
};

/** Saves the assigned worker's receiving details at the same time as work is
 * submitted for approval. No payment provider is contacted. */
export async function submitGcashTaskForApproval(
  taskId: string,
  worker: UserProfile,
  details: GcashReceivingDetails
) {
  const firestore = requireDb();
  requireAuthActor({ id: worker.id, role: worker.role });
  if (worker.role !== "worker") throw new Error("Only the assigned worker can submit GCash receiving details.");
  const mobileNumber = normalizePhilippineMobileNumber(details.mobileNumber);
  if (!mobileNumber) throw new Error("Enter a valid Philippine GCash number (09XXXXXXXXX or +639XXXXXXXXX).");
  if (details.qrPath && !isPaymentProofPathForTask(taskId, details.qrPath, "worker-gcash-qr")) {
    throw new Error("The GCash QR image is invalid. Upload it again.");
  }

  const taskRef = doc(firestore, "tasks", taskId);
  const paymentRef = doc(firestore, "payments", taskId);
  const now = new Date().toISOString();
  await runTransaction(firestore, async (transaction) => {
    const [taskSnapshot, paymentSnapshot] = await Promise.all([transaction.get(taskRef), transaction.get(paymentRef)]);
    if (!taskSnapshot.exists() || !paymentSnapshot.exists()) throw new Error("Task payment record not found.");
    const task = { id: taskSnapshot.id, ...taskSnapshot.data() } as Task;
    const payment = paymentSnapshot.data() as Payment;
    if (task.workerId !== worker.id || payment.workerId !== worker.id) throw new Error("Only the assigned worker can submit GCash receiving details.");
    if (!["In Progress", "Pending Approval"].includes(task.status) || task.paymentMethod !== "GCash link" || payment.paymentMethod !== "GCash link") {
      throw new Error("GCash receiving details can be updated only before the employer starts payment.");
    }
    if (payment.paymentStatus !== "Pending") throw new Error("The payment details are already locked for this task.");

    if (task.status === "In Progress") {
      transaction.update(taskRef, { status: "Pending Approval", workerFinishedAt: now, updatedAt: now });
    }
    transaction.update(paymentRef, withoutUndefined({
      gcashRecipientMobile: mobileNumber,
      gcashQrPath: details.removeQr ? deleteField() : details.qrPath,
      gcashDetailsConfirmedAt: now,
      updatedAt: now
    }));
    if (task.status === "In Progress") {
      setWorkflowNotification(transaction, {
        id: `${taskId}_gcash-details_${task.clientId}`, userId: task.clientId, taskId, createdBy: worker.id,
        notificationType: "Completion approval", message: `${task.title} is ready for completion approval and has GCash payment details.`, createdAt: now
      });
    }
  });
}

/** The employer's manual claim that the direct GCash transfer was sent. */
export async function confirmGcashPaymentSent(
  taskId: string,
  client: UserProfile,
  reference?: string,
  proofPath?: string
) {
  const firestore = requireDb();
  requireAuthActor({ id: client.id, role: client.role });
  if (client.role !== "client") throw new Error("Only the employer can confirm that a GCash payment was sent.");
  if (proofPath && !isPaymentProofPathForTask(taskId, proofPath, "client")) throw new Error("The payment evidence is invalid. Upload it again.");

  const taskRef = doc(firestore, "tasks", taskId);
  const paymentRef = doc(firestore, "payments", taskId);
  const now = new Date().toISOString();
  await runTransaction(firestore, async (transaction) => {
    const [taskSnapshot, paymentSnapshot] = await Promise.all([transaction.get(taskRef), transaction.get(paymentRef)]);
    if (!taskSnapshot.exists() || !paymentSnapshot.exists()) throw new Error("Task payment record not found.");
    const task = { id: taskSnapshot.id, ...taskSnapshot.data() } as Task;
    const payment = paymentSnapshot.data() as Payment;
    if (task.clientId !== client.id || payment.clientId !== client.id) throw new Error("Only the employer who posted this task can confirm payment.");
    if (task.status !== "Pending Approval") throw new Error("Wait for the worker to submit the completed work before confirming the GCash payment.");
    if (task.paymentMethod !== "GCash link" || payment.paymentMethod !== "GCash link") throw new Error("This action is available only for GCash payments.");
    if (task.paymentStatus !== "Pending" || payment.paymentStatus !== "Pending") throw new Error("This payment has already been confirmed or is under review.");
    if (!normalizePhilippineMobileNumber(payment.gcashRecipientMobile ?? "")) throw new Error("The worker's GCash receiving number is missing or invalid.");
    const normalizedReference = reference?.trim();
    const updates = withoutUndefined({
      paymentStatus: "Awaiting Worker Confirmation" as const,
      proofOfPaymentText: normalizedReference || undefined,
      proofOfPaymentUrl: proofPath,
      clientConfirmedAt: now,
      gcashPaymentSentAt: now,
      gcashTransactionReference: normalizedReference || undefined,
      updatedAt: now
    });
    transaction.update(taskRef, { paymentStatus: "Awaiting Worker Confirmation", clientConfirmedAt: now, updatedAt: now });
    transaction.update(paymentRef, updates);
    if (task.workerId) {
      setWorkflowNotification(transaction, {
        id: `${taskId}_gcash-sent_${task.workerId}`, userId: task.workerId, taskId, createdBy: client.id,
        notificationType: "GCash payment awaiting confirmation", message: `The employer marked the GCash payment for ${task.title} as sent. Confirm whether you received it.`, createdAt: now
      });
    }
  });
}

export async function confirmGcashPaymentReceived(taskId: string, worker: UserProfile) {
  const firestore = requireDb();
  requireAuthActor({ id: worker.id, role: worker.role });
  if (worker.role !== "worker") throw new Error("Only the assigned worker can confirm receipt.");
  const taskRef = doc(firestore, "tasks", taskId);
  const paymentRef = doc(firestore, "payments", taskId);
  const now = new Date().toISOString();
  await runTransaction(firestore, async (transaction) => {
    const [taskSnapshot, paymentSnapshot] = await Promise.all([transaction.get(taskRef), transaction.get(paymentRef)]);
    if (!taskSnapshot.exists() || !paymentSnapshot.exists()) throw new Error("Task payment record not found.");
    const task = { id: taskSnapshot.id, ...taskSnapshot.data() } as Task;
    const payment = paymentSnapshot.data() as Payment;
    if (task.workerId !== worker.id || payment.workerId !== worker.id) throw new Error("Only the assigned worker can confirm receipt.");
    if (task.status !== "Pending Approval" || task.paymentMethod !== "GCash link" || payment.paymentMethod !== "GCash link") throw new Error("This confirmation is unavailable for this task.");
    if (task.paymentStatus !== "Awaiting Worker Confirmation" || payment.paymentStatus !== "Awaiting Worker Confirmation") throw new Error("Wait for the employer to mark the GCash payment as sent.");
    transaction.update(taskRef, { paymentStatus: "Verified", workerConfirmedAt: now, updatedAt: now });
    transaction.update(paymentRef, { paymentStatus: "Verified", workerConfirmedAt: now, gcashPaymentReceivedAt: now, updatedAt: now });
    setWorkflowNotification(transaction, {
      id: `${taskId}_gcash-received_${task.clientId}`, userId: task.clientId, taskId, createdBy: worker.id,
      notificationType: "GCash payment confirmed", message: `The worker confirmed receipt of the GCash payment for ${task.title}.`, createdAt: now
    });
  });
}

export async function reportGcashPaymentNotReceived(taskId: string, worker: UserProfile) {
  const firestore = requireDb();
  requireAuthActor({ id: worker.id, role: worker.role });
  if (worker.role !== "worker") throw new Error("Only the assigned worker can report a missing payment.");
  const taskRef = doc(firestore, "tasks", taskId);
  const paymentRef = doc(firestore, "payments", taskId);
  const now = new Date().toISOString();
  await runTransaction(firestore, async (transaction) => {
    const [taskSnapshot, paymentSnapshot] = await Promise.all([transaction.get(taskRef), transaction.get(paymentRef)]);
    if (!taskSnapshot.exists() || !paymentSnapshot.exists()) throw new Error("Task payment record not found.");
    const task = { id: taskSnapshot.id, ...taskSnapshot.data() } as Task;
    const payment = paymentSnapshot.data() as Payment;
    if (task.workerId !== worker.id || payment.workerId !== worker.id || task.status !== "Pending Approval" || task.paymentMethod !== "GCash link") {
      throw new Error("This report is unavailable for this task.");
    }
    if (task.paymentStatus !== "Awaiting Worker Confirmation" || payment.paymentStatus !== "Awaiting Worker Confirmation") {
      throw new Error("Wait for the employer to mark the GCash payment as sent.");
    }
    transaction.update(paymentRef, { gcashPaymentNotReceivedAt: now, updatedAt: now });
    setWorkflowNotification(transaction, {
      id: `${taskId}_gcash-not-received_${task.clientId}`, userId: task.clientId, taskId, createdBy: worker.id,
      notificationType: "GCash payment needs attention", message: `The worker reported that the GCash payment for ${task.title} was not received.`, createdAt: now
    });
  });
}

export async function updateTaskPaymentVerification(
  taskId: string,
  clientId: string,
  paymentStatus: PaymentStatus,
  proofOfPaymentText?: string,
  proofOfPaymentUrl?: string
) {
  const firestore = requireDb();
  requireAuthActor({ id: clientId, role: "client" });
  const taskRef = doc(firestore, "tasks", taskId);
  const paymentRef = doc(firestore, "payments", taskId);
  const now = new Date().toISOString();
  await runTransaction(firestore, async (transaction) => {
    const taskSnapshot = await transaction.get(taskRef);
    if (!taskSnapshot.exists()) throw new Error("Task not found.");
    const task = { id: taskSnapshot.id, ...taskSnapshot.data() } as Task;
    if (task.clientId !== clientId) throw new Error("Only the task client can submit payment confirmation.");
    if (!["Accepted", "In Progress", "Pending Approval"].includes(task.status)) {
      throw new Error("Payment confirmation is available after a worker is accepted and before completion.");
    }
    if (paymentStatus !== "Submitted" ||
        (proofOfPaymentUrl && !isPaymentProofPathForTask(taskId, proofOfPaymentUrl, "client"))) {
      throw new Error("The payment receipt is invalid. Upload it again or continue without optional evidence.");
    }
    const normalizedNote = proofOfPaymentText?.trim();
    const updates = withoutUndefined({
      paymentStatus,
      proofOfPaymentText: normalizedNote || undefined,
      proofOfPaymentUrl,
      clientConfirmedAt: isCashPaymentMethod(task.paymentMethod) ? now : undefined,
      updatedAt: now
    });
    transaction.update(taskRef, updates);
    transaction.set(paymentRef, { id: taskId, taskId, clientId, ...updates }, { merge: true });
    if (task.workerId) {
      setWorkflowNotification(transaction, {
        id: `${taskId}_payment-submitted_${task.workerId}`, userId: task.workerId, taskId, createdBy: clientId,
        notificationType: "Payment confirmation submitted",
        message: `Payment confirmation was submitted for ${task.title}.`, createdAt: now
      });
    }
  });
}

export async function confirmCashPaymentReceipt(taskId: string, worker: UserProfile) {
  const firestore = requireDb();
  const actor: TaskActor = { id: worker.id, role: worker.role };
  requireAuthActor(actor);
  if (actor.role !== "worker") throw new Error("Only the assigned worker can confirm cash receipt.");

  const taskRef = doc(firestore, "tasks", taskId);
  const paymentRef = doc(firestore, "payments", taskId);
  const now = new Date().toISOString();
  await runTransaction(firestore, async (transaction) => {
    const [taskSnapshot, paymentSnapshot] = await Promise.all([
      transaction.get(taskRef),
      transaction.get(paymentRef)
    ]);
    if (!taskSnapshot.exists() || !paymentSnapshot.exists()) throw new Error("Task payment record not found.");

    const task = { id: taskSnapshot.id, ...taskSnapshot.data() } as Task;
    const payment = paymentSnapshot.data();
    if (task.workerId !== worker.id) throw new Error("Only the assigned worker can confirm cash receipt.");
    if (task.status !== "Pending Approval") throw new Error("Submit the completed work before confirming cash receipt.");
    if (!isCashPaymentMethod(task.paymentMethod) || !isCashPaymentMethod(payment.paymentMethod)) {
      throw new Error("This confirmation is available only for cash payments.");
    }
    if (task.paymentStatus !== "Submitted" || payment.paymentStatus !== "Submitted") {
      throw new Error("Wait for the employer to submit the cash payment confirmation.");
    }
    const updates = { paymentStatus: "Verified" as const, workerConfirmedAt: now, updatedAt: now };
    transaction.update(taskRef, updates);
    transaction.update(paymentRef, updates);
    setWorkflowNotification(transaction, {
      id: `${taskId}_cash-confirmed_${worker.id}`,
      userId: task.clientId,
      taskId,
      createdBy: worker.id,
      notificationType: "Cash payment confirmed",
      message: `Cash receipt was confirmed for ${task.title}.`,
      createdAt: now
    });
  });
}

function isCashPaymentMethod(value: unknown) {
  // Keep already-saved pre-rename records functional while all new tasks use Cash.
  return value === "Cash" || value === "COD";
}

export async function updateWorkerPaymentEvidence(
  taskId: string,
  worker: UserProfile,
  proofOfPaymentUrl: string,
  proofOfPaymentText?: string
) {
  const firestore = requireDb();
  const actor: TaskActor = { id: worker.id, role: worker.role };
  requireAuthActor(actor);
  if (actor.role !== "worker") throw new Error("Only the assigned worker can upload a worker receipt.");
  if (!isPaymentProofPathForTask(taskId, proofOfPaymentUrl, "worker")) {
    throw new Error("Upload an image or PDF receipt before submitting.");
  }

  const taskRef = doc(firestore, "tasks", taskId);
  const paymentRef = doc(firestore, "payments", taskId);
  const now = new Date().toISOString();
  await runTransaction(firestore, async (transaction) => {
    const [taskSnapshot, paymentSnapshot] = await Promise.all([
      transaction.get(taskRef),
      transaction.get(paymentRef)
    ]);
    if (!taskSnapshot.exists() || !paymentSnapshot.exists()) throw new Error("Task payment record not found.");

    const task = { id: taskSnapshot.id, ...taskSnapshot.data() } as Task;
    const payment = paymentSnapshot.data();
    if (task.workerId !== worker.id || payment.workerId !== worker.id) {
      throw new Error("Only the assigned worker can upload a receipt for this task.");
    }
    if (!["Accepted", "In Progress", "Pending Approval"].includes(task.status)) {
      throw new Error("Receipt uploads are available only while the assigned task is active.");
    }
    if (task.paymentStatus === "Verified" || payment.paymentStatus === "Verified") {
      throw new Error("This payment has already been verified.");
    }

    const normalizedNote = proofOfPaymentText?.trim();
    const updates = withoutUndefined({
      workerProofOfPaymentUrl: proofOfPaymentUrl,
      workerProofOfPaymentText: normalizedNote || undefined,
      workerProofSubmittedAt: now,
      updatedAt: now
    });
    transaction.update(taskRef, updates);
    transaction.update(paymentRef, updates);
    setWorkflowNotification(transaction, {
      id: `${taskId}_worker-payment-proof_${worker.id}`,
      userId: task.clientId,
      taskId,
      createdBy: worker.id,
      notificationType: "Worker receipt uploaded",
      message: `The worker uploaded payment evidence for ${task.title}.`,
      createdAt: now
    });
  });
}

type WorkflowNotification = {
  id: string;
  userId: string;
  taskId: string;
  createdBy: string;
  notificationType: string;
  message: string;
  createdAt: string;
};

function setWorkflowNotification(transaction: Transaction, notification: WorkflowNotification) {
  const firestore = requireDb();
  const { id, ...data } = notification;
  transaction.set(doc(firestore, "notifications", id), { ...data, readStatus: false });
}

async function createWorkflowNotification(notification: WorkflowNotification) {
  const firestore = requireDb();
  const { id, ...data } = notification;
  await setDoc(doc(firestore, "notifications", id), { ...data, readStatus: false });
}
