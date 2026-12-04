type FeedbackBooking = {
  rawStatus?: string
  hasFeedback?: boolean
  feedbackBlockedByExistingReview?: boolean
  feedbackStatusKnown?: boolean
  services?: ReadonlyArray<{ rawStatus: string }>
}

export const completedFeedbackServices = <T extends { rawStatus: string }>(services: readonly T[]): T[] =>
  services.filter((service) => service.rawStatus === 'completed')

// The feedback RPC accepts only a completed event and its completed bookings.
// Unknown review state must not produce a prompt that cannot be submitted.
export const isEventFeedbackDue = (booking?: FeedbackBooking): boolean =>
  booking?.rawStatus === 'completed'
  && booking.feedbackStatusKnown === true
  && booking.hasFeedback === false
  && booking.feedbackBlockedByExistingReview === false
  && completedFeedbackServices(booking.services ?? []).length > 0
