ALTER TABLE invoices ADD COLUMN qbo_sync_token TEXT;
ALTER TABLE invoice_activity DROP CONSTRAINT invoice_activity_source_check;
ALTER TABLE invoice_activity ADD CONSTRAINT invoice_activity_source_check
  CHECK (source IN ('webhook', 'manual_sync', 'automatic_sync', 'dashboard'));
