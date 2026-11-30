import { ProjectsService } from "../src/projects/projects.service";

describe("ProjectsService.findByUser", () => {
  it("queries projects where user is assigned or project manager", async () => {
    const pool = {
      query: jest.fn().mockResolvedValue({ rows: [] }),
    };
    const service = new ProjectsService(pool as never);

    await service.findByUser("user-1");

    expect(pool.query).toHaveBeenCalledTimes(1);
    const [sql, params] = pool.query.mock.calls[0];
    expect(sql).toContain("p.project_manager_id = $1");
    expect(sql).toContain("project_user_rates");
    expect(params).toEqual(["user-1"]);
  });
});

describe("project-wide remaining budgets", () => {
  it("scopes project access while aggregating all team entries and excluding budget-exempt work", async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    const service = new ProjectsService(pool as never);
    await service.findBudgetSummaries("employee-1", true, "project-1");
    const [sql, params] = pool.query.mock.calls[0];
    expect(params).toEqual(["employee-1", true, "project-1"]);
    expect(sql).toContain("p.id = $3");
    expect(sql).toContain("p.project_manager_id = $1");
    expect(sql).toContain("assigned.user_id = $1");
    expect(sql).toContain("LEFT JOIN time_entries te ON te.project_id = p.id");
    expect(sql).not.toContain("te.user_id = $1");
    expect(sql).toContain("COALESCE(t.counts_toward_budget, TRUE)");
    expect(sql).toContain('("budgetCents" - "budgetUsedCents") AS "remainingCents"');
  });

  it("keeps dashboard summaries restricted to active projects by default", async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    const service = new ProjectsService(pool as never);
    await service.findBudgetSummaries("employee-1", false);
    expect(pool.query.mock.calls[0][1]).toEqual(["employee-1", false, null]);
  });
});
