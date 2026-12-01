import type { TimeEntryWithUser } from "@interface/shared";

/** Match invoice preview: round each entry up, then price each employee's line. */
export function roundedTimeSpendCents(
  entries: ReadonlyArray<Pick<TimeEntryWithUser, "userId" | "hours" | "billable">>,
  rates: Readonly<Record<string, number>>,
): number {
  const halfHoursByUser = new Map<string, number>();
  for (const entry of entries) {
    if (!entry.billable) continue;
    halfHoursByUser.set(entry.userId,
      (halfHoursByUser.get(entry.userId) ?? 0) + Math.ceil(Number(entry.hours) * 2));
  }
  return [...halfHoursByUser].reduce((total, [userId, halfHours]) =>
    total + Math.round(halfHours / 2 * (rates[userId] ?? 0)), 0);
}
