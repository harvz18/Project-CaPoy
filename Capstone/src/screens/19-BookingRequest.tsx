import { Text } from '../components/AppText'
import React from 'react'
import {
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import { MerchantBottomNavigation } from '../components/MerchantBottomNavigation'
import { MerchantWorkspaceHeader } from '../components/MerchantWorkspaceHeader'
import { workspace, workspaceStatus } from '../theme/tokens'
import type { CateringFoodTasting, CateringFoodTastingWorkflow } from '../lib/merchant'
import { minimumEventBookingDate, providerBookingToday } from '../lib/event-booking-lead-time'
import {
  getProviderBookingCalendarDays,
  parseProviderBookingDate,
  providerBookingDateKey,
  providerBookingMonthLabel,
  providerBookingMonthStart,
  providerBookingSelectedDateLabel,
  type ProviderBookingCalendarDay,
} from '../lib/provider-booking-calendar'
import type { VenueBookingConfiguration } from '../lib/venue-booking'
import type { PhotoVideoPreEventPlan } from '../lib/photo-video-pre-event'
import type { PhotoVideoEventDayLog } from '../lib/photo-video-event-day'
import type { PhotoVideoDeliverableTracking } from '../lib/photo-video-deliverables'
import type { MerchantHomeTab } from './16-MerchantHome'

export type BookingRequestStatus = 'new' | 'confirmed' | 'completed' | 'cancelled'
export type BookingRequestNavigationTab = 'events' | 'bookings' | 'budget' | 'chat'

export interface ClientInstructionNote {
  body: string
  category: string
  id: string
  tags: string[]
  title: string
}

export interface MerchantBookedService {
  amount: number
  attendeeCount?: number
  budgetPerHead?: number
  cateringMenuItems?: string[]
  cateringOptionName?: string
  clientNotes?: string
  completionPaymentStatus?: 'awaiting_external_payment' | 'partially_confirmed' | 'fully_confirmed'
  confirmedExternalPaymentAmount?: number
  foodTasting?: CateringFoodTasting
  foodTastingEnabled?: boolean
  foodTastingWorkflow?: CateringFoodTastingWorkflow
  floristSelectionSummary?: string[]
  photoVideoSelectionSummary?: string[]
  photoVideoPreEventPlan?: PhotoVideoPreEventPlan
  photoVideoEventDayLog?: PhotoVideoEventDayLog
  photoVideoDeliverableTracking?: PhotoVideoDeliverableTracking
  dietaryNotes?: string
  downpaymentAmount?: number
  id: string
  instructions: ClientInstructionNote[]
  packageDescription?: string
  packageInclusions: string[]
  packageName: string
  paymentStatus?: string
  platformFeePaid?: number
  initialProviderShare?: number
  initialPaymentVerified?: boolean
  remainingServiceBalance?: number
  mealType?: 'plated' | 'buffet' | 'packed'
  outsideFood?: boolean
  requestedTime?: string
  serviceCategory?: string
  serviceId?: string
  serviceName: string
  status: BookingRequestStatus
  submittedAt?: string
  venueBookedHours?: number
  venueEndAt?: string
  venueOptionName?: string
  venueBooking?: VenueBookingConfiguration
}

export interface MerchantBookingRequest {
  amount: number
  attendeeCount?: number
  budgetPerHead?: number
  cateringMenuItems?: string[]
  cateringOptionName?: string
  clientEmail?: string
  clientNotes?: string
  completionPaymentStatus?: 'awaiting_external_payment' | 'partially_confirmed' | 'fully_confirmed'
  confirmedExternalPaymentAmount?: number
  foodTasting?: CateringFoodTasting
  foodTastingEnabled?: boolean
  foodTastingWorkflow?: CateringFoodTastingWorkflow
  floristSelectionSummary?: string[]
  photoVideoSelectionSummary?: string[]
  photoVideoPreEventPlan?: PhotoVideoPreEventPlan
  photoVideoEventDayLog?: PhotoVideoEventDayLog
  photoVideoDeliverableTracking?: PhotoVideoDeliverableTracking
  dietaryNotes?: string
  downpaymentAmount?: number
  clientName: string
  currency: 'PHP'
  eventDate: string
  eventId?: string
  eventName?: string
  eventType?: string
  guestCount?: number
  id: string
  instructions?: ClientInstructionNote[]
  location?: string
  packageDescription?: string
  packageInclusions?: string[]
  packageName: string
  paymentStatus?: string
  platformFeePaid?: number
  initialProviderShare?: number
  initialPaymentVerified?: boolean
  remainingServiceBalance?: number
  mealType?: 'plated' | 'buffet' | 'packed'
  outsideFood?: boolean
  requestedTime?: string
  serviceCategory?: string
  serviceId?: string
  serviceName?: string
  services?: MerchantBookedService[]
  status: BookingRequestStatus
  submittedAt?: string
  venue?: string
  venueLatitude?: number
  venueLongitude?: number
  venueBookedHours?: number
  venueEndAt?: string
  venueOptionName?: string
  venueBooking?: VenueBookingConfiguration
}

interface BookingRequestScreenProps {
  initialStatus?: BookingRequestStatus
  hasUnreadNotifications?: boolean
  showBottomNavigation?: boolean
  onOpenNotifications?: () => void
  onSelectMerchantTab?: (tab: MerchantHomeTab) => void
  onSelectNavigationTab?: (tab: BookingRequestNavigationTab) => void
  onSelectRequest?: (request: MerchantBookingRequest) => void
  onStatusChange?: (status: BookingRequestStatus) => void
  requests?: MerchantBookingRequest[]
}

type BookingStatusSummary = {
  id: Exclude<BookingRequestStatus, 'cancelled'>
  label: string
}

const bookingStatusSummaries: BookingStatusSummary[] = [
  { id: 'new', label: 'Pending' },
  { id: 'confirmed', label: 'Ongoing' },
  { id: 'completed', label: 'Completed' },
]

const calendarWeekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const calendarStatusOrder: BookingRequestStatus[] = ['new', 'confirmed', 'completed', 'cancelled']

const statusLabels: Record<BookingRequestStatus, string> = {
  new: 'Pending',
  confirmed: 'Ongoing',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

const formatPrice = (request: MerchantBookingRequest) =>
  new Intl.NumberFormat('en-PH', {
    currency: request.currency,
    maximumFractionDigits: 0,
    style: 'currency',
  }).format(request.amount)

const formatDate = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return value

  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return new Intl.DateTimeFormat('en-PH', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

const completionIsAvailable = (value: string) => {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00`)
    : new Date(value)
  if (Number.isNaN(parsed.getTime())) return false

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return parsed <= today
}

export const BookingRequestScreen: React.FC<BookingRequestScreenProps> = ({
  initialStatus = 'new',
  hasUnreadNotifications = false,
  showBottomNavigation = true,
  onOpenNotifications,
  onSelectMerchantTab,
  onSelectNavigationTab,
  onSelectRequest,
  onStatusChange,
  requests = [],
}) => {
  const { width } = useWindowDimensions()
  const isWide = width >= 768
  const isCompact = width < 430
  const [activeStatus, setActiveStatus] = React.useState(initialStatus)
  const [requestItems, setRequestItems] = React.useState(requests)
  const [selectedDate, setSelectedDate] = React.useState(() => providerBookingDateKey(providerBookingToday()))
  const [calendarMonth, setCalendarMonth] = React.useState(() => providerBookingMonthStart(providerBookingToday()))

  React.useEffect(() => {
    setRequestItems(requests)
  }, [requests])

  const statusCounts = React.useMemo(
    () => requestItems.reduce<Record<BookingRequestStatus, number>>(
      (counts, request) => ({
        ...counts,
        [request.status]: counts[request.status] + 1,
      }),
      { new: 0, confirmed: 0, completed: 0, cancelled: 0 },
    ),
    [requestItems],
  )
  const requestsByDate = React.useMemo(() => requestItems.reduce<Map<string, MerchantBookingRequest[]>>(
    (dates, request) => {
      if (!parseProviderBookingDate(request.eventDate)) return dates
      dates.set(request.eventDate, [...(dates.get(request.eventDate) ?? []), request])
      return dates
    },
    new Map(),
  ), [requestItems])
  const calendarDays = getProviderBookingCalendarDays(calendarMonth, providerBookingToday())
  const bookingWindowStart = providerBookingDateKey(minimumEventBookingDate())
  const selectedDateRequests = requestsByDate.get(selectedDate) ?? []
  const visibleRequests = selectedDateRequests.filter((request) => request.status === activeStatus)

  const handleStatusChange = (status: BookingRequestStatus) => {
    setActiveStatus(status)
    onStatusChange?.(status)
  }

  const selectCalendarDay = (day: ProviderBookingCalendarDay) => {
    setSelectedDate(day.key)
    if (!day.inCurrentMonth) setCalendarMonth(providerBookingMonthStart(day.date))

    const dayRequests = requestsByDate.get(day.key) ?? []
    if (dayRequests.length > 0 && !dayRequests.some((request) => request.status === activeStatus)) {
      const availableStatus = calendarStatusOrder.find((status) =>
        dayRequests.some((request) => request.status === status)
      )
      if (availableStatus) handleStatusChange(availableStatus)
    }
  }

  const moveCalendarMonth = (offset: number) => {
    const nextMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + offset, 1)
    setCalendarMonth(nextMonth)
    setSelectedDate(providerBookingDateKey(nextMonth))
  }

  const selectToday = () => {
    const today = providerBookingToday()
    setSelectedDate(providerBookingDateKey(today))
    setCalendarMonth(providerBookingMonthStart(today))
  }

  return (
    <View style={styles.screen}>
      <MerchantWorkspaceHeader
        hasUnreadNotifications={hasUnreadNotifications}
        onOpenNotifications={onOpenNotifications}
      />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          isWide ? styles.contentWide : styles.contentMobile,
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>Bookings</Text>
        <Text style={styles.titleSubtitle}>Review requests and track active event work.</Text>

        <View style={styles.statusSummaryRow}>
          {bookingStatusSummaries.map((summary) => {
            const selected = activeStatus === summary.id
            const count = statusCounts[summary.id]

            return (
              <Pressable
                key={summary.id}
                accessibilityLabel={`${summary.label}, ${count} booking${count === 1 ? '' : 's'}`}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => handleStatusChange(summary.id)}
                style={({ pressed }) => [
                  styles.statusSummary,
                  selected && styles.statusSummarySelected,
                  pressed && styles.statusSummaryPressed,
                ]}
              >
                <Text style={[styles.statusSummaryCount, selected && styles.statusSummaryTextSelected]}>
                  {count}
                </Text>
                <Text numberOfLines={1} style={[styles.statusSummaryLabel, selected && styles.statusSummaryTextSelected]}>
                  {summary.label}
                </Text>
              </Pressable>
            )
          })}
        </View>

        <View style={styles.calendarCard}>
          <View style={styles.calendarHeader}>
            <Pressable
              accessibilityLabel="Show previous month"
              accessibilityRole="button"
              hitSlop={6}
              onPress={() => moveCalendarMonth(-1)}
              style={({ pressed }) => [styles.calendarNavButton, pressed && styles.calendarControlPressed]}
            >
              <Text style={styles.calendarNavText}>{'‹'}</Text>
            </Pressable>
            <View style={styles.calendarHeadingCopy}>
              <Text style={styles.calendarMonthLabel}>{providerBookingMonthLabel(calendarMonth)}</Text>
              <Pressable accessibilityRole="button" onPress={selectToday} hitSlop={5}>
                <Text style={styles.calendarTodayText}>Today</Text>
              </Pressable>
            </View>
            <Pressable
              accessibilityLabel="Show next month"
              accessibilityRole="button"
              hitSlop={6}
              onPress={() => moveCalendarMonth(1)}
              style={({ pressed }) => [styles.calendarNavButton, pressed && styles.calendarControlPressed]}
            >
              <Text style={styles.calendarNavText}>{'›'}</Text>
            </Pressable>
          </View>

          <View style={styles.calendarWeekdays}>
            {calendarWeekdays.map((weekday) => (
              <Text key={weekday} style={styles.calendarWeekday}>{weekday}</Text>
            ))}
          </View>

          <View style={styles.calendarGrid}>
            {calendarDays.map((day) => {
              const dayRequests = requestsByDate.get(day.key) ?? []
              const selected = selectedDate === day.key
              const inBookingWindow = day.key >= bookingWindowStart

              return (
                <Pressable
                  key={day.key}
                  accessibilityLabel={`${providerBookingSelectedDateLabel(day.key)}${day.isToday ? ', today' : ''}, ${inBookingWindow ? 'within booking window' : 'outside booking window'}, ${dayRequests.length} booking${dayRequests.length === 1 ? '' : 's'}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => selectCalendarDay(day)}
                  style={({ pressed }) => [
                    styles.calendarDay,
                    !day.inCurrentMonth && styles.calendarDayOutside,
                    selected && styles.calendarDaySelected,
                    pressed && styles.calendarControlPressed,
                  ]}
                >
                  <View style={[styles.calendarDateCircle, inBookingWindow && styles.calendarDateEligible, day.isToday && styles.calendarDateToday]}>
                    <Text style={[styles.calendarDayText, !inBookingWindow && !day.isToday && styles.calendarDayTextOutside]}>
                      {day.day}
                    </Text>
                  </View>
                  <View style={styles.calendarDots}>
                    {dayRequests.length > 0 ? <View style={styles.calendarDot} /> : null}
                  </View>
                </Pressable>
              )
            })}
          </View>
          <Text style={styles.calendarLegend}>
            Shaded: today  {'\u00B7'}  Circle: booking window (7+ days)  {'\u00B7'}  Dot: booking  {'\u00B7'}  Frame: selected
          </Text>
          <Text style={styles.calendarLegend}>Plain: outside booking window. Circles do not indicate provider availability.</Text>
        </View>

        <View style={styles.bookingListHeader}>
          <View style={styles.bookingListHeadingCopy}>
            <Text style={styles.bookingListTitle}>Event Bookings</Text>
            <Text style={styles.bookingListSubtitle}>
              {providerBookingSelectedDateLabel(selectedDate)} · {statusLabels[activeStatus]} · {visibleRequests.length}
            </Text>
          </View>
          <Pressable
            accessibilityLabel={`Cancelled, ${statusCounts.cancelled} bookings`}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeStatus === 'cancelled' }}
            onPress={() => handleStatusChange('cancelled')}
            style={({ pressed }) => [
              styles.cancelledFilter,
              activeStatus === 'cancelled' && styles.cancelledFilterSelected,
              pressed && styles.statusSummaryPressed,
            ]}
          >
            <Text style={[styles.cancelledFilterText, activeStatus === 'cancelled' && styles.cancelledFilterTextSelected]}>
              Cancelled · {statusCounts.cancelled}
            </Text>
          </Pressable>
        </View>

        <View style={styles.requestList}>
          {visibleRequests.length > 0 ? (
            visibleRequests.map((request) => {
              const serviceCount = request.services?.length ?? 1
              const serviceNames = request.services?.map((service) => service.serviceName) ?? [request.packageName]
              const locationLabel = request.venue || request.location || 'Location to be confirmed'
              const needsCompletion =
                request.status === 'confirmed' && completionIsAvailable(request.eventDate)

              return (
                <View key={request.id} style={styles.requestCard}>
                  <View style={styles.requestTopRow}>
                    <Pressable
                      accessibilityLabel={`View ${request.eventName || 'event'} booking details`}
                      accessibilityRole="button"
                      onPress={() => onSelectRequest?.(request)}
                      style={({ pressed }) => [
                        styles.requestSummary,
                        pressed && styles.requestSummaryPressed,
                      ]}
                    >
                      <View style={[styles.namePriceRow, isCompact && styles.namePriceRowCompact]}>
                        <Text style={styles.clientName}>
                          {request.eventName || 'Untitled event'}
                        </Text>
                        <Text style={styles.price}>{formatPrice(request)}</Text>
                      </View>
                      <Text style={styles.requestMeta}>
                        {formatDate(request.eventDate)} {'\u2022'} {serviceCount}{' '}
                        {serviceCount === 1 ? 'service' : 'services'}
                      </Text>
                      <View style={styles.locationRow}>
                        <Text style={styles.locationIcon}>PIN</Text>
                        <Text style={styles.locationText}>{locationLabel}</Text>
                      </View>
                      <Text style={styles.serviceNames}>
                        {serviceNames.join(' \u00B7 ')}
                      </Text>
                    </Pressable>

                  </View>
                  <View style={styles.requestFooter}>
                    <View
                      style={[
                        styles.statusBadge,
                        request.status === 'confirmed' && styles.statusBadgeConfirmed,
                        needsCompletion && styles.statusBadgeAction,
                        request.status === 'completed' && styles.statusBadgeCompleted,
                        request.status === 'cancelled' && styles.statusBadgeCancelled,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusBadgeText,
                          request.status === 'confirmed' && styles.statusTextConfirmed,
                          needsCompletion && styles.statusTextAction,
                          request.status === 'completed' && styles.statusTextCompleted,
                          request.status === 'cancelled' && styles.statusTextCancelled,
                        ]}
                      >
                        {needsCompletion ? 'ACTION NEEDED' : statusLabels[request.status]}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityLabel={`View ${request.eventName || 'event'} booking details`}
                      accessibilityRole="button"
                      onPress={() => onSelectRequest?.(request)}
                      style={({ pressed }) => [styles.viewDetailsButton, pressed && styles.requestSummaryPressed]}
                    >
                      <Text style={styles.viewDetailsText}>View details</Text>
                      <Text style={styles.viewDetailsChevron}>{'>'}</Text>
                    </Pressable>
                  </View>
                </View>
              )
            })
          ) : (
            <View style={styles.emptyState}>
              <View style={styles.emptyCalendarIcon}>
                <View style={styles.emptyCalendarHeader} />
                <View style={styles.emptyCalendarDotRow}>
                  <View style={styles.emptyCalendarDot} />
                  <View style={styles.emptyCalendarDot} />
                </View>
              </View>
              <Text style={styles.emptyTitle}>
                {selectedDateRequests.length === 0
                  ? 'No bookings on this date'
                  : `No ${statusLabels[activeStatus].toLowerCase()} bookings on this date`}
              </Text>
              <Text style={styles.emptyCopy}>
                {selectedDateRequests.length === 0
                  ? 'Choose a date with an activity dot to view its booking requests and scheduled events.'
                  : 'Choose another status to view the bookings scheduled for this date.'}
              </Text>
            </View>
          )}
        </View>
      </ScrollView>

      {showBottomNavigation && !isWide ? (
        <MerchantBottomNavigation
          activeTab="bookings"
          onSelectTab={(tab) => {
            onSelectMerchantTab?.(tab)
            if (tab === 'home') onSelectNavigationTab?.('events')
            if (tab === 'bookings') onSelectNavigationTab?.('bookings')
            if (tab === 'messages') onSelectNavigationTab?.('chat')
          }}
        />
      ) : null}
    </View>
  )
}

