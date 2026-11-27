"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { ApiListResponse, Todo } from "@interface/shared";
import { api } from "@/lib/api";
import { formatDateString, todayDateInputValue } from "@/lib/dates";
import { useRequireAuth } from "@/lib/use-require-auth";
import { useToast } from "@/lib/toast-context";
import { Card } from "@/components/ui";

export function AssignedTasksSummary({ tasksHref = "/todos" }: { tasksHref?: string }) {
  const { authenticated, user } = useRequireAuth();
  const { addToast } = useToast();
  const [tasks, setTasks] = useState<Todo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!authenticated || !user) return;
    let active = true;
    setLoading(true);
    setError(null);
    setTasks([]);
    api<ApiListResponse<Todo>>("/todos/mine")
      .then((response) => { if (active) setTasks(response.data.filter((task) => !task.completedAt)); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "Failed to load tasks"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authenticated, user?.id, reload]);

  if (!authenticated || !user) return null;

  async function complete(task: Todo) {
    setBusyId(task.id);
    setError(null);
    try {
      await api(`/todos/${task.id}`, { method: "PATCH", body: JSON.stringify({ completed: true }) });
      setTasks((items) => items.filter((item) => item.id !== task.id));
      addToast("Task completed");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to complete task");
    } finally {
      setBusyId(null);
    }
  }

  const today = todayDateInputValue();
  const href = `${tasksHref}?assignedTo=me`;

  return (
    <section className="mb-6" aria-label="My tasks">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold sm:text-lg">My Tasks{!loading && tasks.length > 0 ? ` (${tasks.length})` : ""}</h2>
        <Link href={href} className="text-sm font-medium text-emerald-600 dark:text-emerald-400 hover:underline">View tasks</Link>
      </div>
      <Card padding={false} className="overflow-hidden">
        {error && (
          <div role="alert" className="border-b border-gray-200 dark:border-gray-700 px-4 py-3 text-sm text-red-600 dark:text-red-400">
            <p>{error}</p>
            <button type="button" onClick={() => setReload((value) => value + 1)} className="mt-1 font-medium underline">Refresh tasks</button>
          </div>
        )}
        {loading ? (
          <p className="p-4 text-sm text-gray-500 dark:text-gray-400">Loading tasks…</p>
        ) : !error && tasks.length === 0 ? (
          <p className="p-4 text-sm text-gray-500 dark:text-gray-400">No open tasks.</p>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-700/50">
            {tasks.slice(0, 5).map((task) => (
              <li key={task.id} className="linked-row flex items-start justify-between gap-3 px-3 py-3 sm:px-4">
                <div className="min-w-0">
                  <Link href={href} className="row-link break-words text-sm font-medium hover:text-emerald-600 dark:hover:text-emerald-400">{task.title}</Link>
                  {task.description && <p className="mt-0.5 line-clamp-2 break-words text-xs text-gray-500 dark:text-gray-400">{task.description}</p>}
                  {task.dueDate && (
                    <p className={`mt-1 text-xs tabular-nums ${task.dueDate < today ? "font-medium text-red-600 dark:text-red-400" : "text-gray-500 dark:text-gray-400"}`}>
                      Due {formatDateString(task.dueDate)}{task.dueDate < today ? " · Overdue" : task.dueDate === today ? " · Today" : ""}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => complete(task)}
                  disabled={Boolean(busyId)}
                  aria-label={`Complete task: ${task.title}`}
                  className="shrink-0 rounded-lg border border-emerald-300 dark:border-emerald-800 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-50"
                >
                  {busyId === task.id ? "Saving…" : "Complete"}
                </button>
              </li>
            ))}
          </ul>
        )}
        {!loading && tasks.length > 5 && (
          <div className="border-t border-gray-200 dark:border-gray-700 px-4 py-3">
            <Link href={href} className="text-sm font-medium text-emerald-600 dark:text-emerald-400 hover:underline">View all {tasks.length} tasks</Link>
          </div>
        )}
      </Card>
    </section>
  );
}
