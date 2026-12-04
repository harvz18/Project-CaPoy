-- Account-scoped, all-time provider review participation and sentiment.
begin;

create or replace function public.get_my_provider_review_performance()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Sign in to view review performance.' using errcode = '42501';
  end if;

  with owned_providers as (
    select id from public.provider_profiles where user_id = auth.uid()
  ), eligible_bookings as (
    select booking.id, booking.client_id
    from public.bookings booking
    join owned_providers provider on provider.id = booking.provider_id
    join public.events event on event.id = booking.event_id
    where booking.status = 'completed' and event.status = 'completed'
  ), provider_reviews as (
    select review.id, review.booking_id, review.reviewer_id, review.rating,
      review.comment, review.created_at, review.analysis_status, review.sentiment_label,
      coalesce(service.name, 'Service') as service_name
    from public.reviews review
    join owned_providers provider on provider.id = review.provider_id
    left join public.services service on service.id = review.service_id
  ), totals as (
    select count(*)::integer as review_count,
      avg(rating)::numeric as average_rating,
      count(*) filter (where analysis_status = 'processed' and sentiment_label = 'positive' and nullif(btrim(comment), '') is not null)::integer as positive_count,
      count(*) filter (where analysis_status = 'processed' and sentiment_label = 'negative' and nullif(btrim(comment), '') is not null)::integer as negative_count
    from provider_reviews
  ), participants as (
    select (select count(distinct client_id)::integer from eligible_bookings) as eligible_count,
      (select count(distinct booking.client_id)::integer
       from eligible_bookings booking join provider_reviews review
         on review.booking_id = booking.id and review.reviewer_id = booking.client_id) as submitted_count
  ), recent as (
    select id, rating, comment, created_at, service_name
    from provider_reviews order by created_at desc, id desc limit 20
  )
  select jsonb_build_object(
    'review_count', totals.review_count,
    'average_rating', totals.average_rating,
    'positive_count', totals.positive_count,
    'negative_count', totals.negative_count,
    'eligible_count', participants.eligible_count,
    'submitted_count', participants.submitted_count,
    'recent_reviews', coalesce((select jsonb_agg(to_jsonb(recent) order by recent.created_at desc, recent.id desc) from recent), '[]'::jsonb)
  ) into result from totals cross join participants;
  return result;
end;
$$;

revoke all on function public.get_my_provider_review_performance() from public, anon;
grant execute on function public.get_my_provider_review_performance() to authenticated;
commit;
