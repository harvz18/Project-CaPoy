export type Authority = "loading" | "guest" | "admin" | "superadmin" | "denied";
export type Role = "worker" | "client" | "admin";
export type AccountStatus = "active" | "pending_verification" | "suspended" | "deleted";
export type TaskStatus = "Finding Workers" | "Applied" | "Accepted" | "In Progress" | "Pending Approval" | "Finished" | "Archived" | "Cancelled" | "Disputed" | "Expired";
export type VerificationStatus = "Not Submitted" | "Pending Verification" | "Verified" | "Rejected" | "Needs Resubmission";
export type VerificationDocumentKind = "valid-id" | "selfie-with-id" | "medical-certificate" | "police-clearance";
export type VerificationDocumentReview = { status: "Pending" | "Verified" | "Rejected" | "Needs Resubmission"; reviewedAt?: string; reviewedBy?: string; reason?: string | null };

export type Profile = {
  id: string; fullName?: string; role?: Role; rating?: number; ratingCount?: number; createdAt?: string;
  accountStatus?: AccountStatus; verificationStatus?: VerificationStatus; verificationProgress?: number; verificationProgressLevel?: string; identityStatus?: string; businessName?: string; profilePhotoUrl?: string;
  activitySummary?: string; taskCount?: number; completedTaskCount?: number;
};

export type Task = {
  id: string; title?: string; clientId?: string; workerId?: string; applicantIds?: string[]; category?: string;
  location?: string; wage?: string; agreedAmount?: string; estimatedDuration?: string; pricingMode?: string;
  status?: TaskStatus; paymentMethod?: string; paymentStatus?: string; createdAt?: string; updatedAt?: string;
  employerName?: string; workerName?: string;
};

export type TaskMatch = {
  id: string; taskId?: string; workerId?: string; clientId?: string; acceptanceStatus?: string;
  proposedAmount?: string; createdAt?: string; updatedAt?: string;
};

export type VerificationRequest = { id: string; userId: string; validIdType?: string; validIdPath?: string; selfieWithIdPath?: string; medicalCertificatePath?: string; policeClearancePath?: string; status?: VerificationStatus; submittedAt?: string; reviewReason?: string; documentReviews?: Partial<Record<VerificationDocumentKind, VerificationDocumentReview>> };
export type Payment = { id: string; taskId?: string; paymentMethod?: string; paymentStatus?: string; agreedAmount?: string; updatedAt?: string; createdAt?: string };
export type PlatformFee = { id: string; taskId?: string; employerId?: string; payerFirstName?: string; taskTitle?: string; taskCategory?: string; workerWage?: string; feeAmount?: string; feeCentavos?: number; status?: "pending_payment" | "submitted_for_review" | "verified" | "rejected" | "overdue"; receiptPath?: string; transactionReference?: string; submittedAt?: string; reviewedAt?: string; rejectionReason?: string; createdAt?: string; updatedAt?: string };
export type PlatformRevenueOverview = { revenueGeneratingCompletedTasks: number; totalCollectedCentavos: number; pendingPaymentCentavos: number; submittedForReviewCentavos: number; overdueCentavos: number; rejectedCentavos: number; byCategory: Array<{ category: string; feeCentavos: number }>; monthlyCollected: Array<{ month: string; feeCentavos: number }>; generatedAt: string };
export type RevenueAnalyticsRangePreset = "1d" | "3d" | "7d" | "30d";
export type RevenueAnalyticsReport = {
  range: { label: string; timeZone: "Asia/Manila"; startDate: string; endDate: string };
  generatedAt: string;
  revenue: {
    feeGeneratingTasks: number;
    grossVerifiedCollectionsCentavos: number;
    refundsCentavos: number;
    netRetainedRevenueCentavos: number;
    pendingServiceFeesCentavos: number;
    submittedForReviewCentavos: number;
    rejectedFeesCentavos: number;
    outstandingFeeObligationsCentavos: number;
    outstandingFeeObligations: number;
    byCategory: Array<{ category: string; feeCentavos: number }>;
    byMonth: Array<{ month: string; feeCentavos: number }>;
  };
  daily: Array<{ date: string; feeObligations: number; netRetainedRevenueCentavos: number }>;
};
export type Rating = { id: string; reviewerId?: string; targetUserId?: string; taskId?: string; score?: number; feedback?: string; createdAt?: string };
export type TopRatedUser = { userId: string; fullName: string; role?: Role; averageRating: number; reviewCount: number };
export type AuditLog = { id: string; actorId?: string; action?: string; targetType?: string; targetId?: string; reason?: string; createdAt?: string };
export type ViolationReport = { id: string; reporterId?: string; targetUserId?: string; category?: string; reason?: string; status?: string; createdAt?: string };
export type ModerationUser = Profile & { accountStatus?: AccountStatus; restrictionReason?: string; restrictionEvidenceReference?: string; restrictedAt?: string };

export type SuperadminOverview = { users: ModerationUser[]; reports: ViolationReport[]; auditLogs: AuditLog[] };
export type BasicDashboardCounts = { users: number; employers: number; taskers: number; tasks: number; activeTasks: number; completedTasks: number; paymentRecords: number; submittedPayments: number; pendingVerifications: number };
export type PortalPage<T> = { items: T[]; page: number; pageSize: number; total?: number; hasMore: boolean; nextCursor?: string | null };
