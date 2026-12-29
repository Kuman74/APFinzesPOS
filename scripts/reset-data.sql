TRUNCATE TABLE order_items, orders, events, items, categories, stations,
  sessions, users, settings CONTINUE IDENTITY RESTRICT;

INSERT INTO settings (key, value) VALUES
  ('currency', '"€"'::jsonb),
  ('ticket_header', '""'::jsonb),
  ('next_order_number', '1'::jsonb);
