import { Text } from '../components/AppText'
import React from 'react'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { MerchantBottomNavigation } from '../components/MerchantBottomNavigation'
import { MerchantWorkspaceHeader } from '../components/MerchantWorkspaceHeader'
import { neutralSelection } from '../theme/neumorphism'
import { workspaceStatusFor } from '../theme/tokens'
import type { CateringFoodTasting, CateringFoodTastingWorkflow } from '../lib/merchant'
import { providerBookingToday } from '../lib/event-booking-lead-time'
import { getProviderBookingCalendarDays, parseProviderBookingDate, providerBookingDateKey, providerBookingMonthLabel, providerBookingMonthStart, providerBookingSelectedDateLabel, type ProviderBookingCalendarDay } from '../lib/provider-booking-calendar'
import type { VenueBookingConfiguration } from '../lib/venue-booking'
import type { PhotoVideoPreEventPlan } from '../lib/photo-video-pre-event'
import type { PhotoVideoEventDayLog } from '../lib/photo-video-event-day'
import type { PhotoVideoDeliverableTracking } from '../lib/photo-video-deliverables'
import type { MerchantHomeTab } from './16-MerchantHome'

export type BookingRequestStatus = 'new' | 'confirmed' | 'completed' | 'cancelled'
export type BookingRequestNavigationTab = 'events' | 'bookings' | 'budget' | 'chat'

export interface ClientInstructionNote { body: string; category: string; id: string; tags: string[]; title: string }

export interface MerchantBookedService {
  amount: number; attendeeCount?: number; budgetPerHead?: number; cateringMenuItems?: string[]; cateringOptionName?: string; clientNotes?: string
  completionPaymentStatus?: 'awaiting_external_payment' | 'partially_confirmed' | 'fully_confirmed'; confirmedExternalPaymentAmount?: number
  foodTasting?: CateringFoodTasting; foodTastingEnabled?: boolean; foodTastingWorkflow?: CateringFoodTastingWorkflow; floristSelectionSummary?: string[]; photoVideoSelectionSummary?: string[]
  photoVideoPreEventPlan?: PhotoVideoPreEventPlan; photoVideoEventDayLog?: PhotoVideoEventDayLog; photoVideoDeliverableTracking?: PhotoVideoDeliverableTracking
  dietaryNotes?: string; downpaymentAmount?: number; id: string; instructions: ClientInstructionNote[]; packageDescription?: string; packageInclusions: string[]; packageName: string
  paymentStatus?: string; platformFeePaid?: number; initialProviderShare?: number; initialPaymentVerified?: boolean; remainingServiceBalance?: number
  mealType?: 'plated' | 'buffet' | 'packed'; outsideFood?: boolean; requestedTime?: string; serviceCategory?: string; serviceId?: string; serviceName: string
  status: BookingRequestStatus; submittedAt?: string; venueBookedHours?: number; venueEndAt?: string; venueOptionName?: string; venueBooking?: VenueBookingConfiguration
}

