-- External links on course items (e.g. a Google Drive video), next to uploaded files.
-- The URL itself is never readable from the table: students get it from open_item_link(),
-- which checks access like a file opening (entitlement or free preview, session limit,
-- hourly limit) and logs the opening.

create table public.item_links (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.bundle_items on delete cascade,
  label text not null default '' check (char_length(label) <= 120),
  url text not null check (
    char_length(url) between 12 and 2048
    and url ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^[:space:]<>"]*)?$'),
  created_at timestamptz not null default now()
);
create index item_links_item_idx on public.item_links(item_id);

alter table public.item_links enable row level security;
revoke all on public.item_links from public, anon, authenticated;
-- No column grant on url: it only leaves the database through open_item_link().
grant select (id, item_id, label, created_at), insert, update, delete on public.item_links to authenticated;

create policy catalogue_manage on public.item_links for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy entitled_link_metadata on public.item_links for select to authenticated
  using (exists (select 1 from public.bundle_items i
                 where i.id = item_id and i.is_published and public.has_bundle_access(i.bundle_id)));
create policy preview_link_metadata on public.item_links for select to authenticated
  using (elitemed_private.item_is_open_preview(item_id));

create table public.link_access_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  link_id uuid not null references public.item_links on delete cascade,
  created_at timestamptz not null default now()
);
create index link_access_log_owner_idx on public.link_access_log(user_id, created_at desc);
alter table public.link_access_log enable row level security;
revoke all on public.link_access_log from public, anon, authenticated;
grant select on public.link_access_log to authenticated;
create policy link_log_admin_read on public.link_access_log for select to authenticated
  using ((select public.is_admin()));

create function public.open_item_link(p_link_id uuid)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  admin_session boolean := public.is_admin();
  target text;
  limit_per_hour integer := elitemed_private.int_setting('max_asset_opens_per_hour', 120);
begin
  select l.url into target
  from public.item_links l join public.bundle_items i on i.id = l.item_id
  where l.id = p_link_id and (
    admin_session
    or (public.is_active_user() and i.is_published and public.has_bundle_access(i.bundle_id))
    or (public.is_active_user() and elitemed_private.item_is_open_preview(i.id)));
  if viewer is null or target is null then
    raise exception using errcode = '42501', message = 'Asset unavailable';
  end if;
  if not admin_session then
    if not elitemed_private.session_within_limit() then
      raise exception using errcode = 'P0001', message = 'session_limit',
        hint = 'Sign out the other devices, or sign in again on this one.';
    end if;
    if not elitemed_private.under_open_rate_limit(viewer)
       or (limit_per_hour >= 1 and (select count(*) from public.link_access_log g
           where g.user_id = viewer and g.created_at > now() - interval '1 hour') >= limit_per_hour) then
      raise exception using errcode = 'P0001', message = 'rate_limited';
    end if;
    insert into public.link_access_log(user_id, link_id) values (viewer, p_link_id);
  end if;
  return target;
end;
$$;
revoke all on function public.open_item_link(uuid) from public, anon, authenticated, service_role;
grant execute on function public.open_item_link(uuid) to authenticated;

-- Links of one bundle with their URL, for the admin editor.
create function public.admin_list_bundle_links(p_bundle_id uuid)
returns table(id uuid, item_id uuid, label text, url text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception using errcode = '42501', message = 'An active administrator account is required.';
  end if;
  return query select l.id, l.item_id, l.label, l.url
    from public.item_links l join public.bundle_items i on i.id = l.item_id
    where i.bundle_id = p_bundle_id order by l.created_at, l.id;
end;
$$;
revoke all on function public.admin_list_bundle_links(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_list_bundle_links(uuid) to authenticated;

-- Chapters can mix formats (media type "other"): the 4-hour window for audio and video now
-- follows the file's own type instead of the chapter's format.
create or replace function public.open_asset_ticket(p_ticket text)
returns table(viewer_id uuid, asset_path text, asset_mime text, item_media text)
language plpgsql security definer set search_path = '' as $$
declare
  given_hash bytea;
  issued record;
  streaming boolean;
begin
  if p_ticket is null or p_ticket !~ '^[0-9a-f]{64}$' then return; end if;
  given_hash := sha256(convert_to(p_ticket, 'UTF8'));
  select t.user_id, a.id as asset_id, a.storage_path, a.mime_type, i.media_type
  into issued
  from elitemed_private.asset_tickets t
  join public.profiles p on p.id = t.user_id and p.status = 'active'
  join public.item_assets a on a.id = t.asset_id
  join public.bundle_items i on i.id = a.item_id
  where t.token_hash = given_hash and t.valid_until > clock_timestamp()
    and ((t.admin_session and p.role = 'admin')
      or (i.is_published and elitemed_private.user_has_entitlement(t.user_id, i.bundle_id))
      or elitemed_private.item_is_open_preview(i.id));
  if not found then return; end if;

  -- Decided by the file itself, so a video in a mixed-format chapter ("other") can still be seeked.
  streaming := lower(issued.mime_type) ~ '^(audio|video)/' and lower(issued.storage_path) !~ '[.]pdf$';
  update elitemed_private.asset_tickets
  set opened_at = clock_timestamp(),
      valid_until = clock_timestamp() + case when streaming then interval '4 hours' else interval '10 minutes' end
  where token_hash = given_hash and opened_at is null;
  if found then
    insert into public.access_log(user_id, asset_id) values (issued.user_id, issued.asset_id);
  end if;
  return query select issued.user_id, issued.storage_path::text, issued.mime_type::text, issued.media_type::text;
end;
$$;

revoke all on function public.open_asset_ticket(text) from public, anon, authenticated, service_role;
grant execute on function public.open_asset_ticket(text) to service_role;

notify pgrst, 'reload schema';
