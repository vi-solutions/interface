"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useRequireAuth } from "@/lib/use-require-auth";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import type { ApiResponse, Client, CreateClientDto } from "@interface/shared";
import { AppShell } from "@/components/app-shell";
import {
  PageHeader,
  FormField,
  Input,
  Textarea,
  Button,
  ErrorAlert,
} from "@/components/ui";
import { useToast } from "@/lib/toast-context";

export default function NewClientPage() {
  const { authenticated } = useRequireAuth();
  const { user } = useAuth();
  const router = useRouter();
  const { addToast } = useToast();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!authenticated) return;
    if (user && !user.isAdmin) router.replace("/clients");
  }, [authenticated, user, router]);

  if (!authenticated) return null;
  if (user && !user.isAdmin) return null;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    const form = new FormData(e.currentTarget);
    const dto: CreateClientDto = {
      name: form.get("name") as string,
      address: (form.get("address") as string) || undefined,
      notes: (form.get("notes") as string) || undefined,
    };

    try {
      await api<ApiResponse<Client>>("/clients", {
        method: "POST",
        body: JSON.stringify(dto),
      });
      addToast("Client created successfully");
      router.push("/clients");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create client");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell>
      <div className="max-w-2xl mx-auto md:p-8">
        <PageHeader title="New Client" />

        {error && <ErrorAlert message={error} />}

        <form onSubmit={handleSubmit} className="space-y-4">
          <FormField label="Name" htmlFor="name" required>
            <Input id="name" name="name" required />
          </FormField>

          <FormField label="Address" htmlFor="address">
            <Input id="address" name="address" />
          </FormField>

          <FormField label="Notes" htmlFor="notes">
            <Textarea id="notes" name="notes" rows={3} />
          </FormField>

          <div className="flex gap-3 pt-2">
            <Button variant="secondary" type="submit" disabled={saving}>
              {saving ? "Creating…" : "Create Client"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => router.push("/clients")}
            >
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
