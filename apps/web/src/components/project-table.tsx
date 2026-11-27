"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import type { ProjectStatus, ProjectWithClient } from "@interface/shared";
import { formatDateString } from "@/lib/dates";
import { Badge, EmptyState } from "@/components/ui";

type SortBy = "name" | "code" | "client" | "projectManager" | "status" | "createdAt";
type SortDirection = "asc" | "desc";

const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  draft: "Draft",
  active: "Active",
  "on-hold": "On hold",
  completed: "Completed",
  archived: "Archived",
};

const PROJECT_STATUS_ORDER: ProjectStatus[] = [
  "active",
  "on-hold",
  "draft",
  "completed",
  "archived",
];

interface ProjectTableProps {
  projects: ProjectWithClient[];
  emptyMessage?: string;
  framed?: boolean;
  maxRows?: number;
  showStatusFilter?: boolean;
  showArchivedStatus?: boolean;
}

export function ProjectTable({
  projects,
  emptyMessage = "No projects yet.",
  framed = true,
  maxRows,
  showStatusFilter = false,
  showArchivedStatus = true,
}: ProjectTableProps) {
  const [sortBy, setSortBy] = useState<SortBy>("createdAt");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [selectedStatuses, setSelectedStatuses] = useState<Set<ProjectStatus>>(
    () => new Set(PROJECT_STATUS_ORDER.filter((status) => !showStatusFilter || status !== "completed")),
  );
  const [statusOpen, setStatusOpen] = useState(false);
  const statusControl = useRef<HTMLDivElement>(null);
  const statusButton = useRef<HTMLButtonElement>(null);
  const statusPanelId = useId();
  const availableStatuses = PROJECT_STATUS_ORDER.filter((status) => showArchivedStatus || status !== "archived");
  const selectedStatusCount = availableStatuses.filter((status) => selectedStatuses.has(status)).length;

  useEffect(() => {
    if (!statusOpen) return;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !statusControl.current?.contains(event.target)) setStatusOpen(false);
    }
    function dismissEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setStatusOpen(false);
        statusButton.current?.focus();
      }
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissEscape);
    };
  }, [statusOpen]);
  const [search, setSearch] = useState("");

  const query = search.trim().toLowerCase();

  const filteredProjects = projects
    .filter(
      (project) => selectedStatuses.has(project.status),
    )
    .filter((project) => {
      if (!query) return true;
      return (
        project.name.toLowerCase().includes(query) ||
        (project.code ?? "").toLowerCase().includes(query) ||
        project.client.name.toLowerCase().includes(query) ||
        (project.projectManager?.name ?? "").toLowerCase().includes(query)
      );
    });

  const sortedProjects = [...filteredProjects].sort((a, b) => {
    let result = 0;

    if (sortBy === "name") {
      result = a.name.localeCompare(b.name);
    } else if (sortBy === "code") {
      result = (a.code ?? "").localeCompare(b.code ?? "");
    } else if (sortBy === "client") {
      result =
        a.client.name.localeCompare(b.client.name) ||
        a.name.localeCompare(b.name);
    } else if (sortBy === "projectManager") {
      result =
        (a.projectManager?.name ?? "").localeCompare(
          b.projectManager?.name ?? "",
        ) || a.name.localeCompare(b.name);
    } else if (sortBy === "createdAt") {
      result =
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    } else {
      result =
        PROJECT_STATUS_ORDER.indexOf(a.status) -
          PROJECT_STATUS_ORDER.indexOf(b.status) ||
        a.name.localeCompare(b.name);
    }

    return sortDirection === "asc" ? result : -result;
  });

  const visibleProjects =
    maxRows != null ? sortedProjects.slice(0, maxRows) : sortedProjects;

  function handleSort(nextSortBy: SortBy) {
    if (nextSortBy === sortBy) {
      setSortDirection((direction) => (direction === "asc" ? "desc" : "asc"));
      return;
    }
    setSortBy(nextSortBy);
    setSortDirection("asc");
  }

  if (projects.length === 0) {
    return <EmptyState message={emptyMessage} />;
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-48">
          <input
            type="search"
            aria-label="Search projects"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects, codes, clients, PMs…"
            className="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
          />
        </div>
        {showStatusFilter && (
          <div className="relative" ref={statusControl}>
            <button
              ref={statusButton}
              type="button"
              aria-label="Filter project status"
              aria-expanded={statusOpen}
              aria-controls={statusPanelId}
              onClick={() => setStatusOpen((open) => !open)}
              className="flex items-center gap-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              Status ({selectedStatusCount}/{availableStatuses.length})
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4">
                <path d="m5 7.5 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {statusOpen && (
              <div id={statusPanelId} className="absolute right-0 z-30 mt-2 w-56 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-2 shadow-lg">
                <div className="mb-1 flex justify-between gap-3 border-b border-gray-100 dark:border-gray-700 px-2 pb-2 text-xs">
                  <button type="button" onClick={() => setSelectedStatuses(new Set(availableStatuses))} className="font-medium text-emerald-600 dark:text-emerald-400 hover:underline">Select all</button>
                  <button type="button" onClick={() => setSelectedStatuses(new Set())} className="text-gray-500 dark:text-gray-400 hover:underline">Clear</button>
                </div>
                <fieldset>
                  <legend className="sr-only">Project statuses</legend>
                  {availableStatuses.map((status) => (
                    <label key={status} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-gray-50 dark:hover:bg-gray-700">
                      <input
                        type="checkbox"
                        checked={selectedStatuses.has(status)}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setSelectedStatuses((previous) => {
                            const next = new Set(previous);
                            if (checked) next.add(status); else next.delete(status);
                            return next;
                          });
                        }}
                        className="accent-emerald-600"
                      />
                      {PROJECT_STATUS_LABELS[status]}
                    </label>
                  ))}
                </fieldset>
              </div>
            )}
          </div>
        )}
      </div>

      {visibleProjects.length === 0 ? (
        <EmptyState
          message={
            selectedStatusCount === 0
              ? "Select at least one status to show projects."
              : query ? "No projects match your search and selected statuses."
                : "No projects match the selected statuses."
          }
        />
      ) : (
        <div
          className={
            framed
              ? "overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
              : "overflow-hidden"
          }
        >
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                <SortableHeader
                  label="Project"
                  sortKey="name"
                  activeSortKey={sortBy}
                  direction={sortDirection}
                  onSort={handleSort}
                />
                <SortableHeader
                  label="Code"
                  sortKey="code"
                  activeSortKey={sortBy}
                  direction={sortDirection}
                  onSort={handleSort}
                />
                <SortableHeader
                  label="Client"
                  sortKey="client"
                  activeSortKey={sortBy}
                  direction={sortDirection}
                  onSort={handleSort}
                />
                <SortableHeader
                  label="PM"
                  sortKey="projectManager"
                  activeSortKey={sortBy}
                  direction={sortDirection}
                  onSort={handleSort}
                />
                <SortableHeader
                  label="Status"
                  sortKey="status"
                  activeSortKey={sortBy}
                  direction={sortDirection}
                  onSort={handleSort}
                />
                <SortableHeader
                  label="Created"
                  sortKey="createdAt"
                  activeSortKey={sortBy}
                  direction={sortDirection}
                  onSort={handleSort}
                />
              </tr>
            </thead>
            <tbody>
              {visibleProjects.map((project) => (
                <tr
                  key={project.id}
                  className="linked-row border-b border-gray-100 dark:border-gray-700/50 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-700/30 focus-within:bg-gray-50 dark:focus-within:bg-gray-700/30 transition-colors"
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/projects/${project.id}`}
                      className="row-link font-medium hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                    >
                      {project.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-gray-500 dark:text-gray-400 font-mono text-xs whitespace-nowrap">
                    {project.code ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-300">
                    {project.client.name}
                  </td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-300">
                    {project.projectManager?.name ?? "-"}
                  </td>
                  <td className="px-4 py-3">
                    <Badge>{PROJECT_STATUS_LABELS[project.status]}</Badge>
                  </td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-300 whitespace-nowrap">
                    {formatDateString(project.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function SortableHeader({
  label,
  sortKey,
  activeSortKey,
  direction,
  onSort,
}: {
  label: string;
  sortKey: SortBy;
  activeSortKey: SortBy;
  direction: SortDirection;
  onSort: (sortKey: SortBy) => void;
}) {
  const active = sortKey === activeSortKey;

  return (
    <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="flex w-full items-center justify-between gap-3 hover:text-gray-900 dark:hover:text-gray-100 transition-colors"
      >
        {label}
        {active && (
          <span
            className="text-[10px] leading-none text-gray-900 dark:text-gray-100"
            aria-hidden="true"
          >
            {direction === "asc" ? "▲" : "▼"}
          </span>
        )}
      </button>
    </th>
  );
}
