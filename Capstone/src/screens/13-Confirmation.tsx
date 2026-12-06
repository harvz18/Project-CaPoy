import React from 'react'
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import * as Print from 'expo-print'
import * as Sharing from 'expo-sharing'
import { Text } from '../components/AppText'
import { receiptDate, receiptMoney, verifiedReceiptHtml, type VerifiedPaymentReceipt } from '../lib/verified-receipt'

interface ConfirmationScreenProps {
  receipt?: VerifiedPaymentReceipt
  error?: string
  loading?: boolean
  onBack?: () => void
  onRetry?: () => void
  onViewBookingContract?: () => void
}

export const ConfirmationScreen: React.FC<ConfirmationScreenProps> = ({ receipt, error, loading, onBack, onRetry, onViewBookingContract }) => {
  const [busy, setBusy] = React.useState(false)
  const [actionError, setActionError] = React.useState('')

  const printReceipt = async () => {
    if (!receipt || busy) return
    setActionError('')
    const html = verifiedReceiptHtml(receipt)
    if (Platform.OS === 'web') {
      const windowToPrint = window.open('', '_blank')
      if (!windowToPrint) {
        setActionError('Allow pop-ups to print this receipt, then try again.')
        return
      }
      windowToPrint.document.open()
      windowToPrint.document.write(html)
      windowToPrint.document.close()
      windowToPrint.focus()
      windowToPrint.print()
      return
    }
    setBusy(true)
    try { await Print.printAsync({ html }) }
    catch { setActionError('Unable to print the receipt. Please try again.') }
    finally { setBusy(false) }
  }

  const saveReceipt = async () => {
    if (!receipt || busy) return
    setActionError('')
    const html = verifiedReceiptHtml(receipt)
    if (Platform.OS === 'web') {
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'multivent-payment-receipt.html'
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      return
    }
    setBusy(true)
    try {
      if (!await Sharing.isAvailableAsync()) throw new Error('Sharing is unavailable on this device.')
      const file = await Print.printToFileAsync({ html })
      await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', dialogTitle: 'Save payment receipt', UTI: 'com.adobe.pdf' })
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Unable to save the receipt. Please try again.')
    } finally { setBusy(false) }
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to booking details" onPress={onBack} style={styles.back}><Text style={styles.backText}>{'‹'} Booking details</Text></Pressable>
        <Text accessibilityRole="header" style={styles.title}>Payment receipt</Text>
        {loading ? <View style={styles.state}><ActivityIndicator color="#6B1E2E" /><Text style={styles.muted}>Loading verified payment…</Text></View> : null}
        {!loading && (error || !receipt) ? <View style={styles.state}><Text accessibilityRole="alert" style={styles.error}>{error || 'No verified receipt is available.'}</Text><Pressable accessibilityRole="button" onPress={onRetry} style={styles.secondary}><Text style={styles.secondaryText}>Try again</Text></Pressable></View> : null}
        {!loading && receipt ? <>
          <View style={styles.card}>
            <View style={styles.seal}><Text style={styles.sealText}>✓ PAYMENT VERIFIED</Text></View>
            {receipt.environment === 'test' ? <Text style={styles.test}>TEST PAYMENT</Text> : null}
            <Text style={styles.event}>{receipt.eventName}</Text>
            <Text style={styles.muted}>Payment ID: {receipt.paymentId}</Text>
            <Text style={styles.muted}>Verified: {receiptDate(receipt.verifiedAt)} (Manila)</Text>
            <Text style={styles.muted}>{receipt.paymentType === 'deposit' ? 'Downpayment' : 'Full payment'}</Text>
            <View style={styles.divider} />
            {receipt.items.map((item) => <View key={item.id} style={styles.item}>
              <Text style={styles.itemTitle}>{item.name}</Text>
              <ReceiptRow label="Service" value={receiptMoney(item.serviceSubtotal)} />
              <ReceiptRow label="Platform fee" value={receiptMoney(item.platformFee)} />
              <ReceiptRow label="Charge" value={receiptMoney(item.totalCharge)} />
              <ReceiptRow label="Paid" value={receiptMoney(item.amountPaid)} />
              <ReceiptRow label="Balance after payment" value={receiptMoney(item.remainingBalance)} />
            </View>)}
            <ReceiptRow label="Service subtotal" value={receiptMoney(receipt.serviceSubtotal)} />
            <ReceiptRow label="Platform fee" value={receiptMoney(receipt.platformFee)} />
            <ReceiptRow label="Total charge" value={receiptMoney(receipt.totalCharge)} strong />
            <ReceiptRow label="Amount paid" value={receiptMoney(receipt.amountPaid)} strong />
            <ReceiptRow label="Remaining balance after this payment" value={receiptMoney(receipt.remainingBalance)} strong />
            <Text style={styles.note}>This receipt verifies this payment only. The balance is the amount remaining immediately after this payment; later payments or adjustments are not reflected.</Text>
          </View>
          {actionError ? <Text accessibilityRole="alert" style={styles.error}>{actionError}</Text> : null}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => void printReceipt()} style={styles.primary}><Text style={styles.primaryText}>Print receipt</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => void saveReceipt()} style={styles.secondary}><Text style={styles.secondaryText}>{busy ? 'Preparing…' : Platform.OS === 'web' ? 'Save receipt' : 'Save or share PDF'}</Text></Pressable>
            {onViewBookingContract ? <Pressable accessibilityRole="button" disabled={busy} onPress={onViewBookingContract} style={styles.secondary}><Text style={styles.secondaryText}>View signed contract</Text></Pressable> : null}
          </View>
        </> : null}
      </ScrollView>
    </View>
  )
}

