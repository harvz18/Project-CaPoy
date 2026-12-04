-- Client receipts are read-only projections of a verified checkout and its
-- immutable payment records. No payment, booking, or ledger row is changed.
begin;

create or replace function public.get_my_verified_payment_receipt(target_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  attempt_row public.paymongo_payment_attempts%rowtype;
  item_count integer;
  invalid_count integer;
  total_paid numeric;
  service_total numeric;
  fee_total numeric;
  charge_total numeric;
  remaining_total numeric;
  receipt_items jsonb;
begin
  if auth.uid() is null or not exists (
    select 1 from public.events event
    where event.id = target_event_id and event.client_id = auth.uid()
  ) then
    raise exception 'Event not found.' using errcode = '42501';
  end if;

  select * into attempt_row
  from public.paymongo_payment_attempts attempt
  where attempt.event_id = target_event_id and attempt.client_id = auth.uid()
    and attempt.status = 'verified' and attempt.verified_at is not null
    and nullif(attempt.paymongo_payment_id, '') is not null
  order by attempt.verified_at desc, attempt.id desc
  limit 1;
  if attempt_row.id is null then
    raise exception 'No verified payment receipt is available for this event.';
  end if;

  select count(*),
    count(*) filter (where payment.status::text <> 'verified'
      or payment.payer_id is distinct from attempt_row.client_id
      or payment.event_id is distinct from attempt_row.event_id
      or payment.service_subtotal is null or payment.platform_fee_amount is null
      or payment.client_total is null or payment.amount is null
      or payment.amount < 0 or payment.client_total < payment.amount
      or round(payment.service_subtotal + payment.platform_fee_amount, 2) <> round(payment.client_total, 2)),
    coalesce(sum(payment.amount), 0), coalesce(sum(payment.service_subtotal), 0),
    coalesce(sum(payment.platform_fee_amount), 0), coalesce(sum(payment.client_total), 0),
    coalesce(sum(payment.client_total - payment.amount), 0),
    coalesce(jsonb_agg(jsonb_build_object(
      'id', payment.id,
      'name', coalesce(quote_item.value ->> 'name', case when payment.booking_id is null then 'Event coordination' else 'Booked service' end),
      'serviceSubtotal', payment.service_subtotal,
      'platformFee', payment.platform_fee_amount,
      'totalCharge', payment.client_total,
      'amountPaid', payment.amount,
      'remainingBalance', payment.client_total - payment.amount
    ) order by payment.created_at, payment.id), '[]'::jsonb)
  into item_count, invalid_count, total_paid, service_total, fee_total, charge_total, remaining_total, receipt_items
  from public.paymongo_payment_attempt_items item
  join public.payments payment on payment.id = item.payment_id
  left join lateral (
    select entry.value
    from jsonb_array_elements(case
      when jsonb_typeof(attempt_row.metadata -> 'quote' -> 'items') = 'array'
      then attempt_row.metadata -> 'quote' -> 'items' else '[]'::jsonb end) entry
    where (payment.booking_id is not null and entry.value ->> 'id' = payment.booking_id::text)
      or (payment.booking_id is null and entry.value ->> 'paymentScope' = 'coordinator_service')
    limit 1
  ) quote_item on true
  where item.attempt_id = attempt_row.id;

  if item_count = 0 or invalid_count > 0 or round(total_paid, 2) <> round(attempt_row.amount, 2)
    or round(attempt_row.amount * 100) <> attempt_row.amount_centavos then
    raise exception 'The verified payment records could not be reconciled.';
  end if;

  return jsonb_build_object(
    'paymentId', attempt_row.paymongo_payment_id,
    'verifiedAt', attempt_row.verified_at,
    'eventName', coalesce(attempt_row.metadata ->> 'eventName', 'Event'),
    'currency', attempt_row.currency,
    'environment', attempt_row.environment,
    'paymentType', attempt_row.payment_type,
    'items', receipt_items,
    'serviceSubtotal', service_total,
    'platformFee', fee_total,
    'totalCharge', charge_total,
    'amountPaid', total_paid,
    'remainingBalance', remaining_total
  );
end;
$$;

revoke all on function public.get_my_verified_payment_receipt(uuid) from public, anon;
grant execute on function public.get_my_verified_payment_receipt(uuid) to authenticated;
commit;
