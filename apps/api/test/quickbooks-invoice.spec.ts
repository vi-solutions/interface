import { QuickbooksService } from "../src/quickbooks/quickbooks.service";

describe.each(["create", "update"] as const)("QuickBooks invoice %s", (operation) => {
  it("exports signed quantities, rates, cent-rounded amounts, and the same tax code", async () => {
    const service = new QuickbooksService({} as never);
    const internal = service as unknown as {
      getServiceItemRef: () => Promise<string>;
      getTaxCodeRef: () => Promise<string>;
      qboGet: () => Promise<unknown>;
      qboPost: (path: string, body: unknown) => Promise<unknown>;
    };
    jest.spyOn(internal, "getServiceItemRef").mockResolvedValue("service");
    jest.spyOn(internal, "getTaxCodeRef").mockResolvedValue("gst");
    jest.spyOn(internal, "qboGet").mockResolvedValue({ Invoice: { Id: "123", SyncToken: "1", CustomerRef: { value: "customer" }, Line: [] } });
    const post = jest.spyOn(internal, "qboPost").mockResolvedValue({ Invoice: { Id: "123", DocNumber: "1596", SyncToken: "2" } });
    const params = {
      customerRef: "customer", expectedSyncToken: "1", txnDate: "2026-06-30",
      lineItems: [
        { type: "time" as const, description: "Labour", quantity: 2.5, unitCents: 9000 },
        { type: "fee" as const, description: "In-kind contribution", quantity: -0.25, unitCents: 9000 },
        { type: "fee" as const, description: "Negative rate", quantity: 1, unitCents: -2250 },
        { type: "fee" as const, description: "Fractional cents", quantity: -0.33, unitCents: 1001 },
      ],
    };
    if (operation === "create") {
      await expect(service.createInvoice(params)).resolves.toEqual({ id: "123", number: "1596", syncToken: "2" });
    }
    else await expect(service.updateInvoice("123", params)).resolves.toBe("2");
    const body = post.mock.calls[0][1] as { Line: Array<{ Amount: number; SalesItemLineDetail: unknown }> };
    expect(body).not.toHaveProperty("DocNumber");
    if (operation === "update") expect(body).not.toHaveProperty("TxnDate");
    expect(body.Line.map((line) => line.Amount)).toEqual([225, -22.5, -22.5, -3.3]);
    expect(body.Line[1].SalesItemLineDetail).toEqual({
      ItemRef: { value: "service" }, Qty: -0.25, UnitPrice: 90, TaxCodeRef: { value: "gst" },
    });
  });
});

describe("QuickBooks invoice number lookup", () => {
  it("deduplicates and batches IDs while preserving text invoice numbers", async () => {
    const service = new QuickbooksService({} as never);
    jest.spyOn(service, "getConnection").mockResolvedValue({} as never);
    const get = jest.spyOn(service, "qboGet")
      .mockResolvedValueOnce({ QueryResponse: { Invoice: [{ Id: "0", DocNumber: "INV-001596" }, { Id: "1" }] } })
      .mockResolvedValueOnce({ QueryResponse: {} });
    const ids = Array.from({ length: 101 }, (_, i) => String(i));
    const numbers = await service.getInvoiceNumbers([...ids, "0"]);
    expect(get).toHaveBeenCalledTimes(2);
    const queries = get.mock.calls.map(([path]) => new URLSearchParams(path.split("?")[1]).get("query"));
    expect(queries[0]).toContain("SELECT Id, DocNumber FROM Invoice WHERE Id IN ('0','1'");
    expect(queries[1]).toBe("SELECT Id, DocNumber FROM Invoice WHERE Id IN ('100') MAXRESULTS 100");
    expect(numbers.get("0")).toBe("INV-001596");
    expect(numbers.get("1")).toBeNull();
    expect(numbers.has("100")).toBe(false);
  });

  it("skips API calls when disconnected", async () => {
    const service = new QuickbooksService({} as never);
    jest.spyOn(service, "getConnection").mockResolvedValue(null);
    const get = jest.spyOn(service, "qboGet");
    expect(await service.getInvoiceNumbers(["2824"])).toEqual(new Map());
    expect(get).not.toHaveBeenCalled();
  });
});

