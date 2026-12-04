-- Surface and enforce provider verification for coordinator-curated packages.
begin;

create or replace function public.get_coordinator_package_service_options()
returns table (service_id uuid, service_name text, category_name text, provider_name text,
  provider_status text, account_status text, service_status text, is_available boolean,
  base_price numeric, pricing_unit text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles profile where profile.id = auth.uid()
      and profile.account_status = 'active' and (profile.default_role = 'event_coordinator' or exists (
        select 1 from public.user_roles ur join public.roles role on role.id = ur.role_id
        where ur.user_id = profile.id and role.name = 'event_coordinator'
      ))
  ) then raise exception 'An active Event Coordinator account is required.' using errcode = '42501'; end if;
  return query select service.id, service.name, coalesce(category.name, 'Service'), provider.business_name,
    provider.verification_status::text, owner.account_status::text, service.status::text, service.is_available,
    service.base_price, coalesce(service.pricing_unit, 'event')::text
  from public.services service
  join public.provider_profiles provider on provider.id = service.provider_id
  join public.profiles owner on owner.id = provider.user_id
  left join public.service_categories category on category.id = service.category_id
  where service.status = 'active' or exists (
    select 1 from public.coordinator_package_items item join public.coordinator_packages package on package.id = item.package_id
    where item.service_id = service.id and package.coordinator_id = auth.uid()
  )
  order by provider.business_name, service.name, service.id;
end;
$$;

create or replace function public.coordinator_package_verification_blockers(target_service_ids uuid[])
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(format('%s: provider verification is %s', coalesce(service.name, 'Selected service'),
    coalesce(provider.verification_status::text, 'unavailable')) order by service.name), '{}'::text[])
  from (select distinct unnest(coalesce(target_service_ids, '{}'::uuid[])) as id) requested
  left join public.services service on service.id = requested.id
  left join public.provider_profiles provider on provider.id = service.provider_id
  where provider.id is null or provider.verification_status::text not in ('active', 'verified');
$$;
revoke all on function public.coordinator_package_verification_blockers(uuid[]) from public, anon, authenticated;

-- Keep the existing server validation and atomic save; add the verification gate.
alter function public.save_my_coordinator_package(uuid, text, text, text, text, uuid[]) rename to save_my_coordinator_package_before_verification;
revoke all on function public.save_my_coordinator_package_before_verification(uuid, text, text, text, text, uuid[]) from public, anon, authenticated;
create function public.save_my_coordinator_package(target_package_id uuid, package_name text, package_description text,
  package_event_type text, package_status text, target_service_ids uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare blockers text[];
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles profile where profile.id = auth.uid() and profile.account_status = 'active'
      and (profile.default_role = 'event_coordinator' or exists (
        select 1 from public.user_roles ur join public.roles role on role.id = ur.role_id
        where ur.user_id = profile.id and role.name = 'event_coordinator'
      ))
  ) then raise exception 'An active Event Coordinator account is required.' using errcode = '42501'; end if;
  if target_package_id is not null and not exists (
    select 1 from public.coordinator_packages package where package.id = target_package_id and package.coordinator_id = auth.uid()
  ) then raise exception 'Coordinator package not found.' using errcode = '42501'; end if;
  if package_status = 'active' then
    blockers := public.coordinator_package_verification_blockers(target_service_ids);
    if cardinality(blockers) > 0 then raise exception 'Cannot publish. %', array_to_string(blockers, '; '); end if;
  end if;
  return public.save_my_coordinator_package_before_verification(target_package_id, package_name, package_description,
    package_event_type, package_status, target_service_ids);
end;
$$;

alter function public.set_my_coordinator_package_status(uuid, text) rename to set_my_coordinator_package_status_before_verification;
revoke all on function public.set_my_coordinator_package_status_before_verification(uuid, text) from public, anon, authenticated;
create function public.set_my_coordinator_package_status(target_package_id uuid, target_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare blockers text[];
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles profile where profile.id = auth.uid() and profile.account_status = 'active'
      and (profile.default_role = 'event_coordinator' or exists (
        select 1 from public.user_roles ur join public.roles role on role.id = ur.role_id
        where ur.user_id = profile.id and role.name = 'event_coordinator'
      ))
  ) then raise exception 'An active Event Coordinator account is required.' using errcode = '42501'; end if;
  if not exists (select 1 from public.coordinator_packages package where package.id = target_package_id and package.coordinator_id = auth.uid()) then
    raise exception 'Coordinator package not found.' using errcode = '42501';
  end if;
  if target_status = 'active' then
    select public.coordinator_package_verification_blockers(array_agg(item.service_id)) into blockers
    from public.coordinator_package_items item where item.package_id = target_package_id;
    if cardinality(blockers) > 0 then raise exception 'Cannot publish. %', array_to_string(blockers, '; '); end if;
  end if;
  perform public.set_my_coordinator_package_status_before_verification(target_package_id, target_status);
end;
$$;

create or replace function public.deactivate_coordinator_packages_for_unverified_provider()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.verification_status::text not in ('active', 'verified') then
    update public.coordinator_packages package set status = 'inactive', updated_at = now()
    where package.status = 'active' and exists (
      select 1 from public.coordinator_package_items item join public.services service on service.id = item.service_id
      where item.package_id = package.id and service.provider_id = new.id
    );
  end if;
  return new;
end;
$$;
revoke all on function public.deactivate_coordinator_packages_for_unverified_provider() from public, anon, authenticated;
drop trigger if exists deactivate_coordinator_packages_for_unverified_provider on public.provider_profiles;
create trigger deactivate_coordinator_packages_for_unverified_provider after update of verification_status on public.provider_profiles
  for each row execute function public.deactivate_coordinator_packages_for_unverified_provider();
update public.coordinator_packages package set status = 'inactive', updated_at = now()
where package.status = 'active' and exists (
  select 1 from public.coordinator_package_items item join public.services service on service.id = item.service_id
  join public.provider_profiles provider on provider.id = service.provider_id
  where item.package_id = package.id and provider.verification_status::text not in ('active', 'verified')
);

revoke all on function public.get_coordinator_package_service_options() from public, anon;
revoke all on function public.save_my_coordinator_package(uuid, text, text, text, text, uuid[]) from public, anon;
revoke all on function public.set_my_coordinator_package_status(uuid, text) from public, anon;
grant execute on function public.get_coordinator_package_service_options() to authenticated;
grant execute on function public.save_my_coordinator_package(uuid, text, text, text, text, uuid[]) to authenticated;
grant execute on function public.set_my_coordinator_package_status(uuid, text) to authenticated;
commit;
