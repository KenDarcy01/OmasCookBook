-- App Store / Play review: a demo admin account that can try adding and editing recipes
-- without being able to change the family's real ones.
-- * oma_editors.demo marks such an account.
-- * oma_recipes.created_by records who added a recipe (filled in automatically).
-- * A demo account can add recipes, but they're always saved as hidden drafts (published = false),
--   so the public never sees them, and it can only edit or delete the recipes it added itself.
-- * Photos: a demo account can only replace or delete photos it uploaded.
-- Only oma_ / oma-photos objects are touched.

alter table public.oma_editors add column if not exists demo boolean not null default false;
alter table public.oma_recipes add column if not exists created_by uuid;

-- True when the signed-in person is on the allow-list as a demo (App Review) account.
create or replace function public.oma_is_demo_editor() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.oma_editors e
    where e.email = lower(coalesce((select auth.jwt() ->> 'email'), '')) and e.demo
  );
$$;
revoke execute on function public.oma_is_demo_editor() from public, anon;
grant execute on function public.oma_is_demo_editor() to authenticated;

-- May the signed-in person change a recipe added by p_created_by?
create or replace function public.oma_can_change(p_created_by uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.oma_is_editor()
     and (not public.oma_is_demo_editor() or p_created_by = (select auth.uid()));
$$;
revoke execute on function public.oma_can_change(uuid) from public, anon;
grant execute on function public.oma_can_change(uuid) to authenticated;

-- Fill in created_by, and keep everything a demo account writes out of public view.
create or replace function public.oma_recipes_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce((select auth.uid()), new.created_by);
  else
    new.created_by := old.created_by;
  end if;
  if public.oma_is_demo_editor() then
    new.published := false;
  end if;
  return new;
end $$;
revoke execute on function public.oma_recipes_stamp() from public, anon, authenticated;
drop trigger if exists oma_recipes_stamp on public.oma_recipes;
create trigger oma_recipes_stamp before insert or update on public.oma_recipes
  for each row execute function public.oma_recipes_stamp();

drop policy if exists "oma_recipes editors update" on public.oma_recipes;
create policy "oma_recipes editors update" on public.oma_recipes
  for update to authenticated
  using ((select public.oma_can_change(created_by)))
  with check ((select public.oma_can_change(created_by)));
drop policy if exists "oma_recipes editors delete" on public.oma_recipes;
create policy "oma_recipes editors delete" on public.oma_recipes
  for delete to authenticated using ((select public.oma_can_change(created_by)));

drop policy if exists "oma-photos editors update" on storage.objects;
create policy "oma-photos editors update" on storage.objects
  for update to authenticated using (
    bucket_id = 'oma-photos' and (select public.oma_is_editor())
    and (not (select public.oma_is_demo_editor()) or owner_id = (select auth.uid())::text)
  );
drop policy if exists "oma-photos editors delete" on storage.objects;
create policy "oma-photos editors delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'oma-photos' and (select public.oma_is_editor())
    and (not (select public.oma_is_demo_editor()) or owner_id = (select auth.uid())::text)
  );
