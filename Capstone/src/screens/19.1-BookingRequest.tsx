import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import React from 'react'
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native'
import { BlurTargetView, BlurView } from 'expo-blur'
import { colors, workspaceStatus } from '../theme/tokens'
import { neutralSelection } from '../theme/neumorphism'
import { Text } from '../components/AppText'
import { VenueBookingSummary } from '../components/VenueBookingSummary'
import { PhotoVideoPreEventPlanCard } from '../components/PhotoVideoPreEventPlanCard'
import { PhotoVideoEventDayCard } from '../components/PhotoVideoEventDayCard'
import { PhotoVideoDeliverablesCard } from '../components/PhotoVideoDeliverablesCard'
import type { PhotoVideoPreEventPlan } from '../lib/photo-video-pre-event'
import { canOpenEventLocation, openEventLocation } from '../lib/event-location'
import { providerBookingToday } from '../lib/event-booking-lead-time'
import { providerBookingNextStep } from '../lib/provider-booking-next-step'
import type { MerchantBookedService, MerchantBookingRequest } from './19-BookingRequest'

export interface MerchantBookingRequestDetails {
  clientNotes: string
  eventName: string
  eventType: string
  guestCount?: number
  packageInclusions: string[]
  requestedTime: string
  submittedAt: string
  venue: string
}

export type ProviderCompletionPaymentValue = {
  amount?: number
  note?: string
  request: MerchantBookingRequest
  requestKey?: string
  type: 'confirmPayment' | 'notYet'
}

export type ProviderCompletionPaymentResult = {
  message?: string
  ok: boolean
}

export type ProviderFoodTastingResponseValue = {
  action: 'confirm' | 'reject' | 'propose'
  note?: string
  proposedDate?: string
  proposedStartTime?: string
  tastingId: string
}

export type ProviderFoodTastingFinalMenuValue = {
  bookingId: string
  finalItemIds: string[]
}

export type BookingRequestDecision = 'accepted' | 'declined'

export interface BookingRequestDecisionValue {
  decision: BookingRequestDecision
  providerNote: string
  request: MerchantBookingRequest
}

interface BookingRequestDetailsScreenProps {
  completingBookingId?: string
  details?: Partial<MerchantBookingRequestDetails>
  onAccept?: (value: BookingRequestDecisionValue) => void
  onBack?: () => void
  onCompletionPayment?: (value: ProviderCompletionPaymentValue) => Promise<ProviderCompletionPaymentResult>
  onCompleteService?: (request: MerchantBookingRequest) => Promise<ProviderCompletionPaymentResult>
  onDecline?: (value: BookingRequestDecisionValue) => void
  onFoodTastingResponse?: (value: ProviderFoodTastingResponseValue) => Promise<ProviderCompletionPaymentResult>
  onSubmitFoodTastingFinalMenu?: (value: ProviderFoodTastingFinalMenuValue) => Promise<ProviderCompletionPaymentResult>
  onMessageClient?: (request: MerchantBookingRequest) => void
  onReviewBookingContract?: (bookingId: string) => void
  onSavePhotoVideoPreEventPlan?: (bookingId: string, plan: PhotoVideoPreEventPlan) => Promise<ProviderCompletionPaymentResult>
  onConfirmPhotoVideoPreEventPlan?: (bookingId: string) => Promise<ProviderCompletionPaymentResult>
  onSavePhotoVideoEventDayUpdate?: (bookingId: string, update: Record<string, unknown>) => Promise<ProviderCompletionPaymentResult>
  onSavePhotoVideoDeliverableUpdate?: (bookingId: string, update: Record<string, unknown>) => Promise<ProviderCompletionPaymentResult>
  processingBookingId?: string
  providerName?: string
  request?: MerchantBookingRequest
}

const emptyRequest: MerchantBookingRequest = {
  amount: 0,
  clientName: 'Client',
  currency: 'PHP',
  eventDate: '',
  eventName: 'Event',
  id: 'event',
  packageName: 'Service request',
  status: 'new',
}

const formatPrice = (amount: number) =>
  new Intl.NumberFormat('en-PH', {
    currency: 'PHP',
    maximumFractionDigits: 2,
    style: 'currency',
  }).format(amount)

const formatDate = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return value || 'Date to be confirmed'
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return new Intl.DateTimeFormat('en-PH', {
    day: 'numeric',
    month: 'long',
    weekday: 'long',
    year: 'numeric',
  }).format(date)
}

const formatTime = (value?: string) => {
  if (!value) return 'Time to be confirmed'
  const match = /^(\d{2}):(\d{2})/.exec(value)
  if (!match) return value
  const hours = Number(match[1])
  const minutes = Number(match[2])
  const suffix = hours >= 12 ? 'PM' : 'AM'
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${suffix}`
}

const statusLabels: Record<MerchantBookingRequest['status'], string> = {
  cancelled: 'Declined',
  completed: 'Completed',
  confirmed: 'Confirmed',
  new: 'New request',
}

const servicesFor = (request: MerchantBookingRequest): MerchantBookedService[] =>
  request.services?.length
    ? request.services
    : [{
        amount: request.amount,
        attendeeCount: request.attendeeCount,
        budgetPerHead: request.budgetPerHead,
        cateringMenuItems: request.cateringMenuItems,
        cateringOptionName: request.cateringOptionName,
        foodTastingWorkflow: request.foodTastingWorkflow,
        floristSelectionSummary: request.floristSelectionSummary,
        photoVideoSelectionSummary: request.photoVideoSelectionSummary,
        photoVideoPreEventPlan: request.photoVideoPreEventPlan,
        photoVideoEventDayLog: request.photoVideoEventDayLog,
        photoVideoDeliverableTracking: request.photoVideoDeliverableTracking,
        clientNotes: request.clientNotes,
        dietaryNotes: request.dietaryNotes,
        downpaymentAmount: request.downpaymentAmount,
        id: request.id,
        instructions: request.instructions ?? [],
        packageDescription: request.packageDescription,
        packageInclusions: request.packageInclusions ?? [],
        packageName: request.packageName,
        paymentStatus: request.paymentStatus,
        platformFeePaid: request.platformFeePaid,
        initialProviderShare: request.initialProviderShare,
        initialPaymentVerified: request.initialPaymentVerified,
        remainingServiceBalance: request.remainingServiceBalance,
        mealType: request.mealType,
        outsideFood: request.outsideFood,
        requestedTime: request.requestedTime,
        serviceCategory: request.serviceCategory,
        serviceId: request.serviceId,
        serviceName: request.serviceName || request.packageName,
        status: request.status,
        submittedAt: request.submittedAt,
        venueBookedHours: request.venueBookedHours,
        venueEndAt: request.venueEndAt,
        venueOptionName: request.venueOptionName,
        venueBooking: request.venueBooking,
      }]

const requestForService = (
  eventRequest: MerchantBookingRequest,
  service: MerchantBookedService
): MerchantBookingRequest => ({
  ...eventRequest,
  amount: service.amount,
  attendeeCount: service.attendeeCount,
  budgetPerHead: service.budgetPerHead,
  cateringMenuItems: service.cateringMenuItems,
  cateringOptionName: service.cateringOptionName,
  foodTasting: service.foodTasting,
  foodTastingEnabled: service.foodTastingEnabled,
  foodTastingWorkflow: service.foodTastingWorkflow,
  floristSelectionSummary: service.floristSelectionSummary,
  photoVideoSelectionSummary: service.photoVideoSelectionSummary,
  photoVideoPreEventPlan: service.photoVideoPreEventPlan,
  photoVideoEventDayLog: service.photoVideoEventDayLog,
  photoVideoDeliverableTracking: service.photoVideoDeliverableTracking,
  clientNotes: service.clientNotes,
  dietaryNotes: service.dietaryNotes,
  downpaymentAmount: service.downpaymentAmount,
  id: service.id,
  instructions: service.instructions,
  packageDescription: service.packageDescription,
  packageInclusions: service.packageInclusions,
  packageName: service.packageName,
  paymentStatus: service.paymentStatus,
  platformFeePaid: service.platformFeePaid,
  initialProviderShare: service.initialProviderShare,
  initialPaymentVerified: service.initialPaymentVerified,
  remainingServiceBalance: service.remainingServiceBalance,
  mealType: service.mealType,
  outsideFood: service.outsideFood,
  requestedTime: service.requestedTime,
  serviceCategory: service.serviceCategory,
  serviceId: service.serviceId,
  serviceName: service.serviceName,
  status: service.status,
  submittedAt: service.submittedAt,
  venueBookedHours: service.venueBookedHours,
  venueEndAt: service.venueEndAt,
  venueOptionName: service.venueOptionName,
  venueBooking: service.venueBooking,
})

const hasEventDateArrived = (value: string) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00`)
    : new Date(value)
  if (Number.isNaN(date.getTime())) return false
  const today = providerBookingToday()
  return date <= today
}

const newConfirmationRequestKey = () =>
  `provider-confirmation-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`

const paymentAmountFrom = (value: string) => {
  const amount = Number.parseFloat(value.replace(/,/g, '').trim())
  return Number.isFinite(amount) ? Math.round(amount * 100) / 100 : 0
}

const BackIcon = () => (
  <View style={styles.backIcon}>
    <View style={styles.backIconHead} />
    <View style={styles.backIconShaft} />
  </View>
)

