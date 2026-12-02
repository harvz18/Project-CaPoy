import Feather from "@expo/vector-icons/Feather";
import { Href, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText as Text } from "../src/components/AppText";
import { AuthErrorMessage, AuthHeader, AuthPrimaryButton, AuthRibbonArtwork, AuthTextButton, OtpInput, authColors } from "../src/components/auth/AuthUI";
import { useApp } from "../src/context/AppContext";
import { maskPhilippineMobileNumber, normalizePhilippineMobileNumber, phoneVerificationErrorMessage } from "../src/domain/phoneVerification";
import { resetPhoneLogin, startPhoneLogin } from "../src/services/phoneLoginService";
import { canResendOtp, getOtpResendRemainingSeconds, isValidOtpCode } from "../src/utils/otp";
import { getRoleHomeRoute } from "../src/utils/navigation";

export default function LoginOtpScreen() {
  const router = useRouter();
  const { phone = "" } = useLocalSearchParams<{ phone?: string }>();
  const { actionLoading, clearError, error, loginWithVerificationCode } = useApp();
  const normalizedPhone = normalizePhilippineMobileNumber(phone);
  const [code, setCode] = useState("");
  const [requestedAt, setRequestedAt] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const [resending, setResending] = useState(false);
  const [localError, setLocalError] = useState("");
  const remaining = getOtpResendRemainingSeconds(requestedAt, now);
  const canResend = canResendOtp(requestedAt, now);

  useEffect(() => {
    if (!normalizedPhone) {
      resetPhoneLogin();
      router.replace("/login");
      return () => undefined;
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [normalizedPhone, router]);

  function changeNumber() {
    resetPhoneLogin();
    clearError();
    router.replace("/login");
  }

  async function resend() {
    if (!normalizedPhone || !canResend || resending) return;
    setResending(true);
    setLocalError("");
    clearError();
    try {
      await startPhoneLogin(normalizedPhone);
      setRequestedAt(Date.now());
      setNow(Date.now());
      setCode("");
    } catch (requestError) {
      setLocalError(phoneVerificationErrorMessage(requestError));
    } finally {
      setResending(false);
    }
  }

  async function verify() {
    if (!isValidOtpCode(code)) {
      setLocalError("Enter the complete six-digit verification code.");
      return;
    }
    setLocalError("");
    clearError();
    try {
      const user = await loginWithVerificationCode(code);
      router.replace(getRoleHomeRoute(user.role));
    } catch (verificationError) {
      setLocalError(phoneVerificationErrorMessage(verificationError));
    }
  }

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
              <Text style={styles.subtitle} variant="body">We sent a six-digit verification code via SMS to your mobile number.</Text>
              <Text style={styles.maskedNumber} variant="cardTitleStrong">{maskPhilippineMobileNumber(phone)}</Text>
            </View>

            <OtpInput onChangeText={(value) => { setCode(value); setLocalError(""); clearError(); }} value={code} />
            <AuthErrorMessage message={localError || error || undefined} />

            <View style={styles.actions}>
              <View style={styles.resendRow}>
                <Text style={styles.resendCopy} variant="body">Didn&apos;t receive a code?</Text>
                <AuthTextButton disabled={!canResend || resending} label={resending ? "Sending…" : canResend ? "Resend Code" : `Resend in ${remaining}s`} onPress={() => void resend()} />
              </View>
              <AuthTextButton label="Change Number" onPress={changeNumber} />
            </View>
          </View>

          <AuthPrimaryButton disabled={actionLoading || !normalizedPhone} label={actionLoading ? "Verifying…" : "Verify & Continue"} onPress={() => void verify()} />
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
  actions: { alignItems: "center" },
  resendRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", flexWrap: "wrap" },
  resendCopy: { color: authColors.secondary }
});
