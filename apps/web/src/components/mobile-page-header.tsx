"use client";

import { usePathname } from "next/navigation";
import { Logo } from "@/components/logo";

function pageTitle(pathname: string) {
  const titles: Record<string, string> = {
    "/": "Dashboard", "/mobile": "Dashboard",
    "/todos": "Tasks", "/mobile/todos": "Tasks",
    "/time": "Time Entries", "/mobile/time": "Time Entries",
    "/profile": "Settings", "/mobile/profile": "Settings",
    "/projects": "Projects", "/projects/new": "New Project",
    "/clients": "Clients", "/clients/new": "New Client",
    "/documents": "Documents", "/contacts": "Contacts",
    "/expenses": "Expenses", "/expenses/archived": "Archived Expenses", "/mobile/expenses": "Expenses",
    "/invoices": "Invoices", "/team": "Team", "/reports": "Reports", "/payroll": "Payroll", "/integrations": "Integrations",
  };
  if (titles[pathname]) return titles[pathname];
  if (pathname.endsWith("/rate-sheet")) return "Rate Sheet";
  if (pathname.startsWith("/projects/")) return pathname.endsWith("/edit") ? "Edit Project" : "Project";
  if (pathname.startsWith("/clients/")) return pathname.endsWith("/edit") ? "Edit Client" : "Client";
  if (pathname.startsWith("/invoices/")) return "Invoice";
  if (pathname.startsWith("/team/")) return "Edit Team Member";
  return "Interface";
}

export function MobilePageHeader({ title, onOpenMenu, menuOpen = false }: {
  title?: string;
  onOpenMenu?: () => void;
  menuOpen?: boolean;
}) {
  const pathname = usePathname();
  const label = title ?? pageTitle(pathname);
  return (
    <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b border-gray-200 bg-white/90 px-3 backdrop-blur dark:border-gray-700 dark:bg-gray-900/90 md:hidden">
      {onOpenMenu && <button type="button" onClick={onOpenMenu} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:hover:text-gray-100" aria-label="Open menu" aria-expanded={menuOpen} aria-controls="main-navigation">
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5"><path fillRule="evenodd" d="M2 4.75A.75.75 0 0 1 2.75 4h14.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 4.75ZM2 10a.75.75 0 0 1 .75-.75h14.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 10Zm0 5.25a.75.75 0 0 1 .75-.75h14.5a.75.75 0 0 1 0 1.5H2.75a.75.75 0 0 1-.75-.75Z" clipRule="evenodd" /></svg>
      </button>}
      <Logo className="h-6 w-6 shrink-0" />
      <h1 className="min-w-0 truncate text-sm font-semibold" title={label}>{label}</h1>
    </header>
  );
}
