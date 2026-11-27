"use client";

import { AppShell } from "@/components/app-shell";
import { TodoList } from "@/components/todo-list";

export default function TasksPage() {
  return <AppShell><div className="max-w-5xl mx-auto md:p-8"><TodoList /></div></AppShell>;
}
