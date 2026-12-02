import { collection, doc, documentId, DocumentData, getCountFromServer, getDoc, getDocs, limit, orderBy, query, QueryConstraint, QueryDocumentSnapshot, startAfter, where } from "firebase/firestore";
import { getDownloadURL, ref } from "firebase/storage";
import { db, storage } from "./firebase";
import { getAdminApi, postAdminApi } from "./adminApi";
import { AuditLog, BasicDashboardCounts, ModerationUser, Payment, PlatformFee, PlatformRevenueOverview, PortalPage, Profile, Rating, RevenueAnalyticsRangePreset, RevenueAnalyticsReport, SuperadminOverview, Task, TaskMatch, TopRatedUser, VerificationDocumentKind, VerificationRequest, ViolationReport } from "./types";

function requireServices() { if (!db) throw new Error("Firebase is not configured."); return { db }; }
function records<T>(snapshot: { docs: QueryDocumentSnapshot<DocumentData>[] }) { return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }) as T); }

export type Page<T> = { items: T[]; cursor: QueryDocumentSnapshot<DocumentData> | null; hasMore: boolean };
export async function loadPage<T>(name: string, orderField: string, size = 10, cursor: QueryDocumentSnapshot<DocumentData> | null = null, filters: QueryConstraint[] = [], sortDirection: "asc" | "desc" = "asc"): Promise<Page<T>> {
  const { db: store } = requireServices();
  const clauses: QueryConstraint[] = [...filters, orderBy(orderField, sortDirection), limit(size + 1)];
  if (cursor) clauses.splice(filters.length + 1, 0, startAfter(cursor));
  const snapshot = await getDocs(query(collection(store, name), ...clauses));
  const docs = snapshot.docs.slice(0, size);
  return { items: records<T>({ docs }), cursor: docs.at(-1) ?? null, hasMore: snapshot.docs.length > size };
}

export type PortalList = "users" | "tasks" | "applications" | "feedback" | "reports";
export async function loadPortalPage<T>(name: PortalList, options: { page: number; pageSize: number; direction: "asc" | "desc"; cursor?: string | null; search?: string; role?: string; status?: string }): Promise<PortalPage<T>> {
  const params = new URLSearchParams({ page: String(options.page), pageSize: String(options.pageSize), direction: options.direction });
  if (options.search?.trim()) params.set("search", options.search.trim());
  if (options.role && options.role !== "all") params.set("role", options.role);
  if (options.status && options.status !== "all") params.set("status", options.status);
  if (options.cursor) params.set("cursor", options.cursor);
  return getAdminApi<PortalPage<T>>(`/api/admin/${name}?${params.toString()}`);
}
export async function getFeedbackCount(score?: number) {
  const { db: store } = requireServices();
  const source = score === undefined
    ? collection(store, "ratings")
    : query(collection(store, "ratings"), where("score", "==", score));
  return (await getCountFromServer(source)).data().count;
}

async function loadRecordsById<T>(name: string, ids: string[]) {
  const { db: store } = requireServices();
  const unique = [...new Set(ids.filter(Boolean))];
  const chunks = Array.from({ length: Math.ceil(unique.length / 30) }, (_, index) => unique.slice(index * 30, index * 30 + 30));
  const snapshots = await Promise.all(chunks.map((idsInChunk) => getDocs(query(collection(store, name), where(documentId(), "in", idsInChunk)))));
  return snapshots.flatMap((snapshot) => records<T>(snapshot));
}

export async function loadProfilesById(ids: string[]) {
  if (!ids.filter(Boolean).length) return {};
  const response = await postAdminApi<{ profiles: Record<string, Profile> }>("/api/admin/profiles/lookup", { ids });
  return response.profiles;
}

export async function loadTasksById(ids: string[]) {
  if (!ids.filter(Boolean).length) return {};
  const response = await postAdminApi<{ tasks: Record<string, Task> }>("/api/admin/tasks/lookup", { ids });
  return response.tasks;
}

export async function loadTopRatedUsers() {
  return getAdminApi<{ users: TopRatedUser[] }>("/api/admin/reviews/top-rated");
}

