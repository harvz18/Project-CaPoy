import * as Clipboard from "expo-clipboard";
import { useEffect, useState } from "react";
import { Alert, Image, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText as Text, AppTextInput as TextInput } from "./AppText";
import { pickAndUploadPlatformFeeProof } from "../services/fileUploadService";
import { subscribeToPlatformFee } from "../services/platformRevenueService";
import { acceptTaskerApplication, submitTasklinkFeeAndAcceptWorker } from "../services/taskAcceptanceService";
import { PlatformFee } from "../types";

const actionableStatuses: PlatformFee["status"][] = ["pending_payment", "rejected", "overdue"];

type Props = {
  visible: boolean;
  taskId: string;
  workerId: string;
  workerName: string;
  onAccepted: () => void;
  onCancel: () => void;
};

/**
 * The one in-context service-fee flow.  It intentionally owns the uploaded
 * receipt until acceptance is confirmed so a picker, upload, retry, or review
 * transition never sends the employer away from their original Accept action.
 */
export function PlatformFeeAcceptanceModal({ visible, taskId, workerId, workerName, onAccepted, onCancel }: Props) {
  const [fee, setFee] = useState<PlatformFee>();
  const [reference, setReference] = useState("");
  const [receiptPath, setReceiptPath] = useState("");
  const [receiptName, setReceiptName] = useState("");
  const [receiptUri, setReceiptUri] = useState("");
  const [receiptMimeType, setReceiptMimeType] = useState("");
  const [message, setMessage] = useState("");
  const [phase, setPhase] = useState<"idle" | "preparing" | "uploading" | "submitting" | "accepting">("idle");

  const busy = phase !== "idle";
  const canSubmit = Boolean(
    fee
    && actionableStatuses.includes(fee.status)
    && fee.destination?.gcashAccountName?.trim()
    && fee.destination?.gcashNumber?.trim()
    && receiptPath
    && reference.trim().length >= 4
  );
  const canRetryAcceptance = fee?.status === "submitted_for_review";

  useEffect(() => {
    if (!visible || !taskId) return () => undefined;
    return subscribeToPlatformFee(taskId, setFee, (error) => setMessage(error.message));
  }, [taskId, visible]);

  useEffect(() => {
    if (!visible) return;
    setMessage("");
    setPhase("idle");
  }, [visible]);

  async function copyGcashNumber() {
    if (!fee?.destination?.gcashNumber) return;
    await Clipboard.setStringAsync(fee.destination.gcashNumber);
    setMessage("GCash number copied.");
  }

  async function uploadReceipt() {
    setMessage("");
    setPhase("preparing");
    try {
      // The existing private uploader both opens the picker and persists the
      // canonical proof.  The modal stays mounted when that native picker
      // temporarily backgrounds the app.
      setPhase("uploading");
      const uploaded = await pickAndUploadPlatformFeeProof(taskId);
      if (!uploaded) {
        setMessage("No receipt was selected. You can choose one when ready.");
        return;
      }
      setReceiptPath(uploaded.path);
      setReceiptName(uploaded.name);
      setReceiptUri(uploaded.uri);
      setReceiptMimeType(uploaded.mimeType);
      setMessage("Receipt ready. Enter the GCash transaction reference to continue.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to upload the receipt. Please retry.");
    } finally {
      setPhase("idle");
    }
  }

  async function submitAndAccept() {
    if (!canSubmit) return;
    setMessage("");
    setPhase("submitting");
    try {
      const result = await submitTasklinkFeeAndAcceptWorker(taskId, workerId, receiptPath, reference);
      if (!result.ok) {
        setMessage(`${result.message} Your payment receipt has been submitted; retry worker acceptance without paying again.`);
        return;
      }
      setPhase("accepting");
      onAccepted();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to submit the service-fee payment. Please retry.");
    } finally {
      setPhase("idle");
    }
  }

  async function retryAcceptance() {
    setMessage("");
    setPhase("accepting");
    try {
      await acceptTaskerApplication(taskId, workerId);
      onAccepted();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Worker acceptance could not be completed. Please retry.");
    } finally {
      setPhase("idle");
    }
  }

  function requestCancel() {
    if (busy) return;
    Alert.alert(
      "Cancel service-fee payment?",
      "If you already transferred money, keep your receipt. You can resume this outstanding TASKLINK service-fee payment later without paying again.",
      [
        { text: "Continue payment", style: "cancel" },
        { text: "Cancel", style: "destructive", onPress: onCancel }
      ]
    );
  }

  const processingLabel = phase === "idle"
    ? undefined
    : ({ preparing: "Preparing receipt…", uploading: "Uploading receipt…", submitting: "Submitting payment…", accepting: "Accepting worker…" } as const)[phase];
  const destinationUnavailable = Boolean(fee && (!fee.destination?.gcashAccountName?.trim() || !fee.destination?.gcashNumber?.trim()));

  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={requestCancel}>
      <View style={styles.backdrop}>
        <View accessibilityViewIsModal style={styles.dialog}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={styles.title}>TASKLINK Service Fee</Text>
            <Text style={styles.supporting}>Please settle the TASKLINK service fee before accepting this worker. Your selected worker will automatically be accepted once your payment receipt has been successfully submitted.</Text>

            {!fee ? <Text style={styles.note}>Preparing payment details…</Text> : <>
              <View style={styles.breakdown}>
                <Row label="Task" value={fee.taskTitle} />
                <Row label="Selected worker" value={workerName} />
                <Row label="Final agreed worker wage" value={`₱${fee.workerWage}`} />
                <Row label={`TASKLINK service fee (${(fee.rateBasisPoints / 100).toFixed(2)}%)`} value={`₱${fee.feeAmount}`} />
                <View style={styles.payable}><Text style={styles.payableLabel}>Amount payable to TASKLINK</Text><Text style={styles.payableValue}>₱{fee.feeAmount}</Text></View>
              </View>
              <Text style={styles.note}>The worker receives their full agreed wage separately. This payment is only TASKLINK's service fee.</Text>

              {destinationUnavailable ? <Text accessibilityRole="alert" style={styles.error}>TASKLINK's authorized GCash destination is unavailable. Payment submission is disabled; contact support before transferring money.</Text> : <View style={styles.destination}>
                <Text style={styles.destinationLabel}>Send exactly ₱{fee.feeAmount} to TASKLINK</Text>
                <Text style={styles.destinationName}>{fee.destination.gcashAccountName}</Text>
                <Pressable accessibilityRole="button" disabled={busy} onPress={() => void copyGcashNumber()} style={styles.numberButton}>
                  <Text style={styles.number}>{fee.destination.gcashNumber}</Text>
                  <Text style={styles.copy}>Copy account number</Text>
                </Pressable>
                {fee.destination.gcashQrImageUrl ? <Image accessibilityLabel="TASKLINK GCash QR code" resizeMode="contain" source={{ uri: fee.destination.gcashQrImageUrl }} style={styles.qrImage} /> : null}
                {fee.destination.instructions ? <Text style={styles.note}>{fee.destination.instructions}</Text> : null}
              </View>}

              {actionableStatuses.includes(fee.status) ? <>
                <Pressable accessibilityRole="button" disabled={busy || destinationUnavailable} onPress={() => void uploadReceipt()} style={[styles.outline, (busy || destinationUnavailable) && styles.disabled]}>
                  <Text style={styles.outlineText}>{receiptPath ? "Replace receipt" : "Select receipt"}</Text>
                </Pressable>
                {receiptUri ? <>
                  {receiptMimeType.startsWith("image/") ? <Image accessibilityLabel="Selected TASKLINK fee receipt" resizeMode="contain" source={{ uri: receiptUri }} style={styles.receiptPreview} /> : <Text style={styles.note}>PDF selected. It will be available to authorized financial reviewers after submission.</Text>}
                  <View style={styles.receiptRow}><Text numberOfLines={1} style={styles.receiptName}>{receiptName}</Text><Pressable accessibilityRole="button" disabled={busy} onPress={() => { setReceiptPath(""); setReceiptName(""); setReceiptUri(""); setReceiptMimeType(""); }}><Text style={styles.remove}>Remove</Text></Pressable></View>
                </> : null}
                <TextInput accessibilityLabel="GCash transaction reference" autoCapitalize="characters" maxLength={100} onChangeText={setReference} placeholder="GCash transaction reference" placeholderTextColor="#6E7977" style={styles.input} value={reference} />
                <Pressable accessibilityRole="button" disabled={busy || !canSubmit} onPress={() => void submitAndAccept()} style={[styles.primary, (busy || !canSubmit) && styles.disabled]}>
                  <Text style={styles.primaryText}>{processingLabel ?? "Submit Receipt & Accept Worker"}</Text>
                </Pressable>
              </> : null}

              {canRetryAcceptance ? <>
                <Text style={styles.partial}>Your receipt has been submitted and is awaiting financial verification. Worker acceptance did not finish yet; you do not need to pay again.</Text>
                <Pressable accessibilityRole="button" disabled={busy} onPress={() => void retryAcceptance()} style={[styles.primary, busy && styles.disabled]}><Text style={styles.primaryText}>{processingLabel ?? "Retry Worker Acceptance"}</Text></Pressable>
              </> : null}
            </>}
            {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
            <Pressable accessibilityRole="button" disabled={busy} onPress={requestCancel} style={[styles.cancel, busy && styles.disabled]}><Text style={styles.cancelText}>Cancel</Text></Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <View style={styles.row}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  backdrop: { alignItems: "center", backgroundColor: "rgba(0,0,0,0.48)", flex: 1, justifyContent: "center", padding: 16 },
  dialog: { backgroundColor: "#FFFFFF", borderRadius: 18, maxHeight: "92%", maxWidth: 560, overflow: "hidden", width: "100%" },
  content: { gap: 12, padding: 18 }, title: { color: "#181C1C", fontSize: 22, fontWeight: "900" },
  supporting: { color: "#3E4947", fontSize: 14, lineHeight: 20 }, breakdown: { backgroundColor: "#F1F4F3", borderRadius: 12, gap: 9, padding: 12 },
  row: { flexDirection: "row", gap: 12, justifyContent: "space-between" }, label: { color: "#3E4947", flex: 1, fontSize: 13 }, value: { color: "#181C1C", flex: 1, fontSize: 13, fontWeight: "800", textAlign: "right" },
  payable: { borderTopColor: "#BDC9C6", borderTopWidth: 1, marginTop: 3, paddingTop: 10 }, payableLabel: { color: "#005C55", fontSize: 14, fontWeight: "900" }, payableValue: { color: "#005C55", fontSize: 24, fontWeight: "900", marginTop: 2 },
  note: { color: "#3E4947", fontSize: 13, lineHeight: 18 }, destination: { backgroundColor: "#EAF8F1", borderColor: "#75B798", borderRadius: 12, borderWidth: 1, gap: 8, padding: 12 }, destinationLabel: { color: "#005C55", fontSize: 12, fontWeight: "900" }, destinationName: { color: "#181C1C", fontSize: 16, fontWeight: "900" },
  numberButton: { backgroundColor: "#FFFFFF", borderColor: "#005C55", borderRadius: 9, borderWidth: 1, gap: 2, padding: 12 }, number: { color: "#181C1C", fontSize: 18, fontWeight: "900" }, copy: { color: "#005C55", fontSize: 12, fontWeight: "900" }, qrImage: { backgroundColor: "#FFFFFF", borderRadius: 8, height: 200, width: "100%" },
  outline: { alignItems: "center", borderColor: "#005C55", borderRadius: 9, borderWidth: 1, justifyContent: "center", minHeight: 48 }, outlineText: { color: "#005C55", fontWeight: "900" }, receiptPreview: { alignSelf: "center", backgroundColor: "#F1F4F3", borderRadius: 8, height: 170, width: "100%" }, receiptRow: { alignItems: "center", flexDirection: "row", gap: 12, justifyContent: "space-between" }, receiptName: { color: "#3E4947", flex: 1, fontSize: 12, fontWeight: "700" }, remove: { color: "#BA1A1A", fontSize: 13, fontWeight: "900" },
  input: { backgroundColor: "#FFFFFF", borderColor: "#BDC9C6", borderRadius: 9, borderWidth: 1, color: "#181C1C", minHeight: 48, paddingHorizontal: 12 }, primary: { alignItems: "center", backgroundColor: "#005C55", borderRadius: 9, justifyContent: "center", minHeight: 50, paddingHorizontal: 10 }, primaryText: { color: "#FFFFFF", fontWeight: "900", textAlign: "center" }, cancel: { alignItems: "center", minHeight: 42, justifyContent: "center" }, cancelText: { color: "#005C55", fontWeight: "900" }, disabled: { opacity: 0.5 },
  error: { color: "#BA1A1A", fontWeight: "800", lineHeight: 19 }, partial: { color: "#855300", fontSize: 13, fontWeight: "700", lineHeight: 18 }, message: { color: "#3E4947", lineHeight: 19 }
});
