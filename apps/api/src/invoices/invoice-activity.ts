import type { Pool } from "pg";
import type { InvoiceActivity } from "@interface/shared";

type ActivityInput = Pick<InvoiceActivity, "source" | "outcome" | "message"> & {
  invoiceId?: string;
  qboInvoiceId?: string;
  entityType?: string;
  entityId?: string;
  eventId?: string;
};

/** Store summaries only: no raw notifications, invoice contents, or credentials. */
export async function recordInvoiceActivity(db: Pick<Pool, "query">, event: ActivityInput): Promise<void> {
  await db.query(
    `INSERT INTO invoice_activity
       (invoice_id, qbo_invoice_id, source, outcome, message, entity_type, entity_id, event_id)
     SELECT COALESCE($1::uuid, (SELECT id FROM invoices WHERE qbo_invoice_id = $2 LIMIT 1)),
            $2, $3, $4, $5, $6, $7, $8
     WHERE $1::uuid IS NULL OR EXISTS (SELECT 1 FROM invoices WHERE id = $1::uuid)`,
    [event.invoiceId ?? null, event.qboInvoiceId ?? null, event.source, event.outcome,
      event.message.slice(0, 1000), event.entityType ?? null, event.entityId ?? null, event.eventId ?? null],
  );
}

export function activityError(error: unknown): string {
  // Integration exceptions expose actionable messages; unexpected errors may include SQL or secrets.
  if (error && typeof error === "object" && "getStatus" in error && typeof error.getStatus === "function") {
    return error instanceof Error ? error.message.slice(0, 600) : "The request could not be completed.";
  }
  return "The update could not be completed. Please try again.";
}

type InvoiceSnapshot = {
  number?: string | null;
  notes?: string | null;
  dueDate?: string | null;
  status?: string;
  projectId?: string;
  totalCents?: number | string;
  lineItems: Array<{
    type: string; description: string; quantity: number | string;
    unitCents: number | string; totalCents: number | string;
  }>;
};

/** Field names only: invoice contents stay out of the activity log. */
export function invoiceUpdatedFields(before: InvoiceSnapshot, after: InvoiceSnapshot): string[] {
  const fields: string[] = [];
  for (const [key, label] of [
    ["number", "Invoice number"], ["notes", "Notes"], ["dueDate", "Due date"],
    ["status", "Status"], ["projectId", "Project"],
  ] as const) {
    if ((before[key] ?? "") !== (after[key] ?? "")) fields.push(label);
  }
  if (Number(before.totalCents ?? 0) !== Number(after.totalCents ?? 0)) fields.push("Total");
  if (before.lineItems.length !== after.lineItems.length) {
    const change = after.lineItems.length - before.lineItems.length;
    fields.push(`Line items ${change > 0 ? "added" : "removed"}: ${Math.abs(change)} (${before.lineItems.length} → ${after.lineItems.length})`);
  } else {
    for (const [key, label] of [
      ["type", "Line item types"], ["description", "Line item descriptions"],
      ["quantity", "Line item quantities"], ["unitCents", "Line item rates"],
      ["totalCents", "Line item totals"],
    ] as const) {
      const numeric = key === "quantity" || key === "unitCents" || key === "totalCents";
      if (before.lineItems.some((line, index) => numeric
        ? Number(line[key]) !== Number(after.lineItems[index][key])
        : line[key] !== after.lineItems[index][key])) fields.push(label);
    }
  }
  return fields;
}
