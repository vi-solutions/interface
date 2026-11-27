import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { ClientsController } from "../src/clients/clients.controller";
import { ClientsService } from "../src/clients/clients.service";

describe("client deletion", () => {
  function setup({ exists = true, inUse = false } = {}) {
    const db = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.startsWith("SELECT id FROM clients")) return { rows: exists ? [{ id: "client-1" }] : [] };
        if (sql.includes("AS in_use")) return { rows: [{ in_use: inUse }] };
        return { rows: [], rowCount: 1 };
      }),
      release: jest.fn(),
    };
    const pool = { connect: jest.fn().mockResolvedValue(db) };
    return { db, service: new ClientsService(pool as never) };
  }

  it("rejects non-admin requests before calling the service", async () => {
    const remove = jest.fn();
    const controller = new ClientsController({ remove } as never);
    await expect(controller.remove("client-1", { user: { isAdmin: false } } as never))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(remove).not.toHaveBeenCalled();
  });

  it("allows admin requests", async () => {
    const remove = jest.fn().mockResolvedValue(undefined);
    const controller = new ClientsController({ remove } as never);
    await controller.remove("client-1", { user: { isAdmin: true } } as never);
    expect(remove).toHaveBeenCalledWith("client-1");
  });

  it("permanently deletes an unused client in a transaction", async () => {
    const { db, service } = setup();
    await service.remove("client-1");
    expect(db.query.mock.calls.map(([sql]) => sql)).toEqual([
      "BEGIN",
      "SELECT id FROM clients WHERE id = $1 FOR UPDATE",
      "SELECT id FROM contacts WHERE client_id = $1 ORDER BY id FOR UPDATE",
      expect.stringContaining("AS in_use"),
      "DELETE FROM clients WHERE id = $1",
      "COMMIT",
    ]);
    expect(db.query).toHaveBeenCalledWith("DELETE FROM clients WHERE id = $1", ["client-1"]);
    expect(db.release).toHaveBeenCalledTimes(1);
  });

  it("blocks clients with projects or contacts attached to projects", async () => {
    const { db, service } = setup({ inUse: true });
    await expect(service.remove("client-1")).rejects.toBeInstanceOf(ConflictException);
    const sql = db.query.mock.calls.find(([query]) => query.includes("AS in_use"))![0];
    expect(sql).toContain("FROM projects WHERE client_id = $1");
    expect(sql).not.toContain("status"); // Archived projects also protect their history.
    expect(sql).toContain("FROM project_contacts pc");
    expect(db.query.mock.calls.some(([query]) => query.startsWith("DELETE"))).toBe(false);
    expect(db.query).toHaveBeenLastCalledWith("ROLLBACK");
    expect(db.release).toHaveBeenCalledTimes(1);
  });

  it("returns not found without deleting when the client is absent", async () => {
    const { db, service } = setup({ exists: false });
    await expect(service.remove("missing")).rejects.toBeInstanceOf(NotFoundException);
    expect(db.query.mock.calls.some(([query]) => query.startsWith("DELETE"))).toBe(false);
    expect(db.query).toHaveBeenLastCalledWith("ROLLBACK");
    expect(db.release).toHaveBeenCalledTimes(1);
  });

  it("rolls back and releases the connection if deletion fails", async () => {
    const { db, service } = setup();
    db.query.mockImplementation(async (sql: string) => {
      if (sql.startsWith("DELETE")) throw new Error("Database error");
      if (sql.includes("AS in_use")) return { rows: [{ in_use: false }] } as never;
      return { rows: [{ id: "client-1" }] } as never;
    });
    await expect(service.remove("client-1")).rejects.toThrow("Database error");
    expect(db.query).toHaveBeenLastCalledWith("ROLLBACK");
    expect(db.release).toHaveBeenCalledTimes(1);
  });
});
