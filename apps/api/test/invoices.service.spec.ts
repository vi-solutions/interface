import { InvoicesService } from "../src/invoices/invoices.service";

describe("InvoicesService.preview", () => {
  it("combines expenses with the same configured category", async () => {
    const pool = {
      query: jest
        .fn()
        .mockResolvedValueOnce({
          rows: [{ name: "Dawson Henderson Installation" }],
        })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({
          rows: [
            { expense_name: "Mileage", total_cents: "18750" },
            { expense_name: "Meals", total_cents: "4200" },
          ],
        }),
    };
    const service = new InvoicesService(pool as never, {} as never);

    const preview = await service.preview(
      "project-1",
      "2026-08-01",
      "2026-08-31",
    );

    const expenseSql = pool.query.mock.calls[2][0] as string;
    expect(expenseSql).toContain("SUM(ue.total_cents)");
    expect(expenseSql).toContain("GROUP BY COALESCE(pe.name, e.name)");
    expect(preview.lineItems).toEqual([
      {
        type: "expense",
        description: "Mileage",
        quantity: 1,
        unitCents: 18750,
      },
      {
        type: "expense",
        description: "Meals",
        quantity: 1,
        unitCents: 4200,
      },
    ]);
    expect(preview.totalCents).toBe(22950);
  });
});

describe.each(["create", "update"] as const)("InvoicesService.%s contributions", (operation) => {
  function setup() {
    const client = { query: jest.fn().mockResolvedValue({ rows: [] }), release: jest.fn() };
    const pool = {
      query: jest.fn().mockResolvedValue({ rows: [{
        project_id: "project-1",
        name: "Lake Babine Nation - Road to Recovery",
        qbo_customer_id: "customer-1",
        project_name: "Lake Babine Nation - Road to Recovery",
        period_start: "2026-05-01", period_end: "2026-06-30",
        qbo_invoice_id: "qbo-1", status: "draft",
      }] }),
      connect: jest.fn().mockResolvedValue(client),
    };
    const qbo = {
      getConnection: jest.fn().mockResolvedValue({}),
      createInvoice: jest.fn().mockResolvedValue({ id: "qbo-1", number: "1596" }),
      updateInvoice: jest.fn().mockResolvedValue(undefined),
    };
    const service = new InvoicesService(pool as never, qbo as never);
    jest.spyOn(service, "findById").mockResolvedValue({} as never);
    const save = (lineItems: import("@interface/shared").InvoiceLineItemDto[]) => {
      const dto = { projectId: "project-1", periodStart: "2026-05-01", periodEnd: "2026-06-30", lineItems, qboSyncToken: "1" };
      return operation === "create" ? service.create(dto) : service.update("invoice-1", dto);
    };
    return { client, pool, qbo, save };
  }

  it("persists and exports the example's negative quantities without rounding them away", async () => {
    const { client, pool, qbo, save } = setup();
    const lineItems = [
      { type: "time" as const, description: "Time — Cara", quantity: 2.5, unitCents: 9000 },
      { type: "time" as const, description: "In-kind Cara (10%)", quantity: -0.25, unitCents: 9000 },
      { type: "time" as const, description: "Time — Danica", quantity: 25.5, unitCents: 7000 },
      { type: "time" as const, description: "In-kind Danica (10%)", quantity: -2.55, unitCents: 7000 },
    ];
    await save(lineItems);
    const exported = operation === "create" ? qbo.createInvoice.mock.calls[0][0] : qbo.updateInvoice.mock.calls[0][1];
    expect(exported.lineItems.map((item: { quantity: number }) => item.quantity)).toEqual([2.5, -0.25, 25.5, -2.55]);
    const calls = operation === "create" ? pool.query.mock.calls : client.query.mock.calls;
    const invoiceWrite = calls.find(([sql]) => /INSERT INTO invoices|UPDATE invoices/.test(sql));
    expect(invoiceWrite[1]).toContain(180900);
    if (operation === "create") {
      expect(invoiceWrite[1][4]).toBe("qbo-1");
      expect(invoiceWrite[1][8]).toBe("1596");
    }
    const lineWrites = calls.filter(([sql]) => sql.includes("INSERT INTO invoice_line_items"));
    expect(lineWrites.map(([, values]) => values[6])).toEqual([22500, -2250, 178500, -17850]);
  });

  it("retains the expense classification when sending billed expenses to QBO", async () => {
    const { save, qbo } = setup();
    await save([{ type: "expense", description: "Mileage", quantity: 1, unitCents: 1234 }]);
    const exported = operation === "create" ? qbo.createInvoice.mock.calls[0][0] : qbo.updateInvoice.mock.calls[0][1];
    expect(exported.lineItems[0]).toMatchObject({ type: "expense", quantity: 1, unitCents: 1234 });
  });

  it("accepts negative rates and fixed contribution amounts", async () => {
    const { save } = setup();
    await expect(save([
      { type: "time", description: "Labour", quantity: 2.1, unitCents: 9000 },
      { type: "fee", description: "Contribution", quantity: 1, unitCents: -2250 },
      { type: "fee", description: "Contribution", quantity: -1, unitCents: 2250 },
    ])).resolves.toBeDefined();
  });

  it.each([0, NaN, Infinity])("rejects invalid quantity %s before exporting", async (quantity) => {
    const { save, qbo } = setup();
    await expect(save([{ type: "fee", description: "Contribution", quantity, unitCents: 100 }])).rejects.toThrow("invalid");
    expect(qbo.createInvoice).not.toHaveBeenCalled();
    expect(qbo.updateInvoice).not.toHaveBeenCalled();
  });

  it("rounds new labour but preserves edited quantities and negative-rate labour quantities", async () => {
    const { save, qbo } = setup();
    await save([
      { type: "time", description: "Labour", quantity: 2.1, unitCents: 9000 },
      { type: "time", description: "Contribution", quantity: 0.25, unitCents: -9000 },
    ]);
    const exported = operation === "create" ? qbo.createInvoice.mock.calls[0][0] : qbo.updateInvoice.mock.calls[0][1];
    expect(exported.lineItems.map((item: { quantity: number }) => item.quantity)).toEqual([operation === "create" ? 2.5 : 2.1, 0.25]);
  });
});

