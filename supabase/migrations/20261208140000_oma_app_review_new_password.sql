-- New password for the App Review / Google Play demo admin (appreview@omascookbook.app), 8 Dec 2026.
-- Ken has the password; only its bcrypt hash is here. 20261203160100 now carries the same hash,
-- so re-running that file restores this password.
update auth.users
set encrypted_password = '$2a$10$eN1fYPnt98se4C9ltY7vhe7LSlOAJQc.G0HMVOQzECZp2G2NcHrqG', banned_until = null, updated_at = now()
where email = 'appreview@omascookbook.app';
