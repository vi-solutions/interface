import { ProjectsController } from "../src/projects/projects.controller";

describe("dashboard project hours access", () => {
  it.each([true, false])("uses the authenticated user's project scope (admin=%s)", async (isAdmin) => {
    const rows = [{ id: "project", budgetHours: 100, usedHours: 37.25, remainingHours: 62.75 }];
    const findHoursSummaries = jest.fn().mockResolvedValue(rows);
    const controller = new ProjectsController({ findHoursSummaries } as never);
    const result = await controller.findHoursSummaries({ user: { sub: "person", isAdmin } } as never);
    expect(findHoursSummaries).toHaveBeenCalledWith(isAdmin ? null : "person");
    expect(result).toEqual({ data: rows, total: 1 });
  });
});

describe("dashboard combined budget access", () => {
  it.each([true, false])("only requests financial figures for admins (admin=%s)", async (isAdmin) => {
    const findBudgetSummaries = jest.fn().mockResolvedValue([]);
    const controller = new ProjectsController({ findBudgetSummaries } as never);
    await expect(controller.findBudgetSummaries({ user: { sub: "person", isAdmin } } as never)).resolves.toEqual({ data: [], total: 0 });
    expect(findBudgetSummaries).toHaveBeenCalledWith(isAdmin ? null : "person", isAdmin);
  });
});
