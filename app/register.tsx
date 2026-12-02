import Feather from "@expo/vector-icons/Feather";
import { Href, useRouter } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText as Text } from "../src/components/AppText";
import { AuthErrorMessage, AuthField, AuthHeader, AuthPrimaryButton, AuthRibbonArtwork, AuthTextInput, PhoneNumberInput, RegistrationProgress, authColors } from "../src/components/auth/AuthUI";
import { useRegistration } from "../src/context/RegistrationContext";
import { normalizePhilippineMobileNumber, sanitizePhilippineMobileInput } from "../src/domain/phoneVerification";

export default function RegistrationAccountScreen() {
  const router = useRouter();
  const { draft, setMobileDigits, update } = useRegistration();
  const [attempted, setAttempted] = useState(false);
  const fullNameError = draft.fullName.trim() ? "" : "Enter your full name.";
  const mobileError = normalizePhilippineMobileNumber(draft.mobileDigits) ? "" : "Enter a valid Philippine mobile number.";

  function continueRegistration() {
    setAttempted(true);
    if (fullNameError || mobileError) return;
    router.push((draft.phoneVerified ? "/register-address" : "/register-phone") as Href);
  }

  return (
    <SafeAreaView edges={["top", "bottom", "left", "right"]} style={styles.safeArea}>
      <AuthRibbonArtwork />
      <AuthHeader onBack={() => router.replace("/")} step={{ current: 0, label: "Account" }} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.main}>
            <RegistrationProgress current={0} />
            <View style={styles.heading}>
              <Text accessibilityRole="header" style={styles.title} variant="authHeadline">Create your account</Text>
              <Text style={styles.subtitle} variant="body">Choose your role and enter your basic details.</Text>
            </View>

            <AuthField label="I am joining as">
              <View style={styles.roleRow}>
                <RoleOption icon="tool" label="Worker" onPress={() => update({ role: "worker" })} selected={draft.role === "worker"} subtitle="Find work" />
                <RoleOption icon="briefcase" label="Employer" onPress={() => update({ role: "client" })} selected={draft.role === "client"} subtitle="Hire locally" />
              </View>
            </AuthField>

            <AuthField error={draft.fullName.length > 0 ? fullNameError : ""} label="Full name">
              <AuthTextInput autoCapitalize="words" error={Boolean(draft.fullName.length > 0 && fullNameError)} onChangeText={(fullName) => update({ fullName })} placeholder="Juan Dela Cruz" returnKeyType="next" textContentType="name" value={draft.fullName} />
            </AuthField>

            <AuthField error={draft.mobileDigits.length > 0 ? mobileError : ""} label="Mobile number">
              <PhoneNumberInput actionLabel={draft.phoneVerified ? "Verified" : "Verify"} actionDisabled={draft.phoneVerified} error={Boolean(draft.mobileDigits.length > 0 && mobileError)} onAction={continueRegistration} onChangeText={(value) => setMobileDigits(sanitizePhilippineMobileInput(value))} value={draft.mobileDigits} />
            </AuthField>
            <Text style={styles.hint} variant="metadata">SMS verification is required before activating your account.</Text>
            {attempted && (fullNameError || mobileError) ? <AuthErrorMessage message={fullNameError || mobileError} /> : null}
          </View>

          <View style={styles.footer}>
            <AuthPrimaryButton icon="arrow-right" label="Continue" onPress={continueRegistration} />
            <View style={styles.loginRow}>
              <Text style={styles.loginCopy} variant="body">Already registered?</Text>
              <Pressable accessibilityRole="button" onPress={() => router.replace("/login")} style={styles.loginButton}>
                <Text style={styles.loginLink} variant="button">Log In</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function RoleOption({ icon, label, onPress, selected, subtitle }: { icon: keyof typeof Feather.glyphMap; label: string; onPress: () => void; selected: boolean; subtitle: string }) {
  return (
    <Pressable accessibilityLabel={`Register as ${label}`} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={onPress} style={({ pressed }) => [styles.roleOption, selected && styles.roleOptionSelected, pressed && styles.pressed]}>
      <View style={[styles.roleIcon, selected && styles.roleIconSelected]}>
        <Feather accessibilityElementsHidden color={selected ? authColors.primaryDark : authColors.secondary} name={icon} size={19} />
      </View>
      <View style={styles.roleCopy}>
        <Text numberOfLines={1} style={styles.roleText} variant="cardTitleStrong">{label}</Text>
        <Text numberOfLines={1} style={styles.roleSubtitle} variant="body">{subtitle}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: authColors.background },
  flex: { flex: 1 },
  content: { flexGrow: 1, width: "100%", maxWidth: 620, alignSelf: "center", justifyContent: "space-between", paddingHorizontal: 24, paddingTop: 14, paddingBottom: 8, gap: 28 },
  main: { gap: 20 },
  heading: { gap: 5 },
  title: { color: authColors.text },
  subtitle: { color: authColors.secondary },
  roleRow: { flexDirection: "row", gap: 12 },
  roleOption: { flex: 1, minWidth: 0, minHeight: 78, paddingHorizontal: 8, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: "rgba(203,213,225,0.75)", borderRadius: 14, backgroundColor: authColors.surface },
  roleOptionSelected: { borderColor: authColors.primaryDark, backgroundColor: "rgba(17,94,89,0.12)" },
  roleIcon: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 9, backgroundColor: authColors.input },
  roleIconSelected: { backgroundColor: "rgba(17,94,89,0.14)" },
  roleCopy: { flex: 1, minWidth: 0 },
  roleText: { color: authColors.text },
  roleSubtitle: { color: authColors.secondary },
  hint: { marginTop: -13, color: authColors.secondary },
  footer: { gap: 8 },
  loginRow: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", flexWrap: "wrap", gap: 4 },
  loginCopy: { color: authColors.secondary },
  loginButton: { minHeight: 44, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
  loginLink: { color: authColors.primaryDark },
  pressed: { opacity: 0.72 }
});