describe("QBO invoice numbers", () => {
  function setup(number: string | null = null) {
    const invoice = {
      id: "local-invoice", projectId: "project-1", qboInvoiceId: "2824",
      qboInvoiceNumber: number, periodStart: "2026-05-01", periodEnd: "2026-06-30",
      project: { id: "project-1", name: "Lake Babine Nation" },
    };
    const pool = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.includes("FROM invoices i")) return { rows: [{ ...invoice }] };
        return { rows: [] };
      }),
    };
    const qbo = { getInvoiceNumbers: jest.fn().mockResolvedValue(new Map([["2824", "1596"]])) };
    return { pool, qbo, service: new InvoicesService(pool as never, qbo as never) };
  }

  it.each(["list", "detail"])("fetches and caches the customer-facing number for existing invoices in the %s view", async (view) => {
    const { pool, qbo, service } = setup();
    const result = view === "list" ? (await service.findAll())[0] : await service.findById("local-invoice");
    expect(result).toMatchObject({ id: "local-invoice", qboInvoiceId: "2824", qboInvoiceNumber: "1596" });
    expect(qbo.getInvoiceNumbers).toHaveBeenCalledWith(["2824"]);
    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining("SET qbo_invoice_number = n.number"), [["local-invoice"], ["1596"]]);
  });

  it("picks up a number changed in QBO", async () => {
    const { service } = setup("OLD-1596");
    expect((await service.findAll())[0].qboInvoiceNumber).toBe("1596");
  });

  it("keeps cached numbers when disconnected or QBO does not return an invoice", async () => {
    const { service, qbo, pool } = setup("1596");
    qbo.getInvoiceNumbers.mockResolvedValue(new Map());
    expect((await service.findAll())[0].qboInvoiceNumber).toBe("1596");
    expect(pool.query).toHaveBeenCalledTimes(1);
  });

  it("keeps invoices readable when QBO fails", async () => {
    const { service, qbo } = setup("1596");
    qbo.getInvoiceNumbers.mockRejectedValue(new Error("Unavailable"));
    expect((await service.findAll())[0].qboInvoiceNumber).toBe("1596");
  });

  it("clears a cached number if QBO explicitly has no number", async () => {
    const { service, qbo } = setup("1596");
    qbo.getInvoiceNumbers.mockResolvedValue(new Map([["2824", null]]) as never);
    expect((await service.findAll())[0].qboInvoiceNumber).toBeNull();
  });

  it("does not rewrite unchanged cached numbers", async () => {
    const { service, pool } = setup("1596");
    await service.findAll();
    expect(pool.query).toHaveBeenCalledTimes(1);
  });

  it("does not request QBO numbers for invoices that have not been synced", async () => {
    const { service, pool, qbo } = setup();
    pool.query.mockResolvedValue({ rows: [{ qboInvoiceId: null, qboInvoiceNumber: null }] } as never);
    expect((await service.findAll())[0].qboInvoiceNumber).toBeNull();
    expect(qbo.getInvoiceNumbers).not.toHaveBeenCalled();
  });
});

