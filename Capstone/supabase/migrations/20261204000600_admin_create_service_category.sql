-- Add a narrowly scoped administrative category operation without granting
-- direct table writes to browser clients.
begin;

insert into public.permissions (code, description)
values ('categories.create', 'Create marketplace service categories.')
on conflict (code) do nothing;

insert into public.role_permissions (role_id, permission_id)
select role.id, permission.id
from public.roles role cross join public.permissions permission
where role.name::text = 'admin' and permission.code = 'categories.create'
on conflict (role_id, permission_id) do nothing;

create or replace function public.admin_create_service_category(category_name text, category_description text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  clean_name text := btrim(regexp_replace(coalesce(category_name, ''), '[[:space:]]+', ' ', 'g'));
  clean_description text := nullif(btrim(coalesce(category_description, '')), '');
  category_id uuid;
  caller_role public.user_role;
begin
  select profile.default_role into caller_role from public.profiles profile
  where profile.id = auth.uid() and profile.account_status = 'active';
  if caller_role is null or caller_role::text not in ('admin', 'superadmin')
    or not public.has_permission('categories.create') then
    raise exception 'Category creation requires an authorized administrator.' using errcode = '42501';
  end if;
  if char_length(clean_name) < 1 or char_length(clean_name) > 80 then
    raise exception 'Category name is required and must be at most 80 characters.' using errcode = '22023';
  end if;
  if char_length(coalesce(clean_description, '')) > 500 then
    raise exception 'Description must be at most 500 characters.' using errcode = '22023';
  end if;

  -- Serialize matching names even when callers submit different casing.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(lower(clean_name), 0));
  if exists (select 1 from public.service_categories category
    where lower(btrim(regexp_replace(category.name, '[[:space:]]+', ' ', 'g'))) = lower(clean_name)) then
    raise exception 'A category with this name already exists.' using errcode = '23505';
  end if;
  begin
    insert into public.service_categories (name, description, is_active)
    values (clean_name, clean_description, true) returning id into category_id;
  exception when unique_violation then
    raise exception 'A category with this name already exists.' using errcode = '23505';
  end;
  insert into public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, new_state, result)
  values (auth.uid(), caller_role, 'category.create', 'service_category', category_id,
    jsonb_build_object('name', clean_name, 'description', clean_description, 'is_active', true), 'success');
  return category_id;
end;
$$;

revoke all on function public.admin_create_service_category(text, text) from public, anon;
grant execute on function public.admin_create_service_category(text, text) to authenticated;
commit;
