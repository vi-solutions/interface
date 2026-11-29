import { createHmac } from "crypto";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { QuickbooksService } from "../src/quickbooks/quickbooks.service";
import type { RawBodyRequest } from "@nestjs/common";
import type { Request } from "express";
import { WebhooksController } from "../src/webhooks/webhooks.controller";
import { WebhooksService } from "../src/webhooks/webhooks.service";

const secret = "test-only-webhook-secret";
const cloud = (entity = "invoice", operation = "updated", id = "invoice-1", realm = "realm-1") => ({
  specversion: "1.0", id: "event-1", source: "intuit.test", type: `qbo.${entity}.${operation}.v1`,
  intuitentityid: id, intuitaccountid: realm, data: {},
});
const legacy = (entity = "Invoice", operation = "Update", id = "invoice-1") => ({
  eventNotifications: [{ realmId: "realm-1", dataChangeEvent: { entities: [{ name: entity, operation, id }] } }],
});
const sign = (rawBody: Buffer) => createHmac("sha256", secret).update(rawBody).digest("base64");

function setup() {
  const pool = { query: jest.fn().mockResolvedValue({ rowCount: 1 }) };
  const service = new WebhooksService(pool as never);
  const qbo = {
    getConnection: jest.fn().mockResolvedValue({ realmId: "realm-1" }),
    qboGet: jest.fn(async (path: string) => path.startsWith("/payment/") ? {
      Payment: { Id: "payment-1", Line: [{ LinkedTxn: [{ TxnType: "Invoice", TxnId: "invoice-1" }] }] },
    } : { Invoice: { Id: path.slice("/invoice/".length), Balance: 50, EmailStatus: "EmailSent" } }),
  };
  const controller = new WebhooksController(service, qbo as never);
  async function receive(payload: unknown) {
    const rawBody = Buffer.from(JSON.stringify(payload));
    return controller.handleWebhook({ rawBody } as RawBodyRequest<Request>, sign(rawBody));
  }
  return { pool, service, qbo, controller, receive };
}

const previousSecret = process.env.QBO_WEBHOOK_VERIFIER_TOKEN;
beforeEach(() => { process.env.QBO_WEBHOOK_VERIFIER_TOKEN = secret; });
afterEach(() => {
  if (previousSecret === undefined) delete process.env.QBO_WEBHOOK_VERIFIER_TOKEN;
  else process.env.QBO_WEBHOOK_VERIFIER_TOKEN = previousSecret;
});

describe("QuickBooks webhook payloads", () => {
  it.each([
    ["legacy", legacy()], ["CloudEvents batch", [cloud()]], ["single CloudEvent", cloud()],
  ])("processes signed %s notifications", async (_name, payload) => {
    const { receive, pool, qbo } = setup();
    await receive(payload);
    expect(qbo.qboGet).toHaveBeenCalledWith("/invoice/invoice-1");
    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining("UPDATE invoices"), ["invoice-1", "sent"]);
  });

  it.each([
    ["Invoice", "Emailed"], ["Invoice", "Void"], ["Invoice", "Create"],
  ])("supports legacy %s %s events", async (entity, operation) => {
    const { receive, qbo } = setup();
    await receive(legacy(entity, operation));
    expect(qbo.qboGet).toHaveBeenCalledWith("/invoice/invoice-1");
  });

  it("ignores other companies and unrelated entities", async () => {
    const { receive, pool, qbo } = setup();
    await receive([cloud("invoice", "updated", "invoice-1", "another-realm"), cloud("customer")]);
    expect(qbo.qboGet).not.toHaveBeenCalled();
    expect(pool.query).not.toHaveBeenCalled();
  });

  it("acknowledges empty notifications without requiring a connection", async () => {
    const { receive, qbo } = setup();
    await receive({ eventNotifications: [] });
    await receive([]);
    expect(qbo.getConnection).not.toHaveBeenCalled();
  });

  it("rejects invalid signed payloads instead of silently ignoring them", async () => {
    const { receive, pool } = setup();
    for (const payload of [null, {}, { eventNotifications: {} }, { eventNotifications: [{}] }, { ...cloud(), intuitentityid: undefined }]) {
      await expect(receive(payload)).rejects.toMatchObject({ status: 400 });
    }
    expect(pool.query).not.toHaveBeenCalled();
  });
});

