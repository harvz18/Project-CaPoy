-- The review-status trigger correctly returns ordinary service edits to
-- pending_review. These eight listings were explicitly selected for release
-- because their providers already marked them available; use the existing
-- maintenance authorization setting so this moderation action is intentional.

begin;

select set_config('app.service_snapshot_authorized', 'true', true);

update public.services
set status = 'active'
where id = any (
  array[
    'e3d95f49-8c60-4e16-b1fd-76f01b4d7abf'::uuid, -- Aurora Grand Ballroom
    'ec568fcb-5b43-4eef-adbf-4f61880d1d6a'::uuid, -- Casa Verde Courtyard
    '0ffac33e-38ce-4042-8b6e-937ff32db238'::uuid, -- Gatherwell Pavilion Venue Options
    '4f9a4266-f6e8-479e-a3cc-3ad63f0f8268'::uuid, -- Hacienda Sunset Garden
    'e7042a2c-5236-4bf2-a07d-f22aea2d6e15'::uuid, -- Lakeside Glass Pavilion
    '5d5b9c52-4e84-4acd-98f8-e0d09fa5fadc'::uuid, -- North Grove Event Lawn
    '34eca07f-be43-4b97-ae2f-29040a8d7d13'::uuid, -- Silay Heritage House
    '431dc132-31c6-4f39-af9e-054a2dfd2937'::uuid  -- The Foundry Function Rooms
  ]
)
  and is_available is true
  and status = 'pending_review';

commit;
