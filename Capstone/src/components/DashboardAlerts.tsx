import React from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { Text } from './AppText'
import type { MerchantNotification } from '../screens/22.5-Notification'
import { neutralSelection } from '../theme/neumorphism'
import { spacing, workspace } from '../theme/tokens'

export const isActionableDashboardNotification = (item: MerchantNotification) => {
  const value = `${item.resourceType ?? ''} ${item.category}`.toLowerCase()
  return !item.isRead && ['booking', 'event', 'payment', 'payout', 'remittance', 'task', 'review', 'feedback', 'food_tasting', 'instruction', 'message', 'conversation'].some((part) => value.includes(part))
}

export const DashboardAlerts: React.FC<{
  notifications: MerchantNotification[]
  onOpen: (notification: MerchantNotification) => void
  onOpenAll: () => void
}> = ({ notifications, onOpen, onOpenAll }) => {
  const items = notifications.filter(isActionableDashboardNotification).slice(0, 3)
  if (!items.length) return null
  return <View style={styles.section}>
    <View style={styles.header}><Text style={styles.title}>Needs your attention</Text><Pressable accessibilityRole="button" onPress={onOpenAll} style={styles.link}><Text style={styles.linkText}>View all</Text></Pressable></View>
    <View style={styles.list}>{items.map((item) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`${item.title}. ${item.message}. Open notification`} onPress={() => onOpen(item)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.statusShell}><View style={styles.dot} /></View><View style={styles.copy}><Text numberOfLines={1} style={styles.rowTitle}>{item.title}</Text><Text numberOfLines={2} style={styles.message}>{item.message}</Text></View><MaterialIcons name="chevron-right" size={workspace.iconSize} color={workspace.primary} />
    </Pressable>)}</View>
  </View>
}

const styles = StyleSheet.create({
  section: { marginVertical: spacing.md }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 6 },
  title: { color: workspace.text, ...workspace.sectionHeading, flex: 1 }, link: { minHeight: workspace.controlHeight, justifyContent: 'center' }, linkText: { color: workspace.primary, fontSize: 12, fontWeight: '700' },
  list: { gap: 12 }, row: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 18, backgroundColor: neutralSelection.surface, paddingHorizontal: 13, paddingVertical: 10, boxShadow: neutralSelection.raisedShadow }, pressed: { boxShadow: neutralSelection.sunkenShadow, transform: [{ scale: 0.985 }] }, statusShell: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: neutralSelection.surface, boxShadow: neutralSelection.sunkenShadow }, dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: workspace.primary }, copy: { flex: 1, minWidth: 0 }, rowTitle: { color: workspace.text, fontSize: 13, lineHeight: 18, fontWeight: '700' }, message: { color: workspace.secondary, fontSize: 12, lineHeight: 17 },
})
