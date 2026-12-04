import React from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { Text } from '../components/AppText'
import { supabase } from '../lib/supabase'

interface ReviewValue { rating: number; comment: string; date: string }

export const ReceivedReviewScreen: React.FC<{ id: string; role: 'service_provider' | 'event_coordinator'; onBack: () => void }> = ({ id, role, onBack }) => {
  const [review, setReview] = React.useState<ReviewValue>()
  const [error, setError] = React.useState('')
  const [loading, setLoading] = React.useState(true)
  React.useEffect(() => {
    let active = true
    const load = async () => {
      if (!supabase) throw new Error('Unable to connect to reviews.')
      const { data: user, error: authError } = await supabase.auth.getUser()
      if (authError || !user.user) throw new Error('Sign in to view this review.')
      if (role === 'event_coordinator') {
        const { data, error: queryError } = await supabase.from('coordinator_reviews').select('rating, comment, created_at').eq('id', id).eq('coordinator_id', user.user.id).maybeSingle()
        if (queryError || !data) throw new Error('This review is no longer available.')
        return { rating: data.rating, comment: data.comment ?? '', date: data.created_at }
      }
      const { data: providers, error: providerError } = await supabase.from('provider_profiles').select('id').eq('user_id', user.user.id)
      if (providerError || !providers?.length) throw new Error('Unable to find your provider profile.')
      const ids = providers.map((provider) => provider.id)
      const baseQuery = () => supabase!.from('reviews').select('rating, comment, created_at').in('provider_id', ids)
      const byBooking = await baseQuery().eq('booking_id', id).order('created_at', { ascending: false }).limit(1).maybeSingle()
      if (byBooking.error) throw new Error('Unable to load the review.')
      const result = byBooking.data ? byBooking : await baseQuery().eq('id', id).maybeSingle()
      if (result.error || !result.data) throw new Error('This review is no longer available.')
      return { rating: result.data.rating, comment: result.data.comment ?? '', date: result.data.created_at }
    }
    setLoading(true); setError(''); setReview(undefined)
    void load().then((value) => { if (active) setReview(value) }).catch((failure) => { if (active) setError(failure instanceof Error ? failure.message : 'Unable to load the review.') }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id, role])
  return <View style={styles.screen}><ScrollView contentContainerStyle={styles.content}>
    <Pressable accessibilityRole="button" onPress={onBack} style={styles.back}><Text style={styles.link}>‹ Notifications</Text></Pressable>
    <Text accessibilityRole="header" style={styles.title}>Client review</Text>
    {loading ? <ActivityIndicator color="#6B1E2E" /> : error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : review ? <View style={styles.card}>
      <Text style={styles.rating}>{review.rating} / 5 stars</Text><Text style={styles.date}>{new Date(review.date).toLocaleDateString('en-PH')}</Text>
      <Text style={styles.comment}>{review.comment.trim() || 'No written comment was provided.'}</Text>
    </View> : null}
  </ScrollView></View>
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#E9EDF0' }, content: { width: '100%', maxWidth: 600, alignSelf: 'center', padding: 20, paddingBottom: 48 },
  back: { minHeight: 44, justifyContent: 'center' }, link: { color: '#6B1E2E', fontSize: 14, fontWeight: '700' }, title: { color: '#201B1B', fontSize: 23, fontWeight: '800', marginVertical: 16 },
  card: { padding: 18, borderWidth: 1, borderColor: '#D8DDE0', backgroundColor: '#FFFFFF', borderRadius: 14, gap: 8 }, rating: { color: '#6B1E2E', fontSize: 18, fontWeight: '800' }, date: { color: '#59636B', fontSize: 12 }, comment: { color: '#201B1B', fontSize: 14, lineHeight: 21 }, error: { color: '#A01327', fontSize: 14, lineHeight: 21 },
})
