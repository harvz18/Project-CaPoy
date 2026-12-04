import assert from 'node:assert/strict'
import test from 'node:test'
import { providerBookingNextStep } from '../../src/lib/provider-booking-next-step.ts'

test('next step follows each service stage and does not claim an unverified payment', () => {
  assert.match(providerBookingNextStep({ status: 'new', eventDateHasArrived: false }), /accept or decline/)
  assert.match(providerBookingNextStep({ status: 'confirmed', eventDateHasArrived: true, initialPaymentVerified: false }), /No verified initial payment/)
  assert.match(providerBookingNextStep({ status: 'confirmed', eventDateHasArrived: false, initialPaymentVerified: true }), /Prepare for the event/)
  assert.match(providerBookingNextStep({ status: 'confirmed', eventDateHasArrived: true, initialPaymentVerified: true, remainingBalance: 20 }), /direct payment/)
  assert.match(providerBookingNextStep({ status: 'confirmed', eventDateHasArrived: true, initialPaymentVerified: true, remainingBalance: 0 }), /mark this service finished/)
  assert.match(providerBookingNextStep({ status: 'completed', eventDateHasArrived: true }), /Service completed/)
  assert.match(providerBookingNextStep({ status: 'cancelled', eventDateHasArrived: false }), /closed/)
})

test('food tasting obligations take precedence over general payment guidance', () => {
  assert.match(providerBookingNextStep({ status: 'confirmed', eventDateHasArrived: false, tastingStatus: 'scheduling_required' }), /schedule the food tasting/)
  assert.match(providerBookingNextStep({ status: 'confirmed', eventDateHasArrived: false, tastingStatus: 'final_menu_pending' }), /finalize the menu/)
  assert.match(providerBookingNextStep({ status: 'confirmed', eventDateHasArrived: false, tastingStatus: 'client_confirmation_required' }), /awaiting the client/)
})
