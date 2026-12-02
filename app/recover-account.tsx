import Feather from "@expo/vector-icons/Feather";
import { Href, useRouter } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText as Text } from "../src/components/AppText";
import { AuthField, AuthHeader, AuthPrimaryButton, AuthRibbonArtwork, AuthTextButton, AuthTextInput, authColors } from "../src/components/auth/AuthUI";
import { isDeliverableEmail, requestPasswordResetForEmail } from "../src/services/authService";

export default function RecoverAccountScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function requestReset() {
    if (!isDeliverableEmail(email)) {
      setError("Enter the real email address associated with an email-based TaskLink account.");
      return;
    }
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await requestPasswordResetForEmail(email);
      setMessage("If an account uses this email, Firebase sent password recovery instructions. Check your inbox and spam folder.");
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : "Unable to request a reset link.");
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
          {message ? (
            <View style={styles.successCard}>
              <View style={styles.successIcon}>
                <Feather accessibilityElementsHidden color={authColors.success} name="mail" size={28} />
              </View>
              <Text accessibilityRole="header" style={styles.successTitle} variant="sectionTitle">Check your email</Text>
              <Text accessibilityRole="status" style={styles.successMessage} variant="body">{message}</Text>
              <AuthPrimaryButton label="Return to Login" onPress={() => router.replace("/login")} style={styles.successButton} />
            </View>
          ) : (
            <View style={styles.formState}>
              <View style={styles.heading}>
                <Text accessibilityRole="header" style={styles.title} variant="authHeadline">Reset your password</Text>
                <Text style={styles.subtitle} variant="body">Enter the recovery email linked to your TASKLINK account. We will send instructions to reset your password.</Text>
              </View>

              <View style={styles.form}>
                <AuthField error={error} label="Recovery email">
                  <AuthTextInput autoCapitalize="none" autoComplete="email" error={Boolean(error)} icon="mail" keyboardType="email-address" onChangeText={(value) => { setEmail(value); setError(""); }} onSubmitEditing={() => void requestReset()} placeholder="juan.delacruz@email.com" returnKeyType="send" textContentType="emailAddress" value={email} />
                </AuthField>
                <AuthPrimaryButton disabled={busy} label={busy ? "Sending link…" : "Send Reset Link"} onPress={() => void requestReset()} />
                <Text style={styles.mobileNote} variant="metadata">Mobile-number password accounts use an internal Firebase alias and cannot receive email reset links. SMS login does not reset your password.</Text>
                <AuthTextButton label="Get recovery help" onPress={() => router.push("/help" as Href)} />
              </View>
            </View>
          )}

          {!message ? <AuthTextButton label="Return to Login" onPress={() => router.replace("/login")} /> : null}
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