describe("QuickBooks edit protection", () => {
  it("refuses to overwrite a QBO invoice changed since the invoice was opened", async () => {
    const service = new QuickbooksService({} as never);
    jest.spyOn(service, "getInvoiceEditSnapshot").mockResolvedValue({ syncToken: "8", canUpdate: true, customerRef: "customer-1" } as never);
    const post = jest.spyOn(service, "qboPost");
    await expect(service.updateInvoice("2824", {
      customerRef: "customer-1", expectedSyncToken: "7", lineItems: [],
    })).rejects.toThrow("changed in QuickBooks");
    expect(post).not.toHaveBeenCalled();
  });

  it("blocks replacement of unsupported or voided QBO invoices", async () => {
    const service = new QuickbooksService({} as never);
    jest.spyOn(service, "getInvoiceEditSnapshot").mockResolvedValue({ syncToken: "7", canUpdate: false, customerRef: "customer-1" } as never);
    const post = jest.spyOn(service, "qboPost");
    await expect(service.updateInvoice("2824", {
      customerRef: "customer-1", expectedSyncToken: "7", lineItems: [],
    })).rejects.toThrow("cannot safely replace");
    expect(post).not.toHaveBeenCalled();
  });
});

describe("QuickBooks customer protection", () => {
  it("does not change the QBO invoice customer when moving projects", async () => {
    const service = new QuickbooksService({} as never);
    jest.spyOn(service, "getInvoiceEditSnapshot").mockResolvedValue({ syncToken: "7", canUpdate: true, customerRef: "original-customer" } as never);
    const post = jest.spyOn(service, "qboPost");
    await expect(service.updateInvoice("2824", {
      customerRef: "other-customer", expectedSyncToken: "7", lineItems: [],
    })).rejects.toThrow("does not match");
    expect(post).not.toHaveBeenCalled();
  });
});

describe("QuickBooks tax preservation when moving projects", () => {
  function setup(taxCodes = ["3"]) {
    const service = new QuickbooksService({} as never);
    const internal = service as unknown as {
      getServiceItemRef: () => Promise<string>;
      getTaxCodeRef: () => Promise<string>;
    };
    jest.spyOn(internal, "getServiceItemRef").mockResolvedValue("service");
    const defaultTax = jest.spyOn(internal, "getTaxCodeRef").mockResolvedValue("8");
    jest.spyOn(service, "qboGet").mockResolvedValue({ Invoice: {
      SyncToken: "7", CustomerRef: { value: "customer" },
      // Invoice 1625: GST code 3 references rate 4. HST BC code 8 does not.
      TxnTaxDetail: { TotalTax: 4.5, TaxLine: [{ Amount: 4.5, DetailType: "TaxLineDetail",
        TaxLineDetail: { TaxRateRef: { value: "4" }, PercentBased: true, TaxPercent: 5, NetAmountTaxable: 90 } }] },
      Line: taxCodes.map((code, index) => ({
        DetailType: "SalesItemLineDetail", Description: `Old project: line ${index}`, Amount: 90,
        SalesItemLineDetail: { Qty: 1, UnitPrice: 90, TaxCodeRef: { value: code } },
      })),
    } });
    const post = jest.spyOn(service, "qboPost").mockResolvedValue({ Invoice: { SyncToken: "8" } });
    const lineItems = taxCodes.map((_, index) => ({
      type: "time" as const, description: `New project: line ${index}`, quantity: 1, unitCents: 9000,
    }));
    const save = () => service.updateInvoice("2824", {
      customerRef: "customer", expectedSyncToken: "7", lineItems,
    });
    return { save, post, defaultTax, lineItems };
  }

  it.each([["3"], ["3", "4"]])(
    "keeps existing line tax codes rather than choosing a default: %j", async (...codes) => {
      const { save, post, defaultTax } = setup(codes);
      await expect(save()).resolves.toBe("8");
      const body = post.mock.calls[0][1] as { Line: Array<{ SalesItemLineDetail: { TaxCodeRef: { value: string } } }> };
      expect(body.Line.map((line) => line.SalesItemLineDetail.TaxCodeRef.value)).toEqual(codes);
      expect(defaultTax).not.toHaveBeenCalled();
    },
  );

  it("keeps a uniform invoice tax code when amounts change or lines are added", async () => {
    const { save, post, defaultTax, lineItems } = setup();
    lineItems[0].quantity = 2;
    lineItems.push({ ...lineItems[0], description: "New fee" });
    await save();
    const body = post.mock.calls[0][1] as { Line: Array<{ SalesItemLineDetail: { TaxCodeRef: { value: string } } }> };
    expect(body.Line.map((line) => line.SalesItemLineDetail.TaxCodeRef.value)).toEqual(["3", "3"]);
    expect(defaultTax).not.toHaveBeenCalled();
  });

  it("blocks ambiguous changes to invoices with multiple tax codes before posting", async () => {
    const { save, post, lineItems } = setup(["original-gst", "exempt"]);
    lineItems[0].quantity = 2;
    await expect(save()).rejects.toThrow("multiple QuickBooks tax codes");
    expect(post).not.toHaveBeenCalled();
  });
});

