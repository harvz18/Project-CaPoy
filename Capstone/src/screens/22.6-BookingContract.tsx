import React from 'react'
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { Text } from '../components/AppText'
import { SignaturePad } from '../components/SignaturePad'
import { neutralSelection } from '../theme/neumorphism'
import {
  getBookingContractUrl,
  getSignedAgreementCertificateUrl,
  loadBookingContract,
  signBookingContract,
  type BookingContract,
} from '../lib/booking-contracts'

export const BookingContractScreen: React.FC<{ bookingId: string; canSign?: boolean; onBack: () => void }> = ({ bookingId, canSign = true, onBack }) => {
  const [contract, setContract] = React.useState<BookingContract>()
  const [signerName, setSignerName] = React.useState('')
  const [signatureStrokes, setSignatureStrokes] = React.useState<import('../lib/booking-contracts').SignatureStrokes>([])
  const [accepted, setAccepted] = React.useState(false)
  const [loading, setLoading] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const [notice, setNotice] = React.useState('')

  const reload = React.useCallback(async () => {
    setLoading(true)
    setError('')
    try { setContract(await loadBookingContract(bookingId)) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to load this booking contract.') }
    finally { setLoading(false) }
  }, [bookingId])
  React.useEffect(() => { void reload() }, [reload])

  const openProviderContract = async (download: boolean) => {
    if (!contract?.contractObjectPath || !contract.filename || busy) return
    setBusy(true); setError('')
    try { await Linking.openURL(await getBookingContractUrl(contract.contractObjectPath, contract.filename, download)) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to open the provider contract.') }
    finally { setBusy(false) }
  }

  const openCertificate = async (download: boolean) => {
    const certificatePath = contract?.providerSignatureCertificatePath ?? contract?.signatureCertificatePath
    if (!certificatePath || busy) return
    setBusy(true); setError('')
    try { await Linking.openURL(await getSignedAgreementCertificateUrl(certificatePath, download)) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to open the signed agreement certificate.') }
    finally { setBusy(false) }
  }

  const sign = async () => {
    if (!contract || busy) return
    if (!accepted) { setError('Review the provider contract and confirm your agreement before signing.'); return }
    setBusy(true); setError(''); setNotice('')
    try {
      const updated = await signBookingContract(contract, signerName, signatureStrokes)
      setContract(updated)
      setNotice('Your typed electronic signature and certificate were saved with this booking.')
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to sign this booking contract.') }
    finally { setBusy(false) }
  }

  return <View style={styles.screen}><ScrollView contentContainerStyle={styles.content}>
    <Pressable accessibilityRole="button" onPress={onBack} style={styles.back}><Text style={styles.backText}>{'<'} Booking details</Text></Pressable>
    <Text accessibilityRole="header" style={styles.title}>Provider Contract</Text>
    <Text style={styles.copy}>Review the provider's published terms before the booking is confirmed or paid. Your signature is saved against this exact version.</Text>
    <View style={styles.card}>
      {loading ? <ActivityIndicator color="#6B1E2E" /> : contract ? <>
        {!contract.contractRequired ? <Text style={styles.copy}>This provider has not published a contract for this booking. No signature is required.</Text> : <>
          <Text style={styles.label}>{contract.signed ? 'SIGNED CONTRACT' : 'ACTIVE PROVIDER CONTRACT'}</Text>
          <Text style={styles.filename}>{contract.filename ?? 'Provider contract'}</Text>
          {contract.createdAt ? <Text style={styles.copy}>Published {new Date(contract.createdAt).toLocaleDateString('en-PH')}</Text> : null}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => void openProviderContract(false)} style={styles.secondary}><Text style={styles.secondaryText}>View contract</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => void openProviderContract(true)} style={styles.secondary}><Text style={styles.secondaryText}>Download contract</Text></Pressable>
          </View>
          {contract.signed ? <>
            <Text style={styles.signed}>Signed by {contract.signerName ?? 'Client'} on {contract.signedAt ? new Date(contract.signedAt).toLocaleString('en-PH') : 'the recorded date'}.</Text>
            <Text style={styles.signed}>{contract.providerSigned ? `Countersigned by ${contract.providerSignerName ?? 'Provider'} on ${contract.providerSignedAt ? new Date(contract.providerSignedAt).toLocaleString('en-PH') : 'the recorded date'}.` : 'Awaiting the provider’s countersignature.'}</Text>
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => void openCertificate(false)} style={styles.secondary}><Text style={styles.secondaryText}>{contract.providerSigned ? 'View signed agreement' : 'View signature certificate'}</Text></Pressable>
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => void openCertificate(true)} style={styles.secondary}><Text style={styles.secondaryText}>{contract.providerSigned ? 'Download signed agreement' : 'Download certificate'}</Text></Pressable>
            </View>
          </> : canSign ? <>
            <Text style={styles.label}>ELECTRONIC SIGNATURE</Text>
            <TextInput accessibilityLabel="Typed electronic signature" autoCapitalize="words" value={signerName} onChangeText={setSignerName} maxLength={160} placeholder="Type your full name" placeholderTextColor="#737C82" style={styles.input} />
            <SignaturePad onChange={setSignatureStrokes} value={signatureStrokes} />
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: accepted }} onPress={() => { setAccepted((value) => !value); setError('') }} style={styles.consent}><Text style={styles.box}>{accepted ? '✓' : ''}</Text><Text style={styles.consentText}>I reviewed this provider contract and electronically agree to its terms for this booking.</Text></Pressable>
            <Text style={styles.disclaimer}>Your drawn signature, typed name, signing time, contract version, and PDF agreement certificate are retained. This does not by itself determine legal enforceability.</Text>
            <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: busy }} disabled={busy} onPress={() => void sign()} style={({ pressed }) => [styles.primary, busy && styles.disabled, pressed && !busy && styles.primaryPressed]}><Text style={styles.primaryText}>{busy ? 'Saving signature...' : 'Sign and save agreement'}</Text></Pressable>
          </> : <Text style={styles.copy}>The client has not signed this provider contract yet. You can review the active PDF here; the booking cannot be confirmed until the client completes their signature.</Text>}
        </>}
      </> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
      {!loading && error && !busy ? <Pressable accessibilityRole="button" onPress={() => void reload()} style={styles.secondary}><Text style={styles.secondaryText}>Retry</Text></Pressable> : null}
    </View>
  </ScrollView></View>
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#E9EDF0' }, content: { width: '100%', maxWidth: 620, alignSelf: 'center', padding: 20, paddingBottom: 48 },
  back: { minHeight: 44, justifyContent: 'center' }, backText: { color: '#6B1E2E', fontSize: 15, fontWeight: '700' }, title: { color: '#542033', fontSize: 24, lineHeight: 32, fontWeight: '800', marginVertical: 12 }, copy: { color: '#59636B', fontSize: 14, lineHeight: 21 },
  card: { backgroundColor: neutralSelection.surface, borderRadius: 18, borderWidth: 1, borderColor: neutralSelection.edge, padding: 20, gap: 12, marginTop: 20, boxShadow: neutralSelection.raisedShadow }, label: { color: '#28664A', fontSize: 12, fontWeight: '800' }, filename: { color: '#242424', fontSize: 16, lineHeight: 22, fontWeight: '700' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, secondary: { minHeight: 44, borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 22, backgroundColor: neutralSelection.surface, paddingHorizontal: 16, justifyContent: 'center', alignItems: 'center', boxShadow: neutralSelection.raisedShadow }, secondaryText: { color: '#6B1E2E', fontSize: 13, fontWeight: '700' },
  input: { minHeight: 46, borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 12, backgroundColor: neutralSelection.surface, color: '#1B1C1C', fontSize: 15, paddingHorizontal: 12, boxShadow: neutralSelection.sunkenShadow }, consent: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 44 }, box: { width: 22, height: 22, borderWidth: 1, borderColor: '#6B1E2E', borderRadius: 5, backgroundColor: neutralSelection.surface, color: '#6B1E2E', fontSize: 15, fontWeight: '800', textAlign: 'center', boxShadow: neutralSelection.sunkenShadow }, consentText: { flex: 1, color: '#242424', fontSize: 13, lineHeight: 19 }, disclaimer: { color: '#59636B', fontSize: 12, lineHeight: 18 },
  primary: { minHeight: 48, borderWidth: 1, borderColor: 'rgba(255,255,255,0.24)', borderRadius: 24, backgroundColor: '#6B1E2E', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, boxShadow: '6px 7px 13px rgba(78, 6, 26, 0.42), -3px -3px 7px rgba(255, 255, 255, 0.50)' }, primaryPressed: { boxShadow: 'inset 3px 3px 7px rgba(44, 3, 15, 0.66), inset -3px -3px 7px rgba(143, 48, 72, 0.46)', transform: [{ scale: 0.99 }] }, primaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' }, disabled: { opacity: 0.6 }, signed: { color: '#28664A', fontSize: 13, lineHeight: 19 }, error: { color: '#A01327', fontSize: 13, lineHeight: 19 }, notice: { color: '#28664A', fontSize: 13, lineHeight: 19 },
})
