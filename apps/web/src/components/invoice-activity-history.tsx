"use client";

import { useEffect, useState } from "react";
import type {
  ApiResponse,
  InvoiceActivity,
  InvoiceActivityPage,
} from "@interface/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Button, Card, ErrorAlert } from "@/components/ui";

const sourceLabels: Record<InvoiceActivity["source"], string> = {
  webhook: "Automatic QuickBooks update",
  manual_sync: "Manual sync",
  automatic_sync: "Invoice opened",
  dashboard: "Dashboard",
};
const outcomeLabels: Record<InvoiceActivity["outcome"], string> = {
  success: "Completed",
  error: "Failed",
  ignored: "No change",
};

export function InvoiceActivityHistory({
  invoiceId,
  refreshKey,
}: {
  invoiceId: string;
  refreshKey: string;
}) {
  const { user } = useAuth();
  const [items, setItems] = useState<InvoiceActivity[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!user?.isAdmin) return;
    let active = true;
    setLoading(true);
    setError(null);
    setItems([]);
    setHasMore(false);
    api<ApiResponse<InvoiceActivityPage>>(`/invoices/${invoiceId}/activity`)
      .then(({ data }) => {
        if (active) {
          setItems(data.items);
          setHasMore(data.hasMore);
        }
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : "Could not load invoice history",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [invoiceId, refreshKey, revision, user?.isAdmin]);

  async function loadMore() {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api<ApiResponse<InvoiceActivityPage>>(
        `/invoices/${invoiceId}/activity?offset=${items.length}`,
      );
      setItems((current) => [
        ...current,
        ...data.items.filter(
          (item) => !current.some((existing) => existing.id === item.id),
        ),
      ]);
      setHasMore(data.hasMore);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load more history");
    } finally {
      setLoading(false);
    }
  }

  if (!user?.isAdmin) return null;
  return (
    <Card className="mb-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">QuickBooks activity</h2>
        <Button
          variant="secondary"
          disabled={loading}
          onClick={() => setRevision((current) => current + 1)}
        >
          Refresh history
        </Button>
      </div>
      {error && <ErrorAlert message={error} className="mb-4" />}
      {!loading && !error && items.length === 0 && (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          No QuickBooks activity recorded yet. QuickBooks updates will appear here.
        </p>
      )}
      <ol className="divide-y divide-gray-200 dark:divide-gray-700">
        {items.map((item) => (
          <li key={item.id} className="py-3 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span className="text-sm font-medium">
                {sourceLabels[item.source]}
              </span>
              <span
                className={`text-sm font-medium ${item.outcome === "error" ? "text-red-700 dark:text-red-300" : item.outcome === "success" ? "text-emerald-700 dark:text-emerald-300" : "text-gray-500 dark:text-gray-400"}`}
              >
                {outcomeLabels[item.outcome]}
              </span>
            </div>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-300 [overflow-wrap:anywhere]">
              {item.message}
            </p>
            <time
              dateTime={item.createdAt}
              className="mt-1 block text-xs text-gray-500 dark:text-gray-400"
            >
              {new Date(item.createdAt).toLocaleString("en-CA", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </time>
          </li>
        ))}
      </ol>
      {loading && (
        <p role="status" className="mt-3 text-sm text-gray-500">
          Loading history…
        </p>
      )}
      {hasMore && (
        <Button
          className="mt-4"
          variant="secondary"
          disabled={loading}
          onClick={loadMore}
        >
          Load older activity
        </Button>
      )}
    </Card>
  );
}
