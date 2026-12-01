import Feather from "@expo/vector-icons/Feather";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText as Text } from "../../src/components/AppText";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBadge } from "../../src/components/StatusBadge";
import { useApp } from "../../src/context/AppContext";
import { useTasklinkBack } from "../../src/hooks/useTasklinkBack";
import { verificationProgressPublicLabel } from "../../src/domain/verificationProgress";
import { checkTaskerScheduleEligibility, prepareTasklinkFeeForAcceptance, TaskerScheduleEligibility } from "../../src/services/taskAcceptanceService";
import { PlatformFeeAcceptanceModal } from "../../src/components/PlatformFeeAcceptanceModal";

const palette = {
  background: "#F7FAF8",
  surface: "#FFFFFF",
  surfaceLow: "#F1F4F3",
  surfaceContainer: "#EBEFED",
  surfaceHigh: "#E5E9E7",
  primary: "#005C55",
  primaryFixed: "#9CF2E8",
  primaryContainer: "#0F766E",
  secondary: "#855300",
  secondaryFixed: "#FFDDB8",
  secondaryContainer: "#FEA619",
  text: "#181C1C",
  textStrong: "#111827",
  muted: "#3E4947",
  outlineVariant: "#BDC9C6",
  success: "#10B981",
  white: "#FFFFFF"
};

