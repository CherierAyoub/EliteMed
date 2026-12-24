-- =====================================================================================
-- EliteMed: delete all test data before going live.
--
-- CANNOT BE UNDONE. Run it in the Supabase SQL Editor of the project you want to empty.
-- If you are not sure, first make a backup (Database > Backups, or `npx supabase db dump`).
--
-- DELETES
--   * every account except the ones listed in keep_emails below (and their profiles)
--   * orders, cart, payments, receipts records, access rights, access history
--   * bundles (formations), their chapters, file records and targeting
--   * reviews, support requests, admin invites, the journal (audit log)
--   * old imported data (archive_* tables) and internal queues
-- KEEPS
--   * the database structure, functions, security rules and migrations
--   * reference data: years, specialities, modules
--   * app settings and the admin key
--   * the accounts listed in keep_emails (keep at least one admin!)
--
-- FILES: the files themselves (course PDFs and videos, covers, payment receipts) are not
-- deleted by SQL. After running this script, open Storage in Supabase and use
-- "Empty bucket" on the three buckets: content, covers and proofs.
-- =====================================================================================

begin;

-- 1) Put your own admin email(s) here, between the quotes, separated by commas.
create temporary table keep_users on commit drop as
  select id, email from auth.users
  where lower(email) in (lower('YOUR-ADMIN-EMAIL@example.com'));

-- Safety check: stop if no account matches, or if none of them is an admin.
do $$
begin
  if not exists (select 1 from keep_users) then
    raise exception 'No account matches keep_emails. Put your admin email in step 1. Nothing was deleted.';
  end if;
  if not exists (select 1 from keep_users k join public.profiles p on p.id = k.id where p.role = 'admin') then
    raise exception 'None of the kept accounts is an admin. Nothing was deleted.';
  end if;
end $$;

-- 2) Test data. TRUNCATE empties the tables without running the per-row guards.
truncate table
  public.access_log, elitemed_private.asset_tickets, elitemed_private.notification_outbox,
  public.support_requests, public.entitlements, public.order_items, public.orders,
  public.panier, public.review, public.bundle_reviews, public.logs,
  public.link_access_log, public.item_links,
  public.item_assets, public.bundle_items, public.bundle_targets, public.bundles,
  public.admin_invites, public.students, public.testimonials,
  public.archive_logs, public.archive_orders, public.archive_resources, public.archive_review,
  elitemed_private.admin_key_attempts
  restart identity;

-- 3) Every other account (their profiles go with them).
delete from auth.users where id not in (select id from keep_users);

-- 4) The journal last, so the deletions above are not left in it.
truncate table public.audit_log restart identity;

-- What is left (shown in the results panel).
select
  (select count(*) from auth.users) as accounts_left,
  (select string_agg(email, ', ') from keep_users) as kept_accounts,
  (select count(*) from public.bundles) as bundles_left,
  (select count(*) from public.orders) as orders_left;

commit;
