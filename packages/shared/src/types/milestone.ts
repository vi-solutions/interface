export interface Milestone {
  id: string;
  projectId: string;
  name: string;
  date: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpcomingMilestone extends Milestone {
  date: string;
  project: { id: string; name: string; code: string | null };
  client: { id: string; name: string };
}

export interface CreateMilestoneDto {
  projectId: string;
  name: string;
  date?: string;
}

export interface UpdateMilestoneDto {
  completed?: boolean;
  completedAt?: string;
  name?: string;
  date?: string | null;
}
