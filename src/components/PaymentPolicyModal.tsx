import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText as Text } from "./AppText";

type PaymentPolicyModalProps = {
  visible: boolean;
  onClose: () => void;
};

const sections = [
  {
    title: "1. Payment roles",
    paragraphs: [
      "TaskLink connects employers with taskers. It does not hold, transfer, or release tasker wages.",
      "The employer pays the tasker's full agreed wage directly. Any separate TASKLINK service fee is paid by the employer and is never deducted from the tasker's wage."
    ]
  },
  {
    title: "2. TASKLINK service fee",
    paragraphs: [
      "A service-fee obligation is created when an employer selects a tasker. The displayed fee is tied to that task, selected tasker, and agreed wage.",
      "The employer sends the exact displayed amount to TASKLINK's authorized GCash destination and uploads a genuine, complete receipt. The receipt is the primary evidence; a separate GCash reference number is not required."
    ]
  },
  {
    title: "3. Review and posting access",
    paragraphs: [
      "A submitted service-fee receipt is reviewed by an authorized Superadmin. Submission permits the employer to accept the selected tasker while review continues.",
      "Service-fee review does not stop an assigned tasker from starting, doing, or completing work. An employer with an unsettled fee may be unable to post another task until it is resolved."
    ]
  },
  {
    title: "4. Direct tasker payment",
    paragraphs: [
      "For cash, the employer pays the tasker directly. The tasker confirms only after receiving and counting the full amount, then shares the short-lived confirmation PIN with the employer to complete the acknowledgement.",
      "For GCash, the employer sends the agreed wage directly to the tasker's receiving details, marks it sent, and the tasker confirms after checking their own GCash account."
    ]
  },
  {
    title: "5. Completion and disputes",
    paragraphs: [
      "An employer can confirm a task as finished only after the tasker marks work complete and the direct wage payment is verified. The service fee is separate from the tasker's wage.",
      "If there is a payment issue, use Report Safety or Conduct Issue and select Payment. A PIN or in-app acknowledgement does not by itself resolve a dispute."
    ]
  },
  {
    title: "6. Receipts cancellations and refunds",
    paragraphs: [
      "Receipts are private payment evidence for the relevant task and authorized financial review. Altered, false, duplicate, or unrelated receipts may lead to rejection or account restrictions.",
      "When a task is cancelled after a receipt is submitted or verified, any credit or refund requires financial review and is not automatic."
    ]
  }
];

export function PaymentPolicyModal({ visible, onClose }: PaymentPolicyModalProps) {
  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View accessibilityViewIsModal style={styles.dialog}>
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <Text style={styles.eyebrow}>TASKLINK</Text>
              <Text accessibilityRole="header" style={styles.title}>Terms and Payment Policy</Text>
            </View>
            <Pressable accessibilityLabel="Close payment policy" accessibilityRole="button" hitSlop={10} onPress={onClose} style={styles.closeButton}>
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <Text style={styles.intro}>Please read these terms before making a payment, accepting a tasker, or confirming that a task is complete.</Text>
            {sections.map((section) => (
              <View key={section.title} style={styles.section}>
                <Text style={styles.sectionTitle}>{section.title}</Text>
                {section.paragraphs.map((paragraph) => <Text key={paragraph} style={styles.paragraph}>{paragraph}</Text>)}
              </View>
            ))}
            <Text style={styles.updated}>Effective December 2, 2026</Text>
          </ScrollView>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.doneButton}>
            <Text style={styles.doneText}>I Understand</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

export function PaymentPolicyLink({ label = "View payment terms" }: { label?: string }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => () => setVisible(false), []);
  return (
    <>
      <Pressable accessibilityRole="link" onPress={() => setVisible(true)} style={styles.linkButton}>
        <Text style={styles.linkText}>{label}</Text>
      </Pressable>
      <PaymentPolicyModal visible={visible} onClose={() => setVisible(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { alignItems: "center", backgroundColor: "rgba(10, 35, 33, 0.56)", flex: 1, justifyContent: "center", padding: 16 },
  dialog: { backgroundColor: "#FFFFFF", borderRadius: 20, maxHeight: "90%", maxWidth: 600, overflow: "hidden", width: "100%" },
  header: { alignItems: "flex-start", borderBottomColor: "#D9E4E0", borderBottomWidth: 1, flexDirection: "row", gap: 12, justifyContent: "space-between", padding: 20 },
  headerCopy: { flex: 1, gap: 3 },
  eyebrow: { color: "#007E75", fontSize: 11, fontWeight: "900", letterSpacing: 1.1 },
  title: { color: "#181C1C", fontSize: 21, fontWeight: "900", lineHeight: 27 },
  closeButton: { alignItems: "center", borderColor: "#B8CBC5", borderRadius: 8, borderWidth: 1, minHeight: 36, paddingHorizontal: 11, paddingVertical: 8 },
  closeText: { color: "#005C55", fontSize: 13, fontWeight: "900" },
  content: { gap: 18, padding: 20 },
  intro: { color: "#3E4947", fontSize: 14, lineHeight: 20 },
  section: { gap: 7 },
  sectionTitle: { color: "#181C1C", fontSize: 15, fontWeight: "900" },
  paragraph: { color: "#3E4947", fontSize: 14, lineHeight: 20 },
  updated: { color: "#5C6866", fontSize: 12, marginTop: 2 },
  doneButton: { alignItems: "center", backgroundColor: "#005C55", justifyContent: "center", minHeight: 52, paddingHorizontal: 18 },
  doneText: { color: "#FFFFFF", fontSize: 15, fontWeight: "900" },
  linkButton: { alignSelf: "flex-start", paddingVertical: 6 },
  linkText: { color: "#005C55", fontSize: 13, fontWeight: "900", textDecorationLine: "underline" }
});
