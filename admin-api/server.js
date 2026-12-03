const express = require("express");
const { createHash, randomBytes, timingSafeEqual } = require("node:crypto");
const { cert, getApps, initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { FieldValue, getFirestore } = require("firebase-admin/firestore");
const { authorityFromClaims, buildAccountStatusChange, buildLockedNameCorrection, hasSuperadminAuthority, isIdentityLocked, toModerationUser } = require("../functions/authority");
const { buildIdentityReview } = require("../functions/identity");
const {
  DEFAULT_RATE_BASIS_POINTS,
  buildFeeAuditEntry,
  buildFeeSnapshot,
  isPlatformFeeReadyForAcceptance,
  isPostingBlockedByPlatformFee,
  normalizeOptionalHttpsUrl,
  pesosToCentavos,
  shouldCreatePlatformFeeForSelection
} = require("../functions/revenue");
const { DOCUMENT_KINDS, calculateVerificationProgress, documentReviewsForSubmission, requestFieldByKind } = require("../functions/verificationProgress");
const { buildVerifiedPhoneUpdate, hasMatchingVerifiedPhone, normalizePhilippineMobileNumber, normalizeStoredPhilippineMobileNumber } = require("./phoneAuth");
const { findConflictingAssignment, validSchedule } = require("../functions/marketplace");
const { buildAnalyticsReport } = require("../functions/analytics");
const {
  CASH_PIN_MAX_ATTEMPTS,
  CASH_PIN_MAX_GENERATIONS,
  CASH_PIN_RETRY_COOLDOWN_MS,
  decryptCashPin,
  generateCashPinRecord,
  hasActiveCashPin,
  requireCashPinSecret,
  verifyCashPin
} = require("../functions/cashPin");

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function firebaseOptions() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const projectId = process.env.FIREBASE_PROJECT_ID || "tasklink-fb027";
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is required.");
  try {
    return { credential: cert(JSON.parse(raw)), projectId };
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON must contain valid JSON.");
  }
}

function services() {
  const app = getApps()[0] || initializeApp(firebaseOptions());
  return { auth: getAuth(app), db: getFirestore(app) };
}

function withIds(snapshot) {
  return snapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
}

const PORTAL_PAGE_SIZE = 10;
const PORTAL_MAX_PAGE_SIZE = 50;
const MAX_VERIFICATION_DOCUMENT_BYTES = 5 * 1024 * 1024;
const MAX_VERIFICATION_DOCUMENT_ENCODED_SIZE = 6_991_000;

function portalPageOptions(request) {
  const page = Math.max(1, Number.parseInt(String(request.query.page || "1"), 10) || 1);
  const pageSize = Math.min(PORTAL_MAX_PAGE_SIZE, Math.max(5, Number.parseInt(String(request.query.pageSize || PORTAL_PAGE_SIZE), 10) || PORTAL_PAGE_SIZE));
  const direction = request.query.direction === "asc" ? "asc" : "desc";
  const search = typeof request.query.search === "string" ? request.query.search.trim().toLowerCase() : "";
  return { page, pageSize, direction, search };
}

function portalCursor(request) {
  return typeof request.query.cursor === "string" && request.query.cursor.trim()
    ? request.query.cursor.trim()
    : null;
}

function portalPage(items, request, fields = []) {
  const { page, pageSize, search } = portalPageOptions(request);
  const filtered = search
    ? items.filter((item) => fields.some((field) => String(item[field] || "").toLowerCase().includes(search)))
    : items;
  const start = (page - 1) * pageSize;
  return {
    items: filtered.slice(start, start + pageSize),
    page,
    pageSize,
    total: filtered.length,
    hasMore: start + pageSize < filtered.length
  };
}

function comparePortalValues(left, right, direction) {
  const normalize = (value) => {
    if (value === undefined || value === null) return "";
    if (value && typeof value.toDate === "function") return value.toDate().getTime();
    if (value && typeof value.seconds === "number") return value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1_000_000);
    const parsed = value instanceof Date || typeof value === "string" ? new Date(value).getTime() : Number.NaN;
    return Number.isFinite(parsed) ? parsed : value;
  };
  const a = normalize(left);
  const b = normalize(right);
  const result = typeof a === "number" && typeof b === "number"
    ? a - b
    : String(a).localeCompare(String(b), "en", { numeric: true, sensitivity: "base" });
  return direction === "asc" ? result : -result;
}

function sortPortalRecords(items, key, direction) {
  return items
    .map((item, index) => ({ item, index }))
    .sort((left, right) => comparePortalValues(left.item[key], right.item[key], direction) || left.index - right.index)
    .map(({ item }) => item);
}

function safePortalUser(id, user, tasks = []) {
  const assigned = tasks.filter((task) => task.clientId === id || task.workerId === id);
  const completed = assigned.filter((task) => task.status === "Finished").length;
  return {
    id,
    fullName: user.fullName || "Unnamed account",
    role: user.role,
    profilePhotoUrl: user.profilePhotoUrl || null,
    accountStatus: user.accountStatus || "active",
    verificationStatus: user.verificationStatus || user.identityStatus || "Not Submitted",
    verificationProgress: Number.isFinite(user.verificationProgress) ? user.verificationProgress : 0,
    verificationProgressLevel: user.verificationProgressLevel || "Incomplete",
    businessName: user.businessName || "",
    rating: Number.isFinite(user.rating) ? user.rating : 0,
    ratingCount: Number.isFinite(user.ratingCount) ? user.ratingCount : 0,
    createdAt: user.createdAt || null,
    taskCount: assigned.length,
    completedTaskCount: completed,
    activitySummary: completed ? `${completed} completed task${completed === 1 ? "" : "s"}` : assigned.length ? `${assigned.length} task record${assigned.length === 1 ? "" : "s"}` : "No task activity"
  };
}

async function portalUsersPage({ request, db }) {
  const [usersSnapshot, tasksSnapshot] = await Promise.all([
    db.collection("users").where("role", "in", ["client", "worker"]).get(),
    db.collection("tasks").get()
  ]);
  const { direction } = portalPageOptions(request);
  const role = typeof request.query.role === "string" ? request.query.role : "all";
  const status = typeof request.query.status === "string" ? request.query.status : "all";
  let users = usersSnapshot.docs.map((document) => safePortalUser(document.id, document.data(), withIds(tasksSnapshot)));
  if (["client", "worker"].includes(role)) users = users.filter((user) => user.role === role);
  if (status !== "all") users = users.filter((user) => user.accountStatus === status);
  return portalPage(sortPortalRecords(users, "createdAt", direction), request, ["fullName", "businessName", "role", "activitySummary"]);
}

async function portalTasksPage({ request, db }) {
  const { direction, page, pageSize } = portalPageOptions(request);
  const status = typeof request.query.status === "string" ? request.query.status : "all";
  const cursorId = portalCursor(request);
  let taskQuery = db.collection("tasks");
  if (status !== "all") taskQuery = taskQuery.where("status", "==", status);
  taskQuery = taskQuery.orderBy("createdAt", direction).limit(pageSize + 1);

  if (cursorId) {
    const cursor = await db.collection("tasks").doc(cursorId).get();
    if (!cursor.exists) throw new ApiError(400, "This task list changed. Refresh to continue.");
    taskQuery = taskQuery.startAfter(cursor);
  }

  const taskSnapshot = await taskQuery.get();
  const documents = taskSnapshot.docs.slice(0, pageSize);
  const profileIds = [...new Set(documents.flatMap((document) => {
    const task = document.data();
    return [task.clientId, task.workerId].filter(Boolean);
  }))];
  const profiles = profileIds.length
    ? await db.getAll(...profileIds.map((id) => db.collection("users").doc(id)))
    : [];
  const names = Object.fromEntries(profiles.map((document) => [document.id, document.data().fullName || "Account unavailable"]));
  const tasks = documents.map((document) => {
    const task = document.data();
    return {
      id: document.id,
      ...task,
      employerName: names[task.clientId] || "Employer unavailable",
      workerName: task.workerId ? names[task.workerId] || "Worker unavailable" : "Unassigned"
    };
  });
  return {
    items: tasks,
    page,
    pageSize,
    hasMore: taskSnapshot.docs.length > pageSize,
    nextCursor: documents.at(-1)?.id || null
  };
}

async function portalCollectionPage({ request, db, collection, fields, sortField = "createdAt" }) {
  const snapshot = await db.collection(collection).get();
  const { direction } = portalPageOptions(request);
  return portalPage(sortPortalRecords(withIds(snapshot), sortField, direction), request, fields);
}

function summarizeTopRatedUsers(ratings, profiles, limit = 5) {
  const totals = new Map();
  for (const rating of ratings) {
    const score = Number(rating.score);
    if (!rating.targetUserId || !Number.isFinite(score) || score < 1 || score > 5) continue;
    const current = totals.get(rating.targetUserId) || { total: 0, count: 0 };
    totals.set(rating.targetUserId, { total: current.total + score, count: current.count + 1 });
  }
  return [...totals.entries()]
    .map(([userId, total]) => {
      const profile = profiles.get(userId) || {};
      return {
        userId,
        fullName: typeof profile.fullName === "string" && profile.fullName.trim() ? profile.fullName.trim() : "Account unavailable",
        role: profile.role,
        averageRating: Math.round((total.total / total.count) * 10) / 10,
        reviewCount: total.count
      };
    })
    .sort((left, right) => right.averageRating - left.averageRating || right.reviewCount - left.reviewCount || left.fullName.localeCompare(right.fullName))
    .slice(0, limit);
}

async function topRatedUsers({ db }) {
  const ratingsSnapshot = await db.collection("ratings").get();
  const ratings = withIds(ratingsSnapshot);
  const userIds = [...new Set(ratings.map((rating) => rating.targetUserId).filter(Boolean))];
  const profileSnapshots = userIds.length
    ? await db.getAll(...userIds.map((userId) => db.collection("users").doc(userId)))
    : [];
  const profiles = new Map(profileSnapshots.filter((profile) => profile.exists).map((profile) => [profile.id, profile.data()]));
  return { users: summarizeTopRatedUsers(ratings, profiles) };
}

async function auditLogPage({ request, db }) {
  const { pageSize, direction } = portalPageOptions(request);
  const cursorId = typeof request.query.cursor === "string" ? request.query.cursor : "";
  let query = db.collection("auditLogs").orderBy("createdAt", direction).limit(pageSize + 1);
  if (cursorId) {
    const cursor = await db.collection("auditLogs").doc(cursorId).get();
    if (cursor.exists) query = query.startAfter(cursor);
  }
  const snapshot = await query.get();
  const documents = snapshot.docs.slice(0, pageSize);
  return {
    items: documents.map((document) => {
      const data = document.data();
      return { id: document.id, actorId: data.actorId, action: data.action, targetType: data.targetType, targetId: data.targetId, reason: data.reason, createdAt: data.createdAt };
    }),
    cursor: documents.at(-1)?.id || null,
    hasMore: snapshot.docs.length > pageSize
  };
}

async function buildPortalAnalytics(db, rangeInput) {
  const [usersSnapshot, verificationSnapshot, tasksSnapshot, paymentsSnapshot, platformFeesSnapshot, matchesSnapshot, notificationsSnapshot] = await Promise.all([
    db.collection("users").where("role", "in", ["client", "worker"]).get(),
    db.collection("verificationRequests").get(),
    db.collection("tasks").get(),
    db.collection("payments").get(),
    db.collection("platformFees").get(),
    db.collection("taskMatches").get(),
    db.collection("notifications").where("notificationType", "in", ["Matching task", "Smart Match"]).get()
  ]);
  return buildAnalyticsReport({
    users: withIds(usersSnapshot),
    verificationRequests: withIds(verificationSnapshot),
    tasks: withIds(tasksSnapshot),
    payments: withIds(paymentsSnapshot),
    platformFees: withIds(platformFeesSnapshot),
    taskMatches: withIds(matchesSnapshot),
    notifications: withIds(notificationsSnapshot)
  }, rangeInput, nowIso());
}

function allowedOrigins() {
  return new Set([
    "https://tasklink-fb027.web.app",
    "https://tasklink-web-oeoo.onrender.com",
    "https://tasklink-web-ixue.onrender.com",
    // Local Expo web sessions use the same authenticated API during final
    // defense testing. These exact loopback origins do not broaden access to
    // arbitrary websites.
    "http://localhost:8081",
    "http://127.0.0.1:8081",
    "http://localhost:19006",
    "http://127.0.0.1:19006",
    ...(process.env.ADMIN_PORTAL_ORIGINS || "").split(",")
  ].map((origin) => origin.trim()).filter(Boolean));
}

async function authenticate(request, requiredAuthority = "admin") {
  const bearer = request.get("authorization") || "";
  if (!bearer.startsWith("Bearer ")) throw new ApiError(401, "Sign in to continue.");
  let claims;
  try {
    claims = await services().auth.verifyIdToken(bearer.slice(7));
  } catch {
    throw new ApiError(401, "Your sign-in session is invalid or expired. Sign in again.");
  }
  const authority = authorityFromClaims(claims);
  if (requiredAuthority === "user") return claims;
  if (requiredAuthority === "superadmin" ? !hasSuperadminAuthority(claims) : authority === "user") {
    throw new ApiError(403, "This administrator action is not permitted for this account.");
  }
  return claims;
}

function nowIso() { return new Date().toISOString(); }

function isCashPaymentMethod(value) {
  return value === "Cash" || value === "COD";
}

const RECENT_PASSWORD_CONFIRMATION_SECONDS = 5 * 60;

function requireRecentPasswordConfirmation(claims) {
  const authenticatedAt = Number(claims.auth_time);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authenticatedAt) || authenticatedAt > now + 60 || now - authenticatedAt > RECENT_PASSWORD_CONFIRMATION_SECONDS) {
    throw new ApiError(403, "Confirm your Superadmin password again before deleting an account.");
  }
}

function writeAudit(transaction, db, { actorId, action, targetType, targetId, reason = "", metadata = {} }) {
  transaction.set(db.collection("auditLogs").doc(), {
    actorId, action, targetType, targetId, reason, metadata, createdAt: nowIso()
  });
}

async function reconcileEmployerPostingEligibility(db, employerId) {
  const feeSnapshot = await db.collection("platformFees").where("employerId", "==", employerId).get();
  const outstanding = feeSnapshot.docs
    .map((document) => ({ id: document.id, ...document.data() }))
    .filter((fee) => isPostingBlockedByPlatformFee(fee.status));
  await db.collection("users").doc(employerId).set({ unsettledPlatformFeeCount: outstanding.length }, { merge: true });
  const fee = outstanding[0];
  return {
    allowed: !fee,
    message: fee ? "You have an unsettled TASKLINK service fee. Please complete your payment before posting another task." : "You can post a new task.",
    outstandingFee: fee ? { taskId: fee.taskId || fee.id, taskTitle: fee.taskTitle || "TASKLINK service fee", status: fee.status, feeAmount: fee.feeAmount || "" } : null
  };
}

async function getTaskPostingEligibility({ db, claims }) {
  return reconcileEmployerPostingEligibility(db, claims.uid);
}

async function getTaskFeeProgressionEligibility({ request, db, claims }) {
  const taskId = requiredBodyString(request, "taskId");
  const taskSnapshot = await db.collection("tasks").doc(taskId).get();
  if (!taskSnapshot.exists) throw new ApiError(404, "Task not found.");
  const task = taskSnapshot.data();
  if (claims.uid !== task.clientId && claims.uid !== task.workerId) {
    throw new ApiError(403, "Only task participants can check this task's payment requirement.");
  }
  // Kept as a compatibility endpoint for already-installed app versions. A
  // TASKLINK fee remains the employer's posting obligation, but neither its
  // payment nor its financial review may hold up an assigned worker's work.
  return { allowed: true, message: "TASKLINK service-fee review does not block task progress." };
}

function fallbackCashPinSecret() {
  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (typeof serviceAccount !== "string" || !serviceAccount.trim()) return "";
  // The Admin credential is already mandatory for every protected API route.
  // Domain separation keeps this PIN key distinct from any Firebase use and
  // avoids an outage if an existing Render service has not yet synced its
  // generated CASH_PAYMENT_PIN_SECRET.
  return createHash("sha256")
    .update(`tasklink-cash-confirmation-v1|${serviceAccount.trim()}`)
    .digest("base64url");
}

