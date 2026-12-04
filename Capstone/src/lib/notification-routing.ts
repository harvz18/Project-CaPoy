export type NotificationRole = 'client' | 'service_provider' | 'event_coordinator'
type Booking = { id: string; eventId?: string; services?: Array<{ id?: string; bookingId?: string; foodTasting?: { id: string } }> }
type CoordinatorEvent = { id: string; services: Array<{ bookingId?: string }> }
type CoordinatorTask = { id: string; eventId: string }

export type NotificationTarget =
  | { kind: 'conversation'; id: string }
  | { kind: 'clientBooking'; id: string; review: boolean }
  | { kind: 'providerBooking'; id: string }
  | { kind: 'providerTask'; id: string }
  | { kind: 'coordinatorTask'; id: string }
  | { kind: 'coordinatorEvent'; id: string }
  | { kind: 'coordinatorInvitation'; id: string }
  | { kind: 'coordinatorRemittance'; id: string }
  | { kind: 'receivedReview'; id: string }
  | { kind: 'coordinatorWallet' }
  | { kind: 'providerPayouts' | 'providerReviews' | 'clientBookings' | 'providerBookings' | 'coordinatorHome' | 'messages' | 'notifications' }

export const resolveNotificationTarget = (input: {
  role: NotificationRole
  resourceType?: string
  resourceId?: string
  eventId?: string
  clientBookings?: Booking[]
  providerBookings?: Booking[]
  coordinatorEvents?: CoordinatorEvent[]
  coordinatorInvitations?: Array<{ eventId: string }>
  coordinatorTasks?: CoordinatorTask[]
  conversations?: Array<{ id: string }>
}): NotificationTarget => {
  const type = input.resourceType?.toLowerCase().trim() ?? ''
  const id = input.resourceId?.trim() ?? ''
  const eventId = input.eventId || id
  const matches = (booking: Booking) => booking.id === id || booking.eventId === eventId
    || Boolean(booking.services?.some((service) => service.id === id || service.bookingId === id || service.foodTasting?.id === id))
  if (type.includes('message') || type.includes('conversation')) {
    return id && input.conversations?.some((conversation) => conversation.id === id)
      ? { kind: 'conversation', id } : { kind: 'messages' }
  }
  if (input.role === 'event_coordinator' && type === 'event_cash_remittance' && id) return { kind: 'coordinatorRemittance', id }
  if (input.role === 'event_coordinator' && (type.includes('payout') || type.includes('payment'))) return { kind: 'coordinatorWallet' }
  if (type.includes('task')) {
    if (input.role === 'service_provider' && id) return { kind: 'providerTask', id }
    if (input.role === 'event_coordinator' && id && input.coordinatorTasks?.some((task) => task.id === id)) return { kind: 'coordinatorTask', id }
    if (input.role === 'event_coordinator') return { kind: 'coordinatorHome' }
  }
  if (input.role === 'service_provider' && (type.includes('payout') || type.includes('remittance'))) return { kind: 'providerPayouts' }
  if ((input.role === 'service_provider' || input.role === 'event_coordinator') && type.includes('review')) {
    return id ? { kind: 'receivedReview', id } : input.role === 'service_provider' ? { kind: 'providerReviews' } : { kind: 'coordinatorHome' }
  }
  const bookingLike = ['booking', 'event', 'payment', 'food_tasting', 'review', 'feedback', 'instruction'].some((fragment) => type.includes(fragment))
  if (bookingLike && input.role === 'client') {
    const booking = input.clientBookings?.find(matches)
    return booking ? { kind: 'clientBooking', id: booking.id, review: type.includes('review') || type.includes('feedback') } : { kind: 'clientBookings' }
  }
  if (bookingLike && input.role === 'service_provider') {
    const booking = input.providerBookings?.find(matches)
    return booking ? { kind: 'providerBooking', id: booking.id } : type.includes('payment') ? { kind: 'providerPayouts' } : { kind: 'providerBookings' }
  }
  if (bookingLike && input.role === 'event_coordinator') {
    const invitation = input.coordinatorInvitations?.find((item) => item.eventId === eventId)
    if (invitation) return { kind: 'coordinatorInvitation', id: invitation.eventId }
    const event = input.coordinatorEvents?.find((item) => item.id === eventId || item.services.some((service) => service.bookingId === id))
    return event ? { kind: 'coordinatorEvent', id: event.id } : { kind: 'coordinatorHome' }
  }
  return { kind: 'notifications' }
}
