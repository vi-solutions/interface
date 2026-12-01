"use client";

import { Button } from "@/components/ui/button";

import { MoveIcon } from "@/components/move-icon";



import { TrashIcon } from "@/components/trash-icon";
import { PencilIcon } from "@/components/pencil-icon";
import { Suspense, Fragment, useEffect, useState, useCallback } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import type {
  ApiResponse,
  ApiListResponse,
  ProjectWithClient,
  ProjectBudgetSummary,
  TimeEntryWithUser,
  CreateTimeEntryDto,
  UpdateTimeEntryDto,
  DocumentWithDetails,
  UserExpenseWithDetails,
  CreateUserExpenseDto,
  UpdateUserExpenseDto,
  ProjectExpense,
  Milestone,
  ProjectContactWithDetails,
  Task,
  TaskUserBudgetWithUser,
  ProjectUserRateWithUser,
  User,
  ProjectNoteWithAuthor,
  InvoiceListItem,
} from "@interface/shared";
import { api, apiUpload } from "@/lib/api";
import { projectTaskBudget } from "@/lib/project-task-budget";
import { roundedTimeSpendCents } from "@/lib/rounded-time-spend";
import {
  formatDateString,
  localDateFromDateString,
  toDateInputValue,
  todayDateInputValue,
} from "@/lib/dates";
import { useRequireAuth } from "@/lib/use-require-auth";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/lib/toast-context";
import { AppShell } from "@/components/app-shell";
import { ProjectTabs, PROJECT_TABS, type ProjectTab } from "@/components/project-tabs";
import { MilestoneStatus } from "@/components/milestone-status";
import { MilestoneEditor } from "@/components/milestone-editor";
import { ProjectRecordsManager } from "@/components/project-records-manager";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002";

function weekStartKey(iso: string) {
  const date = localDateFromDateString(iso);
  const day = date.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + mondayOffset);
  return date.toLocaleDateString("en-CA");
}

function formatWeekLabel(iso: string) {
  return formatDateString(iso, {
    day: "numeric",
  });
}

function formatMonthLabel(iso: string) {
  return formatDateString(iso, {
    month: "short",
  });
}

