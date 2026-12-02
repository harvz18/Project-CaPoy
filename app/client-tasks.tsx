import Feather from "@expo/vector-icons/Feather";
import { BlurTargetView } from "expo-blur";
import { Href, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ComponentRef } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText as Text, AppTextInput as TextInput } from "../src/components/AppText";
import { BOTTOM_NAV_MIN_HEIGHT } from "../src/components/AnimatedBottomNav";
import { ConfirmActionOverlay } from "../src/components/ConfirmActionOverlay";
import { StatusBadge } from "../src/components/StatusBadge";
import { useApp } from "../src/context/AppContext";
import { formatTaskPrice, formatTaskSchedule } from "../src/domain/taskMarketplace";
import { matchesEmployerTaskFilter, matchesEmployerTaskSearch, type EmployerTaskFilter } from "../src/domain/employerTasks";
import { deleteTaskDraft, subscribeToTaskDrafts } from "../src/services/taskDraftService";
import { interactiveCardShadow } from "../src/styles";
import type { Task } from "../src/types";
import type { TaskDraft } from "../src/types/taskDraft";

const FILTERS: EmployerTaskFilter[] = ["All", "Open", "Ongoing", "Completed", "Archived"];
type AttentionItem = { task: Task; label: string; icon: keyof typeof Feather.glyphMap };

const palette = {
  background: "#F8FAFC",
  surface: "#FFFFFF",
  primary: "#0D9488",
  primaryDark: "#0F766E",
  primaryLight: "#CCFBF1",
  text: "#0F172A",
  muted: "#475569",
  subtle: "#64748B",
  border: "#E2E8F0",
  warning: "#D97706",
  danger: "#DC2626"
};

