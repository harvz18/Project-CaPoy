'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import {
  mdiAccountTieOutline,
  mdiCakeVariantOutline,
  mdiCameraOutline,
  mdiClipboardTextOutline,
  mdiFlowerOutline,
  mdiFormatListBulletedType,
  mdiMapMarkerOutline,
  mdiMicrophoneOutline,
  mdiMusicNoteOutline,
  mdiPaletteOutline,
  mdiPlus,
  mdiRefresh,
  mdiSilverwareForkKnife,
  mdiStarOutline,
  mdiTshirtCrewOutline,
} from '@mdi/js'
import { MdiIcon } from '@/components/icons'
import { useDashboardControls, useStaff } from '@/components/dashboard-shell'
import { EmptyState, formatMoney, InlineError, paginateItems, SegmentedFilter, StatusBadge, TablePagination, TableSkeleton } from '@/components/ui'
import { getSupabase } from '@/lib/supabase'
import { categoryCreationError, normalizeCategoryName, validateCategoryInput } from '@/lib/category-creation'

type DateRange = 'day' | '3days' | 'week' | 'month'
type CategoryMetric = {
  id: string
  name: string
  description: string | null
  icon_name: string | null
  is_active: boolean
  services?: number
  active_services: number
  providers: number
  valid_bookings: number
  completed_bookings: number
  platform_revenue: number
  average_rating: number
  review_count: number
  is_coordinator_category?: boolean
}
type CategoryPerformance = {
  range: { key: DateRange; label: string; event_type: string | null }
  categories: CategoryMetric[]
}
type CategoryProvider = {
  id: string
  business_name: string
  verification_status: string
  services: number
  active_services: number
  valid_bookings: number
  completed_bookings: number
  platform_revenue: number
  average_rating: number
  review_count: number
  is_coordinator?: boolean
}
type CategoryService = {
  id: string
  name: string
  status: string
  base_price: number | null
  provider_id: string
  provider_name: string
  valid_bookings: number
  completed_bookings: number
  platform_revenue: number
  average_rating: number
  review_count: number
  is_coordinator?: boolean
}
type CategoryDetail = {
  range: { key: DateRange; label: string; event_type: string | null }
  category: CategoryMetric & { services: number }
  booking_activity: Array<{ status: string; count: number }>
  providers: CategoryProvider[]
  services: CategoryService[]
}

const dateRangeOptions: ReadonlyArray<readonly [DateRange, string]> = [
  ['day', '1 Day'],
  ['3days', '3 Days'],
  ['week', '1 Week'],
  ['month', '1 Month'],
]