describe("QuickBooks webhook signature validation", () => {
  it("rejects missing, invalid, and tampered signatures before processing", async () => {
    const { controller, qbo, pool } = setup();
    const rawBody = Buffer.from(JSON.stringify([cloud()]));
    const req = { rawBody } as RawBodyRequest<Request>;
    for (const signature of [undefined, "invalid", sign(Buffer.from("different body"))]) {
      await expect(controller.handleWebhook(req, signature as string)).rejects.toMatchObject({ status: 401 });
    }
    expect(qbo.getConnection).not.toHaveBeenCalled();
    expect(pool.query).not.toHaveBeenCalled();
  });

  it("validates the exact raw bytes including whitespace", async () => {
    const { controller, pool } = setup();
    const rawBody = Buffer.from(JSON.stringify([cloud()], null, 2) + "\n");
    await controller.handleWebhook({ rawBody } as RawBodyRequest<Request>, sign(rawBody));
    expect(pool.query.mock.calls.filter(([sql]) => sql.includes("UPDATE invoices"))).toHaveLength(1);
  });

  it("rejects requests when the secret or raw body is missing", async () => {
    const { controller, receive } = setup();
    await expect(controller.handleWebhook({} as RawBodyRequest<Request>, "signed")).rejects.toMatchObject({ status: 400 });
    delete process.env.QBO_WEBHOOK_VERIFIER_TOKEN;
    await expect(receive([cloud()])).rejects.toMatchObject({ status: 401 });
  });

  it("returns a client error for signed malformed JSON", async () => {
    const { controller } = setup();
    const rawBody = Buffer.from("{");
    await expect(controller.handleWebhook({ rawBody } as RawBodyRequest<Request>, sign(rawBody))).rejects.toMatchObject({ status: 400 });
  });
});

describe("QuickBooks payment status", () => {
  it.each([
    [50, "EmailSent", undefined, "sent"], [50, "NotSet", undefined, "draft"],
    [0, "EmailSent", undefined, "paid"], [0, "EmailSent", "Voided", "void"],
  ])("reads the invoice balance %s before applying %s / %s → %s", async (balance, emailStatus, privateNote, status) => {
    const { receive, qbo, pool } = setup();
    qbo.qboGet.mockImplementation(async (path) => path.startsWith("/payment/") ? {
      Payment: { Id: "payment-1", Line: [{ LinkedTxn: [{ TxnType: "Invoice", TxnId: "invoice-1" }] }] },
    } : { Invoice: { Id: "invoice-1", Balance: balance, EmailStatus: emailStatus, PrivateNote: privateNote } });
    await receive([cloud("payment", "created", "payment-1")]);
    expect(qbo.qboGet).toHaveBeenCalledWith("/payment/payment-1");
    expect(qbo.qboGet).toHaveBeenCalledWith("/invoice/invoice-1");
    expect(pool.query).toHaveBeenCalledWith(expect.any(String), ["invoice-1", status]);
  });

  it("handles legacy payment updates and deduplicates invoices within the batch", async () => {
    const { receive, qbo, pool } = setup();
    await receive({ eventNotifications: [{ realmId: "realm-1", dataChangeEvent: { entities: [
      { name: "Payment", operation: "Update", id: "payment-1" },
      { name: "Invoice", operation: "Update", id: "invoice-1" },
    ] } }] });
    expect(qbo.qboGet).toHaveBeenCalledTimes(2);
    expect(pool.query.mock.calls.filter(([sql]) => sql.includes("UPDATE invoices"))).toHaveLength(1);
  });


});

