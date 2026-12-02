import { Href, useRouter } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText as Text } from "../src/components/AppText";
import { PaymentPolicyModal } from "../src/components/PaymentPolicyModal";
import {
  AuthErrorMessage,
  AuthField,
  AuthHeader,
  AuthMethodTabs,
  AuthPrimaryButton,
  AuthRibbonArtwork,
  PasswordInput,
  PhoneNumberInput,
  authColors
} from "../src/components/auth/AuthUI";
import { useApp } from "../src/context/AppContext";
import { normalizePhilippineMobileNumber, phoneVerificationErrorMessage, sanitizePhilippineMobileInput } from "../src/domain/phoneVerification";
import { startPhoneLogin } from "../src/services/phoneLoginService";
import { getRoleHomeRoute } from "../src/utils/navigation";

type LoginMethod = "password" | "sms";

export default function LoginScreen() {
  const router = useRouter();
  const { actionLoading, clearError, error, login } = useApp();
  const [method, setMethod] = useState<LoginMethod>("password");
  const [mobileDigits, setMobileDigits] = useState("");
  const [password, setPassword] = useState("");
  const [mobileError, setMobileError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [sendingCode, setSendingCode] = useState(false);
  const [paymentPolicyOpen, setPaymentPolicyOpen] = useState(false);

  function updateMobile(value: string) {
    setMobileDigits(sanitizePhilippineMobileInput(value));
    setMobileError("");
    setSubmitError("");
    clearError();
  }

  function selectMethod(next: LoginMethod) {
    setMethod(next);
    setSubmitError("");
    setPasswordError("");
    clearError();
  }

  function validPhone() {
    const normalized = normalizePhilippineMobileNumber(mobileDigits);
    if (!normalized) setMobileError("Enter a valid Philippine mobile number.");
    return normalized;
  }

  async function handlePasswordLogin() {
    const normalized = validPhone();
    const nextPasswordError = password.length < 6 ? "Enter your password of at least 6 characters." : "";
    setPasswordError(nextPasswordError);
    if (!normalized || nextPasswordError) return;
    setSubmitError("");
    clearError();
    try {
      const user = await login({ mobileNumber: normalized, password });
      router.replace(getRoleHomeRoute(user.role));
    } catch (loginError) {
      setSubmitError(loginError instanceof Error ? loginError.message : "Unable to log in. Please try again.");
    }
  }

  async function handleSendCode() {
    const normalized = validPhone();
    if (!normalized || sendingCode) return;
    setSendingCode(true);
    setSubmitError("");
    clearError();
    try {
      await startPhoneLogin(normalized);
      router.push({ pathname: "/login-otp", params: { phone: normalized } } as never);
    } catch (requestError) {
      setSubmitError(phoneVerificationErrorMessage(requestError));
    } finally {
      setSendingCode(false);
    }
  }

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.safeArea}>
      <AuthRibbonArtwork />
      <AuthHeader onBack={() => router.replace("/")} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.greeting}>
            <Text accessibilityRole="header" style={styles.title} variant="authHeadline">Welcome back</Text>
            <Text style={styles.subtitle} variant="body">Log in to your TASKLINK account.</Text>
          </View>

          <View style={styles.formSurface}>
            <View style={styles.form}>
              <AuthMethodTabs onChange={selectMethod} value={method} />

              <AuthField error={mobileError} label="Mobile number">
                <PhoneNumberInput error={Boolean(mobileError)} onChangeText={updateMobile} value={mobileDigits} />
              </AuthField>

              {method === "password" ? (
                <>
                  <PasswordInput error={Boolean(passwordError)} label="Password" onChangeText={(value) => { setPassword(value); setPasswordError(""); setSubmitError(""); clearError(); }} onSubmitEditing={() => void handlePasswordLogin()} placeholder="Enter your password" returnKeyType="go" value={password} />
                  {passwordError ? <AuthErrorMessage message={passwordError} /> : null}
                  <Pressable accessibilityRole="button" onPress={() => router.push("/recover-account" as Href)} style={styles.forgotButton}>
                    <Text style={styles.link} variant="button">Forgot password?</Text>
                  </Pressable>
                  <AuthPrimaryButton disabled={actionLoading} label={actionLoading ? "Logging in…" : "Log In"} onPress={() => void handlePasswordLogin()} />
                </>
              ) : (
                <>
                  <Text style={styles.smsExplanation} variant="metadata">We will send a six-digit verification code to a mobile number already verified on a TaskLink account.</Text>
                  <AuthPrimaryButton disabled={sendingCode} icon="message-square" label={sendingCode ? "Sending code…" : "Send Verification Code"} onPress={() => void handleSendCode()} />
                </>
              )}

              <AuthErrorMessage message={submitError || error || undefined} />
            </View>

            <View style={styles.bottomArea}>
              <View style={styles.signupRow}>
                <Text style={styles.signupCopy} variant="body">Don&apos;t have an account?</Text>
                <Pressable accessibilityRole="button" onPress={() => router.push("/register" as Href)} style={styles.inlineAction}>
                  <Text style={styles.link} variant="button">Sign Up</Text>
                </Pressable>
              </View>
              <View style={styles.legalRow}>
                <LegalLink label="Terms" onPress={() => setPaymentPolicyOpen(true)} />
                <Text style={styles.footerDot}>·</Text>
                <LegalLink label="Privacy" onPress={() => router.push("/help" as Href)} />
                <Text style={styles.footerDot}>·</Text>
                <LegalLink label="Help" onPress={() => router.push("/help" as Href)} />
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <PaymentPolicyModal visible={paymentPolicyOpen} onClose={() => setPaymentPolicyOpen(false)} />
    </SafeAreaView>
  );
}

function LegalLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={styles.footerLinkButton}>
      <Text style={styles.footerLink} variant="metadata">{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: authColors.background },
  flex: { flex: 1 },
  content: { flexGrow: 1, width: "100%", maxWidth: 520, alignSelf: "center", paddingTop: 18 },
  greeting: { position: "relative", zIndex: 1, paddingHorizontal: 24, paddingBottom: 26, gap: 6 },
  title: { color: authColors.text },
  subtitle: { color: authColors.secondary },
  formSurface: { flexGrow: 1, minHeight: 470, paddingHorizontal: 24, paddingTop: 28, paddingBottom: 14, justifyContent: "space-between", gap: 24, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderTopWidth: 1, borderColor: "rgba(203,213,225,0.55)", backgroundColor: "rgba(255,255,255,0.88)" },
  form: { gap: 16 },
  forgotButton: { alignSelf: "flex-end", minHeight: 40, marginTop: -6, justifyContent: "center" },
  link: { color: authColors.primaryDark },
  smsExplanation: { color: authColors.secondary, lineHeight: 19 },
  bottomArea: { borderTopWidth: 1, borderTopColor: "rgba(203,213,225,0.45)" },
  signupRow: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", flexWrap: "wrap", gap: 4 },
  signupCopy: { color: authColors.secondary },
  inlineAction: { minHeight: 44, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
  legalRow: { minHeight: 32, flexDirection: "row", alignItems: "center", justifyContent: "center" },
  footerLinkButton: { minHeight: 32, justifyContent: "center", paddingHorizontal: 4 },
  footerLink: { color: authColors.muted },
  footerDot: { color: authColors.muted }
});
