import { InvoicesController } from "../src/invoices/invoices.controller";
import { activityError, invoiceUpdatedFields } from "../src/invoices/invoice-activity";
import { BadRequestException } from "@nestjs/common";

describe("invoice history permissions and error summaries", () => {
  it("only lets admins read invoice activity", async () => {
    const service = { getActivity: jest.fn().mockResolvedValue({ items: [], hasMore: false }) };
    const controller = new InvoicesController(service as never);
    expect(() => controller.activity("invoice-1", undefined, { user: { isAdmin: false } })).toThrow("Admin access required");
    expect(service.getActivity).not.toHaveBeenCalled();
    await expect(controller.activity("invoice-1", undefined, { user: { isAdmin: true } })).resolves.toEqual({ data: { items: [], hasMore: false } });
  });

  it("keeps actionable errors and suppresses unexpected internal details", () => {
    expect(activityError(new BadRequestException("Customer mismatch"))).toBe("Customer mismatch");
    expect(activityError(new Error("SQL password=secret"))).not.toContain("secret");
  });
});


describe("updated invoice field summaries", () => {
  const before = {
    number: "1596", notes: "Private customer memo", dueDate: "2026-12-01", status: "sent",
    projectId: "project-1", totalCents: "2000",
    lineItems: [{ type: "time", description: "Consulting", quantity: "2.000", unitCents: "1000", totalCents: "2000" }],
  };

  it("lists only changed fields without including invoice contents", () => {
    expect(invoiceUpdatedFields(before, { ...before, notes: "Changed private memo", dueDate: "2026-12-15", status: "paid" }))
      .toEqual(["Notes", "Due date", "Status"]);
  });

  it("treats equivalent database and QuickBooks numeric values as unchanged", () => {
    expect(invoiceUpdatedFields(before, { ...before, totalCents: 2000,
      lineItems: [{ ...before.lineItems[0], quantity: 2, unitCents: 1000, totalCents: 2000 }] })).toEqual([]);
  });

  it("identifies changed line item fields and invoice totals", () => {
    expect(invoiceUpdatedFields(before, { ...before, totalCents: 4500,
      lineItems: [{ type: "expense", description: "Travel", quantity: 3, unitCents: 1500, totalCents: 4500 }] }))
      .toEqual(["Total", "Line item types", "Line item descriptions", "Line item quantities", "Line item rates", "Line item totals"]);
  });

  it("identifies removed items, invoice numbers, and project changes", () => {
    expect(invoiceUpdatedFields(before, { ...before, number: "1597", projectId: "project-2", lineItems: [] }))
      .toEqual(["Invoice number", "Project", "Line items removed: 1 (1 → 0)"]);
  });

  it("reports the count and direction when adding line items", () => {
    expect(invoiceUpdatedFields(before, { ...before,
      lineItems: [...before.lineItems, before.lineItems[0], before.lineItems[0]],
    })).toEqual(["Line items added: 2 (1 → 3)"]);
  });

  it("reports how many line items were removed", () => {
    expect(invoiceUpdatedFields({ ...before, lineItems: [before.lineItems[0], before.lineItems[0], before.lineItems[0]] }, before))
      .toEqual(["Line items removed: 2 (3 → 1)"]);
  });

});
