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
    const client = { query: jest.fn().mockImplementation(async (sql: string) => ({ rows: sql.startsWith("SELECT id") ? [{ id: "invoice-1" }] : [] })), release: jest.fn() };
    const pool = {
      query: jest.fn().mockResolvedValue({ rows: [{
        project_id: "project-1",
        name: "Lake Babine Nation - Road to Recovery",
        qbo_customer_id: "customer-1",
        project_name: "Lake Babine Nation - Road to Recovery",
        period_start: "2026-05-01", period_end: "2026-06-30",
        qbo_invoice_id: "qbo-1", qbo_sync_token: "1", status: "draft",
      }] }),
      connect: jest.fn().mockResolvedValue(client),
    };
    const qbo = {
      getConnection: jest.fn().mockResolvedValue({}),
      createInvoice: jest.fn().mockResolvedValue({ id: "qbo-1", number: "1596", syncToken: "1" }),
      updateInvoice: jest.fn().mockResolvedValue("8"),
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

  it("fetches and caches the customer-facing number for existing invoices in the list view", async () => {
    const { pool, qbo, service } = setup();
    const result = (await service.findAll())[0];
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
    const client = { query: jest.fn().mockImplementation(async (sql: string) => ({ rows: sql.startsWith("SELECT id") ? [{ id: "invoice-1" }] : [] })), release: jest.fn() };
    const pool = {
      query: jest.fn().mockResolvedValue({ rows: [{
        project_id: "project-1", project_name: "Original project", project_code: "OLD",
        qbo_invoice_id: "2824", qbo_sync_token: "7", qbo_customer_id: "customer-1", status: "draft",
        period_start: "2026-05-01", period_end: "2026-06-30",
      }] }),
      connect: jest.fn().mockResolvedValue(client),
    };
    const qbo = {
      createInvoice: jest.fn(), updateInvoice: jest.fn().mockResolvedValue("8"),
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
    expect(update[1]).toEqual(["invoice-1", null, null, 16650, "project-1", "8"]);
    const items = writes.filter(([sql]) => sql.includes("INSERT INTO invoice_line_items"));
    expect(items.map(([, params]) => params[4])).toEqual([2.1, -0.25]);
  });

  it("does not record a save when no invoice fields changed", async () => {
    const { service, pool, client, dto } = setup();
    pool.query.mockResolvedValueOnce({ rows: [{
      project_id: "project-1", status: "draft", qbo_invoice_id: null,
      total_cents: 16650, notes: null, due_date: null,
    }] });
    client.query.mockImplementation(async (sql: string) => ({ rows:
      sql.startsWith("SELECT id") ? [{ id: "invoice-1" }] : sql.startsWith("SELECT type")
        ? dto.lineItems.map((line) => ({ ...line, totalCents: Math.round(line.quantity * line.unitCents) })) : [],
    }));
    await service.update("invoice-1", dto);
    expect(client.query.mock.calls.some(([sql]) => sql.includes("INSERT INTO invoice_activity"))).toBe(false);
    expect(client.query).toHaveBeenCalledWith("COMMIT");
  });

  it("synchronizes project reassignment with the linked QBO invoice", async () => {
    const { service, pool, client, qbo, dto } = setup();
    pool.query.mockResolvedValueOnce({ rows: [{
      project_id: "project-1", qbo_invoice_id: "2824", qbo_sync_token: "7", status: "draft",
    }] }).mockResolvedValueOnce({ rows: [{ name: "Destination", code: "NEW", qbo_customer_id: "customer-1" }] });
    await service.update("invoice-1", { ...dto, projectId: "project-2" });
    expect(qbo.updateInvoice).toHaveBeenCalledWith("2824", expect.objectContaining({ customerRef: "customer-1" }));
    expect(client.query).toHaveBeenCalledWith(expect.stringContaining("project_id = $5"), ["invoice-1", null, null, 16650, "project-2", "8"]);
  });

  function setupProjectMove(entryIds = ["time-1", "time-2"]) {
    const context = setup();
    context.pool.query.mockResolvedValueOnce({ rows: [{
      project_id: "project-1", project_name: "Original", qbo_invoice_id: "2824",
      qbo_sync_token: "7", status: "paid", period_start: "2026-05-01", period_end: "2026-06-30",
    }] }).mockResolvedValueOnce({ rows: [{ name: "Destination", code: "NEW", qbo_customer_id: "customer-1" }] });
    context.client.query.mockImplementation(async (sql: string) => ({ rows:
      sql.includes("SELECT te.id") ? entryIds.map((id) => ({ id }))
        : sql.startsWith("SELECT id") ? [{ id: "invoice-1" }] : [],
    }));
    return context;
  }

  it("moves all time entries in the invoice period and clears source-project tasks", async () => {
    const { service, client, qbo, dto } = setupProjectMove();
    await service.update("invoice-1", { ...dto, projectId: "project-2" });
    expect(client.query).toHaveBeenCalledWith(expect.stringContaining("SELECT te.id"),
      ["project-1", "2026-05-01", "2026-06-30"]);
    const selection = client.query.mock.calls.find(([sql]) => sql.includes("SELECT te.id"))![0];
    expect(selection).not.toContain("billable");
    expect(client.query).toHaveBeenCalledWith(expect.stringContaining("UPDATE time_entries"),
      [["time-1", "time-2"], "project-2"]);
    expect(client.query.mock.calls.find(([sql]) => sql.includes("UPDATE time_entries"))![0]).toContain("task_id = NULL");
    expect(client.query.mock.calls.some(([sql]) => sql.includes("UPDATE user_expenses"))).toBe(false);
    expect(qbo.updateInvoice).toHaveBeenCalledTimes(1);
    expect(client.query).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO invoice_activity"),
      expect.arrayContaining([expect.stringContaining("Moved 2 time entries")]));
    expect(client.query).toHaveBeenCalledWith("COMMIT");
  });

  it("does not move time entries when the project is unchanged", async () => {
    const { service, client, dto } = setup();
    await service.update("invoice-1", dto);
    expect(client.query.mock.calls.some(([sql]) => sql.includes("time_entries"))).toBe(false);
  });

  it("allows an invoice move when there are no matching time entries", async () => {
    const { service, client, dto } = setupProjectMove([]);
    await service.update("invoice-1", { ...dto, projectId: "project-2" });
    expect(client.query.mock.calls.some(([sql]) => sql.includes("UPDATE time_entries"))).toBe(false);
    expect(client.query).toHaveBeenCalledWith("COMMIT");
  });

  it("blocks ambiguous entries covered by another invoice before contacting QBO", async () => {
    const { service, client, qbo, dto } = setupProjectMove();
    client.query.mockImplementation(async (sql: string) => ({ rows:
      sql.includes("SELECT te.id") ? [{ id: "time-1" }]
        : sql.startsWith("SELECT i.id") ? [{ id: "other-invoice" }]
          : sql.startsWith("SELECT id") ? [{ id: "invoice-1" }] : [],
    }));
    await expect(service.update("invoice-1", { ...dto, projectId: "project-2" }))
      .rejects.toThrow("Another invoice");
    expect(qbo.updateInvoice).not.toHaveBeenCalled();
    expect(client.query.mock.calls.some(([sql]) => /UPDATE (time_entries|invoices)/.test(sql))).toBe(false);
    expect(client.query).toHaveBeenCalledWith("ROLLBACK");
  });

  it("leaves time entries on the original project when the QBO update fails", async () => {
    const { service, client, qbo, dto } = setupProjectMove();
    qbo.updateInvoice.mockRejectedValue(new Error("QBO unavailable"));
    await expect(service.update("invoice-1", { ...dto, projectId: "project-2" })).rejects.toThrow("QBO unavailable");
    expect(client.query.mock.calls.some(([sql]) => sql.includes("UPDATE time_entries"))).toBe(false);
    expect(client.query).toHaveBeenCalledWith("ROLLBACK");
  });

  it("blocks a move to a client that does not match the QBO invoice", async () => {
    const { service, pool, qbo, dto } = setup();
    pool.query.mockResolvedValueOnce({ rows: [{ project_id: "project-1", qbo_invoice_id: "2824", qbo_sync_token: "7", status: "draft" }] })
      .mockResolvedValueOnce({ rows: [{ name: "Other client", qbo_customer_id: "other-customer" }] });
    qbo.updateInvoice.mockRejectedValue(new Error("The destination project's client does not match the QBO invoice customer."));
    await expect(service.update("invoice-1", { ...dto, projectId: "project-2" })).rejects.toThrow("destination project's client");
    expect(pool.connect).toHaveBeenCalled();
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

  it("requires the opened QBO version before updating both systems", async () => {
    const { service, pool, qbo, dto } = setup();
    await expect(service.update("invoice-1", { ...dto, qboSyncToken: undefined })).rejects.toThrow("Reopen the invoice");
    expect(qbo.updateInvoice).not.toHaveBeenCalled();
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("updates the same linked QBO invoice and passes the reviewed version", async () => {
    const { service, qbo, dto } = setup();
    await service.update("invoice-1", dto);
    expect(qbo.updateInvoice).toHaveBeenCalledWith("2824", expect.objectContaining({ expectedSyncToken: "7", customerRef: "customer-1" }));
    expect(qbo.createInvoice).not.toHaveBeenCalled();
  });

  it("rejects stale editor versions even when another open has already refreshed the saved copy", async () => {
    const { service, qbo, pool, dto } = setup();
    await expect(service.update("invoice-1", { ...dto, qboSyncToken: "6" })).rejects.toThrow("changed since you opened");
    expect(qbo.updateInvoice).not.toHaveBeenCalled();
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("rejects a legacy invoice with no stored baseline before writing to QBO", async () => {
    const { service, qbo, pool, dto } = setup();
    pool.query.mockResolvedValueOnce({ rows: [{ project_id: "project-1", qbo_invoice_id: "2824", qbo_sync_token: null, qbo_customer_id: "customer-1", status: "draft" }] });
    await expect(service.update("invoice-1", dto)).rejects.toThrow("changed since you opened");
    expect(qbo.updateInvoice).not.toHaveBeenCalled();
  });

  it("blocks local changes that arrive during save before touching QBO", async () => {
    const { service, client, qbo, dto } = setup();
    client.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });
    await expect(service.update("invoice-1", dto)).rejects.toThrow("changed while saving");
    expect(qbo.updateInvoice).not.toHaveBeenCalled();
    expect(client.query).toHaveBeenCalledWith("ROLLBACK");
  });

  it("does not persist local changes if the QBO update fails", async () => {
    const { service, client, qbo, dto } = setup();
    qbo.updateInvoice.mockRejectedValue(new Error("QBO refused update"));
    await expect(service.update("invoice-1", dto)).rejects.toThrow("QBO refused update");
    expect(client.query).toHaveBeenCalledWith("ROLLBACK");
    expect(client.query.mock.calls.some(([sql]) => sql.includes("UPDATE invoices"))).toBe(false);
  });
});

describe("automatic invoice check on open", () => {
  function setup(token: string | null = "6") {
    const invoice = { id: "invoice-1", qbo_invoice_id: "2824", qbo_sync_token: token, qbo_customer_id: "customer-1", status: "draft", sync_version: "2026-11-27 12:00:00.123456+00", project_name: "Original project", project_code: "OLD", period_start: "2026-05-01", period_end: "2026-06-30" };
    const db = { query: jest.fn(async (sql: string) => ({ rows: sql.startsWith("SELECT id") ? [{ id: invoice.id }] : sql.startsWith("SELECT type") ? [{ type: "fee", description: "In kind" }] : [] })), release: jest.fn() };
    const pool = { query: jest.fn().mockResolvedValue({ rows: [invoice] }), connect: jest.fn().mockResolvedValue(db) };
    const remote = { syncToken: "7", customerRef: "customer-1", number: "1596", notes: "Updated in QBO", dueDate: "2026-12-01", status: "sent", lineItems: [
      { description: "[OLD] Original project: In kind (05/01/2026 - 06/30/2026)", quantity: -0.25, unitCents: 9000, totalCents: -2250, expense: false },
      { description: "Mileage", quantity: 10, unitCents: 72, totalCents: 720, expense: true },
    ] };
    const qbo = { getInvoiceForSync: jest.fn().mockResolvedValue(remote), updateInvoice: jest.fn(), createInvoice: jest.fn() };
    const service = new InvoicesService(pool as never, qbo as never);
    jest.spyOn(service, "findById").mockResolvedValue({ id: invoice.id, qboSyncToken: "7" } as never);
    return { service, pool, db, qbo, remote, invoice };
  }

  it.each(["6", null])("refreshes stale and legacy invoices atomically (stored token %s)", async (token) => {
    const { service, db, qbo } = setup(token);
    expect((await service.openInvoice("invoice-1")).quickbooksSync).toMatchObject({ status: "updated", message: expect.stringContaining("now up to date") });
    const writes = db.query.mock.calls as unknown as Array<[string, unknown[]]>;
    expect(writes.find(([sql]) => sql.startsWith("UPDATE invoices"))![1]).toEqual(["invoice-1", "1596", "Updated in QBO", "2026-12-01", "sent", -1530, "7"]);
    const items = writes.filter(([sql]) => sql.includes("INSERT INTO invoice_line_items"));
    expect(items[0][1].slice(1)).toEqual(["invoice-1", "fee", "In kind", -0.25, 9000, -2250, 0]);
    expect(items[1][1][2]).toBe("expense");
    expect(db.query).toHaveBeenCalledWith("COMMIT");
    expect(db.release).toHaveBeenCalled();
    expect(qbo.updateInvoice).not.toHaveBeenCalled();
    expect(qbo.createInvoice).not.toHaveBeenCalled();
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO invoice_activity"),
      expect.arrayContaining(["automatic_sync", "success", "Updated fields: Invoice number, Notes, Due date, Status, Total, Line items added: 1 (1 → 2)."]));
  });

  it("reports current status without rewriting content, timestamps, or activity", async () => {
    const { service, db, invoice } = setup("7");
    invoice.status = "sent";
    expect((await service.openInvoice("invoice-1")).quickbooksSync).toMatchObject({ status: "current" });
    expect(db.query.mock.calls.some(([sql]) => /UPDATE invoices|DELETE FROM invoice_line_items/.test(sql))).toBe(false);
    expect(db.query.mock.calls.some(([sql]) => sql.includes("INSERT INTO invoice_activity"))).toBe(false);
  });

  it("refreshes payment status even if QBO has kept the same invoice token", async () => {
    const { service, db } = setup("7");
    expect((await service.openInvoice("invoice-1")).quickbooksSync?.status).toBe("updated");
    const writes = db.query.mock.calls as unknown as Array<[string, unknown[]]>;
    expect(writes.find(([sql]) => sql.startsWith("UPDATE invoices"))![1][4]).toBe("sent");
  });

  it("retries a simultaneous open against the latest local version", async () => {
    const { service, db, qbo } = setup();
    db.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });
    expect((await service.openInvoice("invoice-1")).quickbooksSync?.status).toBe("updated");
    expect(qbo.getInvoiceForSync).toHaveBeenCalledTimes(2);
  });

  it("returns the saved copy with an error notice if QBO is unavailable", async () => {
    const { service, pool, qbo } = setup();
    qbo.getInvoiceForSync.mockRejectedValue(new Error("Unavailable"));
    expect(await service.openInvoice("invoice-1")).toMatchObject({ id: "invoice-1", quickbooksSync: { status: "error", message: expect.stringContaining("editing is disabled") } });
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("leaves invoices with mismatched customers unchanged", async () => {
    const { service, qbo, remote, pool } = setup();
    qbo.getInvoiceForSync.mockResolvedValue({ ...remote, customerRef: "different" });
    expect((await service.openInvoice("invoice-1")).quickbooksSync?.status).toBe("error");
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("does not overwrite an invoice changed locally during the pull", async () => {
    const { service, db } = setup();
    db.query.mockResolvedValue({ rows: [] });
    expect((await service.openInvoice("invoice-1")).quickbooksSync?.message).toContain("changed during the check");
    expect(db.query).toHaveBeenCalledWith("ROLLBACK");
    expect(db.query).not.toHaveBeenCalledWith("COMMIT");
  });

  it("preserves a local void when pulling remote content", async () => {
    const { service, db, invoice } = setup();
    invoice.status = "void";
    await service.openInvoice("invoice-1");
    const writes = db.query.mock.calls as unknown as Array<[string, unknown[]]>;
    expect(writes.find(([sql]) => sql.startsWith("UPDATE invoices"))![1][4]).toBe("void");
  });

  it("skips QBO for unlinked drafts", async () => {
    const { service, pool, qbo } = setup();
    pool.query.mockResolvedValue({ rows: [{ id: "invoice-1", qbo_invoice_id: null }] } as never);
    expect((await service.openInvoice("invoice-1")).quickbooksSync?.status).toBe("unlinked");
    expect(qbo.getInvoiceForSync).not.toHaveBeenCalled();
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("returns not found for a missing invoice", async () => {
    const { service, pool, qbo } = setup();
    pool.query.mockResolvedValue({ rows: [] });
    await expect(service.openInvoice("missing")).rejects.toMatchObject({ status: 404 });
    expect(qbo.getInvoiceForSync).not.toHaveBeenCalled();
  });
});

describe("invoice activity access", () => {
  it("returns the latest page and exposes whether older events exist", async () => {
    const items = Array.from({ length: 51 }, (_, index) => ({ id: `activity-${index}`, source: "webhook", outcome: "success", message: "Updated", createdAt: "2026-11-27" }));
    const pool = { query: jest.fn().mockResolvedValueOnce({ rows: [{ qbo_invoice_id: "2824" }] }).mockResolvedValueOnce({ rows: items }) };
    const service = new InvoicesService(pool as never, {} as never);
    const result = await service.getActivity("invoice-1", 50);
    expect(result.items).toEqual(items.slice(0, 50));
    expect(result.hasMore).toBe(true);
    expect(pool.query).toHaveBeenLastCalledWith(expect.any(String), ["invoice-1", "2824", 50]);
    const sql = pool.query.mock.calls[1][0] as string;
    expect(sql).toContain("WHERE a.source IN ('webhook', 'manual_sync', 'automatic_sync')");
    expect(sql).toContain("AND NOT (a.source = 'automatic_sync' AND a.outcome = 'ignored')");
    expect(sql).toContain("AND (a.invoice_id = $1 OR a.qbo_invoice_id = $2");
  });

  it("rejects invalid offsets and missing invoices", async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    const service = new InvoicesService(pool as never, {} as never);
    for (const offset of [-1, NaN, 0.5]) await expect(service.getActivity("invoice-1", offset)).rejects.toMatchObject({ status: 400 });
    expect(pool.query).not.toHaveBeenCalled();
    await expect(service.getActivity("invoice-1")).rejects.toMatchObject({ status: 404 });
  });
});
