import { Injectable, Inject, NotFoundException, BadRequestException } from "@nestjs/common";
import { Pool } from "pg";
import { v4 as uuid } from "uuid";
import { DATABASE_POOL } from "../db/database.module";
import type {
  ProjectExpense,
  CreateProjectExpenseDto,
  UpdateProjectExpenseDto,
} from "@interface/shared";

@Injectable()
export class ProjectExpensesService {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  /**
   * Returns all project_expenses rows for a project, joined with
   * the parent global expense (if linked) to fill in name/type/description.
   */
  async findByProject(projectId: string, includeArchived = false): Promise<ProjectExpense[]> {
    // Auto-create project records for global expenses that don't have one yet
    await this.pool.query(
      `INSERT INTO project_expenses (id, project_id, expense_id, rate_cents)
       SELECT gen_random_uuid(), $1, e.id, COALESCE(e.rate_cents, 0)
       FROM expenses e
       WHERE e.archived_at IS NULL
         AND e.id NOT IN (
           SELECT expense_id FROM project_expenses
           WHERE project_id = $1 AND expense_id IS NOT NULL
         )
       ON CONFLICT (project_id, expense_id) DO NOTHING`,
      [projectId],
    );

    const { rows } = await this.pool.query(
      `SELECT pe.id, pe.project_id AS "projectId", pe.expense_id AS "expenseId",
              COALESCE(pe.name, e.name) AS name,
              COALESCE(pe.description, e.description) AS description,
              COALESCE(pe.type, e.type) AS type,
              COALESCE(pe.rate_cents, e.rate_cents) AS "rateCents",
              COALESCE(pe.archived_at, e.archived_at) AS "archivedAt",
              pe.created_at AS "createdAt", pe.updated_at AS "updatedAt"
       FROM project_expenses pe
       LEFT JOIN expenses e ON e.id = pe.expense_id
       WHERE pe.project_id = $1
         AND ($2::boolean OR (pe.archived_at IS NULL
           AND (pe.expense_id IS NULL OR e.archived_at IS NULL)))
       ORDER BY COALESCE(pe.name, e.name)`,
      [projectId, includeArchived],
    );
    return rows;
  }

  async findById(id: string): Promise<ProjectExpense> {
    const { rows } = await this.pool.query(
      `SELECT pe.id, pe.project_id AS "projectId", pe.expense_id AS "expenseId",
              COALESCE(pe.name, e.name) AS name,
              COALESCE(pe.description, e.description) AS description,
              COALESCE(pe.type, e.type) AS type,
              pe.rate_cents AS "rateCents",
              COALESCE(pe.archived_at, e.archived_at) AS "archivedAt",
              pe.created_at AS "createdAt", pe.updated_at AS "updatedAt"
       FROM project_expenses pe
       LEFT JOIN expenses e ON e.id = pe.expense_id
       WHERE pe.id = $1`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException("Project expense not found");
    return rows[0];
  }

  /**
   * Create a project expense override (for an inherited expense)
   * or a project-specific custom expense (no expenseId).
   */
  async create(dto: CreateProjectExpenseDto): Promise<ProjectExpense> {
    const id = uuid();
    const { rows } = await this.pool.query(
      `INSERT INTO project_expenses (id, project_id, expense_id, name, description, type, rate_cents)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, project_id AS "projectId", expense_id AS "expenseId",
                 name, description, type, rate_cents AS "rateCents",
                 archived_at AS "archivedAt",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [
        id,
        dto.projectId,
        dto.expenseId ?? null,
        dto.name ?? null,
        dto.description ?? null,
        dto.type ?? null,
        dto.rateCents,
      ],
    );
    return rows[0];
  }

  async update(
    id: string,
    dto: UpdateProjectExpenseDto,
  ): Promise<ProjectExpense> {
    const existing = await this.findById(id);
    if (existing.archivedAt) {
      throw new BadRequestException("Archived project expense types cannot be edited.");
    }
    const { rows } = await this.pool.query(
      `UPDATE project_expenses SET name = $2, description = $3, type = $4,
              rate_cents = $5, updated_at = NOW()
       WHERE id = $1
       RETURNING id, project_id AS "projectId", expense_id AS "expenseId",
                 name, description, type, rate_cents AS "rateCents",
                 archived_at AS "archivedAt",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [
        id,
        dto.name ?? existing.name,
        dto.description ?? existing.description,
        dto.type ?? existing.type,
        dto.rateCents ?? existing.rateCents,
      ],
    );
    return rows[0];
  }

  async remove(id: string): Promise<void> {
    const result = await this.pool.query(
      `UPDATE project_expenses pe
       SET archived_at = COALESCE(pe.archived_at, NOW()), updated_at = NOW(),
           name = COALESCE(pe.name, e.name),
           description = COALESCE(pe.description, e.description),
           type = COALESCE(pe.type, e.type)
       FROM (SELECT pe2.id, e2.name, e2.description, e2.type
             FROM project_expenses pe2 LEFT JOIN expenses e2 ON e2.id = pe2.expense_id) e
       WHERE pe.id = $1 AND e.id = pe.id`,
      [id],
    );
    if (result.rowCount === 0)
      throw new NotFoundException("Project expense not found");
  }
}
