CREATE TABLE client_rate_sheets (
  client_id UUID PRIMARY KEY REFERENCES clients(id) ON DELETE CASCADE,
  details JSONB NOT NULL CHECK (jsonb_typeof(details) = 'object'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