describe.each(["create", "update"] as const)("expense invoice income mapping on %s", (operation) => {
  function setup() {
    const service = new QuickbooksService({} as never);
    const internal = service as unknown as {
      getServiceItemRef: () => Promise<string>;
      getBillableExpenseItemRef: () => Promise<string>;
      getTaxCodeRef: () => Promise<string>;
    };
    const labour = jest.spyOn(internal, "getServiceItemRef").mockResolvedValue("service-item");
    const expenses = jest.spyOn(internal, "getBillableExpenseItemRef").mockResolvedValue("expense-item");
    jest.spyOn(internal, "getTaxCodeRef").mockResolvedValue("gst");
    jest.spyOn(service, "getInvoiceEditSnapshot").mockResolvedValue({ syncToken: "1", canUpdate: true, customerRef: "customer" } as never);
    const post = jest.spyOn(service, "qboPost").mockResolvedValue({ Invoice: { Id: "2824", DocNumber: "1596", SyncToken: "2" } });
    const save = (lineItems: import("@interface/shared").InvoiceLineItemDto[]) => {
      const params = { customerRef: "customer", expectedSyncToken: "1", txnDate: "2026-06-30", lineItems };
      return operation === "create" ? service.createInvoice(params) : service.updateInvoice("2824", params);
    };
    return { post, save, labour, expenses };
  }

  it("routes expenses and expense credits separately from labour and fees", async () => {
    const { save, post } = setup();
    await save([
      { type: "time", description: "Labour", quantity: 2.5, unitCents: 9000 },
      { type: "expense", description: "Mileage", quantity: 1, unitCents: 1234 },
      { type: "fee", description: "Contribution", quantity: -1, unitCents: 2250 },
      { type: "expense", description: "Expense credit", quantity: -1, unitCents: 500 },
    ]);
    const body = post.mock.calls[0][1] as { Line: Array<{ Amount: number; SalesItemLineDetail: { ItemRef: { value: string }; TaxCodeRef: { value: string } } }> };
    expect(body.Line.map((line) => line.SalesItemLineDetail.ItemRef.value)).toEqual(["service-item", "expense-item", "service-item", "expense-item"]);
    expect(body.Line.map((line) => line.Amount)).toEqual([225, 12.34, -22.5, -5]);
    expect(body.Line.every((line) => line.SalesItemLineDetail.TaxCodeRef.value === "gst")).toBe(true);
  });

  it("does not resolve a Service item for an expenses-only invoice", async () => {
    const { save, labour, expenses } = setup();
    await save([{ type: "expense", description: "Mileage", quantity: 1, unitCents: 1234 }]);
    expect(labour).not.toHaveBeenCalled();
    expect(expenses).toHaveBeenCalledTimes(1);
  });

  it("does not look up expense accounts for labour-only invoices", async () => {
    const { save, expenses } = setup();
    await save([{ type: "time", description: "Labour", quantity: 1, unitCents: 9000 }]);
    expect(expenses).not.toHaveBeenCalled();
  });

  it("does not send an invoice when the expense mapping cannot be resolved", async () => {
    const { save, post, expenses } = setup();
    expenses.mockRejectedValue(new Error("Billable Expense Income is missing"));
    await expect(save([{ type: "expense", description: "Mileage", quantity: 1, unitCents: 1234 }])).rejects.toThrow("Billable Expense Income");
    expect(post).not.toHaveBeenCalled();
  });
});

