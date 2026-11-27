import type { ClientRateSheetDetails, Expense } from "@interface/shared";
import { todayDateInputValue } from "@/lib/dates";

export function newClientRateSheet(expenses: Expense[]): ClientRateSheetDetails {
  return {
    effectiveDate: todayDateInputValue(),
    companyAddress: "120 Rosebud Lake Road\nBox 1204\nSalmo, BC V0G 1Z0",
    serviceType: "Environmental Consulting Services",
    services: [
      { role: "Senior Biologist", rateCents: 13000 },
      { role: "Environmental Specialist", rateCents: 10000 },
      { role: "Field Technician *", rateCents: 8500 },
      { role: "Admin Support", rateCents: 5500 },
    ],
    expenses: expenses.map(({ name, description, type, rateCents }) => ({ name, description, type, rateCents: Number(rateCents) })),
    expensePolicy: "Out-of-pocket expenses to be billed at cost subject to pre-approval.",
    insurance: "Professional Liability (Errors & Omissions): $1,000,000\nGeneral Liability: $5,000,000",
    terms: "* Lower rate for field technician applies to Jr. level employee only. Where a Senior Biologist or Environmental Specialist is required, their rate shall apply.\nPayment due within 30 days of invoice unless otherwise stated.\nRates are subject to change with 30 days’ notice.\nOngoing contracts: monthly or annual retainer options are available at discounted rates.",
  };
}

export function rateSheetMoney(cents: number) {
  if (!Number.isFinite(cents)) return "—";
  return (cents / 100).toLocaleString("en-CA", { style: "currency", currency: "CAD", minimumFractionDigits: cents % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 });
}
