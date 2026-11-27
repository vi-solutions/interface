"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SideNav } from "./side-nav";
import { MobilePageHeader } from "./mobile-page-header";
import { useAuth } from "@/lib/auth-context";

export function AppShell({ children, title }: { children: React.ReactNode; title?: string }) {
  const [sideOpen, setSideOpen] = useState(false);
  const closeMenu = useCallback(() => setSideOpen(false), []);
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user && user.role === "contractor") {
      router.replace("/mobile");
    }
  }, [loading, user, router]);

  if (loading || (user && user.role === "contractor")) return null;

  return (
    <div className="min-h-screen">
      <SideNav open={sideOpen} onClose={closeMenu} />

      <MobilePageHeader title={title} onOpenMenu={() => setSideOpen(true)} menuOpen={sideOpen} />

      <main className="min-w-0 md:pl-64">{children}</main>
    </div>
  );
}