function cashPinSecret() {
  try {
    const configuredSecret = process.env.CASH_PAYMENT_PIN_SECRET;
    return requireCashPinSecret(
      typeof configuredSecret === "string" && configuredSecret.trim().length >= 32
        ? configuredSecret
        : fallbackCashPinSecret()
    );
  } catch (error) {
    throw new ApiError(503, error instanceof Error ? error.message : "Cash payment confirmation is not configured.");
  }
}

function cashPaymentAmount(task, payment) {
  const taskAmount = typeof task.agreedAmount === "string" ? task.agreedAmount.trim() : "";
  const paymentAmount = typeof payment.agreedAmount === "string" ? payment.agreedAmount.trim() : "";
  if (!taskAmount || !paymentAmount || taskAmount !== paymentAmount) {
    throw new ApiError(409, "The agreed task payment amount is missing or no longer matches its payment record.");
  }
  return paymentAmount;
}

function clearCashPinFields() {
  return {
    cashPinHash: FieldValue.delete(),
    cashPinCiphertext: FieldValue.delete(),
    cashPinIv: FieldValue.delete(),
    cashPinTag: FieldValue.delete()
  };
}

function assertCashPaymentParticipants(task, payment, claims, actor) {
  if (task.status !== "Pending Approval" || !isCashPaymentMethod(task.paymentMethod) || !isCashPaymentMethod(payment.paymentMethod)) {
    throw new ApiError(409, "Cash confirmation is available after completed work is awaiting employer approval.");
  }
  if (actor === "client" && (task.clientId !== claims.uid || payment.clientId !== claims.uid)) {
    throw new ApiError(403, "Only the employer who posted this task can confirm paying cash.");
  }
  if (actor === "worker" && (task.workerId !== claims.uid || payment.workerId !== claims.uid)) {
    throw new ApiError(403, "Only the assigned worker can confirm receiving cash.");
  }
  if (!task.workerId || !payment.workerId || task.workerId !== payment.workerId) {
    throw new ApiError(409, "This task does not have a valid assigned worker payment record.");
  }
}

async function markCashPaymentPaid({ request, db, claims }) {
  const taskId = requiredBodyString(request, "taskId");
  const taskRef = db.collection("tasks").doc(taskId);
  const paymentRef = db.collection("payments").doc(taskId);
  const now = nowIso();
  let alreadyMarked = false;
  await db.runTransaction(async (transaction) => {
    const [taskSnapshot, paymentSnapshot] = await Promise.all([transaction.get(taskRef), transaction.get(paymentRef)]);
    if (!taskSnapshot.exists || !paymentSnapshot.exists) throw new ApiError(404, "Task payment record not found.");
    const task = taskSnapshot.data();
    const payment = paymentSnapshot.data();
    assertCashPaymentParticipants(task, payment, claims, "client");
    cashPaymentAmount(task, payment);
    if (task.paymentStatus === "Awaiting Worker Confirmation" && payment.paymentStatus === "Awaiting Worker Confirmation") {
      alreadyMarked = true;
      return;
    }
    if (task.paymentStatus !== "Pending" || payment.paymentStatus !== "Pending") {
      throw new ApiError(409, "This cash payment is already being confirmed or has already been completed.");
    }
    transaction.update(taskRef, { paymentStatus: "Awaiting Worker Confirmation", clientConfirmedAt: now, updatedAt: now });
    transaction.update(paymentRef, {
      paymentStatus: "Awaiting Worker Confirmation",
      clientConfirmedAt: now,
      cashPaymentMarkedPaidAt: now,
      updatedAt: now
    });
    transaction.set(db.collection("notifications").doc(`${taskId}_cash-awaiting_${task.workerId}`), {
      userId: task.workerId,
      taskId,
      createdBy: claims.uid,
      notificationType: "Cash payment awaiting confirmation",
      message: `The employer marked the cash payment for ${task.title || "this task"} as paid. Confirm only after you have received and counted the full amount.`,
      readStatus: false,
      createdAt: now
    }, { merge: true });
    writeAudit(transaction, db, {
      actorId: claims.uid,
      action: "cash_payment_marked_paid",
      targetType: "payment",
      targetId: taskId,
      metadata: { paymentMethod: "Cash", agreedAmount: payment.agreedAmount }
    });
  });
  return { ok: true, status: "Awaiting Worker Confirmation", alreadyMarked };
}

async function acknowledgeCashPaymentReceived({ request, db, claims }) {
  const taskId = requiredBodyString(request, "taskId");
  const secret = cashPinSecret();
  const taskRef = db.collection("tasks").doc(taskId);
  const paymentRef = db.collection("payments").doc(taskId);
  const now = new Date();
  let response;
  await db.runTransaction(async (transaction) => {
    const [taskSnapshot, paymentSnapshot] = await Promise.all([transaction.get(taskRef), transaction.get(paymentRef)]);
    if (!taskSnapshot.exists || !paymentSnapshot.exists) throw new ApiError(404, "Task payment record not found.");
    const task = taskSnapshot.data();
    const payment = paymentSnapshot.data();
    assertCashPaymentParticipants(task, payment, claims, "worker");
    const agreedAmount = cashPaymentAmount(task, payment);
    if (task.paymentStatus !== "Awaiting Worker Confirmation" || payment.paymentStatus !== "Awaiting Worker Confirmation") {
      throw new ApiError(409, "Wait for the employer to mark the cash payment as paid.");
    }
    if (hasActiveCashPin(payment, now)) {
      if (payment.cashPinEmployerId !== task.clientId || payment.cashPinWorkerId !== task.workerId || payment.cashPinAgreedAmount !== agreedAmount) {
        throw new ApiError(409, "The cash confirmation session no longer matches this task.");
      }
      response = { ok: true, pin: decryptCashPin(payment, secret), expiresAt: payment.cashPinExpiresAt, reused: true };
      return;
    }
    const previousGenerations = Number.isInteger(payment.cashPinGenerationCount) ? payment.cashPinGenerationCount : 0;
    const retryAt = Date.parse(payment.cashPinRetryAvailableAt || "");
    if (previousGenerations > 0 && Number.isFinite(retryAt) && now.getTime() < retryAt) {
      throw new ApiError(429, "Wait briefly before requesting another cash confirmation PIN.");
    }
    if (previousGenerations >= CASH_PIN_MAX_GENERATIONS) {
      throw new ApiError(429, "The cash confirmation PIN limit has been reached. Please contact TaskLink support.");
    }
    const generated = generateCashPinRecord({
      taskId,
      clientId: task.clientId,
      workerId: task.workerId,
      agreedAmount,
      now,
      generationCount: previousGenerations + 1,
      secret
    });
    const retryAvailableAt = new Date(Date.parse(generated.record.cashPinExpiresAt) + CASH_PIN_RETRY_COOLDOWN_MS).toISOString();
    transaction.update(paymentRef, {
      ...generated.record,
      cashPinRetryAvailableAt: retryAvailableAt,
      cashPinLockedAt: FieldValue.delete(),
      cashPinInvalidatedAt: FieldValue.delete(),
      cashPinInvalidationReason: FieldValue.delete(),
      updatedAt: now.toISOString()
    });
    transaction.set(db.collection("notifications").doc(`${taskId}_cash-pin-ready_${task.clientId}`), {
      userId: task.clientId,
      taskId,
      createdBy: claims.uid,
      notificationType: "Cash confirmation PIN ready",
      message: `The worker is ready to confirm the cash payment for ${task.title || "this task"}. Ask them for the 4-digit confirmation PIN.`,
      readStatus: false,
      createdAt: now.toISOString()
    }, { merge: true });
    writeAudit(transaction, db, {
      actorId: claims.uid,
      action: "cash_payment_pin_issued",
      targetType: "payment",
      targetId: taskId,
      metadata: { paymentMethod: "Cash", generation: previousGenerations + 1, agreedAmount }
    });
    response = { ok: true, pin: generated.pin, expiresAt: generated.record.cashPinExpiresAt, reused: false };
  });
  return response;
}

async function verifyCashPaymentPin({ request, db, claims }) {
  const taskId = requiredBodyString(request, "taskId");
  const pin = requiredBodyString(request, "pin");
  if (!/^\d{4}$/.test(pin)) throw new ApiError(400, "Enter the four-digit confirmation PIN from the worker.");
  const secret = cashPinSecret();
  const taskRef = db.collection("tasks").doc(taskId);
  const paymentRef = db.collection("payments").doc(taskId);
  const now = new Date();
  let failureMessage = "";
  await db.runTransaction(async (transaction) => {
    const [taskSnapshot, paymentSnapshot] = await Promise.all([transaction.get(taskRef), transaction.get(paymentRef)]);
    if (!taskSnapshot.exists || !paymentSnapshot.exists) throw new ApiError(404, "Task payment record not found.");
    const task = taskSnapshot.data();
    const payment = paymentSnapshot.data();
    assertCashPaymentParticipants(task, payment, claims, "client");
    const agreedAmount = cashPaymentAmount(task, payment);
    if (task.paymentStatus !== "Awaiting Worker Confirmation" || payment.paymentStatus !== "Awaiting Worker Confirmation") {
      throw new ApiError(409, "This cash payment is not awaiting PIN confirmation.");
    }
    if (!hasActiveCashPin(payment, now)) {
      transaction.update(paymentRef, {
        ...clearCashPinFields(),
        cashPinInvalidatedAt: now.toISOString(),
        cashPinInvalidationReason: payment.cashPinLockedAt ? "attempt_limit" : "expired",
        updatedAt: now.toISOString()
      });
      failureMessage = payment.cashPinLockedAt
        ? "This cash confirmation PIN has been locked after too many attempts."
        : "This cash confirmation PIN has expired. Ask the worker to generate a new one.";
      return;
    }
    const matches = payment.cashPinEmployerId === task.clientId
      && payment.cashPinWorkerId === task.workerId
      && payment.cashPinAgreedAmount === agreedAmount
      && verifyCashPin({ record: payment, taskId, clientId: task.clientId, workerId: task.workerId, agreedAmount, pin, secret });
    if (!matches) {
      const attempts = (Number.isInteger(payment.cashPinAttempts) ? payment.cashPinAttempts : 0) + 1;
      const locked = attempts >= CASH_PIN_MAX_ATTEMPTS;
      transaction.update(paymentRef, {
        cashPinAttempts: attempts,
        ...(locked ? { ...clearCashPinFields(), cashPinLockedAt: now.toISOString(), cashPinInvalidatedAt: now.toISOString(), cashPinInvalidationReason: "attempt_limit" } : {}),
        updatedAt: now.toISOString()
      });
      writeAudit(transaction, db, {
        actorId: claims.uid,
        action: "cash_payment_pin_failed",
        targetType: "payment",
        targetId: taskId,
        metadata: { paymentMethod: "Cash", attempts, locked }
      });
      failureMessage = locked
        ? "This cash confirmation PIN has been locked after three incorrect attempts."
        : "The cash confirmation PIN is incorrect. Please try again.";
      return;
    }
    const confirmedAt = now.toISOString();
    transaction.update(taskRef, { paymentStatus: "Verified", workerConfirmedAt: confirmedAt, updatedAt: confirmedAt });
    transaction.update(paymentRef, {
      ...clearCashPinFields(),
      paymentStatus: "Verified",
      workerConfirmedAt: confirmedAt,
      cashPinConfirmedAt: confirmedAt,
      cashPinUsedAt: confirmedAt,
      updatedAt: confirmedAt
    });
    transaction.set(db.collection("notifications").doc(`${taskId}_cash-confirmed_${task.workerId}`), {
      userId: task.workerId,
      taskId,
      createdBy: claims.uid,
      notificationType: "Cash payment confirmed",
      message: `Cash payment for ${task.title || "this task"} was mutually confirmed.`,
      readStatus: false,
      createdAt: confirmedAt
    }, { merge: true });
    writeAudit(transaction, db, {
      actorId: claims.uid,
      action: "cash_payment_pin_verified",
      targetType: "payment",
      targetId: taskId,
      metadata: { paymentMethod: "Cash", agreedAmount }
    });
  });
  if (failureMessage) throw new ApiError(400, failureMessage);
  return { ok: true, status: "Verified" };
}

