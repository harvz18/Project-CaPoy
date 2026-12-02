import { Href, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText as Text } from "../src/components/AppText";
import { PhilippineAddressPicker } from "../src/components/PhilippineAddressPicker";
import { AuthErrorMessage, AuthField, AuthHeader, AuthPrimaryButton, AuthRibbonArtwork, AuthSecondaryButton, AuthTextInput, RegistrationProgress, authColors } from "../src/components/auth/AuthUI";
import { useRegistration } from "../src/context/RegistrationContext";

export default function RegistrationAddressScreen() {
  const router = useRouter();
  const { draft, update } = useRegistration();
  const [attempted, setAttempted] = useState(false);
  const addressComplete = Boolean(draft.addressDetails.regionCode && draft.addressDetails.cityMunicipalityCode && draft.addressDetails.barangayCode);

  useEffect(() => {
    if (!draft.phoneVerified || !draft.phoneVerificationId) router.replace((draft.fullName.trim() ? "/register-phone" : "/register") as Href);
  }, [draft.fullName, draft.phoneVerificationId, draft.phoneVerified, router]);

  function updateAddress(updates: Partial<typeof draft.addressDetails>) {
    update({ addressDetails: { ...draft.addressDetails, ...updates } });
  }

  function continueRegistration() {
    setAttempted(true);
    if (!addressComplete) return;
    router.push("/register-security" as Href);
  }

  return (
    <SafeAreaView edges={["top", "bottom", "left", "right"]} style={styles.safeArea}>
      <AuthRibbonArtwork />
      <AuthHeader onBack={() => router.back()} step={{ current: 1, label: "Address" }} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.main}>
            <RegistrationProgress current={1} />
            <View style={styles.heading}>
              <Text accessibilityRole="header" style={styles.title} variant="authHeadline">Where are you located?</Text>
              <Text style={styles.subtitle} variant="body">Enter your residential address.</Text>
            </View>

            <AuthField hint="Optional" label="House / Building">
              <AuthTextInput onChangeText={(houseNumber) => updateAddress({ houseNumber })} placeholder="Unit 4B, Block 12" value={draft.addressDetails.houseNumber ?? ""} />
            </AuthField>
            <AuthField label="Street">
              <AuthTextInput onChangeText={(street) => updateAddress({ street })} placeholder="BS Aquino Drive" value={draft.addressDetails.street ?? ""} />
            </AuthField>

            <PhilippineAddressPicker authLayout value={draft.addressDetails} onChange={(addressDetails) => update({ addressDetails })} />
            {attempted && !addressComplete ? <AuthErrorMessage message="Select your region, city or municipality, and barangay." /> : null}
          </View>

          <View style={styles.buttons}>
            <AuthSecondaryButton label="Back" onPress={() => router.back()} style={styles.backButton} />
            <AuthPrimaryButton icon="arrow-right" label="Continue" onPress={continueRegistration} style={styles.continueButton} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: authColors.background },
  flex: { flex: 1 },
  content: { flexGrow: 1, width: "100%", maxWidth: 620, alignSelf: "center", justifyContent: "space-between", paddingHorizontal: 24, paddingTop: 14, paddingBottom: 8, gap: 28 },
  main: { gap: 18 },
  heading: { gap: 5 },
  title: { color: authColors.text },
  subtitle: { color: authColors.secondary },
  buttons: { flexDirection: "row", alignItems: "center", gap: 12 },
  backButton: { flex: 2 },
  continueButton: { flex: 3 }
});
