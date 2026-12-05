-- Canonical venue-style tags support the client-side wedding-theme decision rule.
-- Existing canonical tags are retained. Untagged or legacy-tagged venues receive
-- one deterministic pseudo-random tag, evenly distributed by a stable ID hash.

begin;

-- Legacy venue rows may have an intentionally empty details object. Adding only
-- metadata would otherwise make the existing full-configuration validator run
-- against those legacy rows. Disable that single validator only for this
-- controlled metadata backfill, then restore it before committing.
alter table public.services disable trigger validate_service_category_details_trigger;

with canonical_tags(tag) as (
  values
    ('Minimalist'::text), ('Rustic'::text), ('Garden'::text), ('Classic'::text),
    ('Modern'::text), ('Beach'::text), ('Glam'::text)
), venue_services as (
  select service.id, coalesce(service.category_details, '{}'::jsonb) as category_details
  from public.services service
  join public.service_categories category on category.id = service.category_id
  where lower(category.name) like '%venue%' or lower(category.name) like '%estate%'
), existing_tags as (
  select venue.id,
    coalesce(array_agg(distinct canonical.tag order by canonical.tag) filter (where canonical.tag is not null), '{}'::text[]) as tags
  from venue_services venue
  left join lateral jsonb_array_elements_text(
    case when jsonb_typeof(venue.category_details -> 'weddingThemeTags') = 'array'
      then venue.category_details -> 'weddingThemeTags' else '[]'::jsonb end
  ) raw_tag on true
  left join canonical_tags canonical on lower(trim(raw_tag.value)) = lower(canonical.tag)
  group by venue.id
), missing_tag_assignments as (
  select id, 1 + ((row_number() over (order by md5(id::text)) - 1)::integer % 7) as tag_index
  from existing_tags
  where cardinality(tags) = 0
)
update public.services service
set category_details = jsonb_set(
  coalesce(service.category_details, '{}'::jsonb),
  '{weddingThemeTags}',
  to_jsonb(case when cardinality(existing.tags) > 0 then existing.tags else array[
    (array['Minimalist', 'Rustic', 'Garden', 'Classic', 'Modern', 'Beach', 'Glam'])[missing.tag_index]
  ] end),
  true
)
from existing_tags existing
left join missing_tag_assignments missing on missing.id = existing.id
where service.id = existing.id;

alter table public.services enable trigger validate_service_category_details_trigger;

comment on column public.services.category_details is
  'Category-specific provider data. Venue entries include weddingThemeTags, using only Minimalist, Rustic, Garden, Classic, Modern, Beach, or Glam for client decision support.';

commit;