describe("QuickBooks webhook retries", () => {
  it("continues the batch and returns 503 if a QBO read fails", async () => {
    const { receive, qbo, pool } = setup();
    qbo.qboGet.mockRejectedValueOnce(new Error("QBO unavailable"));
    await expect(receive([cloud(), cloud("invoice", "updated", "invoice-2")])).rejects.toMatchObject({ status: 503 });
    expect(pool.query).toHaveBeenCalledWith(expect.any(String), ["invoice-2", "sent"]);
    // Retrying an acknowledged status uses the same idempotent update.
    await receive([cloud(), cloud("invoice", "updated", "invoice-2")]);
    expect(qbo.qboGet).toHaveBeenCalledTimes(4);
  });

  it("returns 503 if the database update fails", async () => {
    const { receive, pool } = setup();
    pool.query.mockRejectedValueOnce(new Error("DB unavailable"));
    await expect(receive([cloud()])).rejects.toMatchObject({ status: 503 });
  });

  it("returns 503 for missing or unexpected QBO invoice details", async () => {
    const { receive, qbo, pool } = setup();
    qbo.qboGet.mockResolvedValue({ Invoice: { Id: "another-id", Balance: 0, EmailStatus: "EmailSent" } });
    await expect(receive([cloud()])).rejects.toMatchObject({ status: 503 });
    qbo.qboGet.mockResolvedValue({ Invoice: { Id: "invoice-1", Balance: NaN, EmailStatus: "EmailSent" } });
    await expect(receive([cloud()])).rejects.toMatchObject({ status: 503 });
    expect(pool.query.mock.calls.filter(([sql]) => sql.includes("UPDATE invoices"))).toHaveLength(0);
    expect(pool.query.mock.calls.filter(([sql]) => sql.includes("INSERT INTO invoice_activity"))).toHaveLength(2);
  });

  it("asks for retry when QBO is disconnected", async () => {
    const { receive, qbo } = setup();
    qbo.getConnection.mockResolvedValue(null);
    await expect(receive([cloud()])).rejects.toMatchObject({ status: 503 });
  });
});


describe("QuickBooks webhook HTTP endpoint", () => {
  it("validates signed HTTP requests and returns retryable failures", async () => {
    const { service, qbo, pool } = setup();
    @Module({
      controllers: [WebhooksController],
      providers: [
        { provide: WebhooksService, useValue: service },
        { provide: QuickbooksService, useValue: qbo },
      ],
    })
    class TestModule {}
    const app = await NestFactory.create(TestModule, { rawBody: true, logger: false });
    try {
      await app.listen(0, "127.0.0.1");
      const url = `${await app.getUrl()}/webhooks/quickbooks`;
      const rawBody = Buffer.from(JSON.stringify([cloud()], null, 2) + "\n");
      const post = (signature?: string, body: Buffer = rawBody) => fetch(url, {
        method: "POST", body: body.toString(),
        headers: { "content-type": "application/json", ...(signature ? { "intuit-signature": signature } : {}) },
      });
      expect((await post()).status).toBe(401);
      expect((await post("invalid")).status).toBe(401);
      expect((await post(sign(rawBody), Buffer.from(JSON.stringify([cloud("payment")])))).status).toBe(401);
      expect(pool.query).not.toHaveBeenCalled();
      expect((await post(sign(rawBody))).status).toBe(200);
      expect(pool.query).toHaveBeenCalledWith(expect.any(String), ["invoice-1", "sent"]);
      qbo.qboGet.mockRejectedValueOnce(new Error("Temporary failure"));
      expect((await post(sign(rawBody))).status).toBe(503);
      const oldBody = Buffer.from(JSON.stringify(legacy()));
      expect((await post(sign(oldBody), oldBody)).status).toBe(200);
    } finally { await app.close(); }
  });
});

describe("invoice webhook activity", () => {
  it("records each delivery, including repeated notifications and payment-to-invoice links", async () => {
    const { receive, pool } = setup();
    await receive([cloud("payment", "created", "payment-1"), cloud()]);
    const records = pool.query.mock.calls.filter(([sql]) => sql.includes("INSERT INTO invoice_activity"));
    expect(records).toHaveLength(2);
    expect(records[0][1]).toEqual([null, "invoice-1", "webhook", "success", expect.stringContaining("Current invoice status: sent"), "payment", "payment-1", "event-1"]);
    expect(records[1][1]).toEqual([null, "invoice-1", "webhook", "ignored", expect.any(String), "invoice", "invoice-1", "event-1"]);
  });

  it("records a failed payment lookup without guessing its invoice", async () => {
    const { receive, pool, qbo } = setup();
    qbo.qboGet.mockRejectedValueOnce(new Error("sensitive internal details"));
    await expect(receive([cloud("payment", "updated", "payment-1")])).rejects.toMatchObject({ status: 503 });
    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO invoice_activity"), [null, null, "webhook", "error", expect.not.stringContaining("sensitive"), "payment", "payment-1", "event-1"]);
  });
});
