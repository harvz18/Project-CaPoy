-- Safe PayMongo merchant-account fallback routing.
--
-- A payment attempt is permanently pinned to the account that created its
-- Checkout Session.  The Edge Function may move a still-uncreated attempt
-- from primary to fallback only after a definitive primary authorization
-- failure.  It must never move an attempt that has a Checkout Session.

begin;

alter table public.paymongo_payment_attempts
  add column if not exists processor_account text;

update public.paymongo_payment_attempts
set processor_account = coalesce(nullif(metadata ->> 'processorAccount', ''), 'primary')
where processor_account is null;

alter table public.paymongo_payment_attempts
  alter column processor_account set default 'primary',
  alter column processor_account set not null;

alter table public.paymongo_payment_attempts
  drop constraint if exists paymongo_payment_attempts_processor_account_check;
alter table public.paymongo_payment_attempts
  add constraint paymongo_payment_attempts_processor_account_check
  check (processor_account in ('primary', 'fallback'));

alter table public.paymongo_webhook_events
  add column if not exists processor_account text not null default 'primary'
  check (processor_account in ('primary', 'fallback'));

create or replace function public.get_paymongo_checkout_processor_v16(target_attempt_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  route_value text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Server-only checkout routing is required.' using errcode = '42501';
  end if;

  select attempt.processor_account into route_value
  from public.paymongo_payment_attempts attempt
  where attempt.id = target_attempt_id;

  if route_value is null then
    raise exception 'Checkout attempt is no longer available.' using errcode = 'P0002';
  end if;
  return route_value;
end;
$$;

create or replace function public.set_paymongo_checkout_processor_v16(
  target_attempt_id uuid,
  target_processor_account text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  route_value text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Server-only checkout routing is required.' using errcode = '42501';
  end if;
  if target_processor_account not in ('primary', 'fallback') then
    raise exception 'Unknown PayMongo processor account.' using errcode = '22023';
  end if;

  update public.paymongo_payment_attempts attempt
  set processor_account = target_processor_account,
      metadata = coalesce(attempt.metadata, '{}'::jsonb) || jsonb_build_object(
        'processorAccount', target_processor_account,
        'processorRoutedAt', now()
      ),
      updated_at = now()
  where attempt.id = target_attempt_id
    and attempt.status = 'creating_checkout'
    and attempt.paymongo_checkout_session_id is null
  returning attempt.processor_account into route_value;

  if route_value is null then
    raise exception 'Checkout route can no longer be changed.' using errcode = 'P0002';
  end if;
  return route_value;
end;
$$;

create or replace function public.process_paymongo_checkout_webhook_v17(
  external_event_id_value text,
  event_type_value text,
  is_livemode boolean,
  external_checkout_session_id text,
  external_payment_id text,
  paid_amount_centavos bigint,
  paid_currency text,
  processor_account_value text,
  webhook_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  webhook_row public.paymongo_webhook_events%rowtype;
  attempt_row public.paymongo_payment_attempts%rowtype;
  expected_livemode boolean;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Server-only webhook processing is required.' using errcode = '42501';
  end if;
  if nullif(trim(external_event_id_value), '') is null then
    raise exception 'Webhook event id is required.' using errcode = '22023';
  end if;
  if processor_account_value not in ('primary', 'fallback') then
    raise exception 'Unknown PayMongo processor account.' using errcode = '22023';
  end if;

  insert into public.paymongo_webhook_events (
    external_event_id, event_type, livemode, checkout_session_id, processor_account,
    signature_verified, processing_status, payload
  ) values (
    trim(external_event_id_value), coalesce(nullif(trim(event_type_value), ''), 'unknown'), is_livemode,
    nullif(trim(external_checkout_session_id), ''), processor_account_value,
    true, 'received', webhook_payload
  ) on conflict (external_event_id) do nothing returning * into webhook_row;
  if webhook_row.id is null then
    return jsonb_build_object('duplicate', true, 'processed', false);
  end if;

  if event_type_value <> 'checkout_session.payment.paid' then
    update public.paymongo_webhook_events set processing_status = 'ignored', processed_at = now()
    where id = webhook_row.id;
    return jsonb_build_object('ignored', true, 'processed', false);
  end if;

  select * into attempt_row from public.paymongo_payment_attempts attempt
  where attempt.paymongo_checkout_session_id = external_checkout_session_id for update;
  if attempt_row.id is null then
    update public.paymongo_webhook_events set processing_status = 'failed', processing_error = 'Unknown checkout session', processed_at = now()
    where id = webhook_row.id;
    raise exception 'Unknown PayMongo checkout session.' using errcode = 'P0002';
  end if;
  if attempt_row.processor_account <> processor_account_value then
    update public.paymongo_webhook_events set processing_status = 'failed', processing_error = 'Processor account mismatch', processed_at = now()
    where id = webhook_row.id;
    raise exception 'PayMongo webhook was signed by the wrong merchant account.' using errcode = '22023';
  end if;

  expected_livemode := attempt_row.environment = 'live';
  if is_livemode is distinct from expected_livemode
    or paid_currency <> attempt_row.currency
    or paid_amount_centavos <> attempt_row.amount_centavos
    or nullif(trim(external_payment_id), '') is null
  then
    update public.paymongo_webhook_events set processing_status = 'failed', processing_error = 'Payment verification mismatch', processed_at = now()
    where id = webhook_row.id;
    raise exception 'PayMongo webhook did not match the expected checkout.' using errcode = '22023';
  end if;

  if attempt_row.status = 'verified' then
    update public.paymongo_webhook_events set processing_status = 'duplicate', processed_at = now() where id = webhook_row.id;
    return jsonb_build_object('duplicate', true, 'processed', false);
  end if;
  if attempt_row.status <> 'checkout_created' then
    raise exception 'Checkout attempt is not payable.' using errcode = '22023';
  end if;

  update public.payments payment
  set status = 'verified', provider = 'eWallet', provider_reference = trim(external_payment_id),
      paid_at = coalesce(payment.paid_at, now()), verified_at = now(),
      metadata = coalesce(payment.metadata, '{}'::jsonb) || jsonb_build_object(
        'paymongoCheckoutSessionId', attempt_row.paymongo_checkout_session_id,
        'paymongoPaymentId', trim(external_payment_id),
        'paymongoProcessorAccount', processor_account_value,
        'paymongoVerifiedAt', now(), 'settlementVerificationSource', 'paymongo_webhook'
      ), updated_at = now()
  where payment.id in (
    select item.payment_id from public.paymongo_payment_attempt_items item where item.attempt_id = attempt_row.id
  ) and payment.status in ('pending', 'processing');

  update public.paymongo_payment_attempts
  set status = 'verified', paymongo_payment_id = trim(external_payment_id), verified_at = now(), updated_at = now()
  where id = attempt_row.id;
  update public.paymongo_webhook_events set processing_status = 'processed', processed_at = now() where id = webhook_row.id;
  return jsonb_build_object('processed', true, 'attemptId', attempt_row.id, 'processorAccount', processor_account_value);
exception when others then
  if webhook_row.id is not null then
    update public.paymongo_webhook_events set processing_status = 'failed', processing_error = left(sqlerrm, 500), processed_at = now()
    where id = webhook_row.id and processing_status = 'received';
  end if;
  raise;
end;
$$;

revoke all on function public.get_paymongo_checkout_processor_v16(uuid) from public, anon, authenticated;
revoke all on function public.set_paymongo_checkout_processor_v16(uuid, text) from public, anon, authenticated;
revoke all on function public.process_paymongo_checkout_webhook_v17(text, text, boolean, text, text, bigint, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.get_paymongo_checkout_processor_v16(uuid) to service_role;
grant execute on function public.set_paymongo_checkout_processor_v16(uuid, text) to service_role;
grant execute on function public.process_paymongo_checkout_webhook_v17(text, text, boolean, text, text, bigint, text, text, jsonb) to service_role;

comment on column public.paymongo_payment_attempts.processor_account is
  'The PayMongo merchant account pinned to the checkout attempt. Never switch after a Checkout Session exists.';

commit;
