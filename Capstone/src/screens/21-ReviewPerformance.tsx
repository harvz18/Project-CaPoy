import React from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { Text } from '../components/AppText'
import { fetchProviderReviewPerformance } from '../lib/provider-review-performance'
import { formatPercentage, percentage, type ProviderReviewPerformance } from '../lib/review-performance'

const dateLabel = (value: string) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('en-PH', { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
}

export const ReviewPerformanceScreen: React.FC<{ onBack?: () => void }> = ({ onBack }) => {
  const [data, setData] = React.useState<ProviderReviewPerformance>()
  const [error, setError] = React.useState('')
  const [loading, setLoading] = React.useState(true)
  const [retry, setRetry] = React.useState(0)

  React.useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    void fetchProviderReviewPerformance().then((result) => {
      if (active) setData(result)
    }).catch((failure) => {
      if (active) setError(failure instanceof Error ? failure.message : 'Unable to load review statistics.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [retry])

  const analyzed = data ? data.positiveCount + data.negativeCount : 0
  const positiveShare = data ? percentage(data.positiveCount, analyzed) : null
  const negativeShare = data ? percentage(data.negativeCount, analyzed) : null
  const participation = data ? percentage(data.submittedCount, data.eligibleCount) : null

  return <View style={styles.screen}>
    <View style={styles.header}><Pressable accessibilityLabel="Go back" accessibilityRole="button" onPress={onBack} style={styles.back}><Text style={styles.backText}>‹</Text></Pressable><Text accessibilityRole="header" style={styles.headerTitle}>Review Performance</Text></View>
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>Client feedback</Text>
      <Text style={styles.subtitle}>All-time results for your completed services.</Text>
      {loading ? <ActivityIndicator color="#6B1E2E" style={styles.loading} /> : error ? <View style={styles.card}><Text accessibilityRole="alert" style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={() => setRetry((value) => value + 1)} style={styles.retry}><Text style={styles.link}>Try again</Text></Pressable></View> : data ? <>
        <View style={styles.metrics}>
          <View style={styles.metric}><Text style={styles.metricLabel}>REVIEWS</Text><Text style={styles.metricValue}>{data.reviewCount}</Text><Text style={styles.muted}>Service ratings received</Text></View>
          <View style={styles.metric}><Text style={styles.metricLabel}>AVERAGE RATING</Text><Text style={styles.metricValue}>{data.averageRating == null ? '—' : `${data.averageRating.toFixed(1)} / 5`}</Text><Text style={styles.muted}>Stars across all reviews</Text></View>
        </View>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.cardTitle}>Review participation</Text>
          <Text style={styles.largeValue}>{formatPercentage(participation)}</Text>
          <Text style={styles.detail}>{data.submittedCount} of {data.eligibleCount} eligible clients submitted a review</Text>
          <View accessibilityLabel={`Review participation: ${data.submittedCount} of ${data.eligibleCount} eligible clients`} style={styles.track}><View style={[styles.participationFill, { width: `${participation ?? 0}%` }]} /></View>
          <Text style={styles.caption}>Eligible clients have at least one completed service in a completed event. Each client is counted once.</Text>
        </View>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.cardTitle}>Written feedback sentiment</Text>
          <Text style={styles.caption}>Based on {analyzed} analyzed {analyzed === 1 ? 'review' : 'reviews'}; separate from star ratings.</Text>
          {analyzed > 0 ? <>
            <View accessibilityLabel={`Sentiment of analyzed reviews: ${data.positiveCount} positive, ${data.negativeCount} negative`} style={styles.sentimentTrack}>
              <View style={[styles.positiveFill, { width: `${positiveShare ?? 0}%` }]} /><View style={[styles.negativeFill, { width: `${negativeShare ?? 0}%` }]} />
            </View>
            <View style={styles.legendRow}><Text style={styles.legendLabel}>Positive</Text><Text style={styles.legendValue}>{data.positiveCount} · {formatPercentage(positiveShare)}</Text></View>
            <View style={styles.legendRow}><Text style={styles.legendLabel}>Negative</Text><Text style={styles.legendValue}>{data.negativeCount} · {formatPercentage(negativeShare)}</Text></View>
          </> : <Text style={styles.empty}>No analyzed written feedback yet.</Text>}
          {data.reviewCount > analyzed ? <Text style={styles.caption}>{data.reviewCount - analyzed} {data.reviewCount - analyzed === 1 ? 'review is' : 'reviews are'} not included in sentiment because feedback has not been analyzed or has no written comment.</Text> : null}
        </View>
        <View style={styles.sectionHeader}><Text accessibilityRole="header" style={styles.cardTitle}>Recent reviews</Text><Text style={styles.caption}>Latest 20</Text></View>
        {data.recentReviews.length ? data.recentReviews.map((review) => <View key={review.id} style={styles.review}>
          <View style={styles.reviewHeader}><Text style={styles.service} numberOfLines={2}>{review.serviceName}</Text><Text style={styles.stars}>{review.rating} / 5</Text></View>
          <Text style={styles.caption}>{dateLabel(review.date)}</Text><Text style={styles.comment}>{review.comment.trim() || 'No written comment.'}</Text>
        </View>) : <Text style={styles.empty}>No reviews yet.</Text>}
      </> : null}
    </ScrollView>
  </View>
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F7F7F7' }, header: { minHeight: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, backgroundColor: '#6B1E2E' }, back: { width: 44, minHeight: 48, justifyContent: 'center' }, backText: { color: '#FFFFFF', fontSize: 32 }, headerTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: 18, paddingBottom: 48, gap: 12 }, title: { color: '#242020', fontSize: 23, fontWeight: '800' }, subtitle: { color: '#5E6569', fontSize: 14, lineHeight: 20 }, loading: { marginTop: 36 }, error: { color: '#A01327', fontSize: 14, lineHeight: 20 }, retry: { minHeight: 44, justifyContent: 'center' }, link: { color: '#6B1E2E', fontWeight: '700' },
  metrics: { flexDirection: 'row', gap: 10 }, metric: { flex: 1, borderRadius: 14, padding: 14, backgroundColor: '#FFFFFF', borderColor: '#E1E1E1', borderWidth: 1 }, metricLabel: { color: '#5E6569', fontSize: 11, fontWeight: '700' }, metricValue: { color: '#6B1E2E', fontSize: 25, fontWeight: '800', marginTop: 7 }, muted: { color: '#5E6569', fontSize: 12, lineHeight: 17, marginTop: 4 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 14, borderColor: '#E1E1E1', borderWidth: 1, padding: 16 }, cardTitle: { color: '#242020', fontSize: 17, fontWeight: '700' }, largeValue: { color: '#6B1E2E', fontSize: 26, fontWeight: '800', marginTop: 10 }, detail: { color: '#343738', fontSize: 13, lineHeight: 19, marginTop: 2 }, caption: { color: '#5E6569', fontSize: 12, lineHeight: 18, marginTop: 7 }, track: { height: 9, borderRadius: 5, backgroundColor: '#E8E9E9', overflow: 'hidden', marginTop: 12 }, participationFill: { height: '100%', backgroundColor: '#6B1E2E' },
  sentimentTrack: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: '#E8E9E9', marginTop: 14, marginBottom: 8 }, positiveFill: { height: '100%', backgroundColor: '#347957' }, negativeFill: { height: '100%', backgroundColor: '#AD4850' }, legendRow: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 8 }, legendLabel: { color: '#343738', fontSize: 13 }, legendValue: { color: '#242020', fontSize: 13, fontWeight: '700' }, empty: { color: '#5E6569', fontSize: 13, lineHeight: 19, marginTop: 12 }, sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }, review: { padding: 14, backgroundColor: '#FFFFFF', borderRadius: 14, borderColor: '#E1E1E1', borderWidth: 1 }, reviewHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 }, service: { color: '#242020', fontSize: 14, fontWeight: '700', flex: 1 }, stars: { color: '#6B1E2E', fontSize: 13, fontWeight: '700' }, comment: { color: '#343738', fontSize: 13, lineHeight: 20, marginTop: 8 },
})
