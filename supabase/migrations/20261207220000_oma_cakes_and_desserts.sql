-- The cookbook is cakes, bakes and desserts only (Ken, 7 Dec 2026), and never says "pudding".
-- New categories: Cakes, Traybakes & biscuits, Desserts (see lib/recipe.ts CATEGORIES).
update public.oma_recipes set category = 'Traybakes & biscuits'
  where category = 'Baking' and (slug like '%biscuit-cake%' or title ilike '%traybake%' or title ilike '%biscuit%' or title ilike '%cookie%' or title ilike '%flapjack%' or title ilike '%brownie%' or title ilike '%slice%');
update public.oma_recipes set category = 'Desserts'
  where category in ('Puddings', 'Christmas') or slug = 'chocolate-eclairs';
update public.oma_recipes set category = 'Cakes'
  where category in ('Baking', 'Breads');
