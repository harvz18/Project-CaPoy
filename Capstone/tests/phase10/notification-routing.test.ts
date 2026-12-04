import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveNotificationTarget } from '../../src/lib/notification-routing.ts'

const bookings = [{ id: 'group', eventId: 'event', services: [{ bookingId: 'service', foodTasting: { id: 'tasting' } }] }]

test('booking notifications open the correct grouped booking for each role', () => {
  assert.deepEqual(resolveNotificationTarget({ role: 'client', resourceType: 'booking', resourceId: 'service', clientBookings: bookings }), { kind: 'clientBooking', id: 'group', review: false })
  assert.deepEqual(resolveNotificationTarget({ role: 'service_provider', resourceType: 'food_tasting', resourceId: 'tasting', providerBookings: bookings }), { kind: 'providerBooking', id: 'group' })
  assert.deepEqual(resolveNotificationTarget({ role: 'client', resourceType: 'payment', resourceId: 'payment', eventId: 'event', clientBookings: bookings }), { kind: 'clientBooking', id: 'group', review: false })
  assert.deepEqual(resolveNotificationTarget({ role: 'client', resourceType: 'feedback', resourceId: 'event', clientBookings: bookings }), { kind: 'clientBooking', id: 'group', review: true })
})

test('coordinator alerts distinguish invitations, tasks, events and remittance', () => {
  const role = 'event_coordinator' as const
  assert.deepEqual(resolveNotificationTarget({ role, resourceType: 'event', resourceId: 'event', coordinatorInvitations: [{ eventId: 'event' }] }), { kind: 'coordinatorInvitation', id: 'event' })
  assert.deepEqual(resolveNotificationTarget({ role, resourceType: 'booking', resourceId: 'service', coordinatorEvents: [{ id: 'event', services: [{ bookingId: 'service' }] }] }), { kind: 'coordinatorEvent', id: 'event' })
  assert.deepEqual(resolveNotificationTarget({ role, resourceType: 'task', resourceId: 'task', coordinatorTasks: [{ id: 'task', eventId: 'event' }] }), { kind: 'coordinatorTask', id: 'task' })
  assert.deepEqual(resolveNotificationTarget({ role, resourceType: 'event_cash_remittance', resourceId: 'event' }), { kind: 'coordinatorRemittance', id: 'event' })
})

test('alerts use safe workspaces when their referenced records cannot be found', () => {
  assert.deepEqual(resolveNotificationTarget({ role: 'client', resourceType: 'booking', resourceId: 'missing', clientBookings: bookings }), { kind: 'clientBookings' })
  assert.deepEqual(resolveNotificationTarget({ role: 'event_coordinator', resourceType: 'task', resourceId: 'missing', coordinatorTasks: [] }), { kind: 'coordinatorHome' })
  assert.deepEqual(resolveNotificationTarget({ role: 'service_provider', resourceType: 'message', resourceId: 'missing', conversations: [] }), { kind: 'messages' })
  assert.deepEqual(resolveNotificationTarget({ role: 'service_provider', resourceType: 'message', resourceId: 'chat', conversations: [{ id: 'chat' }] }), { kind: 'conversation', id: 'chat' })
  assert.deepEqual(resolveNotificationTarget({ role: 'service_provider', resourceType: 'provider_task', resourceId: 'task' }), { kind: 'providerTask', id: 'task' })
  assert.deepEqual(resolveNotificationTarget({ role: 'service_provider', resourceType: 'review', resourceId: 'service' }), { kind: 'receivedReview', id: 'service' })
})
