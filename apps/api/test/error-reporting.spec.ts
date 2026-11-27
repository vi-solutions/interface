jest.mock("@sentry/nestjs", () => ({ captureException: jest.fn().mockReturnValue("event-123"), isEnabled: jest.fn().mockReturnValue(true), logger: { error: jest.fn() } }));

import * as Sentry from "@sentry/nestjs";
import { isErrorReportingEnabled, sanitizeErrorEvent } from "@interface/shared";
import { quickbooksFailure } from "../src/observability/quickbooks-errors";

describe("error reporting", () => {
  afterEach(() => jest.restoreAllMocks());

  it("strips request bodies, credentials, breadcrumbs, query parameters, and user data", () => {
    const result = sanitizeErrorEvent({
      request: { url: "https://app.example.com/invoices?token=secret#secret", method: "PATCH", headers: { Authorization: "Bearer secret" }, data: "invoice contents" },
      user: { email: "private@example.com" },
      extra: { body: "invoice contents" },
      breadcrumbs: [{ message: "sensitive query" }],
      tags: { application: "api" },
    });
    expect(result).toEqual({ request: { url: "https://app.example.com/invoices", method: "PATCH" }, tags: { application: "api" } });
  });

  it("reports QBO diagnostics without query data or validation payloads", () => {
    const capture = jest.spyOn(Sentry, "captureException").mockReturnValue("event-123");
    jest.spyOn(Sentry.logger, "error").mockImplementation(() => {});
    const error = quickbooksFailure("POST", "/invoice?secret=query", 400, JSON.stringify({ Fault: { Error: [{ code: "6000", Detail: "Invalid amount on private invoice", Message: "Business Validation Error" }] } }), "request-456");
    const captured = JSON.stringify(capture.mock.calls);
    expect(captured).toContain("6000");
    expect(captured).toContain("request-456");
    expect(captured).not.toContain("secret");
    expect(captured).not.toContain("private invoice");
    expect(error.message).toContain("Invalid amount");
    expect(error.message).toContain("event-123");
  });

  it("turns a stale QBO version into a conflict with a reference", () => {
    jest.spyOn(Sentry, "captureException").mockReturnValue("event-123");
    jest.spyOn(Sentry.logger, "error").mockImplementation(() => {});
    const error = quickbooksFailure("POST", "/invoice", 400, JSON.stringify({ Fault: { Error: [{ code: "5010" }] } }));
    expect(error.getStatus()).toBe(409);
    expect(error.message).toContain("changed in QuickBooks");
  });
});


describe("Sentry environment gating", () => {
  it.each(["development", "test", undefined])("does not report from %s runtimes even with a DSN", (environment) => {
    expect(isErrorReportingEnabled("https://example@ingest.sentry.io/1", environment, "production")).toBe(false);
  });

  it("reports in production when configured", () => {
    expect(isErrorReportingEnabled("https://example@ingest.sentry.io/1", "production", "production")).toBe(true);
    expect(isErrorReportingEnabled(undefined, "production", "production")).toBe(false);
    expect(isErrorReportingEnabled("https://example@ingest.sentry.io/1", "production", "development")).toBe(false);
  });

  it("does not capture QBO failures or show fake event references when reporting is disabled", () => {
    jest.mocked(Sentry.isEnabled).mockReturnValueOnce(false);
    jest.mocked(Sentry.captureException).mockClear();
    const error = quickbooksFailure("POST", "/invoice", 503);
    expect(Sentry.captureException).not.toHaveBeenCalled();
    expect(error.message).not.toContain("Reference:");
    expect(error.getStatus()).toBe(502);
  });
});
