import Feather from "@expo/vector-icons/Feather";
import { BlurView } from "expo-blur";
import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import { Animated, Easing, Modal, Pressable, StyleSheet, View } from "react-native";
import { AppText as Text } from "./AppText";

export type ConfirmOverlayAction = {
  label: string;
  tone?: "primary" | "secondary" | "danger";
  onPress: () => void | Promise<void>;
};

export function ConfirmActionOverlay({
  actions,
  blurTarget,
  busy = false,
  message,
  onClose,
  title,
  visible
}: {
  actions: ConfirmOverlayAction[];
  blurTarget: RefObject<any>;
  busy?: boolean;
  message: string;
  onClose: () => void;
  title: string;
  visible: boolean;
}) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true
    });
    animation.start();
    return () => animation.stop();
  }, [progress, visible]);

  function close(afterClose?: () => void) {
    if (busy) return;
    Animated.timing(progress, {
      toValue: 0,
      duration: 150,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true
    }).start(({ finished }) => {
      if (!finished) return;
      onClose();
      afterClose?.();
    });
  }

  return (
    <Modal animationType="none" onRequestClose={() => close()} statusBarTranslucent transparent visible={visible}>
      <View accessibilityViewIsModal style={styles.root}>
        <Animated.View pointerEvents="none" style={[styles.fill, { opacity: progress }]}>
          <BlurView
            blurMethod="dimezisBlurViewSdk31Plus"
            blurReductionFactor={1}
            blurTarget={blurTarget}
            intensity={42}
            style={styles.fill}
            tint="dark"
          />
        </Animated.View>
        <Pressable
          accessibilityLabel="Close confirmation"
          accessibilityRole="button"
          disabled={busy}
          onPress={() => close()}
          style={styles.backdrop}
        />
        <Animated.View
          style={[
            styles.surface,
            {
              opacity: progress,
              transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] }) }]
            }
          ]}
        >
          <View style={styles.header}>
            <Text style={styles.title} variant="sectionTitleSmall">{title}</Text>
            <Pressable
              accessibilityLabel="Close confirmation"
              accessibilityRole="button"
              disabled={busy}
              onPress={() => close()}
              style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
            >
              <Feather accessibilityElementsHidden color="#DC2626" name="x" size={23} />
            </Pressable>
          </View>
          <Text style={styles.message} variant="body">{message}</Text>
          <View style={styles.actions}>
            {actions.map((action) => (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                key={action.label}
                onPress={() => close(() => { void action.onPress(); })}
                style={({ pressed }) => [
                  styles.action,
                  action.tone === "primary" && styles.primaryAction,
                  action.tone === "danger" && styles.dangerAction,
                  pressed && styles.pressed,
                  busy && styles.disabled
                ]}
              >
                <Text style={[
                  styles.actionText,
                  action.tone === "primary" && styles.primaryActionText,
                  action.tone === "danger" && styles.dangerActionText
                ]} variant="button">{action.label}</Text>
              </Pressable>
            ))}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 24, alignItems: "center", justifyContent: "center" },
  fill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  backdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "rgba(15,23,42,0.16)" },
  surface: { width: "100%", maxWidth: 420, padding: 20, gap: 16, borderRadius: 24, backgroundColor: "#FFFFFF", shadowColor: "#0F172A", shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.2, shadowRadius: 24, elevation: 18 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { flex: 1, color: "#0F172A" },
  closeButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#DC2626", backgroundColor: "#FFFFFF" },
  message: { color: "#475569" },
  actions: { gap: 10 },
  action: { minHeight: 48, paddingHorizontal: 16, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#CBD5E1", backgroundColor: "#FFFFFF" },
  primaryAction: { borderColor: "#0D9488", backgroundColor: "#0D9488" },
  dangerAction: { borderColor: "#FCA5A5", backgroundColor: "#FEF2F2" },
  actionText: { color: "#0F766E" },
  primaryActionText: { color: "#FFFFFF" },
  dangerActionText: { color: "#B91C1C" },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.5 }
});
