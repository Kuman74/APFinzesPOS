CREATE TABLE events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned','active','closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ,
  CHECK (end_date >= start_date)
);
CREATE UNIQUE INDEX events_one_active_idx ON events ((status)) WHERE status = 'active';
CREATE INDEX events_dates_idx ON events(start_date, end_date);

ALTER TABLE orders
  ADD COLUMN event_id BIGINT REFERENCES events(id) ON DELETE RESTRICT;
CREATE INDEX orders_event_idx ON orders(event_id, created_at DESC);
