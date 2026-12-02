import Feather from "@expo/vector-icons/Feather";
import { LinearGradient } from "expo-linear-gradient";
import { PropsWithChildren, useRef, useState } from "react";
import {
  Pressable,
  StyleProp,
  StyleSheet,
  TextInput as NativeTextInput,
  TextInputInstance,
  TextInputProps,
  View,
  ViewStyle
} from "react-native";
import { AppText as Text, AppTextInput as TextInput } from "../AppText";
import { sanitizeOtpInput } from "../../utils/otp";

export const authColors = {
  primary: "#115E59",
  primaryDark: "#0F766E",
  primaryLight: "#CCFBF1",
  brightTeal: "#14B8A6",
  background: "#F8FAFC",
  surface: "#FFFFFF",
  input: "#F1F5F9",
  text: "#0F172A",
  secondary: "#475569",
  muted: "#64748B",
  border: "#CBD5E1",
  error: "#DC2626",
  success: "#059669"
};

type RegistrationStep = { current: 0 | 1 | 2; label: string };

/** Responsive code-native approximation of the Stitch frosted teal ribbons. */
export function AuthRibbonArtwork({ full = false }: { full?: boolean }) {
  return (
    <View accessibilityElementsHidden pointerEvents="none" style={[styles.ribbonLayer, full && styles.ribbonLayerFull]}>
      <LinearGradient colors={["rgba(20,184,166,0)", "rgba(20,184,166,0.34)", "rgba(207,250,246,0.12)"]} end={{ x: 1, y: 0.5 }} start={{ x: 0, y: 0.5 }} style={[styles.ribbon, styles.ribbonOne]} />
      <LinearGradient colors={["rgba(240,253,250,0.2)", "rgba(13,148,136,0.25)", "rgba(255,255,255,0.78)"]} end={{ x: 1, y: 0.2 }} start={{ x: 0, y: 0.8 }} style={[styles.ribbon, styles.ribbonTwo]} />
      <LinearGradient colors={["rgba(15,118,110,0)", "rgba(45,212,191,0.26)", "rgba(255,255,255,0.36)"]} end={{ x: 0.9, y: 0 }} start={{ x: 0, y: 1 }} style={[styles.ribbon, styles.ribbonThree]} />
      <LinearGradient colors={["rgba(248,250,252,0)", authColors.background]} locations={[0, 1]} style={styles.ribbonFade} />
      {full ? (
        <View style={styles.bottomRibbonGroup}>
          <LinearGradient colors={["rgba(45,212,191,0.32)", "rgba(240,253,250,0.1)", "rgba(255,255,255,0)"]} end={{ x: 1, y: 0 }} start={{ x: 0, y: 0.7 }} style={[styles.ribbon, styles.bottomRibbonOne]} />
          <LinearGradient colors={["rgba(20,184,166,0.2)", "rgba(255,255,255,0.42)", "rgba(15,118,110,0)"]} end={{ x: 1, y: 0.5 }} start={{ x: 0, y: 0.5 }} style={[styles.ribbon, styles.bottomRibbonTwo]} />
        </View>
      ) : null}
    </View>
  );
}

export function AuthHeader({ onBack, onHelp, step }: { onBack?: () => void; onHelp?: () => void; step?: RegistrationStep }) {
  return (
    <View style={styles.header}>
      {onBack ? (
        <Pressable accessibilityLabel="Go back" accessibilityRole="button" onPress={onBack} style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
          <Feather accessibilityElementsHidden color={authColors.text} name="arrow-left" size={22} />
        </Pressable>
      ) : <Text style={styles.headerWordmark} variant="sectionTitleSmall">TASKLINK</Text>}
      {step ? (
        <View accessibilityLabel={`Step ${step.current + 1} of 3, ${step.label}`} style={styles.stepPill}>
          <Text style={styles.stepPillCurrent} variant="badge">Step {step.current + 1} of 3</Text>
          <Text style={styles.stepPillLabel} variant="badge">· {step.label}</Text>
        </View>
      ) : onBack ? (
        <View style={styles.wordmarkPill}>
          <Text style={styles.wordmarkPillText} variant="badge">TASKLINK</Text>
        </View>
      ) : onHelp ? (
        <Pressable accessibilityLabel="Open help" accessibilityRole="button" onPress={onHelp} style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
          <Feather accessibilityElementsHidden color={authColors.primaryDark} name="help-circle" size={20} />
        </Pressable>
      ) : <View style={styles.headerSpacer} />}
    </View>
  );
}

