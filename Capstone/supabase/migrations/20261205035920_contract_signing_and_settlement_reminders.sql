-- Post-defense Phase 2: booking-specific contract acceptance and direct-settlement
-- reminders. This is additive: it does not rewrite existing bookings, contracts,
-- payments, or receipts.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('booking-contract-agreements', 'booking-contract-agreements', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

create table if not exists public.booking_contract_agreements (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete restrict,
  provider_id uuid not null references public.provider_profiles(id) on delete restrict,
  client_id uuid not null references public.profiles(id) on delete restrict,
  contract_version_id uuid not null references public.provider_contract_versions(id) on delete restrict,
  contract_object_path text not null,
  signer_name text not null check (char_length(trim(signer_name)) between 2 and 160),
  signature_representation text not null check (signature_representation = 'typed_name'),
  consent_text text not null,
  signed_at timestamptz not null default now(),
  signature_certificate_path text not null unique,
  audit_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  check (jsonb_typeof(audit_metadata) = 'object')
);

create index if not exists booking_contract_agreements_client_idx
  on public.booking_contract_agreements (client_id, signed_at desc);
create index if not exists booking_contract_agreements_provider_idx
  on public.booking_contract_agreements (provider_id, signed_at desc);

alter table public.booking_contract_agreements enable row level security;
revoke all on public.booking_contract_agreements from public, anon, authenticated;

drop policy if exists "Clients upload signed agreement certificates" on storage.objects;
create policy "Clients upload signed agreement certificates" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'booking-contract-agreements'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Agreement participants read signed certificates" on storage.objects;
create policy "Agreement participants read signed certificates" on storage.objects
  for select to authenticated using (
    bucket_id = 'booking-contract-agreements'
    and exists (
      select 1
      from public.booking_contract_agreements agreement
      join public.provider_profiles provider on provider.id = agreement.provider_id
      where agreement.signature_certificate_path = storage.objects.name
        and (agreement.client_id = auth.uid() or provider.user_id = auth.uid()
          or public.has_permission('remittance.view'))
    )
  );

drop policy if exists "Booking participants read applicable provider contracts" on storage.objects;
create policy "Booking participants read applicable provider contracts" on storage.objects
  for select to authenticated using (
    bucket_id = 'provider-contracts'
    and exists (
      select 1
      from public.provider_contract_versions contract
      join public.bookings booking on booking.provider_id = contract.provider_id
      left join public.booking_contract_agreements agreement
        on agreement.booking_id = booking.id and agreement.contract_version_id = contract.id
      join public.provider_profiles provider on provider.id = booking.provider_id
      where contract.object_path = storage.objects.name
        and (
          booking.client_id = auth.uid()
          or provider.user_id = auth.uid()
          or public.has_permission('remittance.view')
        )
        and (contract.is_active or agreement.id is not null)
    )
  );

create or replace function public.get_my_booking_contract(target_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  booking_row public.bookings%rowtype;
  provider_user_id uuid;
  active_contract public.provider_contract_versions%rowtype;
  agreement_row public.booking_contract_agreements%rowtype;
  summary_row record;
begin
  select booking.* into booking_row
  from public.bookings booking
  where booking.id = target_booking_id
  for share of booking;

  select provider.user_id into provider_user_id
  from public.provider_profiles provider
  where provider.id = booking_row.provider_id;

  if booking_row.id is null or auth.uid() is null
    or (auth.uid() <> booking_row.client_id and auth.uid() <> provider_user_id
      and not public.has_permission('remittance.view')) then
    raise exception 'Booking contract not found.' using errcode = '42501';
  end if;

  select
    coalesce(nullif(trim(event.name), ''), 'Event') as event_name,
    event.event_date,
    booking.requested_time,
    coalesce(nullif(trim(service.name), ''), 'Service') as service_name,
    coalesce(nullif(trim(provider.business_name), ''), 'Service provider') as provider_name
  into summary_row
  from public.bookings booking
  join public.events event on event.id = booking.event_id
  join public.services service on service.id = booking.service_id
  join public.provider_profiles provider on provider.id = booking.provider_id
  where booking.id = booking_row.id;

  select * into agreement_row from public.booking_contract_agreements agreement
  where agreement.booking_id = booking_row.id;
  if agreement_row.id is not null then
    select * into active_contract from public.provider_contract_versions contract
    where contract.id = agreement_row.contract_version_id;
    return jsonb_build_object(
      'bookingId', booking_row.id, 'providerId', booking_row.provider_id,
      'contractRequired', true, 'signed', true,
      'contractVersionId', active_contract.id, 'filename', active_contract.filename,
      'contractObjectPath', agreement_row.contract_object_path,
      'signedAt', agreement_row.signed_at, 'signerName', agreement_row.signer_name,
      'signatureCertificatePath', agreement_row.signature_certificate_path,
      'eventName', summary_row.event_name, 'eventDate', summary_row.event_date,
      'requestedTime', summary_row.requested_time, 'serviceName', summary_row.service_name,
      'providerName', summary_row.provider_name
    );
  end if;

  select * into active_contract from public.provider_contract_versions contract
  where contract.provider_id = booking_row.provider_id and contract.is_active
  order by contract.created_at desc, contract.id desc limit 1;

  return jsonb_build_object(
    'bookingId', booking_row.id, 'providerId', booking_row.provider_id,
    'contractRequired', active_contract.id is not null, 'signed', false,
    'contractVersionId', active_contract.id, 'filename', active_contract.filename,
    'contractObjectPath', active_contract.object_path, 'createdAt', active_contract.created_at,
    'eventName', summary_row.event_name, 'eventDate', summary_row.event_date,
    'requestedTime', summary_row.requested_time, 'serviceName', summary_row.service_name,
    'providerName', summary_row.provider_name
  );
end;
$$;

create or replace function public.sign_my_booking_contract(
  target_booking_id uuid,
  expected_contract_version_id uuid,
  signed_name text,
  signature_certificate_object_path text,
  consent_accepted boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  booking_row public.bookings%rowtype;
  contract_row public.provider_contract_versions%rowtype;
  agreement_row public.booking_contract_agreements%rowtype;
  certificate_metadata jsonb;
begin
  select * into booking_row from public.bookings booking
  where booking.id = target_booking_id and booking.client_id = auth.uid()
  for update;
  if booking_row.id is null then
    raise exception 'Booking contract not found.' using errcode = '42501';
  end if;
  if booking_row.status::text in ('rejected', 'cancelled', 'expired', 'completed') then
    raise exception 'This booking can no longer accept a contract.' using errcode = '42501';
  end if;
  if not consent_accepted or char_length(trim(coalesce(signed_name, ''))) not between 2 and 160 then
    raise exception 'Enter your name and explicitly agree to the provider contract.' using errcode = '22023';
  end if;

  select * into agreement_row from public.booking_contract_agreements agreement
  where agreement.booking_id = booking_row.id;
  if agreement_row.id is not null then
    return jsonb_build_object('id', agreement_row.id, 'alreadySigned', true, 'signedAt', agreement_row.signed_at);
  end if;

  select * into contract_row from public.provider_contract_versions contract
  where contract.id = expected_contract_version_id
    and contract.provider_id = booking_row.provider_id
    and contract.is_active
  for share;
  if contract_row.id is null then
    raise exception 'The provider contract changed. Review the current version before signing.' using errcode = 'P0001';
  end if;

  select object.metadata into certificate_metadata
  from storage.objects object
  where object.bucket_id = 'booking-contract-agreements'
    and object.name = signature_certificate_object_path
    and object.owner_id = auth.uid()::text;
  if certificate_metadata is null
    or split_part(signature_certificate_object_path, '/', 1) <> auth.uid()::text
    or split_part(signature_certificate_object_path, '/', 2) <> booking_row.id::text then
    raise exception 'The signed agreement certificate could not be verified.' using errcode = '42501';
  end if;

  insert into public.booking_contract_agreements (
    booking_id, provider_id, client_id, contract_version_id, contract_object_path,
    signer_name, signature_representation, consent_text, signature_certificate_path,
    audit_metadata
  ) values (
    booking_row.id, booking_row.provider_id, booking_row.client_id, contract_row.id, contract_row.object_path,
    trim(signed_name), 'typed_name',
    'I reviewed the provider contract and electronically agree to its terms for this booking.',
    signature_certificate_object_path,
    jsonb_build_object('certificateMetadata', certificate_metadata, 'contractFilename', contract_row.filename)
  ) returning * into agreement_row;

  insert into public.notifications (user_id, title, body, resource_type, resource_id)
  select recipient.user_id, 'Booking contract signed',
    'The client signed the provider contract for this booking. The signed certificate and retained contract version are available.',
    'booking_contract', booking_row.id
  from (values (booking_row.client_id), (
    (select provider.user_id from public.provider_profiles provider where provider.id = booking_row.provider_id)
  )) as recipient(user_id);

  return jsonb_build_object('id', agreement_row.id, 'alreadySigned', false, 'signedAt', agreement_row.signed_at);
end;
$$;

create or replace function public.assert_booking_contract_requirement_signed(target_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.bookings booking
    where booking.id = target_booking_id
      and exists (
        select 1 from public.provider_contract_versions contract
        where contract.provider_id = booking.provider_id and contract.is_active
      )
      and not exists (
        select 1 from public.booking_contract_agreements agreement
        where agreement.booking_id = booking.id and agreement.provider_id = booking.provider_id
      )
  ) then
    raise exception 'The client must sign the active provider contract before this booking can be confirmed or paid.' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.assert_my_event_provider_contracts_signed(target_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  booking_row record;
begin
  if auth.uid() is null or not exists (
    select 1 from public.events event where event.id = target_event_id and event.client_id = auth.uid()
  ) then
    raise exception 'Event not found.' using errcode = '42501';
  end if;
  for booking_row in
    select booking.id from public.bookings booking
    where booking.event_id = target_event_id
      and booking.status::text not in ('rejected', 'cancelled', 'expired', 'completed')
  loop
    perform public.assert_booking_contract_requirement_signed(booking_row.id);
  end loop;
end;
$$;

-- Add the contract gate to the authoritative booking decision and payment
-- entry points without replacing their existing financial logic.
do $$
declare
  function_signature text;
  function_oid regprocedure;
  function_sql text;
  patched_sql text;
begin
  foreach function_signature in array array[
    'public.initiate_my_event_payment_v14(uuid,text,text,boolean)',
    'public.prepare_my_paymongo_checkout_v16(uuid,text,boolean,text)'
  ] loop
    function_oid := to_regprocedure(function_signature);
    if function_oid is null then raise exception 'Expected payment function % does not exist.', function_signature; end if;
    select pg_get_functiondef(function_oid) into function_sql;
    if position('assert_my_event_provider_contracts_signed' in function_sql) = 0 then
      patched_sql := regexp_replace(function_sql,
        E'(if event_row\\.id is null then[[:space:]]+raise exception ''Event not found\\.'' using errcode = ''42501'';[[:space:]]+end if;)',
        E'\\1\n  perform public.assert_my_event_provider_contracts_signed(event_row.id);');
      if patched_sql = function_sql then raise exception 'Could not add the booking-contract check to %.', function_signature; end if;
      execute patched_sql;
    end if;
  end loop;

  function_oid := to_regprocedure('public.respond_to_provider_booking(uuid,boolean,text)');
  if function_oid is null then raise exception 'Expected provider booking response function does not exist.'; end if;
  select pg_get_functiondef(function_oid) into function_sql;
  if position('assert_booking_contract_requirement_signed' in function_sql) = 0 then
    patched_sql := regexp_replace(function_sql,
      E'(if booking_row\\.status <> ''requested'' then[[:space:]]+raise exception ''This booking request can no longer be answered\\.'';[[:space:]]+end if;)',
      E'\\1\n  if accept_booking then perform public.assert_booking_contract_requirement_signed(booking_row.id); end if;');
    if patched_sql = function_sql then raise exception 'Could not add the booking-contract check to provider acceptance.'; end if;
    execute patched_sql;
  end if;
end;
$$;

alter table public.provider_reminder_deliveries
  drop constraint if exists provider_reminder_deliveries_reminder_type_check;
alter table public.provider_reminder_deliveries
  add constraint provider_reminder_deliveries_reminder_type_check
  check (reminder_type in ('booking_request', 'event_schedule', 'provider_task', 'settlement_reminder'));

create or replace function public.run_phase2_daily_settlement_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  manila_today date := (now() at time zone 'Asia/Manila')::date;
  candidate record;
  delivery_id uuid;
  created_notification_id uuid;
  delivered_count integer := 0;
begin
  for candidate in
    select booking.id as booking_id, booking.client_id, provider.user_id as provider_user_id,
      event.event_date, service.name as service_name, balance.remaining_balance
    from public.bookings booking
    join public.events event on event.id = booking.event_id and event.status <> 'cancelled'
    join public.provider_profiles provider on provider.id = booking.provider_id
    join public.services service on service.id = booking.service_id
    cross join lateral public.get_provider_booking_completion_balance(booking.id) balance
    where booking.status::text = 'confirmed'
      and event.event_date <= manila_today
      and coalesce(balance.remaining_balance, 0) > 0
  loop
    delivery_id := null;
    insert into public.provider_reminder_deliveries (recipient_id, reminder_key, reminder_type, local_date)
    values (
      candidate.client_id,
      'settlement:client:' || candidate.booking_id::text || ':' || manila_today::text,
      'settlement_reminder', manila_today
    ) on conflict (reminder_key) do nothing returning id into delivery_id;
    if delivery_id is not null then
      insert into public.notifications (user_id, title, body, resource_type, resource_id)
      values (candidate.client_id, 'Remaining provider balance is due',
        format('%s still has a direct provider balance of PHP %s. This is not a verified gateway payment.',
          coalesce(candidate.service_name, 'Your booked service'),
          to_char(round(candidate.remaining_balance, 2), 'FM999,999,999,990.00')),
        'booking', candidate.booking_id)
      returning id into created_notification_id;
      update public.provider_reminder_deliveries set notification_id = created_notification_id where id = delivery_id;
      delivered_count := delivered_count + 1;
    end if;

    delivery_id := null;
    insert into public.provider_reminder_deliveries (recipient_id, reminder_key, reminder_type, local_date)
    values (
      candidate.provider_user_id,
      'settlement:provider:' || candidate.booking_id::text || ':' || manila_today::text,
      'settlement_reminder', manila_today
    ) on conflict (reminder_key) do nothing returning id into delivery_id;
    if delivery_id is not null then
      insert into public.notifications (user_id, title, body, resource_type, resource_id)
      values (candidate.provider_user_id, 'Direct settlement follow-up',
        format('%s has an unresolved direct balance of PHP %s. Record it only after you receive payment.',
          coalesce(candidate.service_name, 'A booked service'),
          to_char(round(candidate.remaining_balance, 2), 'FM999,999,999,990.00')),
        'booking', candidate.booking_id)
      returning id into created_notification_id;
      update public.provider_reminder_deliveries set notification_id = created_notification_id where id = delivery_id;
      delivered_count := delivered_count + 1;
    end if;
  end loop;
  return delivered_count;
end;
$$;

revoke all on function public.get_my_booking_contract(uuid) from public, anon;
revoke all on function public.sign_my_booking_contract(uuid, uuid, text, text, boolean) from public, anon;
revoke all on function public.assert_booking_contract_requirement_signed(uuid) from public, anon, authenticated;
revoke all on function public.assert_my_event_provider_contracts_signed(uuid) from public, anon, authenticated;
revoke all on function public.run_phase2_daily_settlement_reminders() from public, anon, authenticated;
grant execute on function public.get_my_booking_contract(uuid) to authenticated;
grant execute on function public.sign_my_booking_contract(uuid, uuid, text, text, boolean) to authenticated;
grant execute on function public.run_phase2_daily_settlement_reminders() to service_role;

select cron.unschedule(jobid) from cron.job
where jobname = 'multivent-phase2-daily-settlement-reminders';
select cron.schedule(
  'multivent-phase2-daily-settlement-reminders',
  '10 0 * * *',
  $job$select public.run_phase2_daily_settlement_reminders();$job$
);

commit;
