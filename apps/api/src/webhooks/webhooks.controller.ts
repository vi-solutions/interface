import {
  Controller,
  Post,
  Headers,
  Req,
  HttpCode,
  HttpStatus,
  Logger,
  BadRequestException,
  UnauthorizedException,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { RawBodyRequest } from "@nestjs/common";
import type { Request } from "express";
import { Public } from "../auth/public.decorator";
import { WebhooksService } from "./webhooks.service";
import { QuickbooksService } from "../quickbooks/quickbooks.service";

interface QboInvoice {
  Id: string;
  EmailStatus?: string;
  Balance?: number;
  PrivateNote?: string;
}

interface QboPayment {
  Id: string;
  Line?: Array<{
    LinkedTxn?: Array<{ TxnId: string; TxnType: string }>;
  }>;
}

type WebhookEvent = { realmId: string; entity: string; operation: string; id: string };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonempty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** Normalize both Intuit's legacy envelope and current CloudEvents payload. */
function parseEvents(payload: unknown): WebhookEvent[] {
  if (record(payload) && "eventNotifications" in payload) {
    if (!Array.isArray(payload.eventNotifications)) throw new BadRequestException("Invalid webhook notifications.");
    return payload.eventNotifications.flatMap((notification: unknown) => {
      if (!record(notification) || !nonempty(notification.realmId) || !record(notification.dataChangeEvent) ||
          !Array.isArray(notification.dataChangeEvent.entities)) {
        throw new BadRequestException("Invalid webhook notification.");
      }
      const realmId = notification.realmId;
      return notification.dataChangeEvent.entities.map((entity: unknown) => {
        if (!record(entity) || !nonempty(entity.name) || !nonempty(entity.operation) || !nonempty(entity.id)) {
          throw new BadRequestException("Invalid webhook entity.");
        }
        return { realmId, entity: entity.name.toLowerCase(), operation: entity.operation.toLowerCase(), id: entity.id };
      });
    });
  }

  const events = Array.isArray(payload) ? payload : [payload];
  return events.map((event: unknown) => {
    if (!record(event) || event.specversion !== "1.0" || !nonempty(event.type) ||
        !nonempty(event.intuitentityid) || !nonempty(event.intuitaccountid)) {
      throw new BadRequestException("Invalid QuickBooks CloudEvent.");
    }
    const match = /^qbo\.([a-z]+)\.([a-z]+)\.v\d+$/i.exec(event.type);
    if (!match) throw new BadRequestException("Invalid QuickBooks event type.");
    return { realmId: event.intuitaccountid, entity: match[1].toLowerCase(), operation: match[2].toLowerCase(), id: event.intuitentityid };
  });
}

@Public()
@Controller("webhooks/quickbooks")
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  constructor(
    private readonly webhooksService: WebhooksService,
    private readonly qbo: QuickbooksService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  async handleWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers("intuit-signature") signature: string,
  ): Promise<void> {
    if (!signature) throw new UnauthorizedException("Missing intuit-signature header");
    const rawBody = req.rawBody;
    if (!rawBody) throw new BadRequestException("Raw body unavailable");
    if (!this.webhooksService.verifySignature(rawBody, signature)) {
      throw new UnauthorizedException("Invalid webhook signature");
    }
    let payload: unknown;
    try { payload = JSON.parse(rawBody.toString("utf8")); }
    catch { throw new BadRequestException("Invalid webhook JSON."); }
    const events = parseEvents(payload);
    if (!events.length) return;
    const conn = await this.qbo.getConnection();
    if (!conn) throw new ServiceUnavailableException("QuickBooks is disconnected; retry webhook delivery later.");

    let failed = false;
    const refreshed = new Set<string>();
    for (const event of events) {
      // A webhook batch can contain multiple companies. Never read another realm's IDs.
      if (event.realmId !== conn.realmId) continue;
      try {
        if (event.entity === "invoice" && ["create", "created", "update", "updated", "emailed", "void", "voided"].includes(event.operation)) {
          await this.refreshInvoice(event.id, refreshed);
        } else if (event.entity === "payment" && ["create", "created", "update", "updated", "void", "voided"].includes(event.operation)) {
          await this.handlePaymentEvent(event.id, refreshed);
        }
      } catch (error) {
        failed = true;
        this.logger.error(`Could not process QuickBooks ${event.entity} ${event.operation}: ${error instanceof Error ? error.message : "unknown error"}`);
      }
    }
    // Successful updates are idempotent; Intuit can safely retry the whole batch.
    if (failed) throw new ServiceUnavailableException("Some QuickBooks events could not be processed. Please retry delivery.");
  }

  private async refreshInvoice(qboInvoiceId: string, refreshed: Set<string>): Promise<void> {
    if (refreshed.has(qboInvoiceId)) return;
    const result = await this.qbo.qboGet<{ Invoice?: QboInvoice }>(
      `/invoice/${encodeURIComponent(qboInvoiceId)}`,
    );
    const inv = result.Invoice;
    if (!inv || inv.Id !== qboInvoiceId) throw new Error("QuickBooks returned an unexpected invoice.");
    if (inv.PrivateNote?.startsWith("Voided")) {
      await this.webhooksService.updateInvoiceStatus(qboInvoiceId, "void");
    } else if (typeof inv.Balance === "number" && Number.isFinite(inv.Balance) && inv.Balance >= 0) {
      await this.webhooksService.updateInvoiceStatus(qboInvoiceId,
        inv.Balance === 0 ? "paid" : inv.EmailStatus === "EmailSent" ? "sent" : "draft");
    } else {
      throw new Error("QuickBooks invoice balance is missing or invalid.");
    }
    refreshed.add(qboInvoiceId);
  }

  private async handlePaymentEvent(qboPaymentId: string, refreshed: Set<string>): Promise<void> {
    const result = await this.qbo.qboGet<{ Payment?: QboPayment }>(
      `/payment/${encodeURIComponent(qboPaymentId)}`,
    );
    const payment = result.Payment;
    if (!payment || payment.Id !== qboPaymentId) throw new Error("QuickBooks returned an unexpected payment.");
    for (const line of payment.Line ?? []) {
      for (const txn of line.LinkedTxn ?? []) {
        if (txn.TxnType === "Invoice") await this.refreshInvoice(txn.TxnId, refreshed);
      }
    }
  }
}
