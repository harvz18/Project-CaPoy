import Feather from "@expo/vector-icons/Feather";
import { Href, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText as Text } from "../src/components/AppText";
import { AuthErrorMessage, AuthHeader, AuthPrimaryButton, AuthRibbonArtwork, AuthTextButton, OtpInput, authColors } from "../src/components/auth/AuthUI";
import { useRegistration } from "../src/context/RegistrationContext";
import { maskPhilippineMobileNumber, normalizePhilippineMobileNumber, phoneVerificationErrorMessage } from "../src/domain/phoneVerification";
import { checkSmsRegistrationVerification, startSmsRegistrationVerification } from "../src/services/trustedApi";
import { canResendOtp, getOtpResendRemainingSeconds, isValidOtpCode } from "../src/utils/otp";

export default function RegistrationPhoneScreen() {
  const router = useRouter();
  const { draft, update } = useRegistration();
  const normalizedPhone = normalizePhilippineMobileNumber(draft.mobileDigits);
  const [code, setCode] = useState("");
  const [now, setNow] = useState(Date.now());
  const [loading, setLoading] = useState<"send" | "verify">();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const canResend = canResendOtp(draft.otpRequestedAt, now);
  const remaining = getOtpResendRemainingSeconds(draft.otpRequestedAt, now);

  useEffect(() => {
    if (!normalizedPhone || !draft.fullName.trim()) {
      router.replace("/register");
      return () => undefined;
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [draft.fullName, normalizedPhone, router]);

  async function requestCode() {
    if (!normalizedPhone || loading || (draft.otpRequestedAt && !canResend)) return;
    setLoading("send");
    setError("");
    setMessage("");
    try {
      const result = await startSmsRegistrationVerification<{ requestId: string }>(normalizedPhone);
      if (!result.requestId) throw new Error("Unable to request a verification code. Please try again.");
      const requestedAt = Date.now();
      update({ phoneVerificationId: result.requestId, phoneVerified: false, otpRequestedAt: requestedAt });
      setNow(requestedAt);
      setCode("");
      setMessage("Verification code sent. Check your messages and enter all six digits.");
    } catch (requestError) {
      setError(phoneVerificationErrorMessage(requestError));
    } finally {
      setLoading(undefined);
    }
  }

  async function verifyCode() {
    if (!draft.phoneVerificationId || !isValidOtpCode(code)) {
      setError("Enter the complete six-digit verification code.");
      return;
    }
    setLoading("verify");
    setError("");
    try {
      await checkSmsRegistrationVerification(draft.phoneVerificationId, code);
      update({ phoneVerified: true });
      router.replace("/register-address" as Href);
    } catch (verificationError) {
      setError(phoneVerificationErrorMessage(verificationError));
    } finally {
      setLoading(undefined);
    }
  }

  function changeNumber() {
    update({ phoneVerificationId: undefined, phoneVerified: false, otpRequestedAt: undefined });
    router.replace("/register");
  }

  const codeRequested = Boolean(draft.phoneVerificationId);
  return (
    <SafeAreaView edges={["top", "bottom", "left", "right"]} style={styles.safeArea}>
      <AuthRibbonArtwork />
      <AuthHeader onBack={changeNumber} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.main}>
            <View style={styles.heading}>
              <View style={styles.iconTile}>
                <Feather accessibilityElementsHidden color={authColors.primaryDark} name="message-square" size={24} />
              </View>
              <Text accessibilityRole="header" style={styles.title} variant="authHeadline">Verify your number</Text>
              <Text style={styles.subtitle} variant="body">{codeRequested ? "We sent a six-digit verification code via SMS to your mobile number." : "Verify your mobile number before creating your account."}</Text>
              <Text style={styles.maskedNumber} variant="cardTitleStrong">{maskPhilippineMobileNumber(draft.mobileDigits)}</Text>
            </View>

            {codeRequested ? <OtpInput onChangeText={(value) => { setCode(value); setError(""); }} value={code} /> : null}
            {message ? <Text accessibilityRole="status" style={styles.message} variant="metadata">{message}</Text> : null}
            <AuthErrorMessage message={error} />

            {codeRequested ? (
              <View style={styles.actions}>
                <View style={styles.resendRow}>
                  <Text style={styles.resendCopy} variant="body">Didn&apos;t receive a code?</Text>
                  <AuthTextButton disabled={!canResend || Boolean(loading)} label={loading === "send" ? "Sending…" : canResend ? "Resend Code" : `Resend in ${remaining}s`} onPress={() => void requestCode()} />
                </View>
                <AuthTextButton label="Change Number" onPress={changeNumber} />
              </View>
            ) : null}
          </View>

          <AuthPrimaryButton disabled={Boolean(loading)} icon={codeRequested ? undefined : "message-square"} label={codeRequested ? (loading === "verify" ? "Verifying…" : "Verify & Continue") : (loading === "send" ? "Sending code…" : "Send Verification Code")} onPress={() => void (codeRequested ? verifyCode() : requestCode())} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: authColors.background },
  flex: { flex: 1 },
  content: { flexGrow: 1, width: "100%", maxWidth: 520, alignSelf: "center", justifyContent: "space-between", paddingHorizontal: 24, paddingTop: 28, paddingBottom: 10, gap: 28 },
  main: { gap: 24 },
  heading: { alignItems: "center", gap: 8 },
  iconTile: { width: 52, height: 52, marginBottom: 8, alignItems: "center", justifyContent: "center", borderRadius: 14, borderWidth: 1, borderColor: "rgba(15,118,110,0.3)", backgroundColor: "rgba(17,94,89,0.1)" },
  title: { color: authColors.text, textAlign: "center" },
  subtitle: { maxWidth: 310, color: authColors.secondary, lineHeight: 21, textAlign: "center" },
  maskedNumber: { marginTop: 4, color: authColors.primaryDark, textAlign: "center" },
  message: { color: authColors.success, textAlign: "center" },
  actions: { alignItems: "center" },
  resendRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", flexWrap: "wrap" },
  resendCopy: { color: authColors.secondary }
});
