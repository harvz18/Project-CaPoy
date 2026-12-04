-- Private, append-only provider contract documents. Client signing and booking
-- enforcement are intentionally not enabled by this migration.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('provider-contracts', 'provider-contracts', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

create table if not exists public.provider_contract_versions (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles(id) on delete restrict,
  owner_id uuid not null references public.profiles(id) on delete restrict,
  object_path text not null unique,
  filename text not null check (length(filename) between 1 and 255),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists provider_contract_versions_one_active
  on public.provider_contract_versions(provider_id) where is_active;
alter table public.provider_contract_versions enable row level security;
revoke all on public.provider_contract_versions from public, anon, authenticated;
grant select on public.provider_contract_versions to authenticated;

create policy "Providers read their contract versions" on public.provider_contract_versions
  for select to authenticated using (owner_id = auth.uid());

create policy "Providers upload private contracts" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'provider-contracts'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (select 1 from public.provider_profiles provider where provider.user_id = auth.uid())
  );
create policy "Providers read private contracts" on storage.objects
  for select to authenticated using (
    bucket_id = 'provider-contracts'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create or replace function public.activate_my_provider_contract(target_path text, original_filename text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  provider_row public.provider_profiles%rowtype;
  version_row public.provider_contract_versions%rowtype;
begin
  select * into provider_row from public.provider_profiles provider
  where provider.user_id = auth.uid() order by provider.created_at, provider.id limit 1 for update;
  if provider_row.id is null then
    raise exception 'Provider profile not found.' using errcode = '42501';
  end if;
  if original_filename is null or length(trim(original_filename)) not between 1 and 255
    or target_path is null or split_part(target_path, '/', 1) <> auth.uid()::text
    or not exists (select 1 from storage.objects object where object.bucket_id = 'provider-contracts'
      and object.name = target_path and object.owner_id = auth.uid()::text) then
    raise exception 'The uploaded contract could not be verified.' using errcode = '42501';
  end if;
  update public.provider_contract_versions set is_active = false
  where provider_id = provider_row.id and is_active;
  insert into public.provider_contract_versions (provider_id, owner_id, object_path, filename)
  values (provider_row.id, auth.uid(), target_path, trim(original_filename)) returning * into version_row;
  return jsonb_build_object('id', version_row.id, 'filename', version_row.filename,
    'objectPath', version_row.object_path, 'createdAt', version_row.created_at);
end;
$$;
revoke all on function public.activate_my_provider_contract(text, text) from public, anon;
grant execute on function public.activate_my_provider_contract(text, text) to authenticated;
commit;
