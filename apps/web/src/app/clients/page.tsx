"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type {
  ApiListResponse,
  ClientWithPrimaryContact,
} from "@interface/shared";
import { api } from "@/lib/api";
import { useRequireAuth } from "@/lib/use-require-auth";
import { useAuth } from "@/lib/auth-context";
import { AppShell } from "@/components/app-shell";
import {
  PageHeader,
  LinkButton,
  Badge,
  ErrorAlert,
  EmptyState,
} from "@/components/ui";

export default function ClientsPage() {
  const { authenticated } = useRequireAuth();
  const { user } = useAuth();
  const [clients, setClients] = useState<ClientWithPrimaryContact[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [search, setSearch] = useState("");

  const loadClients = useCallback(() => {
    const query = includeArchived ? "?includeArchived=true" : "";
    api<ApiListResponse<ClientWithPrimaryContact>>(`/clients${query}`)
      .then((res) => setClients(res.data))
      .catch((e) =>
        setError(e instanceof Error ? e.message : "Failed to load clients"),
      );
  }, [includeArchived]);

  useEffect(() => {
    if (!authenticated) return;
    loadClients();
  }, [authenticated, loadClients]);

  const query = search.trim().toLowerCase();
  const filteredClients = clients.filter((client) =>
    [client.name, client.primaryContact?.name, client.primaryContact?.title, client.primaryContact?.email]
      .some((value) => value?.toLowerCase().includes(query)),
  );

  if (!authenticated) return null;

  return (
    <AppShell>
      <div className="max-w-5xl mx-auto md:p-8">
        <PageHeader title="Clients">
          {user?.isAdmin && (
            <button
              type="button"
              onClick={() => setIncludeArchived((value) => !value)}
              className="rounded-lg border border-gray-300 dark:border-gray-600 px-4 py-2 text-sm font-medium hover:bg-gray-100 dark:hover:bg-gray-700"
            >
              {includeArchived ? "Hide archived" : "Include archived"}
            </button>
          )}
          {user?.isAdmin && (
            <LinkButton href="/clients/new">New Client</LinkButton>
          )}
        </PageHeader>

        {error && <ErrorAlert message={error} />}

        <input
          type="search"
          aria-label="Search clients"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search clients, contacts, emails…"
          className="mb-4 w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
        />

        {clients.length === 0 && !error ? (
          <EmptyState message="No clients yet." />
        ) : filteredClients.length === 0 && !error ? (
          <EmptyState message="No clients match your search." />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                  {["Client", "Primary Contact", "Title", "Email", "Status"].map((label) => (
                    <th key={label} scope="col" className="text-left px-4 py-2.5 font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredClients.map((client) => (
                  <tr key={client.id} className="linked-row border-b border-gray-100 dark:border-gray-700/50 last:border-0 transition-colors">
                    <td className="px-4 py-3">
                      <Link href={`/clients/${client.id}`} className="row-link font-medium hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors">
                        {client.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-300">
                      {client.primaryContact?.name ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-300">
                      {client.primaryContact?.title ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-300">
                      {client.primaryContact?.email ? (
                        <a href={`mailto:${client.primaryContact.email}`} className="hover:text-emerald-600 dark:hover:text-emerald-400 hover:underline">
                          {client.primaryContact.email}
                        </a>
                      ) : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge>{client.archivedAt ? "Archived" : "Active"}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
