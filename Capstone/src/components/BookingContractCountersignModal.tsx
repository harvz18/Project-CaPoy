import React from 'react'
import { ActivityIndicator, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native'
import { Text } from './AppText'
import { SignaturePad } from './SignaturePad'
import type { SignatureStrokes } from '../lib/booking-contracts'
import { neutralSelection } from '../theme/neumorphism'

type Props = {
  busy?: boolean
  error?: string
  onCancel: () => void
  onConfirm: (name: string, strokes: SignatureStrokes) => void
  providerName?: string
  visible: boolean
}

export const BookingContractCountersignModal: React.FC<Props> = ({ busy = false, error, onCancel, onConfirm, providerName, visible }) => {
  const [name, setName] = React.useState('')
  const [strokes, setStrokes] = React.useState<SignatureStrokes>([])
  const [accepted, setAccepted] = React.useState(false)

  React.useEffect(() => {
    if (!visible) { setName(''); setStrokes([]); setAccepted(false) }
  }, [visible])

  return <Modal animationType="fade" onRequestClose={() => { if (!busy) onCancel() }} transparent visible={visible}>
    <View style={styles.backdrop}>
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>Countersign booking</Text>
        <Text style={styles.copy}>You are accepting this booking for {providerName || 'your business'}. Draw your signature to save MULTIVENT’s retained agreement copy.</Text>
        <Text style={styles.label}>YOUR FULL NAME</Text>
        <TextInput accessibilityLabel="Provider electronic signature name" autoCapitalize="words" editable={!busy} maxLength={160} onChangeText={setName} placeholder="Type your full name" placeholderTextColor="#737C82" style={styles.input} value={name} />
        <Text style={styles.label}>DRAWN SIGNATURE</Text>
        <SignaturePad disabled={busy} onChange={setStrokes} value={strokes} />
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: accepted }} disabled={busy} onPress={() => setAccepted((value) => !value)} style={styles.consent}>
          <Text style={styles.box}>{accepted ? '✓' : ''}</Text><Text style={styles.consentText}>I agree to provide the booked service under this client-signed contract.</Text>
        </Pressable>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={onCancel} style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}><Text style={styles.secondaryText}>Cancel</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: busy }} disabled={busy} onPress={() => {
            if (!accepted) return
            onConfirm(name, strokes)
          }} style={({ pressed }) => [styles.primary, (!accepted || busy) && styles.disabled, pressed && styles.primaryPressed]}>
            {busy ? <ActivityIndicator color="#FFFFFF" size="small" /> : null}<Text style={styles.primaryText}>{busy ? 'Saving...' : 'Sign and accept'}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  </Modal>
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', backgroundColor: 'rgba(36, 28, 31, 0.42)', justifyContent: 'center', padding: 18 },
  card: { width: '100%', maxWidth: 520, maxHeight: '92%', borderRadius: 26, borderWidth: 1, borderColor: neutralSelection.edge, backgroundColor: neutralSelection.surface, padding: 20, gap: 10, boxShadow: neutralSelection.raisedShadow },
  title: { color: '#542033', fontSize: 23, fontWeight: '800', lineHeight: 30 }, copy: { color: '#59636B', fontSize: 13, lineHeight: 19, marginBottom: 3 }, label: { color: '#6B1E2E', fontSize: 11, fontWeight: '800', letterSpacing: 0.5, marginTop: 3 },
  input: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: neutralSelection.edge, backgroundColor: '#E2E7EA', boxShadow: neutralSelection.sunkenShadow, color: '#242424', fontSize: 15, paddingHorizontal: 13 },
  consent: { alignItems: 'flex-start', flexDirection: 'row', gap: 10, marginTop: 2, minHeight: 36 }, box: { alignItems: 'center', borderColor: '#6B1E2E', borderRadius: 6, borderWidth: 1, color: '#6B1E2E', fontSize: 14, fontWeight: '800', height: 22, justifyContent: 'center', textAlign: 'center', width: 22 }, consentText: { color: '#30363B', flex: 1, fontSize: 12, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end', marginTop: 2 }, primary: { alignItems: 'center', backgroundColor: neutralSelection.selectedSurface, borderColor: neutralSelection.selectedEdge, borderRadius: 23, borderWidth: 1, flexDirection: 'row', gap: 8, justifyContent: 'center', minHeight: 46, paddingHorizontal: 18, boxShadow: neutralSelection.selectedRaisedShadow }, primaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' }, secondary: { alignItems: 'center', backgroundColor: neutralSelection.surface, borderColor: neutralSelection.edge, borderRadius: 23, borderWidth: 1, justifyContent: 'center', minHeight: 46, paddingHorizontal: 18, boxShadow: neutralSelection.raisedShadow }, secondaryText: { color: '#6B1E2E', fontSize: 13, fontWeight: '800' }, disabled: { opacity: 0.55 }, pressed: { boxShadow: neutralSelection.sunkenShadow, transform: [{ scale: 0.98 }] }, primaryPressed: { boxShadow: 'inset 3px 3px 7px rgba(78, 6, 26, 0.55), inset -3px -3px 7px rgba(255,255,255,0.2)', transform: [{ scale: 0.98 }] }, error: { color: '#A01327', fontSize: 12, lineHeight: 18 },
})