const ReceiptRow = ({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) => (
  <View style={styles.row}><Text style={[styles.rowLabel, strong && styles.strong]}>{label}</Text><Text style={[styles.rowValue, strong && styles.strong]}>{value}</Text></View>
)

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#E9EDF0' },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', padding: 20, paddingBottom: 48 },
  back: { minHeight: 44, justifyContent: 'center' }, backText: { color: '#6B1E2E', fontSize: 15, fontWeight: '700' },
  title: { color: '#542033', fontSize: 24, lineHeight: 32, fontWeight: '800', marginVertical: 14 },
  state: { gap: 14, padding: 24, alignItems: 'center' },
  card: { borderWidth: 1, borderColor: '#D4DADC', borderRadius: 16, backgroundColor: '#FFFFFF', padding: 20, gap: 6 },
  seal: { alignSelf: 'flex-start', borderWidth: 2, borderColor: '#28664A', borderRadius: 18, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 8 },
  sealText: { color: '#28664A', fontWeight: '800', fontSize: 12 }, test: { color: '#9D1826', fontSize: 13, fontWeight: '800' },
  event: { color: '#242424', fontSize: 18, lineHeight: 24, fontWeight: '700' },
  muted: { color: '#59636B', fontSize: 13, lineHeight: 19 },
  divider: { height: 1, backgroundColor: '#D4DADC', marginVertical: 10 },
  item: { borderBottomWidth: 1, borderBottomColor: '#E2E5E7', paddingBottom: 10, marginBottom: 8 },
  itemTitle: { color: '#242424', fontSize: 15, lineHeight: 21, fontWeight: '700', marginBottom: 5 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 3 },
  rowLabel: { flex: 1, color: '#4B555D', fontSize: 13, lineHeight: 19 }, rowValue: { color: '#242424', fontSize: 13, lineHeight: 19, textAlign: 'right' },
  strong: { color: '#542033', fontWeight: '800' }, note: { color: '#59636B', fontSize: 12, lineHeight: 18, marginTop: 12 },
  actions: { gap: 10, marginTop: 16 }, primary: { minHeight: 48, borderRadius: 24, backgroundColor: '#6B1E2E', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  primaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' }, secondary: { minHeight: 48, borderRadius: 24, borderWidth: 1, borderColor: '#6B1E2E', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  secondaryText: { color: '#6B1E2E', fontSize: 14, fontWeight: '700' }, error: { color: '#A01327', fontSize: 13, lineHeight: 19, marginTop: 10 },
})
