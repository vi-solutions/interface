import { BadRequestException, ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { Pool } from "pg";
import type { ClientRateSheet, ClientRateSheetDetails, ClientExpenseRate } from "@interface/shared";
import { DATABASE_POOL } from "../db/database.module";
import { ClientsService } from "./clients.service";

@Injectable()
export class ClientRateSheetsService {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool, private readonly clients: ClientsService) {}

  private admin(isAdmin: boolean) {
    if (!isAdmin) throw new ForbiddenException("Admin access required");
  }

  async find(clientId: string, isAdmin: boolean): Promise<ClientRateSheet | null> {
    this.admin(isAdmin);
    await this.clients.findById(clientId);
    const { rows } = await this.pool.query('SELECT details, updated_at AS "updatedAt" FROM client_rate_sheets WHERE client_id = $1', [clientId]);
    return rows[0] ? { ...rows[0].details, clientId, updatedAt: rows[0].updatedAt } : null;
  }

  private validate(value: unknown): ClientRateSheetDetails {
    const invalid = (message: string): never => { throw new BadRequestException(message); };
    if (!value || typeof value !== "object" || Array.isArray(value)) return invalid("Rate sheet details are required.");
    const dto = value as Record<string, unknown>;
    function text(value: unknown, label: string, max: number, required = false): string {
      if (typeof value !== "string" || value.length > max || (required && !value.trim())) return invalid(`${label} is invalid.`);
      return value.trim();
    }
    function cents(value: unknown): number {
      if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 999999999) return invalid("Rates must be valid non-negative amounts with at most two decimal places.");
      return value;
    }
    const effectiveDate = text(dto.effectiveDate, "Effective date", 10, true);
    const date = new Date(`${effectiveDate}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== effectiveDate) return invalid("Enter a valid effective date.");
    if (!Array.isArray(dto.services) || dto.services.length === 0 || dto.services.length > 100) return invalid("Add between 1 and 100 role rates.");
    if (!Array.isArray(dto.expenses) || dto.expenses.length > 100) return invalid("Use at most 100 expense rates.");
    const services = dto.services.map((row: unknown) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) return invalid("Role rate is invalid.");
      const rate = row as Record<string, unknown>;
      return { role: text(rate.role, "Role", 255, true), rateCents: cents(rate.rateCents) };
    });
    const expenses = dto.expenses.map((row: unknown): ClientExpenseRate => {
      if (!row || typeof row !== "object" || Array.isArray(row)) return invalid("Expense rate is invalid.");
      const rate = row as Record<string, unknown>;
      if (rate.type !== "dollar" && rate.type !== "per_km" && rate.type !== "per_day") return invalid("Expense type is invalid.");
      return { name: text(rate.name, "Expense name", 255, true), description: rate.description == null ? null : text(rate.description, "Expense description", 2000), type: rate.type, rateCents: cents(rate.rateCents) };
    });
    return {
      effectiveDate, services, expenses,
      companyAddress: text(dto.companyAddress, "Company address", 1000, true),
      serviceType: text(dto.serviceType, "Service type", 255, true),
      expensePolicy: text(dto.expensePolicy, "Expense policy", 10000),
      insurance: text(dto.insurance, "Insurance", 10000),
      terms: text(dto.terms, "Terms", 10000),
    };
  }

  async save(clientId: string, value: ClientRateSheetDetails, isAdmin: boolean): Promise<ClientRateSheet> {
    this.admin(isAdmin);
    const details = this.validate(value);
    await this.clients.findById(clientId);
    const { rows } = await this.pool.query(
      `INSERT INTO client_rate_sheets (client_id, details) VALUES ($1, $2::jsonb)
       ON CONFLICT (client_id) DO UPDATE SET details = EXCLUDED.details, updated_at = NOW()
       RETURNING updated_at AS "updatedAt"`,
      [clientId, JSON.stringify(details)],
    );
    return { ...details, clientId, updatedAt: rows[0].updatedAt };
  }
}
