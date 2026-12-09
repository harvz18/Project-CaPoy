-- Creates one idempotent, historical test booking for QA of the completed
-- booking, verified receipt, retained contract, and countersigned certificate
-- journeys. It deliberately uses the existing test client and provider only.
begin;

-- This is a deliberately historical, completed QA record. The normal lead-time
-- guards remain active for every user flow; they are disabled only inside this
-- transaction while the fixed historical record is inserted, then restored.
alter table public.bookings disable trigger zz_enforce_minimum_event_booking_lead_on_booking;
alter table public.payments disable trigger zz_enforce_minimum_event_booking_lead_on_initial_payment;
alter table public.events disable trigger zz_enforce_minimum_event_booking_lead_on_event;

do $$
declare
  target_event_id constant uuid := 'e72d9239-e87d-4f98-ad9e-722420260120';
  target_booking_id constant uuid := 'b4a0e555-1e01-4c1f-82de-202601200001';
  target_payment_id constant uuid := 'd941f9a5-5d5d-4ee1-8c99-202601200001';
  target_attempt_id constant uuid := 'a211e5a4-79a2-4f11-b031-202601200001';
  certificate_path constant text := '4c7b4652-91d5-451b-b445-4a78551b7ec0/b4a0e555-1e01-4c1f-82de-202601200001/jeolee-wedding-countersigned-agreement.pdf';
  client_row public.profiles%rowtype;
  provider_row public.provider_profiles%rowtype;
  service_row public.services%rowtype;
  contract_row public.provider_contract_versions%rowtype;
  payment_amount numeric(12,2);
