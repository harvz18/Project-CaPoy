-- Post-defense Phase 4: invite the client to leave feedback only when an event
-- newly reaches its completed state. Historical completed events are left
-- untouched to avoid sending surprise notifications during deployment.
begin;

create or replace function public.enqueue_client_event_feedback_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status::text = 'completed' and old.status::text is distinct from 'completed'
    and not exists (
      select 1 from public.event_feedback feedback where feedback.event_id = new.id
    ) then
    insert into public.notifications (user_id, title, body, resource_type, resource_id)
    values (
      new.client_id,
      'Share your event experience',
      'Your event is complete. You can now leave feedback for its completed services.',
      'event_feedback',
      new.id
    );
  end if;
  return new;
end;
$$;

drop trigger if exists zzz_enqueue_client_event_feedback_invitation on public.events;
create trigger zzz_enqueue_client_event_feedback_invitation
  after update of status on public.events
  for each row execute function public.enqueue_client_event_feedback_invitation();

revoke all on function public.enqueue_client_event_feedback_invitation() from public, anon, authenticated;

commit;