export function CategoryPerformanceScreen() {
  const searchParams = useSearchParams()
  const { eventType, liveDataVersion } = useDashboardControls()
  const { can, profile } = useStaff()
  const [range, setRange] = useState<DateRange>(() => dateRangeFromQuery(searchParams.get('range')))
  const [performance, setPerformance] = useState<CategoryPerformance | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [detail, setDetail] = useState<CategoryDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [categoryName, setCategoryName] = useState('')
  const [categoryDescription, setCategoryDescription] = useState('')
  const [createError, setCreateError] = useState('')
  const [notice, setNotice] = useState('')
  const [creating, setCreating] = useState(false)
  const creatingRef = useRef(false)
  const canCreateCategory = ['admin', 'superadmin'].includes(profile.default_role) && can('categories.create')
  const categoryId = searchParams.get('category') || ''

  async function createCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (creatingRef.current || !canCreateCategory) return
    const validation = validateCategoryInput(categoryName, categoryDescription)
    if (validation) { setCreateError(validation); return }
    const supabase = getSupabase()
    if (!supabase) { setCreateError('Unable to connect. Please try again.'); return }
    const name = normalizeCategoryName(categoryName)
    creatingRef.current = true
    setCreating(true)
    setCreateError('')
    try {
      const { error: requestError } = await supabase.rpc('admin_create_service_category', {
        category_name: name,
        category_description: categoryDescription.trim() || null,
      })
      if (requestError) { setCreateError(categoryCreationError(requestError)); return }
      setCategoryName('')
      setCategoryDescription('')
      setShowCreate(false)
      setNotice(`Category “${name}” added.`)
      setRefreshKey((value) => value + 1)
    } catch {
      setCreateError('Unable to add the category. Please check your connection and try again.')
    } finally {
      creatingRef.current = false
      setCreating(false)
    }
  }

  useEffect(() => {
    let active = true
    async function loadPerformance() {
      const supabase = getSupabase()
      if (!supabase) {
        if (active) {
          setError('Supabase is not configured for this deployment.')
          setLoading(false)
        }
        return
      }

      setLoading(true)
      setError('')
      const parameters = { p_range: range, p_event_type: eventType === 'all' ? null : eventType }
      const [{ data, error: requestError }, { data: organizerData, error: organizerError }] = await Promise.all([
        supabase.rpc('get_admin_category_performance', parameters),
        supabase.rpc('get_admin_event_organizer_category_performance', parameters),
      ])
      if (!active) return
      if (requestError) setError(requestError.message)
      else if (!isCategoryPerformance(data)) setError('Category performance returned an unexpected response. Refresh after the Phase 5 migration is available.')
      else if (organizerError) setError(organizerError.message)
      else if (!isEventOrganizerAnalytics(organizerData)) setError('Event Organizer analytics returned an unexpected response.')
      else setPerformance({ ...data, categories: data.categories.map((category) => category.id === organizerData.category.id ? organizerData.category : category) })
      setLoading(false)
    }

    void loadPerformance()
    return () => { active = false }
  }, [eventType, liveDataVersion, range, refreshKey])

  useEffect(() => {
    let active = true
    if (!categoryId) {
      const timer = window.setTimeout(() => {
        if (!active) return
        setDetail(null)
        setDetailError('')
        setDetailLoading(false)
      }, 0)
      return () => { active = false; window.clearTimeout(timer) }
    }

    async function loadDetail() {
      const supabase = getSupabase()
      if (!supabase) {
        if (active) {
          setDetailError('Supabase is not configured for this deployment.')
          setDetailLoading(false)
        }
        return
      }

      setDetailLoading(true)
      setDetailError('')
      setDetail(null)
      const parameters = {
        p_category_id: categoryId,
        p_range: range,
        p_event_type: eventType === 'all' ? null : eventType,
      }
      const { data, error: requestError } = await supabase.rpc('get_admin_category_performance_detail', parameters)
      if (!active) return
      if (requestError) setDetailError(requestError.message)
      else if (!isCategoryDetail(data)) setDetailError('Category details returned an unexpected response.')
      else if (data.category.name.trim().toLowerCase() !== 'event organizer') setDetail(data)
      else {
        const { data: organizerData, error: organizerError } = await supabase.rpc('get_admin_event_organizer_category_performance', { p_range: range, p_event_type: eventType === 'all' ? null : eventType })
        if (!active) return
        if (organizerError) setDetailError(organizerError.message)
        else if (!isEventOrganizerAnalytics(organizerData)) setDetailError('Event Organizer analytics returned an unexpected response.')
        else setDetail(organizerData)
      }
      setDetailLoading(false)
    }

    void loadDetail()
    return () => { active = false }
  }, [categoryId, eventType, liveDataVersion, range])

  const scopeCopy = useMemo(() => {
    const eventCopy = eventType === 'all' ? 'all event types' : eventType
    return `${performance?.range.label || dateRangeOptions.find(([value]) => value === range)?.[1] || 'Selected period'} · ${eventCopy}`
  }, [eventType, performance?.range.label, range])

  return (
    <div className="screen-stack category-performance-screen">
      <section className="page-heading page-heading--with-action">
        <div><span className="eyebrow">MARKETPLACE ANALYTICS</span><h1>Category performance</h1><p>Valid service bookings and recognized MULTIVENT platform revenue, attributed to each booked service category.</p></div>
        <div className="overview-heading-actions">
          {canCreateCategory && <button className="primary-button category-create-button" type="button" aria-expanded={showCreate} aria-controls="category-create-form" onClick={() => { setShowCreate((value) => !value); setCreateError(''); setNotice('') }} disabled={creating}><MdiIcon path={mdiPlus} />Add Category</button>}
          <SegmentedFilter ariaLabel="Category reporting date range" options={dateRangeOptions} value={range} onChange={(value) => setRange(value as DateRange)} className="dashboard-range-filter" />
          <button className="secondary-button" type="button" disabled={loading} onClick={() => setRefreshKey((value) => value + 1)}><MdiIcon path={mdiRefresh} />{loading ? 'Refreshing…' : 'Refresh'}</button>
        </div>
      </section>

      {error && <InlineError message={error} onClose={() => setError('')} />}
      {notice && <div className="inline-success" role="status"><span>{notice}</span><button type="button" onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}
      {canCreateCategory && showCreate && <form id="category-create-form" className="category-create-form" onSubmit={(event) => void createCategory(event)} noValidate>
        <div><h2>Add a category</h2><p>Give the service category a unique name. A description is optional.</p><p>Mobile planning currently groups category names it does not recognize under Catering.</p></div>
        <label htmlFor="category-name">Category name <span aria-hidden="true">*</span></label>
        <input id="category-name" value={categoryName} onChange={(event) => setCategoryName(event.target.value)} maxLength={80} autoComplete="off" required aria-required="true" aria-describedby="category-name-help" disabled={creating} />
        <small id="category-name-help">Required · Up to 80 characters. Names are checked without regard to case.</small>
        <label htmlFor="category-description">Description <span>(optional)</span></label>
        <textarea id="category-description" value={categoryDescription} onChange={(event) => setCategoryDescription(event.target.value)} maxLength={500} rows={3} disabled={creating} />
        {createError && <InlineError message={createError} />}
        <div className="category-create-actions"><button className="secondary-button" type="button" onClick={() => { setShowCreate(false); setCreateError('') }} disabled={creating}>Cancel</button><button className="primary-button" type="submit" disabled={creating}>{creating ? 'Adding…' : 'Add category'}</button></div>
      </form>}

      <section className="category-performance-panel" aria-busy={loading}>
        <header className="category-performance-panel__header"><div><span className="eyebrow">CONFIGURED SERVICE CATEGORIES</span><h2>Marketplace activity by category</h2><p>{scopeCopy}. Revenue is paid or verified booking-payment commission only.</p></div><span className="category-performance-panel__count">{performance?.categories.length || 0} categories</span></header>
        {loading && !performance ? <div className="category-performance-loading"><TableSkeleton rows={6} /></div> : !performance?.categories.length ? <EmptyState title="No service categories found" copy="Configured MULTIVENT service categories will appear here when they are available." /> : <div className="category-performance-grid">{performance.categories.map((category) => <Link key={category.id} className="category-performance-card" href={`/dashboard/categories?category=${encodeURIComponent(category.id)}&range=${range}`}>
          <span className="category-performance-card__icon"><MdiIcon path={categoryIcon(category.icon_name, category.name)} /></span>
          <span className="category-performance-card__heading"><strong>{category.name}</strong>{!category.is_active && <small>Inactive</small>}</span>
          <span className="category-performance-card__metrics"><span><small>Valid bookings</small><b>{category.valid_bookings.toLocaleString()}</b></span><span><small>Platform revenue</small><b>{formatMoney(category.platform_revenue)}</b></span></span>
          <span className="category-performance-card__footer"><span>{category.is_coordinator_category ? `${category.active_services.toLocaleString()} accepting coordinators · ${(category.services ?? 0).toLocaleString()} profiles` : `${category.active_services.toLocaleString()} active services · ${category.providers.toLocaleString()} providers`}</span><span>View details</span></span>
        </Link>)}</div>}
      </section>

      {categoryId && <CategoryDetailPanel detail={detail} loading={detailLoading} error={detailError} range={range} />}
    </div>
  )
}

