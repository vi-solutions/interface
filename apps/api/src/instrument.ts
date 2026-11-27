import { config } from "dotenv";
import { join } from "path";
import * as Sentry from "@sentry/nestjs";
import { isErrorReportingEnabled, sanitizeErrorEvent } from "@interface/shared";

config({ path: join(__dirname, "..", "..", "..", ".env") });

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  enabled: isErrorReportingEnabled(process.env.SENTRY_DSN, process.env.NODE_ENV, process.env.SENTRY_ENVIRONMENT),
  environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? "development",
  release: process.env.SENTRY_RELEASE,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    databaseQueryData: false,
  },
  beforeSend: sanitizeErrorEvent,
});
Sentry.setTag("application", "api");
