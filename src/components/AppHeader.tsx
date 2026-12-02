import { Href, usePathname, useRouter } from "expo-router";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { AppText as Text } from "./AppText";
import { useApp } from "../context/AppContext";
import { NotificationShortcut } from "./NotificationShortcut";

export function AppHeader({ onHomeRefresh }: { onHomeRefresh?: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const { currentUser, notifications } = useApp();
  const homePath = currentUser?.role === "client" ? "/client-dashboard" : "/worker-dashboard";
  const homeRoute: Href = homePath;
  const unreadCount = notifications.filter(
    (notification) => notification.userId === currentUser?.id && !notification.readStatus
  ).length;

  function handleLogoPress() {
    if (pathname === homePath) {
      onHomeRefresh?.();
      return;
    }
    router.replace(homeRoute);
  }

  return (
    <View style={styles.header}>
      <Pressable
        accessibilityLabel={pathname === homePath ? "Refresh Home" : "Go to Home"}
        accessibilityRole="button"
        hitSlop={4}
        onPress={handleLogoPress}
        style={({ pressed }) => [styles.logoButton, pressed && styles.pressed]}
      >
        <Image accessibilityIgnoresInvertColors resizeMode="contain" source={require("../../assets/tasklink-logo.jpg")} style={styles.logo} />
        <Text style={styles.wordmark}>TASKLINK</Text>
      </Pressable>
      <NotificationShortcut onPress={() => router.push("/notifications")} unreadCount={unreadCount} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: 56,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#EDF1EF"
  },
  logoButton: {
    minHeight: 48,
    paddingRight: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8
  },
  logo: { width: 44, height: 44 },
  wordmark: { color: "#005C55", fontSize: 18, lineHeight: 24, fontWeight: "900", letterSpacing: 0.8 },
  pressed: { opacity: 0.68 }
});
