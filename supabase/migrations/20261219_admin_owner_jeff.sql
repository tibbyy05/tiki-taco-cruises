-- Ownership change (Dec 2026): Jeff replaces the previous owner as Tiki admin.
-- Keep emails in sync with src/lib/adminAllowlist.ts.
drop policy if exists "tiki_page_views_admin_select" on public.tiki_page_views;
create policy "tiki_page_views_admin_select"
  on public.tiki_page_views for select
  to authenticated
  using ((auth.jwt() ->> 'email') in ('jeffrobert78@gmail.com', 'contact.aigenda@gmail.com'));
