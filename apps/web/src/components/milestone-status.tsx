"use client";

import { useState } from "react";
import type { ApiResponse, Milestone } from "@interface/shared";
import { api } from "@/lib/api";
import { useToast } from "@/lib/toast-context";

export function MilestoneStatus({ milestone, canManage, canComplete, canReopen, onChange }: {
  milestone: Milestone;
  canManage: boolean;
  canComplete: boolean;
  canReopen: boolean;
  onChange: (milestone: Milestone) => void;
}) {
  const [saving, setSaving] = useState(false);
  const { addToast } = useToast();
  const completed = Boolean(milestone.completedAt);

  async function toggleCompleted() {
    if (saving || (completed ? !canReopen : !canComplete)) return;
    setSaving(true);
    try {
      const result = await api<ApiResponse<Milestone>>(`/milestones/${milestone.id}`, {
        method: "PUT",
        body: JSON.stringify({ completed: !completed }),
      });
      onChange(result.data);
      addToast(completed ? "Milestone reopened" : "Milestone completed");
    } catch (error) {
      addToast(error instanceof Error ? error.message : "Failed to update milestone", "error");
    } finally {
      setSaving(false);
    }
  }

  if (canManage && (completed ? !canReopen : !canComplete)) return null;

  return canManage ? (
    <button
      type="button"
      onClick={toggleCompleted}
      disabled={saving}
      aria-label={`${completed ? "Reopen" : "Complete"} milestone: ${milestone.name}`}
      className={`rounded-lg border px-3 py-1 text-xs font-medium disabled:opacity-50 ${completed
        ? "border-gray-300 text-gray-500 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-800"
        : "border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-400 dark:hover:bg-emerald-950/30"}`}
    >
      {saving ? "Saving…" : completed ? "Reopen" : "Complete"}
    </button>
  ) : (
    <span className="text-xs text-gray-500 dark:text-gray-400">
      {completed ? "Completed" : "Open"}
    </span>
  );
}
