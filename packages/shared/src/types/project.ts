export type ProjectStatus =
  | "draft"
  | "active"
  | "on-hold"
  | "completed"
  | "archived";
export type ProjectPhase =
  | "assessment"
  | "analysis"
  | "restoration"
  | "permitting"
  | "reporting";

export interface Project {
  id: string;
  clientId: string;
  name: string;
  code: string | null;
  description: string | null;
  status: ProjectStatus;
  phase: ProjectPhase | null;
  startDate: string | null;
  endDate: string | null;
  budgetCents: number | null;
  budgetHours: number | null;
  projectManagerId: string | null;
  googleDriveFolderId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProjectDto {
  clientId: string;
  name: string;
  code?: string;
  description?: string;
  status?: ProjectStatus;
  phase?: ProjectPhase;
  startDate?: string;
  endDate?: string;
  budgetCents?: number;
  budgetHours?: number;
  projectManagerId?: string;
}

export interface UpdateProjectDto {
  clientId?: string;
  name?: string;
  code?: string;
  description?: string;
  status?: ProjectStatus;
  phase?: ProjectPhase;
  startDate?: string;
  endDate?: string;
  budgetCents?: number | null;
  budgetHours?: number | null;
  projectManagerId?: string;
}

export interface ProjectWithClient extends Project {
  client: { id: string; name: string };
  projectManager: { id: string; name: string } | null;
}

export interface ProjectFinancialSummary {
  id: string;
  name: string;
  client: { id: string; name: string };
  budgetCents: number | null;
  budgetUsedCents: number;
  revenueCents: number;
  laborCostCents: number;
}

export interface ProjectHoursSummary {
  id: string;
  name: string;
  code: string | null;
  client: { id: string; name: string };
  budgetHours: number;
  usedHours: number;
  remainingHours: number;
}

export interface ProjectBudgetSummary {
  id: string;
  name: string;
  code: string | null;
  client: { id: string; name: string };
  budgetHours: number | null;
  usedHours: number;
  remainingHours: number | null;
  budgetCents: number | null;
  budgetUsedCents: number | null;
  remainingCents: number | null;
}
