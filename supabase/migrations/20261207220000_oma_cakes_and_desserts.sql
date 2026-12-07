-- The cookbook is Oma's cakes, bakes and desserts (Ken, 7 Dec 2026), and never says "pudding".
-- New categories (lib/recipe.ts CATEGORIES): Cakes, Cupcakes & muffins, Traybakes & biscuits, Desserts, Savoury bakes.
-- Each existing recipe is placed by hand; anything else with an old category falls back below.
update public.oma_recipes set category = 'Cakes' where slug in ('chocolate-and-salted-caramel-loaf-cake', 'chocolate-fudge-frosting', 'chocolate-tiramisu-cake', 'moist-chocolate-cake', 'red-velvet-cake', 'ultimate-chocolate-gateau', 'upside-down-caramel-banana-cake', 'walnut-coffee-cake', 'madeleines');
update public.oma_recipes set category = 'Cupcakes & muffins' where slug in ('banana-nut-muffins', 'coffee-walnut-cupcakes', 'kinder-bueno-cupcakes', 'lemon-blueberry-muffins', 'master-muffins', 'white-chocolate-raspberry-muffins');
update public.oma_recipes set category = 'Traybakes & biscuits' where slug in ('chocolate-brownies', 'crunchie-chocolate-biscuit-cake', 'mini-egg-chocolate-biscuit-cake-2', 'easter-chocolate-cornflake-nests', 'no-bake-granola-bar-bites', 'oatmeal-coconut-cookies', 'gingerbread-men', 'reindeer-rice-krispie-treats');
update public.oma_recipes set category = 'Desserts' where slug in ('apple-turnovers', 'chocolate-eclairs', 'meringue-kisses', 'baked-chocolate-raspberry-tart', 'blackberry-meringue-roulade', 'large-party-pavlova', 'lemon-meringue-pie', 'oreo-fudge-ice-cream-sandwich-cake', 'salted-caramel-sauce', 'sticky-toffee-pudding', 'tiramisu-trifle', 'pancakes');
update public.oma_recipes set category = 'Savoury bakes' where slug in ('garlic-dough-balls', 'pepperoni-mozzarella-camembert-wreath', 'mini-deep-dish-pizzas', 'quiche-lorraine');
update public.oma_recipes set category = 'Desserts' where category in ('Puddings', 'Christmas');
update public.oma_recipes set category = 'Savoury bakes' where category in ('Breads', 'Everyday meals', 'Sunday dinner', 'Soups & starters');
update public.oma_recipes set category = 'Cakes' where category = 'Baking';