export const BookingRequestDetailsScreen: React.FC<BookingRequestDetailsScreenProps> = ({
  completingBookingId,
  details,
  onAccept,
  onBack,
  onCompletionPayment,
  onCompleteService,
  onDecline,
  onFoodTastingResponse,
  onSubmitFoodTastingFinalMenu,
  onMessageClient,
  onReviewBookingContract,
  onSavePhotoVideoPreEventPlan,
  onConfirmPhotoVideoPreEventPlan,
  onSavePhotoVideoEventDayUpdate,
  onSavePhotoVideoDeliverableUpdate,
  processingBookingId,
  providerName = 'Your business',
  request = emptyRequest,
}) => {
  const { width } = useWindowDimensions()
  const isWide = width >= 820
  const services = servicesFor(request)
  const [providerNotes, setProviderNotes] = React.useState<Record<string, string>>({})
  const [completionService, setCompletionService] = React.useState<MerchantBookedService>()
  const [completionAmount, setCompletionAmount] = React.useState('')
  const [completionNote, setCompletionNote] = React.useState('')
  const [completionError, setCompletionError] = React.useState('')
  const [completionRequestKey, setCompletionRequestKey] = React.useState('')
  const [isSavingCompletion, setIsSavingCompletion] = React.useState(false)
  const [completionClosing, setCompletionClosing] = React.useState(false)
  const completionClosingRef = React.useRef(false)
  const completionScale = React.useRef(new Animated.Value(0.82)).current
  const completionBlurTarget = React.useRef<React.ComponentRef<typeof View>>(null)
  const [tastingService, setTastingService] = React.useState<MerchantBookedService>()
  const [tastingAction, setTastingAction] = React.useState<ProviderFoodTastingResponseValue['action']>()
  const [tastingDate, setTastingDate] = React.useState('')
  const [tastingTime, setTastingTime] = React.useState('')
  const [tastingNote, setTastingNote] = React.useState('')
  const [tastingError, setTastingError] = React.useState('')
  const [isSavingTasting, setIsSavingTasting] = React.useState(false)
  const [finalMenuService, setFinalMenuService] = React.useState<MerchantBookedService>()
  const [finalMenuItemIds, setFinalMenuItemIds] = React.useState<string[]>([])
  const [finalMenuError, setFinalMenuError] = React.useState('')
  const [isSavingFinalMenu, setIsSavingFinalMenu] = React.useState(false)
  const [expandedServiceIds, setExpandedServiceIds] = React.useState<ReadonlySet<string>>(new Set())
  const venue =
    details?.venue ||
    [request.venue, request.location].filter(Boolean).join(', ') ||
    'Venue to be confirmed'
  const eventName = request.eventName || details?.eventName || 'Event'
  const eventType = request.eventType || details?.eventType || 'Event'
  const requestedTime = request.requestedTime || details?.requestedTime
  const total = services.reduce((sum, service) => sum + service.amount, 0)
  const eventDateHasArrived = hasEventDateArrived(request.eventDate)

  React.useEffect(() => {
    setExpandedServiceIds(new Set())
  }, [request.id])

  React.useEffect(() => {
    if (!completionService) return undefined
    completionScale.setValue(0.82)
    const animation = Animated.sequence([
      Animated.timing(completionScale, { toValue: 1.045, duration: 180, useNativeDriver: true }),
      Animated.spring(completionScale, { toValue: 1, friction: 5, tension: 140, useNativeDriver: true }),
    ])
    animation.start()
    return () => { animation.stop(); completionScale.stopAnimation() }
  }, [completionScale, completionService])

  const toggleServiceDetails = (serviceId: string) => {
    setExpandedServiceIds((current) => {
      const next = new Set(current)
      if (next.has(serviceId)) next.delete(serviceId)
      else next.add(serviceId)
      return next
    })
  }

  const decide = (service: MerchantBookedService, decision: BookingRequestDecision) => {
    const value: BookingRequestDecisionValue = {
      decision,
      providerNote: providerNotes[service.id]?.trim() ?? '',
      request: requestForService(request, service),
    }
    if (decision === 'accepted') onAccept?.(value)
    else onDecline?.(value)
  }

  const openCompletionPayment = (service: MerchantBookedService) => {
    completionClosingRef.current = false
    setCompletionClosing(false)
    setCompletionService(service)
    setCompletionAmount(String(Math.max(0, service.remainingServiceBalance ?? 0)))
    setCompletionNote('')
    setCompletionError('')
    setCompletionRequestKey(newConfirmationRequestKey())
  }

  const closeCompletionPayment = (force = false) => {
    if ((!force && isSavingCompletion) || completionClosingRef.current) return
    completionClosingRef.current = true
    setCompletionClosing(true)
    completionScale.stopAnimation()
    Animated.sequence([
      Animated.timing(completionScale, { toValue: 1.035, duration: 80, useNativeDriver: true }),
      Animated.timing(completionScale, { toValue: 0.82, duration: 160, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
    ]).start(({ finished }) => {
      if (finished) { setCompletionService(undefined); setCompletionError(''); setCompletionClosing(false) }
    })
  }

  const submitCompletionPayment = async (type: ProviderCompletionPaymentValue['type']) => {
    if (!completionService || !onCompletionPayment || isSavingCompletion || completionClosingRef.current) return
    const completionRequest = requestForService(request, completionService)
    const remaining = Math.max(0, completionService.remainingServiceBalance ?? 0)
    const amount = paymentAmountFrom(completionAmount)

    const balanceCleared = completionService.remainingServiceBalance === 0 && completionService.completionPaymentStatus === 'fully_confirmed'
    if (type === 'confirmPayment' && !balanceCleared && (amount <= 0 || amount > remaining)) {
      setCompletionError(`Enter an amount from ${formatPrice(0.01)} to ${formatPrice(remaining)}.`)
      return
    }

    setIsSavingCompletion(true)
    setCompletionError('')
    try {
      const result = balanceCleared && type === 'confirmPayment' && onCompleteService
        ? await onCompleteService(completionRequest)
        : await onCompletionPayment({
          amount: type === 'confirmPayment' ? amount : undefined,
          note: completionNote,
          request: completionRequest,
          requestKey: type === 'confirmPayment' ? completionRequestKey : undefined,
          type,
        })
      if (!result.ok) {
        setCompletionError(result.message ?? 'Unable to update the payment confirmation.')
        return
      }
      closeCompletionPayment(true)
    } catch {
      setCompletionError('Unable to update the service. Please try again.')
    } finally { setIsSavingCompletion(false) }
  }

  const openFoodTastingResponse = (
    service: MerchantBookedService,
    action: ProviderFoodTastingResponseValue['action']
  ) => {
    setTastingService(service)
    setTastingAction(action)
    setTastingDate(action === 'propose' ? service.foodTasting?.scheduledDate ?? '' : '')
    setTastingTime(action === 'propose' ? service.foodTasting?.startTime ?? '' : '')
    setTastingNote('')
    setTastingError('')
  }

  const closeFoodTastingResponse = () => {
    if (isSavingTasting) return
    setTastingService(undefined)
    setTastingAction(undefined)
    setTastingError('')
  }

  const submitFoodTastingResponse = async () => {
    const tasting = tastingService?.foodTasting
    if (!tasting || !tastingAction || !onFoodTastingResponse || isSavingTasting) return
    if (tastingAction === 'propose' && (!/^\d{4}-\d{2}-\d{2}$/.test(tastingDate) || !/^\d{2}:\d{2}$/.test(tastingTime))) {
      setTastingError('Enter a proposed date (YYYY-MM-DD) and configured slot time (HH:MM).')
      return
    }
    setIsSavingTasting(true)
    setTastingError('')
    const result = await onFoodTastingResponse({
      action: tastingAction,
      note: tastingNote,
      proposedDate: tastingAction === 'propose' ? tastingDate : undefined,
      proposedStartTime: tastingAction === 'propose' ? tastingTime : undefined,
      tastingId: tasting.id,
    })
    setIsSavingTasting(false)
    if (!result.ok) {
      setTastingError(result.message ?? 'Unable to update the food tasting request.')
      return
    }
    closeFoodTastingResponse()
  }

  const openFinalMenu = (service: MerchantBookedService) => {
    setFinalMenuService(service)
    setFinalMenuItemIds(service.foodTastingWorkflow?.preliminaryMenu.flatMap((course) =>
      course.selectedItems.slice(0, course.finalSelectionLimit).map((item) => item.id)
    ) ?? [])
    setFinalMenuError('')
  }

  const closeFinalMenu = () => {
    if (isSavingFinalMenu) return
    setFinalMenuService(undefined)
    setFinalMenuError('')
  }

  const toggleFinalMenuItem = (itemId: string, courseItemIds: string[], limit: number) => {
    setFinalMenuItemIds((current) => {
      const selectedInCourse = current.filter((id) => courseItemIds.includes(id))
      if (current.includes(itemId)) return current.filter((id) => id !== itemId)
      if (selectedInCourse.length >= limit) return current
      return [...current, itemId]
    })
  }

  const submitFinalMenu = async () => {
    const workflow = finalMenuService?.foodTastingWorkflow
    if (!finalMenuService || !workflow || !onSubmitFoodTastingFinalMenu || isSavingFinalMenu) return
    const invalidCourse = workflow.preliminaryMenu.find((course) =>
      finalMenuItemIds.filter((id) => course.itemIds.includes(id)).length !== course.finalSelectionLimit
    )
    if (invalidCourse) {
      setFinalMenuError(`Choose exactly ${invalidCourse.finalSelectionLimit} final dish(es) for ${invalidCourse.name}.`)
      return
    }
    setIsSavingFinalMenu(true)
    setFinalMenuError('')
    const result = await onSubmitFoodTastingFinalMenu({ bookingId: finalMenuService.id, finalItemIds: finalMenuItemIds })
    setIsSavingFinalMenu(false)
    if (!result.ok) {
      setFinalMenuError(result.message ?? 'Unable to submit the final menu.')
      return
    }
    setFinalMenuService(undefined)
  }

  return (
    <View style={styles.screen}>
      <BlurTargetView ref={completionBlurTarget} style={styles.screen}>
      <View style={styles.topAppBar}>
        <View style={[styles.topAppBarContent, isWide && styles.wideHorizontalPadding]}>
          <Pressable
            accessibilityLabel="Back to booking requests"
            accessibilityRole="button"
            hitSlop={8}
            onPress={onBack}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressedSurface]}
          >
            <BackIcon />
          </Pressable>
          <Text numberOfLines={1} style={styles.headerTitle}>Event Booking</Text>
          <Pressable
            accessibilityLabel={`Message ${request.clientName}`}
            accessibilityRole="button"
            onPress={() => onMessageClient?.(request)}
            style={({ pressed }) => [styles.messageButton, pressed && styles.pressedSurface]}
          >
            <MaterialIcons color={palette.primaryContainer} name="chat-bubble-outline" size={18} />
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, isWide ? styles.contentWide : styles.contentMobile]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.eventHero}>
          <View style={styles.eventHeroTop}>
            <View style={styles.eventHeroCopy}>
              <Text style={styles.eventEyebrow}>{eventType.toUpperCase()}</Text>
              <Text style={styles.eventTitle}>{eventName}</Text>
              <Text style={styles.organizerText}>Booked by {request.clientName}</Text>
            </View>
            <View style={styles.totalPill}>
              <Text style={styles.totalLabel}>TOTAL BOOKED</Text>
              <Text style={styles.totalValue}>{formatPrice(total)}</Text>
            </View>
          </View>

          <View style={[styles.eventFacts, isWide && styles.eventFactsWide]}>
            <EventFact icon="event" label="DATE" value={formatDate(request.eventDate)} />
            <EventFact icon="schedule" label="TIME" value={formatTime(requestedTime)} />
            <EventFact icon="location-on" label="VENUE" value={venue} />
            <EventFact
              icon="groups"
              label="GUESTS"
              value={
                request.guestCount || details?.guestCount
                  ? `${request.guestCount || details?.guestCount} guests`
                  : 'Not specified'
              }
            />
          </View>
          {canOpenEventLocation({ address: request.location || request.venue, latitude: request.venueLatitude, longitude: request.venueLongitude }) ? (
            <Pressable
              accessibilityLabel="Open event venue on map"
              accessibilityRole="link"
              onPress={() => { void openEventLocation({ address: request.location || request.venue, latitude: request.venueLatitude, longitude: request.venueLongitude }) }}
              style={({ pressed }) => [styles.openVenueMapButton, pressed && styles.pressed]}
            >
              <MaterialIcons color={palette.primaryContainer} name="map" size={17} />
              <Text style={styles.openVenueMapText}>View on map</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionEyebrow}>YOUR BUSINESS IN THIS EVENT</Text>
            <Text style={styles.sectionTitle}>Booked services</Text>
          </View>
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>{services.length}</Text>
          </View>
        </View>

        <View style={styles.serviceList}>
          {services.map((service, index) => {
            const isProcessing = Boolean(processingBookingId) || Boolean(completingBookingId)
            const isNew = service.status === 'new'
            const isConfirmed = service.status === 'confirmed'
            const isExpanded = expandedServiceIds.has(service.id)
            const foodTastingPricePending = Boolean(
              service.foodTastingWorkflow && service.foodTastingWorkflow.status !== 'finalized'
            )

            return (
              <View key={service.id} style={styles.serviceCard}>
                <Pressable
                  accessibilityLabel={`${isExpanded ? 'Collapse' : 'Expand'} ${service.serviceName} booking details`}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isExpanded }}
                  onPress={() => toggleServiceDetails(service.id)}
                  style={({ pressed }) => [
                    styles.serviceCardHeader,
                    pressed && styles.serviceCardHeaderPressed,
                  ]}
                >
                  <View style={styles.serviceNumber}>
                    <Text style={styles.serviceNumberText}>{index + 1}</Text>
                  </View>
                  <View style={styles.serviceHeadingCopy}>
                    <Text style={styles.serviceCategory}>
                      {(service.serviceCategory || 'Booked service').toUpperCase()}
                    </Text>
                    <Text style={styles.serviceName}>{service.serviceName}</Text>
                    <Text numberOfLines={1} style={styles.serviceProviderName}>{providerName}</Text>
                  </View>
                  <View style={styles.serviceAside}>
                    <View
                      style={[
                        styles.statusBadge,
                        service.status === 'confirmed' && styles.statusConfirmed,
                        service.status === 'completed' && styles.statusCompleted,
                        service.status === 'cancelled' && styles.statusCancelled,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusText,
                          service.status === 'confirmed' && styles.statusTextConfirmed,
                          service.status === 'completed' && styles.statusTextCompleted,
                          service.status === 'cancelled' && styles.statusTextCancelled,
                        ]}
                      >
                        {statusLabels[service.status]}
                      </Text>
                    </View>
                    <MaterialIcons
                      color={palette.secondary}
                      name={isExpanded ? 'expand-less' : 'expand-more'}
                      size={22}
                    />
                  </View>
                </Pressable>

                <View style={styles.nextStepSection}>
                  <Text style={styles.nextStepLabel}>NEXT STEP · {statusLabels[service.status].toUpperCase()}</Text>
                  <Text style={styles.nextStepText}>{providerBookingNextStep({
                    status: service.status,
                    eventDateHasArrived,
                    initialPaymentVerified: service.initialPaymentVerified,
                    remainingBalance: service.remainingServiceBalance,
                    tastingStatus: service.foodTastingWorkflow?.status,
                  })}</Text>
                  {isConfirmed && service.initialPaymentVerified && typeof service.remainingServiceBalance === 'number' ? (
                    <Text style={styles.nextStepText}>Remaining direct balance: {formatPrice(service.remainingServiceBalance)}</Text>
                  ) : null}
                  {isNew || isConfirmed ? <>
                    <Text style={styles.contractPrerequisite}>When this provider has an active contract, the client must sign it before confirmation or payment.</Text>
                    {onReviewBookingContract ? <Pressable accessibilityRole="button" onPress={() => onReviewBookingContract(service.id)} style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}><Text style={styles.secondaryButtonText}>Review booking contract</Text></Pressable> : null}
                  </> : null}
                  {isConfirmed && service.foodTastingWorkflow && ['scheduled', 'completed', 'final_menu_pending'].includes(service.foodTastingWorkflow.status) ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={`Finalize menu for ${service.serviceName}`} disabled={!onSubmitFoodTastingFinalMenu || isProcessing} onPress={() => openFinalMenu(service)} style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed, (!onSubmitFoodTastingFinalMenu || isProcessing) && styles.disabled]}><Text style={styles.secondaryButtonText}>Review and finalize menu</Text></Pressable>
                  ) : null}
                  {isConfirmed && service.foodTastingWorkflow?.attendanceStatus === 'no_response' ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={`Message ${request.clientName} about food tasting`} disabled={!onMessageClient || isProcessing} onPress={() => onMessageClient?.(requestForService(request, service))} style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed, (!onMessageClient || isProcessing) && styles.disabled]}><Text style={styles.secondaryButtonText}>Message client</Text></Pressable>
                  ) : null}
                  {isNew ? <View style={styles.actionSection}>
                    <Text style={styles.miniLabel}>RESPONSE NOTE (OPTIONAL)</Text>
                    <TextInput accessibilityLabel={`Response note for ${service.serviceName}`} maxLength={300} multiline onChangeText={(note) => setProviderNotes((current) => ({ ...current, [service.id]: note }))} placeholder="Add a short confirmation or next step..." placeholderTextColor={palette.placeholder} style={styles.responseInput} textAlignVertical="top" value={providerNotes[service.id] ?? ''} />
                    <View style={styles.actionRow}>
                      <Pressable accessibilityLabel={`Decline ${service.serviceName}`} disabled={isProcessing} onPress={() => decide(service, 'declined')} style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed, isProcessing && styles.disabled]}><Text style={styles.secondaryButtonText}>Decline service</Text></Pressable>
                      <Pressable accessibilityLabel={`Accept ${service.serviceName}`} disabled={isProcessing} onPress={() => decide(service, 'accepted')} style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed, isProcessing && styles.disabled]}>{processingBookingId === service.id ? <ActivityIndicator color="#FFFFFF" size="small" /> : null}<Text style={styles.primaryButtonText}>Accept service</Text></Pressable>
                    </View>
                  </View> : isConfirmed ? <View style={styles.completionSection}>
                    <View style={styles.completionCopy}><Text style={styles.completionTitle}>{eventDateHasArrived ? 'Has this service been delivered?' : 'Completion opens on the event date'}</Text><Text style={styles.completionText}>{eventDateHasArrived ? 'Confirm delivery and review the remaining balance.' : `Available on ${formatDate(request.eventDate)}.`}</Text></View>
                    <Pressable accessibilityLabel={`Mark ${service.serviceName} finished`} disabled={!eventDateHasArrived || isProcessing || !onCompletionPayment} onPress={() => openCompletionPayment(service)} style={({ pressed }) => [styles.finishButton, pressed && styles.pressed, (!eventDateHasArrived || isProcessing || !onCompletionPayment) && styles.disabled]}>{completingBookingId === service.id ? <ActivityIndicator color="#FFFFFF" size="small" /> : <MaterialIcons color="#FFFFFF" name="done" size={17} />}<Text style={styles.finishButtonText}>Mark finished</Text></Pressable>
                  </View> : null}
                </View>

                {isExpanded ? (
                <View style={styles.serviceCardBody}>
                <View style={styles.packageSummaryRow}>
                  <View style={styles.serviceHeadingCopy}>
                    <Text style={styles.miniLabel}>PACKAGE / SERVICE</Text>
                    <Text style={styles.packageName}>{service.packageName}</Text>
                  </View>
                  <Text style={styles.servicePrice}>
                    {foodTastingPricePending ? 'Final price pending' : formatPrice(service.amount)}
                  </Text>
                </View>
                <View style={styles.bookingRecordCard}>
                  <Text style={styles.miniLabel}>BOOKING RECORD &amp; SCHEDULE</Text>
                  <View style={styles.bookingRecordRow}>
                    <Text style={styles.bookingRecordLabel}>Reference</Text>
                    <Text style={styles.bookingRecordValue}>{service.id}</Text>
                  </View>
                  <View style={styles.bookingRecordRow}>
                    <Text style={styles.bookingRecordLabel}>Provider</Text>
                    <Text style={styles.bookingRecordValue}>{providerName}</Text>
                  </View>
                  <View style={styles.bookingRecordRow}>
                    <Text style={styles.bookingRecordLabel}>Booking status</Text>
                    <Text style={styles.bookingRecordValue}>{statusLabels[service.status]}</Text>
                  </View>
                  <View style={styles.bookingRecordRow}>
                    <Text style={styles.bookingRecordLabel}>Schedule</Text>
                    <Text style={styles.bookingRecordValue}>
                      {formatDate(request.eventDate)} · {formatTime(service.requestedTime || requestedTime)}
                    </Text>
                  </View>
                </View>
                {service.packageDescription ? (
                  <Text style={styles.packageDescription}>{service.packageDescription}</Text>
                ) : null}

                {service.venueBooking ? (
                  <VenueBookingSummary audience="provider" configuration={service.venueBooking} />
                ) : null}

                {service.paymentStatus ? (
                  <View style={styles.paymentCard}>
                    <View style={styles.paymentCardHeader}>
                      <View style={styles.paymentCardHeaderCopy}>
                        <Text style={styles.miniLabel}>PAYMENT &amp; YOUR SERVICE BALANCE</Text>
                        <Text style={styles.paymentStatus}>{service.paymentStatus}</Text>
                      </View>
                      <MaterialIcons color={service.initialPaymentVerified ? palette.success : palette.secondary} name={service.initialPaymentVerified ? 'verified' : 'info-outline'} size={20} />
                    </View>
                    <View style={styles.paymentGrid}>
                      <PaymentAmount label="YOUR SERVICE PRICE" value={service.amount} />
                      <PaymentAmount
                        label="CLIENT PAYMENT RECEIVED"
                        value={service.downpaymentAmount ?? 0}
                      />
                      <PaymentAmount
                        label="INITIAL PROVIDER SHARE"
                        value={service.initialProviderShare ?? 0}
                      />
                      <PaymentAmount
                        label="EXTERNAL PAYMENTS CONFIRMED"
                        value={service.confirmedExternalPaymentAmount ?? 0}
                      />
                      <PaymentAmount
                        emphasized
                        label="REMAINING SERVICE BALANCE"
                        value={service.remainingServiceBalance ?? 0}
                      />
                    </View>
                    <Text style={styles.paymentExplanation}>
                      The client's payment already includes MULTIVENT's {formatPrice(service.platformFeePaid ?? 0)} commission. It is not deducted from your remaining service balance.
                    </Text>
                    <Text style={styles.paymentTiming}>
                      {service.status === 'completed'
                        ? 'The remaining balance was recorded before this service was completed.'
                        : service.completionPaymentStatus === 'fully_confirmed'
                          ? 'The external balance has been fully confirmed and the service is ready to complete.'
                          : service.completionPaymentStatus === 'partially_confirmed'
                            ? 'A partial external payment is recorded. Confirm the balance still outstanding before completion.'
                            : isConfirmed
                              ? 'Your initial share is recorded. Confirm any remaining direct payment after service delivery.'
                        : 'The initial share is credited only after a payment is recorded. Check the payment status before relying on this balance.'}
                    </Text>
                  </View>
                ) : null}

                {service.packageInclusions.length ? (
                  <View style={styles.inclusionsCard}>
                    <Text style={styles.miniLabel}>PACKAGE INCLUSIONS</Text>
                    {service.packageInclusions.map((inclusion, inclusionIndex) => (
                      <View key={`${service.id}-${inclusionIndex}`} style={styles.inclusionRow}>
                        <MaterialIcons color={palette.success} name="check-circle" size={16} />
                        <Text style={styles.inclusionText}>{inclusion}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {service.mealType || service.attendeeCount || service.budgetPerHead || service.cateringOptionName || service.cateringMenuItems?.length || service.venueOptionName || service.floristSelectionSummary?.length || service.photoVideoSelectionSummary?.length ? (
                  <View style={styles.bookingDetailsCard}>
                    <Text style={styles.miniLabel}>CLIENT BOOKING DETAILS</Text>
                    <View style={styles.bookingDetailsGrid}>
                      {service.cateringOptionName ? (
                        <View style={styles.bookingDetailItem}>
                          <MaterialIcons color={palette.primaryContainer} name="restaurant-menu" size={17} />
                          <Text style={styles.bookingDetailText}>{service.cateringOptionName}</Text>
                        </View>
                      ) : null}
                      {service.cateringMenuItems?.length ? (
                        <View style={styles.bookingMenuItems}>
                          <Text style={styles.miniLabel}>SELECTED FOOD ITEMS</Text>
                          {service.cateringMenuItems.map((item) => <Text key={item} style={styles.bookingDetailText}>• {item}</Text>)}
                        </View>
                      ) : null}
                      {service.floristSelectionSummary?.length ? (
                        <View style={styles.bookingMenuItems}>
                          <Text style={styles.miniLabel}>SELECTED FLORALS</Text>
                          {service.floristSelectionSummary.map((item) => <Text key={item} style={styles.bookingDetailText}>â€¢ {item}</Text>)}
                        </View>
                      ) : null}
                      {service.photoVideoSelectionSummary?.length ? (
                        <View style={styles.bookingMenuItems}>
                          <Text style={styles.miniLabel}>PHOTO / VIDEO COVERAGE</Text>
                          {service.photoVideoSelectionSummary.map((item) => <Text key={item} style={styles.bookingDetailText}>• {item}</Text>)}
                        </View>
                      ) : null}
                      {service.venueOptionName ? (
                        <View style={styles.bookingDetailItem}>
                          <MaterialIcons color={palette.primaryContainer} name="meeting-room" size={17} />
                          <Text style={styles.bookingDetailText}>
                            {service.venueOptionName} · {service.venueBookedHours ?? 0} hours
                            {service.venueEndAt ? ` · ends ${formatTime(service.venueEndAt.slice(11, 16))}` : ''}
                          </Text>
                        </View>
                      ) : null}
                      {service.mealType ? (
                        <View style={styles.bookingDetailItem}>
                          <MaterialIcons color={palette.primaryContainer} name="restaurant" size={17} />
                          <Text style={styles.bookingDetailText}>
                            {service.mealType.charAt(0).toUpperCase() + service.mealType.slice(1)} service
                          </Text>
                        </View>
                      ) : null}
                      {service.attendeeCount ? (
                        <View style={styles.bookingDetailItem}>
                          <MaterialIcons color={palette.primaryContainer} name="groups" size={17} />
                          <Text style={styles.bookingDetailText}>{service.attendeeCount} attendees</Text>
                        </View>
                      ) : null}
                      {service.budgetPerHead ? (
                        <View style={styles.bookingDetailItem}>
                          <MaterialIcons color={palette.primaryContainer} name="payments" size={17} />
                          <Text style={styles.bookingDetailText}>
                            {formatPrice(service.budgetPerHead)} selected price per head
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    {service.dietaryNotes ? (
                      <Text style={styles.dietaryNotes}>Dietary notes: {service.dietaryNotes}</Text>
                    ) : null}
                  </View>
                ) : null}

                {service.foodTastingWorkflow ? (
                  <View style={styles.foodTastingCard}>
                    <View style={styles.foodTastingHeading}>
                      <View style={styles.foodTastingIcon}>
                        <MaterialIcons color={palette.primaryContainer} name="restaurant-menu" size={18} />
                      </View>
                      <View style={styles.foodTastingCopy}>
                        <Text style={styles.foodTastingTitle}>Preliminary Food Tasting Menu</Text>
                        <Text style={styles.foodTastingText}>
                          {service.foodTastingWorkflow.status === 'awaiting_provider_acceptance'
                            ? 'Accept this request to let the client choose an available tasting schedule within seven days.'
                            : service.foodTastingWorkflow.status === 'scheduling_required'
                              ? 'The client has seven calendar days from your acceptance to choose an available schedule.'
                              : 'The preliminary tasting menu remains available for finalization after the appointment.'}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.foodTastingText}>
                      {service.foodTastingWorkflow.guestCount} guest{service.foodTastingWorkflow.guestCount === 1 ? '' : 's'}
                    </Text>
                    {service.foodTastingWorkflow.attendanceStatus === 'confirmed' ? (
                      <Text style={styles.foodTastingText}>
                        Client attendance is confirmed for the scheduled food tasting.
                      </Text>
                    ) : service.foodTastingWorkflow.attendanceStatus === 'confirmation_required' ? (
                      <Text style={styles.foodTastingText}>
                        The client has been asked to confirm attendance for the scheduled food tasting.
                      </Text>
                    ) : service.foodTastingWorkflow.attendanceStatus === 'no_response' ? (
                      <>
                        <Text style={styles.foodTastingText}>
                          Client Has Not Confirmed Attendance. Message the client for clarification.
                        </Text>
                        <View style={styles.actionRow}>
                          <Pressable
                            accessibilityLabel={`Message ${request.clientName} about food tasting attendance`}
                            disabled={!onMessageClient}
                            onPress={() => onMessageClient?.(requestForService(request, service))}
                            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
                          >
                            <Text style={styles.primaryButtonText}>Message Client</Text>
                          </Pressable>
                        </View>
                      </>
                    ) : null}
                    {service.foodTastingWorkflow.rescheduleAttemptCount > 0 ? (
                      <Text style={styles.foodTastingText}>Client reschedule attempts used: 1 of 1.</Text>
                    ) : null}
                    {service.foodTastingWorkflow.preliminaryMenu.map((course) => (
                      <View key={`${service.id}-${course.name}`} style={styles.foodTastingCourse}>
                        <Text style={styles.foodTastingCourseTitle}>
                          {course.name} - taste {course.tastingSelectionLimit}, finalize {course.finalSelectionLimit}
                        </Text>
                        <Text style={styles.foodTastingText}>{course.selectedItemNames.join(', ')}</Text>
                      </View>
                    ))}
                    {service.foodTastingWorkflow.status === 'final_menu_pending'
                      && service.foodTastingWorkflow.finalMenuCorrectionNote ? (
                      <Text style={styles.foodTastingText}>
                        Client correction request: {service.foodTastingWorkflow.finalMenuCorrectionNote}
                      </Text>
                    ) : null}
                    {service.foodTastingWorkflow.status === 'client_confirmation_required' ? (
                      <Text style={styles.foodTastingText}>
                        Final menu sent to the client for review. Payment remains unavailable until they confirm it.
                      </Text>
                    ) : service.foodTastingWorkflow.status === 'finalized' ? (
                      <Text style={styles.foodTastingText}>Final menu confirmed by the client.</Text>
                    ) : ['scheduled', 'completed', 'final_menu_pending'].includes(service.foodTastingWorkflow.status) ? (
                      <View style={styles.actionRow}>
                        <Pressable
                          accessibilityLabel={`Finalize food tasting menu for ${service.serviceName}`}
                          disabled={!onSubmitFoodTastingFinalMenu}
                          onPress={() => openFinalMenu(service)}
                          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
                        >
                          <Text style={styles.primaryButtonText}>Finalize Menu</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {service.foodTasting ? (
                  <View style={styles.foodTastingCard}>
                    <View style={styles.foodTastingHeading}>
                      <View style={styles.foodTastingIcon}>
                        <MaterialIcons color={palette.primaryContainer} name="restaurant" size={18} />
                      </View>
                      <View style={styles.foodTastingCopy}>
                        <Text style={styles.foodTastingTitle}>Food Tasting</Text>
                        <Text style={styles.foodTastingText}>
                          {foodTastingStatusLabel(service.foodTasting.status)} - {formatDate(service.foodTasting.scheduledDate)} at {formatTime(service.foodTasting.startTime)}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.foodTastingLocation}>
                      {service.foodTasting.location} - {service.foodTasting.timezone}
                    </Text>
                    {service.foodTasting.clientNote ? (
                      <Text style={styles.foodTastingText}>Client note: {service.foodTasting.clientNote}</Text>
                    ) : null}
                    {service.foodTasting.status === 'requested' && !service.foodTastingWorkflow ? (
                      <View style={styles.actionRow}>
                        <Pressable
                          accessibilityLabel={`Decline food tasting for ${service.serviceName}`}
                          disabled={isSavingTasting || !onFoodTastingResponse}
                          onPress={() => openFoodTastingResponse(service, 'reject')}
                          style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
                        >
                          <Text style={styles.secondaryButtonText}>Decline tasting</Text>
                        </Pressable>
                        <Pressable
                          accessibilityLabel={`Propose another food tasting schedule for ${service.serviceName}`}
                          disabled={isSavingTasting || !onFoodTastingResponse}
                          onPress={() => openFoodTastingResponse(service, 'propose')}
                          style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
                        >
                          <Text style={styles.secondaryButtonText}>Propose another</Text>
                        </Pressable>
                        <Pressable
                          accessibilityLabel={`Confirm food tasting for ${service.serviceName}`}
                          disabled={isSavingTasting || !onFoodTastingResponse}
                          onPress={() => openFoodTastingResponse(service, 'confirm')}
                          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
                        >
                          <Text style={styles.primaryButtonText}>Confirm tasting</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                <View style={styles.noteCard}>
                  <View style={styles.noteHeading}>
                    <MaterialIcons color={palette.primaryContainer} name="notes" size={17} />
                    <Text style={styles.noteTitle}>Client note for this service</Text>
                  </View>
                  <Text style={styles.noteBody}>
                    {service.clientNotes?.trim() ||
                      'The client did not add a separate note for this service.'}
                  </Text>
                </View>

                {service.photoVideoPreEventPlan !== undefined ? (
                  <PhotoVideoPreEventPlanCard
                    bookingId={service.id}
                    mode="provider"
                    onConfirm={onConfirmPhotoVideoPreEventPlan}
                    onSavePlan={onSavePhotoVideoPreEventPlan}
                    plan={service.photoVideoPreEventPlan}
                  />
                ) : null}
                {service.photoVideoEventDayLog !== undefined ? (
                  <PhotoVideoEventDayCard bookingId={service.id} log={service.photoVideoEventDayLog} mode="provider" onSave={onSavePhotoVideoEventDayUpdate} />
                ) : null}
                {service.photoVideoDeliverableTracking !== undefined ? (
                  <PhotoVideoDeliverablesCard bookingId={service.id} mode="provider" onSave={onSavePhotoVideoDeliverableUpdate} tracking={service.photoVideoDeliverableTracking} />
                ) : null}

                <View style={styles.instructionsSection}>
                  <View style={styles.noteHeading}>
                    <MaterialIcons color="#9A6500" name="assignment" size={17} />
                    <Text style={styles.instructionSectionTitle}>Service instructions</Text>
                  </View>
                  {service.instructions.length ? (
                    service.instructions.map((instruction) => (
                      <View key={instruction.id} style={styles.instructionItem}>
                        <Text style={styles.instructionTitle}>{instruction.title}</Text>
                        {instruction.body ? (
                          <Text style={styles.instructionBody}>{instruction.body}</Text>
                        ) : null}
                        {instruction.tags.length ? (
                          <View style={styles.tagRow}>
                            {instruction.tags.map((tag) => (
                              <View key={`${instruction.id}-${tag}`} style={styles.tag}>
                                <Text style={styles.tagText}>{tag}</Text>
                              </View>
                            ))}
                          </View>
                        ) : null}
                      </View>
                    ))
                  ) : (
                    <Text style={styles.noInstructions}>
                      No additional instructions were added for this service.
                    </Text>
                  )}
                </View>

                </View>
                ) : null}
              </View>
            )
          })}
        </View>
      </ScrollView>
      </BlurTargetView>
      <Modal
        animationType="fade"
        onRequestClose={closeFinalMenu}
        transparent
        visible={Boolean(finalMenuService)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.tastingResponseModal}>
            <Text style={styles.completionModalTitle}>Food Tasting Menu Finalization</Text>
            <Text style={styles.completionModalServiceName}>{finalMenuService?.serviceName}</Text>
            <Text style={styles.tastingProposalHint}>
              Keep the dishes agreed with the client. Eliminated dishes remain in the food-tasting history.
            </Text>
            <ScrollView style={styles.finalMenuScroll} showsVerticalScrollIndicator={false}>
              {finalMenuService?.foodTastingWorkflow?.preliminaryMenu.map((course) => {
                const selectedCount = finalMenuItemIds.filter((id) => course.itemIds.includes(id)).length
                return (
                  <View key={course.name} style={styles.foodTastingCourse}>
                    <Text style={styles.foodTastingCourseTitle}>
                      {course.name} - choose {course.finalSelectionLimit} of {course.selectedItems.length}
                    </Text>
                    <Text style={styles.foodTastingText}>Selected: {selectedCount} / {course.finalSelectionLimit}</Text>
                    {course.selectedItems.map((item) => {
                      const selected = finalMenuItemIds.includes(item.id)
                      return (
                        <Pressable
                          key={item.id}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: selected }}
                          disabled={isSavingFinalMenu}
                          onPress={() => toggleFinalMenuItem(item.id, course.itemIds, course.finalSelectionLimit)}
                          style={({ pressed }) => [styles.finalMenuItem, selected && styles.finalMenuItemSelected, pressed && styles.pressed]}
                        >
                          <MaterialIcons color={selected ? palette.primaryContainer : palette.secondary} name={selected ? 'check-circle' : 'radio-button-unchecked'} size={19} />
                          <Text style={[styles.foodTastingText, !selected && styles.finalMenuItemEliminated]}>
                            {item.name} - {formatPrice(item.pricePerHead)}/head {selected ? '' : '(eliminated)'}
                          </Text>
                        </Pressable>
                      )
                    })}
                  </View>
                )
              })}
            </ScrollView>
            {finalMenuError ? <Text style={styles.completionError}>{finalMenuError}</Text> : null}
            <View style={styles.completionModalActions}>
              <Pressable disabled={isSavingFinalMenu} onPress={closeFinalMenu} style={({ pressed }) => [styles.completionCancelButton, pressed && styles.pressed]}>
                <Text style={styles.completionCancelButtonText}>Cancel</Text>
              </Pressable>
              <Pressable disabled={isSavingFinalMenu || !onSubmitFoodTastingFinalMenu} onPress={() => void submitFinalMenu()} style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed, isSavingFinalMenu && styles.disabled]}>
                <Text style={styles.primaryButtonText}>{isSavingFinalMenu ? 'Submitting...' : 'Submit Final Menu'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        animationType="fade"
        onRequestClose={closeFoodTastingResponse}
        transparent
        visible={Boolean(tastingService && tastingAction)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.tastingResponseModal}>
            <Text style={styles.completionModalTitle}>
              {tastingAction === 'confirm'
                ? 'Confirm Food Tasting?'
                : tastingAction === 'reject'
                  ? 'Decline Food Tasting?'
                  : 'Propose Another Schedule'}
            </Text>
            <Text style={styles.completionModalServiceName}>
              {tastingService?.serviceName}
            </Text>
            {tastingAction === 'propose' ? (
              <View style={styles.tastingProposalFields}>
                <Text style={styles.completionInputLabel}>PROPOSED DATE</Text>
                <TextInput
                  accessibilityLabel="Proposed food tasting date"
                  editable={!isSavingTasting}
                  onChangeText={setTastingDate}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={palette.placeholder}
                  style={styles.completionAmountInput}
                  value={tastingDate}
                />
                <Text style={styles.completionInputLabel}>PROPOSED CONFIGURED SLOT</Text>
                <TextInput
                  accessibilityLabel="Proposed food tasting time"
                  editable={!isSavingTasting}
                  onChangeText={setTastingTime}
                  placeholder="HH:MM"
                  placeholderTextColor={palette.placeholder}
                  style={styles.completionAmountInput}
                  value={tastingTime}
                />
                <Text style={styles.tastingProposalHint}>
                  The server will verify this is one of your configured food tasting slots and is still available.
                </Text>
              </View>
            ) : null}
            <TextInput
              accessibilityLabel="Food tasting response note"
              editable={!isSavingTasting}
              maxLength={600}
              multiline
              onChangeText={setTastingNote}
              placeholder="Optional note for the client"
              placeholderTextColor={palette.placeholder}
              style={styles.completionNoteInput}
              textAlignVertical="top"
              value={tastingNote}
            />
            {tastingError ? <Text style={styles.completionError}>{tastingError}</Text> : null}
            <View style={styles.completionModalActions}>
              <Pressable
                accessibilityLabel="Cancel food tasting response"
                disabled={isSavingTasting}
                onPress={closeFoodTastingResponse}
                style={({ pressed }) => [styles.completionCancelButton, pressed && styles.pressed]}
              >
                <Text style={styles.completionCancelButtonText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityLabel="Submit food tasting response"
                disabled={isSavingTasting}
                onPress={() => void submitFoodTastingResponse()}
                style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed, isSavingTasting && styles.disabled]}
              >
                <Text style={styles.primaryButtonText}>
                  {isSavingTasting ? 'Saving...' : tastingAction === 'confirm' ? 'Confirm' : tastingAction === 'reject' ? 'Decline' : 'Send proposal'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        animationType="none"
        onRequestClose={() => closeCompletionPayment()}
        transparent
        visible={Boolean(completionService)}
      >
        <View pointerEvents={completionClosing ? 'none' : 'auto'} style={styles.completionOverlay}>
          <BlurView blurTarget={completionBlurTarget} blurMethod="dimezisBlurViewSdk31Plus" blurReductionFactor={1} intensity={42} tint="dark" style={StyleSheet.absoluteFill}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close completion confirmation" disabled={isSavingCompletion} onPress={() => closeCompletionPayment()} style={StyleSheet.absoluteFill} />
          </BlurView>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} pointerEvents="box-none" style={styles.completionKeyboard}>
          <Animated.View accessibilityViewIsModal style={[styles.completionModal, styles.completionSurface, { opacity: completionScale.interpolate({ inputRange: [0.82, 1], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [{ scale: completionScale }] }]}>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close completion confirmation" disabled={isSavingCompletion} onPress={() => closeCompletionPayment()} style={styles.completionClose}><MaterialIcons color={colors.closeIcon} name="close" size={22} /></Pressable>
            <Text style={styles.completionModalTitle}>Complete This Service?</Text>
            <Text style={styles.completionModalServiceName}>
              {completionService?.serviceName ?? completionService?.packageName}
            </Text>
            <View style={styles.completionPaymentGrid}>
              <PaymentAmount label="SERVICE AMOUNT" value={completionService?.amount ?? 0} />
              <PaymentAmount
                label="INITIAL AMOUNT CREDITED"
                value={completionService?.initialProviderShare ?? 0}
              />
              <PaymentAmount
                label="EXTERNAL PAYMENTS CONFIRMED"
                value={completionService?.confirmedExternalPaymentAmount ?? 0}
              />
              <PaymentAmount
                emphasized
                label="REMAINING BALANCE"
                value={completionService?.remainingServiceBalance ?? 0}
              />
            </View>
            {completionService?.remainingServiceBalance === 0 && completionService?.completionPaymentStatus === 'fully_confirmed' ? (
              <Text style={styles.completionModalNotice}>The balance is already recorded. Confirm that this service has been delivered to mark it finished.</Text>
            ) : <>
            <Text style={styles.completionModalNotice}>
              Confirming a payment records the amount your client paid directly to you. It is provider-confirmed and is not a verified PayMongo transaction.
            </Text>
            <Text style={styles.completionInputLabel}>AMOUNT RECEIVED NOW</Text>
            <TextInput
              accessibilityLabel="External payment amount received"
              editable={!isSavingCompletion}
              keyboardType="decimal-pad"
              onChangeText={setCompletionAmount}
              placeholder="0.00"
              placeholderTextColor={palette.placeholder}
              style={styles.completionAmountInput}
              value={completionAmount}
            />
            <TextInput
              accessibilityLabel="Optional payment note"
              editable={!isSavingCompletion}
              maxLength={300}
              multiline
              onChangeText={setCompletionNote}
              placeholder="Optional note for your records"
              placeholderTextColor={palette.placeholder}
              style={styles.completionNoteInput}
              textAlignVertical="top"
              value={completionNote}
            />
            </>}
            {completionError ? <Text style={styles.completionError}>{completionError}</Text> : null}
            <View style={styles.completionModalActions}>
              <Pressable
                accessibilityLabel="Cancel payment confirmation"
                disabled={isSavingCompletion}
                onPress={() => closeCompletionPayment()}
                style={({ pressed }) => [
                  styles.completionCancelButton,
                  pressed && styles.pressed,
                  isSavingCompletion && styles.disabled,
                ]}
              >
                <Text style={styles.completionCancelButtonText}>Cancel</Text>
              </Pressable>
              {!(completionService?.remainingServiceBalance === 0 && completionService?.completionPaymentStatus === 'fully_confirmed') ? <Pressable
                accessibilityLabel="Keep the service open while payment is outstanding"
                disabled={isSavingCompletion}
                onPress={() => void submitCompletionPayment('notYet')}
                style={({ pressed }) => [
                  styles.completionNotYetButton,
                  pressed && styles.pressed,
                  isSavingCompletion && styles.disabled,
                ]}
              >
                <Text style={styles.completionNotYetButtonText}>Not Yet</Text>
              </Pressable> : null}
              <Pressable
                accessibilityLabel={completionService?.remainingServiceBalance === 0 && completionService?.completionPaymentStatus === 'fully_confirmed' ? 'Confirm service finished' : 'Confirm external payment received'}
                disabled={isSavingCompletion || (completionService?.remainingServiceBalance === 0 && completionService?.completionPaymentStatus === 'fully_confirmed' && !onCompleteService)}
                onPress={() => void submitCompletionPayment('confirmPayment')}
                style={({ pressed }) => [
                  styles.completionConfirmButton,
                  pressed && styles.pressed,
                  isSavingCompletion && styles.disabled,
                ]}
              >
                {isSavingCompletion ? <ActivityIndicator color="#FFFFFF" size="small" /> : null}
                <Text style={styles.completionConfirmButtonText}>{completionService?.remainingServiceBalance === 0 && completionService?.completionPaymentStatus === 'fully_confirmed' ? 'Mark service finished' : 'Confirm payment received'}</Text>
              </Pressable>
            </View>
          </ScrollView>
          </Animated.View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>
  )
}

const EventFact = ({
  icon,
  label,
  value,
}: {
  icon: React.ComponentProps<typeof MaterialIcons>['name']
  label: string
  value: string
}) => (
  <View style={styles.eventFact}>
    <View style={styles.eventFactIcon}>
      <MaterialIcons color={palette.primaryContainer} name={icon} size={18} />
    </View>
    <View style={styles.eventFactCopy}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text numberOfLines={2} style={styles.factValue}>{value}</Text>
    </View>
  </View>
)

const PaymentAmount = ({
  emphasized = false,
  label,
  value,
}: {
  emphasized?: boolean
  label: string
  value: number
}) => (
  <View style={[styles.paymentAmount, emphasized && styles.paymentAmountEmphasized]}>
    <Text style={styles.paymentAmountLabel}>{label}</Text>
    <Text style={[styles.paymentAmountValue, emphasized && styles.paymentAmountValueEmphasized]}>
      {formatPrice(value)}
    </Text>
  </View>
)

const foodTastingStatusLabel = (status: string) => ({
  cancelled: 'Cancelled',
  completed: 'Completed',
  confirmed: 'Confirmed',
  rejected: 'Declined',
  requested: 'Awaiting your response',
  reschedule_proposed: 'Awaiting client response',
}[status] ?? 'Scheduled')

const palette = {
  background: neutralSelection.surface,
  border: neutralSelection.edge,
  cancelled: workspaceStatus.cancelled.text,
  cancelledSoft: workspaceStatus.cancelled.background,
  completedSoft: workspaceStatus.completed.background,
  placeholder: '#9C9695',
  primary: '#4E061A',
  primaryContainer: '#6B1E2E',
  primarySoft: '#F5EDEF',
  secondary: '#655E5D',
  success: workspaceStatus.completed.text,
  surface: neutralSelection.surface,
  surfaceLow: '#E4E9ED',
  text: '#201B1B',
  warningSoft: '#FFF4DC',
} as const

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  topAppBar: { minHeight: 64, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: palette.border, backgroundColor: palette.surface, boxShadow: '0 4px 10px rgba(160, 171, 180, 0.2)' },
  topAppBarContent: { width: '100%', maxWidth: 1040, minHeight: 64, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 },
  wideHorizontalPadding: { paddingHorizontal: 32 },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 20, backgroundColor: neutralSelection.surface, boxShadow: neutralSelection.raisedShadow },
  backIcon: { width: 24, height: 24, justifyContent: 'center' },
  backIconHead: { position: 'absolute', left: 4, width: 10, height: 10, borderBottomWidth: 1.8, borderLeftWidth: 1.8, borderColor: palette.primary, transform: [{ rotate: '45deg' }] },
  backIconShaft: { width: 16, height: 1.8, marginLeft: 4, borderRadius: 1, backgroundColor: palette.primary },
  headerTitle: { minWidth: 0, flex: 1, color: palette.primary, fontSize: 19, lineHeight: 25, fontWeight: '700', textAlign: 'center' },
  messageButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 20, backgroundColor: neutralSelection.surface, boxShadow: neutralSelection.raisedShadow },
  pressedSurface: { backgroundColor: palette.surfaceLow, boxShadow: neutralSelection.sunkenShadow, transform: [{ scale: 0.96 }] },
  content: { width: '100%', maxWidth: 1040, alignSelf: 'center' },
  contentMobile: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 48 },
  contentWide: { paddingHorizontal: 32, paddingTop: 30, paddingBottom: 64 },
  eventHero: { borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 24, backgroundColor: palette.surface, padding: 18, marginBottom: 28, boxShadow: neutralSelection.raisedShadow },
  eventHeroTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14, marginBottom: 20 },
  eventHeroCopy: { minWidth: 0, flex: 1 },
  eventEyebrow: { color: palette.primaryContainer, fontSize: 12, lineHeight: 16, fontWeight: '700', letterSpacing: 1 },
  eventTitle: { color: palette.text, fontSize: 23, lineHeight: 29, fontWeight: '700', marginTop: 3 },
  organizerText: { color: palette.secondary, fontSize: 12, lineHeight: 16, marginTop: 4 },
  totalPill: { alignItems: 'flex-end', borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 14, backgroundColor: palette.primarySoft, paddingHorizontal: 11, paddingVertical: 8, boxShadow: neutralSelection.sunkenShadow },
  totalLabel: { color: palette.secondary, fontSize: 12, lineHeight: 16, fontWeight: '700', letterSpacing: 0.6 },
  totalValue: { color: palette.primaryContainer, fontSize: 15, lineHeight: 20, fontWeight: '700', marginTop: 1 },
  eventFacts: { gap: 13 },
  eventFactsWide: { flexDirection: 'row' },
  openVenueMapButton: { alignSelf: 'flex-start', alignItems: 'center', flexDirection: 'row', gap: 7, borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 18, backgroundColor: neutralSelection.surface, marginTop: 14, paddingHorizontal: 11, paddingVertical: 7, boxShadow: neutralSelection.raisedShadow },
  openVenueMapText: { color: palette.primaryContainer, fontSize: 12, fontWeight: '800', textTransform: 'uppercase' },
  eventFact: { minWidth: 0, flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  eventFactIcon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: palette.primarySoft, boxShadow: neutralSelection.sunkenShadow },
  eventFactCopy: { minWidth: 0, flex: 1 },
  factLabel: { color: palette.secondary, fontSize: 12, lineHeight: 16, fontWeight: '700', letterSpacing: 0.7 },
  factValue: { color: palette.text, fontSize: 12, lineHeight: 16, fontWeight: '600', marginTop: 2 },
  sectionHeader: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: palette.border, paddingBottom: 10, marginBottom: 13 },
  sectionEyebrow: { color: palette.primaryContainer, fontSize: 12, lineHeight: 16, fontWeight: '700', letterSpacing: 0.8 },
  sectionTitle: { color: palette.text, fontSize: 19, lineHeight: 25, fontWeight: '700', marginTop: 2 },
  countBadge: { minWidth: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: palette.primaryContainer, boxShadow: neutralSelection.selectedRaisedShadow },
  countBadgeText: { color: '#FFFFFF', fontSize: 12, lineHeight: 16, fontWeight: '700' },
  serviceList: { gap: 10 },
  nextStepSection: { borderTopWidth: 1, borderTopColor: palette.border, paddingHorizontal: 13, paddingBottom: 13, paddingTop: 10, gap: 5 },
  nextStepLabel: { color: palette.primaryContainer, fontSize: 12, lineHeight: 16, fontWeight: '800' },
  nextStepText: { color: palette.text, fontSize: 13, lineHeight: 19 },
  contractPrerequisite: { color: palette.secondary, fontSize: 12, lineHeight: 17, marginTop: 4 },
  serviceCard: { overflow: 'hidden', borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 20, backgroundColor: palette.surface, boxShadow: neutralSelection.raisedShadow },
  serviceCardHeader: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13 },
  serviceCardHeaderPressed: { backgroundColor: palette.surfaceLow, boxShadow: neutralSelection.sunkenShadow },
  serviceCardBody: { borderTopWidth: 1, borderTopColor: palette.border, padding: 16 },
  serviceNumber: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: palette.primaryContainer, boxShadow: neutralSelection.selectedRaisedShadow },
  serviceNumberText: { color: '#FFFFFF', fontSize: 12, lineHeight: 16, fontWeight: '700' },
  serviceHeadingCopy: { minWidth: 0, flex: 1 },
  serviceCategory: { color: palette.primaryContainer, fontSize: 12, lineHeight: 16, fontWeight: '700', letterSpacing: 0.7 },
  serviceName: { color: palette.text, fontSize: 16, lineHeight: 21, fontWeight: '700', marginTop: 2 },
  serviceProviderName: { color: palette.secondary, fontSize: 11, lineHeight: 15, marginTop: 2 },
  packageName: { color: palette.secondary, fontSize: 12, lineHeight: 16, marginTop: 2 },
  serviceAside: { alignItems: 'flex-end', gap: 5 },
  servicePrice: { color: palette.primaryContainer, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  packageSummaryRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  bookingRecordCard: { gap: 6, borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 14, backgroundColor: palette.surfaceLow, marginTop: 12, padding: 11, boxShadow: neutralSelection.sunkenShadow },
  bookingRecordRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  bookingRecordLabel: { color: palette.secondary, fontSize: 11, lineHeight: 16, fontWeight: '600' },
  bookingRecordValue: { minWidth: 0, flex: 1, color: palette.text, fontSize: 11, lineHeight: 16, fontWeight: '700', textAlign: 'right' },
  statusBadge: { borderRadius: 999, backgroundColor: workspaceStatus.requested.background, paddingHorizontal: 8, paddingVertical: 4 },
  statusConfirmed: { backgroundColor: workspaceStatus.confirmed.background },
  statusCompleted: { backgroundColor: palette.completedSoft },
  statusCancelled: { backgroundColor: palette.cancelledSoft },
  statusText: { color: workspaceStatus.requested.text, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  statusTextConfirmed: { color: workspaceStatus.confirmed.text },
  statusTextCompleted: { color: palette.success },
  statusTextCancelled: { color: palette.cancelled },
  packageDescription: { color: palette.secondary, fontSize: 12, lineHeight: 17, marginTop: 12 },
  paymentCard: { gap: 9, borderWidth: 1, borderColor: '#D7E5DC', borderRadius: 9, backgroundColor: '#F4FAF6', padding: 12, marginTop: 13 },
  paymentCardHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  paymentCardHeaderCopy: { minWidth: 0, flex: 1 },
  paymentStatus: { color: palette.text, fontSize: 12, lineHeight: 17, fontWeight: '700', marginTop: 2 },
  paymentGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  paymentAmount: { minWidth: '47%', flexGrow: 1, borderRadius: 8, backgroundColor: palette.surface, padding: 9 },
  paymentAmountEmphasized: { borderWidth: 1, borderColor: '#B9D4C3' },
  paymentAmountLabel: { color: palette.secondary, fontSize: 12, lineHeight: 16, fontWeight: '700', letterSpacing: 0.4 },
  paymentAmountValue: { color: palette.primaryContainer, fontSize: 12, lineHeight: 17, fontWeight: '700', marginTop: 2 },
  paymentAmountValueEmphasized: { color: palette.success },
  paymentExplanation: { color: palette.secondary, fontSize: 12, lineHeight: 16 },
  paymentTiming: { color: palette.success, fontSize: 12, lineHeight: 16, fontWeight: '600' },
  inclusionsCard: { borderRadius: 9, backgroundColor: palette.surfaceLow, padding: 12, marginTop: 13, gap: 7 },
  miniLabel: { color: palette.secondary, fontSize: 12, lineHeight: 16, fontWeight: '700', letterSpacing: 0.7, marginBottom: 2 },
  inclusionRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  inclusionText: { minWidth: 0, flex: 1, color: palette.text, fontSize: 12, lineHeight: 16 },
  bookingDetailsCard: { borderRadius: 9, backgroundColor: '#F7F1F2', padding: 12, marginTop: 13, gap: 8 },
  bookingDetailsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bookingMenuItems: { width: '100%', gap: 3, borderTopWidth: 1, borderTopColor: palette.border, paddingTop: 8 },
  bookingDetailItem: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, backgroundColor: palette.surface, paddingHorizontal: 9, paddingVertical: 7 },
  bookingDetailText: { color: palette.text, fontSize: 12, lineHeight: 16, fontWeight: '600' },
  dietaryNotes: { color: palette.secondary, fontSize: 12, lineHeight: 16 },
  foodTastingCard: { gap: 8, borderRadius: 9, backgroundColor: '#F7F1F2', padding: 12, marginTop: 13 },
  foodTastingHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  foodTastingIcon: { width: 31, height: 31, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: '#F0DDE1' },
  foodTastingCopy: { minWidth: 0, flex: 1 },
  foodTastingTitle: { color: palette.text, fontSize: 12, lineHeight: 17, fontWeight: '700' },
  foodTastingText: { color: palette.secondary, fontSize: 12, lineHeight: 16 },
  foodTastingCourse: { gap: 3, borderTopWidth: 1, borderTopColor: palette.border, paddingTop: 8 },
  finalMenuScroll: { maxHeight: 360 },
  finalMenuItem: { alignItems: 'center', borderRadius: 8, flexDirection: 'row', gap: 8, paddingHorizontal: 8, paddingVertical: 7 },
  finalMenuItemSelected: { backgroundColor: '#F0E7E4' },
  finalMenuItemEliminated: { color: palette.secondary, textDecorationLine: 'line-through' },
  foodTastingCourseTitle: { color: palette.text, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  foodTastingLocation: { color: palette.text, fontSize: 12, lineHeight: 16, fontWeight: '600' },
  noteCard: { borderLeftWidth: 3, borderLeftColor: palette.primaryContainer, borderRadius: 8, backgroundColor: palette.primarySoft, padding: 12, marginTop: 13 },
  noteHeading: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  noteTitle: { color: palette.primaryContainer, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  noteBody: { color: palette.text, fontSize: 12, lineHeight: 16, marginTop: 6 },
  instructionsSection: { borderRadius: 8, backgroundColor: palette.warningSoft, padding: 12, marginTop: 10 },
  instructionSectionTitle: { color: '#765000', fontSize: 12, lineHeight: 16, fontWeight: '700' },
  instructionItem: { borderTopWidth: 1, borderTopColor: '#EBD8AE', paddingTop: 9, marginTop: 9 },
  instructionTitle: { color: palette.text, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  instructionBody: { color: palette.secondary, fontSize: 12, lineHeight: 16, marginTop: 3 },
  noInstructions: { color: palette.secondary, fontSize: 12, lineHeight: 16, marginTop: 7 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 7 },
  tag: { borderRadius: 10, backgroundColor: '#F3DEB0', paddingHorizontal: 7, paddingVertical: 3 },
  tagText: { color: '#765000', fontSize: 12, lineHeight: 16, fontWeight: '600' },
  actionSection: { borderTopWidth: 1, borderTopColor: palette.border, paddingTop: 14, marginTop: 14 },
  responseInput: { minHeight: 66, borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 12, backgroundColor: palette.surfaceLow, color: palette.text, fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 17, padding: 10, marginTop: 7, boxShadow: neutralSelection.sunkenShadow },
  actionRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 10 },
  secondaryButton: { minHeight: 38, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 19, backgroundColor: neutralSelection.surface, paddingHorizontal: 12, boxShadow: neutralSelection.raisedShadow },
  secondaryButtonText: { color: palette.primaryContainer, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  primaryButton: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 19, backgroundColor: palette.primaryContainer, paddingHorizontal: 14, boxShadow: neutralSelection.selectedRaisedShadow },
  primaryButtonText: { color: '#FFFFFF', fontSize: 12, lineHeight: 16, fontWeight: '700' },
  completionSection: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: palette.border, paddingTop: 14, marginTop: 14 },
  completionCopy: { minWidth: 0, flex: 1 },
  completionTitle: { color: palette.text, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  completionText: { color: palette.secondary, fontSize: 12, lineHeight: 16, marginTop: 2 },
  finishButton: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 19, backgroundColor: palette.success, paddingHorizontal: 12, boxShadow: neutralSelection.raisedShadow },
  finishButtonText: { color: '#FFFFFF', fontSize: 12, lineHeight: 16, fontWeight: '700' },
  modalOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(32, 27, 27, 0.48)', padding: 20 },
  completionModal: { width: '100%', maxWidth: 520, maxHeight: '94%', borderRadius: 16, backgroundColor: palette.surface, padding: 20 },
  completionOverlay: { flex: 1, backgroundColor: 'rgba(35, 43, 48, 0.14)' },
  completionKeyboard: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  completionSurface: { backgroundColor: '#E9EDF0', borderWidth: 1, borderColor: 'rgba(255,255,255,0.62)' },
  completionClose: { width: 44, height: 44, alignSelf: 'flex-end', alignItems: 'center', justifyContent: 'center' },
  tastingResponseModal: { width: '100%', maxWidth: 520, borderRadius: 16, backgroundColor: palette.surface, padding: 20 },
  completionModalTitle: { color: palette.text, fontSize: 21, lineHeight: 27, fontWeight: '700' },
  completionModalServiceName: { color: palette.secondary, fontSize: 13, lineHeight: 19, marginTop: 3 },
  completionPaymentGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  completionModalNotice: { color: palette.secondary, fontSize: 12, lineHeight: 16, marginTop: 13 },
  completionInputLabel: { color: palette.secondary, fontSize: 12, lineHeight: 16, fontWeight: '700', letterSpacing: 0.6, marginTop: 16 },
  completionAmountInput: { minHeight: 44, borderWidth: 1, borderColor: palette.border, borderRadius: 8, backgroundColor: '#FCFBFB', color: palette.text, fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 20, paddingHorizontal: 12, marginTop: 6 },
  completionNoteInput: { minHeight: 64, borderWidth: 1, borderColor: palette.border, borderRadius: 8, backgroundColor: '#FCFBFB', color: palette.text, fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 17, padding: 10, marginTop: 9 },
  tastingProposalFields: { marginTop: 6 },
  tastingProposalHint: { color: palette.secondary, fontSize: 12, lineHeight: 16, marginTop: 8 },
  completionError: { color: palette.cancelled, fontSize: 12, lineHeight: 16, marginTop: 8 },
  completionModalActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 16 },
  completionCancelButton: { minHeight: 38, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: palette.border, borderRadius: 8, paddingHorizontal: 12 },
  completionCancelButtonText: { color: palette.secondary, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  completionNotYetButton: { minHeight: 38, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#D3BFC2', borderRadius: 8, paddingHorizontal: 12 },
  completionNotYetButtonText: { color: palette.primaryContainer, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  completionConfirmButton: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 8, backgroundColor: palette.success, paddingHorizontal: 12 },
  completionConfirmButtonText: { color: '#FFFFFF', fontSize: 12, lineHeight: 16, fontWeight: '700' },
  closedNotice: { flexDirection: 'row', alignItems: 'center', gap: 7, borderTopWidth: 1, borderTopColor: palette.border, paddingTop: 13, marginTop: 13 },
  closedNoticeText: { minWidth: 0, flex: 1, color: palette.secondary, fontSize: 12, lineHeight: 16 },
  pressed: { opacity: 0.76, transform: [{ scale: 0.99 }] },
  disabled: { opacity: 0.45 },
})
