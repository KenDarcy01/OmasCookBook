-- Recipes written by the AI helper from a spoken or typed request (not one of Oma's own) are marked,
-- so the app can say so and a future printed book can declare AI-written content.
alter table public.oma_recipes add column if not exists ai_generated boolean not null default false;
