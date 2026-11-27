import {
  Injectable,
  Logger,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import { Pool } from "pg";
import { v4 as uuid } from "uuid";
import { DATABASE_POOL } from "../db/database.module";
import { QuickbooksService } from "../quickbooks/quickbooks.service";
import type {
  Invoice,
  InvoiceWithDetails,
  InvoiceListItem,
  InvoiceLineItem,
  InvoicePreview,
  InvoiceRoundingSummary,
  InvoiceLineItemDto,
  CreateInvoiceDto,
  UpdateInvoiceDto,
} from "@interface/shared";

@Injectable()
export class InvoicesService {
  private readonly logger = new Logger(InvoicesService.name);
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: Pool,
    private readonly qbo: QuickbooksService,
  ) {}

  private roundUpToHalfHour(hours: number): number {
    if (hours <= 0) return 0;
    return Math.ceil((hours - Number.EPSILON) * 2) / 2;
  }

  private normalizeLineItems(items: InvoiceLineItemDto[], roundTime = true): InvoiceLineItemDto[] {
    if (!Array.isArray(items) || items.length === 0) {
      throw new BadRequestException("An invoice must have at least one line item.");
    }
    return items.map((item) => {
      const quantity = Number(item?.quantity);
      const unitCents = Number(item?.unitCents);
      if (
        !item ||
        !["time", "expense", "fee"].includes(item.type) ||
        typeof item.description !== "string" ||
        !item.description.trim() ||
        !Number.isFinite(quantity) ||
        quantity === 0 ||
        !Number.isSafeInteger(unitCents)
      ) {
        throw new BadRequestException("Invoice line items are invalid.");
      }
      return {
        ...item,
        description: item.description.trim(),
        // Contributions must retain their exact quantity, without time rounding.
        quantity: roundTime && item.type === "time" && quantity > 0 && unitCents >= 0
          ? this.roundUpToHalfHour(quantity)
          : quantity,
        unitCents,
      };
    });
  }

  private formatInvoicePeriodDate(value: string): string {
    const [year, month, day] = value.slice(0, 10).split("-");
    return `${month}/${day}/${year}`;
  }

  private formatQboLineDescription(params: {
    projectCode: string | null;
    projectName: string;
    lineDescription: string;
    periodStart: string;
    periodEnd: string;
  }): string {
    const codePrefix = params.projectCode ? `[${params.projectCode}] ` : "";
    const description = params.lineDescription.replace(/^Time\s+—\s+/, "");
    return `${codePrefix}${params.projectName}: ${description} (${this.formatInvoicePeriodDate(params.periodStart)} - ${this.formatInvoicePeriodDate(params.periodEnd)})`;
  }

  private async buildRoundingSummary(
    projectId: string,
    projectName: string,
    periodStart: string,
    periodEnd: string,
  ): Promise<InvoiceRoundingSummary> {
    const { rows } = await this.pool.query(
      `SELECT u.id AS user_id, u.name AS user_name,
              SUM(te.hours) AS total_hours,
              SUM(CEIL(te.hours * 2) / 2.0) AS total_hours_rounded
       FROM time_entries te
       JOIN users u ON u.id = te.user_id
       WHERE te.project_id = $1
         AND te.billable = true
         AND te.date >= $2
         AND te.date <= $3
       GROUP BY u.id, u.name
       ORDER BY u.name`,
      [projectId, periodStart, periodEnd],
    );

    const employees = rows.map((row) => {
      const rawHours = Number(row.total_hours);
      const roundedHours = Number(row.total_hours_rounded);
      return {
        userId: row.user_id,
        userName: row.user_name,
        rawHours,
        roundedHours,
        roundedUpHours: roundedHours - rawHours,
      };
    });

    const rawHours = employees.reduce(
      (sum, employee) => sum + employee.rawHours,
      0,
    );
    const roundedHours = employees.reduce(
      (sum, employee) => sum + employee.roundedHours,
      0,
    );

    return {
      projectId,
      projectName,
      rawHours,
      roundedHours,
      roundedUpHours: roundedHours - rawHours,
      employees,
    };
  }

  /* ------------------------------------------------------------------ */
  /*  Preview — aggregate billable data without persisting               */
  /* ------------------------------------------------------------------ */

  async preview(
    projectId: string,
    periodStart: string,
    periodEnd: string,
  ): Promise<InvoicePreview> {
    // Project name
    const { rows: projectRows } = await this.pool.query(
      `SELECT p.name, c.qbo_customer_id
       FROM projects p JOIN clients c ON c.id = p.client_id
       WHERE p.id = $1`,
      [projectId],
    );
    if (!projectRows[0]) throw new NotFoundException("Project not found");
    const { name: projectName } = projectRows[0];

    // Billable time entries grouped by user, joined with their hourly rate
    const { rows: timeRows } = await this.pool.query(
      `SELECT u.id AS user_id, u.name AS user_name,
        SUM(te.hours) AS total_hours,
        SUM(CEIL(te.hours * 2) / 2.0) AS total_hours_rounded,
              COALESCE(pur.hourly_rate_cents, u.rate_cents) AS hourly_rate_cents
       FROM time_entries te
       JOIN users u ON u.id = te.user_id
       LEFT JOIN project_user_rates pur
              ON pur.project_id = te.project_id AND pur.user_id = te.user_id
       WHERE te.project_id = $1
         AND te.billable = true
         AND te.date >= $2
         AND te.date <= $3
       GROUP BY u.id, u.name, pur.hourly_rate_cents, u.rate_cents
       ORDER BY u.name`,
      [projectId, periodStart, periodEnd],
    );

    // Combine expense entries with the same configured category into one line.
    const { rows: expenseRows } = await this.pool.query(
      `SELECT COALESCE(pe.name, e.name) AS expense_name,
              SUM(ue.total_cents) AS total_cents
       FROM user_expenses ue
       JOIN project_expenses pe ON pe.id = ue.project_expense_id
       LEFT JOIN expenses e ON e.id = pe.expense_id
       WHERE ue.project_id = $1
         AND ue.date >= $2
         AND ue.date <= $3
       GROUP BY COALESCE(pe.name, e.name)
       ORDER BY COALESCE(pe.name, e.name)`,
      [projectId, periodStart, periodEnd],
    );

    const lineItems: InvoiceLineItemDto[] = [];
    const roundingEmployees: InvoicePreview["roundingSummary"]["employees"] =
      [];

    for (const row of timeRows) {
      const hours = Number(row.total_hours);
      const roundedHours = Number(row.total_hours_rounded);
      const rateCents = row.hourly_rate_cents
        ? Number(row.hourly_rate_cents)
        : 0;
      lineItems.push({
        type: "time",
        description: `Time — ${row.user_name}`,
        quantity: roundedHours,
        unitCents: rateCents,
      });
      roundingEmployees.push({
        userId: row.user_id,
        userName: row.user_name,
        rawHours: hours,
        roundedHours,
        roundedUpHours: roundedHours - hours,
      });
    }

    for (const row of expenseRows) {
      lineItems.push({
        type: "expense",
        description: row.expense_name,
        quantity: 1,
        unitCents: Number(row.total_cents),
      });
    }

    const roundingRawHours = roundingEmployees.reduce(
      (sum, employee) => sum + employee.rawHours,
      0,
    );
    const roundingRoundedHours = roundingEmployees.reduce(
      (sum, employee) => sum + employee.roundedHours,
      0,
    );
    const roundingRoundedUpHours = roundingRoundedHours - roundingRawHours;

    const totalCents = lineItems.reduce(
      (s, li) => s + Math.round(li.quantity * li.unitCents),
      0,
    );

    return {
      projectId,
      projectName,
      periodStart,
      periodEnd,
      lineItems,
      totalCents,
      roundingSummary: {
        projectId,
        projectName,
        rawHours: roundingRawHours,
        roundedHours: roundingRoundedHours,
        roundedUpHours: roundingRoundedUpHours,
        employees: roundingEmployees,
      },
    };
  }

  /* ------------------------------------------------------------------ */
  /*  CRUD                                                               */
  /* ------------------------------------------------------------------ */

  /** Refresh existing invoices too, while retaining cached numbers if QBO is unavailable. */
  private async refreshInvoiceNumbers(invoices: Invoice[]): Promise<void> {
    const linked = invoices.filter((invoice) => invoice.qboInvoiceId);
    if (linked.length === 0) return;
    try {
      const numbers = await this.qbo.getInvoiceNumbers(
        linked.map((invoice) => invoice.qboInvoiceId!),
      );
      const changed = linked.filter((invoice) =>
        numbers.has(invoice.qboInvoiceId!) &&
        invoice.qboInvoiceNumber !== numbers.get(invoice.qboInvoiceId!),
      );
      if (changed.length === 0) return;
      await this.pool.query(
        `UPDATE invoices i SET qbo_invoice_number = n.number
         FROM unnest($1::uuid[], $2::text[]) AS n(id, number)
         WHERE i.id = n.id`,
        [changed.map((invoice) => invoice.id),
         changed.map((invoice) => numbers.get(invoice.qboInvoiceId!))],
      );
      for (const invoice of changed) {
        invoice.qboInvoiceNumber = numbers.get(invoice.qboInvoiceId!)!;
      }
    } catch {
      this.logger.warn("Could not refresh QuickBooks invoice numbers; using cached numbers.");
    }
  }

  async findAll(projectId?: string): Promise<InvoiceListItem[]> {
    const params: unknown[] = [];
    const projectFilter = projectId
      ? ` AND i.project_id = $${params.push(projectId)}`
      : "";

    const { rows } = await this.pool.query(
      `SELECT i.id, i.project_id AS "projectId",
              i.period_start AS "periodStart", i.period_end AS "periodEnd",
              i.status, i.qbo_invoice_id AS "qboInvoiceId",
              i.qbo_invoice_number AS "qboInvoiceNumber",
              i.notes, i.due_date AS "dueDate",
              i.total_cents AS "totalCents",
              i.created_at AS "createdAt", i.updated_at AS "updatedAt",
              json_build_object('id', p.id, 'name', p.name) AS project
       FROM invoices i
       JOIN projects p ON p.id = i.project_id
       WHERE i.status != 'void'${projectFilter}
       ORDER BY i.created_at DESC`,
      params,
    );
    await this.refreshInvoiceNumbers(rows);
    return rows;
  }

  async findById(id: string): Promise<InvoiceWithDetails> {
    const { rows } = await this.pool.query(
      `SELECT i.id, i.project_id AS "projectId",
              i.period_start AS "periodStart", i.period_end AS "periodEnd",
              i.status, i.qbo_invoice_id AS "qboInvoiceId",
              i.qbo_invoice_number AS "qboInvoiceNumber",
              i.notes, i.due_date AS "dueDate",
              i.total_cents AS "totalCents",
              i.created_at AS "createdAt", i.updated_at AS "updatedAt",
              json_build_object('id', p.id, 'name', p.name) AS project
       FROM invoices i
       JOIN projects p ON p.id = i.project_id
       WHERE i.id = $1`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException("Invoice not found");

    const { rows: lineItems } = await this.pool.query(
      `SELECT id, invoice_id AS "invoiceId", type, description,
              quantity, unit_cents AS "unitCents", total_cents AS "totalCents",
              sort_order AS "sortOrder", created_at AS "createdAt"
       FROM invoice_line_items
       WHERE invoice_id = $1
       ORDER BY sort_order`,
      [id],
    );

    const roundingSummary = await this.buildRoundingSummary(
      rows[0].projectId,
      rows[0].project.name,
      rows[0].periodStart,
      rows[0].periodEnd,
    );

    await this.refreshInvoiceNumbers(rows);
    return { ...rows[0], lineItems, roundingSummary };
  }

  async create(dto: CreateInvoiceDto): Promise<InvoiceWithDetails> {
    // Validate project exists and has a QBO customer
    const { rows: projectRows } = await this.pool.query(
      `SELECT p.name, p.code, c.qbo_customer_id, pc.email AS client_email
       FROM projects p JOIN clients c ON c.id = p.client_id
       LEFT JOIN LATERAL (
         SELECT email
         FROM contacts
         WHERE client_id = c.id
         ORDER BY created_at DESC
         LIMIT 1
       ) pc ON true
       WHERE p.id = $1`,
      [dto.projectId],
    );
    if (!projectRows[0]) throw new NotFoundException("Project not found");

    const {
      name: projectName,
      code: projectCode,
      qbo_customer_id: customerRef,
      client_email: clientEmail,
    } = projectRows[0];
    if (!customerRef) {
      throw new BadRequestException(
        "This project's client is not linked to a QuickBooks customer.",
      );
    }

    const lineItems = this.normalizeLineItems(dto.lineItems);

    const totalCents = lineItems.reduce(
      (s, li) => s + Math.round(li.quantity * li.unitCents),
      0,
    );

    // Push to QBO first — if it fails, don't save locally
    const conn = await this.qbo.getConnection();
    let qboInvoiceId: string | null = null;
    let qboInvoiceNumber: string | null = null;
    if (conn) {
      const created = await this.qbo.createInvoice({
        customerRef,
        customerEmail: clientEmail ?? undefined,
        txnDate: dto.periodEnd,
        dueDate: dto.dueDate,
        memo: dto.notes ?? undefined,
        lineItems: lineItems.map((li) => ({
          type: li.type,
          description: this.formatQboLineDescription({
            projectCode,
            projectName,
            lineDescription: li.description,
            periodStart: dto.periodStart,
            periodEnd: dto.periodEnd,
          }),
          quantity: li.quantity,
          unitCents: li.unitCents,
        })),
      });
      qboInvoiceId = created.id;
      qboInvoiceNumber = created.number;
    }

    // Persist
    const invoiceId = uuid();
    await this.pool.query(
      `INSERT INTO invoices
         (id, project_id, period_start, period_end, status, qbo_invoice_id,
          notes, due_date, total_cents, qbo_invoice_number)
       VALUES ($1, $2, $3, $4, 'draft', $5, $6, $7, $8, $9)`,
      [
        invoiceId,
        dto.projectId,
        dto.periodStart,
        dto.periodEnd,
        qboInvoiceId,
        dto.notes ?? null,
        dto.dueDate ?? null,
        totalCents,
        qboInvoiceNumber,
      ],
    );

    for (let i = 0; i < lineItems.length; i++) {
      const li = lineItems[i];
      const liTotalCents = Math.round(li.quantity * li.unitCents);
      await this.pool.query(
        `INSERT INTO invoice_line_items
           (id, invoice_id, type, description, quantity, unit_cents, total_cents, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          uuid(),
          invoiceId,
          li.type,
          li.description,
          li.quantity,
          li.unitCents,
          liTotalCents,
          i,
        ],
      );
    }

    return this.findById(invoiceId);
  }

  async syncFromQuickbooks() {
    if (!await this.qbo.getConnection()) throw new BadRequestException("Connect QuickBooks before syncing invoices.");
    const { rows: invoices } = await this.pool.query(
      `SELECT i.id, i.qbo_invoice_id, i.updated_at::text AS sync_version, i.period_start, i.period_end,
              p.name AS project_name, p.code AS project_code, c.qbo_customer_id
       FROM invoices i JOIN projects p ON p.id = i.project_id
       JOIN clients c ON c.id = p.client_id WHERE i.qbo_invoice_id IS NOT NULL
       ORDER BY i.created_at`,
    );
    const result = { synced: 0, failed: [] as Array<{ id: string; message: string }> };
    for (const invoice of invoices) {
      try {
        const remote = await this.qbo.getInvoiceForSync(invoice.qbo_invoice_id);
        if (remote.customerRef !== invoice.qbo_customer_id) {
          throw new ConflictException("The QuickBooks customer no longer matches this project's client.");
        }
        const db = await this.pool.connect();
        try {
          await db.query("BEGIN");
          const { rows: current } = await db.query(
            "SELECT id FROM invoices WHERE id = $1 AND updated_at = $2 FOR UPDATE",
            [invoice.id, invoice.sync_version],
          );
          if (!current[0]) throw new ConflictException("This invoice changed during sync. Try syncing again.");
          const { rows: previous } = await db.query(
            "SELECT type, description FROM invoice_line_items WHERE invoice_id = $1 ORDER BY sort_order", [invoice.id],
          );
          const prefix = `${invoice.project_code ? `[${invoice.project_code}] ` : ""}${invoice.project_name}: `;
          const suffix = ` (${this.formatInvoicePeriodDate(String(invoice.period_start).slice(0, 10))} - ${this.formatInvoicePeriodDate(String(invoice.period_end).slice(0, 10))})`;
          const items = remote.lineItems.map((line) => {
            // Remove only our own export wrapper so the next save does not duplicate it.
            const description = line.description.startsWith(prefix) && line.description.endsWith(suffix)
              ? line.description.slice(prefix.length, -suffix.length) : line.description;
            const original = previous.find((item) => item.description === description);
            return { ...line, description, type: line.expense ? "expense" : original?.type ?? (line.quantity < 0 || line.unitCents < 0 ? "fee" : "time") };
          });
          await db.query(
            `UPDATE invoices SET qbo_invoice_number = $2, notes = $3, due_date = $4,
             status = $5, total_cents = $6, updated_at = NOW() WHERE id = $1`,
            [invoice.id, remote.number, remote.notes, remote.dueDate, remote.status,
              items.reduce((sum, item) => sum + item.totalCents, 0)],
          );
          await db.query("DELETE FROM invoice_line_items WHERE invoice_id = $1", [invoice.id]);
          for (const [index, item] of items.entries()) {
            await db.query(
              `INSERT INTO invoice_line_items (id, invoice_id, type, description, quantity, unit_cents, total_cents, sort_order)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
              [uuid(), invoice.id, item.type, item.description, item.quantity, item.unitCents, item.totalCents, index],
            );
          }
          await db.query("COMMIT");
          result.synced++;
        } catch (error) {
          await db.query("ROLLBACK");
          throw error;
        } finally { db.release(); }
      } catch (error) {
        result.failed.push({ id: invoice.id, message: error instanceof Error ? error.message : "Invoice sync failed." });
      }
    }
    return result;
  }

  async getQuickbooksSnapshot(id: string) {
    const { rows } = await this.pool.query("SELECT qbo_invoice_id FROM invoices WHERE id = $1", [id]);
    if (!rows[0]) throw new NotFoundException("Invoice not found");
    if (!rows[0].qbo_invoice_id) throw new BadRequestException("Invoice is not linked to QuickBooks.");
    return this.qbo.getInvoiceEditSnapshot(rows[0].qbo_invoice_id);
  }

  async update(
    id: string,
    dto: UpdateInvoiceDto,
  ): Promise<InvoiceWithDetails> {
    const { rows } = await this.pool.query(
      `SELECT i.project_id, i.period_start, i.period_end, i.status,
              i.qbo_invoice_id, p.name AS project_name, p.code AS project_code,
              c.qbo_customer_id
       FROM invoices i
       JOIN projects p ON p.id = i.project_id
       JOIN clients c ON c.id = p.client_id
       WHERE i.id = $1`,
      [id],
    );
    const invoice = rows[0];
    if (!invoice) throw new NotFoundException("Invoice not found");
    if (invoice.status === "void") {
      throw new BadRequestException("Voided invoices cannot be edited.");
    }
    const lineItems = this.normalizeLineItems(dto.lineItems, false);
    // Reject stale clients that still offer a local-only save.
    if ("saveMode" in dto && dto.saveMode !== undefined && dto.saveMode !== "quickbooks") {
      throw new BadRequestException("Invoice changes must be synchronized with QuickBooks. Refresh the page before saving.");
    }
    const projectId = dto.projectId ?? invoice.project_id;
    let project = {
      name: invoice.project_name, code: invoice.project_code,
      qbo_customer_id: invoice.qbo_customer_id,
    };
    if (projectId !== invoice.project_id) {
      const { rows: projects } = await this.pool.query(
        `SELECT p.name, p.code, c.qbo_customer_id
         FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.id = $1`,
        [projectId],
      );
      if (!projects[0]) throw new NotFoundException("Destination project not found");
      project = projects[0];
    }

    const totalCents = lineItems.reduce(
      (sum, li) => sum + Math.round(li.quantity * li.unitCents),
      0,
    );

    if (invoice.qbo_invoice_id) {
      if (!project.qbo_customer_id) {
        throw new BadRequestException(
          "This project's client is not linked to a QuickBooks customer.",
        );
      }
      if (typeof dto.qboSyncToken !== "string" || !dto.qboSyncToken) {
        throw new ConflictException("Review the current QBO invoice before saving your changes.");
      }
      await this.qbo.updateInvoice(invoice.qbo_invoice_id, {
        customerRef: project.qbo_customer_id,
        expectedSyncToken: dto.qboSyncToken,
        dueDate: dto.dueDate || undefined,
        memo: dto.notes || undefined,
        lineItems: lineItems.map((li) => ({
          type: li.type,
          description: this.formatQboLineDescription({
            projectCode: project.code,
            projectName: project.name,
            lineDescription: li.description,
            periodStart: String(invoice.period_start).slice(0, 10),
            periodEnd: String(invoice.period_end).slice(0, 10),
          }),
          quantity: li.quantity,
          unitCents: li.unitCents,
        })),
      });
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE invoices
         SET notes = $2, due_date = $3, total_cents = $4, project_id = $5, updated_at = NOW()
         WHERE id = $1`,
        [id, dto.notes || null, dto.dueDate || null, totalCents, projectId],
      );
      await client.query("DELETE FROM invoice_line_items WHERE invoice_id = $1", [
        id,
      ]);
      for (let i = 0; i < lineItems.length; i++) {
        const li = lineItems[i];
        await client.query(
          `INSERT INTO invoice_line_items
             (id, invoice_id, type, description, quantity, unit_cents, total_cents, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            uuid(),
            id,
            li.type,
            li.description.trim(),
            li.quantity,
            li.unitCents,
            Math.round(li.quantity * li.unitCents),
            i,
          ],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    return this.findById(id);
  }

  async remove(id: string): Promise<void> {
    const { rows } = await this.pool.query(
      "SELECT qbo_invoice_id FROM invoices WHERE id = $1",
      [id],
    );
    if (!rows[0]) throw new NotFoundException("Invoice not found");

    if (rows[0].qbo_invoice_id) {
      try {
        await this.qbo.deleteInvoice(rows[0].qbo_invoice_id);
      } catch {
        // Already voided in QBO — continue
      }
    }

    await this.pool.query(
      "UPDATE invoices SET status = 'void', updated_at = NOW() WHERE id = $1",
      [id],
    );
  }
}
