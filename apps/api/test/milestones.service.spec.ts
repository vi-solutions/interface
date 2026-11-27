import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { MilestonesService } from "../src/milestones/milestones.service";
import { MilestonesController } from "../src/milestones/milestones.controller";

describe("milestone completion", () => {
  it("rejects non-boolean completion before querying the database", async () => {
    const pool = { query: jest.fn() };
    const service = new MilestonesService(pool as never);
    await expect(service.update("milestone-1", { completed: "yes" } as never)).rejects.toBeInstanceOf(BadRequestException);
    expect(pool.query).not.toHaveBeenCalled();
  });

  it("rejects completion changes by non-admins", async () => {
    const update = jest.fn();
    const controller = new MilestonesController({ update } as never);
    await expect(controller.update("milestone-1", { completed: true }, { user: { isAdmin: false } })).rejects.toBeInstanceOf(ForbiddenException);
    expect(update).not.toHaveBeenCalled();
  });

  it("allows admins to complete and reopen milestones", async () => {
    const update = jest.fn().mockResolvedValue({ id: "milestone-1" });
    const controller = new MilestonesController({ update } as never);
    await controller.update("milestone-1", { completed: true }, { user: { isAdmin: true } });
    await controller.update("milestone-1", { completed: false }, { user: { isAdmin: true } });
    expect(update).toHaveBeenNthCalledWith(1, "milestone-1", { completed: true });
    expect(update).toHaveBeenNthCalledWith(2, "milestone-1", { completed: false });
  });
});

describe("milestone completion order", () => {
  it("reports a conflict when an open milestone is not next", async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    const service = new MilestonesService(pool as never);
    jest.spyOn(service, "findById").mockResolvedValue({ id: "later", projectId: "project-1", name: "Later", date: "2026-12-01", completedAt: null } as never);
    await expect(service.update("later", { completed: true })).rejects.toMatchObject({ status: 409 });
  });
});


describe("milestone reopening order", () => {
  it("rejects reopening a milestone before the previous completed one", async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    const service = new MilestonesService(pool as never);
    jest.spyOn(service, "findById").mockResolvedValue({ id: "earlier", projectId: "project-1", name: "Earlier", date: "2026-11-01", completedAt: "2026-11-01T12:00:00Z" } as never);
    await expect(service.update("earlier", { completed: false })).rejects.toThrow("Only the previous completed milestone can be reopened");
  });
});

describe("upcoming dashboard milestones", () => {
  it("allows admins to query milestones across projects", async () => {
    const findUpcoming = jest.fn().mockResolvedValue([{ id: "milestone-1" }]);
    const controller = new MilestonesController({ findUpcoming } as never);
    const result = await controller.upcoming({ user: { sub: "admin-1", isAdmin: true } });
    expect(findUpcoming).toHaveBeenCalledWith(undefined);
    expect(result.total).toBe(1);
  });

  it("limits employee milestone queries to their project access", async () => {
    const findUpcoming = jest.fn().mockResolvedValue([]);
    const controller = new MilestonesController({ findUpcoming } as never);
    const result = await controller.upcoming({ user: { sub: "employee-1", isAdmin: false } });
    expect(findUpcoming).toHaveBeenCalledWith("employee-1");
    expect(result).toEqual({ data: [], total: 0 });
  });
});
