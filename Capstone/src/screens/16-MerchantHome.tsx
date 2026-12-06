import { Text } from '../components/AppText'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import React from 'react'
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import { MerchantBottomNavigation } from '../components/MerchantBottomNavigation'
import { BrandIdentity } from '../components/BrandIdentity'
import { ProviderTaskList } from '../components/ProviderTaskList'
import { DashboardAlerts } from '../components/DashboardAlerts'
import { neutralSelection } from '../theme/neumorphism'
import { spacing, workspace } from '../theme/tokens'
import type { MerchantNotification } from './22.5-Notification'

export type MerchantHomeQuickAction = 'newQuote' | 'calendar' | 'clients' | 'invoices'
export type MerchantHomeTab = 'home' | 'services' | 'bookings' | 'messages' | 'profile'

export interface MerchantHomeStats {
  activeEvents: number
  newRequests: number
  pendingAction: number
}

export interface MerchantScheduleItem {
  date?: string
  id: string
  kind?: 'action' | 'event'
  location: string
  time: string
  title: string
  urgent?: boolean
}

interface MerchantHomeScreenProps {
  businessName?: string
  hasUnreadNotifications?: boolean
  showBottomNavigation?: boolean
  scheduleItems?: MerchantScheduleItem[]
  taskEvents?: Array<{ id: string; name: string; date: string }>
  notifications?: MerchantNotification[]
  focusTaskId?: string
  stats?: MerchantHomeStats
  onOpenNotifications?: () => void
  onSelectQuickAction?: (action: MerchantHomeQuickAction) => void
  onSelectScheduleItem?: (item: MerchantScheduleItem) => void
  onOpenTaskEvent?: (eventId: string) => void
  onClearTaskFocus?: () => void
  onSelectNotification?: (notification: MerchantNotification) => void
  onSelectTab?: (tab: MerchantHomeTab) => void
  onViewAllSchedule?: () => void
}

type IconName =
  | 'bookings'
  | 'briefcase'
  | 'calendar'
  | 'clients'
  | 'home'
  | 'invoices'
  | 'messages'
  | 'notifications'
  | 'plus'
  | 'profile'
  | 'services'

const dashboardIconNames: Record<IconName, React.ComponentProps<typeof MaterialIcons>['name']> = {
  bookings: 'event-available',
  briefcase: 'business-center',
  calendar: 'calendar-month',
  clients: 'people-outline',
  home: 'home',
  invoices: 'receipt-long',
  messages: 'chat',
  notifications: 'notifications-none',
  plus: 'add-circle-outline',
  profile: 'person-outline',
  services: 'storefront',
}

const defaultStats: MerchantHomeStats = {
  newRequests: 12,
  activeEvents: 5,
  pendingAction: 3,
}

const defaultScheduleItems: MerchantScheduleItem[] = [
  {
    id: 'smith-walkthrough',
    title: 'Venue Walkthrough - Smith Wedding',
    time: '10:00 AM',
    location: 'Grand Ballroom',
    urgent: true,
  },
  {
    id: 'vendor-call',
    title: 'Vendor Finalization Call',
    time: '2:30 PM',
    location: 'Online Meeting',
  },
]

type PrioritizedScheduleItem = MerchantScheduleItem & {
  dateLabel: string
  priority: number
  startsAt: number
  statusLabel: string
}

const quickActions = [
  { id: 'newQuote' as const, label: 'New Quote', icon: 'plus' as const },
  { id: 'calendar' as const, label: 'Manage Calendar', icon: 'calendar' as const },
  { id: 'clients' as const, label: 'Client List', icon: 'clients' as const },
  { id: 'invoices' as const, label: 'Invoices', icon: 'invoices' as const },
]

const DashboardIcon: React.FC<{ color?: string; name: IconName; size?: number }> = ({
  color = palette.secondary,
  name,
  size = 24,
}) => <MaterialIcons color={color} name={dashboardIconNames[name]} size={size} />

const getBusinessName = (name: string) => {
  const trimmedName = name.trim()
  return trimmedName.length > 0 ? trimmedName : 'Floral Arts'
}

