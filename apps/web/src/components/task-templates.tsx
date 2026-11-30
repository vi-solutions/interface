"use client";



import { TrashIcon } from "@/components/trash-icon";
import { PencilIcon } from "@/components/pencil-icon";
import { useState } from "react";
import type { ApiResponse, TaskTemplate, TaskTemplateDto } from "@interface/shared";
import { api } from "@/lib/api";
import { useToast } from "@/lib/toast-context";
import { Button, Card, EmptyState, ErrorAlert, FormField, Input, Textarea } from "@/components/ui";

export function TaskTemplates({ templates, onChange }: {
  templates: TaskTemplate[];
  onChange: (templates: TaskTemplate[]) => void;
}) {
  const { addToast } = useToast();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setEditingId(null);
    setTitle("");
    setDescription("");
    setError(null);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const dto: TaskTemplateDto = { title: title.trim(), description: description.trim() || null };
    try {
      const { data } = await api<ApiResponse<TaskTemplate>>(editingId ? `/todos/templates/${editingId}` : "/todos/templates", {
        method: editingId ? "PATCH" : "POST", body: JSON.stringify(dto),
      });
      onChange(editingId ? templates.map((template) => template.id === data.id ? data : template) : [...templates, data]);
      addToast(editingId ? "Template updated" : "Template created");
      reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save template");
    } finally {
      setBusy(false);
    }
  }

  async function remove(template: TaskTemplate) {
    if (!window.confirm(`Delete template "${template.title}"? Existing tasks will stay unchanged.`)) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/todos/templates/${template.id}`, { method: "DELETE" });
      onChange(templates.filter((item) => item.id !== template.id));
      if (editingId === template.id) reset();
      addToast("Template deleted");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete template");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mb-6">
      <h2 className="mb-2 font-semibold">Task Templates</h2>
      <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">Reuse a title and description when creating a task. Changes to templates won’t affect existing tasks.</p>
      {error && <ErrorAlert message={error} className="mb-4" />}
      <form onSubmit={save}>
        <fieldset disabled={busy} className="space-y-4">
          <FormField label="Title" htmlFor="template-title" required>
            <Input id="template-title" required maxLength={255} value={title} onChange={(event) => setTitle(event.target.value)} />
          </FormField>
          <FormField label="Description" htmlFor="template-description">
            <Textarea id="template-description" rows={3} maxLength={10000} value={description} onChange={(event) => setDescription(event.target.value)} />
          </FormField>
          <div className="flex gap-2">
            <Button variant="secondary" type="submit">{busy ? "Saving…" : editingId ? "Save Template" : "Create Template"}</Button>
            {editingId && <Button type="button" variant="secondary" onClick={reset}>Cancel</Button>}
          </div>
        </fieldset>
      </form>
      {templates.length === 0 ? <EmptyState message="No templates yet." /> : (
        <ul className="mt-4 divide-y divide-gray-100 dark:divide-gray-700/50">
          {[...templates].sort((a, b) => a.title.localeCompare(b.title)).map((template) => (
            <li key={template.id} className="flex items-start justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="break-words font-medium">{template.title}</p>
                {template.description && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-500 dark:text-gray-400">{template.description}</p>}
              </div>
              <div className="flex shrink-0 gap-2">
                <Button title={`Edit template: ${template.title}`} variant="ghost" disabled={busy} aria-label={`Edit template: ${template.title}`} onClick={() => {
                  setEditingId(template.id); setTitle(template.title); setDescription(template.description ?? ""); setError(null);
                }}><PencilIcon /></Button>
                <Button title={`Delete template: ${template.title}`} variant="ghost" disabled={busy} aria-label={`Delete template: ${template.title}`} className="text-red-600 dark:text-red-400" onClick={() => remove(template)}><TrashIcon /></Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
