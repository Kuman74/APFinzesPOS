INSERT INTO stations (name, sort_order) VALUES
  ('Cozinha', 1),
  ('Bebidas quentes', 2),
  ('Bebidas frias', 3),
  ('Sobremesa', 4);

INSERT INTO categories (name, colour_class, sort_order) VALUES
  ('Comida', 'food', 1),
  ('Bebidas quentes', 'hot', 2),
  ('Bebidas frias', 'cold', 3),
  ('Sobremesa', 'food', 4);

INSERT INTO items (category_id, station_id, name, price, sort_order)
SELECT c.id, s.id, seed.name, seed.price, seed.position
FROM (VALUES
  ('Comida', 'Cozinha', 'Bifanas', 2.50::numeric, 1),
  ('Comida', 'Cozinha', 'Panado', 2.50::numeric, 2),
  ('Comida', 'Cozinha', 'Cachorro', 2.50::numeric, 3),
  ('Comida', 'Cozinha', 'Caldo Verde', 2.00::numeric, 4),
  ('Bebidas quentes', 'Bebidas quentes', 'Café', 1.00::numeric, 1),
  ('Bebidas quentes', 'Bebidas quentes', 'Chá', 1.00::numeric, 2),
  ('Bebidas quentes', 'Bebidas quentes', 'Capuccino', 1.50::numeric, 3),
  ('Bebidas quentes', 'Bebidas quentes', 'Chocolate Quente', 1.50::numeric, 4),
  ('Bebidas quentes', 'Bebidas quentes', 'Ginga', 1.00::numeric, 5),
  ('Bebidas frias', 'Bebidas frias', 'Água', 1.00::numeric, 1),
  ('Bebidas frias', 'Bebidas frias', 'Sumos', 1.50::numeric, 2),
  ('Bebidas frias', 'Bebidas frias', 'Mini', 1.00::numeric, 3),
  ('Sobremesa', 'Sobremesa', 'Sobremesa', 1.00::numeric, 1)
) AS seed(category_name, station_name, name, price, position)
JOIN categories c ON c.name = seed.category_name
JOIN stations s ON s.name = seed.station_name;
