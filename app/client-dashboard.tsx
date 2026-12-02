import Feather from "@expo/vector-icons/Feather";
import { Href, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Image,
  LayoutChangeEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText as Text } from "../src/components/AppText";
import { BOTTOM_NAV_MIN_HEIGHT } from "../src/components/AnimatedBottomNav";
import { usePrefersReducedMotion } from "../src/components/RouteTransition";
import { StatusBadge } from "../src/components/StatusBadge";
import { VerificationOnboarding, VerificationReminder } from "../src/components/VerificationOnboarding";
import { useApp } from "../src/context/AppContext";
import { formatTaskPrice, formatTaskSchedule, getScheduleBasedAvailability } from "../src/domain/taskMarketplace";
import { usePullToRefresh } from "../src/hooks/usePullToRefresh";
import { interactiveCardShadow } from "../src/styles";
import type { Task, UserProfile } from "../src/types";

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
  success: "#10B981",
  error: "#EF4444"
};

const TASK_TABS = ["Ongoing", "Completed", "Archived"] as const;
const TAB_PADDING = 4;
type TaskTab = typeof TASK_TABS[number];

export default function ClientDashboardScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: viewportWidth } = useWindowDimensions();
  const reduceMotion = usePrefersReducedMotion();
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>();
  const { currentUser, notifications, retryDataSync, tasks, users } = useApp();
  const { onRefresh, refreshing } = usePullToRefresh(retryDataSync);
  const [selectedTaskTab, setSelectedTaskTab] = useState<TaskTab>("Ongoing");
  const [taskTabsWidth, setTaskTabsWidth] = useState(0);
  const [showAllWorkers, setShowAllWorkers] = useState(false);
  const tabPosition = useRef(new Animated.Value(0)).current;

  const clientTasks = tasks.filter((task) => task.clientId === currentUser?.id);
  const ongoingTasks = clientTasks.filter((task) =>
    ["Finding Workers", "Applied", "Accepted", "In Progress", "Pending Approval", "Disputed"].includes(task.status)
  );
  const completedTasks = clientTasks.filter((task) => task.status === "Finished");
  const archivedTasks = clientTasks.filter((task) => task.status === "Archived" || task.status === "Expired");
  const registeredWorkers = users.filter((user) => user.role === "worker");
  const availableWorkers = registeredWorkers.filter(
    (user) => getScheduleBasedAvailability(tasks, user.id) === "Available"
  );
  const selectedTasks = selectedTaskTab === "Ongoing"
    ? ongoingTasks
    : selectedTaskTab === "Completed"
      ? completedTasks
      : archivedTasks;
  const visibleTasks = selectedTasks.slice(0, 2);
  const visibleWorkers = showAllWorkers ? availableWorkers : availableWorkers.slice(0, 3);
  const tabWidth = Math.max(0, (taskTabsWidth - TAB_PADDING * 2) / TASK_TABS.length);
  const compactStats = viewportWidth < 350;
  const unreadCount = notifications.filter(
    (notification) => notification.userId === currentUser?.id && !notification.readStatus
  ).length;
  const verifiedWorkTotal = getVerifiedWorkTotal(clientTasks);
  const bottomPadding = BOTTOM_NAV_MIN_HEIGHT + Math.max(insets.bottom, 8) + 28;

  useEffect(() => {
    const selectedIndex = TASK_TABS.indexOf(selectedTaskTab);
    const animation = Animated.timing(tabPosition, {
      toValue: selectedIndex,
      duration: reduceMotion ? 0 : 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true
    });
    animation.start();
    return () => animation.stop();
  }, [reduceMotion, selectedTaskTab, tabPosition]);

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.safeArea}>
      <EmployerHeader
        onNotifications={() => router.push("/notifications")}
        unreadCount={unreadCount}
      />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
        refreshControl={(
          <RefreshControl
            colors={[palette.primary]}
            onRefresh={onRefresh}
            refreshing={refreshing}
            tintColor={palette.primary}
          />
        )}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.greetingSection}>
          <Text numberOfLines={2} style={styles.greetingTitle} variant="screenTitle">
            {getLocalGreeting()}, {getFirstName(currentUser?.fullName)}
          </Text>
          <Text style={styles.greetingText} variant="body">Manage tasks and find local workers.</Text>
        </View>

        <Pressable
          accessibilityLabel="Post a task"
          accessibilityRole="button"
          onPress={() => router.push({ pathname: "/post-task", params: { origin: "home" } })}
          style={({ pressed }) => [styles.postTaskButton, pressed && styles.pressedButton]}
        >
          <Feather accessibilityElementsHidden color={palette.surface} name="plus" size={22} />
          <Text style={styles.postTaskButtonText} variant="cardTitle">Post a Task</Text>
        </Pressable>

        <VerificationReminder
          onContinue={() => router.push("/profile-manage?section=verification" as Href)}
          user={currentUser}
        />

        <View style={[styles.statsContainer, compactStats && styles.statsContainerCompact]}>
          <Metric compact={compactStats} icon="briefcase" index={0} label="Ongoing" value={String(ongoingTasks.length)} />
          <Metric compact={compactStats} icon="check-circle" index={1} label="Completed" value={String(completedTasks.length)} />
          <Metric compact={compactStats} icon="users" index={2} label="Available workers" value={String(availableWorkers.length)} />
          <Metric compact={compactStats} icon="shield" index={3} label="Verified total" value={formatPeso(verifiedWorkTotal)} />
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle} variant="sectionTitleSmall">My Tasks</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/client-tasks" as Href)}
            style={({ pressed }) => [styles.textAction, pressed && styles.pressed]}
          >
            <Text style={styles.textActionLabel} variant="button">View all</Text>
          </Pressable>
        </View>

        <View
          accessibilityRole="tablist"
          onLayout={(event: LayoutChangeEvent) => setTaskTabsWidth(event.nativeEvent.layout.width)}
          style={styles.taskTabs}
        >
          {tabWidth > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.taskTabHighlight,
                {
                  left: TAB_PADDING,
                  width: tabWidth,
                  transform: [{
                    translateX: tabPosition.interpolate({
                      inputRange: [0, TASK_TABS.length - 1],
                      outputRange: [0, tabWidth * (TASK_TABS.length - 1)]
                    })
                  }]
                }
              ]}
            />
          ) : null}
          {TASK_TABS.map((tab) => {
            const selected = tab === selectedTaskTab;
            const count = tab === "Ongoing" ? ongoingTasks.length : tab === "Completed" ? completedTasks.length : archivedTasks.length;
            return (
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                key={tab}
                onPress={() => setSelectedTaskTab(tab)}
                style={({ pressed }) => [styles.taskTab, pressed && styles.pressed]}
              >
                <Text numberOfLines={1} style={[styles.taskTabText, selected && styles.taskTabTextActive]} variant="badge">
                  {tab} ({count})
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.taskList}>
          {visibleTasks.length ? (
            visibleTasks.map((task) => (
              <TaskPreview key={task.id} onPress={() => router.push(getTaskRoute(task))} task={task} />
            ))
          ) : (
            <TaskEmptyState tab={selectedTaskTab} />
          )}
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle} variant="sectionTitleSmall">Available Workers</Text>
          {availableWorkers.length > 3 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setShowAllWorkers((value) => !value)}
              style={({ pressed }) => [styles.textAction, pressed && styles.pressed]}
            >
              <Text style={styles.textActionLabel} variant="button">{showAllWorkers ? "Show less" : "See all"}</Text>
              <Feather accessibilityElementsHidden color={palette.primary} name={showAllWorkers ? "chevron-up" : "arrow-right"} size={17} />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.workerList}>
          {visibleWorkers.length ? (
            visibleWorkers.map((worker) => (
              <WorkerPreview
                key={worker.id}
                onPress={() => router.push({ pathname: "/worker-profile/[id]", params: { id: worker.id } })}
                worker={worker}
              />
            ))
          ) : (
            <View style={styles.workerEmptyState}>
              <Feather accessibilityElementsHidden color={palette.primary} name="users" size={22} />
              <Text style={styles.workerEmptyText} variant="body">No workers are currently marked available.</Text>
            </View>
          )}
        </View>
      </ScrollView>

      <VerificationOnboarding
        autoOpen={onboarding === "verification"}
        onContinue={() => router.replace("/profile-manage?section=verification" as Href)}
        onDismiss={() => router.replace("/client-dashboard")}
        user={currentUser}
      />
    </SafeAreaView>
  );
}