export async function loadSubmittedPayments() {
  const response = await getAdminApi<{ payments: Payment[] }>("/api/admin/payments/submitted");
  return response.payments;
}
export async function loadSubmittedPlatformFees() {
  const response = await getAdminApi<{ fees: PlatformFee[] }>("/api/admin/platform-fees/submitted");
  return response.fees;
}
export async function reviewPlatformFee(taskId: string, decision: "verified" | "rejected", reason: string) {
  await postAdminApi("/api/revenue/fees/review", { taskId, decision, reason });
}
export async function getPlatformRevenueOverview() {
  return getAdminApi<PlatformRevenueOverview>("/api/revenue/overview");
}
export type PlatformRevenueConfig = { enabled?: boolean; gcashAccountName?: string; gcashNumber?: string; gcashQrImageUrl?: string; instructions?: string; rateBasisPoints?: number; updatedAt?: string };
export async function getPlatformRevenueConfig() {
  return getAdminApi<{ config: PlatformRevenueConfig | null }>("/api/revenue/config");
}
export async function updatePlatformRevenueConfig(config: Required<Pick<PlatformRevenueConfig, "gcashAccountName" | "gcashNumber">> & Pick<PlatformRevenueConfig, "gcashQrImageUrl" | "instructions" | "rateBasisPoints">) {
  return postAdminApi<{ ok: boolean; rateBasisPoints: number }>("/api/revenue/config", config);
}
export async function getRevenueAnalytics(preset: RevenueAnalyticsRangePreset) {
  return getAdminApi<RevenueAnalyticsReport>(`/api/admin/analytics?preset=${encodeURIComponent(preset)}`);
}
export async function getPlatformFeeReceiptUrl(taskId: string, path: string): Promise<VerificationDocumentPreview> {
  const [prefix, pathTaskId, party, ...extra] = path.split("/");
  if (prefix === "firestorePaymentProofs") {
    if (pathTaskId !== taskId || party !== "platform-fee" || extra.length) throw new Error("The service-fee receipt path is invalid.");
    const { db: store } = requireServices();
    const proofRef = doc(store, "paymentProofFiles", taskId, "uploads", party);
    const snapshot = await getDoc(proofRef);
    const proof = snapshot.data();
    if (!proof || proof.taskId !== taskId || proof.party !== party || proof.status !== "ready" || typeof proof.mimeType !== "string" || typeof proof.fileName !== "string" || typeof proof.version !== "string" || !Number.isInteger(proof.chunkCount) || !Number.isInteger(proof.encodedSize)) throw new Error("The service-fee receipt is unavailable or incomplete.");
    const chunkSnapshot = await getDocs(collection(proofRef, "chunks"));
    const chunks = chunkSnapshot.docs
      .map((item) => item.data())
      .filter((item) => item.version === proof.version && Number.isInteger(item.index) && typeof item.data === "string")
      .sort((left, right) => left.index - right.index);
    if (chunks.length !== proof.chunkCount || chunks.some((item, index) => item.index !== index)) throw new Error("The service-fee receipt is incomplete. Ask the employer to upload it again.");
    const base64 = chunks.map((item) => item.data).join("");
    if (base64.length !== proof.encodedSize) throw new Error("The service-fee receipt is incomplete. Ask the employer to upload it again.");
    return { url: materializeDocument(base64, proof.mimeType), mimeType: proof.mimeType, fileName: proof.fileName };
  }
  if (!path.startsWith(`paymentProofs/${taskId}/`)) throw new Error("The service-fee receipt path is invalid.");
  if (!storage) throw new Error("Firebase Storage is not configured.");
  return { url: await getDownloadURL(ref(storage, path)), mimeType: path.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/*", fileName: path.split("/").at(-1) || "service-fee receipt" };
}
export async function getBasicDashboardCounts(): Promise<BasicDashboardCounts> {
  const { db: store } = requireServices();
  const activeStatuses = ["Finding Workers", "Applied", "Accepted", "In Progress", "Pending Approval"];
  const [users, employers, taskers, tasks, activeTasks, completedTasks, paymentRecords, submittedPayments, pendingVerifications] = await Promise.all([
    getCountFromServer(collection(store, "publicProfiles")),
    getCountFromServer(query(collection(store, "publicProfiles"), where("role", "==", "client"))),
    getCountFromServer(query(collection(store, "publicProfiles"), where("role", "==", "worker"))),
    getCountFromServer(collection(store, "tasks")),
    getCountFromServer(query(collection(store, "tasks"), where("status", "in", activeStatuses))),
    getCountFromServer(query(collection(store, "tasks"), where("status", "==", "Finished"))),
    getCountFromServer(collection(store, "payments")),
    getCountFromServer(query(collection(store, "payments"), where("paymentStatus", "==", "Submitted"))),
    getCountFromServer(query(collection(store, "verificationRequests"), where("status", "==", "Pending Verification")))
  ]);
  return { users: users.data().count, employers: employers.data().count, taskers: taskers.data().count, tasks: tasks.data().count, activeTasks: activeTasks.data().count, completedTasks: completedTasks.data().count, paymentRecords: paymentRecords.data().count, submittedPayments: submittedPayments.data().count, pendingVerifications: pendingVerifications.data().count };
}
export async function loadPendingVerifications() {
  const response = await getAdminApi<{ requests: VerificationRequest[] }>("/api/admin/verifications/pending");
  return response.requests;
}
export async function getSuperadminOverview() {
  return getAdminApi<SuperadminOverview>("/api/admin/superadmin/overview");
}
export type AuditPage = { items: AuditLog[]; cursor: string | null; hasMore: boolean };
export async function loadAuditLogPage(options: { cursor?: string | null; direction: "asc" | "desc"; pageSize: number }) {
  const params = new URLSearchParams({ direction: options.direction, pageSize: String(options.pageSize) });
  if (options.cursor) params.set("cursor", options.cursor);
  return getAdminApi<AuditPage>(`/api/admin/audit?${params.toString()}`);
}
export async function getAdminModerationUsers() {
  const response = await getAdminApi<{ users: ModerationUser[] }>("/api/admin/moderation/users");
  return response.users;
}
export async function reviewVerification(userId: string, decision: "Verified" | "Rejected" | "Needs Resubmission", reason: string) {
  await postAdminApi("/api/admin/verifications/review", { userId, decision, reason });
}
export async function reviewVerificationDocument(userId: string, kind: VerificationDocumentKind, decision: "Verified" | "Rejected" | "Needs Resubmission", reason: string) {
  await postAdminApi("/api/admin/verifications/document-review", { userId, kind, decision, reason });
}
export async function reviewPayment(taskId: string, decision: "Verified" | "Rejected", reason: string) {
  await postAdminApi("/api/admin/payments/review", { taskId, decision, reason });
}
export async function changeAccountStatus(userId: string, accountStatus: "active" | "suspended", reason: string, violationReportId = "") {
  await postAdminApi("/api/admin/moderation/account-status", { userId, accountStatus, reason, violationReportId });
}
export async function deleteDemoUser(userId: string) {
  await postAdminApi("/api/admin/users/delete", { userId });
}
export async function resetDemoUser(userId: string, confirmation: string) {
  await postAdminApi("/api/admin/users/reset-demo", { userId, confirmation });
}
export async function correctName(userId: string, fullName: string, reason: string) {
  await postAdminApi("/api/admin/users/correct-locked-name", { userId, fullName, reason });
}
export type VerificationDocumentPreview = { url: string; mimeType: string; fileName: string };
export async function getVerificationDocumentUrl(path: string): Promise<VerificationDocumentPreview> {
  const firestoreDocument = parseFirestoreVerificationDocumentPath(path);
  if (firestoreDocument) {
    const { db: store } = requireServices();
    const fileRef = doc(store, "verificationFiles", firestoreDocument.userId, "uploads", firestoreDocument.kind);
    const snapshot = await getDoc(fileRef);
    const file = snapshot.data();
    if (!file || file.userId !== firestoreDocument.userId || file.kind !== firestoreDocument.kind || file.status !== "ready" || typeof file.mimeType !== "string" || typeof file.fileName !== "string" || typeof file.version !== "string" || !Number.isInteger(file.chunkCount) || !Number.isInteger(file.encodedSize)) {
      throw new Error("The verification document is unavailable or incomplete.");
    }
    const chunkSnapshot = await getDocs(collection(fileRef, "chunks"));
    const chunks = chunkSnapshot.docs
      .map((item) => item.data())
      .filter((item) => item.version === file.version && Number.isInteger(item.index) && typeof item.data === "string")
      .sort((left, right) => left.index - right.index);
    if (chunks.length !== file.chunkCount || chunks.some((item, index) => item.index !== index)) {
      throw new Error("The verification document is incomplete. Ask the user to upload it again.");
    }
    const base64 = chunks.map((item) => item.data).join("");
    if (base64.length !== file.encodedSize) throw new Error("The verification document is incomplete. Ask the user to upload it again.");
    return { url: materializeDocument(base64, file.mimeType), mimeType: file.mimeType, fileName: file.fileName };
  }
  if (!storage) throw new Error("Firebase Storage is not configured.");
  return {
    url: await getDownloadURL(ref(storage, path)),
    mimeType: path.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/*",
    fileName: path.split("/").at(-1) || "verification document"
  };
}

function parseFirestoreVerificationDocumentPath(path: string) {
  const [prefix, userId, kind, ...extra] = path.split("/");
  if (prefix !== "firestoreVerification" || !userId || !["valid-id", "selfie-with-id", "medical-certificate", "police-clearance"].includes(kind) || extra.length) return undefined;
  return { userId, kind } as const;
}

function materializeDocument(base64: string, mimeType: string) {
  const binary = globalThis.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

export type PortalData = { profiles: Profile[]; tasks: Task[]; matches: TaskMatch[]; ratings: Rating[]; audit: AuditLog[] };
