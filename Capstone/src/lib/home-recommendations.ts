import type { CatalogService } from './catalog'

type RankedService = { budgetRecommendation?: { order?: number }; decisionOrder?: number }
const rank = (value?: number) => Number.isSafeInteger(value) && value != null && value >= 0 ? value : Number.POSITIVE_INFINITY

export const compareProviderRecommendationOrder = (left: RankedService, right: RankedService): number => {
  const leftBudget = rank(left.budgetRecommendation?.order)
  const rightBudget = rank(right.budgetRecommendation?.order)
  if (leftBudget !== rightBudget) return leftBudget - rightBudget
  const leftDecision = rank(left.decisionOrder)
  const rightDecision = rank(right.decisionOrder)
  return leftDecision === rightDecision ? 0 : leftDecision - rightDecision
}

export type HomeServiceRecommendation = { indicator: string; service: CatalogService }

export const rankHomeRecommendations = (
  services: ReadonlyArray<CatalogService>,
  limit = 6,
): HomeServiceRecommendation[] => services
  .filter((service) => service.kind !== 'coordinator' && service.isMock !== true && service.budgetRecommendation?.availabilityStatus !== 'unavailable')
  .slice()
  .sort(compareProviderRecommendationOrder)
  .slice(0, Math.max(0, limit))
  .map((service) => ({
    service,
    indicator: service.budgetRecommendation?.isRecommended
      ? 'Fits your event budget'
      : service.isMostBooked ? 'Most booked in category' : 'Available service',
  }))
