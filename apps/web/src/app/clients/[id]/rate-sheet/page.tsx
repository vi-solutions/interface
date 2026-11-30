"use client";

import { PencilIcon } from "@/components/pencil-icon";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import type { ApiListResponse, ApiResponse, Client, ClientRateSheet, ClientRateSheetDetails, Expense } from "@interface/shared";
import { api } from "@/lib/api";
import { newClientRateSheet } from "@/lib/client-rate-sheet";
import { useRequireAuth } from "@/lib/use-require-auth";
import { useToast } from "@/lib/toast-context";
import { AppShell } from "@/components/app-shell";
import { Button, ErrorAlert } from "@/components/ui";
import { ClientRateSheetPreview } from "@/components/client-rate-sheet-preview";
import { ClientRateSheetEditor } from "@/components/client-rate-sheet-editor";

export default function ClientRateSheetPage() {
  const { authenticated, user } = useRequireAuth();
  const { id } = useParams<{ id: string }>();
  const { addToast } = useToast();
  const [client, setClient] = useState<Client | null>(null);
  const [sheet, setSheet] = useState<ClientRateSheetDetails | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!authenticated || !user?.isAdmin) return;
    let active = true;
    setError(null);
    setClient(null);
    setSheet(null);
    Promise.all([
      api<ApiResponse<Client>>(`/clients/${id}`),
      api<ApiResponse<ClientRateSheet | null>>(`/clients/${id}/rate-sheet`),
      api<ApiListResponse<Expense>>("/expenses"),
    ]).then(([clientResponse, sheetResponse, expenseResponse]) => {
      if (!active) return;
      setClient(clientResponse.data);
      setExpenses(expenseResponse.data);
      setSheet(sheetResponse.data ?? newClientRateSheet(expenseResponse.data));
      setEditing(!sheetResponse.data);
      setDirty(!sheetResponse.data);
    }).catch((err) => { if (active) setError(err instanceof Error ? err.message : "Failed to load rate sheet"); });
    return () => { active = false; };
  }, [authenticated, user?.isAdmin, id, retry]);

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sheet) return;
    setSaving(true);
    setError(null);
    try {
      const { data } = await api<ApiResponse<ClientRateSheet>>(`/clients/${id}/rate-sheet`, { method: "PUT", body: JSON.stringify(sheet) });
      setSheet(data);
      setDirty(false);
      setEditing(false);
      addToast("Client rates saved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save client rates");
    } finally { setSaving(false); }
  }

  if (!authenticated) return null;

  return (
    <AppShell>
      <style>{`
        .client-rate-sheet .rate-sheet-heading { color: #111827; }
        @media print {
          @page { size: letter; margin: 12mm; }
          body * { visibility: hidden; }
          .client-rate-sheet, .client-rate-sheet * { visibility: visible; }
          .client-rate-sheet { position: absolute; top: 0; left: 0; width: 100%; max-width: none; margin: 0; padding: 0; border: 0; box-shadow: none; border-radius: 0; }
          .rate-sheet-controls { display: none !important; }
          .client-rate-sheet tr { break-inside: avoid; }
          .client-rate-sheet section { break-inside: avoid; }
        }
      `}</style>
      <div className="mx-auto max-w-6xl md:p-8">
        <div className="rate-sheet-controls mb-6">
          <Link href={`/clients/${id}`} className="text-sm text-gray-500 hover:underline dark:text-gray-400">← Back to {client?.name ?? "Client"}</Link>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="hidden text-2xl font-bold md:block">Rate Sheet</h1>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{client?.name}{dirty ? " · Unsaved changes" : ""}</p>
            </div>
            {user?.isAdmin && sheet && <div className="flex flex-wrap gap-2">
              <Button title={editing ? "Preview rates" : "Edit rates"} variant="secondary" aria-label={editing ? "Preview rates" : "Edit rates"} disabled={saving} onClick={() => {
                if (editing && !(document.getElementById("client-rate-sheet-form") as HTMLFormElement | null)?.reportValidity()) return;
                setEditing((value) => !value);
              }}>{editing ? "Preview" : <PencilIcon />}</Button>
              <Button variant="secondary" type="submit" form="client-rate-sheet-form" disabled={saving || !dirty}>{saving ? "Saving…" : "Save Rates"}</Button>
              <Button variant="secondary" disabled={saving || dirty} onClick={() => window.print()}>Print / PDF</Button>
            </div>}
          </div>
          {error && <div className="mt-4"><ErrorAlert message={error} />{!sheet && <Button variant="secondary" className="mt-2" onClick={() => setRetry((value) => value + 1)}>Retry</Button>}</div>}
        </div>
        {!user?.isAdmin ? <p>Admin access is required to manage client rates.</p> : !sheet || !client ? !error && <p className="text-sm text-gray-500">Loading rate sheet…</p> : <>
          <form id="client-rate-sheet-form" onSubmit={save} className={`rate-sheet-controls mb-8 ${editing ? "" : "hidden"}`}>
            <fieldset disabled={saving}>
              <ClientRateSheetEditor sheet={sheet} expenses={expenses} onChange={(value) => { setSheet(value); setDirty(true); }} />
            </fieldset>
          </form>
          <ClientRateSheetPreview clientName={client.name} sheet={sheet} />
        </>}
      </div>
    </AppShell>
  );
}
