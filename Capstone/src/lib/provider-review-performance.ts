import { supabase } from './supabase'
import { parseProviderReviewPerformance, type ProviderReviewPerformance } from './review-performance'

export const fetchProviderReviewPerformance = async (): Promise<ProviderReviewPerformance> => {
  if (!supabase) throw new Error('Unable to connect to review statistics.')
  const { data, error } = await supabase.rpc('get_my_provider_review_performance')
  if (error) throw new Error('Unable to load review statistics. Please try again.')
  return parseProviderReviewPerformance(data)
}
