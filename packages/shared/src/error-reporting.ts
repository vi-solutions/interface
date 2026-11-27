export function isErrorReportingEnabled(
  dsn: string | undefined,
  nodeEnvironment: string | undefined,
  reportingEnvironment?: string,
): boolean {
  return Boolean(dsn) && nodeEnvironment === "production" && reportingEnvironment !== "development";
}

/** Strip request content and breadcrumbs before sending error reports. */
export function sanitizeErrorEvent<T extends {
  request?: { url?: string; method?: string };
  user?: unknown;
  breadcrumbs?: unknown;
  extra?: unknown;
}>(event: T): T {
  if (event.request) {
    const url = event.request.url?.split(/[?#]/)[0];
    event.request = { method: event.request.method, url };
  }
  delete event.user;
  delete event.breadcrumbs;
  delete event.extra;
  return event;
}
