CREATE TABLE invoice_activity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID REFERENCES invoices(id) ON DELETE CASCADE,
  qbo_invoice_id TEXT,
  source TEXT NOT NULL CHECK (source IN ('webhook', 'manual_sync', 'dashboard')),
  outcome TEXT NOT NULL CHECK (outcome IN ('success', 'error', 'ignored')),
  message TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  event_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX invoice_activity_invoice_idx ON invoice_activity(invoice_id, created_at DESC, id DESC);
CREATE INDEX invoice_activity_qbo_idx ON invoice_activity(qbo_invoice_id, created_at DESC, id DESC);
CREATE INDEX invoice_activity_entity_idx ON invoice_activity(entity_type, entity_id) WHERE entity_id IS NOT NULL;