export function AuthField({ children, error, hint, label }: PropsWithChildren<{ error?: string; hint?: string; label: string }>) {
  return (
    <View style={styles.field}>
      <View style={styles.fieldLabelRow}>
        <Text style={styles.label} variant="button">{label}</Text>
        {hint ? <Text style={styles.fieldHint} variant="metadata">{hint}</Text> : null}
      </View>
      {children}
      {error ? <AuthErrorMessage message={error} /> : null}
    </View>
  );
}

export function PhoneNumberInput({ actionDisabled, actionLabel, editable = true, error, onAction, onChangeText, value }: {
  actionDisabled?: boolean;
  actionLabel?: string;
  editable?: boolean;
  error?: boolean;
  onAction?: () => void;
  onChangeText: (value: string) => void;
  value: string;
}) {
  return (
    <View style={[styles.inputShell, error && styles.inputError, !editable && styles.disabled]}>
      <Text allowFontScaling={false} style={styles.prefix} variant="button">+63</Text>
      <View style={styles.prefixDivider} />
      <TextInput accessibilityLabel="Philippine mobile number" autoComplete="tel" editable={editable} keyboardType="phone-pad" maxLength={18} onChangeText={onChangeText} placeholder="917 482 1903" placeholderTextColor="#94A3B8" style={styles.phoneInput} textContentType="telephoneNumber" value={value} />
      {actionLabel && onAction ? (
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(actionDisabled) }} disabled={actionDisabled} onPress={onAction} style={({ pressed }) => [styles.inputAction, actionDisabled && styles.disabled, pressed && !actionDisabled && styles.pressed]}>
          <Text style={styles.inputActionText} variant="button">{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function PasswordInput({ error, label, ...props }: TextInputProps & { error?: boolean; label: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <AuthField label={label}>
      <View style={[styles.inputShell, error && styles.inputError]}>
        <TextInput {...props} accessibilityLabel={label} autoCapitalize="none" autoComplete={props.autoComplete ?? "password"} placeholderTextColor="#94A3B8" secureTextEntry={!visible} style={styles.passwordInput} textContentType={props.textContentType ?? "password"} />
        <Pressable accessibilityLabel={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`} accessibilityRole="button" onPress={() => setVisible((current) => !current)} style={styles.visibilityButton}>
          <Feather accessibilityElementsHidden color={authColors.secondary} name={visible ? "eye-off" : "eye"} size={20} />
        </Pressable>
      </View>
    </AuthField>
  );
}

export function AuthTextInput({ error, icon, style, ...props }: TextInputProps & { error?: boolean; icon?: keyof typeof Feather.glyphMap }) {
  if (!icon) return <TextInput {...props} placeholderTextColor="#94A3B8" style={[styles.textInput, error && styles.inputError, style]} />;
  return (
    <View style={[styles.inputShell, error && styles.inputError, style]}>
      <Feather accessibilityElementsHidden color={authColors.secondary} name={icon} size={20} style={styles.inputIcon} />
      <TextInput {...props} placeholderTextColor="#94A3B8" style={styles.iconTextInput} />
    </View>
  );
}

export function OtpInput({ onChangeText, value }: { onChangeText: (value: string) => void; value: string }) {
  const inputRef = useRef<TextInputInstance>(null);
  const digits = Array.from({ length: 6 }, (_, index) => value[index] ?? "");
  const activeIndex = Math.min(value.length, 5);
  return (
    <Pressable accessible={false} onPress={() => inputRef.current?.focus()} style={styles.otpGroup}>
      {digits.map((digit, index) => (
        <View key={index} pointerEvents="none" style={[styles.otpCell, digit && styles.otpCellFilled, index === activeIndex && value.length < 6 && styles.otpCellActive]}>
          <Text style={styles.otpDigit} variant="sectionTitleSmall">{digit}</Text>
        </View>
      ))}
      <NativeTextInput ref={inputRef} accessibilityLabel="Six-digit verification code" autoComplete="sms-otp" caretHidden keyboardType="number-pad" maxLength={6} onChangeText={(next) => onChangeText(sanitizeOtpInput(next))} style={styles.hiddenOtpInput} textContentType="oneTimeCode" value={value} />
    </Pressable>
  );
}

export function AuthMethodTabs({ onChange, value }: { onChange: (value: "password" | "sms") => void; value: "password" | "sms" }) {
  return (
    <View accessibilityRole="tablist" style={styles.methodTabs}>
      {(["password", "sms"] as const).map((method) => {
        const selected = value === method;
        return (
          <Pressable key={method} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => onChange(method)} style={[styles.methodTab, selected && styles.methodTabActive]}>
            <Text style={[styles.methodTabText, selected && styles.methodTabTextActive]} variant="button">{method === "password" ? "Password" : "SMS Code"}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function AuthPrimaryButton({ disabled, icon, label, onPress, style }: { disabled?: boolean; icon?: keyof typeof Feather.glyphMap; label: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.primaryButton, style, disabled && styles.disabled, pressed && !disabled && styles.pressed]}>
      <LinearGradient colors={[authColors.primary, authColors.primaryDark]} end={{ x: 1, y: 0.5 }} start={{ x: 0, y: 0.5 }} style={styles.primaryButtonGradient}>
        <Text style={styles.primaryButtonText} variant="button">{label}</Text>
        {icon ? <Feather accessibilityElementsHidden color="#FFFFFF" name={icon} size={18} /> : null}
      </LinearGradient>
    </Pressable>
  );
}

export function AuthSecondaryButton({ label, onPress, style }: { label: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.secondaryButton, style, pressed && styles.pressed]}>
      <Text style={styles.secondaryButtonText} variant="button">{label}</Text>
    </Pressable>
  );
}

export function AuthErrorMessage({ message }: { message?: string }) {
  if (!message) return null;
  return <Text accessibilityRole="alert" style={styles.errorText} variant="metadata">{message}</Text>;
}

export function RegistrationProgress({ current }: { current: 0 | 1 | 2 }) {
  return (
    <View accessibilityLabel={`Registration step ${current + 1} of 3`} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: 3, now: current + 1 }} style={styles.progress}>
      {[0, 1, 2].map((step) => <View key={step} style={[styles.progressLine, step <= current && styles.progressLineActive]} />)}
    </View>
  );
}

export function AuthTextButton({ disabled, label, onPress }: { disabled?: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.textButton, disabled && styles.disabled, pressed && !disabled && styles.pressed]}>
      <Text style={styles.textButtonLabel} variant="button">{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  ribbonLayer: { position: "absolute", top: 0, left: 0, right: 0, height: 210, overflow: "hidden", zIndex: 0 },
  ribbonLayerFull: { bottom: 0, height: undefined },
  ribbon: { position: "absolute", borderRadius: 999 },
  ribbonOne: { width: 350, height: 54, top: -10, right: -105, transform: [{ rotate: "18deg" }] },
  ribbonTwo: { width: 360, height: 38, top: 35, right: -118, transform: [{ rotate: "27deg" }] },
  ribbonThree: { width: 285, height: 28, top: 76, right: -90, transform: [{ rotate: "34deg" }] },
  ribbonFade: { position: "absolute", left: 0, right: 0, top: 90, height: 120 },
  bottomRibbonGroup: { position: "absolute", left: 0, right: 0, bottom: 0, height: 300, overflow: "hidden" },
  bottomRibbonOne: { width: 390, height: 82, bottom: 28, left: -180, transform: [{ rotate: "58deg" }] },
  bottomRibbonTwo: { width: 420, height: 48, bottom: 0, left: -210, transform: [{ rotate: "62deg" }] },
  header: { position: "relative", zIndex: 2, minHeight: 68, paddingHorizontal: 24, paddingTop: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headerButton: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: "rgba(203,213,225,0.75)", backgroundColor: "rgba(255,255,255,0.86)", shadowColor: "#0F172A", shadowOpacity: 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  headerSpacer: { width: 48, height: 48 },
  headerWordmark: { color: authColors.primary, letterSpacing: 1.5 },
  wordmarkPill: { minHeight: 32, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", borderRadius: 999, borderWidth: 1, borderColor: "rgba(203,213,225,0.75)", backgroundColor: "rgba(255,255,255,0.88)" },
  wordmarkPillText: { color: authColors.primary, letterSpacing: 1.2 },
  stepPill: { minHeight: 32, paddingHorizontal: 13, flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, borderWidth: 1, borderColor: "rgba(203,213,225,0.75)", backgroundColor: "rgba(255,255,255,0.9)" },
  stepPillCurrent: { color: authColors.primaryDark },
  stepPillLabel: { color: authColors.muted },
  field: { gap: 7 },
  fieldLabelRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  label: { color: authColors.text },
  fieldHint: { color: authColors.secondary },
  inputShell: { minHeight: 52, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: authColors.border, borderRadius: 12, backgroundColor: authColors.input, overflow: "hidden" },
  inputError: { borderColor: authColors.error },
  prefix: { paddingLeft: 16, paddingRight: 13, color: authColors.primaryDark },
  prefixDivider: { width: 1, height: 28, backgroundColor: authColors.border },
  phoneInput: { flex: 1, minHeight: 50, paddingHorizontal: 13, color: authColors.text },
  inputAction: { minWidth: 70, minHeight: 40, marginRight: 6, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: "rgba(15,118,110,0.5)", backgroundColor: authColors.surface },
  inputActionText: { color: authColors.primaryDark },
  passwordInput: { flex: 1, minHeight: 50, paddingLeft: 16, paddingRight: 4, color: authColors.text },
  visibilityButton: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  textInput: { minHeight: 52, paddingHorizontal: 16, borderWidth: 1, borderColor: authColors.border, borderRadius: 12, backgroundColor: authColors.input, color: authColors.text },
  inputIcon: { marginLeft: 16, marginRight: 10 },
  iconTextInput: { flex: 1, minHeight: 50, paddingRight: 14, color: authColors.text },
  otpGroup: { position: "relative", width: "100%", maxWidth: 360, alignSelf: "center", flexDirection: "row", gap: 8 },
  otpCell: { flex: 1, minWidth: 0, height: 56, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: "#D7E0EA", backgroundColor: "rgba(241,245,249,0.92)" },
  otpCellFilled: { borderColor: "rgba(15,118,110,0.65)", backgroundColor: "rgba(17,94,89,0.1)" },
  otpCellActive: { borderColor: authColors.brightTeal, backgroundColor: authColors.surface },
  otpDigit: { color: authColors.text },
  hiddenOtpInput: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, opacity: 0.01, color: "transparent" },
  methodTabs: { minHeight: 48, padding: 4, flexDirection: "row", borderRadius: 12, borderWidth: 1, borderColor: "rgba(203,213,225,0.7)", backgroundColor: authColors.input },
  methodTab: { flex: 1, minHeight: 40, alignItems: "center", justifyContent: "center", borderRadius: 9 },
  methodTabActive: { borderWidth: 1, borderColor: "rgba(15,118,110,0.36)", backgroundColor: authColors.surface },
  methodTabText: { color: authColors.muted },
  methodTabTextActive: { color: authColors.text },
  primaryButton: { minHeight: 52, borderRadius: 14, shadowColor: authColors.brightTeal, shadowOpacity: 0.28, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 5 },
  primaryButtonGradient: { minHeight: 52, paddingHorizontal: 20, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, borderRadius: 14 },
  primaryButtonText: { color: "#FFFFFF" },
  secondaryButton: { minHeight: 52, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", borderRadius: 14, borderWidth: 1, borderColor: "rgba(203,213,225,0.8)", backgroundColor: authColors.surface },
  secondaryButtonText: { color: authColors.text },
  errorText: { color: authColors.error },
  progress: { flexDirection: "row", gap: 9 },
  progressLine: { flex: 1, height: 5, borderRadius: 3, backgroundColor: "#E2E8F0" },
  progressLineActive: { backgroundColor: authColors.primaryDark },
  textButton: { minHeight: 44, paddingHorizontal: 8, alignItems: "center", justifyContent: "center" },
  textButtonLabel: { color: authColors.primaryDark },
  disabled: { opacity: 0.52 },
  pressed: { opacity: 0.72 }
});
