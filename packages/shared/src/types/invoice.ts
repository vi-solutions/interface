export type InvoiceStatus = "draft" | "sent" | "paid" | "void";
export type InvoiceLineItemType = "time" | "expense" | "fee";

export interface InvoiceLineItem {
  id: string;
  invoiceId: string;
  type: InvoiceLineItemType;
  description: string;
  quantity: number;
  unitCents: number;
  totalCents: number;
  sortOrder: number;
  createdAt: string;
}

export interface Invoice {
  id: string;
  projectId: string;
  periodStart: string;
  periodEnd: string;
  status: InvoiceStatus;
  qboInvoiceId: string | null;
  /** Customer-facing QuickBooks DocNumber, separate from its internal ID. */
  qboInvoiceNumber: string | null;
  notes: string | null;
  dueDate: string | null;
  totalCents: number;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceWithDetails extends Invoice {
  project: { id: string; name: string };
  lineItems: InvoiceLineItem[];
  roundingSummary?: InvoiceRoundingSummary;
  qboSyncToken?: string | null;
  quickbooksSync?: {
    status: "updated" | "current" | "error" | "unlinked";
    message: string;
  };
}

export interface InvoiceListItem extends Invoice {
  project: { id: string; name: string };
}

/** Line item shape used in both preview responses and create requests */
export interface InvoiceLineItemDto {
  type: InvoiceLineItemType;
  description: string;
  quantity: number;
  unitCents: number;
}

export interface InvoiceRoundingByEmployee {
  userId: string;
  userName: string;
  rawHours: number;
  roundedHours: number;
  roundedUpHours: number;
}

export interface InvoiceRoundingSummary {
  projectId: string;
  projectName: string;
  rawHours: number;
  roundedHours: number;
  roundedUpHours: number;
  employees: InvoiceRoundingByEmployee[];
}

export interface CreateInvoiceDto {
  projectId: string;
  periodStart: string;
  periodEnd: string;
  notes?: string;
  dueDate?: string;
  lineItems: InvoiceLineItemDto[];
}

/** Billing period and QBO identity remain fixed after creation. */
export interface UpdateInvoiceDto {
  projectId?: string;
  qboSyncToken?: string;
  notes?: string;
  dueDate?: string;
  lineItems: InvoiceLineItemDto[];
}

/** Preview response — not persisted */
export interface InvoicePreview {
  projectId: string;
  projectName: string;
  periodStart: string;
  periodEnd: string;
  lineItems: InvoiceLineItemDto[];
  totalCents: number;
  roundingSummary: InvoiceRoundingSummary;
}

/** Read-only QBO snapshot used to validate an invoice update. */
export interface QboInvoiceEditSnapshot {
  syncToken: string;
  customerRef: string;
  invoiceNumber: string | null;
  dueDate: string | null;
  notes: string | null;
  lineItems: Array<{ description: string; quantity: number; unitCents: number; totalCents: number; taxCodeRef?: string }>;
  canUpdate: boolean;
}

export interface InvoiceActivity {
  id: string;
  source: "webhook" | "manual_sync" | "automatic_sync" | "dashboard";
  outcome: "success" | "error" | "ignored";
  message: string;
  createdAt: string;
}

export interface InvoiceActivityPage {
  items: InvoiceActivity[];
  hasMore: boolean;
}