export default function WorkerPublicProfileScreen() {
  const router = useRouter();
  const goBack = useTasklinkBack();
  const insets = useSafeAreaInsets();
  const { id, taskId } = useLocalSearchParams<{ id: string; taskId?: string }>();
  const { actionLoading, currentUser, getUserById, ratings, taskMatches, tasks, updateTaskStatus, users } = useApp();
  const [actionError, setActionError] = useState("");
  const [scheduleEligibility, setScheduleEligibility] = useState<TaskerScheduleEligibility>();
  const [checkingSchedule, setCheckingSchedule] = useState(false);
  const [feeAcceptanceOpen, setFeeAcceptanceOpen] = useState(false);
  const worker = getUserById(id);
  const selectedTask = tasks.find((task) => task.id === taskId);
  const activeMatch = taskMatches.find((match) =>
    match.taskId === taskId && match.workerId === worker?.id && match.acceptanceStatus === "Applied"
  );
  const hasActiveApplication = Boolean(
    worker
    && selectedTask
    && currentUser?.role === "client"
    && selectedTask.clientId === currentUser.id
    && selectedTask.status === "Applied"
    && selectedTask.applicantIds?.includes(worker.id)
    && activeMatch
  );
  const canAcceptApplication = hasActiveApplication && scheduleEligibility?.eligible === true;
  const canMessageWorker = Boolean(
    worker
    && selectedTask
    && currentUser?.role === "client"
    && selectedTask.clientId === currentUser.id
    && (selectedTask.workerId === worker.id || selectedTask.applicantIds?.includes(worker.id))
  );
  const skills = worker?.capabilities?.length ? worker.capabilities : worker?.skills ?? [];
  const name = worker?.fullName ?? "Worker profile";
  const verificationStatus = worker ? verificationProgressPublicLabel(worker) : "Verification: 0% complete";
  const experienceText =
    worker?.experienceDescription ||
    (worker?.yearsOfExperience ? `${worker.yearsOfExperience} of local task experience.` : "Experience details not provided yet.");
  const workerRatings = ratings
    .filter((rating) => rating.targetUserId === id)
    .map((rating) => ({
      ...rating,
      reviewerName: users.find((user) => user.id === rating.reviewerId)?.fullName ?? "TaskLink User"
    }));
  const averageRating = workerRatings.length
    ? (workerRatings.reduce((total, rating) => total + rating.score, 0) / workerRatings.length).toFixed(1)
    : worker && worker.rating > 0 ? worker.rating.toFixed(1) : "Not rated";
  const reviewCountLabel = workerRatings.length ? `${workerRatings.length} reviews` : "No reviews yet";
  const memberSince = worker?.createdAt && Number.isFinite(new Date(worker.createdAt).getTime())
    ? String(new Date(worker.createdAt).getFullYear())
    : "Not recorded";

  useEffect(() => {
    if (!hasActiveApplication || !taskId || !worker?.id) {
      setScheduleEligibility(undefined);
      setCheckingSchedule(false);
      return;
    }
    let disposed = false;
    setCheckingSchedule(true);
    setScheduleEligibility(undefined);
    void checkTaskerScheduleEligibility(taskId, worker.id)
      .then((result) => {
        if (!disposed) setScheduleEligibility(result);
      })
      .catch((error) => {
        if (!disposed) setScheduleEligibility({
          eligible: false,
          message: error instanceof Error ? error.message : "Unable to check the tasker's schedule right now."
        });
      })
      .finally(() => {
        if (!disposed) setCheckingSchedule(false);
      });
    return () => {
      disposed = true;
    };
  }, [hasActiveApplication, taskId, worker?.id]);

  async function handleAcceptWorker() {
    if (!taskId || !worker || !hasActiveApplication) {
      setActionError("This tasker does not have an active application for this task. Return to Review Applicants and select a tasker marked Applied.");
      return;
    }
    if (!scheduleEligibility?.eligible) {
      setActionError(scheduleEligibility?.message ?? "Check this tasker's schedule before accepting the application.");
      return;
    }
    try {
      setActionError("");
      const fee = await prepareTasklinkFeeForAcceptance(taskId, worker.id);
      if (fee.feeStatus === "pending_payment" || fee.feeStatus === "rejected" || fee.feeStatus === "overdue") {
        setFeeAcceptanceOpen(true);
        return;
      }
      await updateTaskStatus(taskId, "Accepted", worker.id);
      router.replace(`/task-status/${taskId}`);
    } catch (acceptError) {
      setActionError(acceptError instanceof Error ? acceptError.message : "Unable to accept this application.");
    }
  }

  function finishFeeAcceptance() {
    if (!taskId) return;
    setFeeAcceptanceOpen(false);
    Alert.alert(
      "Worker accepted successfully!",
      "Your TASKLINK service-fee receipt has been submitted and is awaiting verification."
    );
    router.replace(`/task-status/${taskId}`);
  }

  if (!worker) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.header}>
          <Pressable accessibilityLabel="Go back" accessibilityRole="button" onPress={goBack} style={styles.backButton}>
            <Feather accessibilityElementsHidden color={palette.primary} name="arrow-left" size={22} />
          </Pressable>
        </View>
        <View style={styles.missingProfile}>
          <Text style={styles.sectionTitle}>Worker profile unavailable</Text>
          <Text style={styles.bio}>This profile could not be loaded. Go back and retry from the applicant list.</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Pressable accessibilityLabel="Go back" accessibilityRole="button" onPress={goBack} style={styles.backButton}>
            <Feather accessibilityElementsHidden color={palette.primary} name="arrow-left" size={22} />
          </Pressable>
          <Text style={styles.brand}>TASKLINK</Text>
        </View>
        <View style={styles.smallAvatar}>
          <Text style={styles.avatarText}>{name[0]}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 118 + insets.bottom }]} showsVerticalScrollIndicator={false}>
        <View style={styles.profileCard}>
          <View style={styles.profileHeader}>
            <View style={styles.photoWrap}>
              <View style={styles.profilePhoto}>
                {worker.profilePhotoUrl ? <Image source={{ uri: worker.profilePhotoUrl }} style={styles.profilePhotoImage} /> : <Text style={styles.profilePhotoText}>{name[0]}</Text>}
              </View>
              <View style={styles.verifiedPill}>
                <Text style={styles.verifiedText}>{verificationStatus}</Text>
              </View>
            </View>
            <View style={styles.profileCopy}>
              <Text style={styles.profileName}>{name}</Text>
              <View style={styles.ratingRow}>
                <Text style={styles.ratingValue}>{averageRating}</Text>
                <Text style={styles.reviewCount}>({reviewCountLabel})</Text>
              </View>
              <Text style={styles.bio}>{experienceText}</Text>
              {worker.availabilityStatus
                ? <StatusBadge status={worker.availabilityStatus} />
                : <Text style={styles.bio}>Availability not recorded.</Text>}
              <View style={styles.statsGrid}>
                <StatBox label="Jobs Completed" value={String(worker.completedTasks ?? 0)} />
                <StatBox label="Member since" value={memberSince} />
              </View>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Capabilities</Text>
          <View style={styles.skillRow}>
            {skills.length ? skills.map((skill, index) => (
              <View key={`${skill}-${index}`} style={styles.skillChip}>
                <Text style={styles.skillText}>{skill}</Text>
              </View>
            )) : <Text style={styles.bio}>No capabilities listed.</Text>}
          </View>
        </View>

        <View style={styles.verificationCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Verification</Text>
            <View style={styles.verificationStatusBadge}>
              <Text style={styles.verificationStatusText}>{verificationStatus}</Text>
            </View>
          </View>
          <Text style={styles.bio}>Private identity and medical files are reviewed by authorized staff and are not exposed on public profiles.</Text>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Reviews</Text>
            <Text style={styles.reviewCount}>{reviewCountLabel}</Text>
          </View>
          {workerRatings.length ? (
            workerRatings.map((rating) => (
              <ReviewCard
                key={rating.id}
                initials={rating.reviewerName[0] ?? "U"}
                name={rating.reviewerName}
                date="Task review"
                stars={rating.score}
                text={rating.feedback}
              />
            ))
          ) : (
            <View style={styles.reviewEmptyCard}>
              <Text style={styles.reviewEmptyText}>No reviews yet</Text>
            </View>
          )}
        </View>

        <View style={styles.coverageCard}>
          <View style={styles.coverageHeader}>
            <Text style={styles.coverageTitle}>Location privacy</Text>
          </View>
          <Text style={styles.bio}>TaskLink uses the tasker's private saved location for matching. Exact coordinates and home address are not displayed here.</Text>
        </View>
        {hasActiveApplication ? (
          <View style={[styles.scheduleCheck, scheduleEligibility?.eligible ? styles.scheduleCheckAvailable : styles.scheduleCheckBlocked]}>
            <Text style={styles.scheduleCheckTitle}>{checkingSchedule ? "Checking schedule…" : scheduleEligibility?.eligible ? "Available for this task" : "Schedule conflict"}</Text>
            <Text style={styles.scheduleCheckText}>{scheduleEligibility?.message ?? "Checking this tasker's confirmed assignments."}</Text>
          </View>
        ) : taskId && selectedTask?.workerId !== worker.id ? (
          <Text style={styles.applicationHint}>This tasker cannot be accepted because they do not have an active application for the selected task.</Text>
        ) : null}
        {actionError ? <Text accessibilityRole="alert" style={styles.actionError}>{actionError}</Text> : null}
      </ScrollView>

      <View style={[styles.bottomAction, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <Pressable
          accessibilityRole="button"
          disabled={!canMessageWorker}
          style={[styles.messageButton, !canMessageWorker && styles.messageButtonDisabled]}
          onPress={() =>
            router.push({
              pathname: "/chat/[id]",
              params: { id: taskId as string, recipientId: worker.id }
            })
          }
        >
          <Text style={styles.messageButtonText}>Message</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={!canAcceptApplication || checkingSchedule || actionLoading} style={[styles.hireButton, (!canAcceptApplication || checkingSchedule || actionLoading) && styles.hireButtonDisabled]} onPress={handleAcceptWorker}>
          <Text style={[styles.hireButtonText, !canAcceptApplication && styles.hireButtonTextDisabled]}>
            {actionLoading ? "Accepting..." : checkingSchedule ? "Checking Schedule..." : canAcceptApplication ? "Accept Application" : scheduleEligibility?.message ? "Schedule Conflict" : selectedTask?.workerId === worker.id ? "Worker Accepted" : taskId ? "Not an Active Applicant" : "No Task Selected"}
          </Text>
        </Pressable>
      </View>
      {taskId && feeAcceptanceOpen ? <PlatformFeeAcceptanceModal
        visible
        taskId={taskId}
        workerId={worker.id}
        workerName={worker.fullName}
        onAccepted={finishFeeAcceptance}
        onCancel={() => setFeeAcceptanceOpen(false)}
      /> : null}
    </SafeAreaView>
  );
}

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statBox}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