function route(requiredAuthority, action) {
  return async (request, response, next) => {
    try {
      const claims = await authenticate(request, requiredAuthority);
      response.json(await action({ request, db: services().db, claims }));
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Private review evidence must never be returned in JSON. This wrapper keeps
 * the normal role check while allowing a reviewed document to be sent as its
 * original binary type to the Superadmin portal.
 */
function binaryRoute(requiredAuthority, action) {
  return async (request, response, next) => {
    try {
      const claims = await authenticate(request, requiredAuthority);
      const document = await action({ request, db: services().db, claims });
      response
        .status(200)
        .set("Content-Type", document.mimeType)
        .set("Content-Length", String(document.bytes.length))
        .set("Cache-Control", "private, no-store")
        .set("X-Content-Type-Options", "nosniff")
        .send(document.bytes);
    } catch (error) {
      next(error);
    }
  };
}

const phoneLoginAttemptWindowMs = 10 * 60 * 1000;
const phoneLoginAttemptLimit = 5;
const phoneLoginAttempts = new Map();

function allowPhoneLoginAttempt(request) {
  const now = Date.now();
  const key = request.ip || "unknown";
  const attempts = (phoneLoginAttempts.get(key) || []).filter((timestamp) => now - timestamp < phoneLoginAttemptWindowMs);
  if (attempts.length >= phoneLoginAttemptLimit) {
    throw new ApiError(429, "Too many verification-code requests. Please wait before trying again.");
  }
  attempts.push(now);
  phoneLoginAttempts.set(key, attempts);
}

/**
 * This anonymous endpoint intentionally returns no account/profile data. A
 * valid response merely permits Firebase to authenticate a phone provider that
 * is already attached to an existing TaskLink UID.
 */
async function assertPhoneLoginEligible({ request, db }) {
  allowPhoneLoginAttempt(request);
  const phoneNumber = normalizePhilippineMobileNumber(requiredBodyString(request, "phoneNumber"));
  if (!phoneNumber) throw new ApiError(400, "Enter a Philippine mobile number as 09XXXXXXXXX or +639XXXXXXXXX.");

  try {
    const authUser = await services().auth.getUserByPhoneNumber(phoneNumber);
    const profile = await db.collection("users").doc(authUser.uid).get();
    if (!profile.exists || !hasMatchingVerifiedPhone(profile.data().mobileNumber, authUser.phoneNumber)) {
      throw new Error("not eligible");
    }
  } catch {
    // Unknown and unlinked numbers intentionally receive the same response.
    // Do not turn this into an account-discovery endpoint.
    throw new ApiError(403, "Verification-code login is not available for this number. Use Password Login first, then verify the number from your profile.");
  }

  return { ok: true };
}

/** Exchanges a Firebase Phone Auth token for the app's normal JS Auth session. */
async function createPhoneLoginSession({ request, db }) {
  const idToken = requiredBodyString(request, "idToken");
  let claims;
  try {
    claims = await services().auth.verifyIdToken(idToken);
    const [authUser, profile] = await Promise.all([
      services().auth.getUser(claims.uid),
      db.collection("users").doc(claims.uid).get()
    ]);
    if (!profile.exists || !hasMatchingVerifiedPhone(profile.data().mobileNumber, authUser.phoneNumber)) {
      throw new Error("not eligible");
    }
  } catch {
    throw new ApiError(403, "Verification-code login could not be completed. Use Password Login and verify this number from your profile.");
  }
  return { customToken: await services().auth.createCustomToken(claims.uid) };
}

// Vonage Verify is used only by this server. The browser and mobile apps never
// receive the provider credentials, nor a Firebase credential for a different
// account. A verified code is exchanged for a Firebase custom token for the
// existing TaskLink UID.
const phoneOtpSessionLifetimeMs = 10 * 60 * 1000;
const phoneOtpSessionCollection = "phoneOtpSessions";

function vonageConfiguration() {
  const apiKey = process.env.VONAGE_API_KEY?.trim();
  const apiSecret = process.env.VONAGE_API_SECRET?.trim();
  const brand = (process.env.VONAGE_VERIFY_BRAND || "TaskLink").trim();
  if (!apiKey || !apiSecret) throw new ApiError(503, "SMS verification is not configured. Please try again later.");
  return { apiKey, apiSecret, brand: brand.slice(0, 20) || "TaskLink" };
}

async function vonageVerifyRequest(path, payload) {
  const { apiKey, apiSecret } = vonageConfiguration();
  let response;
  try {
    response = await fetch(`https://api.nexmo.com${path}`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}`,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify(payload)
    });
  } catch {
    throw new ApiError(503, "SMS verification is temporarily unavailable. Please try again.");
  }
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

async function startVonageVerification(phoneNumber) {
  const { brand } = vonageConfiguration();
  const { response, body } = await vonageVerifyRequest("/v2/verify", {
    brand,
    code_length: 6,
    workflow: [{ channel: "sms", to: phoneNumber }]
  });
  if (!response.ok || typeof body.request_id !== "string" || !body.request_id) {
    // The app receives a useful, safe category rather than a provider payload.
    // The server log has just the HTTP status and error code, never credentials.
    const providerCode = typeof body?.type === "string" ? body.type : typeof body?.error_code === "string" ? body.error_code : "unknown";
    console.warn("Vonage Verify start rejected", { status: response.status, providerCode });
    if (response.status === 401) throw new ApiError(503, "SMS provider authentication failed. Please contact TaskLink support.");
    if (response.status === 402) throw new ApiError(503, "SMS provider credit is unavailable. Please contact TaskLink support.");
    if (response.status === 403) throw new ApiError(503, "SMS provider access is not enabled for this account. Please contact TaskLink support.");
    if (response.status === 429) throw new ApiError(429, "SMS provider request limit reached. Please wait before requesting another code.");
    throw new ApiError(503, "Unable to send a verification code right now. Please try again shortly.");
  }
  return body.request_id;
}

async function checkVonageVerification(requestId, code) {
  const { response, body } = await vonageVerifyRequest(`/v2/verify/${encodeURIComponent(requestId)}`, { code });
  if (!response.ok || (typeof body.status === "string" && body.status !== "completed")) {
    throw new ApiError(400, "That verification code is invalid or expired. Request a new code and try again.");
  }
}

function phoneStorageVariants(phoneNumber) {
  return [phoneNumber, `0${phoneNumber.slice(3)}`, phoneNumber.slice(3)];
}

async function profilesForPhoneNumber(db, phoneNumber) {
  const snapshot = await db.collection("users")
    .where("mobileNumber", "in", phoneStorageVariants(phoneNumber))
    .limit(10)
    .get();
  return snapshot.docs.filter((document) => normalizeStoredPhilippineMobileNumber(document.data().mobileNumber) === phoneNumber);
}

function hasDisabledAccount(profile) {
  return ["suspended", "restricted", "deleted"].includes(String(profile.accountStatus || "active").toLowerCase());
}

async function eligiblePhoneLoginProfile(db, phoneNumber) {
  const matches = await profilesForPhoneNumber(db, phoneNumber);
  if (matches.length !== 1) return undefined;
  const profile = matches[0].data();
  return profile.phoneVerified
    && hasMatchingVerifiedPhone(profile.mobileNumber, profile.verifiedPhoneNumber)
    && !hasDisabledAccount(profile)
    ? { id: matches[0].id, profile }
    : undefined;
}

async function writePhoneOtpSession(db, { requestId, kind, userId, phoneNumber }) {
  const session = {
    kind,
    phoneNumber,
    status: "pending",
    createdAt: nowIso(),
    expiresAt: new Date(Date.now() + phoneOtpSessionLifetimeMs).toISOString()
  };
  if (userId) session.userId = userId;
  await db.collection(phoneOtpSessionCollection).doc(requestId).set(session);
}

async function pendingPhoneOtpSession(db, requestId, kind, userId) {
  const snapshot = await db.collection(phoneOtpSessionCollection).doc(requestId).get();
  const session = snapshot.data();
  if (!snapshot.exists || session.kind !== kind || (userId && session.userId !== userId)
    || session.status !== "pending" || new Date(session.expiresAt).getTime() <= Date.now()) {
    throw new ApiError(400, "This verification request has expired. Request a new code and try again.");
  }
  return { snapshot, session };
}

/** Starts an anonymous code request without exposing whether a number has an account. */
async function startVonagePhoneLogin({ request, db }) {
  allowPhoneLoginAttempt(request);
  const phoneNumber = normalizePhilippineMobileNumber(requiredBodyString(request, "phoneNumber"));
  if (!phoneNumber) throw new ApiError(400, "Enter a Philippine mobile number as 09XXXXXXXXX or +639XXXXXXXXX.");
  const profile = await eligiblePhoneLoginProfile(db, phoneNumber);
  if (!profile) {
    throw new ApiError(403, "Verification-code login is not available for this number. Use Password Login first, then verify the number from your profile.");
  }
  const requestId = await startVonageVerification(phoneNumber);
  await writePhoneOtpSession(db, { requestId, kind: "login", userId: profile.id, phoneNumber });
  return { requestId };
}

async function completeVonagePhoneLogin({ request, db }) {
  const requestId = requiredBodyString(request, "requestId");
  const code = requiredBodyString(request, "code");
  if (!/^\d{6}$/.test(code)) throw new ApiError(400, "Enter the complete six-digit verification code.");
  const { snapshot, session } = await pendingPhoneOtpSession(db, requestId, "login");
  const profile = await eligiblePhoneLoginProfile(db, session.phoneNumber);
  if (!profile || profile.id !== session.userId) {
    throw new ApiError(403, "Verification-code login could not be completed. Use Password Login and verify this number from your profile.");
  }
  await checkVonageVerification(requestId, code);
  await snapshot.ref.update({ status: "completed", completedAt: nowIso() });
  return { customToken: await services().auth.createCustomToken(session.userId) };
}

function passwordResetGrantHash(grant) {
  return createHash("sha256").update(grant).digest("hex");
}

function validPasswordResetGrant(suppliedGrant, expectedHash) {
  if (!suppliedGrant || !expectedHash) return false;
  const supplied = Buffer.from(passwordResetGrantHash(suppliedGrant), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

/**
 * Starts a password-reset code request for a previously verified mobile
 * number. The response is intentionally the same for unknown, disabled, and
 * eligible numbers so this endpoint cannot be used to discover accounts.
 */
async function startVonagePasswordReset({ request, db }) {
  allowPhoneLoginAttempt(request);
  const phoneNumber = normalizePhilippineMobileNumber(requiredBodyString(request, "phoneNumber"));
  if (!phoneNumber) throw new ApiError(400, "Enter a Philippine mobile number as 09XXXXXXXXX or +639XXXXXXXXX.");

  const profile = await eligiblePhoneLoginProfile(db, phoneNumber);
  if (!profile) {
    const requestId = randomBytes(24).toString("base64url");
    await writePhoneOtpSession(db, { requestId, kind: "password-reset", phoneNumber });
    return { requestId };
  }

  const requestId = await startVonageVerification(phoneNumber);
  await writePhoneOtpSession(db, { requestId, kind: "password-reset", userId: profile.id, phoneNumber });
  return { requestId };
}

/** Verifies the SMS code and returns an opaque, one-time password-reset grant. */
async function completeVonagePasswordResetVerification({ request, db }) {
  const requestId = requiredBodyString(request, "requestId");
  const code = requiredBodyString(request, "code");
  if (!/^\d{6}$/.test(code)) throw new ApiError(400, "Enter the complete six-digit verification code.");
  const { snapshot, session } = await pendingPhoneOtpSession(db, requestId, "password-reset");
  const profile = session.userId ? await eligiblePhoneLoginProfile(db, session.phoneNumber) : undefined;
  if (!profile || profile.id !== session.userId) {
    throw new ApiError(400, "That verification code is invalid or expired. Request a new code and try again.");
  }
  await checkVonageVerification(requestId, code);
  const resetToken = randomBytes(32).toString("base64url");
  await snapshot.ref.update({
    status: "verified",
    verifiedAt: nowIso(),
    passwordResetGrantHash: passwordResetGrantHash(resetToken)
  });
  return { requestId, resetToken };
}

/** Applies a new Firebase Authentication password using a verified one-time grant. */
async function completePasswordReset({ request, db }) {
  const requestId = requiredBodyString(request, "requestId");
  const resetToken = requiredBodyString(request, "resetToken");
  // Passwords are intentionally not trimmed or normalized. The exact value
  // chosen by the account holder is passed only to Firebase Authentication.
  const password = requiredBodyRawString(request, "password");
  if (password.length < 6) throw new ApiError(400, "Password must be at least 6 characters.");
  if (password.length > 4096) throw new ApiError(400, "Password is too long.");

  const sessionRef = db.collection(phoneOtpSessionCollection).doc(requestId);
  const sessionSnapshot = await sessionRef.get();
  const session = sessionSnapshot.data();
  if (!sessionSnapshot.exists || session.kind !== "password-reset" || session.status !== "verified"
    || new Date(session.expiresAt).getTime() <= Date.now()
    || !validPasswordResetGrant(resetToken, session.passwordResetGrantHash)) {
    throw new ApiError(400, "This password-reset request has expired. Request a new code and try again.");
  }
  const profile = await eligiblePhoneLoginProfile(db, session.phoneNumber);
  if (!profile || profile.id !== session.userId) {
    throw new ApiError(400, "This password-reset request is no longer valid. Request a new code and try again.");
  }

  await services().auth.updateUser(session.userId, { password });
  await services().auth.revokeRefreshTokens(session.userId);
  await sessionRef.update({
    status: "completed",
    completedAt: nowIso(),
    passwordResetGrantHash: FieldValue.delete()
  });
  return { ok: true };
}

async function startVonageProfilePhoneVerification({ request, db, claims }) {
  allowPhoneLoginAttempt(request);
  const phoneNumber = normalizePhilippineMobileNumber(requiredBodyString(request, "phoneNumber"));
  if (!phoneNumber) throw new ApiError(400, "Enter a Philippine mobile number as 09XXXXXXXXX or +639XXXXXXXXX.");
  const userSnapshot = await db.collection("users").doc(claims.uid).get();
  if (!userSnapshot.exists) throw new ApiError(404, "User profile not found.");
  if (normalizeStoredPhilippineMobileNumber(userSnapshot.data().mobileNumber) !== phoneNumber) {
    throw new ApiError(409, "Verify the same mobile number that is saved on this TaskLink profile.");
  }
  const matches = await profilesForPhoneNumber(db, phoneNumber);
  if (matches.some((document) => document.id !== claims.uid)) {
    throw new ApiError(409, "This mobile number is already assigned to another TaskLink account.");
  }
  const requestId = await startVonageVerification(phoneNumber);
  await writePhoneOtpSession(db, { requestId, kind: "profile", userId: claims.uid, phoneNumber });
  return { requestId };
}

async function completeVonageProfilePhoneVerification({ request, db, claims }) {
  const requestId = requiredBodyString(request, "requestId");
  const code = requiredBodyString(request, "code");
  if (!/^\d{6}$/.test(code)) throw new ApiError(400, "Enter the complete six-digit verification code.");
  const { snapshot, session } = await pendingPhoneOtpSession(db, requestId, "profile", claims.uid);
  const userRef = db.collection("users").doc(claims.uid);
  const userSnapshot = await userRef.get();
  if (!userSnapshot.exists || normalizeStoredPhilippineMobileNumber(userSnapshot.data().mobileNumber) !== session.phoneNumber) {
    throw new ApiError(409, "Verify the same mobile number that is saved on this TaskLink profile.");
  }
  await checkVonageVerification(requestId, code);
  const verifiedAt = nowIso();
  await Promise.all([
    snapshot.ref.update({ status: "completed", completedAt: verifiedAt }),
    userRef.update({
      mobileNumber: session.phoneNumber,
      phoneVerified: true,
      verifiedPhoneNumber: session.phoneNumber,
      phoneVerifiedAt: verifiedAt,
      updatedAt: verifiedAt
    })
  ]);
  return { phoneNumber: session.phoneNumber };
}

function mobileAliasForPhoneNumber(phoneNumber) {
  return `${phoneNumber.slice(1)}@tasklink.local`;
}

async function assertPhoneNumberAvailableForRegistration(db, phoneNumber) {
  const existingProfiles = await profilesForPhoneNumber(db, phoneNumber);
  if (existingProfiles.length) throw new ApiError(409, "This mobile number is already registered. Please log in instead.");
  try {
    await services().auth.getUserByEmail(mobileAliasForPhoneNumber(phoneNumber));
    throw new ApiError(409, "This mobile number is already registered. Please log in instead.");
  } catch (error) {
    if (error instanceof ApiError || error?.code !== "auth/user-not-found") throw error;
  }
}

/** Verifies a new number before Firebase creates the mobile-password account. */
async function startVonageRegistrationVerification({ request, db }) {
  allowPhoneLoginAttempt(request);
  const phoneNumber = normalizePhilippineMobileNumber(requiredBodyString(request, "phoneNumber"));
  if (!phoneNumber) throw new ApiError(400, "Enter a Philippine mobile number as 09XXXXXXXXX or +639XXXXXXXXX.");
  await assertPhoneNumberAvailableForRegistration(db, phoneNumber);
  const requestId = await startVonageVerification(phoneNumber);
  await writePhoneOtpSession(db, { requestId, kind: "registration", phoneNumber });
  return { requestId };
}

async function completeVonageRegistrationVerification({ request, db }) {
  const requestId = requiredBodyString(request, "requestId");
  const code = requiredBodyString(request, "code");
  if (!/^\d{6}$/.test(code)) throw new ApiError(400, "Enter the complete six-digit verification code.");
  const { snapshot, session } = await pendingPhoneOtpSession(db, requestId, "registration");
  await checkVonageVerification(requestId, code);
  await snapshot.ref.update({ status: "verified", verifiedAt: nowIso() });
  return { requestId, phoneNumber: session.phoneNumber };
}

/** Claims the already-verified registration request after the account profile exists. */
async function claimVonageRegistrationVerification({ request, db, claims }) {
  const requestId = requiredBodyString(request, "requestId");
  const sessionRef = db.collection(phoneOtpSessionCollection).doc(requestId);
  const userRef = db.collection("users").doc(claims.uid);
  const verifiedAt = nowIso();
  let phoneNumber;
  await db.runTransaction(async (transaction) => {
    const [sessionSnapshot, userSnapshot] = await Promise.all([transaction.get(sessionRef), transaction.get(userRef)]);
    const session = sessionSnapshot.data();
    if (!sessionSnapshot.exists || session.kind !== "registration" || session.status !== "verified"
      || new Date(session.expiresAt).getTime() <= Date.now()) {
      throw new ApiError(409, "Verify this mobile number before creating your account.");
    }
    if (!userSnapshot.exists || normalizeStoredPhilippineMobileNumber(userSnapshot.data().mobileNumber) !== session.phoneNumber) {
      throw new ApiError(409, "The verified number does not match this TaskLink account.");
    }
    transaction.update(sessionRef, { status: "claimed", userId: claims.uid, claimedAt: verifiedAt });
    transaction.update(userRef, {
      mobileNumber: session.phoneNumber,
      phoneVerified: true,
      verifiedPhoneNumber: session.phoneNumber,
      phoneVerifiedAt: verifiedAt,
      updatedAt: verifiedAt
    });
    phoneNumber = session.phoneNumber;
  });
  return { phoneNumber };
}

function requestedIds(request) {
  if (!Array.isArray(request.body?.ids)) throw new ApiError(400, "ids must be an array.");
  const ids = [...new Set(request.body.ids.filter((id) => typeof id === "string").map((id) => id.trim()).filter(Boolean))];
  if (ids.length > 100) throw new ApiError(400, "At most 100 profiles can be requested at once.");
  return ids;
}

function requiredBodyString(request, fieldName) {
  const value = request.body?.[fieldName];
  if (typeof value !== "string" || !value.trim()) {
    throw new ApiError(400, `${fieldName} is required.`);
  }
  return value.trim();
}

function requiredBodyRawString(request, fieldName) {
  const value = request.body?.[fieldName];
  if (typeof value !== "string" || !value.trim()) {
    throw new ApiError(400, `${fieldName} is required.`);
  }
  return value;
}

function optionalBodyString(request, fieldName) {
  const value = request.body?.[fieldName];
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new ApiError(400, `${fieldName} must be text.`);
  return value.trim();
}

const CONFIRMED_ASSIGNMENT_STATUSES = new Set(["Accepted", "In Progress", "Pending Approval"]);

function activeAssignmentAt(assignments, at = Date.now()) {
  return assignments.find((assignment) => {
    if (!CONFIRMED_ASSIGNMENT_STATUSES.has(assignment.status)) return false;
    if (assignment.status === "In Progress") return true;
    const schedule = validSchedule(assignment);
    return Boolean(schedule && at >= schedule.start && at < schedule.end);
  });
}

function availabilityUpdateForAssignments(assignments, at = Date.now()) {
  const active = activeAssignmentAt(assignments, at);
  return active
    ? { availabilityStatus: "Busy", availability: "Busy", activeTaskId: active.id }
    : { availabilityStatus: "Available", availability: "Available", activeTaskId: FieldValue.delete() };
}

function assertAcceptableApplication({ clientId, client, match, task, worker, workerId }) {
  if (!client || client.role !== "client" || task.clientId !== clientId) {
    throw new ApiError(403, "Only the employer who posted this task can accept an applicant.");
  }
  if (!worker || worker.role !== "worker") throw new ApiError(404, "Worker profile not found.");
  if (task.status !== "Applied" || task.workerId || !task.applicantIds?.includes(workerId)
    || !match || match.workerId !== workerId || match.acceptanceStatus !== "Applied") {
    throw new ApiError(409, "This application is no longer available for acceptance.");
  }
}

function agreedAmountForApplication(task, match) {
  const agreedAmount = String(task.pricingMode === "bidding" ? match?.proposedAmount : task.wage || "").trim();
  if (!agreedAmount || !Number.isFinite(Number(agreedAmount)) || Number(agreedAmount) <= 0) {
    throw new ApiError(409, "The selected application does not have a valid agreed amount.");
  }
  return agreedAmount;
}

function assertFeeMatchesCandidate(fee, workerId, agreedAmount) {
  if (fee.workerId !== workerId || fee.workerWageCentavos !== pesosToCentavos(agreedAmount)) {
    throw new ApiError(409, "This TASKLINK service-fee payment is tied to a different applicant or agreed wage. Contact financial review instead of reusing it.");
  }
}

async function preparePlatformFeeForAcceptance({ request, db, claims }) {
  const taskId = requiredBodyString(request, "taskId");
  const workerId = requiredBodyString(request, "workerId");
  const preparedAt = nowIso();
  let result;
  await db.runTransaction(async (transaction) => {
    const taskRef = db.collection("tasks").doc(taskId);
    const matchRef = db.collection("taskMatches").doc(`${taskId}_${workerId}`);
    const feeRef = db.collection("platformFees").doc(taskId);
    const configRef = db.collection("platformRevenue").doc("config");
    const [taskSnapshot, matchSnapshot, feeSnapshot, configSnapshot, clientSnapshot, workerSnapshot] = await Promise.all([
      transaction.get(taskRef), transaction.get(matchRef), transaction.get(feeRef), transaction.get(configRef),
      transaction.get(db.collection("users").doc(claims.uid)), transaction.get(db.collection("users").doc(workerId))
    ]);
    if (!taskSnapshot.exists || !matchSnapshot.exists) throw new ApiError(404, "Task or application was not found.");
    const task = { id: taskSnapshot.id, ...taskSnapshot.data() };
    const match = matchSnapshot.data();
    assertAcceptableApplication({ clientId: claims.uid, client: clientSnapshot.exists ? clientSnapshot.data() : undefined, match, task, worker: workerSnapshot.exists ? workerSnapshot.data() : undefined, workerId });
    const agreedAmount = agreedAmountForApplication(task, match);
    const config = configSnapshot.exists ? configSnapshot.data() : undefined;
    if (feeSnapshot.exists) {
      const fee = feeSnapshot.data();
      assertFeeMatchesCandidate(fee, workerId, agreedAmount);
      result = { ok: true, created: false, feeStatus: fee.status, taskId, workerId };
      return;
    }
    if (!shouldCreatePlatformFeeForSelection({ task, config, hasExistingFee: false })) {
      result = { ok: true, created: false, feeStatus: "not_due", taskId, workerId };
      return;
    }
    let fee;
    try {
      fee = buildFeeSnapshot({ task: { ...task, workerId, agreedAmount }, config, now: preparedAt });
    } catch (error) {
      throw new ApiError(409, error instanceof Error ? error.message : "The agreed worker wage cannot create a service fee.");
    }
    transaction.create(feeRef, fee);
    transaction.update(db.collection("users").doc(claims.uid), { unsettledPlatformFeeCount: FieldValue.increment(1) });
    transaction.set(db.collection("notifications").doc(`${taskId}_platform-fee-payable_${claims.uid}`), {
      userId: claims.uid, taskId, createdBy: claims.uid, notificationType: "TASKLINK service fee payable",
      message: `Submit the TASKLINK service-fee receipt for ${task.title || "this task"} before accepting the selected worker.`,
      readStatus: false, createdAt: preparedAt
    }, { merge: true });
    writeAudit(transaction, db, { actorId: claims.uid, action: "create_platform_fee_obligation", targetType: "payment", targetId: taskId, metadata: { feeCentavos: fee.feeCentavos, workerId, workerWageCentavos: fee.workerWageCentavos, rateBasisPoints: fee.rateBasisPoints } });
    result = { ok: true, created: true, feeStatus: fee.status, taskId, workerId };
  });
  return result;
}

async function getTaskerScheduleAvailability({ request, db, claims }) {
  const taskId = requiredBodyString(request, "taskId");
  const workerId = requiredBodyString(request, "workerId");
  const [taskSnapshot, matchSnapshot, clientSnapshot, workerSnapshot, assignmentsSnapshot] = await Promise.all([
    db.collection("tasks").doc(taskId).get(),
    db.collection("taskMatches").doc(`${taskId}_${workerId}`).get(),
    db.collection("users").doc(claims.uid).get(),
    db.collection("users").doc(workerId).get(),
    db.collection("tasks").where("workerId", "==", workerId).get()
  ]);
  if (!taskSnapshot.exists) throw new ApiError(404, "Task not found.");
  const task = { id: taskSnapshot.id, ...taskSnapshot.data() };
  const match = matchSnapshot.exists ? matchSnapshot.data() : undefined;
  const client = clientSnapshot.exists ? clientSnapshot.data() : undefined;
  const worker = workerSnapshot.exists ? workerSnapshot.data() : undefined;
  assertAcceptableApplication({ clientId: claims.uid, client, match, task, worker, workerId });
  const conflict = findConflictingAssignment(
    assignmentsSnapshot.docs.map((document) => ({ id: document.id, ...document.data() })), task, taskId
  );
  return conflict
    ? { eligible: false, message: "This worker's confirmed schedule overlaps this task." }
    : { eligible: true, message: "Available for this task's schedule." };
}

async function acceptTaskApplication({ request, db, claims }) {
  const taskId = requiredBodyString(request, "taskId");
  const workerId = requiredBodyString(request, "workerId");
  if (workerId === claims.uid) throw new ApiError(409, "Employers cannot accept themselves for their own task.");
  const acceptedAt = nowIso();

  await db.runTransaction(async (transaction) => {
    const taskRef = db.collection("tasks").doc(taskId);
    const matchRef = db.collection("taskMatches").doc(`${taskId}_${workerId}`);
    const paymentRef = db.collection("payments").doc(taskId);
    const feeRef = db.collection("platformFees").doc(taskId);
    const revenueConfigRef = db.collection("platformRevenue").doc("config");
    const workerRef = db.collection("users").doc(workerId);
    const assignmentsQuery = db.collection("tasks").where("workerId", "==", workerId);
    const [taskSnapshot, matchSnapshot, paymentSnapshot, feeSnapshot, revenueConfigSnapshot, clientSnapshot, workerSnapshot, assignmentsSnapshot, allMatchesSnapshot] = await Promise.all([
      transaction.get(taskRef), transaction.get(matchRef), transaction.get(paymentRef),
      transaction.get(feeRef), transaction.get(revenueConfigRef),
      transaction.get(db.collection("users").doc(claims.uid)), transaction.get(workerRef),
      transaction.get(assignmentsQuery), transaction.get(db.collection("taskMatches").where("taskId", "==", taskId))
    ]);
    if (!taskSnapshot.exists || !paymentSnapshot.exists) throw new ApiError(404, "Task or payment record was not found.");
    const task = { id: taskSnapshot.id, ...taskSnapshot.data() };
    const match = matchSnapshot.exists ? matchSnapshot.data() : undefined;
    const client = clientSnapshot.exists ? clientSnapshot.data() : undefined;
    const worker = workerSnapshot.exists ? workerSnapshot.data() : undefined;
    // Callable retries are expected after a slow connection.  Once this exact
    // selection has committed, report success instead of replaying the
    // application, availability, notification, or rejection writes.
    if (task.status === "Accepted" && task.clientId === claims.uid && client?.role === "client" && task.workerId === workerId) {
      return;
    }
    assertAcceptableApplication({ clientId: claims.uid, client, match, task, worker, workerId });
    const assignments = assignmentsSnapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
    if (findConflictingAssignment(assignments, task, taskId)) {
      throw new ApiError(409, "This worker's confirmed schedule overlaps this task.");
    }
    const agreedAmount = agreedAmountForApplication(task, match);
    const revenueConfig = revenueConfigSnapshot.exists ? revenueConfigSnapshot.data() : undefined;
    if (feeSnapshot.exists) {
      const fee = feeSnapshot.data();
      assertFeeMatchesCandidate(fee, workerId, agreedAmount);
      if (!isPlatformFeeReadyForAcceptance(fee.status)) {
        throw new ApiError(409, "Submit the TASKLINK service-fee receipt before accepting this worker.");
      }
    } else if (shouldCreatePlatformFeeForSelection({ task, config: revenueConfig, hasExistingFee: false })) {
      throw new ApiError(409, "Prepare and submit the TASKLINK service fee before accepting this worker.");
    }
    transaction.update(taskRef, {
      status: "Accepted", workerId, applicantIds: [workerId], selectedMatchId: matchRef.id,
      agreedAmount, acceptedAt, updatedAt: acceptedAt
    });
    transaction.update(paymentRef, { workerId, agreedAmount, updatedAt: acceptedAt });
    transaction.update(matchRef, { acceptanceStatus: "Accepted", hiredAt: acceptedAt, updatedAt: acceptedAt });
    allMatchesSnapshot.docs.forEach((document) => {
      const candidate = document.data();
      if (candidate.workerId === workerId || candidate.acceptanceStatus !== "Applied") return;
      transaction.update(document.ref, { acceptanceStatus: "Rejected", rejectedAt: acceptedAt, updatedAt: acceptedAt });
      transaction.set(db.collection("notifications").doc(`${taskId}_rejected_${candidate.workerId}`), {
        userId: candidate.workerId, taskId, createdBy: claims.uid, notificationType: "Application update",
        message: `Another worker was selected for ${task.title}.`, readStatus: false, createdAt: acceptedAt
      });
    });
    transaction.set(db.collection("notifications").doc(`${taskId}_accepted_${workerId}`), {
      userId: workerId, taskId, createdBy: claims.uid, notificationType: "Application accepted",
      message: `Your application for ${task.title} was accepted.`, readStatus: false, createdAt: acceptedAt
    });
    const availability = { ...availabilityUpdateForAssignments([...assignments, { ...task, workerId, status: "Accepted" }]), updatedAt: acceptedAt };
    transaction.update(workerRef, availability);
    transaction.set(db.collection("workerProfiles").doc(workerId), {
      availabilityStatus: availability.availabilityStatus, availability: availability.availability, updatedAt: acceptedAt
    }, { merge: true });
    transaction.set(db.collection("publicProfiles").doc(workerId), {
      availabilityStatus: availability.availabilityStatus, availability: availability.availability, updatedAt: acceptedAt
    }, { merge: true });
    writeAudit(transaction, db, { actorId: claims.uid, action: "accept_task_application", targetType: "task", targetId: taskId, metadata: { workerId } });
  });
  return { ok: true, status: "Accepted" };
}

/**
 * Completion releases the worker and records the task outcome as one trusted,
 * idempotent transaction.  It deliberately does not inspect platform-fee
 * status: service-fee review is an employer obligation and never blocks work
 * already performed by the assigned worker.
 */
async function finishTask({ request, db, claims }) {
  const taskId = requiredBodyString(request, "taskId");
  const finishedAt = nowIso();

  await db.runTransaction(async (transaction) => {
    const taskRef = db.collection("tasks").doc(taskId);
    const paymentRef = db.collection("payments").doc(taskId);
    const clientRef = db.collection("users").doc(claims.uid);
    const [taskSnapshot, paymentSnapshot, clientSnapshot] = await Promise.all([
      transaction.get(taskRef), transaction.get(paymentRef), transaction.get(clientRef)
    ]);
    if (!taskSnapshot.exists || !paymentSnapshot.exists) throw new ApiError(404, "Task or payment record was not found.");
    const task = { id: taskSnapshot.id, ...taskSnapshot.data() };
    const payment = paymentSnapshot.data();
    const client = clientSnapshot.exists ? clientSnapshot.data() : undefined;
    if (!client || client.role !== "client" || task.clientId !== claims.uid) {
      throw new ApiError(403, "Only the employer who posted this task can confirm completion.");
    }
    if (!task.workerId) throw new ApiError(409, "This task has no assigned worker.");
    if (task.status === "Finished") return;
    if (task.status !== "Pending Approval") throw new ApiError(409, "Only a task awaiting employer approval can be confirmed finished.");
    if (task.paymentStatus !== "Verified" || payment.paymentStatus !== "Verified") {
      throw new ApiError(409, "Confirm the worker's payment before finishing this task.");
    }

    const workerRef = db.collection("users").doc(task.workerId);
    const workerSnapshot = await transaction.get(workerRef);
    if (!workerSnapshot.exists || workerSnapshot.data().role !== "worker") {
      throw new ApiError(409, "The assigned worker profile is unavailable.");
    }
    const worker = workerSnapshot.data();
    const releaseWorker = !worker.activeTaskId || worker.activeTaskId === taskId;
    const workerUpdates = { completedTasks: FieldValue.increment(1), updatedAt: finishedAt };
    const profileUpdates = { completedTasks: FieldValue.increment(1), updatedAt: finishedAt };
    if (releaseWorker) {
      Object.assign(workerUpdates, {
        availabilityStatus: "Available", availability: "Available", activeTaskId: FieldValue.delete()
      });
      Object.assign(profileUpdates, { availabilityStatus: "Available", availability: "Available" });
    }

    transaction.update(taskRef, { status: "Finished", finishedAt, updatedAt: finishedAt });
    transaction.update(workerRef, workerUpdates);
    transaction.set(db.collection("workerProfiles").doc(task.workerId), {
      userId: task.workerId, ...profileUpdates
    }, { merge: true });
    transaction.set(db.collection("publicProfiles").doc(task.workerId), profileUpdates, { merge: true });
    transaction.set(db.collection("notifications").doc(`${taskId}_finished_${task.workerId}`), {
      userId: task.workerId,
      taskId,
      createdBy: claims.uid,
      notificationType: "Task completed",
      message: `${task.title} was confirmed as finished.`,
      readStatus: false,
      createdAt: finishedAt
    });
    writeAudit(transaction, db, {
      actorId: claims.uid,
      action: "finish_task",
      targetType: "task",
      targetId: taskId,
      metadata: { workerId: task.workerId, releaseWorker }
    });
  });
  return { ok: true, status: "Finished" };
}

/**
 * This is the pre-acceptance hand-off used by the employer's Accept button.
 * Receipt persistence and acceptance deliberately remain separate trusted
 * transactions: a receipt must survive a later availability conflict, while
 * a retry must never ask the employer to pay a second time.
 */
async function submitPlatformFeeAndAccept({ request, db, claims }) {
  const taskId = requiredBodyString(request, "taskId");
  const workerId = requiredBodyString(request, "workerId");
  const feeSnapshot = await db.collection("platformFees").doc(taskId).get();
  if (!feeSnapshot.exists) throw new ApiError(404, "No TASKLINK service fee is due for this task.");
  const fee = feeSnapshot.data();
  if (fee.employerId !== claims.uid) throw new ApiError(403, "Only the employer can submit this service-fee payment.");
  if (fee.workerId !== workerId) {
    throw new ApiError(409, "This TASKLINK service-fee payment is tied to a different applicant. Do not submit another payment.");
  }

  const requiresSubmission = ["pending_payment", "rejected", "overdue"].includes(fee.status);
  if (requiresSubmission) {
    // submitPlatformFee validates the private receipt path and reference in a
    // transaction before changing the status to submitted_for_review.
    await submitPlatformFee({ request, db, claims });
  } else if (!isPlatformFeeReadyForAcceptance(fee.status)) {
    throw new ApiError(409, "This TASKLINK service-fee payment cannot be used to accept a worker.");
  }

  try {
    const acceptance = await acceptTaskApplication({ request, db, claims });
    return { ...acceptance, paymentSubmitted: true, acceptancePending: false };
  } catch (error) {
    // The receipt is already a durable, reviewable financial record.  Do not
    // roll it back or make the employer upload/pay again; expose an explicit
    // retry state to the same popup instead.
    return {
      ok: false,
      paymentSubmitted: true,
      acceptancePending: true,
      message: error instanceof Error ? error.message : "Worker acceptance could not be completed."
    };
  }
}

async function hasStoredVerificationDocument(transaction, db, userId, path, kind) {
  if (typeof path !== "string") return false;
  // Keep support for legacy Storage-backed documents while rigorously checking
  // the Firestore-backed upload format used by the current free-plan flow.
  if (path.startsWith(`verification/${userId}/`)) return true;
  if (path !== `firestoreVerification/${userId}/${kind}`) return false;
  const fileRef = db.collection("verificationFiles").doc(userId).collection("uploads").doc(kind);
  const snapshot = await transaction.get(fileRef);
  if (!snapshot.exists) return false;
  const file = snapshot.data();
  const validMetadata = file.userId === userId
    && file.kind === kind
    && file.uploaderId === userId
    && file.status === "ready"
    && typeof file.fileName === "string"
    && typeof file.mimeType === "string"
    && typeof file.version === "string"
    && Number.isInteger(file.chunkCount)
    && file.chunkCount > 0
    && file.chunkCount <= 16
    && Number.isInteger(file.encodedSize)
    && file.encodedSize > 0;
  if (!validMetadata) return false;
  const chunkLengths = await Promise.all(Array.from({ length: file.chunkCount }, async (_, index) => {
    const chunk = await transaction.get(fileRef.collection("chunks").doc(index.toString().padStart(3, "0")));
    const data = chunk.data();
    return chunk.exists
      && data.userId === userId
      && data.kind === kind
      && data.uploaderId === userId
      && data.version === file.version
      && data.index === index
      && typeof data.data === "string"
      && data.data.length > 0
      ? data.data.length
      : -1;
  }));
  return chunkLengths.every((length) => length > 0)
    && chunkLengths.reduce((total, length) => total + length, 0) === file.encodedSize;
}

/**
 * Reassembles a current private identity upload only after every metadata and
 * chunk invariant used by the uploader has been checked. This runs in the
 * trusted API because browser Firestore reads of multi-chunk evidence are
 * both slow and vulnerable to a portal's client permission state.
 */
async function readStoredVerificationDocument(readDocument, db, userId, kind) {
  if (typeof userId !== "string" || !userId || !DOCUMENT_KINDS.includes(kind)) return undefined;
  const fileRef = db.collection("verificationFiles").doc(userId).collection("uploads").doc(kind);
  const snapshot = await readDocument(fileRef);
  if (!snapshot.exists) return undefined;
  const file = snapshot.data();
  const isImage = typeof file?.mimeType === "string" && file.mimeType.startsWith("image/");
  const validMetadata = file?.userId === userId
    && file.kind === kind
    && file.uploaderId === userId
    && file.status === "ready"
    && typeof file.fileName === "string"
    && file.fileName.length > 0
    && file.fileName.length <= 100
    && (isImage || file.mimeType === "application/pdf")
    && (kind !== "selfie-with-id" || isImage)
    && typeof file.version === "string"
    && file.version.length > 0
    && Number.isInteger(file.chunkCount)
    && file.chunkCount > 0
    && file.chunkCount <= 16
    && Number.isInteger(file.byteSize)
    && file.byteSize > 0
    && file.byteSize <= MAX_VERIFICATION_DOCUMENT_BYTES
    && Number.isInteger(file.encodedSize)
    && file.encodedSize > 0
    && file.encodedSize <= MAX_VERIFICATION_DOCUMENT_ENCODED_SIZE;
  if (!validMetadata) return undefined;

  const chunks = await Promise.all(Array.from({ length: file.chunkCount }, async (_, index) => {
    const chunk = await readDocument(fileRef.collection("chunks").doc(index.toString().padStart(3, "0")));
    const data = chunk.data();
    return chunk.exists
      && data.userId === userId
      && data.kind === kind
      && data.uploaderId === userId
      && data.version === file.version
      && data.index === index
      && typeof data.data === "string"
      && data.data.length > 0
      ? data.data
      : undefined;
  }));
  if (chunks.some((chunk) => !chunk)) return undefined;
  const base64 = chunks.join("");
  if (base64.length !== file.encodedSize) return undefined;
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length !== file.byteSize) return undefined;
  return { bytes, mimeType: file.mimeType, fileName: file.fileName };
}

async function streamVerificationDocument({ request, db }) {
  const userId = typeof request.query.userId === "string" ? request.query.userId.trim() : "";
  const kind = typeof request.query.kind === "string" ? request.query.kind : "";
  if (!userId || !DOCUMENT_KINDS.includes(kind)) throw new ApiError(400, "The verification document reference is invalid.");
  const document = await readStoredVerificationDocument((reference) => reference.get(), db, userId, kind);
  if (!document) throw new ApiError(404, "The verification document is unavailable or incomplete.");
  return document;
}

function verificationProfileFields(progress) {
  return { verificationProgress: progress.percentage, verificationProgressLevel: progress.level };
}

function submissionPaths(request) {
  return {
    "valid-id": requiredBodyString(request, "validIdPath"),
    "selfie-with-id": requiredBodyString(request, "selfieWithIdPath"),
    "medical-certificate": optionalBodyString(request, "medicalCertificatePath"),
    "police-clearance": optionalBodyString(request, "policeClearancePath")
  };
}

function requestDocumentFields(paths) {
  return {
    validIdPath: paths["valid-id"],
    selfieWithIdPath: paths["selfie-with-id"],
    medicalCertificatePath: paths["medical-certificate"],
    policeClearancePath: paths["police-clearance"]
  };
}

async function submitVerificationRequest({ request, db, claims }) {
  const validIdType = requiredBodyString(request, "validIdType");
  const submitted = submissionPaths(request);
  const userRef = db.collection("users").doc(claims.uid);
  const verificationRef = db.collection("verificationRequests").doc(claims.uid);
  const now = nowIso();
  await db.runTransaction(async (transaction) => {
    const [userSnapshot, previousSnapshot] = await Promise.all([transaction.get(userRef), transaction.get(verificationRef)]);
    if (!userSnapshot.exists) throw new ApiError(404, "User account was not found.");
    const user = userSnapshot.data();
    if (!new Set(["worker", "client"]).has(user.role)) throw new ApiError(409, "Only employer and worker accounts can submit verification documents.");
    if (isIdentityLocked(user)) throw new ApiError(409, "Approved accounts can only submit documents that were previously missing.");
    const previous = previousSnapshot.exists ? previousSnapshot.data() : undefined;
    const submittedPaths = Object.fromEntries(DOCUMENT_KINDS.map((kind) => [
      kind,
      submitted[kind] || previous?.[requestFieldByKind[kind]] || ""
    ]));
    const valid = (await Promise.all(
      DOCUMENT_KINDS
        .filter((kind) => Boolean(submittedPaths[kind]))
        .map((kind) => hasStoredVerificationDocument(transaction, db, claims.uid, submittedPaths[kind], kind))
    )).every(Boolean);
    if (!valid) throw new ApiError(409, "Each submitted verification document must have a complete private upload before saving.");
    const verification = {
      userId: claims.uid,
      validIdType,
      ...requestDocumentFields(submittedPaths),
      documentReviews: documentReviewsForSubmission(previous, submittedPaths, now),
      status: "Pending Verification",
      submittedAt: now,
      updatedAt: now
    };
    const nextUser = {
      ...user,
      validIdType,
      validIdUrl: submittedPaths["valid-id"],
      selfieWithIdUrl: submittedPaths["selfie-with-id"],
      medicalCertificateUrl: submittedPaths["medical-certificate"],
      policeClearanceUrl: submittedPaths["police-clearance"],
      identitySubmissionCompleted: true,
      verificationStatus: "Pending Verification",
      identityStatus: "Pending Approval"
    };
    const progress = calculateVerificationProgress(nextUser, verification);
    const profileUpdate = {
      validIdType,
      validIdUrl: submittedPaths["valid-id"],
      selfieWithIdUrl: submittedPaths["selfie-with-id"],
      medicalCertificateUrl: submittedPaths["medical-certificate"],
      policeClearanceUrl: submittedPaths["police-clearance"],
      identitySubmissionCompleted: true,
      verificationStatus: "Pending Verification",
      identityStatus: "Pending Approval",
      ...verificationProfileFields(progress),
      updatedAt: now
    };
    transaction.update(userRef, profileUpdate);
    transaction.set(db.collection(user.role === "client" ? "clientProfiles" : "workerProfiles").doc(claims.uid), { userId: claims.uid, ...profileUpdate }, { merge: true });
    transaction.set(db.collection("publicProfiles").doc(claims.uid), { verificationStatus: "Pending Verification", ...verificationProfileFields(progress), updatedAt: now }, { merge: true });
    transaction.set(verificationRef, verification);
    writeAudit(transaction, db, { actorId: claims.uid, action: "submit_verification_documents", targetType: "verification", targetId: claims.uid, metadata: { submittedKinds: DOCUMENT_KINDS.filter((kind) => Boolean(submittedPaths[kind])), verificationProgress: progress.percentage } });
  });
  return { ok: true, status: "Pending Verification" };
}

/** Recalculates the trusted public percentage after a profile picture changes. */
async function refreshVerificationProgress({ db, claims }) {
  const userRef = db.collection("users").doc(claims.uid);
  const requestRef = db.collection("verificationRequests").doc(claims.uid);
  const now = nowIso();
  await db.runTransaction(async (transaction) => {
    const [userSnapshot, verificationSnapshot] = await Promise.all([transaction.get(userRef), transaction.get(requestRef)]);
    if (!userSnapshot.exists) throw new ApiError(404, "User account was not found.");
    const user = userSnapshot.data();
    if (!new Set(["worker", "client"]).has(user.role)) throw new ApiError(409, "Only employer and worker accounts have verification progress.");
    const progress = calculateVerificationProgress(user, verificationSnapshot.exists ? verificationSnapshot.data() : undefined);
    const progressFields = verificationProfileFields(progress);
    transaction.update(userRef, { ...progressFields, updatedAt: now });
    transaction.set(db.collection(user.role === "worker" ? "workerProfiles" : "clientProfiles").doc(claims.uid), { ...progressFields, updatedAt: now }, { merge: true });
    transaction.set(db.collection("publicProfiles").doc(claims.uid), { ...progressFields, updatedAt: now }, { merge: true });
  });
  return { ok: true };
}

/** Creates a short-lived native Auth session for the already verified caller's UID. */
async function createPhoneVerificationNativeSession({ claims }) {
  const auth = services().auth;
  const user = await auth.getUser(claims.uid);
  if (user.disabled) throw new ApiError(403, "This account is disabled.");
  return { customToken: await auth.createCustomToken(claims.uid) };
}

/** Derives the profile flag from Firebase Admin Auth, never client input. */
async function syncPhoneVerification({ db, claims }) {
  const [authUser, userSnapshot] = await Promise.all([
    services().auth.getUser(claims.uid),
    db.collection("users").doc(claims.uid).get()
  ]);
  if (!userSnapshot.exists) throw new ApiError(404, "User profile not found.");

  let update;
  try {
    update = buildVerifiedPhoneUpdate(userSnapshot.data().mobileNumber, authUser.phoneNumber, nowIso());
  } catch (error) {
    throw new ApiError(409, error instanceof Error ? error.message : "Unable to confirm this phone number.");
  }
  // Firebase's confirmed provider match is the safe point to migrate a legacy
  // prefix-less stored number to its canonical E.164 value.
  await userSnapshot.ref.update({ ...update, mobileNumber: update.verifiedPhoneNumber });
  return { phoneNumber: update.verifiedPhoneNumber };
}

/** Completes a legacy approval without allowing any approved evidence to change. */
async function submitMissingVerificationDocuments({ request, db, claims }) {
  const validIdType = requiredBodyString(request, "validIdType");
  const submitted = {
    "valid-id": requiredBodyString(request, "validIdPath"),
    "selfie-with-id": requiredBodyString(request, "selfieWithIdPath"),
    "medical-certificate": requiredBodyString(request, "medicalCertificatePath"),
    "police-clearance": requiredBodyString(request, "policeClearancePath")
  };
  const fieldByKind = {
    "valid-id": "validIdUrl",
    "selfie-with-id": "selfieWithIdUrl",
    "medical-certificate": "medicalCertificateUrl",
    "police-clearance": "policeClearanceUrl"
  };
  const userRef = db.collection("users").doc(claims.uid);
  const requestRef = db.collection("verificationRequests").doc(claims.uid);
  const now = nowIso();
  await db.runTransaction(async (transaction) => {
    const userSnapshot = await transaction.get(userRef);
    if (!userSnapshot.exists) throw new ApiError(404, "User account was not found.");
    const user = userSnapshot.data();
    if (!new Set(["worker", "client"]).has(user.role) || !isIdentityLocked(user)) {
      throw new ApiError(409, "This account does not have an approved identity to complete.");
    }
    if (user.validIdType && user.validIdType !== validIdType) {
      throw new ApiError(409, "The approved ID type cannot be changed.");
    }
    const missingKinds = Object.keys(fieldByKind).filter((kind) => !user[fieldByKind[kind]]);
    if (!missingKinds.length) throw new ApiError(409, "All approved verification documents are already present.");
    for (const kind of Object.keys(fieldByKind)) {
      const stored = user[fieldByKind[kind]];
      if (stored && stored !== submitted[kind]) {
        throw new ApiError(409, "Approved verification documents cannot be replaced.");
      }
    }
    const documentsValid = (await Promise.all(Object.keys(fieldByKind).map((kind) => (
      hasStoredVerificationDocument(transaction, db, claims.uid, submitted[kind], kind)
    )))).every(Boolean);
    if (!documentsValid) throw new ApiError(409, "Upload complete private copies of all required documents before saving.");
    const previous = (await transaction.get(requestRef)).data();
    const documentReviews = Object.fromEntries(DOCUMENT_KINDS.map((kind) => {
      const previousReview = previous?.documentReviews?.[kind];
      const alreadyApproved = Boolean(user[fieldByKind[kind]]);
      return [kind, alreadyApproved ? (previousReview?.status === "Verified" ? previousReview : { status: "Verified", reviewedAt: now }) : { status: "Pending", reviewedAt: now }];
    }));
    const verification = {
      userId: claims.uid,
      validIdType,
      validIdPath: submitted["valid-id"],
      selfieWithIdPath: submitted["selfie-with-id"],
      medicalCertificatePath: submitted["medical-certificate"],
      policeClearancePath: submitted["police-clearance"],
      documentReviews,
      status: "Pending Verification",
      submittedAt: now,
      updatedAt: now
    };
    const nextUser = { ...user, validIdType, validIdUrl: submitted["valid-id"], selfieWithIdUrl: submitted["selfie-with-id"], medicalCertificateUrl: submitted["medical-certificate"], policeClearanceUrl: submitted["police-clearance"], verificationStatus: "Pending Verification", identityStatus: "Pending Approval" };
    const progress = calculateVerificationProgress(nextUser, verification);
    const profileUpdate = {
      validIdType,
      validIdUrl: submitted["valid-id"],
      selfieWithIdUrl: submitted["selfie-with-id"],
      medicalCertificateUrl: submitted["medical-certificate"],
      policeClearanceUrl: submitted["police-clearance"],
      verificationStatus: "Pending Verification",
      identityStatus: "Pending Approval",
      ...verificationProfileFields(progress),
      updatedAt: now
    };
    transaction.update(userRef, profileUpdate);
    transaction.set(db.collection(user.role === "client" ? "clientProfiles" : "workerProfiles").doc(claims.uid), { userId: claims.uid, ...profileUpdate }, { merge: true });
    transaction.set(db.collection("publicProfiles").doc(claims.uid), { verificationStatus: "Pending Verification", ...verificationProfileFields(progress), updatedAt: now }, { merge: true });
    transaction.set(requestRef, verification);
    transaction.set(db.collection("notifications").doc(), {
      userId: claims.uid, createdBy: claims.uid, notificationType: "Verification completion",
      message: "Your missing verification document was submitted for administrator review.", readStatus: false, createdAt: now
    });
    writeAudit(transaction, db, { actorId: claims.uid, action: "submit_missing_verification_document", targetType: "verification", targetId: claims.uid, metadata: { missingKinds, verificationProgress: progress.percentage } });
  });
  return { ok: true, status: "Pending Verification" };
}

function firestorePlatformFeeReceiptPath(taskId) {
  return `firestorePaymentProofs/${taskId}/platform-fee`;
}

async function findStoredPlatformFeeReceipt(readDocument, db, employerId, taskId, path) {
  if (typeof path !== "string") return undefined;
  // Legacy Storage receipts remain readable for existing records. New web/mobile
  // uploads are verified against their private Firestore-backed chunks.
  if (path.startsWith(`paymentProofs/${taskId}/`)) return { path, version: undefined, uploadedAt: undefined };
  if (path !== firestorePlatformFeeReceiptPath(taskId)) return undefined;
  const fileRef = db.collection("paymentProofFiles").doc(taskId).collection("uploads").doc("platform-fee");
  const snapshot = await readDocument(fileRef);
  if (!snapshot.exists) return undefined;
  const file = snapshot.data();
  const validMetadata = file.taskId === taskId
    && file.party === "platform-fee"
    && file.uploaderId === employerId
    && file.status === "ready"
    && typeof file.fileName === "string"
    && typeof file.mimeType === "string"
    && typeof file.version === "string"
    && Number.isInteger(file.chunkCount)
    && file.chunkCount > 0
    && file.chunkCount <= 16
    && Number.isInteger(file.encodedSize)
    && file.encodedSize > 0;
  if (!validMetadata) return undefined;
  const chunks = await Promise.all(Array.from({ length: file.chunkCount }, async (_, index) => {
    const chunk = await readDocument(fileRef.collection("chunks").doc(index.toString().padStart(3, "0")));
    const data = chunk.data();
    return chunk.exists
      && data.taskId === taskId
      && data.party === "platform-fee"
      && data.uploaderId === employerId
      && data.version === file.version
      && data.index === index
      && typeof data.data === "string"
      && data.data.length > 0
      ? data.data.length
      : -1;
  }));
  const complete = chunks.every((length) => length > 0)
    && chunks.reduce((total, length) => total + length, 0) === file.encodedSize;
  return complete ? { path, version: file.version, uploadedAt: file.createdAt } : undefined;
}

async function hasStoredPlatformFeeReceipt(transaction, db, employerId, taskId, path) {
  return Boolean(await findStoredPlatformFeeReceipt(
    (reference) => transaction.get(reference),
    db,
    employerId,
    taskId,
    path
  ));
}

async function ensurePlatformFee({ request, db, claims }) {
  const taskId = requiredBodyString(request, "taskId");
  const feeRef = db.collection("platformFees").doc(taskId);
  const taskRef = db.collection("tasks").doc(taskId);
  await db.runTransaction(async (transaction) => {
    const [existing, taskSnapshot] = await Promise.all([
      transaction.get(feeRef), transaction.get(taskRef)
    ]);
    if (existing.exists) return;
    if (!taskSnapshot.exists) throw new ApiError(404, "Task not found.");
    const task = taskSnapshot.data();
    if (task.clientId !== claims.uid) throw new ApiError(403, "Only the employer can prepare this service fee.");
    throw new ApiError(409, "A TASKLINK service fee is created only when a worker is selected. Historical tasks are not charged retroactively.");
  });
  return { ok: true, created: false };
}

async function submitPlatformFee({ request, db, claims }) {
  const taskId = requiredBodyString(request, "taskId");
  const receiptPath = requiredBodyString(request, "receiptPath");
  const transactionReference = optionalBodyString(request, "transactionReference");
  if (transactionReference && !/^[-A-Za-z0-9 ]{4,100}$/.test(transactionReference)) throw new ApiError(400, "The GCash transaction reference is invalid.");
  const now = nowIso();
  await db.runTransaction(async (transaction) => {
    const feeRef = db.collection("platformFees").doc(taskId);
    const snapshot = await transaction.get(feeRef);
    if (!snapshot.exists) throw new ApiError(404, "No TASKLINK service fee is due for this task.");
    const fee = snapshot.data();
    if (fee.employerId !== claims.uid) throw new ApiError(403, "Only the employer can submit this service-fee payment.");
    if (!['pending_payment', 'rejected', 'overdue'].includes(fee.status)) throw new ApiError(409, "This service-fee payment cannot be submitted again.");
    if (!(await hasStoredPlatformFeeReceipt(transaction, db, claims.uid, taskId, receiptPath))) {
      throw new ApiError(409, "Upload a complete private receipt before submitting.");
    }
    transaction.update(feeRef, {
      status: "submitted_for_review",
      receiptPath,
      transactionReference: transactionReference || null,
      submittedAt: now,
      updatedAt: now,
      rejectionReason: null,
      auditHistory: FieldValue.arrayUnion(buildFeeAuditEntry({
        action: "payment_submitted",
        status: "submitted_for_review",
        at: now,
        actorId: claims.uid
      }))
    });
    transaction.set(db.collection("notifications").doc(), { userId: claims.uid, taskId, createdBy: claims.uid, notificationType: "TASKLINK fee submitted", message: `Your TASKLINK service-fee payment for ${fee.taskTitle} was submitted for administrator review.`, readStatus: false, createdAt: now });
    writeAudit(transaction, db, { actorId: claims.uid, action: "submit_platform_fee_payment", targetType: "payment", targetId: taskId, metadata: { feeCentavos: fee.feeCentavos } });
  });
  return { ok: true, status: "submitted_for_review" };
}

async function reviewPaymentEvidence({ request, db, claims }) {
  const taskId = requiredBodyString(request, "taskId");
  const decision = requiredBodyString(request, "decision");
  const reason = optionalBodyString(request, "reason");
  if (!new Set(["Verified", "Rejected"]).has(decision)) throw new ApiError(400, "Unsupported payment decision.");
  if (decision === "Rejected" && !reason) throw new ApiError(400, "A rejection reason is required.");
  const taskRef = db.collection("tasks").doc(taskId);
  const paymentRef = db.collection("payments").doc(taskId);
  const reviewedAt = nowIso();
  await db.runTransaction(async (transaction) => {
    const [taskSnapshot, paymentSnapshot] = await Promise.all([transaction.get(taskRef), transaction.get(paymentRef)]);
    if (!taskSnapshot.exists || !paymentSnapshot.exists) throw new ApiError(404, "Task or payment record was not found.");
    const task = taskSnapshot.data();
    const payment = paymentSnapshot.data();
    if (payment.paymentMethod !== "GCash link" || task.paymentMethod !== "GCash link") throw new ApiError(409, "Cash payments use worker confirmation instead of administrator review.");
    if (payment.paymentStatus !== "Submitted" || task.paymentStatus !== "Submitted") throw new ApiError(409, "Only submitted payment evidence can be reviewed.");
    if (!payment.proofOfPaymentUrl) throw new ApiError(409, "The payment proof file is missing.");
    transaction.update(paymentRef, { paymentStatus: decision, reviewedAt, reviewedBy: claims.uid, reviewReason: reason, updatedAt: reviewedAt });
    transaction.update(taskRef, { paymentStatus: decision, paymentReviewedAt: reviewedAt, paymentReviewedBy: claims.uid, paymentReviewReason: reason, updatedAt: reviewedAt });
    [task.clientId, task.workerId].filter(Boolean).forEach((userId) => transaction.set(db.collection("notifications").doc(), {
      userId, taskId, createdBy: claims.uid, notificationType: "Payment review",
      message: decision === "Verified" ? `Payment for ${task.title || "the task"} was verified.` : `Payment evidence for ${task.title || "the task"} was rejected: ${reason}`,
      readStatus: false, createdAt: reviewedAt
    }));
    writeAudit(transaction, db, { actorId: claims.uid, action: "review_payment_evidence", targetType: "payment", targetId: taskId, reason, metadata: { decision } });
  });
  return { ok: true, status: decision };
}

async function reviewPlatformFee({ request, db, claims }) {
  const taskId = requiredBodyString(request, "taskId");
  const decision = requiredBodyString(request, "decision");
  const reason = optionalBodyString(request, "reason");
  if (!['verified', 'rejected'].includes(decision)) throw new ApiError(400, "Unsupported service-fee decision.");
  if (decision === "rejected" && !reason) throw new ApiError(400, "A rejection reason is required.");
  const now = nowIso();
  await db.runTransaction(async (transaction) => {
    const feeRef = db.collection("platformFees").doc(taskId);
    const snapshot = await transaction.get(feeRef);
    if (!snapshot.exists) throw new ApiError(404, "Service-fee record not found.");
    const fee = snapshot.data();
    const submittedForReview = fee.status === "submitted_for_review";
    const receiptPath = typeof fee.receiptPath === "string" && fee.receiptPath
      ? fee.receiptPath
      : firestorePlatformFeeReceiptPath(taskId);
    const uploadedReceipt = submittedForReview
      ? undefined
      : await findStoredPlatformFeeReceipt(
        (reference) => transaction.get(reference),
        db,
        fee.employerId,
        taskId,
        receiptPath
      );
    if (!submittedForReview && !uploadedReceipt) {
      throw new ApiError(409, "A complete uploaded service-fee receipt is required before review.");
    }
    const employerRef = decision === "verified" ? db.collection("users").doc(fee.employerId) : undefined;
    const employerSnapshot = employerRef ? await transaction.get(employerRef) : undefined;
    const currentCount = employerSnapshot?.exists && Number.isInteger(employerSnapshot.data().unsettledPlatformFeeCount)
      ? employerSnapshot.data().unsettledPlatformFeeCount
      : 0;
    const receiptReviewFields = uploadedReceipt ? {
      receiptPath: uploadedReceipt.path,
      submittedAt: fee.submittedAt || uploadedReceipt.uploadedAt || now,
      transactionReference: fee.transactionReference || null,
      reviewedReceiptVersion: uploadedReceipt.version || null
    } : {};
    const update = decision === "verified"
      ? { ...receiptReviewFields, status: "verified", verifiedAt: now, reviewedAt: now, reviewedBy: claims.uid, verifiedCollectedCentavos: fee.feeCentavos, updatedAt: now }
      : { ...receiptReviewFields, status: "rejected", reviewedAt: now, reviewedBy: claims.uid, rejectionReason: reason, updatedAt: now };
    update.auditHistory = FieldValue.arrayUnion(buildFeeAuditEntry({
      action: decision === "verified" ? "payment_verified" : "payment_rejected",
      status: decision,
      at: now,
      actorId: claims.uid,
      reason: reason || null
    }));
    transaction.update(feeRef, update);
    if (decision === "verified" && employerRef) {
      transaction.set(employerRef, { unsettledPlatformFeeCount: Math.max(0, currentCount - 1) }, { merge: true });
    }
    transaction.set(db.collection("notifications").doc(), { userId: fee.employerId, taskId, createdBy: claims.uid, notificationType: "TASKLINK fee review", message: decision === "verified" ? `Your TASKLINK service fee for ${fee.taskTitle} was verified. Your posting restriction has been removed.` : `Your TASKLINK service fee was rejected: ${reason}`, readStatus: false, createdAt: now });
    writeAudit(transaction, db, { actorId: claims.uid, action: decision === "verified" ? "verify_platform_fee_payment" : "reject_platform_fee_payment", targetType: "payment", targetId: taskId, reason, metadata: { feeCentavos: fee.feeCentavos } });
  });
  return { ok: true, status: decision };
}

async function platformRevenueOverview({ db }) {
  const fees = await db.collection("platformFees").get();
  const summary = { revenueGeneratingCompletedTasks: fees.size, totalCollectedCentavos: 0, pendingPaymentCentavos: 0, submittedForReviewCentavos: 0, overdueCentavos: 0, rejectedCentavos: 0, byCategory: {}, monthlyCollected: {} };
  for (const document of fees.docs) {
    const fee = document.data(); const amount = Number.isSafeInteger(fee.feeCentavos) && fee.feeCentavos >= 0 ? fee.feeCentavos : 0;
    if (fee.status === "verified") { summary.totalCollectedCentavos += amount; const month = typeof fee.verifiedAt === "string" && /^\d{4}-\d{2}/.test(fee.verifiedAt) ? fee.verifiedAt.slice(0, 7) : "Unknown"; summary.monthlyCollected[month] = (summary.monthlyCollected[month] || 0) + amount; }
    else if (fee.status === "pending_payment") summary.pendingPaymentCentavos += amount;
    else if (fee.status === "submitted_for_review") summary.submittedForReviewCentavos += amount;
    else if (fee.status === "overdue") summary.overdueCentavos += amount;
    else if (fee.status === "rejected") summary.rejectedCentavos += amount;
    const category = typeof fee.taskCategory === "string" && fee.taskCategory.trim() ? fee.taskCategory.trim() : "Uncategorized";
    summary.byCategory[category] = (summary.byCategory[category] || 0) + amount;
  }
  return { ...summary, byCategory: Object.entries(summary.byCategory).map(([category, feeCentavos]) => ({ category, feeCentavos })), monthlyCollected: Object.entries(summary.monthlyCollected).map(([month, feeCentavos]) => ({ month, feeCentavos })).sort((left, right) => right.month.localeCompare(left.month)), generatedAt: nowIso() };
}

async function reviewVerification({ request, db, claims }) {
  const userId = requiredBodyString(request, "userId");
  const decision = requiredBodyString(request, "decision");
  const reason = optionalBodyString(request, "reason");
  if (!new Set(["Verified", "Rejected", "Needs Resubmission"]).has(decision)) {
    throw new ApiError(400, "Unsupported verification decision.");
  }
  if (decision !== "Verified" && !reason) {
    throw new ApiError(400, "A reason is required when verification is not approved.");
  }

  const requestRef = db.collection("verificationRequests").doc(userId);
  const userRef = db.collection("users").doc(userId);
  const reviewedAt = new Date().toISOString();
  await db.runTransaction(async (transaction) => {
    const [verificationSnapshot, userSnapshot] = await Promise.all([
      transaction.get(requestRef),
      transaction.get(userRef)
    ]);
    if (!verificationSnapshot.exists || !userSnapshot.exists) {
      throw new ApiError(404, "Verification request or user account was not found.");
    }
    if (verificationSnapshot.data().status !== "Pending Verification") {
      throw new ApiError(409, "This verification request has already been reviewed.");
    }
    const user = userSnapshot.data();
    if (!new Set(["worker", "client"]).has(user.role)) {
      throw new ApiError(409, "Only employer and worker accounts can be verified.");
    }
    const verification = verificationSnapshot.data();
    const hasAllRequiredDocuments = (await Promise.all([
      hasStoredVerificationDocument(transaction, db, userId, verification.validIdPath, "valid-id"),
      hasStoredVerificationDocument(transaction, db, userId, verification.selfieWithIdPath, "selfie-with-id"),
      hasStoredVerificationDocument(transaction, db, userId, verification.medicalCertificatePath, "medical-certificate"),
      hasStoredVerificationDocument(transaction, db, userId, verification.policeClearancePath, "police-clearance")
    ])).every(Boolean);
    if (decision === "Verified" && !hasAllRequiredDocuments) {
      throw new ApiError(409, "A valid ID, selfie with ID, medical certificate, and police clearance are required before approval.");
    }

    const existingReviews = verification.documentReviews || {};
    if (decision === "Verified" && DOCUMENT_KINDS.some((kind) => ["Rejected", "Needs Resubmission"].includes(existingReviews[kind]?.status))) {
      throw new ApiError(409, "A rejected document must be resubmitted and reviewed individually before Verify All can be used.");
    }
    // Verify All is deliberately additive: it verifies actual pending uploads
    // without replacing already-reviewed document decisions or their audit data.
    const documentReviews = Object.fromEntries(DOCUMENT_KINDS.map((kind) => [kind,
      existingReviews[kind]?.status === "Verified"
        ? existingReviews[kind]
        : { status: decision, reviewedAt, reviewedBy: claims.uid, reason: reason || null }
    ]));
    const reviewedVerification = { ...verification, documentReviews, status: decision };
    const progress = calculateVerificationProgress({ ...user, verificationStatus: decision }, reviewedVerification);
    const identityReview = buildIdentityReview(decision, reviewedAt, claims.uid);
    const verificationReview = {
      verificationStatus: decision,
      verificationReviewReason: reason || null,
      ...identityReview,
      ...verificationProfileFields(progress),
      updatedAt: reviewedAt
    };
    transaction.update(requestRef, {
      status: decision,
      reviewedAt,
      reviewedBy: claims.uid,
      reviewReason: reason,
      documentReviews,
      updatedAt: reviewedAt
    });
    transaction.update(userRef, verificationReview);
    transaction.set(db.collection(user.role === "worker" ? "workerProfiles" : "clientProfiles").doc(userId), verificationReview, { merge: true });
    transaction.set(db.collection("publicProfiles").doc(userId), { verificationStatus: decision, ...verificationProfileFields(progress), updatedAt: reviewedAt }, { merge: true });
    transaction.set(db.collection("notifications").doc(), {
      userId,
      createdBy: claims.uid,
      notificationType: "Verification review",
      message: decision === "Verified"
        ? "Your TaskLink verification was approved."
        : `Your TaskLink verification needs attention: ${reason}`,
      readStatus: false,
      createdAt: reviewedAt
    });
    transaction.set(db.collection("auditLogs").doc(), {
      actorId: claims.uid,
      action: "review_worker_verification",
      targetType: "verification",
      targetId: userId,
      reason,
      metadata: { decision, verificationProgress: progress.percentage },
      createdAt: reviewedAt
    });
  });
  return { ok: true, status: decision };
}

async function reviewVerificationDocument({ request, db, claims }) {
  const userId = requiredBodyString(request, "userId");
  const kind = requiredBodyString(request, "kind");
  const decision = requiredBodyString(request, "decision");
  const reason = optionalBodyString(request, "reason");
  if (!DOCUMENT_KINDS.includes(kind)) throw new ApiError(400, "Unsupported verification document.");
  if (!new Set(["Verified", "Rejected", "Needs Resubmission"]).has(decision)) throw new ApiError(400, "Unsupported document decision.");
  if (decision !== "Verified" && !reason) throw new ApiError(400, "A reason is required when a document is not verified.");
  const requestRef = db.collection("verificationRequests").doc(userId);
  const userRef = db.collection("users").doc(userId);
  const reviewedAt = nowIso();
  await db.runTransaction(async (transaction) => {
    const [verificationSnapshot, userSnapshot] = await Promise.all([transaction.get(requestRef), transaction.get(userRef)]);
    if (!verificationSnapshot.exists || !userSnapshot.exists) throw new ApiError(404, "Verification request or user account was not found.");
    const verification = verificationSnapshot.data();
    const user = userSnapshot.data();
    if (!new Set(["worker", "client"]).has(user.role)) throw new ApiError(409, "Only employer and worker accounts can be verified.");
    if (verification.status !== "Pending Verification") throw new ApiError(409, "This verification request is not awaiting review.");
    const path = verification[requestFieldByKind[kind]];
    if (!await hasStoredVerificationDocument(transaction, db, userId, path, kind)) throw new ApiError(409, "This document is missing or its private upload is incomplete.");
    const documentReviews = { ...(verification.documentReviews || {}), [kind]: { status: decision, reviewedAt, reviewedBy: claims.uid, reason: reason || null } };
    const provisional = { ...verification, documentReviews };
    const provisionalProgress = calculateVerificationProgress({ ...user, verificationStatus: "Pending Verification", identityStatus: "Pending Approval" }, provisional);
    const complete = provisionalProgress.allDocumentsVerified;
    const status = complete ? "Verified" : decision === "Rejected" ? "Rejected" : decision === "Needs Resubmission" ? "Needs Resubmission" : "Pending Verification";
    const finalVerification = { ...provisional, status };
    const identityReview = complete ? buildIdentityReview("Verified", reviewedAt, claims.uid) : status === "Rejected" ? buildIdentityReview("Rejected", reviewedAt, claims.uid) : status === "Needs Resubmission" ? buildIdentityReview("Needs Resubmission", reviewedAt, claims.uid) : { identityStatus: "Pending Approval" };
    const progress = calculateVerificationProgress({ ...user, verificationStatus: status, ...identityReview }, finalVerification);
    const profileUpdate = { verificationStatus: status, verificationReviewReason: decision === "Verified" ? null : reason, ...identityReview, ...verificationProfileFields(progress), updatedAt: reviewedAt };
    transaction.update(requestRef, { documentReviews, status, reviewedAt, reviewedBy: claims.uid, reviewReason: decision === "Verified" ? null : reason, updatedAt: reviewedAt });
    transaction.update(userRef, profileUpdate);
    transaction.set(db.collection(user.role === "worker" ? "workerProfiles" : "clientProfiles").doc(userId), profileUpdate, { merge: true });
    transaction.set(db.collection("publicProfiles").doc(userId), { verificationStatus: status, ...verificationProfileFields(progress), updatedAt: reviewedAt }, { merge: true });
    transaction.set(db.collection("notifications").doc(), { userId, createdBy: claims.uid, notificationType: "Verification document review", message: decision === "Verified" ? `Your ${kind.replace(/-/g, " ")} was verified.` : `Your ${kind.replace(/-/g, " ")} needs attention: ${reason}`, readStatus: false, createdAt: reviewedAt });
    writeAudit(transaction, db, { actorId: claims.uid, action: "review_verification_document", targetType: "verification", targetId: userId, reason, metadata: { kind, decision, verificationProgress: progress.percentage } });
  });
  return { ok: true };
}

async function changeAccountStatus({ request, db, claims }) {
  const userId = requiredBodyString(request, "userId");
  const accountStatus = requiredBodyString(request, "accountStatus");
  const reason = requiredBodyString(request, "reason");
  const violationReportId = typeof request.body?.violationReportId === "string"
    ? request.body.violationReportId.trim()
    : "";
  const userRef = db.collection("users").doc(userId);

  await db.runTransaction(async (transaction) => {
    const reportRef = violationReportId ? db.collection("violationReports").doc(violationReportId) : null;
    const [userSnapshot, reportSnapshot] = await Promise.all([
      transaction.get(userRef),
      reportRef ? transaction.get(reportRef) : Promise.resolve(null)
    ]);
    if (!userSnapshot.exists) throw new ApiError(404, "User account was not found.");
    if (reportRef && (!reportSnapshot?.exists || reportSnapshot.data().targetUserId !== userId)) {
      throw new ApiError(409, "The violation report does not belong to this account.");
    }
    const changedAt = new Date().toISOString();
    let change;
    try {
      change = buildAccountStatusChange({
        actorId: claims.uid,
        targetId: userId,
        target: userSnapshot.data(),
        accountStatus,
        reason,
        evidenceReference: "",
        violationReportId,
        changedAt
      });
    } catch (error) {
      throw new ApiError(400, error instanceof Error ? error.message : "Invalid moderation request.");
    }
    transaction.update(userRef, change.update);
    if (reportRef && accountStatus === "suspended") {
      transaction.update(reportRef, {
        status: "Actioned",
        actionedAt: changedAt,
        actionedBy: claims.uid,
        updatedAt: changedAt
      });
    }
    transaction.set(db.collection("auditLogs").doc(), { ...change.audit, createdAt: changedAt });
  });
  return { ok: true, accountStatus };
}

async function correctLockedFullName({ request, db, claims }) {
  const userId = requiredBodyString(request, "userId");
  const fullName = requiredBodyString(request, "fullName");
  const reason = requiredBodyString(request, "reason");
  const evidenceReference = optionalBodyString(request, "evidenceReference");
  const userRef = db.collection("users").doc(userId);
  const publicRef = db.collection("publicProfiles").doc(userId);

  await db.runTransaction(async (transaction) => {
    const [userSnapshot, publicSnapshot] = await Promise.all([
      transaction.get(userRef),
      transaction.get(publicRef)
    ]);
    if (!userSnapshot.exists || !publicSnapshot.exists) {
      throw new ApiError(404, "The account or its public profile was not found.");
    }
    const changedAt = nowIso();
    let change;
    try {
      change = buildLockedNameCorrection({
        actorId: claims.uid,
        targetId: userId,
        target: userSnapshot.data(),
        fullName,
        reason,
        evidenceReference,
        changedAt
      });
    } catch (error) {
      throw new ApiError(400, error instanceof Error ? error.message : "Invalid locked-name correction.");
    }
    transaction.update(userRef, change.update);
    transaction.update(publicRef, change.update);
    transaction.set(db.collection("auditLogs").doc(), { ...change.audit, createdAt: changedAt });
  });
  return { ok: true, fullName: fullName.replace(/\s+/g, " ") };
}

async function deleteDocuments(db, documents) {
  const refs = [...new Map(documents.map((document) => document.ref || document).filter(Boolean).map((ref) => [ref.path, ref])).values()];
  for (let index = 0; index < refs.length; index += 400) {
    const batch = db.batch();
    refs.slice(index, index + 400).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

async function deleteVerificationFiles(db, userId) {
  const root = db.collection("verificationFiles").doc(userId);
  const uploads = await root.collection("uploads").get();
  for (const upload of uploads.docs) {
    const chunks = await upload.ref.collection("chunks").get();
    await deleteDocuments(db, chunks.docs);
    await deleteDocuments(db, [upload]);
  }
  await deleteDocuments(db, [root]);
}

async function deleteAccountArtifacts(db, userId, { taskIds = [], documents = [] } = {}) {
  const uniqueTaskIds = [...new Set(taskIds.filter(Boolean))];
  const [notifications, pushTokens, phoneSessions, ...taskNotifications] = await Promise.all([
    db.collection("notifications").where("userId", "==", userId).get(),
    db.collection("pushTokens").where("userId", "==", userId).get(),
    db.collection("phoneOtpSessions").where("userId", "==", userId).get(),
    ...uniqueTaskIds.map((taskId) => db.collection("notifications").where("taskId", "==", taskId).get())
  ]);
  await Promise.all([
    deleteDocuments(db, [...notifications.docs, ...taskNotifications.flatMap((snapshot) => snapshot.docs)]),
    deleteDocuments(db, pushTokens.docs),
    deleteDocuments(db, phoneSessions.docs),
    deleteVerificationFiles(db, userId)
  ]);
  await deleteDocuments(db, [
    ...documents,
    db.collection("users").doc(userId),
    db.collection("publicProfiles").doc(userId),
    db.collection("workerProfiles").doc(userId),
    db.collection("clientProfiles").doc(userId),
    db.collection("verificationRequests").doc(userId),
    db.collection("notificationPreferences").doc(userId)
  ]);
}

async function deleteDemoUser({ request, db, claims }) {
  requireRecentPasswordConfirmation(claims);
  const userId = requiredBodyString(request, "userId");
  if (userId === claims.uid) throw new ApiError(403, "You cannot delete your own Superadmin account.");

  const userRef = db.collection("users").doc(userId);
  const [userSnapshot, authUser] = await Promise.all([
    userRef.get(),
    services().auth.getUser(userId).catch((error) => {
      if (error?.code === "auth/user-not-found") throw new ApiError(404, "User account was not found.");
      throw error;
    })
  ]);
  if (!userSnapshot.exists) throw new ApiError(404, "User account was not found.");
  const user = userSnapshot.data();
  if (!["client", "worker"].includes(user.role)) throw new ApiError(403, "Only standard employer and worker accounts can be deleted.");
  if (authUser.customClaims?.admin === true || authUser.customClaims?.superadmin === true) {
    throw new ApiError(403, "Administrator accounts cannot be deleted from this tool.");
  }

  // A deletion must not leave marketplace, communication, financial, rating,
  // or moderation records pointing at a missing participant. This intentionally
  // makes the feature suitable for newly created demo accounts only.
  const [clientTasks, workerTasks, workerMatches, clientMatches, sentMessages, receivedMessages, givenRatings, receivedRatings, submittedReports, receivedReports, platformFees] = await Promise.all([
    db.collection("tasks").where("clientId", "==", userId).limit(1).get(),
    db.collection("tasks").where("workerId", "==", userId).limit(1).get(),
    db.collection("taskMatches").where("workerId", "==", userId).limit(1).get(),
    db.collection("taskMatches").where("clientId", "==", userId).limit(1).get(),
    db.collection("messages").where("senderId", "==", userId).limit(1).get(),
    db.collection("messages").where("receiverId", "==", userId).limit(1).get(),
    db.collection("ratings").where("reviewerId", "==", userId).limit(1).get(),
    db.collection("ratings").where("targetUserId", "==", userId).limit(1).get(),
    db.collection("violationReports").where("reporterId", "==", userId).limit(1).get(),
    db.collection("violationReports").where("targetUserId", "==", userId).limit(1).get(),
    db.collection("platformFees").where("employerId", "==", userId).limit(1).get()
  ]);
  const hasHistory = [clientTasks, workerTasks, workerMatches, clientMatches, sentMessages, receivedMessages, givenRatings, receivedRatings, submittedReports, receivedReports, platformFees].some((snapshot) => !snapshot.empty);
  if (hasHistory) {
    throw new ApiError(409, "This account has marketplace or moderation history and cannot be deleted. Restrict or archive it instead.");
  }

  await deleteAccountArtifacts(db, userId);
  await services().auth.deleteUser(userId);
  const deletedAt = nowIso();
  await db.collection("auditLogs").doc().set({
    actorId: claims.uid,
    action: "delete_demo_user",
    targetType: "user",
    targetId: userId,
    reason: "Superadmin removed a fresh demo account after password confirmation.",
    metadata: { role: user.role, deletedAt },
    createdAt: deletedAt
  });
  return { ok: true };
}

const SAFE_RESET_TASK_STATUSES = new Set(["Finding Workers", "Applied", "Cancelled", "Expired"]);
const SAFE_RESET_MATCH_STATUSES = new Set(["Applied", "Rejected", "Withdrawn", "Cancelled"]);

async function resetDemoUser({ request, db, claims }) {
  requireRecentPasswordConfirmation(claims);
  const userId = requiredBodyString(request, "userId");
  if (requiredBodyString(request, "confirmation") !== "RESET") {
    throw new ApiError(400, "Type RESET to confirm the demo-account reset.");
  }
  if (userId === claims.uid) throw new ApiError(403, "You cannot reset your own Superadmin account.");

  const userRef = db.collection("users").doc(userId);
  const [userSnapshot, authUser, ownedTasks, assignedTasks, workerMatches, clientMatches, sentMessages, receivedMessages, givenRatings, receivedRatings, submittedReports, receivedReports, employerFees] = await Promise.all([
    userRef.get(),
    services().auth.getUser(userId).catch((error) => {
      if (error?.code === "auth/user-not-found") throw new ApiError(404, "User account was not found.");
      throw error;
    }),
    db.collection("tasks").where("clientId", "==", userId).get(),
    db.collection("tasks").where("workerId", "==", userId).limit(1).get(),
    db.collection("taskMatches").where("workerId", "==", userId).get(),
    db.collection("taskMatches").where("clientId", "==", userId).get(),
    db.collection("messages").where("senderId", "==", userId).limit(1).get(),
    db.collection("messages").where("receiverId", "==", userId).limit(1).get(),
    db.collection("ratings").where("reviewerId", "==", userId).limit(1).get(),
    db.collection("ratings").where("targetUserId", "==", userId).limit(1).get(),
    db.collection("violationReports").where("reporterId", "==", userId).limit(1).get(),
    db.collection("violationReports").where("targetUserId", "==", userId).limit(1).get(),
    db.collection("platformFees").where("employerId", "==", userId).limit(1).get()
  ]);
  if (!userSnapshot.exists) throw new ApiError(404, "User account was not found.");
  const user = userSnapshot.data();
  if (!["client", "worker"].includes(user.role)) throw new ApiError(403, "Only standard employer and worker accounts can be reset.");
  if (authUser.customClaims?.admin === true || authUser.customClaims?.superadmin === true) {
    throw new ApiError(403, "Administrator accounts cannot be reset from this tool.");
  }
  if (!assignedTasks.empty || !sentMessages.empty || !receivedMessages.empty || !givenRatings.empty || !receivedRatings.empty || !submittedReports.empty || !receivedReports.empty || !employerFees.empty) {
    throw new ApiError(409, "This account has assigned work, shared communications, financial, rating, or moderation history and cannot be reset.");
  }
  const taskDocuments = ownedTasks.docs;
  const unsafeTask = taskDocuments.find((document) => {
    const task = document.data();
    return !SAFE_RESET_TASK_STATUSES.has(task.status) || Boolean(task.workerId) || (task.paymentStatus && task.paymentStatus !== "Pending");
  });
  if (unsafeTask) throw new ApiError(409, "One of this employer's tasks has progressed beyond safely resettable demo activity.");

  const taskIds = taskDocuments.map((document) => document.id);
  const [matchesForOwnedTasks, payments, taskFees] = await Promise.all([
    Promise.all(taskIds.map((taskId) => db.collection("taskMatches").where("taskId", "==", taskId).get())),
    Promise.all(taskIds.map((taskId) => db.collection("payments").doc(taskId).get())),
    Promise.all(taskIds.map((taskId) => db.collection("platformFees").doc(taskId).get()))
  ]);
  if (taskFees.some((snapshot) => snapshot.exists) || payments.some((snapshot) => snapshot.exists && snapshot.data().paymentStatus !== "Pending")) {
    throw new ApiError(409, "One of this employer's tasks has payment or TASKLINK fee history and cannot be reset.");
  }
  const allMatches = [...workerMatches.docs, ...clientMatches.docs, ...matchesForOwnedTasks.flatMap((snapshot) => snapshot.docs)];
  if (allMatches.some((document) => !SAFE_RESET_MATCH_STATUSES.has(document.data().acceptanceStatus))) {
    throw new ApiError(409, "One of this account's applications has progressed beyond safely resettable demo activity.");
  }

  await deleteAccountArtifacts(db, userId, {
    taskIds,
    documents: [...taskDocuments, ...allMatches, ...payments.filter((snapshot) => snapshot.exists)]
  });
  await services().auth.deleteUser(userId);
  const resetAt = nowIso();
  await db.collection("auditLogs").doc().set({
    actorId: claims.uid,
    action: "reset_demo_user",
    targetType: "user",
    targetId: userId,
    reason: "Superadmin reset safe demo activity and removed the account after password confirmation.",
    metadata: { role: user.role, resetAt, removedTasks: taskDocuments.length, removedApplications: new Set(allMatches.map((document) => document.ref.path)).size },
    createdAt: resetAt
  });
  return { ok: true, removedTasks: taskDocuments.length, removedApplications: new Set(allMatches.map((document) => document.ref.path)).size };
}

async function profileLookup({ request, db }) {
  const profiles = {};
  await Promise.all(requestedIds(request).map(async (id) => {
    const [publicProfile, user] = await Promise.all([
      db.collection("publicProfiles").doc(id).get(),
      db.collection("users").doc(id).get()
    ]);
    const publicData = publicProfile.exists ? publicProfile.data() : {};
    const userData = user.exists ? user.data() : {};
    const fullName = typeof publicData.fullName === "string" && publicData.fullName.trim()
      ? publicData.fullName.trim()
      : typeof userData.fullName === "string" && userData.fullName.trim() ? userData.fullName.trim() : "";
    if (fullName) {
      const progress = calculateVerificationProgress(userData);
      profiles[id] = {
        id,
        fullName,
        role: publicData.role || userData.role,
        verificationProgress: Number.isFinite(userData.verificationProgress) ? userData.verificationProgress : progress.percentage,
        verificationProgressLevel: userData.verificationProgressLevel || progress.level,
        verificationStatus: userData.verificationStatus || publicData.verificationStatus
      };
    }
  }));
  return { profiles };
}

async function taskLookup({ request, db }) {
  const tasks = {};
  await Promise.all(requestedIds(request).map(async (id) => {
    const snapshot = await db.collection("tasks").doc(id).get();
    if (!snapshot.exists) return;
    const task = snapshot.data();
    tasks[id] = {
      id,
      title: task.title || "Untitled task",
      category: task.category || "",
      clientId: task.clientId || "",
      workerId: task.workerId || "",
      status: task.status || "",
      createdAt: task.createdAt || null
    };
  }));
  return { tasks };
}

function createServer() {
  const app = express();
  // Render terminates TLS at one trusted proxy. This preserves a per-client
  // request limit instead of rate-limiting every visitor as the proxy itself.
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use((request, response, next) => {
    const origin = request.get("origin");
    if (origin && allowedOrigins().has(origin)) {
      response.set("Access-Control-Allow-Origin", origin);
      response.set("Vary", "Origin");
      response.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
      response.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    }
    if (request.method === "OPTIONS") return response.sendStatus(204);
    next();
  });
  app.use(express.json({ limit: "64kb" }));
  app.get("/health", (_request, response) => response.json({ ok: true }));
  app.get("/api/revenue/config", route("user", async ({ db }) => {
    const snapshot = await db.collection("platformRevenue").doc("config").get();
    return { config: snapshot.exists ? snapshot.data() : null };
  }));
  app.post("/api/revenue/config", route("superadmin", async ({ request, db, claims }) => {
    const gcashAccountName = requiredBodyString(request, "gcashAccountName");
    const gcashNumber = requiredBodyString(request, "gcashNumber");
    const value = request.body?.rateBasisPoints === undefined ? DEFAULT_RATE_BASIS_POINTS : Number(request.body.rateBasisPoints);
    if (!Number.isInteger(value) || value < 0 || value > 10_000) throw new ApiError(400, "Service fee rate must be between 0% and 100%.");
    const instructions = optionalBodyString(request, "instructions").slice(0, 1000);
    let gcashQrImageUrl;
    try {
      gcashQrImageUrl = normalizeOptionalHttpsUrl(request.body?.gcashQrImageUrl);
    } catch (error) {
      throw new ApiError(400, error instanceof Error ? error.message : "GCash QR image URL is invalid.");
    }
    const now = nowIso();
    await db.runTransaction(async (transaction) => {
      const ref = db.collection("platformRevenue").doc("config");
      const existing = await transaction.get(ref);
      transaction.set(ref, { enabled: true, gcashAccountName, gcashNumber, gcashQrImageUrl, rateBasisPoints: value, instructions, activatedAt: existing.data()?.activatedAt || now, updatedAt: now, updatedBy: claims.uid }, { merge: true });
      writeAudit(transaction, db, { actorId: claims.uid, action: "update_platform_revenue_config", targetType: "payment", targetId: "platformRevenue/config", metadata: { rateBasisPoints: value } });
    });
    return { ok: true, rateBasisPoints: value };
  }));
  app.post("/api/revenue/fees/ensure", route("user", ensurePlatformFee));
  app.post("/api/revenue/fees/posting-eligibility", route("user", getTaskPostingEligibility));
  app.post("/api/revenue/fees/progression-eligibility", route("user", getTaskFeeProgressionEligibility));
  app.post("/api/revenue/fees/submit", route("user", submitPlatformFee));
  // Review routes intentionally require Superadmin. Admin is analytics-only.
  app.post("/api/revenue/fees/review", route("superadmin", reviewPlatformFee));
  app.get("/api/revenue/overview", route("superadmin", platformRevenueOverview));
  app.post("/api/payments/cash/mark-paid", route("user", markCashPaymentPaid));
  app.post("/api/payments/cash/acknowledge-receipt", route("user", acknowledgeCashPaymentReceived));
  app.post("/api/payments/cash/verify-pin", route("user", verifyCashPaymentPin));
  app.post("/api/tasks/acceptance-eligibility", route("user", getTaskerScheduleAvailability));
  app.post("/api/tasks/prepare-acceptance-fee", route("user", preparePlatformFeeForAcceptance));
  app.post("/api/tasks/submit-fee-and-accept", route("user", submitPlatformFeeAndAccept));
  app.post("/api/tasks/accept-application", route("user", acceptTaskApplication));
  app.post("/api/tasks/finish", route("user", finishTask));
  app.post("/api/verification/submit", route("user", submitVerificationRequest));
  app.post("/api/verification/progress/refresh", route("user", refreshVerificationProgress));
  app.post("/api/verification/complete-missing", route("user", submitMissingVerificationDocuments));
  app.post("/api/phone-login/eligible", async (request, response, next) => {
    try {
      response.json(await assertPhoneLoginEligible({ request, db: services().db }));
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/phone-login/session", async (request, response, next) => {
    try {
      response.json(await createPhoneLoginSession({ request, db: services().db }));
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/vonage-otp/login/start", async (request, response, next) => {
    try {
      response.json(await startVonagePhoneLogin({ request, db: services().db }));
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/vonage-otp/login/check", async (request, response, next) => {
    try {
      response.json(await completeVonagePhoneLogin({ request, db: services().db }));
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/vonage-otp/password-reset/start", async (request, response, next) => {
    try {
      response.json(await startVonagePasswordReset({ request, db: services().db }));
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/vonage-otp/password-reset/check", async (request, response, next) => {
    try {
      response.json(await completeVonagePasswordResetVerification({ request, db: services().db }));
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/vonage-otp/password-reset/complete", async (request, response, next) => {
    try {
      response.json(await completePasswordReset({ request, db: services().db }));
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/vonage-otp/registration/start", async (request, response, next) => {
    try {
      response.json(await startVonageRegistrationVerification({ request, db: services().db }));
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/vonage-otp/registration/check", async (request, response, next) => {
    try {
      response.json(await completeVonageRegistrationVerification({ request, db: services().db }));
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/vonage-otp/registration/claim", route("user", claimVonageRegistrationVerification));
  app.post("/api/vonage-otp/profile/start", route("user", startVonageProfilePhoneVerification));
  app.post("/api/vonage-otp/profile/check", route("user", completeVonageProfilePhoneVerification));
  app.post("/api/phone-verification/native-session", route("user", createPhoneVerificationNativeSession));
  app.post("/api/phone-verification/sync", route("user", syncPhoneVerification));
  // Analytics remains on the Render Admin API. This keeps the portal usable on
  // Firebase Spark: Firestore is read through the existing trusted Admin SDK,
  // not a separately deployed Cloud Function.
  app.get("/api/admin/analytics", route("admin", async ({ request, db }) => {
    const preset = typeof request.query.preset === "string" ? request.query.preset : "7d";
    const startDate = typeof request.query.startDate === "string" ? request.query.startDate : undefined;
    const endDate = typeof request.query.endDate === "string" ? request.query.endDate : undefined;
    try {
      return await buildPortalAnalytics(db, { preset, startDate, endDate });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      const message = error instanceof Error ? error.message : "Unable to generate analytics.";
      if (/^(Custom analytics dates|Analytics end date|Analytics ranges|Unsupported analytics range)/.test(message)) throw new ApiError(400, message);
      console.error("TaskLink Render analytics failed", { message, preset });
      throw new ApiError(500, "Unable to generate live analytics right now.");
    }
  }));
  // The portal never grants browser clients broad Firestore read access. List
  // views are built from the same live records through this role-checked API.
  app.get("/api/admin/users", route("admin", portalUsersPage));
  app.get("/api/admin/tasks", route("admin", portalTasksPage));
  app.post("/api/admin/profiles/lookup", route("admin", profileLookup));
  app.post("/api/admin/tasks/lookup", route("admin", taskLookup));
  app.get("/api/admin/verifications/pending", route("superadmin", async ({ db }) => {
    const snapshot = await db.collection("verificationRequests").where("status", "==", "Pending Verification").limit(100).get();
    return { requests: withIds(snapshot) };
  }));
  app.get("/api/admin/verifications/document", binaryRoute("superadmin", streamVerificationDocument));
  app.post("/api/admin/verifications/review", route("superadmin", reviewVerification));
  app.post("/api/admin/verifications/document-review", route("superadmin", reviewVerificationDocument));
  app.post("/api/admin/payments/review", route("superadmin", reviewPaymentEvidence));
  app.get("/api/admin/payments/submitted", route("superadmin", async ({ db }) => {
    const snapshot = await db.collection("payments").where("paymentStatus", "==", "Submitted").limit(100).get();
    return { payments: withIds(snapshot) };
  }));
  app.get("/api/admin/platform-fees/submitted", route("superadmin", async ({ db }) => {
    const snapshot = await db.collection("platformFees").limit(100).get();
    const candidateFees = withIds(snapshot);
    const reviewableFees = await Promise.all(candidateFees.map(async (fee) => {
      if (fee.status === "submitted_for_review") return fee;
      if (!["pending_payment", "rejected", "overdue"].includes(fee.status)) return null;
      const taskId = fee.taskId || fee.id;
      const receipt = await findStoredPlatformFeeReceipt(
        (reference) => reference.get(),
        db,
        fee.employerId,
        taskId,
        firestorePlatformFeeReceiptPath(taskId)
      );
      if (!receipt || fee.reviewedReceiptVersion === receipt.version) return null;
      return {
        ...fee,
        receiptPath: receipt.path,
        submittedAt: fee.submittedAt || receipt.uploadedAt || fee.updatedAt,
        receiptUploadedDirectly: true
      };
    }));
    const fees = reviewableFees.filter(Boolean);
    const employerIds = [...new Set(fees.map((fee) => fee.employerId).filter(Boolean))];
    const payerProfiles = employerIds.length
      ? await db.getAll(...employerIds.map((employerId) => db.collection("users").doc(employerId)))
      : [];
    const payerFirstNames = Object.fromEntries(payerProfiles.map((profile) => {
      const fullName = typeof profile.data().fullName === "string" ? profile.data().fullName.trim() : "";
      return [profile.id, fullName.split(/\s+/)[0] || "User"];
    }));
    return { fees: fees.map((fee) => ({ ...fee, payerFirstName: payerFirstNames[fee.employerId] || "User" })) };
  }));
  app.get("/api/admin/moderation/users", route("superadmin", async ({ db }) => {
    const users = await db.collection("users").where("role", "in", ["client", "worker"]).get();
    return { users: users.docs.map((document) => toModerationUser(document.id, document.data())) };
  }));
  app.post("/api/admin/moderation/account-status", route("superadmin", changeAccountStatus));
  app.post("/api/admin/users/correct-locked-name", route("superadmin", correctLockedFullName));
  app.post("/api/admin/users/delete", route("superadmin", deleteDemoUser));
  app.post("/api/admin/users/reset-demo", route("superadmin", resetDemoUser));
  app.get("/api/admin/applications", route("superadmin", ({ request, db }) => portalCollectionPage({ request, db, collection: "taskMatches", fields: ["taskId", "workerId", "clientId", "acceptanceStatus", "proposedAmount"] })));
  // Read-only review data is available to both Admin and Superadmin. Financial,
  // verification, moderation, and configuration decisions remain Superadmin-only.
  app.get("/api/admin/reviews/top-rated", route("admin", topRatedUsers));
  app.get("/api/admin/feedback", route("admin", ({ request, db }) => portalCollectionPage({ request, db, collection: "ratings", fields: ["feedback", "taskId", "targetUserId", "reviewerId", "score"] })));
  app.get("/api/admin/reports", route("superadmin", ({ request, db }) => portalCollectionPage({ request, db, collection: "violationReports", fields: ["category", "reason", "targetUserId", "reporterId", "status"] })));
  app.get("/api/admin/audit", route("superadmin", auditLogPage));
  app.get("/api/admin/superadmin/overview", route("superadmin", async ({ db }) => {
    const [users, reports, auditLogs] = await Promise.all([
      db.collection("users").where("role", "in", ["client", "worker"]).get(),
      db.collection("violationReports").orderBy("createdAt", "desc").limit(50).get(),
      db.collection("auditLogs").orderBy("createdAt", "desc").limit(50).get()
    ]);
    return {
      users: users.docs.map((document) => toModerationUser(document.id, document.data())),
      reports: withIds(reports),
      auditLogs: withIds(auditLogs)
    };
  }));
  app.use((error, _request, response, _next) => {
    const status = error instanceof ApiError ? error.status : 500;
    response.status(status).json({ error: error instanceof Error ? error.message : "Unexpected server error." });
  });
  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 10000);
  createServer().listen(port, "0.0.0.0", () => console.log(`TaskLink admin API listening on ${port}`));
}

module.exports = { ApiError, allowedOrigins, cashPinSecret, createServer, findStoredPlatformFeeReceipt, firebaseOptions, firestorePlatformFeeReceiptPath, portalTasksPage, readStoredVerificationDocument, summarizeTopRatedUsers };