export default function ClientTasksScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const blurTargetRef = useRef<ComponentRef<typeof View>>(null);
  const { currentUser, tasks } = useApp();
  const [filter, setFilter] = useState<EmployerTaskFilter>("All");
  const [query, setQuery] = useState("");
  const [drafts, setDrafts] = useState<TaskDraft[]>([]);
  const [draftError, setDraftError] = useState("");
  const [deleteCandidate, setDeleteCandidate] = useState<TaskDraft>();
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!currentUser || currentUser.role !== "client") return () => undefined;
    setDraftError("");
    return subscribeToTaskDrafts(
      currentUser.id,
      setDrafts,
      (subscriptionError) => setDraftError(subscriptionError.message || "Drafts could not be loaded.")
    );
  }, [currentUser]);

  const clientTasks = useMemo(
    () => tasks.filter((task) => task.clientId === currentUser?.id),
    [currentUser?.id, tasks]
  );
  const attentionItems = useMemo(() => clientTasks.flatMap<AttentionItem>((task) => {
    if ((task.status === "Finding Workers" || task.status === "Applied") && (task.applicantIds?.length ?? 0) > 0) {
      return [{ task, label: `${task.applicantIds?.length} ${task.applicantIds?.length === 1 ? "application" : "applications"} to review`, icon: "users" as const }];
    }
    if (task.status === "Pending Approval") {
      return [{ task, label: "Completion is waiting for your review", icon: "check-circle" as const }];
    }
    if (task.status === "Disputed") {
      return [{ task, label: "A dispute needs attention", icon: "alert-triangle" as const }];
    }
    return [];
  }), [clientTasks]);

  const visibleTasks = useMemo(() => {
    return clientTasks.filter((task) => matchesEmployerTaskFilter(task, filter) && matchesEmployerTaskSearch(task, query));
  }, [clientTasks, filter, query]);

  async function confirmDeleteDraft() {
    if (!deleteCandidate || !currentUser) return;
    setDeleting(true);
    try {
      await deleteTaskDraft(deleteCandidate.id, currentUser.id);
    } catch (deleteError) {
      setDraftError(deleteError instanceof Error ? deleteError.message : "Unable to delete this draft.");
    } finally {
      setDeleteCandidate(undefined);
      setDeleting(false);
    }
  }

  const bottomPadding = BOTTOM_NAV_MIN_HEIGHT + Math.max(insets.bottom, 8) + 32;

  return (
    <>
      <BlurTargetView ref={blurTargetRef} style={styles.blurTarget}>
        <SafeAreaView edges={["top", "left", "right"]} style={styles.safeArea}>
          <View style={styles.appHeader}>
            <Text style={styles.screenTitle} variant="sectionTitle">My Tasks</Text>
          </View>

          <FlatList
            contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
            data={visibleTasks}
            keyExtractor={(task) => task.id}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={(
              <View style={styles.headerContent}>
                {attentionItems.length ? (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle} variant="sectionTitleSmall">Needs attention</Text>
                    <ScrollView
                      contentContainerStyle={styles.attentionListContent}
                      keyboardShouldPersistTaps="handled"
                      nestedScrollEnabled
                      scrollEnabled={attentionItems.length > 2}
                      showsVerticalScrollIndicator={attentionItems.length > 2}
                      style={styles.attentionList}
                    >
                      {attentionItems.map(({ task, label, icon }) => (
                        <Pressable
                          accessibilityLabel={`${task.title}. ${label}`}
                          accessibilityRole="button"
                          key={`${task.id}-${label}`}
                          onPress={() => router.push(getTaskRoute(task))}
                          style={({ pressed }) => [styles.attentionRow, pressed && styles.pressed]}
                        >
                          <View style={styles.attentionIcon}><Feather accessibilityElementsHidden color={palette.warning} name={icon} size={18} /></View>
                          <View style={styles.flex}>
                            <Text numberOfLines={1} style={styles.attentionTitle} variant="bodyMedium">{task.title}</Text>
                            <Text numberOfLines={2} style={styles.attentionText} variant="metadata">{label}</Text>
                          </View>
                          <Feather accessibilityElementsHidden color={palette.subtle} name="chevron-right" size={20} />
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                ) : null}

                {drafts.length || draftError ? (
                  <View style={styles.section}>
                    <View style={styles.sectionHeader}>
                      <Text style={styles.sectionTitle} variant="sectionTitleSmall">Drafts</Text>
                      {drafts.length ? <Text style={styles.sectionCount} variant="metadata">{drafts.length}</Text> : null}
                    </View>
                    {draftError ? <Text accessibilityRole="alert" style={styles.errorText} variant="metadata">{draftError}</Text> : null}
                    <View style={styles.draftList}>
                      {drafts.map((draft) => (
                        <View key={draft.id} style={styles.draftCard}>
                          <View style={styles.draftTopRow}>
                            <View style={styles.flex}>
                              <Text numberOfLines={1} style={styles.draftTitle} variant="bodyMedium">{draft.formData.title.trim() || "Untitled task"}</Text>
                              <Text style={styles.draftMeta} variant="metadata">Updated {formatDraftDate(draft.updatedAt)} · Step {draft.currentStep + 1} of 4</Text>
                            </View>
                            <Pressable accessibilityLabel={`Delete ${draft.formData.title || "task"} draft`} accessibilityRole="button" onPress={() => setDeleteCandidate(draft)} style={styles.draftDeleteButton}>
                              <Feather accessibilityElementsHidden color={palette.danger} name="trash-2" size={18} />
                            </Pressable>
                          </View>
                          <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${draft.completionPercent}%` }]} /></View>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => router.push({ pathname: "/post-task", params: { draftId: draft.id, origin: "tasks" } })}
                            style={({ pressed }) => [styles.continueButton, pressed && styles.pressed]}
                          >
                            <Text style={styles.continueButtonText} variant="button">Continue draft</Text>
                            <Feather accessibilityElementsHidden color={palette.primaryDark} name="arrow-right" size={18} />
                          </Pressable>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}

                {clientTasks.length ? <>
                <View style={styles.searchWrap}>
                  <Feather accessibilityElementsHidden color={palette.subtle} name="search" size={20} />
                  <TextInput
                    accessibilityLabel="Search your tasks"
                    onChangeText={setQuery}
                    placeholder="Search tasks, locations, or categories"
                    placeholderTextColor={palette.subtle}
                    returnKeyType="search"
                    style={styles.searchInput}
                    value={query}
                  />
                  {query ? (
                    <Pressable accessibilityLabel="Clear task search" accessibilityRole="button" onPress={() => setQuery("")} style={styles.clearButton}>
                      <Feather accessibilityElementsHidden color={palette.subtle} name="x" size={18} />
                    </Pressable>
                  ) : null}
                </View>

                <FlatList
                  contentContainerStyle={styles.filterContent}
                  data={[...FILTERS]}
                  horizontal
                  keyExtractor={(item) => item}
                  renderItem={({ item }) => {
                    const selected = item === filter;
                    return (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => setFilter(item)}
                        style={({ pressed }) => [styles.filterChip, selected && styles.filterChipSelected, pressed && styles.pressed]}
                      >
                        <Text style={[styles.filterText, selected && styles.filterTextSelected]} variant="badge">{item}</Text>
                      </Pressable>
                    );
                  }}
                  showsHorizontalScrollIndicator={false}
                />
                </> : null}

                <View style={styles.taskListHeader}>
                  <Text style={styles.sectionTitle} variant="sectionTitleSmall">Tasks</Text>
                  <Text style={styles.sectionCount} variant="metadata">{visibleTasks.length} shown</Text>
                </View>
              </View>
            )}
            ListEmptyComponent={(
              <View style={styles.emptyState}>
                <View style={styles.emptyIcon}><Feather accessibilityElementsHidden color={palette.primary} name="clipboard" size={28} /></View>
                <Text style={styles.emptyTitle} variant="cardTitleStrong">{query || filter !== "All" ? "No matching tasks" : "No tasks posted yet"}</Text>
                <Text style={styles.emptyText} variant="body">{query || filter !== "All" ? "Try a different search or filter." : "Post your first task to find available workers."}</Text>
                {!query && filter === "All" ? (
                  <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/post-task", params: { origin: "tasks" } })} style={styles.primaryButton}>
                    <Text style={styles.primaryButtonText} variant="button">Post a Task</Text>
                  </Pressable>
                ) : null}
              </View>
            )}
            renderItem={({ item }) => <TaskRow onPress={() => router.push(getTaskRoute(item))} task={item} />}
            showsVerticalScrollIndicator={false}
          />
        </SafeAreaView>
      </BlurTargetView>

      <ConfirmActionOverlay
        actions={[
          { label: "Keep draft", tone: "secondary", onPress: () => undefined },
          { label: deleting ? "Deleting…" : "Delete draft", tone: "danger", onPress: confirmDeleteDraft }
        ]}
        blurTarget={blurTargetRef}
        busy={deleting}
        message="This removes the saved draft only. Published tasks and their applicants are not affected."
        onClose={() => setDeleteCandidate(undefined)}
        title="Delete this draft?"
        visible={Boolean(deleteCandidate)}
      />
    </>
  );
}

function TaskRow({ onPress, task }: { onPress: () => void; task: Task }) {
  return (
    <Pressable accessibilityLabel={`${task.title}. ${task.status}`} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.taskCard, pressed && styles.pressedCard]}>
      <View style={styles.taskTopRow}>
        <View style={styles.flex}>
          <Text numberOfLines={1} style={styles.taskTitle} variant="cardTitleStrong">{task.title}</Text>
          <Text numberOfLines={1} style={styles.taskMeta} variant="metadata">{task.category} · {formatTaskSchedule(task)}</Text>
          <Text numberOfLines={1} style={styles.paymentMeta} variant="metadata">Payment: {task.paymentStatus ?? "Pending"}</Text>
        </View>
        <Text style={styles.taskPrice} variant="price">{formatTaskPrice(task)}</Text>
      </View>
      <View style={styles.taskFooter}>
        <StatusBadge status={task.status} />
        <View style={styles.applicantMeta}>
          <Text numberOfLines={1} style={styles.nextAction} variant="badge">{getEmployerTaskAction(task)}</Text>
          <Feather accessibilityElementsHidden color={palette.primaryDark} name="chevron-right" size={20} />
        </View>
      </View>
    </Pressable>
  );
}

function getTaskRoute(task: Task): Href {
  return (["Finished", "Archived", "Expired", "Cancelled"].includes(task.status)
    ? `/task-status/${task.id}`
    : `/task/${task.id}`) as Href;
}

function getEmployerTaskAction(task: Task) {
  const applicantCount = task.applicantIds?.length ?? 0;
  if ((task.status === "Finding Workers" || task.status === "Applied") && applicantCount) {
    return `${applicantCount} to review`;
  }
  if (task.status === "Accepted") return "View tasker";
  if (task.status === "In Progress") return "Track task";
  if (task.status === "Pending Approval") return "Review completion";
  if (task.status === "Disputed") return "View issue";
  return "View details";
}

function formatDraftDate(value: string) {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return "recently";
  return new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(parsed);
}

const styles = StyleSheet.create({
  blurTarget: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: palette.background },
  appHeader: { minHeight: 56, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 1, borderBottomColor: palette.border, backgroundColor: palette.surface },
  content: { paddingHorizontal: 16, paddingTop: 14, gap: 10 },
  headerContent: { gap: 16 },
  flex: { flex: 1, minWidth: 0 },
  screenTitle: { color: palette.primary },
  section: { gap: 8 },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  sectionTitle: { color: palette.text },
  sectionCount: { color: palette.subtle },
  // At most two attention rows are visible; additional entries scroll inside
  // this compact panel rather than pushing the employer's task list down.
  attentionList: { maxHeight: 160 },
  attentionListContent: { gap: 8 },
  attentionRow: { minHeight: 76, padding: 12, flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: "#FDE68A", borderRadius: 14, backgroundColor: "#FFFBEB" },
  attentionIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "#FEF3C7" },
  attentionTitle: { color: palette.text },
  attentionText: { color: palette.muted, marginTop: 2 },
  draftList: { gap: 8 },
  draftCard: { padding: 12, gap: 10, borderWidth: 1, borderColor: palette.border, borderRadius: 14, backgroundColor: palette.surface, ...interactiveCardShadow },
  draftTopRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  draftTitle: { color: palette.text },
  draftMeta: { color: palette.subtle, marginTop: 2 },
  draftDeleteButton: { width: 44, height: 44, marginTop: -8, marginRight: -8, alignItems: "center", justifyContent: "center" },
  progressTrack: { height: 5, overflow: "hidden", borderRadius: 3, backgroundColor: palette.border },
  progressFill: { height: "100%", borderRadius: 3, backgroundColor: palette.primary },
  continueButton: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 10, backgroundColor: palette.primaryLight },
  continueButtonText: { color: palette.primaryDark },
  errorText: { color: palette.danger },
  searchWrap: { minHeight: 48, paddingHorizontal: 13, flexDirection: "row", alignItems: "center", gap: 9, borderWidth: 1, borderColor: palette.border, borderRadius: 14, backgroundColor: palette.surface },
  searchInput: { flex: 1, minWidth: 0, minHeight: 46, color: palette.text, paddingVertical: 0 },
  clearButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  filterContent: { gap: 8, paddingRight: 16 },
  filterChip: { minHeight: 40, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: palette.border, borderRadius: 20, backgroundColor: palette.surface },
  filterChipSelected: { borderColor: palette.primary, backgroundColor: palette.primaryLight },
  filterText: { color: palette.muted },
  filterTextSelected: { color: palette.primaryDark },
  taskListHeader: { minHeight: 36, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  taskCard: { marginBottom: 10, padding: 14, gap: 12, borderWidth: 1, borderColor: palette.border, borderRadius: 14, backgroundColor: palette.surface, ...interactiveCardShadow },
  taskTopRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  taskTitle: { color: palette.text },
  taskMeta: { color: palette.muted, marginTop: 3 },
  paymentMeta: { color: palette.subtle, marginTop: 2 },
  taskPrice: { flexShrink: 0, color: palette.primaryDark },
  taskFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  applicantMeta: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 2 },
  nextAction: { flexShrink: 1, color: palette.primaryDark, textAlign: "right" },
  emptyState: { minHeight: 250, padding: 24, alignItems: "center", justifyContent: "center", gap: 8 },
  emptyIcon: { width: 56, height: 56, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: palette.primaryLight },
  emptyTitle: { color: palette.text, textAlign: "center" },
  emptyText: { maxWidth: 320, color: palette.muted, textAlign: "center" },
  primaryButton: { minHeight: 48, marginTop: 6, paddingHorizontal: 22, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: palette.primary },
  primaryButtonText: { color: "#FFFFFF" },
  pressed: { opacity: 0.7 },
  pressedCard: { opacity: 0.82, transform: [{ scale: 0.995 }] }
});
