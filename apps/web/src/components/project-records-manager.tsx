"use client";

import { Button } from "@/components/ui/button";



import { TrashIcon } from "@/components/trash-icon";
import { ArchiveIcon } from "@/components/archive-icon";
import { PencilIcon } from "@/components/pencil-icon";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type {
  ApiResponse, ApiListResponse, User, ProjectExpense, CreateProjectExpenseDto,
  ExpenseType, Expense, Contact, ProjectContactWithDetails, Task, CreateTaskDto,
  UpdateTaskDto, TaskUserBudgetWithUser, CreateTaskUserBudgetDto,
  ProjectUserRateWithUser, CreateProjectUserRateDto,
} from "@interface/shared";
import { api } from "@/lib/api";
import { useToast } from "@/lib/toast-context";

const labels = { expenses: "Expense Types", tasks: "Project Tasks", rates: "Team Rates", contacts: "Contacts" };

export function ProjectRecordsManager({ projectId: id, section, onClose, inline = false }: {
  projectId: string;
  section: keyof typeof labels;
  onClose: () => void;
  inline?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const { addToast } = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [projectExpenses, setProjectExpenses] = useState<ProjectExpense[]>([]);
  const activeProjectExpenses = projectExpenses.filter((expense) => !expense.archivedAt);
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [savingExpense, setSavingExpense] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [editingRate, setEditingRate] = useState("");
  const [savingExpenseEdit, setSavingExpenseEdit] = useState(false);
  const [editingExpenseName, setEditingExpenseName] = useState("");
  const [globalExpenses, setGlobalExpenses] = useState<Expense[]>([]);
  const [expenseMode, setExpenseMode] = useState<"existing" | "custom">(
    "existing",
  );
  const [projectContacts, setProjectContacts] = useState<
    ProjectContactWithDetails[]
  >([]);
  const [allContacts, setAllContacts] = useState<Contact[]>([]);
  const [savingContact, setSavingContact] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [savingTask, setSavingTask] = useState(false);
  const [newTaskUserBudgets, setNewTaskUserBudgets] = useState<
    { userId: string; budgetHours: string }[]
  >([]);
  const [newTaskBudgetHours, setNewTaskBudgetHours] = useState("");
  const [newTaskCountsTowardBudget, setNewTaskCountsTowardBudget] =
    useState(true);
  const [taskUserBudgets, setTaskUserBudgets] = useState<
    Record<string, TaskUserBudgetWithUser[]>
  >({});
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [addingBudgetForTaskId, setAddingBudgetForTaskId] = useState<
    string | null
  >(null);
  const [newBudgetUserId, setNewBudgetUserId] = useState("");
  const [newBudgetHours, setNewBudgetHours] = useState("");
  const [savingUserBudget, setSavingUserBudget] = useState(false);
  const [editingUserBudgetId, setEditingUserBudgetId] = useState<string | null>(
    null,
  );
  const [editingUserBudgetHours, setEditingUserBudgetHours] = useState("");
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingTaskName, setEditingTaskName] = useState("");
  const [editingTaskDescription, setEditingTaskDescription] = useState("");
  const [editingTaskBudgetHours, setEditingTaskBudgetHours] = useState("");
  const [editingTaskCountsTowardBudget, setEditingTaskCountsTowardBudget] =
    useState(true);
  const [savingTaskEdit, setSavingTaskEdit] = useState(false);
  const [projectUserRates, setProjectUserRates] = useState<
    ProjectUserRateWithUser[]
  >([]);
  const [showRateForm, setShowRateForm] = useState(false);
  const [savingRate, setSavingRate] = useState(false);
  const [addMemberUserId, setAddMemberUserId] = useState("");
  const [addMemberHourly, setAddMemberHourly] = useState("");
  const [addMemberDaily, setAddMemberDaily] = useState("");
  const [editingRateId, setEditingRateId] = useState<string | null>(null);
  const [editingHourly, setEditingHourly] = useState("");
  const [editingDaily, setEditingDaily] = useState("");

  const loadProjectExpenses = useCallback(() => {
    api<ApiListResponse<ProjectExpense>>(`/project-expenses?projectId=${id}&includeArchived=true`)
      .then((res) => setProjectExpenses(res.data))
      .catch(() => {});
  }, [id]);

  const loadProjectContacts = useCallback(() => {
    api<ApiListResponse<ProjectContactWithDetails>>(
      `/project-contacts?projectId=${id}`,
    )
      .then((res) => setProjectContacts(res.data))
      .catch(() => {});
  }, [id]);

  const loadTasks = useCallback(() => {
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
    if (!open && !inline) return;
    if (section === "expenses") {
      loadProjectExpenses();
      api<ApiListResponse<Expense>>("/expenses").then((res) => setGlobalExpenses(res.data)).catch(() => {});
    }
    if (section === "contacts") {
      loadProjectContacts();
      api<ApiListResponse<Contact>>("/contacts").then((res) => setAllContacts(res.data)).catch(() => {});
    }
    if (section === "tasks" || section === "rates") {
      api<ApiListResponse<User>>("/users").then((res) => setUsers(res.data)).catch(() => {});
      loadProjectUserRates();
    }
    if (section === "tasks") loadTasks();
  }, [open, inline, section, loadProjectExpenses, loadProjectContacts, loadTasks, loadProjectUserRates]);

  async function saveExpenseType(expense: ProjectExpense) {
    if (savingExpenseEdit) return;
    const name = editingExpenseName.trim();
    const rateCents = Math.round(Number(editingRate) * 100);
    if (!name || (expense.type !== "dollar" &&
      (!editingRate.trim() || !Number.isSafeInteger(rateCents) || rateCents < 0))) {
      addToast("Enter a name and a valid non-negative rate.", "error");
      return;
    }
    setSavingExpenseEdit(true);
    try {
      await api(`/project-expenses/${expense.id}`, {
        method: "PUT",
        body: JSON.stringify({ name, ...(expense.type !== "dollar" ? { rateCents } : {}) }),
      });
      setEditingExpenseId(null);
      addToast("Expense type updated");
      loadProjectExpenses();
      if (inline) onClose();
    } catch (error) {
      addToast(error instanceof Error ? error.message : "Failed to update expense type", "error");
    } finally {
      setSavingExpenseEdit(false);
    }
  }

  const content = <>
        {section === "expenses" && (
          <section className="min-w-0">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">Expense Types</h2>
              <button
                onClick={() => setShowExpenseForm((v) => !v)}
                className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
              >
                {showExpenseForm ? "Cancel" : "+ Add Expense"}
              </button>
            </div>

            {showExpenseForm && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSavingExpense(true);
                  const form = new FormData(e.currentTarget);
                  let dto: CreateProjectExpenseDto;

                  if (expenseMode === "existing") {
                    const expenseId = form.get("expenseId") as string;
                    const rateStr = form.get("rateCents") as string;
                    dto = {
                      projectId: id,
                      expenseId,
                      rateCents: rateStr
                        ? Math.round(parseFloat(rateStr) * 100)
                        : 0,
                    };
                  } else {
                    const rateStr = form.get("rateCents") as string;
                    dto = {
                      projectId: id,
                      name: form.get("name") as string,
                      type: form.get("type") as ExpenseType,
                      description:
                        (form.get("description") as string) || undefined,
                      rateCents: rateStr
                        ? Math.round(parseFloat(rateStr) * 100)
                        : 0,
                    };
                  }
                  try {
                    await api<ApiResponse<ProjectExpense>>(
                      "/project-expenses",
                      {
                        method: "POST",
                        body: JSON.stringify(dto),
                      },
                    );
                    addToast("Expense added");
                    setShowExpenseForm(false);
                    loadProjectExpenses();
                    if (inline) onClose();
                  } catch (err) {
                    addToast(
                      err instanceof Error
                        ? err.message
                        : "Failed to add expense",
                      "error",
                    );
                  } finally {
                    setSavingExpense(false);
                  }
                }}
                className="mb-6 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5 space-y-4"
              >
                <div className="flex gap-4">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="mode"
                      checked={expenseMode === "existing"}
                      onChange={() => setExpenseMode("existing")}
                      className="accent-emerald-600"
                    />
                    From existing
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="mode"
                      checked={expenseMode === "custom"}
                      onChange={() => setExpenseMode("custom")}
                      className="accent-emerald-600"
                    />
                    Create new
                  </label>
                </div>

                {expenseMode === "existing" ? (
                  (() => {
                    const available = globalExpenses.filter(
                      (ge) =>
                        ge.type !== "dollar" &&
                        !projectExpenses.some((pe) => pe.expenseId === ge.id),
                    );
                    return available.length === 0 ? (
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        All global expenses have already been added to this
                        project. You can create a new custom expense instead.
                      </p>
                    ) : (
                      <div>
                        <label className="block text-sm font-medium mb-1">
                          Expense <span className="text-red-500">*</span>
                        </label>
                        <select
                          name="expenseId"
                          required
                          className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                        >
                          <option value="">Select an expense…</option>
                          {available.map((ge) => (
                            <option key={ge.id} value={ge.id}>
                              {ge.name} ({ge.type.replace("_", " ")})
                            </option>
                          ))}
                        </select>
                        <div className="mt-3">
                          <label className="block text-sm font-medium mb-1">
                            Rate ($) <span className="text-red-500">*</span>
                          </label>
                          <input
                            name="rateCents"
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            placeholder="0.00"
                            className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                          />
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="block text-sm font-medium mb-1">
                        Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        name="name"
                        required
                        placeholder="e.g. Mileage"
                        className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1">
                        Type <span className="text-red-500">*</span>
                      </label>
                      <select
                        name="type"
                        required
                        className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                      >
                        <option value="dollar">Dollar</option>
                        <option value="per_km">Per KM</option>
                        <option value="per_day">Per Day</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1">
                        Rate ($)
                      </label>
                      <input
                        name="rateCents"
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-sm font-medium mb-1">
                        Description
                      </label>
                      <input
                        name="description"
                        placeholder="Optional description"
                        className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <Button variant="secondary"
                    type="submit"
                    disabled={savingExpense}

                  >
                    {savingExpense ? "Adding…" : "Add Expense"}
                  </Button>
                </div>
              </form>
            )}

            {activeProjectExpenses.length === 0 && !showExpenseForm ? (
              <p className="text-gray-500 dark:text-gray-400 text-sm">
                No expenses configured for this project.
              </p>
            ) : activeProjectExpenses.length > 0 ? (
              <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                      <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                        Name
                      </th>
                      <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                        Type
                      </th>
                      <th className="text-right px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                        Rate
                      </th>
                      <th className="px-4 py-2.5">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeProjectExpenses.map((pe) => (
                      <tr key={pe.id}
                        className="hover-action-row border-b border-gray-100 dark:border-gray-700/50 last:border-0"
                        onKeyDown={(event) => {
                          if (editingExpenseId !== pe.id || savingExpenseEdit) return;
                          if (event.key === "Escape") setEditingExpenseId(null);
                          if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
                            event.preventDefault();
                            void saveExpenseType(pe);
                          }
                        }}>
                        <td className="px-4 py-2.5 font-medium">
                          {editingExpenseId === pe.id ? (
                            <input type="text" autoFocus required disabled={savingExpenseEdit}
                              aria-label={`Expense type name: ${pe.name}`}
                              value={editingExpenseName} onChange={(event) => setEditingExpenseName(event.target.value)}
                              className="w-full min-w-32 max-w-xs rounded border border-gray-300 bg-white px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:border-gray-600 dark:bg-gray-800" />
                          ) : pe.name}
                        </td>
                        <td className="px-4 py-2.5 capitalize text-gray-600 dark:text-gray-300">
                          {pe.type.replace("_", " ")}
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                          {pe.type === "dollar" ? <span className="text-gray-400">—</span>
                            : editingExpenseId === pe.id ? (
                              <input type="number" step="0.01" min="0" required disabled={savingExpenseEdit}
                                aria-label={`Expense type rate: ${pe.name}`}
                                value={editingRate} onChange={(event) => setEditingRate(event.target.value)}
                                className="ml-auto w-24 rounded border border-gray-300 bg-white px-2 py-1 text-right text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:border-gray-600 dark:bg-gray-800" />
                            ) : `$${(pe.rateCents / 100).toFixed(2)}`}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {editingExpenseId === pe.id ? (
                            <div className="flex items-center justify-end gap-3">
                              <Button variant="secondary" type="button" disabled={savingExpenseEdit} onClick={() => saveExpenseType(pe)}>
                                {savingExpenseEdit ? "Saving…" : "Save"}
                              </Button>
                              <button type="button" disabled={savingExpenseEdit} onClick={() => setEditingExpenseId(null)}
                                className="text-sm font-medium text-emerald-600 hover:underline disabled:opacity-50 dark:text-emerald-400">Cancel</button>
                            </div>
                          ) : (
                            <div className="hover-row-action flex items-center justify-end gap-3">
                              <button type="button"
                                aria-label={`Edit expense type: ${pe.name}`} title={`Edit expense type: ${pe.name}`}
                                onClick={() => {
                                  setEditingExpenseId(pe.id);
                                  setEditingExpenseName(pe.name);
                                  setEditingRate((pe.rateCents / 100).toFixed(2));
                                }}
                                className="text-gray-500 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-gray-400 dark:hover:text-gray-300">
                                <PencilIcon />
                              </button>
                          <button title={`Archive expense type: ${pe.name}`}
                            onClick={async () => {
                              if (!window.confirm("Archive this expense type? Existing logged expenses will be kept.")) return;
                              try {
                                await api(`/project-expenses/${pe.id}`, {
                                  method: "DELETE",
                                });
                                addToast("Expense type archived");
                                loadProjectExpenses();
                                if (inline) onClose();
                              } catch {
                                addToast("Failed to archive expense type", "error");
                              }
                            }}
                            className="text-sm font-medium text-red-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                            aria-label={`Archive expense type: ${pe.name}`}
                          ><ArchiveIcon /></button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        )}

        {section === "tasks" && (
          <section className="min-w-0">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">Project Tasks</h2>
              <button
                onClick={() => {
                  setShowTaskForm((v) => !v);
                  setNewTaskUserBudgets([]);
                  setNewTaskBudgetHours("");
                  setNewTaskCountsTowardBudget(true);
                }}
                className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
              >
                {showTaskForm ? "Cancel" : "+ Add Project Task"}
              </button>
            </div>

            {showTaskForm && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const allocated = newTaskUserBudgets.reduce(
                    (sum, row) =>
                      sum + (row.budgetHours ? parseFloat(row.budgetHours) : 0),
                    0,
                  );
                  const totalBudget = newTaskBudgetHours
                    ? parseFloat(newTaskBudgetHours)
                    : null;
                  if (totalBudget != null && allocated > totalBudget) {
                    addToast(
                      "Per-person budgets exceed the total project task budget",
                      "error",
                    );
                    return;
                  }
                  setSavingTask(true);
                  const form = new FormData(e.currentTarget);
                  const budgetStr = newTaskBudgetHours;
                  const dto: CreateTaskDto = {
                    projectId: id,
                    name: form.get("name") as string,
                    description:
                      (form.get("description") as string) || undefined,
                    budgetHours: budgetStr ? parseFloat(budgetStr) : undefined,
                    countsTowardBudget: newTaskCountsTowardBudget,
                  };
                  try {
                    const res = await api<ApiResponse<Task>>("/tasks", {
                      method: "POST",
                      body: JSON.stringify(dto),
                    });
                    const taskId = res.data.id;
                    await Promise.all(
                      newTaskUserBudgets
                        .filter((row) => row.userId)
                        .map((row) =>
                          api(`/tasks/${taskId}/user-budgets`, {
                            method: "POST",
                            body: JSON.stringify({
                              taskId,
                              userId: row.userId,
                              budgetHours: row.budgetHours
                                ? parseFloat(row.budgetHours)
                                : undefined,
                            } as CreateTaskUserBudgetDto),
                          }),
                        ),
                    );
                    addToast("Project task added");
                    setShowTaskForm(false);
                    setNewTaskUserBudgets([]);
                    setNewTaskBudgetHours("");
                    setNewTaskCountsTowardBudget(true);
                    loadTasks();
                    if (inline) onClose();
                  } catch (err) {
                    addToast(
                      err instanceof Error ? err.message : "Failed to add project task",
                      "error",
                    );
                  } finally {
                    setSavingTask(false);
                  }
                }}
                className="mb-6 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5 grid gap-4 sm:grid-cols-2"
              >
                <div>
                  <label className="block text-sm font-medium mb-1">
                    Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    name="name"
                    required
                    placeholder="e.g. Site Visit"
                    className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">
                    Budget (hours)
                  </label>
                  <input
                    name="budgetHours"
                    type="number"
                    step="0.5"
                    min="0"
                    placeholder="e.g. 40"
                    value={newTaskBudgetHours}
                    onChange={(e) => setNewTaskBudgetHours(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  />
                </div>
                <label className="sm:col-span-2 flex items-start gap-3 rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={newTaskCountsTowardBudget}
                    onChange={(e) =>
                      setNewTaskCountsTowardBudget(e.target.checked)
                    }
                    className="mt-0.5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>
                    <span className="block text-sm font-medium">
                      Counts toward project budget
                    </span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      Turn this off for added-scope work that stays billable but
                      should not reduce the budget.
                    </span>
                  </span>
                </label>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium mb-1">
                    Description
                  </label>
                  <input
                    name="description"
                    placeholder="Optional description"
                    className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium mb-2">
                    Per-Person Budgets
                  </label>
                  <div className="space-y-2">
                    {newTaskUserBudgets.map((row, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <select
                          value={row.userId}
                          onChange={(e) =>
                            setNewTaskUserBudgets((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? { ...r, userId: e.target.value }
                                  : r,
                              ),
                            )
                          }
                          className="flex-1 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                        >
                          <option value="">Select person…</option>
                          {users
                            .filter(
                              (u) =>
                                u.id === row.userId ||
                                !newTaskUserBudgets.some(
                                  (r, i) => i !== idx && r.userId === u.id,
                                ),
                            )
                            .map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                        </select>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          placeholder="Hours"
                          value={row.budgetHours}
                          onChange={(e) =>
                            setNewTaskUserBudgets((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? { ...r, budgetHours: e.target.value }
                                  : r,
                              ),
                            )
                          }
                          className="w-28 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                        />
                        <button title="Remove person from task budget"
                          type="button"
                          onClick={() => {
                            if (!window.confirm("Remove this person from the task budget?")) return;
                            setNewTaskUserBudgets((prev) =>
                              prev.filter((_, i) => i !== idx),
                            );
                          }}
                          className="text-sm font-medium text-red-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                          aria-label="Remove person from task budget"
                        ><TrashIcon /></button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setNewTaskUserBudgets((prev) => [
                          ...prev,
                          { userId: "", budgetHours: "" },
                        ])
                      }
                      className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
                    >
                      + Add person
                    </button>
                    {newTaskUserBudgets.length > 0 && (() => {
                      const allocated = newTaskUserBudgets.reduce(
                        (sum, row) =>
                          sum +
                          (row.budgetHours ? parseFloat(row.budgetHours) : 0),
                        0,
                      );
                      const total = newTaskBudgetHours
                        ? parseFloat(newTaskBudgetHours)
                        : null;
                      const over = total != null && allocated > total;
                      return (
                        <p
                          className={`text-sm tabular-nums ${over ? "text-red-500 dark:text-red-400" : "text-gray-500 dark:text-gray-400"}`}
                        >
                          {allocated.toFixed(1)}h allocated
                          {total != null
                            ? ` / ${total.toFixed(1)}h total budget`
                            : ""}
                        </p>
                      );
                    })()}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <Button variant="secondary"
                    type="submit"
                    disabled={savingTask}

                  >
                    {savingTask ? "Adding…" : "Add Project Task"}
                  </Button>
                </div>
              </form>
            )}

            {tasks.length === 0 && !showTaskForm ? (
              <p className="text-gray-500 dark:text-gray-400 text-sm">
                No project tasks configured.
              </p>
            ) : tasks.length > 0 ? (
              <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                      <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                        Name
                      </th>
                      <th className="text-right px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                        Budget
                      </th>
                      <th className="px-4 py-2.5">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {tasks.map((t) => {
                      const isExpanded = expandedTaskId === t.id;
                      const isEditingTask = editingTaskId === t.id;
                      const userBudgets = taskUserBudgets[t.id] ?? [];
                      return (
                        <>
                          <tr
                            key={t.id}
                            className="hover-action-row border-b border-gray-100 dark:border-gray-700/50"
                          >
                            <td className="px-4 py-2.5">
                              {isEditingTask ? (
                                <div className="flex flex-col gap-1.5">
                                  <input
                                    autoFocus
                                    value={editingTaskName}
                                    onChange={(e) =>
                                      setEditingTaskName(e.target.value)
                                    }
                                    placeholder="Name"
                                    className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                  />
                                  <input
                                    value={editingTaskDescription}
                                    onChange={(e) =>
                                      setEditingTaskDescription(e.target.value)
                                    }
                                    placeholder="Description (optional)"
                                    className="w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1 text-xs text-gray-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                  />
                                  <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
                                    <input
                                      type="checkbox"
                                      checked={editingTaskCountsTowardBudget}
                                      onChange={(e) =>
                                        setEditingTaskCountsTowardBudget(
                                          e.target.checked,
                                        )
                                      }
                                      className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                                    />
                                    Counts toward project budget
                                  </label>
                                </div>
                              ) : (
                                <div className="flex items-start gap-2">
                                  <button
                                    type="button"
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
                                  <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <p className="font-medium">{t.name}</p>
                                      {!t.countsTowardBudget && (
                                        <span className="rounded bg-amber-100 dark:bg-amber-950/40 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                          Budget exempt
                                        </span>
                                      )}
                                    </div>
                                    {t.description && (
                                      <p className="text-xs text-gray-500 dark:text-gray-400">
                                        {t.description}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-gray-600 dark:text-gray-300">
                              {isEditingTask ? (
                                <input
                                  type="number"
                                  step="0.5"
                                  min="0"
                                  placeholder="—"
                                  value={editingTaskBudgetHours}
                                  onChange={(e) =>
                                    setEditingTaskBudgetHours(e.target.value)
                                  }
                                  className="w-24 ml-auto rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1 text-sm text-right focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                              ) : (
                                !t.countsTowardBudget
                                  ? "Excluded"
                                  : t.budgetHours != null
                                    ? `${Number(t.budgetHours)}h`
                                    : "—"
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {isEditingTask ? (
                                <div className="flex items-center justify-end gap-3">
                                  <Button variant="secondary"
                                    type="button"
                                    disabled={
                                      savingTaskEdit || !editingTaskName.trim()
                                    }
                                    onClick={async () => {
                                      setSavingTaskEdit(true);
                                      try {
                                        const dto: UpdateTaskDto = {
                                          name: editingTaskName.trim(),
                                          description:
                                            editingTaskDescription.trim() ||
                                            null,
                                          budgetHours: editingTaskBudgetHours
                                            ? parseFloat(editingTaskBudgetHours)
                                            : null,
                                          countsTowardBudget:
                                            editingTaskCountsTowardBudget,
                                        };
                                        await api(`/tasks/${t.id}`, {
                                          method: "PUT",
                                          body: JSON.stringify(dto),
                                        });
                                        setEditingTaskId(null);
                                        loadTasks();
                                        if (inline) onClose();
                                      } catch {
                                        addToast(
                                          "Failed to save project task",
                                          "error",
                                        );
                                      } finally {
                                        setSavingTaskEdit(false);
                                      }
                                    }}

                                  >
                                    {savingTaskEdit ? "Saving…" : "Save"}
                                  </Button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingTaskId(null)}
                                    className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-end gap-3">
                                  <button title={`Edit project task: ${t.name}`}
                                    type="button"
                                    onClick={() => {
                                      setEditingTaskId(t.id);
                                      setEditingTaskName(t.name);
                                      setEditingTaskDescription(
                                        t.description ?? "",
                                      );
                                      setEditingTaskBudgetHours(
                                        t.budgetHours != null
                                          ? String(Number(t.budgetHours))
                                          : "",
                                      );
                                      setEditingTaskCountsTowardBudget(
                                        t.countsTowardBudget,
                                      );
                                    }}
                                    className="hover-row-action text-sm font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                                    aria-label={`Edit project task: ${t.name}`}
                                  ><PencilIcon /></button>
                                  <button title={`Remove project task: ${t.name}`}
                                    onClick={async () => {
                                      if (!window.confirm("Delete this project task? This cannot be undone.")) return;
                                      try {
                                        await api(`/tasks/${t.id}`, {
                                          method: "DELETE",
                                        });
                                        addToast("Project task removed");
                                        loadTasks();
                                        if (inline) onClose();
                                      } catch {
                                        addToast(
                                          "Failed to remove project task",
                                          "error",
                                        );
                                      }
                                    }}
                                    className="hover-row-action text-sm font-medium text-red-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                                    aria-label={`Remove project task: ${t.name}`}
                                  ><TrashIcon /></button>
                                </div>
                              )}
                            </td>
                          </tr>
                          {isExpanded && (
                            <tr
                              key={`${t.id}-budgets`}
                              className="border-b border-gray-100 dark:border-gray-700/50 bg-gray-50 dark:bg-gray-800/30"
                            >
                              <td
                                colSpan={3}
                                className="px-8 py-4"
                              >
                                <p className="text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-3">
                                  Per-Person Budgets
                                </p>
                                {userBudgets.length > 0 && (
                                  <table className="w-full text-sm mb-3">
                                    <thead>
                                      <tr className="border-b border-gray-200 dark:border-gray-600">
                                        <th className="text-left pb-2 font-medium text-gray-500 dark:text-gray-400">
                                          Person
                                        </th>
                                        <th className="text-right pb-2 font-medium text-gray-500 dark:text-gray-400">
                                          Budgeted Hours
                                        </th>
                                        <th className="pb-2 w-24" />
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {userBudgets.map((ub) => {
                                        const isEditingBudget =
                                          editingUserBudgetId === ub.id;
                                        return (
                                          <tr
                                            key={ub.id}
                                            className="hover-action-row border-b border-gray-100 dark:border-gray-700/50 last:border-0"
                                          >
                                            <td className="py-2">
                                              {ub.user.name}
                                            </td>
                                            <td className="py-2 text-right tabular-nums">
                                              {isEditingBudget ? (
                                                <input
                                                  type="number"
                                                  step="0.5"
                                                  min="0"
                                                  autoFocus
                                                  value={editingUserBudgetHours}
                                                  onChange={(e) =>
                                                    setEditingUserBudgetHours(
                                                      e.target.value,
                                                    )
                                                  }
                                                  onKeyDown={async (e) => {
                                                    if (e.key === "Escape") {
                                                      setEditingUserBudgetId(
                                                        null,
                                                      );
                                                    }
                                                  }}
                                                  className="w-20 ml-auto rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1 text-sm text-right focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                                />
                                              ) : (
                                                <span>
                                                  {ub.budgetHours != null
                                                    ? `${Number(ub.budgetHours)}h`
                                                    : "—"}
                                                </span>
                                              )}
                                            </td>
                                            <td className="py-2 text-right">
                                              <div className="flex items-center justify-end gap-3">
                                                {isEditingBudget ? (
                                                  <>
                                                    <Button variant="secondary"
                                                      type="button"
                                                      onClick={async () => {
                                                        try {
                                                          await api(
                                                            `/tasks/user-budgets/${ub.id}`,
                                                            {
                                                              method: "PUT",
                                                              body: JSON.stringify(
                                                                {
                                                                  budgetHours:
                                                                    editingUserBudgetHours
                                                                      ? parseFloat(
                                                                          editingUserBudgetHours,
                                                                        )
                                                                      : null,
                                                                },
                                                              ),
                                                            },
                                                          );
                                                          setEditingUserBudgetId(
                                                            null,
                                                          );
                                                          loadTasks();
                                                          if (inline) onClose();
                                                        } catch {
                                                          addToast(
                                                            "Failed to save",
                                                            "error",
                                                          );
                                                        }
                                                      }}

                                                    >
                                                      Save
                                                    </Button>
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        setEditingUserBudgetId(
                                                          null,
                                                        )
                                                      }
                                                      className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
                                                    >
                                                      Cancel
                                                    </button>
                                                  </>
                                                ) : (
                                                  <button title={`Edit task budget: ${ub.user.name}`}
                                                    type="button"
                                                    onClick={() => {
                                                      setEditingUserBudgetId(
                                                        ub.id,
                                                      );
                                                      setEditingUserBudgetHours(
                                                        ub.budgetHours != null
                                                          ? String(
                                                              Number(
                                                                ub.budgetHours,
                                                              ),
                                                            )
                                                          : "",
                                                      );
                                                    }}
                                                    className="hover-row-action text-sm font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                                                    aria-label={`Edit task budget: ${ub.user.name}`}
                                                  ><PencilIcon /></button>
                                                )}
                                                <button title={`Remove task budget: ${ub.user.name}`}
                                                  type="button"
                                                  onClick={async () => {
                                                    if (!window.confirm("Remove this person’s task budget allocation?")) return;
                                                    try {
                                                      await api(
                                                        `/tasks/user-budgets/${ub.id}`,
                                                        { method: "DELETE" },
                                                      );
                                                      loadTasks();
                                                      if (inline) onClose();
                                                    } catch {
                                                      addToast(
                                                        "Failed to remove",
                                                        "error",
                                                      );
                                                    }
                                                  }}
                                                  className="hover-row-action text-sm font-medium text-red-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                                                  aria-label={`Remove task budget: ${ub.user.name}`}
                                                ><TrashIcon /></button>
                                              </div>
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                )}
                                {addingBudgetForTaskId === t.id ? (
                                  <form
                                    onSubmit={async (e) => {
                                      e.preventDefault();
                                      setSavingUserBudget(true);
                                      try {
                                        const dto: CreateTaskUserBudgetDto = {
                                          taskId: t.id,
                                          userId: newBudgetUserId,
                                          budgetHours: newBudgetHours
                                            ? parseFloat(newBudgetHours)
                                            : undefined,
                                        };
                                        await api(
                                          `/tasks/${t.id}/user-budgets`,
                                          {
                                            method: "POST",
                                            body: JSON.stringify(dto),
                                          },
                                        );
                                        setAddingBudgetForTaskId(null);
                                        setNewBudgetUserId("");
                                        setNewBudgetHours("");
                                        loadTasks();
                                        if (inline) onClose();
                                      } catch (err) {
                                        addToast(
                                          err instanceof Error
                                            ? err.message
                                            : "Failed to add budget",
                                          "error",
                                        );
                                      } finally {
                                        setSavingUserBudget(false);
                                      }
                                    }}
                                    className="flex items-center gap-3"
                                  >
                                    <select
                                      required
                                      value={newBudgetUserId}
                                      onChange={(e) =>
                                        setNewBudgetUserId(e.target.value)
                                      }
                                      className="flex-1 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                    >
                                      <option value="">
                                        Select person…
                                      </option>
                                      {users
                                        .filter(
                                          (u) =>
                                            !userBudgets.some(
                                              (ub) => ub.userId === u.id,
                                            ),
                                        )
                                        .map((u) => (
                                          <option key={u.id} value={u.id}>
                                            {u.name}
                                          </option>
                                        ))}
                                    </select>
                                    <input
                                      type="number"
                                      step="0.5"
                                      min="0"
                                      placeholder="Hours"
                                      value={newBudgetHours}
                                      onChange={(e) =>
                                        setNewBudgetHours(e.target.value)
                                      }
                                      className="w-24 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                    />
                                    <Button variant="secondary"
                                      type="submit"
                                      disabled={
                                        savingUserBudget || !newBudgetUserId
                                      }

                                    >
                                      {savingUserBudget ? "…" : "Add"}
                                    </Button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setAddingBudgetForTaskId(null);
                                        setNewBudgetUserId("");
                                        setNewBudgetHours("");
                                      }}
                                      className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
                                    >
                                      Cancel
                                    </button>
                                  </form>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAddingBudgetForTaskId(t.id);
                                      setNewBudgetUserId("");
                                      setNewBudgetHours("");
                                    }}
                                    className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
                                  >
                                    + Add person budget
                                  </button>
                                )}
                                {userBudgets.length > 0 && (() => {
                                  const allocated = userBudgets.reduce(
                                    (sum, ub) =>
                                      sum +
                                      (ub.budgetHours
                                        ? Number(ub.budgetHours)
                                        : 0),
                                    0,
                                  );
                                  const total =
                                    t.budgetHours != null
                                      ? Number(t.budgetHours)
                                      : null;
                                  const over =
                                    total != null && allocated > total;
                                  return (
                                    <p
                                      className={`mt-2 text-sm tabular-nums ${over ? "text-red-500 dark:text-red-400" : "text-gray-500 dark:text-gray-400"}`}
                                    >
                                      {allocated.toFixed(1)}h allocated
                                      {total != null
                                        ? ` / ${total.toFixed(1)}h total budget`
                                        : ""}
                                    </p>
                                  );
                                })()}
                              </td>
                            </tr>
                          )}
                        </>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        )}

        {section === "rates" && (
          <section className="min-w-0">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">Team Rates</h2>
              <button
                onClick={() => {
                  setShowRateForm((v) => {
                    if (v) {
                      setAddMemberUserId("");
                      setAddMemberHourly("");
                      setAddMemberDaily("");
                    }
                    return !v;
                  });
                }}
                className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
              >
                {showRateForm ? "Cancel" : "+ Add Member"}
              </button>
            </div>

            {showRateForm && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSavingRate(true);
                  const dto: CreateProjectUserRateDto = {
                    projectId: id,
                    userId: addMemberUserId,
                    hourlyRateCents: addMemberHourly
                      ? Math.round(parseFloat(addMemberHourly) * 100)
                      : undefined,
                    dailyRateCents: addMemberDaily
                      ? Math.round(parseFloat(addMemberDaily) * 100)
                      : undefined,
                  };
                  try {
                    await api<ApiResponse<ProjectUserRateWithUser>>(
                      "/project-user-rates",
                      { method: "POST", body: JSON.stringify(dto) },
                    );
                    addToast("Team member added");
                    setShowRateForm(false);
                    setAddMemberUserId("");
                    setAddMemberHourly("");
                    setAddMemberDaily("");
                    loadProjectUserRates();
                  } catch (err) {
                    addToast(
                      err instanceof Error
                        ? err.message
                        : "Failed to add team member",
                      "error",
                    );
                  } finally {
                    setSavingRate(false);
                  }
                }}
                className="mb-6 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5 grid gap-4 sm:grid-cols-3"
              >
                <div>
                  <label className="block text-sm font-medium mb-1">
                    Team Member <span className="text-red-500">*</span>
                  </label>
                  <select
                    name="userId"
                    required
                    value={addMemberUserId}
                    onChange={(e) => {
                      const uid = e.target.value;
                      setAddMemberUserId(uid);
                      const u = users.find((u) => u.id === uid);
                      if (u) {
                        setAddMemberHourly(
                          u.rateCents > 0 ? (u.rateCents / 100).toFixed(2) : "",
                        );
                        setAddMemberDaily(
                          u.dailyRateCents > 0
                            ? (u.dailyRateCents / 100).toFixed(2)
                            : "",
                        );
                      } else {
                        setAddMemberHourly("");
                        setAddMemberDaily("");
                      }
                    }}
                    className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  >
                    <option value="">Select…</option>
                    {users
                      .filter(
                        (u) => !projectUserRates.some((r) => r.userId === u.id),
                      )
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">
                    Hourly Rate ($)
                  </label>
                  <input
                    name="hourlyRate"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={addMemberHourly}
                    onChange={(e) => setAddMemberHourly(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">
                    Daily Rate ($)
                  </label>
                  <input
                    name="dailyRate"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={addMemberDaily}
                    onChange={(e) => setAddMemberDaily(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  />
                </div>
                <div className="sm:col-span-3">
                  <Button variant="secondary"
                    type="submit"
                    disabled={savingRate}

                  >
                    {savingRate ? "Adding…" : "Add Member"}
                  </Button>
                </div>
              </form>
            )}

            {projectUserRates.length === 0 && !showRateForm ? (
              <p className="text-gray-500 dark:text-gray-400 text-sm">
                No team members assigned. Add members to set project-specific
                charge-out rates.
              </p>
            ) : projectUserRates.length > 0 ? (
              <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                      <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                        Team Member
                      </th>
                      <th className="text-right px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                        Hourly Rate
                      </th>
                      <th className="text-right px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                        Daily Rate
                      </th>
                      <th className="px-4 py-2.5">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {projectUserRates.map((pur) => {
                      const isEditing = editingRateId === pur.id;
                      return (
                        <tr
                          key={pur.id}
                          className="border-b border-gray-100 dark:border-gray-700/50 last:border-0"
                        >
                          <td className="px-4 py-2.5 font-medium">
                            {pur.user.name}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            {isEditing ? (
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                autoFocus
                                value={editingHourly}
                                onChange={(e) =>
                                  setEditingHourly(e.target.value)
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Escape")
                                    setEditingRateId(null);
                                }}
                                placeholder="—"
                                className="w-24 ml-auto rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1 text-sm text-right focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              />
                            ) : pur.hourlyRateCents != null ? (
                              <span className="font-medium">
                                $
                                {(Number(pur.hourlyRateCents) / 100).toFixed(2)}
                                /hr
                              </span>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            {isEditing ? (
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={editingDaily}
                                onChange={(e) =>
                                  setEditingDaily(e.target.value)
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Escape")
                                    setEditingRateId(null);
                                }}
                                placeholder="—"
                                className="w-24 ml-auto rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1 text-sm text-right focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              />
                            ) : pur.dailyRateCents != null ? (
                              <span className="font-medium">
                                ${(Number(pur.dailyRateCents) / 100).toFixed(2)}
                                /day
                              </span>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <div className="flex items-center justify-end gap-2">
                              {isEditing ? (
                                <Button variant="secondary"
                                  onClick={async () => {
                                    try {
                                      await api(
                                        `/project-user-rates/${pur.id}`,
                                        {
                                          method: "PUT",
                                          body: JSON.stringify({
                                            hourlyRateCents: editingHourly
                                              ? Math.round(
                                                  parseFloat(editingHourly) *
                                                    100,
                                                )
                                              : null,
                                            dailyRateCents: editingDaily
                                              ? Math.round(
                                                  parseFloat(editingDaily) *
                                                    100,
                                                )
                                              : null,
                                          }),
                                        },
                                      );
                                      addToast("Rates updated");
                                      setEditingRateId(null);
                                      loadProjectUserRates();
                                    } catch {
                                      addToast(
                                        "Failed to update rates",
                                        "error",
                                      );
                                    }
                                  }}

                                >
                                  Save
                                </Button>
                              ) : (
                                <button aria-label={`Edit rates: ${pur.user.name}`}
                                  onClick={() => {
                                    setEditingRateId(pur.id);
                                    setEditingHourly(
                                      pur.hourlyRateCents != null
                                        ? (
                                            Number(pur.hourlyRateCents) / 100
                                          ).toFixed(2)
                                        : "",
                                    );
                                    setEditingDaily(
                                      pur.dailyRateCents != null
                                        ? (
                                            Number(pur.dailyRateCents) / 100
                                          ).toFixed(2)
                                        : "",
                                    );
                                  }}
                                  className="text-sm font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                                  title={`Edit rates: ${pur.user.name}`}
                                ><PencilIcon /></button>
                              )}
                              <button title={`Remove team member: ${pur.user.name}`}
                                onClick={async () => {
                                  if (!window.confirm("Remove this team member and their rates from the project?")) return;
                                  try {
                                    await api(`/project-user-rates/${pur.id}`, {
                                      method: "DELETE",
                                    });
                                    addToast("Team member removed");
                                    loadProjectUserRates();
                                  } catch {
                                    addToast(
                                      "Failed to remove team member",
                                      "error",
                                    );
                                  }
                                }}
                                className="text-sm font-medium text-red-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                                aria-label={`Remove team member: ${pur.user.name}`}
                              ><TrashIcon /></button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        )}

        {section === "contacts" && (
          <section className="min-w-0">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">Contacts</h2>
            </div>

            {(() => {
              const assignedIds = new Set(
                projectContacts.map((pc) => pc.contactId),
              );
              const available = allContacts.filter(
                (c) => !assignedIds.has(c.id),
              );
              return available.length > 0 ? (
                <div className="mb-4 flex items-end gap-3">
                  <div className="flex-1">
                    <label className="block text-sm font-medium mb-1">
                      Add a contact
                    </label>
                    <select
                      id="addContactSelect"
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                    >
                      <option value="">Select contact…</option>
                      {available.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {c.agency ? ` — ${c.agency}` : ""}
                          {c.title ? ` (${c.title})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Button variant="secondary"
                    type="button"
                    disabled={savingContact}
                    onClick={async () => {
                      const sel = document.getElementById(
                        "addContactSelect",
                      ) as HTMLSelectElement;
                      const contactId = sel.value;
                      if (!contactId) return;
                      setSavingContact(true);
                      try {
                        await api("/project-contacts", {
                          method: "POST",
                          body: JSON.stringify({
                            projectId: id,
                            contactId,
                          }),
                        });
                        addToast("Contact added to project");
                        loadProjectContacts();
                        sel.value = "";
                      } catch {
                        addToast("Failed to add contact", "error");
                      } finally {
                        setSavingContact(false);
                      }
                    }}

                  >
                    {savingContact ? "Adding…" : "Add"}
                  </Button>
                </div>
              ) : allContacts.length === 0 ? (
                <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
                  No contacts exist yet.{" "}
                  <a
                    href="/contacts"
                    className="text-emerald-600 hover:underline"
                  >
                    Add contacts on the Contacts page
                  </a>
                  .
                </p>
              ) : (
                <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
                  All contacts are already assigned to this project.
                </p>
              );
            })()}

            {projectContacts.length === 0 ? (
              <p className="text-gray-500 dark:text-gray-400 text-sm">
                No contacts assigned to this project.
              </p>
            ) : (
              <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                      <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                        Name
                      </th>
                      <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                        Agency
                      </th>
                      <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                        Title
                      </th>
                      <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                        Email
                      </th>
                      <th className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400">
                        Phone
                      </th>
                      <th className="w-12" />
                    </tr>
                  </thead>
                  <tbody>
                    {projectContacts.map((pc) => (
                      <tr
                        key={pc.id}
                        className="border-b border-gray-100 dark:border-gray-700/50"
                      >
                        <td className="px-4 py-2.5 font-medium">
                          {pc.contact.name}
                        </td>
                        <td className="px-4 py-2.5 text-gray-500 dark:text-gray-400">
                          {pc.contact.agency || "—"}
                        </td>
                        <td className="px-4 py-2.5 text-gray-500 dark:text-gray-400">
                          {pc.contact.title || "—"}
                        </td>
                        <td className="px-4 py-2.5 text-gray-500 dark:text-gray-400">
                          {pc.contact.email ? (
                            <a
                              href={`mailto:${pc.contact.email}`}
                              className="hover:underline"
                            >
                              {pc.contact.email}
                            </a>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-gray-500 dark:text-gray-400">
                          {pc.contact.phone || "—"}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button title={`Remove contact from project: ${pc.contact.name}`}
                            onClick={async () => {
                              if (!window.confirm("Remove this contact from the project?")) return;
                              try {
                                await api(`/project-contacts/${pc.id}`, {
                                  method: "DELETE",
                                });
                                addToast("Contact removed from project");
                                loadProjectContacts();
                              } catch {
                                addToast("Failed to remove contact", "error");
                              }
                            }}
                            className="text-sm font-medium text-red-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                            aria-label={`Remove contact from project: ${pc.contact.name}`}
                          ><TrashIcon /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
  </>;

  if (inline) return <div className="min-w-0 space-y-8">{content}</div>;

  return <>
    <button type="button" className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
      onClick={() => { setOpen(true); dialog.current?.showModal(); }}>
      Manage {labels[section]}
    </button>
    <dialog ref={dialog} aria-labelledby={titleId} onClose={() => { setOpen(false); onClose(); }}
      className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%_-_2rem)] max-w-4xl overflow-y-auto rounded-xl bg-white p-6 text-gray-900 shadow-xl backdrop:bg-black/40 dark:bg-gray-900 dark:text-gray-100">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 id={titleId} className="text-lg font-semibold">Manage {labels[section]}</h2>
        <button type="button" onClick={() => dialog.current?.close()} className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400">Done</button>
      </div>
        {content}
    </dialog>
  </>;
}
