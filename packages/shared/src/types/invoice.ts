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
  saveMode?: "dashboard" | "quickbooks";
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

/** Read-only QBO version shown before explicitly overwriting an invoice. */
export interface QboInvoiceEditSnapshot {
  syncToken: string;
  customerRef: string;
  invoiceNumber: string | null;
  dueDate: string | null;
  notes: string | null;
  lineItems: Array<{ description: string; quantity: number; unitCents: number; totalCents: number }>;
  canUpdate: boolean;
}
