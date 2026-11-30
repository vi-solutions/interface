"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRequireAuth } from "@/lib/use-require-auth";
import { useAuth } from "@/lib/auth-context";
import { EmployeeDashboard } from "@/components/employee-dashboard";
import { AppShell } from "@/components/app-shell";
import { DashboardProjectBudgets } from "@/components/dashboard-project-budgets";
import { AssignedTasksSummary } from "@/components/assigned-tasks-summary";
import { Card } from "@/components/ui";
import { formatDateString, todayDateInputValue } from "@/lib/dates";
import { api } from "@/lib/api";
import type {
  ApiListResponse,
  ProjectWithClient,
  Task,
  UpcomingMilestone,
} from "@interface/shared";

interface DashboardData {
  projects: ProjectWithClient[];
}

export default function Home() {
  const { authenticated } = useRequireAuth();
  const { user } = useAuth();
  const router = useRouter();
  const [mobile, setMobile] = useState<boolean | null>(null);
  const employeeMobile = mobile === true && !user?.isAdmin;

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    function update() { setMobile(media.matches); }
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const [data, setData] = useState<DashboardData | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [milestones, setMilestones] = useState<UpcomingMilestone[]>([]);
  const [milestonesLoading, setMilestonesLoading] = useState(true);
  const [milestonesError, setMilestonesError] = useState<string | null>(null);
  const [visibleMilestoneCount, setVisibleMilestoneCount] = useState(5);
  const [visibleTaskCount, setVisibleTaskCount] = useState(5);

  useEffect(() => {
    if (!authenticated || !user || mobile === null) return;
    if (user && user.role === "contractor") {
      router.push("/projects");
      return;
    }
    if (employeeMobile) return;
    setMilestonesLoading(true);
    setMilestonesError(null);
    api<ApiListResponse<UpcomingMilestone>>("/milestones/upcoming")
      .then((res) => setMilestones(res.data))
      .catch((error) =>
        setMilestonesError(
          error instanceof Error ? error.message : "Failed to load milestones",
        ),
      )
      .finally(() => setMilestonesLoading(false));
    api<ApiListResponse<ProjectWithClient>>("/projects").then((projects) => {
      setData({ projects: projects.data });
    });
    api<ApiListResponse<Task>>("/tasks").then((res) => setTasks(res.data));
  }, [authenticated, user, router, mobile, employeeMobile]);

  if (!authenticated || mobile === null) return null;

  const today = todayDateInputValue();
  const visibleMilestones = milestones.slice(0, visibleMilestoneCount);

  const projectById = Object.fromEntries(
    (data?.projects ?? []).map((p) => [p.id, p]),
  );

  // Tasks at ≥ 80% of their hour budget (includes over-budget)
  const nearingCapTasks = tasks
    .filter((t) => t.budgetHours != null && Number(t.budgetHours) > 0)
    .map((t) => ({
      ...t,
      pct: Number(t.loggedHours) / Number(t.budgetHours),
    }))
    .filter((t) => t.pct >= 0.8)
    .sort((a, b) => b.pct - a.pct);

  return (
    <AppShell>
      {employeeMobile ? <div className="mx-auto max-w-6xl"><EmployeeDashboard /></div> : (
      <div className="max-w-6xl mx-auto md:p-8">
        {/* Header */}
        <div className="mb-8 hidden md:block">
          <h1 className="text-3xl font-semibold tracking-tight text-gray-900 dark:text-gray-100">
            Dashboard
          </h1>
        </div>
        <AssignedTasksSummary />

        <section className="mb-6" aria-labelledby="upcoming-milestones-heading">
          <h2
            id="upcoming-milestones-heading"
            className="text-lg font-semibold mb-3"
          >
            Upcoming Milestones
          </h2>
          <Card padding={false} className="overflow-hidden">
            {milestonesLoading ? (
              <p className="p-5 text-sm text-gray-500 dark:text-gray-400">
                Loading milestones…
              </p>
            ) : milestonesError ? (
              <p
                role="alert"
                className="p-5 text-sm text-red-600 dark:text-red-400"
              >
                {milestonesError}
              </p>
            ) : milestones.length === 0 ? (
              <p className="p-5 text-sm text-gray-500 dark:text-gray-400">
                No upcoming milestones with a due date.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[32rem] text-sm">
                    <thead>
                      <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                        <th
                          scope="col"
                          className="px-4 py-2.5 text-left font-medium text-gray-500 dark:text-gray-400"
                        >
                          Milestone
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-2.5 text-left font-medium text-gray-500 dark:text-gray-400"
                        >
                          Project
                        </th>
                        <th
                          scope="col"
                          className="w-40 px-4 py-2.5 text-left font-medium text-gray-500 dark:text-gray-400"
                        >
                          Due date
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleMilestones.map((milestone) => (
                        <tr
                          key={milestone.id}
                          className="linked-row border-b border-gray-100 dark:border-gray-700/50 last:border-0"
                        >
                          <td className="px-4 py-3">
                            <Link
                              href={`/projects/${milestone.projectId}#milestones`}
                              className="row-link font-medium hover:text-emerald-600 dark:hover:text-emerald-400"
                            >
                              {milestone.name}
                            </Link>
                          </td>
                          <td className="px-4 py-3">
                            <Link
                              href={`/projects/${milestone.projectId}`}
                              className="hover:text-emerald-600 dark:hover:text-emerald-400"
                            >
                              {milestone.project.name}
                              {milestone.project.code
                                ? ` - #${milestone.project.code}`
                                : ""}
                            </Link>
                            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                              {milestone.client.name}
                            </p>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                            <time dateTime={milestone.date}>
                              {formatDateString(milestone.date, {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                              })}
                            </time>
                            {milestone.date < today ? (
                              <span className="mt-0.5 block text-xs font-medium text-red-600 dark:text-red-400">
                                Overdue
                              </span>
                            ) : milestone.date === today ? (
                              <span className="mt-0.5 block text-xs font-medium text-amber-600 dark:text-amber-400">
                                Due today
                              </span>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {(milestones.length > visibleMilestoneCount || visibleMilestoneCount > 5) && (
                  <div className="flex gap-4 border-t border-gray-200 dark:border-gray-700 px-4 py-3">
                    {milestones.length > visibleMilestoneCount && (
                    <button
                      type="button"
                      onClick={() => setVisibleMilestoneCount((count) => count + 10)}
                      aria-label="View more milestones"
                      className="text-sm font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                    >
                      View more
                    </button>
                    )}
                    {visibleMilestoneCount > 5 && (
                      <button type="button" onClick={() => setVisibleMilestoneCount(5)}
                        aria-label="View less milestones"
                        className="text-sm font-medium text-emerald-600 hover:underline dark:text-emerald-400">
                        View less
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </Card>
        </section>

        <DashboardProjectBudgets />

        {/* Tasks Nearing Budget */}
        {nearingCapTasks.length > 0 && (
          <div className="mb-6">
            <h2 className="text-lg font-semibold mb-3">
              Project Tasks Nearing Budget
            </h2>
            <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden">
              {nearingCapTasks.slice(0, visibleTaskCount).map((t, i) => {
                const over = t.pct > 1;
                const project = projectById[t.projectId];
                return (
                  <div
                    key={t.id}
                    className={`linked-row px-4 py-3 flex items-center gap-4 ${i < nearingCapTasks.length - 1 ? "border-b border-gray-100 dark:border-gray-700/50" : ""}`}
                  >
                    <div className="flex-1 min-w-0">
                      <Link
                        href={`/projects/${t.projectId}`}
                        className="row-link text-sm font-medium hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors truncate block"
                      >
                        {t.name}
                      </Link>
                      {project && (
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                          {project.name}
                        </p>
                      )}
                    </div>
                    <div className="w-32 shrink-0">
                      <div className="h-1.5 rounded-full bg-gray-100 dark:bg-gray-700 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${over ? "bg-red-500" : "bg-amber-400"}`}
                          style={{ width: `${Math.min(t.pct * 100, 100)}%` }}
                        />
                      </div>
                    </div>
                    <p
                      className={`text-sm tabular-nums font-medium shrink-0 ${over ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400"}`}
                    >
                      {Number(t.loggedHours).toFixed(1)}h /{" "}
                      {Number(t.budgetHours).toFixed(1)}h
                    </p>
                  </div>
                );
              })}
              {(nearingCapTasks.length > visibleTaskCount || visibleTaskCount > 5) && (
                <div className="flex gap-4 border-t border-gray-200 px-4 py-3 dark:border-gray-700">
                  {nearingCapTasks.length > visibleTaskCount && (
                  <button type="button" onClick={() => setVisibleTaskCount((count) => count + 10)}
                    className="text-sm font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                    aria-label="View more project tasks">
                    View more
                  </button>
                  )}
                  {visibleTaskCount > 5 && (
                    <button type="button" onClick={() => setVisibleTaskCount(5)}
                      className="text-sm font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                      aria-label="View less project tasks">
                      View less
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Quick Actions */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {user?.isAdmin && (
            <QuickAction href="/projects/new" label="New Project" icon="+" />
          )}
          {user?.isAdmin && (
            <QuickAction href="/clients/new" label="New Client" icon="+" />
          )}
          <QuickAction href="/time" label="Log Time" icon="⏱" />
          <QuickAction href="/documents" label="Link Document" icon="📎" />
        </div>
      </div>
      )}
    </AppShell>
  );
}

function QuickAction({
  href,
  label,
  icon,
}: {
  href: string;
  label: string;
  icon: string;
}) {
  return (
    <Link
      href={href}
      className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-gray-300 dark:border-gray-600 px-4 py-5 text-center hover:border-[#696D3D] hover:bg-[#F0F2E8] dark:hover:bg-[#696D3D]/10 dark:hover:border-[#696D3D] transition-colors group"
    >
      <span className="text-xl group-hover:scale-110 transition-transform">
        {icon}
      </span>
      <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
        {label}
      </span>
    </Link>
  );
}
