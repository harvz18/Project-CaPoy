-- Capture a visible client signature and an accepting provider's counterpart
-- signature for the same immutable booking-contract version.
begin;

alter table public.booking_contract_agreements
  add column if not exists client_signature_strokes jsonb not null default '[]'::jsonb,
  add column if not exists provider_signer_name text,
  add column if not exists provider_signature_representation text,
  add column if not exists provider_consent_text text,
  add column if not exists provider_signature_strokes jsonb,
  add column if not exists provider_signature_certificate_path text unique,
  add column if not exists provider_signed_at timestamptz;

alter table public.booking_contract_agreements
  drop constraint if exists booking_contract_agreements_signature_representation_check;
alter table public.booking_contract_agreements
  add constraint booking_contract_agreements_signature_representation_check
  check (signature_representation in ('typed_name', 'drawn_signature'));
alter table public.booking_contract_agreements
  add constraint booking_contract_agreements_client_signature_strokes_object_check
  check (jsonb_typeof(client_signature_strokes) = 'array');
alter table public.booking_contract_agreements
  add constraint booking_contract_agreements_provider_signature_representation_check
  check (provider_signature_representation is null or provider_signature_representation = 'drawn_signature');
alter table public.booking_contract_agreements
  add constraint booking_contract_agreements_provider_signature_strokes_object_check
  check (provider_signature_strokes is null or jsonb_typeof(provider_signature_strokes) = 'array');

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
      'clientSignatureStrokes', agreement_row.client_signature_strokes,
      'providerSigned', agreement_row.provider_signed_at is not null,
      'providerSignedAt', agreement_row.provider_signed_at,
      'providerSignerName', agreement_row.provider_signer_name,
      'providerSignatureStrokes', agreement_row.provider_signature_strokes,
      'providerSignatureCertificatePath', agreement_row.provider_signature_certificate_path,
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
    'providerSigned', false,
    'eventName', summary_row.event_name, 'eventDate', summary_row.event_date,
    'requestedTime', summary_row.requested_time, 'serviceName', summary_row.service_name,
    'providerName', summary_row.provider_name
  );
end;
$$;

create or replace function public.sign_my_booking_contract_v2(
  target_booking_id uuid,
  expected_contract_version_id uuid,
  signed_name text,
  signature_certificate_object_path text,
  drawn_signature_strokes jsonb,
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
  if booking_row.id is null then raise exception 'Booking contract not found.' using errcode = '42501'; end if;
  if booking_row.status::text in ('rejected', 'cancelled', 'expired', 'completed') then
    raise exception 'This booking can no longer accept a contract.' using errcode = '42501';
  end if;
  if not consent_accepted or char_length(trim(coalesce(signed_name, ''))) not between 2 and 160
    or jsonb_typeof(drawn_signature_strokes) <> 'array' or jsonb_array_length(drawn_signature_strokes) = 0 then
    raise exception 'Draw your signature, enter your name, and explicitly agree to the provider contract.' using errcode = '22023';
  end if;

  select * into agreement_row from public.booking_contract_agreements agreement where agreement.booking_id = booking_row.id;
  if agreement_row.id is not null then
    return jsonb_build_object('id', agreement_row.id, 'alreadySigned', true, 'signedAt', agreement_row.signed_at);
  end if;

  select * into contract_row from public.provider_contract_versions contract
  where contract.id = expected_contract_version_id and contract.provider_id = booking_row.provider_id and contract.is_active
  for share;
  if contract_row.id is null then raise exception 'The provider contract changed. Review the current version before signing.' using errcode = 'P0001'; end if;

  select object.metadata into certificate_metadata from storage.objects object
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
    client_signature_strokes, audit_metadata
  ) values (
    booking_row.id, booking_row.provider_id, booking_row.client_id, contract_row.id, contract_row.object_path,
    trim(signed_name), 'drawn_signature',
    'I reviewed the provider contract and electronically agree to its terms for this booking.',
    signature_certificate_object_path, drawn_signature_strokes,
    jsonb_build_object('certificateMetadata', certificate_metadata, 'contractFilename', contract_row.filename)
  ) returning * into agreement_row;

  insert into public.notifications (user_id, title, body, resource_type, resource_id)
  select recipient.user_id, 'Booking contract signed',
    'The client signed the provider contract for this booking. The provider can now review and countersign it when accepting the request.',
    'booking_contract', booking_row.id
  from (values (booking_row.client_id), ((select provider.user_id from public.provider_profiles provider where provider.id = booking_row.provider_id))) as recipient(user_id);

  return jsonb_build_object('id', agreement_row.id, 'alreadySigned', false, 'signedAt', agreement_row.signed_at);
