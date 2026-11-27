import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { Pool } from "pg";
import { validate as isUuid, v4 as uuid } from "uuid";
import { DATABASE_POOL } from "../db/database.module";
import type { CreateTodoDto, Todo, TodoAssignee, UpdateTodoDto, TaskTemplate, TaskTemplateDto } from "@interface/shared";

export interface TodoActor {
  sub: string;
  isAdmin: boolean;
}

@Injectable()
export class TodosService {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  private readonly select = `SELECT t.id, t.title, t.description,
    t.assignee_id AS "assigneeId", t.due_date::text AS "dueDate",
    t.completed_at AS "completedAt", t.created_by_id AS "createdById",
    t.created_at AS "createdAt", t.updated_at AS "updatedAt",
    CASE WHEN u.id IS NOT NULL THEN json_build_object('id', u.id, 'name', u.name)
      ELSE NULL END AS assignee
    FROM todos t LEFT JOIN users u ON u.id = t.assignee_id`;

  private requireAdmin(actor: TodoActor): void {
    if (!actor.isAdmin) throw new ForbiddenException("Admin access required");
  }

  async findAll(actor: TodoActor): Promise<Todo[]> {
    const { rows } = await this.pool.query(
      `${this.select}
       WHERE ($1::boolean OR t.assignee_id = $2::uuid)
       ORDER BY (t.completed_at IS NOT NULL), t.due_date NULLS LAST, t.created_at DESC, t.id`,
      [actor.isAdmin, actor.sub],
    );
    return rows;
  }

  async findById(id: string, actor: TodoActor): Promise<Todo> {
    const { rows } = await this.pool.query(
      `${this.select} WHERE t.id = $1 AND ($2::boolean OR t.assignee_id = $3::uuid)`,
      [id, actor.isAdmin, actor.sub],
    );
    if (!rows[0]) throw new NotFoundException("Task not found");
    return rows[0];
  }

  async findAssignees(actor: TodoActor): Promise<TodoAssignee[]> {
    this.requireAdmin(actor);
    const { rows } = await this.pool.query("SELECT id, name FROM users WHERE active = TRUE ORDER BY name, id");
    return rows;
  }

  private readonly templateColumns = `id, title, description, created_at AS "createdAt", updated_at AS "updatedAt"`;

  async findTemplates(actor: TodoActor): Promise<TaskTemplate[]> {
    this.requireAdmin(actor);
    const { rows } = await this.pool.query(`SELECT ${this.templateColumns} FROM task_templates ORDER BY title, id`);
    return rows;
  }

  private templateDetails(dto: TaskTemplateDto) {
    if (!dto || typeof dto !== "object" || Array.isArray(dto)) {
      throw new BadRequestException("Template details are required.");
    }
    return { title: this.title(dto.title), description: this.description(dto.description) };
  }

  async createTemplate(dto: TaskTemplateDto, actor: TodoActor): Promise<TaskTemplate> {
    this.requireAdmin(actor);
    const { title, description } = this.templateDetails(dto);
    const { rows } = await this.pool.query(
      `INSERT INTO task_templates (id, title, description) VALUES ($1, $2, $3) RETURNING ${this.templateColumns}`,
      [uuid(), title, description],
    );
    return rows[0];
  }

  async updateTemplate(id: string, dto: TaskTemplateDto, actor: TodoActor): Promise<TaskTemplate> {
    this.requireAdmin(actor);
    const { title, description } = this.templateDetails(dto);
    const { rows } = await this.pool.query(
      `UPDATE task_templates SET title = $2, description = $3, updated_at = NOW() WHERE id = $1 RETURNING ${this.templateColumns}`,
      [id, title, description],
    );
    if (!rows[0]) throw new NotFoundException("Template not found");
    return rows[0];
  }

  async removeTemplate(id: string, actor: TodoActor): Promise<void> {
    this.requireAdmin(actor);
    const { rowCount } = await this.pool.query("DELETE FROM task_templates WHERE id = $1", [id]);
    if (rowCount === 0) throw new NotFoundException("Template not found");
  }

