import Feather from "@expo/vector-icons/Feather";
import { Href, useRouter } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText as Text } from "../src/components/AppText";
import { AuthErrorMessage, AuthField, AuthHeader, AuthPrimaryButton, AuthRibbonArtwork, AuthTextButton, OtpInput, PasswordInput, PhoneNumberInput, authColors } from "../src/components/auth/AuthUI";
import { normalizePhilippineMobileNumber, sanitizePhilippineMobileInput } from "../src/domain/phoneVerification";
import { checkSmsPasswordReset, completeSmsPasswordReset, startSmsPasswordReset } from "../src/services/trustedApi";
import { isValidOtpCode } from "../src/utils/otp";

type RecoveryStep = "phone" | "code" | "password" | "complete";

export default function RecoverAccountScreen() {
  const router = useRouter();
  const [step, setStep] = useState<RecoveryStep>("phone");
  const [mobileDigits, setMobileDigits] = useState("");
  const [requestId, setRequestId] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function normalizedPhone() {
    const normalized = normalizePhilippineMobileNumber(mobileDigits);
    if (!normalized) setError("Enter a valid Philippine mobile number.");
    return normalized;
  }

  function updateMobile(value: string) {
    setMobileDigits(sanitizePhilippineMobileInput(value));
    setError("");
  }

  async function sendCode() {
    const phoneNumber = normalizedPhone();
    if (!phoneNumber || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await startSmsPasswordReset<{ requestId: string }>(phoneNumber);
      setRequestId(result.requestId);
      setCode("");
      setStep("code");
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : "Unable to send a verification code.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode() {
    if (!requestId || busy) return;
    if (!isValidOtpCode(code)) {
      setError("Enter the complete six-digit verification code.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await checkSmsPasswordReset<{ requestId: string; resetToken: string }>(requestId, code);
      setRequestId(result.requestId);
      setResetToken(result.resetToken);
      setStep("password");
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : "Unable to verify this code.");
    } finally {
      setBusy(false);
    }
  }

  async function savePassword() {
    if (!requestId || !resetToken || busy) return;
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await completeSmsPasswordReset<{ ok: true }>(requestId, resetToken, password);
      setPassword("");
      setConfirmPassword("");
      setResetToken("");
      setStep("complete");
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : "Unable to update your password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView edges={["top", "bottom", "left", "right"]} style={styles.safeArea}>
      <AuthRibbonArtwork />
      <AuthHeader onBack={() => router.replace("/login")} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {step === "complete" ? (
            <View style={styles.successCard}>
              <View style={styles.successIcon}>
                <Feather accessibilityElementsHidden color={authColors.success} name="check-circle" size={28} />
              </View>
              <Text accessibilityRole="header" style={styles.successTitle} variant="sectionTitle">Password updated</Text>
              <Text accessibilityRole="status" style={styles.successMessage} variant="body">Your new password is ready. Sign in with it now.</Text>
              <AuthPrimaryButton label="Return to Login" onPress={() => router.replace("/login")} style={styles.successButton} />
            </View>
          ) : (
            <View style={styles.formState}>
              <View style={styles.heading}>
                <Text accessibilityRole="header" style={styles.title} variant="authHeadline">Reset your password</Text>
                <Text style={styles.subtitle} variant="body">{step === "phone" ? "Enter the mobile number already verified on your TASKLINK account." : step === "code" ? "Enter the six-digit code sent to your verified mobile number." : "Choose a new password for your TASKLINK account."}</Text>
              </View>

              <View style={styles.form}>
                {step === "phone" ? <>
                  <AuthField label="Mobile number">
                    <PhoneNumberInput error={Boolean(error)} onChangeText={updateMobile} value={mobileDigits} />
                  </AuthField>
                  <AuthPrimaryButton disabled={busy} icon="message-square" label={busy ? "Sending code…" : "Send OTP"} onPress={() => void sendCode()} />
                  <Text style={styles.mobileNote} variant="metadata">For privacy, we only confirm that a code was requested. The number must already be verified on the account.</Text>
                </> : null}

                {step === "code" ? <>
                  <OtpInput onChangeText={(value) => { setCode(value); setError(""); }} value={code} />
                  <AuthPrimaryButton disabled={busy} label={busy ? "Verifying…" : "Verify OTP"} onPress={() => void verifyCode()} />
                  <AuthTextButton label={busy ? "Please wait…" : "Resend OTP"} onPress={() => void sendCode()} />
                </> : null}

                {step === "password" ? <>
                  <PasswordInput autoComplete="new-password" error={Boolean(error && password.length < 6)} label="New password" onChangeText={(value) => { setPassword(value); setError(""); }} placeholder="At least 6 characters" returnKeyType="next" textContentType="newPassword" value={password} />
                  <PasswordInput autoComplete="new-password" error={Boolean(error && password !== confirmPassword)} label="Confirm new password" onChangeText={(value) => { setConfirmPassword(value); setError(""); }} onSubmitEditing={() => void savePassword()} placeholder="Re-enter your new password" returnKeyType="done" textContentType="newPassword" value={confirmPassword} />
                  <AuthPrimaryButton disabled={busy} label={busy ? "Updating…" : "Update Password"} onPress={() => void savePassword()} />
                </> : null}
                <AuthErrorMessage message={error || undefined} />
                <AuthTextButton label="Get recovery help" onPress={() => router.push("/help" as Href)} />
              </View>
            </View>
          )}

          {step !== "complete" ? <AuthTextButton label="Return to Login" onPress={() => router.replace("/login")} /> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: authColors.background },
  flex: { flex: 1 },
  content: { flexGrow: 1, width: "100%", maxWidth: 560, alignSelf: "center", justifyContent: "space-between", paddingHorizontal: 24, paddingTop: 30, paddingBottom: 8, gap: 28 },
  formState: { gap: 34 },
  heading: { gap: 8 },
  title: { color: authColors.text },
  subtitle: { color: authColors.secondary, lineHeight: 22 },
  form: { gap: 18 },
  mobileNote: { color: authColors.muted, lineHeight: 18 },
  successCard: { marginTop: 34, padding: 24, alignItems: "center", gap: 12, borderRadius: 20, borderWidth: 1, borderColor: "rgba(15,118,110,0.35)", backgroundColor: "rgba(255,255,255,0.88)" },
  successIcon: { width: 56, height: 56, alignItems: "center", justifyContent: "center", borderRadius: 16, borderWidth: 1, borderColor: "rgba(5,150,105,0.35)", backgroundColor: "rgba(5,150,105,0.1)" },
  successTitle: { color: authColors.text },
  successMessage: { maxWidth: 320, color: authColors.secondary, lineHeight: 21, textAlign: "center" },
  successButton: { alignSelf: "stretch", marginTop: 6 }
});
