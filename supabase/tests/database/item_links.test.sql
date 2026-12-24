-- Run with "supabase test db" against a disposable local database after db reset.
-- Covers 20261224000100_item_links.sql: external links on course items.
begin;

create function pg_temp.test_id(n int) returns uuid language sql immutable as $$
  select ('11c40000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.as_user(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub',pg_temp.test_id(n),
    'role','authenticated','aud','authenticated','aal',case when n = 3 then 'aal2' else 'aal1' end)::text, true);
end;
$$;
create function pg_temp.tap(passed boolean, label text) returns text language plpgsql as $$
declare n int := coalesce(nullif(current_setting('elitemed_test.number',true),''),'0')::int + 1;
begin
  perform set_config('elitemed_test.number', n::text, true);
  return case when coalesce(passed,false) then 'ok ' else 'not ok ' end || n || ' - ' || label;
end;
$$;
create function pg_temp.raises(statement text, expected_state text default null)
returns boolean language plpgsql as $$
begin
  execute statement;
  return false;
exception when others then
  return expected_state is null or sqlstate = expected_state;
end;
$$;
grant execute on function pg_temp.test_id(int), pg_temp.as_user(int), pg_temp.tap(boolean,text),
  pg_temp.raises(text,text) to authenticated, anon;

insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
  (pg_temp.test_id(1),'link-buyer@example.invalid',now(),'{"full_name":"Link Buyer"}'),
  (pg_temp.test_id(2),'link-other@example.invalid',now(),'{"full_name":"Link Other"}'),
  (pg_temp.test_id(3),'link-admin@example.invalid',now(),'{}');
update public.profiles set role='admin' where id=pg_temp.test_id(3);
insert into public.bundles(id,slug,title,price,is_published) values (pg_temp.test_id(10),'links','Links',100,true);
insert into public.bundle_items(id,bundle_id,title,kind,media_type,is_published,is_preview) values
  (pg_temp.test_id(20),pg_temp.test_id(10),'Long video','course','video',true,false),
  (pg_temp.test_id(21),pg_temp.test_id(10),'Preview video','course','video',true,true),
  (pg_temp.test_id(22),pg_temp.test_id(10),'Hidden video','course','video',false,false);
insert into public.item_links(id,item_id,label,url) values
  (pg_temp.test_id(30),pg_temp.test_id(20),'Partie 1','https://drive.google.com/file/d/abc/view'),
  (pg_temp.test_id(31),pg_temp.test_id(21),'','https://drive.google.com/file/d/prev/view'),
  (pg_temp.test_id(32),pg_temp.test_id(22),'','https://drive.google.com/file/d/hidden/view');
insert into public.entitlements(user_id,bundle_id,expires_at) values (pg_temp.test_id(1),pg_temp.test_id(10),now()+interval '30 days');

select pg_temp.tap(pg_temp.raises($q$insert into public.item_links(item_id,url) values (pg_temp.test_id(20),'http://insecure.example/x')$q$,'23514'),
  'only https links are accepted');
select pg_temp.tap(pg_temp.raises($q$insert into public.item_links(item_id,url) values (pg_temp.test_id(20),'javascript:alert(1)')$q$,'23514'),
  'script links are refused');

set local role authenticated;
select pg_temp.as_user(1);
select pg_temp.tap((select count(*)=2 from public.item_links), 'a buyer sees the links of published and preview items');
select pg_temp.tap(pg_temp.raises($q$select url from public.item_links$q$,'42501'), 'the URL column is not readable directly');
select pg_temp.tap(public.open_item_link(pg_temp.test_id(30)) = 'https://drive.google.com/file/d/abc/view', 'a buyer opens a link');
select pg_temp.tap(pg_temp.raises($q$select public.open_item_link(pg_temp.test_id(32))$q$,'42501'), 'links of unpublished items stay closed');
select pg_temp.tap(pg_temp.raises($q$insert into public.item_links(item_id,url) values (pg_temp.test_id(20),'https://evil.example/x')$q$,'42501'),
  'a student cannot add a link');

select pg_temp.as_user(2);
select pg_temp.tap((select count(*)=1 from public.item_links), 'without access only the preview link is listed');
select pg_temp.tap(pg_temp.raises($q$select public.open_item_link(pg_temp.test_id(30))$q$,'42501'), 'without access a paid link stays closed');
select pg_temp.tap(public.open_item_link(pg_temp.test_id(31)) like 'https://%', 'a free preview link opens for any signed-in student');
select pg_temp.tap(pg_temp.raises($q$select * from public.admin_list_bundle_links(pg_temp.test_id(10))$q$,'42501'), 'students cannot list link URLs');

select pg_temp.as_user(3);
insert into public.item_links(item_id,label,url) values (pg_temp.test_id(20),'Partie 2','https://drive.google.com/file/d/two/view');
select pg_temp.tap((select count(*)=4 from public.item_links), 'an admin adds and lists links');
select pg_temp.tap(public.open_item_link(pg_temp.test_id(32)) like 'https://%', 'an admin opens any link');
select pg_temp.tap((select count(*)=4 from public.admin_list_bundle_links(pg_temp.test_id(10)) where url like 'https://%'), 'an admin lists the links with their URLs');
reset role;

select pg_temp.tap((select count(*)=2 from public.link_access_log), 'student openings are logged, admin ones are not');
update public.app_settings set value='1' where key='max_asset_opens_per_hour';
set local role authenticated;
select pg_temp.as_user(1);
select pg_temp.tap(pg_temp.raises($q$select public.open_item_link(pg_temp.test_id(30))$q$,'P0001'), 'the hourly opening limit applies to links');
reset role;
set local role anon;
select pg_temp.tap(pg_temp.raises($q$select public.open_item_link(pg_temp.test_id(31))$q$,'42501'), 'visitors cannot open links');
reset role;

rollback;