export interface MerchantBookingRequest {
  amount: number; attendeeCount?: number; budgetPerHead?: number; cateringMenuItems?: string[]; cateringOptionName?: string; clientEmail?: string; clientNotes?: string
  completionPaymentStatus?: 'awaiting_external_payment' | 'partially_confirmed' | 'fully_confirmed'; confirmedExternalPaymentAmount?: number
  foodTasting?: CateringFoodTasting; foodTastingEnabled?: boolean; foodTastingWorkflow?: CateringFoodTastingWorkflow; floristSelectionSummary?: string[]; photoVideoSelectionSummary?: string[]
  photoVideoPreEventPlan?: PhotoVideoPreEventPlan; photoVideoEventDayLog?: PhotoVideoEventDayLog; photoVideoDeliverableTracking?: PhotoVideoDeliverableTracking
  dietaryNotes?: string; downpaymentAmount?: number; clientName: string; currency: 'PHP'; eventDate: string; eventId?: string; eventName?: string; eventType?: string; guestCount?: number; id: string
  instructions?: ClientInstructionNote[]; location?: string; packageDescription?: string; packageInclusions?: string[]; packageName: string; paymentStatus?: string; platformFeePaid?: number
  initialProviderShare?: number; initialPaymentVerified?: boolean; remainingServiceBalance?: number; mealType?: 'plated' | 'buffet' | 'packed'; outsideFood?: boolean
  requestedTime?: string; serviceCategory?: string; serviceId?: string; serviceName?: string; services?: MerchantBookedService[]; status: BookingRequestStatus; submittedAt?: string
  venue?: string; venueLatitude?: number; venueLongitude?: number; venueBookedHours?: number; venueEndAt?: string; venueOptionName?: string; venueBooking?: VenueBookingConfiguration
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

const calendarWeekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const statusLabels: Record<BookingRequestStatus, string> = { new: 'Pending', confirmed: 'Confirmed', completed: 'Completed', cancelled: 'Cancelled' }
const statusPriority = (status: BookingRequestStatus) => status === 'new' ? 0 : status === 'confirmed' ? 1 : status === 'completed' ? 2 : 3
const formatPrice = (request: MerchantBookingRequest) => new Intl.NumberFormat('en-PH', { currency: request.currency, maximumFractionDigits: 0, style: 'currency' }).format(request.amount)
const displayScheduleTime = (value?: string) => {
  const time = value?.trim()
  if (!time) return 'Schedule to be confirmed'
  const match = /^(\d{1,2}):(\d{2})/.exec(time)
  if (!match) return time
  const hour = Number(match[1])
  return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? 'PM' : 'AM'}`
}

export const BookingRequestScreen: React.FC<BookingRequestScreenProps> = ({ hasUnreadNotifications = false, showBottomNavigation = true, onOpenNotifications, onSelectMerchantTab, onSelectNavigationTab, onSelectRequest, requests = [] }) => {
  const { width } = useWindowDimensions()
  const isWide = width >= 768
  const initialTodayKey = React.useMemo(() => providerBookingDateKey(providerBookingToday()), [])
  const [selectedDate, setSelectedDate] = React.useState(initialTodayKey)
  const [calendarMonth, setCalendarMonth] = React.useState(() => providerBookingMonthStart(providerBookingToday()))
  const hasSelectedInitialSchedule = React.useRef(false)
  const requestsByDate = React.useMemo(() => requests.reduce<Map<string, MerchantBookingRequest[]>>((dates, request) => {
    if (!parseProviderBookingDate(request.eventDate)) return dates
    dates.set(request.eventDate, [...(dates.get(request.eventDate) ?? []), request])
    return dates
  }, new Map()), [requests])

  React.useEffect(() => {
    if (hasSelectedInitialSchedule.current || requestsByDate.get(selectedDate)?.length || requests.length === 0) return
    const validRequests = requests.filter((request) => Boolean(parseProviderBookingDate(request.eventDate))).sort((left, right) => left.eventDate.localeCompare(right.eventDate))
    const nextRequest = validRequests.find((request) => request.eventDate >= initialTodayKey) ?? validRequests[0]
    if (!nextRequest) return
    hasSelectedInitialSchedule.current = true
    setSelectedDate(nextRequest.eventDate)
    setCalendarMonth(providerBookingMonthStart(parseProviderBookingDate(nextRequest.eventDate)!))
  }, [initialTodayKey, requests, requestsByDate, selectedDate])

  const calendarDays = React.useMemo(() => getProviderBookingCalendarDays(calendarMonth, providerBookingToday()), [calendarMonth])
  const selectedDateRequests = [...(requestsByDate.get(selectedDate) ?? [])].sort((left, right) => statusPriority(left.status) - statusPriority(right.status) || (left.eventName ?? '').localeCompare(right.eventName ?? ''))
  const monthScheduleCount = calendarDays.filter((day) => day.inCurrentMonth).reduce((count, day) => count + (requestsByDate.get(day.key)?.length ?? 0), 0)
  const selectCalendarDay = (day: ProviderBookingCalendarDay) => { setSelectedDate(day.key); if (!day.inCurrentMonth) setCalendarMonth(providerBookingMonthStart(day.date)) }
  const changeMonth = (offset: number) => setCalendarMonth((month) => new Date(month.getFullYear(), month.getMonth() + offset, 1))
  const selectToday = () => { const today = providerBookingToday(); setSelectedDate(providerBookingDateKey(today)); setCalendarMonth(providerBookingMonthStart(today)) }

  return <View style={styles.screen}>
    <MerchantWorkspaceHeader hasUnreadNotifications={hasUnreadNotifications} onOpenNotifications={onOpenNotifications} />
    <ScrollView contentContainerStyle={[styles.scrollContent, isWide && styles.scrollContentWide]} showsVerticalScrollIndicator={false}>
      <View style={[styles.mainContent, isWide && styles.wideHorizontalPadding]}>
        <View style={styles.pageHeading}><Text accessibilityRole="header" style={styles.pageTitle}>Your booking calendar</Text><Text style={styles.pageSubtitle}>Select a day to review pending requests and confirmed event schedules.</Text></View>
        <View style={[styles.workspace, isWide && styles.workspaceWide]}>
          <View style={styles.calendarColumn}>
            <View style={styles.calendarCard}>
              <View style={styles.monthHeader}>
                <Pressable accessibilityLabel="Show previous month" accessibilityRole="button" hitSlop={6} onPress={() => changeMonth(-1)} style={({ pressed }) => [styles.monthButton, pressed && styles.monthButtonPressed]}><MaterialIcons name="chevron-left" size={22} color={palette.burgundy} /></Pressable>
                <View style={styles.monthTitleGroup}><Text style={styles.monthEyebrow}>{monthScheduleCount} SCHEDULE{monthScheduleCount === 1 ? '' : 'S'}</Text><Text accessibilityRole="header" style={styles.monthTitle}>{providerBookingMonthLabel(calendarMonth)}</Text></View>
                <Pressable accessibilityLabel="Show next month" accessibilityRole="button" hitSlop={6} onPress={() => changeMonth(1)} style={({ pressed }) => [styles.monthButton, pressed && styles.monthButtonPressed]}><MaterialIcons name="chevron-right" size={22} color={palette.burgundy} /></Pressable>
              </View>
              <Pressable accessibilityLabel="Show today" accessibilityRole="button" onPress={selectToday} style={({ pressed }) => [styles.todayButton, pressed && styles.todayButtonPressed]}><MaterialIcons name="today" size={15} color={palette.burgundy} /><Text style={styles.todayButtonText}>Today</Text></Pressable>
              <View style={styles.weekHeader}>{calendarWeekdays.map((day) => <Text key={day} style={styles.weekDay}>{day}</Text>)}</View>
              <View style={styles.calendarGrid}>{Array.from({ length: calendarDays.length / 7 }, (_, weekIndex) => <View key={`week-${weekIndex}`} style={styles.calendarWeek}>{calendarDays.slice(weekIndex * 7, (weekIndex + 1) * 7).map((day) => {
                const dayRequests = requestsByDate.get(day.key) ?? []
                const selected = selectedDate === day.key
                const primaryStatus = [...dayRequests].sort((left, right) => statusPriority(left.status) - statusPriority(right.status))[0]?.status
                return <View key={day.key} style={styles.dateCellWrapper}><Pressable accessibilityLabel={`${providerBookingSelectedDateLabel(day.key)}${day.isToday ? ', today' : ''}${dayRequests.length ? `, ${dayRequests.length} scheduled booking${dayRequests.length === 1 ? '' : 's'}` : ', no bookings'}`} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => selectCalendarDay(day)} style={({ pressed }) => [styles.dateCell, dayRequests.length > 0 && styles.dateCellWithSchedule, selected && styles.dateCellSelected, pressed && styles.dateCellPressed]}>
                  <View style={[styles.dateNumberShell, day.isToday && styles.dateNumberToday, selected && styles.dateNumberSelected]}><Text style={[styles.dateNumber, !day.inCurrentMonth && styles.dateNumberOutside, selected && styles.dateNumberSelectedText]}>{day.day}</Text></View>
                  <View style={styles.scheduleMarkerRow}>{dayRequests.slice(0, 3).map((request) => <View key={request.id} style={[styles.scheduleMarker, { backgroundColor: workspaceStatusFor(request.status).text }]} />)}{dayRequests.length > 3 ? <Text style={[styles.scheduleOverflow, selected && styles.dateNumberSelectedText]}>+{dayRequests.length - 3}</Text> : null}</View>
                  {primaryStatus ? <View style={[styles.scheduleStatusLine, { backgroundColor: workspaceStatusFor(primaryStatus).text }]} /> : null}
                </Pressable></View>
              })}</View>)}</View>
              <View style={styles.legend}>
              {(['new', 'confirmed', 'completed', 'cancelled'] as BookingRequestStatus[]).map((status) => <View key={status} style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: workspaceStatusFor(status).text }]} /><Text style={styles.legendText}>{statusLabels[status]}</Text></View>)}
              </View>
            </View>
          </View>
          <View style={[styles.schedulePanel, !isWide && styles.schedulePanelSeparated]}>
            <View style={styles.schedulePanelHeading}><View style={styles.schedulePanelIcon}><MaterialIcons name="event" size={18} color={palette.burgundy} /></View><View style={styles.schedulePanelCopy}><Text style={styles.scheduleEyebrow}>SELECTED DATE</Text><Text style={styles.scheduleDate}>{providerBookingSelectedDateLabel(selectedDate)}</Text></View></View>
            {selectedDateRequests.length ? selectedDateRequests.map((request) => {
              const status = workspaceStatusFor(request.status)
              const serviceLabel = request.services?.length ? `${request.services.length} service${request.services.length === 1 ? '' : 's'}` : request.serviceName || request.packageName
              return <Pressable key={request.id} accessibilityLabel={`${request.eventName || 'Untitled event'}, ${statusLabels[request.status]}, ${request.eventDate}`} accessibilityRole="button" onPress={() => onSelectRequest?.(request)} style={({ pressed }) => [styles.scheduleCard, pressed && styles.scheduleCardPressed]}>
                <View style={styles.providerEventIcon}><MaterialIcons name="event-available" size={24} color={palette.burgundy} /></View>
                <View style={styles.bookingCopy}><Text numberOfLines={1} style={styles.bookingName}>{request.eventName || 'Untitled event'}</Text><View style={styles.detailItem}><MaterialIcons name="person-outline" size={15} color={palette.muted} /><Text numberOfLines={1} style={styles.detailText}>{request.clientName}</Text></View><View style={styles.detailItem}><MaterialIcons name="schedule" size={15} color={palette.muted} /><Text style={styles.detailText}>{displayScheduleTime(request.requestedTime)}</Text></View><Text numberOfLines={1} style={styles.serviceText}>{serviceLabel}</Text><View style={[styles.statusBadge, { backgroundColor: status.background }]}><View style={[styles.statusDot, { backgroundColor: status.text }]} /><Text style={[styles.statusText, { color: status.text }]}>{statusLabels[request.status].toUpperCase()}</Text></View></View>
                <View style={styles.cardAside}><Text style={styles.bookingPrice}>{formatPrice(request)}</Text><MaterialIcons name="chevron-right" size={20} color={palette.muted} /></View>
              </Pressable>
            }) : <View style={styles.emptyState}><View style={styles.emptyIconShell}><MaterialIcons name="event-available" size={26} color={palette.burgundy} /></View><Text style={styles.emptyTitle}>No schedules on this day</Text><Text style={styles.emptyDescription}>New booking requests and accepted event work will appear here when they are scheduled for this date.</Text></View>}
          </View>
        </View>
      </View>
    </ScrollView>
    {showBottomNavigation && !isWide ? <MerchantBottomNavigation activeTab="bookings" onSelectTab={(tab) => { onSelectMerchantTab?.(tab); if (tab === 'home') onSelectNavigationTab?.('events'); if (tab === 'bookings') onSelectNavigationTab?.('bookings'); if (tab === 'messages') onSelectNavigationTab?.('chat') }} /> : null}
  </View>
}

const palette = { background: neutralSelection.surface, burgundy: '#6B1E2E', muted: '#5E5E5E', text: '#1A1C1C' } as const

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background }, scrollContent: { flexGrow: 1, paddingBottom: 96 }, scrollContentWide: { paddingBottom: 44 }, mainContent: { width: '100%', maxWidth: 1200, alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 24 }, wideHorizontalPadding: { paddingHorizontal: 64 }, pageHeading: { maxWidth: 800, marginBottom: 22 }, pageTitle: { color: palette.text, fontSize: 24, lineHeight: 31, fontWeight: '800' }, pageSubtitle: { color: palette.muted, fontSize: 14, lineHeight: 21, marginTop: 5 }, workspace: { width: '100%', gap: 28 }, workspaceWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 28 }, calendarColumn: { minWidth: 0, flex: 1.18 },
  calendarCard: { position: 'relative', zIndex: 0, borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 24, backgroundColor: neutralSelection.surface, padding: 14, boxShadow: neutralSelection.raisedShadow }, monthHeader: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, monthButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 21, backgroundColor: neutralSelection.surface, boxShadow: '3px 3px 7px rgba(160,171,180,0.42), -3px -3px 7px rgba(255,255,255,0.92)' }, monthButtonPressed: { boxShadow: neutralSelection.sunkenShadow, transform: [{ scale: 0.96 }] }, monthTitleGroup: { minWidth: 0, flex: 1, alignItems: 'center' }, monthEyebrow: { color: palette.muted, fontSize: 9, lineHeight: 13, fontWeight: '800', letterSpacing: 0.8 }, monthTitle: { color: palette.text, fontSize: 20, lineHeight: 27, fontWeight: '800', textAlign: 'center', marginTop: 1 }, todayButton: { alignSelf: 'center', minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 16, backgroundColor: neutralSelection.surface, marginTop: 4, paddingHorizontal: 13, boxShadow: '2px 2px 5px rgba(160,171,180,0.38), -2px -2px 5px rgba(255,255,255,0.92)' }, todayButtonPressed: { boxShadow: neutralSelection.sunkenShadow, transform: [{ scale: 0.97 }] }, todayButtonText: { color: palette.burgundy, fontSize: 12, lineHeight: 16, fontWeight: '800' },
  weekHeader: { flexDirection: 'row', marginTop: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(158,169,178,0.28)', paddingBottom: 6 }, weekDay: { width: '14.285714%', color: palette.muted, fontSize: 10, lineHeight: 14, fontWeight: '800', textAlign: 'center' }, calendarGrid: { paddingTop: 8 }, calendarWeek: { flexDirection: 'row' }, dateCellWrapper: { minWidth: 0, flex: 1, padding: 2 }, dateCell: { position: 'relative', minHeight: 52, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent', borderRadius: 14, backgroundColor: 'transparent' }, dateCellWithSchedule: { backgroundColor: 'rgba(255,255,255,0.36)', boxShadow: '2px 2px 5px rgba(160,171,180,0.28), -2px -2px 5px rgba(255,255,255,0.76)' }, dateCellSelected: { borderColor: neutralSelection.selectedEdge, backgroundColor: neutralSelection.selectedSurface, boxShadow: neutralSelection.selectedRaisedShadow }, dateCellPressed: { boxShadow: neutralSelection.sunkenShadow, transform: [{ scale: 0.95 }] }, dateNumberShell: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 14 }, dateNumberToday: { backgroundColor: '#E8CFD5' }, dateNumberSelected: { backgroundColor: 'rgba(255,255,255,0.14)' }, dateNumber: { color: palette.text, fontSize: 13, lineHeight: 18, fontWeight: '700' }, dateNumberOutside: { color: '#9DA6AD' }, dateNumberSelectedText: { color: neutralSelection.selectedText }, scheduleMarkerRow: { height: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, marginTop: 1 }, scheduleMarker: { width: 4, height: 4, borderRadius: 2 }, scheduleOverflow: { color: palette.muted, fontSize: 8, lineHeight: 10, fontWeight: '800' }, scheduleStatusLine: { position: 'absolute', right: 11, bottom: 5, left: 11, height: 2, borderRadius: 1 }, legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14, paddingTop: 16 }, legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 }, legendDot: { width: 7, height: 7, borderRadius: 4 }, legendText: { color: palette.muted, fontSize: 11, lineHeight: 15 },
  schedulePanel: { position: 'relative', zIndex: 1, minWidth: 0, flex: 0.82, gap: 12, borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 24, backgroundColor: neutralSelection.surface, padding: 16, boxShadow: neutralSelection.raisedShadow }, schedulePanelHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 3 }, schedulePanelIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: neutralSelection.surface, boxShadow: neutralSelection.sunkenShadow }, schedulePanelCopy: { minWidth: 0, flex: 1 }, scheduleEyebrow: { color: palette.muted, fontSize: 9, lineHeight: 13, fontWeight: '800', letterSpacing: 0.8 }, scheduleDate: { color: palette.text, fontSize: 16, lineHeight: 22, fontWeight: '800', marginTop: 1 }, scheduleCard: { minHeight: 112, flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 18, backgroundColor: neutralSelection.surface, padding: 10, boxShadow: '4px 4px 10px rgba(160,171,180,0.4), -4px -4px 10px rgba(255,255,255,0.92)' }, scheduleCardPressed: { boxShadow: neutralSelection.sunkenShadow, transform: [{ scale: 0.985 }] }, providerEventIcon: { width: 58, height: 58, flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.84)', borderRadius: 14, backgroundColor: '#E8CFD5', boxShadow: neutralSelection.sunkenShadow }, bookingCopy: { minWidth: 0, flex: 1 }, bookingName: { color: palette.text, fontSize: 15, lineHeight: 20, fontWeight: '800' }, detailItem: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 }, detailText: { minWidth: 0, flex: 1, color: palette.muted, fontSize: 12, lineHeight: 17 }, serviceText: { color: palette.muted, fontSize: 11, lineHeight: 15, marginTop: 3 }, statusBadge: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 12, marginTop: 6, paddingHorizontal: 8, paddingVertical: 3 }, statusDot: { width: 6, height: 6, borderRadius: 3 }, statusText: { fontSize: 9, lineHeight: 12, fontWeight: '800', letterSpacing: 0.7 }, cardAside: { alignSelf: 'stretch', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8, paddingVertical: 3 }, bookingPrice: { color: palette.burgundy, fontSize: 12, lineHeight: 16, fontWeight: '800', textAlign: 'right' }, emptyState: { minHeight: 260, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 36 }, emptyIconShell: { width: 58, height: 58, alignItems: 'center', justifyContent: 'center', borderRadius: 29, backgroundColor: neutralSelection.surface, boxShadow: neutralSelection.sunkenShadow }, emptyTitle: { color: palette.text, fontSize: 17, lineHeight: 24, fontWeight: '800', textAlign: 'center', marginTop: 14 }, emptyDescription: { color: palette.muted, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 5 },
  schedulePanelSeparated: { marginTop: 22, borderColor: 'rgba(112, 27, 48, 0.22)' },
})
