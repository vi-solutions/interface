import { BadGatewayException, BadRequestException, ConflictException, HttpException } from "@nestjs/common";
import * as Sentry from "@sentry/nestjs";

/** Report diagnostic metadata; never send QBO payloads, tokens, or query strings. */
export function quickbooksFailure(method: string, path: string, status: number, body = "", requestId?: string | null): HttpException {
  let faults: Array<{ code?: string; Message?: string; Detail?: string }> = [];
  try { faults = JSON.parse(body).Fault?.Error ?? []; } catch { /* Non-JSON gateway response. */ }
  const codes = faults.map((fault) => String(fault.code ?? "unknown"));
  const endpoint = path.split("?")[0];
  const diagnostic = `QuickBooks ${method} ${endpoint} failed (HTTP ${status || "network"}; codes ${codes.join(",") || "unknown"})`;
  const eventId = Sentry.isEnabled() ? Sentry.captureException(new Error(diagnostic), {
    tags: { integration: "quickbooks", http_status: String(status) },
    contexts: { quickbooks: { method, endpoint, status, codes, requestId: requestId ?? null } },
  }) : undefined;
  if (eventId) Sentry.logger.error(diagnostic, { integration: "quickbooks", requestId: requestId ?? "", eventId });
  const reference = eventId ? ` Reference: ${eventId}.` : "";
  if (codes.includes("5010")) {
    return new ConflictException("This invoice changed in QuickBooks. Review its current version before saving again." + reference);
  }
  if (status === 401 || status === 403) {
    return new BadGatewayException("QuickBooks authorization failed. Reconnect QuickBooks in Integrations and try again." + reference);
  }
  if (status === 429) return new BadGatewayException("QuickBooks is limiting requests. Please try again shortly." + reference);
  if (status >= 400 && status < 500) {
    // Show the business validation reason to the user, without sending its contents to Sentry.
    const reason = faults[0]?.Detail || faults[0]?.Message || "Please check the invoice details.";
    return new BadRequestException(`QuickBooks rejected this change: ${reason.slice(0, 600)}` + reference);
  }
  return new BadGatewayException("QuickBooks could not be reached or is unavailable. Please try again shortly." + reference);
}