function CategoryDetailPanel({ detail, loading, error, range }: { detail: CategoryDetail | null; loading: boolean; error: string; range: DateRange }) {
  const [providerPage, setProviderPage] = useState(1)
  const [servicePage, setServicePage] = useState(1)
  if (loading) return <section className="panel category-detail-panel" aria-busy="true"><TableSkeleton rows={8} /></section>
  if (error) return <section className="panel category-detail-panel"><InlineError message={error} /></section>
  if (!detail) return null

  const category = detail.category
  const isCoordinatorCategory = Boolean(category.is_coordinator_category)
  const providerPagination = paginateItems(detail.providers, providerPage)
  const servicePagination = paginateItems(detail.services, servicePage)
  return <section className="panel category-detail-panel">
    <header className="category-detail-panel__header"><div className="category-detail-title"><span className="category-performance-card__icon"><MdiIcon path={categoryIcon(category.icon_name, category.name)} /></span><div><span className="eyebrow">CATEGORY DETAILS</span><h2>{category.name}</h2><p>{category.description || 'No category description has been configured.'}</p></div></div><Link className="secondary-button" href={`/dashboard/categories?range=${range}`}>Close details</Link></header>

    <div className="category-detail-metrics">
      <MetricCard label="Valid bookings" value={category.valid_bookings.toLocaleString()} copy={`${category.completed_bookings.toLocaleString()} completed`} />
      <MetricCard label="Platform revenue" value={formatMoney(category.platform_revenue)} copy="Paid or verified commission" />
      <MetricCard label={isCoordinatorCategory ? 'Accepting coordinators' : 'Active services'} value={category.active_services.toLocaleString()} copy={isCoordinatorCategory ? `${category.services.toLocaleString()} active coordinator profiles` : `${category.services.toLocaleString()} total listings`} />
      <MetricCard label={isCoordinatorCategory ? 'Coordinator profiles' : 'Providers'} value={isCoordinatorCategory ? category.services.toLocaleString() : category.providers.toLocaleString()} copy={isCoordinatorCategory ? 'Active staff coordinator accounts' : 'With active category services'} />
      <MetricCard label="Average rating" value={category.review_count ? category.average_rating.toFixed(1) : '—'} copy={category.review_count ? `${category.review_count.toLocaleString()} completed-booking reviews` : 'No eligible reviews'} />
    </div>

    <div className="category-booking-activity"><div><span className="eyebrow">BOOKING ACTIVITY</span><p>All recorded statuses for this category in the selected scope.</p></div><div>{detail.booking_activity.length ? detail.booking_activity.map((item) => <span key={item.status}><StatusBadge value={item.status} /><b>{item.count.toLocaleString()}</b></span>) : <small>No booking activity in this scope.</small>}</div></div>

    <div className="category-detail-grid">
      <section><header><div><span className="eyebrow">{isCoordinatorCategory ? 'COORDINATORS' : 'PROVIDERS'}</span><h3>{isCoordinatorCategory ? 'Event coordinators' : 'Category providers'}</h3></div><small>Top {detail.providers.length} by valid bookings</small></header>{detail.providers.length ? <><div className="table-scroll"><table className="data-table category-detail-table"><thead><tr><th>{isCoordinatorCategory ? 'Coordinator' : 'Provider'}</th><th>{isCoordinatorCategory ? 'Availability' : 'Services'}</th><th>Bookings</th><th>Platform revenue</th><th>Rating</th></tr></thead><tbody>{providerPagination.rows.map((provider) => <tr key={provider.id}><td data-label={isCoordinatorCategory ? 'Coordinator' : 'Provider'}>{isCoordinatorCategory ? <span className="table-link"><strong>{provider.business_name}</strong><small>{provider.verification_status}</small></span> : <Link className="table-link" href={`/dashboard/providers?provider=${encodeURIComponent(provider.id)}`}><strong>{provider.business_name}</strong><small>{provider.verification_status}</small></Link>}</td><td data-label={isCoordinatorCategory ? 'Availability' : 'Services'}>{isCoordinatorCategory ? provider.verification_status : <>{provider.active_services.toLocaleString()} active <small className="table-subcopy">{provider.services.toLocaleString()} total</small></>}</td><td data-label="Bookings">{provider.valid_bookings.toLocaleString()} valid <small className="table-subcopy">{provider.completed_bookings.toLocaleString()} completed</small></td><td data-label="Platform revenue">{formatMoney(provider.platform_revenue)}</td><td data-label="Rating">{provider.review_count ? <span className="provider-rating"><MdiIcon path={mdiStarOutline} /> {provider.average_rating.toFixed(1)} <small>({provider.review_count})</small></span> : <small className="table-muted">No reviews</small>}</td></tr>)}</tbody></table></div><TablePagination itemLabel={isCoordinatorCategory ? 'coordinators' : 'providers'} page={providerPagination.page} totalItems={detail.providers.length} totalPages={providerPagination.totalPages} onPageChange={setProviderPage} /></> : <EmptyState title={isCoordinatorCategory ? 'No active coordinator profiles' : 'No providers in this scope'} copy={isCoordinatorCategory ? 'Active Event Organizer coordinators will appear here.' : 'Providers with services in this category will appear here.'} />}</section>

      <section><header><div><span className="eyebrow">{isCoordinatorCategory ? 'COORDINATOR PROFILES' : 'SERVICES'}</span><h3>{isCoordinatorCategory ? 'Event Organizer availability' : 'Category services'}</h3></div><small>Top {detail.services.length} by valid bookings</small></header>{detail.services.length ? <><div className="table-scroll"><table className="data-table category-detail-table"><thead><tr><th>{isCoordinatorCategory ? 'Coordination' : 'Service'}</th><th>{isCoordinatorCategory ? 'Coordinator' : 'Provider'}</th><th>Status</th><th>Bookings</th><th>Platform revenue</th></tr></thead><tbody>{servicePagination.rows.map((service) => <tr key={service.id}><td data-label={isCoordinatorCategory ? 'Coordination' : 'Service'}><strong>{service.name}</strong>{service.base_price != null && <small className="table-subcopy">From {formatMoney(service.base_price)}</small>}</td><td data-label={isCoordinatorCategory ? 'Coordinator' : 'Provider'}>{isCoordinatorCategory ? <span className="table-link">{service.provider_name}</span> : <Link className="table-link" href={`/dashboard/providers?provider=${encodeURIComponent(service.provider_id)}`}>{service.provider_name}</Link>}</td><td data-label="Status"><StatusBadge value={service.status} /></td><td data-label="Bookings">{service.valid_bookings.toLocaleString()} valid <small className="table-subcopy">{service.completed_bookings.toLocaleString()} completed</small></td><td data-label="Platform revenue">{formatMoney(service.platform_revenue)}</td></tr>)}</tbody></table></div><TablePagination itemLabel={isCoordinatorCategory ? 'coordinator profiles' : 'services'} page={servicePagination.page} totalItems={detail.services.length} totalPages={servicePagination.totalPages} onPageChange={setServicePage} /></> : <EmptyState title={isCoordinatorCategory ? 'No coordinator profiles in this scope' : 'No services in this category'} copy={isCoordinatorCategory ? 'Active Event Organizer coordinators will appear here.' : 'Service listings for this configured category will appear here.'} />}</section>
    </div>
  </section>
}

