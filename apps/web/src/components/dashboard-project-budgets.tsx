"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { ApiListResponse, ProjectBudgetSummary } from "@interface/shared";
import { api } from "@/lib/api";
import { useRequireAuth } from "@/lib/use-require-auth";
import { Card } from "@/components/ui";

function money(cents: number) {
  return (Number(cents) / 100).toLocaleString("en-CA", { style: "currency", currency: "CAD" });
}

export function DashboardProjectBudgets() {
  const { authenticated, user } = useRequireAuth();
  const [projects, setProjects] = useState<ProjectBudgetSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [visibleCount, setVisibleCount] = useState(5);

  useEffect(() => {
    if (!authenticated || !user || user.role === "contractor") return;
    let active = true;
    setLoading(true);
    setError(null);
    api<ApiListResponse<ProjectBudgetSummary>>("/projects/budget-summary")
      .then((res) => { if (active) setProjects(res.data); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "Failed to load project budgets"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authenticated, user, retry]);

  return (
    <section className="mb-6" aria-labelledby="project-budgets-heading">
      <h2 id="project-budgets-heading" className="mb-3 text-lg font-semibold">Project Budgets</h2>
      <Card padding={false} className="overflow-hidden">
        {loading ? <p className="p-5 text-sm text-gray-500 dark:text-gray-400">Loading project budgets…</p> : error ? (
          <div className="p-5 text-sm">
            <p role="alert" className="text-red-600 dark:text-red-400">{error}</p>
            <button type="button" onClick={() => setRetry((value) => value + 1)} className="mt-2 font-medium text-emerald-600 hover:underline dark:text-emerald-400">Retry</button>
          </div>
        ) : projects.length === 0 ? <p className="p-5 text-sm text-gray-500 dark:text-gray-400">No active projects with a budget.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[24rem] text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800/50">
                  <th scope="col" className="px-4 py-2.5 text-left font-medium text-gray-500 dark:text-gray-400">Project</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium text-gray-500 dark:text-gray-400">Budget</th>
                </tr>
              </thead>
              <tbody>
                {projects.slice(0, visibleCount).map((project) => (
                  <tr key={project.id} className="linked-row border-b border-gray-100 last:border-0 dark:border-gray-700/50">
                    <td className="px-4 py-3">
                      <Link href={`/projects/${project.id}?tab=overview#project-budgets-heading`} className="row-link font-medium hover:text-emerald-600 dark:hover:text-emerald-400">{project.name}{project.code ? ` - #${project.code}` : ""}</Link>
                      <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{project.client.name}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                      {project.budgetHours != null && project.remainingHours != null ? <>
                        <p className={`font-semibold ${project.remainingHours < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}>
                          {Math.abs(Number(project.remainingHours)).toFixed(2)}h {project.remainingHours < 0 ? "over budget" : "remaining"}
                        </p>
                        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{Number(project.usedHours).toFixed(2)}h used / {Number(project.budgetHours).toFixed(2)}h budget</p>
                      </> : user?.isAdmin && project.budgetCents != null && project.remainingCents != null && project.budgetUsedCents != null ? <>
                        <p className={`font-semibold ${project.remainingCents < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}>
                          {money(Math.abs(project.remainingCents))} {project.remainingCents < 0 ? "over budget" : "remaining"}
                        </p>
                        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{money(project.budgetUsedCents)} used / {money(project.budgetCents)} budget</p>
                      </> : <span className="text-gray-400 dark:text-gray-500">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {(projects.length > visibleCount || visibleCount > 5) && (
              <div className="flex gap-4 border-t border-gray-200 px-4 py-3 dark:border-gray-700">
                {projects.length > visibleCount && (
                <button type="button" onClick={() => setVisibleCount((count) => count + 10)}
                  className="text-sm font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                  aria-label="View more project budgets">
                  View more
                </button>
                )}
                {visibleCount > 5 && (
                  <button type="button" onClick={() => setVisibleCount(5)}
                    className="text-sm font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                    aria-label="View less project budgets">
                    View less
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </Card>
    </section>
  );
}
