import { Injectable, Inject, NotFoundException, BadRequestException, ConflictException } from "@nestjs/common";
import { Pool } from "pg";
import { v4 as uuid } from "uuid";
import { DATABASE_POOL } from "../db/database.module";
import type {
  Milestone,
  UpcomingMilestone,
  CreateMilestoneDto,
  UpdateMilestoneDto,
} from "@interface/shared";

@Injectable()
export class MilestonesService {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async findUpcoming(userId?: string): Promise<UpcomingMilestone[]> {
    const { rows } = await this.pool.query(
      `SELECT m.id, m.project_id AS "projectId", m.name, m.date::text AS date,
              m.completed_at AS "completedAt", m.created_at AS "createdAt", m.updated_at AS "updatedAt",
              json_build_object('id', p.id, 'name', p.name, 'code', p.code) AS project,
              json_build_object('id', c.id, 'name', c.name) AS client
       FROM milestones m
       JOIN projects p ON p.id = m.project_id
       JOIN clients c ON c.id = p.client_id
       WHERE m.completed_at IS NULL AND m.date IS NOT NULL
         AND p.status NOT IN ('archived', 'completed')
         AND c.archived_at IS NULL
         AND ($1::uuid IS NULL OR p.project_manager_id = $1 OR EXISTS (
           SELECT 1 FROM project_user_rates pur
           WHERE pur.project_id = p.id AND pur.user_id = $1
         ))
       ORDER BY m.date, p.name, m.created_at, m.id`,
      [userId ?? null],
    );
    return rows;
  }

  async findByProject(projectId: string): Promise<Milestone[]> {
    const { rows } = await this.pool.query(
      `SELECT id, project_id AS "projectId", name, date, completed_at AS "completedAt",
              created_at AS "createdAt", updated_at AS "updatedAt"
       FROM milestones WHERE project_id = $1 ORDER BY date NULLS LAST, created_at, id`,
      [projectId],
    );
    return rows;
  }

  async findById(id: string): Promise<Milestone> {
    const { rows } = await this.pool.query(
      `SELECT id, project_id AS "projectId", name, date, completed_at AS "completedAt",
              created_at AS "createdAt", updated_at AS "updatedAt"
       FROM milestones WHERE id = $1`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException("Milestone not found");
    return rows[0];
  }

  async create(dto: CreateMilestoneDto): Promise<Milestone> {
    const id = uuid();
    const { rows } = await this.pool.query(
      `INSERT INTO milestones (id, project_id, name, date)
       VALUES ($1, $2, $3, $4)
       RETURNING id, project_id AS "projectId", name, date, completed_at AS "completedAt",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [id, dto.projectId, dto.name, dto.date ?? null],
    );
    return rows[0];
  }

  async update(id: string, dto: UpdateMilestoneDto): Promise<Milestone> {
    if (dto.completed !== undefined && typeof dto.completed !== "boolean") {
      throw new BadRequestException("Milestone completion must be true or false.");
    }
    if (dto.completedAt !== undefined && (
      typeof dto.completedAt !== "string" ||
      !Number.isFinite(Date.parse(dto.completedAt)) ||
      new Date(dto.completedAt).toISOString() !== dto.completedAt
    )) {
      throw new BadRequestException("Enter a valid milestone completion date.");
    }
    if (dto.completedAt !== undefined && dto.completed === false) {
      throw new BadRequestException("A reopened milestone cannot have a completion date.");
    }
    const existing = await this.findById(id);
    if (dto.completedAt !== undefined && !existing.completedAt && dto.completed !== true) {
      throw new BadRequestException("Complete the milestone before setting its completion date.");
    }
    const { rows } = await this.pool.query(
      `UPDATE milestones SET name = $2, date = $3,
                 completed_at = CASE
                   WHEN $6::timestamptz IS NOT NULL THEN $6::timestamptz
                   WHEN $4::boolean IS NULL THEN completed_at
                   WHEN $4 THEN COALESCE(completed_at, NOW())
                   ELSE NULL
                 END,
                 updated_at = NOW()
       WHERE id = $1
         AND ($6::timestamptz IS NULL OR completed_at IS NOT NULL OR $4::boolean IS TRUE)
         AND (
           $4::boolean IS DISTINCT FROM TRUE
           OR completed_at IS NOT NULL
           OR id = (
             SELECT id FROM milestones
             WHERE project_id = $5 AND completed_at IS NULL
             ORDER BY date NULLS LAST, created_at, id
             LIMIT 1
           )
         )
         AND (
           $4::boolean IS DISTINCT FROM FALSE
           OR completed_at IS NULL
           OR id = (
             SELECT id FROM milestones
             WHERE project_id = $5 AND completed_at IS NOT NULL
             ORDER BY date DESC NULLS FIRST, created_at DESC, id DESC
             LIMIT 1
           )
         )
       RETURNING id, project_id AS "projectId", name, date, completed_at AS "completedAt",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [
        id,
        dto.name ?? existing.name,
        dto.date !== undefined ? dto.date : existing.date,
        dto.completed ?? null,
        existing.projectId,
        dto.completedAt ?? null,
      ],
    );
    if (!rows[0]) {
      throw new ConflictException(dto.completed === false
        ? "Only the previous completed milestone can be reopened. Refresh the milestone list and try again."
        : "Only the next open milestone can be completed. Refresh the milestone list and try again.");
    }
    return rows[0];
  }

  async remove(id: string): Promise<void> {
    const result = await this.pool.query(
      "DELETE FROM milestones WHERE id = $1",
      [id],
    );
    if (result.rowCount === 0)
      throw new NotFoundException("Milestone not found");
  }
}
