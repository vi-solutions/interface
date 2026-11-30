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

describe("manual milestone completion dates", () => {
  const completedAt = "2025-08-14T19:00:00.000Z";

  it("allows employees and admins to edit completion dates", async () => {
    const update = jest.fn();
    const controller = new MilestonesController({ update } as never);
    await controller.update("milestone-1", { completedAt }, { user: { isAdmin: false } });
    await controller.update("milestone-1", { completedAt }, { user: { isAdmin: true } });
    expect(update).toHaveBeenCalledWith("milestone-1", { completedAt });
    expect(update).toHaveBeenCalledTimes(2);
  });

  it.each(["not a date", "2025-02-30T12:00:00.000Z", "", null, 123])(
    "rejects invalid completion date %j before database access", async (value) => {
      const pool = { query: jest.fn() };
      const service = new MilestonesService(pool as never);
      await expect(service.update("milestone-1", { completedAt: value } as never))
        .rejects.toBeInstanceOf(BadRequestException);
      expect(pool.query).not.toHaveBeenCalled();
    },
  );

  it("backdates an already completed milestone without toggling its status", async () => {
    const updated = { id: "milestone-1", completedAt };
    const pool = { query: jest.fn().mockResolvedValue({ rows: [updated] }) };
    const service = new MilestonesService(pool as never);
    jest.spyOn(service, "findById").mockResolvedValue({
      id: "milestone-1", projectId: "project-1", name: "First milestone",
      date: "2025-08-01", completedAt: "2026-11-30T20:00:00.000Z",
    } as never);
    await expect(service.update("milestone-1", { completedAt })).resolves.toEqual(updated);
    expect(pool.query.mock.calls[0][1]).toEqual([
      "milestone-1", "First milestone", "2025-08-01", null, "project-1", completedAt,
    ]);
  });

  it("requires an explicit completion when setting a date on an open milestone", async () => {
    const pool = { query: jest.fn() };
    const service = new MilestonesService(pool as never);
    jest.spyOn(service, "findById").mockResolvedValue({ completedAt: null } as never);
    await expect(service.update("milestone-1", { completedAt }))
      .rejects.toThrow("Complete the milestone");
    expect(pool.query).not.toHaveBeenCalled();
  });

  it("does not allow a completion date when reopening", async () => {
    const pool = { query: jest.fn() };
    const service = new MilestonesService(pool as never);
    await expect(service.update("milestone-1", { completed: false, completedAt }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(pool.query).not.toHaveBeenCalled();
  });
});

describe("employee milestone editing", () => {
  it("allows creating milestones and editing their name and due date", async () => {
    const milestone = { id: "milestone-1" };
    const create = jest.fn().mockResolvedValue(milestone);
    const update = jest.fn().mockResolvedValue(milestone);
    const controller = new MilestonesController({ create, update } as never);
    const creation = { projectId: "project-1", name: "Field visit", date: "2026-12-01" };
    await expect(controller.create(creation)).resolves.toEqual({ data: milestone });
    expect(create).toHaveBeenCalledWith(creation);
    const edits = { name: "Final field visit", date: "2026-12-02" };
    await expect(controller.update("milestone-1", edits, { user: { isAdmin: false } }))
      .resolves.toEqual({ data: milestone });
    expect(update).toHaveBeenCalledWith("milestone-1", edits);
  });

  it("keeps reopening restricted to admins", async () => {
    const update = jest.fn();
    const controller = new MilestonesController({ update } as never);
    await expect(controller.update("milestone-1", { completed: false }, { user: { isAdmin: false } }))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(update).not.toHaveBeenCalled();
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
