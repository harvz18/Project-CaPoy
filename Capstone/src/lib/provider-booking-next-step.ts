type Status = 'new' | 'confirmed' | 'completed' | 'cancelled'

export const providerBookingNextStep = (value: {
  status: Status
  eventDateHasArrived: boolean
  initialPaymentVerified?: boolean
  remainingBalance?: number
  tastingStatus?: string
}) => {
  if (value.status === 'new') return 'Review the request, then accept or decline this service.'
  if (value.status === 'completed') return 'Service completed. Review the record or follow up with the client if needed.'
  if (value.status === 'cancelled') return 'This request is closed. Review the record or contact the client if needed.'
  if (value.tastingStatus === 'client_confirmation_required' || value.tastingStatus === 'final_menu_submitted') return 'The final menu is awaiting the client’s confirmation.'
  if (value.tastingStatus === 'scheduling_required') return 'The client needs to schedule the food tasting.'
  if (value.tastingStatus === 'scheduled' || value.tastingStatus === 'completed' || value.tastingStatus === 'final_menu_pending') return 'Review the tasting and finalize the menu when ready.'
  if (value.initialPaymentVerified === false) return 'Service accepted. No verified initial payment is recorded for this service yet.'
  if (value.initialPaymentVerified === undefined) return 'Service accepted. Check the initial payment status before relying on the balance.'
  if (!value.eventDateHasArrived) return 'Prepare for the event. Completion becomes available on the event date.'
  if (value.remainingBalance === undefined) return 'Review the service and payment details before completion.'
  if (value.remainingBalance > 0) return 'After delivery, record any direct payment received toward the remaining balance.'
  return 'After delivery, mark this service finished.'
}
