import React from 'react'
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import * as DocumentPicker from 'expo-document-picker'
import { Text } from '../components/AppText'
import { getProviderContractUrl, loadProviderContract, uploadProviderContract, type ProviderContractVersion } from '../lib/provider-contracts'
import { neutralSelection } from '../theme/neumorphism'

export const ProviderContractScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [contract, setContract] = React.useState<ProviderContractVersion>()
  const [loading, setLoading] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const [notice, setNotice] = React.useState('')

  const reload = React.useCallback(async () => {
    setLoading(true)
    setError('')
    try { setContract(await loadProviderContract()) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to load your contract.') }
    finally { setLoading(false) }
  }, [])
  React.useEffect(() => { void reload() }, [reload])

  const choose = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true, multiple: false })
      if (result.canceled) return
      const asset = result.assets[0]
      if (!asset || (asset.size !== undefined && asset.size > 10 * 1024 * 1024)) throw new Error('Choose a PDF no larger than 10 MB.')
      const response = await fetch(asset.uri)
      if (!response.ok) throw new Error('Unable to read the selected PDF.')
      const uploaded = await uploadProviderContract(asset.name, await response.arrayBuffer())
      setContract(uploaded)
      setNotice('Contract uploaded and marked as the active version.')
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to upload your contract.') }
    finally { setBusy(false) }
  }

  const open = async (download: boolean) => {
    if (!contract || busy) return
    setBusy(true)
    setError('')
    try { await Linking.openURL(await getProviderContractUrl(contract, download)) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to open your contract.') }
    finally { setBusy(false) }
  }

  return <View style={styles.screen}><ScrollView contentContainerStyle={styles.content}>
    <Pressable accessibilityRole="button" onPress={onBack} style={({ pressed }) => [styles.back, pressed && styles.controlPressed]}><Text style={styles.backText}>‹ Profile</Text></Pressable>
    <Text accessibilityRole="header" style={styles.title}>Provider Contract</Text>
    <Text style={styles.copy}>Upload the PDF terms you use for your services. Replacing a file keeps the previous version.</Text>
    <View style={styles.card}>
      {loading ? <ActivityIndicator color="#6B1E2E" /> : contract ? <>
        <Text style={styles.label}>ACTIVE VERSION</Text>
        <Text style={styles.filename}>{contract.filename}</Text>
        <Text style={styles.copy}>Uploaded {new Date(contract.createdAt).toLocaleDateString('en-PH')}</Text>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void open(false)} style={({ pressed }) => [styles.secondary, pressed && styles.controlPressed]}><Text style={styles.secondaryText}>Preview</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void open(true)} style={({ pressed }) => [styles.secondary, pressed && styles.controlPressed]}><Text style={styles.secondaryText}>Download</Text></Pressable>
        </View>
      </> : <Text style={styles.copy}>No active contract uploaded.</Text>}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
      {!loading && !error ? <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: busy }} disabled={busy} onPress={() => void choose()} style={({ pressed }) => [styles.primary, busy && styles.disabled, pressed && styles.primaryPressed]}>
        <Text style={styles.primaryText}>{busy ? 'Working…' : contract ? 'Replace PDF' : 'Upload PDF'}</Text>
      </Pressable> : null}
      {error && !busy ? <Pressable accessibilityRole="button" onPress={() => void reload()} style={({ pressed }) => [styles.secondary, pressed && styles.controlPressed]}><Text style={styles.secondaryText}>Retry</Text></Pressable> : null}
    </View>
  </ScrollView></View>
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: neutralSelection.surface }, content: { width: '100%', maxWidth: 600, alignSelf: 'center', padding: 20, paddingBottom: 48 },
  back: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center', backgroundColor: neutralSelection.surface, borderWidth: 1, borderColor: neutralSelection.edge, boxShadow: neutralSelection.raisedShadow }, backText: { color: '#6B1E2E', fontSize: 15, fontWeight: '700' },
  title: { color: '#542033', fontSize: 24, lineHeight: 32, fontWeight: '800', marginTop: 20, marginBottom: 8 }, copy: { color: '#59636B', fontSize: 14, lineHeight: 21 },
  card: { backgroundColor: neutralSelection.surface, borderRadius: 22, borderWidth: 1, borderColor: neutralSelection.edge, padding: 20, gap: 12, marginTop: 20, boxShadow: neutralSelection.raisedShadow },
  label: { color: '#28664A', fontSize: 12, fontWeight: '800' }, filename: { color: '#242424', fontSize: 16, lineHeight: 22, fontWeight: '700' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, primary: { minHeight: 48, backgroundColor: neutralSelection.selectedSurface, borderRadius: 24, borderWidth: 1, borderColor: neutralSelection.selectedEdge, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, boxShadow: neutralSelection.selectedRaisedShadow }, primaryText: { color: neutralSelection.selectedText, fontSize: 14, fontWeight: '700' },
  secondary: { minHeight: 44, backgroundColor: neutralSelection.surface, borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 22, paddingHorizontal: 18, justifyContent: 'center', alignItems: 'center', boxShadow: neutralSelection.raisedShadow }, secondaryText: { color: '#6B1E2E', fontSize: 14, fontWeight: '700' },
  controlPressed: { backgroundColor: '#E2E7EA', boxShadow: neutralSelection.sunkenShadow, transform: [{ scale: 0.98 }] }, primaryPressed: { boxShadow: 'inset 3px 3px 7px rgba(78, 6, 26, 0.55), inset -3px -3px 7px rgba(255, 255, 255, 0.22)', transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.6 }, error: { color: '#A01327', fontSize: 13, lineHeight: 19 }, notice: { color: '#28664A', fontSize: 13, lineHeight: 19 },
})