describe("safe invoice editing", () => {
  function setup() {
    const client = { query: jest.fn().mockResolvedValue({ rows: [] }), release: jest.fn() };
    const pool = {
      query: jest.fn().mockResolvedValue({ rows: [{
        project_id: "project-1", project_name: "Original project", project_code: "OLD",
        qbo_invoice_id: "2824", qbo_customer_id: "customer-1", status: "draft",
        period_start: "2026-05-01", period_end: "2026-06-30",
      }] }),
      connect: jest.fn().mockResolvedValue(client),
    };
    const qbo = {
      createInvoice: jest.fn(), updateInvoice: jest.fn().mockResolvedValue(undefined),
      getInvoiceEditSnapshot: jest.fn().mockResolvedValue({ customerRef: "customer-1", syncToken: "7" }),
    };
    const service = new InvoicesService(pool as never, qbo as never);
    jest.spyOn(service, "findById").mockResolvedValue({} as never);
    const dto = {
      qboSyncToken: "7",
      lineItems: [
        { type: "time" as const, description: "Edited labour", quantity: 2.1, unitCents: 9000 },
        { type: "fee" as const, description: "In kind", quantity: -0.25, unitCents: 9000 },
      ],
    };
    return { service, client, pool, qbo, dto };
  }

  it("synchronizes edits without changing the QBO link or rounding quantities", async () => {
    const { service, client, qbo, dto } = setup();
    await service.update("invoice-1", dto);
    expect(qbo.updateInvoice).toHaveBeenCalledWith("2824", expect.objectContaining({
      lineItems: [
        expect.objectContaining({ quantity: 2.1, unitCents: 9000 }),
        expect.objectContaining({ quantity: -0.25, unitCents: 9000 }),
      ],
    }));
    expect(qbo.createInvoice).not.toHaveBeenCalled();
    const writes = client.query.mock.calls;
    const update = writes.find(([sql]) => sql.includes("UPDATE invoices"))!;
    expect(update[0]).not.toContain("qbo_invoice_id =");
    expect(update[1]).toEqual(["invoice-1", null, null, 16650, "project-1"]);
    const items = writes.filter(([sql]) => sql.includes("INSERT INTO invoice_line_items"));
    expect(items.map(([, params]) => params[4])).toEqual([2.1, -0.25]);
  });

  it("synchronizes project reassignment with the linked QBO invoice", async () => {
    const { service, pool, client, qbo, dto } = setup();
    pool.query.mockResolvedValueOnce({ rows: [{
      project_id: "project-1", qbo_invoice_id: "2824", status: "draft",
    }] }).mockResolvedValueOnce({ rows: [{ name: "Destination", code: "NEW", qbo_customer_id: "customer-1" }] });
    await service.update("invoice-1", { ...dto, projectId: "project-2" });
    expect(qbo.updateInvoice).toHaveBeenCalledWith("2824", expect.objectContaining({ customerRef: "customer-1" }));
    expect(client.query).toHaveBeenCalledWith(expect.stringContaining("project_id = $5"), ["invoice-1", null, null, 16650, "project-2"]);
  });

  it("blocks a move to a client that does not match the QBO invoice", async () => {
    const { service, pool, qbo, dto } = setup();
    pool.query.mockResolvedValueOnce({ rows: [{ project_id: "project-1", qbo_invoice_id: "2824", status: "draft" }] })
      .mockResolvedValueOnce({ rows: [{ name: "Other client", qbo_customer_id: "other-customer" }] });
    qbo.updateInvoice.mockRejectedValue(new Error("The destination project's client does not match the QBO invoice customer."));
    await expect(service.update("invoice-1", { ...dto, projectId: "project-2" })).rejects.toThrow("destination project's client");
    expect(pool.connect).not.toHaveBeenCalled();
    expect(qbo.updateInvoice).toHaveBeenCalledWith("2824", expect.objectContaining({ customerRef: "other-customer" }));
  });

  it("rejects the removed local-only mode even with a valid review token", async () => {
    const { service, pool, qbo, dto } = setup();
    const staleRequest = { ...dto, saveMode: "dashboard" };
    await expect(service.update("invoice-1", staleRequest)).rejects.toThrow("must be synchronized");
    expect(qbo.updateInvoice).not.toHaveBeenCalled();
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("allows unlinked drafts to be edited before their initial sync", async () => {
    const { service, pool, client, qbo, dto } = setup();
    pool.query.mockResolvedValueOnce({ rows: [{ project_id: "project-1", status: "draft", qbo_invoice_id: null }] });
    await service.update("invoice-1", { ...dto, qboSyncToken: undefined });
    expect(qbo.updateInvoice).not.toHaveBeenCalled();
    expect(client.query).toHaveBeenCalledWith("COMMIT");
  });

  it("requires a reviewed QBO version before updating both systems", async () => {
    const { service, pool, qbo, dto } = setup();
    await expect(service.update("invoice-1", { ...dto, qboSyncToken: undefined })).rejects.toThrow("Review the current QBO invoice");
    expect(qbo.updateInvoice).not.toHaveBeenCalled();
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("updates the same linked QBO invoice and passes the reviewed version", async () => {
    const { service, qbo, dto } = setup();
    await service.update("invoice-1", dto);
    expect(qbo.updateInvoice).toHaveBeenCalledWith("2824", expect.objectContaining({ expectedSyncToken: "7", customerRef: "customer-1" }));
    expect(qbo.createInvoice).not.toHaveBeenCalled();
  });

  it("does not persist local changes if the QBO update fails", async () => {
    const { service, pool, qbo, dto } = setup();
    qbo.updateInvoice.mockRejectedValue(new Error("QBO refused update"));
    await expect(service.update("invoice-1", dto)).rejects.toThrow("QBO refused update");
    expect(pool.connect).not.toHaveBeenCalled();
  });
});

describe("manual invoice sync", () => {
  function setup() {
    const invoice = { id: "invoice-1", qbo_invoice_id: "2824", qbo_customer_id: "customer-1", sync_version: "2026-11-27 12:00:00.123456+00", project_name: "Original project", project_code: "OLD", period_start: "2026-05-01", period_end: "2026-06-30" };
    const db = { query: jest.fn(async (sql: string) => ({ rows: sql.startsWith("SELECT id") ? [{ id: invoice.id }] : sql.startsWith("SELECT type") ? [{ type: "fee", description: "In kind" }] : [] })), release: jest.fn() };
    const pool = { query: jest.fn().mockResolvedValue({ rows: [invoice] }), connect: jest.fn().mockResolvedValue(db) };
    const remote = { customerRef: "customer-1", number: "1596", notes: "Updated in QBO", dueDate: "2026-12-01", status: "sent", lineItems: [
      { description: "[OLD] Original project: In kind (05/01/2026 - 06/30/2026)", quantity: -0.25, unitCents: 9000, totalCents: -2250, expense: false },
      { description: "Mileage", quantity: 10, unitCents: 72, totalCents: 720, expense: true },
    ] };
    const qbo = { getConnection: jest.fn().mockResolvedValue({}), getInvoiceForSync: jest.fn().mockResolvedValue(remote) };
    return { service: new InvoicesService(pool as never, qbo as never), pool, db, qbo, remote, invoice };
  }

  it("pulls details and status atomically while preserving signed quantities and line types", async () => {
    const { service, db } = setup();
    expect(await service.syncFromQuickbooks()).toEqual({ synced: 1, failed: [] });
    const writes = db.query.mock.calls as unknown as Array<[string, unknown[]]>;
    expect(writes.find(([sql]) => sql.startsWith("UPDATE invoices"))![1]).toEqual(["invoice-1", "1596", "Updated in QBO", "2026-12-01", "sent", -1530]);
    const items = writes.filter(([sql]) => sql.includes("INSERT INTO invoice_line_items"));
    expect(items[0][1].slice(1)).toEqual(["invoice-1", "fee", "In kind", -0.25, 9000, -2250, 0]);
    expect(items[1][1][2]).toBe("expense");
    expect(db.query).toHaveBeenCalledWith("COMMIT");
    expect(db.release).toHaveBeenCalled();
  });

  it("continues syncing other invoices after a QBO failure", async () => {
    const { service, pool, qbo, invoice } = setup();
    pool.query.mockResolvedValue({ rows: [{ ...invoice, id: "failed" }, invoice] });
    qbo.getInvoiceForSync.mockRejectedValueOnce(new Error("QBO unavailable"));
    expect(await service.syncFromQuickbooks()).toEqual({ synced: 1, failed: [{ id: "failed", message: "QBO unavailable" }] });
    expect(pool.connect).toHaveBeenCalledTimes(1);
  });

  it("leaves invoices with mismatched customers unchanged", async () => {
    const { service, qbo, remote, pool } = setup();
    qbo.getInvoiceForSync.mockResolvedValue({ ...remote, customerRef: "different" });
    expect((await service.syncFromQuickbooks()).failed).toHaveLength(1);
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("does not overwrite an invoice changed locally during the pull", async () => {
    const { service, db } = setup();
    db.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });
    expect((await service.syncFromQuickbooks()).failed[0].message).toContain("changed during sync");
    expect(db.query).toHaveBeenCalledWith("ROLLBACK");
    expect(db.query).not.toHaveBeenCalledWith("COMMIT");
    expect(db.release).toHaveBeenCalled();
  });

  it("rejects sync when disconnected", async () => {
    const { service, qbo, pool } = setup();
    qbo.getConnection.mockResolvedValue(null);
    await expect(service.syncFromQuickbooks()).rejects.toThrow("Connect QuickBooks");
    expect(pool.query).not.toHaveBeenCalled();
  });
});
