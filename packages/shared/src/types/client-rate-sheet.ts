import type { ExpenseType } from "./expense";

export interface ClientServiceRate {
  role: string;
  rateCents: number;
}

export interface ClientExpenseRate {
  name: string;
  description: string | null;
  type: ExpenseType;
  rateCents: number;
}

export interface ClientRateSheetDetails {
  effectiveDate: string;
  companyAddress: string;
  serviceType: string;
  services: ClientServiceRate[];
  expenses: ClientExpenseRate[];
  expensePolicy: string;
  insurance: string;
  terms: string;
}

export interface ClientRateSheet extends ClientRateSheetDetails {
  clientId: string;
  updatedAt: string;
}
