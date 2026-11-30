import type { ClientRateSheetDetails, Expense, ExpenseType } from "@interface/shared";
import { TrashIcon } from "@/components/trash-icon";
import { Button, Card, FormField, Input, Select, Textarea } from "@/components/ui";

export function ClientRateSheetEditor({ sheet, expenses, onChange }: {
  sheet: ClientRateSheetDetails;
  expenses: Expense[];
  onChange: (sheet: ClientRateSheetDetails) => void;
}) {
  function field<K extends keyof ClientRateSheetDetails>(key: K, value: ClientRateSheetDetails[K]) {
    onChange({ ...sheet, [key]: value });
  }

  return (
    <Card>
      <h2 className="mb-4 font-semibold">Client Rates</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Effective date" htmlFor="sheet-effective" required>
          <Input id="sheet-effective" type="date" value={sheet.effectiveDate} onChange={(event) => field("effectiveDate", event.target.value)} required />
        </FormField>
        <FormField label="Service type" htmlFor="sheet-service" required>
          <Input id="sheet-service" value={sheet.serviceType} onChange={(event) => field("serviceType", event.target.value)} maxLength={255} required />
        </FormField>
        <div className="sm:col-span-2">
          <FormField label="Company address" htmlFor="sheet-address" required>
            <Textarea id="sheet-address" rows={3} value={sheet.companyAddress} onChange={(event) => field("companyAddress", event.target.value)} maxLength={1000} required />
          </FormField>
        </div>
      </div>
      <section className="mt-6">
        <h3 className="mb-3 font-semibold">Role Rates</h3>
        <div className="space-y-3">
          {sheet.services.map((service, index) => (
            <div key={index} className="grid grid-cols-[minmax(0,1fr)_7rem_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_auto]">
              <FormField label="Role" htmlFor={`sheet-role-${index}`} required>
                <Input id={`sheet-role-${index}`} value={service.role} maxLength={255} required onChange={(event) => field("services", sheet.services.map((row, i) => i === index ? { ...row, role: event.target.value } : row))} />
              </FormField>
              <FormField label="Rate / hr (CAD)" htmlFor={`sheet-role-rate-${index}`} required>
                <Input id={`sheet-role-rate-${index}`} type="number" min="0" max="9999999.99" step="0.01" required value={Number.isFinite(service.rateCents) ? service.rateCents / 100 : ""} onChange={(event) => field("services", sheet.services.map((row, i) => i === index ? { ...row, rateCents: Math.round(event.target.valueAsNumber * 100) } : row))} />
              </FormField>
              <Button type="button" variant="ghost" aria-label={`Remove role ${service.role || index + 1}`} disabled={sheet.services.length <= 1} onClick={() => {
                if (!window.confirm(`Remove role "${service.role || index + 1}" from this rate sheet?`)) return;
                field("services", sheet.services.filter((_, i) => i !== index));
              }}>×</Button>
            </div>
          ))}
        </div>
        <Button type="button" variant="secondary" className="mt-3" disabled={sheet.services.length >= 100} onClick={() => field("services", [...sheet.services, { role: "", rateCents: 0 }])}>Add Role</Button>
      </section>
      <section className="mt-6">
        <h3 className="mb-3 font-semibold">Expense Rates</h3>
        <div className="space-y-4">
          {sheet.expenses.map((expense, index) => (
            <div key={index} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Expense" htmlFor={`sheet-expense-${index}`} required>
                  <Input id={`sheet-expense-${index}`} value={expense.name} maxLength={255} required onChange={(event) => field("expenses", sheet.expenses.map((row, i) => i === index ? { ...row, name: event.target.value } : row))} />
                </FormField>
                <FormField label="Billing unit" htmlFor={`sheet-expense-type-${index}`}>
                  <Select id={`sheet-expense-type-${index}`} value={expense.type} onChange={(event) => field("expenses", sheet.expenses.map((row, i) => i === index ? { ...row, type: event.target.value as ExpenseType, rateCents: event.target.value === "dollar" ? 0 : row.rateCents } : row))}>
                    <option value="dollar">At cost</option><option value="per_km">Per kilometre</option><option value="per_day">Per day</option>
                  </Select>
                </FormField>
                {expense.type !== "dollar" && <FormField label="Rate (CAD)" htmlFor={`sheet-expense-rate-${index}`} required>
                  <Input id={`sheet-expense-rate-${index}`} type="number" min="0" max="9999999.99" step="0.01" required value={Number.isFinite(expense.rateCents) ? expense.rateCents / 100 : ""} onChange={(event) => field("expenses", sheet.expenses.map((row, i) => i === index ? { ...row, rateCents: Math.round(event.target.valueAsNumber * 100) } : row))} />
                </FormField>}
                <FormField label="Description (optional)" htmlFor={`sheet-expense-description-${index}`}>
                  <Input id={`sheet-expense-description-${index}`} value={expense.description ?? ""} maxLength={2000} onChange={(event) => field("expenses", sheet.expenses.map((row, i) => i === index ? { ...row, description: event.target.value || null } : row))} />
                </FormField>
              </div>
              <Button title={`Remove expense: ${expense.name}`} aria-label={`Remove expense: ${expense.name}`} type="button" variant="ghost" className="mt-2 text-red-600 dark:text-red-400" onClick={() => {
                if (!window.confirm(`Remove expense "${expense.name}" from this rate sheet?`)) return;
                field("expenses", sheet.expenses.filter((_, i) => i !== index));
              }}><TrashIcon /></Button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button type="button" variant="secondary" disabled={sheet.expenses.length >= 100} onClick={() => field("expenses", [...sheet.expenses, { name: "", description: null, type: "per_day", rateCents: 0 }])}>Add Expense</Button>
          {expenses.length > 0 && <div className="min-w-40 flex-1">
            <Select aria-label="Add an existing expense" value="" disabled={sheet.expenses.length >= 100} onChange={(event) => {
              const expense = expenses.find((item) => item.id === event.target.value);
              if (expense) field("expenses", [...sheet.expenses, { name: expense.name, description: expense.description, type: expense.type, rateCents: Number(expense.rateCents) }]);
            }}>
              <option value="">Add from existing expenses…</option>
              {expenses.map((expense) => <option key={expense.id} value={expense.id}>{expense.name}</option>)}
            </Select>
          </div>}
        </div>
      </section>
      <div className="mt-6 space-y-4">
        <FormField label="Expense policy" htmlFor="sheet-expense-policy">
          <Textarea id="sheet-expense-policy" rows={2} value={sheet.expensePolicy} maxLength={10000} onChange={(event) => field("expensePolicy", event.target.value)} />
        </FormField>
        <FormField label="Insurance" htmlFor="sheet-insurance">
          <Textarea id="sheet-insurance" rows={4} value={sheet.insurance} maxLength={10000} onChange={(event) => field("insurance", event.target.value)} />
        </FormField>
        <FormField label="Terms & conditions" htmlFor="sheet-terms">
          <Textarea id="sheet-terms" rows={6} value={sheet.terms} maxLength={10000} onChange={(event) => field("terms", event.target.value)} />
        </FormField>
      </div>
    </Card>
  );
}
