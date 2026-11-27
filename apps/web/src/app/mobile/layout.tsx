"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { TaskListIcon } from "@/components/task-list-icon";
import { ArrowOutIcon, ClockLeafIcon, UserIcon } from "@/components/side-nav-icons";
import { MobilePageHeader } from "@/components/mobile-page-header";
import { useAuth } from "@/lib/auth-context";

const NAV = [
  { href: "/mobile/todos", label: "Tasks", icon: TaskListIcon },
  { href: "/mobile/time", label: "Time Entries", icon: ClockLeafIcon },
  { href: "/mobile/profile", label: "Settings", icon: UserIcon },
];

export default function MobileLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { logout } = useAuth();

  return (
    <div className="flex min-h-dvh flex-col bg-gray-50 dark:bg-gray-950">
      <MobilePageHeader />
      <main className="flex-1 overflow-y-auto pb-20">{children}</main>
      <nav aria-label="Mobile navigation" className="fixed bottom-0 left-0 right-0 z-50 border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-gray-800 dark:bg-gray-900">
        <div className="flex">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={pathname === item.href ? "page" : undefined}
              className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-center text-xs font-medium transition-colors ${pathname === item.href ? "text-emerald-600 dark:text-emerald-400" : "text-gray-500 dark:text-gray-400"}`}
            >
              <item.icon className="size-6" />
              {item.label}
            </Link>
          ))}
          <button type="button" onClick={logout} className="flex flex-1 flex-col items-center gap-0.5 py-2 text-center text-xs font-medium text-red-500 transition-colors hover:text-red-600 dark:text-red-400">
            <ArrowOutIcon className="size-6" />
            Sign out
          </button>
        </div>
      </nav>
    </div>
  );
}
