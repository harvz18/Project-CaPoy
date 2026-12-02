import Feather from "@expo/vector-icons/Feather";
import { Href, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText as Text } from "../src/components/AppText";
import { AuthErrorMessage, AuthHeader, AuthPrimaryButton, AuthRibbonArtwork, PasswordInput, RegistrationProgress, authColors } from "../src/components/auth/AuthUI";
import { useApp } from "../src/context/AppContext";
import { useRegistration } from "../src/context/RegistrationContext";
import { normalizePhilippineMobileNumber } from "../src/domain/phoneVerification";
import { formatAddressDetails } from "../src/utils/address";

export default function RegistrationSecurityScreen() {
  const router = useRouter();
  const { actionLoading, clearError, error, register } = useApp();
  const { draft, reset, update } = useRegistration();
  const [attempted, setAttempted] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const submitInFlight = useRef(false);
  const passwordReady = draft.password.length >= 6;
  const passwordsMatch = draft.confirmPassword.length > 0 && draft.confirmPassword === draft.password;
  const passwordError = passwordReady ? "" : "Password must contain at least 6 characters.";
  const confirmError = passwordsMatch ? "" : "Passwords do not match.";

  useEffect(() => {
    const addressComplete = draft.addressDetails.regionCode && draft.addressDetails.cityMunicipalityCode && draft.addressDetails.barangayCode;
    if (!draft.phoneVerified || !draft.phoneVerificationId) router.replace("/register-phone" as Href);
    else if (!addressComplete) router.replace("/register-address" as Href);
  }, [draft.addressDetails.barangayCode, draft.addressDetails.cityMunicipalityCode, draft.addressDetails.regionCode, draft.phoneVerificationId, draft.phoneVerified, router]);

  async function createAccount() {
    setAttempted(true);
    if (passwordError || confirmError || submitInFlight.current) return;
    const mobileNumber = normalizePhilippineMobileNumber(draft.mobileDigits);
    if (!mobileNumber || !draft.phoneVerificationId) {
      setSubmitError("Return to Account and verify your mobile number again.");
      return;
    }
    submitInFlight.current = true;
    setSubmitError("");
    clearError();
    try {
      await register({
        role: draft.role,
        fullName: draft.fullName,
        mobileNumber,
        mobileVerificationId: draft.phoneVerificationId,
        password: draft.password,
        address: formatAddressDetails(draft.addressDetails),
        addressDetails: draft.addressDetails,
        businessName: draft.role === "client" ? draft.fullName : undefined
      });
      reset();
      router.replace("/identity-verification" as Href);
    } catch (registrationError) {
      setSubmitError(registrationError instanceof Error ? registrationError.message : "Unable to create your account. Please try again.");
    } finally {
      submitInFlight.current = false;
    }
  }

  return (
    <SafeAreaView edges={["top", "bottom", "left", "right"]} style={styles.safeArea}>
      <AuthRibbonArtwork />
      <AuthHeader onBack={() => router.back()} step={{ current: 2, label: "Security" }} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.main}>
            <RegistrationProgress current={2} />
            <View style={styles.heading}>
              <Text accessibilityRole="header" style={styles.title} variant="authHeadline">Secure your account</Text>
              <Text style={styles.subtitle} variant="body">Create a password to protect your TASKLINK account.</Text>
            </View>

            <PasswordInput autoComplete="new-password" error={Boolean(attempted && passwordError)} label="Create Password" onChangeText={(password) => { update({ password }); setSubmitError(""); clearError(); }} placeholder="Minimum 6 characters" textContentType="newPassword" value={draft.password} />
            {attempted && passwordError ? <AuthErrorMessage message={passwordError} /> : null}

            <View style={styles.requirements}>
              <Requirement checked={passwordReady} label="6+ characters" />
              <Requirement checked={passwordsMatch} label="Passwords match" />
            </View>

            <PasswordInput autoComplete="new-password" error={Boolean(attempted && confirmError)} label="Confirm Password" onChangeText={(confirmPassword) => { update({ confirmPassword }); setSubmitError(""); clearError(); }} onSubmitEditing={() => void createAccount()} placeholder="Re-enter your password" returnKeyType="done" textContentType="newPassword" value={draft.confirmPassword} />
            {attempted && confirmError ? <AuthErrorMessage message={confirmError} /> : null}
            <AuthErrorMessage message={submitError || error || undefined} />
          </View>

          <AuthPrimaryButton disabled={actionLoading || submitInFlight.current} label={actionLoading ? "Creating account…" : "Create Account"} onPress={() => void createAccount()} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Requirement({ checked, label }: { checked: boolean; label: string }) {
  return (
    <View style={styles.requirementRow}>
      <Feather accessibilityElementsHidden color={checked ? authColors.primaryDark : authColors.muted} name={checked ? "check-circle" : "circle"} size={17} />
      <Text style={[styles.requirementText, checked && styles.requirementChecked]} variant="metadata">{label}</Text>
    </View>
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
  requirements: { minHeight: 64, paddingHorizontal: 16, paddingVertical: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(203,213,225,0.65)", backgroundColor: "rgba(255,255,255,0.8)" },
  requirementRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  requirementText: { color: authColors.muted },
  requirementChecked: { color: authColors.primaryDark }
});
