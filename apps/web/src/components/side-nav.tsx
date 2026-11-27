// components/side-nav.tsx

"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { TaskListIcon } from "@/components/task-list-icon";
import { Logo } from "@/components/logo";
import {
  ArrowOutIcon,
  ClockLeafIcon,
  ContactIcon,
  DocumentLeafIcon,
  FolderIcon,
  GroupIcon,
  HomeIcon,
  IdBadgeIcon,
  InvoiceIcon,
  NetworkIcon,
  PhoneLocationIcon,
  ReceiptIcon,
  UserIcon,
} from "@/components/side-nav-icons";

const PRIMARY_NAV_ITEMS = [
  { href: "/projects", label: "Projects", icon: FolderIcon },
  { href: "/invoices", label: "Invoices", icon: InvoiceIcon, adminOnly: true },
  { href: "/todos", label: "Tasks", icon: TaskListIcon },
  { href: "/contacts", label: "Contacts", icon: ContactIcon },
  { href: "/documents", label: "Documents", icon: DocumentLeafIcon },
  { href: "/time", label: "Time", icon: ClockLeafIcon },
];

const MOBILE_NAV_ITEMS = [
  { href: "/todos", label: "Tasks", icon: TaskListIcon },
  { href: "/time", label: "Time Entries", icon: ClockLeafIcon },
];

const EMPLOYEE_ITEMS = [
  { href: "/", label: "Dashboard", icon: HomeIcon },
  { href: "/clients", label: "Clients", icon: GroupIcon },
];

const ADMIN_NAV_ITEMS = [
  { href: "/expenses", label: "Expenses", icon: ReceiptIcon },
  { href: "/payroll", label: "Payroll", icon: IdBadgeIcon },
  { href: "/reports", label: "Reports", icon: NetworkIcon },
  { href: "/team", label: "Team", icon: GroupIcon },
  { href: "/integrations", label: "Integrations", icon: NetworkIcon },
];

export function SideNav({
  open,
  onClose,
}: {
  open?: boolean;
  onClose?: () => void;
}) {
  const pathname = usePathname();
  const [mobile, setMobile] = useState(false);
  const menu = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    function update() { setMobile(media.matches); }
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!open || !mobile) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButton.current?.focus();
    function keyboard(event: KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); onClose?.(); }
      if (event.key !== "Tab") return;
      const controls = Array.from(menu.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), [tabindex="0"]') ?? []).filter((element) => element.getClientRects().length > 0);
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || !menu.current?.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !menu.current?.contains(document.activeElement))) { event.preventDefault(); first?.focus(); }
    }
    document.addEventListener("keydown", keyboard);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", keyboard);
      previousFocus?.focus();
    };
  }, [open, mobile, onClose]);
  const { user, logout } = useAuth();

  if (!user) {
    return null;
  }

  function isActive(href: string) {
    if (href === "/") {
      return pathname === "/";
    }

    return pathname.startsWith(href);
  }

  const accountNavigation = (
    <>
          <NavLink
            item={{ href: "/profile", label: "Settings", icon: UserIcon }}
            active={pathname === "/profile"}
            onClose={onClose}
            size={mobile ? "default" : "small"}
          />

          <button
            onClick={() => {
              logout();
              onClose?.();
            }}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 font-medium text-red-500 transition-colors hover:text-red-600 dark:text-red-400 dark:hover:text-red-300 ${mobile ? "text-base" : "text-sm"}`}
          >
            <ArrowOutIcon className={mobile ? "h-6 w-6 shrink-0" : "h-5 w-5 shrink-0"} />
            Sign out
          </button>
    </>
  );

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={onClose}
        />
      )}

      <aside
        ref={menu}
        id="main-navigation"
        role={mobile && open ? "dialog" : undefined}
        aria-modal={mobile && open ? true : undefined}
        aria-label="Navigation menu"
        aria-hidden={mobile && !open ? true : undefined}
        inert={mobile && !open}
        className={`fixed inset-y-0 left-0 z-50 flex w-full md:w-64 flex-col border-r border-gray-200 bg-white text-gray-800 transition-transform dark:border-gray-800 dark:bg-gray-900 md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-14 shrink-0 items-center gap-2 border-b border-gray-200 px-3 py-2 dark:border-gray-800 md:h-16 md:px-4">
          <Logo className="h-8 w-8 shrink-0 md:h-10 md:w-10" />
          <span className="truncate font-bold tracking-tight text-sm md:text-base text-(--color-sage-dark) dark:text-gray-100 leading-[1.2]">
            <p>Interface</p>
            <p>Environmental</p>
          </span>
          <button ref={closeButton} type="button" onClick={onClose} className="ml-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-gray-400 dark:hover:bg-gray-800 md:hidden" aria-label="Close menu">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-6 w-6"><path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" /></svg>
          </button>
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto space-y-1 px-3 py-3 md:py-4">
          {mobile ? MOBILE_NAV_ITEMS.map((item) => (
            <NavLink key={item.href} item={item} active={isActive(item.href)} onClose={onClose} />
          )) : <>
          {user.role !== "contractor" &&
            EMPLOYEE_ITEMS.map((item) => (
              <NavLink
                key={item.href}
                item={item}
                active={isActive(item.href)}
                onClose={onClose}
              />
            ))}

          {PRIMARY_NAV_ITEMS.filter((item) => !("adminOnly" in item) || user.isAdmin).map((item) => (
            <NavLink
              key={item.href}
              item={item}
              active={isActive(item.href)}
              onClose={onClose}
            />
          ))}

          {user.role === "contractor" && (
            <NavLink
              item={{
                href: "/mobile",
                label: "Mobile View",
                icon: PhoneLocationIcon,
              }}
              active={isActive("/mobile")}
              onClose={onClose}
            />
          )}

          {user.isAdmin &&
            ADMIN_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.href}
                item={item}
                active={isActive(item.href)}
                onClose={onClose}
              />
            ))}
          </>}
          {mobile && accountNavigation}
        </nav>

        {!mobile && <div className="shrink-0 space-y-1 border-t border-gray-200 p-3 dark:border-gray-800">
          {accountNavigation}
        </div>}
      </aside>
    </>
  );
}

/* ---------- Helpers ---------- */

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
};

function navLinkClass(active: boolean, size: "default" | "small") {
  return `flex items-center gap-3 rounded-lg px-3 py-2 font-medium transition-colors ${size === "small" ? "text-sm" : "text-base"} ${
    active
      ? "bg-(--color-sage-light) text-(--color-dusk) dark:bg-(--color-sage-dark) dark:text-(--color-dusk-light)"
      : "text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
  }`;
}

function NavLink({
  item,
  active,
  onClose,
  size,
}: {
  item: NavItem;
  active: boolean;
  onClose?: () => void;
  size?: "default" | "small";
}) {
  return (
    <Link
      href={item.href}
      onClick={onClose}
      className={navLinkClass(active, size ?? "default")}
    >
      <item.icon className="h-6 w-6 shrink-0" />
      {item.label}
    </Link>
  );
}
