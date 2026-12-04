export interface ProviderReviewPerformance {
  reviewCount: number
  averageRating: number | null
  eligibleCount: number
  submittedCount: number
  positiveCount: number
  negativeCount: number
  recentReviews: Array<{ id: string; rating: number; comment: string; date: string; serviceName: string }>
}

export const percentage = (count: number, total: number): number | null =>
  total > 0 ? (count / total) * 100 : null

export const formatPercentage = (value: number | null): string =>
  value == null ? '—' : `${Number(value.toFixed(1))}%`

const countFrom = (value: unknown): number => {
  if ((typeof value !== 'number' && typeof value !== 'string') || value === '') throw new Error('Review statistics are unavailable.')
  const count = Number(value)
  if (!Number.isSafeInteger(count) || count < 0) throw new Error('Review statistics are unavailable.')
  return count
}

export const parseProviderReviewPerformance = (value: unknown): ProviderReviewPerformance => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Review statistics are unavailable.')
  const row = value as Record<string, unknown>
  const reviewCount = countFrom(row.review_count)
  const eligibleCount = countFrom(row.eligible_count)
  const submittedCount = countFrom(row.submitted_count)
  const positiveCount = countFrom(row.positive_count)
  const negativeCount = countFrom(row.negative_count)
  const averageRating = row.average_rating == null ? null : Number(row.average_rating)
  if (submittedCount > eligibleCount || positiveCount + negativeCount > reviewCount
    || (reviewCount > 0 && (averageRating == null || !Number.isFinite(averageRating) || averageRating < 1 || averageRating > 5))
    || (reviewCount === 0 && averageRating != null) || !Array.isArray(row.recent_reviews)) {
    throw new Error('Review statistics are unavailable.')
  }
  const recentReviews = row.recent_reviews.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Review statistics are unavailable.')
    const review = item as Record<string, unknown>
    const rating = Number(review.rating)
    if (typeof review.id !== 'string' || !Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error('Review statistics are unavailable.')
    return {
      id: review.id, rating,
      comment: typeof review.comment === 'string' ? review.comment : '',
      date: typeof review.created_at === 'string' ? review.created_at : '',
      serviceName: typeof review.service_name === 'string' ? review.service_name : 'Service',
    }
  })
  return { reviewCount, averageRating, eligibleCount, submittedCount, positiveCount, negativeCount, recentReviews }
}