const palette = {
  background: workspace.background,
  border: 'rgba(255,255,255,0.72)',
  completed: workspaceStatus.completed.text,
  completedSoft: workspaceStatus.completed.background,
  error: workspaceStatus.cancelled.text,
  errorSoft: workspaceStatus.cancelled.background,
  onPrimary: '#FFFFFF',
  primary: '#4E061A',
  primaryContainer: '#6B1E2E',
  primarySoft: '#F5EDEF',
  secondary: '#5D5F5F',
  surfaceContainerLow: '#E9EDF0',
  surfaceDim: '#DBDAD9',
  text: '#1B1C1C',
} as const

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  topAppBar: {
    zIndex: 30,
    minHeight: 64,
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
    backgroundColor: palette.background,
  },
  topAppBarContent: {
    width: '100%',
    maxWidth: 1200,
    minHeight: 64,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  wideHorizontalPadding: { paddingHorizontal: 32 },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
  backButtonPressed: { backgroundColor: palette.surfaceContainerLow, opacity: 0.72 },
  backIcon: { width: 24, height: 24, justifyContent: 'center' },
  backIconHead: {
    position: 'absolute',
    left: 4,
    width: 10,
    height: 10,
    borderBottomWidth: 1.8,
    borderLeftWidth: 1.8,
    borderColor: palette.primary,
    transform: [{ rotate: '45deg' }],
  },
  backIconShaft: {
    width: 16,
    height: 1.8,
    marginLeft: 4,
    borderRadius: 1,
    backgroundColor: palette.primary,
  },
  brand: {
    minWidth: 0,
    flex: 1,
    color: palette.primary,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  topBarSpacer: { width: 40, height: 40 },
  content: { width: '100%', maxWidth: 1200, alignSelf: 'center' },
  contentMobile: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 124 },
  contentWide: { paddingHorizontal: 32, paddingTop: 32, paddingBottom: 48 },
  title: { color: palette.text, fontSize: 22, lineHeight: 28, fontWeight: '700' },
  titleSubtitle: { color: palette.secondary, fontSize: 12, lineHeight: 18, marginTop: 3 },
  statusSummaryRow: {
    width: '100%',
    maxWidth: 520,
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
    marginBottom: 20,
  },
  statusSummary: {
    minWidth: 0,
    minHeight: 72,
    flex: 1,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 14,
    backgroundColor: palette.background,
    paddingHorizontal: 12,
    paddingVertical: 10,
    boxShadow: '4px 4px 9px rgba(160,171,180,0.4), -4px -4px 9px rgba(255,255,255,0.88)',
  },
  statusSummarySelected: {
    borderColor: palette.primaryContainer,
    backgroundColor: palette.primaryContainer,
    boxShadow: 'inset 2px 2px 5px rgba(62,12,28,0.5), inset -2px -2px 5px rgba(142,70,90,0.45)',
  },
  statusSummaryPressed: { opacity: 0.72 },
  statusSummaryCount: {
    color: palette.primary,
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '800',
  },
  statusSummaryLabel: {
    color: palette.secondary,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    marginTop: 2,
  },
  statusSummaryTextSelected: { color: palette.onPrimary },
  calendarCard: {
    width: '100%',
    maxWidth: 520,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 18,
    backgroundColor: palette.background,
    padding: 12,
    marginBottom: 20,
    boxShadow: '5px 5px 11px rgba(160,171,180,0.42), -5px -5px 11px rgba(255,255,255,0.9)',
  },
  calendarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  calendarHeadingCopy: { minWidth: 0, flex: 1, alignItems: 'center' },
  calendarMonthLabel: { color: palette.text, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  calendarTodayText: { color: palette.primaryContainer, fontSize: 10, lineHeight: 14, fontWeight: '700', marginTop: 1 },
  calendarNavButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 18,
    backgroundColor: palette.background,
  },
  calendarNavText: { color: palette.primaryContainer, fontSize: 25, lineHeight: 27, fontWeight: '600' },
  calendarControlPressed: { opacity: 0.65 },
  calendarWeekdays: { flexDirection: 'row', gap: 4, marginBottom: 4 },
  calendarWeekday: {
    width: '13.1%',
    flexGrow: 1,
    color: palette.secondary,
    fontSize: 9,
    lineHeight: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  calendarDay: {
    width: '13.1%',
    minHeight: 42,
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: 10,
  },
  calendarDayOutside: { opacity: 0.34 },
  calendarDaySelected: { borderColor: palette.primaryContainer, opacity: 1 },
  calendarDateCircle: { width: 27, height: 27, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  calendarDateEligible: { borderColor: palette.primaryContainer },
  calendarDateToday: { backgroundColor: '#E8CFD5' },
  calendarDayText: { color: palette.text, fontSize: 12, lineHeight: 16, fontWeight: '600' },
  calendarDayTextOutside: { color: palette.secondary },
  calendarDots: { minHeight: 5, flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 2 },
  calendarDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: palette.primaryContainer },
  calendarLegend: { color: palette.secondary, fontSize: 10, lineHeight: 15, marginTop: 5, textAlign: 'center' },
  bookingListHeader: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  bookingListHeadingCopy: { minWidth: 0, flex: 1 },
  bookingListTitle: { color: palette.text, fontSize: 18, lineHeight: 24, fontWeight: '700' },
  bookingListSubtitle: { color: palette.secondary, fontSize: 11, lineHeight: 16, marginTop: 1 },
  cancelledFilter: {
    minHeight: 36,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 12,
    paddingHorizontal: 11,
  },
  cancelledFilterSelected: { borderColor: palette.primaryContainer, backgroundColor: palette.primarySoft },
  cancelledFilterText: { color: palette.secondary, fontSize: 11, lineHeight: 15, fontWeight: '700' },
  cancelledFilterTextSelected: { color: palette.primaryContainer },
  requestList: { gap: 12 },
  requestCard: {
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 18,
    backgroundColor: palette.background,
    padding: 15,
    boxShadow: '6px 6px 13px rgba(160,171,180,0.44), -6px -6px 13px rgba(255,255,255,0.9)',
  },
  requestTopRow: { width: '100%' },
  requestTopRowCompact: { flexDirection: 'column', alignItems: 'stretch', gap: 10 },
  requestSummary: { minWidth: 0, flex: 1, borderRadius: 6, paddingVertical: 2 },
  requestSummaryPressed: { opacity: 0.6 },
  namePriceRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  namePriceRowCompact: { flexDirection: 'column', gap: 3 },
  clientName: { minWidth: 0, flex: 1, color: palette.text, fontSize: 17, lineHeight: 23, fontWeight: '700' },
  price: { color: palette.primaryContainer, fontSize: 16, lineHeight: 22, fontWeight: '700' },
  requestMeta: { color: palette.secondary, fontSize: 12, lineHeight: 17, marginTop: 4 },
  locationRow: { minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 6 },
  locationIcon: { color: palette.primaryContainer, fontSize: 9, lineHeight: 17, fontWeight: '800', letterSpacing: 0.4 },
  locationText: { minWidth: 0, flex: 1, color: palette.secondary, fontSize: 12, lineHeight: 17 },
  serviceNames: { color: palette.secondary, fontSize: 12, lineHeight: 17, marginTop: 5 },
  requestFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, borderTopWidth: 1, borderTopColor: '#D6DCE0', marginTop: 13, paddingTop: 11 },
  viewDetailsButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 14, backgroundColor: palette.background, paddingHorizontal: 11, boxShadow: '3px 3px 7px rgba(160,171,180,0.36), -3px -3px 7px rgba(255,255,255,0.86)' },
  viewDetailsText: { color: palette.primaryContainer, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  viewDetailsChevron: { color: palette.primaryContainer, fontSize: 16, lineHeight: 18, fontWeight: '800' },
  requestActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  requestActionsCompact: { alignSelf: 'flex-end' },
  declineButton: {
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  declineButtonPressed: { backgroundColor: palette.surfaceDim },
  declineButtonText: { color: palette.secondary, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  acceptButton: {
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    backgroundColor: palette.primaryContainer,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  acceptButtonPressed: { opacity: 0.85 },
  acceptButtonText: { color: palette.onPrimary, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  buttonDisabled: { opacity: 0.5 },
  statusBadge: { borderRadius: 999, backgroundColor: workspaceStatus.requested.background, paddingHorizontal: 10, paddingVertical: 5 },
  statusBadgeConfirmed: { backgroundColor: workspaceStatus.confirmed.background },
  statusBadgeAction: { backgroundColor: workspaceStatus.requested.background },
  statusBadgeCompleted: { backgroundColor: palette.completedSoft },
  statusBadgeCancelled: { backgroundColor: palette.errorSoft },
  statusBadgeText: { color: workspaceStatus.requested.text, fontSize: 12, lineHeight: 16, fontWeight: '600' },
  statusTextConfirmed: { color: workspaceStatus.confirmed.text },
  statusTextAction: { color: workspaceStatus.requested.text },
  statusTextCompleted: { color: palette.completed },
  statusTextCancelled: { color: palette.error },
  emptyState: {
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E3E2E2',
    borderRadius: 18,
    backgroundColor: palette.background,
    paddingHorizontal: 24,
    paddingVertical: 40,
    boxShadow: '6px 6px 13px rgba(160,171,180,0.4), -6px -6px 13px rgba(255,255,255,0.88)',
  },
  emptyCalendarIcon: {
    width: 38,
    height: 36,
    overflow: 'hidden',
    borderWidth: 1.6,
    borderColor: palette.border,
    borderRadius: 5,
    marginBottom: 14,
  },
  emptyCalendarHeader: { height: 8, borderBottomWidth: 1.6, borderBottomColor: palette.border },
  emptyCalendarDotRow: { flexDirection: 'row', gap: 5, padding: 7 },
  emptyCalendarDot: { width: 5, height: 5, borderRadius: 2, backgroundColor: palette.border },
  emptyTitle: { color: palette.text, fontSize: 16, lineHeight: 22, fontWeight: '600', textAlign: 'center' },
  emptyCopy: { maxWidth: 320, color: palette.secondary, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 4 },
})
