-- Publish the venue listings already marked available by their providers.
-- Swap four canonical tags with inactive listings so the active marketplace
-- covers every client-selectable wedding theme without changing tag totals.

begin;

update public.services
set category_details = jsonb_set(category_details, '{weddingThemeTags}', to_jsonb(tags), true)
from (
  values
    ('e7042a2c-5236-4bf2-a07d-f22aea2d6e15'::uuid, array['Modern']::text[]), -- Lakeside Glass Pavilion
    ('a1300000-0000-4000-8004-000000000006'::uuid, array['Garden']::text[]), -- North Grove Festival Lawn
    ('34eca07f-be43-4b97-ae2f-29040a8d7d13'::uuid, array['Glam']::text[]), -- Silay Heritage House
    ('a1300000-0000-4000-8004-000000000004'::uuid, array['Classic']::text[]) -- Hacienda Luntian Garden Pavilion
) as reassignment(id, tags)
where services.id = reassignment.id;

update public.services service
set status = 'active'
from public.service_categories category
where category.id = service.category_id
  and (lower(category.name) like '%venue%' or lower(category.name) like '%estate%')
  and service.is_available is true
  and service.status = 'pending_review';

commit;
