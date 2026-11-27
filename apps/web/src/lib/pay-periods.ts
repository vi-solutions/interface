export interface PayPeriod {
  start: string;
  end: string;
}

/** Payroll periods are 1–15 and 16–month-end; dates are calendar dates. */
export function recentPayPeriods(today: string, count = 3): PayPeriod[] {
  const [year, month, day] = today.split("-").map(Number);
  let cursor = new Date(Date.UTC(year, month - 1, day));
  const periods: PayPeriod[] = [];
  for (let index = 0; index < count; index++) {
    const y = cursor.getUTCFullYear();
    const m = cursor.getUTCMonth();
    const firstHalf = cursor.getUTCDate() <= 15;
    const start = new Date(Date.UTC(y, m, firstHalf ? 1 : 16));
    const end = firstHalf ? new Date(Date.UTC(y, m, 15)) : new Date(Date.UTC(y, m + 1, 0));
    periods.push({ start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) });
    cursor = new Date(Date.UTC(y, m, firstHalf ? 0 : 15));
  }
  return periods;
}
