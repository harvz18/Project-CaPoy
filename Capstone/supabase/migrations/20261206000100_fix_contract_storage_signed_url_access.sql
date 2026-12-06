-- Restore signed-URL access for contract owners and booking participants.
-- The previous storage policies queried an RLS-protected agreement table directly,
-- causing Storage to reject an otherwise-authorized URL request before its OR
-- policy could allow the provider's own document.
begin;

create or replace function public.can_read_provider_contract_object(target_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.provider_contract_versions contract
    join public.provider_profiles provider on provider.id = contract.provider_id
    where contract.object_path = target_path
      and (
        contract.owner_id = auth.uid()
        or public.has_permission('remittance.view')
        or exists (
          select 1
          from public.bookings booking
          left join public.booking_contract_agreements agreement
            on agreement.booking_id = booking.id
            and agreement.contract_version_id = contract.id
          where booking.provider_id = contract.provider_id
            and booking.client_id = auth.uid()
            and (contract.is_active or agreement.id is not null)
        )
      )
  );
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
    where agreement.signature_certificate_path = target_path
      and (
        agreement.client_id = auth.uid()
        or provider.user_id = auth.uid()
        or public.has_permission('remittance.view')
      )
  );
$$;

revoke all on function public.can_read_provider_contract_object(text) from public, anon;
revoke all on function public.can_read_booking_contract_agreement_object(text) from public, anon;
grant execute on function public.can_read_provider_contract_object(text) to authenticated;
grant execute on function public.can_read_booking_contract_agreement_object(text) to authenticated;

drop policy if exists "Booking participants read applicable provider contracts" on storage.objects;
create policy "Booking participants read applicable provider contracts" on storage.objects
  for select to authenticated using (
    bucket_id = 'provider-contracts'
    and public.can_read_provider_contract_object(name)
  );

drop policy if exists "Agreement participants read signed certificates" on storage.objects;
create policy "Agreement participants read signed certificates" on storage.objects
  for select to authenticated using (
    bucket_id = 'booking-contract-agreements'
    and public.can_read_booking_contract_agreement_object(name)
  );

commit;
