"use client";

import { Button } from "@/components/ui/button";


import { TrashIcon } from "@/components/trash-icon";
import { PencilIcon } from "@/components/pencil-icon";

import { useId, useRef, useState } from "react";
import type { ApiResponse, Milestone } from "@interface/shared";
import { api } from "@/lib/api";
import { toDateInputValue } from "@/lib/dates";
import { useToast } from "@/lib/toast-context";

export function MilestoneEditor({ projectId, milestone, canDelete = false, onSaved }: {
  projectId: string;
  milestone?: Milestone;
  canDelete?: boolean;
  onSaved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [completedDate, setCompletedDate] = useState("");
  const [saving, setSaving] = useState(false);
  const { addToast } = useToast();
  const inputClass = "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-800";

  return <>
    <button title={milestone ? `Edit milestone: ${milestone.name}` : "Add milestone"} type="button"
      aria-label={milestone ? `Edit milestone: ${milestone.name}` : "Add milestone"}
      className={`${milestone ? "hover-row-action" : ""} text-sm font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 ${milestone
        ? "text-gray-500 dark:text-gray-400"
        : "text-emerald-600 dark:text-emerald-400"}`}
      onClick={() => {
        setName(milestone?.name ?? "");
        setDate(toDateInputValue(milestone?.date));
        setCompletedDate(toDateInputValue(milestone?.completedAt));
        dialog.current?.showModal();
      }}>
      {milestone ? (
        <PencilIcon />
      ) : "+ Add Milestone"}
    </button>
    <dialog ref={dialog} aria-labelledby={titleId}
      className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-md rounded-xl bg-white p-6 text-left text-gray-900 shadow-xl backdrop:bg-black/40 dark:bg-gray-900 dark:text-gray-100"
      onCancel={(event) => { if (saving) event.preventDefault(); }}>
      <form className="space-y-4" onSubmit={async (event) => {
        event.preventDefault();
        if (saving) return;
        setSaving(true);
        try {
          await api<ApiResponse<Milestone>>(milestone ? `/milestones/${milestone.id}` : "/milestones", {
            method: milestone ? "PUT" : "POST",
            body: JSON.stringify({
              ...(milestone ? {} : { projectId }),
              name: name.trim(),
              date: date || (milestone ? null : undefined),
              ...(milestone?.completedAt && completedDate !== toDateInputValue(milestone.completedAt)
                ? { completedAt: new Date(`${completedDate}T12:00:00`).toISOString() } : {}),
            }),
          });
          dialog.current?.close();
          onSaved();
          addToast(milestone ? "Milestone updated" : "Milestone added");
        } catch (error) {
          addToast(error instanceof Error ? error.message : "Failed to save milestone", "error");
        } finally {
          setSaving(false);
        }
      }}>
        <h2 id={titleId} className="text-lg font-semibold">{milestone ? "Edit Milestone" : "Add Milestone"}</h2>
        <fieldset disabled={saving} className="space-y-4">
          <label className="block text-sm font-medium">Name
            <input autoFocus required value={name} onChange={(event) => setName(event.target.value)} className={inputClass} />
          </label>
          <label className="block text-sm font-medium">Due date
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} className={inputClass} />
          </label>
          {milestone?.completedAt && <label className="block text-sm font-medium">Completed date
            <input required type="date" value={completedDate} onChange={(event) => setCompletedDate(event.target.value)} className={inputClass} />
          </label>}
        </fieldset>
        <div className="flex justify-end gap-3">
          {milestone && canDelete && <button title={`Delete milestone: ${milestone.name}`} aria-label={`Delete milestone: ${milestone.name}`} type="button" disabled={saving}
            className="mr-auto text-sm font-medium text-red-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
            onClick={async () => {
              if (saving) return;
              if (!window.confirm(`Delete milestone "${milestone.name}"? This cannot be undone.`)) return;
              setSaving(true);
              try {
                await api(`/milestones/${milestone.id}`, { method: "DELETE" });
                dialog.current?.close();
                onSaved();
                addToast("Milestone removed");
              } catch (error) {
                addToast(error instanceof Error ? error.message : "Failed to remove milestone", "error");
              } finally {
                setSaving(false);
              }
            }}><TrashIcon /></button>}
          <button type="button" disabled={saving} onClick={() => dialog.current?.close()} className="text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400">Cancel</button>
          <Button variant="secondary" type="submit" disabled={saving || !name.trim()} >{saving ? "Saving…" : "Save"}</Button>
        </div>
      </form>
    </dialog>
  </>;
}
