-- The App Review demo admin: appreview@omascookbook.app (password is in App Store Connect →
-- App Review Information, not in this repo; only its bcrypt hash is here).
-- It's a demo editor (see 20261203160000_oma_demo_editor_limits.sql): it can add hidden test recipes
-- and change only those, never the family's recipes.
--
-- Safe to run again: if a reviewer deletes the account in the app, re-run this file from
-- Actions → Apply database migrations → Run workflow to bring it back with the same password.
-- To clear the reviewers' test recipes:
--   delete from public.oma_recipes where created_by = (select id from auth.users where email = 'appreview@omascookbook.app');
do $$
declare
  v_email text := 'appreview@omascookbook.app';
  v_hash text := '$2a$10$hai5D570.tiGxzm7PXYI0O7688ShKybxZqngmhuWg6XUSSbMGdHhG';
  v_id uuid;
begin
  select id into v_id from auth.users where email = v_email;
  if v_id is null then
    v_id := gen_random_uuid();
    -- The auth.users insert triggers of the other apps sharing this project (Family Quiz profiles,
    -- gift profiles) are skipped, so this account doesn't appear in them. Only for this one insert.
    set local session_replication_role = replica;
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new
    ) values (
      '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email, v_hash, now(),
      '{"provider":"email","providers":["email"]}'::jsonb, '{"name":"App Review"}'::jsonb, now(), now(),
      '', '', '', ''
    );
    insert into auth.identities (user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (v_id, v_id::text,
            jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
            'email', now(), now(), now());
    set local session_replication_role = origin;
  else
    update auth.users set encrypted_password = v_hash, email_confirmed_at = coalesce(email_confirmed_at, now()),
      banned_until = null, updated_at = now()
    where id = v_id;
  end if;

  insert into public.oma_editors (email, demo) values (v_email, true)
  on conflict (email) do update set demo = true;
end $$;
