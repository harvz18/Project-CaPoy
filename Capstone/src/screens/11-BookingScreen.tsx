import { Text } from '../components/AppText'
import React from 'react'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { Image, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { ClientBottomNavigation, ClientMainTab } from '../components/ClientBottomNavigation'
import { neutralSelection } from '../theme/neumorphism'
import { workspaceStatusFor } from '../theme/tokens'
import { isEventDateBookable, minimumEventBookingDateLabel } from '../lib/event-booking-lead-time'
import type { CateringFoodTasting, CateringFoodTastingWorkflow } from '../lib/merchant'
import type { VenueBookingConfiguration } from '../lib/venue-booking'
import type { PhotoVideoPreEventPlan } from '../lib/photo-video-pre-event'
import type { PhotoVideoEventDayLog } from '../lib/photo-video-event-day'
import type { PhotoVideoDeliverableTracking } from '../lib/photo-video-deliverables'

export type BookingStatus = 'all' | 'confirmed' | 'requested' | 'completed' | 'cancelled'
export type BookingTab = ClientMainTab | 'merchants'

export interface BookingServiceItem {
  amount: number
  bookingId: string
  category: string
  clientNotes?: string
  completionPaymentStatus?: 'awaiting_external_payment' | 'partially_confirmed' | 'fully_confirmed'
  confirmedExternalPaymentAmount?: number
  foodTasting?: CateringFoodTasting
  foodTastingEnabled?: boolean
  foodTastingPreference?: boolean
  foodTastingWorkflow?: CateringFoodTastingWorkflow
  finalCateringMenu?: { courses: Array<{ name: string; selectedItemNames: string[] }>; source?: 'direct_selection' | 'food_tasting' | 'venue_catering_package' }
  image: string
  initialProviderShare?: number
  isCateringService?: boolean
  isVenueCateringPackage?: boolean
  initialPaymentRecordedAt?: string
  packageDescription?: string
  packageInclusions?: string[]
  packageName?: string
  paymentStatus: string
  photoVideoPreEventPlan?: PhotoVideoPreEventPlan
  photoVideoEventDayLog?: PhotoVideoEventDayLog
  photoVideoDeliverableTracking?: PhotoVideoDeliverableTracking
  providerId: string
  providerName: string
  rawStatus: string
  replacementAvailable?: boolean
  replacedByBookingId?: string
  remainingServiceBalance?: number
  requestedDate?: string
  requestedTime?: string
  serviceAmount?: number
  serviceId: string
  serviceName: string
  status: 'confirmed' | 'declined' | 'requested' | 'completed' | 'cancelled'
  updatedAt: string
  venueBooking?: VenueBookingConfiguration
}

export interface BookingItem {
  amount?: number
  category: string
  createdAt?: string
  coordinatorAvatarUrl?: string
  coordinatorFeeAmount?: number
  coordinatorName?: string
  coordinatorUserId?: string
  coordinatorAssignmentStatus?: string
  coordinatorRequired?: boolean
  churchArrangement?: {
    activeProposalId?: string
    arrangementStatus: string
    ceremonyDate?: string
    ceremonyTime?: string
    churchAddress?: string
    churchContact?: string
    churchLatitude?: number
    churchLongitude?: number
    churchName?: string
    clientRespondedAt?: string
    clientResponseReason?: string
    clientResponseStatus?: 'not_requested' | 'pending' | 'approved' | 'declined'
    confirmationMethod?: 'external_discussion' | 'multivent' | 'other'
    confirmationNotes?: string
    coordinatorConfirmedAt?: string
    coordinatorConfirmedBy?: string
    notes?: string
    preferredChurch?: string
    proposalVersion?: number
    updatedAt?: string
  }
  date: string
  eventId?: string
  isChurchWedding?: boolean
  hasFeedback?: boolean
  feedbackBlockedByExistingReview?: boolean
  feedbackStatusKnown?: boolean
  eventType?: string
  guestCount?: number
  id: string
  image: string
  imageLabel: string
  location?: string
  name: string
  paymentStatus?: string
  paymentState?: 'not_initiated' | 'payment_initiated' | 'paid_or_verified' | 'payment_failed_or_cancelled'
  rawStatus?: string
  requestedTime?: string
  status: Exclude<BookingStatus, 'all'>
  services?: BookingServiceItem[]
  updatedAt?: string
  venue?: string
  venueLatitude?: number
  venueLongitude?: number
  venueBooking?: VenueBookingConfiguration
}

interface BookingScreenProps {
  bookings?: BookingItem[]
  showBottomNavigation?: boolean
  onOpenMenu?: () => void
  onOpenProfile?: () => void
  onCreateEventForDate?: (date: string) => void
  onSelectBooking?: (booking: BookingItem) => void
  onSelectTab?: (tab: BookingTab) => void
  onScrollDirectionChange?: (direction: 'down' | 'up') => void
  unreadBookingResourceIds?: ReadonlySet<string>
}

interface CalendarDay { date: Date; dateKey: string; dayNumber: number; isCurrentMonth: boolean }

const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const padNumber = (value: number) => String(value).padStart(2, '0')
const dateKeyFromDate = (date: Date) => `${date.getFullYear()}-${padNumber(date.getMonth() + 1)}-${padNumber(date.getDate())}`
const todayDateKey = () => dateKeyFromDate(new Date())

const dateFromKey = (value: string) => {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return Number.isNaN(date.getTime()) ? new Date() : date
}

const bookingDateKey = (value: string) => {
  const matchedDate = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (matchedDate) return `${matchedDate[1]}-${matchedDate[2]}-${matchedDate[3]}`
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? '' : dateKeyFromDate(parsed)
}

const buildCalendarDays = (month: Date): CalendarDay[] => {
  const start = new Date(month.getFullYear(), month.getMonth(), 1 - month.getDay())
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const weekCount = Math.ceil((month.getDay() + daysInMonth) / 7)
  return Array.from({ length: weekCount * 7 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)
    return { date, dateKey: dateKeyFromDate(date), dayNumber: date.getDate(), isCurrentMonth: date.getFullYear() === month.getFullYear() && date.getMonth() === month.getMonth() }
  })
}

