-- Post-defense Phase 3: retain the existing eligibility/budget calculations,
-- but make recommendation ties rating-first and reproducible.
begin;

create or replace function public.list_public_service_decision_signals()
returns table (
  service_id uuid,
  average_rating numeric,
  review_count bigint,
  booking_count bigint,
  category_rank bigint,
  is_most_booked boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with review_rollup as (
    select review.service_id,
      round(avg(review.rating)::numeric, 2) as average_rating,
      count(*)::bigint as review_count
    from public.reviews review
    group by review.service_id
  ), booking_rollup as (
    select booking.service_id, count(distinct booking.id)::bigint as booking_count
    from public.bookings booking
    where booking.status::text in ('paid', 'confirmed', 'completed')
    group by booking.service_id
  ), eligible as (
    select service.id as service_id, service.category_id,
      coalesce(review.average_rating, 0)::numeric as average_rating,
      coalesce(review.review_count, 0)::bigint as review_count,
      coalesce(booking.booking_count, 0)::bigint as booking_count
    from public.services service
    join public.service_categories category on category.id = service.category_id and category.is_active = true
    join public.provider_profiles provider on provider.id = service.provider_id
    join public.profiles owner on owner.id = provider.user_id and owner.account_status in ('active', 'verified')
    left join review_rollup review on review.service_id = service.id
    left join booking_rollup booking on booking.service_id = service.id
    where service.status = 'active' and service.is_available = true
  ), ranked as (
    select eligible.*,
      dense_rank() over (
        partition by eligible.category_id
        order by eligible.average_rating desc, eligible.review_count desc,
          eligible.booking_count desc, eligible.service_id
      )::bigint as category_rank
    from eligible
  )
  select ranked.service_id, ranked.average_rating, ranked.review_count,
    ranked.booking_count, ranked.category_rank,
    ranked.booking_count > 0 and ranked.category_rank = 1 as is_most_booked
  from ranked
  where auth.uid() is not null
  order by ranked.category_id, ranked.category_rank, ranked.service_id;
$$;

create or replace function public.list_my_budget_aware_service_recommendations_phase9(
  target_event_id uuid default null
)
returns table (
  item_id text,
  service_id uuid,
  category_key text,
  category_budget numeric,
  calculated_amount numeric,
  is_within_budget boolean,
  guest_requirement_met boolean,
  availability_status text,
  is_recommended boolean,
  recommendation_reason text,
  pricing_basis text,
  recommended_option_id text,
  recommended_option_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  with recommendations as (
    select * from public.list_my_budget_aware_service_recommendations(target_event_id)
  ), review_rollup as (
    select review.service_id,
      round(avg(review.rating)::numeric, 2) as average_rating,
      count(*)::bigint as review_count
    from public.reviews review
    group by review.service_id
  ), ranked as (
    select recommendation.*, coalesce(review.average_rating, 0)::numeric as average_rating,
      coalesce(review.review_count, 0)::bigint as review_count
    from recommendations recommendation
    left join review_rollup review on review.service_id = recommendation.service_id
  )
  select item_id, service_id, category_key, category_budget, calculated_amount,
    is_within_budget, guest_requirement_met, availability_status, is_recommended,
    recommendation_reason, pricing_basis, recommended_option_id, recommended_option_name
  from ranked
  order by is_recommended desc, is_within_budget desc,
    (availability_status = 'available') desc,
    average_rating desc, review_count desc,
    calculated_amount nulls last, item_id;
$$;

revoke all on function public.list_public_service_decision_signals() from public, anon;
grant execute on function public.list_public_service_decision_signals() to authenticated;
revoke all on function public.list_my_budget_aware_service_recommendations_phase9(uuid) from public, anon;
grant execute on function public.list_my_budget_aware_service_recommendations_phase9(uuid) to authenticated;

comment on function public.list_public_service_decision_signals() is
  'Eligible active services ranked within category by average rating, review count, booking count, then service ID.';
comment on function public.list_my_budget_aware_service_recommendations_phase9(uuid) is
  'Event recommendations retain budget and availability eligibility first, then rank eligible services by average rating, review count, price, and stable ID.';

commit;
