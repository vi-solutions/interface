import type { ClientRateSheetDetails } from "@interface/shared";
import { Logo } from "@/components/logo";
import { formatDateString } from "@/lib/dates";
import { rateSheetMoney } from "@/lib/client-rate-sheet";

export function ClientRateSheetPreview({ clientName, sheet }: { clientName: string; sheet: ClientRateSheetDetails }) {
  return (
    <article className="client-rate-sheet mx-auto max-w-4xl rounded-lg border border-gray-200 bg-white p-6 text-gray-900 shadow-sm sm:p-10" aria-label={`Rate sheet for ${clientName}`}>
      <header className="flex flex-wrap items-center justify-between gap-6 border-b border-gray-200 pb-5">
        <div className="flex items-center gap-4">
          <Logo className="h-16 w-16 shrink-0 sm:h-20 sm:w-20" />
          <div>
            <p className="text-3xl font-semibold tracking-tight text-sage-dark sm:text-5xl">interface</p>
            <p className="mt-1 text-sm font-bold uppercase tracking-[0.15em] text-dusk sm:text-lg">Environmental</p>
          </div>
        </div>
        <p className="whitespace-pre-line text-sm leading-relaxed">{sheet.companyAddress}</p>
      </header>
      <div className="py-5">
        <p className="text-lg"><strong>Client:</strong> {clientName}</p>
        <p className="mt-1 text-sm italic">Effective: {sheet.effectiveDate ? formatDateString(sheet.effectiveDate, { month: "long", year: "numeric" }) : "—"}</p>
      </div>
      <table className="mt-3 w-full table-fixed text-left text-sm sm:text-base">
        <thead>
          <tr className="border-y border-gray-300">
            <th scope="col" className="w-[32%] py-3 pr-3 font-semibold">Service type</th>
            <th scope="col" className="w-[43%] py-3 pr-3 font-semibold">Role</th>
            <th scope="col" className="w-1/4 py-3 text-right font-semibold">Rate</th>
          </tr>
        </thead>
        <tbody>
          {sheet.services.map((service, index) => (
            <tr key={index} className="border-b border-gray-100">
              {index === 0 && <td rowSpan={sheet.services.length} className="break-words py-3 pr-5 align-middle">{sheet.serviceType}</td>}
              <td className="break-words py-2 pr-3">{service.role}</td>
              <td className="py-2 text-right tabular-nums">{rateSheetMoney(service.rateCents)} / hr</td>
            </tr>
          ))}
        </tbody>
      </table>
      <section className="mt-7">
        <h2 className="rate-sheet-heading border-b border-gray-300 pb-2 text-base font-bold">Expenses</h2>
        {sheet.expensePolicy && <p className="mt-2 whitespace-pre-line italic leading-relaxed">{sheet.expensePolicy}</p>}
        {sheet.expenses.length > 0 && <table className="mt-4 w-full text-left text-sm sm:text-base">
          <thead className="sr-only"><tr><th scope="col">Expense</th><th scope="col">Rate</th></tr></thead>
          <tbody>{sheet.expenses.map((expense, index) => (
            <tr key={index} className="border-b border-gray-100">
              <td className="py-2 pr-4"><span>{expense.name}</span>{expense.description && <span className="ml-1 text-sm">({expense.description})</span>}</td>
              <td className="py-2 text-right tabular-nums whitespace-nowrap">{expense.type === "dollar" ? "At cost" : `${rateSheetMoney(expense.rateCents)} / ${expense.type === "per_km" ? "km" : "day"}`}</td>
            </tr>
          ))}</tbody>
        </table>}
      </section>
      {sheet.insurance && <section className="mt-7">
        <h2 className="rate-sheet-heading border-b border-gray-300 pb-2 text-base font-bold">Insurance</h2>
        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed sm:text-base">{sheet.insurance}</p>
      </section>}
      {sheet.terms && <section className="mt-7">
        <h2 className="rate-sheet-heading border-b border-gray-300 pb-2 text-base font-bold">Terms &amp; Conditions</h2>
        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{sheet.terms}</p>
      </section>}
    </article>
  );
}