const statusPriority = (status: BookingItem['status']) => status === 'requested' ? 0 : status === 'confirmed' ? 1 : status === 'completed' ? 2 : 3

const displayScheduleTime = (value?: string) => {
  const time = value?.trim()
  if (!time) return 'Schedule to be confirmed'
  const matched = /^(\d{1,2}):(\d{2})/.exec(time)
  if (!matched) return time
  const hour = Number(matched[1])
  return `${hour % 12 || 12}:${matched[2]} ${hour >= 12 ? 'PM' : 'AM'}`
}

const calendarDateLabel = (dateKey: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-PH', options).format(dateFromKey(dateKey))

export const BookingScreen: React.FC<BookingScreenProps> = ({
  bookings = [],
  showBottomNavigation = true,
  onOpenMenu,
  onCreateEventForDate,
  onSelectBooking,
  onSelectTab,
  onScrollDirectionChange,
  unreadBookingResourceIds = new Set(),
}) => {
  const { width } = useWindowDimensions()
  const isWide = width >= 768
  const initialTodayKey = React.useMemo(todayDateKey, [])
  const [visibleMonth, setVisibleMonth] = React.useState(() => {
    const date = dateFromKey(initialTodayKey)
    return new Date(date.getFullYear(), date.getMonth(), 1)
  })
  const [selectedDateKey, setSelectedDateKey] = React.useState(initialTodayKey)
  const [isCreateConfirmationVisible, setIsCreateConfirmationVisible] = React.useState(false)
  const hasSelectedInitialBooking = React.useRef(false)
  const lastScrollY = React.useRef(0)
  const bookingsByDate = React.useMemo(() => bookings.reduce<Record<string, BookingItem[]>>((result, booking) => {
    const dateKey = bookingDateKey(booking.date)
    if (dateKey) result[dateKey] = [...(result[dateKey] ?? []), booking]
    return result
  }, {}), [bookings])

  React.useEffect(() => {
    if (hasSelectedInitialBooking.current || bookingsByDate[selectedDateKey]?.length || bookings.length === 0) return
    const nextBooking = [...bookings]
      .filter((booking) => bookingDateKey(booking.date) >= initialTodayKey)
      .sort((left, right) => bookingDateKey(left.date).localeCompare(bookingDateKey(right.date)))[0]
      ?? [...bookings].sort((left, right) => bookingDateKey(left.date).localeCompare(bookingDateKey(right.date)))[0]
    const dateKey = bookingDateKey(nextBooking?.date ?? '')
    if (!dateKey) return
    hasSelectedInitialBooking.current = true
    setSelectedDateKey(dateKey)
    const date = dateFromKey(dateKey)
    setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), 1))
  }, [bookings, bookingsByDate, initialTodayKey, selectedDateKey])

  const calendarDays = React.useMemo(() => buildCalendarDays(visibleMonth), [visibleMonth])
  const selectedBookings = [...(bookingsByDate[selectedDateKey] ?? [])].sort((left, right) => statusPriority(left.status) - statusPriority(right.status) || left.name.localeCompare(right.name))
  const monthLabel = new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric' }).format(visibleMonth)
  const selectedDateLabel = calendarDateLabel(selectedDateKey, { day: 'numeric', month: 'long', weekday: 'long', year: 'numeric' })
  const canCreateEventForSelectedDate = selectedBookings.length === 0 && isEventDateBookable(selectedDateKey)
  const monthBookingCount = calendarDays
    .filter((day) => day.isCurrentMonth)
    .reduce((count, day) => count + (bookingsByDate[day.dateKey]?.length ?? 0), 0)
  const changeMonth = (offset: number) => setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1))
  const selectDay = (day: CalendarDay) => {
    setIsCreateConfirmationVisible(false)
    setSelectedDateKey(day.dateKey)
    if (!day.isCurrentMonth) setVisibleMonth(new Date(day.date.getFullYear(), day.date.getMonth(), 1))
  }
  const showToday = () => {
    const date = dateFromKey(initialTodayKey)
    setSelectedDateKey(initialTodayKey)
    setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), 1))
  }

  return (
    <View style={styles.screen}>
      <View style={styles.topAppBar}>
        <View style={[styles.topAppBarContent, isWide && styles.wideHorizontalPadding]}>
          <Pressable accessibilityLabel="Back to home" accessibilityRole="button" hitSlop={8} onPress={onOpenMenu} style={({ pressed }) => [styles.headerButton, pressed && styles.headerButtonPressed]}>
            <MaterialIcons name="arrow-back" size={22} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.headerTitle}>MY BOOKINGS</Text>
          <View style={styles.headerSpacer} />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, isWide && styles.scrollContentWide]}
        onScroll={(event) => {
          const scrollY = Math.max(0, event.nativeEvent.contentOffset.y)
          const delta = scrollY - lastScrollY.current
          if (Math.abs(delta) < 8) return
          lastScrollY.current = scrollY
          onScrollDirectionChange?.(delta > 0 ? 'down' : 'up')
        }}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.mainContent, isWide && styles.wideHorizontalPadding]}>
          <View style={styles.pageHeading}>
            <Text accessibilityRole="header" style={styles.pageTitle}>Your booking calendar</Text>
            <Text style={styles.pageSubtitle}>Select a day to see each wedding schedule and booking status.</Text>
          </View>

          <View style={[styles.workspace, isWide && styles.workspaceWide]}>
            <View style={styles.calendarColumn}>
              <View style={styles.calendarCard}>
                <View style={styles.monthHeader}>
                  <Pressable accessibilityLabel="Show previous month" accessibilityRole="button" hitSlop={6} onPress={() => changeMonth(-1)} style={({ pressed }) => [styles.monthButton, pressed && styles.monthButtonPressed]}>
                    <MaterialIcons name="chevron-left" size={22} color={palette.burgundy} />
                  </Pressable>
                  <View style={styles.monthTitleGroup}>
                    <Text style={styles.monthEyebrow}>{monthBookingCount} SCHEDULE{monthBookingCount === 1 ? '' : 'S'}</Text>
                    <Text accessibilityRole="header" style={styles.monthTitle}>{monthLabel}</Text>
                  </View>
                  <Pressable accessibilityLabel="Show next month" accessibilityRole="button" hitSlop={6} onPress={() => changeMonth(1)} style={({ pressed }) => [styles.monthButton, pressed && styles.monthButtonPressed]}>
                    <MaterialIcons name="chevron-right" size={22} color={palette.burgundy} />
                  </Pressable>
                </View>
                <Pressable accessibilityLabel="Show today" accessibilityRole="button" onPress={showToday} style={({ pressed }) => [styles.todayButton, pressed && styles.todayButtonPressed]}>
                  <MaterialIcons name="today" size={15} color={palette.burgundy} /><Text style={styles.todayButtonText}>Today</Text>
                </Pressable>
                <View style={styles.weekHeader}>{weekDays.map((day) => <Text key={day} style={styles.weekDay}>{day}</Text>)}</View>
                <View style={styles.calendarGrid}>
                  {Array.from({ length: calendarDays.length / 7 }, (_, weekIndex) => (
                    <View key={`week-${weekIndex}`} style={styles.calendarWeek}>
                    {calendarDays.slice(weekIndex * 7, (weekIndex + 1) * 7).map((day) => {
                    const dayBookings = bookingsByDate[day.dateKey] ?? []
                    const selected = day.dateKey === selectedDateKey
                    const today = day.dateKey === initialTodayKey
                    const primaryStatus = [...dayBookings].sort((left, right) => statusPriority(left.status) - statusPriority(right.status))[0]?.status
                    return (
                      <View key={day.dateKey} style={styles.dateCellWrapper}>
                        <Pressable
                          accessibilityLabel={`${calendarDateLabel(day.dateKey, { dateStyle: 'full' })}${today ? ', today' : ''}${dayBookings.length ? `, ${dayBookings.length} scheduled booking${dayBookings.length === 1 ? '' : 's'}` : ', no bookings'}`}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          onPress={() => selectDay(day)}
                          style={({ pressed }) => [styles.dateCell, dayBookings.length > 0 && styles.dateCellWithSchedule, selected && styles.dateCellSelected, pressed && styles.dateCellPressed]}
                        >
                          <View style={[styles.dateNumberShell, today && styles.dateNumberToday, selected && styles.dateNumberSelected]}><Text style={[styles.dateNumber, !day.isCurrentMonth && styles.dateNumberOutside, selected && styles.dateNumberSelectedText]}>{day.dayNumber}</Text></View>
                          <View style={styles.scheduleMarkerRow}>
                            {dayBookings.slice(0, 3).map((booking) => <View key={booking.id} style={[styles.scheduleMarker, { backgroundColor: workspaceStatusFor(booking.status).text }]} />)}
                            {dayBookings.length > 3 ? <Text style={[styles.scheduleOverflow, selected && styles.dateNumberSelectedText]}>+{dayBookings.length - 3}</Text> : null}
                          </View>
                          {primaryStatus ? <View style={[styles.scheduleStatusLine, { backgroundColor: workspaceStatusFor(primaryStatus).text }]} /> : null}
                        </Pressable>
                      </View>
                    )
                    })}
                    </View>
                  ))}
                </View>
                <View style={styles.legend}>
                  <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: workspaceStatusFor('requested').text }]} /><Text style={styles.legendText}>Requested</Text></View>
                  <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: workspaceStatusFor('confirmed').text }]} /><Text style={styles.legendText}>Confirmed</Text></View>
                  <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: workspaceStatusFor('completed').text }]} /><Text style={styles.legendText}>Completed</Text></View>
                </View>
              </View>
            </View>
            <View style={[styles.schedulePanel, !isWide && styles.schedulePanelSeparated]}>
              <View style={styles.schedulePanelHeading}>
                <View style={styles.schedulePanelIcon}><MaterialIcons name="event" size={18} color={palette.burgundy} /></View>
                <View style={styles.schedulePanelCopy}><Text style={styles.scheduleEyebrow}>SELECTED DATE</Text><Text style={styles.scheduleDate}>{selectedDateLabel}</Text></View>
              </View>
              {selectedBookings.length ? selectedBookings.map((booking) => {
                const hasUnreadUpdate = [booking.id, booking.eventId, ...(booking.services ?? []).map((service) => service.bookingId)].some((id) => Boolean(id && unreadBookingResourceIds.has(id)))
                const status = workspaceStatusFor(booking.status)
                return (
                  <Pressable key={booking.id} accessibilityLabel={`${booking.name}, ${booking.status}, ${booking.date}`} accessibilityRole="button" onPress={() => onSelectBooking?.(booking)} style={({ pressed }) => [styles.scheduleCard, pressed && styles.scheduleCardPressed]}>
                    {booking.image ? <Image accessibilityLabel={booking.imageLabel} resizeMode="cover" source={{ uri: booking.image }} style={styles.thumbnail} /> : <View style={[styles.thumbnail, styles.thumbnailPlaceholder]}><Text style={styles.thumbnailPlaceholderText}>{booking.name.charAt(0)}</Text></View>}
                    <View style={styles.bookingCopy}>
                      <View style={styles.bookingHeading}><Text numberOfLines={1} style={styles.bookingName}>{booking.name}</Text>{hasUnreadUpdate ? <View accessibilityLabel="Unread booking update" style={styles.bookingUnreadDot} /> : null}</View>
                      <View style={styles.detailItem}><MaterialIcons name="schedule" size={15} color={palette.muted} /><Text style={styles.detailText}>{displayScheduleTime(booking.requestedTime)}</Text></View>
                      <View style={styles.detailItem}><MaterialIcons name="category" size={15} color={palette.muted} /><Text numberOfLines={1} style={styles.detailText}>{booking.services?.length ? `${booking.services.length} service${booking.services.length === 1 ? '' : 's'}` : booking.category}</Text></View>
                      <View style={[styles.statusBadge, { backgroundColor: status.background }]}><View style={[styles.statusDot, { backgroundColor: status.text }]} /><Text style={[styles.statusText, { color: status.text }]}>{booking.status.toUpperCase()}</Text></View>
                    </View>
                    <MaterialIcons name="chevron-right" size={20} color={palette.muted} />
                  </Pressable>
                )
              }) : (
                <View style={styles.emptyState}>
                  <View style={styles.emptyIconShell}><MaterialIcons name="event-available" size={26} color={palette.burgundy} /></View>
                  <Text style={styles.emptyTitle}>No schedules on this day</Text>
                  <Text style={styles.emptyDescription}>{canCreateEventForSelectedDate ? 'This date is available for a new event plan.' : `New events must be at least 7 calendar days ahead. The earliest eligible date is ${minimumEventBookingDateLabel()}.`}</Text>
                  {canCreateEventForSelectedDate && onCreateEventForDate ? (
                    <Pressable
                      accessibilityLabel={`Create an event for ${selectedDateLabel}`}
                      accessibilityRole="button"
                      onPress={() => setIsCreateConfirmationVisible(true)}
                      style={({ pressed }) => [styles.createEventButton, pressed && styles.createEventButtonPressed]}
                    >
                      <MaterialIcons name="add-circle-outline" size={18} color={neutralSelection.selectedText} />
                      <Text style={styles.createEventButtonText}>Create event for this date</Text>
                    </Pressable>
                  ) : null}
                </View>
              )}
            </View>
          </View>
        </View>
      </ScrollView>
      {showBottomNavigation && !isWide && <ClientBottomNavigation activeTab="bookings" onSelectTab={onSelectTab} />}
      <Modal
        animationType="fade"
        onRequestClose={() => setIsCreateConfirmationVisible(false)}
        transparent
        visible={isCreateConfirmationVisible}
      >
        <View style={styles.confirmationBackdrop}>
          <Pressable
            accessibilityLabel="Close create event confirmation"
            accessibilityRole="button"
            onPress={() => setIsCreateConfirmationVisible(false)}
            style={StyleSheet.absoluteFill}
          />
          <View accessibilityViewIsModal style={styles.confirmationCard}>
            <View style={styles.confirmationIcon}><MaterialIcons name="event" size={24} color={palette.burgundy} /></View>
            <Text style={styles.confirmationTitle}>Create event for this date?</Text>
            <Text style={styles.confirmationDate}>{selectedDateLabel}</Text>
            <Text style={styles.confirmationCopy}>We’ll open Event Creation Step 1 with this date already selected. You can still review every detail before continuing.</Text>
            <View style={styles.confirmationActions}>
              <Pressable accessibilityRole="button" onPress={() => setIsCreateConfirmationVisible(false)} style={({ pressed }) => [styles.confirmationCancel, pressed && styles.confirmationCancelPressed]}><Text style={styles.confirmationCancelText}>Cancel</Text></Pressable>
              <Pressable
                accessibilityLabel="Continue to event creation"
                accessibilityRole="button"
                onPress={() => {
                  setIsCreateConfirmationVisible(false)
                  onCreateEventForDate?.(selectedDateKey)
                }}
                style={({ pressed }) => [styles.confirmationContinue, pressed && styles.confirmationContinuePressed]}
              >
                <Text style={styles.confirmationContinueText}>Create event</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  )
}

