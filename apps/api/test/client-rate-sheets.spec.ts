import { BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { ClientRateSheetsService } from "../src/clients/client-rate-sheets.service";
import type { ClientRateSheetDetails } from "@interface/shared";

const clientId = "00000000-0000-4000-8000-000000000001";
const otherClientId = "00000000-0000-4000-8000-000000000002";
const details: ClientRateSheetDetails = {
  effectiveDate: "2026-11-26", companyAddress: "120 Rosebud Lake Road", serviceType: "Environmental Consulting Services",
  services: [{ role: "Biologist", rateCents: 13000 }],
  expenses: [{ name: "Mileage", description: null, type: "per_km", rateCents: 72 }],
  expensePolicy: "At cost with pre-approval.", insurance: "Coverage", terms: "Net 30",
};

function setup() {
  const pool = { query: jest.fn().mockResolvedValue({ rows: [{ updatedAt: "now" }] }) };
  const clients = { findById: jest.fn().mockResolvedValue({ id: clientId }) };
  return { pool, clients, service: new ClientRateSheetsService(pool as never, clients as never) };
}

describe("client rate sheets", () => {
  it("requires admin access to read and save pricing", async () => {
    const { service, pool, clients } = setup();
    await expect(service.find(clientId, false)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.save(clientId, details, false)).rejects.toBeInstanceOf(ForbiddenException);
    expect(pool.query).not.toHaveBeenCalled();
    expect(clients.findById).not.toHaveBeenCalled();
  });

  it("saves separate rates for each client without changing the expense catalogue", async () => {
    const { service, pool } = setup();
    await service.save(clientId, details, true);
    await service.save(otherClientId, { ...details, services: [{ role: "Biologist", rateCents: 14500 }], expenses: [{ ...details.expenses[0], rateCents: 85 }] }, true);
    expect(pool.query.mock.calls[0][1][0]).toBe(clientId);
    expect(JSON.parse(pool.query.mock.calls[0][1][1])).toEqual(details);
    const second = pool.query.mock.calls[1][1];
    expect(second[0]).toBe(otherClientId);
    expect(JSON.parse(second[1])).toMatchObject({ services: [{ role: "Biologist", rateCents: 14500 }], expenses: [{ rateCents: 85 }] });
    expect(pool.query.mock.calls.every(([sql]) => !/UPDATE expenses|UPDATE project_user_rates/i.test(sql))).toBe(true);
  });

  it("returns a saved client rate sheet or null for a new one", async () => {
    const { service, pool } = setup();
    pool.query.mockResolvedValueOnce({ rows: [{ details, updatedAt: "now" }] });
    await expect(service.find(clientId, true)).resolves.toEqual({ ...details, clientId, updatedAt: "now" });
    expect(pool.query.mock.calls[0][1]).toEqual([clientId]);
    pool.query.mockResolvedValueOnce({ rows: [] });
    await expect(service.find(otherClientId, true)).resolves.toBeNull();
  });

  it("requires an existing client", async () => {
    const { service, pool, clients } = setup();
    clients.findById.mockRejectedValue(new NotFoundException("Client not found"));
    await expect(service.save(clientId, details, true)).rejects.toBeInstanceOf(NotFoundException);
    expect(pool.query).not.toHaveBeenCalled();
  });

  it.each([
    null, [], { services: [] }, { services: [null] }, { services: [{ role: " ", rateCents: 100 }] },
    { services: [{ role: "Biologist", rateCents: -1 }] }, { services: [{ role: "Biologist", rateCents: 13000.5 }] },
    { services: [{ role: "Biologist", rateCents: "13000" }] }, { effectiveDate: "2026-02-30" },
    { effectiveDate: "invalid" }, { expenses: [{ name: "Mileage", type: "weekly", rateCents: 72 }] },
    { expenses: [{ name: "Mileage", type: "per_km", rateCents: null }] }, { insurance: 42 },
    { terms: "a".repeat(10001) },
  ])("rejects invalid pricing details: %j", async (override) => {
    const { service, pool } = setup();
    const dto = override === null || Array.isArray(override) ? override : { ...details, ...override };
    await expect(service.save(clientId, dto as never, true)).rejects.toBeInstanceOf(BadRequestException);
    expect(pool.query).not.toHaveBeenCalled();
  });

  it("allows optional sections, at-cost expenses and zero rates", async () => {
    const { service } = setup();
    const dto = { ...details, insurance: "", terms: "", expensePolicy: "", services: [{ role: "Support", rateCents: 0 }], expenses: [{ name: "Supplies", description: null, type: "dollar" as const, rateCents: 0 }] };
    await expect(service.save(clientId, dto, true)).resolves.toMatchObject(dto);
  });
});
