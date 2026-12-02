import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { Inter_800ExtraBold } from "@expo-google-fonts/inter/800ExtraBold";
import { useFonts } from "expo-font";
import { Href, Stack, useRouter, useSegments } from "expo-router";
import * as Network from "expo-network";
import * as Notifications from "expo-notifications";
import { useEffect } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppProvider, useApp } from "../src/context/AppContext";
import { AppErrorBoundary } from "../src/components/AppErrorBoundary";
import { RouteTransition, usePrefersReducedMotion } from "../src/components/RouteTransition";
import { colors } from "../src/theme";
import { configureNotificationChannel } from "../src/services/pushNotificationService";
import { markNotificationOpened } from "../src/services/notificationService";
import { AppText as Text } from "../src/components/AppText";
import { AnimatedBottomNav, BottomNavKey } from "../src/components/AnimatedBottomNav";
import { RegistrationProvider } from "../src/context/RegistrationContext";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false
  })
});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold
  });

  if (!fontsLoaded && !fontError) {
    return (
      <View accessibilityLabel="Loading TaskLink" accessibilityRole="progressbar" style={styles.fontLoadingScreen}>
        <StatusBar style="dark" />
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <AppErrorBoundary>
        <AppProvider>
          <RegistrationProvider>
            <StatusBar style="dark" />
            <ProtectedNavigator />
          </RegistrationProvider>
        </AppProvider>
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}

function ProtectedNavigator() {
  const router = useRouter();
  const segments = useSegments();
  const networkState = Network.useNetworkState();
  const { actionErrorDialog, appLoading, authority, clearActionErrorDialog, clearError, currentUser, error, retryDataSync } = useApp();
  const route = segments[0] as string | undefined;
  const isChatThread = route === "chat" && segments.length > 1;
  const activeBottomTab = isChatThread ? undefined : getActiveBottomTab(route);
  const authRoutes = ["index", "login", "login-otp", "register", "register-phone", "register-address", "register-security"];
  const publicRoutes = [...authRoutes, "help", "recover-account"];
  const clientOnlyRoutes = ["client-dashboard", "client-tasks", "post-task"];
  const workerOnlyRoutes = ["worker-dashboard", "jobs"];
  const staffRoutes = ["admin", "superadmin"];
  const initialIdentitySubmissionRequired = (currentUser?.role === "client" || currentUser?.role === "worker")
    && currentUser.identitySubmissionCompleted === false
    && !(currentUser.validIdUrl?.trim() && currentUser.selfieWithIdUrl?.trim());
  const offline = networkState.isConnected === false || networkState.isInternetReachable === false;
  const reduceMotion = usePrefersReducedMotion();

  useEffect(() => {
    void configureNotificationChannel().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!currentUser) return () => undefined;

    const openNotification = (response: Notifications.NotificationResponse) => {
      const data = response.notification.request.content.data ?? {};
      const taskId = typeof data.taskId === "string" ? data.taskId : undefined;
      const route = data.route === "chat" ? "chat" : "task";
      const senderId = typeof data.senderId === "string" ? data.senderId : undefined;
      const notificationId = typeof data.notificationId === "string" ? data.notificationId : undefined;
      if (notificationId) void markNotificationOpened(notificationId).catch(() => undefined);
      if (!taskId) return;
      if (route === "chat" && senderId) {
        router.push({ pathname: "/chat/[id]", params: { id: taskId, recipientId: senderId } });
      } else {
        router.push({ pathname: "/task/[id]", params: { id: taskId } });
      }
    };

    const subscription = Notifications.addNotificationResponseReceivedListener(openNotification);
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) {
        openNotification(response);
        void Notifications.clearLastNotificationResponseAsync();
      }
    }).catch(() => undefined);
    return () => subscription.remove();
  }, [currentUser?.id, router]);

  useEffect(() => {
    if (appLoading || !route) {
      return;
    }

    if (!currentUser && !publicRoutes.includes(route)) {
      router.replace("/login");
      return;
    }

    if (currentUser && initialIdentitySubmissionRequired && route !== "identity-verification") {
      router.replace("/identity-verification" as Href);
      return;
    }

    if (currentUser && authRoutes.includes(route)) {
      const homeRoute = (
        authority === "superadmin"
          ? "/superadmin"
          : authority === "admin"
            ? "/admin"
            : currentUser.role === "worker"
              ? "/worker-dashboard"
              : "/client-dashboard"
      ) as Href;
      router.replace(homeRoute);
      return;
    }

    if (route === "superadmin" && authority !== "superadmin") {
      router.replace(currentUser?.role === "worker" ? "/worker-dashboard" : "/client-dashboard");
      return;
    }

    if (route === "admin" && authority !== "admin" && authority !== "superadmin") {
      router.replace(currentUser?.role === "worker" ? "/worker-dashboard" : "/client-dashboard");
      return;
    }

    if (currentUser?.role === "admin" && route !== "help" && !staffRoutes.includes(route)) {
      router.replace((authority === "superadmin" ? "/superadmin" : "/admin") as Href);
      return;
    }

    if (currentUser?.role === "worker" && clientOnlyRoutes.includes(route)) {
      router.replace("/worker-dashboard");
      return;
    }

    if (currentUser?.role === "client" && workerOnlyRoutes.includes(route)) {
      router.replace("/client-dashboard");
    }
  }, [appLoading, authority, currentUser, initialIdentitySubmissionRequired, route, router]);

  if (appLoading) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  return (
    <View style={styles.navigator}>
      {offline ? (
        <View accessibilityRole="alert" style={styles.offlineBanner}>
          <Text style={styles.offlineMessage}>You are offline. Cached information may remain visible; reconnect before retrying an action.</Text>
        </View>
      ) : null}
      {currentUser && error ? (
        <View accessibilityRole="alert" style={styles.syncBanner}>
          <Text numberOfLines={2} style={styles.syncMessage}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={retryDataSync} style={styles.syncButton}>
            <Text style={styles.syncButtonText}>Retry Sync</Text>
          </Pressable>
          <Pressable accessibilityLabel="Dismiss error" accessibilityRole="button" onPress={clearError} style={styles.dismissButton}>
            <Text style={styles.dismissText}>Dismiss</Text>
          </Pressable>
        </View>
      ) : null}
      <Stack
        screenLayout={({ children, route: screenRoute }) => (
          <RouteTransition reduceMotion={reduceMotion} routeName={screenRoute.name}>{children}</RouteTransition>
        )}
        screenOptions={{
          animation: reduceMotion ? "none" : "slide_from_right",
          headerShown: false,
          headerStyle: { backgroundColor: colors.background },
          headerShadowVisible: false,
          headerTintColor: colors.text,
          headerTitleStyle: { color: colors.primary, fontWeight: "800" },
          contentStyle: { backgroundColor: colors.background }
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ title: "Login" }} />
        <Stack.Screen name="login-otp" options={{ title: "Verify your number" }} />
        <Stack.Screen name="register" options={{ title: "Registration" }} />
        <Stack.Screen name="register-phone" options={{ title: "Verify your number" }} />
        <Stack.Screen name="register-address" options={{ title: "Registration address" }} />
        <Stack.Screen name="register-security" options={{ title: "Registration security" }} />
        <Stack.Screen name="verify-email" options={{ title: "Email verification" }} />
        <Stack.Screen name="recover-account" options={{ title: "Recover account" }} />
        <Stack.Screen name="help" options={{ title: "TaskLink Beta Information" }} />
        <Stack.Screen name="role-selection" options={{ title: "Role Selection" }} />
        <Stack.Screen name="identity-verification" options={{ animation: "none", title: "Identity verification" }} />
        <Stack.Screen name="worker-dashboard" options={{ animation: "none", title: "Worker Dashboard" }} />
        <Stack.Screen name="client-dashboard" options={{ animation: "none", title: "Client Dashboard" }} />
        <Stack.Screen name="client-tasks" options={{ animation: "none", title: "My Tasks" }} />
        <Stack.Screen name="post-task" options={{
          animation: "none",
          contentStyle: { backgroundColor: "transparent" },
          gestureEnabled: false,
          presentation: "transparentModal",
          title: "Post Task"
        }} />
        <Stack.Screen name="edit-task/[id]" options={{ title: "Edit Task" }} />
        <Stack.Screen name="jobs" options={{ animation: "none", title: "Nearby Jobs" }} />
        <Stack.Screen name="task/[id]" options={{ title: "Job Details" }} />
        <Stack.Screen name="task-status/[id]" options={{ title: "Task Status" }} />
        <Stack.Screen name="chat/index" options={{ animation: "none", title: "Chat" }} />
        <Stack.Screen name="chat/[id]" options={{ title: "Chat" }} />
        <Stack.Screen name="rating/[id]" options={{ title: "Rating and Feedback" }} />
        <Stack.Screen name="profile" options={{ animation: "none", title: "Profile" }} />
        <Stack.Screen name="profile-manage" options={{ title: "Profile Management" }} />
        <Stack.Screen name="phone-verification" options={{ title: "Verify Mobile Number" }} />
        <Stack.Screen name="worker-profile/[id]" options={{ title: "Worker Profile" }} />
        <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
        <Stack.Screen name="report-user" options={{ title: "Report a User" }} />
        <Stack.Screen name="admin" options={{ title: "Administrator" }} />
        <Stack.Screen name="superadmin" options={{ title: "Superadministrator" }} />
      </Stack>
      {activeBottomTab && currentUser && (currentUser.role === "client" || currentUser.role === "worker") ? (
        <AnimatedBottomNav active={activeBottomTab} role={currentUser.role} />
      ) : null}
      <Modal
        animationType="fade"
        onRequestClose={clearActionErrorDialog}
        transparent
        visible={Boolean(actionErrorDialog)}
      >
        <View accessibilityViewIsModal style={styles.dialogBackdrop}>
          <View accessibilityRole="alert" style={styles.dialogCard}>
            <Text style={styles.dialogTitle}>Unable to complete action</Text>
            <Text style={styles.dialogMessage}>{actionErrorDialog}</Text>
            <Pressable accessibilityRole="button" onPress={clearActionErrorDialog} style={styles.dialogButton}>
              <Text style={styles.dialogButtonText}>Got it</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function getActiveBottomTab(route?: string): BottomNavKey | undefined {
  if (route === "client-dashboard" || route === "worker-dashboard") return "home";
  if (route === "client-tasks" || route === "jobs") return "jobs";
  if (route === "chat") return "chat";
  if (route === "profile") return "profile";
  return undefined;
}

const styles = StyleSheet.create({
  fontLoadingScreen: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  navigator: { flex: 1, overflow: "hidden" },
  loadingScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background
  },
  dialogBackdrop: { flex: 1, padding: 24, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(17,24,39,0.55)" },
  dialogCard: { width: "100%", maxWidth: 420, padding: 20, borderRadius: 16, backgroundColor: "#FFFFFF", gap: 12, elevation: 16 },
  dialogTitle: { color: colors.text, fontSize: 20, lineHeight: 28, fontWeight: "900" },
  dialogMessage: { color: "#3E4947", fontSize: 15, lineHeight: 22 },
  dialogButton: { minHeight: 46, marginTop: 4, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary },
  dialogButtonText: { color: "#FFFFFF", fontSize: 14, fontWeight: "900" },
  syncBanner: { minHeight: 54, paddingHorizontal: 12, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#FFF7ED", borderBottomWidth: 1, borderBottomColor: "#FDBA74" },
  offlineBanner: { minHeight: 42, paddingHorizontal: 14, paddingVertical: 10, alignItems: "center", justifyContent: "center", backgroundColor: "#7C2D12" },
  offlineMessage: { color: "#FFFFFF", fontSize: 12, lineHeight: 17, fontWeight: "800", textAlign: "center" },
  syncMessage: { flex: 1, color: "#9A3412", fontSize: 12, lineHeight: 16, fontWeight: "700" },
  syncButton: { minHeight: 38, borderRadius: 8, paddingHorizontal: 10, alignItems: "center", justifyContent: "center", backgroundColor: "#9A3412" },
  syncButtonText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  dismissButton: { minHeight: 38, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  dismissText: { color: "#9A3412", fontSize: 12, fontWeight: "900" }
});
