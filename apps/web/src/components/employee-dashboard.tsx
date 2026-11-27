"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { ApiListResponse, TimeEntryWithDetails } from "@interface/shared";
import { api } from "@/lib/api";
import { formatDateString, toDateInputValue } from "@/lib/dates";
import { useRequireAuth } from "@/lib/use-require-auth";
import { AssignedTasksSummary } from "@/components/assigned-tasks-summary";
import { Card } from "@/components/ui";

export function EmployeeDashboard({ tasksHref = "/todos", timeHref = "/time" }: { tasksHref?: string; timeHref?: string }) {
  const { authenticated, user } = useRequireAuth();
  const [entries, setEntries] = useState<TimeEntryWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!authenticated || !user) return;
    let active = true;
    setLoading(true);
    setError(null);
    setEntries([]);
    api<ApiListResponse<TimeEntryWithDetails>>(`/time-entries?userId=${user.id}`)
      .then((response) => {
        if (active) setEntries(response.data.filter((entry) => entry.userId === user.id)
          .sort((a, b) => toDateInputValue(b.date).localeCompare(toDateInputValue(a.date)) || (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
          .slice(0, 5));
      })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "Failed to load recent time entries"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authenticated, user?.id, retry]);

  if (!authenticated || !user) return null;

  return (
    <>
      <AssignedTasksSummary tasksHref={tasksHref} />
      <section aria-labelledby="recent-time-heading">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="recent-time-heading" className="text-base font-semibold sm:text-lg">Recent Time Entries</h2>
          <Link href={timeHref} className="shrink-0 text-sm font-medium text-emerald-600 hover:underline dark:text-emerald-400">View all</Link>
        </div>
        <Card padding={false} className="overflow-hidden">
          {loading ? <p className="p-3 text-sm text-gray-500 dark:text-gray-400">Loading recent time…</p> : error ? (
            <div className="p-3 text-sm">
              <p role="alert" className="text-red-600 dark:text-red-400">{error}</p>
              <button type="button" onClick={() => setRetry((value) => value + 1)} className="mt-2 font-medium text-emerald-600 hover:underline dark:text-emerald-400">Retry</button>
            </div>
          ) : entries.length === 0 ? <p className="p-3 text-sm text-gray-500 dark:text-gray-400">No time entries yet.</p> : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-700/50">
              {entries.map((entry) => (
                <li key={entry.id}>
                  <Link href={`${timeHref}?entry=${encodeURIComponent(entry.id)}`} className="flex items-start gap-3 px-3 py-3 transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 dark:hover:bg-gray-700/30" aria-label={`Open time entry for ${entry.project.name} on ${formatDateString(entry.date)}`}>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 break-words text-sm font-medium">{entry.project.name}</p>
                      {entry.task && <p className="mt-0.5 truncate text-xs text-emerald-700 dark:text-emerald-400">{entry.task.name}</p>}
                      {entry.description && <p className="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">{entry.description}</p>}
                      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{formatDateString(entry.date, { month: "short", day: "numeric" })}{entry.locked ? " · Locked" : ""}</p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">{Number(entry.hours).toFixed(2)}h</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>
    </>
  );
}
