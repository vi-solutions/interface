"use client";



import { TrashIcon } from "@/components/trash-icon";
import { PencilIcon } from "@/components/pencil-icon";
import { useEffect, useState } from "react";
import type {
  ApiListResponse,
  ApiResponse,
  CreateTodoDto,
  Todo,
  TodoAssignee,
  TaskTemplate,
} from "@interface/shared";
import { TaskTemplates } from "@/components/task-templates";
import { api } from "@/lib/api";
import { formatDateString, todayDateInputValue } from "@/lib/dates";
import { useRequireAuth } from "@/lib/use-require-auth";
import { useToast } from "@/lib/toast-context";
import {
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  FormField,
  Input,
  PageHeader,
  Select,
  Textarea,
} from "@/components/ui";

export function TodoList() {
  const { authenticated, user } = useRequireAuth();
  const { addToast } = useToast();
  const [todos, setTodos] = useState<Todo[]>([]);
  const [assignees, setAssignees] = useState<TodoAssignee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Todo | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("open");
  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templatesLoading, setTemplatesLoading] = useState(true);
  const [templateId, setTemplateId] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDescription, setTaskDescription] = useState("");

  useEffect(() => {
    if (!authenticated || !user) return;
    let active = true;
    if (
      user.isAdmin &&
      new URLSearchParams(window.location.search).get("assignedTo") === "me"
    ) {
      setAssigneeFilter(user.id);
    }
    setLoading(true);
    setError(null);
    api<ApiListResponse<Todo>>("/todos")
      .then((res) => {
        if (active) setTodos(res.data);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : "Failed to load tasks");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    if (user.isAdmin) {
      setTemplatesLoading(true);
      api<ApiListResponse<TaskTemplate>>("/todos/templates")
        .then((res) => {
          if (active) setTemplates(res.data);
        })
        .catch((err) => {
          if (active)
            setError(
              err instanceof Error ? err.message : "Failed to load templates",
            );
        })
        .finally(() => {
          if (active) setTemplatesLoading(false);
        });
      api<ApiListResponse<TodoAssignee>>("/todos/assignees")
        .then((res) => {
          if (active) setAssignees(res.data);
        })
        .catch((err) => {
          if (active)
            setError(
              err instanceof Error
                ? err.message
                : "Failed to load team members",
            );
        });
    }
    return () => {
      active = false;
    };
  }, [authenticated, user]);

  if (!authenticated || !user) return null;

  const query = search.trim().toLowerCase();
  const visible = todos
    .filter(
      (todo) =>
        (statusFilter === "all" ||
          Boolean(todo.completedAt) === (statusFilter === "completed")) &&
        (!user.isAdmin ||
          assigneeFilter === "all" ||
          (assigneeFilter === "unassigned"
            ? todo.assigneeId === null
            : todo.assigneeId === assigneeFilter)) &&
        [todo.title, todo.description ?? "", todo.assignee?.name ?? ""].some(
          (value) => value.toLowerCase().includes(query),
        ),
    )
    .sort(
      (a, b) =>
        Number(Boolean(a.completedAt)) - Number(Boolean(b.completedAt)) ||
        (a.dueDate ?? "9999-12-31").localeCompare(b.dueDate ?? "9999-12-31") ||
        b.createdAt.localeCompare(a.createdAt),
    );
  const today = todayDateInputValue();

  function openForm(todo: Todo | null) {
    setEditing(todo);
    setTemplateId("");
    setTaskTitle(todo?.title ?? "");
    setTaskDescription(todo?.description ?? "");
    setFormOpen(true);
    setError(null);
  }

  async function saveTask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    const dto: CreateTodoDto = {
      title: String(form.get("title") ?? "").trim(),
      description: String(form.get("description") ?? "").trim() || null,
      assigneeId: String(form.get("assigneeId") ?? ""),
      dueDate: String(form.get("dueDate") ?? "") || null,
    };
    try {
      const { data } = await api<ApiResponse<Todo>>(
        editing ? `/todos/${editing.id}` : "/todos",
        {
          method: editing ? "PATCH" : "POST",
          body: JSON.stringify(dto),
        },
      );
      setTodos((items) =>
        editing
          ? items.map((item) => (item.id === data.id ? data : item))
          : [data, ...items],
      );
      addToast(editing ? "Task updated" : "Task created");
      setFormOpen(false);
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save task");
    } finally {
      setSaving(false);
    }
  }

  async function toggleCompleted(todo: Todo) {
    setBusyId(todo.id);
    setError(null);
    try {
      const { data } = await api<ApiResponse<Todo>>(`/todos/${todo.id}`, {
        method: "PATCH",
        body: JSON.stringify({ completed: !todo.completedAt }),
      });
      setTodos((items) =>
        items.map((item) => (item.id === data.id ? data : item)),
      );
      addToast(todo.completedAt ? "Task reopened" : "Task completed");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update task");
    } finally {
      setBusyId(null);
    }
  }

  async function deleteTask(todo: Todo) {
    if (!window.confirm(`Delete task "${todo.title}"? This cannot be undone.`))
      return;
    setBusyId(todo.id);
    setError(null);
    try {
      await api(`/todos/${todo.id}`, { method: "DELETE" });
      setTodos((items) => items.filter((item) => item.id !== todo.id));
      if (editing?.id === todo.id) {
        setFormOpen(false);
        setEditing(null);
      }
      addToast("Task deleted");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete task");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <PageHeader title="Tasks">
        {user.isAdmin && (
          <>
            <Button
              variant="secondary"
              onClick={() => setTemplatesOpen((open) => !open)}
              disabled={templatesLoading}
              aria-expanded={templatesOpen}
              aria-controls="task-templates"
            >
              {templatesOpen ? "Hide Templates" : "Templates"}
            </Button>
            <Button
              onClick={() => openForm(null)}
              disabled={saving || Boolean(busyId)}
            >
              New Task
            </Button>
          </>
        )}
      </PageHeader>

      {error && <ErrorAlert message={error} className="mb-4" />}

      {templatesOpen && user.isAdmin && (
        <div id="task-templates">
          <TaskTemplates templates={templates} onChange={setTemplates} />
        </div>
      )}

      {formOpen && user.isAdmin && (
        <Card className="mb-6">
          <form key={editing?.id ?? "new"} onSubmit={saveTask}>
            <h2 className="mb-4 font-semibold">
              {editing ? "Edit Task" : "New Task"}
            </h2>
            <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <FormField label="Template" htmlFor="todo-template">
                  <Select
                    id="todo-template"
                    value={templateId}
                    disabled={templatesLoading}
                    className="select-inset-caret pr-10"
                    onChange={(event) => {
                      const selected = templates.find(
                        (template) => template.id === event.target.value,
                      );
                      setTemplateId(event.target.value);
                      if (selected) {
                        setTaskTitle(selected.title);
                        setTaskDescription(selected.description ?? "");
                      }
                    }}
                  >
                    <option value="">
                      {templatesLoading ? "Loading templates…" : "Custom task"}
                    </option>
                    {[...templates]
                      .sort((a, b) => a.title.localeCompare(b.title))
                      .map((template) => (
                        <option key={template.id} value={template.id}>
                          {template.title}
                        </option>
                      ))}
                  </Select>
                </FormField>
              </div>
              <div className="sm:col-span-2">
                <FormField label="Title" htmlFor="todo-title" required>
                  <Input
                    id="todo-title"
                    name="title"
                    required
                    maxLength={255}
                    value={taskTitle}
                    onChange={(event) => setTaskTitle(event.target.value)}
                    autoFocus
                    placeholder="What needs to be done?"
                  />
                </FormField>
              </div>
              <FormField label="Assign to" htmlFor="todo-assignee" required>
                <Select
                  id="todo-assignee"
                  name="assigneeId"
                  required
                  defaultValue={editing?.assigneeId ?? ""}
                  className="select-inset-caret pr-10"
                >
                  <option value="">Select team member…</option>
                  {editing?.assignee &&
                    !assignees.some(
                      (person) => person.id === editing.assigneeId,
                    ) && (
                      <option value={editing.assignee.id}>
                        {editing.assignee.name} (inactive)
                      </option>
                    )}
                  {assignees.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Due date" htmlFor="todo-due-date">
                <Input
                  id="todo-due-date"
                  name="dueDate"
                  type="date"
                  defaultValue={editing?.dueDate ?? ""}
                />
              </FormField>
              <div className="sm:col-span-2">
                <FormField label="Description" htmlFor="todo-description">
                  <Textarea
                    id="todo-description"
                    name="description"
                    rows={3}
                    maxLength={10000}
                    value={taskDescription}
                    onChange={(event) => setTaskDescription(event.target.value)}
                  />
                </FormField>
              </div>
              <div className="sm:col-span-2 flex gap-2">
                <Button variant="secondary" type="submit">
                  {saving
                    ? "Saving…"
                    : editing
                      ? "Save Changes"
                      : "Create Task"}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setFormOpen(false);
                    setEditing(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </fieldset>
          </form>
        </Card>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="min-w-40 flex-1">
          <Input
            type="search"
            aria-label="Search tasks"
            placeholder="Search tasks…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="max-w-full shrink-0">
          <Select
            aria-label="Filter task status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="select-inset-caret pr-10"
          >
            <option value="open">Open</option>
            <option value="completed">Completed</option>
            <option value="all">All statuses</option>
          </Select>
        </div>
        {user.isAdmin && (
          <div className="max-w-full shrink-0">
            <Select
              aria-label="Filter task assignee"
              value={assigneeFilter}
              onChange={(event) => setAssigneeFilter(event.target.value)}
              className="select-inset-caret pr-10"
            >
              <option value="all">All team members</option>
              <option value="unassigned">Unassigned</option>
              {assignees.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                  {person.id === user.id ? " (you)" : ""}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {loading ? (
        <p className="py-8 text-center text-sm text-gray-500">Loading tasks…</p>
      ) : visible.length === 0 ? (
        <EmptyState
          message={
            todos.length
              ? "No tasks match your filters."
              : user.isAdmin
                ? "No tasks yet."
                : "No tasks yet."
          }
        />
      ) : (
        <div className="space-y-3">
          {visible.map((todo) => (
            <Card key={todo.id}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <h2
                    className={`font-semibold break-words ${todo.completedAt ? "text-gray-500 dark:text-gray-400" : ""}`}
                  >
                    {todo.completedAt && (
                      <span aria-label="Completed" className="mr-2">
                        ✓
                      </span>
                    )}
                    {todo.title}
                  </h2>
                  {todo.description && (
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-600 dark:text-gray-300">
                      {todo.description}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
                    <span>{todo.assignee?.name ?? "Unassigned"}</span>
                    {todo.dueDate && (
                      <span
                        className={
                          !todo.completedAt && todo.dueDate < today
                            ? "font-medium text-red-600 dark:text-red-400"
                            : ""
                        }
                      >
                        Due {formatDateString(todo.dueDate)}
                        {!todo.completedAt && todo.dueDate < today
                          ? " · Overdue"
                          : ""}
                      </span>
                    )}
                    {todo.completedAt && (
                      <span>
                        Completed{" "}
                        {new Date(todo.completedAt).toLocaleDateString("en-CA")}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => toggleCompleted(todo)}
                    disabled={saving || Boolean(busyId)}
                  >
                    {busyId === todo.id
                      ? "Saving…"
                      : todo.completedAt
                        ? "Reopen"
                        : "Complete"}
                  </Button>
                  {user.isAdmin && (
                    <>
                      <Button title={`Edit task: ${todo.title}`} aria-label={`Edit task: ${todo.title}`}
                        variant="ghost"
                        onClick={() => openForm(todo)}
                        disabled={saving || Boolean(busyId)}
                      ><PencilIcon /></Button>
                      <Button title={`Delete task: ${todo.title}`} aria-label={`Delete task: ${todo.title}`}
                        variant="ghost"
                        onClick={() => deleteTask(todo)}
                        disabled={saving || Boolean(busyId)}
                        className="text-red-600 dark:text-red-400"
                      ><TrashIcon /></Button>
                    </>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