const parseScheduleTime = (value?: string) => {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i.exec(value ?? '')
  if (!match) return undefined

  let hour = Number(match[1])
  const period = match[3]?.toUpperCase()
  if (period === 'AM' && hour === 12) hour = 0
  if (period === 'PM' && hour < 12) hour += 12
  if (hour > 23) return undefined

  return { hour, minute: Number(match[2]) }
}

const parseScheduleDate = (dateValue?: string, timeValue?: string) => {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateValue ?? '')
  if (!dateMatch) return undefined

  const date = new Date(
    Number(dateMatch[1]),
    Number(dateMatch[2]) - 1,
    Number(dateMatch[3]),
  )
  const time = parseScheduleTime(timeValue)
  if (time) date.setHours(time.hour, time.minute, 0, 0)
  return Number.isNaN(date.getTime()) ? undefined : date
}

const startOfDay = (value: Date) => {
  const day = new Date(value)
  day.setHours(0, 0, 0, 0)
  return day
}

const formatScheduleTime = (value: string) => {
  const time = parseScheduleTime(value)
  if (!time) return value || 'Time to be confirmed'

  const date = new Date(2000, 0, 1, time.hour, time.minute)
  return new Intl.DateTimeFormat('en-PH', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

const prioritizeScheduleItems = (
  items: MerchantScheduleItem[],
  now = new Date(),
): PrioritizedScheduleItem[] => {
  const today = startOfDay(now)

  return items
    .map((item) => {
      const startsOn = parseScheduleDate(item.date, item.time)
      const scheduleDay = startsOn ? startOfDay(startsOn) : undefined
      const dayOffset = scheduleDay
        ? Math.round((scheduleDay.getTime() - today.getTime()) / 86_400_000)
        : undefined
      const isPast = dayOffset != null && dayOffset < 0
      const isToday = dayOffset === 0
      const needsAction = item.kind === 'action' || isPast

      const dateLabel = isPast
        ? 'Past due'
        : isToday
          ? 'Today'
          : dayOffset === 1
            ? 'Tomorrow'
            : startsOn
              ? new Intl.DateTimeFormat('en-PH', {
                  day: 'numeric',
                  month: 'short',
                  weekday: 'short',
                }).format(startsOn)
              : 'Date pending'

      return {
        ...item,
        dateLabel,
        priority: isPast ? 0 : item.kind === 'action' || item.urgent ? 1 : isToday ? 2 : 3,
        startsAt: startsOn?.getTime() ?? Number.MAX_SAFE_INTEGER,
        statusLabel: needsAction
          ? isPast ? 'Overdue action' : 'Action needed'
          : isToday ? 'Today' : 'Upcoming',
        time: formatScheduleTime(item.time),
      }
    })
    .sort((left, right) =>
      left.priority - right.priority
      || left.startsAt - right.startsAt
      || left.title.localeCompare(right.title)
    )
}

export const MerchantHomeScreen: React.FC<MerchantHomeScreenProps> = ({
  businessName = 'Floral Arts',
  hasUnreadNotifications = true,
  showBottomNavigation = true,
  scheduleItems = defaultScheduleItems,
  taskEvents = [],
  notifications = [],
  focusTaskId,
  stats = defaultStats,
  onOpenNotifications,
  onSelectQuickAction,
  onSelectScheduleItem,
  onOpenTaskEvent,
  onClearTaskFocus,
  onSelectNotification,
  onSelectTab,
  onViewAllSchedule,
}) => {
  const { width } = useWindowDimensions()
  const isWide = width >= 768
  const notificationScale = React.useRef(new Animated.Value(1)).current
  const animateNotificationPress = (toValue: number) => {
    Animated.timing(notificationScale, {
      toValue,
      duration: toValue < 1 ? 110 : 180,
      easing: toValue < 1 ? Easing.out(Easing.cubic) : Easing.out(Easing.back(1.2)),
      useNativeDriver: true,
    }).start()
  }
  const displayName = getBusinessName(businessName)
  const prioritizedScheduleItems = React.useMemo(
    () => prioritizeScheduleItems(scheduleItems).slice(0, 5),
    [scheduleItems],
  )
  const statItems = [
    { label: 'New Requests', value: stats.newRequests, urgent: false },
    { label: 'Active Events', value: stats.activeEvents, urgent: false },
    { label: 'Pending Action', value: stats.pendingAction, urgent: true },
  ]

  return (
    <View style={styles.screen}>
      <View style={styles.topAppBar}>
        <View style={[styles.topAppBarContent, isWide && styles.topAppBarContentWide]}>
          <BrandIdentity markSize={32} variant="metallicWordmark" />

          <Pressable
            accessibilityLabel="Open notifications"
            accessibilityRole="button"
            hitSlop={8}
            onPress={onOpenNotifications}
            onPressIn={() => animateNotificationPress(0.94)}
            onPressOut={() => animateNotificationPress(1)}
            style={({ pressed }) => [
              styles.notificationButton,
              pressed && styles.iconButtonPressed,
            ]}
          >
            <Animated.View style={[styles.notificationIcon, { transform: [{ scale: notificationScale }] }]}>
              <DashboardIcon color={palette.onPrimary} name="notifications" size={23} />
              {hasUnreadNotifications ? <View style={styles.notificationBadge} /> : null}
            </Animated.View>
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          isWide ? styles.contentWide : styles.contentMobile,
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.greetingSection}>
          <Text style={styles.greeting}>Good morning, {displayName}.</Text>
          <Text style={styles.greetingSubtitle}>Here is your snapshot for today.</Text>
        </View>

        {focusTaskId ? <ProviderTaskList events={taskEvents} focusTaskId={focusTaskId} onClearFocus={onClearTaskFocus} onOpenEvent={(eventId) => onOpenTaskEvent?.(eventId)} /> : null}

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionHeadingCopy}>
              <Text style={styles.sectionTitle}>Schedule &amp; actions</Text>
              <Text style={styles.sectionSubtitle}>Urgent first, then the soonest event</Text>
            </View>
            <Pressable
              accessibilityLabel="View all scheduled events and booking requests"
              accessibilityRole="button"
              hitSlop={8}
              onPress={onViewAllSchedule}
              style={({ pressed }) => pressed && styles.textButtonPressed}
            >
              <Text style={styles.viewAll}>View all</Text>
            </Pressable>
          </View>

          <View style={styles.scheduleList}>
            {prioritizedScheduleItems.length > 0 ? (
              prioritizedScheduleItems.map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityLabel={`${item.statusLabel}, ${item.title}, ${item.dateLabel}, ${item.time}, ${item.location}`}
                  accessibilityRole="button"
                  onPress={() => onSelectScheduleItem?.(item)}
                  style={({ pressed }) => [
                    styles.scheduleItem,
                    pressed && styles.scheduleItemPressed,
                  ]}
                >
                  <View style={[styles.scheduleIndicator, item.priority <= 1 && styles.scheduleIndicatorUrgent]} />
                  <View style={styles.scheduleCopy}>
                    <View style={styles.scheduleTitleRow}>
                      <Text numberOfLines={1} style={styles.scheduleTitle}>{item.title}</Text>
                      <Text style={[styles.scheduleStatus, item.priority <= 1 && styles.scheduleStatusUrgent]}>
                        {item.statusLabel}
                      </Text>
                    </View>
                    <View style={styles.scheduleMetaRow}>
                      <Text numberOfLines={1} style={styles.scheduleDate}>{item.dateLabel}</Text>
                      <Text numberOfLines={1} style={styles.scheduleMeta}>{item.time}</Text>
                      <Text numberOfLines={1} style={[styles.scheduleMeta, styles.scheduleLocation]}>{item.location}</Text>
                    </View>
                  </View>
                  <MaterialIcons color={palette.outline} name="chevron-right" size={20} />
                </Pressable>
              ))
            ) : (
              <View style={styles.emptySchedule}>
                <Text style={styles.emptyScheduleTitle}>Your day is clear.</Text>
                <Text style={styles.emptyScheduleCopy}>No upcoming events or actions need your attention.</Text>
              </View>
            )}
          </View>
        </View>

        <DashboardAlerts notifications={notifications} onOpen={(notification) => onSelectNotification?.(notification)} onOpenAll={() => onOpenNotifications?.()} />
        {!focusTaskId ? <ProviderTaskList events={taskEvents} onOpenEvent={(eventId) => onOpenTaskEvent?.(eventId)} /> : null}

        <View style={styles.statsGrid}>
          {statItems.map((stat) => (
            <View key={stat.label} style={styles.statCard}>
              <Text numberOfLines={2} style={styles.statLabel}>
                {stat.label}
              </Text>
              <Text style={[styles.statValue, stat.urgent && styles.statValueUrgent]}>
                {stat.value}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Quick Actions</Text>
          </View>
          <View style={styles.quickActionsGrid}>
            {quickActions.map((action) => (
              <Pressable
                key={action.id}
                accessibilityLabel={action.label}
                accessibilityRole="button"
                onPress={() => onSelectQuickAction?.(action.id)}
                style={({ pressed }) => [
                  styles.quickAction,
                  pressed && styles.quickActionPressed,
                ]}
              >
                <DashboardIcon color={palette.primaryContainer} name={action.icon} />
                <Text numberOfLines={2} style={styles.quickActionLabel}>
                  {action.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

      </ScrollView>

      {showBottomNavigation && !isWide ? (
        <MerchantBottomNavigation activeTab="home" onSelectTab={onSelectTab} />
      ) : null}
    </View>
  )
}

const palette = {
  background: workspace.background,
  surface: '#E9EDF0',
  surfaceContainerLow: '#E4E9ED',
  surfaceContainerHigh: '#DDE3E7',
  surfaceContainerHighest: '#D5DDE2',
  primary: '#4E061A',
  primaryContainer: '#6B1E2E',
  onPrimary: '#FFFFFF',
  accent: '#E8BF94',
  secondary: '#5D5F5F',
  text: '#1B1C1C',
  outline: '#877274',
  border: 'rgba(255, 255, 255, 0.68)',
} as const

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: palette.background,
  },
  topAppBar: {
    zIndex: 20,
    minHeight: 64,
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(57, 5, 20, 0.42)',
    backgroundColor: palette.primaryContainer,
    boxShadow: '0 5px 10px rgba(46, 3, 15, 0.22)',
    elevation: 5,
    shadowColor: '#30030E',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 7,
  },
  topAppBarContent: {
    width: '100%',
    maxWidth: 1024,
    minHeight: 64,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  topAppBarContentWide: {
    paddingHorizontal: 32,
  },
  notificationButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: 'rgba(112, 34, 54, 0.66)',
    boxShadow: '3px 3px 7px rgba(42, 2, 13, 0.48), -2px -2px 5px rgba(176, 81, 105, 0.33)',
    elevation: 3,
    shadowColor: '#2B020D',
    shadowOffset: { width: 2, height: 3 },
    shadowOpacity: 0.38,
    shadowRadius: 4,
  },
  notificationBadge: {
    position: 'absolute',
    top: -4,
    right: -5,
    width: 10,
    height: 10,
    borderWidth: 2,
    borderColor: palette.primaryContainer,
    borderRadius: 5,
    backgroundColor: palette.accent,
  },
  notificationIcon: { width: 23, height: 23, position: 'relative' },
  content: {
    width: '100%',
    maxWidth: 768,
    alignSelf: 'center',
  },
  contentMobile: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 112,
  },
  contentWide: {
    paddingHorizontal: 32,
    paddingTop: 32,
    paddingBottom: 48,
  },
  greetingSection: {
    marginBottom: spacing.lg,
  },
  greeting: {
    color: palette.text,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    marginBottom: 4,
  },
  greetingSubtitle: {
    color: palette.secondary,
    fontSize: 14,
    lineHeight: 20,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 24,
  },
  statCard: {
    minWidth: 0,
    minHeight: 72,
    flex: 1,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 16,
    backgroundColor: palette.surface,
    paddingHorizontal: 11,
    paddingVertical: 12,
    boxShadow: '5px 5px 11px rgba(160, 171, 180, 0.48), -5px -5px 11px rgba(255, 255, 255, 0.94)',
  },
  statLabel: {
    color: palette.secondary,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    marginBottom: 5,
  },
  statValue: {
    color: palette.text,
    fontSize: 22,
    lineHeight: 27,
    fontWeight: '800',
  },
  statValueUrgent: {
    color: palette.primaryContainer,
  },
  section: {
    marginBottom: spacing.xl,
  },
  sectionHeader: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 16,
    paddingBottom: 8,
    marginBottom: 12,
  },
  sectionHeadingCopy: {
    minWidth: 0,
    flex: 1,
  },
  sectionSubtitle: {
    color: palette.secondary,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 2,
  },
  sectionTitle: {
    color: palette.text,
    ...workspace.sectionHeading,
  },
  viewAll: {
    color: palette.primaryContainer,
    fontSize: 12,
    lineHeight: 16,
  },
  scheduleList: { gap: 12 },
  scheduleItem: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderWidth: 1,
    borderColor: neutralSelection.edge,
    borderRadius: 18,
    backgroundColor: neutralSelection.surface,
    paddingHorizontal: 12,
    paddingVertical: 9,
    boxShadow: neutralSelection.raisedShadow,
  },
  scheduleItemPressed: {
    boxShadow: neutralSelection.sunkenShadow,
    transform: [{ scale: 0.985 }],
  },
  scheduleIndicator: {
    width: 3,
    height: 32,
    borderRadius: 2,
    backgroundColor: palette.outline,
  },
  scheduleIndicatorUrgent: {
    backgroundColor: palette.primaryContainer,
  },
  scheduleCopy: {
    minWidth: 0,
    flex: 1,
  },
  scheduleTitle: {
    minWidth: 0,
    flex: 1,
    color: palette.text,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '600',
  },
  scheduleTitleRow: {
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scheduleDate: {
    color: palette.text,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
  },
  scheduleMeta: {
    color: palette.secondary,
    fontSize: 12,
    lineHeight: 16,
  },
  scheduleMetaRow: { minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  scheduleLocation: { minWidth: 0, flexShrink: 1 },
  scheduleStatus: { color: palette.secondary, fontSize: 10, lineHeight: 14, fontWeight: '700' },
  scheduleStatusUrgent: { color: palette.primaryContainer },
  emptySchedule: {
    alignItems: 'center',
    borderWidth: 1,
    borderColor: neutralSelection.edge,
    borderRadius: 18,
    backgroundColor: neutralSelection.surface,
    padding: 20,
    boxShadow: neutralSelection.sunkenShadow,
  },
  emptyScheduleTitle: {
    color: palette.text,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600',
  },
  emptyScheduleCopy: {
    color: palette.secondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },
  quickActionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  quickAction: {
    minWidth: 126,
    minHeight: 64,
    flexBasis: '46%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 16,
    backgroundColor: palette.surface,
    paddingHorizontal: 14,
    paddingVertical: 12,
    boxShadow: '5px 5px 11px rgba(160, 171, 180, 0.46), -5px -5px 11px rgba(255, 255, 255, 0.92)',
  },
  quickActionPressed: {
    boxShadow: 'inset 3px 3px 7px rgba(160, 171, 180, 0.50), inset -3px -3px 7px rgba(255, 255, 255, 0.92)',
    transform: [{ scale: 0.99 }],
  },
  quickActionLabel: {
    minWidth: 0,
    flex: 1,
    color: palette.text,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600',
  },
  iconButtonPressed: {
    backgroundColor: 'rgba(74, 12, 30, 0.72)',
    boxShadow: 'inset 2px 2px 5px rgba(42, 2, 13, 0.56), inset -2px -2px 5px rgba(169, 69, 94, 0.22)',
    elevation: 0,
    opacity: 0.95,
  },
  textButtonPressed: {
    opacity: 0.55,
  },
})