describe("Billable Expenses product mapping", () => {
  function setup(item?: { Id: string; Type: string; FullyQualifiedName: string; IncomeAccountRef: { value: string } }) {
    const service = new QuickbooksService({} as never);
    const get = jest.spyOn(service, "qboGet")
      .mockResolvedValueOnce({ QueryResponse: { Account: [{ Id: "expense-income", AccountType: "Income", FullyQualifiedName: "Billable Expense Income" }] } })
      .mockResolvedValueOnce({ QueryResponse: { Item: item ? [item] : [] } });
    const post = jest.spyOn(service, "qboPost").mockResolvedValue({ Item: { Id: "new-expense-item" } });
    const resolve = () => (service as unknown as { getBillableExpenseItemRef: () => Promise<string> }).getBillableExpenseItemRef();
    return { get, post, resolve };
  }

  it("creates a dedicated item using the requested income account when absent", async () => {
    const { resolve, post, get } = setup();
    expect(await resolve()).toBe("new-expense-item");
    expect(post).toHaveBeenCalledWith("/item", { Name: "Billable Expenses", Type: "Service", IncomeAccountRef: { value: "expense-income" } });
    expect(decodeURIComponent(get.mock.calls[0][0])).toContain("Name = 'Billable Expense Income' AND Active = true");
  });

  it("reuses a correctly mapped active item", async () => {
    const { resolve, post } = setup({ Id: "existing-item", Type: "NonInventory", FullyQualifiedName: "Billable Expenses", IncomeAccountRef: { value: "expense-income" } });
    expect(await resolve()).toBe("existing-item");
    expect(post).not.toHaveBeenCalled();
  });

  it("does not remap an existing item assigned to another account", async () => {
    const { resolve, post } = setup({ Id: "existing-item", Type: "Service", FullyQualifiedName: "Billable Expenses", IncomeAccountRef: { value: "service-income" } });
    await expect(resolve()).rejects.toThrow("correct its mapping");
    expect(post).not.toHaveBeenCalled();
  });

  it("does not fall back to another account when Billable Expense Income is missing", async () => {
    const { resolve, get, post } = setup();
    get.mockReset().mockResolvedValue({ QueryResponse: {} });
    await expect(resolve()).rejects.toThrow('active Income account named "Billable Expense Income"');
    expect(get).toHaveBeenCalledTimes(1);
    expect(post).not.toHaveBeenCalled();
  });
});

describe("QuickBooks automatic invoice pull", () => {
  const invoice = { Id: "123", SyncToken: "7", CustomerRef: { value: "customer" }, DocNumber: "1596", Balance: 25, EmailStatus: "NotSet", Line: [
    { DetailType: "SalesItemLineDetail", Description: "Mileage", Amount: 7.2, SalesItemLineDetail: { Qty: 10, UnitPrice: 0.72, ItemRef: { name: "Billable Expenses" } } },
  ] };
  it.each([
    [{}, "draft"], [{ EmailStatus: "EmailSent" }, "sent"], [{ Balance: 0 }, "paid"],
    [{ Balance: 0, PrivateNote: "Voided" }, "void"],
  ])("derives current QBO status including reopened payments: %j", async (changes, status) => {
    const service = new QuickbooksService({} as never);
    jest.spyOn(service, "qboGet").mockResolvedValue({ Invoice: { ...invoice, ...changes } });
    const post = jest.spyOn(service, "qboPost");
    const result = await service.getInvoiceForSync("123");
    expect(result.status).toBe(status);
    expect(result.lineItems[0]).toEqual({ description: "Mileage", quantity: 10, unitCents: 72, totalCents: 720, expense: true });
    expect(post).not.toHaveBeenCalled();
  });
  it("requires a version before trusting a pulled invoice", async () => {
    const service = new QuickbooksService({} as never);
    jest.spyOn(service, "qboGet").mockResolvedValue({ Invoice: { ...invoice, SyncToken: undefined } });
    await expect(service.getInvoiceForSync("123")).rejects.toThrow("no invoice version");
  });
  it("rejects unsupported lines instead of silently discarding them", async () => {
    const service = new QuickbooksService({} as never);
    jest.spyOn(service, "qboGet").mockResolvedValue({ Invoice: { ...invoice, Line: [{ DetailType: "DiscountLineDetail", Amount: 5 }] } });
    await expect(service.getInvoiceForSync("123")).rejects.toThrow("unsupported");
  });
});