function EmployerHeader({ onNotifications, unreadCount }: {
  onNotifications: () => void;
  unreadCount: number;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.brandGroup}>
        <Image accessibilityIgnoresInvertColors resizeMode="contain" source={require("../assets/tasklink-logo.jpg")} style={styles.brandLogo} />
        <Text numberOfLines={1} style={styles.brandWordmark} variant="screenTitle">TASKLINK</Text>
      </View>
      <View style={styles.headerActions}>
        <Pressable
          accessibilityLabel={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
          accessibilityRole="button"
          onPress={onNotifications}
          style={({ pressed }) => [styles.headerAction, pressed && styles.pressed]}
        >
          <Feather accessibilityElementsHidden color={palette.text} name="bell" size={22} />
          {unreadCount ? (
            <View style={styles.notificationBadge}>
              <Text style={styles.notificationBadgeText} variant="overline">{unreadCount > 99 ? "99+" : unreadCount}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>
    </View>
  );
}

function Metric({ compact, icon, index, label, value }: {
  compact: boolean;
  icon: keyof typeof Feather.glyphMap;
  index: number;
  label: string;
  value: string;
}) {
  const rightSeparator = compact ? index % 2 === 0 : index < 3;
  const bottomSeparator = compact && index < 2;
  return (
    <View style={[styles.metric, compact && styles.metricCompact, rightSeparator && styles.metricRightSeparator, bottomSeparator && styles.metricBottomSeparator]}>
      <View pointerEvents="none" style={styles.metricIconAnchor}>
        <View style={styles.metricIconFrame}>
          <Feather accessibilityElementsHidden color={palette.primary} name={icon} size={17} />
        </View>
      </View>
      <Text numberOfLines={2} style={styles.metricLabel} variant="badge">{label}</Text>
      <Text adjustsFontSizeToFit minimumFontScale={0.74} numberOfLines={1} style={styles.metricValue} variant="heroNumber">{value}</Text>
    </View>
  );
}

function TaskPreview({ onPress, task }: { onPress: () => void; task: Task }) {
  return (
    <Pressable
      accessibilityLabel={`${task.title}. ${task.status}. ${getTaskAction(task.status)}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.taskCard, pressed && styles.pressedCard]}
    >
      <View style={styles.taskCardTop}>
        <View style={styles.taskCardCopy}>
          <Text ellipsizeMode="tail" numberOfLines={1} style={styles.taskTitle} variant="cardTitleStrong">{task.title}</Text>
          <Text ellipsizeMode="tail" numberOfLines={1} style={styles.taskSchedule} variant="metadata">{formatTaskSchedule(task)}</Text>
        </View>
        <Text style={styles.taskPrice} variant="price">{formatTaskPrice(task)}</Text>
      </View>
      <View style={styles.taskCardFooter}>
        <StatusBadge status={task.status} />
        <View style={styles.taskActionRow}>
          <Text numberOfLines={1} style={styles.taskActionText} variant="badge">{getTaskAction(task.status)}</Text>
          <Feather accessibilityElementsHidden color={palette.primary} name="chevron-right" size={18} />
        </View>
      </View>
    </Pressable>
  );
}

function TaskEmptyState({ tab }: { tab: TaskTab }) {
  const content = tab === "Ongoing"
    ? { title: "No ongoing tasks yet", message: "Post a task to hire workers and get started." }
    : tab === "Completed"
      ? { title: "No completed tasks yet", message: "Finished tasks will appear here." }
      : { title: "No archived tasks yet", message: "Archived and expired tasks will appear here." };
  return (
    <View style={styles.taskEmptyState}>
      <View style={styles.taskEmptyIcon}><Feather accessibilityElementsHidden color={palette.primary} name="clipboard" size={28} /></View>
      <Text style={styles.taskEmptyTitle} variant="cardTitleStrong">{content.title}</Text>
      <Text style={styles.taskEmptyText} variant="body">{content.message}</Text>
    </View>
  );
}

function WorkerPreview({ onPress, worker }: { onPress: () => void; worker: UserProfile }) {
  const serviceArea = worker.cityMunicipality || worker.barangay || "Service area available";
  return (
    <Pressable
      accessibilityLabel={`${worker.fullName}. ${serviceArea}. Available`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.workerRow, pressed && styles.pressedCard]}
    >
      <View style={styles.workerAvatar}>
        {worker.profilePhotoUrl ? <Image source={{ uri: worker.profilePhotoUrl }} style={styles.workerAvatarImage} /> : (
          <Text style={styles.workerAvatarText} variant="badge">{getInitials(worker.fullName)}</Text>
        )}
      </View>
      <View style={styles.workerCopy}>
        <Text ellipsizeMode="tail" numberOfLines={1} style={styles.workerName} variant="bodyMedium">{worker.fullName}</Text>
        <View style={styles.workerLocationRow}>
          <Feather accessibilityElementsHidden color={palette.subtle} name="map-pin" size={12} />
          <Text ellipsizeMode="tail" numberOfLines={1} style={styles.workerLocation} variant="metadata">{serviceArea}</Text>
        </View>
      </View>
      <View style={styles.availableBadge}>
        <View style={styles.availableDot} />
        <Text style={styles.availableText} variant="badge">Available</Text>
      </View>
      <Feather accessibilityElementsHidden color={palette.subtle} name="chevron-right" size={20} />
    </Pressable>
  );
}

function getVerifiedWorkTotal(tasks: Task[]) {
  return tasks
    .filter((task) => ["Finished", "Archived"].includes(task.status) && task.paymentStatus === "Verified")
    .reduce((total, task) => {
      const amount = Number(String(task.agreedAmount || task.wage || 0).replace(/,/g, ""));
      return total + (Number.isFinite(amount) ? amount : 0);
    }, 0);
}

function formatPeso(value: number) {
  return `₱${value.toLocaleString("en-PH", { maximumFractionDigits: 0 })}`;
}

function getLocalGreeting(now = new Date()) {
  const hour = now.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function getFirstName(fullName?: string) {
  return fullName?.trim().split(/\s+/)[0] || "there";
}

function getInitials(fullName?: string) {
  return fullName?.trim().split(/\s+/).filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "U";
}

function getTaskRoute(task: Task): Href {
  return (task.status === "Finished" || task.status === "Archived" || task.status === "Expired")
    ? `/task-status/${task.id}` as Href
    : `/task/${task.id}` as Href;
}

function getTaskAction(status: Task["status"]) {
  if (status === "Finding Workers" || status === "Applied") return "Review applicants";
  if (status === "Accepted") return "View assigned worker";
  if (status === "In Progress") return "Track task";
  if (status === "Pending Approval") return "Review completion";
  if (status === "Disputed") return "View issue";
  if (status === "Finished") return "View completed task";
  if (status === "Expired") return "View expired task";
  return "View archived task";
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: palette.background },
  header: { minHeight: 56, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, borderBottomWidth: 1, borderBottomColor: palette.border, backgroundColor: palette.surface },
  brandGroup: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 4 },
  brandLogo: { width: 42, height: 42, flexShrink: 0 },
  brandWordmark: { flexShrink: 1, color: palette.primary },
  headerActions: { flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 2 },
  headerAction: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  notificationBadge: { position: "absolute", top: 4, right: 2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: palette.surface, backgroundColor: palette.error },
  notificationBadgeText: { color: palette.surface },
  content: { paddingHorizontal: 16, paddingTop: 12, gap: 12 },
  greetingSection: { minHeight: 64, justifyContent: "center", gap: 2 },
  greetingTitle: { color: palette.text },
  greetingText: { color: palette.muted },
  postTaskButton: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, borderRadius: 13, backgroundColor: palette.primary, shadowColor: palette.primaryDark, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.24, shadowRadius: 6, elevation: 5 },
  postTaskButtonText: { color: palette.surface },
  statsContainer: { minHeight: 112, marginTop: 10, flexDirection: "row", overflow: "visible", borderWidth: 1, borderColor: palette.border, borderRadius: 14, backgroundColor: palette.surface, ...interactiveCardShadow },
  statsContainerCompact: { minHeight: 164, flexWrap: "wrap" },
  metric: { flex: 1, minWidth: 0, position: "relative", paddingHorizontal: 6, paddingTop: 23, paddingBottom: 12, alignItems: "center", justifyContent: "center", gap: 5 },
  metricCompact: { flexBasis: "50%", flexGrow: 0, minHeight: 82, paddingHorizontal: 10 },
  metricRightSeparator: { borderRightWidth: 1, borderRightColor: palette.border },
  metricBottomSeparator: { borderBottomWidth: 1, borderBottomColor: palette.border },
  metricIconAnchor: { position: "absolute", top: -14, left: 0, right: 0, alignItems: "center" },
  metricIconFrame: { width: 34, height: 28, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: palette.border, borderRadius: 14, backgroundColor: palette.surface },
  metricLabel: { minHeight: 32, color: palette.muted, textAlign: "center" },
  metricValue: { color: palette.text, textAlign: "center", fontVariant: ["tabular-nums"] },
  sectionHeader: { minHeight: 36, marginTop: 4, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  sectionTitle: { flex: 1, minWidth: 0, color: palette.text },
  textAction: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3, paddingLeft: 8 },
  textActionLabel: { color: palette.primary },
  taskTabs: { minHeight: 44, padding: TAB_PADDING, flexDirection: "row", borderRadius: 12, backgroundColor: "#E8EEF1" },
  taskTabHighlight: { position: "absolute", top: TAB_PADDING, bottom: TAB_PADDING, borderRadius: 10, backgroundColor: palette.primary, shadowColor: palette.primaryDark, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 4 },
  taskTab: { flex: 1, minWidth: 0, zIndex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  taskTabText: { color: palette.muted, textAlign: "center" },
  taskTabTextActive: { color: palette.surface },
  taskList: { gap: 8 },
  taskCard: { minHeight: 96, padding: 12, gap: 10, borderWidth: 1, borderColor: palette.border, borderRadius: 14, backgroundColor: palette.surface, ...interactiveCardShadow },
  taskCardTop: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  taskCardCopy: { flex: 1, minWidth: 0, gap: 2 },
  taskTitle: { color: palette.text },
  taskSchedule: { color: palette.muted },
  taskPrice: { flexShrink: 0, color: palette.primaryDark, fontVariant: ["tabular-nums"] },
  taskCardFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  taskActionRow: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 1 },
  taskActionText: { flexShrink: 1, color: palette.primary, textAlign: "right" },
  taskEmptyState: { minHeight: 138, paddingHorizontal: 16, paddingVertical: 12, alignItems: "center", justifyContent: "center", gap: 4 },
  taskEmptyIcon: { width: 48, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: palette.primaryLight },
  taskEmptyTitle: { color: palette.text, textAlign: "center" },
  taskEmptyText: { color: palette.muted, textAlign: "center" },
  workerList: { gap: 8 },
  workerRow: { minHeight: 68, paddingHorizontal: 12, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: palette.border, borderRadius: 13, backgroundColor: palette.surface, ...interactiveCardShadow },
  workerAvatar: { width: 42, height: 42, flexShrink: 0, overflow: "hidden", borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: palette.primaryLight },
  workerAvatarImage: { width: "100%", height: "100%" },
  workerAvatarText: { color: palette.primaryDark },
  workerCopy: { flex: 1, minWidth: 0, gap: 1 },
  workerName: { color: palette.text },
  workerLocationRow: { minWidth: 0, flexDirection: "row", alignItems: "center", gap: 3 },
  workerLocation: { flex: 1, minWidth: 0, color: palette.muted },
  availableBadge: { flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, backgroundColor: "#DCFCE7" },
  availableDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: palette.success },
  availableText: { color: "#15803D" },
  workerEmptyState: { minHeight: 80, padding: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, borderWidth: 1, borderColor: palette.border, borderRadius: 14, backgroundColor: palette.surface },
  workerEmptyText: { flexShrink: 1, color: palette.muted },
  pressed: { opacity: 0.7 },
  pressedButton: { opacity: 0.86, transform: [{ scale: 0.99 }] },
  pressedCard: { opacity: 0.82, transform: [{ scale: 0.995 }] }
});