function formatCurrency(cents: number) {
  return `$${(cents / 100).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function ProjectDetailPage() {
  return <Suspense fallback={<p className="p-8 text-gray-500">Loading project…</p>}><ProjectDetailContent /></Suspense>;
}

function ProjectDetailContent() {
  const { authenticated } = useRequireAuth();
  const { user: currentUser } = useAuth();
  const { addToast } = useToast();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get("tab") === "documents-notes" ? "documents" : searchParams.get("tab");
  const activeTab: ProjectTab = PROJECT_TABS.find((tab) => tab.id === requestedTab && (!["configuration", "invoices"].includes(tab.id) || currentUser?.isAdmin))?.id ?? "overview";

  function selectTab(tab: ProjectTab) {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    url.hash = "";
    router.push(`${url.pathname}${url.search}`, { scroll: false });
  }

  useEffect(() => {
    const legacyTabs: Record<string, ProjectTab> = { milestones: "work", "project-tasks": "work", documents: "documents", notes: "overview", invoices: "invoices", expenses: "time-expenses", time: "time-expenses" };
    const hash = window.location.hash.slice(1);
    const legacyTab = legacyTabs[hash];
    if (!legacyTab || (searchParams.has("tab") && hash !== "notes") || searchParams.get("tab") === legacyTab) return;
    const url = new URL(window.location.href);
    url.searchParams.set("tab", legacyTab);
    router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
  }, [router, searchParams]);
  const [project, setProject] = useState<ProjectWithClient | null>(null);
  const [projectBudgetSummary, setProjectBudgetSummary] = useState<ProjectBudgetSummary | null>();
  const [availableProjects, setAvailableProjects] = useState<
    ProjectWithClient[]
  >([]);
  const [entries, setEntries] = useState<TimeEntryWithUser[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [archivingProject, setArchivingProject] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [documents, setDocuments] = useState<DocumentWithDetails[]>([]);
  const [invoices, setInvoices] = useState<InvoiceListItem[]>([]);
  const [userExpenses, setUserExpenses] = useState<UserExpenseWithDetails[]>(
    [],
  );
  const [projectExpenses, setProjectExpenses] = useState<ProjectExpense[]>([]);
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [savingExpense, setSavingExpense] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [editExpenseForm, setEditExpenseForm] = useState<{
    projectExpenseId: string;
    date: string;
    amount: string;
    notes: string;
  } | null>(null);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const nextMilestoneId = milestones.find((milestone) => !milestone.completedAt)?.id;
  const previousMilestoneId = milestones.filter((milestone) => milestone.completedAt).at(-1)?.id;
  const [projectContacts, setProjectContacts] = useState<
    ProjectContactWithDetails[]
  >([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [taskUserBudgets, setTaskUserBudgets] = useState<
    Record<string, TaskUserBudgetWithUser[]>
  >({});
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [projectUserRates, setProjectUserRates] = useState<
    ProjectUserRateWithUser[]
  >([]);
  const [notes, setNotes] = useState<ProjectNoteWithAuthor[]>([]);
  const [addingNote, setAddingNote] = useState(false);
  const [newNoteContent, setNewNoteContent] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteContent, setEditingNoteContent] = useState("");
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [movingEntryId, setMovingEntryId] = useState<string | null>(null);
  const [moveProjectId, setMoveProjectId] = useState("");
  const [editEntryForm, setEditEntryForm] = useState<{
    userId: string;
    taskId: string;
    date: string;
    hours: string;
    description: string;
    billable: boolean;
  } | null>(null);

  async function handleArchiveProject() {
    if (!project) return;
    if (
      !window.confirm(
        `Archive project "${project.name}"? Historical records will be preserved.`,
      )
    ) {
      return;
    }

    setArchivingProject(true);
    try {
      await api(`/projects/${project.id}/archive`, { method: "PUT" });
      addToast("Project archived");
      router.push("/projects");
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : "Failed to archive project",
        "error",
      );
      setArchivingProject(false);
    }
  }

  async function handleRestoreProject() {
    if (!project) return;
    setArchivingProject(true);
    try {
      await api(`/projects/${project.id}/restore`, { method: "PUT" });
      addToast("Project restored");
      router.push("/projects");
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : "Failed to restore project",
        "error",
      );
      setArchivingProject(false);
    }
  }

  const loadEntries = useCallback(() => {
    setProjectBudgetSummary(undefined);
    api<ApiResponse<ProjectBudgetSummary | null>>(`/projects/${id}/budget-summary`)
      .then((res) => setProjectBudgetSummary(res.data))
      .catch(() => setProjectBudgetSummary(null));
    api<ApiListResponse<TimeEntryWithUser>>(`/time-entries?projectId=${id}`)
      .then((res) => setEntries(res.data))
      .catch(() => {});
  }, [id]);

  const loadDocuments = useCallback(() => {
    api<ApiListResponse<DocumentWithDetails>>(`/documents?projectId=${id}`)
      .then((res) => setDocuments(res.data))
      .catch(() => {});
  }, [id]);

  const loadUserExpenses = useCallback(() => {
    api<ApiListResponse<UserExpenseWithDetails>>(
      `/user-expenses?projectId=${id}`,
    )
      .then((res) => setUserExpenses(res.data))
      .catch(() => {});
  }, [id]);

  const loadInvoices = useCallback(() => {
    if (!currentUser?.isAdmin) {
      setInvoices([]);
      return;
    }
    api<ApiListResponse<InvoiceListItem>>(`/invoices?projectId=${id}`)
      .then((res) => setInvoices(res.data))
      .catch(() => {});
  }, [id, currentUser?.isAdmin]);

  const loadProjectExpenses = useCallback(() => {
    api<ApiListResponse<ProjectExpense>>(`/project-expenses?projectId=${id}&includeArchived=true`)
      .then((res) => setProjectExpenses(res.data))
      .catch(() => {});
  }, [id]);

  const loadMilestones = useCallback(() => {
    api<ApiListResponse<Milestone>>(`/milestones?projectId=${id}`)
      .then((res) => setMilestones(res.data))
      .catch(() => {});
  }, [id]);

  const loadProjectContacts = useCallback(() => {
    api<ApiListResponse<ProjectContactWithDetails>>(
      `/project-contacts?projectId=${id}`,
    )
      .then((res) => setProjectContacts(res.data))
      .catch(() => {});
  }, [id]);

  const loadTimeCategories = useCallback(() => {
    api<ApiListResponse<Task>>(`/tasks?projectId=${id}`)
      .then(async (res) => {
        setTasks(res.data);
        const results = await Promise.all(
          res.data.map((t) =>
            api<ApiListResponse<TaskUserBudgetWithUser>>(
              `/tasks/${t.id}/user-budgets`,
            )
              .then((r) => ({ taskId: t.id, budgets: r.data }))
              .catch(() => ({
                taskId: t.id,
                budgets: [] as TaskUserBudgetWithUser[],
              })),
          ),
        );
        const map: Record<string, TaskUserBudgetWithUser[]> = {};
        for (const r of results) map[r.taskId] = r.budgets;
        setTaskUserBudgets(map);
      })
      .catch(() => {});
  }, [id]);

  const loadProjectUserRates = useCallback(() => {
    api<ApiListResponse<ProjectUserRateWithUser>>(
      `/project-user-rates?projectId=${id}`,
    )
      .then((res) => setProjectUserRates(res.data))
      .catch(() => {});
  }, [id]);

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (hash) document.getElementById(hash)?.scrollIntoView({ block: "start" });
  }, [activeTab, project, milestones.length]);

  const loadNotes = useCallback(() => {
    api<ApiListResponse<ProjectNoteWithAuthor>>(
      `/project-notes?projectId=${id}`,
    )
      .then((res) => setNotes(res.data))
      .catch(() => {});
  }, [id]);

  useEffect(() => {
    if (!authenticated) return;
    api<ApiResponse<ProjectWithClient>>(`/projects/${id}`)
      .then((res) => setProject(res.data))
      .catch((e) =>
        setError(e instanceof Error ? e.message : "Failed to load project"),
      );
    loadEntries();
    loadDocuments();
    loadInvoices();
    loadUserExpenses();
    loadProjectExpenses();
    loadMilestones();
    loadProjectContacts();
    loadTimeCategories();
    loadProjectUserRates();
    loadNotes();
    api<ApiListResponse<User>>("/users")
      .then((res) => setUsers(res.data))
      .catch(() => {});
  }, [
    authenticated,
    id,
    loadEntries,
    loadDocuments,
    loadInvoices,
    loadUserExpenses,
    loadProjectExpenses,
    loadMilestones,
    loadProjectContacts,
    loadTimeCategories,
    loadProjectUserRates,
    loadNotes,
  ]);

  useEffect(() => {
    if (!authenticated || !currentUser) return;
    const projectsUrl = currentUser.isAdmin
      ? "/projects"
      : `/projects?userId=${currentUser.id}`;
    api<ApiListResponse<ProjectWithClient>>(projectsUrl)
      .then((res) => setAvailableProjects(res.data))
      .catch(() => {});
  }, [authenticated, currentUser]);

  if (!authenticated) return null;

  const visibleUserExpenses = currentUser?.isAdmin
    ? userExpenses
    : userExpenses.filter((expense) => expense.userId === currentUser?.id);

  // Group entries by user for the summary
  const byUser = entries.reduce<
    Record<string, { name: string; hours: number; billableHours: number }>
  >((acc, entry) => {
    const key = entry.userId;
    if (!acc[key]) {
      acc[key] = { name: entry.user.name, hours: 0, billableHours: 0 };
    }
    acc[key].hours += Number(entry.hours);
    if (entry.billable) acc[key].billableHours += Number(entry.hours);
    return acc;
  }, {});

  const totalHours = entries.reduce((sum, e) => sum + Number(e.hours), 0);
  const totalBillable = entries.reduce(
    (sum, e) => sum + (e.billable ? Number(e.hours) : 0),
    0,
  );
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  const countsTowardBudget = (entry: TimeEntryWithUser) => {
    if (!entry.task?.id) return true;
    return taskById.get(entry.task.id)?.countsTowardBudget !== false;
  };
  const budgetedEntries = entries.filter(countsTowardBudget);
  const budgetedHours = budgetedEntries.reduce(
    (sum, e) => sum + Number(e.hours),
    0,
  );

  // Group entries by task for the hour summary
  const byTask = entries.reduce<
    Record<string, { name: string; hours: number }>
  >((acc, entry) => {
    const key = entry.task?.id ?? "_none";
    if (!acc[key]) {
      acc[key] = { name: entry.task?.name ?? "No Project Task", hours: 0 };
    }
    acc[key].hours += Number(entry.hours);
    return acc;
  }, {});

  // Per-user logged hours per task
  const byTaskUser = entries.reduce<Record<string, Record<string, number>>>(
    (acc, entry) => {
      const taskKey = entry.task?.id ?? "_none";
      if (!acc[taskKey]) acc[taskKey] = {};
      acc[taskKey][entry.userId] =
        (acc[taskKey][entry.userId] ?? 0) + Number(entry.hours);
      return acc;
    },
    {},
  );

  const taskBudget = projectTaskBudget(tasks, entries);
  const taskBudgetRemaining = taskBudget.total - taskBudget.used;
  const taskBudgetPct =
    taskBudget.total > 0 ? (taskBudget.used / taskBudget.total) * 100 : null;
  const weeklyHours = Array.from(
    entries
      .reduce<
        Map<
          string,
          { weekStart: string; billable: number; nonBillable: number }
        >
      >((acc, entry) => {
        const key = weekStartKey(entry.date);
        const week = acc.get(key) ?? {
          weekStart: key,
          billable: 0,
          nonBillable: 0,
        };
        if (entry.billable) {
          week.billable += Number(entry.hours);
        } else {
          week.nonBillable += Number(entry.hours);
        }
        acc.set(key, week);
        return acc;
      }, new Map())
      .values(),
  ).sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  const maxWeeklyHours = Math.max(
    0,
    ...weeklyHours.flatMap((week) => [week.billable, week.nonBillable]),
  );
  const hasNonBillableHours = weeklyHours.some((week) => week.nonBillable > 0);
  const weeklyScaleStep =
    maxWeeklyHours <= 4
      ? 1
      : maxWeeklyHours <= 8
        ? 2
        : maxWeeklyHours <= 20
          ? 5
          : 10;
  const weeklyScaleMax =
    maxWeeklyHours > 0
      ? Math.ceil(maxWeeklyHours / weeklyScaleStep) * weeklyScaleStep
      : weeklyScaleStep * 4;
  const weeklyScaleTicks = Array.from({ length: 5 }, (_, index) =>
    Number(((weeklyScaleMax / 4) * (4 - index)).toFixed(1)),
  );

  // Build a rate lookup: userId -> hourly charge-out rate in cents
  const rateByUser: Record<string, number> = {};
  for (const u of users) {
    rateByUser[u.id] = u.rateCents; // default charge-out rate
  }
  for (const pur of projectUserRates) {
    if (pur.hourlyRateCents != null) {
      rateByUser[pur.userId] = pur.hourlyRateCents;
    }
  }

  // Build a cost lookup: userId -> hourly cost in cents
  const costByUser: Record<string, number> = {};
  for (const u of users) {
    costByUser[u.id] = u.hourlyCostCents;
  }

  // Revenue = sum of billable hours × charge-out rate
  const revenueCents = entries.reduce((sum, e) => {
    if (!e.billable) return sum;
    return sum + Number(e.hours) * (rateByUser[e.userId] ?? 0);
  }, 0);
  const budgetRevenueCents = roundedTimeSpendCents(budgetedEntries, rateByUser);

  // Cost = sum of all hours × hourly wage + 15% burden (vacation, EI, CPP, etc.)
  const BURDEN_RATE = 1.15;
  const laborCostCents = entries.reduce((sum, e) => {
    return sum + Number(e.hours) * (costByUser[e.userId] ?? 0) * BURDEN_RATE;
  }, 0);

  const netProfitCents = revenueCents - laborCostCents;

  // Budget tracking
  const expensesTotalCents = visibleUserExpenses.reduce(
    (sum, e) => sum + Number(e.totalCents),
    0,
  );
  const budgetUsedCents = budgetRevenueCents;
  const budgetRemainingCents =
    project != null && project.budgetCents != null
      ? project.budgetCents - budgetUsedCents
      : null;
  const budgetPct =
    project?.budgetCents && project.budgetCents > 0
      ? Math.min(100, (budgetUsedCents / project.budgetCents) * 100)
      : null;
  const budgetHoursRemaining =
    project?.budgetHours != null
      ? Number(project.budgetHours) - budgetedHours
      : null;
  const budgetHoursPct =
    project?.budgetHours && Number(project.budgetHours) > 0
      ? Math.min(100, (budgetedHours / Number(project.budgetHours)) * 100)
      : null;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);

    const form = new FormData(e.currentTarget);
    const dto: CreateTimeEntryDto = {
      projectId: id,
      userId: currentUser?.isAdmin
        ? (form.get("userId") as string)
        : (currentUser?.id ?? ""),
      taskId: (form.get("taskId") as string) || undefined,
      date: form.get("date") as string,
      hours: parseFloat(form.get("hours") as string),
      description: (form.get("description") as string) || undefined,
      billable: form.get("billable") === "on",
    };

    try {
      await api<ApiResponse<TimeEntryWithUser>>("/time-entries", {
        method: "POST",
        body: JSON.stringify(dto),
      });
      addToast("Time entry added");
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

  function startEditEntry(entry: TimeEntryWithUser) {
    setMovingEntryId(null);
    setMoveProjectId("");
    setEditingEntryId(entry.id);
    setEditEntryForm({
      userId: entry.userId,
      taskId: entry.taskId ?? "",
      date: toDateInputValue(entry.date),
      hours: String(entry.hours),
      description: entry.description ?? "",
      billable: entry.billable,
    });
  }

  function startMoveEntry(entry: TimeEntryWithUser) {
    setEditingEntryId(null);
    setEditEntryForm(null);
    setMovingEntryId(entry.id);
    setMoveProjectId("");
  }

  async function handleEditEntrySave() {
    if (!editingEntryId || !editEntryForm) return;
    setSaving(true);
    const dto: UpdateTimeEntryDto = {
      projectId: id,
      userId: editEntryForm.userId,
      taskId: editEntryForm.taskId || undefined,
      date: editEntryForm.date,
      hours: parseFloat(editEntryForm.hours),
      description: editEntryForm.description || undefined,
      billable: editEntryForm.billable,
    };
    try {
      await api<ApiResponse<TimeEntryWithUser>>(
        `/time-entries/${editingEntryId}`,
        { method: "PUT", body: JSON.stringify(dto) },
      );
      addToast("Time entry updated");
      setEditingEntryId(null);
      setEditEntryForm(null);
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

  async function handleMoveEntrySave() {
    if (!movingEntryId || !moveProjectId || moveProjectId === id) return;
    setSaving(true);
    const dto: UpdateTimeEntryDto = {
      projectId: moveProjectId,
      taskId: null,
    };
    try {
      await api<ApiResponse<TimeEntryWithUser>>(
        `/time-entries/${movingEntryId}`,
        { method: "PUT", body: JSON.stringify(dto) },
      );
      addToast("Time entry moved");
      setMovingEntryId(null);
      setMoveProjectId("");
      loadEntries();
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : "Failed to move entry",
        "error",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDocDelete(docId: string) {
    if (!window.confirm("Delete this document? This cannot be undone.")) return;
    try {
      await api(`/documents/${docId}`, { method: "DELETE" });
      addToast("Document removed");
      loadDocuments();
    } catch {
      addToast("Failed to remove document", "error");
    }
  }

  function startEditExpense(expense: UserExpenseWithDetails) {
    const amount =
      expense.expenseType === "dollar"
        ? (Number(expense.totalCents) / 100).toFixed(2)
        : String(Number(expense.quantity ?? 0));
    setEditingExpenseId(expense.id);
    setEditExpenseForm({
      projectExpenseId: expense.projectExpenseId,
      date: toDateInputValue(expense.date),
      amount,
      notes: expense.notes ?? "",
    });
  }

  async function handleEditExpenseSave(expense: UserExpenseWithDetails) {
    if (!editingExpenseId || !editExpenseForm) return;
    setSavingExpense(true);
    const value = parseFloat(editExpenseForm.amount);
    const dto: UpdateUserExpenseDto = {
      projectExpenseId: editExpenseForm.projectExpenseId,
      date: editExpenseForm.date,
      notes: editExpenseForm.notes || undefined,
    };

    const selectedProjectExpense = projectExpenses.find(
      (pe) => pe.id === editExpenseForm.projectExpenseId,
    );
    if (!selectedProjectExpense) {
      addToast("Select a valid expense category", "error");
      setSavingExpense(false);
      return;
    }

    if (selectedProjectExpense.type === "dollar") {
      dto.totalCents = Math.round((Number.isFinite(value) ? value : 0) * 100);
      dto.quantity = null;
    } else {
      const quantity = Number.isFinite(value) ? value : 0;
      dto.quantity = quantity;
      dto.totalCents = Math.round(
        quantity * Number(selectedProjectExpense.rateCents),
      );
    }

    try {
      await api<ApiResponse<UserExpenseWithDetails>>(
        `/user-expenses/${expense.id}`,
        {
          method: "PUT",
          body: JSON.stringify(dto),
        },
      );
      addToast("Expense updated");
      setEditingExpenseId(null);
      setEditExpenseForm(null);
      loadUserExpenses();
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : "Failed to update expense",
        "error",
      );
    } finally {
      setSavingExpense(false);
    }
  }

  async function handleExpenseAttachment(
    expenseId: string,
    file: File | undefined,
  ) {
    if (!file) return;
    setSavingExpense(true);
    try {
      const attachment = new FormData();
      attachment.append("file", file);
      await apiUpload<ApiResponse<{ receiptUrl: string }>>(
        `/user-expenses/${expenseId}/receipt`,
        attachment,
      );
      addToast("Expense attachment saved");
      loadUserExpenses();
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : "Failed to upload attachment",
        "error",
      );
    } finally {
      setSavingExpense(false);
    }
  }

  return (
    <AppShell title={project ? `${project.name}${project.code ? ` - #${project.code}` : ""}` : "Project"}>
      <div className="max-w-5xl mx-auto md:p-8">
        {error && (
          <p className="text-red-600 bg-red-50 dark:bg-red-900/30 rounded-lg p-4 mb-4">
            {error}
          </p>
        )}

        {!project && !error && (
          <p className="text-gray-500 dark:text-gray-400">Loading…</p>
        )}

        {project && (
          <>
            <div className="mb-6">
              <Link
                href="/projects"
                className="text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
              >
                ← Back to Projects
              </Link>
            </div>

            <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
              <div>
                <h1 className="hidden text-2xl font-bold md:block">
                  {project.name}
                  {project.code && (
                    <span className="text-gray-400 dark:text-gray-500 font-normal">
                      {` - #${project.code}`}
                    </span>
                  )}
                </h1>
                <p className="text-gray-500 dark:text-gray-400 mt-1">
                  <Link
                    href={`/clients/${project.client.id}`}
                    className="hover:underline"
                  >
                    {project.client.name}
                  </Link>
                </p>
              </div>
              <div className="flex items-center gap-3">
                {currentUser?.isAdmin && (
                  <>
                    <Link title={`Edit project: ${project.name}`} aria-label={`Edit project: ${project.name}`}
                      href={`/projects/${id}/edit`}
                      className="rounded-lg border border-gray-300 dark:border-gray-600 px-4 py-2 text-sm font-medium hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                    ><PencilIcon /></Link>
                    <button
                      type="button"
                      onClick={
                        project.status === "archived"
                          ? handleRestoreProject
                          : handleArchiveProject
                      }
                      disabled={archivingProject}
                      className="rounded-lg border border-red-300 dark:border-red-800 px-4 py-2 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors disabled:opacity-50"
                    >
                      {archivingProject
                        ? project.status === "archived"
                          ? "Restoring…"
                          : "Archiving…"
                        : project.status === "archived"
                          ? "Restore"
                          : "Archive"}
                    </button>
                  </>
                )}
                <span className="rounded-full capitalize bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200 text-xs font-medium px-3 py-1">
                  {project.status}
                </span>
              </div>
            </div>

            <ProjectTabs activeTab={activeTab} onChange={selectTab} canConfigure={Boolean(currentUser?.isAdmin)} canViewInvoices={Boolean(currentUser?.isAdmin)} />

            <div id="project-panel-overview" role="tabpanel" aria-labelledby="project-tab-overview" hidden={activeTab !== "overview"} tabIndex={0} className="min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
            {project.description && (
              <div className="mb-8">
                <p>{project.description}</p>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-6 mb-10">
              {project.phase && (
                <div>
                  <h3 className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                    Phase
                  </h3>
                  <p className="mt-1 capitalize">{project.phase}</p>
                </div>
              )}
              {project.startDate && (
                <div>
                  <h3 className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                    Start Date
                  </h3>
                  <p className="mt-1">{formatDateString(project.startDate)}</p>
                </div>
              )}
              {project.endDate && (
                <div>
                  <h3 className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                    End Date
                  </h3>
                  <p className="mt-1">{formatDateString(project.endDate)}</p>
                </div>
              )}
              {project.projectManager && (
                <div>
                  <h3 className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                    Project Manager
                  </h3>
                  <p className="mt-1">{project.projectManager.name}</p>
                </div>
              )}
              {(projectContacts.length > 0 || currentUser?.isAdmin) && (
                <div className="col-span-full min-w-0">
                  <div className="flex flex-wrap items-center justify-start gap-3">
                  <h3 className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                    Contacts
                  </h3>
                  {currentUser?.isAdmin && <ProjectRecordsManager projectId={id} section="contacts" onClose={loadProjectContacts} />}
                  </div>
                  {projectContacts.length === 0 && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">No contacts assigned.</p>}
                  <div className="mt-1 space-y-1">
                    {projectContacts.map((pc) => (
                      <div
                        key={pc.id}
                        className="flex items-center gap-2 text-sm"
                      >
                        <span className="font-medium">{pc.contact.name}</span>
                        {pc.contact.agency && (
                          <span className="text-gray-500 dark:text-gray-400">
                            — {pc.contact.agency}
                          </span>
                        )}
                        {pc.contact.title && (
                          <span className="text-gray-500 dark:text-gray-400">
                            {pc.contact.agency
                              ? `, ${pc.contact.title}`
                              : `— ${pc.contact.title}`}
                          </span>
                        )}
                        {pc.contact.email && (
                          <a
                            href={`mailto:${pc.contact.email}`}
                            className="text-gray-400 dark:text-gray-500 hover:underline text-xs ml-auto"
                          >
                            {pc.contact.email}
                          </a>
                        )}
                        {pc.contact.phone && (
                          <span className="text-gray-400 dark:text-gray-500 text-xs">
                            {pc.contact.phone}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

                {/* ── Notes ─────────────────────────────────────────── */}
                <section id="notes" className="mb-10">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-lg font-semibold">Notes</h2>
                    {!addingNote && (
                      <button
                        onClick={() => setAddingNote(true)}
                        className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
                      >
                        + Note
                      </button>
                    )}
                  </div>

                  {addingNote && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!newNoteContent.trim()) return;
                        setSavingNote(true);
                        try {
                          await api<ApiResponse<ProjectNoteWithAuthor>>(
                            "/project-notes",
                            {
                              method: "POST",
                              body: JSON.stringify({
                                projectId: id,
                                userId: currentUser!.id,
                                content: newNoteContent.trim(),
                              }),
                            },
                          );
                          setNewNoteContent("");
                          setAddingNote(false);
                          loadNotes();
                        } catch {
                          addToast("Failed to save note", "error");
                        } finally {
                          setSavingNote(false);
                        }
                      }}
                      className="mb-4"
                    >
                      <textarea
                        value={newNoteContent}
                        onChange={(e) => setNewNoteContent(e.target.value)}
                        placeholder="Add a note…"
                        rows={3}
                        autoFocus
                        className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
                      />
                      <div className="flex justify-end gap-2 mt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setAddingNote(false);
                            setNewNoteContent("");
                          }}
                          className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
                        >
                          Cancel
                        </button>
                        <Button variant="secondary"
                          type="submit"
                          disabled={savingNote || !newNoteContent.trim()}
                        >
                          {savingNote ? "Saving…" : "Save"}
                        </Button>
                      </div>
                    </form>
                  )}

                  <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5">
                    {notes.length === 0 ? (
                      <p className="text-sm text-gray-400 dark:text-gray-500">
                        No notes yet.
                      </p>
                    ) : (
                      <div className="space-y-4">
                        {notes.map((note) => {
                          const isEdited =
                            new Date(note.updatedAt).getTime() -
                              new Date(note.createdAt).getTime() >
                            2000;
                          const isEditing = editingNoteId === note.id;
                          const canEdit = currentUser?.id === note.userId;
                          const canDelete =
                            currentUser?.isAdmin ||
                            currentUser?.id === note.userId;

                          return (
                            <div
                              key={note.id}
                              className="hover-action-row border-l-2 border-emerald-500 pl-3 py-0.5"
                            >
                              {isEditing ? (
                                <div className="space-y-2">
                                  <textarea
                                    value={editingNoteContent}
                                    onChange={(e) =>
                                      setEditingNoteContent(e.target.value)
                                    }
                                    rows={3}
                                    autoFocus
                                    className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
                                  />
                                  <div className="flex gap-2">
                                    <Button variant="secondary"
                                      onClick={async () => {
                                        if (!editingNoteContent.trim()) return;
                                        try {
                                          await api<
                                            ApiResponse<ProjectNoteWithAuthor>
                                          >(`/project-notes/${note.id}`, {
                                            method: "PUT",
                                            body: JSON.stringify({
                                              content:
                                                editingNoteContent.trim(),
                                            }),
                                          });
                                          setEditingNoteId(null);
                                          loadNotes();
                                        } catch {
                                          addToast(
                                            "Failed to update note",
                                            "error",
                                          );
                                        }
                                      }}
                                    >
                                      Save
                                    </Button>
                                    <button
                                      onClick={() => setEditingNoteId(null)}
                                      className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap mb-1">
                                  {note.content}
                                </p>
                              )}
                              <div className="flex items-center gap-2 text-xs text-gray-400 dark:text-gray-500 ml-2">
                                <span className="font-medium text-gray-500 dark:text-gray-400">
                                  {note.author.name}
                                </span>
                                <span>·</span>
                                {isEdited ? (
                                  <span className="italic">
                                    edited{" "}
                                    <time dateTime={note.updatedAt}>
                                      {new Date(
                                        note.updatedAt,
                                      ).toLocaleString()}
                                    </time>
                                  </span>
                                ) : (
                                  <time dateTime={note.createdAt}>
                                    {new Date(note.createdAt).toLocaleString()}
                                  </time>
                                )}
                                {(canEdit || canDelete) && !isEditing && (
                                  <span className="hover-row-action inline-flex items-center gap-2">
                                    <span>·</span>
                                    {canEdit && (
                                      <button title="Edit note" aria-label="Edit note"
                                        onClick={() => {
                                          setEditingNoteId(note.id);
                                          setEditingNoteContent(note.content);
                                        }}
                                        className="text-sm font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                                      ><PencilIcon /></button>
                                    )}
                                    {canEdit && canDelete && <span>·</span>}
                                    {canDelete && (
                                      <button title="Delete note" aria-label="Delete note"
                                        onClick={async () => {
                                          if (!window.confirm("Delete this note? This cannot be undone.")) return;
                                          try {
                                            await api(
                                              `/project-notes/${note.id}`,
                                              {
                                                method: "DELETE",
                                              },
                                            );
                                            loadNotes();
                                          } catch {
                                            addToast(
                                              "Failed to delete note",
                                              "error",
                                            );
                                          }
                                        }}
                                        className="text-sm font-medium text-red-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                                      ><TrashIcon /></button>
                                    )}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>

            {/* ── Project Metrics ──────────────────────────────── */}
            {currentUser?.isAdmin && (
              <section aria-labelledby="project-team-heading" className="mb-6 flex items-center justify-between gap-3">
                <h2 id="project-team-heading" className="text-lg font-semibold">Team</h2>
                <ProjectRecordsManager projectId={id} section="rates" onClose={() => { loadProjectUserRates(); loadEntries(); }} />
              </section>
            )}
            {entries.length > 0 && (
              <div className="mb-10 space-y-6">
                {/* Financial summary */}
                <div>
                  {currentUser?.isAdmin && (
                    <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
                      <h2 className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                        Financial Summary
                      </h2>
                      <dl className="mt-3 grid gap-4 sm:grid-cols-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                          <dt className="text-sm text-gray-600 dark:text-gray-300">
                            Revenue
                            <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">{totalBillable.toFixed(2)}h billable</span>
                          </dt>
                          <dd className="text-lg font-semibold tabular-nums text-gray-900 dark:text-gray-100">{formatCurrency(revenueCents)}</dd>
                        </div>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                          <dt className="text-sm text-gray-600 dark:text-gray-300">
                            Labor Cost
                            <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">{totalHours.toFixed(2)}h total</span>
                          </dt>
                          <dd className="text-lg font-semibold tabular-nums text-gray-900 dark:text-gray-100">{formatCurrency(laborCostCents)}</dd>
                        </div>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-gray-200 dark:border-gray-700 pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
                          <dt className="text-sm font-medium text-gray-600 dark:text-gray-300">
                            Net Profit
                            {revenueCents > 0 && (
                              <span className="mt-0.5 block text-xs font-normal text-gray-500 dark:text-gray-400">{((netProfitCents / revenueCents) * 100).toFixed(0)}% margin</span>
                            )}
                          </dt>
                          <dd className={`text-xl font-bold tabular-nums ${netProfitCents >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
                            {netProfitCents < 0 ? "−" : ""}{formatCurrency(Math.abs(netProfitCents))}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  )}

                </div>

                {currentUser?.isAdmin && (project.budgetCents != null || project.budgetHours != null || taskBudgetPct != null) && (
                  <section aria-labelledby="project-budgets-heading">
                    <h2 id="project-budgets-heading" className="mb-3 text-lg font-semibold">Budgets</h2>
                    <div className={`grid items-start gap-4 ${taskBudgetPct != null && (project.budgetCents != null || project.budgetHours != null) ? "lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : ""}`}>
                      {(project.budgetCents != null || project.budgetHours != null) && (
                        <div className="space-y-4">
                          {project.budgetCents != null && (
                            <div
                              className={`rounded-lg border p-4 ${
                                budgetPct != null && budgetPct >= 100
                                  ? "border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20"
                                  : budgetPct != null && budgetPct >= 90
                                    ? "border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20"
                                    : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
                              }`}
                            >
                              <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                                Project Budget (CAD)
                              </p>
                              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Billable time rounded up to 0.5h per entry.</p>
                              <p className="mt-1 text-xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
                                {formatCurrency(budgetUsedCents)} /{" "}
                                {formatCurrency(project.budgetCents)}
                              </p>
                              {budgetRemainingCents != null && (
                                <p
                                  className={`mt-1 text-sm font-medium tabular-nums ${
                                    budgetRemainingCents < 0
                                      ? "text-red-700 dark:text-red-300"
                                      : "text-emerald-700 dark:text-emerald-300"
                                  }`}
                                >
                                  {formatCurrency(Math.abs(budgetRemainingCents))}{" "}
                                  {budgetRemainingCents < 0 ? "over budget" : "remaining"}
                                </p>
                          )}
                      {budgetPct != null && (
                        <div className="mt-4">
                          <div className="h-1.5 w-full rounded-full bg-gray-200 dark:bg-gray-700">
                            <div
                              className={`h-1.5 rounded-full ${
                                budgetPct >= 90
                                  ? "bg-red-500"
                                  : budgetPct >= 70
                                    ? "bg-amber-500"
                                    : "bg-emerald-500"
                              }`}
                              style={{ width: `${budgetPct}%` }}
                            />
                          </div>
                          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                            {budgetPct.toFixed(0)}% used
                          </p>
                        </div>
                      )}
                    </div>
                )}
                          {project.budgetHours != null && (
                            <div
                              className={`rounded-lg border p-4 ${
                                budgetHoursRemaining != null &&
                                budgetHoursRemaining >= 0
                                  ? "border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-900/20"
                                  : "border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20"
                              }`}
                            >
                              <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                                Project Hours
                              </p>
                              <p
                                className={`mt-1 text-xl font-bold tabular-nums ${
                                  budgetHoursRemaining != null &&
                                  budgetHoursRemaining >= 0
                                    ? "text-emerald-700 dark:text-emerald-300"
                                    : "text-red-700 dark:text-red-300"
                                }`}
                              >
                                {budgetHoursRemaining != null
                                  ? `${Math.abs(budgetHoursRemaining).toFixed(2)}h ${budgetHoursRemaining < 0 ? "over budget" : "remaining"}`
                                  : "—"}
                              </p>
                              <p className="mt-1 text-xs tabular-nums text-gray-500 dark:text-gray-400">
                                Total: {budgetedHours.toFixed(2)} / {Number(project.budgetHours).toFixed(2)}h used
                              </p>
                              {budgetHoursPct != null && (
                                <div className="mt-2">
                                  <div className="h-1.5 w-full rounded-full bg-gray-200 dark:bg-gray-700">
                                    <div
                                      className={`h-1.5 rounded-full ${
                                        budgetHoursPct >= 90
                                          ? "bg-red-500"
                                          : budgetHoursPct >= 70
                                            ? "bg-amber-500"
                                            : "bg-emerald-500"
                                      }`}
                                      style={{ width: `${budgetHoursPct}%` }}
                                    />
                                  </div>
                                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                                    {budgetHoursPct.toFixed(0)}% used
                                  </p>
                                </div>
                          )}
                    </div>
                )}
                        </div>
                      )}
                      {taskBudgetPct != null && (
                        <div
                          className={`rounded-lg border p-4 ${
                            taskBudgetPct < 90
                              ? "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
                              : taskBudgetPct < 100
                                ? "border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20"
                                : "border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20"
                          }`}
                        >
                          <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                            Project Task Hours
                          </p>
                          {taskBudget.people.length > 0 ? (
                            <dl className="mt-3 space-y-2 text-sm">
                              {taskBudget.people.map((person) => (
                                <div key={person.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                                  <dt className="min-w-0 break-words text-gray-600 dark:text-gray-300">{person.name}</dt>
                                  <dd className="shrink-0 font-semibold tabular-nums text-gray-900 dark:text-gray-100">{person.hours.toFixed(2)}h used</dd>
                                </div>
                              ))}
                            </dl>
                          ) : (
                            <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">No hours used yet.</p>
                          )}
                      <p className={`mt-3 text-xs tabular-nums ${taskBudgetPct >= 100 ? "text-red-700 dark:text-red-300" : "text-gray-500 dark:text-gray-400"}`}>
                        Total: {taskBudget.used.toFixed(2)} / {taskBudget.total.toFixed(2)}h
                      </p>
                      <p className={`mt-1 text-sm font-semibold tabular-nums ${taskBudgetRemaining < 0 ? "text-red-700 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300"}`}>
                        {Math.abs(taskBudgetRemaining).toFixed(2)}h {taskBudgetRemaining < 0 ? "over budget" : "remaining"}
                      </p>
                      <div className="mt-2">
                        <div className="h-1.5 w-full rounded-full bg-gray-200 dark:bg-gray-700">
                          <div
                            className={`h-1.5 rounded-full ${
                              taskBudgetPct >= 90
                                ? "bg-red-500"
                                : taskBudgetPct >= 70
                                  ? "bg-amber-500"
                                  : "bg-emerald-500"
                            }`}
                            style={{
                              width: `${Math.min(100, taskBudgetPct)}%`,
                            }}
                          />
                        </div>
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                          {taskBudgetPct.toFixed(0)}% used
                        </p>
                      </div>
                    </div>
                  )}
                    </div>
                  </section>
                )}

                {!currentUser?.isAdmin && (project.budgetCents != null || project.budgetHours != null) && (
                  <section aria-labelledby="employee-project-budget-heading">
                    <h2 id="employee-project-budget-heading" className="mb-3 text-lg font-semibold">Project Budget</h2>
                    {projectBudgetSummary ? (
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        {[
                          { label: "Hours", remaining: projectBudgetSummary.remainingHours,
                            used: projectBudgetSummary.usedHours, total: projectBudgetSummary.budgetHours,
                            format: (value: number) => `${value.toFixed(2)}h` },
                          { label: "Budget (CAD)", remaining: projectBudgetSummary.remainingCents,
                            used: projectBudgetSummary.budgetUsedCents, total: projectBudgetSummary.budgetCents,
                            format: formatCurrency },
                        ].map(({ label, remaining, used, total, format }) => {
                          if (total == null || remaining == null || used == null) return null;
                          const percent = total > 0 ? Math.max(0, Math.min(100, used / total * 100)) : null;
                          return (
                            <div key={label} className={`rounded-lg border p-4 ${remaining < 0
                              ? "border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/20"
                              : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800"}`}>
                              <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">{label}</p>
                              <p className={`mt-1 text-xl font-bold tabular-nums ${remaining < 0
                                ? "text-red-700 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300"}`}>
                                {format(Math.abs(remaining))} {remaining < 0 ? "over budget" : "remaining"}
                              </p>
                              <p className="mt-1 text-xs tabular-nums text-gray-500 dark:text-gray-400">
                                {format(used)} / {format(total)} used
                              </p>
                              {label === "Budget (CAD)" && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Billable time rounded up to 0.5h per entry.</p>}
                              {percent != null && <div className="mt-2 h-1.5 w-full rounded-full bg-gray-200 dark:bg-gray-700" aria-hidden="true">
                                <div className={`h-1.5 rounded-full ${percent >= 90 ? "bg-red-500" : percent >= 70 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${percent}%` }} />
                              </div>}
                            </div>
                          );
                        })}
                      </div>
                    ) : <p role="status" className="text-sm text-gray-500 dark:text-gray-400">
                      {projectBudgetSummary === undefined ? "Loading project budget…" : "Project budget is currently unavailable."}
                    </p>}
                  </section>
                )}

                {weeklyHours.length > 0 && (
                  <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                          Hours by Week
                        </h3>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-gray-500 dark:text-gray-400">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-emerald-600" />
                          Billable
                        </span>
                        {hasNonBillableHours && (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full bg-gray-300 dark:bg-gray-600" />
                            Non-billable
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="overflow-x-auto overflow-y-hidden">
                      <div className="flex min-w-max items-start pr-2">
                        <div className="relative pb-14">
                          <div className="pointer-events-none absolute inset-x-0 top-0 h-48">
                            {weeklyScaleTicks.map((tick) => (
                              <div
                                key={tick}
                                className="absolute left-0 right-0 border-t border-gray-100 dark:border-gray-700/60"
                                style={{
                                  top: `${100 - (tick / weeklyScaleMax) * 100}%`,
                                }}
                              />
                            ))}
                          </div>
                          <div className="relative flex h-48 items-end gap-1.5 border-b border-gray-200 dark:border-gray-700">
                            {weeklyHours.map((week, index) => {
                              const weekMonth = week.weekStart.slice(0, 7);
                              const previousMonth = weeklyHours[
                                index - 1
                              ]?.weekStart.slice(0, 7);
                              const startsMonth =
                                index === 0 || weekMonth !== previousMonth;
                              const billableHeight =
                                week.billable > 0
                                  ? Math.max(
                                      7,
                                      (week.billable / weeklyScaleMax) * 173,
                                    )
                                  : 0;
                              const nonBillableHeight =
                                week.nonBillable > 0
                                  ? Math.max(
                                      7,
                                      (week.nonBillable / weeklyScaleMax) * 173,
                                    )
                                  : 0;
                              const weekHasNonBillable = week.nonBillable > 0;

                              return (
                                <div
                                  key={week.weekStart}
                                  className="relative flex w-[4.5rem] shrink-0 flex-col items-center"
                                >
                                  {startsMonth && index > 0 && (
                                    <div className="absolute -left-0.5 bottom-0 h-48 border-l border-gray-300 dark:border-gray-600" />
                                  )}
                                  <div
                                    className="flex h-48 items-end gap-1.5"
                                    title={
                                      weekHasNonBillable
                                        ? `Billable ${week.billable.toFixed(1)}, non-billable ${week.nonBillable.toFixed(1)}`
                                        : `Billable ${week.billable.toFixed(1)}`
                                    }
                                  >
                                    <div
                                      className={
                                        weekHasNonBillable
                                          ? "w-4 bg-emerald-600"
                                          : "w-6 bg-emerald-600"
                                      }
                                      style={{
                                        height: `${billableHeight}px`,
                                      }}
                                    />
                                    {weekHasNonBillable && (
                                      <div
                                        className="w-4 bg-gray-300 dark:bg-gray-600"
                                        style={{
                                          height: `${nonBillableHeight}px`,
                                        }}
                                      />
                                    )}
                                  </div>
                                  <div className="absolute top-full mt-1.5 w-full text-center">
                                    {weekHasNonBillable ? (
                                      <p className="flex justify-center gap-1 text-xs font-medium tabular-nums">
                                        <span className="text-emerald-700 dark:text-emerald-400">
                                          {week.billable.toFixed(1)}
                                        </span>
                                        <span className="text-gray-400">/</span>
                                        <span className="text-gray-500 dark:text-gray-400">
                                          {week.nonBillable.toFixed(1)}
                                        </span>
                                      </p>
                                    ) : (
                                      <p className="text-xs font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                                        {week.billable.toFixed(1)}
                                      </p>
                                    )}
                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                      {formatWeekLabel(week.weekStart)}
                                    </p>
                                    <p className="h-5 text-[11px] font-medium uppercase tracking-wide text-gray-400 dark:text-gray-500">
                                      {startsMonth
                                        ? formatMonthLabel(week.weekStart)
                                        : ""}
                                    </p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                        <div className="relative ml-4 h-48 w-10 shrink-0 border-l border-gray-200 dark:border-gray-700 text-right text-xs tabular-nums text-gray-500 dark:text-gray-400">
                          {weeklyScaleTicks.map((tick) => (
                            <span
                              key={tick}
                              className="absolute right-0 -translate-y-1/2"
                              style={{
                                top: `calc(${100 - (tick / weeklyScaleMax) * 100}% + ${
                                  tick === weeklyScaleMax
                                    ? "0.375rem"
                                    : tick === 0
                                      ? "-0.375rem"
                                      : "0rem"
                                })`,
                              }}
                            >
                              {tick}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

              </div>
            )}
            </div>

            <div id="project-panel-work" role="tabpanel" aria-labelledby="project-tab-work" hidden={activeTab !== "work"} tabIndex={0} className="min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
            <section id="project-tasks" className="mb-10">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">Project Tasks</h2>
              </div>
              {/* ── Summary by Task ── */}
              {tasks.length > 0 && (
                <div className="mb-6 overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                        <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                          Project Task
                        </th>
                        <th className="text-right px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                          Logged
                        </th>
                        <th className="text-right px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                          Budget
                        </th>
                        <th className="text-right px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                          Remaining
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {tasks.map((t) => {
                        const logged = byTask[t.id]?.hours ?? 0;
                        const budget =
                          t.countsTowardBudget && t.budgetHours != null
                            ? Number(t.budgetHours)
                            : null;
                        const remaining =
                          budget != null ? budget - logged : null;
                        const isExpanded = expandedTaskId === t.id;
                        const userBudgets = taskUserBudgets[t.id] ?? [];
                        const taskUserHours = byTaskUser[t.id] ?? {};
                        const hasPerPersonData =
                          userBudgets.length > 0 ||
                          Object.keys(taskUserHours).length > 0;
                        return (
                          <Fragment key={t.id}>
                            <tr
                              className="border-b border-gray-100 dark:border-gray-700/50"
                            >
                              <td className="px-4 py-2.5">
                                <div className="flex items-center gap-2">
                                  {hasPerPersonData && (
                                    <button
                                      onClick={() =>
                                        setExpandedTaskId(
                                          isExpanded ? null : t.id,
                                        )
                                      }
                                      className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
                                      aria-label={
                                        isExpanded ? "Collapse" : "Expand"
                                      }
                                    aria-expanded={isExpanded}
                                  >
                                    <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className={`h-4 w-4 shrink-0 transition-transform ${isExpanded ? "rotate-90" : ""}`}>
                                      <path fillRule="evenodd" d="M7.22 5.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.75.75 0 1 1-1.06-1.06L10.94 10 7.22 6.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
                                    </svg>
                                  </button>
                                  )}
                                  {!hasPerPersonData && (
                                    <span className="w-4 inline-block" />
                                  )}
                                  <span>{t.name}</span>
                                  {!t.countsTowardBudget && (
                                    <span className="rounded bg-amber-100 dark:bg-amber-950/40 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                      Budget exempt
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums">
                                {logged.toFixed(2)}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums">
                                {t.countsTowardBudget
                                  ? budget != null
                                    ? budget.toFixed(2)
                                    : "—"
                                  : "Excluded"}
                              </td>
                              <td
                                className={`px-4 py-2.5 text-right tabular-nums font-medium ${
                                  remaining != null && remaining < 0
                                    ? "text-red-600 dark:text-red-400"
                                    : ""
                                }`}
                              >
                                {t.countsTowardBudget && remaining != null
                                  ? remaining.toFixed(2)
                                  : "—"}
                              </td>
                            </tr>
                            {isExpanded && (
                              <tr
                                className="border-b border-gray-100 dark:border-gray-700/50 bg-gray-50 dark:bg-gray-800/30"
                              >
                                <td colSpan={4} className="px-8 py-3">
                                  <table className="w-full text-xs">
                                    <thead>
                                      <tr className="border-b border-gray-200 dark:border-gray-600">
                                        <th className="text-left pb-2 font-medium text-gray-400 dark:text-gray-500">
                                          Person
                                        </th>
                                        <th className="text-right pb-2 font-medium text-gray-400 dark:text-gray-500">
                                          Logged
                                        </th>
                                        <th className="text-right pb-2 font-medium text-gray-400 dark:text-gray-500">
                                          Budget
                                        </th>
                                        <th className="text-right pb-2 font-medium text-gray-400 dark:text-gray-500">
                                          Remaining
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {(() => {
                                        const allUserIds = Array.from(
                                          new Set([
                                            ...Object.keys(taskUserHours),
                                            ...userBudgets.map(
                                              (ub) => ub.userId,
                                            ),
                                          ]),
                                        );
                                        return allUserIds.map((uid) => {
                                          const ub = userBudgets.find(
                                            (b) => b.userId === uid,
                                          );
                                          const userLogged =
                                            taskUserHours[uid] ?? 0;
                                          const userBudgetHours =
                                            ub?.budgetHours != null
                                              ? Number(ub.budgetHours)
                                              : null;
                                          const userRemaining =
                                            userBudgetHours != null
                                              ? userBudgetHours - userLogged
                                              : null;
                                          const userName =
                                            ub?.user.name ??
                                            users.find((u) => u.id === uid)
                                              ?.name ??
                                            "Unknown";
                                          return (
                                            <tr
                                              key={uid}
                                              className="border-b border-gray-100 dark:border-gray-700/50 last:border-0"
                                            >
                                              <td className="py-1.5 text-gray-600 dark:text-gray-300">
                                                {userName}
                                              </td>
                                              <td className="py-1.5 text-right tabular-nums text-gray-600 dark:text-gray-300">
                                                {userLogged.toFixed(2)}
                                              </td>
                                              <td className="py-1.5 text-right tabular-nums text-gray-600 dark:text-gray-300">
                                                {userBudgetHours != null
                                                  ? userBudgetHours.toFixed(2)
                                                  : "—"}
                                              </td>
                                              <td
                                                className={`py-1.5 text-right tabular-nums font-medium ${
                                                  userRemaining != null &&
                                                  userRemaining < 0
                                                    ? "text-red-600 dark:text-red-400"
                                                    : "text-gray-600 dark:text-gray-300"
                                                }`}
                                              >
                                                {userRemaining != null
                                                  ? userRemaining.toFixed(2)
                                                  : "—"}
                                              </td>
                                            </tr>
                                          );
                                        });
                                      })()}
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                      {byTask["_none"] && (
                        <tr className="border-b border-gray-100 dark:border-gray-700/50">
                          <td className="px-4 py-2.5 text-gray-500 dark:text-gray-400 italic">
                            No Project Task
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            {byTask["_none"].hours.toFixed(2)}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            —
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            —
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {tasks.length === 0 && <p className="text-sm text-gray-500 dark:text-gray-400">No project tasks yet.</p>}
            </section>
                {/* Milestones */}
                  <section id="milestones" className="mb-10 scroll-mt-6">
                    <div className="mb-4 flex items-center justify-between gap-4">
                      <h2 className="text-lg font-semibold">Milestones</h2>
                      <MilestoneEditor projectId={String(id)} onSaved={loadMilestones} />
                    </div>
                    {milestones.length > 0 ? (
                    <div className="relative overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
                      <table className="w-full min-w-[42rem] table-fixed text-sm">
                        <thead>
                          <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                            <th scope="col" className="px-4 py-2.5 text-left font-medium text-gray-500 dark:text-gray-400">Milestone</th>
                            <th scope="col" className="w-36 whitespace-nowrap px-4 py-2.5 text-left font-medium text-gray-500 dark:text-gray-400">Due date</th>
                            <th scope="col" className="w-36 whitespace-nowrap px-4 py-2.5 text-left font-medium text-gray-500 dark:text-gray-400">Completed date</th>
                            <th scope="col" className="w-44 px-4 py-2.5"><span className="sr-only">Actions</span></th>
                          </tr>
                        </thead>
                        <tbody>
                          {milestones.map((m) => (
                            <tr key={m.id} className="hover-action-row border-b border-gray-100 dark:border-gray-700/50 last:border-0">
                              <td className={`break-words px-4 py-2.5 ${m.completedAt ? "text-gray-500 dark:text-gray-400" : ""}`}>
                                <span className="flex items-center gap-2">
                                  {m.completedAt && (
                                    <>
                                      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5 shrink-0">
                                        <path d="m4 10 4 4 8-8" strokeLinecap="round" strokeLinejoin="round" />
                                      </svg>
                                      <span className="sr-only">Completed: </span>
                                    </>
                                  )}
                                  {m.name}
                                </span>
                              </td>
                              <td className="whitespace-nowrap px-4 py-2.5 text-left tabular-nums text-gray-500 dark:text-gray-400">
                                {m.date ? formatDateString(m.date, undefined, "en-CA") : "—"}
                              </td>
                              <td className="whitespace-nowrap px-4 py-2.5 text-left tabular-nums text-gray-500 dark:text-gray-400">
                                {m.completedAt ? <time dateTime={m.completedAt}>{new Date(m.completedAt).toLocaleDateString("en-CA")}</time> : "—"}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <div className="flex items-center justify-end gap-3">
                                <MilestoneStatus
                                  milestone={m}
                                  canComplete={nextMilestoneId === m.id}
                                  canReopen={previousMilestoneId === m.id}
                                  canManage={Boolean(currentUser?.isAdmin)}
                                  onChange={(updated) => setMilestones((items) => items.map((item) => item.id === updated.id ? updated : item))}
                                />
                                <MilestoneEditor projectId={String(id)} milestone={m} canDelete={Boolean(currentUser?.isAdmin)} onSaved={loadMilestones} />
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    ) : <p className="text-sm text-gray-500 dark:text-gray-400">No milestones yet.</p>}
                  </section>
            </div>

            <div id="project-panel-time-expenses" role="tabpanel" aria-labelledby="project-tab-time-expenses" hidden={activeTab !== "time-expenses"} tabIndex={0} className="min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
            <section id="expenses" className="mb-10">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold">Expenses</h2>
                <div className="flex flex-wrap items-center justify-end gap-4">
                <button
                  onClick={() => setShowExpenseForm((v) => !v)}
                  className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
                >
                  {showExpenseForm ? "Cancel" : "+ Log Expense"}
                </button>
                </div>
              </div>

              {showExpenseForm && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setSavingExpense(true);
                    const form = new FormData(e.currentTarget);
                    const peId = form.get("projectExpenseId") as string;
                    const pe = projectExpenses.find((p) => p.id === peId);
                    const valueStr = form.get("amount") as string;
                    const value = parseFloat(valueStr);
                    let totalCents: number;
                    let quantity: number | undefined;

                    if (pe?.type === "dollar") {
                      totalCents = Math.round(value * 100);
                    } else {
                      quantity = value;
                      totalCents = Math.round(value * (pe?.rateCents ?? 0));
                    }

                    const dto: CreateUserExpenseDto = {
                      projectId: id,
                      userId: currentUser?.isAdmin
                        ? (form.get("userId") as string)
                        : (currentUser?.id ?? ""),
                      projectExpenseId: peId,
                      date: form.get("date") as string,
                      quantity,
                      totalCents,
                      notes: (form.get("notes") as string) || undefined,
                    };
                    try {
                      const created = await api<
                        ApiResponse<UserExpenseWithDetails>
                      >(
                        "/user-expenses",
                        { method: "POST", body: JSON.stringify(dto) },
                      );
                      const attachment = form.get("attachment");
                      if (attachment instanceof File && attachment.size > 0) {
                        try {
                          const upload = new FormData();
                          upload.append("file", attachment);
                          await apiUpload(
                            `/user-expenses/${created.data.id}/receipt`,
                            upload,
                          );
                        } catch {
                          addToast(
                            "Expense logged, but the attachment upload failed",
                            "error",
                          );
                        }
                      }
                      addToast("Expense logged");
                      setShowExpenseForm(false);
                      loadUserExpenses();
                    } catch (err) {
                      addToast(
                        err instanceof Error
                          ? err.message
                          : "Failed to log expense",
                        "error",
                      );
                    } finally {
                      setSavingExpense(false);
                    }
                  }}
                  className="mb-6 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5 grid gap-4 sm:grid-cols-2"
                >
                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Expense Type <span className="text-red-500">*</span>
                    </label>
                    <select
                      name="projectExpenseId"
                      required
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                    >
                      <option value="">Select…</option>
                      {projectExpenses.filter((pe) => !pe.archivedAt).map((pe) => (
                        <option key={pe.id} value={pe.id}>
                          {pe.name}{" "}
                          {pe.type !== "dollar" &&
                            `($${(pe.rateCents / 100).toFixed(2)}/${pe.type === "per_km" ? "km" : "day"})`}
                        </option>
                      ))}
                    </select>
                  </div>

                  {currentUser?.isAdmin ? (
                    <div>
                      <label className="block text-sm font-medium mb-1">
                        Employee <span className="text-red-500">*</span>
                      </label>
                      <select
                        name="userId"
                        required
                        defaultValue={currentUser?.id ?? ""}
                        className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                      >
                        <option value="">Select…</option>
                        {users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-sm font-medium mb-1">
                        Employee
                      </label>
                      <p className="rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 px-3 py-2 text-sm">
                        {currentUser?.name}
                      </p>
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
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Amount ($) / Quantity{" "}
                      <span className="text-red-500">*</span>
                    </label>
                    <input
                      name="amount"
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      placeholder="0.00"
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium mb-1">
                      Notes
                    </label>
                    <input
                      name="notes"
                      placeholder="Optional notes"
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium mb-1">
                      Receipt or attachment
                    </label>
                    <input
                      name="attachment"
                      type="file"
                      accept="image/*,application/pdf,.pdf"
                      className="block w-full text-sm text-gray-600 dark:text-gray-300 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-2 file:text-sm file:font-medium dark:file:bg-gray-700 dark:file:text-gray-200"
                    />
                    <p className="mt-1 text-xs text-gray-500">
                      Photo or PDF, up to 10 MB.
                    </p>
                  </div>

                  <div className="sm:col-span-2">
                    <Button variant="secondary"
                      type="submit"
                      disabled={savingExpense}

                    >
                      {savingExpense ? "Logging…" : "Log Expense"}
                    </Button>
                  </div>
                </form>
              )}

              {visibleUserExpenses.length === 0 && !showExpenseForm ? (
                <p className="text-gray-500 dark:text-gray-400 text-sm">
                  No expenses logged yet. Click &quot;+ Log Expense&quot; to add
                  one.
                </p>
              ) : visibleUserExpenses.length > 0 ? (
                <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                        <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                          Date
                        </th>
                        <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                          Expense
                        </th>
                        <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                          Employee
                        </th>
                        <th className="text-right px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                          Qty
                        </th>
                        <th className="text-right px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                          Total
                        </th>
                        <th className="px-4 py-2.5">
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleUserExpenses.map((ue) => {
                        const canManage =
                          currentUser?.isAdmin || currentUser?.id === ue.userId;
                        const isEditing = editingExpenseId === ue.id;
                        const selectedEditExpense = isEditing
                          ? projectExpenses.find(
                              (pe) => pe.id === editExpenseForm?.projectExpenseId,
                            )
                          : undefined;
                        return isEditing && editExpenseForm ? (
                          <tr
                            key={ue.id}
                            className="border-b border-gray-100 dark:border-gray-700/50 last:border-0 bg-emerald-50/40 dark:bg-emerald-900/10"
                          >
                            <td className="px-3 py-2">
                              <input
                                type="date"
                                value={editExpenseForm.date}
                                onChange={(e) =>
                                  setEditExpenseForm((f) =>
                                    f ? { ...f, date: e.target.value } : f,
                                  )
                                }
                                className="w-full rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
                              />
                            </td>
                            <td className="px-4 py-2.5 font-medium">
                              {currentUser?.isAdmin ? (
                                <select
                                  value={editExpenseForm.projectExpenseId}
                                  onChange={(e) => {
                                    const next = projectExpenses.find(
                                      (pe) => pe.id === e.target.value,
                                    );
                                    setEditExpenseForm((form) => {
                                      if (!form || !next) return form;
                                      const previous = projectExpenses.find(
                                        (pe) => pe.id === form.projectExpenseId,
                                      );
                                      let amount = form.amount;
                                      if (
                                        previous?.type === "dollar" &&
                                        next.type !== "dollar"
                                      ) {
                                        amount = String(Number(ue.quantity ?? 1));
                                      } else if (
                                        previous?.type !== "dollar" &&
                                        next.type === "dollar"
                                      ) {
                                        amount = (
                                          Number(ue.totalCents) / 100
                                        ).toFixed(2);
                                      }
                                      return {
                                        ...form,
                                        projectExpenseId: next.id,
                                        amount,
                                      };
                                    });
                                  }}
                                  className="w-full rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
                                >
                                  {projectExpenses.filter((projectExpense) => !projectExpense.archivedAt || projectExpense.id === ue.projectExpenseId).map((projectExpense) => (
                                    <option
                                      key={projectExpense.id}
                                      value={projectExpense.id}
                                    >
                                      {projectExpense.name}
                                      {projectExpense.archivedAt ? " (archived)" : ""}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                ue.expenseName
                              )}
                              <input
                                type="text"
                                value={editExpenseForm.notes}
                                onChange={(e) =>
                                  setEditExpenseForm((f) =>
                                    f ? { ...f, notes: e.target.value } : f,
                                  )
                                }
                                placeholder="Notes"
                                className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                              />
                              <div className="mt-1 flex items-center gap-2 text-xs">
                                {ue.receiptUrl && (
                                  <a
                                    href={`${API_BASE}${ue.receiptUrl}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-emerald-600 hover:underline"
                                  >
                                    {ue.receiptUrl
                                      .toLowerCase()
                                      .endsWith(".pdf")
                                      ? "View PDF"
                                      : "View attachment"}
                                  </a>
                                )}
                                <label className="cursor-pointer text-emerald-600 hover:underline">
                                  {ue.receiptUrl ? "Replace" : "Attach photo/PDF"}
                                  <input
                                    type="file"
                                    accept="image/*,application/pdf,.pdf"
                                    className="hidden"
                                    disabled={savingExpense}
                                    onChange={(e) => {
                                      void handleExpenseAttachment(
                                        ue.id,
                                        e.target.files?.[0],
                                      );
                                      e.target.value = "";
                                    }}
                                  />
                                </label>
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-gray-600 dark:text-gray-300">
                              {ue.user.name}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={editExpenseForm.amount}
                                onChange={(e) =>
                                  setEditExpenseForm((f) =>
                                    f ? { ...f, amount: e.target.value } : f,
                                  )
                                }
                                className="w-24 rounded border border-gray-300 px-2 py-1 text-sm text-right tabular-nums focus:outline-none focus:ring-1 focus:ring-emerald-500"
                              />
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums font-medium">
                              {(selectedEditExpense?.type === "dollar"
                                ? Number(editExpenseForm.amount || "0")
                                : (Number(editExpenseForm.amount || "0") *
                                    Number(selectedEditExpense?.rateCents ?? 0)) /
                                  100
                              ).toFixed(2)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <div className="flex items-center justify-end gap-2">
                                <Button variant="secondary"
                                  onClick={() => handleEditExpenseSave(ue)}
                                  disabled={savingExpense}
                                >
                                  Save
                                </Button>
                                <button
                                  onClick={() => {
                                    setEditingExpenseId(null);
                                    setEditExpenseForm(null);
                                  }}
                                  className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
                                >
                                  Cancel
                                </button>
                              </div>
                            </td>
                          </tr>
                        ) : (
                          <tr
                            key={ue.id}
                            className="border-b border-gray-100 dark:border-gray-700/50 last:border-0"
                          >
                            <td className="px-4 py-2.5">
                              {formatDateString(ue.date)}
                            </td>
                            <td className="px-4 py-2.5 font-medium">
                              {ue.expenseName}
                              {ue.notes && (
                                <span className="block text-xs text-gray-500 dark:text-gray-400 truncate max-w-[200px]">
                                  {ue.notes}
                                </span>
                              )}
                              {ue.receiptUrl && (
                                <a
                                  href={`${API_BASE}${ue.receiptUrl}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block text-xs text-emerald-600 dark:text-emerald-400 hover:underline"
                                >
                                  {ue.receiptUrl.toLowerCase().endsWith(".pdf")
                                    ? "View PDF"
                                    : "View attachment"}
                                </a>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-gray-600 dark:text-gray-300">
                              {ue.user.name}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums">
                              {ue.expenseType === "dollar"
                                ? "—"
                                : ue.quantity != null
                                  ? `${Number(ue.quantity)}${ue.expenseType === "per_km" ? " km" : " days"}`
                                  : "—"}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums font-medium">
                              ${(ue.totalCents / 100).toFixed(2)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {canManage && (
                                <div className="flex items-center justify-end gap-3">
                                  <button title={`Edit expense: ${ue.expenseName}`}
                                    onClick={() => startEditExpense(ue)}
                                    className="text-sm font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                                    aria-label={`Edit expense: ${ue.expenseName}`}
                                  ><PencilIcon /></button>
                                  <button title={`Delete expense: ${ue.expenseName}`}
                                    onClick={async () => {
                                      if (!window.confirm("Delete this logged expense? This cannot be undone.")) return;
                                      try {
                                        await api(`/user-expenses/${ue.id}`, {
                                          method: "DELETE",
                                        });
                                        addToast("Expense deleted");
                                        loadUserExpenses();
                                      } catch {
                                        addToast(
                                          "Failed to delete expense",
                                          "error",
                                        );
                                      }
                                    }}
                                    className="text-sm font-medium text-red-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                                    aria-label={`Delete expense: ${ue.expenseName}`}
                                  ><TrashIcon /></button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                        <td
                          colSpan={4}
                          className="px-4 py-2.5 text-right font-medium text-gray-500 dark:text-gray-400"
                        >
                          Total
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-bold">
                          $
                          {(
                            visibleUserExpenses.reduce(
                              (sum, ue) => sum + Number(ue.totalCents ?? 0),
                              0,
                            ) / 100
                          ).toFixed(2)}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : null}
            </section>

            {/* ── Time Tracking ────────────────────────────────── */}
            <section id="time">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold">Time Tracking</h2>
                <button
                  onClick={() => setShowForm((v) => !v)}
                  className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
                >
                  {showForm ? "Cancel" : "+ Log Time"}
                </button>
              </div>

              {/* ── Add Entry Form ── */}
              {showForm && (
                <form
                  onSubmit={handleSubmit}
                  className="mb-6 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5 grid gap-4 sm:grid-cols-2"
                >
                  {currentUser?.isAdmin && (
                    <div>
                      <label className="block text-sm font-medium mb-1">
                        Employee <span className="text-red-500">*</span>
                      </label>
                      <select
                        name="userId"
                        required
                        defaultValue={currentUser?.id ?? ""}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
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

                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Project Task
                    </label>
                    <select
                      name="taskId"
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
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

                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Date <span className="text-red-500">*</span>
                    </label>
                    <input
                      name="date"
                      type="date"
                      required
                      defaultValue={todayDateInputValue()}
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Hours <span className="text-red-500">*</span>
                    </label>
                    <input
                      name="hours"
                      type="number"
                      step="0.25"
                      min="0.25"
                      required
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                      placeholder="e.g. 2.5"
                    />
                  </div>

                  <div className="flex items-end">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        name="billable"
                        type="checkbox"
                        defaultChecked
                        className="accent-emerald-600"
                      />
                      Billable
                    </label>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium mb-1">
                      Description
                    </label>
                    <input
                      name="description"
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                      placeholder="What did you work on?"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <Button variant="secondary"
                      type="submit"
                      disabled={saving}
                    >
                      {saving ? "Saving…" : "Save Entry"}
                    </Button>
                  </div>
                </form>
              )}

              {/* ── Summary by Employee ── */}
              {entries.length > 0 && currentUser?.isAdmin && (
                <div className="mb-6 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                        <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                          Employee
                        </th>
                        <th className="text-right px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                          Billable
                        </th>
                        <th className="text-right px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                          Total Hours
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(byUser).map(([uid, info]) => (
                        <tr
                          key={uid}
                          className="border-b border-gray-100 dark:border-gray-700/50"
                        >
                          <td className="px-4 py-2.5">{info.name}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            {info.billableHours.toFixed(2)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                            {info.hours.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-gray-50 dark:bg-gray-800/50 font-semibold">
                        <td className="px-4 py-2.5">Total</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">
                          {totalBillable.toFixed(2)}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums">
                          {totalHours.toFixed(2)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {/* ── Individual Entries ── */}
              {(() => {
                const visibleEntries = currentUser?.isAdmin
                  ? entries
                  : entries.filter((e) => e.userId === currentUser?.id);
                return visibleEntries.length === 0 ? (
                  <p className="text-gray-500 dark:text-gray-400 text-sm">
                    No time entries yet. Click &quot;+ Log Time&quot; to add
                    one.
                  </p>
                ) : (
                  <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                          <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                            Date
                          </th>
                          <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                            Project Task
                          </th>
                          <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                            Employee
                          </th>
                          <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                            Description
                          </th>
                          <th className="text-right px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                            Hours
                          </th>
                          <th className="text-center px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                            Billable
                          </th>
                          <th className="px-4 py-2.5">
                            <span className="sr-only">Actions</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleEntries.map((entry) => {
                          const canManageEntry =
                            (currentUser?.isAdmin ||
                              entry.userId === currentUser?.id) &&
                            !entry.locked;
                          const moveProjects = availableProjects.filter(
                            (p) => p.id !== entry.projectId,
                          );

                          return editingEntryId === entry.id &&
                            editEntryForm ? (
                            <tr
                              key={entry.id}
                              className="border-b border-gray-100 dark:border-gray-700/50 last:border-0 bg-emerald-50/40 dark:bg-emerald-900/10"
                            >
                              <td className="px-3 py-2">
                                <input
                                  type="date"
                                  value={editEntryForm.date}
                                  onChange={(e) =>
                                    setEditEntryForm((f) =>
                                      f ? { ...f, date: e.target.value } : f,
                                    )
                                  }
                                  className="w-full rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
                                />
                              </td>
                              <td className="px-3 py-2">
                                <select
                                  value={editEntryForm.taskId}
                                  onChange={(e) =>
                                    setEditEntryForm((f) =>
                                      f ? { ...f, taskId: e.target.value } : f,
                                    )
                                  }
                                  className="w-full rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
                                >
                                  <option value="">No project task</option>
                                  {tasks.map((t) => (
                                    <option key={t.id} value={t.id}>
                                      {t.name}
                                      {!t.countsTowardBudget
                                        ? " (budget exempt)"
                                        : ""}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-3 py-2">
                                {currentUser?.isAdmin ? (
                                  <select
                                    value={editEntryForm.userId}
                                    onChange={(e) =>
                                      setEditEntryForm((f) =>
                                        f
                                          ? { ...f, userId: e.target.value }
                                          : f,
                                      )
                                    }
                                    className="w-full rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
                                  >
                                    {users.map((u) => (
                                      <option key={u.id} value={u.id}>
                                        {u.name}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span className="text-sm">
                                    {entry.user.name}
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  type="text"
                                  value={editEntryForm.description}
                                  onChange={(e) =>
                                    setEditEntryForm((f) =>
                                      f
                                        ? { ...f, description: e.target.value }
                                        : f,
                                    )
                                  }
                                  className="w-full rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
                                />
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  type="number"
                                  step="0.25"
                                  min="0.25"
                                  value={editEntryForm.hours}
                                  onChange={(e) =>
                                    setEditEntryForm((f) =>
                                      f ? { ...f, hours: e.target.value } : f,
                                    )
                                  }
                                  className="w-20 rounded border border-gray-300 px-2 py-1 text-sm text-right focus:outline-none focus:ring-1 focus:ring-emerald-500"
                                />
                              </td>
                              <td className="px-3 py-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={editEntryForm.billable}
                                  onChange={(e) =>
                                    setEditEntryForm((f) =>
                                      f
                                        ? { ...f, billable: e.target.checked }
                                        : f,
                                    )
                                  }
                                  className="accent-emerald-600"
                                />
                              </td>
                              <td className="px-3 py-2 text-right whitespace-nowrap">
                                <Button variant="secondary"
                                  onClick={handleEditEntrySave}
                                  disabled={saving}
                                  className="mr-1"
                                >
                                  Save
                                </Button>
                                <button
                                  onClick={() => {
                                    setEditingEntryId(null);
                                    setEditEntryForm(null);
                                  }}
                                  className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
                                >
                                  Cancel
                                </button>
                              </td>
                            </tr>
                          ) : (
                            <tr
                              key={entry.id}
                              className="hover-action-row border-b border-gray-100 dark:border-gray-700/50 last:border-0"
                            >
                              <td className="px-4 py-2.5 whitespace-nowrap">
                                {formatDateString(entry.date)}
                              </td>
                              <td className="px-4 py-2.5 text-gray-600 dark:text-gray-300">
                                {entry.task?.name || "—"}
                              </td>
                              <td className="px-4 py-2.5">{entry.user.name}</td>
                              <td className="px-4 py-2.5 text-gray-600 dark:text-gray-300">
                                {entry.description || "—"}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums font-medium">
                                {Number(entry.hours).toFixed(2)}
                              </td>
                              <td className="px-4 py-2.5 text-center">
                                {entry.billable ? (
                                  <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
                                ) : (
                                  <span className="inline-block h-2 w-2 rounded-full bg-gray-300 dark:bg-gray-600" />
                                )}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <div className="flex items-center justify-end gap-2">
                                  {movingEntryId === entry.id ? (
                                    <>
                                      <select
                                        value={moveProjectId}
                                        onChange={(e) =>
                                          setMoveProjectId(e.target.value)
                                        }
                                        className="max-w-48 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 py-1 pl-3 text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                                      >
                                        <option value="">Move to...</option>
                                        {moveProjects.map((p) => (
                                          <option key={p.id} value={p.id}>
                                            {p.name}{p.code ? ` - #${p.code}` : ""}
                                          </option>
                                        ))}
                                      </select>
                                      <Button variant="secondary"
                                        onClick={handleMoveEntrySave}
                                        disabled={saving || !moveProjectId}
                                      >
                                        Save
                                      </Button>
                                      <button
                                        onClick={() => {
                                          setMovingEntryId(null);
                                          setMoveProjectId("");
                                        }}
                                        className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
                                      >
                                        Cancel
                                      </button>
                                    </>
                                  ) : entry.locked ? (
                                    <span className="rounded-full capitalize bg-gray-100 dark:bg-gray-700 px-2 py-0.5 text-xs text-gray-500 dark:text-gray-400">
                                      Locked
                                    </span>
                                  ) : (
                                    <>
                                      {canManageEntry && (
                                        <button
                                          type="button"
                                          onClick={() => startEditEntry(entry)}
                                          aria-label={`Edit time entry for ${entry.user.name} on ${formatDateString(entry.date)}`}
                                          title={`Edit time entry for ${entry.user.name} on ${formatDateString(entry.date)}`}
                                          className="hover-row-action text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                                        ><PencilIcon /></button>
                                      )}

                                      {canManageEntry && (
                                        <button
                                          onClick={() => startMoveEntry(entry)}
                                          className="hover-row-action text-sm font-medium text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                                          aria-label={`Move time entry: ${formatDateString(entry.date)}`}
                                          title={`Move time entry: ${formatDateString(entry.date)}`}
                                        >
                                          <MoveIcon />
                                        </button>
                                      )}
                                      {canManageEntry && (
                                        <button title={`Delete time entry: ${formatDateString(entry.date)}`}
                                          onClick={() => handleDelete(entry.id)}
                                          className="hover-row-action text-sm font-medium text-red-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                                          aria-label={`Delete time entry: ${formatDateString(entry.date)}`}
                                        ><TrashIcon /></button>
                                      )}
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </section>
            </div>

            {currentUser?.isAdmin && (
              <div id="project-panel-configuration" role="tabpanel" aria-labelledby="project-tab-configuration" hidden={activeTab !== "configuration"} tabIndex={0} className="min-w-0 space-y-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
                <ProjectRecordsManager projectId={id} section="tasks" inline onClose={() => { loadTimeCategories(); loadEntries(); }} />
                <ProjectRecordsManager projectId={id} section="expenses" inline onClose={loadProjectExpenses} />
              </div>
            )}

            <div id="project-panel-documents" role="tabpanel" aria-labelledby="project-tab-documents" hidden={activeTab !== "documents"} tabIndex={0} className="min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
            {/* ── Documents ────────────────────────────────────── */}
            <section id="documents" className="mb-10">
              <h2 className="text-lg font-semibold mb-4">Documents</h2>

              {/* Upload dropzones per category */}
              {project.code && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 mb-6">
                  {DOCUMENT_CATEGORIES.map((cat) => (
                    <CategoryDropzone
                      key={cat}
                      category={cat}
                      projectId={id}
                      documents={documents.filter((d) => d.category === cat)}
                      onUploadComplete={loadDocuments}
                      onDelete={handleDocDelete}
                    />
                  ))}
                </div>
              )}

              {currentUser?.isAdmin && !project.code && (
                <div className="mb-6 rounded-lg border border-dashed border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800/50 p-6 text-center text-sm text-gray-500 dark:text-gray-400">
                  Set a project code on the{" "}
                  <Link
                    href={`/projects/${id}/edit`}
                    className="text-emerald-600 hover:underline"
                  >
                    edit page
                  </Link>{" "}
                  to enable file uploads with organized Drive folders.
                </div>
              )}

              {/* Uncategorized documents */}
              {documents.filter((d) => !d.category).length > 0 && (
                <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden divide-y divide-gray-100 dark:divide-gray-700/50">
                  {documents
                    .filter((d) => !d.category)
                    .map((doc) => (
                      <DocumentRow
                        key={doc.id}
                        doc={doc}
                        onDelete={handleDocDelete}
                      />
                    ))}
                </div>
              )}
            </section>


            </div>

            {currentUser?.isAdmin && <div id="project-panel-invoices" role="tabpanel" aria-labelledby="project-tab-invoices" hidden={activeTab !== "invoices"} tabIndex={0} className="min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
            {/* ── Invoices ─────────────────────────────────── */}
            <section id="invoices" className="mb-10">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold">Invoices</h2>
                {currentUser?.isAdmin && (
                  <Link
                    href="/invoices"
                    className="text-sm text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    New invoice
                  </Link>
                )}
              </div>

              {invoices.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  No invoices yet for this project.
                </p>
              ) : (
                <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                        <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                          Period
                        </th>
                        <th className="text-right px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                          Total
                        </th>
                        <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoices.map((inv) => (
                        <tr
                          key={inv.id}
                          className="linked-row border-b border-gray-100 dark:border-gray-700/50 last:border-0"
                        >
                          <td className="px-4 py-2.5 tabular-nums text-gray-600 dark:text-gray-300">
                            <Link href={`/invoices/${inv.id}`} className="row-link hover:text-emerald-600 dark:hover:text-emerald-400">
                            {formatDateString(
                              inv.periodStart,
                              undefined,
                              "en-CA",
                            )}{" "}
                            –{" "}
                            {formatDateString(
                              inv.periodEnd,
                              undefined,
                              "en-CA",
                            )}
                            </Link>
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-medium">
                            ${(Number(inv.totalCents) / 100).toFixed(2)}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="rounded-full bg-gray-100 dark:bg-gray-700 px-2.5 py-1 text-xs font-medium capitalize text-gray-700 dark:text-gray-300">
                              {inv.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            </div>}

          </>
        )}
      </div>
    </AppShell>
  );
}

const DOCUMENT_CATEGORIES = [
  "Project Management",
  "Correspondence",
  "Reference Documents",
  "Reporting",
  "Data",
  "Mapping",
] as const;

function CategoryDropzone({
  category,
  projectId,
  documents,
  onUploadComplete,
  onDelete,
}: {
  category: string;
  projectId: string;
  documents: DocumentWithDetails[];
  onUploadComplete: () => void;
  onDelete: (id: string) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { addToast } = useToast();

  async function uploadFiles(files: FileList | File[]) {
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("projectId", projectId);
        fd.append("category", category);
        await apiUpload<ApiResponse<DocumentWithDetails>>(
          "/documents/upload",
          fd,
        );
      }
      addToast(
        `${files.length === 1 ? "File" : "Files"} uploaded to ${category}`,
      );
      onUploadComplete();
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Upload failed", "error");
    } finally {
      setUploading(false);
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length > 0) {
      uploadFiles(e.dataTransfer.files);
    }
  }

  function handleFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files && e.target.files.length > 0) {
      uploadFiles(e.target.files);
      e.target.value = "";
    }
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`rounded-lg border-2 border-dashed p-4 transition-colors ${
        dragging
          ? "border-emerald-400 bg-emerald-50 dark:bg-emerald-900/20"
          : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
      }`}
    >
      <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
        {category}
      </h3>

      {documents.length > 0 && (
        <ul className="space-y-1 mb-3">
          {documents.map((doc) => (
            <li key={doc.id} className="hover-action-row linked-row flex items-center gap-2 text-xs">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-4 w-4 shrink-0 text-gray-400"
              >
                <path d="M3 3.5A1.5 1.5 0 0 1 4.5 2h6.879a1.5 1.5 0 0 1 1.06.44l4.122 4.12A1.5 1.5 0 0 1 17 7.622V16.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 16.5v-13Z" />
              </svg>
              <a
                href={doc.googleDriveUrl ?? "#"}
                target="_blank"
                rel="noopener noreferrer"
                className="row-link truncate text-gray-700 dark:text-gray-300 hover:text-emerald-600 dark:hover:text-emerald-400"
              >
                {doc.name}
              </a>
              <button title={`Delete document: ${doc.name}`}
                onClick={() => onDelete(doc.id)}
                className="hover-row-action ml-auto shrink-0 text-sm font-medium text-red-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                aria-label={`Delete document: ${doc.name}`}
              ><TrashIcon /></button>
            </li>
          ))}
        </ul>
      )}

      <label className="flex flex-col items-center cursor-pointer text-gray-400 dark:text-gray-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors">
        {uploading ? (
          <span className="text-xs">Uploading…</span>
        ) : (
          <>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
              className="h-6 w-6 mb-1"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 16.5V9.75m0 0 3 3m-3-3-3 3M6.75 19.5a4.5 4.5 0 0 1-1.41-8.775 5.25 5.25 0 0 1 10.233-2.33 3 3 0 0 1 3.758 3.848A3.752 3.752 0 0 1 18 19.5H6.75Z"
              />
            </svg>
            <span className="text-xs">Drop files or click to upload</span>
          </>
        )}
        <input
          type="file"
          multiple
          className="hidden"
          onChange={handleFileInput}
          disabled={uploading}
        />
      </label>
    </div>
  );
}

function DocumentRow({
  doc,
  onDelete,
}: {
  doc: DocumentWithDetails;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="hover-action-row linked-row flex items-center gap-4 px-4 py-3">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 20 20"
        fill="currentColor"
        className={`h-8 w-8 shrink-0 ${
          doc.mimeType?.includes("spreadsheet")
            ? "text-green-500"
            : doc.mimeType?.includes("presentation")
              ? "text-yellow-500"
              : doc.mimeType?.includes("pdf")
                ? "text-red-500"
                : doc.mimeType?.includes("image")
                  ? "text-purple-500"
                  : "text-blue-500"
        }`}
      >
        <path d="M3 3.5A1.5 1.5 0 0 1 4.5 2h6.879a1.5 1.5 0 0 1 1.06.44l4.122 4.12A1.5 1.5 0 0 1 17 7.622V16.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 16.5v-13Z" />
      </svg>
      <div className="min-w-0 flex-1">
        <a
          href={doc.googleDriveUrl ?? "#"}
          target="_blank"
          rel="noopener noreferrer"
          className="row-link font-medium text-sm hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors truncate block"
        >
          {doc.name}
          <span className="ml-1.5 text-gray-400 text-xs">↗</span>
        </a>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Added by {doc.uploadedByName} ·{" "}
          {new Date(doc.createdAt).toLocaleDateString()}
          {doc.category && (
            <span className="ml-2 text-gray-400">· {doc.category}</span>
          )}
        </p>
      </div>
      <button title={`Remove document: ${doc.name}`}
        onClick={() => onDelete(doc.id)}
        className="hover-row-action shrink-0 text-sm font-medium text-red-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
        aria-label={`Remove document: ${doc.name}`}
      ><TrashIcon /></button>
    </div>
  );
}
