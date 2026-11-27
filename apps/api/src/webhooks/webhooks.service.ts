import { Injectable, Logger, Inject } from "@nestjs/common";
import { Pool } from "pg";
import { createHmac, timingSafeEqual } from "crypto";
import { DATABASE_POOL } from "../db/database.module";

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  /**
   * Verify the Intuit HMAC-SHA256 signature.
   * Intuit signs the raw request body with your webhook verifier token.
   * Header: intuit-signature = base64(HMAC-SHA256(rawBody, verifierToken))
   */
  verifySignature(rawBody: Buffer, signature: string): boolean {
    const verifierToken = process.env.QBO_WEBHOOK_VERIFIER_TOKEN;
    if (!verifierToken) {
      this.logger.warn(
        "QBO_WEBHOOK_VERIFIER_TOKEN not set — rejecting webhook",
      );
      return false;
    }
    try {
      const expected = createHmac("sha256", verifierToken)
        .update(rawBody)
        .digest("base64");
      const expectedBuf = Buffer.from(expected);
      const receivedBuf = Buffer.from(signature);
      if (expectedBuf.length !== receivedBuf.length) return false;
      return timingSafeEqual(expectedBuf, receivedBuf);
    } catch {
      return false;
    }
  }

  /** Apply the latest QBO status, including payments that were reversed. */
  async updateInvoiceStatus(qboInvoiceId: string, status: "draft" | "sent" | "paid" | "void"): Promise<void> {
    await this.pool.query(
      `UPDATE invoices SET status = $2, updated_at = NOW()
       WHERE qbo_invoice_id = $1 AND status IS DISTINCT FROM $2
         AND (status <> 'void' OR $2 = 'void')`,
      [qboInvoiceId, status],
    );
  }
}
