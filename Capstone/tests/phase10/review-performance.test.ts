import assert from 'node:assert/strict'
import test from 'node:test'
import { formatPercentage, parseProviderReviewPerformance, percentage } from '../../src/lib/review-performance.ts'

const aggregate = {
  review_count: 5, average_rating: 4.2, eligible_count: 4, submitted_count: 3,
  positive_count: 2, negative_count: 1,
  recent_reviews: [{ id: 'review', rating: 5, comment: 'Helpful', created_at: '2026-12-04', service_name: 'Photography' }],
}

test('participation and sentiment use their own denominators', () => {
  const data = parseProviderReviewPerformance(aggregate)
  assert.equal(formatPercentage(percentage(data.submittedCount, data.eligibleCount)), '75%')
  assert.equal(formatPercentage(percentage(data.positiveCount, data.positiveCount + data.negativeCount)), '66.7%')
  assert.equal(formatPercentage(percentage(data.negativeCount, data.positiveCount + data.negativeCount)), '33.3%')
  assert.equal(data.reviewCount - data.positiveCount - data.negativeCount, 2)
  assert.equal(data.recentReviews[0].serviceName, 'Photography')
})

test('empty denominators are unavailable, not a fabricated zero percent', () => {
  const data = parseProviderReviewPerformance({ review_count: 0, average_rating: null, eligible_count: 0, submitted_count: 0, positive_count: 0, negative_count: 0, recent_reviews: [] })
  assert.equal(formatPercentage(percentage(data.submittedCount, data.eligibleCount)), '—')
  assert.equal(formatPercentage(percentage(data.positiveCount, data.positiveCount + data.negativeCount)), '—')
  assert.equal(data.averageRating, null)
})

test('invalid or inconsistent aggregates are rejected instead of shown as real metrics', () => {
  assert.throws(() => parseProviderReviewPerformance({ ...aggregate, submitted_count: 5 }))
  assert.throws(() => parseProviderReviewPerformance({ ...aggregate, positive_count: 5, negative_count: 1 }))
  assert.throws(() => parseProviderReviewPerformance({ ...aggregate, review_count: null }))
  assert.throws(() => parseProviderReviewPerformance({ ...aggregate, average_rating: 6 }))
})