function MetricCard({ label, value, copy }: { label: string; value: string; copy: string }) {
  return <article><span>{label}</span><strong>{value}</strong><small>{copy}</small></article>
}

function categoryIcon(iconName: string | null, categoryName: string) {
  const source = `${iconName || ''} ${categoryName}`.toLowerCase()
  if (source.includes('venue') || source.includes('estate') || source.includes('map')) return mdiMapMarkerOutline
  if (source.includes('cater') || source.includes('utensil') || source.includes('food')) return mdiSilverwareForkKnife
  if (source.includes('photo') || source.includes('video') || source.includes('camera')) return mdiCameraOutline
  if (source.includes('flor') || source.includes('flower')) return mdiFlowerOutline
  if (source.includes('attire') || source.includes('gown') || source.includes('shirt')) return mdiTshirtCrewOutline
  if (source.includes('organizer') || source.includes('coordinator') || source.includes('clipboard')) return mdiClipboardTextOutline
  if (source.includes('sound') || source.includes('light') || source.includes('music')) return mdiMusicNoteOutline
  if (source.includes('host') || source.includes('emcee') || source.includes('mic')) return mdiMicrophoneOutline
  if (source.includes('cake')) return mdiCakeVariantOutline
  if (source.includes('makeup') || source.includes('beauty') || source.includes('palette')) return mdiPaletteOutline
  if (source.includes('event')) return mdiAccountTieOutline
  return mdiFormatListBulletedType
}

function dateRangeFromQuery(value: string | null): DateRange {
  return value === 'day' || value === '3days' || value === 'week' || value === 'month' ? value : 'month'
}
function isCategoryPerformance(value: unknown): value is CategoryPerformance {
  if (!value || typeof value !== 'object') return false
  const row = value as Partial<CategoryPerformance>
  return Boolean(row.range && Array.isArray(row.categories))
}
function isCategoryDetail(value: unknown): value is CategoryDetail {
  if (!value || typeof value !== 'object') return false
  const row = value as Partial<CategoryDetail>
  return Boolean(row.range && row.category && Array.isArray(row.booking_activity) && Array.isArray(row.providers) && Array.isArray(row.services))
}

function isEventOrganizerAnalytics(value: unknown): value is CategoryDetail {
  return isCategoryDetail(value)
}
