-- Provider-owned follow-ups linked to an existing provider booking.
begin;
create table if not exists public.provider_management_tasks (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles(id) on delete restrict,
  event_id uuid not null references public.events(id) on delete restrict,
  event_name text not null,
  title text not null check (length(trim(title)) between 1 and 240),
  due_date date not null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists provider_management_tasks_list_idx
  on public.provider_management_tasks (provider_id, completed_at, due_date, id);
alter table public.provider_management_tasks enable row level security;
revoke all on public.provider_management_tasks from public, anon, authenticated;
grant select on public.provider_management_tasks to authenticated;
create policy "Providers read their management tasks" on public.provider_management_tasks
  for select to authenticated using (exists (
    select 1 from public.provider_profiles provider
    where provider.id = provider_management_tasks.provider_id and provider.user_id = auth.uid()
  ));

create or replace function public.create_my_provider_task(target_event_id uuid, task_title text, task_due_date date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  provider_value uuid;
  event_name_value text;
  task_id uuid;
begin
  if auth.uid() is null or task_due_date is null or length(trim(coalesce(task_title, ''))) not between 1 and 240 then
    raise exception 'Enter a task and a valid due date.' using errcode = '22023';
  end if;
  select provider.id, event.name into provider_value, event_name_value
  from public.bookings booking
  join public.provider_profiles provider on provider.id = booking.provider_id
  join public.events event on event.id = booking.event_id
  where booking.event_id = target_event_id and provider.user_id = auth.uid()
  order by booking.created_at, booking.id limit 1;
  if provider_value is null then
    raise exception 'Choose an event with one of your bookings.' using errcode = '42501';
  end if;
  insert into public.provider_management_tasks(provider_id, event_id, event_name, title, due_date)
  values (provider_value, target_event_id, coalesce(nullif(trim(event_name_value), ''), 'Event'), trim(task_title), task_due_date)
  returning id into task_id;
  return task_id;
end;
$$;

create or replace function public.set_my_provider_task_completed(target_task_id uuid, completed boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or completed is null then
    raise exception 'Unable to update this task.' using errcode = '42501';
  end if;
  update public.provider_management_tasks task
  set completed_at = case when completed then coalesce(task.completed_at, now()) else null end,
      updated_at = now()
  where task.id = target_task_id and exists (
    select 1 from public.provider_profiles provider
    where provider.id = task.provider_id and provider.user_id = auth.uid()
  );
  if not found then raise exception 'Task not found.' using errcode = '42501'; end if;
end;
$$;
revoke all on function public.create_my_provider_task(uuid, text, date) from public, anon;
revoke all on function public.set_my_provider_task_completed(uuid, boolean) from public, anon;
grant execute on function public.create_my_provider_task(uuid, text, date) to authenticated;
grant execute on function public.set_my_provider_task_completed(uuid, boolean) to authenticated;
commit;
