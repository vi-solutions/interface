import { ForbiddenException } from "@nestjs/common";
import { UserExpensesController } from "../src/user-expenses/user-expenses.controller";
import { UserExpensesService } from "../src/user-expenses/user-expenses.service";

describe("expense visibility", () => {
  const employee = { user: { sub: "employee-1", isAdmin: false } } as never;
  const admin = { user: { sub: "admin-1", isAdmin: true } } as never;

  it("limits project expenses to the employee even with a spoofed user filter", async () => {
    const findByProject = jest.fn().mockResolvedValue([{ id: "own-expense" }]);
    const controller = new UserExpensesController({ findByProject } as never, {} as never);
    await expect(controller.findByProject(employee, "project-1", "other-person"))
      .resolves.toEqual({ data: [{ id: "own-expense" }], total: 1 });
    expect(findByProject).toHaveBeenCalledWith("project-1", "employee-1");
  });

  it("limits employee expense lists to their authenticated user", async () => {
    const findByUser = jest.fn().mockResolvedValue([]);
    const controller = new UserExpensesController({ findByUser } as never, {} as never);
    await controller.findByProject(employee, undefined, "other-person");
    expect(findByUser).toHaveBeenCalledWith("employee-1");
  });

  it("allows admins to see all project expenses or filter to a particular user", async () => {
    const findByProject = jest.fn().mockResolvedValue([]);
    const controller = new UserExpensesController({ findByProject } as never, {} as never);
    await controller.findByProject(admin, "project-1");
    await controller.findByProject(admin, "project-1", "employee-1");
    expect(findByProject).toHaveBeenNthCalledWith(1, "project-1", undefined);
    expect(findByProject).toHaveBeenNthCalledWith(2, "project-1", "employee-1");
  });

  it("blocks reading another employee's expense by ID", async () => {
    const expense = { id: "expense-1", userId: "other-person" };
    const findById = jest.fn().mockResolvedValue(expense);
    const controller = new UserExpensesController({ findById } as never, {} as never);
    await expect(controller.findOne("expense-1", employee)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.findOne("expense-1", admin)).resolves.toEqual({ data: expense });
  });

  it("allows employees to read their own expense by ID", async () => {
    const expense = { id: "expense-1", userId: "employee-1" };
    const controller = new UserExpensesController({ findById: jest.fn().mockResolvedValue(expense) } as never, {} as never);
    await expect(controller.findOne("expense-1", employee)).resolves.toEqual({ data: expense });
  });

  it("applies ownership filtering in the database query", async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    const service = new UserExpensesService(pool as never, {} as never);
    await service.findByProject("project-1", "employee-1");
    expect(pool.query.mock.calls[0][0]).toContain("($2::uuid IS NULL OR ue.user_id = $2)");
    expect(pool.query.mock.calls[0][1]).toEqual(["project-1", "employee-1"]);
  });
});
