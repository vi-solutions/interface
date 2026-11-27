import { BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { TodosService } from "../src/todos/todos.service";

const admin = { sub: "00000000-0000-4000-8000-000000000001", isAdmin: true };
const employee = { sub: "00000000-0000-4000-8000-000000000002", isAdmin: false };
const templateId = "00000000-0000-4000-8000-000000000020";

describe("task templates", () => {
  it("requires admin access for listing and all mutations", async () => {
    const pool = { query: jest.fn() };
    const service = new TodosService(pool as never);
    await expect(service.findTemplates(employee)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.createTemplate({ title: "Template" }, employee)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.updateTemplate(templateId, { title: "Changed" }, employee)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.removeTemplate(templateId, employee)).rejects.toBeInstanceOf(ForbiddenException);
    expect(pool.query).not.toHaveBeenCalled();
  });

  it.each([
    null, {}, { title: " " }, { title: "a".repeat(256) },
    { title: "Valid", description: 42 }, { title: "Valid", description: "a".repeat(10001) },
  ])("rejects invalid template details: %j", async (dto) => {
    const pool = { query: jest.fn() };
    const service = new TodosService(pool as never);
    await expect(service.createTemplate(dto as never, admin)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.updateTemplate(templateId, dto as never, admin)).rejects.toBeInstanceOf(BadRequestException);
    expect(pool.query).not.toHaveBeenCalled();
  });

  it("persists trimmed template details with an optional description", async () => {
    const template = { id: templateId, title: "Weekly review", description: null };
    const pool = { query: jest.fn().mockResolvedValue({ rows: [template] }) };
    const service = new TodosService(pool as never);
    await expect(service.createTemplate({ title: " Weekly review " }, admin)).resolves.toEqual(template);
    expect(pool.query.mock.calls[0][1]).toEqual([expect.any(String), "Weekly review", null]);
    await service.updateTemplate(templateId, { title: "Weekly review", description: " Review notes " }, admin);
    expect(pool.query.mock.calls[1][1]).toEqual([templateId, "Weekly review", "Review notes"]);
    await service.updateTemplate(templateId, { title: "Weekly review", description: " " }, admin);
    expect(pool.query.mock.calls[2][1]).toEqual([templateId, "Weekly review", null]);
  });

  it("reports templates missing during update or delete", async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [], rowCount: 0 }) };
    const service = new TodosService(pool as never);
    await expect(service.updateTemplate(templateId, { title: "Missing" }, admin)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.removeTemplate(templateId, admin)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("saves task details independently of the template and permits customization", async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [{ id: employee.sub }], rowCount: 1 }) };
    const service = new TodosService(pool as never);
    const task = { id: "task", title: "Review this week's field notes", description: "Custom instructions" };
    jest.spyOn(service, "findById").mockResolvedValue(task as never);
    await expect(service.create({ title: task.title, description: task.description, assigneeId: employee.sub }, admin)).resolves.toEqual(task);
    expect(pool.query.mock.calls[1][1]).toEqual([expect.any(String), task.title, task.description, employee.sub, null, admin.sub]);
    pool.query.mockClear();
    await service.updateTemplate(templateId, { title: "New template title" }, admin);
    await service.removeTemplate(templateId, admin);
    expect(pool.query.mock.calls.every(([sql]) => !/\btodos\b/.test(sql))).toBe(true);
  });
});
