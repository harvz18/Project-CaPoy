import { useRouter } from "expo-router";
import { Image, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText as Text } from "../src/components/AppText";
import { AuthPrimaryButton, AuthRibbonArtwork, AuthSecondaryButton, authColors } from "../src/components/auth/AuthUI";

export default function WelcomeScreen() {
  const router = useRouter();

  return (
    <SafeAreaView edges={["top", "bottom", "left", "right"]} style={styles.safeArea}>
      <AuthRibbonArtwork full />
      <View style={styles.frame}>
        <View style={styles.cityPill}>
          <View style={styles.cityDot} />
          <Text style={styles.cityText} variant="badge">Bacolod City</Text>
        </View>

        <View style={styles.brandBlock}>
          <View accessibilityLabel="TaskLink logo" style={styles.logoTile}>
            <Image accessibilityIgnoresInvertColors resizeMode="contain" source={require("../assets/tasklink-logo.jpg")} style={styles.logoImage} />
          </View>
          <Text accessibilityRole="header" style={styles.brand} variant="authDisplay">TASKLINK</Text>
          <Text style={styles.tagline} variant="cardTitle">Find work. Hire locally.</Text>
        </View>

        <View style={styles.actions}>
          <AuthPrimaryButton icon="arrow-right" label="Get Started" onPress={() => router.push("/register")} />
          <AuthSecondaryButton label="I already have an account" onPress={() => router.push("/login")} />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: authColors.background },
  frame: { position: "relative", zIndex: 1, flex: 1, width: "100%", maxWidth: 520, alignSelf: "center", justifyContent: "space-between", paddingHorizontal: 24, paddingTop: 24, paddingBottom: 16 },
  cityPill: { alignSelf: "flex-start", minHeight: 32, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 9, borderRadius: 999, borderWidth: 1, borderColor: "rgba(203,213,225,0.65)", backgroundColor: "rgba(255,255,255,0.76)" },
  cityDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: authColors.primaryDark },
  cityText: { color: authColors.secondary },
  brandBlock: { alignItems: "center", marginTop: 10 },
  logoTile: { width: 66, height: 66, marginBottom: 24, alignItems: "center", justifyContent: "center", borderRadius: 20, borderWidth: 1, borderColor: "rgba(15,118,110,0.28)", backgroundColor: "rgba(255,255,255,0.82)", shadowColor: authColors.brightTeal, shadowOpacity: 0.24, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 4 },
  logoImage: { width: 60, height: 60, borderRadius: 16 },
  brand: { color: authColors.text, letterSpacing: 4.5 },
  tagline: { marginTop: 10, color: authColors.secondary, fontWeight: "400" },
  actions: { gap: 12 }
});
