-- Phase 1: booking-management completion.
-- Additive only: existing bookings, tasks, notifications, and payment flows are preserved.
begin;

alter table public.provider_management_tasks
  add column if not exists booking_id uuid references public.bookings(id) on delete restrict,
  add column if not exists due_at timestamptz,
  add column if not exists contact_follow_up boolean not null default false;

create index if not exists provider_management_tasks_due_at_idx
  on public.provider_management_tasks (provider_id, completed_at, due_at, id);

-- A versioned task API keeps the existing date-only RPC available to already
-- released clients while new clients can record a precise Manila due time.
create or replace function public.create_my_provider_task_v2(
  target_event_id uuid,
  task_title text,
  task_due_at timestamptz,
  is_contact_follow_up boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  provider_value uuid;
  booking_value uuid;
  event_name_value text;
  task_id uuid;
begin
  if auth.uid() is null
    or task_due_at is null
    or length(trim(coalesce(task_title, ''))) not between 1 and 240 then
    raise exception 'Enter a task and a valid due date and time.' using errcode = '22023';
  end if;

  select provider.id, booking.id, event.name
    into provider_value, booking_value, event_name_value
  from public.bookings booking
  join public.provider_profiles provider on provider.id = booking.provider_id
  join public.events event on event.id = booking.event_id
  where booking.event_id = target_event_id
    and provider.user_id = auth.uid()
    and booking.status::text not in ('rejected', 'cancelled', 'expired')
  order by booking.created_at, booking.id
  limit 1;

  if provider_value is null then
    raise exception 'Choose an active event with one of your bookings.' using errcode = '42501';
  end if;

  insert into public.provider_management_tasks (
    provider_id, booking_id, event_id, event_name, title, due_date, due_at, contact_follow_up
  ) values (
    provider_value,
    booking_value,
    target_event_id,
    coalesce(nullif(trim(event_name_value), ''), 'Event'),
    trim(task_title),
    (task_due_at at time zone 'Asia/Manila')::date,
    task_due_at,
    coalesce(is_contact_follow_up, false)
  ) returning id into task_id;

  return task_id;
end;
$$;

revoke all on function public.create_my_provider_task_v2(uuid, text, timestamptz, boolean) from public, anon;
grant execute on function public.create_my_provider_task_v2(uuid, text, timestamptz, boolean) to authenticated;

-- Providers receive only their own requests, reservations, and scheduled
-- services. The selected date uses the event's configured date, falling back
-- to the request date for an incomplete event plan.
create or replace function public.get_my_provider_booking_calendar(
  window_start date,
  window_end date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  provider_value uuid;
  payload jsonb;
begin
  if auth.uid() is null
    or window_start is null
    or window_end is null
    or window_end < window_start
    or window_end > window_start + 93 then
    raise exception 'Choose a calendar range of up to 94 days.' using errcode = '22023';
  end if;

  select provider.id into provider_value
  from public.provider_profiles provider
  where provider.user_id = auth.uid()
  order by provider.created_at, provider.id
  limit 1;

  if provider_value is null then
    raise exception 'Provider profile not found.' using errcode = '42501';
  end if;

  with visible_bookings as (
    select
      coalesce(event.event_date, booking.requested_date) as local_date,
      booking.id as booking_id,
      booking.event_id,
      coalesce(nullif(trim(event.name), ''), 'Event') as event_name,
      coalesce(event.event_time, booking.requested_time) as event_time,
      booking.status::text as status,
      service.name as service_name
    from public.bookings booking
    join public.events event on event.id = booking.event_id
    join public.services service on service.id = booking.service_id
    where booking.provider_id = provider_value
      and booking.status::text not in ('rejected', 'cancelled', 'expired')
      and coalesce(event.event_date, booking.requested_date) between window_start and window_end
  ), days as (
    select local_date,
      jsonb_agg(jsonb_build_object(
        'bookingId', booking_id,
        'eventId', event_id,
        'eventName', event_name,
        'eventTime', event_time,
        'status', status,
        'serviceName', service_name
      ) order by event_time nulls last, event_name, booking_id) as bookings
    from visible_bookings
    group by local_date
  )
  select jsonb_build_object(
    'timezone', 'Asia/Manila',
    'startDate', window_start,
    'endDate', window_end,
    'days', coalesce(jsonb_agg(jsonb_build_object('date', local_date, 'bookings', bookings) order by local_date), '[]'::jsonb)
  ) into payload
  from days;

  return payload;
end;
$$;

revoke all on function public.get_my_provider_booking_calendar(date, date) from public, anon;
grant execute on function public.get_my_provider_booking_calendar(date, date) to authenticated;

-- Reminder rows are server-only delivery evidence. The unique recipient/key
-- pair prevents repeated job executions from creating duplicate alerts.
create table if not exists public.provider_reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete restrict,
  reminder_key text not null unique,
  reminder_type text not null check (reminder_type in ('booking_request', 'event_schedule', 'provider_task')),
  local_date date not null,
  notification_id uuid references public.notifications(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists provider_reminder_deliveries_recipient_date_idx
  on public.provider_reminder_deliveries (recipient_id, local_date desc);

alter table public.provider_reminder_deliveries enable row level security;
revoke all on public.provider_reminder_deliveries from public, anon, authenticated;

create or replace function public.run_phase1_daily_provider_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  manila_today date := (now() at time zone 'Asia/Manila')::date;
  candidate record;
  delivery_id uuid;
  notification_value uuid;
  delivered_count integer := 0;
begin
  for candidate in
    with candidates as (
      select provider.user_id as recipient_id,
        'booking_request:' || booking.id::text || ':' || manila_today::text as reminder_key,
        'booking_request'::text as reminder_type,
        booking.id as resource_id,
        'Booking request needs your response'::text as title,
        left(coalesce(service.name, 'A service') || ' for ' || coalesce(nullif(trim(event.name), ''), 'an event') || ' is still pending.', 500) as body
      from public.bookings booking
      join public.provider_profiles provider on provider.id = booking.provider_id
      join public.events event on event.id = booking.event_id
      join public.services service on service.id = booking.service_id
      where booking.status::text = 'requested'

      union all

      select provider.user_id,
        'event_schedule:' || booking.id::text || ':' || event.event_date::text,
        'event_schedule',
        booking.id,
        case when event.event_date = manila_today then 'Your event is today' else 'Upcoming event reminder' end,
        left(coalesce(service.name, 'A service') || ' for ' || coalesce(nullif(trim(event.name), ''), 'an event') || ' is scheduled for ' || event.event_date::text || '.', 500)
      from public.bookings booking
      join public.provider_profiles provider on provider.id = booking.provider_id
      join public.events event on event.id = booking.event_id
      join public.services service on service.id = booking.service_id
      where booking.status::text = 'confirmed'
        and event.event_date in (manila_today, manila_today + 1)

      union all

      select provider.user_id,
        'provider_task:' || task.id::text || ':' || manila_today::text,
        'provider_task',
        task.id,
        case when task.contact_follow_up then 'Supplier follow-up is due' else 'Provider task is due' end,
        left(task.title || ' for ' || task.event_name || ' is due ' || task.due_date::text || '.', 500)
      from public.provider_management_tasks task
      join public.provider_profiles provider on provider.id = task.provider_id
      where task.completed_at is null
        and task.due_date <= manila_today
    )
    select distinct on (reminder_key) *
    from candidates
    order by reminder_key
  loop
    delivery_id := null;
    insert into public.provider_reminder_deliveries (recipient_id, reminder_key, reminder_type, local_date)
    values (candidate.recipient_id, candidate.reminder_key, candidate.reminder_type, manila_today)
    on conflict (reminder_key) do nothing
    returning id into delivery_id;

    if delivery_id is null then
      continue;
    end if;

    insert into public.notifications (user_id, title, body, resource_type, resource_id)
    values (candidate.recipient_id, candidate.title, candidate.body, candidate.reminder_type, candidate.resource_id)
    returning id into notification_value;

    update public.provider_reminder_deliveries
      set notification_id = notification_value
      where id = delivery_id;
    delivered_count := delivered_count + 1;
  end loop;

  return delivered_count;
end;
$$;

revoke all on function public.run_phase1_daily_provider_reminders() from public, anon, authenticated;
grant execute on function public.run_phase1_daily_provider_reminders() to service_role;

-- 08:00 Asia/Manila is 00:00 UTC year-round. Rescheduling is idempotent by
-- job name and reminder-delivery key.
select cron.unschedule(jobid)
from cron.job
where jobname = 'multivent-phase1-daily-provider-reminders';

select cron.schedule(
  'multivent-phase1-daily-provider-reminders',
  '0 0 * * *',
  $job$select public.run_phase1_daily_provider_reminders();$job$
);

commit;
