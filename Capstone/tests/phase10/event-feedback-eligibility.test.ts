import assert from 'node:assert/strict'
import test from 'node:test'
import { completedFeedbackServices, isEventFeedbackDue } from '../../src/lib/event-feedback-eligibility.ts'

test('a review is offered only for an event completed by the backend', () => {
  const booking = { hasFeedback: false, feedbackStatusKnown: true, feedbackBlockedByExistingReview: false, services: [{ rawStatus: 'completed' }] }
  assert.equal(isEventFeedbackDue({ ...booking, rawStatus: 'completed' }), true)
  assert.equal(isEventFeedbackDue({ ...booking, rawStatus: 'confirmed' }), false)
  assert.equal(isEventFeedbackDue({ ...booking, rawStatus: 'cancelled' }), false)
  assert.equal(isEventFeedbackDue({ ...booking, rawStatus: 'completed', services: [{ rawStatus: 'cancelled' }] }), false)
})

test('only completed services are sent to the rating form', () => {
  const services = [
    { id: 'completed', rawStatus: 'completed' },
    { id: 'cancelled', rawStatus: 'cancelled' },
    { id: 'replaced', rawStatus: 'rejected' },
  ]
  assert.deepEqual(completedFeedbackServices(services).map((service) => service.id), ['completed'])
})

test('submitted or unverified feedback does not trigger a reminder', () => {
  const booking = { rawStatus: 'completed', feedbackBlockedByExistingReview: false, services: [{ rawStatus: 'completed' }, { rawStatus: 'cancelled' }] }
  assert.equal(isEventFeedbackDue({ ...booking, feedbackStatusKnown: true, hasFeedback: false }), true)
  assert.equal(isEventFeedbackDue({ ...booking, feedbackStatusKnown: true, hasFeedback: true }), false)
  assert.equal(isEventFeedbackDue({ ...booking, feedbackStatusKnown: true, hasFeedback: false, feedbackBlockedByExistingReview: true }), false)
  assert.equal(isEventFeedbackDue({ ...booking, feedbackStatusKnown: false, hasFeedback: false }), false)
  assert.equal(isEventFeedbackDue({ ...booking }), false)
  assert.equal(isEventFeedbackDue(undefined), false)
})
