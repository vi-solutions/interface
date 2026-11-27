import {
  Injectable,
  Inject,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import { Pool } from "pg";
import { v4 as uuid } from "uuid";
import { DATABASE_POOL } from "../db/database.module";
import type {
  Client,
  ClientWithPrimaryContact,
  CreateClientDto,
  UpdateClientDto,
} from "@interface/shared";

@Injectable()
export class ClientsService {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async findAll(includeArchived = false): Promise<ClientWithPrimaryContact[]> {
    const { rows } = await this.pool.query(
      `SELECT c.id, c.name, c.address, c.notes,
              c.qbo_customer_id AS "qboCustomerId",
              c.archived_at AS "archivedAt",
              c.created_at AS "createdAt", c.updated_at AS "updatedAt",
              CASE WHEN pc.id IS NOT NULL
                THEN json_build_object('id', pc.id, 'name', pc.name, 'email', pc.email, 'title', pc.title)
                ELSE NULL
              END AS "primaryContact"
       FROM clients c
       LEFT JOIN LATERAL (
         SELECT id, name, email, title
         FROM contacts
         WHERE client_id = c.id
         ORDER BY created_at DESC
         LIMIT 1
       ) pc ON true
       WHERE ($1::boolean = TRUE OR c.archived_at IS NULL)
       ORDER BY c.name`,
      [includeArchived],
    );
    return rows;
  }

  async findByUser(userId: string): Promise<ClientWithPrimaryContact[]> {
    const { rows } = await this.pool.query(
      `SELECT DISTINCT ON (c.id) c.id, c.name, c.address, c.notes,
              c.qbo_customer_id AS "qboCustomerId",
              c.archived_at AS "archivedAt",
              c.created_at AS "createdAt", c.updated_at AS "updatedAt",
              CASE WHEN pc.id IS NOT NULL
                THEN json_build_object('id', pc.id, 'name', pc.name, 'email', pc.email, 'title', pc.title)
                ELSE NULL
              END AS "primaryContact"
       FROM clients c
       JOIN projects p ON p.client_id = c.id
       JOIN project_user_rates pur ON pur.project_id = p.id AND pur.user_id = $1
       LEFT JOIN LATERAL (
         SELECT id, name, email, title
         FROM contacts
         WHERE client_id = c.id
         ORDER BY created_at DESC
         LIMIT 1
       ) pc ON true
       WHERE c.archived_at IS NULL AND p.status != 'archived'
       ORDER BY c.id, c.name`,
      [userId],
    );
    return rows;
  }

  async findById(id: string): Promise<Client> {
    const { rows } = await this.pool.query(
      `SELECT id, name, address, notes,
              qbo_customer_id AS "qboCustomerId",
              archived_at AS "archivedAt",
              created_at AS "createdAt", updated_at AS "updatedAt"
       FROM clients WHERE id = $1`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException("Client not found");
    return rows[0];
  }

  async create(dto: CreateClientDto): Promise<Client> {
    const id = uuid();
    const { rows } = await this.pool.query(
      `INSERT INTO clients (id, name, address, notes)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, address, notes,
                 qbo_customer_id AS "qboCustomerId",
                 archived_at AS "archivedAt",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [id, dto.name, dto.address ?? null, dto.notes ?? null],
    );
    return rows[0];
  }

  async update(id: string, dto: UpdateClientDto): Promise<Client> {
    const existing = await this.findById(id);
    const { rows } = await this.pool.query(
      `UPDATE clients SET name = $2, address = $3, notes = $4, updated_at = NOW()
       WHERE id = $1
       RETURNING id, name, address, notes,
                 qbo_customer_id AS "qboCustomerId",
                 archived_at AS "archivedAt",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [
        id,
        dto.name ?? existing.name,
        dto.address !== undefined ? dto.address || null : existing.address,
        dto.notes !== undefined ? dto.notes || null : existing.notes,
      ],
    );
    return rows[0];
  }

  async linkQboCustomer(
    id: string,
    qboCustomerId: string | null,
  ): Promise<Client> {
    const { rows } = await this.pool.query(
      `UPDATE clients SET qbo_customer_id = $2, updated_at = NOW()
       WHERE id = $1
       RETURNING id, name, address, notes,
                 qbo_customer_id AS "qboCustomerId",
                 archived_at AS "archivedAt",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [id, qboCustomerId],
    );
    if (!rows[0]) throw new NotFoundException("Client not found");
    return rows[0];
  }

  async remove(id: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // Prevent new projects or contacts from being attached during deletion.
      const { rows } = await client.query(
        "SELECT id FROM clients WHERE id = $1 FOR UPDATE",
        [id],
      );
      if (!rows[0]) throw new NotFoundException("Client not found");
      // Also prevent new project links to this client's existing contacts.
      await client.query(
        "SELECT id FROM contacts WHERE client_id = $1 ORDER BY id FOR UPDATE",
        [id],
      );
      const { rows: usage } = await client.query(
        `SELECT EXISTS(SELECT 1 FROM projects WHERE client_id = $1)
           OR EXISTS(
             SELECT 1 FROM project_contacts pc
             JOIN contacts c ON c.id = pc.contact_id
             WHERE c.client_id = $1
           ) AS in_use`,
        [id],
      );
      if (usage[0].in_use) {
        throw new ConflictException(
          "This client or its contacts are linked to projects, including archived projects. Archive the client instead to preserve its records.",
        );
      }
      // Unused contacts are removed by the existing foreign key cascade.
      await client.query("DELETE FROM clients WHERE id = $1", [id]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async archive(id: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        `UPDATE clients
         SET archived_at = NOW(), updated_at = NOW()
         WHERE id = $1 AND archived_at IS NULL`,
        [id],
      );
      if (result.rowCount === 0) {
        throw new NotFoundException("Client not found or already archived");
      }
      await client.query(
        `UPDATE projects
         SET status_before_archive = status, status = 'archived', updated_at = NOW()
         WHERE client_id = $1 AND status != 'archived'`,
        [id],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async restore(id: string): Promise<void> {
    const result = await this.pool.query(
      `UPDATE clients
       SET archived_at = NULL, updated_at = NOW()
       WHERE id = $1 AND archived_at IS NOT NULL`,
      [id],
    );
    if (result.rowCount === 0) {
      throw new NotFoundException("Client not found or not archived");
    }
  }
}