const palette = { background: neutralSelection.surface, burgundy: '#6B1E2E', muted: '#5E5E5E', text: '#1A1C1C' } as const

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  topAppBar: { zIndex: 40, backgroundColor: palette.burgundy, boxShadow: '0 4px 10px rgba(78, 6, 26, 0.32)' },
  topAppBarContent: { width: '100%', maxWidth: 1200, minHeight: 64, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 8 },
  wideHorizontalPadding: { paddingHorizontal: 64 },
  headerButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', borderRadius: 20, backgroundColor: palette.burgundy, boxShadow: '3px 3px 7px rgba(44,3,15,0.58), -3px -3px 7px rgba(143,48,72,0.46)' },
  headerButtonPressed: { boxShadow: 'inset 3px 3px 7px rgba(44,3,15,0.66), inset -3px -3px 7px rgba(143,48,72,0.46)', transform: [{ scale: 0.96 }] },
  headerSpacer: { width: 40, height: 40 },
  headerTitle: { color: '#FFFFFF', fontSize: 12, lineHeight: 16, fontWeight: '800', letterSpacing: 1.2, textAlign: 'center' },
  scrollContent: { flexGrow: 1, paddingBottom: 96 }, scrollContentWide: { paddingBottom: 44 },
  mainContent: { width: '100%', maxWidth: 1200, alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 24 },
  pageHeading: { maxWidth: 800, marginBottom: 22 }, pageTitle: { color: palette.text, fontSize: 24, lineHeight: 31, fontWeight: '800' }, pageSubtitle: { color: palette.muted, fontSize: 14, lineHeight: 21, marginTop: 5 },
  workspace: { width: '100%', gap: 28 }, workspaceWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 28 }, calendarColumn: { minWidth: 0, flex: 1.18 },
  calendarCard: { borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 24, backgroundColor: neutralSelection.surface, padding: 14, boxShadow: neutralSelection.raisedShadow },
  monthHeader: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  monthButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 21, backgroundColor: neutralSelection.surface, boxShadow: '3px 3px 7px rgba(160,171,180,0.42), -3px -3px 7px rgba(255,255,255,0.92)' },
  monthButtonPressed: { boxShadow: neutralSelection.sunkenShadow, transform: [{ scale: 0.96 }] }, monthTitleGroup: { minWidth: 0, flex: 1, alignItems: 'center' }, monthEyebrow: { color: palette.muted, fontSize: 9, lineHeight: 13, fontWeight: '800', letterSpacing: 0.8 }, monthTitle: { color: palette.text, fontSize: 20, lineHeight: 27, fontWeight: '800', textAlign: 'center', marginTop: 1 },
  todayButton: { alignSelf: 'center', minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 16, backgroundColor: neutralSelection.surface, marginTop: 4, paddingHorizontal: 13, boxShadow: '2px 2px 5px rgba(160,171,180,0.38), -2px -2px 5px rgba(255,255,255,0.92)' }, todayButtonPressed: { boxShadow: neutralSelection.sunkenShadow, transform: [{ scale: 0.97 }] }, todayButtonText: { color: palette.burgundy, fontSize: 12, lineHeight: 16, fontWeight: '800' },
  weekHeader: { flexDirection: 'row', marginTop: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(158,169,178,0.28)', paddingBottom: 6 }, weekDay: { width: '14.285714%', color: palette.muted, fontSize: 10, lineHeight: 14, fontWeight: '800', textAlign: 'center' }, calendarGrid: { paddingTop: 8 }, calendarWeek: { flexDirection: 'row' }, dateCellWrapper: { minWidth: 0, flex: 1, padding: 2 },
  dateCell: { position: 'relative', minHeight: 52, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent', borderRadius: 14, backgroundColor: 'transparent' }, dateCellWithSchedule: { backgroundColor: 'rgba(255,255,255,0.36)', boxShadow: '2px 2px 5px rgba(160,171,180,0.28), -2px -2px 5px rgba(255,255,255,0.76)' }, dateCellSelected: { borderColor: neutralSelection.selectedEdge, backgroundColor: neutralSelection.selectedSurface, boxShadow: neutralSelection.selectedRaisedShadow }, dateCellPressed: { boxShadow: neutralSelection.sunkenShadow, transform: [{ scale: 0.95 }] },
  dateNumberShell: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 14 }, dateNumberToday: { backgroundColor: '#E8CFD5' }, dateNumberSelected: { backgroundColor: 'rgba(255,255,255,0.14)' }, dateNumber: { color: palette.text, fontSize: 13, lineHeight: 18, fontWeight: '700' }, dateNumberOutside: { color: '#9DA6AD' }, dateNumberSelectedText: { color: neutralSelection.selectedText },
  scheduleMarkerRow: { height: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, marginTop: 1 }, scheduleMarker: { width: 4, height: 4, borderRadius: 2 }, scheduleOverflow: { color: palette.muted, fontSize: 8, lineHeight: 10, fontWeight: '800' }, scheduleStatusLine: { position: 'absolute', right: 11, bottom: 5, left: 11, height: 2, borderRadius: 1 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14, paddingTop: 16 }, legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 }, legendDot: { width: 7, height: 7, borderRadius: 4 }, legendText: { color: palette.muted, fontSize: 11, lineHeight: 15 },
  schedulePanel: { minWidth: 0, flex: 0.82, gap: 12, borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 24, backgroundColor: neutralSelection.surface, padding: 16, boxShadow: neutralSelection.raisedShadow }, schedulePanelSeparated: { marginTop: 12 }, schedulePanelHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 3 }, schedulePanelIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: neutralSelection.surface, boxShadow: neutralSelection.sunkenShadow }, schedulePanelCopy: { minWidth: 0, flex: 1 }, scheduleEyebrow: { color: palette.muted, fontSize: 9, lineHeight: 13, fontWeight: '800', letterSpacing: 0.8 }, scheduleDate: { color: palette.text, fontSize: 16, lineHeight: 22, fontWeight: '800', marginTop: 1 },
  scheduleCard: { minHeight: 102, flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 18, backgroundColor: neutralSelection.surface, padding: 10, boxShadow: '4px 4px 10px rgba(160,171,180,0.4), -4px -4px 10px rgba(255,255,255,0.92)' }, scheduleCardPressed: { boxShadow: neutralSelection.sunkenShadow, transform: [{ scale: 0.985 }] }, thumbnail: { width: 58, height: 58, flexShrink: 0, borderWidth: 1, borderColor: 'rgba(255,255,255,0.84)', borderRadius: 14, backgroundColor: '#EEEEEE' }, thumbnailPlaceholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#E8CFD5', boxShadow: neutralSelection.sunkenShadow }, thumbnailPlaceholderText: { color: palette.burgundy, fontSize: 22, fontWeight: '800', lineHeight: 28 },
  bookingCopy: { minWidth: 0, flex: 1 }, bookingHeading: { flexDirection: 'row', alignItems: 'center', gap: 6 }, bookingName: { minWidth: 0, flex: 1, color: palette.text, fontSize: 15, lineHeight: 20, fontWeight: '800' }, bookingUnreadDot: { width: 9, height: 9, flexShrink: 0, borderWidth: 1.5, borderColor: neutralSelection.surface, borderRadius: 5, backgroundColor: '#C93643' }, detailItem: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 }, detailText: { minWidth: 0, flex: 1, color: palette.muted, fontSize: 12, lineHeight: 17 }, statusBadge: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 12, marginTop: 6, paddingHorizontal: 8, paddingVertical: 3 }, statusDot: { width: 6, height: 6, borderRadius: 3 }, statusText: { fontSize: 9, lineHeight: 12, fontWeight: '800', letterSpacing: 0.7 },
  emptyState: { minHeight: 260, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 36 }, emptyIconShell: { width: 58, height: 58, alignItems: 'center', justifyContent: 'center', borderRadius: 29, backgroundColor: neutralSelection.surface, boxShadow: neutralSelection.sunkenShadow }, emptyTitle: { color: palette.text, fontSize: 17, lineHeight: 24, fontWeight: '800', textAlign: 'center', marginTop: 14 }, emptyDescription: { color: palette.muted, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 5 },
  createEventButton: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: neutralSelection.selectedEdge, borderRadius: 23, backgroundColor: neutralSelection.selectedSurface, marginTop: 18, paddingHorizontal: 17, boxShadow: neutralSelection.selectedRaisedShadow }, createEventButtonPressed: { boxShadow: 'inset 3px 3px 7px rgba(78,6,26,0.54), inset -3px -3px 7px rgba(151,49,74,0.34)', transform: [{ scale: 0.98 }] }, createEventButtonText: { color: neutralSelection.selectedText, fontSize: 13, lineHeight: 18, fontWeight: '800' },
  confirmationBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(28, 15, 20, 0.48)', padding: 24 }, confirmationCard: { width: '100%', maxWidth: 410, alignItems: 'center', borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 26, backgroundColor: neutralSelection.surface, padding: 24, boxShadow: '12px 12px 26px rgba(42, 22, 29, 0.38), -7px -7px 16px rgba(255,255,255,0.45)' }, confirmationIcon: { width: 58, height: 58, alignItems: 'center', justifyContent: 'center', borderRadius: 29, backgroundColor: neutralSelection.surface, boxShadow: neutralSelection.sunkenShadow }, confirmationTitle: { color: palette.text, fontSize: 19, lineHeight: 26, fontWeight: '800', textAlign: 'center', marginTop: 16 }, confirmationDate: { color: palette.burgundy, fontSize: 14, lineHeight: 20, fontWeight: '800', textAlign: 'center', marginTop: 5 }, confirmationCopy: { color: palette.muted, fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 13 }, confirmationActions: { width: '100%', flexDirection: 'row', gap: 10, marginTop: 24 }, confirmationCancel: { minHeight: 46, flex: 1, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 23, backgroundColor: neutralSelection.surface, boxShadow: '3px 3px 7px rgba(160,171,180,0.42), -3px -3px 7px rgba(255,255,255,0.92)' }, confirmationCancelPressed: { boxShadow: neutralSelection.sunkenShadow, transform: [{ scale: 0.98 }] }, confirmationCancelText: { color: palette.burgundy, fontSize: 13, lineHeight: 18, fontWeight: '800' }, confirmationContinue: { minHeight: 46, flex: 1.25, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: neutralSelection.selectedEdge, borderRadius: 23, backgroundColor: neutralSelection.selectedSurface, boxShadow: neutralSelection.selectedRaisedShadow }, confirmationContinuePressed: { boxShadow: 'inset 3px 3px 7px rgba(78,6,26,0.54), inset -3px -3px 7px rgba(151,49,74,0.34)', transform: [{ scale: 0.98 }] }, confirmationContinueText: { color: neutralSelection.selectedText, fontSize: 13, lineHeight: 18, fontWeight: '800' },
})