  private title(value: unknown): string {
    if (typeof value !== "string" || !value.trim() || value.trim().length > 255) {
      throw new BadRequestException("Task title must be between 1 and 255 characters.");
    }
    return value.trim();
  }

  private description(value: unknown): string | null {
    if (value == null || value === "") return null;
    if (typeof value !== "string" || value.length > 10000) {
      throw new BadRequestException("Task description must be at most 10,000 characters.");
    }
    return value.trim() || null;
  }

  private dueDate(value: unknown): string | null {
    if (value == null || value === "") return null;
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new BadRequestException("Enter a valid due date.");
    }
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
      throw new BadRequestException("Enter a valid due date.");
    }
    return value;
  }

  private async activeAssignee(value: unknown): Promise<string> {
    if (typeof value !== "string" || !isUuid(value)) throw new BadRequestException("Select an active team member.");
    const { rows } = await this.pool.query("SELECT id FROM users WHERE id = $1 AND active = TRUE", [value]);
    if (!rows[0]) throw new BadRequestException("Select an active team member.");
    return value;
  }

  async create(dto: CreateTodoDto, actor: TodoActor): Promise<Todo> {
    this.requireAdmin(actor);
    if (!dto || typeof dto !== "object" || Array.isArray(dto)) throw new BadRequestException("Task details are required.");
    const title = this.title(dto.title);
    const description = this.description(dto.description);
    const dueDate = this.dueDate(dto.dueDate);
    const assigneeId = await this.activeAssignee(dto.assigneeId);
    const id = uuid();
    await this.pool.query(
      `INSERT INTO todos (id, title, description, assignee_id, due_date, created_by_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, title, description, assigneeId, dueDate, actor.sub],
    );
    return this.findById(id, actor);
  }

  async update(id: string, dto: UpdateTodoDto, actor: TodoActor): Promise<Todo> {
    if (!dto || typeof dto !== "object" || Array.isArray(dto)) throw new BadRequestException("Task changes are required.");
    const keys = Object.keys(dto);
    const allowed = actor.isAdmin ? ["title", "description", "assigneeId", "dueDate", "completed"] : ["completed"];
    if (keys.some((key) => !allowed.includes(key))) throw new ForbiddenException("Only admins can change task details or assignments.");
    if (keys.length === 0) throw new BadRequestException("No task changes supplied.");
    if (dto.completed !== undefined && typeof dto.completed !== "boolean") {
      throw new BadRequestException("Task completion must be true or false.");
    }
    const existing = await this.findById(id, actor);
    const values: unknown[] = [id];
    const sets: string[] = [];
    function set(column: string, value: unknown) {
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    }
    if (dto.title !== undefined) set("title", this.title(dto.title));
    if (dto.description !== undefined) set("description", this.description(dto.description));
    if (dto.dueDate !== undefined) set("due_date", this.dueDate(dto.dueDate));
    if (dto.assigneeId !== undefined && dto.assigneeId !== existing.assigneeId) {
      set("assignee_id", await this.activeAssignee(dto.assigneeId));
    }
    if (dto.completed !== undefined) {
      sets.push(`completed_at = ${dto.completed ? "COALESCE(completed_at, NOW())" : "NULL"}`);
    }
    values.push(actor.isAdmin, actor.sub);
    const { rowCount } = await this.pool.query(
      `UPDATE todos SET ${[...sets, "updated_at = NOW()"].join(", ")}
       WHERE id = $1 AND ($${values.length - 1}::boolean OR assignee_id = $${values.length}::uuid)`,
      values,
    );
    if (rowCount === 0) throw new NotFoundException("Task not found or no longer assigned to you");
    return this.findById(id, actor);
  }

  async remove(id: string, actor: TodoActor): Promise<void> {
    this.requireAdmin(actor);
    const { rowCount } = await this.pool.query("DELETE FROM todos WHERE id = $1", [id]);
    if (rowCount === 0) throw new NotFoundException("Task not found");
  }
}
