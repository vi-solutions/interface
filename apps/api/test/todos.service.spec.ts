import { BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { TodosService } from "../src/todos/todos.service";
import { TodosController } from "../src/todos/todos.controller";

const admin = { sub: "00000000-0000-4000-8000-000000000001", isAdmin: true };
const employee = { sub: "00000000-0000-4000-8000-000000000002", isAdmin: false };
const taskId = "00000000-0000-4000-8000-000000000010";

describe("standalone task permissions", () => {
  it("only lets admins create tasks or view the assignment directory", async () => {
    const pool = { query: jest.fn() };
    const service = new TodosService(pool as never);
    await expect(service.create({ title: "Task", assigneeId: employee.sub }, employee)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.findAssignees(employee)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.remove(taskId, employee)).rejects.toBeInstanceOf(ForbiddenException);
    expect(pool.query).not.toHaveBeenCalled();
  });

  it.each([
    { title: "Changed" }, { description: "Changed" }, { assigneeId: admin.sub }, { dueDate: "2026-12-01" },
    { completed: true, assigneeId: admin.sub },
  ])("rejects employee changes to assignment or details: %j", async (dto) => {
    const pool = { query: jest.fn() };
    await expect(new TodosService(pool as never).update(taskId, dto, employee)).rejects.toBeInstanceOf(ForbiddenException);
    expect(pool.query).not.toHaveBeenCalled();
  });

  it("does not expose tasks outside the requester's assignment", async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    const service = new TodosService(pool as never);
    await expect(service.findById(taskId, employee)).rejects.toBeInstanceOf(NotFoundException);
    expect(pool.query.mock.calls[0][1]).toEqual([taskId, false, employee.sub]);
  });

  it("does not complete a task reassigned after it was read", async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rowCount: 0 }) };
    const service = new TodosService(pool as never);
    jest.spyOn(service, "findById").mockResolvedValue({ id: taskId, assigneeId: employee.sub } as never);
    await expect(service.update(taskId, { completed: true }, employee)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("allows an assignee to complete and reopen their task", async () => {
    const task = { id: taskId, assigneeId: employee.sub };
    const pool = { query: jest.fn().mockResolvedValue({ rowCount: 1 }) };
    const service = new TodosService(pool as never);
    jest.spyOn(service, "findById").mockResolvedValue(task as never);
    await expect(service.update(taskId, { completed: true }, employee)).resolves.toMatchObject(task);
    await expect(service.update(taskId, { completed: false }, employee)).resolves.toMatchObject(task);
  });
});

describe("standalone task validation", () => {
  it.each(["2026-02-30", "not-a-date", "2026-13-01"])("rejects invalid due date %s", async (dueDate) => {
    const pool = { query: jest.fn() };
    await expect(new TodosService(pool as never).create({ title: "Task", assigneeId: employee.sub, dueDate }, admin)).rejects.toBeInstanceOf(BadRequestException);
    expect(pool.query).not.toHaveBeenCalled();
  });

  it("rejects assigning tasks to inactive or missing members", async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    await expect(new TodosService(pool as never).create({ title: "Task", assigneeId: employee.sub }, admin)).rejects.toBeInstanceOf(BadRequestException);
    expect(pool.query).toHaveBeenCalledTimes(1);
  });

  it("rejects an empty title and invalid completion values", async () => {
    const pool = { query: jest.fn() };
    const service = new TodosService(pool as never);
    await expect(service.create({ title: " ", assigneeId: employee.sub }, admin)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.update(taskId, { completed: "true" } as never, employee)).rejects.toBeInstanceOf(BadRequestException);
    expect(pool.query).not.toHaveBeenCalled();
  });
});


describe("dashboard assigned tasks", () => {
  it.each([true, false])("limits My Tasks to the signed-in user even when isAdmin=%s", async (isAdmin) => {
    const findAll = jest.fn().mockResolvedValue([{ id: taskId, assigneeId: employee.sub }]);
    const controller = new TodosController({ findAll } as never);
    const result = await controller.findMine({ user: { sub: employee.sub, isAdmin } });
    expect(findAll).toHaveBeenCalledWith({ sub: employee.sub, isAdmin: false });
    expect(result).toMatchObject({ total: 1, data: [{ id: taskId, assigneeId: employee.sub }] });
  });
});
