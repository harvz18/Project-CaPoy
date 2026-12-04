import assert from 'node:assert/strict'
import test from 'node:test'
import { compareProviderRecommendationOrder, rankHomeRecommendations } from '../../src/lib/home-recommendations.ts'
import type { CatalogService, BudgetRecommendation } from '../../src/lib/catalog.ts'

const service = (overrides: Partial<CatalogService>): CatalogService => ({
  categoryId: 'catering', categoryName: 'Catering', commissionRate: 0.05, description: '', detail: 'Catering',
  id: overrides.id ?? 'service', imageLabel: 'Service', imageUrl: '', minPrice: 1000, name: 'Service',
  providerMinPrice: 950, providerName: 'Provider', rating: 'New', reviewCount: 0, tags: [], ...overrides,
})
const recommendation = (order: number, recommended = true): BudgetRecommendation => ({
  order, availabilityStatus: 'available', categoryBudget: 10000, categoryKey: 'catering', guestRequirementMet: true,
  isRecommended: recommended, isWithinBudget: recommended, pricingBasis: '', reason: '',
})

test('event recommendations follow the server order even when ratings disagree', () => {
  const ranked = rankHomeRecommendations([
    service({ id: 'later', budgetRecommendation: recommendation(3), rating: '5.0', reviewCount: 20 }),
    service({ id: 'first', budgetRecommendation: recommendation(0), rating: '3.0', reviewCount: 1 }),
    service({ id: 'unknown', decisionOrder: 0 }),
  ])
  assert.deepEqual(ranked.map((item) => item.service.id), ['first', 'later', 'unknown'])
  assert.equal(ranked[0].indicator, 'Fits your event budget')
})

test('public decision order is retained when event recommendations are absent', () => {
  const ranked = rankHomeRecommendations([
    service({ id: 'later', decisionOrder: 7, bookingCount: 200 }),
    service({ id: 'first', decisionOrder: 1, isMostBooked: true }),
    service({ id: 'mock', isMock: true }),
    service({ id: 'coordinator', kind: 'coordinator' }),
  ])
  assert.deepEqual(ranked.map((item) => item.service.id), ['first', 'later'])
  assert.equal(ranked[0].indicator, 'Most booked in category')
  assert.equal(ranked[1].indicator, 'Available service')
})

test('missing ranks keep source order and unavailable event matches are excluded', () => {
  const ranked = rankHomeRecommendations([
    service({ id: 'a', rating: '3.0' }),
    service({ id: 'b', rating: '5.0' }),
    service({ id: 'unavailable', budgetRecommendation: { ...recommendation(0), availabilityStatus: 'unavailable' } }),
  ])
  assert.deepEqual(ranked.map((item) => item.service.id), ['a', 'b'])
  assert.equal(compareProviderRecommendationOrder({}, {}), 0)
})