begin
  select * into client_row
  from public.profiles
  where lower(email) = 'kiddoshaolin@gmail.com'
  limit 1;
  if client_row.id is null then
    raise exception 'JeoLee Wedding seed requires the Shaolin C test client.';
  end if;

  select provider.* into provider_row
  from public.provider_profiles provider
  join public.profiles owner on owner.id = provider.user_id
  where lower(owner.email) = 'p3@mv.org'
  limit 1;
  if provider_row.id is null then
    raise exception 'JeoLee Wedding seed requires the LumenFrame test provider.';
  end if;

  select * into service_row
  from public.services
  where provider_id = provider_row.id
    and name = 'LumenFrame Cinematic Film Coverage'
    and status = 'active'
  limit 1;
  if service_row.id is null then
    raise exception 'JeoLee Wedding seed requires LumenFrame Cinematic Film Coverage.';
  end if;

  select * into contract_row
  from public.provider_contract_versions
  where provider_id = provider_row.id and is_active
  order by created_at desc, id desc
  limit 1;
  if contract_row.id is null then
    raise exception 'JeoLee Wedding seed requires an active LumenFrame provider contract.';
  end if;
  if not exists (
    select 1 from storage.objects
    where bucket_id = 'provider-contracts' and name = contract_row.object_path
  ) then
    raise exception 'The active LumenFrame provider contract file is missing from storage.';
  end if;
  if not exists (
    select 1 from storage.objects
    where bucket_id = 'booking-contract-agreements' and name = certificate_path
  ) then
    raise exception 'The JeoLee Wedding signed-agreement certificate must be uploaded before this seed is applied.';
  end if;

  insert into public.events (
    id, client_id, name, event_type, event_date, event_time, timezone,
    venue, location, guest_count, total_budget, status, notes, created_at, updated_at
  ) values (
    target_event_id, client_row.id, 'JeoLee Wedding', 'wedding',
    date '2026-01-20', time '10:00', 'Asia/Manila',
    'LumenFrame Test Venue', 'Bacolod City, Negros Occidental', 80, 80000,
    'planning', 'Historical QA booking with a verified payment and countersigned provider contract.',
    timestamptz '2025-12-01 01:00:00+00', timestamptz '2026-01-21 04:00:00+00'
  ) on conflict (id) do update set
    name = excluded.name,
    event_type = excluded.event_type,
    event_date = excluded.event_date,
    event_time = excluded.event_time,
    timezone = excluded.timezone,
    venue = excluded.venue,
    location = excluded.location,
    guest_count = excluded.guest_count,
    total_budget = excluded.total_budget,
    status = excluded.status,
    notes = excluded.notes,
    updated_at = excluded.updated_at;

  insert into public.bookings (
    id, event_id, client_id, provider_id, service_id, requested_date, requested_time,
    amount, provider_amount, commission_rate, commission_amount, commission_model,
    financial_terms_version, initial_payment_rate, provider_initial_rate, status,
    client_notes, provider_notes, completion_payment_status, completion_payment_updated_at,
    created_at, updated_at
  ) values (
    target_booking_id, target_event_id, client_row.id, provider_row.id, service_row.id,
    date '2026-01-20', time '10:00', 44100, 42000, 0.05, 2100, 'added_to_customer',
    'phase5-v1', 0.35, 0.30, 'confirmed',
    'Completed QA booking for receipt and contract printing.',
    'Provider completed the booked cinematic film coverage.', 'fully_confirmed',
    timestamptz '2026-01-21 04:00:00+00', timestamptz '2025-12-01 01:00:00+00',
    timestamptz '2026-01-21 04:00:00+00'
  ) on conflict (id) do update set
    event_id = excluded.event_id,
    client_id = excluded.client_id,
    provider_id = excluded.provider_id,
    service_id = excluded.service_id,
    requested_date = excluded.requested_date,
    requested_time = excluded.requested_time,
    amount = excluded.amount,
    provider_amount = excluded.provider_amount,
    commission_rate = excluded.commission_rate,
    commission_amount = excluded.commission_amount,
    commission_model = excluded.commission_model,
    financial_terms_version = excluded.financial_terms_version,
    initial_payment_rate = excluded.initial_payment_rate,
    provider_initial_rate = excluded.provider_initial_rate,
    status = excluded.status,
    client_notes = excluded.client_notes,
    provider_notes = excluded.provider_notes,
    completion_payment_status = excluded.completion_payment_status,
    completion_payment_updated_at = excluded.completion_payment_updated_at,
    updated_at = excluded.updated_at;

  insert into public.booking_contract_agreements (
    booking_id, provider_id, client_id, contract_version_id, contract_object_path,
    signer_name, signature_representation, consent_text, signature_certificate_path,
    client_signature_strokes, provider_signer_name, provider_signature_representation,
    provider_consent_text, provider_signature_strokes, provider_signature_certificate_path,
    signed_at, provider_signed_at, audit_metadata, created_at
  ) values (
    target_booking_id, provider_row.id, client_row.id, contract_row.id, contract_row.object_path,
    'Shaolin C', 'drawn_signature',
    'I reviewed the provider contract and electronically agree to its terms for this booking.',
    certificate_path,
    '[[{"x":0.09,"y":0.58},{"x":0.24,"y":0.36},{"x":0.43,"y":0.62},{"x":0.66,"y":0.41}]]'::jsonb,
    coalesce(nullif(trim(provider_row.business_name), ''), 'LumenFrame Demo Studio'), 'drawn_signature',
    'I reviewed this booking contract and electronically agree to provide the booked service.',
    '[[{"x":0.11,"y":0.60},{"x":0.32,"y":0.39},{"x":0.49,"y":0.64},{"x":0.78,"y":0.43}]]'::jsonb,
    certificate_path, timestamptz '2026-01-05 01:30:00+00', timestamptz '2026-01-05 02:00:00+00',
    jsonb_build_object(
      'seed', 'jeolee_wedding_completed_qa',
      'contractFilename', contract_row.filename,
      'providerCertificateMetadata', jsonb_build_object('source', 'seeded_printable_certificate')
    ), timestamptz '2026-01-05 01:30:00+00'
  ) on conflict (booking_id) do update set
    provider_id = excluded.provider_id,
    client_id = excluded.client_id,
    contract_version_id = excluded.contract_version_id,
    contract_object_path = excluded.contract_object_path,
    signer_name = excluded.signer_name,
    signature_representation = excluded.signature_representation,
    consent_text = excluded.consent_text,
    signature_certificate_path = excluded.signature_certificate_path,
    client_signature_strokes = excluded.client_signature_strokes,
    provider_signer_name = excluded.provider_signer_name,
    provider_signature_representation = excluded.provider_signature_representation,
    provider_consent_text = excluded.provider_consent_text,
    provider_signature_strokes = excluded.provider_signature_strokes,
    provider_signature_certificate_path = excluded.provider_signature_certificate_path,
    signed_at = excluded.signed_at,
    provider_signed_at = excluded.provider_signed_at,
    audit_metadata = excluded.audit_metadata;

  perform set_config('app.v14_payment_verification_authorized', 'true', true);
  insert into public.payments (
    id, booking_id, event_id, payer_id, amount, currency, provider, provider_reference,
    status, paid_at, verified_at, metadata
  ) values (
    target_payment_id, target_booking_id, target_event_id, client_row.id, 14700, 'PHP', 'eWallet',
    'qa-paymongo-jeolee-wedding-20260105', 'verified',
    timestamptz '2026-01-05 02:15:00+00', timestamptz '2026-01-05 02:16:00+00',
    jsonb_build_object(
      'bookingFlowVersion', 'v14-phase4',
      'eventName', 'JeoLee Wedding',
      'paymentType', 'deposit',
      'termsAccepted', true,
      'seed', 'jeolee_wedding_completed_qa'
    )
  ) on conflict (id) do nothing;

  select amount into payment_amount from public.payments where id = target_payment_id;
  if payment_amount is null or payment_amount <= 0 then
    raise exception 'JeoLee Wedding seed could not create its verified payment.';
  end if;

  insert into public.paymongo_payment_attempts (
    id, event_id, client_id, payment_type, checkout_reference, amount, amount_centavos,
    currency, environment, status, paymongo_payment_id, metadata, created_at, updated_at, verified_at
  ) values (
    target_attempt_id, target_event_id, client_row.id, 'deposit',
    'mv-v16-jeolee-wedding-20260105', payment_amount, round(payment_amount * 100)::bigint,
    'PHP', 'test', 'verified', 'pay_test_jeolee_wedding_20260105',
    jsonb_build_object(
      'eventName', 'JeoLee Wedding',
      'termsAccepted', true,
      'seed', 'jeolee_wedding_completed_qa',
      'quote', jsonb_build_object('items', jsonb_build_array(jsonb_build_object(
        'id', target_booking_id::text,
        'name', service_row.name,
        'paymentScope', 'provider_service'
      )))
    ),
    timestamptz '2026-01-05 02:10:00+00', timestamptz '2026-01-05 02:16:00+00', timestamptz '2026-01-05 02:16:00+00'
  ) on conflict (id) do nothing;

  insert into public.paymongo_payment_attempt_items (attempt_id, payment_id, created_at)
  values (target_attempt_id, target_payment_id, timestamptz '2026-01-05 02:16:00+00')
  on conflict (attempt_id, payment_id) do nothing;

  insert into public.provider_external_payment_confirmations (
    booking_id, event_id, provider_id, amount, source, confirmation_status, request_key,
    notes, confirmed_at, confirmed_by, created_at
  ) values (
    target_booking_id, target_event_id, provider_row.id, 29400,
    'provider_confirmed_external', 'provider_confirmed_unverified',
    'jeolee-wedding-remaining-payment-20260121',
    'Historical QA record: provider confirmed the remaining balance was paid directly.',
    timestamptz '2026-01-21 04:00:00+00', provider_row.user_id, timestamptz '2026-01-21 04:00:00+00'
  ) on conflict (booking_id, provider_id, request_key) do nothing;

  update public.bookings
  set status = 'completed', completion_payment_status = 'fully_confirmed',
      completion_payment_updated_at = timestamptz '2026-01-21 04:00:00+00',
      updated_at = timestamptz '2026-01-21 04:00:00+00'
  where id = target_booking_id;
  update public.events
  set status = 'completed', updated_at = timestamptz '2026-01-21 04:00:00+00'
  where id = target_event_id;
end;
$$;

alter table public.payments enable trigger zz_enforce_minimum_event_booking_lead_on_initial_payment;
alter table public.bookings enable trigger zz_enforce_minimum_event_booking_lead_on_booking;
alter table public.events enable trigger zz_enforce_minimum_event_booking_lead_on_event;

commit;
