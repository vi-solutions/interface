export interface TodoAssignee {
  id: string;
  name: string;
}

/** Standalone assigned work, separate from billable project tasks. */
export interface Todo {
  id: string;
  title: string;
  description: string | null;
  assigneeId: string | null;
  assignee: TodoAssignee | null;
  dueDate: string | null;
  completedAt: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTodoDto {
  title: string;
  assigneeId: string;
  description?: string | null;
  dueDate?: string | null;
}

export interface UpdateTodoDto {
  title?: string;
  assigneeId?: string;
  description?: string | null;
  dueDate?: string | null;
  completed?: boolean;
}

export interface TaskTemplate {
  id: string;
  title: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskTemplateDto {
  title: string;
  description?: string | null;
}