function ReviewCard({ initials, name, date, stars, text }: { initials: string; name: string; date: string; stars: number; text: string }) {
  const score = Number.isFinite(stars) ? Math.min(5, Math.max(0, Math.round(stars))) : 0;
  return (
    <View style={styles.reviewCard}>
      <View style={styles.reviewTop}>
        <View style={styles.reviewPerson}>
          <View style={styles.reviewAvatar}>
            <Text style={styles.reviewAvatarText}>{initials}</Text>
          </View>
          <View>
            <Text style={styles.reviewName}>{name}</Text>
            <Text style={styles.reviewDate}>{date}</Text>
          </View>
        </View>
        <Text accessibilityLabel={`${score} out of 5 stars`} style={styles.reviewStars}>{"★".repeat(score)}{"☆".repeat(5 - score)} <Text style={styles.reviewScore}>{score}/5</Text></Text>
      </View>
      <Text style={styles.reviewText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: palette.background },
  header: { minHeight: 56, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: palette.surface, borderBottomWidth: 1, borderBottomColor: "#EDF1EF" },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 12 },
  backButton: { minWidth: 48, minHeight: 44, alignItems: "center", justifyContent: "center" },
  backText: { color: palette.primary, fontSize: 13, lineHeight: 18, fontWeight: "900" },
  brand: { color: palette.primary, fontSize: 24, lineHeight: 32, fontWeight: "900" },
  smallAvatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: palette.surfaceHigh, alignItems: "center", justifyContent: "center" },
  avatarText: { color: palette.secondary, fontWeight: "900" },
  content: { padding: 16, paddingTop: 24, gap: 16 },
  missingProfile: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 10 },
  profileCard: { padding: 24, borderRadius: 12, borderWidth: 1, borderColor: "rgba(189,201,198,0.35)", backgroundColor: palette.surface, shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.05, shadowRadius: 12, elevation: 2 },
  profileHeader: { alignItems: "center", gap: 20 },
  photoWrap: { position: "relative" },
  profilePhoto: { width: 132, height: 132, borderRadius: 66, borderWidth: 4, borderColor: palette.primaryFixed, backgroundColor: palette.secondaryContainer, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  profilePhotoImage: { width: "100%", height: "100%" },
  profilePhotoText: { color: "#684000", fontSize: 42, fontWeight: "900" },
  verifiedPill: { position: "absolute", right: -4, bottom: 8, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5, backgroundColor: palette.success },
  verifiedText: { color: palette.white, fontSize: 10, fontWeight: "900" },
  profileCopy: { width: "100%", alignItems: "center", gap: 8 },
  profileName: { color: palette.textStrong, fontSize: 24, lineHeight: 32, fontWeight: "900", textAlign: "center" },
  ratingRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 },
  star: { color: palette.secondary, fontSize: 18, fontWeight: "900" },
  ratingValue: { color: palette.secondary, fontSize: 20, lineHeight: 28, fontWeight: "900" },
  reviewCount: { color: palette.muted, fontSize: 12, lineHeight: 16 },
  bio: { color: palette.muted, fontSize: 16, lineHeight: 24, textAlign: "center" },
  statsGrid: { flexDirection: "row", gap: 12, width: "100%", paddingTop: 8 },
  statBox: { flex: 1, padding: 12, borderRadius: 8, backgroundColor: palette.surfaceContainer, alignItems: "center" },
  statLabel: { color: palette.muted, fontSize: 12, lineHeight: 16 },
  statValue: { color: palette.primary, fontSize: 20, lineHeight: 28, fontWeight: "900" },
  section: { gap: 12 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle: { color: palette.textStrong, fontSize: 20, lineHeight: 28, fontWeight: "800" },
  viewAll: { color: palette.primary, fontSize: 12, lineHeight: 16, fontWeight: "900" },
  viewAllComingSoon: { alignItems: "flex-end" },
  viewAllHint: { color: palette.muted, fontSize: 10, lineHeight: 14, fontWeight: "700" },
  skillRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  skillChip: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: palette.primaryContainer, borderWidth: 1, borderColor: "rgba(0,92,85,0.2)" },
  skillChipMuted: { backgroundColor: palette.surfaceHigh, borderColor: palette.surfaceHigh },
  skillText: { color: "#A3FAEF", fontSize: 14, lineHeight: 20, fontWeight: "900" },
  skillTextMuted: { color: palette.muted },
  verificationCard: { padding: 16, borderRadius: 12, borderWidth: 1, borderColor: "rgba(189,201,198,0.35)", backgroundColor: palette.surface, gap: 12 },
  verificationStatusBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: "#EAF8F1" },
  verificationStatusText: { color: palette.success, fontSize: 11, lineHeight: 14, fontWeight: "900" },
  documentGrid: { gap: 8 },
  documentRow: { minHeight: 42, borderRadius: 8, backgroundColor: palette.surfaceLow, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
  documentDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: palette.outlineVariant },
  documentDotComplete: { backgroundColor: palette.success },
  documentText: { color: palette.text, fontSize: 12, lineHeight: 16, fontWeight: "800", flex: 1 },
  documentStatus: { color: palette.muted, fontSize: 11, lineHeight: 14, fontWeight: "900" },
  documentStatusComplete: { color: palette.success },
  reviewCard: { padding: 16, borderRadius: 12, borderWidth: 1, borderColor: "rgba(189,201,198,0.35)", backgroundColor: palette.surface, gap: 10 },
  reviewEmptyCard: { padding: 16, borderRadius: 12, borderWidth: 1, borderColor: palette.outlineVariant, backgroundColor: palette.surfaceLow },
  reviewEmptyText: { color: palette.muted, fontSize: 14, lineHeight: 20, fontWeight: "700" },
  reviewTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  reviewPerson: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  reviewAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: palette.secondaryFixed, alignItems: "center", justifyContent: "center" },
  reviewAvatarText: { color: "#2A1700", fontWeight: "900" },
  reviewName: { color: palette.text, fontSize: 14, lineHeight: 20, fontWeight: "900" },
  reviewDate: { color: palette.muted, fontSize: 12, lineHeight: 16 },
  reviewStars: { color: palette.secondary, fontSize: 19, lineHeight: 24, fontWeight: "900" },
  reviewScore: { color: palette.muted, fontSize: 12, fontWeight: "800" },
  reviewText: { color: palette.muted, fontSize: 16, lineHeight: 24 },
  coverageCard: { padding: 16, borderRadius: 12, borderWidth: 1, borderColor: "rgba(189,201,198,0.35)", backgroundColor: palette.surfaceLow, gap: 12 },
  actionError: { color: "#BA1A1A", fontSize: 13, lineHeight: 18, fontWeight: "700", textAlign: "center" },
  applicationHint: { color: "#684000", fontSize: 13, lineHeight: 18, fontWeight: "700", textAlign: "center" },
  scheduleCheck: { gap: 3, borderRadius: 10, borderWidth: 1, padding: 12 },
  scheduleCheckAvailable: { borderColor: "#9ADBCB", backgroundColor: "#EAF8F1" },
  scheduleCheckBlocked: { borderColor: "#F2C7C7", backgroundColor: "#FFF5F5" },
  scheduleCheckTitle: { color: palette.textStrong, fontSize: 14, lineHeight: 20, fontWeight: "900" },
  scheduleCheckText: { color: palette.muted, fontSize: 12, lineHeight: 17 },
  coverageHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  coverageIcon: { color: palette.primary, fontSize: 24, fontWeight: "900" },
  coverageTitle: { color: palette.textStrong, fontSize: 14, lineHeight: 20, fontWeight: "900", textTransform: "uppercase" },
  coverageMap: { height: 128, borderRadius: 8, backgroundColor: "#E5F1EE", overflow: "hidden", alignItems: "center", justifyContent: "center" },
  mapRoadOne: { position: "absolute", left: -18, right: -18, top: 58, height: 14, backgroundColor: "#C8DBD7", transform: [{ rotate: "-12deg" }] },
  mapRoadTwo: { position: "absolute", top: -12, bottom: -12, left: "58%", width: 16, backgroundColor: "#D6C29E", transform: [{ rotate: "18deg" }] },
  coverageBadge: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, backgroundColor: palette.surface },
  coverageBadgeText: { color: palette.primary, fontSize: 14, fontWeight: "900" },
  bottomAction: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: palette.outlineVariant, backgroundColor: palette.surface, flexDirection: "row", gap: 12, elevation: 12 },
  messageButton: { flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: palette.outlineVariant, alignItems: "center", justifyContent: "center", backgroundColor: palette.surfaceHigh },
  messageButtonDisabled: { opacity: 0.5 },
  messageButtonText: { color: palette.text, fontSize: 14, fontWeight: "900" },
  hireButton: { flex: 2, minHeight: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: palette.primary },
  hireButtonDisabled: { backgroundColor: palette.surfaceHigh },
  hireButtonText: { color: palette.white, fontSize: 14, fontWeight: "900", textAlign: "center" },
  hireButtonTextDisabled: { color: palette.muted }
});
