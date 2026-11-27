-- Keep the customer-facing QBO number separate from the immutable QBO ID.
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS qbo_invoice_number TEXT;
