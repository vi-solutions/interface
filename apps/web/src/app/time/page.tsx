"use client";

import { Button } from "@/components/ui/button";
import { PencilIcon } from "@/components/pencil-icon";

import { Suspense, useEffect, useState, useCallback, useRef } from "react";
import { useSearchParams } from "next/navigation";
import type {
  ApiResponse,
  ApiListResponse,
  ProjectWithClient,
  TimeEntryWithDetails,
  CreateTimeEntryDto,
  UpdateTimeEntryDto,
  User,
  Task,
} from "@interface/shared";
import { api } from "@/lib/api";
import {
  formatDateString,
  toDateInputValue,
  todayDateInputValue,
} from "@/lib/dates";
import { useRequireAuth } from "@/lib/use-require-auth";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/lib/toast-context";
import { AppShell } from "@/components/app-shell";

export default function TimePage() {
  return <Suspense fallback={<p className="p-3 text-sm text-gray-500">Loading time entries…</p>}><TimePageContent /></Suspense>;
}

function TimePageContent() {
  const searchParams = useSearchParams();
  const requestedEntry = searchParams.get("entry");
  const openedEntry = useRef<string | null>(null);
  const { authenticated } = useRequireAuth();
  const { user: currentUser } = useAuth();
  const { addToast } = useToast();

  const [entries, setEntries] = useState<TimeEntryWithDetails[]>([]);
  const [entriesError, setEntriesError] = useState<string | null>(null);
  const entriesRequest = useRef(0);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [projects, setProjects] = useState<ProjectWithClient[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTasks, setEditTasks] = useState<Task[]>([]);
  const [editForm, setEditForm] = useState<{
    projectId: string;
    userId: string;
    taskId: string;
    date: string;
    hours: string;
    description: string;
    billable: boolean;
  } | null>(null);

  const loadEntries = useCallback(() => {
    const request = ++entriesRequest.current;
    setLoadingEntries(true);
    setEntriesError(null);
    api<ApiListResponse<TimeEntryWithDetails>>("/time-entries?all=true")
      .then((res) => {
        if (request === entriesRequest.current) setEntries(res.data);
      })
      .catch((error) => {
        if (request !== entriesRequest.current) return;
        setEntriesError(
          error instanceof Error
            ? error.message
            : "Failed to load time entries",
        );
      })
      .finally(() => {
        if (request === entriesRequest.current) setLoadingEntries(false);
      });
  }, []);

  useEffect(() => {
    if (!authenticated || !currentUser) return;
    loadEntries();
  }, [authenticated, currentUser, loadEntries]);

  useEffect(() => {
    if (!authenticated || !currentUser) return;
    const projectsUrl = currentUser.isAdmin
      ? "/projects"
      : `/projects?userId=${currentUser.id}`;
    api<ApiListResponse<ProjectWithClient>>(projectsUrl)
      .then((res) => setProjects(res.data))
      .catch(() => {});
    api<ApiListResponse<User>>("/users")
      .then((res) => setUsers(res.data))
      .catch(() => {});
  }, [authenticated, currentUser]);

  useEffect(() => {
    if (!selectedProjectId) {
      setTasks([]);
      return;
    }
    api<ApiListResponse<Task>>(`/tasks?projectId=${selectedProjectId}`)
      .then((res) => setTasks(res.data))
      .catch(() => setTasks([]));
  }, [selectedProjectId]);

  useEffect(() => {
    if (showForm) document.querySelector<HTMLSelectElement>("#log-time-form select[name=projectId]")?.focus({ preventScroll: true });
  }, [showForm]);

  useEffect(() => {
    openedEntry.current = null;
  }, [requestedEntry]);

  useEffect(() => {
    if (!requestedEntry || openedEntry.current === requestedEntry || loadingEntries || !currentUser) return;
    const entry = entries.find((item) => item.id === requestedEntry);
    if (!entry) return;
    openedEntry.current = requestedEntry;
    if (!entry.locked && (currentUser.isAdmin || entry.userId === currentUser.id)) startEdit(entry);
    const frame = requestAnimationFrame(() => document.getElementById(`time-entry-${entry.id}`)?.scrollIntoView({ block: "nearest" }));
    return () => cancelAnimationFrame(frame);
  }, [requestedEntry, entries, loadingEntries, currentUser]);

  if (!authenticated) return null;

  // Group entries by date for the timeline view
  const byDate = entries.reduce<Record<string, TimeEntryWithDetails[]>>(
    (acc, entry) => {
      const d = toDateInputValue(entry.date);
      if (!acc[d]) acc[d] = [];
      acc[d].push(entry);
      return acc;
    },
    {},
  );

  const totalHours = entries.reduce((sum, e) => sum + Number(e.hours), 0);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);

    const element = e.currentTarget;
    const form = new FormData(element);
    const dto: CreateTimeEntryDto = {
      projectId: form.get("projectId") as string,
      userId: currentUser?.isAdmin
        ? (form.get("userId") as string)
        : (currentUser?.id ?? ""),
      date: form.get("date") as string,
      hours: parseFloat(form.get("hours") as string),
      description: (form.get("description") as string) || undefined,
      billable: form.get("billable") === "on",
      taskId: (form.get("taskId") as string) || undefined,
    };

    try {
      await api<ApiResponse<TimeEntryWithDetails>>("/time-entries", {
        method: "POST",
        body: JSON.stringify(dto),
      });
      addToast("Time entry logged");
      setShowForm(false);
      setSelectedProjectId("");
      element.reset();
      loadEntries();
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : "Failed to save time entry",
        "error",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(entryId: string) {
    if (!window.confirm("Delete this time entry? This cannot be undone.")) return;
    try {
      await api(`/time-entries/${entryId}`, { method: "DELETE" });
      addToast("Time entry deleted");
      loadEntries();
    } catch {
      addToast("Failed to delete entry", "error");
    }
  }

  function startEdit(entry: TimeEntryWithDetails) {
    setEditingId(entry.id);
    setEditForm({
      projectId: entry.projectId,
      userId: entry.userId,
      taskId: entry.taskId ?? "",
      date: toDateInputValue(entry.date),
      hours: String(entry.hours),
      description: entry.description ?? "",
      billable: entry.billable,
    });
    api<ApiListResponse<Task>>(`/tasks?projectId=${entry.projectId}`)
      .then((res) => setEditTasks(res.data))
      .catch(() => setEditTasks([]));
  }

  async function handleEditSave() {
    if (!editingId || !editForm) return;
    setSaving(true);
    const dto: UpdateTimeEntryDto = {
      projectId: editForm.projectId,
      userId: editForm.userId,
      taskId: editForm.taskId || undefined,
      date: editForm.date,
      hours: parseFloat(editForm.hours),
      description: editForm.description || undefined,
      billable: editForm.billable,
    };
    try {
      await api<ApiResponse<TimeEntryWithDetails>>(
        `/time-entries/${editingId}`,
        { method: "PUT", body: JSON.stringify(dto) },
      );
      addToast("Time entry updated");
      setEditingId(null);
      setEditForm(null);
      loadEntries();
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : "Failed to update entry",
        "error",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell>
      <div className="max-w-5xl mx-auto md:p-8">
        <div className="mb-5 flex items-center gap-3 sm:mb-8">
          <h1 className="mr-auto hidden text-2xl font-bold md:block">Time Tracking</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400" aria-label="Total logged hours">
            Total logged <span className="ml-1 whitespace-nowrap font-semibold tabular-nums text-gray-900 dark:text-gray-100">{loadingEntries || entriesError ? "—" : `${totalHours.toFixed(2)}h`}</span>
          </p>
          <button type="button" onClick={() => setShowForm((open) => !open)} disabled={saving} aria-expanded={showForm} aria-controls="log-time-form" className="ml-auto shrink-0 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
            {showForm ? "Cancel" : "+ Time"}
          </button>
        </div>

        {/* ── Log Time Form ── */}
        <form
          id="log-time-form"
          aria-label="Log time"
          hidden={!showForm}
          onSubmit={handleSubmit}
          className="mb-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-2 md:mb-8 md:p-5"
        >
          <div
            className={`grid grid-cols-1 gap-2 md:gap-4 sm:grid-cols-2 ${currentUser?.isAdmin ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}
          >
            <div>
              <label className="block text-sm font-medium mb-1">
                Project <span className="text-red-500">*</span>
              </label>
              <select
                name="projectId"
                required
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="select-inset-caret min-w-0 max-w-full w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white pl-3 pr-10 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
              >
                <option value="">Select project…</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.code ? ` - #${p.code}` : ""}
                  </option>
                ))}
              </select>
            </div>

            {tasks.length > 0 && (
              <div>
                <label className="block text-sm font-medium mb-1">
                  Project Task
                </label>
                <select
                  name="taskId"
                  className="select-inset-caret min-w-0 max-w-full w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white pl-3 pr-10 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                >
                  <option value="">No project task</option>
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                      {!t.countsTowardBudget ? " (budget exempt)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium mb-1">
                Date <span className="text-red-500">*</span>
              </label>
              <input
                name="date"
                type="date"
                required
                defaultValue={todayDateInputValue()}
                className="h-[38px] date-input min-w-0 max-w-full w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
              />
            </div>

            {currentUser?.isAdmin && (
              <div>
                <label className="block text-sm font-medium mb-1">
                  Employee <span className="text-red-500">*</span>
                </label>
                <select
                  name="userId"
                  required
                  defaultValue={currentUser?.id ?? ""}
                  className="select-inset-caret min-w-0 max-w-full w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white pl-3 pr-10 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                >
                  <option value="">Select…</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="mt-2 grid grid-cols-1 gap-2 md:mt-4 md:gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <div className="flex items-end gap-4">
              <div className="w-20 shrink-0">
                <label className="block text-sm font-medium mb-1">
                  Hours <span className="text-red-500">*</span>
                </label>
                <input
                  name="hours"
                  type="number"
                  step="0.25"
                  min="0.25"
                  required
                  placeholder="2.5"
                  className="min-w-0 max-w-full w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                />
              </div>
              <label className="flex shrink-0 items-center gap-2 pb-2 text-sm">
                <input
                  name="billable"
                  type="checkbox"
                  defaultChecked
                  className="accent-emerald-600"
                />
                Billable
              </label>
            </div>
            <div className="min-w-0">
              <label className="block text-sm font-medium mb-1">
                Description
              </label>
              <input
                name="description"
                placeholder="What did you work on?"
                className="min-w-0 max-w-full w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
              />
            </div>
          </div>

          <div className="mt-4">
            <Button variant="secondary"
              type="submit"
              disabled={saving}

            >
              {saving ? "Saving…" : "Log Entry"}
            </Button>
          </div>
        </form>

        {/* ── Entries grouped by date ── */}
        {loadingEntries ? (
          <p className="py-12 text-center text-sm text-gray-500 dark:text-gray-400">
            Loading time entries…
          </p>
        ) : entriesError ? (
          <div
            role="alert"
            className="rounded-lg bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-600 dark:text-red-400"
          >
            <p>{entriesError}</p>
            <button
              type="button"
              onClick={loadEntries}
              className="mt-2 font-medium underline"
            >
              Try again
            </button>
          </div>
        ) : entries.length === 0 ? (
          <p className="text-gray-500 dark:text-gray-400 text-sm text-center py-12">
            No time entries yet. Use “+ Time” to log your first entry.
          </p>
        ) : (
          <div className="space-y-6">
            {Object.entries(byDate).map(([date, dayEntries]) => {
              const dayTotal = dayEntries.reduce(
                (s, e) => s + Number(e.hours),
                0,
              );
              return (
                <div key={date}>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                      {formatDateString(date, {
                        weekday: "short",
                        month: "short",
                        day: "numeric",
                      })}
                    </h3>
                    <span className="text-sm font-medium text-gray-500 dark:text-gray-400 tabular-nums">
                      {dayTotal.toFixed(2)}h
                    </span>
                  </div>
                  <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden divide-y divide-gray-100 dark:divide-gray-700/50">
                    {dayEntries.map((entry) =>
                      editingId === entry.id && editForm ? (
                        <div
                          key={entry.id}
                          id={`time-entry-${entry.id}`}
                          className="min-w-0 space-y-2 p-2 pb-4 text-sm md:space-y-3 md:px-4 md:py-3 md:pb-5"
                        >
                          <div className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-4 [&>div]:min-w-0">
                            <div className="col-span-2 md:col-span-1">
                              <label className="block text-xs font-medium mb-1">
                                Project
                              </label>
                              <select
                                value={editForm.projectId}
                                onChange={(e) => {
                                  setEditForm((f) =>
                                    f
                                      ? {
                                          ...f,
                                          projectId: e.target.value,
                                          taskId: "",
                                        }
                                      : f,
                                  );
                                  api<ApiListResponse<Task>>(
                                    `/tasks?projectId=${e.target.value}`,
                                  )
                                    .then((res) => setEditTasks(res.data))
                                    .catch(() => setEditTasks([]));
                                }}
                                className="select-inset-caret min-w-0 max-w-full w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white pl-2 pr-10 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              >
                                {projects.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                    {p.code ? ` - #${p.code}` : ""}
                                  </option>
                                ))}
                              </select>
                            </div>
                            {currentUser?.isAdmin && (
                              <div className="col-span-2 md:col-span-1">
                                <label className="block text-xs font-medium mb-1">
                                  Employee
                                </label>
                                <select
                                  value={editForm.userId}
                                  onChange={(e) =>
                                    setEditForm((f) =>
                                      f ? { ...f, userId: e.target.value } : f,
                                    )
                                  }
                                  className="select-inset-caret min-w-0 max-w-full w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white pl-2 pr-10 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                >
                                  {users.map((u) => (
                                    <option key={u.id} value={u.id}>
                                      {u.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                            <div className="col-span-2 md:col-span-1">
                              <label className="block text-xs font-medium mb-1">
                                Project Task
                              </label>
                              <select
                                value={editForm.taskId}
                                onChange={(e) =>
                                  setEditForm((f) =>
                                    f ? { ...f, taskId: e.target.value } : f,
                                  )
                                }
                                className="select-inset-caret min-w-0 max-w-full w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white pl-2 pr-10 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              >
                                <option value="">No project task</option>
                                {editTasks.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name}
                                    {!t.countsTowardBudget
                                      ? " (budget exempt)"
                                      : ""}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="col-span-2 flex min-w-0 gap-[5px] md:contents">
                            <div className="min-w-0 w-0 flex-1 md:w-auto">
                              <label className="block text-xs font-medium mb-1">
                                Date
                              </label>
                              <input
                                type="date"
                                value={editForm.date}
                                onChange={(e) =>
                                  setEditForm((f) =>
                                    f ? { ...f, date: e.target.value } : f,
                                  )
                                }
                                className="h-[34px] date-input min-w-0 max-w-full w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              />
                            </div>
                            <div className="w-16 min-w-0 shrink-0 md:w-auto">
                              <label className="block text-xs font-medium mb-1">
                                Hours
                              </label>
                              <input
                                type="number"
                                step="0.25"
                                min="0.25"
                                value={editForm.hours}
                                onChange={(e) =>
                                  setEditForm((f) =>
                                    f ? { ...f, hours: e.target.value } : f,
                                  )
                                }
                                className="min-w-0 max-w-full w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              />
                            </div>
                            </div>
                            <div className="col-span-2">
                              <label className="block text-xs font-medium mb-1">
                                Description
                              </label>
                              <input
                                type="text"
                                value={editForm.description}
                                onChange={(e) =>
                                  setEditForm((f) =>
                                    f
                                      ? { ...f, description: e.target.value }
                                      : f,
                                  )
                                }
                                className="min-w-0 max-w-full w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center md:gap-3">
                            <label className="col-span-2 flex items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={editForm.billable}
                                onChange={(e) =>
                                  setEditForm((f) =>
                                    f
                                      ? { ...f, billable: e.target.checked }
                                      : f,
                                  )
                                }
                                className="accent-emerald-600"
                              />
                              Billable
                            </label>
                            <Button variant="secondary"
                              onClick={handleEditSave}
                              disabled={saving}
                              className="min-h-10 min-w-0"
                            >
                              {saving ? "Saving…" : "Save"}
                            </Button>
                            <button
                              onClick={() => {
                                setEditingId(null);
                                setEditForm(null);
                              }}
                              className="min-h-10 min-w-0 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div
                          key={entry.id}
                          id={`time-entry-${entry.id}`}
                          className="hover-action-row flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 text-sm sm:flex-nowrap sm:gap-4 sm:px-4"
                        >
                          <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate font-medium">{entry.project.name}</span>
                              {entry.billable ? (
                                <span className="inline-block h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                              ) : (
                                <span className="inline-block h-2 w-2 rounded-full bg-gray-300 dark:bg-gray-600 shrink-0" />
                              )}
                            </div>
                            {entry.description && (
                              <p className="text-gray-500 dark:text-gray-400 text-xs mt-0.5 truncate">
                                {entry.description}
                              </p>
                            )}
                          </div>
                          {entry.task && (
                            <span className="text-xs text-emerald-700 dark:text-emerald-300 whitespace-nowrap bg-emerald-50 dark:bg-emerald-900/30 px-2 py-0.5 rounded">
                              {entry.task.name}
                            </span>
                          )}
                          {currentUser?.isAdmin && <span className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
                            {entry.user.name}
                          </span>}
                          <span className="ml-auto font-medium tabular-nums whitespace-nowrap sm:ml-0">
                            {Number(entry.hours).toFixed(2)}h
                          </span>
                          {(currentUser?.isAdmin || entry.userId === currentUser?.id) && !entry.locked && (
                            <button
                              type="button"
                              onClick={() => startEdit(entry)}
                              aria-label={`Edit time entry for ${entry.project.name} on ${formatDateString(entry.date)}`}
                              title={`Edit time entry for ${entry.project.name} on ${formatDateString(entry.date)}`}
                              className="hover-row-action shrink-0 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                            ><PencilIcon /></button>
                          )}
                          <button title="Delete entry"
                            onClick={() => handleDelete(entry.id)}
                            className="hover-row-action text-gray-400 hover:text-red-500 transition-colors shrink-0"
                            aria-label="Delete entry"
                          >
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              viewBox="0 0 20 20"
                              fill="currentColor"
                              className="h-4 w-4"
                            >
                              <path
                                fillRule="evenodd"
                                d="M8.75 1A2.75 2.75 0 0 0 6 3.75v.443c-.795.077-1.584.176-2.365.298a.75.75 0 1 0 .23 1.482l.149-.022.841 10.518A2.75 2.75 0 0 0 7.596 19h4.807a2.75 2.75 0 0 0 2.742-2.53l.841-10.52.149.023a.75.75 0 0 0 .23-1.482A41.03 41.03 0 0 0 14 4.193V3.75A2.75 2.75 0 0 0 11.25 1h-2.5ZM10 4c.84 0 1.673.025 2.5.075V3.75c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4ZM8.58 7.72a.75.75 0 0 0-1.5.06l.3 7.5a.75.75 0 1 0 1.5-.06l-.3-7.5Zm4.34.06a.75.75 0 1 0-1.5-.06l-.3 7.5a.75.75 0 1 0 1.5.06l.3-7.5Z"
                                clipRule="evenodd"
                              />
                            </svg>
                          </button>
                        </div>
                      ),
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
