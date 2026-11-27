import type { Task, TimeEntryWithUser } from "@interface/shared";

export function projectTaskBudget(tasks: Task[], entries: TimeEntryWithUser[]) {
  const budgetedTasks = tasks.filter((task) => task.countsTowardBudget && Number(task.budgetHours) > 0);
  const taskIds = new Set(budgetedTasks.map((task) => task.id));
  const people = new Map<string, { id: string; name: string; hundredths: number }>();
  let used = 0;

  for (const entry of entries) {
    if (!entry.task || !taskIds.has(entry.task.id)) continue;
    // Time entries and budgets are stored to two decimal places.
    const hundredths = Math.round(Number(entry.hours) * 100);
    used += hundredths;
    const person = people.get(entry.userId) ?? { id: entry.userId, name: entry.user.name, hundredths: 0 };
    person.hundredths += hundredths;
    people.set(entry.userId, person);
  }

  return {
    used: used / 100,
    total: budgetedTasks.reduce((sum, task) => sum + Math.round(Number(task.budgetHours) * 100), 0) / 100,
    people: [...people.values()]
      .map((person) => ({ id: person.id, name: person.name, hours: person.hundredths / 100 }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
  };
}
