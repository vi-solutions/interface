import * as Sentry from "@sentry/nextjs";
import { isErrorReportingEnabled, sanitizeErrorEvent } from "@interface/shared/error-reporting";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: isErrorReportingEnabled(process.env.NEXT_PUBLIC_SENTRY_DSN, process.env.NODE_ENV, process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT),
  environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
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
Sentry.setTag("application", "web-browser");
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