end;
$$;

create or replace function public.countersign_and_accept_my_booking_contract_v2(
  target_booking_id uuid,
  signed_name text,
  drawn_signature_strokes jsonb,
  signature_certificate_object_path text,
  response_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  booking_row public.bookings%rowtype;
  agreement_row public.booking_contract_agreements%rowtype;
  certificate_metadata jsonb;
  acceptance jsonb;
begin
  select booking.* into booking_row from public.bookings booking
  join public.provider_profiles provider on provider.id = booking.provider_id
  where booking.id = target_booking_id and provider.user_id = auth.uid()
  for update of booking;
  if booking_row.id is null or booking_row.status <> 'requested' then
    raise exception 'This booking request can no longer be accepted.' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(signed_name, ''))) not between 2 and 160
    or jsonb_typeof(drawn_signature_strokes) <> 'array' or jsonb_array_length(drawn_signature_strokes) = 0 then
    raise exception 'Draw your signature and enter your name before accepting this booking.' using errcode = '22023';
  end if;
  if char_length(coalesce(response_note, '')) > 2000 then
    raise exception 'The response note cannot exceed 2,000 characters.' using errcode = '22023';
  end if;

  select * into agreement_row from public.booking_contract_agreements agreement
  where agreement.booking_id = booking_row.id for update;
  if agreement_row.id is null then
    raise exception 'The client must sign the active provider contract before this booking can be accepted.' using errcode = '42501';
  end if;
  if agreement_row.provider_signed_at is not null then
    raise exception 'This booking contract has already been countersigned.' using errcode = 'P0001';
  end if;

  select object.metadata into certificate_metadata from storage.objects object
  where object.bucket_id = 'booking-contract-agreements'
    and object.name = signature_certificate_object_path
    and object.owner_id = auth.uid()::text;
  if certificate_metadata is null
    or split_part(signature_certificate_object_path, '/', 1) <> auth.uid()::text
    or split_part(signature_certificate_object_path, '/', 2) <> booking_row.id::text then
    raise exception 'The countersigned agreement certificate could not be verified.' using errcode = '42501';
  end if;

  update public.booking_contract_agreements agreement
  set provider_signer_name = trim(signed_name),
      provider_signature_representation = 'drawn_signature',
      provider_consent_text = 'I reviewed this booking contract and electronically agree to provide the booked service.',
      provider_signature_strokes = drawn_signature_strokes,
      provider_signature_certificate_path = signature_certificate_object_path,
      provider_signed_at = now(),
      audit_metadata = agreement.audit_metadata || jsonb_build_object('providerCertificateMetadata', certificate_metadata)
  where agreement.id = agreement_row.id;

  select public.respond_to_provider_booking(target_booking_id, true, response_note) into acceptance;
  return acceptance || jsonb_build_object('countersigned', true);
end;
$$;

create or replace function public.can_read_booking_contract_agreement_object(target_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.booking_contract_agreements agreement
    join public.provider_profiles provider on provider.id = agreement.provider_id
    where (agreement.signature_certificate_path = target_path or agreement.provider_signature_certificate_path = target_path)
      and (agreement.client_id = auth.uid() or provider.user_id = auth.uid() or public.has_permission('remittance.view'))
  );
$$;

revoke all on function public.sign_my_booking_contract_v2(uuid, uuid, text, text, jsonb, boolean) from public, anon;
revoke all on function public.countersign_and_accept_my_booking_contract_v2(uuid, text, jsonb, text, text) from public, anon;
revoke all on function public.get_my_booking_contract(uuid) from public, anon;
revoke all on function public.can_read_booking_contract_agreement_object(text) from public, anon;
grant execute on function public.sign_my_booking_contract_v2(uuid, uuid, text, text, jsonb, boolean) to authenticated;
grant execute on function public.countersign_and_accept_my_booking_contract_v2(uuid, text, jsonb, text, text) to authenticated;
grant execute on function public.get_my_booking_contract(uuid) to authenticated;
grant execute on function public.can_read_booking_contract_agreement_object(text) to authenticated;

commit;
